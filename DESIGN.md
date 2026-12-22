# Architecture & Design Philosophy

[README](README.md) · [Interface Reference (`CONTRACT.md`)](CONTRACT.md) · [Orchestrator Guide](orchestrator/README.md) · [Lean Specification (`Spec.lean`)](HnFormal/Spec.lean) · [Live Site](https://scasella.github.io/hn-formal/) · [Loop Dashboard (`/loop/`)](https://scasella.github.io/hn-formal/loop/)

---

## 1. The thesis

Most AI-generated software sits at one of two extremes: either a human reviews every diff before it ships, or an automated loop ships unreviewed output and hopes tests catch regressions. Tests only check finitely many examples. When an AI rewrites a program from scratch every night, edge cases that don't happen to appear in tonight's test payload—a job posting with no author or comment count, a 40-level comment thread, an empty `<a>` tag inside a user's comment, a poll, or a malformed URL—slip right through.

`hn-formal` explores a third option: **unconstrained generative design inside a formally verified boundary**.

Every night, sixteen language-model candidates redesign the Hacker News front page and discussion threads from scratch. Nobody reviews the winner before it deploys. Instead, the specification of what makes a Hacker News page *faithful and safe* is frozen in Lean 4 ([`HnFormal/Spec.lean`](HnFormal/Spec.lean)), and every candidate must deliver both a working renderer and a machine-checked mathematical proof (`render_ok`) that its renderer satisfies the specification for **every possible input**.

---

## 2. Separating what is fixed from what is free

The central design problem is pinning down *meaning* without pinning down *appearance*. If the specification dictated a `<ol>` list of two-line rows, every nightly redesign would just be a CSS theme swap.

Instead, `Spec.lean` separates data semantics from DOM geometry:

- **What is fixed:**
  - All front-page stories appear in API rank order, each carrying its title, target URL, domain, score, author, relative age, and thread link (omitted for job listings, which have no discussion thread on HN).
  - Thread pages render the lead item (including `Ask HN` body text when present) and its entire comment forest to arbitrary depth, preserving exact parent-child nesting.
  - Every link points to an authorized target; every anchor has an accessible name; every page includes semantic landmarks (`<html lang="en">`, `<main>`, `<title>`), social preview metadata, a strict Content Security Policy, and the one-sentence project notice.
  - Every text node passes the **content gate**: it must either be derived from an item on that page or belong to a small fixed vocabulary of navigation and UI words (`"points"`, `"comments"`, `"by"`, `"More"`, `"toggle"`, ranks `"1"` through `"30"`, etc.).
- **What is completely free:**
  - Document structure, layout metaphor, typography, color palette, and metadata arrangement. A candidate can drop lists altogether in favor of a `<table>` spreadsheet, a multi-tier newspaper with lead/secondary/wire sections, index cards with `<dl>` definition lists, a vertical `<time>` spine, or nested `<blockquote>` pull quotes.
  - How does `Spec.lean` verify an arbitrary tree? By looking only for `data-hn-story="<id>"` and `data-hn-comment="<id>"` container attributes, and checking each container's own `data-hn="title|score|by|age|domain|descendants|comments|text"` elements (`Dom.findOwn` stops at nested markers so a parent comment's check never confuses its children's fields for its own). Any valid HTML wrapper structure around and between those markers is permitted.

To enforce a clean blast radius, the nightly bot is permitted to edit **only two files**: [`HnFormal/Render.lean`](HnFormal/Render.lean) and [`site/style.css`](site/style.css). CI (`scripts/path-guard.sh`) rejects any automated commit that touches `Spec.lean`, the helper library, workflows, or the orchestrator.

---

## 3. Why the proof stops at HTML—and why Chromium checks the rest

A proof is only valuable if its claims are stated honestly. `hn-formal` makes a strict two-tier claim, published on the `/loop/` dashboard and never blurred:

### Tier 1: Proven in the Lean 4 kernel
The renderer never builds raw HTML strings by concatenation. It constructs an inductive `Dom` tree ([`HnFormal/Dom.lean`](HnFormal/Dom.lean)), which a verified serializer ([`HnFormal/Html.lean`](HnFormal/Html.lean)) turns into UTF-8 bytes:

1. **Universal input coverage:** `Item` ([`HnFormal/Item.lean`](HnFormal/Item.lean)) models all five HN Firebase API item types (`story`, `job`, `comment`, `poll`, `pollopt`) with every optional field actually optional, plus `deleted` and `dead` flags. `render_ok` quantifies over all values of `Page`.
2. **Verified comment HTML sanitization:** HN returns comment bodies and titles as raw HTML fragments. [`HnFormal/Sanitize.lean`](HnFormal/Sanitize.lean) tokenizes and parses those fragments into an algebraic allowlist (`Frag`: paragraphs, line breaks, italics, code, preformatted blocks, and safe anchors), decoding entities, unwrapping nested `<a>` tags into `<span>` elements, enforcing non-blank link text, and validating URLs (`http://`, `https://`, `mailto:`) down to host labels, IPv4 octets, IPv6 brackets, port ranges, and non-numeric top-level domains.
3. **HTML5 structural soundness:** `Spec.nodeOk` enforces childless void elements (`<br>`, `<hr>`, `<meta>`, `<link>`) paired with `Html.render_no_discard` (so the serializer never drops proved children), forbids block elements inside `<p>` (preventing HTML5 parser auto-closing from altering tree hierarchy), forbids nested interactive tags inside `<a>`, and requires zero-JS collapsible `<details>` threads to ship with the `open` attribute and a `<summary>` first child so zero content is hidden on load. `Spec.attrOk` is a closed list of attributes: the ones people hear or see (`aria-label`, `title`, `abbr`, meta `content`) pass the same content gate as text, and `datetime` can only be the item's own age.
4. **Honest truncation:** The fetcher stops at 400 comments or 50 levels per story. When it does, `ThreadOk` requires a link to the full thread on HN, and the notice's text is refused on every other page.
5. **Total cycle-cutting tree assembly:** Comment IDs from the JSON map are assembled into `CTree` forests by `Tree.buildForest` ([`HnFormal/Tree.lean`](HnFormal/Tree.lean)), proven total without `partial`, cycle-free (`Nodup` across all emitted IDs), and restricted strictly to `.comment` items present in the lookup map.
6. **Strict axiom hygiene:** Every candidate build runs `#print axioms HnFormal.Render.render_ok` ([`scripts/axiom-check.sh`](scripts/axiom-check.sh)). Only Lean's standard logical axioms (`propext`, `Classical.choice`, `Quot.sound`) are allowed. `sorry` and `native_decide` (which trusts the compiler evaluator outside the kernel) fail immediately; closed literal checks use kernel-evaluated `hn_decide` (`decide +kernel`).

### Tier 2: Checked per release in headless Chromium
Even when the HTML bytes on disk are mathematically proven faithful, CSS is a visual layout language capable of hiding elements (`display: none`, `opacity: 0`), overlapping boxes, painting low-contrast colors, overflowing narrow phone screens, or visually reversing story order (`flex-direction: column-reverse`).

Formalizing all of CSS3 layout inside Lean would neither be practical nor trustworthy against real browser engines. Instead, every candidate that clears Tier 1 is rendered against live HN data and inspected in headless Chromium via Playwright ([`orchestrator/src/tier2.ts`](orchestrator/src/tier2.ts)):

- **W3C Nu HTML Validator (`vnu.jar`):** Zero HTML5 errors across the front page and all 30 thread pages.
- **Accessibility (`axe-core`):** Zero serious or critical violations.
- **Computed WCAG Contrast (`contrast.js`):** Every visible text node's composited foreground/background contrast must meet `4.5:1` (`3.0:1` for large `>= 24px` or bold `>= 18.66px` display text). Text over CSS gradients or background images is rejected outright because contrast cannot be guaranteed uniformly across it.
- **Mobile Reflow:** At a `375px` viewport width, `scrollWidth <= 375` (no horizontal scrolling).
- **CSS & Content Security Policy (`css-lint.sh` + `csp.js`):** No scripts, no inline event handlers, no `@import`, no external `url()` origins, and no text printed by any CSS property, `content:` or otherwise, beyond standard list markers (which would bypass Lean's content gate). The lint lists what it accepts where text could get in: which at-rules, which properties may hold a quoted string, and which keywords each text-printing property takes.
- **Visual Presence & Reading Order (`layout.js`):** At both `1280px` and `375px`, every story card, comment container, and piece of item data must have a visible on-screen bounding box (`>= 2x2px`, `opacity > 0.1`) with its text neither cut off nor parked in a sideways scroller, story cards may not overlap (`<= 25%`), and consecutive stories must appear in non-decreasing visual reading order (`top`, then `left` within a row).

### The trusted computing base
Published transparently on the site: we trust the Lean 4 kernel (`v4.34.1`), the Lean compiler and C runtime that produce the `hnformal` executable, the JSON parser in [`Main.lean`](Main.lean) that decodes `data/latest.json` into `Item` records, the Firebase fetcher ([`orchestrator/src/hn.ts`](orchestrator/src/hn.ts)), GitHub Actions, GitHub Pages, and the operating system.

---

## 4. Designing the loop: volume, proof automation, and anti-collapse

### Why fast-model parallelism beats single-shot frontier generation
Rather than spending an entire daily budget on one large frontier model call and hoping its Lean proof compiles, `hn-formal` bets on **breadth plus compiler feedback**: 16 parallel candidates using `claude-haiku-5-5` (with high adaptive thinking effort), each given up to 6 single-turn repair rounds driven by exact `lake build` and Playwright diagnostics.

To make Lean proofs tractable at ~99.5% reliability without restricting DOM creativity, [`HnFormal/Lemmas.lean`](HnFormal/Lemmas.lean) packages the recurring structural reasoning once and for all:
- `hn_auto` discharges all-nodes obligations (tag allowlist, attribute safety, anchor naming, link targets, and the content gate) on arbitrary DOM blocks after case-splitting optional `Item` fields.
- `storiesOk_map` and `storiesOk_take_drop` / `storiesOk_take_drop3` prove story-list fidelity both for uniform grids/tables and for multi-tier layouts (such as an editorial magazine with a hero lead, a 4-story secondary tier, and a compact wire).
- `WrapShape` (`CTree.nodes_all_of_wrap`, `CTree.treesOk_of_wrap`) lifts any single-comment wrapper function—including collapsible `<details open><summary>` subtrees—to arbitrary-depth recursive comment forests without requiring the model to write custom mutual inductions.

Each repair round is sent as a fresh single-turn request (containing the cached library prefix, the candidate's previous two files, and the tail of the error output) rather than an accumulating multi-turn chat. That keeps every request safely under the 100K-token pricing cliff and shares one byte-identical prompt cache across all 16 parallel jobs.

### Preventing aesthetic mode collapse
Left to its own devices, a language-model design loop collapses onto safe, repetitive layouts. When v0 launched on October 8, 2026, feeding the previous winner back as the prompt's worked example and asking a judge to reward "restraint" produced three nearly identical serif broadsheets in a row. Later, single-shot 0–100 vision scoring systematically favored visually busy card grids and timelines over quieter typographic designs, starving half the brief catalog.

Four mechanisms keep nightly designs genuinely varied:
1. **Fixed plain baseline example:** The prompt always demonstrates the proof pattern using a deliberately plain human baseline ([`orchestrator/examples/Render.v0.lean`](orchestrator/examples/Render.v0.lean)), never the current live site. Round 1 shows a screenshot of the current live site solely as **what not to resemble**.
2. **Machine-checked structural moves:** Each of the 24 briefs in [`orchestrator/src/prompts.ts`](orchestrator/src/prompts.ts) specifies an HTML structural invariant verified directly on `<main>` (e.g., stories must be `<tr>` rows with `<th>` headers; metadata must use `<dl>` lists; comments must be `<blockquote>` elements; no `<ol>`/`<ul>` allowed). During a candidate's first two rounds, passing Tier 1 and Tier 2 with an unchanged DOM or without the brief's required HTML move triggers a soft failure asking for real structural change while saving the passing build as a safety fallback.
3. **Winner cooldown rotation:** The 4 most recent distinct winning briefs from `releases/index.json` sit out on cooldown. With 24 briefs and at most 4 on cooldown, the 16 candidate slots always get 16 different briefs, and the ones left over rotate in on later nights.
4. **Head-to-head finals bracket:** After individual vision screening (`40%` brief adherence, `30%` novelty against the live site, `30%` craft), `aggregate` runs a single-elimination **pairwise visual comparison** (`judgePairwise`) among the top four passers so finalists are judged side by side—including mobile `375px` legibility—before crowning a winner.

### Letting candidates answer the critique
Most candidates pass on their first round with most of their budget unspent. One revision goes to acting on the judge's notes. It may change only the stylesheet: the proof stays valid without another build, and layout, type and color are what the notes are usually about. Two scalar scores a few points apart are mostly noise, so a revision must also win a side-by-side comparison against its own original, with neither score shown. A revision that fails anything is dropped and the original stands.

### Typefaces
[`site/fonts/`](site/fonts/README.md) holds seven open-licensed families, chosen to cover the briefs: a width-variable grotesque, a condensed display face, a display serif, a text serif, a modern monospace, a typewriter and a CRT bitmap. The prompt gives the exact `@font-face` rules. They are served from the site itself, so the no-external-requests rule holds.

---

## 5. Budget, data caching, and operational guardrails

- **Hard \$3.00/day budget (`RUN_CAP_USD = 3`, `MONTH_CAP_USD = 90`):** A full 16-candidate run plus 3 pairwise finals calls typically costs **\$1.15–\$1.40** (~50 API calls). In CI, `$0.20` (`FINALS_CAP_USD`) is reserved for the finals bracket and the remaining `$2.80` divides evenly into `$0.175` per candidate job, with pre-call headroom checks and dynamic `max_tokens` clamping so 16 concurrent jobs can never overshoot `$3.00` while streaming their final call. A separate workspace spend cap in the Anthropic Console backs the code guardrails.
- **Keyless CI authentication:** GitHub Actions jobs authenticate using Workload Identity Federation—exchanging short-lived GitHub OIDC tokens matching the repository's immutable ID subject claim for short-lived Anthropic tokens, with zero stored API keys.
- **Delta caching on the `data` branch:** GitHub's `actions/cache` evicts entries after 7 days and is unsuitable as a data store. Instead, `refresh.yml` maintains an item cache on an orphan `data` branch (replaced as a single parentless commit on every refresh so git history never bloats), using tiered TTLs (15 minutes for active stories and comments under 24h old; 4 hours for comments 1–7 days old; 24 hours for older comments).
- **Kill switch & rollback:** Committing an empty `KILL_SWITCH` file at the repository root immediately pauses all workflows and CLI commands (`paused`, exit 0). `npm --prefix orchestrator run cli -- rollback <releaseId>` restores any prior release's `Render.lean`, `style.css`, and README section.

---

## 6. Accepted tradeoffs

- **Fidelity to the Firebase API, not `news.ycombinator.com` screen-scraping:** HN's public API `topstories` array drifts slightly from the web front page's live ranking and does not expose comment vote order, and HN's custom domain-shortening list (e.g., `github.com/user`) is heuristic. `hn-formal` proves fidelity to `topstories[0:30]` and `item/{id}` at fetch time, using a stated, proven host-extraction rule (`Spec.domainOf`). Once per spec version, a manual workflow (`baseline.yml`) compares 31 real HN pages against the proven binary to verify structural parity.
- **Bold experiments sometimes look strange:** The vision judge ranks passers and never blocks a release. Occasionally an experimental brief (brutalist borders, high-contrast poster yellow, retro amber BBS) ships an aggressive aesthetic. That is part of the premise—and tomorrow night will replace it, while `render_ok` and Tier 2 guarantee it remains legible, accessible, and 100% faithful to the data.
- **GitHub Actions cron jitter:** Public GitHub `schedule` events are best-effort and frequently delayed by several hours; with a `*/15` cron alone, the median gap between refreshes was 4.9 hours. So each refresh starts the next: `refresh-tick.yml` waits on the `refresh-wait` environment's 15-minute timer, which uses no runner time, and dispatches `refresh.yml` again. The cron remains only to restart a broken chain. Every redesign run—whether it ships a release or records `no-passer`—commits a run record to `main`, keeping the repository active past GitHub's 60-day scheduled-workflow inactivity cutoff.

---

## 7. Specification & loop evolution

- **Spec v1 (Oct 8, 2026) — Initial launch:** Formalized the 5 HN item types, `Dom`, `Html` escaping, `Sanitize` fragment parsing, content and link gates, `StoryOk`/`CommentOk`/`TreeOk`, `Lemmas.lean` (`hn_auto`, `WrapShape`), and the 16-candidate loop. Proving v1 immediately forced four spec refinements before the first run: non-blank fallbacks for empty API titles/authors (`"untitled"`, `"anonymous"`), adjacent text-node emission instead of string concatenation, `"link"` fallback text for empty `<a href="..."></a>` comment anchors, and URL percent-encoding (`encodeHref`, including escaping secondary `#` characters in fragments).
- **Spec v2 (Oct 9, 2026) — Self-explaining pages & diversity levers:** Required every rendered page to carry the one-sentence explanation inside `data-hn="about"`. Introduced the 20 structural briefs, soft DOM-change and brief checks, and the fixed plain `Render.v0.lean` prompt example after three identical broadsheet wins.
- **Spec v3 (Oct 10, 2026) — Social & search discoverability:** Required `meta[name=description]`, `meta[property=og:image]` pointing at `Spec.previewHref` (`/hn-formal/preview.png`), and `meta[name=twitter:card]`. Added `/feed.xml`, `/sitemap.xml`, per-release `preview.png` crops, GitHub Releases for watchers, and the v3 `baseline.yml` parity check (`30` stories and `30` threads, zero `FAIL`s). *(Note: releases proven under an older spec version require proof updates if rolled back under a newer `Spec.lean`; `rollback` warns automatically.)*
- **Spec v4 & Loop v2 (Dec 6, 2026) — Soundness closure, collapsible threads, & \$3/day tournament loop:** Closed the void-element child-dropping loophole (`Html.voidOk` + `Html.render_no_discard`), prohibited block tags inside `<p>` and nested `<a>` tags (`Sanitize.Frag.toDomAt`), replaced prefix-only URL checks with full kernel-decidable host/IPv4/IPv6/port/TLD validation (`Sanitize.validUrl` + `Spec.titleHref` fallback, eliminating `vnu` blackouts from malformed live URLs like `https://1234.5`), moved comment-tree construction out of `partial` trusted code into verified `HnFormal/Tree.lean`, unlocked native zero-JS collapsible comment threads (`<details open><summary>`), allowlisted rank tokens `1..30`, added multi-tier slicing lemmas (`storiesOk_take_drop3`), added Tier-2 geometric visibility and reading-order verification (`layout.js`), tightened the daily cap to `\$3.00/day` (`\$90/month`), added 4-winner brief cooldowns, and introduced the top-4 pairwise vision finals bracket.
- **Spec v5 & Loop v3 (Dec 22, 2026) — Closing the gaps around the content gate:** Text could still reach readers without passing the gate: through attributes such as `aria-label`, and through CSS properties other than `content:`. v5 makes attributes a closed list with the readable ones gated (`Spec.attrOk`), and the CSS lint now lists what it accepts instead of what it refuses. Threads cut at the fetch cap now have to say so (`Thread.truncated`, `Spec.isTruncationNotice`). Around the spec: the layout gate covers every data field and rejects text that is cut off or needs sideways scrolling, refreshes re-trigger themselves, a judged design gets one stylesheet revision, and the briefs gained seven typefaces and four new directions. *(Releases proven under v4 do not build under v5 without small proof edits.)*
