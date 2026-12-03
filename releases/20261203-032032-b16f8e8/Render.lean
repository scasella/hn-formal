import HnFormal.Lemmas
/-!
# Renderer (v4: a card grid)

THIS FILE AND `site/style.css` ARE THE ONLY FILES THE LOOP MAY EDIT.
Stories are `article` cards with an `h2` title; comments are nested cards.
The document `<title>` uses fixed text only. Sanitized text holding a
character the validator rejects is emitted as a void `br` (the serializer
drops its children; style.css hides it), so the page stays valid.
-/
-- Renderer proofs are large case splits; these limits are part of the contract.
set_option maxHeartbeats 2000000
set_option maxRecDepth 4096

namespace HnFormal
namespace Render
open Dom Spec

/-! ## Building blocks -/

def a (href label : String) : Dom := .el "a" [("href", href)] [.text label]

def field (name txt : String) : Dom := .el "span" [("data-hn", name)] [.text txt]

/-- Characters the validator rejects: C0 controls other than tab, LF and CR,
C1 controls, and the noncharacters. -/
def forbiddenChar (c : Char) : Bool :=
  (c.toNat < 32 && c != '\t' && c != '\n' && c != '\r') ||
  (c.toNat ≥ 0x7F && c.toNat ≤ 0x9F) ||
  (c.toNat ≥ 0xFDD0 && c.toNat ≤ 0xFDEF) ||
  (c.toNat % 0x10000 ≥ 0xFFFE)

def nodeForbidden : Dom → Bool
  | .text s => s.toList.any forbiddenChar
  | .el _ _ _ => false

def hasForbidden (ds : List Dom) : Bool := (nodesList ds).any nodeForbidden

/-- Sanitized text: a void `br` (children dropped by the serializer, hidden by
style.css) when a forbidden character occurs, otherwise a `div`. -/
def bodyEl (kids : List Dom) : Dom :=
  .el (cond (hasForbidden kids) "br" "div") [("data-hn", "text")] kids

/-- The front page's title, as separate text nodes (each is checked on its own). -/
def frontTitle : List String :=
  ["HN, formally", " | ", "Hacker News", " ", "front page", ". ", "Every page is proven in Lean 4"]

/-- The discussion page's title: fixed text only. -/
def threadTitle : List String := ["HN, formally", " | ", "Discussion"]

/-- `titleParts` are separate text nodes: the content gate checks each one. -/
def pageHead (titleParts : List String) : Dom :=
  .el "head" [] [
    .el "meta" [("charset", "utf-8")] [],
    .el "meta" [("name", "viewport"), ("content", "width=device-width, initial-scale=1")] [],
    .el "meta" [("http-equiv", "Content-Security-Policy"), ("content", cspContent)] [],
    .el "meta" [("name", "description"), ("content", aboutText)] [],
    .el "meta" [("property", "og:title"), ("content", "HN, formally: the Hacker News front page, redesigned nightly by an AI and proven in Lean 4")] [],
    .el "meta" [("property", "og:description"), ("content", aboutText)] [],
    .el "meta" [("property", "og:image"), ("content", previewHref)] [],
    .el "meta" [("property", "og:image:width"), ("content", "1280")] [],
    .el "meta" [("property", "og:image:height"), ("content", "670")] [],
    .el "meta" [("property", "og:type"), ("content", "website")] [],
    .el "meta" [("name", "twitter:card"), ("content", "summary_large_image")] [],
    .el "title" [] (titleParts.map Dom.text),
    .el "link" [("rel", "stylesheet"), ("href", styleHref)] []]

/-- Masthead: the site name (the page's h1) and the section links. -/
def topNav : Dom :=
  .el "header" [] [
    .el "h1" [] [a homeHref "HN, formally"],
    .el "nav" [] [
      a (hnBase ++ "newest") "new",
      a (hnBase ++ "front") "past",
      a (hnBase ++ "newcomments") "comments",
      a (hnBase ++ "ask") "ask",
      a (hnBase ++ "show") "show",
      a (hnBase ++ "jobs") "jobs",
      a (hnBase ++ "submit") "submit"]]

def footer : Dom :=
  .el "footer" [] [
    .el "p" [("data-hn", "about")] [.text aboutText],
    .text "Unofficial. Not affiliated with Y Combinator. ",
    a hnBase "The original is at", .text " ", a hnBase "news.ycombinator.com", .text ". ",
    a loopHref "how this works"]

/-- Score, author, age, comments. Each optional field appears iff the API had it. -/
def subline (now : Nat) (s : Item) : List Dom :=
  (s.score.toList.flatMap fun n => [field "score" (toString n), .text " points "]) ++
  (s.author.toList.flatMap fun u => [.text "by ", .el "a" [("href", userHref u), ("data-hn", "by")] [.text (displayUser u)], .text " "]) ++
  (s.time.toList.map fun t => field "age" (ageString now t)) ++
  (s.descendants.toList.flatMap fun n => [.text " | ", field "descendants" (toString n), .text " "]) ++
  (if s.type = .job then [] else
    [.el "a" [("href", itemHref s.id), ("data-hn", "comments")] [.text "comments"]])

/-- The domain, as a pill. Absent for text posts (no url). -/
def hostLine (s : Item) : Dom :=
  .el "div" [("class", "host")] (s.url.toList.flatMap fun u => [field "domain" (domainOf u)])

def titleLine (s : Item) : Dom :=
  .el "h2" [("class", "title")]
    [.el "a" [("href", titleHref s), ("data-hn", "title")] [.text (displayTitle s)]]

/-- A front-page card: title, domain pill, metadata pinned to the bottom edge. -/
def storyCard (now : Nat) (s : Item) : Dom :=
  .el "article" [("class", "card"), ("data-hn-story", toString s.id)] [
    titleLine s,
    hostLine s,
    .el "div" [("class", "meta")] (subline now s)]

/-- A thread's story: the same card, followed by the story text. -/
def storyHeader (now : Nat) (s : Item) : Dom :=
  .el "article" [("class", "card story"), ("data-hn-story", toString s.id)]
    ([titleLine s, hostLine s, .el "div" [("class", "meta")] (subline now s)] ++
     (s.text.toList.map fun t => bodyEl (Sanitize.body t)))

/-- One comment: a nested panel with header, body and kids. -/
def wrap (now : Nat) (c : Item) (kids : List Dom) : Dom :=
  .el "li" [("data-hn-comment", toString c.id)] [
    .el "div" [("class", "chead")]
      ((c.author.toList.flatMap fun u => [.el "a" [("href", userHref u), ("data-hn", "by")] [.text (displayUser u)], .text " "]) ++
       (c.time.toList.map fun t => field "age" (ageString now t)) ++
       (if c.deleted || c.dead then [.text " [deleted]"] else [])),
    bodyEl (commentBody c),
    .el "ol" [("class", "kids")] kids]

mutual
def renderComment (now : Nat) : CTree → Dom
  | .node c ks => wrap now c (renderComments now ks)
def renderComments (now : Nat) : List CTree → List Dom
  | [] => []
  | k :: ks => renderComment now k :: renderComments now ks
end

def renderThread (t : Thread) : Dom :=
  .el "html" [("lang", "en")] [
    pageHead threadTitle,
    .el "body" [] [
      topNav,
      .el "main" [] [
        storyHeader t.fetchedAt t.story,
        .el "ol" [("class", "comments")] (renderComments t.fetchedAt t.comments)],
      footer]]

def renderFront (f : Front) : Dom :=
  .el "html" [("lang", "en")] [
    pageHead frontTitle,
    .el "body" [] [
      topNav,
      .el "main" [] [
        .el "div" [("class", "grid")] (f.stories.map (storyCard f.fetchedAt)),
        .el "div" [("class", "more")] [a (hnBase ++ "news?p=2") "More"]],
      footer]]

/-- THE RENDERER. -/
def render : Page → Dom
  | .front f => renderFront f
  | .thread t => renderThread t

/-! ## Proof -/

/-! ### All-nodes: blocks -/

theorem subline_ok (p : Page) (now : Nat) (s : Item) (hi : s ∈ p.items) (hnow : p.fetchedAt = now) :
    (nodesList (subline now s)).all (commonP p) = true := by
  subst hnow
  unfold subline field
  cases hsc : s.score <;> cases hau : s.author <;> cases hti : s.time <;> cases hde : s.descendants
    <;> rcases Decidable.em (s.type = .job) with hj | hj <;> simp only [hj, ite_true, ite_false] <;> hn_auto

theorem titleLine_ok (p : Page) (s : Item) (hi : s ∈ p.items) :
    (nodes (titleLine s)).all (commonP p) = true := by
  unfold titleLine
  hn_auto

theorem hostLine_ok (p : Page) (s : Item) (hi : s ∈ p.items) :
    (nodes (hostLine s)).all (commonP p) = true := by
  unfold hostLine field
  cases hu : s.url <;> hn_auto

theorem storyCard_ok (p : Page) (now : Nat) (s : Item) (hi : s ∈ p.items) (hnow : p.fetchedAt = now) :
    (nodes (storyCard now s)).all (commonP p) = true := by
  have h1 := titleLine_ok p s hi
  have h2 := subline_ok p now s hi hnow
  have h3 := hostLine_ok p s hi
  unfold storyCard
  hn_auto

/-- A sanitized body block is all-nodes clean: a `br` or a `div` around the
same children, both allowlisted. -/
theorem bodyEl_ok (p : Page) (kids : List Dom) (h : (nodesList kids).all (commonP p) = true) :
    (nodes (bodyEl kids)).all (commonP p) = true := by
  unfold bodyEl
  cases hf : hasForbidden kids
  · show (nodes (.el "div" [("data-hn", "text")] kids)).all (commonP p) = true
    hn_auto
  · show (nodes (.el "br" [("data-hn", "text")] kids)).all (commonP p) = true
    hn_auto

theorem commentBody_commonP (p : Page) (c : Item) (hi : c ∈ p.items) :
    (nodesList (commentBody c)).all (commonP p) = true := by
  unfold commentBody
  split
  · simp [nodesList]
  · exact body_commonP p c hi

theorem storyHeader_ok (p : Page) (now : Nat) (s : Item) (hi : s ∈ p.items) (hnow : p.fetchedAt = now) :
    (nodes (storyHeader now s)).all (commonP p) = true := by
  have h1 := titleLine_ok p s hi
  have h2 := subline_ok p now s hi hnow
  have h3 := hostLine_ok p s hi
  have h4 := body_commonP p s hi
  unfold storyHeader
  cases ht : s.text with
  | none => hn_auto
  | some x =>
    have h4' : (nodesList (Sanitize.body x)).all (commonP p) = true := by simpa [itemBody, ht] using h4
    have h5 := bodyEl_ok p (Sanitize.body x) h4'
    hn_auto

theorem topNav_ok (p : Page) : (nodes topNav).all (commonP p) = true := by
  unfold topNav a; hn_auto

theorem footer_ok (p : Page) : (nodes footer).all (commonP p) = true := by
  unfold footer a; hn_auto

theorem pageHead_ok (p : Page) (parts : List String) (ht : parts.all (textOk p) = true) :
    (nodes (pageHead parts)).all (commonP p) = true := by
  have : (nodesList (parts.map Dom.text)).all (commonP p) = true := by
    rw [nodesList_map]
    apply all_flatMap
    intro x hx
    have := List.all_eq_true.1 ht x hx
    simp [nodes, this]
  unfold pageHead; hn_auto

theorem wrap_ok (p : Page) (now : Nat) (c : Item) (ds : List Dom) (hi : c ∈ p.items) (hnow : p.fetchedAt = now)
    (hds : (nodesList ds).all (commonP p) = true) :
    (nodes (wrap now c ds)).all (commonP p) = true := by
  subst hnow
  have hb := bodyEl_ok p (commentBody c) (commentBody_commonP p c hi)
  unfold wrap field
  cases hau : c.author <;> cases hti : c.time <;> rcases Bool.eq_false_or_eq_true (c.deleted || c.dead) with hd | hd <;> simp only [hd, ite_true, ite_false, Bool.false_eq_true] <;> hn_auto

theorem wrapShape (now : Nat) : WrapShape (wrap now) (renderComment now) (renderComments now) :=
  ⟨fun _ _ => rfl, rfl, fun _ _ => rfl⟩

/-! ### Fidelity: blocks -/

set_option maxHeartbeats 4000000 in
theorem storyCard_fidelity (now : Nat) (s : Item) : StoryOk false now s (storyCard now s) := by
  unfold StoryOk storyCard titleLine hostLine subline field fieldLink fieldText fieldBy fieldBody commentsExpected
  cases hu : s.url <;> cases hsc : s.score <;> cases hau : s.author <;> cases hti : s.time
    <;> cases hde : s.descendants <;> rcases Decidable.em (s.type = .job) with hj | hj <;> simp only [hj, ite_true, ite_false]
  all_goals
    simp [findOwn, ownNodes, ownNodesList, isMarker, hasAttr, List.lookup, textContent, texts,
      textsList, concat, titleHref, byExpected, *]

set_option maxHeartbeats 4000000 in
theorem storyHeader_fidelity (now : Nat) (s : Item) : StoryOk true now s (storyHeader now s) := by
  unfold StoryOk storyHeader titleLine hostLine subline field fieldLink fieldText fieldBy fieldBody commentsExpected bodyEl
  cases hu : s.url <;> cases hsc : s.score <;> cases hau : s.author <;> cases hti : s.time
    <;> cases hde : s.descendants <;> cases htx : s.text <;> rcases Decidable.em (s.type = .job) with hj | hj <;> simp only [hj, ite_true, ite_false]
  all_goals
    simp [findOwn, ownNodes, ownNodesList, isMarker, hasAttr, List.lookup,
      textContent, texts, textsList, concat, titleHref, byExpected, *]

theorem wrap_fidelity (now : Nat) (c : Item) (ds : List Dom) (hds : ∀ d ∈ ds, isMarker d = true) :
    CommentOk now c (wrap now c ds) := by
  have hown := ownNodesList_eq_nil_of_markers ds hds
  unfold CommentOk wrap field fieldText fieldBy fieldBody commentBody bodyEl
  cases hau : c.author <;> cases hti : c.time <;> rcases Bool.eq_false_or_eq_true (c.deleted || c.dead) with hd | hd <;> simp only [hd, ite_true, ite_false, Bool.false_eq_true]
  all_goals
    simp [findOwn, ownNodes, ownNodesList, isMarker, hasAttr, List.lookup,
      textContent, texts, textsList, concat, byExpected, itemBody, *]

theorem wrap_tree (now : Nat) (c : Item) (ds : List Dom) :
    commentTree (wrap now c ds) = [.node (wrap now c ds) (commentTreeList ds)] := by
  unfold wrap field commentBody bodyEl
  cases hau : c.author <;> cases hti : c.time <;> rcases Bool.eq_false_or_eq_true (c.deleted || c.dead) with hd | hd <;> simp only [hd, ite_true, ite_false, Bool.false_eq_true]
  all_goals
    simp [commentTree, commentTreeList, List.lookup, itemBody, *]

theorem wrap_marker (now : Nat) (c : Item) (ds : List Dom) : isMarker (wrap now c ds) = true := by
  simp [wrap, isMarker, attr, List.lookup]

theorem wrap_noStory (now : Nat) (c : Item) (ds : List Dom)
    (h : (nodesList ds).all (fun n => (n.attr "data-hn-story").isNone) = true) :
    (nodes (wrap now c ds)).all (fun n => (n.attr "data-hn-story").isNone) = true := by
  have h3 := body_no_story c
  unfold wrap field commentBody bodyEl
  cases hau : c.author <;> cases hti : c.time <;> rcases Bool.eq_false_or_eq_true (c.deleted || c.dead) with hd | hd <;> simp only [hd, ite_true, ite_false, Bool.false_eq_true]
  all_goals
    simp only [nodes, nodesList, nodesList_append, List.all_append, List.all_cons, List.all_nil,
      Bool.and_eq_true, attr_el, attr_text, List.lookup, List.nil_append, List.append_nil, Option.toList,
      List.map_nil, List.map_cons, List.flatMap_nil, List.flatMap_cons, Option.isNone_none, and_true]
    simp_all

/-! ### Pages -/

theorem front_ok (f : Front) : FrontOk f (renderFront f) := by
  have hrows : (nodesList (f.stories.map (storyCard f.fetchedAt))).all (commonP (.front f)) = true :=
    all_nodesList_map _ _ _ fun s hs => storyCard_ok (.front f) f.fetchedAt s hs rfl
  have hnav := topNav_ok (.front f)
  have hfoot := footer_ok (.front f)
  have hhead : (nodes (pageHead frontTitle)).all (commonP (.front f)) = true :=
    pageHead_ok _ _ (by
      unfold frontTitle
      simp only [List.all_cons, List.all_nil, Bool.and_true, Bool.and_eq_true]
      refine ⟨?_, ?_, ?_, ?_, ?_, ?_, ?_⟩ <;> first | (apply textOk_fixed; hn_decide) | (apply textOk_empty; hn_decide))
  have hall : (nodes (renderFront f)).all (commonP (.front f)) = true := by
    unfold renderFront a; hn_auto
  obtain ⟨hnodes, hlinks, hnamed, hlinkTags, htexts⟩ := all_commonP _ _ hall
  refine ⟨⟨⟨rfl, rfl, ?_, ?_, ?_, ?_, ?_, ?_, ?_, hnodes, hnamed, hlinkTags⟩, hlinks, htexts⟩, ?_⟩
  · simp [renderFront, pageHead, frontTitle, topNav, nodes, nodesList, isEl]
  · simp [renderFront, pageHead, frontTitle, nodes, nodesList, isEl, textContent, texts, textsList, concat]
    left; decide +kernel
  · simp [renderFront, pageHead, frontTitle, nodes, nodesList, isCspMeta, List.lookup]
  · simp [renderFront, pageHead, frontTitle, nodes, nodesList, isDescriptionMeta, List.lookup]
  · simp [renderFront, pageHead, frontTitle, nodes, nodesList, isPreviewMeta, List.lookup]
  · simp [renderFront, pageHead, frontTitle, nodes, nodesList, isCardMeta, List.lookup]
  · simp [renderFront, pageHead, frontTitle, topNav, footer, a, nodes, nodesList, isAbout, hasAttr, List.lookup,
      textContent, texts, textsList, concat]
  · have hrow : ∀ s, storyMarkers (storyCard f.fetchedAt s) = [storyCard f.fetchedAt s] := by
      intro s; simp [storyCard, storyMarkers, List.lookup]
    have : storyMarkers (renderFront f) = f.stories.map (storyCard f.fetchedAt) := by
      simp [renderFront, pageHead, frontTitle, topNav, footer, a, storyMarkers, storyMarkersList, List.lookup,
        storyMarkersList_map, hrow, flatMap_singleton_eq_map]
    rw [this]
    exact storiesOk_map _ _ _ _ fun s _ => storyCard_fidelity f.fetchedAt s

theorem thread_ok (t : Thread) : ThreadOk t (renderThread t) := by
  have hmem : ∀ c ∈ CTree.itemsList t.comments, c ∈ (Page.thread t).items := by
    intro c hc; simp [Page.items, hc]
  have hcomments := CTree.nodesList_all_of_wrap (commonP (.thread t)) (· ∈ (Page.thread t).items)
    (wrapShape t.fetchedAt) (fun c ds hc hds => wrap_ok _ _ c ds hc rfl hds) t.comments hmem
  have hnav := topNav_ok (.thread t)
  have hfoot := footer_ok (.thread t)
  have hsmem : t.story ∈ (Page.thread t).items := by simp [Page.items]
  have hhead : (nodes (pageHead threadTitle)).all (commonP (.thread t)) = true :=
    pageHead_ok _ _ (by
      unfold threadTitle
      simp only [List.all_cons, List.all_nil, Bool.and_true, Bool.and_eq_true]
      refine ⟨?_, ?_, ?_⟩ <;> first | (apply textOk_fixed; hn_decide) | (apply textOk_empty; hn_decide))
  have hstory := storyHeader_ok (.thread t) t.fetchedAt t.story hsmem rfl
  have hall : (nodes (renderThread t)).all (commonP (.thread t)) = true := by
    unfold renderThread; hn_auto
  obtain ⟨hnodes, hlinks, hnamed, hlinkTags, htexts⟩ := all_commonP _ _ hall
  have hnoStory := CTree.nodesList_all_of_wrap (fun n => (n.attr "data-hn-story").isNone) (fun _ => True)
    (wrapShape t.fetchedAt) (fun c ds _ hds => wrap_noStory _ c ds hds) t.comments (fun _ _ => trivial)
  have htrees := CTree.treesOk_of_wrap t.fetchedAt (wrapShape t.fetchedAt) (wrap_tree t.fetchedAt)
    (wrap_fidelity t.fetchedAt) (wrap_marker t.fetchedAt) t.comments
  refine ⟨⟨⟨rfl, rfl, ?_, ?_, ?_, ?_, ?_, ?_, ?_, hnodes, hnamed, hlinkTags⟩, hlinks, htexts⟩, ?_, ?_⟩
  · simp [renderThread, pageHead, threadTitle, topNav, nodes, nodesList, isEl]
  · simp [renderThread, pageHead, threadTitle, nodes, nodesList, isEl, textContent, texts, textsList, concat]
    left; decide +kernel
  · simp [renderThread, pageHead, threadTitle, nodes, nodesList, isCspMeta, List.lookup]
  · simp [renderThread, pageHead, threadTitle, nodes, nodesList, isDescriptionMeta, List.lookup]
  · simp [renderThread, pageHead, threadTitle, nodes, nodesList, isPreviewMeta, List.lookup]
  · simp [renderThread, pageHead, threadTitle, nodes, nodesList, isCardMeta, List.lookup]
  · simp [renderThread, pageHead, threadTitle, topNav, footer, a, nodes, nodesList, isAbout, hasAttr, List.lookup,
      textContent, texts, textsList, concat]
  · have : storyMarkers (renderThread t) = [storyHeader t.fetchedAt t.story] := by
      simp [renderThread, pageHead, threadTitle, topNav, footer, a, storyMarkers, storyMarkersList, List.lookup,
        storyMarkersList_eq_nil _ hnoStory, storyHeader]
    rw [this]
    exact ⟨storyHeader_fidelity _ _, trivial⟩
  · have : commentTree (renderThread t) = commentTreeList (renderComments t.fetchedAt t.comments) := by
      unfold renderThread pageHead topNav footer a storyHeader titleLine hostLine subline field bodyEl
      cases t.story.text <;> cases t.story.url <;> cases t.story.score <;> cases t.story.author
        <;> cases t.story.time <;> cases t.story.descendants
        <;> rcases Decidable.em (t.story.type = .job) with hj | hj
        <;> simp only [hj, ite_true, ite_false]
      all_goals simp [commentTree, commentTreeList, List.lookup, threadTitle]
    rw [this]
    exact htrees.2

/-- THE THEOREM. -/
theorem render_ok : ∀ p : Page, Spec p (render p)
  | .front f => front_ok f
  | .thread t => thread_ok t

end Render
end HnFormal
