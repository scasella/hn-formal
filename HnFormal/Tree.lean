import Std.Data.HashSet
import HnFormal.Item
/-!
# Verified comment-tree assembly

Total, fuel-bounded builder replacing the earlier `partial` builder in
`Main.lean`, with machine-checked soundness:
1. Every item in the assembled `CTree` / forest came from `lookup` and has
   `type = .comment`.
2. `visited` grows monotonically, pre-visited ids are skipped, and when
   `lookup` keys match `Item.id`, no ancestor or duplicate id is ever
   re-entered (`Nodup` across the entire assembled forest and disjoint from
   the initial `visited` set).
-/
namespace HnFormal
namespace Tree

mutual
def buildTree (lookup : Nat → Option Item) : Nat → Std.HashSet Nat → Nat → Option CTree × Std.HashSet Nat
  | 0, vis, _ => (none, vis)
  | depth + 1, vis, id =>
    if vis.contains id then (none, vis)
    else match lookup id with
      | none => (none, vis)
      | some it =>
        if it.type != .comment then (none, vis.insert id)
        else
          let vis1 := vis.insert id
          let (kids, vis2) := buildForest lookup depth vis1 it.kids
          (some (.node it kids), vis2)
termination_by depth _ _ => (depth, 0)

def buildForest (lookup : Nat → Option Item) : Nat → Std.HashSet Nat → List Nat → List CTree × Std.HashSet Nat
  | _, vis, [] => ([], vis)
  | depth, vis, k :: ks =>
    let (t?, vis1) := buildTree lookup depth vis k
    let (rest, vis2) := buildForest lookup depth vis1 ks
    match t? with
    | some t => (t :: rest, vis2)
    | none => (rest, vis2)
termination_by depth _ ks => (depth, ks.length + 1)
end

mutual
theorem buildTree_vis_mono (lookup : Nat → Option Item) :
    ∀ (depth : Nat) (vis : Std.HashSet Nat) (id x : Nat),
      x ∈ vis → x ∈ (buildTree lookup depth vis id).2
  | 0, vis, id, x, hx => by simp [buildTree, hx]
  | depth + 1, vis, id, x, hx => by
    unfold buildTree
    split
    · exact hx
    · split
      · exact hx
      · split
        · exact Std.HashSet.mem_insert.2 (Or.inr hx)
        · exact buildForest_vis_mono lookup depth (vis.insert id) _ x (Std.HashSet.mem_insert.2 (Or.inr hx))
termination_by depth _ _ _ => (depth, 0)

theorem buildForest_vis_mono (lookup : Nat → Option Item) :
    ∀ (depth : Nat) (vis : Std.HashSet Nat) (ks : List Nat) (x : Nat),
      x ∈ vis → x ∈ (buildForest lookup depth vis ks).2
  | _, vis, [], x, hx => by simp [buildForest, hx]
  | depth, vis, k :: ks, x, hx => by
    unfold buildForest
    have hx1 := buildTree_vis_mono lookup depth vis k x hx
    cases ht : buildTree lookup depth vis k with
    | mk t? vis1 =>
      have hx1' : x ∈ vis1 := by simpa [ht] using hx1
      have hx2 := buildForest_vis_mono lookup depth vis1 ks x hx1'
      cases hr : buildForest lookup depth vis1 ks with
      | mk rest vis2 =>
        have hx2' : x ∈ vis2 := by simpa [hr] using hx2
        cases t? <;> simp [hr, hx2']
termination_by depth _ ks _ => (depth, ks.length + 1)
end

theorem buildTree_visited_skips (lookup : Nat → Option Item) :
    ∀ (depth : Nat) (vis : Std.HashSet Nat) (id : Nat),
      id ∈ vis → buildTree lookup depth vis id = (none, vis)
  | 0, vis, id, _ => by simp [buildTree]
  | depth + 1, vis, id, h => by
    have hc : vis.contains id = true := Std.HashSet.contains_iff_mem.2 h
    simp [buildTree, hc]

mutual
theorem buildTree_items_comment (lookup : Nat → Option Item) :
    ∀ (depth : Nat) (vis : Std.HashSet Nat) (id : Nat) (t : CTree) (vis' : Std.HashSet Nat),
      buildTree lookup depth vis id = (some t, vis') →
      ∀ c ∈ t.items, (∃ k, lookup k = some c) ∧ c.type = .comment
  | 0, vis, id, t, vis', h => by simp [buildTree] at h
  | depth + 1, vis, id, t, vis', h => by
    unfold buildTree at h
    split at h
    · simp at h
    · split at h
      · simp at h
      · rename_i it hlu
        split at h
        · simp at h
        · rename_i hnot
          have hty : it.type = .comment := by
            simpa [bne_iff_ne, ne_eq, Decidable.not_not] using hnot
          simp only [Prod.mk.injEq, Option.some.injEq] at h
          rcases h with ⟨rfl, _⟩
          intro c hc
          simp only [CTree.items, List.mem_cons] at hc
          rcases hc with rfl | hc
          · exact ⟨⟨id, hlu⟩, hty⟩
          · exact buildForest_items_comment lookup depth (vis.insert id) it.kids _ _ rfl c hc
termination_by depth _ _ _ _ => (depth, 0)

theorem buildForest_items_comment (lookup : Nat → Option Item) :
    ∀ (depth : Nat) (vis : Std.HashSet Nat) (ks : List Nat) (ts : List CTree) (vis' : Std.HashSet Nat),
      buildForest lookup depth vis ks = (ts, vis') →
      ∀ c ∈ CTree.itemsList ts, (∃ k, lookup k = some c) ∧ c.type = .comment
  | _, vis, [], ts, vis', h => by
    simp only [buildForest, Prod.mk.injEq] at h
    rcases h with ⟨rfl, _⟩
    simp [CTree.itemsList]
  | depth, vis, k :: ks, ts, vis', h => by
    unfold buildForest at h
    cases ht : buildTree lookup depth vis k with
    | mk t? vis1 =>
      cases hr : buildForest lookup depth vis1 ks with
      | mk rest vis2 =>
        simp only [ht, hr] at h
        cases t? with
        | none =>
          simp only [Prod.mk.injEq] at h
          rcases h with ⟨rfl, _⟩
          exact buildForest_items_comment lookup depth vis1 ks rest vis2 hr
        | some t =>
          simp only [Prod.mk.injEq] at h
          rcases h with ⟨rfl, _⟩
          intro c hc
          simp only [CTree.itemsList, List.mem_append] at hc
          rcases hc with hc | hc
          · exact buildTree_items_comment lookup depth vis k t vis1 ht c hc
          · exact buildForest_items_comment lookup depth vis1 ks rest vis2 hr c hc
termination_by depth _ ks _ _ => (depth, ks.length + 1)
end

private def treeInv (lookup : Nat → Option Item) (vis vis' : Std.HashSet Nat) (items : List Item) : Prop :=
  (∀ c ∈ items, lookup c.id = some c ∧ c.type = .comment) ∧
  (∀ c ∈ items, c.id ∉ vis ∧ c.id ∈ vis') ∧
  (items.map (·.id)).Nodup

mutual
theorem buildTree_sound (lookup : Nat → Option Item)
    (hid : ∀ k it, lookup k = some it → it.id = k) :
    ∀ (depth : Nat) (vis : Std.HashSet Nat) (id : Nat) (t : CTree) (vis' : Std.HashSet Nat),
      buildTree lookup depth vis id = (some t, vis') →
      treeInv lookup vis vis' t.items
  | 0, vis, id, t, vis', h => by simp [buildTree] at h
  | depth + 1, vis, id, t, vis', h => by
    unfold buildTree at h
    split at h
    · simp at h
    · rename_i hnotvis
      have hnotin : id ∉ vis := by
        intro hm
        have := Std.HashSet.contains_iff_mem.2 hm
        simp [this] at hnotvis
      split at h
      · simp at h
      · rename_i it hlu
        split at h
        · simp at h
        · rename_i hnot
          have hty : it.type = .comment := by
            simpa [bne_iff_ne, ne_eq, Decidable.not_not] using hnot
          have hitid : it.id = id := hid id it hlu
          simp only [Prod.mk.injEq, Option.some.injEq] at h
          rcases h with ⟨rfl, hvis'⟩
          have ih := buildForest_sound lookup hid depth (vis.insert id) it.kids
            (buildForest lookup depth (vis.insert id) it.kids).1
            (buildForest lookup depth (vis.insert id) it.kids).2 rfl
          obtain ⟨ih_lu, ih_vis, ih_nodup⟩ := ih
          have hself_vis1 : id ∈ vis.insert id := Std.HashSet.mem_insert.2 (Or.inl (beq_self_eq_true id))
          have hself_vis' : id ∈ vis' := by
            rw [← hvis']
            exact buildForest_vis_mono lookup depth (vis.insert id) it.kids id hself_vis1
          refine ⟨?_, ?_, ?_⟩
          · intro c hc
            simp only [CTree.items, List.mem_cons] at hc
            rcases hc with rfl | hc
            · exact ⟨by simpa [hitid] using hlu, hty⟩
            · exact ih_lu c hc
          · intro c hc
            simp only [CTree.items, List.mem_cons] at hc
            rcases hc with rfl | hc
            · exact ⟨by simpa [hitid] using hnotin, by simpa [hitid] using hself_vis'⟩
            · have hc1 := ih_vis c hc
              have hne : id ≠ c.id := by
                intro heq
                apply hc1.1
                rw [← heq]
                exact hself_vis1
              have hnot_vis : c.id ∉ vis := fun hm =>
                hc1.1 (Std.HashSet.mem_insert.2 (Or.inr hm))
              exact ⟨hnot_vis, by simpa [hvis'] using hc1.2⟩
          · simp only [CTree.items, List.map_cons, List.nodup_cons]
            refine ⟨?_, ih_nodup⟩
            intro hmem
            rw [List.mem_map] at hmem
            obtain ⟨c, hc, hcid⟩ := hmem
            have hc1 := ih_vis c hc
            apply hc1.1
            rw [hcid, hitid]
            exact hself_vis1
termination_by depth _ _ _ _ => (depth, 0)

theorem buildForest_sound (lookup : Nat → Option Item)
    (hid : ∀ k it, lookup k = some it → it.id = k) :
    ∀ (depth : Nat) (vis : Std.HashSet Nat) (ks : List Nat) (ts : List CTree) (vis' : Std.HashSet Nat),
      buildForest lookup depth vis ks = (ts, vis') →
      treeInv lookup vis vis' (CTree.itemsList ts)
  | _, vis, [], ts, vis', h => by
    simp only [buildForest, Prod.mk.injEq] at h
    rcases h with ⟨rfl, rfl⟩
    exact ⟨by simp [CTree.itemsList], by simp [CTree.itemsList], by simp [CTree.itemsList]⟩
  | depth, vis, k :: ks, ts, vis', h => by
    unfold buildForest at h
    cases ht : buildTree lookup depth vis k with
    | mk t? vis1 =>
      cases hr : buildForest lookup depth vis1 ks with
      | mk rest vis2 =>
        simp only [ht, hr] at h
        have hvis1_eq : (buildTree lookup depth vis k).2 = vis1 := by simp [ht]
        cases t? with
        | none =>
          simp only [Prod.mk.injEq] at h
          rcases h with ⟨rfl, rfl⟩
          have ih := buildForest_sound lookup hid depth vis1 ks rest vis2 hr
          refine ⟨ih.1, ?_, ih.2.2⟩
          intro c hc
          have hc1 := ih.2.1 c hc
          exact ⟨fun hm => hc1.1 (hvis1_eq ▸ buildTree_vis_mono lookup depth vis k c.id hm), hc1.2⟩
        | some t =>
          simp only [Prod.mk.injEq] at h
          rcases h with ⟨rfl, rfl⟩
          have ihT := buildTree_sound lookup hid depth vis k t vis1 ht
          have ihF := buildForest_sound lookup hid depth vis1 ks rest vis2 hr
          have hvis2_eq : (buildForest lookup depth vis1 ks).2 = vis2 := by simp [hr]
          refine ⟨?_, ?_, ?_⟩
          · intro c hc
            simp only [CTree.itemsList, List.mem_append] at hc
            rcases hc with hc | hc
            · exact ihT.1 c hc
            · exact ihF.1 c hc
          · intro c hc
            simp only [CTree.itemsList, List.mem_append] at hc
            rcases hc with hc | hc
            · have hc1 := ihT.2.1 c hc
              exact ⟨hc1.1, hvis2_eq ▸ buildForest_vis_mono lookup depth vis1 ks c.id hc1.2⟩
            · have hc1 := ihF.2.1 c hc
              exact ⟨fun hm => hc1.1 (hvis1_eq ▸ buildTree_vis_mono lookup depth vis k c.id hm), hc1.2⟩
          · simp only [CTree.itemsList, List.map_append]
            rw [List.nodup_append]
            refine ⟨ihT.2.2, ihF.2.2, ?_⟩
            intro x hx y hy hxy
            rw [List.mem_map] at hx hy
            obtain ⟨c1, hc1, rfl⟩ := hx
            obtain ⟨c2, hc2, rfl⟩ := hy
            have h1 := (ihT.2.1 c1 hc1).2
            have h2 := (ihF.2.1 c2 hc2).1
            rw [hxy] at h1
            exact h2 h1
termination_by depth _ ks _ _ => (depth, ks.length + 1)
end

/-- Cycle-cutting soundness for a built node: no descendant item can share the
parent comment's `id`. -/
theorem buildTree_no_ancestor_reentry (lookup : Nat → Option Item)
    (hid : ∀ k it, lookup k = some it → it.id = k)
    {depth : Nat} {vis vis' : Std.HashSet Nat} {id : Nat} {c : Item} {kids : List CTree}
    (h : buildTree lookup depth vis id = (some (.node c kids), vis')) :
    ∀ d ∈ CTree.itemsList kids, d.id ≠ c.id := by
  have ⟨_, _, hnodup⟩ := buildTree_sound lookup hid depth vis id (.node c kids) vis' h
  simp only [CTree.items, List.map_cons, List.nodup_cons, List.mem_map] at hnodup
  intro d hd heq
  apply hnodup.1
  exact ⟨d, hd, heq⟩

end Tree
end HnFormal
