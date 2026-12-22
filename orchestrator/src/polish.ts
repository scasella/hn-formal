import fsp from "node:fs/promises";
import path from "node:path";
import type { CandidateRecord, JudgeDetail, PolishRecord, Tier2Report } from "./types.js";
import { cssLint } from "../../scripts/css-lint.mjs";
import { generateCandidate, stepDownEffort, type Effort, type SystemBlocks } from "./anthropic.js";
import { killSwitchPresent, redact, type Budget } from "./guardrails.js";
import { compareFinalists, judgeSite, takeScreenshots } from "./judge.js";
import { fromRepo } from "./paths.js";
import { polishMessages, type Brief } from "./prompts.js";
import { firstFailingCheck, runTier2 } from "./tier2.js";
import { envInt, envNum, log, stripFence, writeFileAtomic, writeJsonAtomic } from "./util.js";

/** 0 turns the polish round off. */
const POLISH_ROUNDS = envInt("POLISH_ROUNDS", 1);
/** Budget a polish needs left over: one stylesheet, one score, one comparison. */
const POLISH_MIN_USD = envNum("POLISH_MIN_USD", 0.04);
const POLISH_CALLS = 3;

export interface PolishContext {
  /** A candidate that passed both tiers and was judged; read, never changed. */
  rec: CandidateRecord;
  brief: Brief;
  system: SystemBlocks;
  effort: Effort;
  budget: Budget;
  /** The candidate's rendered site; its style.css is replaced while checking. */
  siteDir: string;
  /** Where the candidate's kept files and screenshots live. */
  artifactDir: string;
  currentSitePng?: string;
  /** Browser checks; replaceable in tests. */
  check?: (opts: { siteDir: string }) => Promise<Tier2Report>;
}

export interface PolishResult {
  record: PolishRecord;
  /** Present when the polished stylesheet replaces the original. */
  kept?: { styleCss: string; designNotes: string; tier2: Tier2Report; judge: number; judgeDetail?: JudgeDetail; judgeNotes: string };
}

/**
 * One stylesheet-only revision in answer to the judge's notes. The HTML does
 * not change, so the proof and the Lean stages still stand. The original stays
 * unless the revision passes every browser check, scores no lower, and wins a
 * side-by-side comparison. Never throws: the candidate has already passed.
 * Null when there was nothing to act on or no budget to act with.
 */
export async function polish(ctx: PolishContext): Promise<PolishResult | null> {
  const { rec, budget, siteDir, artifactDir } = ctx;
  if (POLISH_ROUNDS < 1 || rec.judge === null || !rec.judgeNotes || !rec.screenshots || !rec.renderLean || !rec.styleCss) return null;
  if (killSwitchPresent() || budget.remainingUsd() < POLISH_MIN_USD || budget.limits.maxCalls - budget.calls < POLISH_CALLS) return null;

  const before = rec.judge;
  const costBefore = budget.costUsd;
  const siteCss = path.join(siteDir, "style.css");
  let after: number | null = null;
  const reject = async (reason: string): Promise<PolishResult> => {
    await writeFileAtomic(siteCss, rec.styleCss!);
    log(`cand-${rec.n} polish: original kept (${reason})`);
    return { record: { kept: false, judgeBefore: before, judgeAfter: after, reason, costUsd: budget.costUsd - costBefore } };
  };

  try {
    const shot = async (p: string) => (await fsp.readFile(path.isAbsolute(p) ? p : fromRepo(p))).toString("base64");
    const gen = await generateCandidate(
      ctx.system,
      polishMessages({
        renderLean: rec.renderLean,
        styleCss: rec.styleCss,
        critique: rec.judgeNotes,
        detail: rec.judgeDetail,
        index1280: await shot(rec.screenshots.index1280),
        index375: await shot(rec.screenshots.index375),
      }),
      budget,
      stepDownEffort(ctx.effort),
    );
    if (!gen.ok || !gen.parsed) return await reject(`no usable stylesheet: ${gen.error ?? gen.stopReason}`);
    const styleCss = stripFence(gen.parsed.styleCss);
    if (styleCss.trim() === rec.styleCss.trim()) return await reject("stylesheet unchanged");
    const problems = cssLint(styleCss);
    if (problems.length) return await reject(`css-lint: ${problems[0]}`);

    await writeFileAtomic(siteCss, styleCss);
    const tier2 = await (ctx.check ?? runTier2)({ siteDir });
    if (!tier2.ok) return await reject(`tier2: ${firstFailingCheck(tier2)}`);

    const polishDir = path.join(artifactDir, "polish");
    const shots = await takeScreenshots(siteDir, polishDir);
    const judged = await judgeSite(shots, budget, { brief: ctx.brief, currentSitePng: ctx.currentSitePng });
    after = judged.score;
    if (after === null) return await reject(judged.notes);
    if (after < before) return await reject(`scored ${after}, below ${before}`);
    // Two scores a few points apart say little, so the versions also meet head
    // to head, with neither score shown. The revision takes slot A in half the
    // candidates, so a judge that leans to one slot does not decide every time.
    const original: CandidateRecord = { ...rec, judge: null };
    const revision: CandidateRecord = { ...original, screenshots: shots };
    const pair = rec.n % 2 === 0 ? ([revision, original] as const) : ([original, revision] as const);
    const vs = await compareFinalists(...pair, budget, { currentSitePng: ctx.currentSitePng });
    if (!vs.decided || vs.winner !== revision) return await reject(`side by side: ${vs.reason}`);

    // Same names, so rec.screenshots still points at the version that ships.
    for (const png of await fsp.readdir(polishDir)) await fsp.copyFile(path.join(polishDir, png), path.join(artifactDir, png));
    await writeFileAtomic(path.join(artifactDir, "style.css"), styleCss);
    await writeJsonAtomic(path.join(artifactDir, "tier2.json"), tier2);
    log(`cand-${rec.n} polish: kept (judge ${before} -> ${after})`);
    return {
      record: { kept: true, judgeBefore: before, judgeAfter: after, reason: vs.reason, costUsd: budget.costUsd - costBefore },
      kept: { styleCss, designNotes: gen.parsed.designNotes, tier2, judge: after, ...(judged.detail ? { judgeDetail: judged.detail } : {}), judgeNotes: judged.notes },
    };
  } catch (e) {
    return await reject(redact(String((e as Error).message ?? e)).slice(0, 300));
  }
}
