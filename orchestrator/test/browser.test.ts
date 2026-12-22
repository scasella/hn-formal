import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { chromium, type Browser } from "playwright";
import { fileURLToPath } from "node:url";
import { FONTS, fontFace } from "../src/fonts.js";
import { serveStatic } from "../src/server.js";
import { settleFonts } from "../src/tier2.js";

const LAYOUT_JS = fs.readFileSync(new URL("../src/browser/layout.js", import.meta.url), "utf8");

let browser: Browser;
before(async () => {
  browser = await chromium.launch();
});
after(async () => {
  await browser.close();
});

/** Failures layout.js reports for a page body and stylesheet at a phone width. */
async function layout(body: string, css: string, width = 375): Promise<string[]> {
  const page = await browser.newPage({ viewport: { width, height: 800 } });
  await page.setContent(`<!DOCTYPE html><style>body{margin:0;font:16px sans-serif}${css}</style>${body}`);
  const r = (await page.evaluate(LAYOUT_JS)) as { failures: string[] };
  await page.close();
  return r.failures;
}

const row = `<table><tr data-hn-story="1"><td><a data-hn="title" href="#">A story title of ordinary length</a></td>
  <td data-hn="score">120 points</td><td><a data-hn="comments" href="#">88&nbsp;comments</a></td></tr></table>`;

test("layout: a table that fits passes; one hidden in a sideways scroller fails", async () => {
  assert.deepEqual(await layout(`<main>${row}</main>`, ""), []);
  const wide = "main{overflow-x:auto} td{min-width:12rem}";
  const f = await layout(`<main>${row}</main>`, wide);
  assert.ok(f.some((m) => m.includes('data-hn="comments"') && m.includes("out of reach")), f.join("\n"));
  assert.deepEqual(await layout(`<main>${row}</main>`, wide, 1280), []);
});

test("layout: text cut by overflow hidden, an ellipsis or a line clamp fails", async () => {
  const long = `<p data-hn="title">${"A long story title that needs several lines ".repeat(4)}</p>`;
  assert.deepEqual(await layout(long, ""), []);
  assert.equal((await layout(long, "p{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}")).length, 1);
  assert.equal((await layout(long, "p{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:1;overflow:hidden}")).length, 1);
  // Rounded corners need overflow: hidden and tight leading; neither cuts anything.
  assert.deepEqual(await layout(long, "p{overflow:hidden;border-radius:8px;line-height:1;margin:0}"), []);
});

test("layout: code blocks may scroll sideways, and an invisible field fails", async () => {
  const code = `<div data-hn="text"><p>See</p><pre><code>${"x".repeat(200)}</code></pre></div>`;
  assert.deepEqual(await layout(code, "pre{overflow-x:auto}"), []);
  assert.ok((await layout(row, '[data-hn="score"]{display:none}')).some((m) => m.includes("invisible required element")));
});

test("fonts: every listed face loads and draws its own glyphs; a missing one is reported", async (t) => {
  const srv = await serveStatic(fileURLToPath(new URL("../../site", import.meta.url)));
  t.after(() => srv.close());
  const page = await browser.newPage();
  await page.goto(srv.pageUrl("style.css")); // any page of this origin
  const lines = FONTS.map((f, i) => `<p><span id="f${i}" style='font: ${f.style ?? "normal"} ${f.weight.split(" ").at(-1)} 40px "${f.family}", monospace'>Hamburgefonstiv 0123</span></p>`);
  const show = (css: string) => page.setContent(`<style>${css}</style>${lines.join("")}`);
  const widths = () => page.evaluate((n) => Array.from({ length: n }, (_, i) => document.getElementById(`f${i}`)!.getBoundingClientRect().width), FONTS.length);
  await show("");
  const fallback = await widths();
  await show(FONTS.map(fontFace).join("\n"));
  assert.deepEqual(await settleFonts(page), []);
  const loaded = await widths();
  FONTS.forEach((f, i) => assert.notEqual(loaded[i], fallback[i], `${f.file} fell back`));
  await show(fontFace({ ...FONTS[0]!, file: "nope.woff2" }));
  assert.equal((await settleFonts(page)).length, 1);
  await page.close();
});
