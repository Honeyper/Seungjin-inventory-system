import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const adminHtml = fs.readFileSync(new URL("../frontend/admin.html", import.meta.url), "utf8");
const viewerHtml = fs.readFileSync(new URL("../frontend/movement-plan-viewer.html", import.meta.url), "utf8");
const mobileHtml = fs.readFileSync(new URL("../frontend/mobile/index.html", import.meta.url), "utf8");
const u075Css = fs.readFileSync(new URL("../frontend/activity-tray-u075.css", import.meta.url), "utf8");
const u075Js = fs.readFileSync(new URL("../frontend/activity-tray-u075.js", import.meta.url), "utf8");

test("PC·뷰어·모바일이 화이트 무드 Lucian #075 업로드/로딩 트레이를 연결한다", () => {
  assert.match(u075Css, /Lucian UX\/UI Prompt #075 · MIT License/);
  assert.match(u075Js, /Lucian UX\/UI Prompt #075 · MIT License/);
  assert.match(u075Css, /color-scheme:\s*light/);
  assert.match(u075Css, /:root\[data-theme="dark"\] \.u075/);
  assert.match(u075Css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(u075Css, /\.u075 \.u075-ring/);
  assert.match(u075Css, /\.u075 \.u075-bar/);
  assert.match(u075Css, /\.u075 \.u075-retry/);

  assert.match(adminHtml, /activity-tray-u075\.css\?v=/);
  assert.match(adminHtml, /activity-tray-u075\.js\?v=/);
  assert.ok(adminHtml.indexOf("supabase-gateway.js") < adminHtml.indexOf("activity-tray-u075.js"));

  assert.match(viewerHtml, /activity-tray-u075\.css\?v=/);
  assert.match(viewerHtml, /activity-tray-u075\.js\?v=/);

  assert.match(mobileHtml, /\.\.\/activity-tray-u075\.css\?v=/);
  assert.match(mobileHtml, /\.\.\/activity-tray-u075\.js\?v=/);
});

test("SeungjinActivityU075가 업로드·로딩 라벨을 분류하고 백그라운드 폴링은 제외한다", () => {
  const sandbox = {
    window: null,
    matchMedia: () => ({ matches: true })
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(u075Js, sandbox);

  const api = sandbox.SeungjinActivityU075;
  assert.ok(api);

  // Silent background polls & routine small list reads return null (no spammy popups)
  assert.equal(api.describeAction("getInventoryVersion", {}), null);
  assert.equal(api.describeAction("getServerUsage", {}), null);
  assert.equal(api.describeAction("getTodayInbounds", {}), null);
  assert.equal(api.describeAction("getProducts", {}), null);
  assert.equal(api.describeAction("getPurchaseOrders", {}), null);
  assert.equal(api.describeAction("listFloorPlans", {}), null);
  assert.equal(api.describeAction("getProductionPlanStaff", {}), null);

  // Incremental delta or narrow scoped reads stay silent even for heavy endpoints
  assert.equal(api.describeAction("getInventoryDashboard", { allowInventoryDelta: true, deltaSinceVersion: 12 }), null);
  assert.equal(api.describeAction("getMobileInventory", { scope: "lots", managementIds: ["IN-1"] }), null);
  assert.equal(api.describeAction("getMobileInventory", { scope: "overview", productId: "P-1" }), null);

  // File upload shows immediately with filename & extension badge
  const up = api.describeAction("uploadInboundInvoice", { invoiceFile: { name: "거래명세서.png" } });
  assert.equal(up.label, "거래명세서.png");
  assert.equal(up.badge, "PNG");
  assert.equal(up.kind, "upload");
  assert.equal(up.immediate, true);

  // Multi-file upload summarizes count
  const multi = api.describeAction("uploadProductImage", {
    imageFiles: [{ name: "a.jpg" }, { name: "b.jpg" }, { name: "c.jpg" }]
  });
  assert.equal(multi.label, "a.jpg 외 2개");
  assert.equal(multi.badge, "JPG");

  // Full heavy dataset read uses long delayed reveal (1000ms) so fast reads never flash
  const load = api.describeAction("getInventoryDashboard", {});
  assert.equal(load.label, "재고 현황 불러오기");
  assert.equal(load.kind, "load");
  assert.equal(load.immediate, false);
  assert.equal(load.delayMs, 1000);

  // Saves only surface when genuinely slow (2500ms)
  const save = api.describeAction("createInbound", {});
  assert.equal(save.kind, "save");
  assert.equal(save.immediate, false);
  assert.equal(save.delayMs, 2500);
});
