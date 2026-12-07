import fsp from "node:fs/promises";
import type { ReleaseReport } from "./types.js";
import { fromRepo } from "./paths.js";
import { envStr, exists, log, writeFileAtomic } from "./util.js";

/** Public URL of the deployed site (trailing slash). */
export const SITE_URL = envStr("SITE_URL", "https://scasella.github.io/hn-formal/");
export const README_START = "<!-- generation:start -->";
export const README_END = "<!-- generation:end -->";
const PREVIOUS = 6;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function fmtHumanDateTime(id: string): string {
  const m = id.match(/^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})/);
  if (!m) return id;
  const mon = MONTHS[Number(m[2]) - 1] ?? m[2];
  return `${mon} ${Number(m[3])}, ${m[1]} at ${m[4]}:${m[5]} UTC`;
}

function fmtHumanDate(id: string): string {
  const m = id.match(/^(\d{4})(\d{2})(\d{2})-/);
  if (!m) return id;
  const mon = MONTHS[Number(m[2]) - 1] ?? m[2];
  return `${mon} ${Number(m[3])}, ${m[1]}`;
}

function cleanBrief(s: string): string {
  return s.replace(/[<>]/g, "").trim();
}

function escHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function formatScore(j: ReleaseReport["judge"]): string | null {
  if (j.score === null) return null;
  const subs: string[] = [];
  if (j.adherence !== undefined) subs.push(`brief ${j.adherence}`);
  if (j.novelty !== undefined) subs.push(`novelty ${j.novelty}`);
  if (j.craft !== undefined) subs.push(`craft ${j.craft}`);
  return subs.length ? `${j.score}/100 (${subs.join(", ")})` : `${j.score}/100`;
}

/**
 * Renders the live generation showcase inside README.md.
 * Uses only deterministic, orchestrator-verified metadata (timestamps, scores,
 * costs, and fixed brief names). Free-form model text (such as judge notes) is
 * never written to the README.
 */
export function renderGenerationSection(reports: ReleaseReport[], currentId?: string): string {
  const cur = (currentId ? reports.find((r) => r.id === currentId) : undefined) ?? reports[0];
  if (!cur) return `${README_START}\n_No generation has been released yet._\n${README_END}`;

  const curBrief = cur.brief ? cleanBrief(cur.brief) : "";
  const heading = curBrief ? `## Live right now: "${curBrief}"` : "## Current generation";
  const lines: string[] = [README_START, heading, ""];

  lines.push(`[![Front page of generation ${cur.id} at 1280px](releases/${cur.id}/index-1280.png)](${SITE_URL})`, "");

  const score = formatScore(cur.judge);
  const details = [
    `**Shipped:** ${fmtHumanDateTime(cur.id)}`,
    score ? `**Judge:** ${score}` : null,
    `**Build:** Spec v${cur.specVersion}${cur.domChanged === true ? ", new HTML structure" : cur.domChanged === false ? ", CSS-only restyle" : ""}`,
    `**Loop:** ${cur.repairRounds} repair round${cur.repairRounds === 1 ? "" : "s"}, $${cur.costUsd.toFixed(2)} API cost`,
  ].filter((x): x is string => x !== null);
  lines.push(details.join(" · "), "");

  lines.push(
    `**Inspect this release:** [Lean 4 proof (\`Render.lean\`)](releases/${cur.id}/Render.lean) · ` +
      `[Stylesheet (\`style.css\`)](releases/${cur.id}/style.css) · ` +
      `[Mobile view (\`375px\`)](releases/${cur.id}/index-375.png) · ` +
      `[Discussion thread view](releases/${cur.id}/item-1280.png) · ` +
      `[Release report (\`${cur.id}\`)](releases/${cur.id}/report.json)`,
    "",
  );

  const prev = reports.filter((r) => r.id !== cur.id).slice(0, PREVIOUS);
  if (prev.length) {
    lines.push("### Recent designs", "", "<table>");
    const cols = 3;
    for (let i = 0; i < prev.length; i += cols) {
      lines.push("  <tr>");
      const row = prev.slice(i, i + cols);
      for (const r of row) {
        const b = r.brief ? cleanBrief(r.brief) : "unbriefed";
        const alt = `Generation ${r.id} (${b})${r.judge.score !== null ? `, score ${r.judge.score}` : ""}`;
        const metaParts = [
          fmtHumanDate(r.id),
          r.judge.score !== null ? `${r.judge.score}/100` : null,
          `$${r.costUsd.toFixed(2)}`,
        ].filter((x): x is string => x !== null);
        lines.push(`    <td align="center" valign="top" width="33%">`);
        lines.push(`      <a href="releases/${r.id}/"><img src="releases/${r.id}/index-375.png" width="150" alt="${escHtml(alt)}"></a><br>`);
        lines.push(`      <strong>${escHtml(b)}</strong><br>`);
        lines.push(`      <sub>${escHtml(metaParts.join(" · "))}</sub><br>`);
        lines.push(
          `      <sub><a href="releases/${r.id}/Render.lean">Proof</a> · ` +
            `<a href="releases/${r.id}/style.css">CSS</a> · ` +
            `<a href="releases/${r.id}/index-1280.png">Desktop</a> · ` +
            `<a href="releases/${r.id}/item-1280.png">Thread</a></sub>`,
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
    `Browse all ${reports.length} shipped designs—with screenshots, Lean proofs, stylesheets, and failed runs—on the **[interactive loop page](${SITE_URL}loop/)** or under [\`releases/\`](releases/). *(This section updates automatically whenever a new design ships.)*`,
    README_END,
  );
  return lines.join("\n");
}

/** Rewrite the marked section in README.md. Returns true if the file changed. */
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
