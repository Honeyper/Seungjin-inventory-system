import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const adminHtml = fs.readFileSync(new URL("../frontend/admin.html", import.meta.url), "utf8");
const fpCss = fs.readFileSync(new URL("../frontend/floor-plan.css", import.meta.url), "utf8");
const fpJs = fs.readFileSync(new URL("../frontend/floor-plan.js", import.meta.url), "utf8");

test("작업관리 메뉴에 현장 도면 페이지와 화이트 무드 #105/#125 도면 스튜디오가 연결된다", () => {
  assert.match(fpCss, /Lucian UX\/UI Prompt #105 & #125 · MIT License/);
  assert.match(fpJs, /Lucian UX\/UI Prompt #105 & #125 · MIT License/);
  assert.match(adminHtml, /floor-plan\.css\?v=/);
  assert.match(adminHtml, /floor-plan\.js\?v=/);
  assert.match(adminHtml, /href="#floor-plan" data-view-link="floor-plan">현장 도면<\/a>/);
  assert.match(adminHtml, /id="floorPlanView" data-view="floor-plan" hidden/);
  assert.match(adminHtml, /id="floorPlanStudioRoot"/);
});

test("현장 도면은 450x450mm 격자 계산, 기계·구조 애셋, 스마트 스냅 정렬을 제공한다", () => {
  const sandbox = { window: null };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(fpJs, sandbox);

  const api = sandbox.SeungjinFloorPlan;
  assert.ok(api);
  assert.equal(api.GRID_MM, 450);

  // 32 x 22 cells at 450mm = 14,400 x 9,900 mm = 142.6 m²
  const metrics = api.computeFloorMetrics(32, 22);
  assert.equal(metrics.widthMm, 14400);
  assert.equal(metrics.heightMm, 9900);
  assert.equal(metrics.areaSqm, 142.6);

  // Core factory asset catalog includes printers, dryers, partitions, offices
  const names = api.ASSET_CATALOG.map((a) => a.name);
  for (const required of ["실크 인쇄기", "박 인쇄기", "UV 건조기", "열풍 건조기", "가벽", "사무실", "보관 구역 / 랙", "출고 대기 구역"]) {
    assert.ok(names.includes(required), `Missing asset: ${required}`);
  }

  // Smart alignment snap aligns to neighbor left edge & floor center
  const snapped = api.findSmartSnap(
    { x: 5900, y: 4480, w: 1350, h: 900 },
    [{ x: 5850, y: 900, w: 1350, h: 900 }],
    14400,
    9900,
    180
  );
  assert.equal(snapped.x, 5850);
  assert.equal(snapped.snapX, 5850);
  assert.equal(snapped.snapY, 4950);
});
