# Orchestrator CLI & Operations Guide

[Root README](../README.md) · [Architecture & Design (`DESIGN.md`)](../DESIGN.md) · [Interface Contract (`CONTRACT.md`)](../CONTRACT.md) · [Lean Specification (`Spec.lean`)](../HnFormal/Spec.lean) · [Live Loop Dashboard (`/loop/`)](https://scasella.github.io/hn-formal/loop/)

---

The `orchestrator/` package is the TypeScript engine that drives `hn-formal`: it fetches live Hacker News data from Firebase, runs redesign candidates through the Lean 4 compiler and headless Chromium checks, scores and compares passing designs with a vision model, cuts releases, and enforces hard spend and safety guardrails.

## Quick start

Requires **Node 20+** (CI runs on Node 22). **Java** is required to run the W3C HTML validator (`vnu.jar`, downloaded automatically on first use), and **Lean 4.34.1** (via `elan`) is required only when running real `candidate` or `redesign` builds.

```bash
cd orchestrator
npm ci
npx playwright install chromium   # one-time browser setup for Tier-2 checks
npm run typecheck
npm test
```

Invoke any CLI command from the repo root or inside `orchestrator/`:

```bash
npm --prefix orchestrator run cli -- <command> [options]
```

> **Kill switch:** Before doing any work, every command checks whether a `KILL_SWITCH` file exists at the repository root. If present, the command prints `paused` and exits `0` immediately.

---

## CLI command reference

### Data & verification

#### `fetch --out data/latest.json [--cache orchestrator/.cache/items]`
Fetches the first 30 live items from `/v0/topstories.json` on the public Hacker News Firebase API (skipping any `null` entries so `top` always has 30 items) and walks each story's comment tree (`kids` and poll `parts`) breadth-first up to `MAX_COMMENTS_PER_STORY` (`400`) and `MAX_DEPTH` (`50`).
- Uses an on-disk per-item TTL cache (`15m` for active stories and comments under 24h old, `4h` for comments 1–7 days old, `24h` for older comments) so frequent site refreshes are mostly delta requests.
- Lists stories whose comments were cut at a cap in `truncated`, so their pages carry a notice.
- Runs at concurrency 16 with exponential backoff on `429`, `5xx`, and transient network failures.

#### `tier2 --site out/ --out report.json [--all-pages]`
Starts a local static HTTP server rooted at `--site` under the GitHub Pages prefix (`/hn-formal`, returning `404` for unprefixed paths so broken relative links fail locally just as they would in production) and runs all six browser gates:
1. **`vnu`:** W3C Nu HTML5 validator across every `.html` file (`0` errors).
2. **`axe`:** `@axe-core/playwright` on `index.html` and 3 thread pages (`0` serious/critical violations; pass `--all-pages` to check all 31 pages).
3. **`contrast`:** Computed foreground-over-background WCAG contrast on every visible text node (`>= 4.5:1`, or `>= 3.0:1` for `>= 24px` or bold `>= 18.66px` text; text over gradients or background images fails).
4. **`reflow`:** No horizontal scrolling at a `375px` mobile viewport (`scrollWidth <= 375`).
5. **`csp`:** No `<script>`, `on*=` attributes, `javascript:` URLs, external origins, `@import`, or unauthorized `url()` rules in computed stylesheets.
6. **`layout`:** Every story, comment, and data field must be visible (`>= 2x2px`, `opacity > 0.1`) at both `1280px` and `375px`, with no text cut off or hidden in a sideways scroller, every font must load, and front-page stories must appear in monotonic visual reading order without overlapping (`<= 25%`).

Exits `0` when all six checks pass, `1` otherwise.

#### `baseline --fixtures fixtures/baseline/<timestamp> [--out report.json]`
Compares a manually captured snapshot of real `news.ycombinator.com` HTML against the proven Lean binary rendered on the same 30 story IDs fetched from Firebase. Exits `1` on any structural `FAIL` (mismatched title, author, comment parent, or presence of a comments link).

---

### Candidate synthesis, judging, & releases

#### `candidate --n <i> --run <runId> [--data data/latest.json] [--rounds 6] [--candidates 16] [--out runs/<runId>/cand-<i>.json]`
Runs one candidate's generate-and-repair loop inside an isolated scratch directory (`COPY_LAKE=1` copies `.lake` so the Lean library doesn't recompile):
1. Builds a byte-identical cached system prefix shared across all 16 candidates: instructions, read-only `HnFormal/*.lean` sources, and the fixed plain worked example (`examples/Render.v0.lean` and `examples/style.v0.css`).
2. Assigns a rotating design brief from `src/prompts.ts` (`BRIEFS`, 24 total), automatically placing up to 4 recent winning briefs from `releases/index.json` on cooldown; the 16 daily slots always get 16 different briefs.
3. Streams structured JSON `{ renderLean, styleCss, designNotes }` from `claude-haiku-5-5` (default effort `xhigh`, stepping down one level if `max_tokens` is hit). Each repair round is a fresh single-turn request carrying the previous files and the failing stage's output (`css-lint`, `lake-build`, `axioms`, `selftest`, `render`, `tier2:*`, or soft `structure`/`brief` checks during the first 2 rounds).
4. Once both Tier 1 and Tier 2 pass, captures screenshots (`index-1280.png`, `index-375.png`, `item-1280.png`, and `preview.png`) and scores the design with the vision judge. Always exits `0` unless the process itself crashed; candidate failures are recorded in `cand-<i>.json`.
5. With budget for three more calls, sends the judge's notes back for one stylesheet-only revision (`src/polish.ts`) and keeps it only if it passes every check again and beats the original.

#### `judge --site out/ --out judge.json [--shots <dir>]`
Standalone screenshot and vision-scoring command against an already-rendered directory. Never throws; a failed judge call records `score: null`.

#### `aggregate --run <runId> [--dir runs/<runId>/] [--no-release]`
Collects `cand-*.json` artifacts, records authoritative spend in `runs/spend-<YYYY-MM>.json`, ranks passing candidates, runs a single-elimination **pairwise vision finals bracket** (`judgePairwise`) among the top 4 passers within the reserved finals budget, writes `runs/<runId>.json` and `runs/index.json`, and cuts a release for the winner (unless `--no-release` is passed).

#### `redesign [--run <runId>] [--candidates 16] [--rounds 6] [--parallel 1] [--data data/latest.json]`
Local all-in-one runner: fetches HN data if missing, runs `N` candidates in-process (sequentially or `--parallel K`), and calls `aggregate`.

---

### Release management & operations

#### `release --from runs/<runId>/cand-<i>.json`
Archives the winning candidate under `releases/<YYYYMMDD-HHMMSS>-<shortsha>/`, prepends `report.json` to `releases/index.json`, copies `Render.lean` and `style.css` into the live paths, and updates `README.md`. Does not create a git commit.

#### `rollback <releaseId>`
Restores `HnFormal/Render.lean` and `site/style.css` from `releases/<releaseId>/` and updates `README.md` to point to that generation (printing a warning if the target release was proven against an older `Spec.lean` version). Commit the restored files and push to complete the rollback.

#### `readme` & `site-extras --out <siteDir>`
- `readme` regenerates the `<!-- generation:start --> ... <!-- generation:end -->` showcase in `README.md` from `releases/index.json`.
- `site-extras` writes deterministic `feed.xml`, `sitemap.xml`, and `preview.png` into a built Pages directory (called by `scripts/build-site.sh`).

#### `spend --month [YYYY-MM]`
Prints month-to-date spend, call count, and remaining monthly cap from `runs/spend-YYYY-MM.json`.

---

## Operating the production loop

### 1. Budget architecture (`<= $3.00/day`, `<= $90/month`)
Costs are calculated on every response from token usage at Claude Haiku 5.5 list prices (`$0.10 / $0.50` per MTok in/out up to 100K prompt tokens; `$0.50 / $2.50` above 100K, with `0.1x` cache reads and `1.25x`/`2x` 5m/1h cache writes). Prompts estimated over 100K tokens are refused before sending unless `ALLOW_OVER_100K=1` is set.

Because the 16 candidates run in separate parallel GitHub Actions jobs with no shared memory during execution, the daily `$3.00` cap (`RUN_CAP_USD`) is partitioned deterministically:
- **`$0.20` (`FINALS_CAP_USD`)** is reserved for the `aggregate` pairwise finals bracket (3 vision calls typically cost `~$0.006`).
- **`$2.80`** is divided across the 16 candidates (**`$0.175` per candidate**), with pre-call headroom reserves (`GENERATE_RESERVE_USD = $0.025`, `JUDGE_RESERVE_USD = $0.005`) and dynamic `max_tokens` clamping so concurrent jobs cannot overshoot `$3.00` while streaming their final call.

### 2. Keyless authentication (Workload Identity Federation)
CI jobs hold no stored Anthropic API key. Each job exchanges a freshly minted GitHub Actions OIDC JWT (`audience: https://api.anthropic.com`) for a short-lived Anthropic token:
- **Issuer:** `https://token.actions.githubusercontent.com` (discovery JWKS)
- **Federation rule:** matches GitHub's immutable ID-based subject claim (`repo:scasella@11952600/hn-formal@1411038814:ref:refs/heads/main`) plus `ref`, `repository`, `repository_owner`, and `repository_owner_id`, targeting a dedicated service account and Console workspace with a backup spend limit.
- **Repository variables (not secrets):** `ANTHROPIC_FEDERATION_RULE_ID`, `ANTHROPIC_ORGANIZATION_ID`, `ANTHROPIC_SERVICE_ACCOUNT_ID`, and `ANTHROPIC_WORKSPACE_ID`. Locally, the SDK falls back to `ANTHROPIC_API_KEY` or standard local credentials. Error logs pass through a key redactor.

### 3. Workflow cadences
- **`refresh.yml`** updates the `data` branch cache, runs `scripts/build-site.sh`, and deploys to GitHub Pages. When it finishes it starts **`refresh-tick.yml`**, which waits on the `refresh-wait` environment's timer and dispatches `refresh.yml` again. GitHub often runs the `*/15` cron hours late, so it only restarts a broken chain.
  - One-time setup, needed before the chain can run: `gh api -X PUT repos/<owner>/<repo>/environments/refresh-wait -F wait_timer=15`. Without the timer the tick fails instead of looping, and only the cron refreshes the site.
  - To stop the chain, commit `KILL_SWITCH` or disable `refresh-tick.yml`.
- **`redesign.yml`** runs once daily (`17 3 * * *`) and on manual dispatch (with configurable `candidates` and `rounds` inputs). On a release, it pushes the bot commit, cuts a GitHub Release for watchers, and triggers `refresh.yml`.
- **`ci.yml`** runs on every push and PR, checking `Render.lean`, `examples/Render.v0.lean`, axioms, `selftest`, `css-lint`, TypeScript types, unit tests, and `path-guard.sh`.
- **`baseline.yml`** is manual-only (run once per spec version bump).

---

## Testing offline (no Lean toolchain or API key needed)

Set `ANTHROPIC_MOCK=1` and point `HNFORMAL_BIN` at `test/fake-hnformal.sh` to exercise the entire repair, judging, aggregation, release, and rollback pipeline offline (the mock candidate intentionally fails `css-lint` in round 1 with `content: "oops"` and passes in round 2):

```bash
cd orchestrator

# Run Tier 2 and mocked vision judge on the hand-written fixture site
npm run cli -- tier2 --site test/fixture-site --out /tmp/t2.json
ANTHROPIC_MOCK=1 npm run cli -- judge --site test/fixture-site --out /tmp/judge.json

# Exercise candidate -> aggregate (with pairwise finals) -> rollback in a scratch repo
export REPO_ROOT=/tmp/hn-scratch ANTHROPIC_MOCK=1 \
  HNFORMAL_BIN=$PWD/test/fake-hnformal.sh LAKE_BUILD_CMD="echo ok" \
  AXIOM_CHECK_CMD="echo \"'HnFormal.Render.render_ok' depends on axioms: [propext, Classical.choice, Quot.sound]\""
mkdir -p "$REPO_ROOT/HnFormal" "$REPO_ROOT/site" "$REPO_ROOT/data"
npm run cli -- fetch --out "$REPO_ROOT/data/latest.json"
npm run cli -- candidate --n 0 --run T1 --rounds 3 --candidates 2
npm run cli -- candidate --n 1 --run T1 --rounds 3 --candidates 2
npm run cli -- aggregate --run T1
npm run cli -- spend --month
```

---

## Environment variables

### Model, effort, & prompt cache
| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `ANTHROPIC_API_KEY` | – | Local API key (unused in CI when OIDC federation variables are set) |
| `ANTHROPIC_FEDERATION_*` | – | `RULE_ID`, `ORGANIZATION_ID`, `SERVICE_ACCOUNT_ID`, `WORKSPACE_ID` for CI OIDC |
| `HNFORMAL_MODEL` | `claude-haiku-5-5` | Model used for candidate generation and vision judging |
| `GENERATE_EFFORT`, `JUDGE_EFFORT` | `xhigh`, `low` | Adaptive thinking effort (`low \| medium \| high \| xhigh \| max`) |
| `GENERATE_MAX_TOKENS` | `120000` | Per-call output budget (adaptive thinking tokens count toward this cap) |
| `CACHE_TTL` | `1h` | Prompt cache TTL (`5m` or `1h`) on the shared library prefix |
| `PREFIX_MAX_TOKENS`, `PREFIX_WARN_TOKENS` | `90000`, `60000` | Hard ceiling and warning threshold for the cached system prefix |
| `ALLOW_OVER_100K` | – | Set to `1` to allow prompts estimated above the 100K-token pricing tier |
| `ANTHROPIC_MOCK` | – | Set to `1` to use canned responses from `test/mock/*.json` with zero network calls |

### Spend & loop controls
| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `RUN_CAP_USD`, `MONTH_CAP_USD` | `3`, `90` | Per-run and monthly USD ceilings |
| `MAX_CALLS`, `CANDIDATES` | `128`, `16` | Total call cap per run and default candidate count |
| `FINALS_CAP_USD`, `FINALS_MAX_CALLS` | `min(0.20, 0.08 * RUN_CAP_USD)`, `min(8, rem)` | Reserved budget for the `aggregate` pairwise finals bracket |
| `CANDIDATE_CAP_USD`, `MAX_CALLS_PER_CANDIDATE` | `(RUN_CAP_USD - FINALS_CAP_USD) / N`, `ceil(MAX_CALLS / N)` | Per-candidate budget share |
| `GENERATE_RESERVE_USD`, `JUDGE_RESERVE_USD` | `0.025`, `0.005` | Pre-call headroom checked before starting an API call |
| `STRUCTURE_ROUNDS` | `2` (`0` in mock) | Early rounds where CSS-only restyles or missing brief moves trigger soft repair |
| `POLISH_ROUNDS`, `POLISH_MIN_USD` | `1`, `0.04` | Set `POLISH_ROUNDS=0` to skip the judge-driven stylesheet revision; budget that must be left before one starts |
| `JUDGE_FINALS` | enabled | Set to `0` to skip the pairwise finals bracket and use scalar scores only |

### Data fetching, paths, & stage commands
| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `MAX_COMMENTS_PER_STORY`, `MAX_DEPTH` | `400`, `50` | Per-story comment count and nesting depth fetch limits |
| `ITEM_TTL_SECONDS`, `AGED_ITEM_TTL_SECONDS`, `OLD_ITEM_TTL_SECONDS` | `900`, `14400`, `86400` | Cache TTLs (`<24h`, `1–7d`, `>7d`) |
| `FETCH_CONCURRENCY` | `16` | Parallel Firebase requests during `fetch` |
| `REPO_ROOT`, `ORCH_CACHE_DIR` | `..`, `orchestrator/.cache` | Repository root and cache directory (`items/`, `vnu.jar`) |
| `SITE_URL`, `SITE_PREFIX` | `https://scasella.github.io/hn-formal/`, `/hn-formal` | Public URL and path prefix stripped by the local Tier-2 static server |
| `HNFORMAL_BIN` | `lake exe hnformal` | Lean executable command (overridden in offline tests) |
| `CSS_LINT_CMD`, `LAKE_BUILD_CMD`, `AXIOM_CHECK_CMD`, `SELFTEST_CMD`, `RENDER_CMD` | standard stage commands | Override individual Tier-1 commands for testing |
| `STAGE_TIMEOUT_SECONDS`, `LAKE_BUILD_TIMEOUT_SECONDS` | `900`, `3600` | Per-stage execution timeouts |
| `CANDIDATE_WORKDIR`, `COPY_LAKE`, `KEEP_WORKDIR` | temp dir, unset, unset | Scratch directory controls (`COPY_LAKE=1` copies `.lake`) |
| `VNU_JAR`, `VNU_URL` | `.cache/vnu.jar`, GitHub latest | Path or download URL for the W3C Nu HTML validator |
| `SPEC_VERSION` | read from `Spec.lean` | Optional override for `specVersion` in release reports |

---

## Source layout

```text
src/
  cli.ts           Command-line argument parser and subcommand dispatch
  anthropic.ts     Anthropic SDK client, OIDC federation, pricing, structured streaming, mock mode
  prompts.ts       System instructions, 20 structural briefs, cooldown rotation, judge rubrics
  guardrails.ts    Kill switch, $3/day & $90/mo Budget accounting, monthly spend ledger, key redaction
  hn.ts            Firebase API client with tiered TTL disk cache and breadth-first tree walking
  fetch.ts         `fetch` command and `data/latest.json` schema validation
  candidate.ts     Single-candidate generate + repair loop, Tier-1 stages, soft structure/brief checks
  tier2.ts         Playwright + Chromium runner (`vnu`, `axe`, `contrast`, `reflow`, `csp`, `layout`)
  browser/         Plain-JS browser probes (`contrast.js`, `csp.js`, `layout.js`)
  judge.ts         Screenshot capture, scalar vision scoring, and pairwise finalist comparison
  aggregate.ts     Run aggregation, top-4 finals bracket, spend recording, winner release
  release.ts       Release archiving, `releases/index.json` updates, and `rollback`
  readme.ts        Deterministic generator for the showcase section in `README.md`
  siteExtras.ts    Generator for `feed.xml`, `sitemap.xml`, and `preview.png`
  baseline.ts      Structural parity checker against real Hacker News HTML fixtures
  redesign.ts      Local all-in-one multi-candidate runner
  spend.ts         Monthly spend summary command
  server.ts        Prefix-aware local static server for Tier-2 and screenshot runs
  types.ts         TypeScript interfaces matching `CONTRACT.md`
  util.ts          Atomic file writes, subprocess runner, hashing, and concurrency helpers
```
