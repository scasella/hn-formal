# hn-formal

An unofficial, read-only rendering of the Hacker News front page and its 30 discussion threads—redesigned every night by an AI and **proven in Lean 4** to preserve every story, comment tree, link target, and content boundary before it ships, with zero human code review.

**[Live Site](https://scasella.github.io/hn-formal/)** · **[Interactive Loop & Gallery (`/loop/`)](https://scasella.github.io/hn-formal/loop/)** · **[Spec (`Spec.lean`)](HnFormal/Spec.lean)** · **[Design Decisions](DESIGN.md)** · **[Interface Contract](CONTRACT.md)** · **[Atom Feed](https://scasella.github.io/hn-formal/feed.xml)** · **[Releases](https://github.com/scasella/hn-formal/releases)** *(Watch → Releases only)*

> Unofficial mirror; not affiliated with Y Combinator. Original at [news.ycombinator.com](https://news.ycombinator.com).

<!-- generation:start -->
## Current generation

[![Front page of generation 20261207-140129-4ff4f9b at 1280px](releases/20261207-140129-4ff4f9b/index-1280.png)](https://scasella.github.io/hn-formal/)

Generation `20261207-140129-4ff4f9b` (2026-12-07 14:01 UTC) · brief "two-tone poster" · judge 77/100 (adherence 78, novelty 82, craft 72) · spec v4 · new DOM · brief verified · 1 repair round · $0.09

Inspect this release: [Lean 4 proof (`Render.lean`)](releases/20261207-140129-4ff4f9b/Render.lean) · [Stylesheet (`style.css`)](releases/20261207-140129-4ff4f9b/style.css) · [375px mobile view](releases/20261207-140129-4ff4f9b/index-375.png) · [1280px thread view](releases/20261207-140129-4ff4f9b/item-1280.png) · [Report (`report.json`)](releases/20261207-140129-4ff4f9b/report.json)

### Previous generations

<table>
  <tr>
    <td align="center" valign="top" width="33%">
      <a href="releases/20261206-123308-e8649ae/"><img src="releases/20261206-123308-e8649ae/index-375.png" width="150" alt="Generation 20261206-123308-e8649ae (cards on a grid), judge 77"></a><br>
      <strong>cards on a grid</strong><br>
      <code>20261206-123308-e8649ae</code><br>
      <sub>2026-12-06 · judge 77/100 · novelty 74 · new DOM · $0.09</sub><br>
      <sub><a href="releases/20261206-123308-e8649ae/Render.lean">Render.lean</a> · <a href="releases/20261206-123308-e8649ae/style.css">style.css</a> · <a href="releases/20261206-123308-e8649ae/index-1280.png">1280px</a> · <a href="releases/20261206-123308-e8649ae/item-1280.png">thread</a></sub>
    </td>
    <td align="center" valign="top" width="33%">
      <a href="releases/20261205-123215-cd4c18a/"><img src="releases/20261205-123215-cd4c18a/index-375.png" width="150" alt="Generation 20261205-123215-cd4c18a (compact dashboard), judge 73"></a><br>
      <strong>compact dashboard</strong><br>
      <code>20261205-123215-cd4c18a</code><br>
      <sub>2026-12-05 · judge 73/100 · novelty 74 · new DOM · $0.06</sub><br>
      <sub><a href="releases/20261205-123215-cd4c18a/Render.lean">Render.lean</a> · <a href="releases/20261205-123215-cd4c18a/style.css">style.css</a> · <a href="releases/20261205-123215-cd4c18a/index-1280.png">1280px</a> · <a href="releases/20261205-123215-cd4c18a/item-1280.png">thread</a></sub>
    </td>
    <td align="center" valign="top" width="33%">
      <a href="releases/20261204-053008-afa0d57/"><img src="releases/20261204-053008-afa0d57/index-375.png" width="150" alt="Generation 20261204-053008-afa0d57 (brutalist), judge 80"></a><br>
      <strong>brutalist</strong><br>
      <code>20261204-053008-afa0d57</code><br>
      <sub>2026-12-04 · judge 80/100 · novelty 82 · new DOM · $0.08</sub><br>
      <sub><a href="releases/20261204-053008-afa0d57/Render.lean">Render.lean</a> · <a href="releases/20261204-053008-afa0d57/style.css">style.css</a> · <a href="releases/20261204-053008-afa0d57/index-1280.png">1280px</a> · <a href="releases/20261204-053008-afa0d57/item-1280.png">thread</a></sub>
    </td>
  </tr>
  <tr>
    <td align="center" valign="top" width="33%">
      <a href="releases/20261203-032032-b16f8e8/"><img src="releases/20261203-032032-b16f8e8/index-375.png" width="150" alt="Generation 20261203-032032-b16f8e8 (cards on a grid), judge 81"></a><br>
      <strong>cards on a grid</strong><br>
      <code>20261203-032032-b16f8e8</code><br>
      <sub>2026-12-03 · judge 81/100 · novelty 78 · new DOM · $0.19</sub><br>
      <sub><a href="releases/20261203-032032-b16f8e8/Render.lean">Render.lean</a> · <a href="releases/20261203-032032-b16f8e8/style.css">style.css</a> · <a href="releases/20261203-032032-b16f8e8/index-1280.png">1280px</a> · <a href="releases/20261203-032032-b16f8e8/item-1280.png">thread</a></sub>
    </td>
    <td align="center" valign="top" width="33%">
      <a href="releases/20261201-215747-e983ac1/"><img src="releases/20261201-215747-e983ac1/index-375.png" width="150" alt="Generation 20261201-215747-e983ac1 (warm paper), judge 81"></a><br>
      <strong>warm paper</strong><br>
      <code>20261201-215747-e983ac1</code><br>
      <sub>2026-12-01 · judge 81/100 · novelty 80 · new DOM · $0.06</sub><br>
      <sub><a href="releases/20261201-215747-e983ac1/Render.lean">Render.lean</a> · <a href="releases/20261201-215747-e983ac1/style.css">style.css</a> · <a href="releases/20261201-215747-e983ac1/index-1280.png">1280px</a> · <a href="releases/20261201-215747-e983ac1/item-1280.png">thread</a></sub>
    </td>
    <td align="center" valign="top" width="33%">
      <a href="releases/20261130-141556-345f218/"><img src="releases/20261130-141556-345f218/index-375.png" width="150" alt="Generation 20261130-141556-345f218 (cards on a grid), judge 81"></a><br>
      <strong>cards on a grid</strong><br>
      <code>20261130-141556-345f218</code><br>
      <sub>2026-11-30 · judge 81/100 · novelty 80 · new DOM · $0.08</sub><br>
      <sub><a href="releases/20261130-141556-345f218/Render.lean">Render.lean</a> · <a href="releases/20261130-141556-345f218/style.css">style.css</a> · <a href="releases/20261130-141556-345f218/index-1280.png">1280px</a> · <a href="releases/20261130-141556-345f218/item-1280.png">thread</a></sub>
    </td>
  </tr>
</table>

Every generation, with its proof, stylesheet, report and screenshots, is under [releases/](releases/). Live interactive gallery & run history: [the loop dashboard](https://scasella.github.io/hn-formal/loop/). This section is rewritten by the release step; see [CONTRACT.md](CONTRACT.md).
<!-- generation:end -->

---

## Why this exists

Shipping autonomous LLM UI rewrites directly to production usually means either keeping a human in the loop or trusting the model not to drop stories, mangle comment threads, inject trackers, or hallucinate text.

`hn-formal` replaces human review with a hard separation of powers:

- **The AI (`claude-haiku-5-5`) may edit only two files:** [`HnFormal/Render.lean`](HnFormal/Render.lean) (the renderer and its proof) and [`site/style.css`](site/style.css). CI rejects any candidate diff outside those paths.
- **A human-authored Lean 4 specification ([`HnFormal/Spec.lean`](HnFormal/Spec.lean), currently v4)** defines what a valid Hacker News front page and thread page must satisfy for **every possible API input**—including jobs, polls, deleted/dead comments, arbitrary-depth threads, and hostile HTML inside comments.
- **No candidate ships unless the Lean 4 kernel accepts `HnFormal.Render.render_ok`** and a headless Chromium browser suite passes HTML validation, accessibility, WCAG contrast, `375px` mobile reflow, CSP enforcement, and geometric visibility/reading-order checks.

The site renders pure static HTML + CSS (zero JavaScript; collapsible comment threads use native `<details open><summary>`).

---

## How it works

The repository runs two independent GitHub Actions cadences:

```mermaid
flowchart LR
    subgraph Nightly["Nightly Redesign (03:17 UTC, <= $3.00/day)"]
        B["20 Briefs (4 recent winners on cooldown)"] --> C["16 Parallel Candidates (Haiku 5.5, <= 6 rounds)"]
        C --> L["Tier 1: CSS Lint + lake build + #print axioms + selftest"]
        L -->|Pass| T2["Tier 2: vnu + axe + contrast + 375px reflow + layout order"]
        L -->|Fail| C
        T2 -->|Fail| C
        T2 -->|Pass| J["Vision Judge + Top-4 Pairwise Finals"]
        J --> R["Commit Render.lean + style.css & Cut Release"]
    end

    subgraph Refresh["Live Refresh (every 15 minutes)"]
        API["HN Firebase API (top 30 + comment trees)"] --> BIN["Proven Binary: hnformal render"]
        BIN --> PKG["Static CSP Meta + /loop/ + /spec/ + feed.xml"]
        PKG --> PAGES["GitHub Pages (scasella.github.io/hn-formal)"]
    end

    R -.->|Updates compiled renderer| BIN
```

1. **Nightly Redesign (`03:17 UTC`, capped at `$3.00/day`):**
   - Selects 16 active design briefs from 20 (`spreadsheet`, `brutalist`, `editorial magazine`, `cards on a grid`, `dense monospace terminal`, `library catalog`, etc.), rotating by day and excluding the last 4 distinct winning briefs on cooldown.
   - Runs 16 parallel candidates, each in up to 6 single-turn repair rounds fed with compiler errors, Tier-2 diagnostics, or soft structural/brief-move feedback (requiring each brief's structural HTML move, e.g. `<table>` rows, `<article>` cards, `<dl>` metadata, or `<blockquote>` comments).
   - Evaluates passers with a vision judge (`40%` brief adherence, `30%` novelty vs. the live site screenshot, `30%` craft) and runs a single-elimination pairwise bracket among up to 4 top finalists to pick the winner.
2. **Live Refresh (every 15 minutes):**
   - Delta-fetches `topstories[0:30]` and reachable comment trees from the HN Firebase API (cached on the `data` branch).
   - Executes the compiled Lean binary (`hnformal render`)—the exact program whose source proof the kernel verified—adds the strict `<meta http-equiv="Content-Security-Policy">` tag, copies [`dashboard/`](dashboard/) to `/loop/`, and deploys to GitHub Pages.

---

## What is proven vs. checked vs. trusted

We never conflate formal proof with runtime testing or browser layout checks:

| Layer | Guarantee | Enforcement Mechanism | Source |
| :--- | :--- | :--- | :--- |
| **Tier 1: Proven in Lean 4** | Exact structure (`30` items in API order, full comment tree at any depth, all 5 API item types including deleted/dead), exact data fidelity (`StoryOk`, `CommentOk`), total cycle-cutting comment-tree assembly, content gate (`textOk`), safe URL validation (`validUrl` + `titleHref` fallback), allowlist HTML fragment sanitization (`Frag`: `p`, `br`, `i`, `a`, `code`, `pre`), HTML5 nesting & void-element soundness (`render_no_discard`), accessible anchor names | Lean 4 kernel verifies `HnFormal.Render.render_ok : ∀ p : Page, Spec p (render p)`. Axiom footprint restricted strictly to `{propext, Classical.choice, Quot.sound}`; `sorry` and `native_decide` rejected | [`Spec.lean`](HnFormal/Spec.lean), [`Sanitize.lean`](HnFormal/Sanitize.lean), [`Html.lean`](HnFormal/Html.lean), [`Tree.lean`](HnFormal/Tree.lean), [`axiom-check.sh`](scripts/axiom-check.sh) |
| **Tier 2: Checked per release** | Zero W3C HTML errors (`vnu.jar`), zero serious/critical `axe-core` violations, computed WCAG contrast (`>= 4.5:1`, `3:1` for large text; no text over gradients/images), `375px` mobile reflow (`scrollWidth <= 375`), zero CSS text injection / external `url()` / `@import`, and at both `1280px` and `375px`, every story, title, about sentence, and comment is visible (`>= 2x2px`, `opacity > 0.1`) in monotonic visual reading order (`<= 25%` overlap) | Static [`css-lint.sh`](scripts/css-lint.sh) + headless Playwright/Chromium suite run on every candidate before judging | [`tier2.ts`](orchestrator/src/tier2.ts), [`layout.js`](orchestrator/src/browser/layout.js), [`contrast.js`](orchestrator/src/browser/contrast.js), [`csp.js`](orchestrator/src/browser/csp.js) |
| **Trusted Base (assumed)** | The Lean 4 kernel (`v4.34.1`), Lean compiler/C runtime, Lean JSON decoder into `Item` + `Std.HashMap`, Firebase API fetcher, GitHub Actions, GitHub Pages, and OS | Explicit trusted boundary; runtime sanity checks via `hnformal check` and `hnformal selftest` | [`Main.lean`](Main.lean), [`Check.lean`](HnFormal/Check.lean), [`hn.ts`](orchestrator/src/hn.ts) |

### Questions skeptics ask (and exact answers)

- **"Couldn't CSS `display: none` hide stories, `order: -1` scramble ranks, or `::before { content: "..." }` inject fake text?"**
  Lean proves properties of the DOM and serialized HTML bytes—not CSS rendering. That gap is explicitly closed by Tier 2, never claimed as Tier 1: [`css-lint.sh`](scripts/css-lint.sh) and [`csp.js`](orchestrator/src/browser/csp.js) reject any non-empty text in CSS `content:` (only empty strings, `counter()`, `attr()`, or escaped punctuation glyphs pass) and ban `@import` and external `url()`, while [`layout.js`](orchestrator/src/browser/layout.js) inspects rendered bounding boxes in headless Chromium at `1280px` and `375px` to verify visibility (`>= 2x2px`, `opacity > 0.1`), monotonic reading order, and `<= 25%` box overlap.
- **"Couldn't the LLM cheat the Lean proof with `sorry`, a custom `axiom`, or `native_decide`?"**
  No. After `lake build`, [`scripts/axiom-check.sh`](scripts/axiom-check.sh) runs `lake env lean scripts/Axioms.lean` (`#print axioms HnFormal.Render.render_ok`) and rejects any axiom outside `{propext, Classical.choice, Quot.sound}`. `sorryAx` and `Lean.ofReduceBool` (`native_decide`) both fail Tier 1 immediately. Closed literal subgoals use kernel-checked `hn_decide` (`decide +kernel`), never `native_decide`.
- **"What stops the LLM from hallucinating headlines, slipping in phishing links, or loading external trackers?"**
  Every trimmed text node must satisfy `Spec.textOk`—either whitespace, an allowlisted UI string in `Spec.fixedText`, or derived verbatim from an item on that page (`Spec.derivedText`). Every `<a>` target must satisfy `Spec.linkOk` (static nav/HN URLs or an API item's sanitized URL/author link). Comment HTML goes through the algebraic `Sanitize.Frag` parser, which strips `<script>` and `on*` handlers, unwraps nested `<a>` tags, forces `rel="nofollow"`, and drops unsafe schemes. Pages deploy with `default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'`.

---

## What writing the proof (and 65 nightly runs) caught

Across **65 redesign runs (`904` candidates)** from October 9 to December 6, 2026: **`900/904` (`99.6%`) passed Tier 1**, **`821` passed Tier 2**, and **`58` generations shipped** for **`$77.03` total API spend** (`~$1.33` per shipped redesign). Real bugs surfaced along the way:

1. **Blank API titles/authors & nameless comment links:** Live HN items occasionally arrive with blank or whitespace-only titles/authors, and user comments can contain `<a href="..."></a>`. Both fail accessible link-name checks (`axe` + `anchorNamed`), forcing `Spec.displayTitle` / `Spec.displayUser` (`"untitled"` / `"anonymous"`) and `Sanitize` to synthesize `"link"` text and prove every emitted `<a>` is named.
2. **Real-world URL edge cases causing 16/16 Tier-2 blackouts:** Four historical `no-passer` runs passed Lean Tier 1 `16/16` and failed `vnu` `0/16` because real stories on HN carried invalid URLs: `https://1234.5` (`2026-10-13`), double-`#` fragments like `https://ramp.com/data/ai-index#adoption#overall` (`2026-10-29`, `2026-11-02`), and `http://%5C*.localhost:%5C*` (`2026-11-25`). Spec v4 closed this hole with total, kernel-decidable `Sanitize.validUrl` validation (IPv4 octets, bracketed IPv6, valid DNS/IDN labels with non-numeric TLDs, ports `1..65535`) and `Spec.titleHref` fallback to the story's item page.
3. **Void-element child discarding & HTML5 `<p>` auto-closing:** Lean's original `Html.render` skipped children for void tags (`br`, `hr`, `meta`, `link`), leaving a theoretical gap where `.el "br" [] [child]` could satisfy DOM checks while dropping bytes on disk. Spec v4 proved `Html.render_no_discard` (`voidOk`), banned block children directly inside `<p>` (which HTML5 parsers silently split), and proved `<a>`-in-`<a>` unwrapping (`Sanitize.Frag.toDomAt`).
4. **Vision-judge mode collapse:** Early runs rewarded "restraint", producing three nearly identical broadsheet releases in a row on `2026-10-09`. Switching the worked example to the plain human v0 baseline, placing the last 4 distinct winners on brief cooldown, verifying brief-specific DOM moves, and crowning winners via a top-4 pairwise bracket broke the collapse.

---

## Verify it yourself in 60 seconds

Requires Lean `4.34.1` via [`elan`](https://github.com/leanprover/elan) (and Node `20+`, Java, Playwright Chromium for Tier 2).

### 1. Build the proof and verify the axiom footprint

```bash
lake build && ./scripts/axiom-check.sh && lake exe hnformal selftest
```

`scripts/axiom-check.sh` verifies `#print axioms HnFormal.Render.render_ok` contains only:

```text
'HnFormal.Render.render_ok' depends on axioms: [propext, Classical.choice, Quot.sound]
```

### 2. Fetch live HN data and render locally with the proven binary

```bash
npm --prefix orchestrator ci
npm --prefix orchestrator run cli -- fetch --out data/latest.json
lake exe hnformal render data/latest.json out
lake exe hnformal check data/latest.json
```

### 3. Exercise the orchestrator without Lean or an Anthropic API key

```bash
npm --prefix orchestrator run typecheck
npm --prefix orchestrator test
npm --prefix orchestrator run cli -- tier2 --site orchestrator/test/fixture-site --out /tmp/t2.json
ANTHROPIC_MOCK=1 npm --prefix orchestrator run cli -- judge --site orchestrator/test/fixture-site --out /tmp/judge.json
```

---

## Documentation & artifacts

- [`DESIGN.md`](DESIGN.md) — Architecture, two-tier soundness claim, trusted base, and version-by-version design log (Spec v1 → v4).
- [`CONTRACT.md`](CONTRACT.md) — Exact data schemas, `hnformal` CLI interface, candidate evaluation protocol, Tier-2 gates, and guardrails.
- [`orchestrator/README.md`](orchestrator/README.md) — Orchestrator commands, environment variables, pricing/budget accounting, and offline mock testing.
- [`releases/`](releases/) & [`runs/`](runs/) — Every shipped `Render.lean`, `style.css`, screenshot, `report.json`, and run log (including failures).

<details>
<summary><strong>Operating the loop (OIDC auth, $3/day spend guardrails, kill switch, rollback)</strong></summary>

1. **Workload Identity Federation (no stored API key):** Each redesign job exchanges its GitHub Actions OIDC token for a short-lived Anthropic token via Console Workload Identity Federation:
   - Issuer: `https://token.actions.githubusercontent.com` (discovery JWKS)
   - Rule: `hn-formal-redesign` matching subject `repo:scasella@11952600/hn-formal@1411038814:ref:refs/heads/main` plus `ref`, `repository`, `repository_owner`, and `repository_owner_id` claims, targeting service account `hn-formal-ci` in the `Default` workspace.
   - Repository variables: `ANTHROPIC_FEDERATION_RULE_ID`, `ANTHROPIC_ORGANIZATION_ID`, `ANTHROPIC_SERVICE_ACCOUNT_ID`, `ANTHROPIC_WORKSPACE_ID`.
   - A Console workspace spend limit backs the orchestrator's `RUN_CAP_USD` (`$3`) and `MONTH_CAP_USD` (`$90`) caps. If authentication fails, the daily `redesign` run records a failure on the dashboard.
2. **Kill switch:** Commit an empty `KILL_SWITCH` file at the repo root on `main` to pause all workflows (`refresh`, `redesign`, `baseline`) immediately (every CLI command exits `0` printing `paused`).
3. **Workflow cadences:**
   - `refresh.yml` runs every 15 minutes (`*/15 * * * *`) and deploys to GitHub Pages (`https://scasella.github.io/hn-formal/`).
   - `redesign.yml` runs daily at `03:17 UTC` (`17 3 * * *`). To test loop changes manually, dispatch `redesign` with small `candidates` and `rounds` inputs (note: if a candidate passes, it releases to live).
   - `baseline.yml` is manual-only (verifies structural parity against live `news.ycombinator.com` HTML once per spec version).
4. **Rollback:** Restore any previous release's `Render.lean` and `style.css` and regenerate `README.md`:
   ```bash
   npm --prefix orchestrator run cli -- rollback <releaseId>
   ```
   Then commit the two restored files and `README.md` (note: releases proven under an older spec version will not build against a newer `Spec.lean` without updating the proof).
5. **Toolchain:** Lean `4.34.1` via `elan`; Node `22+`; Java for `vnu.jar`; Playwright Chromium (`npx playwright install chromium` inside `orchestrator/`).

</details>

License: [Apache-2.0](LICENSE).
