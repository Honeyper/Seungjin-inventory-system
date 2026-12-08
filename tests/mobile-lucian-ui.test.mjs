import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync(new URL("../frontend/mobile/index.html", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../frontend/mobile/mobile-lucian.css", import.meta.url), "utf8");
const js = fs.readFileSync(new URL("../frontend/mobile/mobile-lucian.js", import.meta.url), "utf8");

test("모바일 Lucian UX/UI 리디자인 레이어가 올바르게 연결되고 제품 사진 크기를 보존한다", () => {
  assert.match(html, /<body class="lucian-mobile">/);
  assert.match(html, /mobile-lucian\.css\?v=20261208-lucian-(?:dev|prd)-/);
  assert.match(html, /mobile-lucian\.js\?v=20261208-lucian-(?:dev|prd)-/);
  assert.match(html, /pretendardvariable-dynamic-subset\.min\.css/);

  // Product photo stays crisp & readable (>=60px), never shrunk to tiny 48px
  assert.match(
    css,
    /body\.lucian-mobile #mobileApp #shippingScreen \.shipping-product-visual[\s\S]*?width:\s*64px;\s*height:\s*64px;/
  );
  assert.match(
    css,
    /body\.lucian-mobile #mobileApp #shippingScreen \.shipping-product-visual\.has-photo img[\s\S]*?width:\s*100%;\s*height:\s*100%;\s*object-fit:\s*cover;/
  );

  // High-specificity compact overrides for shipping controls, cards, and bottom nav
  assert.match(css, /body\.lucian-mobile #mobileApp #shippingScreen \.shipping-primary-action[\s\S]*?min-height:\s*36px;/);
  assert.match(css, /body\.lucian-mobile #mobileApp #shippingScreen \.shipping-product-details summary[\s\S]*?min-height:\s*28px;/);
  assert.match(css, /body\.lucian-mobile #mobileApp \.bottom-nav[\s\S]*?min-height:\s*calc\(56px \+ env\(safe-area-inset-bottom\)\);/);

  // No side accent stripes on list cards, remaining boxes, or modal product banners
  assert.match(css, /\.shipping-product-card::before[\s\S]*?display:\s*none;\s*content:\s*none;/);
  assert.match(css, /\.inventory-remaining-box\.is-scanned[\s\S]*?box-shadow:\s*inset 0 0 0 1\.5px var\(--ux-accent\);/);
  assert.match(css, /\.action-dialog-product,[\s\S]*?border-left:\s*0;/);

  // Lucian micro-interaction modules & reduced motion guard
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /\.u013-stretch/);
  assert.match(css, /\.u018-shake/);
  assert.match(css, /\.u062-shake/);
  assert.match(css, /\.lucian-nav-pill/);
  assert.match(css, /\.lucian-sheet-grabber/);
  assert.match(css, /\.lucian-ptr-indicator/);

  assert.match(js, /function setupSlidingBottomNav/);
  assert.match(js, /function setupStretchToggle/);
  assert.match(js, /function setupOdometerStats/);
  assert.match(js, /function setupListPanelEnhancements/);
  assert.match(js, /function setupSpringBottomSheets/);
  assert.match(js, /function setupOdometerQuantityStepper/);
  assert.match(js, /function setupLoginCardFeedback/);
  assert.match(js, /function setupToastSwipe/);
});
