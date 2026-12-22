import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Budget } from "../src/guardrails.js";
import { polish, type PolishResult } from "../src/polish.js";
import { BRIEFS, polishMessages } from "../src/prompts.js";
import type { CandidateRecord, Tier2Report } from "../src/types.js";

const SITE = fileURLToPath(new URL("./fixture-site", import.meta.url));
const OLD_CSS = "body { color: #111 }\n";
const NEW_CSS = "body { color: #222; margin: 2rem }\n";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

const report = (ok: boolean): Tier2Report => ({
  ok,
  tier2: { vnu: 0, axe: ok ? 0 : 1, contrastMin: 5, reflowWidth: 375, csp: "ok", layout: "ok" },
  failures: ok ? [] : [{ check: "axe", message: "bad" }],
  pages: [],
  checkedAt: 0,
});

interface Setup {
  css?: string;
  /** adherence, novelty and craft the mock judge gives the revision */
  score?: number;
  winner?: "A" | "B";
  tier2Ok?: boolean;
  budget?: Budget;
  /** Slot number; even slots put the revision on side A. */
  n?: number;
  paused?: boolean;
}

/** Run a polish against the mock model; returns its result and the files left behind. */
async function run(o: Setup = {}): Promise<{ result: PolishResult | null; siteCss: string; artifactCss: string; screenshot: Buffer; budget: Budget }> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "hn-polish-"));
  // Its own repo root, so a KILL_SWITCH in the real one does not pause the test.
  process.env.REPO_ROOT = dir;
  if (o.paused) await fs.writeFile(path.join(dir, "KILL_SWITCH"), "");
  const siteDir = path.join(dir, "out");
  const artifactDir = path.join(dir, "cand-3");
  await fs.cp(SITE, siteDir, { recursive: true });
  await fs.mkdir(artifactDir);
  await fs.writeFile(path.join(siteDir, "style.css"), OLD_CSS);
  await fs.writeFile(path.join(artifactDir, "style.css"), OLD_CSS);
  const shots = { index1280: "index-1280.png", index375: "index-375.png", item1280: "item-1280.png" };
  for (const f of Object.values(shots)) await fs.writeFile(path.join(artifactDir, f), PNG);
  const mock = async (name: string, value: unknown) => {
    const f = path.join(dir, `${name}.json`);
    await fs.writeFile(f, JSON.stringify(value));
    process.env[name] = f;
  };
  process.env.ANTHROPIC_MOCK = "1";
  const s = o.score ?? 80;
  await mock("ANTHROPIC_MOCK_CANDIDATE", { renderLean: "UNCHANGED", styleCss: o.css ?? NEW_CSS, designNotes: "more air" });
  await mock("ANTHROPIC_MOCK_JUDGE", { adherence: s, novelty: s, craft: s, notes: "better" });
  await mock("ANTHROPIC_MOCK_PAIRWISE", { winner: o.winner ?? "B", reason: "clearer hierarchy" });
  const rec = {
    n: o.n ?? 3,
    brief: "b",
    judge: 70,
    judgeNotes: "The page is cramped.",
    renderLean: "def a := 1\n",
    styleCss: OLD_CSS,
    screenshots: Object.fromEntries(Object.entries(shots).map(([k, f]) => [k, path.join(artifactDir, f)])),
  } as unknown as CandidateRecord;
  const budget = o.budget ?? new Budget({ capUsd: 0.175, maxCalls: 8, monthCapUsd: 90 }, 0, "test");
  const result = await polish({ rec, brief: BRIEFS[0]!, system: [], effort: "high", budget, siteDir, artifactDir, check: async () => report(o.tier2Ok ?? true) });
  assert.equal(rec.styleCss, OLD_CSS);
  return {
    result,
    budget,
    siteCss: await fs.readFile(path.join(siteDir, "style.css"), "utf8"),
    artifactCss: await fs.readFile(path.join(artifactDir, "style.css"), "utf8"),
    screenshot: await fs.readFile(path.join(artifactDir, "index-1280.png")),
  };
}

test("polish: a revision that scores higher and wins side by side replaces the original", async () => {
  const r = await run();
  assert.equal(r.result!.record.kept, true);
  assert.deepEqual([r.result!.record.judgeBefore, r.result!.record.judgeAfter], [70, 80]);
  assert.equal(r.result!.kept!.styleCss, NEW_CSS);
  assert.equal(r.artifactCss, NEW_CSS);
  assert.ok(!r.screenshot.equals(PNG), "the release must show the version that ships");
  assert.equal(r.budget.calls, 3);
  assert.ok(r.result!.record.costUsd > 0);
});

test("polish: every way of not being better leaves the original and its screenshots", async () => {
  const cases: Array<[string, Setup, RegExp]> = [
    ["lower score", { score: 60 }, /scored 60, below 70/],
    ["loses side by side", { winner: "A" }, /side by side/],
    ["fails a browser check", { tier2Ok: false }, /tier2: axe/],
    ["prints text", { css: 'li { list-style-type: "hi" }' }, /css-lint/],
    ["changes nothing", { css: OLD_CSS }, /unchanged/],
  ];
  for (const [name, setup, reason] of cases) {
    const r = await run(setup);
    assert.equal(r.result!.record.kept, false, name);
    assert.match(r.result!.record.reason, reason, name);
    assert.equal(r.result!.kept, undefined, name);
    assert.equal(r.siteCss, OLD_CSS, name);
    assert.equal(r.artifactCss, OLD_CSS, name);
    assert.ok(r.screenshot.equals(PNG), name);
  }
});

test("polish: the revision wins from either side, and a failed comparison never counts", async () => {
  assert.equal((await run({ n: 2, winner: "A" })).result!.record.kept, true);
  assert.equal((await run({ n: 2, winner: "B" })).result!.record.kept, false);
  // The third call has no budget left to start.
  const tight = new Budget({ capUsd: 0.175, maxCalls: 8, monthCapUsd: 90 }, 0, "test");
  let calls = 0;
  tight.record = (usd: number) => Budget.prototype.record.call(tight, ++calls === 2 ? 0.17 : usd);
  const r = await run({ n: 2, winner: "A", budget: tight });
  assert.equal(r.result!.record.judgeAfter, 80);
  assert.equal(r.result!.record.kept, false);
  assert.equal(r.siteCss, OLD_CSS);
});

test("polish: does not start when paused or without budget for all three calls", async () => {
  assert.equal((await run({ paused: true })).result, null);
  const few = new Budget({ capUsd: 0.175, maxCalls: 8, monthCapUsd: 90 }, 0, "test");
  few.calls = 6;
  assert.equal((await run({ budget: few })).result, null);
  const poor = new Budget({ capUsd: 0.175, maxCalls: 8, monthCapUsd: 90 }, 0, "test");
  poor.costUsd = 0.15;
  assert.equal((await run({ budget: poor })).result, null);
  // A cap reached partway costs the revision, not the candidate.
  const spent = new Budget({ capUsd: 0.175, maxCalls: 8, monthCapUsd: 90 }, 0, "test");
  spent.record = () => Budget.prototype.record.call(spent, 0.2);
  const r = await run({ budget: spent });
  assert.equal(r.result!.record.kept, false);
  assert.match(r.result!.record.reason, /cap hit/);
  assert.equal(r.siteCss, OLD_CSS);
});

test("polish: the prompt carries the notes and the definitions, not the proofs", () => {
  const m = polishMessages({ renderLean: "def x := 1\n\ntheorem x_ok : True := trivial\n", styleCss: "CSS", critique: "NOTES", index1280: "a", index375: "b" });
  const text = JSON.stringify(m);
  assert.ok(text.includes("def x := 1") && text.includes("NOTES") && text.includes("CSS") && text.includes("UNCHANGED"));
  assert.ok(!text.includes("x_ok"));
});
