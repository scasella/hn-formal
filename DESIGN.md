# hn-formal: design decisions

> **Navigation:** [README](README.md) · [Live Site](https://scasella.github.io/hn-formal/) · [Loop Dashboard (`/loop/`)](https://scasella.github.io/hn-formal/loop/) · [Spec (`Spec.lean`)](HnFormal/Spec.lean) · [Interface Contract](CONTRACT.md) · [Orchestrator CLI](orchestrator/README.md)
>
> *This document captures the architectural thesis, two-tier verification boundary, trusted computing base, and chronological build log from v0 through Spec v4 & Loop v2. For a quick tour, start at [README.md](README.md).*

Status: agreed in grilling session, 2026-10-08. v0 built the same day; see
"What the build changed" at the end.

## The claim

"HN, formally" is an unofficial, read-only rendering of the Hacker News front
page and its 30 discussion threads, produced by a renderer that is **proven in
Lean 4 to render every possible HN API input correctly**, redesigned
autonomously by an LLM loop, and released without human review whenever a
candidate passes.

Two tiers, labeled honestly on the site:

- **Tier 1, proven (Lean kernel, no `native_decide`, no extra axioms):**
  structure (30 items, API rank order, each item's title/url/domain/points/
  author/age/comments link, "More" link), full comment tree at any depth with
  parent/child nesting preserved (and total, cycle-cutting comment-tree
  assembly proven in `HnFormal/Tree.lean`), data fidelity to the API,
  landmark/heading/link-name structure, void-element childlessness and HTML5
  nesting rules (`<p>`, `<a>`, `<details open><summary>`), valid URL gating
  (`Sanitize.validUrl` + `Spec.titleHref` fallback), no injection (verified
  allowlist parser for the API's HTML fragment: p, a, i, code, pre, br,
  entities, unwrapping nested `<a>`), **content gate** (every text node in the
  rendered tree is a substring of the API payload or a member of the fixed
  allowlist of nav/footer strings), and a proven DOM-to-HTML serializer so
  the bytes encode exactly the proven tree.
- The Item type covers all five API types (job, story, comment, poll,
  pollopt) with optional fields; `topstories` includes jobs (no `by`, `score`,
  `descendants`) and occasionally polls (`parts`). The proof quantifies over
  all of them.
- **Tier 2, checked per release in a browser:** contrast ratio, reflow at
  375px, vnu validation, axe, CSP simulation, layout visibility and reading
  order (`layout.js`). Never called "proven".

Trusted base, published on the site: the Lean kernel (checks the proof), the
Lean compiler and runtime (the kernel checks the proof about the source; the
compiled binary is what produces the bytes), Lean's JSON decoder into the
Item type and `Std.HashMap`, the fetcher, GitHub Actions, the OS. Everything
else is proven.

Public fidelity claim: faithful to `topstories[0:30]` and `item/{id}` at render
time. Not a claim about matching HN's displayed order (it drifts).

## What is fixed and what is free

- Fixed: data, semantics, link behavior, accessibility structure.
- Free: everything else. The LLM may drop the list metaphor entirely.
- Design unit the loop may edit: `Render.lean` + `style.css`. Nothing else.
  CI fails on any diff outside those paths.
- No JS (CSP `script-src 'none'`), no external origins, fonts from a fixed
  self-hosted allowlist. A CI lint on `style.css` rejects any non-empty
  `content:` string (pseudo-element text would bypass the proven DOM) and any
  `url(` outside the font allowlist. Interactive affordances (vote, reply, login,
  collapse, new/ask/show/jobs) are links to news.ycombinator.com.
- Spec is human-authored (`Spec.lean`), frozen per version, LLM read-only.
  Spec changes: PR, version bump, baseline re-run, re-verify prior releases.

## The loop

- Model: `claude-haiku-5-5` via the Anthropic SDK (TypeScript orchestrator).
  Keep the cached prefix (spec + library + instructions) under 100K tokens.
  No server-side refusal fallback exists on Haiku; handle `stop_reason`.
- Per run: 16 candidates in parallel (a 16-job Actions matrix), each up to 6
  repair rounds fed by Lean and Tier-2 error output. Strict $3.00/day run cap
  ($0.20 reserved in `FINALS_CAP_USD` for pairwise finals judging, leaving
  $0.175/candidate across 16 candidates; `MAX_CALLS = 128`, pre-call reserves
  and dynamic `max_tokens` clamping prevent in-flight overshoots).
- Cadence: one redesign run per day. Spend caps: $3/run, $90/month,
  enforced in the orchestrator and again by a dedicated Console workspace
  limit. Auth: Workload Identity Federation from GitHub Actions OIDC (was
  an `ANTHROPIC_API_KEY` secret until 2026-10-23).
- Release: among tier-1 and tier-2 passers, a vision judge
  (`claude-haiku-5-5`, scoring Playwright screenshots from the same tier-2
  run) scores each passer, and when >= 2 passers have screenshots, a
  single-elimination pairwise comparative finals bracket (`judgePairwise`, top
  `min(4, passers.length)` finalists) selects the release winner; otherwise
  the top scalar score ships. The judge never blocks. All passers go in
  the gallery. The judge scores adherence to the brief (40%), novelty
  against the current live site (30%) and craft (30%); ties go to novelty,
  then to a changed DOM. This replaced a restraint-rewarding rubric after
  three identical broadsheet releases in a row (2026-10-09).
- Creativity levers: briefs are paragraphs with one required structural move
  that the orchestrator verifies in the rendered HTML, and rotate across slots
  by day with cooldown exclusion of up to 4 recent distinct winners (20 briefs
  minus 4 on cooldown = 16 active briefs, 1-to-1 across the 16 slots); a
  candidate that passes with an unchanged DOM or without its brief's move is
  sent back during its first two rounds, with the passing version kept as a
  fallback; the prompt's worked example is the fixed plain human renderer, not
  the last winner; the brief block lists the last five releases as designs
  not to repeat and round 1 shows the live site's screenshot; generation runs
  at effort xhigh.
- Failure: cap exhausted with no passer means no release, prior build stays,
  run logged publicly as failed.
- Guardrails: spend cap, iteration cap, kill switch, one-command rollback to
  any prior release, content gate (no copy beyond API data plus a fixed
  allowlist of nav/footer strings).

## Data and deployment

- Source: HN Firebase API only (`/v0/topstories`, `/v0/item/{id}`). Item JSON
  cached by id with short TTL so refreshes are mostly delta; the cache lives
  on a `data` branch the refresh job commits to (actions/cache evicts after
  7 days and is not a store). Comment trees
  fetched to a declared practical cap; the proof covers arbitrary depth.
- Refresh: every 15 minutes, static regeneration by the compiled Lean binary.
  The proven program is exactly what produced the bytes.
- Hosting: GitHub Actions + GitHub Pages at the default URL. Lean via
  lean-action with `.lake` cache, wrapped in `.github/actions/setup-lean`,
  which retries flaky toolchain downloads (never a failing build).
- Baseline check against real HN: manual workflow only, once per spec
  version, fetched HTML committed as a timestamped fixture. Never scheduled.

## Public face

- The clone, plus a fixed human-designed dashboard: releases, Lean output,
  axe reports, judge scores, diffs, failed runs, spec version, trusted-base
  list.
- Name: hn-formal. Site title "HN, formally". Footer: unofficial, not
  affiliated with Y Combinator; link to the original on every page; no Y logo.
- Repo: public from the first commit, Apache-2.0.

## Known risks accepted

- Haiku 5.5 may close fewer Lean proofs per attempt than Opus; volume is the
  bet. Escalation to Opus for stuck proofs was considered and declined.
- Correct-but-ugly releases will happen and are part of the premise.
- `topstories` drift means the page is never byte-identical to HN's order.
- GitHub scheduled workflows are best-effort (often late) and are disabled in
  a public repo after 60 days without commits. Daily releases and data-branch
  commits keep it alive; a failed-run commit covers days with no passer.

## What the build changed (2026-10-08)

Writing the proof forced four spec decisions that the grilling did not reach:

- **Blank titles and authors.** The API can return a blank title or author.
  An anchor with blank text violates the accessibility rule, so the spec now
  requires `displayTitle` / `displayUser` (the value, or "untitled" /
  "anonymous" when blank). Both are listed as derived text.
- **No string concatenation in text nodes.** The content gate checks each
  text node; a renderer that wants "Title | HN, formally" emits adjacent
  text nodes, which serialize to the same bytes. Documented in Spec.lean.
- **Blank-text links in comments.** A user comment can contain
  `<a href="…"></a>`. The sanitizer gives such links the fixed text "link"
  and unwraps links with unsafe schemes into a `span`; its theorem now
  guarantees every emitted anchor is named.
- **Href percent-encoding.** A real comment contained a URL with `[`, which
  the HTML validator rejects. The sanitizer and `titleHref` percent-encode
  characters that are not URL code points. The public claim is "faithful to
  the API, with hrefs percent-encoded where the URL standard requires it".
  `#` counts too: only the first one (the fragment delimiter) is kept, later
  ones become `%23`. A story link with two `#` failed vnu in every candidate
  of three redesign runs (2026-10-13, 10-29, 11-02). Not fixable by encoding,
  and so still open: a story URL whose host is invalid (`https://1234.5`).

Proof engineering facts the loop depends on: `Render.lean` must start with
`set_option maxHeartbeats 2000000` and `set_option maxRecDepth 4096`; the
library tactic `hn_auto` discharges all-nodes goals; `hn_decide` is kernel
`decide` restricted to closed goals; `native_decide` is rejected by the axiom
check. A full `lake build` of a candidate takes about 45 s on a laptop.

## Spec version 2 (2026-10-09)

Every page carries a one-sentence explanation as a single text node in an
element marked `data-hn="about"`, placement free:

> An AI redesigns the Hacker News front page every night. Each design is
> proven in Lean 4 to render the data correctly before it ships, with no
> human review.

Requested by the user; made a spec requirement so no redesign can drop it.

## Spec version 3 (2026-10-10)

Every page carries three fixed metas so a shared link unfurls and a search
result has a description: `meta[name=description]` with the about sentence,
`meta[property=og:image]` with `Spec.previewHref` (a fixed absolute URL that
`build-site.sh` serves the current release's 1280x670 screenshot at), and
`meta[name=twitter:card]` = `summary_large_image`. Attribute values were
already free, so the metas were always allowed; v3 makes them required so
no redesign can drop them. No link rules changed: no canonical link (it
would need a per-page href and real proof work for little gain on a site
with one URL per page).

Consequence: `Render.lean` in every release before v3 does not prove under
v3, so `rollback` to one of them breaks the build; `rollback` warns when the
target's `specVersion` is older than the current spec. The baseline check
(`baseline.yml`, manual; CONTRACT "Baseline check") was run once for v3 on
2026-10-10 (fixture `fixtures/baseline/20261010-110651`): 30 stories and 30
threads, no FAIL; every title, author and comment parent matched. The only
systematic difference is `Spec.domainOf`, which keeps the host where HN
strips subdomains (`news.vt.edu` -> `vt.edu`) and appends a path on
multi-user hosts (`twitter.com/user`); left as is, since HN's rule needs a
host list and the spec's rule is stated and proven.
Like v2, this went to main directly as a `[human]` commit with the full
local check (both renderers build, selftest, axiom check).

## Spec version 4 and Loop v2 (2026-12-06)

Spec v4 closes the remaining formal soundness holes, moves comment-tree
assembly into Tier 1, and unlocks collapsible threads and multi-tier front-page
slicing:

- **Void-element soundness & HTML5 nesting (`Html.lean`, `Spec.lean`, `Sanitize.lean`):**
  `Spec.nodeOk` enforces `Html.voidOk` (void tags carry empty child lists, with
  `Html.render_no_discard` proving `Html.render` never drops a child list),
  forbids block-level direct children inside `<p>`, forbids `<a>` or
  `<details>` directly inside `<a>` (with `Sanitize.Frag.toDomAt` unwrapping
  any nested `Frag.a` into `<span>`), and requires every `<details>` element to
  carry `open` with `<summary>` as its first child.
- **Malformed upstream URL validation (`Sanitize.lean`, `Spec.lean`):**
  a total, kernel-decidable `Sanitize.validUrl` check replaces the earlier
  prefix-only `hrefOk`, validating `http://`/`https://` hosts (IPv4 octets,
  bracketed IPv6, valid DNS/IDN labels with non-numeric TLD, ports `1..65535`)
  and `mailto:local@domain`. `Spec.titleHref` falls back to `itemHref s.id`
  when an upstream story URL fails `Sanitize.hrefOk` (closing the `https://1234.5`
  and `http://%5C*.localhost:8080` `fail:vnu` hole from the four historical
  `no-passer` runs).
- **Collapsible threads, ranks, and multi-tier slicing (`Spec.lean`, `Lemmas.lean`):**
  `<details>` and `<summary>` are allowlisted (`<details open><summary>` is
  showcased by the live renderer), `Spec.fixedText` adds `"1".."30"`,
  `"01".."30"`, `"#1".."#30"`, `"collapse"`, `"expand"`, `"toggle"`, and
  `"replies"`, and `Lemmas.lean` provides `storiesOk_take_drop` /
  `storiesOk_take_drop3` and `storyMarkers_take_drop` / `storyMarkers_take_drop3`
  for multi-section layouts such as `editorial magazine`.
- **Verified comment-tree assembly (`HnFormal/Tree.lean`):** replaces the
  trusted `partial def tree` in `Main.lean` with total, fuel-bounded
  `Tree.buildTree` / `Tree.buildForest`, proving every assembled item comes
  from `lookup` with `.type = .comment`, `visited` grows monotonically, and
  no ancestor or duplicate id is ever re-entered.
- **Tier-2 `layout` check (`orchestrator/src/browser/layout.js`):** checks at
  both 1280px and 375px that every `[data-hn-story]`, `[data-hn="title"]`,
  `[data-hn="about"]`, and `[data-hn-comment]` is visible (not `display: none`
  or `visibility: hidden`, effective `opacity > 0.1`, box `>= 2x2px`) and
  that front-page stories flow in monotonic visual reading order with `<= 25%`
  bounding-box overlap.
- **Loop v2 (`$3/day` budget, cooldown briefs, pairwise finals):** lowers
  defaults to `RUN_CAP_USD=3`, `MONTH_CAP_USD=90`, `MAX_CALLS=128`,
  `--rounds 6` with `$0.20` `FINALS_CAP_USD` reserve, `$0.175` per candidate,
  pre-call spend reserves, and dynamic `max_tokens` clamping; excludes up to
  4 distinct recent winning briefs on cooldown (`briefFor`); and runs a
  single-elimination pairwise finals bracket (`judgePairwise`) among up to the
  top 4 passers.

