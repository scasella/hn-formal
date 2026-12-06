import HnFormal.Dom
/-!
# Serializer

`Dom → String`, with proofs that escaped text and attribute values contain
no `<` and no `"`, so the serialized bytes encode exactly the tree.
Strings are handled as `List Char` so that proofs are by list induction.
-/
namespace HnFormal
namespace Html

def escapeChar (c : Char) : List Char :=
  if c == '<' then "&lt;".toList
  else if c == '>' then "&gt;".toList
  else if c == '&' then "&amp;".toList
  else if c == '"' then "&quot;".toList
  else if c == '\'' then "&#39;".toList
  else [c]

def escapeList : List Char → List Char
  | [] => []
  | c :: cs => escapeChar c ++ escapeList cs

def escape (s : String) : String := String.ofList (escapeList s.toList)

theorem escapeChar_no_lt (c : Char) : '<' ∉ escapeChar c := by
  unfold escapeChar
  repeat' split
  all_goals first
    | decide
    | (rename_i h1 h2 h3 h4 h5; simp only [List.mem_singleton]; intro h; subst h; simp at h1)

theorem escapeChar_no_quote (c : Char) : '"' ∉ escapeChar c := by
  unfold escapeChar
  repeat' split
  all_goals first
    | decide
    | (rename_i h1 h2 h3 h4 h5; simp only [List.mem_singleton]; intro h; subst h; simp at h4)

theorem escapeList_no_lt (cs : List Char) : '<' ∉ escapeList cs := by
  induction cs with
  | nil => simp [escapeList]
  | cons c cs ih =>
    simp only [escapeList, List.mem_append, not_or]
    exact ⟨escapeChar_no_lt c, ih⟩

theorem escapeList_no_quote (cs : List Char) : '"' ∉ escapeList cs := by
  induction cs with
  | nil => simp [escapeList]
  | cons c cs ih =>
    simp only [escapeList, List.mem_append, not_or]
    exact ⟨escapeChar_no_quote c, ih⟩

/-- The two serializer guarantees, stated on strings. -/
theorem escape_no_lt (s : String) : '<' ∉ (escape s).toList := by
  simp only [escape, String.toList_ofList]; exact escapeList_no_lt _

theorem escape_no_quote (s : String) : '"' ∉ (escape s).toList := by
  simp only [escape, String.toList_ofList]; exact escapeList_no_quote _

def voidTags : List String := ["br", "meta", "link", "hr", "img", "input", "wbr"]

/-- Void elements cannot carry children (since `render` omits any closing tag
and child list for them). -/
def voidOk : Dom → Bool
  | .text _ => true
  | .el t _ cs => !voidTags.contains t || cs.isEmpty

def attrsToString (a : List (String × String)) : String :=
  String.join (a.map fun (k, v) => " " ++ k ++ "=\"" ++ escape v ++ "\"")

mutual
def render : Dom → String
  | .text s => escape s
  | .el t a cs =>
    if voidTags.contains t then "<" ++ t ++ attrsToString a ++ ">"
    else "<" ++ t ++ attrsToString a ++ ">" ++ renderList cs ++ "</" ++ t ++ ">"
def renderList : List Dom → String
  | [] => ""
  | d :: ds => render d ++ renderList ds
end

theorem voidOk_empty_of_void {t : String} {a : List (String × String)} {cs : List Dom}
    (h : voidOk (.el t a cs) = true) (hv : voidTags.contains t = true) : cs = [] := by
  simp only [voidOk, hv, Bool.not_true, Bool.false_or] at h
  exact List.isEmpty_iff.1 h

theorem render_el_eq_full {t : String} {a : List (String × String)} {cs : List Dom}
    (h : voidOk (.el t a cs) = true) (hcs : cs ≠ []) :
    render (.el t a cs) = "<" ++ t ++ attrsToString a ++ ">" ++ renderList cs ++ "</" ++ t ++ ">" := by
  have hnot : t ∉ voidTags := by
    intro hm
    have hv : voidTags.contains t = true := List.contains_iff_mem.2 hm
    exact hcs (voidOk_empty_of_void h hv)
  simp [render, hnot]

/-- If every node in `d` satisfies `voidOk`, no element's child list is ever
discarded by `Html.render`. -/
theorem render_no_discard (d : Dom) (h : (Dom.nodes d).all voidOk = true) :
    ∀ t a cs, .el t a cs ∈ Dom.nodes d →
      (voidTags.contains t = true → cs = [] ∧ renderList cs = "") ∧
      (cs ≠ [] → render (.el t a cs) = "<" ++ t ++ attrsToString a ++ ">" ++ renderList cs ++ "</" ++ t ++ ">") := by
  intro t a cs hmem
  have hok : voidOk (.el t a cs) = true := List.all_eq_true.1 h _ hmem
  refine ⟨fun hv => ?_, fun hcs => render_el_eq_full hok hcs⟩
  have hnil := voidOk_empty_of_void hok hv
  exact ⟨hnil, by simp [hnil, renderList]⟩

def document (d : Dom) : String := "<!doctype html>\n" ++ render d ++ "\n"

end Html
end HnFormal
