import assert from "node:assert/strict";
import { test } from "node:test";
import { costOf, PRICING } from "../src/anthropic.js";
import { buildRunRecord, pickWinner } from "../src/aggregate.js";
import { cssLint } from "../../scripts/css-lint.mjs";
import { validateData } from "../src/fetch.js";
import { BRIEFS, briefFor, briefBlock, roundMessages } from "../src/prompts.js";
import type { CandidateRecord, DataJson } from "../src/types.js";
import { tail } from "../src/util.js";

test("costOf: low tier with 1h cache write", () => {
  const c = costOf({
    input_tokens: 1200,
    output_tokens: 6000,
    cache_creation_input_tokens: 40000,
    cache_read_input_tokens: 0,
    cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 40000 },
  });
  assert.equal(c.tier, "low");
  assert.equal(c.promptTokens, 41200);
  // 1200*0.1 + 40000*2*0.1 + 6000*0.5 per MTok
  assert.ok(Math.abs(c.usd - (0.00012 + 0.008 + 0.003)) < 1e-9);
});

test("costOf: cache read and the >100K rate card", () => {
  const c = costOf({ input_tokens: 5000, output_tokens: 1000, cache_read_input_tokens: 98000 });
  assert.equal(c.tier, "high");
  assert.ok(Math.abs(c.usd - (0.0025 + 98000 * 0.1 * 0.5e-6 + 0.0025)) < 1e-9);
  assert.equal(PRICING.tierSplitTokens, 100_000);
});

test("cssLint: the stylesheet cannot print text, and every shipped one passes", async () => {
  // The full fixture list is scripts/css-lint.test.sh; these are the routes that once worked.
  assert.deepEqual(cssLint('a::before { content: ""; } b { content: none }'), []);
  assert.deepEqual(cssLint("@font-face { src: url(/hn-formal/fonts/x.woff2) }"), []);
  assert.equal(cssLint('a::before { content: "hi" }').length, 1);
  assert.equal(cssLint('li { list-style-type: "RETRACTED BY AUTHOR: " }').length, 1);
  assert.equal(cssLint(':root { --x: "hi" } li { list-style-type: var(--x) }').length, 1);
  assert.equal(cssLint('a { font-family: "/*" } b::before { content: "hi" } c { font-family: "*/" }').length, 1);
  assert.equal(cssLint("a { background: url(https://x.com/i.png) }").length, 1);
  assert.equal(cssLint('@import url("/x.css");').length, 2); // @import + url outside /fonts/
  const fs = await import("node:fs/promises");
  const { fromRepo } = await import("../src/paths.js");
  let swept = 0;
  for (const id of await fs.readdir(fromRepo("releases"))) {
    const css = await fs.readFile(fromRepo("releases", id, "style.css"), "utf8").catch(() => null);
    if (css === null) continue;
    assert.deepEqual(cssLint(css), [], id);
    swept++;
  }
  assert.ok(swept >= 75);
});

test("briefs: unique keys, a verified move each, slot rotation by day", () => {
  const keys = new Set(BRIEFS.map((b) => b.key));
  assert.equal(keys.size, BRIEFS.length);
  for (const b of BRIEFS) assert.ok(b.title && b.text.length > 80 && b.move && typeof b.check === "function");
  assert.equal(briefFor(0, "20261009-000000").key, briefFor(BRIEFS.length, "20261009-000000").key);
  assert.notEqual(briefFor(0, "20261009-000000").key, briefFor(0, "20261010-000000").key);
  assert.equal(briefFor(0).key, BRIEFS[0]!.key);
});

test("roundMessages: first round has no previous files; repair rounds carry them", () => {
  const first = roundMessages({ round: 1, maxRounds: 10 });
  assert.equal(first.length, 1);
  assert.equal(first[0]!.role, "user");
  const repair = roundMessages({
    round: 2,
    maxRounds: 10,
    previous: { renderLean: "LEAN", styleCss: "CSS", designNotes: "NOTES" },
    failure: { stage: "lake-build", output: "x".repeat(20_000) },
  });
  const text = String(repair[0]!.content);
  assert.ok(text.includes("LEAN") && text.includes("CSS") && text.includes("NOTES"));
  assert.ok(text.includes("lake-build"));
  assert.ok(text.includes("truncated"));
  assert.ok(text.length < 20_000);
});

test("tail keeps the end", () => {
  const t = tail("abcdef", 3);
  assert.ok(t.endsWith("def"));
});

function cand(n: number, over: Partial<CandidateRecord>): CandidateRecord {
  return {
    runId: "R",
    n,
    brief: "b",
    model: "m",
    startedAt: 100 + n,
    finishedAt: 200,
    rounds: 1,
    tier1: "ok",
    tier2: "ok",
    judge: 50,
    lastError: "",
    costUsd: 0.1,
    calls: 2,
    stopReason: "passed",
    roundLog: [],
    renderLean: "x",
    styleCss: "y",
    ...over,
  };
}

test("pickWinner prefers highest judge among passers, null judge last, ties by n", () => {
  const cands = [
    cand(0, { judge: 70, tier2: "fail:axe", stopReason: "failed" }),
    cand(1, { judge: null }),
    cand(2, { judge: 60 }),
    cand(3, { judge: 60 }),
  ];
  assert.equal(pickWinner(cands)!.n, 2);
  assert.equal(pickWinner([cand(1, { judge: null })])!.n, 1);
  assert.equal(pickWinner([cand(0, { stopReason: "cap-hit" })]), null);
});

test("buildRunRecord stop reasons", () => {
  assert.equal(buildRunRecord("R", [cand(0, {})], "rel").stopReason, "released");
  assert.equal(buildRunRecord("R", [cand(0, { stopReason: "cap-hit", tier2: "n/a" })], null).stopReason, "cap-hit");
  assert.equal(buildRunRecord("R", [cand(0, { stopReason: "killed" })], null).stopReason, "killed");
  assert.equal(buildRunRecord("R", [cand(0, { stopReason: "failed", tier2: "fail:vnu" })], null).stopReason, "no-passer");
  const r = buildRunRecord("R", [cand(0, {}), cand(1, { tier1: "fail:lake-build", tier2: "n/a", stopReason: "failed" })], null);
  assert.equal(r.passedTier1, 1);
  assert.equal(r.passedTier2, 1);
  assert.equal(r.calls, 4);
  assert.equal(r.startedAt, 100);
});

test("validateData enforces the CONTRACT shape", () => {
  const items: DataJson["items"] = {};
  const top: number[] = [];
  for (let i = 1; i <= 30; i++) {
    top.push(i);
    items[String(i)] = { id: i, type: "story" };
  }
  validateData({ fetchedAt: 1, top, items });
  validateData({ fetchedAt: 1, top, items, truncated: [3] });
  assert.throws(() => validateData({ fetchedAt: 1, top, items, truncated: [31] }));
  assert.throws(() => validateData({ fetchedAt: 1, top: top.slice(0, 29), items }));
  assert.throws(() => validateData({ fetchedAt: 1, top, items: { ...items, "31": { id: 32, type: "story" } } }));
});

test("fetch: a thread cut at a cap is reported, a complete one is not", async () => {
  const { HnClient, fetchOptionsFromEnv } = await import("../src/hn.js");
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const cache = await fs.mkdtemp(path.join(os.tmpdir(), "hn-cache-"));
  // Story 1 has three comments, one of them a reply: 1 -> 2 -> 4, 1 -> 3.
  const now = Math.floor(Date.now() / 1000);
  const items = [
    { id: 1, type: "story", kids: [2, 3] },
    { id: 2, type: "comment", kids: [4], time: now },
    { id: 3, type: "comment", time: now },
    { id: 4, type: "comment", time: now },
  ];
  for (const item of items) await fs.writeFile(path.join(cache, `${item.id}.json`), JSON.stringify({ fetchedAt: now, item }));
  const walk = async (over: object) => {
    const into = new Map();
    const capped = await new HnClient({ ...fetchOptionsFromEnv(cache), ...over }).tree(1, into);
    return [capped, into.size];
  };
  assert.deepEqual(await walk({}), [false, 4]);
  assert.deepEqual(await walk({ maxCommentsPerStory: 3 }), [false, 4]);
  assert.deepEqual(await walk({ maxCommentsPerStory: 2 }), [true, 3]);
  assert.deepEqual(await walk({ maxCommentsPerStory: 1 }), [true, 2]);
  assert.deepEqual(await walk({ maxDepth: 1 }), [true, 3]);
});

test("SITE_PREFIX normalization and request mapping", async () => {
  const { normalizePrefix, stripPrefix, serveStatic } = await import("../src/server.js");
  assert.equal(normalizePrefix(undefined), "/hn-formal");
  assert.equal(normalizePrefix(""), "");
  assert.equal(normalizePrefix("/"), "");
  assert.equal(normalizePrefix("hn-formal"), "/hn-formal");
  assert.equal(normalizePrefix("/hn-formal/"), "/hn-formal");
  assert.equal(normalizePrefix("//x//"), "/x");
  assert.equal(stripPrefix("/hn-formal/style.css", "/hn-formal"), "/style.css");
  assert.equal(stripPrefix("/hn-formal/", "/hn-formal"), "/");
  assert.equal(stripPrefix("/hn-formal", "/hn-formal"), "/");
  assert.equal(stripPrefix("/hn-formalx/a", "/hn-formal"), null);
  assert.equal(stripPrefix("/style.css", "/hn-formal"), null); // outside the prefix: 404 like Pages
  assert.equal(stripPrefix("/hn-formal/style.css", ""), "/hn-formal/style.css");

  const site = new URL("./fixture-site", import.meta.url).pathname;
  const server = await serveStatic(site, "/hn-formal");
  try {
    assert.equal(server.pageUrl("index.html"), `${server.url}/hn-formal/index.html`);
    const get = async (p: string) => (await fetch(server.url + p)).status;
    assert.equal(await get("/hn-formal/index.html"), 200);
    assert.equal(await get("/hn-formal/style.css"), 200);
    assert.equal(await get("/hn-formal/item/1.html"), 200);
    assert.equal(await get("/hn-formal/"), 200);
    assert.equal(await get("/hn-formal"), 200);
    assert.equal(await get("/style.css"), 404); // unprefixed 404s, as on Pages
    assert.equal(await get("/hn-formal/nope.html"), 404);
    assert.equal(await get("/hn-formal/../../etc/passwd"), 404);
  } finally {
    await server.close();
  }
  const bare = await serveStatic(site, "");
  try {
    assert.equal(bare.pageUrl("index.html"), `${bare.url}/index.html`);
    assert.equal((await fetch(bare.url + "/style.css")).status, 200);
  } finally {
    await bare.close();
  }
});

test("structure check: class attributes are ignored, anything else counts", async () => {
  const { normalizeDom, sameDom, domChangedVs } = await import("../src/candidate.js");
  assert.equal(normalizeDom('<div class="a b"><p class="x">t</p></div>'), "<div><p>t</p></div>");
  assert.ok(sameDom('<li class="row">x</li>', "<li>x</li>"));
  assert.ok(!sameDom("<li><b>x</b></li>", "<li>x</li>"));
  // Only <main> counts: a wrapper around the nav is not a structural change.
  assert.ok(sameDom('<body><header><div><nav>n</nav></div></header><main class="m"><ol><li>a</li></ol></main><footer><section>f</section></footer></body>',
    "<body><header><nav>n</nav></header><main><ol><li>a</li></ol></main><footer>f</footer></body>"));
  assert.ok(!sameDom("<body><main><ol><li>a</li></ol></main></body>", "<body><main><table><tr><td>a</td></tr></table></main></body>"));
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const base = await fs.mkdtemp(path.join(os.tmpdir(), "hn-base-"));
  const out = await fs.mkdtemp(path.join(os.tmpdir(), "hn-out-"));
  await fs.mkdir(path.join(base, "item"));
  await fs.mkdir(path.join(out, "item"));
  await fs.writeFile(path.join(base, "index.html"), '<main><ol class="s"><li>a</li></ol></main>');
  await fs.writeFile(path.join(out, "index.html"), '<main><ol class="stories"><li>a</li></ol></main>');
  await fs.writeFile(path.join(base, "item", "1.html"), "<main><article>c</article></main>");
  await fs.writeFile(path.join(out, "item", "1.html"), "<main><article>c</article></main>");
  assert.equal(await domChangedVs(base, out), false);
  await fs.writeFile(path.join(out, "item", "1.html"), "<main><article><h1>c</h1></article></main>");
  assert.equal(await domChangedVs(base, out), true);
  await fs.rm(path.join(base, "item", "1.html"));
  assert.equal(await domChangedVs(base, out), true);
});

test("pickWinner: equal judge scores go to the changed DOM", () => {
  const cands = [cand(0, { judge: 60, domChanged: false }), cand(1, { judge: 60, domChanged: true }), cand(2, { judge: 60 })];
  assert.equal(pickWinner(cands)!.n, 1);
  assert.equal(pickWinner([cand(0, { judge: 61, domChanged: false }), cand(1, { judge: 60, domChanged: true })])!.n, 0);
  const r = buildRunRecord("R", cands, null);
  assert.deepEqual(r.perCandidate.map((c) => c.domChanged), [false, true, null]);
});

test("roundMessages: a structure failure asks for a new tree, not a fix", () => {
  const m = roundMessages({
    round: 2,
    maxRounds: 10,
    previous: { renderLean: "L", styleCss: "C", designNotes: "N" },
    failure: { stage: "structure", output: "structure check: ..." },
  });
  const text = String(m[0]!.content);
  assert.ok(text.includes("change the document structure"));
  assert.ok(!text.includes("keep the design,"));
});

test("specVersion comes from Spec.lean", async () => {
  const { specVersion } = await import("../src/release.js");
  assert.equal(await specVersion(), 5);
});

test("README generation section: current screenshot, previous thumbnails, no judge notes", async () => {
  const { renderGenerationSection, updateReadme, README_START, README_END } = await import("../src/readme.js");
  const rel = (id: string, score: number | null, extra: Record<string, unknown> = {}) =>
    ({ id, runId: "R", specVersion: 2, tier1: { lakeBuild: "ok", axioms: [], selftest: "ok" }, tier2: { vnu: 0, axe: 0, contrastMin: 5, reflowWidth: 375, csp: "ok" },
      judge: { score, notes: "SECRET-NOTES" }, model: "m", repairRounds: 1, costUsd: 0.0312, previousRelease: null, diffStat: "+1 -1", ...extra }) as any;
  const reports = [rel("20261009-134625-aaaaaaa", 72, { brief: "cards <b>", domChanged: true, judge: { score: 72, adherence: 80, novelty: 65, craft: 70, notes: "SECRET-NOTES" } }), rel("20261009-105817-bbbbbbb", 74, { brief: "compact dashboard" }), rel("20261009-003724-ccccccc", null)];
  const sec = renderGenerationSection(reports);
  assert.ok(sec.startsWith(README_START) && sec.endsWith(README_END));
  assert.ok(sec.includes("releases/20261009-134625-aaaaaaa/index-1280.png"));
  assert.ok(sec.includes("releases/20261009-134625-aaaaaaa/Render.lean"));
  assert.ok(sec.includes("releases/20261009-134625-aaaaaaa/style.css"));
  assert.ok(sec.includes("releases/20261009-134625-aaaaaaa/index-375.png"));
  assert.ok(sec.includes("releases/20261009-134625-aaaaaaa/item-1280.png"));
  assert.ok(sec.includes("releases/20261009-134625-aaaaaaa/report.json"));
  assert.ok(sec.includes('## Live right now: "cards b"') && sec.includes("**Judge:** 72/100 (brief 80, novelty 65, craft 70)") && sec.includes("new HTML structure") && sec.includes("1 repair round,"));
  assert.ok(sec.includes("releases/20261009-105817-bbbbbbb/index-375.png") && sec.includes("compact dashboard") && sec.includes("releases/20261009-003724-ccccccc/index-375.png"));
  assert.ok(!sec.includes("SECRET-NOTES"));
  // rollback target becomes current
  assert.ok(renderGenerationSection(reports, "20261009-105817-bbbbbbb").includes("releases/20261009-105817-bbbbbbb/index-1280.png"));
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "hn-readme-"));
  const p = path.join(dir, "README.md");
  await fs.writeFile(p, `# x\n\n${README_START}\n${README_END}\n\nrest\n`);
  assert.equal(await updateReadme(reports, { readmePath: p }), true);
  assert.equal(await updateReadme(reports, { readmePath: p }), false);
  const text = await fs.readFile(p, "utf8");
  assert.ok(text.startsWith("# x\n\n") && text.endsWith("\n\nrest\n") && text.includes('## Live right now: "cards b"'));
  await fs.writeFile(p, "# no markers\n");
  assert.equal(await updateReadme(reports, { readmePath: p }), false);
});

// The plain list shape of the worked example: no brief's required move is present in it.
function plainMain(stories = 30): string {
  let li = "";
  for (let i = 0; i < stories; i++) li += `<li data-hn-story="${i}"><div class="titleline"><a href="/x" data-hn="title">t</a></div><div class="subline"><span data-hn="score">1</span> points</div></li>`;
  return `<main><ol class="stories">${li}</ol><p><a href="/more">More</a></p></main>`;
}
function plainItem(comments = 3): string {
  let c = "";
  for (let i = 0; i < comments; i++) c += `<li data-hn-comment="${i}"><div data-hn="text"><p>c</p></div></li>`;
  return `<main><article data-hn-story="9"><div><a data-hn="title">t</a></div></article><ol>${c}</ol></main>`;
}

test("brief checks: every brief rejects the plain list shape and accepts its own move", () => {
  for (const b of BRIEFS) assert.ok(b.check(plainMain(), plainItem()), `${b.key} should reject the plain shape`);
  const rows = Array.from({ length: 30 }, (_, i) => `<tr data-hn-story="${i}"><td><a data-hn="title">t</a></td><td>1</td></tr>`).join("");
  const table = `<main><table><thead><tr><th>rank</th><th>title</th><th>points</th></tr></thead><tbody>${rows}</tbody></table></main>`;
  assert.equal(BRIEFS.find((b) => b.key === "spreadsheet")!.check(table, plainItem()), null);
  assert.equal(BRIEFS.find((b) => b.key === "classic")!.check(table, plainItem()), null);
  const cards = `<main><div>${Array.from({ length: 30 }, (_, i) => `<article data-hn-story="${i}"><h3><a data-hn="title">t</a></h3><small>d</small></article>`).join("")}</div></main>`;
  assert.equal(BRIEFS.find((b) => b.key === "cards")!.check(cards, plainItem()), null);
  assert.equal(BRIEFS.find((b) => b.key === "reader")!.check(cards, plainItem()), null);
  assert.equal(BRIEFS.find((b) => b.key === "paper")!.check(cards, plainItem()), null);
  assert.equal(BRIEFS.find((b) => b.key === "pastel")!.check(cards, plainItem()), null);
  const mag = `<main><section><article data-hn-story="0">a</article></section><section>b</section><section>c</section></main>`;
  const quotes = `<main><ol>${Array.from({ length: 3 }, (_, i) => `<blockquote data-hn-comment="${i}"><div data-hn="text"><p>c</p></div></blockquote>`).join("")}</ol></main>`;
  assert.equal(BRIEFS.find((b) => b.key === "magazine")!.check(mag, quotes), null);
  assert.ok(BRIEFS.find((b) => b.key === "magazine")!.check(mag, plainItem()));
  const timeline = `<main><ol>${Array.from({ length: 30 }, (_, i) => `<li data-hn-story="${i}"><time>1h</time><a data-hn="title">t</a></li>`).join("")}</ol></main>`;
  assert.equal(BRIEFS.find((b) => b.key === "timeline")!.check(timeline, plainItem()), null);
  const stories = (f: (i: number) => string) => `<main>${Array.from({ length: 30 }, (_, i) => f(i)).join("")}</main>`;
  const check = (key: string, idx: string, item = plainItem()) => BRIEFS.find((b) => b.key === key)!.check(idx, item);
  const tiers = `<main>${"<section></section>".repeat(3)}${Array.from({ length: 30 }, (_, i) => `<div data-hn-story="${i}"><h2>t</h2></div>`).join("")}</main>`;
  assert.equal(check("specimen", tiers), null);
  const entry = (i: number) => `<div data-hn-story="${i}"><dt>t</dt><dd>m</dd></div>`;
  assert.equal(check("dictionary", stories(entry).replace("<main>", "<main><dl>").replace("</main>", "</dl></main>")), null);
  assert.ok(check("dictionary", stories((i) => `<dl>${entry(i)}</dl>`)), "one <dl> per story is the catalog brief");
  const scenes = stories((i) => `<section data-hn-story="${i}"><h2>t</h2></section>`);
  const by = '<a data-hn="by">u</a>';
  const dialogue = (author: string) => `<main>${by}<ol>${`<li data-hn-comment="1">${author}</li>`.repeat(3)}</ol></main>`;
  assert.equal(check("screenplay", scenes, dialogue(`<cite>${by}</cite>`)), null);
  assert.ok(check("screenplay", scenes, dialogue(by)));
  assert.equal(check("fieldguide", stories((i) => `<article data-hn-story="${i}"><footer>m</footer></article>`)), null);
  // Fewer stories than usual still works (the API can return fewer than 30).
  assert.equal(BRIEFS.find((b) => b.key === "timeline")!.check(timeline.replace(/<li data-hn-story="2[0-9]".*?<\/li>/g, ""), plainItem()), null);
});

test("brief block carries the move and the do-not-repeat list; round 1 can carry the live screenshot", () => {
  const b = briefFor(3, "20261009-000000");
  const text = briefBlock(b, ["broadsheet", "cards on a grid"]).text;
  assert.ok(text.includes(b.title) && text.includes(b.move) && text.includes('"broadsheet"') && text.includes("Do not repeat"));
  const m = roundMessages({ round: 1, maxRounds: 10, currentSitePng: "AAAA" });
  const content = m[0]!.content as Array<{ type: string }>;
  assert.ok(Array.isArray(content) && content.some((c) => c.type === "image") && content.some((c) => c.type === "text"));
  assert.equal(typeof roundMessages({ round: 1, maxRounds: 10 })[0]!.content, "string");
});

test("judge composite and novelty tie-break", async () => {
  const { compositeScore } = await import("../src/judge.js");
  assert.equal(compositeScore({ adherence: 80, novelty: 65, craft: 66 }), 71);
  assert.equal(compositeScore({ adherence: 200, novelty: -5, craft: 50 }), 55);
  const a = cand(0, { judge: 70, judgeDetail: { adherence: 70, novelty: 40, craft: 90 } });
  const b = cand(1, { judge: 70, judgeDetail: { adherence: 60, novelty: 80, craft: 70 } });
  assert.equal(pickWinner([a, b])!.n, 1);
  assert.equal(buildRunRecord("R", [a, b], null).perCandidate[1]!.novelty, 80);
});

test("prompt estimate counts an image as a flat budget, not its base64 length", async () => {
  const { estimateMessageTokens, IMAGE_TOKEN_ESTIMATE } = await import("../src/anthropic.js");
  const big = "A".repeat(600_000);
  const withImage = estimateMessageTokens([
    { role: "user", content: [{ type: "image", source: { type: "base64", media_type: "image/png", data: big } }, { type: "text", text: "go" }] },
  ]);
  assert.ok(withImage < IMAGE_TOKEN_ESTIMATE + 100, `got ${withImage}`);
  assert.equal(estimateMessageTokens([{ role: "user", content: "x".repeat(300) }]), 100);
});

test("effort steps down one level after a max_tokens hit and stops at low", async () => {
  const { stepDownEffort } = await import("../src/anthropic.js");
  assert.equal(stepDownEffort("xhigh"), "high");
  assert.equal(stepDownEffort("high"), "medium");
  assert.equal(stepDownEffort("low"), "low");
});

test("site-extras: feed and sitemap are deterministic, escaped, and the preview falls back", async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const { renderFeed, renderSitemap, releaseSummary, writeSiteExtras } = await import("../src/siteExtras.js");
  const mk = (id: string, extra: Record<string, unknown> = {}) =>
    ({
      id,
      runId: "r",
      specVersion: 3,
      tier1: {} as never,
      tier2: {} as never,
      judge: { score: 80, notes: "MODEL OUTPUT <b>", adherence: 85, novelty: 70, craft: 75 },
      model: "m",
      repairRounds: 1,
      costUsd: 0.1234,
      previousRelease: null,
      diffStat: "+1 -1",
      candidate: 0,
      brief: "cards & grids",
      domChanged: true,
      createdAt: 1760092800,
      ...extra,
    }) as never;
  const reports = [mk("20261010-103156-c4ed73e"), mk("20261009-235900-437def3", { createdAt: 1760050800, brief: undefined })];
  const feed = renderFeed(reports, "https://example.test/hn/");
  assert.equal(feed, renderFeed(reports, "https://example.test/hn/"));
  assert.ok(feed.includes("<updated>2025-10-10T10:40:00Z</updated>"));
  assert.ok(feed.includes("Generation 20261010-103156-c4ed73e: cards &amp; grids"));
  assert.ok(feed.includes("<title>Generation 20261009-235900-437def3</title>"));
  assert.ok(!feed.includes("MODEL OUTPUT"), "judge notes never enter the feed");
  assert.ok(feed.includes("https://example.test/hn/loop/releases/20261010-103156-c4ed73e/index-1280.png"));
  assert.ok(feed.includes("Render.lean"));
  assert.equal(releaseSummary(reports[0]!), 'Brief "cards & grids". Judge 80/100 (adherence 85, novelty 70, craft 75). Spec v3. New DOM. 1 repair round, $0.12.');
  const map = renderSitemap("https://example.test/hn/");
  assert.ok(map.includes("<loc>https://example.test/hn/</loc>") && map.includes("<loc>https://example.test/hn/loop/</loc>"));
  assert.ok(!map.includes("item/"), "item pages are not in the sitemap");

  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "hn-extras-"));
  const rel = path.join(tmp, "releases", "20261010-103156-c4ed73e");
  await fs.mkdir(rel, { recursive: true });
  await fs.writeFile(path.join(rel, "index-1280.png"), "fallback");
  const out = path.join(tmp, "out");
  const written = await writeSiteExtras(out, reports, { siteUrl: "https://example.test/hn/", releasesDir: path.join(tmp, "releases") });
  assert.deepEqual(written.map((p) => path.basename(p)), ["feed.xml", "sitemap.xml", "preview.png"]);
  assert.equal(await fs.readFile(path.join(out, "preview.png"), "utf8"), "fallback");
  await fs.writeFile(path.join(rel, "preview.png"), "cropped");
  await writeSiteExtras(out, reports, { siteUrl: "https://example.test/hn/", releasesDir: path.join(tmp, "releases") });
  assert.equal(await fs.readFile(path.join(out, "preview.png"), "utf8"), "cropped");
  await fs.rm(tmp, { recursive: true, force: true });
});

test("baseline: HN and our parsers, and the verdict classes", async () => {
  const { parseHnFront, parseHnItem, parseOurFront, parseOurComments, compareFront, compareThread, decodeEntities } = await import("../src/baseline.js");
  const hnRow = (id: number, title: string, site: string | null, by: string | null, comments: string | null) =>
    `<tr class="athing submission" id="${id}"><td class="title"><span class="titleline"><a href="https://x.test/${id}">${title}</a>` +
    (site ? `<span class="sitebit comhead"> (<a href="from?site=${site}"><span class="sitestr">${site}</span></a>)</span>` : "") +
    `</span></td></tr><tr><td class="subtext"><span class="subline">` +
    (by ? `<span class="score" id="score_${id}">10 points</span> by <a href="user?id=${by}" class="hnuser">${by}</a> ` : "") +
    `<span class="age"><a href="item?id=${id}">1 hour ago</a></span> | <a href="hide?id=${id}&amp;goto=news">hide</a>` +
    (comments ? ` | <a href="item?id=${id}">${comments}</a>` : "") +
    `</span></td></tr><tr class="spacer" style="height:5px"></tr>`;
  const front = `<table>${hnRow(1, "`123456&#x27; password &amp; more", "cphpost.dk", "alice", "57&nbsp;comments")}${hnRow(2, "Hiring (YC W26)", "jobs.test", null, null)}${hnRow(3, "Ask HN: x", null, "bob", "discuss")}<tr class="morespace"></tr></table>`;
  const hn = parseHnFront(front);
  assert.deepEqual(hn, [
    { id: 1, title: "`123456' password & more", site: "cphpost.dk", by: "alice", hasCommentsLink: true },
    { id: 2, title: "Hiring (YC W26)", site: "jobs.test", by: null, hasCommentsLink: false },
    { id: 3, title: "Ask HN: x", site: null, by: "bob", hasCommentsLink: true },
  ]);
  // HN dropped the class from author links in late 2026.
  assert.deepEqual(parseHnFront(front.replaceAll(' class="hnuser"', "")), hn);
  assert.equal(decodeEntities("a&nbsp;b&#39;c&#x27;d&quot;"), "a b'c'd\"");

  const comtr = (id: number, indent: number) =>
    `<tr class="athing comtr" id="${id}"><td><table><tr><td class="ind" indent="${indent}"><img src="s.gif"></td><td class="default"><span class="comhead"><a href="user?id=u" class="hnuser">u</a></span></td></tr></table></td></tr>`;
  const item = parseHnItem(`${hnRow(1, "T", "s.test", "alice", "3&nbsp;comments")}<table class="comment-tree">${comtr(10, 0)}${comtr(11, 1)}${comtr(12, 0)}</table>`);
  assert.equal(item.story?.id, 1);
  assert.deepEqual(item.comments, [{ id: 10, indent: 0 }, { id: 11, indent: 1 }, { id: 12, indent: 0 }]);

  const ours = `<html><head><meta charset="utf-8"><link rel="stylesheet" href="/x.css"></head><body><main><table><tbody>` +
    `<tr data-hn-story="1"><td><a href="https://x.test/1" data-hn="title">\`123456&#39; password &amp; more</a><span data-hn="domain">cphpost.dk</span></td><td><a href="u" data-hn="by">alice</a><a href="/item/1.html" data-hn="comments">comments</a></td></tr>` +
    `<tr data-hn-story="2"><td><a href="https://x.test/2" data-hn="title">Hiring (YC W26)</a><span data-hn="domain">jobs.test</span></td><td><a href="u" data-hn="by">corp</a></td></tr>` +
    `<tr data-hn-story="3"><td><a href="/item/3.html" data-hn="title">Ask HN: x</a></td><td><a href="u" data-hn="by">bob</a><a href="/item/3.html" data-hn="comments">comments</a></td></tr>` +
    `</tbody></table></main></body></html>`;
  const of = parseOurFront(ours);
  assert.equal(of.length, 3);
  assert.equal(of[0]!.title, "`123456' password & more");
  assert.equal(of[1]!.hasCommentsLink, false);
  assert.equal(of[2]!.domain, null);
  const ff = compareFront(hn, of);
  assert.deepEqual(ff.map((f) => `${f.level}:${f.check}:${f.id}`), ["warn:by:2"]);

  // An author we cannot find is a parser problem, not a pass.
  assert.deepEqual(compareFront([{ ...hn[0]!, by: null }], of).map((f) => `${f.level}:${f.check}:${f.id}`), ["fail:parse:1"]);

  // Verdicts: title differs (fail), multi-user host (warn), comments link (fail), missing story (fail).
  const hn2 = [
    { id: 1, title: "Other", site: "github.com/alice", by: "alice", hasCommentsLink: false },
    { id: 9, title: "Gone", site: null, by: "z", hasCommentsLink: true },
  ];
  const of2 = [{ id: 1, title: "Title", domain: "github.com", by: "alice", hasCommentsLink: true }];
  assert.deepEqual(compareFront(hn2, of2).map((f) => `${f.level}:${f.check}`), ["fail:title", "fail:comments-link", "warn:domain-path", "fail:present"]);
  const hn3 = [{ id: 1, title: "T", site: "vt.edu", by: "a", hasCommentsLink: true }, { id: 2, title: "U", site: "other.org", by: "a", hasCommentsLink: true }];
  const of3 = [{ id: 1, title: "T", domain: "news.vt.edu", by: "a", hasCommentsLink: true }, { id: 2, title: "U", domain: "x.test", by: "a", hasCommentsLink: true }];
  assert.deepEqual(compareFront(hn3, of3).map((f) => `${f.level}:${f.check}:${f.id}`), ["warn:domain-subdomain:1", "fail:domain:2"]);

  const ourItem = `<html><head><meta charset="utf-8"></head><body><main><ol><li data-hn-comment="10"><p data-hn="text">a<br>b</p><ol><li data-hn-comment="11"><p data-hn="text"></p></li></ol></li><li data-hn-comment="12"><hr><ol><li data-hn-comment="13"></li></ol></li></ol></main></body></html>`;
  const oc = parseOurComments(ourItem);
  assert.deepEqual(oc, [{ id: 10, indent: 0 }, { id: 11, indent: 1 }, { id: 12, indent: 0 }, { id: 13, indent: 1 }]);
  // HN lacks 13 (posted since): info. HN has 14 we lack: warn. Common ids agree.
  const t1 = compareThread(1, [{ id: 10, indent: 0 }, { id: 11, indent: 1 }, { id: 12, indent: 0 }, { id: 14, indent: 1 }], oc);
  assert.deepEqual(t1.map((f) => `${f.level}:${f.check}`), ["warn:comments-missing", "info:comments-extra"]);
  // A comment under a different parent fails; sibling reordering is only informational.
  assert.deepEqual(compareThread(1, [{ id: 10, indent: 0 }, { id: 11, indent: 0 }], oc).map((f) => `${f.level}:${f.check}`), ["info:comments-extra", "fail:comment-parent", "info:comment-order"]);
  assert.deepEqual(compareThread(1, [{ id: 12, indent: 0 }, { id: 13, indent: 1 }, { id: 10, indent: 0 }, { id: 11, indent: 1 }], oc).map((f) => `${f.level}:${f.check}`), ["info:comment-order"]);
  const { parentsOf } = await import("../src/baseline.js");
  assert.deepEqual([...parentsOf([{ id: 1, indent: 0 }, { id: 2, indent: 1 }, { id: 3, indent: 2 }, { id: 4, indent: 1 }, { id: 5, indent: 0 }])], [[1, null], [2, 1], [3, 2], [4, 1], [5, null]]);
});

test("commentTtl: comments under a day refresh often, 1-7 days every few hours, older rarely", async () => {
  const { commentTtl } = await import("../src/hn.js");
  const opts = { itemTtlSeconds: 900, agedItemTtlSeconds: 14_400, oldItemTtlSeconds: 86_400 };
  const now = 2_000_000;
  assert.equal(commentTtl({ id: 1, type: "comment", time: now - 3600 }, now, opts), 900);
  assert.equal(commentTtl({ id: 1, type: "comment", time: now - 2 * 86_400 }, now, opts), 14_400);
  assert.equal(commentTtl({ id: 1, type: "comment", time: now - 8 * 86_400 }, now, opts), 86_400);
  assert.equal(commentTtl({ id: 1, type: "story", time: now - 8 * 86_400 }, now, opts), 900);
  assert.equal(commentTtl({ id: 1, type: "comment" }, now, opts), 900);
});

test("budget: strict <= $3.00/day across 16 parallel candidates + finals, float caps, and reserveUsd", async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const { Budget, CapHit, caps, recordRunSpend } = await import("../src/guardrails.js");
  const { envNum, envInt } = await import("../src/util.js");
  const prevRepo = process.env.REPO_ROOT;
  const prevEnv = {
    RUN_CAP_USD: process.env.RUN_CAP_USD,
    MONTH_CAP_USD: process.env.MONTH_CAP_USD,
    MAX_CALLS: process.env.MAX_CALLS,
    CANDIDATE_CAP_USD: process.env.CANDIDATE_CAP_USD,
    FINALS_CAP_USD: process.env.FINALS_CAP_USD,
    FLOAT_TEST: process.env.FLOAT_TEST,
  };
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "hn-budget-"));
  process.env.REPO_ROOT = tmp;
  delete process.env.RUN_CAP_USD;
  delete process.env.MONTH_CAP_USD;
  delete process.env.MAX_CALLS;
  delete process.env.CANDIDATE_CAP_USD;
  delete process.env.FINALS_CAP_USD;
  try {
    const c = caps();
    assert.equal(c.runCapUsd, 3);
    assert.equal(c.monthCapUsd, 90);
    assert.equal(c.maxCalls, 128);
    assert.equal(c.finalsCapUsd, 0.20);

    process.env.FLOAT_TEST = "2.75";
    assert.equal(envNum("FLOAT_TEST", 1), 2.75);
    assert.equal(envInt("FLOAT_TEST", 1), 2.75);

    // Reserve blocks an in-flight call at $0.17 when candidate cap is $0.175.
    const bSingle = await Budget.forCandidate(16, "cand-0");
    assert.ok(Math.abs(bSingle.limits.capUsd - 0.175) < 1e-9);
    assert.equal(bSingle.limits.maxCalls, 8);
    bSingle.record(0.17);
    assert.throws(() => bSingle.beforeCall(0.025), CapHit);

    // Simulate 16 parallel candidates each trying to spend as much as allowed with $0.025 reserve.
    const budgets = await Promise.all(
      Array.from({ length: 16 }, (_, n) => Budget.forCandidate(16, `cand-${n}`)),
    );
    for (const b of budgets) {
      while (true) {
        try {
          b.beforeCall(0.025);
          b.record(0.025);
        } catch (e) {
          assert.ok(e instanceof CapHit);
          break;
        }
      }
      assert.ok(b.costUsd <= 0.175 + 1e-9, `candidate overspent: ${b.costUsd}`);
    }
    const totalCandUsd = budgets.reduce((s, b) => s + b.costUsd, 0);
    const totalCandCalls = budgets.reduce((s, b) => s + b.calls, 0);
    assert.ok(totalCandUsd <= 2.80 + 1e-9);

    await recordRunSpend(
      "R-3USD",
      budgets.map((b, n) => ({ n, costUsd: b.costUsd, calls: b.calls })),
    );
    const fBudget = await Budget.forFinals({ runSpentUsd: totalCandUsd, runCalls: totalCandCalls });
    assert.ok(fBudget.limits.capUsd <= 0.20 + 1e-9);
    while (true) {
      try {
        fBudget.beforeCall(0.005);
        fBudget.record(0.005);
      } catch (e) {
        assert.ok(e instanceof CapHit);
        break;
      }
    }
    const grandTotal = totalCandUsd + fBudget.costUsd;
    assert.ok(grandTotal <= 3.0 + 1e-9, `16 candidates + finals exceeded $3.00: ${grandTotal}`);
  } finally {
    if (prevRepo === undefined) delete process.env.REPO_ROOT;
    else process.env.REPO_ROOT = prevRepo;
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test("prompt: the attribute lists and brief tags match Spec.lean", async () => {
  const { fromRepo } = await import("../src/paths.js");
  const fs = await import("node:fs/promises");
  const spec = await fs.readFile(fromRepo("HnFormal", "Spec.lean"), "utf8");
  const def = (name: string) => spec.match(new RegExp(`^def ${name} [\\s\\S]*?(?=\\n\\n)`, "m"))![0];
  const strings = (s: string) => [...s.matchAll(/"([^"]*)"/g)].map((m) => m[1]!);
  const free = strings(def("freeAttrs"));
  const fixed = [...def("fixedAttrs").matchAll(/\("([a-z-]+)", \[/g)].map((m) => m[1]!);
  const text = strings(def("textAttrs"));

  const { buildSystemPrefix } = await import("../src/prompts.js");
  const { system } = await buildSystemPrefix();
  const bullet = system[0]!.text.match(/- Attributes \(`Spec\.attrOk`\).*/)![0];
  const [, a, b, c] = bullet.match(/Free values:(.*?)\. Only the values in `Spec\.fixedAttrs`:(.*?)\. Text that passes.*?:(.*?)\. Meta `content` takes either/)!;
  const names = (s: string) => [...s.matchAll(/`([a-z-]+)`/g)].map((m) => m[1]!).sort();
  assert.deepEqual(names(a!), [...free].sort());
  assert.deepEqual([...names(b!), "content"].sort(), [...fixed].sort());
  assert.deepEqual([...names(c!), "content"].sort(), [...text].sort());

  const tags = new Set(strings(def("allowedTags")));
  for (const brief of BRIEFS) for (const m of brief.move.matchAll(/<([a-z0-9]+)>/g)) assert.ok(tags.has(m[1]!), `${brief.key} asks for <${m[1]}>`);
});

test("fonts: the list the model sees matches site/fonts, and its rules pass the linter", async () => {
  const { FONTS, fontFace, fontGuide } = await import("../src/fonts.js");
  const { fromRepo } = await import("../src/paths.js");
  const fs = await import("node:fs/promises");
  const names = await fs.readdir(fromRepo("site", "fonts"));
  assert.deepEqual(names.filter((n) => n.endsWith(".woff2")).sort(), FONTS.map((f) => f.file).sort());
  for (const f of FONTS) {
    const { size } = await fs.stat(fromRepo("site", "fonts", f.file));
    assert.equal(Math.round(size / 1024), f.kb, f.file);
    assert.ok(names.includes(`OFL-${f.family.toLowerCase().replace(/ /g, "-")}.txt`), `${f.family} needs its license`);
    assert.deepEqual(cssLint(fontFace(f)), []);
    assert.ok(fontGuide().includes(fontFace(f)));
  }
});

test("briefs: cooldown excludes up to 4 recent winners, and the 16 slots get distinct briefs", async () => {
  const { recentCooldownBriefs } = await import("../src/prompts.js");
  const releases = [
    { brief: "cards on a grid" },
    { brief: "compact dashboard" },
    { brief: "cards on a grid" }, // duplicate should not consume a cooldown slot
    { brief: "editorial magazine" },
    { brief: "warm paper" },
    { brief: "swiss grid" }, // 5th distinct should not be in top-4 cooldown
  ];
  const cooldown = recentCooldownBriefs(releases, 4);
  assert.deepEqual(cooldown, ["cards on a grid", "compact dashboard", "editorial magazine", "warm paper"]);

  const assigned = Array.from({ length: 16 }, (_, n) => briefFor(n, "20261207-031700", cooldown));
  const keys = new Set(assigned.map((b) => b.key));
  assert.equal(keys.size, 16, "all 16 candidates get distinct briefs");
  for (const excluded of ["cards", "dashboard", "magazine", "paper"]) {
    assert.ok(!keys.has(excluded), `cooldown brief ${excluded} must be excluded`);
  }
  assert.ok(keys.has("swiss"), "5th distinct brief remains active");
});

test("tier2 firstFailingCheck recognizes layout check", async () => {
  const { firstFailingCheck } = await import("../src/tier2.js");
  const r = {
    ok: false,
    tier2: { vnu: 0, axe: 0, contrastMin: 7, reflowWidth: 375, csp: "ok" as const, layout: "fail" as const },
    failures: [{ check: "layout" as const, page: "index.html", message: "story reading order violated" }],
    pages: ["index.html"],
    checkedAt: 1,
  };
  assert.equal(firstFailingCheck(r), "layout");
});

test("aggregate: pairwise finals bracket runs with mock screenshots and records finals spend", async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const { cmdAggregate } = await import("../src/aggregate.js");
  const { readLedger } = await import("../src/guardrails.js");
  const { monthKey } = await import("../src/util.js");

  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "hn-finals-"));
  const prevRepo = process.env.REPO_ROOT;
  const prevMock = process.env.ANTHROPIC_MOCK;
  const prevPairwise = process.env.ANTHROPIC_MOCK_PAIRWISE;
  const prevFinals = process.env.JUDGE_FINALS;
  process.env.REPO_ROOT = tmp;
  process.env.ANTHROPIC_MOCK = "1";
  delete process.env.JUDGE_FINALS;

  try {
    const runId = "20261207-000001";
    const runDir = path.join(tmp, "runs", runId);
    await fs.mkdir(runDir, { recursive: true });
    // Minimal valid Spec.lean for releaseFromCandidate -> specVersion()
    await fs.mkdir(path.join(tmp, "HnFormal"), { recursive: true });
    await fs.writeFile(path.join(tmp, "HnFormal", "Spec.lean"), "def version : Nat := 4\n");

    const mkCand = async (n: number, score: number) => {
      const cdir = path.join(runDir, `cand-${n}`);
      await fs.mkdir(cdir, { recursive: true });
      const shots = {
        index1280: path.join("runs", runId, `cand-${n}`, "index-1280.png"),
        index375: path.join("runs", runId, `cand-${n}`, "index-375.png"),
        item1280: path.join("runs", runId, `cand-${n}`, "item-1280.png"),
      };
      for (const p of Object.values(shots)) await fs.writeFile(path.join(tmp, p), "PNG");
      const rec = cand(n, {
        runId,
        judge: score,
        judgeDetail: { adherence: score, novelty: score, craft: score },
        tier1Detail: { lakeBuild: "ok", axioms: ["propext", "Classical.choice", "Quot.sound"], selftest: "ok" },
        tier2Report: {
          ok: true,
          tier2: { vnu: 0, axe: 0, contrastMin: 7, reflowWidth: 375, csp: "ok", layout: "ok" },
          failures: [],
          pages: ["index.html"],
          checkedAt: 1,
        },
        screenshots: shots,
        costUsd: 0.05,
        calls: 2,
      });
      await fs.writeFile(path.join(runDir, `cand-${n}.json`), JSON.stringify(rec));
    };
    await mkCand(0, 90);
    await mkCand(1, 85);
    await mkCand(2, 80);
    await mkCand(3, 75);

    // Bracket: (0 vs 3), (1 vs 2), then final -> pick B every match => cand-2 wins!
    const pairwisePath = path.join(tmp, "pairwise.json");
    await fs.writeFile(pairwisePath, JSON.stringify({ winner: "B", reason: "Challenger B has cleaner hierarchy." }));
    process.env.ANTHROPIC_MOCK_PAIRWISE = pairwisePath;

    const runRec = await cmdAggregate({ run: runId, dir: runDir });
    assert.ok(runRec.released, "should release bracket winner");
    const releases = JSON.parse(await fs.readFile(path.join(tmp, "releases", "index.json"), "utf8")) as Array<{ candidate: number }>;
    assert.equal(releases[0]!.candidate, 2);
    // 4 candidates * 2 calls + 3 bracket matches = 11 calls
    assert.equal(runRec.calls, 11);
    assert.ok(runRec.costUsd > 0.20);

    const ledger = await readLedger(monthKey());
    assert.ok(ledger.runs[runId]?.finals);
    assert.equal(ledger.runs[runId]!.finals!.calls, 3);
    assert.equal(ledger.runs[runId]!.calls, 11);

    // With JUDGE_FINALS=0, falls back to scalar winner (cand-0) and makes 0 finals calls.
    const runId2 = "20261207-000002";
    const runDir2 = path.join(tmp, "runs", runId2);
    await fs.mkdir(runDir2, { recursive: true });
    await fs.writeFile(path.join(runDir2, "cand-0.json"), JSON.stringify(cand(0, { runId: runId2, judge: 90, costUsd: 0.04, calls: 1 })));
    await fs.writeFile(path.join(runDir2, "cand-1.json"), JSON.stringify(cand(1, { runId: runId2, judge: 80, costUsd: 0.04, calls: 1 })));
    process.env.JUDGE_FINALS = "0";
    const r2 = await cmdAggregate({ run: runId2, dir: runDir2, noRelease: true });
    assert.equal(r2.calls, 2);
  } finally {
    if (prevRepo === undefined) delete process.env.REPO_ROOT;
    else process.env.REPO_ROOT = prevRepo;
    if (prevMock === undefined) delete process.env.ANTHROPIC_MOCK;
    else process.env.ANTHROPIC_MOCK = prevMock;
    if (prevPairwise === undefined) delete process.env.ANTHROPIC_MOCK_PAIRWISE;
    else process.env.ANTHROPIC_MOCK_PAIRWISE = prevPairwise;
    if (prevFinals === undefined) delete process.env.JUDGE_FINALS;
    else process.env.JUDGE_FINALS = prevFinals;
    await fs.rm(tmp, { recursive: true, force: true });
  }
});
