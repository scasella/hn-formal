import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { oidcFederationProvider } from "@anthropic-ai/sdk/lib/credentials/oidc-federation";
import fsp from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { ORCHESTRATOR_DIR } from "./paths.js";
import { CapHit, redact, type Budget } from "./guardrails.js";
import { envInt, envNum, envStr, log } from "./util.js";

export const MODEL = envStr("HNFORMAL_MODEL", "claude-haiku-5-5");

/**
 * Claude Haiku 5.5 list prices (USD per MTok), two rate cards selected by
 * prompt length. Cache reads are 0.1x input, 5-minute cache writes 1.25x,
 * 1-hour cache writes 2x. Source: claude-api skill, shared/models.md and
 * shared/model-migration.md ("Migrating to Claude Haiku 5.5").
 */
export const PRICING = {
  tierSplitTokens: 100_000,
  low: { inputPerMTok: 0.1, outputPerMTok: 0.5 },
  high: { inputPerMTok: 0.5, outputPerMTok: 2.5 },
  cacheReadMultiplier: 0.1,
  cacheWrite5mMultiplier: 1.25,
  cacheWrite1hMultiplier: 2.0,
} as const;

/** Refuse to start when the cached prefix exceeds this many tokens. */
export const PREFIX_MAX_TOKENS = envInt("PREFIX_MAX_TOKENS", 90_000);
export const PREFIX_WARN_TOKENS = envInt("PREFIX_WARN_TOKENS", 60_000);
/**
 * Output cap per generation call. Haiku 5.5 thinks adaptively by default and
 * the thinking counts against max_tokens, so 32K cut long rounds off mid-file
 * (run 20261009-104231, candidates 8 and 15) and a candidate at effort high
 * used 63K and one at xhigh used 80K. The cap is 120K of the model's 128K:
 * at most $0.06 per call on the low rate card.
 */
export const GENERATE_MAX_TOKENS = envInt("GENERATE_MAX_TOKENS", 120_000);
export const GENERATE_RESERVE_USD = envNum("GENERATE_RESERVE_USD", 0.025);
export const JUDGE_RESERVE_USD = envNum("JUDGE_RESERVE_USD", 0.005);
export const CACHE_TTL: "5m" | "1h" = envStr("CACHE_TTL", "1h") === "5m" ? "5m" : "1h";

export const MOCK = process.env.ANTHROPIC_MOCK === "1";
export const isMock = (): boolean => MOCK || process.env.ANTHROPIC_MOCK === "1";

export interface UsageLike {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_creation?: { ephemeral_5m_input_tokens: number; ephemeral_1h_input_tokens: number } | null;
}

export interface CostBreakdown {
  promptTokens: number;
  tier: "low" | "high";
  usd: number;
}

/** Cost of one response from its `usage`, at Haiku 5.5 list prices. */
export function costOf(u: UsageLike): CostBreakdown {
  const read = u.cache_read_input_tokens ?? 0;
  const created = u.cache_creation_input_tokens ?? 0;
  let c5m = u.cache_creation?.ephemeral_5m_input_tokens ?? 0;
  let c1h = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  if (!u.cache_creation && created > 0) {
    // No breakdown: attribute to the TTL we asked for.
    if (CACHE_TTL === "1h") c1h = created;
    else c5m = created;
  }
  const promptTokens = u.input_tokens + read + created;
  const tier = promptTokens > PRICING.tierSplitTokens ? "high" : "low";
  const rates = PRICING[tier];
  const inRate = rates.inputPerMTok / 1e6;
  const outRate = rates.outputPerMTok / 1e6;
  const usd =
    u.input_tokens * inRate +
    c5m * PRICING.cacheWrite5mMultiplier * inRate +
    c1h * PRICING.cacheWrite1hMultiplier * inRate +
    read * PRICING.cacheReadMultiplier * inRate +
    u.output_tokens * outRate;
  return { promptTokens, tier, usd };
}

let client: Anthropic | null = null;

/** Audience the federation rule matches on the GitHub OIDC token. */
const GITHUB_OIDC_AUDIENCE = "https://api.anthropic.com";

/**
 * Fresh GitHub Actions OIDC token per call. GitHub tokens live ~5 minutes and
 * the issuer enforces single-use `jti`, while candidate jobs run for hours, so
 * every exchange needs a newly minted JWT rather than a file read once.
 */
async function githubIdentityToken(): Promise<string> {
  const url = new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL!);
  url.searchParams.set("audience", GITHUB_OIDC_AUDIENCE);
  const r = await fetch(url, {
    headers: { Authorization: `Bearer ${process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` },
  });
  if (!r.ok) throw new Error(`GitHub OIDC token request failed: HTTP ${r.status}`);
  const { value } = (await r.json()) as { value?: string };
  if (!value) throw new Error("GitHub OIDC token response had no value");
  return value;
}

export function getClient(): Anthropic {
  if (!client) {
    const opts = { maxRetries: 3, timeout: 15 * 60 * 1000 };
    const ruleId = process.env.ANTHROPIC_FEDERATION_RULE_ID;
    const orgId = process.env.ANTHROPIC_ORGANIZATION_ID;
    if (ruleId && orgId && process.env.ACTIONS_ID_TOKEN_REQUEST_URL) {
      // CI: Workload Identity Federation with the job's GitHub OIDC token
      // (needs `id-token: write`). The client caches and refreshes the
      // short-lived Anthropic token itself.
      client = new Anthropic({
        ...opts,
        // A stray key would otherwise outrank the federated token.
        apiKey: null,
        authToken: null,
        credentials: oidcFederationProvider({
          identityTokenProvider: githubIdentityToken,
          federationRuleId: ruleId,
          organizationId: orgId,
          serviceAccountId: process.env.ANTHROPIC_SERVICE_ACCOUNT_ID || undefined,
          workspaceId: process.env.ANTHROPIC_WORKSPACE_ID || undefined,
          baseURL: process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com",
          fetch,
        }),
      });
    } else {
      // Locally: ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN / an `ant auth
      // login` profile / the SDK's own federation env vars.
      client = new Anthropic(opts);
    }
    // Never log credentials.
  }
  return client;
}

/** Probe whether credentials work (free: count_tokens). */
export async function authAvailable(): Promise<boolean> {
  if (isMock()) return false;
  try {
    await getClient().messages.countTokens({
      model: MODEL,
      messages: [{ role: "user", content: "ping" }],
    });
    return true;
  } catch (e) {
    log(`auth probe failed: ${redact(String((e as Error).message ?? e))}`);
    return false;
  }
}

export type SystemBlocks = Anthropic.TextBlockParam[];

/**
 * Count the tokens of the stable prefix once per process; refuse to start if
 * it exceeds PREFIX_MAX_TOKENS.
 */
let prefixCount: number | null = null;
export async function countPrefixTokens(system: SystemBlocks): Promise<number> {
  if (prefixCount !== null) return prefixCount;
  if (isMock()) {
    prefixCount = Math.ceil(system.reduce((a, b) => a + b.text.length, 0) / 3);
  } else {
    const r = await getClient().messages.countTokens({
      model: MODEL,
      system,
      messages: [{ role: "user", content: "." }],
    });
    prefixCount = r.input_tokens;
  }
  if (prefixCount > PREFIX_MAX_TOKENS) {
    throw new Error(
      `cached prefix is ${prefixCount} tokens, above PREFIX_MAX_TOKENS=${PREFIX_MAX_TOKENS}; refusing to start`,
    );
  }
  if (prefixCount > PREFIX_WARN_TOKENS) {
    log(`warning: cached prefix is ${prefixCount} tokens (warn threshold ${PREFIX_WARN_TOKENS}); headroom to the 100K price cliff is thin`);
  } else {
    log(`cached prefix: ${prefixCount} tokens`);
  }
  return prefixCount;
}

export const CandidateOutput = z.object({
  renderLean: z.string().describe("Complete contents of HnFormal/Render.lean"),
  styleCss: z.string().describe("Complete contents of site/style.css"),
  designNotes: z.string().describe("Short notes on the design intent and any proof strategy, for the next repair round"),
});
export type CandidateOutput = z.infer<typeof CandidateOutput>;

export const JudgeOutput = z.object({
  adherence: z.number().describe("Integer 0-100: how fully the candidate realizes its design brief"),
  novelty: z.number().describe("Integer 0-100: how different the candidate is from the current live site"),
  craft: z.number().describe("Integer 0-100: readability, hierarchy, scannability, palette, 375px"),
  notes: z.string().describe("Two to five sentences of concrete observations, including what the brief asked for that is missing"),
});
export type JudgeOutput = z.infer<typeof JudgeOutput>;

export const PairwiseOutput = z.object({
  winner: z.enum(["A", "B"]).describe("Which finalist (A or B) should ship as today's release"),
  reason: z.string().describe("Two to four sentences comparing both finalists on brief adherence, novelty vs the live site, and visual/responsive craft"),
});
export type PairwiseOutput = z.infer<typeof PairwiseOutput>;

export interface CallResult<T> {
  ok: boolean;
  parsed: T | null;
  stopReason: string | null;
  error?: string;
  cost: CostBreakdown;
  usage: UsageLike;
}

/** Image tokens are about (w*h)/750 after the API's resize to a 1568px long edge; a full-page screenshot lands near 2K. Budget 4K each. */
export const IMAGE_TOKEN_ESTIMATE = 4_000;

/**
 * Rough prompt size for the price-cliff guard: text at ~3 chars per token,
 * images at a flat estimate (counting their base64 as text refused every
 * round-1 call that carried the live site's screenshot: run 20261009-233734).
 */
export function estimateMessageTokens(messages: Anthropic.MessageParam[]): number {
  let chars = 0;
  let images = 0;
  for (const m of messages) {
    if (typeof m.content === "string") {
      chars += m.content.length;
      continue;
    }
    for (const block of m.content) {
      if (block.type === "image") images++;
      else chars += JSON.stringify(block).length;
    }
  }
  return Math.ceil(chars / 3) + images * IMAGE_TOKEN_ESTIMATE;
}

function roughTokens(parts: Array<string | { length: number }>): number {
  return Math.ceil(parts.reduce((a, p) => a + (typeof p === "string" ? p.length : p.length), 0) / 3);
}

/**
 * One generation round. Streams, waits for the final message, checks
 * stop_reason, parses structured output. Never throws for model-side
 * failures (refusal, max_tokens, unparseable); throws for transport errors
 * after SDK retries, and for caps (via Budget).
 */
export type Effort = "low" | "medium" | "high" | "xhigh" | "max";
const EFFORT_LADDER: Effort[] = ["low", "medium", "high", "xhigh", "max"];

/** The configured generation effort (GENERATE_EFFORT, default xhigh). */
export function generateEffort(): Effort {
  return effortFor("GENERATE_EFFORT", "xhigh");
}

/**
 * One step down the effort ladder. At xhigh a round-1 call with the live
 * site's screenshot spent the whole 120K output budget thinking three times
 * out of four (runs 20261009-234422 and 20261010-000025); a candidate that
 * hits max_tokens retries its next round one level lower.
 */
export function stepDownEffort(e: Effort): Effort {
  const i = EFFORT_LADDER.indexOf(e);
  return EFFORT_LADDER[Math.max(0, i - 1)]!;
}

export async function generateCandidate(
  system: SystemBlocks,
  messages: Anthropic.MessageParam[],
  budget: Budget,
  effort: Effort = generateEffort(),
): Promise<CallResult<CandidateOutput>> {
  budget.beforeCall(GENERATE_RESERVE_USD);
  if (isMock()) return mockCandidate(budget);

  const prefix = prefixCount ?? (await countPrefixTokens(system));
  const estimate = prefix + estimateMessageTokens(messages);
  if (estimate > PRICING.tierSplitTokens && process.env.ALLOW_OVER_100K !== "1") {
    return {
      ok: false,
      parsed: null,
      stopReason: null,
      error: `estimated prompt ${estimate} tokens exceeds the 100K price cliff; set ALLOW_OVER_100K=1 to allow`,
      cost: { promptTokens: 0, tier: "low", usd: 0 },
      usage: { input_tokens: 0, output_tokens: 0 },
    };
  }

  const remaining = budget.remainingUsd();
  const rates = estimate > PRICING.tierSplitTokens ? PRICING.high : PRICING.low;
  const inMult = budget.calls === 0 ? PRICING.cacheWrite1hMultiplier : PRICING.cacheReadMultiplier;
  const worstInputUsd = (prefix * inMult + Math.max(0, estimate - prefix)) * (rates.inputPerMTok / 1e6);
  const availOutUsd = remaining - worstInputUsd - 0.0005;
  const maxAffordableOut = Math.floor(availOutUsd / (rates.outputPerMTok / 1e6));
  if (maxAffordableOut < 4096) {
    throw new CapHit("run", `${budget.label}: remaining budget $${remaining.toFixed(4)} cannot afford >= 4096 output tokens`);
  }
  const maxTokens = Math.min(GENERATE_MAX_TOKENS, maxAffordableOut);

  const stream = getClient().messages.stream({
    model: MODEL,
    max_tokens: maxTokens,
    system,
    messages,
    output_config: { format: plainFormat(CandidateOutput), effort },
  });
  const final = await stream.finalMessage();
  const cost = costOf(final.usage);
  budget.record(cost.usd);
  if (cost.tier === "high") log(`warning: prompt was ${cost.promptTokens} tokens, billed on the >100K rate card`);

  if (final.stop_reason === "refusal") {
    const d = final.stop_details;
    return {
      ok: false,
      parsed: null,
      stopReason: "refusal",
      error: `model refused (${d?.category ?? "unknown"}): ${d?.explanation ?? ""}`,
      cost,
      usage: final.usage,
    };
  }
  if (final.stop_reason === "max_tokens") {
    return { ok: false, parsed: null, stopReason: "max_tokens", error: `hit max_tokens=${maxTokens}`, cost, usage: final.usage };
  }
  const parsed = parseTextJson(final, CandidateOutput);
  if (!parsed) {
    return { ok: false, parsed: null, stopReason: final.stop_reason, error: "structured output did not parse", cost, usage: final.usage };
  }
  return { ok: true, parsed, stopReason: final.stop_reason, cost, usage: final.usage };
}

/**
 * The json_schema output format WITHOUT the SDK's `parse` member. With it
 * present, MessageStream parses the text on message_stop and throws on
 * truncated JSON (a max_tokens response) before stop_reason can be checked
 * and before the call's cost is recorded; that killed candidate 15 of run
 * 20261009-104231 and lost its spend. The schema bytes are unchanged; we
 * parse with zod ourselves after the stop_reason checks.
 */
function plainFormat<T>(schema: z.ZodType<T>): Anthropic.Messages.JSONOutputFormat {
  const { parse: _parse, ...rest } = zodOutputFormat(schema);
  return rest;
}

function parseTextJson<T>(msg: Anthropic.Message, schema: z.ZodType<T>): T | null {
  const text = msg.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  try {
    const r = schema.safeParse(JSON.parse(text));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

function effortFor(envName: string, def: Effort): Effort {
  const v = process.env[envName];
  if (v === "low" || v === "medium" || v === "high" || v === "xhigh" || v === "max") return v;
  return def;
}

export interface JudgeImage {
  label: string;
  pngPath: string;
}

/** Vision judge call. Non-streaming structured output (short answer). */
export async function judgeScreens(
  rubric: string,
  images: JudgeImage[],
  budget: Budget,
  preface?: string,
): Promise<CallResult<JudgeOutput>> {
  budget.beforeCall(JUDGE_RESERVE_USD);
  if (isMock()) return mockJudge(budget);

  const content: Anthropic.ContentBlockParam[] = [];
  if (preface) content.push({ type: "text", text: preface });
  for (const im of images) {
    const data = (await fsp.readFile(im.pngPath)).toString("base64");
    content.push({ type: "text", text: im.label });
    content.push({ type: "image", source: { type: "base64", media_type: "image/png", data } });
  }
  content.push({ type: "text", text: "Score the candidate per the rubric: adherence, novelty, craft, notes." });

  const msg = await getClient().messages.create({
    model: MODEL,
    max_tokens: 4000,
    system: [{ type: "text", text: rubric, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content }],
    output_config: { format: plainFormat(JudgeOutput), effort: effortFor("JUDGE_EFFORT", "low") },
  });
  const cost = costOf(msg.usage);
  budget.record(cost.usd);
  if (msg.stop_reason === "refusal" || msg.stop_reason === "max_tokens") {
    return { ok: false, parsed: null, stopReason: msg.stop_reason, error: `judge stopped: ${msg.stop_reason}`, cost, usage: msg.usage };
  }
  const parsed = parseTextJson(msg, JudgeOutput);
  if (!parsed) return { ok: false, parsed: null, stopReason: msg.stop_reason, error: "judge output did not parse", cost, usage: msg.usage };
  for (const k of ["adherence", "novelty", "craft"] as const) parsed[k] = Math.max(0, Math.min(100, Math.round(parsed[k])));
  return { ok: true, parsed, stopReason: msg.stop_reason, cost, usage: msg.usage };
}

/** Pairwise comparative vision judge call for the finals bracket. */
export async function judgePairwise(
  rubric: string,
  images: JudgeImage[],
  budget: Budget,
  preface?: string,
): Promise<CallResult<PairwiseOutput>> {
  budget.beforeCall(JUDGE_RESERVE_USD);
  if (isMock()) return mockPairwise(budget);

  const content: Anthropic.ContentBlockParam[] = [];
  if (preface) content.push({ type: "text", text: preface });
  for (const im of images) {
    const data = (await fsp.readFile(im.pngPath)).toString("base64");
    content.push({ type: "text", text: im.label });
    content.push({ type: "image", source: { type: "base64", media_type: "image/png", data } });
  }
  content.push({ type: "text", text: "Compare Finalist A and Finalist B per the rubric and return winner (\"A\" or \"B\") and reason." });

  const msg = await getClient().messages.create({
    model: MODEL,
    max_tokens: 2000,
    system: [{ type: "text", text: rubric, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content }],
    output_config: { format: plainFormat(PairwiseOutput), effort: effortFor("JUDGE_EFFORT", "low") },
  });
  const cost = costOf(msg.usage);
  budget.record(cost.usd);
  if (msg.stop_reason === "refusal" || msg.stop_reason === "max_tokens") {
    return { ok: false, parsed: null, stopReason: msg.stop_reason, error: `pairwise judge stopped: ${msg.stop_reason}`, cost, usage: msg.usage };
  }
  const parsed = parseTextJson(msg, PairwiseOutput);
  if (!parsed) return { ok: false, parsed: null, stopReason: msg.stop_reason, error: "pairwise judge output did not parse", cost, usage: msg.usage };
  return { ok: true, parsed, stopReason: msg.stop_reason, cost, usage: msg.usage };
}

// ---- mock mode (ANTHROPIC_MOCK=1) --------------------------------------------

const MOCK_DIR = path.join(ORCHESTRATOR_DIR, "test", "mock");
let mockCandidateCalls = 0;
let mockPairwiseCalls = 0;

async function mockCandidate(budget: Budget): Promise<CallResult<CandidateOutput>> {
  mockCandidateCalls++;
  const file = process.env.ANTHROPIC_MOCK_CANDIDATE ?? path.join(MOCK_DIR, "candidate.json");
  const raw = JSON.parse(await fsp.readFile(file, "utf8")) as { rounds?: CandidateOutput[] } & Partial<CandidateOutput>;
  const seq = raw.rounds ?? [raw as CandidateOutput];
  const pick = seq[Math.min(mockCandidateCalls - 1, seq.length - 1)]!;
  const usage: UsageLike = {
    input_tokens: 1200,
    output_tokens: 6000,
    cache_read_input_tokens: mockCandidateCalls > 1 ? 40_000 : 0,
    cache_creation_input_tokens: mockCandidateCalls > 1 ? 0 : 40_000,
    cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: mockCandidateCalls > 1 ? 0 : 40_000 },
  };
  const cost = costOf(usage);
  budget.record(cost.usd);
  const parsed = CandidateOutput.parse(pick);
  return { ok: true, parsed, stopReason: "end_turn", cost, usage };
}

async function mockJudge(budget: Budget): Promise<CallResult<JudgeOutput>> {
  const file = process.env.ANTHROPIC_MOCK_JUDGE ?? path.join(MOCK_DIR, "judge.json");
  const parsed = JudgeOutput.parse(JSON.parse(await fsp.readFile(file, "utf8")));
  const usage: UsageLike = { input_tokens: 4500, output_tokens: 200 };
  const cost = costOf(usage);
  budget.record(cost.usd);
  return { ok: true, parsed, stopReason: "end_turn", cost, usage };
}

async function mockPairwise(budget: Budget): Promise<CallResult<PairwiseOutput>> {
  mockPairwiseCalls++;
  let parsed: PairwiseOutput;
  if (process.env.ANTHROPIC_MOCK_PAIRWISE) {
    const raw = JSON.parse(await fsp.readFile(process.env.ANTHROPIC_MOCK_PAIRWISE, "utf8")) as
      | { rounds?: PairwiseOutput[] }
      | PairwiseOutput;
    if ("rounds" in raw && Array.isArray(raw.rounds) && raw.rounds.length > 0) {
      parsed = PairwiseOutput.parse(raw.rounds[Math.min(mockPairwiseCalls - 1, raw.rounds.length - 1)]);
    } else {
      parsed = PairwiseOutput.parse(raw);
    }
  } else {
    parsed = {
      winner: "A",
      reason: "Mock pairwise judge: Finalist A shows stronger structural adherence and visual craft.",
    };
  }
  const usage: UsageLike = { input_tokens: 8000, output_tokens: 180 };
  const cost = costOf(usage);
  budget.record(cost.usd);
  return { ok: true, parsed, stopReason: "end_turn", cost, usage };
}
