# HN, formally

**[Open the live site](https://scasella.github.io/hn-formal/)** · **[Explore all designs (`/loop/`)](https://scasella.github.io/hn-formal/loop/)** · **[Read the Lean spec](HnFormal/Spec.lean)** · **[Atom feed](https://scasella.github.io/hn-formal/feed.xml)** · **[Releases](https://github.com/scasella/hn-formal/releases)**

Every night, an AI redesigns the Hacker News front page and its 30 discussion threads from scratch—new HTML structure, new typography, new layout—and ships the winning design straight to production with **no human review**.

Normally, letting a language model rewrite a live website every night without a human checking the diff would be reckless. Sooner or later it would drop a story, mangle nested replies, break a link, inject hallucinated copy, or load an external resource.

Here, the AI does not generate HTML templates. It writes a **Lean 4 renderer alongside a mathematical proof** that its code obeys a frozen, human-written specification for *every possible Hacker News API response*. If the Lean kernel rejects the proof—or if a real browser catches broken contrast, horizontal overflow on mobile, hidden stories, or scrambled rankings—the candidate cannot ship.

> *Unofficial read-only mirror, not affiliated with Y Combinator. Interactive actions (voting, replying, logging in) link back to [news.ycombinator.com](https://news.ycombinator.com).*

<!-- generation:start -->
## Live right now: "editorial magazine"

[![Front page of generation 20261231-113426-c9b958f at 1280px](releases/20261231-113426-c9b958f/index-1280.png)](https://scasella.github.io/hn-formal/)

**Shipped:** Dec 31, 2026 at 11:34 UTC · **Judge:** 74/100 (brief 78, novelty 74, craft 68) · **Build:** Spec v5, new HTML structure · **Loop:** 1 repair round, $0.12 API cost

**Inspect this release:** [Lean 4 proof (`Render.lean`)](releases/20261231-113426-c9b958f/Render.lean) · [Stylesheet (`style.css`)](releases/20261231-113426-c9b958f/style.css) · [Mobile view (`375px`)](releases/20261231-113426-c9b958f/index-375.png) · [Discussion thread view](releases/20261231-113426-c9b958f/item-1280.png) · [Release report (`20261231-113426-c9b958f`)](releases/20261231-113426-c9b958f/report.json)

### Recent designs

<table>
  <tr>
    <td align="center" valign="top" width="33%">
      <a href="releases/20261230-111828-fc7c3f8/"><img src="releases/20261230-111828-fc7c3f8/index-375.png" width="150" alt="Generation 20261230-111828-fc7c3f8 (library catalog), score 79"></a><br>
      <strong>library catalog</strong><br>
      <sub>Dec 30, 2026 · 79/100 · $0.09</sub><br>
      <sub><a href="releases/20261230-111828-fc7c3f8/Render.lean">Proof</a> · <a href="releases/20261230-111828-fc7c3f8/style.css">CSS</a> · <a href="releases/20261230-111828-fc7c3f8/index-1280.png">Desktop</a> · <a href="releases/20261230-111828-fc7c3f8/item-1280.png">Thread</a></sub>
    </td>
    <td align="center" valign="top" width="33%">
      <a href="releases/20261229-115229-05f6806/"><img src="releases/20261229-115229-05f6806/index-375.png" width="150" alt="Generation 20261229-115229-05f6806 (two-tone poster), score 79"></a><br>
      <strong>two-tone poster</strong><br>
      <sub>Dec 29, 2026 · 79/100 · $0.09</sub><br>
      <sub><a href="releases/20261229-115229-05f6806/Render.lean">Proof</a> · <a href="releases/20261229-115229-05f6806/style.css">CSS</a> · <a href="releases/20261229-115229-05f6806/index-1280.png">Desktop</a> · <a href="releases/20261229-115229-05f6806/item-1280.png">Thread</a></sub>
    </td>
    <td align="center" valign="top" width="33%">
      <a href="releases/20261228-121804-8232167/"><img src="releases/20261228-121804-8232167/index-375.png" width="150" alt="Generation 20261228-121804-8232167 (type specimen), score 73"></a><br>
      <strong>type specimen</strong><br>
      <sub>Dec 28, 2026 · 73/100 · $0.11</sub><br>
      <sub><a href="releases/20261228-121804-8232167/Render.lean">Proof</a> · <a href="releases/20261228-121804-8232167/style.css">CSS</a> · <a href="releases/20261228-121804-8232167/index-1280.png">Desktop</a> · <a href="releases/20261228-121804-8232167/item-1280.png">Thread</a></sub>
    </td>
  </tr>
  <tr>
    <td align="center" valign="top" width="33%">
      <a href="releases/20261227-104953-1886002/"><img src="releases/20261227-104953-1886002/index-375.png" width="150" alt="Generation 20261227-104953-1886002 (retro BBS), score 73"></a><br>
      <strong>retro BBS</strong><br>
      <sub>Dec 27, 2026 · 73/100 · $0.08</sub><br>
      <sub><a href="releases/20261227-104953-1886002/Render.lean">Proof</a> · <a href="releases/20261227-104953-1886002/style.css">CSS</a> · <a href="releases/20261227-104953-1886002/index-1280.png">Desktop</a> · <a href="releases/20261227-104953-1886002/item-1280.png">Thread</a></sub>
    </td>
    <td align="center" valign="top" width="33%">
      <a href="releases/20261226-103848-946bf3d/"><img src="releases/20261226-103848-946bf3d/index-375.png" width="150" alt="Generation 20261226-103848-946bf3d (timeline), score 83"></a><br>
      <strong>timeline</strong><br>
      <sub>Dec 26, 2026 · 83/100 · $0.11</sub><br>
      <sub><a href="releases/20261226-103848-946bf3d/Render.lean">Proof</a> · <a href="releases/20261226-103848-946bf3d/style.css">CSS</a> · <a href="releases/20261226-103848-946bf3d/index-1280.png">Desktop</a> · <a href="releases/20261226-103848-946bf3d/item-1280.png">Thread</a></sub>
    </td>
    <td align="center" valign="top" width="33%">
      <a href="releases/20261225-110208-ada3372/"><img src="releases/20261225-110208-ada3372/index-375.png" width="150" alt="Generation 20261225-110208-ada3372 (editorial magazine), score 75"></a><br>
      <strong>editorial magazine</strong><br>
      <sub>Dec 25, 2026 · 75/100 · $0.11</sub><br>
      <sub><a href="releases/20261225-110208-ada3372/Render.lean">Proof</a> · <a href="releases/20261225-110208-ada3372/style.css">CSS</a> · <a href="releases/20261225-110208-ada3372/index-1280.png">Desktop</a> · <a href="releases/20261225-110208-ada3372/item-1280.png">Thread</a></sub>
    </td>
  </tr>
</table>

Browse all 84 shipped designs—with screenshots, Lean proofs, stylesheets, and failed runs—on the **[interactive loop page](https://scasella.github.io/hn-formal/loop/)** or under [`releases/`](releases/). *(This section updates automatically whenever a new design ships.)*
<!-- generation:end -->

---

## How it works

Two automated loops keep the site running: one reinvents the design once a day, and the other keeps the stories fresh around the clock.

```mermaid
flowchart LR
    subgraph Nightly["Every Night (<= $3/day budget)"]
        B["16 Design Briefs (recent winners on cooldown)"] --> C["16 Parallel AI Candidates (up to 6 repair rounds)"]
        C --> T1["Tier 1: Lean 4 Kernel Proof + Axiom Check"]
        T1 -->|Pass| T2["Tier 2: Headless Chromium Suite"]
        T1 -->|Compiler error| C
        T2 -->|Browser error| C
        T2 -->|Pass| J["Vision Scoring + One Restyle + Top-4 Head-to-Head Finals"]
        J --> R["Ship Winner to main (zero human review)"]
    end

    subgraph Refresh["Around the Clock"]
        API["Hacker News Firebase API (top 30 + comment trees)"] --> BIN["Compiled Lean Binary"]
        BIN --> PAGES["Static HTML + CSS on GitHub Pages"]
    end

    R -.->|Recompiles renderer| BIN
```

### 1. The nightly redesign
Once a day, GitHub Actions spins up 16 parallel jobs using `claude-haiku-5-5` inside a hard **\$3.00 daily budget**:

- **Distinct structural briefs:** Each candidate gets a different design brief—a dense trading-desk table, a Swiss modernist grid, a library card catalog, a two-tone poster, warm book paper, a retro BBS, an editorial magazine. Every brief requires a real structural change in HTML (such as `<table>` rows, `<article>` cards, `<dl>` definition lists, or `<blockquote>` comments), and the last four winning styles go on cooldown so the site doesn't repeat itself.
- **Compiler-guided repair:** Each candidate may edit only two files: [`HnFormal/Render.lean`](HnFormal/Render.lean) and [`site/style.css`](site/style.css). When a proof fails to compile or a browser check fails, the error output is fed back to the model for up to 6 repair rounds.
- **One answer to the critique:** A design that passes is scored by a vision model, and its notes go back for one revision of the stylesheet. The revision replaces the original only if it passes every browser check again and wins side by side.
- **Head-to-head finals:** Every candidate that clears both the Lean kernel and the browser suite is scored against the current live site. The top four finalists then compete in a pairwise visual bracket to pick the design that ships. If nothing passes, the previous day's build stays live and the failed run is logged publicly.

### 2. The refresh
A separate workflow, which starts its next run 15 minutes after each one finishes, fetches the current top 30 stories and their comment threads from the public Hacker News Firebase API, runs the **compiled Lean binary**—the exact program whose proof the kernel verified—and deploys pure static HTML and CSS to GitHub Pages. Comment threads collapse and expand natively using `<details open>` and `<summary>`, with zero JavaScript anywhere on the rendered pages.

---

## What is proven, what is checked, and what is trusted

A mathematical proof over a DOM tree does not by itself prove that CSS didn't paint white text on a white background. Rather than blurring those boundaries, `hn-formal` separates them explicitly.

### Tier 1 — Proven in the Lean 4 kernel *(holds for all possible inputs)*
Before a renderer can compile, it must prove `render_ok` against [`HnFormal/Spec.lean`](HnFormal/Spec.lean) using only Lean's three standard foundational axioms (`propext`, `Classical.choice`, `Quot.sound`—no `sorry`, no custom axioms, and no `native_decide`):

- **Complete data fidelity:** Every story on the front page appears in exact API order with its title, link, domain, score, author, relative age, and discussion link. Every thread renders the story and its full comment forest to arbitrary depth with parent-child nesting intact—covering all five HN item types (`story`, `job`, `comment`, `poll`, `pollopt`), including deleted and dead items.
- **No hallucinated text (the content gate):** Every text node on the page is proven to come verbatim from the API payload or from a small fixed list of navigation and footer words (`"points"`, `"comments"`, `"by"`, `"More"`, story ranks `1–30`, and the one-sentence site description). The same gate covers attributes a reader sees or hears, such as `aria-label` and `title`. The AI cannot invent headlines, editorialize, or sneak in hidden prompts.
- **No silent cuts:** The fetcher stops at 400 comments or 50 levels per story. A thread that was cut must say so and link to the full discussion on HN.
- **No link spoofing or HTML injection:** Every link must point to a known HN route, an internal thread page, or the item's validated URL. Raw HTML fragments in HN comments pass through a verified allowlist parser ([`HnFormal/Sanitize.lean`](HnFormal/Sanitize.lean)) that keeps only safe formatting (`p`, `br`, `i`, `a`, `code`, `pre`), unwraps nested links, validates URL hosts and ports, and falls back cleanly when a user posts a malformed URL.
- **Exact HTML serialization:** Void tags (`<br>`, `<hr>`, `<meta>`, `<link>`) are proven childless so serialization never silently drops content, `<p>` elements cannot contain block tags that an HTML5 parser would split apart, every `<details>` thread ships `open` by default, and all text and attributes are escaped ([`HnFormal/Html.lean`](HnFormal/Html.lean)). Comment forests are assembled by a total, cycle-cutting builder ([`HnFormal/Tree.lean`](HnFormal/Tree.lean)) proven never to loop or duplicate nodes.

### Tier 2 — Checked per release in Chromium *(holds for the rendered pages)*
Because CSS layout and color rendering live outside the Lean proof, every candidate is opened in headless Chromium ([`orchestrator/src/tier2.ts`](orchestrator/src/tier2.ts)) before it is eligible to ship:

- **Visual presence & reading order:** Every story, comment, and piece of item data must be visible at both `1280px` desktop and `375px` mobile widths, with no text cut off or reachable only by scrolling sideways, no overlapping story cards, and top-to-bottom visual positions that match HN's rank order—closing the loophole where CSS `display: none` or `flex-direction: column-reverse` could hide or reorder proven HTML.
- **No CSS text injection or tracking:** Static and browser checks reject `@import`, external `url()` assets, inline scripts, and any CSS that could print text of its own (standard list bullets and numbering aside). Pages ship with a `Content-Security-Policy` that blocks all scripts and external origins.
- **Legibility & accessibility:** Every page must pass the W3C Nu HTML5 validator with zero errors, `axe-core` with zero serious or critical violations, WCAG contrast checks (`4.5:1` body text, `3:1` large display type), and `375px` mobile layout without horizontal scrolling.

### Trusted computing base *(assumed correct, not proven)*
We trust the Lean 4 kernel (`v4.34.1`) to check the proof, the Lean compiler and runtime to compile the proven source faithfully, the JSON parser in [`Main.lean`](Main.lean) that decodes API responses into Lean structs, the Firebase API fetcher, GitHub Actions, GitHub Pages, and the host OS.

---

## Lessons from 80+ autonomous runs

Between October and December 2026, the loop executed **82 runs (1,175 candidates)** for roughly **\$99 in total API spend** (~**\$1.35 per full 16-candidate run**). Over **99.5%** of candidates closed their Lean 4 proofs; **75 generations** shipped with zero human edits. Running formal proofs against live, messy internet data surfaced bugs that neither unit tests nor static types would have caught:

1. **Messy real-world URLs broke four nightly runs in a row.** Four early runs saw all 16 candidates pass their Lean proofs and then fail W3C HTML validation in lockstep. The culprit wasn't the AI—it was real links posted on Hacker News, including `https://1234.5` (an invalid numeric top-level domain), URLs with two `#` fragment delimiters (`...#adoption#overall`), and `http://\*.localhost`. Because the old spec required linking verbatim to the story's URL, every candidate was *mathematically forced* to emit invalid HTML. Spec v4 moved full host/port/TLD URL validation into Lean and specified an automatic fallback to the story's discussion page.
2. **Blank titles and empty comment links.** Live HN data occasionally contains stories with whitespace-only titles or user comments containing `<a href="..."></a>` with no clickable text—both of which fail screen-reader accessibility rules. Writing the accessibility theorem forced explicit fallbacks (`"untitled"`, `"anonymous"`, and `"link"`).
3. **The void-tag soundness loophole.** HTML void elements like `<hr>` and `<br>` have no closing tag, so an early version of the HTML serializer ignored their children. In theory, a candidate could have tucked required stories inside an `<hr>` node in Lean's DOM—satisfying the proof while writing nothing to disk. Spec v4 requires void nodes to be childless and proves in `Html.lean` that serialization never discards children.
4. **Aesthetic mode collapse.** When early prompts showed the previous night's winner as an example and rewarded "restraint," the loop designed the exact same serif newspaper broadsheet three nights in a row—and later gravitated repeatedly toward card grids. Replacing the example with a plain baseline renderer, enforcing brief-specific HTML tags, putting recent winning styles on a 4-run cooldown, and judging finalists side by side broke the habit; the very first run under those rules shipped a bold yellow-and-crimson poster design that had never won in 65 prior tries.

---

## Try it locally

You can verify the live proof in under a minute with [`elan`](https://github.com/leanprover/elan) (Lean `4.34.1`). Node `20+`, Java, and Playwright Chromium are needed only if you want to run the fetcher and browser checks.

### Verify the proof and axiom footprint
```bash
lake build && ./scripts/axiom-check.sh && lake exe hnformal selftest
```
`axiom-check.sh` asks Lean directly which axioms `render_ok` relies on and fails if anything beyond `{propext, Classical.choice, Quot.sound}` appears.

### Render live Hacker News stories on your machine
```bash
npm --prefix orchestrator ci
npm --prefix orchestrator run cli -- fetch --out data/latest.json
lake exe hnformal render data/latest.json out
lake exe hnformal check data/latest.json
```
Open `out/index.html` (with `site/style.css` alongside it, or run `./scripts/build-site.sh data/latest.json out` for the full site including `/loop/`).

### Run the orchestrator test suite (no Lean or API key required)
```bash
npm --prefix orchestrator run typecheck
npm --prefix orchestrator test
```

---

## Further reading

- **[`DESIGN.md`](DESIGN.md)** — Why the system is architected this way: the verification boundary, anti-collapse mechanics, budget math, accepted tradeoffs, and how the spec evolved from v1 to v5.
- **[`CONTRACT.md`](CONTRACT.md)** — Exact file boundaries, JSON schemas, CLI exit codes, and the candidate evaluation protocol.
- **[`orchestrator/README.md`](orchestrator/README.md)** — Practical reference for running, testing, and operating the TypeScript loop, including keyless OIDC authentication, spend caps, the kill switch, and one-command rollbacks.

License: [Apache-2.0](LICENSE).
