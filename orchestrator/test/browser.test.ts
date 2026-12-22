import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { chromium, type Browser } from "playwright";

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
