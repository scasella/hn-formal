# System Interfaces & Evaluation Contract

[README](README.md) · [Architecture & Design (`DESIGN.md`)](DESIGN.md) · [Orchestrator Guide](orchestrator/README.md) · [Lean Specification (`Spec.lean`)](HnFormal/Spec.lean) · [Live Site](https://scasella.github.io/hn-formal/) · [Loop Dashboard (`/loop/`)](https://scasella.github.io/hn-formal/loop/)

---

This document defines the exact contracts between the four moving parts of `hn-formal`: the Lean 4 verification library, the AI-editable renderer and stylesheet, the TypeScript orchestrator, and the GitHub Pages deployment tree. Any change to an interface here must update all affected components in the same commit.

## 1. Repository layout & edit boundaries

```text
HnFormal/              Frozen Lean 4 library:
  Item.lean              HN API data model (Item, ItemType, CTree, Front, Thread, Page)
  Tree.lean              Total, verified cycle-cutting comment-forest builder
  Dom.lean               Inductive HTML DOM representation and marker queries
  Html.lean              DOM-to-HTML serializer and no-discard / escaping theorems
  Sanitize.lean          Verified allowlist parser for raw HN HTML + URL validator
  Spec.lean              Human-authored formal specification (currently v5)
  Lemmas.lean            Reusable proof library, slicing combinators, and `hn_auto` tactic
  Check.lean             Executable Bool mirror of Spec for runtime sanity checks
  Fixtures.lean          Built-in edge-case fixtures for `hnformal selftest`
  Render.lean          [AI-EDITABLE] Active renderer implementation and `render_ok` proof

Main.lean              Executable entry point (`hnformal render | check | selftest`)
site/
  style.css            [AI-EDITABLE] Active stylesheet
  fonts/                 Self-hosted `.woff2` typefaces the model may use, with licenses
  verify/                Static search-engine ownership files copied to site root
dashboard/             Human-authored `/loop/` explainer & gallery (static HTML/CSS/JS)
orchestrator/          TypeScript CLI (fetcher, candidate loop, Tier 2, judge, releases)
releases/              Immutable archive of every shipped generation + `releases/index.json`
runs/                  Log of every redesign run + monthly spend ledgers + `runs/index.json`
fixtures/baseline/     Timestamped manual parity snapshots against `news.ycombinator.com`
scripts/               `css-lint.mjs` (run by `css-lint.sh`), `axiom-check.sh`, `path-guard.sh`, `build-site.sh`
.github/workflows/     `redesign.yml`, `refresh.yml`, `refresh-tick.yml`, `ci.yml`, `baseline.yml`
```

### Automated commit boundary
A redesign candidate may modify **only** `HnFormal/Render.lean` and `site/style.css`. During a release commit, the orchestrator also writes exclusively to `releases/**`, `runs/**`, and the auto-generated showcase block inside `README.md` (between `<!-- generation:start -->` and `<!-- generation:end -->`).

[`scripts/path-guard.sh`](scripts/path-guard.sh) enforces this boundary in `redesign.yml` (before pushing) and in `ci.yml`: any commit not tagged `[human]` in its commit message fails immediately if its diff touches any other path. Free-form model text (such as vision-judge notes) is never interpolated into `README.md`, GitHub Release notes, or `feed.xml`.

---

## 2. Fetcher-to-Lean JSON format (`data/latest.json`)

Produced by `orchestrator fetch` and consumed by `hnformal render` and `hnformal check`:

```json
{
  "fetchedAt": 1796650831,
  "top": [50712345, 50712001, "..."],
  "truncated": [50712001],
  "items": {
    "50712345": {
      "id": 50712345,
      "type": "story",
      "by": "pg",
      "time": 1796640000,
      "title": "Example Story",
      "url": "https://example.com/post",
      "score": 142,
      "descendants": 37,
      "kids": [50712400, 50712410]
    },
    "50712400": {
      "id": 50712400,
      "type": "comment",
      "by": "alice",
      "time": 1796641200,
      "parent": 50712345,
      "text": "First paragraph.<p>Second paragraph with <i>italics</i>.",
      "kids": []
    }
  }
}
```

- **Schema rules:** Mirrors the [HN Firebase API](https://github.com/HackerNews/API) verbatim. `top` contains 30 live story IDs in API rank order. Every item has `id` (`Nat`) and `type` (`"story" | "job" | "comment" | "poll" | "pollopt"`); all other fields (`by`, `time`, `text`, `dead`, `deleted`, `parent`, `kids`, `url`, `score`, `title`, `descendants`, `parts`) are optional.
- **Missing children:** `items` includes the 30 top stories and all reachable descendants up to the fetcher's per-story count and depth caps (`MAX_COMMENTS_PER_STORY = 400`, `MAX_DEPTH = 50`). Child IDs listed in `kids` that were not fetched (due to cap or API `null`) are simply absent from `items` and skipped cleanly by `Tree.buildForest`.
- **Cut threads:** `truncated` lists the top stories whose comments were cut at one of those caps. Each becomes a `Thread` with `truncated := true`, and its page must carry the notice `Spec.isTruncationNotice` describes. A missing field means none; an ID outside `top` is rejected.

---

## 3. The `hnformal` Lean executable

Built via `lake build` and invoked via `lake exe hnformal`:

| Subcommand | Behavior | Exit codes |
| :--- | :--- | :--- |
| `hnformal render <data.json> <outdir>` | Renders `<outdir>/index.html` and `<outdir>/item/<id>.html` for each top story. Links stylesheet at `Spec.styleHref` (`/hn-formal/style.css`). | `0` on success; non-zero on malformed JSON or IO error (`2` on bad CLI args). |
| `hnformal check <data.json>` | Evaluates `HnFormal/Check.lean` (the executable `Bool` mirror of `Spec.lean`) on every page that `render` would emit, printing `ok <page>` or `FAIL <page>: <check>`. Used as a runtime sanity check on the trusted JSON/IO wrapper. | `0` if all pages pass; `1` if any predicate fails. |
| `hnformal selftest` | Renders all built-in edge-case fixtures (`HnFormal/Fixtures.lean`: jobs, polls, Ask HN text, blank titles/authors, deleted/dead comments, 60-deep thread, XSS attempts, nested anchors, invalid URL hosts like `https://1234.5`) and runs `Check` plus raw output substring guards. | `0` if all fixtures pass; `1` otherwise. |

---

## 4. Candidate evaluation protocol

A candidate generated by the model consists of `{ renderLean, styleCss, designNotes }`, where `Render.lean` starts with `set_option maxHeartbeats 2000000` and `set_option maxRecDepth 4096`, defines `HnFormal.Render.render : Page → Dom`, and proves `theorem render_ok : ∀ p : Page, Spec p (render p)`.

Each round runs an 8-stage pipeline (a pass is then judged, and step 9 may revise its stylesheet) inside an isolated scratch working copy:

1. **Write candidate files** to `HnFormal/Render.lean` and `site/style.css`.
2. **Static CSS lint ([`scripts/css-lint.mjs`](scripts/css-lint.mjs)):** One rule set, used by the loop, `ci.yml` and `scripts/css-lint.sh`. It tokenizes the stylesheet and allows only what cannot print text or load anything from outside: no backslashes; at-rules limited to `@media`, `@supports`, `@container`, `@layer`, `@keyframes` and `@font-face`; `url()` only under `/hn-formal/fonts/`; quoted strings only where they name something (fonts, grid areas, attribute selectors); and every property that can print text (`content`, `list-style`, `quotes`, `text-overflow`, ...) limited to listed keywords. `content` can only be empty; list markers can only be bullets or the list's own numbering.
3. **Lean kernel proof (`lake build`):** Compiles `HnFormal/Render.lean`. Any type error or unfilled proof fails Tier 1 and sends `lake` stderr to the next repair round.
4. **Axiom footprint check (`scripts/axiom-check.sh`):** Runs `#print axioms HnFormal.Render.render_ok` and fails Tier 1 if any axiom outside `{propext, Classical.choice, Quot.sound}` is present (blocking `sorryAx` and `native_decide`).
5. **Fixture selftest (`lake exe hnformal selftest`):** Defense-in-depth check across built-in corner cases.
6. **Live-data render & Tier-2 Chromium suite (`orchestrator tier2`):** Renders `data/latest.json` into `out/`, copies `style.css` and `site/fonts/`, serves `out/` locally under `/hn-formal/` (returning `404` for unprefixed paths so broken root-relative links fail identically to GitHub Pages), and enforces six browser gates:
   - **`vnu`:** W3C `vnu.jar` across every generated HTML file (`0` errors).
   - **`axe`:** `@axe-core/playwright` on `index.html` and 3 thread pages (`0` serious or critical violations).
   - **`contrast`:** Computed foreground/background WCAG contrast across every visible text node (`>= 4.5:1`, or `>= 3.0:1` for `>= 24px` / bold `>= 18.66px`; text over `background-image`/gradients fails).
   - **`reflow`:** `max(documentElement.scrollWidth, body.scrollWidth) <= 375` at a `375px` viewport.
   - **`csp`:** No `<script>`, `on*=` attributes, `javascript:` URLs, external resource elements, `@import`, or unauthorized `url()` rules in computed stylesheets.
   - **`layout`:** At both `1280px` and `375px`, every non-empty `[data-hn]` field and every story and comment container must be visible (`display !== "none"`, `visibility !== "hidden"`, effective `opacity > 0.1`, bounding box `>= 2x2px`), and its text must not be cut off or sit where only sideways scrolling reaches it (`<pre>` blocks are exempt). On `index.html`, story boxes in DOM order must progress monotonically (`next.top >= prev.top - 6`, and within the same row `next.left >= prev.left - 4`) with `<= 25%` pairwise area overlap. Every font the stylesheet loads must arrive before anything is measured.
7. **Soft DOM-structure check (`structure`):** Compares `<main>` of `index.html` and the first thread page against the currently deployed renderer with `class` attributes stripped. If identical (a CSS-only restyle), rounds `1..STRUCTURE_ROUNDS` (default `2`) hold the passing build as a fallback and ask the model for a new DOM structure. Recorded as `domChanged`.
8. **Soft brief-move check (`brief`):** Verifies the candidate's assigned brief invariant on `<main>` of `index.html` and the most-commented thread page. Handled identically to step 7 (soft failure during the first `STRUCTURE_ROUNDS` rounds with fallback retention). Recorded as `briefOk`.
9. **Polish (`POLISH_ROUNDS`, default `1`):** After a pass has been judged, and if the candidate has budget for three more calls, the judge's notes and two screenshots go back to the model for one stylesheet-only revision. The HTML is unchanged, so the proof still stands. The revision ships only if it passes the CSS lint and all six browser gates, scores no lower than the original, and wins a side-by-side comparison; any failure, including a budget cap, leaves the original in place. Recorded as `polish`, separately from repair rounds.

### Vision scoring & pairwise finals
- **Per-candidate screening (`judgeSite`):** Captures `index-1280.png` (`1280x2000`), `index-375.png` (`375x2400`), `item-1280.png` (`1280x2000`), and `preview.png` (`1280x670` social card). `claude-haiku-5-5` scores the first three screenshots against the brief and the current live site's `index-1280.png`, returning `adherence`, `novelty`, and `craft` (`0–100`), combined as `round(0.4 * adherence + 0.3 * novelty + 0.3 * craft)`. Judging never blocks a candidate.
- **Pairwise finals bracket (`aggregate`):** Candidates are seeded by scalar score (ties broken by `novelty`, `domChanged === true`, then lowest slot `n`). When at least 2 passers have screenshots on disk and `JUDGE_FINALS !== "0"`, `aggregate` runs a single-elimination head-to-head vision bracket (`judgePairwise`) among the top `min(4, passers.length)` finalists within `FINALS_CAP_USD` (at most 3 calls) to select the release winner.

---

## 5. Persistent records & deployed site layout

### Release archive (`releases/<YYYYMMDD-HHMMSS>-<shortsha>/`)
Contains `Render.lean`, `style.css`, `report.json`, `index-1280.png`, `index-375.png`, `item-1280.png`, and `preview.png`. Every `report.json` is prepended to `releases/index.json` (newest first):

```json
{
  "id": "20261207-140129-4ff4f9b",
  "runId": "20261207-133938",
  "specVersion": 5,
  "tier1": { "lakeBuild": "ok", "axioms": ["propext", "Classical.choice", "Quot.sound"], "selftest": "ok" },
  "tier2": { "vnu": 0, "axe": 0, "contrastMin": 4.28, "reflowWidth": 375, "csp": "ok", "layout": "ok" },
  "judge": { "score": 77, "adherence": 78, "novelty": 82, "craft": 72, "notes": "..." },
  "model": "claude-haiku-5-5",
  "repairRounds": 1,
  "costUsd": 0.0905,
  "previousRelease": "20261206-123308-e8649ae",
  "diffStat": "+175 -99",
  "candidate": 5,
  "brief": "two-tone poster",
  "briefOk": true,
  "domChanged": true,
  "polished": true,
  "createdAt": 1796652089
}
```

### Run log (`runs/<runId>.json`) & spend ledger (`runs/spend-<YYYY-MM>.json`)
- `runs/<runId>.json` records `runId`, `startedAt`, `finishedAt`, `candidates`, `passedTier1`, `passedTier2`, `released` (`<releaseId>` or `null`), `costUsd` (candidates + finals), `calls`, `stopReason` (`"released" | "no-passer" | "cap-hit" | "killed"`), and the `perCandidate` summary array. Run summaries without `perCandidate` are prepended to `runs/index.json`.
- `runs/spend-<YYYY-MM>.json` tracks authoritative monthly spend per run, per candidate slot, and per `finals` bracket so `MONTH_CAP_USD` (`$90`) is enforced across runs.

### GitHub Pages directory layout (`scripts/build-site.sh`)
Served under `Spec.sitePrefix` (`/hn-formal` at `https://scasella.github.io/hn-formal/`):

```text
/hn-formal/index.html                 Proven front page (CSP meta ensured)
/hn-formal/item/<id>.html             Proven discussion thread pages (30)
/hn-formal/style.css                  Active stylesheet
/hn-formal/fonts/*                    Self-hosted fonts and their licenses
/hn-formal/preview.png                Current release's 1280x670 social card (`og:image`)
/hn-formal/feed.xml                   Deterministic Atom feed of releases
/hn-formal/sitemap.xml                Sitemap (`/` and `/loop/` only)
/hn-formal/spec/Spec.lean             Published copy of the active Lean specification
/hn-formal/loop/index.html            Human-authored interactive dashboard (`loop.css`, `loop.js`)
/hn-formal/loop/releases.json         Copy of `releases/index.json`
/hn-formal/loop/runs.json             Copy of `runs/index.json`
/hn-formal/loop/releases/<id>/*.png   Archived screenshots for every generation
/hn-formal/google*.html               Ownership verification files from `site/verify/`
```

---

## 6. Manual baseline parity check (`baseline.yml`)

Run manually once per `Spec.lean` version bump (`npm --prefix orchestrator run cli -- baseline --fixtures fixtures/baseline/<ts> --out report.json`). Fetches the 30 story IDs recorded in a timestamped real-HN HTML snapshot from the Firebase API, renders them with the proven binary, and classifies differences by stability across time:

- **`FAIL` (exits `1`):** Mismatched story title or author text, missing/extra comments link (jobs have none), mismatched parent ID on any common comment, unparseable page, or missing story.
- **`WARN`:** Domain string formatting differences where HN uses a host-specific shortening rule (`github.com/user` or stripping subdomains) vs. `Spec.domainOf`, items deleted from the API since the snapshot, or comments truncated by the fetch cap.
- **`INFO`:** Newly posted comments, sibling vote-ranking order differences, and front-page drift since capture. Volatile numbers (scores, comment counts, relative ages) are not compared.
