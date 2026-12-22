import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const html = fs.readFileSync(new URL("../frontend/mobile/index.html", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../frontend/mobile/mobile-lucian.css", import.meta.url), "utf8");
const js = fs.readFileSync(new URL("../frontend/mobile/mobile-lucian.js", import.meta.url), "utf8");

test("스캔 알림은 자신이 수정한 속성으로 알림 감시를 다시 실행하지 않는다", () => {
  let observer;
  let options;
  let shown = true;
  const pending = [];
  function changeAttribute(attribute) {
    if (options.attributes && (!options.attributeFilter || options.attributeFilter.includes(attribute))) pending.push(observer);
  }
  const toast = {
    textContent: "스캔 완료", classList: { contains: () => shown }, addEventListener() {},
    style: { setProperty() { changeAttribute("style"); }, set opacity(value) { changeAttribute("style"); } },
    dataset: { set lucianTone(value) { changeAttribute("data-lucian-tone"); } }
  };
  const source = js.match(/^  function setupToastSwipe\(\) \{[^]*?\n  \}/m)[0];
  vm.runInNewContext(source + "\nsetupToastSwipe();", {
    document: { getElementById: () => toast },
    MutationObserver: class {
      constructor(callback) { observer = callback; }
      observe(_target, settings) { options = settings; }
    }
  });
  assert.ok(options.childList);
  pending.push(observer);
  pending.shift()();
  assert.equal(pending.length, 0, "showing a QR result must stop after one observer callback");
  shown = false;
  changeAttribute("class");
  assert.equal(pending.length, 1);
  pending.shift()();
  assert.equal(pending.length, 0, "dismissing a QR result must not observe its own style reset");
});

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
  assert.match(css, /body\.lucian-mobile #mobileApp #shippingScreen \.shipping-primary-action[\s\S]*?min-height:\s*(?:36|44)px;/);
  assert.match(css, /body\.lucian-mobile #mobileApp #shippingScreen \.shipping-card-metrics[\s\S]*?background:\s*var\(--ux-surface-2\);/);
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
