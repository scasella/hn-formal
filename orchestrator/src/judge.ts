import path from "node:path";
import { chromium, type Browser } from "playwright";
import fs from "node:fs";
import type { CandidateRecord, JudgeDetail, JudgeResult, Screenshots } from "./types.js";
import { judgePairwise, judgeScreens, type JudgeImage } from "./anthropic.js";
import { Budget } from "./guardrails.js";
import { fromRepo } from "./paths.js";
import { JUDGE_RUBRIC, PAIRWISE_RUBRIC, type Brief } from "./prompts.js";
import { serveStatic } from "./server.js";
import { listHtml, settleFonts } from "./tier2.js";
import { ensureDir, envInt, log, writeJsonAtomic } from "./util.js";

/**
 * CONTRACT screenshots: index at 1280 and 375, one item page at 1280, and the
 * 1280x670 social-card crop of index.
 * Clipped to the viewport (not fullPage): a 400-comment thread would exceed
 * the API's image limits.
 */
export async function takeScreenshots(siteDir: string, shotsDir: string, browser?: Browser): Promise<Screenshots> {
  await ensureDir(shotsDir);
  const pages = await listHtml(siteDir);
  const item = pages.find((p) => p.startsWith("item/"));
  const server = await serveStatic(siteDir);
  const b = browser ?? (await chromium.launch());
  const shots: Screenshots = {
    index1280: path.join(shotsDir, "index-1280.png"),
    index375: path.join(shotsDir, "index-375.png"),
    item1280: path.join(shotsDir, "item-1280.png"),
    preview: path.join(shotsDir, "preview.png"),
  };
  try {
    const shoot = async (rel: string, width: number, height: number, out: string) => {
      const ctx = await b.newContext({ viewport: { width, height } });
      const page = await ctx.newPage();
      await page.goto(server.pageUrl(rel), { waitUntil: "load" });
      await settleFonts(page);
      await page.screenshot({ path: out, fullPage: false });
      await ctx.close();
    };
    await shoot("index.html", 1280, 2000, shots.index1280);
    await shoot("index.html", 375, 2400, shots.index375);
    await shoot(item ?? "index.html", 1280, 2000, shots.item1280);
    // Social-card crop (og:image is 1.91:1): the front page laid out in a
    // 1280x670 viewport, served as /preview.png by build-site.sh.
    await shoot("index.html", 1280, 670, shots.preview!);
  } finally {
    if (!browser) await b.close();
    await server.close();
  }
  return shots;
}

/** Composite judge score (CONTRACT): adherence 40%, novelty 30%, craft 30%. */
export function compositeScore(d: JudgeDetail): number {
  const c = (x: number) => Math.max(0, Math.min(100, x));
  return Math.round(0.4 * c(d.adherence) + 0.3 * c(d.novelty) + 0.3 * c(d.craft));
}

export interface JudgeContext {
  brief?: Brief;
  /** Screenshot of the current live site's front page, the reference for novelty. */
  currentSitePng?: string;
}

/** Judge an already-screenshotted site. Never throws; never blocks. */
export async function judgeSite(shots: Screenshots, budget: Budget, ctx: JudgeContext = {}): Promise<JudgeResult> {
  try {
    const images: JudgeImage[] = [];
    if (ctx.currentSitePng && fs.existsSync(ctx.currentSitePng)) {
      images.push({ label: "THE CURRENT LIVE SITE, front page at 1280px (reference for novelty only; do not score it)", pngPath: ctx.currentSitePng });
    }
    images.push(
      { label: "CANDIDATE: index.html at 1280px wide", pngPath: shots.index1280 },
      { label: "CANDIDATE: index.html at 375px wide", pngPath: shots.index375 },
      { label: "CANDIDATE: an item (thread) page at 1280px wide", pngPath: shots.item1280 },
    );
    const preface = ctx.brief
      ? `Design brief for this candidate: "${ctx.brief.title}". ${ctx.brief.text} Required structure: ${ctx.brief.move}.`
      : undefined;
    const r = await judgeScreens(JUDGE_RUBRIC, images, budget, preface);
    if (!r.ok || !r.parsed) {
      return { score: null, notes: `judge failed: ${r.error ?? r.stopReason}`, costUsd: r.cost.usd, calls: 1, screenshots: shots };
    }
    const detail: JudgeDetail = { adherence: r.parsed.adherence, novelty: r.parsed.novelty, craft: r.parsed.craft };
    return { score: compositeScore(detail), detail, notes: r.parsed.notes, costUsd: r.cost.usd, calls: 1, screenshots: shots };
  } catch (e) {
    const msg = String((e as Error).message ?? e);
    log(`judge error (non-blocking): ${msg}`);
    return { score: null, notes: `judge failed: ${msg}`, costUsd: 0, calls: 0, screenshots: shots };
  }
}

export async function compareFinalists(
  a: CandidateRecord,
  b: CandidateRecord,
  budget: Budget,
  ctx: { currentSitePng?: string } = {},
): Promise<{ winner: CandidateRecord; choice: "A" | "B"; /** false when the call failed and A won by default */ decided: boolean; reason: string; costUsd: number; calls: number }> {
  const resolveShot = (p: string) => (path.isAbsolute(p) ? p : fromRepo(p));
  const images: JudgeImage[] = [];
  if (ctx.currentSitePng && fs.existsSync(ctx.currentSitePng)) {
    images.push({ label: "THE CURRENT LIVE SITE, front page at 1280px (novelty reference only; do not pick)", pngPath: ctx.currentSitePng });
  }
  const sa = a.screenshots!;
  const sb = b.screenshots!;
  images.push(
    { label: `FINALIST A (cand-${a.n}, brief "${a.brief}"): index.html at 1280px`, pngPath: resolveShot(sa.index1280) },
    { label: `FINALIST A (cand-${a.n}, brief "${a.brief}"): index.html at 375px`, pngPath: resolveShot(sa.index375) },
    { label: `FINALIST A (cand-${a.n}, brief "${a.brief}"): item page at 1280px`, pngPath: resolveShot(sa.item1280) },
    { label: `FINALIST B (cand-${b.n}, brief "${b.brief}"): index.html at 1280px`, pngPath: resolveShot(sb.index1280) },
    { label: `FINALIST B (cand-${b.n}, brief "${b.brief}"): index.html at 375px`, pngPath: resolveShot(sb.index375) },
    { label: `FINALIST B (cand-${b.n}, brief "${b.brief}"): item page at 1280px`, pngPath: resolveShot(sb.item1280) },
  );
  const desc = (label: string, c: CandidateRecord) =>
    `${label}: candidate #${c.n}, brief "${c.brief}"${c.briefText ? ` (${c.briefText})` : ""}, scalar judge ${c.judge ?? "n/a"}/100`;
  const preface = `${desc("Finalist A", a)}\n${desc("Finalist B", b)}`;
  const r = await judgePairwise(PAIRWISE_RUBRIC, images, budget, preface);
  if (!r.ok || !r.parsed) {
    return {
      winner: a,
      choice: "A",
      decided: false,
      reason: `pairwise fallback to scalar seed: ${r.error ?? r.stopReason}`,
      costUsd: r.cost.usd,
      calls: r.cost.usd > 0 || r.stopReason ? 1 : 0,
    };
  }
  const choice = r.parsed.winner;
  return {
    winner: choice === "B" ? b : a,
    choice,
    decided: true,
    reason: r.parsed.reason,
    costUsd: r.cost.usd,
    calls: 1,
  };
}

export async function cmdJudge(args: { site: string; out: string; shots?: string; runId?: string }): Promise<JudgeResult> {
  const shotsDir = args.shots ?? path.join(path.dirname(path.resolve(args.out)), "shots");
  const shots = await takeScreenshots(args.site, shotsDir);
  const budget = await Budget.forCandidate(envInt("CANDIDATES", 16), "judge");
  const result = await judgeSite(shots, budget);
  await writeJsonAtomic(args.out, result);
  log(`judge: score=${result.score} cost=$${result.costUsd.toFixed(5)} -> ${args.out}`);
  return result;
}
