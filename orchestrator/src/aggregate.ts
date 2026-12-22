import fsp from "node:fs/promises";
import path from "node:path";
import type { CandidateRecord, RunRecord } from "./types.js";
import { authAvailable, isMock } from "./anthropic.js";
import { Budget, CapHit, recordRunSpend } from "./guardrails.js";
import { compareFinalists } from "./judge.js";
import { fromRepo } from "./paths.js";
import { readReleasesIndex, releaseFromCandidate } from "./release.js";
import { exists, log, nowSec, readJson, readJsonOr, writeJsonAtomic } from "./util.js";

export interface RunIndexEntry {
  runId: string;
  startedAt: number;
  finishedAt: number;
  candidates: number;
  passedTier1: number;
  passedTier2: number;
  released: string | null;
  stopReason: RunRecord["stopReason"];
  costUsd: number;
  calls: number;
}

export async function readCandidates(dir: string): Promise<CandidateRecord[]> {
  let names: string[] = [];
  try {
    names = await fsp.readdir(dir);
  } catch {
    return [];
  }
  const out: CandidateRecord[] = [];
  for (const name of names.filter((n) => /^cand-\d+\.json$/.test(n)).sort()) {
    try {
      out.push(await readJson<CandidateRecord>(path.join(dir, name)));
    } catch (e) {
      log(`skipping unreadable ${name}: ${String((e as Error).message ?? e)}`);
    }
  }
  return out.sort((a, b) => a.n - b.n);
}

export function rankPassers(cands: CandidateRecord[]): CandidateRecord[] {
  const passers = cands.filter((c) => c.stopReason === "passed" && c.tier1 === "ok" && c.tier2 === "ok" && c.renderLean && c.styleCss);
  // Highest composite score; ties by novelty, then a changed DOM over a CSS-only restyle, then lowest n.
  passers.sort(
    (a, b) =>
      (b.judge ?? -1) - (a.judge ?? -1) ||
      (b.judgeDetail?.novelty ?? -1) - (a.judgeDetail?.novelty ?? -1) ||
      Number(b.domChanged === true) - Number(a.domChanged === true) ||
      a.n - b.n,
  );
  return passers;
}

export function pickWinner(cands: CandidateRecord[]): CandidateRecord | null {
  return rankPassers(cands)[0] ?? null;
}

export function hasFinalistScreenshots(c: CandidateRecord): boolean {
  const s = c.screenshots;
  if (!s || !s.index1280 || !s.index375 || !s.item1280) return false;
  const resolveShot = (p: string) => (path.isAbsolute(p) ? p : fromRepo(p));
  return exists(resolveShot(s.index1280)) && exists(resolveShot(s.index375)) && exists(resolveShot(s.item1280));
}

export function buildRunRecord(
  runId: string,
  cands: CandidateRecord[],
  released: string | null,
  finals: { costUsd: number; calls: number } = { costUsd: 0, calls: 0 },
): RunRecord {
  const stopReason: RunRecord["stopReason"] = released
    ? "released"
    : cands.some((c) => c.stopReason === "cap-hit")
      ? "cap-hit"
      : cands.some((c) => c.stopReason === "killed")
        ? "killed"
        : "no-passer";
  return {
    runId,
    startedAt: cands.length ? Math.min(...cands.map((c) => c.startedAt)) : nowSec(),
    finishedAt: nowSec(),
    candidates: cands.length,
    passedTier1: cands.filter((c) => c.tier1 === "ok").length,
    passedTier2: cands.filter((c) => c.tier2 === "ok").length,
    released,
    costUsd: Math.round((cands.reduce((a, c) => a + c.costUsd, 0) + finals.costUsd) * 1e4) / 1e4,
    calls: cands.reduce((a, c) => a + c.calls, 0) + finals.calls,
    stopReason,
    perCandidate: cands.map((c) => ({
      n: c.n,
      rounds: c.rounds,
      tier1: c.tier1,
      tier2: c.tier2,
      judge: c.judge,
      novelty: c.judgeDetail?.novelty ?? null,
      briefOk: c.briefOk ?? null,
      domChanged: c.domChanged ?? null,
      polish: c.polish ? { kept: c.polish.kept, judgeBefore: c.polish.judgeBefore, judgeAfter: c.polish.judgeAfter, costUsd: c.polish.costUsd } : null,
      lastError: c.lastError.slice(0, 2000),
    })),
  };
}

export async function cmdAggregate(args: { run: string; dir?: string; noRelease?: boolean }): Promise<RunRecord> {
  const dir = args.dir ? (path.isAbsolute(args.dir) ? args.dir : fromRepo(args.dir)) : fromRepo("runs", args.run);
  const cands = await readCandidates(dir);
  if (!cands.length) log(`warning: no cand-*.json in ${dir}`);
  const candSpend = cands.map((c) => ({ n: c.n, costUsd: c.costUsd, calls: c.calls }));
  await recordRunSpend(args.run, candSpend);

  const passers = rankPassers(cands);
  let winner: CandidateRecord | null = passers[0] ?? null;
  let finalsCostUsd = 0;
  let finalsCalls = 0;

  const bracket = passers.slice(0, Math.min(4, passers.length));
  if (
    bracket.length >= 2 &&
    process.env.JUDGE_FINALS !== "0" &&
    bracket.every(hasFinalistScreenshots) &&
    (isMock() || (await authAvailable()))
  ) {
    const candCostUsd = cands.reduce((a, c) => a + c.costUsd, 0);
    const candCalls = cands.reduce((a, c) => a + c.calls, 0);
    const releases = await readReleasesIndex();
    const liveShot = releases[0] ? fromRepo("releases", releases[0].id, "index-1280.png") : "";
    const currentSitePng = liveShot && exists(liveShot) ? liveShot : undefined;
    try {
      const budget = await Budget.forFinals({ label: `finals-${args.run}`, runSpentUsd: candCostUsd, runCalls: candCalls });
      const play = async (a: CandidateRecord, b: CandidateRecord): Promise<CandidateRecord> => {
        const res = await compareFinalists(a, b, budget, { currentSitePng });
        log(`finals: cand-${a.n} vs cand-${b.n} -> cand-${res.winner.n} (${res.choice}): ${res.reason}`);
        return res.winner;
      };
      try {
        if (bracket.length === 2) {
          winner = await play(bracket[0]!, bracket[1]!);
        } else if (bracket.length === 3) {
          const semi = await play(bracket[1]!, bracket[2]!);
          winner = await play(bracket[0]!, semi);
        } else {
          const w1 = await play(bracket[0]!, bracket[3]!);
          const w2 = await play(bracket[1]!, bracket[2]!);
          winner = await play(w1, w2);
        }
      } catch (e) {
        if (e instanceof CapHit) log(`finals bracket capped (keeping cand-${winner?.n}): ${e.message}`);
        else log(`finals bracket failed non-blockingly (keeping cand-${winner?.n}): ${String((e as Error).message ?? e)}`);
      }
      finalsCostUsd = budget.costUsd;
      finalsCalls = budget.calls;
      if (finalsCalls > 0 || finalsCostUsd > 0) {
        await recordRunSpend(args.run, candSpend, undefined, { costUsd: finalsCostUsd, calls: finalsCalls });
      }
    } catch (e) {
      if (e instanceof CapHit) log(`finals skipped (${e.message}); keeping scalar winner cand-${winner?.n}`);
      else log(`finals init failed (keeping scalar winner cand-${winner?.n}): ${String((e as Error).message ?? e)}`);
    }
  }

  let released: string | null = null;
  if (winner && !args.noRelease) {
    const { report, paths } = await releaseFromCandidate(winner);
    released = report.id;
    process.stdout.write(`release ${report.id} (candidate ${winner.n}, judge ${winner.judge})\n${paths.map((p) => `  ${p}`).join("\n")}\n`);
  } else if (winner) {
    log(`winner is candidate ${winner.n} (judge ${winner.judge}); --no-release set`);
  }
  const record = buildRunRecord(args.run, cands, released, { costUsd: finalsCostUsd, calls: finalsCalls });
  const recPath = fromRepo("runs", `${args.run}.json`);
  await writeJsonAtomic(recPath, record);

  const indexPath = fromRepo("runs", "index.json");
  const index = (await readJsonOr<RunIndexEntry[]>(indexPath, [])).filter((e) => e.runId !== args.run);
  const { perCandidate: _pc, ...summary } = record;
  index.unshift(summary);
  index.sort((a, b) => b.runId.localeCompare(a.runId));
  await writeJsonAtomic(indexPath, index);

  log(`aggregate: ${record.stopReason} candidates=${record.candidates} tier1=${record.passedTier1} tier2=${record.passedTier2} cost=$${record.costUsd} calls=${record.calls} -> ${recPath}`);
  return record;
}
