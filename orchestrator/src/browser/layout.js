// Runs inside the page via page.evaluate(source). Plain JS: no TS, no bundler transforms.
// Returns { checked, failures[] } for element visibility and (on index.html) story reading order & overlap.
(() => {
  const failures = [];
  function selector(el) {
    const parts = [];
    let e = el;
    while (e && e !== document.body && parts.length < 5) {
      let s = e.tagName.toLowerCase();
      if (e.id) s += `#${e.id}`;
      else if (e.hasAttribute("data-hn-story")) s += `[data-hn-story="${e.getAttribute("data-hn-story")}"]`;
      else if (e.hasAttribute("data-hn-comment")) s += `[data-hn-comment="${e.getAttribute("data-hn-comment")}"]`;
      else if (e.hasAttribute("data-hn")) s += `[data-hn="${e.getAttribute("data-hn")}"]`;
      else if (e.classList.length) s += "." + Array.from(e.classList).slice(0, 2).join(".");
      parts.unshift(s);
      e = e.parentElement;
    }
    return parts.join(" > ");
  }

  const targets = Array.from(
    document.querySelectorAll('[data-hn-story], [data-hn="title"], [data-hn="about"], [data-hn-comment]'),
  );
  for (const el of targets) {
    const cs = getComputedStyle(el);
    let hiddenReason = null;
    if (cs.visibility === "hidden" || cs.visibility === "collapse") {
      hiddenReason = `visibility=${cs.visibility}`;
    } else {
      let opacity = 1;
      for (let e = el; e; e = e.parentElement) {
        const s = e === el ? cs : getComputedStyle(e);
        if (s.display === "none") {
          hiddenReason = e === el ? "display=none" : `ancestor ${e.tagName.toLowerCase()} display=none`;
          break;
        }
        const op = parseFloat(s.opacity || "1");
        if (Number.isFinite(op)) opacity *= op;
      }
      if (!hiddenReason && opacity <= 0.1) {
        hiddenReason = `effective opacity ${opacity.toFixed(2)} <= 0.1`;
      }
    }
    const rect = el.getBoundingClientRect();
    if (!hiddenReason && (rect.width < 2 || rect.height < 2)) {
      hiddenReason = `bounding box ${Math.round(rect.width)}x${Math.round(rect.height)} < 2x2`;
    }
    if (hiddenReason) {
      failures.push(`invisible required element ${selector(el)}: ${hiddenReason}`);
    }
  }

  const isIndex = /(?:^|\/)(?:index\.html)?$/.test(location.pathname);
  if (isIndex) {
    const stories = Array.from(document.querySelectorAll("[data-hn-story]"));
    const rects = stories.map((el) => ({
      id: el.getAttribute("data-hn-story") || "?",
      rect: el.getBoundingClientRect(),
    }));
    for (let i = 0; i + 1 < rects.length; i++) {
      const a = rects[i];
      const b = rects[i + 1];
      if (b.rect.top < a.rect.top - 6) {
        failures.push(
          `story reading order violated between #${i + 1} (id=${a.id}, top=${Math.round(a.rect.top)}) and #${i + 2} (id=${b.id}, top=${Math.round(b.rect.top)})`,
        );
      } else if (Math.abs(b.rect.top - a.rect.top) <= 6 && b.rect.left < a.rect.left - 4) {
        failures.push(
          `story row order violated between #${i + 1} (id=${a.id}, left=${Math.round(a.rect.left)}) and #${i + 2} (id=${b.id}, left=${Math.round(b.rect.left)})`,
        );
      }
    }
    for (let i = 0; i < rects.length; i++) {
      const a = rects[i].rect;
      const areaA = Math.max(0, a.width) * Math.max(0, a.height);
      if (areaA <= 0) continue;
      for (let j = i + 1; j < rects.length; j++) {
        const b = rects[j].rect;
        const areaB = Math.max(0, b.width) * Math.max(0, b.height);
        if (areaB <= 0) continue;
        const ow = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
        const oh = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
        const overlap = ow * oh;
        const minArea = Math.min(areaA, areaB);
        if (overlap > 0 && overlap / minArea > 0.25) {
          const pct = Math.round((overlap / minArea) * 100);
          failures.push(
            `story overlap ${pct}% > 25% between #${i + 1} (id=${rects[i].id}) and #${j + 1} (id=${rects[j].id})`,
          );
        }
      }
    }
  }

  return { checked: targets.length, failures };
})()
