import HnFormal.Lemmas
/-!
# Renderer: editorial magazine. Front page split into lead, secondary and rest sections. Comments are blockquote pull quotes.
THIS FILE AND site/style.css ARE THE ONLY FILES THE LOOP MAY EDIT.
-/
set_option maxHeartbeats 2000000
set_option maxRecDepth 4096

namespace HnFormal
namespace Render
open Dom Spec

def a (href label : String) : Dom := .el "a" [("href", href)] [.text label]

def field (name txt : String) : Dom := .el "span" [("data-hn", name)] [.text txt]

def frontTitle : List String :=
  ["HN, formally", " | ", "Hacker News", " ", "front page", ". ", "Every page is proven in Lean 4"]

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

def siteHeader : Dom :=
  .el "header" [] [
    .el "nav" [] [
      a homeHref "HN, formally", .text " | ",
      a (hnBase ++ "newest") "new", .text " | ",
      a (hnBase ++ "front") "past", .text " | ",
      a (hnBase ++ "newcomments") "comments", .text " | ",
      a (hnBase ++ "ask") "ask", .text " | ",
      a (hnBase ++ "show") "show", .text " | ",
      a (hnBase ++ "jobs") "jobs", .text " | ",
      a (hnBase ++ "submit") "submit"],
    .el "p" [("data-hn", "about")] [.text aboutText]]

def footer : Dom :=
  .el "footer" [] [
    .text "Unofficial. Not affiliated with Y Combinator. ",
    a hnBase "The original is at", .text " ", a hnBase "news.ycombinator.com", .text ". ",
    a loopHref "how this works"]

def subline (now : Nat) (s : Item) : List Dom :=
  (s.score.toList.flatMap fun n => [field "score" (toString n), .text " points "]) ++
  (s.author.toList.flatMap fun u => [.text "by ", .el "a" [("href", userHref u), ("data-hn", "by")] [.text (displayUser u)], .text " "]) ++
  (s.time.toList.map fun t => field "age" (ageString now t)) ++
  (s.descendants.toList.flatMap fun n => [.text " | ", field "descendants" (toString n), .text " "]) ++
  (if s.type = .job then [] else
    [.el "a" [("href", itemHref s.id), ("data-hn", "comments")] [.text "comments"]])

def headline (s : Item) : Dom :=
  .el "span" [("class", "headline")]
    ([.el "a" [("href", titleHref s), ("data-hn", "title")] [.text (displayTitle s)]] ++
     (s.url.toList.flatMap fun u => [.text " (", field "domain" (domainOf u), .text ")"]))

def storyCard (now : Nat) (s : Item) : Dom :=
  .el "article" [("data-hn-story", toString s.id)] [
    .el "h2" [] [headline s],
    .el "div" [("class", "deck")] (subline now s)]

def storyHeader (now : Nat) (s : Item) : Dom :=
  .el "article" [("data-hn-story", toString s.id)]
    ([.el "h1" [] [headline s], .el "div" [("class", "deck")] (subline now s)] ++
     (s.text.toList.map fun t => .el "div" [("data-hn", "text")] (Sanitize.body t)))

def wrap (now : Nat) (c : Item) (kids : List Dom) : Dom :=
  .el "blockquote" [("data-hn-comment", toString c.id)] [
    .el "div" [("class", "chead")]
      ((c.author.toList.flatMap fun u => [.text "by ", .el "a" [("href", userHref u), ("data-hn", "by")] [.text (displayUser u)], .text " "]) ++
       (c.time.toList.map fun t => field "age" (ageString now t)) ++
       (if c.deleted || c.dead then [.text " [deleted]"] else [])),
    .el "div" [("data-hn", "text")] (commentBody c),
    .el "div" [("class", "kids")] kids]

mutual
def renderComment (now : Nat) : CTree → Dom
  | .node c ks => wrap now c (renderComments now ks)
def renderComments (now : Nat) : List CTree → List Dom
  | [] => []
  | k :: ks => renderComment now k :: renderComments now ks
end

def frontSections (now : Nat) (ss : List Item) : List Dom :=
  [.el "section" [("class", "lead")] ((ss.take 1).map (storyCard now)),
   .el "section" [("class", "secondary")] (((ss.drop 1).take 4).map (storyCard now)),
   .el "section" [("class", "rest")] ((ss.drop 5).map (storyCard now))]

def renderFront (f : Front) : Dom :=
  .el "html" [("lang", "en")] [
    pageHead frontTitle,
    .el "body" [] [
      siteHeader,
      .el "main" [] (frontSections f.fetchedAt f.stories ++
        [.el "div" [("class", "more")] [a (hnBase ++ "news?p=2") "More"]]),
      footer]]

def renderThread (t : Thread) : Dom :=
  .el "html" [("lang", "en")] [
    pageHead [displayTitle t.story, " | ", "HN, formally"],
    .el "body" [] [
      siteHeader,
      .el "main" [] [
        storyHeader t.fetchedAt t.story,
        .el "div" [("class", "notice")] (truncationNotice t),
        .el "div" [("class", "comments")] (renderComments t.fetchedAt t.comments)],
      footer]]

/-- THE RENDERER. -/
def render : Page → Dom
  | .front f => renderFront f
  | .thread t => renderThread t

/-! ## Proof -/

theorem subline_ok (p : Page) (now : Nat) (s : Item) (hi : s ∈ p.items) (hnow : p.fetchedAt = now) :
    (nodesList (subline now s)).all (commonP p) = true := by
  subst hnow
  unfold subline field
  cases hsc : s.score <;> cases hau : s.author <;> cases hti : s.time <;> cases hde : s.descendants
    <;> rcases Decidable.em (s.type = .job) with hj | hj <;> simp only [hj, ite_true, ite_false] <;> hn_auto

theorem headline_ok (p : Page) (s : Item) (hi : s ∈ p.items) :
    (nodes (headline s)).all (commonP p) = true := by
  unfold headline field
  cases hu : s.url <;> hn_auto

theorem storyCard_ok (p : Page) (now : Nat) (s : Item) (hi : s ∈ p.items) (hnow : p.fetchedAt = now) :
    (nodes (storyCard now s)).all (commonP p) = true := by
  have h1 := headline_ok p s hi
  have h2 := subline_ok p now s hi hnow
  unfold storyCard
  hn_auto

theorem storyHeader_ok (p : Page) (now : Nat) (s : Item) (hi : s ∈ p.items) (hnow : p.fetchedAt = now) :
    (nodes (storyHeader now s)).all (commonP p) = true := by
  have h1 := headline_ok p s hi
  have h2 := subline_ok p now s hi hnow
  have h3 := body_commonP p s hi
  unfold storyHeader
  cases ht : s.text with
  | none => hn_auto
  | some x =>
    have h3' : (nodesList (Sanitize.body x)).all (commonP p) = true := by simpa [itemBody, ht] using h3
    hn_auto

theorem siteHeader_ok (p : Page) : (nodes siteHeader).all (commonP p) = true := by
  unfold siteHeader a; hn_auto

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
  have h3 := body_commonP p c hi
  unfold wrap field commentBody
  cases hau : c.author <;> cases hti : c.time <;> rcases Bool.eq_false_or_eq_true (c.deleted || c.dead) with hd | hd <;> simp only [hd, ite_true, ite_false, Bool.false_eq_true] <;> hn_auto

theorem wrapShape (now : Nat) : WrapShape (wrap now) (renderComment now) (renderComments now) :=
  ⟨fun _ _ => rfl, rfl, fun _ _ => rfl⟩

set_option maxHeartbeats 4000000 in
theorem storyCard_fidelity (now : Nat) (s : Item) : StoryOk false now s (storyCard now s) := by
  unfold StoryOk storyCard headline subline field fieldLink fieldText fieldBy fieldBody commentsExpected
  cases hu : s.url <;> cases hsc : s.score <;> cases hau : s.author <;> cases hti : s.time
    <;> cases hde : s.descendants <;> rcases Decidable.em (s.type = .job) with hj | hj <;> simp only [hj, ite_true, ite_false]
  all_goals
    simp [findOwn, ownNodes, ownNodesList, isMarker, hasAttr, List.lookup, textContent, texts,
      textsList, concat, titleHref, byExpected, *]

set_option maxHeartbeats 4000000 in
theorem storyHeader_fidelity (now : Nat) (s : Item) : StoryOk true now s (storyHeader now s) := by
  unfold StoryOk storyHeader headline subline field fieldLink fieldText fieldBy fieldBody commentsExpected
  cases hu : s.url <;> cases hsc : s.score <;> cases hau : s.author <;> cases hti : s.time
    <;> cases hde : s.descendants <;> cases htx : s.text <;> rcases Decidable.em (s.type = .job) with hj | hj <;> simp only [hj, ite_true, ite_false]
  all_goals
    simp [findOwn, ownNodes, ownNodesList, isMarker, hasAttr, List.lookup,
      textContent, texts, textsList, concat, titleHref, byExpected, *]

theorem wrap_fidelity (now : Nat) (c : Item) (ds : List Dom) (hds : ∀ d ∈ ds, isMarker d = true) :
    CommentOk now c (wrap now c ds) := by
  have hown := ownNodesList_eq_nil_of_markers ds hds
  unfold CommentOk wrap field fieldText fieldBy fieldBody commentBody
  cases hau : c.author <;> cases hti : c.time <;> rcases Bool.eq_false_or_eq_true (c.deleted || c.dead) with hd | hd <;> simp only [hd, ite_true, ite_false, Bool.false_eq_true]
  all_goals
    simp [findOwn, ownNodes, ownNodesList, isMarker, hasAttr, List.lookup,
      textContent, texts, textsList, concat, byExpected, itemBody, *]

theorem wrap_tree (now : Nat) (c : Item) (ds : List Dom) :
    commentTree (wrap now c ds) = [.node (wrap now c ds) (commentTreeList ds)] := by
  unfold wrap field commentBody
  cases hau : c.author <;> cases hti : c.time <;> rcases Bool.eq_false_or_eq_true (c.deleted || c.dead) with hd | hd <;> simp only [hd, ite_true, ite_false, Bool.false_eq_true]
  all_goals
    simp [commentTree, commentTreeList, List.lookup, itemBody, *]

theorem wrap_marker (now : Nat) (c : Item) (ds : List Dom) : isMarker (wrap now c ds) = true := by
  simp [wrap, isMarker, attr, List.lookup]

theorem wrap_noStory (now : Nat) (c : Item) (ds : List Dom)
    (h : (nodesList ds).all (fun n => (n.attr "data-hn-story").isNone) = true) :
    (nodes (wrap now c ds)).all (fun n => (n.attr "data-hn-story").isNone) = true := by
  have h3 := body_no_story c
  unfold wrap field commentBody
  cases hau : c.author <;> cases hti : c.time <;> rcases Bool.eq_false_or_eq_true (c.deleted || c.dead) with hd | hd <;> simp only [hd, ite_true, ite_false, Bool.false_eq_true]
  all_goals
    simp only [nodes, nodesList, nodesList_append, List.all_append, List.all_cons, List.all_nil,
      Bool.and_eq_true, attr_el, attr_text, List.lookup, List.nil_append, List.append_nil, Option.toList,
      List.map_nil, List.map_cons, List.flatMap_nil, List.flatMap_cons, Option.isNone_none, and_true]
    simp_all

theorem split3 {α β : Type} (ss : List α) (g : α → β) :
    (ss.take 1).map g ++ ((ss.drop 1).take 4).map g ++ (ss.drop 5).map g = ss.map g := by
  have hd : (ss.drop 1).drop 4 = ss.drop 5 := by simp [List.drop_drop]
  rw [← List.map_append, ← List.map_append, List.append_assoc, ← hd, List.take_append_drop,
    List.take_append_drop]

theorem front_markers (now : Nat) (ss : List Item) :
    storyMarkersList (frontSections now ss) = ss.map (storyCard now) := by
  have hrow : ∀ s, storyMarkers (storyCard now s) = [storyCard now s] := by
    intro s; simp [storyCard, storyMarkers, List.lookup]
  have hm : ∀ l : List Item, storyMarkersList (l.map (storyCard now)) = l.map (storyCard now) :=
    fun l => storyMarkersList_map_of l _ hrow
  have hs : ∀ (c : String) (l : List Item),
      storyMarkers (.el "section" [("class", c)] (l.map (storyCard now))) = l.map (storyCard now) := by
    intro c l; simp [storyMarkers, List.lookup, hm]
  rw [← split3 ss (storyCard now)]
  simp only [frontSections, storyMarkersList, hs, List.append_nil, List.append_assoc]

theorem front_storyMarkers (f : Front) :
    storyMarkers (renderFront f) = f.stories.map (storyCard f.fetchedAt) := by
  simp [renderFront, pageHead, frontTitle, siteHeader, footer, a, storyMarkers, storyMarkersList,
    List.lookup, storyMarkersList_append, front_markers]

theorem frontSections_ok (p : Page) (now : Nat) (ss : List Item) (hss : ∀ s ∈ ss, s ∈ p.items)
    (hnow : p.fetchedAt = now) :
    (nodesList (frontSections now ss)).all (commonP p) = true := by
  have hL : (nodesList ((ss.take 1).map (storyCard now))).all (commonP p) = true :=
    all_nodesList_map _ _ _ fun s hs => storyCard_ok p now s (hss s (mem_of_mem_take hs)) hnow
  have hS : (nodesList (((ss.drop 1).take 4).map (storyCard now))).all (commonP p) = true :=
    all_nodesList_map _ _ _ fun s hs => storyCard_ok p now s (hss s (mem_of_mem_drop (mem_of_mem_take hs))) hnow
  have hR : (nodesList ((ss.drop 5).map (storyCard now))).all (commonP p) = true :=
    all_nodesList_map _ _ _ fun s hs => storyCard_ok p now s (hss s (mem_of_mem_drop hs)) hnow
  unfold frontSections
  hn_auto

theorem front_ok (f : Front) : FrontOk f (renderFront f) := by
  have hsec := frontSections_ok (.front f) f.fetchedAt f.stories (fun s hs => by simpa [Page.items] using hs) rfl
  have hnav := siteHeader_ok (.front f)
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
  · simp [renderFront, pageHead, frontTitle, siteHeader, nodes, nodesList, isEl]
  · simp [renderFront, pageHead, frontTitle, nodes, nodesList, isEl, textContent, texts, textsList, concat]
    left; decide +kernel
  · simp [renderFront, pageHead, frontTitle, nodes, nodesList, isCspMeta, List.lookup]
  · simp [renderFront, pageHead, frontTitle, nodes, nodesList, isDescriptionMeta, List.lookup]
  · simp [renderFront, pageHead, frontTitle, nodes, nodesList, isPreviewMeta, List.lookup]
  · simp [renderFront, pageHead, frontTitle, nodes, nodesList, isCardMeta, List.lookup]
  · simp [renderFront, pageHead, frontTitle, siteHeader, nodes, nodesList, isAbout, hasAttr, List.lookup,
      textContent, texts, textsList, concat]
  · rw [front_storyMarkers]
    exact storiesOk_map _ _ _ _ fun s _ => storyCard_fidelity f.fetchedAt s

theorem thread_ok (t : Thread) : ThreadOk t (renderThread t) := by
  have hmem : ∀ c ∈ CTree.itemsList t.comments, c ∈ (Page.thread t).items := by
    intro c hc; simp [Page.items, hc]
  have hcomments := CTree.nodesList_all_of_wrap (commonP (.thread t)) (· ∈ (Page.thread t).items)
    (wrapShape t.fetchedAt) (fun c ds hc hds => wrap_ok _ _ c ds hc rfl hds) t.comments hmem
  have hnav := siteHeader_ok (.thread t)
  have hfoot := footer_ok (.thread t)
  have hsmem : t.story ∈ (Page.thread t).items := by simp [Page.items]
  have hhead : (nodes (pageHead [displayTitle t.story, " | ", "HN, formally"])).all (commonP (.thread t)) = true := by
    apply pageHead_ok
    simp only [List.all_cons, List.all_nil, Bool.and_true, Bool.and_eq_true]
    exact ⟨textOk_derived _ _ _ hsmem (derived_displayTitle _ _), by apply textOk_fixed; hn_decide,
      by apply textOk_fixed; hn_decide⟩
  have hstory := storyHeader_ok (.thread t) t.fetchedAt t.story hsmem rfl
  have hnotice := truncationNotice_ok t
  have hall : (nodes (renderThread t)).all (commonP (.thread t)) = true := by
    unfold renderThread; hn_auto
  obtain ⟨hnodes, hlinks, hnamed, hlinkTags, htexts⟩ := all_commonP _ _ hall
  have hnoStory := CTree.nodesList_all_of_wrap (fun n => (n.attr "data-hn-story").isNone) (fun _ => True)
    (wrapShape t.fetchedAt) (fun c ds _ hds => wrap_noStory _ c ds hds) t.comments (fun _ _ => trivial)
  have htrees := CTree.treesOk_of_wrap t.fetchedAt (wrapShape t.fetchedAt) (wrap_tree t.fetchedAt)
    (wrap_fidelity t.fetchedAt) (wrap_marker t.fetchedAt) t.comments
  refine ⟨⟨⟨rfl, rfl, ?_, ?_, ?_, ?_, ?_, ?_, ?_, hnodes, hnamed, hlinkTags⟩, hlinks, htexts⟩, ?_, ?_, ?_⟩
  · simp [renderThread, pageHead, siteHeader, nodes, nodesList, isEl]
  · simp [renderThread, pageHead, nodes, nodesList, isEl, textContent, texts, textsList, concat]
    left; apply Nat.lt_add_left; decide +kernel
  · simp [renderThread, pageHead, nodes, nodesList, isCspMeta, List.lookup]
  · simp [renderThread, pageHead, nodes, nodesList, isDescriptionMeta, List.lookup]
  · simp [renderThread, pageHead, nodes, nodesList, isPreviewMeta, List.lookup]
  · simp [renderThread, pageHead, nodes, nodesList, isCardMeta, List.lookup]
  · simp [renderThread, pageHead, siteHeader, nodes, nodesList, isAbout, hasAttr, List.lookup,
      textContent, texts, textsList, concat]
  · have hm : storyMarkers (renderThread t) = [storyHeader t.fetchedAt t.story] := by
      simp [renderThread, pageHead, siteHeader, footer, a, storyMarkers, storyMarkersList, List.lookup,
        storyMarkersList_eq_nil _ hnoStory, storyHeader]
    rw [hm]
    exact ⟨storyHeader_fidelity _ _, trivial⟩
  · have hc : commentTree (renderThread t) = commentTreeList (renderComments t.fetchedAt t.comments) := by
      unfold renderThread pageHead siteHeader footer a storyHeader headline subline field
      cases t.story.text <;> cases t.story.url <;> cases t.story.score <;> cases t.story.author
        <;> cases t.story.time <;> cases t.story.descendants
        <;> rcases Decidable.em (t.story.type = .job) with hj | hj
        <;> simp only [hj, ite_true, ite_false]
      all_goals simp [commentTree, commentTreeList, List.lookup]
    rw [hc]
    exact htrees.2
  · intro h
    simp [renderThread, nodes, nodesList, truncationNotice_mem t h]

/-- THE THEOREM. -/
theorem render_ok : ∀ p : Page, Spec p (render p)
  | .front f => front_ok f
  | .thread t => thread_ok t

end Render
end HnFormal
