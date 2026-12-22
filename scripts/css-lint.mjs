#!/usr/bin/env node
/**
 * Static guard for the LLM-editable stylesheet (CONTRACT.md, candidate
 * protocol step 2). The proof covers the HTML; this keeps the stylesheet from
 * adding words of its own next to it.
 *
 * One rule set, used by scripts/css-lint.sh (CI) and by the redesign loop
 * (orchestrator/src/candidate.ts). It is an allowlist: a property that can
 * print text takes only the keywords listed here, in every rule, so a value
 * hidden behind var() or inside a media query fails like any other.
 *
 * Plain Node, no dependencies.
 */
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const FONT_PREFIX = "/hn-formal/fonts/";
const AT_RULES = new Set(["media", "supports", "container", "layer", "keyframes", "font-face"]);

const words = (s) => new Set(s.split(" "));
const MARKERS = words("none inside outside disc circle square decimal decimal-leading-zero lower-roman upper-roman");
const NONE = words("none");

/** Properties that can print or replace text, with every value they may take. */
const TEXT_PROPERTIES = new Map([
  ["content", words(`none normal "" ''`)],
  ["quotes", words("none auto")],
  ["list-style", MARKERS],
  ["list-style-type", MARKERS],
  ["list-style-image", NONE],
  ["counter-reset", NONE],
  ["counter-set", NONE],
  ["counter-increment", NONE],
  ["text-overflow", words("clip ellipsis")],
  ["hyphenate-character", words("auto")],
  ["-webkit-hyphenate-character", words("auto")],
  ["text-emphasis", NONE],
  ["text-emphasis-style", NONE],
  ["-webkit-text-emphasis", NONE],
  ["-webkit-text-emphasis-style", NONE],
  ["-webkit-text-security", NONE],
  ["unicode-bidi", words("normal isolate plaintext")],
]);

/** Properties whose value may contain a quoted string (names, never printed). */
const STRING_PROPERTIES = words(
  "font font-family font-feature-settings font-variation-settings src grid grid-template grid-template-areas",
);

const BANNED_PROPERTIES = words("behavior -moz-binding");

/**
 * Split a stylesheet into preludes ("sel {") and declarations ("a: b;").
 * Comments become a space. Quoted strings are kept, and `bare` is the same
 * text with every string's contents blanked, so callers can match syntax
 * without being fooled by what a string contains.
 */
function split(css, problems) {
  const chunks = [];
  const nesting = [];
  let text = "";
  let bare = "";
  let depth = 0;
  const flush = (kind) => {
    if (text.trim()) chunks.push({ kind, text: text.trim(), bare: bare.trim() });
    text = "";
    bare = "";
  };
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      if (end < 0) break; // a browser drops the rest of the file too
      text += " ";
      bare += " ";
      i = end + 1;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < css.length && css[j] !== c && css[j] !== "\n") j++;
      if (css[j] !== c) {
        problems.push("unterminated string");
        return chunks;
      }
      const s = css.slice(i, j + 1);
      text += s;
      bare += s.length > 2 ? `${c}s${c}` : s;
      i = j;
    } else if (c === "(" || c === "[") {
      nesting.push(c);
      depth++;
      text += c;
      bare += c;
    } else if (c === ")" || c === "]") {
      if (nesting.pop() !== (c === ")" ? "(" : "[")) {
        problems.push(`unbalanced "${c}"`);
        return chunks;
      }
      depth--;
      text += c;
      bare += c;
    } else if (c === "{" || c === "}" || c === ";") {
      if (depth > 0) {
        problems.push(`"${c}" inside brackets`);
        return chunks;
      }
      flush(c === "{" ? "prelude" : "declaration");
    } else {
      text += c;
      bare += c;
    }
  }
  if (depth > 0) problems.push("unclosed bracket");
  flush("declaration");
  return chunks;
}

function lintDeclaration({ text, bare }, problems) {
  const colon = bare.indexOf(":");
  const name = (colon < 0 ? bare : bare.slice(0, colon)).trim().toLowerCase();
  if (colon < 0 || !/^-{0,2}[a-z][a-z0-9_-]*$/.test(name)) {
    problems.push(`not a declaration: ${text.slice(0, 80)}`);
    return;
  }
  if (BANNED_PROPERTIES.has(name)) {
    problems.push(`${name} is not allowed`);
    return;
  }
  const value = bare.slice(colon + 1).replace(/!\s*important\s*$/i, "").trim().toLowerCase();
  const allowed = TEXT_PROPERTIES.get(name);
  if (allowed) {
    const parts = value.split(/\s+/);
    if (!value || !parts.every((p) => allowed.has(p))) {
      problems.push(`${name}: value not allowed: ${text.slice(text.indexOf(":") + 1).trim().slice(0, 80) || "(empty)"} (only ${[...allowed].join(", ")})`);
    }
    return;
  }
  const quoted = value.replace(/url\([^)]*\)/g, "").match(/["']/);
  if (quoted && !name.startsWith("--") && !STRING_PROPERTIES.has(name)) {
    problems.push(`${name}: quoted text is not allowed here`);
  }
}

function lintPrelude({ text, bare }, problems) {
  // Strings belong in attribute selectors and :lang(); nowhere else.
  const rest = bare.replace(/\[[^\]]*\]/g, "").replace(/:lang\([^)]*\)/gi, "").replace(/url\([^)]*\)/gi, "");
  if (/["']/.test(rest)) problems.push(`quoted text is not allowed here: ${text.slice(0, 80)}`);
}

/** Every problem found in a stylesheet; empty means it is acceptable. */
export function cssLint(css) {
  const problems = [];
  if (css.includes("\\")) problems.push("backslash escapes are not allowed");
  for (const chunk of split(css, problems)) {
    const at = chunk.bare.match(/^@([a-z-]*)/i);
    if (at) {
      if (!AT_RULES.has(at[1].toLowerCase())) {
        problems.push(`@${at[1]} is not allowed`);
      }
    }
    if (at || chunk.kind === "prelude") lintPrelude(chunk, problems);
    else lintDeclaration(chunk, problems);
    for (const m of chunk.text.matchAll(/url\(\s*(["']?)([^"')]*)\1\s*\)?/gi)) {
      const ref = m[2].trim();
      if (!ref.startsWith(FONT_PREFIX)) problems.push(`url() outside ${FONT_PREFIX} is not allowed: ${ref.slice(0, 80)}`);
      else if (ref.includes("..")) problems.push(`url() must not contain "..": ${ref.slice(0, 80)}`);
    }
    if (/expression\(/i.test(chunk.bare)) problems.push("expression( is not allowed");
  }
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const file = process.argv[2];
  if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    console.log(`css-lint: usage: css-lint.sh <file.css> (file not found: '${file ?? ""}')`);
    process.exit(1);
  }
  const problems = cssLint(fs.readFileSync(file, "utf8"));
  if (problems.length) {
    console.log(`css-lint: ${problems.join("; ").replace(/\s+/g, " ")}`);
    process.exit(1);
  }
}
