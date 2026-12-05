# hn-formal

**Live: [scasella.github.io/hn-formal](https://scasella.github.io/hn-formal/)**. The Hacker News front page, redesigned every night by an AI and proven in Lean 4 to render the data correctly before it ships, with no human review. How it works and every generation: [the loop page](https://scasella.github.io/hn-formal/loop/). Follow new generations by [Atom feed](https://scasella.github.io/hn-formal/feed.xml) or by watching this repo's [releases](https://github.com/scasella/hn-formal/releases) (Watch, then "Releases only").

<!-- generation:start -->
## Current generation

[![Front page of generation 20261205-123215-cd4c18a at 1280px](releases/20261205-123215-cd4c18a/index-1280.png)](https://scasella.github.io/hn-formal/)

Generation `20261205-123215-cd4c18a` (2026-12-05 12:32 UTC) · brief "compact dashboard" · judge 73/100 · novelty 74 · spec v3 · new DOM · 0 repair rounds · $0.06 · [report](releases/20261205-123215-cd4c18a/report.json)

### Previous generations

<p>
<a href="releases/20261204-053008-afa0d57/"><img src="releases/20261204-053008-afa0d57/index-375.png" width="120" alt="Generation 20261204-053008-afa0d57, judge 80"></a>
<a href="releases/20261203-032032-b16f8e8/"><img src="releases/20261203-032032-b16f8e8/index-375.png" width="120" alt="Generation 20261203-032032-b16f8e8, judge 81"></a>
<a href="releases/20261201-215747-e983ac1/"><img src="releases/20261201-215747-e983ac1/index-375.png" width="120" alt="Generation 20261201-215747-e983ac1, judge 81"></a>
<a href="releases/20261130-141556-345f218/"><img src="releases/20261130-141556-345f218/index-375.png" width="120" alt="Generation 20261130-141556-345f218, judge 81"></a>
<a href="releases/20261129-122857-61aaf60/"><img src="releases/20261129-122857-61aaf60/index-375.png" width="120" alt="Generation 20261129-122857-61aaf60, judge 83"></a>
<a href="releases/20261128-121758-a2f7387/"><img src="releases/20261128-121758-a2f7387/index-375.png" width="120" alt="Generation 20261128-121758-a2f7387, judge 83"></a>
</p>

Every generation, with its proof, stylesheet, report and screenshots, is under [releases/](releases/). Run history is on the [dashboard](https://scasella.github.io/hn-formal/loop/). This section is rewritten by the release step; see CONTRACT.md.
<!-- generation:end -->

**HN, formally.** An unofficial, read-only rendering of the Hacker News front
page and its discussion threads, produced by a renderer proven in Lean 4 to
render every possible HN API input correctly, redesigned autonomously by an
LLM loop, and released without human review whenever a candidate passes.

Not affiliated with Y Combinator. The original is at https://news.ycombinator.com.

See [DESIGN.md](DESIGN.md) for the agreed design, the two-tier claim, and the
trusted base; [CONTRACT.md](CONTRACT.md) for how the pieces fit.

## Status

- `HnFormal/Spec.lean` is the spec (version 2). `HnFormal/Render.lean` is
  whatever the loop last released, with its proof `render_ok`, which depends
  only on `propext`, `Classical.choice`, `Quot.sound`.
- The front page and all 30 threads render from live API data every 15
  minutes and pass both the executable check and the tier-2 browser suite.
- The loop (`orchestrator/`, `.github/workflows/redesign.yml`) runs daily;
  every release is under `releases/`, every run under `runs/`, both on the
  dashboard. The section above is rewritten by each release.

## Operating the loop

1. The loop authenticates with Workload Identity Federation: each job
   exchanges its GitHub OIDC token for a short-lived Anthropic token, so
   there is no API key secret. Setup is in the Console's Workload identity
   page (issuer `https://token.actions.githubusercontent.com`, discovery
   JWKS; rule `hn-formal-redesign` matching subject
   `repo:scasella@11952600/hn-formal@1411038814:ref:refs/heads/main` (the
   repo uses GitHub's immutable, ID-based subject format) plus the `ref`,
   `repository`, `repository_owner` and `repository_owner_id` claims,
   targeting service account `hn-formal-ci` in the Default workspace; a
   workspace spend limit there is a second cap behind the orchestrator's
   `RUN_CAP_USD` / `MONTH_CAP_USD`). The rule, organization,
   service account and workspace IDs go in the repository variables
   `ANTHROPIC_FEDERATION_RULE_ID`, `ANTHROPIC_ORGANIZATION_ID`,
   `ANTHROPIC_SERVICE_ACCOUNT_ID` and `ANTHROPIC_WORKSPACE_ID`. If
   authentication fails the daily `redesign` run records a failure on the
   dashboard; commit an empty `KILL_SWITCH` file at the repo root to pause
   every workflow instead.
2. To validate a change to the loop before the cron: dispatch `redesign` with
   small `candidates` and `rounds` inputs. It releases exactly like a
   scheduled run, so the live design changes if a candidate passes.
3. `refresh` runs every 15 minutes and deploys to GitHub Pages
   (https://scasella.github.io/hn-formal/). `redesign` runs daily at 03:17 UTC.
   `baseline` is manual only.
4. Rollback: `npm --prefix orchestrator run cli -- rollback <releaseId>`, then
   commit the two restored files and the README.

## Build and run

```bash
lake build && lake exe hnformal selftest
```

```bash
npm --prefix orchestrator ci && npm --prefix orchestrator run cli -- fetch --out data/latest.json
```

```bash
lake exe hnformal render data/latest.json out && lake exe hnformal check data/latest.json
```

Lean 4.34.1 via elan; Node 22+; Java for the HTML validator; Playwright
Chromium for tier 2 (`npx playwright install chromium` inside `orchestrator/`).

License: Apache-2.0.
