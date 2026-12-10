import Lean

namespace Grapheme

inductive GCB where
  | other | cr | lf | control | extend | zwj | ri | prepend | spacingMark
  | l | v | t | lv | lvt
  deriving BEq, DecidableEq, Repr, ReflBEq, LawfulBEq

inductive InCB where
  | none | linker | consonant | extend
  deriving BEq, DecidableEq, Repr, ReflBEq, LawfulBEq

/-- The combined property classes in the Unicode 18.0 tries. -/
inductive Symbol where
  | other | cr | lf | control | extend | ri | prepend | spacingMark
  | l | v | t | lv | lvt | pict | linker | extendLinker | consonant
  | extendInCB | zwj
  deriving BEq, DecidableEq, Repr, ReflBEq, LawfulBEq

def Symbol.gcb : Symbol → GCB
  | .other | .pict | .linker | .consonant => .other
  | .cr => .cr
  | .lf => .lf
  | .control => .control
  | .extend | .extendLinker | .extendInCB => .extend
  | .ri => .ri
  | .prepend => .prepend
  | .spacingMark => .spacingMark
  | .l => .l
  | .v => .v
  | .t => .t
  | .lv => .lv
  | .lvt => .lvt
  | .zwj => .zwj

def Symbol.incb : Symbol → InCB
  | .linker | .extendLinker => .linker
  | .consonant => .consonant
  | .extendInCB | .zwj => .extend
  | _ => .none

def Symbol.pictographic (a : Symbol) : Bool := a == .pict

def GCB.controlLike (a : GCB) : Bool := a == .cr || a == .lf || a == .control

/-- Rules GB3–GB9b in priority order. None leaves the decision to GB9c–GB999. -/
def localBreak (a b : GCB) : Option Bool :=
  if a == .cr && b == .lf then some false
  else if a.controlLike || b.controlLike then some true
  else if a == .l && (b == .l || b == .v || b == .lv || b == .lvt) then some false
  else if (a == .lv || a == .v) && (b == .v || b == .t) then some false
  else if (a == .lvt || a == .t) && b == .t then some false
  else if b == .extend || b == .zwj || b == .spacingMark then some false
  else if a == .prepend then some false
  else none

-- The left prefix is written closest to the boundary first.
def linkerSuffix : List Symbol → Bool
  | [] => false
  | a :: as => a.incb == .linker || (a.incb == .extend && linkerSuffix as)

def pictSuffix : List Symbol → Bool
  | [] => false
  | a :: as => a.pictographic || (a.gcb == .extend && pictSuffix as)

def emojiSuffix : List Symbol → Bool
  | [] => false
  | a :: as => a.gcb == .zwj && pictSuffix as

def oddRIs : List Symbol → Bool
  | [] => false
  | a :: as => a.gcb == .ri && !oddRIs as

/-- UAX #29 rev. 49, extended grapheme clusters, GB1 and GB3–GB999.
GB2 is the end of the last cluster and needs no decision on a right symbol. -/
def specBreak (left : List Symbol) (right : Symbol) : Bool :=
  match left with
  | [] => true
  | a :: _ => (localBreak a.gcb right.gcb).getD
      (!(right.incb == .consonant && linkerSuffix left ||
         right.pictographic && emojiSuffix left ||
         right.gcb == .ri && oddRIs left))

structure Forward where
  previous : Option Symbol
  linker : Bool
  pict : Bool
  emoji : Bool
  oddRI : Bool
  deriving BEq, DecidableEq, Repr, ReflBEq, LawfulBEq

def forwardState (left : List Symbol) : Forward :=
  ⟨left.head?, linkerSuffix left, pictSuffix left, emojiSuffix left, oddRIs left⟩

def Forward.push (s : Forward) (a : Symbol) : Forward :=
  ⟨some a,
    a.incb == .linker || (a.incb == .extend && s.linker),
    a.pictographic || (a.gcb == .extend && s.pict),
    a.gcb == .zwj && s.pict,
    a.gcb == .ri && !s.oddRI⟩

def Forward.breakBefore (s : Forward) (b : Symbol) : Bool :=
  match s.previous with
  | none => true
  | some a => (localBreak a.gcb b.gcb).getD
      (!(b.incb == .consonant && s.linker ||
         b.pictographic && s.emoji ||
         b.gcb == .ri && s.oddRI))

def Forward.step (s : Forward) (a : Symbol) : Forward × Bool :=
  (s.push a, s.breakBefore a)

theorem forward_step (left : List Symbol) (a : Symbol) :
    (forwardState left).step a = (forwardState (a :: left), specBreak left a) := by
  cases left <;> rfl

inductive Reverse where
  | join | split | linker | emoji | pict | riEven | riOdd
  deriving BEq, DecidableEq, Repr

def Reverse.step (s : Reverse) (a : Symbol) : Reverse :=
  match s with
  | .join => .join
  | .split => .split
  | .linker =>
    if a.incb == .linker then .join else if a.incb == .extend then .linker else .split
  | .emoji => if a.gcb == .zwj then .pict else .split
  | .pict =>
    if a.pictographic then .join else if a.gcb == .extend then .pict else .split
  | .riEven => if a.gcb == .ri then .riOdd else .split
  | .riOdd => if a.gcb == .ri then .riEven else .join

def Reverse.finish : Reverse → Bool
  | .join | .riOdd => false
  | _ => true

def Reverse.run (s : Reverse) (left : List Symbol) : Bool :=
  (left.foldl Reverse.step s).finish

def reverseStart (a b : Symbol) : Reverse :=
  match localBreak a.gcb b.gcb with
  | some false => .join
  | some true => .split
  | none =>
    let s : Reverse := match b with
      | .consonant => .linker
      | .pict => .emoji
      | .ri => .riEven
      | _ => .split
    s.step a

/-- Meaning of a pending reverse state on the part of the left prefix still unread. -/
def Reverse.pendingBreak (s : Reverse) (left : List Symbol) : Bool :=
  match s with
  | .join => false
  | .split => true
  | .linker => !linkerSuffix left
  | .emoji => !emojiSuffix left
  | .pict => !pictSuffix left
  | .riEven => !oddRIs left
  | .riOdd => oddRIs left

theorem reverse_step (s : Reverse) (a : Symbol) (as : List Symbol) :
    (s.step a).pendingBreak as = s.pendingBreak (a :: as) := by
  cases s <;> cases a <;>
    simp [Reverse.step, Reverse.pendingBreak, linkerSuffix, emojiSuffix, pictSuffix,
      oddRIs, Symbol.incb, Symbol.gcb, Symbol.pictographic]

theorem reverse_run (s : Reverse) (left : List Symbol) :
    s.run left = s.pendingBreak left := by
  induction left generalizing s with
  | nil => cases s <;> rfl
  | cons a as ih =>
    change (s.step a).run as = s.pendingBreak (a :: as)
    rw [ih, reverse_step]

theorem reverse_break (a b : Symbol) (left : List Symbol) :
    (reverseStart a b).run left = specBreak (a :: left) b := by
  rw [reverse_run]
  simp only [reverseStart, specBreak]
  generalize localBreak a.gcb b.gcb = decision
  cases decision with
  | some decision => cases decision <;> rfl
  | none =>
    rw [reverse_step]
    cases b <;>
      simp [Reverse.pendingBreak, Symbol.incb, Symbol.pictographic, Symbol.gcb,
        show (InCB.none == InCB.consonant) = false by rfl,
        show (Symbol.consonant == Symbol.pict) = false by rfl,
        show (GCB.other == GCB.ri) = false by rfl]

/-- Queries inside a single RI run toggle as the left prefix loses one RI. -/
theorem ri_break_toggle (a : Symbol) (left : List Symbol) (h : a.gcb = .ri) :
    Reverse.riEven.pendingBreak (a :: left) = !Reverse.riEven.pendingBreak left := by
  simp [Reverse.pendingBreak, oddRIs, h]

def forwardScan (s : Forward) (input : List Symbol) : List Bool :=
  match input with
  | [] => []
  | a :: as => s.breakBefore a :: forwardScan (s.push a) as

def specScan (left input : List Symbol) : List Bool :=
  match input with
  | [] => []
  | a :: as => specBreak left a :: specScan (a :: left) as

theorem forward_scan (left input : List Symbol) :
    forwardScan (forwardState left) input = specScan left input := by
  induction input generalizing left with
  | nil => rfl
  | cons a as ih =>
    have step := forward_step left a
    simp only [Forward.step, Prod.mk.injEq] at step
    simp [forwardScan, specScan, step.1, step.2, ih]

def reverseScan : List Symbol → List Bool
  | [] => []
  | [_] => [true]
  | b :: a :: as => (reverseStart a b).run as :: reverseScan (a :: as)

theorem specScan_append (left input : List Symbol) (b : Symbol) :
    specScan left (input ++ [b]) =
      specScan left input ++ [specBreak (input.reverse ++ left) b] := by
  induction input generalizing left with
  | nil => rfl
  | cons a as ih => simp [specScan, ih, List.reverse_cons, List.append_assoc]

theorem reverse_scan (input : List Symbol) :
    reverseScan input = (specScan [] input.reverse).reverse := by
  match input with
  | [] => rfl
  | [_] => rfl
  | b :: a :: as =>
    calc
      _ = specBreak (a :: as) b :: reverseScan (a :: as) := by
        rw [reverseScan, reverse_break]
      _ = _ := by
        rw [reverse_scan (a :: as)]
        simp only [List.reverse_cons (as := a :: as), specScan_append,
          List.append_nil, List.reverse_reverse, List.reverse_append, List.reverse_singleton,
          List.singleton_append]
termination_by input.length

theorem scans_agree (input : List Symbol) :
    reverseScan input.reverse = (forwardScan (forwardState []) input).reverse := by
  rw [reverse_scan, List.reverse_reverse, forward_scan]

def symbols : Array Symbol :=
  #[.other, .cr, .lf, .control, .extend, .ri, .prepend, .spacingMark,
    .l, .v, .t, .lv, .lvt, .pict, .linker, .extendLinker, .consonant, .extendInCB, .zwj]

def GCB.mask : GCB → Nat
  | .other => 0
  | .cr => 1
  | .lf => 2
  | .control => 4
  | .extend => 8
  | .zwj => 16
  | .ri => 32
  | .prepend => 64
  | .spacingMark => 128
  | .l => 256
  | .v => 512
  | .t => 1024
  | .lv => 2048
  | .lvt => 4096

def InCB.mask : InCB → Nat
  | .none => 0
  | .linker => 16384
  | .consonant => 32768
  | .extend => 65536

def Symbol.mask (a : Symbol) : Nat :=
  a.gcb.mask + a.incb.mask + (if a.pictographic then 8192 else 0)

-- The two terminal states use the boundary bit as their table index.
def reverseStates : Array Reverse := #[.join, .split, .linker, .emoji, .pict, .riEven, .riOdd]

def stateIndex [BEq α] (states : Array α) (s : α) : IO Nat :=
  match states.idxOf? s with
  | some i => pure i
  | none => throw (IO.userError "Automaton is missing a state")

-- Enumerate states reachable from the empty prefix. There are at most
-- (symbols.size + 1) * 16 states, including the optional previous symbol.
def forwardStates : Array Forward := Id.run do
  let mut states := #[forwardState []]
  for i in [:((symbols.size + 1) * 16)] do
    let some s := states[i]? | break
    for a in symbols do
      let next := s.push a
      unless states.contains next do
        states := states.push next
  return states

def forwardTransitions : Array (Array (Nat × Bool)) :=
  forwardStates.map fun s => symbols.map fun a =>
    (forwardStates.idxOf (s.push a), s.breakBefore a)

/-- Assign equal signatures to the same class, in first-appearance order. -/
def groupRows [BEq α] (rows : Array α) : Array Nat × Array Nat := Id.run do
  let mut signatures := #[]
  let mut groups := #[]
  let mut representatives := #[]
  for i in [:rows.size] do
    let some row := rows[i]? | break
    let group := signatures.idxOf row
    if group == signatures.size then
      signatures := signatures.push row
      representatives := representatives.push i
    groups := groups.push group
  return (groups, representatives)

-- Refine states by the boundary bit and destination class for every symbol.
def minimizedForward : Array Nat × Array (Array (Nat × Bool)) := Id.run do
  let mut groups := Array.replicate forwardTransitions.size 0
  let mut representatives := #[0]
  for _ in [:forwardTransitions.size] do
    let signatures := forwardTransitions.map (·.map fun (next, boundary) =>
      (groups[next]?.getD 0, boundary))
    let (next, reps) := groupRows signatures
    representatives := reps
    if groups == next then break
    groups := next
  let rows := representatives.map fun i =>
    (forwardTransitions[i]?.getD #[]).map fun (next, boundary) =>
      (groups[next]?.getD 0, boundary)
  return (groups, rows)

def compactIndex (s : Forward) : Nat :=
  minimizedForward.1[forwardStates.idxOf s]?.getD 0

def compactStep (index : Nat) (a : Symbol) : Nat × Bool :=
  let row := minimizedForward.2[index]?.getD #[]
  row[symbols.idxOf a]?.getD (0, true)

theorem symbols_complete (a : Symbol) : a ∈ symbols := by
  cases a <;> exact Array.contains_iff_mem.mp (by decide +kernel)

theorem compact_initial : forwardState [] ∈ forwardStates ∧ compactIndex (forwardState []) = 0 := by
  exact ⟨Array.contains_iff_mem.mp (by decide +kernel), by decide +kernel⟩

set_option maxRecDepth 8192 in
set_option maxHeartbeats 2000000 in
theorem compact_checked :
    forwardStates.all (fun s => symbols.all fun a =>
      forwardStates.contains (s.push a) &&
        (compactStep (compactIndex s) a == (compactIndex (s.push a), s.breakBefore a))) = true := by
  decide +kernel

def compactScan (index : Nat) (input : List Symbol) : List Bool :=
  match input with
  | [] => []
  | a :: as =>
    let (next, boundary) := compactStep index a
    boundary :: compactScan next as

theorem compact_scan (s : Forward) (input : List Symbol) (h : s ∈ forwardStates) :
    compactScan (compactIndex s) input = forwardScan s input := by
  induction input generalizing s with
  | nil => rfl
  | cons a as ih =>
    have checked := (Array.all_eq_true_iff_forall_mem.mp compact_checked) s h
    have step := (Array.all_eq_true_iff_forall_mem.mp checked) a (symbols_complete a)
    have ⟨reachable, same⟩ := Bool.and_eq_true_iff.mp step
    simp only [compactScan, forwardScan, beq_iff_eq.mp same]
    rw [ih (s.push a) (Array.contains_iff_mem.mp reachable)]

theorem compact_scan_spec (input : List Symbol) : compactScan 0 input = specScan [] input := by
  rw [← compact_initial.2, compact_scan _ _ compact_initial.1, forward_scan]

def exportTables : IO Lean.Json := do
  let forward := minimizedForward.2
  let reversePair ← symbols.mapM fun right => symbols.mapM fun left =>
    stateIndex reverseStates (reverseStart left right)
  let reverseStep ← reverseStates.mapM fun s => symbols.mapM fun a =>
    stateIndex reverseStates (s.step a)
  return Lean.Json.mkObj [
    ("masks", Lean.toJson (symbols.map Symbol.mask)),
    ("forward", Lean.toJson forward),
    ("reversePair", Lean.toJson reversePair),
    ("reverseStep", Lean.toJson reverseStep),
    ("reverseFinish", Lean.toJson (reverseStates.map Reverse.finish)),
    ("riOdd", Lean.toJson (← stateIndex reverseStates .riOdd))]

end Grapheme

def main : IO Unit := do
  IO.println (← Grapheme.exportTables).compress
