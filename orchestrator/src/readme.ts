import fsp from "node:fs/promises";
import type { ReleaseReport } from "./types.js";
import { fromRepo } from "./paths.js";
import { envStr, exists, log, writeFileAtomic } from "./util.js";

/** Public URL of the deployed site (trailing slash). */
export const SITE_URL = envStr("SITE_URL", "https://scasella.github.io/hn-formal/");
export const README_START = "<!-- generation:start -->";
export const README_END = "<!-- generation:end -->";
const PREVIOUS = 6;

function fmtDate(id: string): string {
  const m = id.match(/^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]} UTC` : id;
}

function fmtShortDate(id: string): string {
  const m = id.match(/^(\d{4})(\d{2})(\d{2})-/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : id;
}

function cleanBrief(s: string): string {
  return s.replace(/[<>]/g, "").trim();
}

function escHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function formatJudgeFact(j: ReleaseReport["judge"]): string | null {
  if (j.score === null) return null;
  const subs: string[] = [];
  if (j.adherence !== undefined) subs.push(`adherence ${j.adherence}`);
  if (j.novelty !== undefined) subs.push(`novelty ${j.novelty}`);
  if (j.craft !== undefined) subs.push(`craft ${j.craft}`);
  return subs.length ? `judge ${j.score}/100 (${subs.join(", ")})` : `judge ${j.score}/100`;
}

/**
 * The README's generation section: the current release's 1280px screenshot
 * linking to the live site, structured metadata + inspection links, and a
 * thumbnail card grid of the previous few generations.
 * Deterministic text only (ids, numbers, the brief from the fixed list);
 * judge notes are model output and stay out of the README.
 */
export function renderGenerationSection(reports: ReleaseReport[], currentId?: string): string {
  const cur = (currentId ? reports.find((r) => r.id === currentId) : undefined) ?? reports[0];
  if (!cur) return `${README_START}\n_No generation released yet._\n${README_END}`;
  const lines: string[] = [README_START, "## Current generation", ""];
  lines.push(`[![Front page of generation ${cur.id} at 1280px](releases/${cur.id}/index-1280.png)](${SITE_URL})`, "");
  const curBrief = cur.brief ? cleanBrief(cur.brief) : "";
  const facts = [
    `Generation \`${cur.id}\` (${fmtDate(cur.id)})`,
    curBrief ? `brief "${curBrief}"` : null,
    formatJudgeFact(cur.judge),
    `spec v${cur.specVersion}`,
    cur.domChanged === true ? "new DOM" : cur.domChanged === false ? "CSS-only" : null,
    cur.briefOk === true ? "brief verified" : cur.briefOk === false ? "brief fallback" : null,
    `${cur.repairRounds} repair round${cur.repairRounds === 1 ? "" : "s"}`,
    `$${cur.costUsd.toFixed(2)}`,
  ].filter((x): x is string => x !== null);
  lines.push(facts.join(" · "), "");
  lines.push(
    `Inspect this release: [Lean 4 proof (\`Render.lean\`)](releases/${cur.id}/Render.lean) · ` +
      `[Stylesheet (\`style.css\`)](releases/${cur.id}/style.css) · ` +
      `[375px mobile view](releases/${cur.id}/index-375.png) · ` +
      `[1280px thread view](releases/${cur.id}/item-1280.png) · ` +
      `[Report (\`report.json\`)](releases/${cur.id}/report.json)`,
    "",
  );
  const prev = reports.filter((r) => r.id !== cur.id).slice(0, PREVIOUS);
  if (prev.length) {
    lines.push("### Previous generations", "", "<table>");
    const cols = 3;
    for (let i = 0; i < prev.length; i += cols) {
      lines.push("  <tr>");
      const row = prev.slice(i, i + cols);
      for (const r of row) {
        const b = r.brief ? cleanBrief(r.brief) : "";
        const alt = `Generation ${r.id}${b ? ` (${b})` : ""}${r.judge.score !== null ? `, judge ${r.judge.score}` : ""}`;
        const metaParts = [
          fmtShortDate(r.id),
          r.judge.score !== null ? `judge ${r.judge.score}/100` : null,
          r.judge.novelty !== undefined ? `novelty ${r.judge.novelty}` : null,
          r.domChanged === true ? "new DOM" : r.domChanged === false ? "CSS-only" : null,
          `$${r.costUsd.toFixed(2)}`,
        ].filter((x): x is string => x !== null);
        lines.push(`    <td align="center" valign="top" width="33%">`);
        lines.push(`      <a href="releases/${r.id}/"><img src="releases/${r.id}/index-375.png" width="150" alt="${escHtml(alt)}"></a><br>`);
        if (b) lines.push(`      <strong>${escHtml(b)}</strong><br>`);
        lines.push(`      <code>${escHtml(r.id)}</code><br>`);
        lines.push(`      <sub>${escHtml(metaParts.join(" · "))}</sub><br>`);
        lines.push(
          `      <sub><a href="releases/${r.id}/Render.lean">Render.lean</a> · ` +
            `<a href="releases/${r.id}/style.css">style.css</a> · ` +
            `<a href="releases/${r.id}/index-1280.png">1280px</a> · ` +
            `<a href="releases/${r.id}/item-1280.png">thread</a></sub>`,
        );
        lines.push(`    </td>`);
      }
      if (prev.length > cols && row.length < cols) {
        for (let k = row.length; k < cols; k++) lines.push("    <td></td>");
      }
      lines.push("  </tr>");
    }
    lines.push("</table>", "");
  }
  lines.push(
    `Every generation, with its proof, stylesheet, report and screenshots, is under [releases/](releases/). Live interactive gallery & run history: [the loop dashboard](${SITE_URL}loop/). This section is rewritten by the release step; see [CONTRACT.md](CONTRACT.md).`,
    README_END,
  );
  return lines.join("\n");
}

/** Rewrite the marked section. Returns whether the file changed. */
export async function updateReadme(reports: ReleaseReport[], opts: { currentId?: string; readmePath?: string } = {}): Promise<boolean> {
  const p = opts.readmePath ?? fromRepo("README.md");
  if (!exists(p)) {
    log("README.md missing; generation section not written");
    return false;
  }
  const text = await fsp.readFile(p, "utf8");
  const a = text.indexOf(README_START);
  const b = text.indexOf(README_END);
  if (a < 0 || b < a) {
    log("README.md has no generation markers; section not written");
    return false;
  }
  const next = text.slice(0, a) + renderGenerationSection(reports, opts.currentId) + text.slice(b + README_END.length);
  if (next === text) return false;
  await writeFileAtomic(p, next);
  return true;
}
