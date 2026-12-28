import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const mobileJs = fs.readFileSync(new URL("../frontend/mobile/mobile.js", import.meta.url), "utf8");
const lucianCss = fs.readFileSync(new URL("../frontend/mobile/mobile-lucian.css", import.meta.url), "utf8");

test("scanner bottom sheet uses GPU transform drag with counter-translated bottom bar", () => {
  assert.match(lucianCss, /--scanner-expanded-height:/);
  assert.match(lucianCss, /--scanner-sheet-collapsed-y:\s*max\(0px,\s*calc\(var\(--scanner-expanded-height\)\s*-\s*var\(--scanner-panel-height\)\)\)/);
  assert.match(lucianCss, /scroll-margin-bottom:\s*var\(--scanner-sheet-collapsed-y\)/);
  assert.match(lucianCss, /transform:\s*translate3d\(0,\s*var\(--scanner-sheet-y,\s*var\(--scanner-sheet-collapsed-y\)\),\s*0\)/);
  assert.match(lucianCss, /transform:\s*translate3d\(0,\s*calc\(-1 \* var\(--scanner-sheet-y,\s*var\(--scanner-sheet-collapsed-y\)\)\),\s*0\)/);
  assert.match(lucianCss, /\.scanner-sheet-handle\s*\{[\s\S]*?width:\s*100%;[\s\S]*?touch-action:\s*none;/);
  assert.match(lucianCss, /\.scanner-list-header\s*\{[\s\S]*?touch-action:\s*none;/);
});

test("scanner bottom sheet drag binds handle and header with rAF, velocity flick, and tap guard", () => {
  assert.match(mobileJs, /function measureScannerSheetCollapsedOffset\(/);
  assert.match(mobileJs, /function getCurrentScannerSheetOffset\(/);
  assert.match(mobileJs, /const header = panel\.querySelector\("\.scanner-list-header"\)/);
  assert.match(mobileJs, /window\.addEventListener\("pointermove", onPointerMove, \{ passive: false \}\)/);
  assert.match(mobileJs, /window\.requestAnimationFrame\(commitOffsetFrame\)/);
  assert.match(mobileJs, /panel\.style\.setProperty\("--scanner-sheet-y"/);
  assert.match(mobileJs, /suppressHandleClickUntil/);
  assert.match(mobileJs, /setAttribute\("aria-expanded"/);
});
