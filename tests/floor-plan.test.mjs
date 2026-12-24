import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {
  deleteFloorPlan,
  listFloorPlans,
  normalizeFloorPlanLayout,
  readFloorPlan,
  saveFloorPlan
} from "../supabase/functions/seungjin-dev-gateway/floor-plan.js";

const adminHtml = fs.readFileSync(new URL("../frontend/admin.html", import.meta.url), "utf8");
const fpCss = fs.readFileSync(new URL("../frontend/floor-plan.css", import.meta.url), "utf8");
const fpJs = fs.readFileSync(new URL("../frontend/floor-plan.js", import.meta.url), "utf8");
const gatewayClientJs = fs.readFileSync(new URL("../frontend/supabase-gateway.js", import.meta.url), "utf8");
const gatewayEdgeTs = fs.readFileSync(new URL("../supabase/functions/seungjin-dev-gateway/index.ts", import.meta.url), "utf8");

test("작업관리 메뉴에 현장 도면 페이지와 화이트 무드 #105/#125 도면 스튜디오가 연결된다", () => {
  assert.match(fpCss, /Lucian UX\/UI Prompt #105 & #125 · MIT License/);
  assert.match(fpJs, /Lucian UX\/UI Prompt #105 & #125 · MIT License/);
  assert.match(adminHtml, /floor-plan\.css\?v=/);
  assert.match(adminHtml, /floor-plan\.js\?v=/);
  assert.match(adminHtml, /href="#floor-plan" data-view-link="floor-plan">현장 도면<\/a>/);
  assert.match(adminHtml, /id="floorPlanView" data-view="floor-plan" hidden/);
  assert.match(adminHtml, /id="floorPlanStudioRoot"/);
});

test("현장 도면은 455x455mm 격자 계산, 기계·구조 애셋, 스마트 스냅 정렬을 제공한다", () => {
  const sandbox = { window: null };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(fpJs, sandbox);

  const api = sandbox.SeungjinFloorPlan;
  assert.ok(api);
  assert.equal(api.GRID_MM, 455);

  // 32 x 22 cells at 455mm = 14,560 x 10,010 mm = 145.7 m²
  const metrics = api.computeFloorMetrics(32, 22);
  assert.equal(metrics.widthMm, 14560);
  assert.equal(metrics.heightMm, 10010);
  assert.equal(metrics.areaSqm, 145.7);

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

test("저장 시 455mm 격자 끝과 기존 애셋의 mm 좌표 및 치수를 보존한다", () => {
  const layout = { cols: 65, rows: 22, items: [
    { id: "edge", type: "pillar", name: "기둥", x: 29120, y: 9555, w: 455, h: 455 },
    { id: "old", type: "office", name: "사무실", x: 450, y: 900, w: 4500, h: 3600 }
  ] };
  const saved = normalizeFloorPlanLayout(layout);
  for (const [index, item] of layout.items.entries()) {
    for (const key of ["x", "y", "w", "h"]) assert.equal(saved.items[index][key], item[key]);
  }
  const beyond = { ...layout.items[0], x: 30000, y: 11000 };
  const [clamped] = normalizeFloorPlanLayout({ ...layout, items: [beyond] }).items;
  assert.equal(clamped.x, 29120);
  assert.equal(clamped.y, 9555);
});

test("3D 모드에서 실크/박/자동 인쇄기와 UV·열풍 건조기·랙·사무실이 다중 파츠 입체 형상으로 렌더링된다", () => {
  const sandbox = { window: null };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(fpJs, sandbox);

  const api = sandbox.SeungjinFloorPlan;
  assert.equal(typeof api.build3dModelParts, "function");

  // 실크 인쇄기: 하부 본체 + 베드 + 기둥 + 스크린 암 + 조작 패널
  const silkParts = api.build3dModelParts({ type: "silk_printer", color: "#2563eb" }, 96, 64, 48);
  assert.ok(Array.isArray(silkParts) && silkParts.length >= 5, "silk_printer should render composite silhouette parts");

  // 박 인쇄기: 하부 캐비닛 + 프레스 본체 + 상부 헤드 + 금박 스풀(foil)
  const foilParts = api.build3dModelParts({ type: "foil_printer", color: "#1d4ed8" }, 96, 64, 52);
  assert.ok(foilParts.length >= 5, "foil_printer should render composite silhouette parts");
  assert.match(foilParts.join(""), /data-tone="foil"/);

  // 자동 인쇄기: 롱 바디 + 컨베이어 벨트 + 멀티 헤드 + 상태등(lamp)
  const autoParts = api.build3dModelParts({ type: "auto_printer", color: "#0284c7" }, 160, 64, 56);
  assert.ok(autoParts.length >= 7, "auto_printer should render multi-station silhouette parts");
  assert.match(autoParts.join(""), /data-tone="belt"/);
  assert.match(autoParts.join(""), /data-tone="lamp"/);

  // UV 건조기: 다리 + 긴 컨베이어 벨트 + UV 발광구(uv-glow) + 중앙 후드 + 배기구
  const uvParts = api.build3dModelParts({ type: "uv_dryer", color: "#7c3aed" }, 160, 56, 44);
  assert.ok(uvParts.length >= 7, "uv_dryer should render tunnel hood and belt parts");
  assert.match(uvParts.join(""), /data-tone="uv-glow"/);
  assert.match(uvParts.join(""), /data-tone="belt"/);

  // 90도 회전(세로형) 시 벨트 방향이 belt-v 로 전환된다
  const uvVerticalParts = api.build3dModelParts({ type: "uv_dryer", color: "#7c3aed" }, 56, 160, 44);
  assert.match(uvVerticalParts.join(""), /data-tone="belt-v"/);
  assert.match(uvVerticalParts.join(""), /data-tone="uv-glow"/);

  // 열풍 건조기, 보관 랙, 사무실(개방형 벽체)
  const hotParts = api.build3dModelParts({ type: "hot_dryer", color: "#ea580c" }, 130, 56, 52);
  assert.ok(hotParts.length >= 5);
  assert.match(hotParts.join(""), /data-tone="steel"/);

  const rackParts = api.build3dModelParts({ type: "storage_rack", color: "#059669" }, 128, 48, 60);
  assert.ok(rackParts.length >= 8);
  assert.match(rackParts.join(""), /data-tone="box"/);

  const officeParts = api.build3dModelParts({ type: "office", color: "#0f766e" }, 192, 160, 72);
  assert.ok(officeParts.length >= 4);

  const entranceParts = api.build3dModelParts({ type: "entrance", shape: "entry", color: "#2563eb" }, 72, 18, 66);
  assert.equal(entranceParts.length, 4);
  assert.match(entranceParts.join(""), /data-tone="floor-zone"/);
});

test("현장 도면은 2공장·간단 문구와 localStorage 저장을 제거하고 서버 저장 API에 연결된다", async () => {
  assert.doesNotMatch(fpJs, /2공장/);
  assert.doesNotMatch(fpJs, /간단/);
  assert.doesNotMatch(fpJs, /localStorage/);
  assert.match(fpJs, /data-fp-mode="3d"[^>]*>3D<\/button>/);
  assert.match(fpJs, /requestRead\("getFloorPlan"/);
  assert.match(fpJs, /requestMutation\("saveFloorPlan"/);
  assert.match(gatewayClientJs, /"getFloorPlan"/);
  assert.match(gatewayClientJs, /"saveFloorPlan"/);
  assert.match(gatewayEdgeTs, /action === "getFloorPlan" \|\| action === "saveFloorPlan"/);

  // Server module round-trip + optimistic concurrency check
  const store = new Map();
  const fakeDb = async (path, options = {}) => {
    const method = (options.method || "GET").toUpperCase();
    if (method === "GET") {
      const m = /plan_key=eq\.([^&]+)/.exec(path);
      const row = store.get(decodeURIComponent(m[1]));
      return row ? [row] : [];
    }
    if (method === "POST") {
      const body = JSON.parse(options.body);
      if (store.has(body.plan_key)) return [];
      store.set(body.plan_key, body);
      return [{ revision: body.revision, updated_by: body.updated_by, updated_at: body.updated_at }];
    }
    if (method === "PATCH") {
      const mk = /plan_key=eq\.([^&]+)/.exec(path);
      const mr = /revision=eq\.([^&]+)/.exec(path);
      const key = decodeURIComponent(mk[1]);
      const baseRev = decodeURIComponent(mr[1]);
      const existing = store.get(key);
      if (!existing || existing.revision !== baseRev) return [];
      const body = JSON.parse(options.body);
      const next = { ...existing, ...body };
      store.set(key, next);
      return [{ revision: next.revision, updated_by: next.updated_by, updated_at: next.updated_at }];
    }
    return [];
  };

  // Empty read before first save
  const empty = await readFloorPlan(fakeDb, "main");
  assert.equal(empty.revision, null);
  assert.equal(empty.layout, null);

  // First save succeeds
  const rev1 = "11111111-1111-4111-8111-111111111111";
  const layout1 = normalizeFloorPlanLayout({
    cols: 32,
    rows: 22,
    items: [{ id: "fp-1", type: "silk_printer", name: "실크 1호기", x: 900, y: 900, w: 1350, h: 900, z: 1500, color: "#2563EB", shape: "machine", note: "" }]
  });
  const saved1 = await saveFloorPlan(fakeDb, { planKey: "main", baseRevision: null, revision: rev1, layout: layout1 }, "관리자");
  assert.equal(saved1.revision, rev1);
  assert.equal(saved1.updatedBy, "관리자");

  // Read back from server
  const loaded = await readFloorPlan(fakeDb, "main");
  assert.equal(loaded.revision, rev1);
  assert.equal(loaded.layout.items.length, 1);
  assert.equal(loaded.layout.items[0].name, "실크 1호기");

  // Stale baseRevision conflict returns null
  const rev2 = "22222222-2222-4222-8222-222222222222";
  const conflict = await saveFloorPlan(fakeDb, { planKey: "main", baseRevision: "99999999-9999-4999-8999-999999999999", revision: rev2, layout: layout1 }, "관리자");
  assert.equal(conflict, null);

  assert.equal(loaded.layout.items[0].locked, false);
  assert.equal(loaded.layout.items[0].angle, 0);
  layout1.items[0].angle = 315;
  layout1.items[0].locked = true;
  // Valid update with matching baseRevision succeeds
  const saved2 = await saveFloorPlan(fakeDb, { planKey: "main", baseRevision: rev1, revision: rev2, layout: layout1 }, "강경모");
  assert.equal(saved2.revision, rev2);
  assert.equal((await readFloorPlan(fakeDb, "main")).layout.items[0].locked, true);
  assert.equal((await readFloorPlan(fakeDb, "main")).layout.items[0].angle, 315);
  assert.equal(saved2.updatedBy, "강경모");
});

test("현장 도면은 양방향 회전 시 실제 치수와 중심을 유지하고 서버와 같은 경계를 적용한다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const { rotated, footprint } = sandbox.SeungjinFloorPlan;
  const item = { id: "fp-machine", type: "printer", name: "설비", x: 1000, y: 1000, w: 1350, h: 900 };
  const turn = rotated(item, -90, 3600, 3600);
  assert.equal(turn.angle, 270);
  assert.equal(turn.w, 1350);
  assert.equal(turn.h, 900);
  assert.equal(turn.x, 1225);
  assert.equal(turn.y, 775);
  assert.equal(footprint(turn).w, 900);
  assert.equal(footprint(turn).h, 1350);
  assert.equal(rotated(turn, 360, 3600, 3600).x, item.x);
  for (const angle of [0, 30, 45, 90, 135, 180, 270, 315, 359]) {
    const edge = rotated({ ...item, x: 2250, y: 2700 }, angle, 3600, 3600);
    const box = footprint(edge);
    assert.ok(edge.x + box.w <= 3600 && edge.y + box.h <= 3600);
    const saved = normalizeFloorPlanLayout({ cols: 8, rows: 8, items: [edge] }).items[0];
    for (const key of ["angle", "x", "y", "w", "h"]) assert.equal(saved[key], edge[key]);
  }
  const large = { ...item, w: 3500, h: 3500 };
  assert.equal(rotated(large, 45, 3600, 3600), null);
  assert.throws(() => normalizeFloorPlanLayout({ cols: 8, rows: 8, items: [{ ...large, angle: 45 }] }), /초과/);
});

test("문은 방의 네 벽과 회전한 가벽에 독립 배치되고 3D 개구부는 문 위치에만 생긴다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const { ASSET_CATALOG, snapDoor, doorOpenings, build3dModelParts } = sandbox.SeungjinFloorPlan;
  const door = { ...ASSET_CATALOG.find((a) => a.type === "swing_door"), id: "door", angle: 0 };
  const room = { shape: "room", type: "office", x: 900, y: 900, w: 4500, h: 3600, angle: 0 };
  const parts = (doors) => build3dModelParts(room, 180, 144, 64, doors);
  assert.equal(parts([]).length, 5);
  assert.match(parts([]).at(1), /width:180px/);
  const doors = [];
  for (const [cx, cy, angle, side] of [[1800,4500,0,"bottom"],[1800,900,180,"top"],[900,1800,90,"left"],[5400,1800,270,"right"]]) {
    const position = snapDoor(door, [room], cx, cy, 9000, 9000);
    assert.equal(position.angle, angle);
    const stored = normalizeFloorPlanLayout({ cols: 20, rows: 20, items: [{ ...door, ...position }] }).items[0];
    assert.equal(stored.type, "swing_door");
    const [cut] = doorOpenings(room, [stored]);
    assert.equal(cut.side, side);
    assert.ok(Math.abs(cut.from - (angle % 180 ? 0.125 : 0.1)) < 1e-6);
    doors.push(stored);
  }
  assert.equal(parts(doors).length, 9);
  assert.equal(parts(doors.slice(1)).length, 8);
  assert.equal(snapDoor(door, [room], 3000, 2700, 9000, 9000), null);
  for (const angle of [0, 35, 90, 180]) {
    const wall = { shape: "wall", x: 1200, y: 900, w: 150, h: 3600, angle };
    const box = sandbox.SeungjinFloorPlan.footprint(wall);
    const position = snapDoor(door, [wall], wall.x + box.w / 2, wall.y + box.h / 2, 9000, 9000);
    assert.equal(doorOpenings(wall, [{ ...door, ...position }]).length, 1);
    assert.equal(build3dModelParts(wall, 6, 144, 62, [{ ...door, ...position }]).length, 2);
  }
});

test("기본 레이아웃 저장, 다중 레이아웃 슬롯(레이아웃 1/2/...) 목록·삭제, 가로 꽉 채움 인쇄 문서를 지원한다", async () => {
  const store = new Map();
  const fakeDb = async (path, options = {}) => {
    const method = (options.method || "GET").toUpperCase();
    if (method === "GET") {
      const m = /plan_key=eq\.([^&]+)/.exec(path);
      if (!m) return [...store.values()];
      const row = store.get(decodeURIComponent(m[1]));
      return row ? [row] : [];
    }
    if (method === "POST") {
      const body = JSON.parse(options.body);
      const merge = String(options.headers?.Prefer || "").includes("merge-duplicates");
      if (!merge && store.has(body.plan_key)) return [];
      store.set(body.plan_key, body);
      return [{ revision: body.revision, updated_by: body.updated_by, updated_at: body.updated_at }];
    }
    if (method === "DELETE") {
      const m = /plan_key=eq\.([^&]+)/.exec(path);
      if (m) store.delete(decodeURIComponent(m[1]));
      return [];
    }
    return [];
  };

  const baseLayout = {
    cols: 32,
    rows: 22,
    items: [{ id: "fp-office", type: "office", name: "사무실", x: 0, y: 0, w: 4500, h: 3600, z: 2600, color: "#475569", shape: "room", note: "" }]
  };
  await saveFloorPlan(fakeDb, { planKey: "layout-2", name: "레이아웃 2", overwrite: true, revision: "22222222-2222-4222-8222-222222222222", layout: baseLayout }, "관리자");
  await saveFloorPlan(fakeDb, { planKey: "base", name: "기본 레이아웃", overwrite: true, revision: "11111111-1111-4111-8111-111111111111", layout: baseLayout }, "관리자");
  await saveFloorPlan(fakeDb, { planKey: "layout-1", name: "레이아웃 1", overwrite: true, revision: "33333333-3333-4333-8333-333333333333", layout: baseLayout }, "강경모");

  // List sorts base first, then layout-1, layout-2
  const listed = await listFloorPlans(fakeDb);
  assert.deepEqual(listed.plans.map((p) => p.planKey), ["base", "layout-1", "layout-2"]);
  assert.equal(listed.plans[0].isBase, true);
  assert.equal(listed.plans[0].name, "기본 레이아웃");
  assert.equal(listed.plans[1].name, "레이아웃 1");

  // Delete removes only the targeted slot
  await deleteFloorPlan(fakeDb, "layout-2");
  const afterDelete = await listFloorPlans(fakeDb);
  assert.deepEqual(afterDelete.plans.map((p) => p.planKey), ["base", "layout-1"]);

  // Frontend slot helpers & forced landscape full-page print HTML
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const api = sandbox.SeungjinFloorPlan;
  assert.deepEqual({ ...api.nextLayoutSlot(afterDelete.plans) }, { planKey: "layout-2", name: "레이아웃 2" });

  const printHtml = api.buildPrintDocumentHtml(api.createStarterLayout(), { planName: "레이아웃 1" });
  assert.match(printHtml, /@page\s*\{\s*size:\s*A4 landscape;/);
  assert.match(printHtml, /preserveAspectRatio="xMidYMid meet"/);
  assert.match(printHtml, /레이아웃 1/);
  assert.match(printHtml, /실크 1호기/);
  assert.match(printHtml, /14,560 mm \(32칸\)/);

  assert.match(printHtml, /격자 1칸 455×455mm/);
  const widePrint = api.buildPrintDocumentHtml({cols:65, rows:22, items:[]});
  assert.match(widePrint, /29.575m × 10.01m/);

  // Auto-fit zoom scales down automatically so wide floors (e.g. 65x22) fit inside viewport
  const fitWide = api.computeFitZoom(65, 22, 920, 580, "2d");
  assert.ok(fitWide > 0.25 && fitWide < 0.7, `expected 65x22 fit zoom < 0.7, got ${fitWide}`);
  assert.ok(65 * 20 * fitWide <= 920 - 110);
  const fitStandard = api.computeFitZoom(32, 22, 920, 580, "2d");
  assert.ok(fitStandard >= 1 && fitStandard <= 1.15, `expected 32x22 fit zoom near 1, got ${fitStandard}`);
  const fit3d = api.computeFitZoom(65, 22, 920, 580, "3d");
  assert.ok(fit3d >= 0.25 && fit3d <= 0.85, `expected 65x22 3D fit zoom, got ${fit3d}`);

  // Marquee box multi-selection hits all intersecting items regardless of drag direction
  const starter = api.createStarterLayout();
  const hitsForward = api.findItemsInSelectionBox(starter.items, { x1: 5600, y1: 700, x2: 10500, y2: 3800 });
  assert.deepEqual([...hitsForward], ["fp-1-3", "fp-1-4", "fp-1-5", "fp-1-6"]);
  const hitsReverse = api.findItemsInSelectionBox(starter.items, { x1: 10500, y1: 3800, x2: 5600, y2: 700 });
  assert.deepEqual([...hitsReverse], ["fp-1-3", "fp-1-4", "fp-1-5", "fp-1-6"]);
});

test("소형·얇은·세로·초소형 애셋에서 글자가 뭉개지지 않도록 라벨 모드를 자동 전환한다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const { computeItemLabelLayout, buildPrintDocumentHtml } = sandbox.SeungjinFloorPlan;

  // 1. Wide & thin strip (29,250x450mm -> 1300x20px): 1-line inline instead of crushed 2-line stack
  const wideThin = computeItemLabelLayout({ w: 29250, h: 450, angle: 0, shape: "zone" });
  assert.equal(wideThin.mode, "inline");
  assert.equal(wideThin.showDim, true);
  assert.ok(wideThin.nameSize >= 8.5 && wideThin.nameSize <= 11);

  // 2. Conveyor 2,700x450mm -> 120x20px: 1-line inline
  const conveyor = computeItemLabelLayout({ w: 2700, h: 450, angle: 0, shape: "machine" });
  assert.equal(conveyor.mode, "inline");
  assert.equal(conveyor.showDim, true);

  // 3. Rotated 90deg conveyor (2,700x450mm @ 90deg -> avail 20x120px): vertical single line
  const vertConveyor = computeItemLabelLayout({ w: 2700, h: 450, angle: 90, shape: "machine" });
  assert.equal(vertConveyor.mode, "vertical");
  assert.equal(vertConveyor.showDim, true);

  // 4. Compact machine 1,350x900mm (60x40px): stacked compact with slightly scaled font
  const silk = computeItemLabelLayout({ w: 1350, h: 900, angle: 0, shape: "machine" });
  assert.equal(silk.mode, "stacked");
  assert.equal(silk.compact, true);
  assert.ok(silk.nameSize <= 10 && silk.dimSize <= 8.5);

  // 5. Small square 900x900mm (40x40px): compact name-only with 2-line wrap allowed
  const smallSquare = computeItemLabelLayout({ w: 900, h: 900, angle: 0, shape: "machine" });
  assert.equal(smallSquare.mode, "compact");
  assert.equal(smallSquare.showDim, false);
  assert.equal(smallSquare.wrap, true);

  // 6. Entrance 1,800x450mm (80x20px): compact single-line name-only
  const entry = computeItemLabelLayout({ w: 1800, h: 450, angle: 0, shape: "entry" });
  assert.equal(entry.mode, "compact");
  assert.equal(entry.showDim, false);

  // 7. Micro 450x450mm pillar (20x20px) & ultra-thin 2,700x150mm (120x8px): floating pill on hover/select
  const pillar = computeItemLabelLayout({ w: 450, h: 450, angle: 0, shape: "pillar" });
  assert.equal(pillar.mode, "pill");
  const ultraThin = computeItemLabelLayout({ w: 2700, h: 150, angle: 0, shape: "zone" });
  assert.equal(ultraThin.mode, "pill");

  // 8. Print SVG renders inline <tspan> for thin wide zone instead of overlapping 2 rows
  const thinPrint = buildPrintDocumentHtml({
    cols: 65,
    rows: 22,
    items: [
      { id: "z1", type: "storage_rack", name: "보관 구역 A", x: 0, y: 9450, w: 29250, h: 450, z: 2200, color: "#0D9488", shape: "zone", note: "" }
    ]
  }, { planName: "레이아웃 1" });
  assert.match(thinPrint, /dominant-baseline="central"[^>]*>보관 구역 A<tspan[^>]*>29,250×450<\/tspan>/);
});

test("3D Alt+드래그 좌우 회전은 커서 이동 방향과 일치하게 앞면이 회전한다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const { apply3dOrbitDrag } = sandbox.SeungjinFloorPlan;

  // Dragging right (dx > 0) decreases rotateZ yaw so the front of the 3D floor moves right with the cursor
  const rightDrag = apply3dOrbitDrag({ yaw: -40, tilt: 54 }, 100, 0);
  assert.equal(rightDrag.yaw, -85);
  assert.equal(rightDrag.tilt, 54);

  // Dragging left (dx < 0) increases rotateZ yaw so the front moves left with the cursor
  const leftDrag = apply3dOrbitDrag({ yaw: -40, tilt: 54 }, -100, 0);
  assert.equal(leftDrag.yaw, 5);

  // Tilt stays clamped to [5, 85]
  assert.equal(apply3dOrbitDrag({ yaw: 0, tilt: 54 }, 0, -500).tilt, 85);
  assert.equal(apply3dOrbitDrag({ yaw: 0, tilt: 54 }, 0, 500).tilt, 5);
});

test("마우스 휠과 트랙패드 스크롤/핀치로 커서 중심 줌 인·아웃을 계산한다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const { computeWheelZoom, computeZoomPan } = sandbox.SeungjinFloorPlan;

  // Scroll up (deltaY < 0) zooms in, scroll down (deltaY > 0) zooms out symmetrically
  const zIn = computeWheelZoom(1, -100);
  assert.ok(zIn > 1.15 && zIn < 1.25, `expected ~1.20x on wheel up, got ${zIn}`);
  const zBack = computeWheelZoom(zIn, 100);
  assert.ok(Math.abs(zBack - 1) < 0.002, `expected symmetric return to 1.0, got ${zBack}`);

  // Trackpad pinch (ctrlKey) uses finer higher-sensitivity response
  const pinchIn = computeWheelZoom(1, -10, { ctrlKey: true });
  assert.ok(pinchIn > 1.05 && pinchIn < 1.15, `expected smooth pinch zoom in, got ${pinchIn}`);

  // Clamped to [0.25, 3]
  assert.equal(computeWheelZoom(2.9, -160, { ctrlKey: true }), 3);
  assert.equal(computeWheelZoom(0.26, 160, { ctrlKey: true }), 0.25);

  // Cursor-centered pan keeps the point under cursor pinned after 2x zoom
  const pan = computeZoomPan({ x: 0, y: 0 }, 1, 2, 100, -50);
  assert.deepEqual({ ...pan }, { x: -100, y: 50 });
  const panBack = computeZoomPan(pan, 2, 1, 200, -100);
  assert.deepEqual({ ...panBack }, { x: 0, y: 0 });
});

test("아이소메트릭 3D 스튜디오 렌더러가 사무실·랙·출고구역·인쇄기 기하와 정렬을 생성한다", () => {
  const fp3dJs = fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8");
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  vm.runInNewContext(fp3dJs, sandbox);
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;
  const { createStarterLayout, doorOpenings } = sandbox.SeungjinFloorPlan;

  const layout = createStarterLayout();
  layout.items.push(
    { id: "fp-foil", type: "foil_printer", name: "박 인쇄기 1", x: 11250, y: 3600, w: 1350, h: 900, z: 1600, color: "#D4A646", shape: "machine", note: "" },
    { id: "fp-flame", type: "flame_treater", name: "화염 처리기 1", x: 5400, y: 4500, w: 2700, h: 900, z: 1400, color: "#5C8A6E", shape: "machine", note: "" },
    { id: "fp-auto", type: "auto_printer", name: "자동 인쇄기 1", x: 450, y: 7650, w: 2250, h: 1350, z: 1800, color: "#1D4ED8", shape: "machine", note: "" },
    { id: "fp-pal-empty", type: "pallet", name: "파레트", x: 3150, y: 7650, w: 1350, h: 1350, z: 180, color: "#475569", shape: "zone", note: "" },
    { id: "fp-pal-stack", type: "stacked_pallet", name: "적재 파레트 (6층)", x: 4950, y: 7650, w: 1350, h: 1350, z: 1650, color: "#D97706", shape: "zone", note: "" },
    { id: "fp-long-rack", type: "storage_rack", name: "보관 구역 B", x: 6750, y: 8100, w: 7200, h: 900, z: 2200, color: "#0D9488", shape: "zone", note: "" }
  );
  const cam = createCamera(layout, 960, 600, { x: 0, y: 0, yaw: -40, tilt: 54 }, 0.85);
  assert.equal(cam.floorW, 14560);
  assert.equal(cam.floorH, 10010);
  const scene = buildSceneGeometry(layout, cam, doorOpenings);

  // Rich multi-part geometry + shadows + floor pads + pill labels
  assert.ok(scene.primitives.length > 250, `expected rich 3D geometry primitives, got ${scene.primitives.length}`);
  assert.ok(scene.shadows.length >= 14);
  assert.ok(scene.floorPads.length >= 2);
  assert.equal(scene.primitives.filter((p) => p.itemId === "fp-1-1" && (p.glass || p.window)).length, 0, "office walls should be solid without windows or glass");
  assert.equal(scene.primitives.filter((p) => p.itemId === "fp-1-1" && p.color === "#e3e1da").length, 4, "office should have 4 solid walls");
  assert.ok(scene.primitives.some((p) => p.tape), "taped cardboard boxes should exist");
  assert.ok(scene.primitives.some((p) => p.waffle), "dark molded plastic pallet waffle deck should exist");
  assert.ok(scene.primitives.some((p) => p.vent), "UV dryer ventilated doors should exist");
  assert.ok(scene.primitives.some((p) => p.warning), "UV dryer warning decal should exist");
  assert.ok(scene.primitives.some((p) => p.kind === "cylinder"), "cylindrical exhaust / gold foil roll should exist");
  assert.ok(scene.primitives.some((p) => p.kind === "tube" && p.corrugated), "corrugated exhaust ducts should exist");
  assert.ok(scene.primitives.some((p) => p.kind === "wheel" && p.spokes >= 4), "handwheel & rotary dial should exist");
  // ASSET_CATALOG includes new flame_treater & stacked_pallet
  const types = sandbox.SeungjinFloorPlan.ASSET_CATALOG.map((a) => a.type);
  assert.ok(types.includes("flame_treater"));
  assert.ok(types.includes("stacked_pallet"));
  // Primitives are strictly sorted back-to-front by sortKey
  for (let i = 1; i < scene.primitives.length; i++) {
    assert.ok(scene.primitives[i].sortKey >= scene.primitives[i - 1].sortKey - 1e-6);
  }
});

test("작업대 길이·폭을 늘리면 고정 치수의 박스와 지지대가 늘어난다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const { ASSET_CATALOG, buildWorkbenchParts, build3dModelParts, doorOpenings } = sandbox.SeungjinFloorPlan;
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;
  const spec = { ...ASSET_CATALOG.find((item) => item.type === "workbench"), id: "bench", x: 455, y: 455, angle: 0 };
  const sizes = [[1820, 910], [3640, 910], [14560, 910], [910, 14560], [7280, 1820], [455, 455], [150, 150]];
  const defaults = buildWorkbenchParts(spec).parts;
  const cartonSizes = new Set(defaults.filter((p) => p.tape).map((p) => [p.w, p.h, p.zh].join(",")));
  assert.equal(defaults.filter((p) => p.tape).length, 4);
  let longCount = 0;
  for (const [w, h] of sizes) {
    const item = { ...spec, w, h };
    const { parts } = buildWorkbenchParts(item);
    const cartons = parts.filter((p) => p.tape);
    const supports = parts.filter((p) => p.z0 === 0);
    const shelves = parts.filter((p) => p.color === "#94a3b8" || p.color === "#cbd5e1");
    const top = parts.filter((p) => p.color === "#cfb089");
    assert.ok(Math.abs(top.reduce((sum, p) => sum + p.w * p.h, 0) - w * h) < 1e-6);
    for (const part of parts) {
      assert.ok(part.w > 0 && part.h > 0 && part.zh > 0);
      assert.ok(part.x >= 0 && part.y >= 0 && part.x + part.w <= w + 1e-6 && part.y + part.h <= h + 1e-6);
    }
    for (const carton of cartons) {
      const [length, depth] = h > w * 1.05 ? [carton.h, carton.w] : [carton.w, carton.h];
      assert.ok(cartonSizes.has([length, depth, carton.zh].join(",")));
      assert.ok(shelves.some((shelf) =>
        Math.abs(shelf.z0 + shelf.zh - carton.z0) < 1e-6
        && carton.x >= shelf.x && carton.y >= shelf.y
        && carton.x + carton.w <= shelf.x + shelf.w + 1e-6
        && carton.y + carton.h <= shelf.y + shelf.h + 1e-6));
    }
    if (w === 3640) {
      assert.ok(cartons.length > 4 && supports.length > 4);
    }
    if (w === 14560) {
      longCount = cartons.length;
      assert.ok(longCount >= 24 && supports.length >= 16);
    }
    if (h === 14560) assert.equal(cartons.length, longCount);
    if (w === 150) assert.equal(cartons.length, 0);
    const layout = { cols: 40, rows: 40, items: [{ ...item, angle: 90, flipX: true }] };
    const camera = createCamera(layout, 960, 640, { yaw: -40, tilt: 54 }, 1);
    const scene = buildSceneGeometry(layout, camera, doorOpenings);
    assert.equal(scene.primitives.filter((p) => p.itemId === "bench" && p.tape).length, cartons.length);
    assert.equal(build3dModelParts(item, w / 25, h / 25, item.z / 25).filter((p) => p.includes('data-tone="box"')).length, cartons.length);
  }
});

test("겹친 3D 면은 중심점 대신 겹치는 위치의 투영 깊이로 가림 영역을 결정한다", () => {
  const sandbox = {};
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const { createOcclusionPass } = sandbox.SeungjinFloorPlan3D;
  const box = (itemId, left, right, alpha = 1) => {
    const face = [
      { x: 20, y: 20, p: left }, { x: 120, y: 20, p: right },
      { x: 120, y: 120, p: right }, { x: 20, y: 120, p: left }
    ];
    return { kind: "box", itemId, pts: [...face, ...face], alpha, xf: { mirrored: false } };
  };
  const camera = { zoom: 1 };
  const opaque = createOcclusionPass(camera, 200, 200);
  opaque(box("벽", 1.05, 0.95));
  const masks = opaque(box("기둥", 1, 1));
  assert.equal(masks.length, 1);
  assert.equal(masks.hidden, false);
  const xs = masks[0].map((p) => p.x);
  assert.ok(Math.min(...xs) <= 20 && Math.abs(Math.max(...xs) - 70) < 0.1);

  const fullyHidden = createOcclusionPass(camera, 200, 200);
  const outer = box("벽", 1.1, 1.1);
  outer.pts = outer.pts.map((p) => ({ ...p, x: p.x === 20 ? 10 : 130, y: p.y === 20 ? 10 : 130 }));
  fullyHidden(outer);
  assert.equal(fullyHidden(box("기둥", 1, 1)).hidden, true);

  const transparent = createOcclusionPass(camera, 200, 200);
  transparent(box("유리", 1.1, 1.1, 0.38));
  assert.equal(transparent(box("기둥", 1, 1)).length, 0);
  const sameAsset = createOcclusionPass(camera, 200, 200);
  sameAsset(box("설비", 1.1, 1.1));
  assert.equal(sameAsset(box("설비", 1, 1)).length, 0);
});

test("3D 기둥 그림자는 회전·반전 후에도 받침에서 끝까지 이어지고 바닥 경계를 넘지 않는다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;
  const pillar = { id: "P", type: "pillar", shape: "pillar", x: 1300, y: 1500, w: 455, h: 455, z: 3000 };
  const layout = { cols: 12, rows: 12, items: [pillar] };
  const contains = (poly, p) => poly.every((a, i) => {
    const b = poly[(i + 1) % poly.length];
    return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= -1e-6;
  });
  for (const [yaw, tilt, angle, flipX] of [[25, 40, 0, false], [145, 70, 45, true], [220, 30, 90, false]]) {
    Object.assign(pillar, { angle, flipX, x: 1300, y: 1500 });
    const camera = createCamera(layout, 1200, 800, { yaw, tilt }, 2.7);
    const { shadows } = buildSceneGeometry(layout, camera);
    assert.equal(shadows.length, 1);
    const { outline, start, end } = shadows[0];
    assert.ok(outline.length >= 4);
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      assert.ok(contains(outline, { x: start.x + t * (end.x - start.x), y: start.y + t * (end.y - start.y) }));
    }
    const { floorW, floorH, project } = camera;
    const floor = [project(0, 0, 0), project(floorW, 0, 0), project(floorW, floorH, 0), project(0, floorH, 0)];
    Object.assign(pillar, { x: floorW - 700, y: floorH - 700 });
    const [edge] = buildSceneGeometry(layout, camera).shadows;
    assert.ok(!contains(floor, edge.end));
    assert.ok(edge.outline.length >= 3 && edge.outline.every(p => contains(floor, p)));
  }
});

test("3D 도면에서 겹칠 가능성이 없는 부품을 제외해도 보이는 면의 가림 영역은 유지된다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const { createCamera, buildSceneGeometry, createOcclusionPass } = sandbox.SeungjinFloorPlan3D;
  const fp = sandbox.SeungjinFloorPlan;
  const layout = fp.createStarterLayout();
  layout.items.push({ id: "long", type: "partition", shape: "wall", x: 455, y: 4550, w: 13650, h: 150, z: 2700, angle: 0 });
  for (const yaw of [25, 145, -40]) {
    const camera = createCamera(layout, 1000, 680, { yaw, tilt: 45 }, 1.4);
    const { primitives } = buildSceneGeometry(layout, camera, fp.doorOpenings);
    const reference = createOcclusionPass(camera, 1000, 680);
    const optimized = createOcclusionPass(camera, 1000, 680, primitives);
    assert.ok(primitives.some(p => !p.offscreen && !p.needsDepth));
    for (const part of primitives) {
      const expected = reference(part);
      const actual = optimized(part);
      if (part.offscreen) continue;
      assert.equal(!!actual.hidden, !!expected.hidden);
      assert.equal(JSON.stringify(actual), JSON.stringify(expected));
    }
  }
});

test("3D 연속 입력은 프레임당 한 번 처리하고 이동 중 원본 해상도와 선택 좌표를 유지한다", () => {
  const frames = new Map(), timers = new Map(), copies = [];
  let seq = 0, layers = 0, draws = 0;
  const sandbox = {
    devicePixelRatio: 2,
    requestAnimationFrame(fn) { frames.set(++seq, fn); return seq; },
    cancelAnimationFrame(id) { frames.delete(id); },
    setTimeout(fn) { timers.set(++seq, fn); return seq; },
    clearTimeout(id) { timers.delete(id); }
  };
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({
    createRadialGradient() { draws++; return gradient; },
    createLinearGradient: () => gradient, measureText: () => ({ width: 40 }),
    drawImage: (...args) => copies.push(args)
  }, { get: (o, k) => o[k] ?? (() => {}) });
  const canvas = {
    dataset: {}, clientWidth: 800, clientHeight: 600, isConnected: true, getContext: () => ctx,
    ownerDocument: { createElement() { layers++; return { getContext: () => ctx }; } }
  };
  const renderer = sandbox.SeungjinFloorPlan3D.createRenderer(canvas);
  const item = { type: "pillar", shape: "pillar", id: "P", name: "기둥", x: 1820, y: 1820, w: 455, h: 455, z: 2800 };
  const layout = { cols: 10, rows: 10, items: [item] };
  const state = x => ({ layout, zoom: 1.5, view3d: { yaw: 35, tilt: 55, x, y: 0 } });
  function flush(queue) {
    assert.equal(queue.size, 1);
    const [fn] = queue.values();
    queue.clear();
    fn();
  }
  renderer.render(state(0));
  const start = renderer.getScreenBounds("P");
  for (let x = 1; x <= 30; x++) renderer.schedule(state(x), true);
  assert.equal(draws, 1);
  flush(frames);
  renderer.schedule(state(60), true);
  flush(frames);
  assert.equal(draws, 3);
  assert.equal(layers, 1);
  assert.equal(copies.length, 2);
  assert.deepEqual(copies[1].slice(3), [1600, 1200, 0, 0, 1600, 1200]);
  const moved = renderer.getScreenBounds("P");
  assert.ok(Math.abs(moved.x - start.x - 60) < 0.11);
  assert.equal(renderer.hitTest(moved.x + moved.width / 2, moved.y + moved.height / 2), "P");
  flush(timers);
  assert.equal(draws, 4);
  assert.deepEqual(renderer.getScreenBounds("P"), moved);
  renderer.schedule(state(90), true);
  renderer.render(state(0));
  assert.equal(frames.size, 0);
  assert.equal(timers.size, 0);
  assert.deepEqual(renderer.getScreenBounds("P"), start);
});

test("긴 가벽 양쪽의 기둥을 돌려 볼 때 앞쪽 기둥과 뒤쪽 기둥을 정확히 가린다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const { createCamera, buildSceneGeometry, createOcclusionPass } = sandbox.SeungjinFloorPlan3D;
  const wall = { id: "wall", type: "partition", shape: "wall", x: 2730, y: 4095, w: 12740, h: 150, z: 2400, angle: 0 };
  const pillar = (id, x, y) => ({ id, type: "pillar", shape: "pillar", x, y, w: 455, h: 455, z: 3000, angle: 0 });
  const layout = { cols: 39, rows: 20, items: [
    wall, pillar("A", 3300, 4300), pillar("B", 13000, 3500),
    pillar("C", 6500, 4700), pillar("D", 11000, 4900)
  ] };
  for (const [yaw, behind] of [[30, "B"], [140, "D"], [220, "A"]]) {
    const camera = createCamera(layout, 1400, 900, { yaw, tilt: 40 }, 1.7);
    const { primitives } = buildSceneGeometry(layout, camera, sandbox.SeungjinFloorPlan.doorOpenings);
    const pass = createOcclusionPass(camera, 1400, 900);
    const masksById = new Map();
    for (const primitive of primitives) {
      const masks = pass(primitive);
      masksById.set(primitive.itemId, (masksById.get(primitive.itemId) || 0) + masks.length);
    }
    if (yaw !== 140) assert.ok(masksById.get("wall") > 0, `yaw ${yaw}: wall must reveal foreground pillar`);
    assert.ok(masksById.get(behind) > 0, `yaw ${yaw}: pillar behind the wall must be clipped`);
  }
});

test("서버 연동 시 초기 불러오기 중에는 샘플 도면을 깜빡이지 않고 로딩 상태를 표시한다", async () => {
  assert.match(fpCss, /\.fp-loading-spinner\s*\{/);

  function makeEl() {
    const classes = new Set();
    return {
      innerHTML: "",
      textContent: "",
      disabled: false,
      value: "",
      dataset: {},
      style: { setProperty() {} },
      clientWidth: 960,
      clientHeight: 600,
      offsetWidth: 960,
      classList: {
        toggle(k, f) { if (f) classes.add(k); else classes.delete(k); },
        add(k) { classes.add(k); },
        remove(k) { classes.delete(k); },
        contains(k) { return classes.has(k); }
      },
      setAttribute() {},
      addEventListener() {},
      querySelector() { return null; },
      querySelectorAll() { return []; },
      getBoundingClientRect() { return { left: 0, top: 0, width: 960, height: 600 }; }
    };
  }

  let resolveGet;
  const vpEl = makeEl();
  const inspectorEl = makeEl();
  const infoEl = makeEl();
  const statusEl = makeEl();
  const saveBtn = makeEl();
  const clearBtn = makeEl();
  const studioEl = makeEl();
  studioEl.querySelector = (sel) => {
    if (sel === "[data-fp-floor-info]") return infoEl;
    if (sel === '[data-fp-action="open-save"]') return saveBtn;
    if (sel === '[data-fp-action="clear"]') return clearBtn;
    return null;
  };
  const rootEl = makeEl();
  rootEl.querySelector = (sel) => {
    if (sel === ".fp-studio") return studioEl;
    if (sel === "[data-fp-viewport]") return vpEl;
    if (sel === "[data-fp-inspector]") return inspectorEl;
    if (sel === "[data-fp-status]") return statusEl;
    return null;
  };

  const sandbox = {
    document: { createElement: makeEl },
    SeungjinDataGateway: {
      enabled: true,
      canRead: (action) => action === "getFloorPlan" || action === "listFloorPlans",
      requestRead: (action) => {
        if (action === "listFloorPlans") {
          return Promise.resolve({ plans: [{ planKey: "layout-1", name: "레이아웃 1", isBase: false }] });
        }
        return new Promise((resolve) => { resolveGet = resolve; });
      }
    }
  };
  vm.runInNewContext(fpJs, sandbox);
  sandbox.SeungjinFloorPlan.mount(rootEl);

  // Before server responds: loading placeholder shown, ZERO fake starter items, save/clear disabled
  assert.match(vpEl.innerHTML, /data-fp-loading-state/);
  assert.doesNotMatch(vpEl.innerHTML, /사무실|실크 1호기/);
  assert.doesNotMatch(inspectorEl.innerHTML, /사무실|실크 1호기/);
  assert.equal(saveBtn.disabled, true);
  assert.equal(clearBtn.disabled, true);

  // Flush listFloorPlans microtask then resolve getFloorPlan with user's custom 1-item layout
  await new Promise((r) => setTimeout(r, 0));
  resolveGet({
    planKey: "layout-1",
    name: "레이아웃 1",
    revision: "rev-1",
    layout: {
      cols: 32,
      rows: 22,
      items: [{ id: "u-1", type: "silk_printer", name: "내 커스텀 설비", x: 900, y: 900, w: 1350, h: 900, z: 1500, color: "#78B852", shape: "machine", note: "" }]
    }
  });
  await new Promise((r) => setTimeout(r, 0));

  // After server responds: user's saved layout renders directly with zero starter items
  assert.doesNotMatch(vpEl.innerHTML, /data-fp-loading-state/);
  assert.match(vpEl.innerHTML, /내 커스텀 설비/);
  assert.doesNotMatch(vpEl.innerHTML, /사무실|실크 1호기/);
  assert.equal(saveBtn.disabled, false);
  assert.equal(clearBtn.disabled, false);
});

test("3D 팔레트는 회전해도 하단 받침, 상판, 6층 박스 순으로 그린다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const { buildSceneGeometry, createCamera } = sandbox.SeungjinFloorPlan3D;
  const items = sandbox.SeungjinFloorPlan.ASSET_CATALOG
    .filter(a => a.type === "pallet" || a.type === "stacked_pallet")
    .map((a, i) => ({ ...a, id:a.type, x:1800 + i * 2250, y:1800, angle:30 }));
  const layout = { cols: 20, rows: 14, items };
  for (const yaw of [-135, -45, 45, 135]) {
    const camera = createCamera(layout, 900, 600, {yaw, tilt:60}, 2);
    const {primitives} = buildSceneGeometry(layout, camera);
    for (const item of items) {
      const parts = primitives.filter(p => p.itemId === item.id);
      const deck = parts.findIndex(p => p.waffle);
      assert.equal(parts.slice(0, deck).filter(p => p.molding === "foot" || p.molding === "corner").length, 9);
      const boxes = parts.slice(deck + 1);
      assert.equal(boxes.length, item.type === "pallet" ? 0 : 36);
      assert.ok(boxes.every((p, i) => p.carton && p.carton.top === (i >= 30)));
    }
  }
});

function textureScene() {
  const images = [], calls = [];
  const sandbox = {
    URL, document: { currentScript: { src: "https://example.org/app/floor-plan-3d.js?v=1" } },
    Image: class { constructor() { images.push(this); } }
  };
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({
    createLinearGradient: () => gradient, createRadialGradient: () => gradient,
    measureText: () => ({width: 40}), drawImage: (image, ...coords) => calls.push([image, ...coords])
  }, {get: (target, key) => target[key] ?? (() => {})});
  const renderer = sandbox.SeungjinFloorPlan3D.createRenderer({
    dataset: {}, isConnected: true, getContext: () => ctx, clientWidth: 800, clientHeight: 500
  });
  const layout = { cols: 10, rows: 10, items: [] };
  const draw = yaw => renderer.render({ layout, zoom:2, view3d:{yaw, tilt:60} });
  return { draw, images, calls, layout };
}

test("3D 도면에서 팔레트와 실크 인쇄기 텍스처를 각각 한 번만 로드하고 회전 시 각 면에 맞춰 다시 그린다", async () => {
  const { draw, images, calls, layout } = textureScene();
  draw(45);
  assert.equal(images.length, 0);
  layout.items.push({ id:"load", name:"적재", type:"stacked_pallet", w:1350, h:1350, z:1650, x:1600, y:1600 });
  draw(45);
  draw(-45);
  assert.equal(images.length, 1);
  assert.equal(images[0].src, "https://example.org/app/assets/pallet-uv-v1.webp");
  const file = fs.readFileSync(new URL("../frontend/assets/pallet-uv-v1.webp", import.meta.url));
  assert.equal(file.toString("ascii", 8, 12), "WEBP");
  images[0].onload();
  await Promise.resolve();
  for (const yaw of [null, 45, 135, -135]) {
    if (yaw !== null) draw(yaw);
    for (const [x, y] of [[1,1], [517,1], [517,176], [517,289]]) {
      assert.ok(calls.some(([image, u, v]) => image === images[0] && u === x && v === y));
    }
    calls.length = 0;
  }
  assert.equal(images.length, 1);

  layout.items.push({ id:"silk", name:"실크 인쇄기", type:"silk_printer", w:1365, h:910, z:1500, x:200, y:200 });
  draw(145);
  draw(-40);
  assert.equal(images.length, 2);
  assert.equal(images[1].src, "https://example.org/app/assets/silk-uv-v1.webp");
  const silk = fs.readFileSync(new URL("../frontend/assets/silk-uv-v1.webp", import.meta.url));
  assert.equal(silk.toString("ascii", 8, 12), "WEBP");
  calls.length = 0;
  images[1].onload();
  await Promise.resolve();
  const painted = (u, v) => calls.some(([image, x, y]) => image === images[1] && x === u && y === v);
  for (const yaw of [null, 40, 145, -145]) {
    if (yaw !== null) draw(yaw);
    assert.ok(calls.some(([image]) => image === images[0]));
    assert.ok(painted(2, 2) && painted(2, 366) && painted(354, 310)); // Side, lamp, end covers
    assert.equal(painted(535, 2) && !painted(209, 2), Math.abs(yaw) > 90);
    if (Math.abs(yaw) < 90) assert.ok(painted(355, 178) && painted(368, 431)); // Console and mesh
    calls.length = 0;
  }
  assert.equal(images.length, 2);
});

test("박 인쇄기는 회전 중 앞면에만 조작판을 표시하고 금박 롤과 띠에 질감을 유지한다", async () => {
  const { draw, images, calls, layout } = textureScene();
  const press = { id:"foil", name:"박 인쇄기", type:"foil_printer", w:1365, h:910, z:1600, x:1600, y:1800 };
  layout.items.push(press);
  draw(135);
  draw(42);
  assert.equal(images.length, 1);
  assert.equal(images[0].src, "https://example.org/app/assets/foil-uv-v1.webp");
  const file = fs.readFileSync(new URL("../frontend/assets/foil-uv-v1.webp", import.meta.url));
  assert.equal(file.toString("ascii", 8, 12), "WEBP");
  assert.equal(calls.length, 0);
  images[0].onload();
  await Promise.resolve();
  const painted = (u, v) => calls.some(([image, x, y]) => image === images[0] && x === u && y === v);
  for (const [yaw, angle, front] of [[null,0,true], [-42,0,true], [138,0,false], [-138,0,false], [42,180,false], [-138,180,true]]) {
    press.angle = angle;
    if (yaw !== null) draw(yaw);
    assert.equal(painted(2, 2), front);
    assert.ok(painted(322, 110) && painted(400, 108));
    assert.ok(painted(3, 257) && painted(248, 323));
    calls.length = 0;
  }
  assert.equal(images.length, 1);
});

test("UV 건조기 회전·세로 배치에서 투입구 조작반과 점검문, 통풍구를 각 면에 표시한다", async () => {
  const { draw, images, calls, layout } = textureScene();
  const machine = { id:"d", name:"건조기", type:"hot_dryer", w:2730, h:910, z:1400, x:910, y:1820 };
  layout.items.push(machine);
  draw(40);
  assert.equal(images.length, 0);
  machine.type = "uv_dryer";
  draw(40);
  draw(-40);
  assert.equal(images.length, 1);
  assert.equal(images[0].src, "https://example.org/app/assets/dryer-uv-v1.webp");
  const file = fs.readFileSync(new URL("../frontend/assets/dryer-uv-v1.webp", import.meta.url));
  assert.equal(file.toString("ascii", 8, 12), "WEBP");
  images[0].onload();
  await Promise.resolve();
  const painted = (u, v) => calls.some(([image, x, y]) => image === images[0] && x === u && y === v);
  for (const [yaw, angle, inlet] of [[null,0,true], [40,0,false], [-140,0,true], [40,180,true], [-40,180,false]]) {
    machine.angle = angle;
    if (yaw !== null) draw(yaw);
    assert.equal(painted(2, 2), inlet);
    assert.ok(painted(322, 2) && painted(2, 250));
    calls.length = 0;
  }
  Object.assign(machine, {w:910, h:2730, angle:0, x:1820, y:910});
  draw(-130);
  assert.ok(painted(2, 2) && painted(322, 2) && painted(2, 250));
  assert.equal(images.length, 1);
});

for (const n of [1, 3]) {
  test(`자동 ${n}호기를 독립적으로 저장하고 회전·반전한 방향에 맞게 조작반과 인쇄부를 표시한다`, async () => {
    const sandbox = {};
    vm.runInNewContext(fpJs, sandbox);
    const { ASSET_CATALOG, build3dModelParts } = sandbox.SeungjinFloorPlan;
    const auto = ASSET_CATALOG.find(a => a.type === `auto_printer_${n}`);
    assert.equal(auto.name, `자동 ${n}호기`);
    assert.equal(auto.category, "machine");
    assert.ok(build3dModelParts(auto, 180, 120, 180).some(part => part.includes(auto.color)));
    const { draw, images, calls, layout } = textureScene();
    const [machine] = normalizeFloorPlanLayout({
      cols:10, rows:10, items:[{ ...auto, id:"a"+n, x:910, y:910, angle:270, flipX:true }]
    }).items;
    assert.equal(machine.type, auto.type);
    assert.equal(machine.angle, 270);
    assert.equal(machine.flipX, true);
    layout.items.push(machine);
    draw(45);
    assert.equal(images[0].src, `https://example.org/app/assets/auto-${n}-uv-v1.webp`);
    const file = fs.readFileSync(new URL(`../frontend/assets/auto-${n}-uv-v1.webp`, import.meta.url));
    assert.equal(file.toString("ascii", 8, 12), "WEBP");
    images[0].onload();
    await Promise.resolve();
    for (const [yaw, angle, flipX, flipY, front] of [
      [45,270,true,false,true], [-45,270,true,false,false], [45,0,false,false,true],
      [45,0,false,true,false], [135,0,true,true,true], [45,90,false,false,false]
    ]) {
      calls.length = 0;
      Object.assign(machine, {angle, flipX, flipY});
      draw(yaw);
      const painted = (u,v) => calls.some(([img,x,y]) => img === images[0] && x === u && y === v);
      assert.equal(painted(2,2), front);
      assert.equal(painted(262,274), front);
      assert.ok(painted(5,361) && painted(263,447));
    }
    assert.equal(images.length, 1);
  });

  test(`자동 ${n}호기의 전면 벨트는 측면 벨트보다 낮고 두 벨트 모두 끝 롤러와 이어진다`, () => {
    const sandbox = {};
    vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
    const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;
    const item = { type:`auto_printer_${n}`, id:"a"+n, w:2730, h:1820, z:2730, x:910, y:910 };
    const layout = {cols:10, rows:10, items:[item]};
    for (const yaw of [-145, -35, 35, 145]) {
      const { primitives } = buildSceneGeometry(layout, createCamera(layout, 960, 600, {yaw, tilt:60}, 3));
      const beltHeight = (beltColor, rollerColor) => {
        const belt = primitives.find(p => p.kind === "box" && p.color === beltColor);
        const roller = primitives.find(p => p.kind === "cylinder" && p.color === rollerColor && p.pA.length === 20);
        const top = belt.pts[4].rz;
        assert.ok(Math.abs(Math.max(...roller.pA.map(p => p.rz)) - top) < 1e-6);
        return top;
      };
      assert.ok(beltHeight("#377451", "#38694a") < beltHeight("#404145", "#3c4048"));
    }
  });
}

test("자동 3호기의 굽은 배기 덕트와 측면 모터는 1호기와 구분되며 두 기종이 각자 재질을 사용한다", async () => {
  const sandbox = {};
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;
  const { draw, images, calls, layout } = textureScene();
  layout.cols = 16;
  for (const n of [1,3]) {
    layout.items.push({ id:"a"+n, type:"auto_printer_"+n, w:2730, h:1820, z:2730, x:n === 1 ? 455 : 3640, y:910 });
  }
  const { primitives } = buildSceneGeometry(layout, createCamera(layout, 960, 600, {yaw:30, tilt:60}, 3));
  const bent = primitives.filter(p => p.duct && p.pts.length > 15);
  assert.equal(bent.length, 1);
  assert.equal(bent[0].itemId, "a3");
  assert.ok(Math.abs(bent[0].pts[0].x - bent[0].pts.at(-1).x) > 1);
  assert.ok(primitives.some(p => p.itemId === "a3" && p.axis === "x" && p.color === "#484b51"));
  draw(30);
  assert.equal(images.length, 2);
  for (const image of images) image.onload();
  await Promise.resolve();
  calls.length = 0;
  draw(30);
  for (const n of [1,3]) {
    const texture = images.find(img => img.src.endsWith("auto-"+n+"-uv-v1.webp"));
    assert.ok(texture && calls.some(([img,x,y]) => img === texture && x === 2 && y === 2));
  }
});

test("자동 2호기는 기존 자동 인쇄기와 구분되며 회전하면 전면 조작반도 함께 돌아간다", async () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const { ASSET_CATALOG, build3dModelParts } = sandbox.SeungjinFloorPlan;
  const auto = ASSET_CATALOG.find(a => a.type === "auto_printer_2");
  assert.equal(auto.name, "자동 2호기");
  assert.equal(auto.category, "machine");
  assert.equal(ASSET_CATALOG.some(a => a.type === "auto_printer"), false);
  assert.equal(ASSET_CATALOG.some(a => a.type === "conveyor"), false);
  assert.equal(ASSET_CATALOG.some(a => a.type === "entrance"), false);
  for (const n of [1, 2, 3, 4]) {
    assert.ok(ASSET_CATALOG.some(a => a.type === `auto_printer_${n}` && a.name === `자동 ${n}호기`));
  }
  assert.ok(build3dModelParts(auto, 180, 150, 120).some(part => part.includes(auto.color)));
  const { draw, images, calls, layout } = textureScene();
  const [machine] = normalizeFloorPlanLayout({
    cols:10, rows:10, items:[{ ...auto, id:"a2", x:910, y:910, angle:90 }]
  }).items;
  assert.equal(machine.type, auto.type);
  assert.equal(machine.angle, 90);
  layout.items.push(machine);
  draw(-45);
  assert.equal(images[0].src, "https://example.org/app/assets/auto-2-uv-v1.webp");
  const file = fs.readFileSync(new URL("../frontend/assets/auto-2-uv-v1.webp", import.meta.url));
  assert.equal(file.toString("ascii", 8, 12), "WEBP");
  images[0].onload();
  await Promise.resolve();
  for (const [yaw, angle, front] of [[-45,90,true], [45,90,false], [45,0,true], [135,0,false], [-135,180,true]]) {
    calls.length = 0;
    machine.angle = angle;
    draw(yaw);
    const painted = (u,v) => calls.some(([img,x,y]) => img === images[0] && x === u && y === v);
    assert.equal(painted(2,2), front);
    assert.equal(painted(2,326), front);
    assert.ok(painted(406,122) && painted(2,122));
  }
  assert.equal(images.length, 1);
});

test("자동 2호기의 투명 덮개는 인쇄부 앞뒤에 위치하고 직각 컨베이어 두 줄은 같은 높이에서 만난다", () => {
  const sandbox = {};
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;
  const item = { type:"auto_printer_2", id:"a2", w:2730, h:2275, z:2275, x:910, y:910 };
  const layout = {cols:10, rows:10, items:[item]};
  for (const yaw of [-145, -35, 35, 145]) {
    const { primitives } = buildSceneGeometry(layout, createCamera(layout, 960, 600, {yaw, tilt:60}, 3));
    const drive = primitives.find(p => p.textures?.front?.[1] === 326);
    const glass = primitives.filter(p => p.alpha > 0 && p.alpha < 1 && p.pts[4].rz - p.pts[0].rz > 1);
    assert.ok(glass.some(p => p.layer < drive.layer) && glass.some(p => p.layer > drive.layer));
    const belts = primitives.filter(p => p.color === "#347453");
    assert.equal(belts.length, 4);
    const top = belts[0].pts[4].rz;
    assert.ok(belts.every(p => Math.abs(p.pts[4].rz - top) < 1e-6));
    const corners = belts.map(p => p.pts.slice(4));
    // At the bend the narrower belt ends along the wider belt's edge.
    const onEdge = (p, a, b) => Math.abs(Math.hypot(p.x-a.x, p.y-a.y)
      + Math.hypot(p.x-b.x, p.y-b.y) - Math.hypot(a.x-b.x, a.y-b.y)) < 1e-6;
    const joins = (a, b) => a.filter(p => b.some((q, i) => onEdge(p, q, b[(i+1)%4]))).length >= 2;
    const touches = (a, b) => joins(a, b) || joins(b, a);
    const neighbours = corners.map(a => corners.filter(b => a !== b && touches(a,b)).length);
    assert.deepEqual(Array.from(neighbours).sort(), [1,1,2,2]);
  }
});

test("자동 4호기의 기종과 반전을 저장하고 회전 방향에 맞춰 번호판과 보조 장치 재질을 표시한다", async () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const { ASSET_CATALOG, build3dModelParts } = sandbox.SeungjinFloorPlan;
  const auto = ASSET_CATALOG.find(a => a.type === "auto_printer_4");
  assert.equal(auto.name, "자동 4호기");
  assert.equal(auto.category, "machine");
  assert.ok(build3dModelParts(auto, 180, 150, 180).some(part => part.includes(auto.color)));
  const { draw, images, calls, layout } = textureScene();
  const [machine] = normalizeFloorPlanLayout({
    cols:10, rows:10, items:[{ ...auto, id:"a4", x:455, y:455, angle:270, flipX:true }]
  }).items;
  assert.equal(machine.type, auto.type);
  assert.equal(machine.angle, 270);
  assert.equal(machine.flipX, true);
  layout.items.push(machine);
  draw(45);
  assert.equal(images[0].src, "https://example.org/app/assets/auto-4-uv-v1.webp");
  const file = fs.readFileSync(new URL("../frontend/assets/auto-4-uv-v1.webp", import.meta.url));
  assert.equal(file.toString("ascii", 8, 12), "WEBP");
  images[0].onload();
  await Promise.resolve();
  for (const [yaw, angle, flipX, flipY, front, right] of [
    [45,270,true,false,true,true], [-45,270,true,false,false,true],
    [45,0,false,false,true,true], [45,0,false,true,false,true],
    [-45,0,false,false,true,false], [135,0,true,false,false,false]
  ]) {
    calls.length = 0;
    Object.assign(machine, {angle, flipX, flipY});
    draw(yaw);
    const painted = (u,v) => calls.some(([img,x,y]) => img === images[0] && x === u && y === v);
    assert.equal(painted(2,2), front);
    assert.equal(painted(106,2), front);
    assert.equal(painted(2,262), right);
    assert.equal(painted(118,470), right);
  }
  assert.equal(images.length, 1);
});

test("자동 4호기의 유리 양문과 내부 인쇄부가 깊이에 맞게 그려지고 양쪽 벨트가 롤러와 맞닿는다", () => {
  const sandbox = {};
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;
  const item = {type:"auto_printer_4", id:"a4", w:2730, h:2275, z:2730, x:455, y:455};
  const layout = {cols:10, rows:10, items:[item]};
  for (const yaw of [-145, -35, 35, 145]) {
    const { primitives } = buildSceneGeometry(layout, createCamera(layout, 960, 600, {yaw, tilt:60}, 3));
    const press = primitives.find(p => p.textures?.front?.[0] === 510);
    const panes = primitives.filter(p => p.alpha < 1 && p.pts[4].rz - p.pts[0].rz > 5);
    assert.equal(panes.filter(p => p.layer < press.layer).length, 3);
    assert.equal(panes.filter(p => p.layer > press.layer).length, 3);
    for (const [axis, beltColor, drumColor] of [["x","#336d53","#336d53"], ["y","#dabd79","#b09d78"]]) {
      const roller = primitives.find(p => p.axis === axis && p.color === drumColor);
      const [a,b] = axis === "x" ? [6,7] : [5,6];
      const belt = primitives.find(p => p.kind === "box" && p.color === beltColor &&
        ["ry","rz"].every(key => Math.abs(p.pts[a][key] + p.pts[b][key] -
          roller.pA[5][key] - roller.pB[5][key]) < 1e-6));
      assert.ok(belt, "벨트 끝과 롤러 중심축이 일치해야 합니다");
      assert.ok(Math.abs(Math.max(...roller.pA.map(p => p.rz)) - belt.pts[4].rz) < 1e-6);
    }
  }
});

test("화염 처리기는 기존 기종을 유지하고 회전과 반전에 맞게 전면과 윗면 재질을 그린다", async () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const { ASSET_CATALOG, build3dModelParts } = sandbox.SeungjinFloorPlan;
  const assets = ASSET_CATALOG.filter(a => a.type === "flame_treater");
  assert.equal(assets.length, 1);
  const [asset] = assets;
  assert.equal(asset.name, "화염 처리기");
  assert.ok(build3dModelParts(asset, 180, 60, 90).some(part => part.includes(asset.color)));
  const { draw, images, calls, layout } = textureScene();
  const [machine] = normalizeFloorPlanLayout({
    cols:10, rows:10, items:[{ ...asset, id:"ft", x:455, y:455, angle:270, flipX:true }]
  }).items;
  assert.equal(machine.type, asset.type);
  assert.equal(machine.angle, 270);
  assert.equal(machine.flipX, true);
  layout.items.push(machine);
  draw(45);
  assert.equal(images[0].src, "https://example.org/app/assets/flame-uv-v1.webp");
  const file = fs.readFileSync(new URL("../frontend/assets/flame-uv-v1.webp", import.meta.url));
  assert.equal(file.toString("ascii", 8, 12), "WEBP");
  images[0].onload();
  await Promise.resolve();
  for (const [yaw, angle, flipX, flipY, front] of [
    [45,270,true,false,true], [-45,270,true,false,false],
    [45,0,false,false,true], [45,0,false,true,false],
    [-45,0,false,false,true], [135,0,true,false,false]
  ]) {
    calls.length = 0;
    Object.assign(machine, {angle, flipX, flipY});
    draw(yaw);
    const painted = (u,v) => calls.some(([img,x,y]) => img === images[0] && x === u && y === v);
    assert.equal(painted(2,132), front);
    assert.equal(painted(276,434), front);
    assert.ok(painted(224,338));
    if (front) assert.ok(painted(2,2));
  }
  assert.equal(images.length, 1);
});

test("화염 처리기의 가로·세로 배치에서 금속판이 받침 위에 보이고 양쪽 롤러와 맞닿는다", () => {
  const sandbox = {};
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;
  for (const [w,h] of [[2730,910], [900,2700]]) {
    const item = {id:"ft", type:"flame_treater", w, h, z:1400, x:455, y:455, flipX:true};
    const layout = {cols:10, rows:10, items:[item]};
    for (const yaw of [-145, -35, 35, 145]) {
      const { primitives } = buildSceneGeometry(layout, createCamera(layout, 960, 600, {yaw, tilt:60}, 3));
      const slats = primitives.filter(p => p.textures?.top?.[0] === 224);
      assert.equal(slats.length, 32);
      assert.equal(slats[0].xf.sy, h > w ? -1 : 1);
      const drums = primitives.filter(p => p.kind === "cylinder" && p.color === "#bbb9b0");
      assert.equal(drums.length, 2);
      const base = primitives.find(p => p.kind === "box" && p.color === "#39393c" &&
        Math.abs(p.pts[4].rz - slats[0].pts[0].rz) < 1e-6);
      assert.ok(slats.every(p => p.layer > base.layer));
      assert.ok(drums.every(d => Math.abs(Math.max(...d.pA.map(p => p.rz)) - slats[0].pts[4].rz) < 1e-6));
      assert.equal(primitives.filter(p => p.textures?.front?.[0] === 276).length, 2);
    }
  }
});

test("화염 처리기 와이어는 회전·반전 후에도 바퀴 홈을 따라 닫히고 분출구 아래를 지난다", () => {
  const sandbox = {};
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;
  for (const [w,h,angle,flipX,flipY] of [
    [2730,910,0,false,false], [900,2700,90,true,false], [2100,800,35,false,true]
  ]) {
    const item = {id:"ft", type:"flame_treater", w,h,angle,flipX,flipY,z:1400,x:455,y:455};
    const layout = {cols:10, rows:10, items:[item]};
    for (const yaw of [-145, -35, 35, 145]) {
      const camera = createCamera(layout, 960, 600, {yaw, tilt:60}, 3);
      const { primitives } = buildSceneGeometry(layout, camera);
      const wire = primitives.filter(p => p.kind === "tube" && p.color === "#39785a");
      const wheels = primitives.filter(p => p.kind === "cylinder" && p.color === "#253c56");
      const outlets = primitives.filter(p => p.textures?.front?.[0] === 276);
      assert.equal(wheels.length, 3);
      assert.equal(outlets.length, 2);
      assert.ok(wire.length >= 6);
      // Recover the unprojected horizontal plane to measure the wrap in any view.
      const xy = p => [(p.x - camera.ox) / (camera.zoom * p.p), p.ry];
      const distance = ([a,b],[c,d]) => Math.hypot(a-c,b-d);
      const loops = wire.flatMap(p => p.pts.map(xy));
      for (const segment of wire) {
        const end = xy(segment.pts.at(-1));
        assert.ok(wire.some(other => other !== segment && distance(xy(other.pts[0]), end) < 1e-6));
      }
      for (const wheel of wheels) {
        const [a,b] = [xy(wheel.pA[0]), xy(wheel.pA[wheel.pA.length / 2])];
        const centre = [(a[0]+b[0])/2, (a[1]+b[1])/2];
        const radius = distance(a,b)/2 + wire[0].radiusPx;
        const gaps = loops.map(point => distance(point, centre) - radius);
        assert.ok(Math.min(...gaps) > -1e-6);
        assert.ok(gaps.filter(gap => Math.abs(gap) < 1e-6).length >= 3);
      }
      for (const outlet of outlets) {
        assert.ok(outlet.pts[0].rz > wire[0].pts[0].rz);
        assert.ok(distance(xy(outlet.pts[4]),xy(outlet.pts[7])) < distance(xy(outlet.pts[0]),xy(outlet.pts[3])));
      }
    }
  }
});

test("신형 LED 건조기는 별도 애셋으로 저장하고 회전 시 조작판과 투입구를 함께 돌린다", async () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const { ASSET_CATALOG, build3dModelParts } = sandbox.SeungjinFloorPlan;
  const led = ASSET_CATALOG.find(a => a.type === "led_dryer");
  assert.equal(led.name, "신형 LED 건조기");
  const { draw, images, calls, layout } = textureScene();
  const [machine] = normalizeFloorPlanLayout({
    cols: 10, rows: 10, items: [{ ...led, id: "led", x: 910, y: 1820, angle: 180 }]
  }).items;
  assert.equal(machine.type, led.type);
  assert.equal(machine.angle, 180);
  layout.items.push(machine);
  draw(40);
  assert.equal(images[0].src, "https://example.org/app/assets/led-dryer-uv-v1.webp");
  const file = fs.readFileSync(new URL("../frontend/assets/led-dryer-uv-v1.webp", import.meta.url));
  assert.equal(file.toString("ascii", 8, 12), "WEBP");
  images[0].onload();
  await Promise.resolve();
  for (const vertical of [false, true]) {
    const [w, h] = vertical ? [led.h, led.w] : [led.w, led.h];
    assert.ok(build3dModelParts(led, w, h, led.z).some(part => part.includes(led.color)));
    Object.assign(machine, {w, h, x:(4550-w)/2, y:(4550-h)/2});
    for (const [yaw, inlet] of [[40,true], [-40,false], [140,true], [-140,false]]) {
      calls.length = 0;
      draw(yaw - (vertical ? 90 : 0));
      const painted = (u,v) => calls.some(([img,x,y]) => img === images[0] && x === u && y === v);
      assert.ok(painted(2,2) && painted(2,250) && painted(446,2));
      assert.equal(painted(682,310), inlet);
      if (inlet) assert.ok(painted(446,310));
    }
  }
  assert.equal(images.length, 1);
});

test("LED 건조기 양쪽 벨트에 롤러와 두 줄의 핀이 맞닿고 회전해도 가이드 사이에 보인다", () => {
  const sandbox = {};
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;
  const item = { type:"led_dryer", id:"led", w:2730, h:910, z:2000, x:910, y:1820 };
  const layout = {cols:10, rows:10, items:[item]};
  for (const yaw of [-140, -40, 40, 140]) {
    const { primitives } = buildSceneGeometry(layout, createCamera(layout, 960, 600, {yaw, tilt:60}, 3.5));
    const belts = primitives.filter(p => p.color === "#e1e5ec");
    assert.equal(belts.length, 2);
    const top = belts[0].pts[4].rz;
    const pins = primitives.filter(p => p.kind === "tube" && Math.abs(p.pts[0].rz - top) < 1e-6 && p.pts[1].rz > top + 1);
    const drums = primitives.filter(p => p.kind === "cylinder" && p.color === "#d4d8e0");
    assert.equal(drums.length, 2);
    for (const drum of drums) assert.ok(Math.abs(Math.max(...drum.pA.map(p => p.rz)) - top) < 1e-6);
    const rails = primitives.filter(p => p.kind === "box" && p.pts[4].rz > top && p.pts[0].rz < top && !p.textures);
    for (const belt of belts) {
      const nearby = rails.filter(r => Math.abs(r.layer - belt.layer) < 5);
      const front = nearby.filter(r => r.layer > belt.layer);
      assert.equal(front.length, 2);
      assert.equal(nearby.length, 4);
      assert.equal(pins.filter(p => p.layer > belt.layer && p.layer < front[0].layer).length, 10);
    }
  }
});

test("UV 컨베이어는 앞뒤 가이드 사이에 벨트를 그리고 핀 밑면과 롤러 윗면을 벨트에 맞춘다", () => {
  const sandbox = {};
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;
  for (const [w, h] of [[2730, 910], [910, 2730]]) {
    const item = {type:"uv_dryer", id:"d", w, h, z:1400, x:910, y:910};
    const layout = { cols:10, rows:10, items:[item] };
    for (const yaw of [-140, -40, 40, 140]) {
      const camera = createCamera(layout, 960, 600, {yaw, tilt:66}, 3.5);
      const { primitives } = buildSceneGeometry(layout, camera);
      const belt = primitives.find(p => p.textures?.top);
      const top = belt.pts[4].rz;
      const rails = primitives.filter(p => p.textures?.front && p.textures.front === p.textures.back && !p.warning && !p.vent);
      assert.equal(rails.filter(r => r.layer < belt.layer).length, 3);
      assert.equal(rails.filter(r => r.layer > belt.layer).length, 3);
      const rollers = primitives.filter(p => p.kind === "cylinder" && p.axis === "y");
      assert.equal(rollers.length, 2);
      for (const roller of rollers) assert.ok(Math.abs(Math.max(...roller.pA.map(p => p.rz)) - top) < 1e-6);
      const pins = primitives.filter(p => p.kind === "tube" && p.outline && p.pts[0].rz === top);
      assert.equal(pins.length, 24);
      assert.ok(pins.every(p => p.layer > belt.layer && p.layer < rails.at(-1).layer));
    }
  }
});

test("4면 엣지·모서리 리사이즈는 반대편 변을 고정하고 이동한 변을 455mm 격자선에 정확히 맞춘다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const { computeEdgeResize, computeDragMove, ASSET_CATALOG, createStarterLayout, GRID_MM } = sandbox.SeungjinFloorPlan;

  // 1) 455mm-aligned item grows/shrinks in exact 455mm grid steps while fixing opposite edge
  const aligned = { x: 1820, y: 1820, w: 1820, h: 910, angle: 0 };
  const eastA = computeEdgeResize(aligned, "e", 455, 0, 14560, 10010, GRID_MM);
  assert.equal(eastA.x, 1820);
  assert.equal(eastA.w, 2275);
  assert.equal((eastA.x + eastA.w) % GRID_MM, 0);

  const westA = computeEdgeResize(aligned, "w", -455, 0, 14560, 10010, GRID_MM);
  assert.equal(westA.x, 1365);
  assert.equal(westA.w, 2275);
  assert.equal(westA.x + westA.w, 3640);

  const northA = computeEdgeResize(aligned, "n", 0, -455, 14560, 10010, GRID_MM);
  assert.equal(northA.y, 1365);
  assert.equal(northA.h, 1365);
  assert.equal(northA.y + northA.h, 2730);

  const southA = computeEdgeResize(aligned, "s", 0, 455, 14560, 10010, GRID_MM);
  assert.equal(southA.y, 1820);
  assert.equal(southA.h, 1365);
  assert.equal((southA.y + southA.h) % GRID_MM, 0);

  // 2) Legacy 450mm-based saved item: dragging ANY edge snaps the moved edge directly onto a 455mm grid line
  const legacy = { x: 1800, y: 1800, w: 1800, h: 900, angle: 0 };
  const eastL = computeEdgeResize(legacy, "e", 455, 0, 14560, 10010, GRID_MM);
  assert.equal(eastL.x, 1800);
  assert.equal(eastL.x + eastL.w, 4095);
  assert.equal((eastL.x + eastL.w) % GRID_MM, 0);

  const westL = computeEdgeResize(legacy, "w", -455, 0, 14560, 10010, GRID_MM);
  assert.equal(westL.x, 1365);
  assert.equal(westL.x % GRID_MM, 0);
  assert.equal(westL.x + westL.w, 3600);

  const northL = computeEdgeResize(legacy, "n", 0, -455, 14560, 10010, GRID_MM);
  assert.equal(northL.y, 1365);
  assert.equal(northL.y % GRID_MM, 0);
  assert.equal(northL.y + northL.h, 2700);

  const southL = computeEdgeResize(legacy, "s", 0, 455, 14560, 10010, GRID_MM);
  assert.equal(southL.y, 1800);
  assert.equal(southL.y + southL.h, 3185);
  assert.equal((southL.y + southL.h) % GRID_MM, 0);

  // 3) 90deg rotated item: East edge points down (+Y), grows local w while top stays fixed on 455mm line
  const rot90 = { x: 1820, y: 1820, w: 1820, h: 910, angle: 90 };
  const rotEast = computeEdgeResize(rot90, "e", 0, 455, 14560, 10010, GRID_MM);
  assert.equal(rotEast.w, 2275);
  assert.equal(rotEast.h, 910);
  assert.equal(rotEast.y, 1820);
  assert.equal((rotEast.y + rotEast.w) % GRID_MM, 0);

  // 4) Pure 455mm grid snap (alignGuides=false) stays uniformly on 455mm multiples even near legacy 450mm neighbors & odd cols (65x41)
  const floorW = 65 * GRID_MM;
  const floorH = 41 * GRID_MM;
  const legacyNeighbors = [
    { x: 4500, y: 0, w: 1350, h: 900 },
    { x: 5850, y: 900, w: 2700, h: 900 },
    { x: 9450, y: 5850, w: 4050, h: 2700 }
  ];
  const dragged = { x: 910, y: 910, w: 1365, h: 910, angle: 0 };
  for (let dx = 0; dx <= 14000; dx += 137) {
    const res = computeDragMove(dragged, dx, 310, legacyNeighbors, floorW, floorH, { gridSnap: true, alignGuides: false });
    assert.equal(res.x % GRID_MM, 0, `expected uniform 455mm snap for dx=${dx}, got x=${res.x}`);
    assert.equal(res.y % GRID_MM, 0, `expected uniform 455mm snap for dx=${dx}, got y=${res.y}`);
  }
  // Visual guide still lights up when grid-snapped position aligns with a 455mm-aligned neighbor
  const alignedGuide = computeDragMove(
    dragged,
    910,
    0,
    [{ x: 1820, y: 4550, w: 1365, h: 910 }],
    floorW,
    floorH,
    { gridSnap: true, alignGuides: true }
  );
  assert.equal(alignedGuide.x, 1820);
  assert.equal(alignedGuide.snapX, 1820);

  // When gridSnap=false and alignGuides=true, smart alignment magnetically snaps to neighbor edge
  const freeSnap = computeDragMove(
    dragged,
    3640,
    0,
    [{ x: 4500, y: 4550, w: 1350, h: 900 }],
    floorW,
    floorH,
    { gridSnap: false, alignGuides: true }
  );
  assert.equal(freeSnap.x, 4500);
  assert.equal(freeSnap.snapX, 4500);

  // 5) Catalog & starter layout default sizes align cleanly to 455mm grid (except 900mm standard door & 150mm wall thickness)
  for (const asset of ASSET_CATALOG) {
    if (asset.type === "swing_door") continue;
    assert.equal(asset.w % GRID_MM, 0, `asset ${asset.type} width ${asset.w} should be a multiple of ${GRID_MM}`);
    if (asset.shape !== "wall") {
      assert.equal(asset.h % GRID_MM, 0, `asset ${asset.type} height ${asset.h} should be a multiple of ${GRID_MM}`);
    }
  }
  const starter = createStarterLayout();
  for (const it of starter.items) {
    assert.equal(it.x % GRID_MM, 0, `starter ${it.id} x=${it.x} should align to ${GRID_MM}`);
    assert.equal(it.y % GRID_MM, 0, `starter ${it.id} y=${it.y} should align to ${GRID_MM}`);
  }

  // 3D Alt+wheel tilt branch is removed; 2D empty-drag pans while Shift+drag does marquee
  assert.doesNotMatch(fpJs, /if\s*\(\s*mode\s*===\s*"3d"\s*&&\s*event\.altKey\s*\)\s*\{\s*view3d\.yaw/);
  assert.match(fpJs, /if\s*\(\s*event\.shiftKey\s*\)\s*beginMarquee\(event\);\s*else\s*beginViewDrag\(event\);/);
  assert.match(fpCss, /\.fp-canvas\s*\{[^}]*box-sizing:\s*content-box;/);
});

test("애셋 좌우·상하 반전이 2D·3D 변환·인쇄 SVG·서버 저장에서 일관되게 유지된다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const { flipped, doorOpenings, buildPrintDocumentHtml } = sandbox.SeungjinFloorPlan;
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;

  const base = { id: "fp-silk", type: "silk_printer", name: "실크 1호기", x: 1820, y: 910, w: 1365, h: 910, z: 1500, angle: 0, color: "#78B852", shape: "machine", note: "" };

  // 1) Horizontal & vertical flip toggles cleanly and is an exact involution
  const fx = flipped(base, "x");
  assert.equal(fx.flipX, true);
  assert.equal(fx.flipY, false);
  assert.equal(fx.angle, 0);
  const fxBack = flipped(fx, "x");
  assert.equal(fxBack.flipX, false);
  assert.equal(fxBack.flipY, false);

  const fy = flipped(base, "y");
  assert.equal(fy.flipX, false);
  assert.equal(fy.flipY, true);

  // 2) Rotated 45deg item mirrors angle across screen axis and returns cleanly on double flip
  const rot45 = { ...base, angle: 45 };
  const rot45Flip = flipped(rot45, "x");
  assert.equal(rot45Flip.angle, 315);
  assert.equal(rot45Flip.flipX, true);
  assert.equal(flipped(rot45Flip, "x").angle, 45);
  assert.equal(flipped(rot45Flip, "x").flipX, false);

  // 3) Flipped swing_door preserves wall opening cut and emits scale(-1 1) in print SVG
  const room = { id: "r1", type: "office", name: "사무실", shape: "room", x: 910, y: 910, w: 4550, h: 3640, angle: 0 };
  const door = { id: "d1", type: "swing_door", name: "문", shape: "entry", x: 1820, y: 3650, w: 900, h: 900, z: 2100, angle: 0, flipX: true, flipY: false };
  assert.equal(doorOpenings(room, [door]).length, 1);
  const printHtml = buildPrintDocumentHtml({ cols: 20, rows: 16, items: [room, door] });
  assert.match(printHtml, /scale\(-1 1\)/);

  // 4) 3D renderer sets mirrored=true on single-axis flip and reflects box geometry without losing faces
  const layout = { cols: 20, rows: 14, items: [base, { ...fx, id: "fp-silk-flipped", x: 4550 }] };
  const cam = createCamera(layout, 900, 600, { x: 0, y: 0, yaw: -40, tilt: 54 }, 1);
  const scene = buildSceneGeometry(layout, cam, doorOpenings);
  const normalBox = scene.primitives.find((p) => p.itemId === "fp-silk" && p.kind === "box");
  const flippedBox = scene.primitives.find((p) => p.itemId === "fp-silk-flipped" && p.kind === "box");
  assert.equal(normalBox.xf.mirrored, false);
  assert.equal(flippedBox.xf.mirrored, true);
  assert.equal(flippedBox.xf.sx, -1);
  assert.equal(flippedBox.xf.sy, 1);

  // 5) Server normalizeFloorPlanLayout preserves flipX / flipY booleans
  const saved = normalizeFloorPlanLayout({
    cols: 20,
    rows: 14,
    items: [base, { ...fx, id: "fp-silk-fx" }, { ...fy, id: "fp-silk-fy" }]
  });
  assert.equal(saved.items[0].flipX, false);
  assert.equal(saved.items[0].flipY, false);
  assert.equal(saved.items[1].flipX, true);
  assert.equal(saved.items[1].flipY, false);
  assert.equal(saved.items[2].flipX, false);
  assert.equal(saved.items[2].flipY, true);

  // 6) Inspector UI & keyboard shortcuts H / V wired
  assert.match(fpJs, /data-fp-item-action="flip-x"/);
  assert.match(fpJs, /data-fp-item-action="flip-y"/);
  assert.match(fpCss, /\.fp-door\s*\{[\s\S]*?scaleX\(var\(--fx, 1\)\) scaleY\(var\(--fy, 1\)\)/);
});

test("방의 네 벽과 회전한 가벽에서 문을 반전해도 같은 개구부와 문틀을 유지한다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const { flipped, snapDoor, doorOpenings, buildPrintDocumentHtml, footprint } = sandbox.SeungjinFloorPlan;
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;
  const room = { id: "room", name: "휴게실", type: "office", shape: "room", x: 3000, y: 3000, w: 4500, h: 3600, z: 2400, angle: 0 };
  const wall = { id: "wall", name: "가벽", type: "partition", shape: "wall", x: 3000, y: 3000, w: 2730, h: 20, z: 2400, angle: 35 };
  const box = footprint(wall);
  const spec = { id: "door", name: "문", type: "swing_door", shape: "entry", w: 900, h: 900, z: 2100, angle: 0, flipX: false, flipY: false };
  const cases = [
    [room, 4800, 6600], [room, 4800, 3000],
    [room, 3000, 4800], [room, 7500, 4800],
    [wall, wall.x + box.w / 2, wall.y + box.h / 2]
  ];
  for (const [host, cx, cy] of cases) {
    const door = { ...spec, ...snapDoor(spec, [host], cx, cy, 13650, 10010) };
    const opening = doorOpenings(host, [door]);
    assert.equal(opening.length, 1);
    const horizontal = flipped(door, "x", [host], 13650, 10010);
    assert.equal(horizontal.angle, door.angle);
    assert.equal(horizontal.x, door.x);
    assert.equal(horizontal.y, door.y);
    assert.equal(horizontal.flipX, true);
    assert.deepEqual(doorOpenings(host, [horizontal]), opening);
    assert.deepEqual({ ...flipped(horizontal, "x", [host]) }, door);

    const vertical = flipped(horizontal, "y", [host], 13650, 10010);
    assert.equal(vertical.flipY, true);
    const [cut] = doorOpenings(host, [vertical]);
    assert.equal(cut.side, opening[0].side);
    assert.ok(Math.abs(cut.from - opening[0].from) < 0.001);
    assert.ok(Math.abs(cut.to - opening[0].to) < 0.001);
    assert.deepEqual({ ...flipped(vertical, "y", [host]) }, { ...horizontal });
    const moved = { ...vertical, ...snapDoor(vertical, [host], cx, cy, 13650, 10010) };
    assert.equal(doorOpenings(host, [moved]).length, 1);

    const layout = { cols: 30, rows: 22, items: [horizontal, host] };
    const saved = normalizeFloorPlanLayout(layout);
    assert.deepEqual(doorOpenings(saved.items[1], [saved.items[0]]), opening);
    const print = buildPrintDocumentHtml(saved);
    assert.match(print, /scale\(-1 1\)/);
    const camera = createCamera(saved, 960, 640, { yaw: -40, tilt: 54 }, 1);
    const scene = buildSceneGeometry(saved, camera, doorOpenings);
    const leaf = scene.primitives.find((p) => p.itemId === "door" && p.color === "#d4b48c");
    assert.ok(leaf);
    assert.equal(leaf.xf.sx, -1);

    if (door.angle === 90 || door.angle === 270) {
      const oldMirror = { ...door, angle: (360 - door.angle) % 360, flipX: true };
      assert.equal(doorOpenings(host, [oldMirror]).length, 0);
      const repaired = flipped(oldMirror, "x", [host]);
      assert.deepEqual(doorOpenings(host, [repaired]), opening);
    }
  }
});

test("파티션(office_partition) 애셋은 높이 1800mm의 상단 유리·하단 베이지 패브릭·양면 스태빌라이저 발판 구조로 2D·3D·인쇄·서버에 반영된다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const { ASSET_CATALOG, GRID_MM, buildPrintDocumentHtml, doorOpenings } = sandbox.SeungjinFloorPlan;
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;

  const spec = ASSET_CATALOG.find((a) => a.type === "office_partition");
  assert.ok(spec, "ASSET_CATALOG에 office_partition이 등록되어 있어야 합니다");
  assert.equal(spec.name, "파티션");
  assert.equal(spec.category, "structure");
  assert.equal(spec.shape, "wall");
  assert.equal(spec.w, 6 * GRID_MM);
  assert.equal(spec.h, 150);
  assert.equal(spec.z, 1800);

  // Horizontal & vertical 3-panel partitions both build 3 modular bays with upper glass, cream fabric, and stabilizer glides
  for (const [w, h] of [[6 * GRID_MM, 150], [150, 6 * GRID_MM]]) {
    const part = {
      id: "fp-op-1",
      type: "office_partition",
      name: "파티션",
      x: 910,
      y: 910,
      w,
      h,
      z: 1800,
      angle: 0,
      color: spec.color,
      shape: "wall",
      note: ""
    };
    const layout = { cols: 16, rows: 16, items: [part] };
    const cam = createCamera(layout, 960, 640, { yaw: -40, tilt: 54 }, 1.2);
    const { primitives } = buildSceneGeometry(layout, cam, doorOpenings);
    const glasses = primitives.filter((p) => p.itemId === "fp-op-1" && p.glass === true);
    const fabrics = primitives.filter((p) => p.itemId === "fp-op-1" && p.color === "#e5decb");
    const glides = primitives.filter((p) => p.itemId === "fp-op-1" && p.kind === "cylinder");
    assert.equal(glasses.length, 3, "2,730mm 파티션은 상단 유리창 3칸으로 나뉘어야 합니다");
    assert.equal(fabrics.length, 3, "2,730mm 파티션은 하단 패브릭 패널 3칸으로 나뉘어야 합니다");
    assert.equal(glides.length, 12, "3개 패널 각 좌우 2쌍(총 12개) 스태빌라이저 발판 글라이드가 있어야 합니다");

    // Near feet sit on higher layer than panel body, far feet on lower layer
    const nearLayer = primitives.filter((p) => p.itemId === "fp-op-1" && p.layer > 2.5);
    const farLayer = primitives.filter((p) => p.itemId === "fp-op-1" && p.layer < 1.5);
    assert.ok(nearLayer.length > 0 && farLayer.length > 0);
  }

  // Print SVG renders modular partition joints
  const printHtml = buildPrintDocumentHtml({
    cols: 16,
    rows: 12,
    items: [{ id: "fp-op-print", type: "office_partition", name: "파티션", x: 910, y: 910, w: 6 * GRID_MM, h: 150, z: 1800, angle: 0, color: "#D6CEB8", shape: "wall", note: "" }]
  });
  assert.match(printHtml, /#D6CEB8/i);

  // Server normalizeFloorPlanLayout accepts office_partition cleanly
  const saved = normalizeFloorPlanLayout({
    cols: 16,
    rows: 12,
    items: [{ id: "fp-op-srv", type: "office_partition", name: "파티션", x: 910, y: 910, w: 6 * GRID_MM, h: 150, z: 1800, angle: 0, color: "#D6CEB8", shape: "wall", note: "" }]
  });
  assert.equal(saved.items[0].type, "office_partition");
  assert.equal(saved.items[0].z, 1800);
});

test("초기 진입 시 기본 레이아웃을 우선 불러오고, 불러오기 목록에서 기본으로 지정한 레이아웃이 서버에 저장되어 우선 열린다", async () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const { resolveInitialPlanKey, BASE_PLAN_KEY, DEFAULT_REF_KEY, BASE_BACKUP_KEY } = sandbox.SeungjinFloorPlan;

  const plansWithBaseAndNamed = [
    { planKey: "base", name: "기본 레이아웃", isBase: true, itemCount: 5 },
    { planKey: "main", name: "레이아웃 1", isBase: false, itemCount: 0 },
    { planKey: "layout-2", name: "레이아웃 2", isBase: false, itemCount: 8 },
    { planKey: DEFAULT_REF_KEY, name: "layout-2", isBase: false, itemCount: 0 },
    { planKey: BASE_BACKUP_KEY, name: "직전 기본 레이아웃 백업", isBase: false, itemCount: 5 }
  ];

  // 1) Without explicit designation, base layout ALWAYS opens first instead of layout-1/main
  assert.equal(resolveInitialPlanKey(plansWithBaseAndNamed, ""), BASE_PLAN_KEY);

  // 2) When user designates layout-2 as default, layout-2 opens first
  assert.equal(resolveInitialPlanKey(plansWithBaseAndNamed, "layout-2"), "layout-2");

  // 3) If designated layout was deleted, falls back cleanly to base
  assert.equal(resolveInitialPlanKey(plansWithBaseAndNamed, "layout-99"), BASE_PLAN_KEY);

  // 4) If only named plans exist (no base), opens first named plan; never opens internal meta keys
  assert.equal(
    resolveInitialPlanKey([
      { planKey: DEFAULT_REF_KEY, name: "base", isBase: false },
      { planKey: BASE_BACKUP_KEY, name: "백업", isBase: false },
      { planKey: "layout-1", name: "레이아웃 1", isBase: false }
    ], ""),
    "layout-1"
  );

  // 5) Server saveFloorPlan accepts fp_default_ref and fp_base_backup with existing schema
  const rows = new Map();
  const fakeDb = async (path, init = {}) => {
    const method = String(init.method || "GET").toUpperCase();
    if (method === "POST") {
      const body = JSON.parse(init.body);
      rows.set(body.plan_key, { ...body });
      return [{ revision: body.revision, updated_by: body.updated_by, updated_at: body.updated_at }];
    }
    if (path.startsWith("factory_floor_plans?select=")) {
      return [...rows.values()];
    }
    return [];
  };
  await saveFloorPlan(fakeDb, {
    planKey: DEFAULT_REF_KEY,
    name: "layout-2",
    overwrite: true,
    revision: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    layout: { cols: 8, rows: 8, items: [], name: "layout-2" }
  }, "강경모");
  const listed = await listFloorPlans(fakeDb);
  const refRow = listed.plans.find((p) => p.planKey === DEFAULT_REF_KEY);
  assert.equal(refRow?.name, "layout-2");

  // 6) Load modal UI wires 기본으로 지정, 이전 백업 복구, and empty-base overwrite guard
  assert.match(fpJs, /data-fp-set-default-slot=/);
  assert.match(fpJs, /기본으로 지정/);
  assert.match(fpJs, /data-fp-restore-base-backup/);
  assert.match(fpJs, /기존 기본 레이아웃\(항목/);
});

test("사무실 3D 모델은 창문·유리문 없이 4면 단색 벽으로 렌더링되고 내부 책상·모니터·의자가 벽과 깨지지 않게 정렬된다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const { doorOpenings } = sandbox.SeungjinFloorPlan;
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;

  const office = { id: "fp-off-1", type: "office", name: "사무실", x: 910, y: 910, w: 4550, h: 3640, z: 2600, angle: 0, color: "#475569", shape: "room", note: "" };
  const layout = { cols: 20, rows: 16, items: [office] };

  for (const yaw of [-140, -40, 40, 140]) {
    const cam = createCamera(layout, 960, 640, { yaw, tilt: 54 }, 1.2);
    const { primitives } = buildSceneGeometry(layout, cam, doorOpenings);
    const officePrims = primitives.filter((p) => p.itemId === "fp-off-1");

    // 1) No window or glass primitives on office walls
    assert.equal(officePrims.filter((p) => p.window || p.glass).length, 0, `yaw=${yaw}에서 창문/유리 프리미티브가 없어야 합니다`);

    // 2) Exactly 4 solid walls: 2 on far layer (~1) and 2 on near layer (~30)
    const walls = officePrims.filter((p) => p.color === "#e3e1da");
    assert.equal(walls.length, 4, `yaw=${yaw}에서 4면 단색 벽이 렌더링되어야 합니다`);
    const farWalls = walls.filter((p) => p.layer < 2);
    const nearWalls = walls.filter((p) => p.layer > 25);
    assert.equal(farWalls.length, 2, `yaw=${yaw}에서 원거리 벽 2면이 내부 가구 뒤에 배치되어야 합니다`);
    assert.equal(nearWalls.length, 2, `yaw=${yaw}에서 근거리 벽 2면이 내부 가구 앞에 배치되어야 합니다`);

    // 3) Monitor/keyboard always sit strictly above desk tabletop, and all interior furniture sits between far & near walls
    const tabletops = officePrims.filter((p) => p.color === "#e8ecf2");
    const monitors = officePrims.filter((p) => p.color === "#1e293b");
    assert.ok(tabletops.length >= 1 && monitors.length === tabletops.length);
    for (let i = 0; i < tabletops.length; i++) {
      assert.ok(tabletops[i].layer > farWalls[0].layer && tabletops[i].layer < nearWalls[0].layer);
      assert.ok(monitors[i].layer > tabletops[i].layer && monitors[i].layer < nearWalls[0].layer);
    }
  }

  // 4) 3D floor grid always draws uniform 1-cell lines (even when cols > 50 like 65x41) without 2-vs-5 half-cell mismatch
  const fp3dSrc = fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8");
  assert.doesNotMatch(fp3dSrc, /layout\.cols\s*>\s*50\s*\|\|\s*layout\.rows\s*>\s*50\s*\?\s*2\s*:\s*1/);
  assert.match(fp3dSrc, /for\s*\(let c = 1; c < layout\.cols; c \+= 1\)\s*\{\s*if \(c % 5 === 0\) continue;/);
});

test("인스펙터 위치 이동(칸 이동·거리 이동) 입력으로 단일·다중 선택 애셋을 경계 내에서 정확히 상대 이동할 수 있다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const { GRID_MM, computeMoveDeltaMm, moveItemsByDelta } = sandbox.SeungjinFloorPlan;

  // Cell mode (whole & fractional cells) and mm mode conversion
  assert.deepEqual({ ...computeMoveDeltaMm(2, -1, "cell") }, { dxMm: 2 * GRID_MM, dyMm: -GRID_MM });
  assert.deepEqual({ ...computeMoveDeltaMm(0.5, -0.25, "cell") }, { dxMm: Math.round(0.5 * GRID_MM), dyMm: Math.round(-0.25 * GRID_MM) });
  assert.deepEqual({ ...computeMoveDeltaMm(500, -350, "mm") }, { dxMm: 500, dyMm: -350 });

  const items = [
    { id: "a", x: 1000, y: 2000, w: 700, h: 700, angle: 0, locked: false },
    { id: "b", x: 3000, y: 4000, w: 910, h: 910, angle: 0, locked: true },
    { id: "c", x: 5000, y: 6000, w: 1365, h: 910, angle: 0, locked: false }
  ];

  // Single-item cell move (+2 cells X, -1 cell Y)
  const cellDelta = computeMoveDeltaMm(2, -1, "cell");
  const resCell = moveItemsByDelta(items, new Set(["a"]), cellDelta.dxMm, cellDelta.dyMm, 14560, 10010);
  assert.equal(resCell.movedCount, 1);
  assert.equal(resCell.items[0].x, 1000 + 2 * GRID_MM);
  assert.equal(resCell.items[0].y, 2000 - GRID_MM);

  // Single-item mm positive & negative relative delta
  const res1 = moveItemsByDelta(items, new Set(["a"]), 500, -350, 14560, 10010);
  assert.equal(res1.movedCount, 1);
  assert.equal(res1.items[0].x, 1500);
  assert.equal(res1.items[0].y, 1650);
  assert.equal(res1.items[2].x, 5000);

  // Multi-select moves unlocked items while skipping locked item and clamping at boundary
  const res2 = moveItemsByDelta(items, new Set(["a", "b", "c"]), -1500, 5000, 14560, 10010);
  assert.equal(res2.movedCount, 2);
  assert.equal(res2.items[0].x, 0);
  assert.equal(res2.items[0].y, 7000);
  assert.equal(res2.items[1].x, 3000);
  assert.equal(res2.items[1].y, 4000);
  assert.equal(res2.items[2].x, 3500);
  assert.equal(res2.items[2].y, 10010 - 910);

  // UI wires cell/mm toggle, form, and inputs
  assert.match(fpJs, /data-fp-move-mode="cell"/);
  assert.match(fpJs, /data-fp-move-mode="mm"/);
  assert.match(fpJs, /data-fp-move-form/);
  assert.match(fpJs, /data-fp-move-dx/);
  assert.match(fpJs, /data-fp-move-dy/);
});

test("격자 스냅 ON은 1칸(455mm), OFF는 1/4칸(113.75mm)으로 이동하고 애셋 센터에 정확히 스냅된다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const { GRID_MM, QUARTER_GRID_MM, computeDragMove, computeEdgeResize, nudgeAxisByStep } = sandbox.SeungjinFloorPlan;

  assert.equal(QUARTER_GRID_MM, GRID_MM / 4);
  const floorW = 32 * GRID_MM;
  const floorH = 22 * GRID_MM;
  const silk = { x: 910, y: 910, w: 1365, h: 910, angle: 0 };

  // 1) gridSnap=false moves cleanly in 1/4-cell steps (0 -> 114 -> 228 -> 341 -> 455) with zero drift
  const q1 = computeDragMove({ ...silk, x: 0, y: 0 }, 110, 0, [], floorW, floorH, { gridSnap: false, alignGuides: false });
  const q2 = computeDragMove({ ...silk, x: 0, y: 0 }, 225, 0, [], floorW, floorH, { gridSnap: false, alignGuides: false });
  const q3 = computeDragMove({ ...silk, x: 0, y: 0 }, 340, 0, [], floorW, floorH, { gridSnap: false, alignGuides: false });
  const q4 = computeDragMove({ ...silk, x: 0, y: 0 }, 455, 0, [], floorW, floorH, { gridSnap: false, alignGuides: false });
  assert.deepEqual([q1.x, q2.x, q3.x, q4.x], [114, 228, 341, 455]);

  // 2) Arrow-key nudge in 1/4-cell mode: 4 presses reach exact 455mm and 4 reverse presses return to 0
  let pos = 0;
  for (let i = 0; i < 4; i++) pos = nudgeAxisByStep(pos, 1, QUARTER_GRID_MM);
  assert.equal(pos, GRID_MM);
  for (let i = 0; i < 4; i++) pos = nudgeAxisByStep(pos, -1, QUARTER_GRID_MM);
  assert.equal(pos, 0);

  // 3) Center-to-center snap works BOTH with gridSnap=true and gridSnap=false!
  // UV dryer: x=1820, w=2730 -> center X = 3185. Silk (w=1365) centered on 3185 => x = 2503 (half-cell!)
  const uvDryer = { x: 1820, y: 3640, w: 2730, h: 910 };
  const centeredOn = computeDragMove(silk, 1580, 0, [uvDryer], floorW, floorH, { gridSnap: true, alignGuides: true });
  assert.equal(centeredOn.x, 2503);
  assert.equal(centeredOn.snapX, 3185);
  assert.equal(centeredOn.snapXKind, "center");

  const centeredOff = computeDragMove(silk, 1580, 0, [uvDryer], floorW, floorH, { gridSnap: false, alignGuides: true });
  assert.equal(centeredOff.x, 2503);
  assert.equal(centeredOff.snapX, 3185);
  assert.equal(centeredOff.snapXKind, "center");

  // 4) Edge resize with 1/4-cell step snaps cleanly to 1/4-cell intervals
  const resized = computeEdgeResize({ x: 910, y: 910, w: 910, h: 910, angle: 0 }, "e", 114, 0, floorW, floorH, QUARTER_GRID_MM);
  assert.equal(resized.w, 1024); // 910 + 114 = 1024 (2.25 cells)

  // 5) Center guide CSS styling exists
  assert.match(fpCss, /\.fp-canvas\.snapx-center\s+\.fp-vline/);
  assert.match(fpCss, /\.fp-canvas\.snapy-center\s+\.fp-hline/);
});

test("3D 도어(swing_door)는 문틀·손잡이를 갖추고 사무실 벽·외부 파티션과 깊이 깨짐 없이 정렬된다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const { doorOpenings, GRID_MM } = sandbox.SeungjinFloorPlan;
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;

  // Office at top-left, door snapped to south wall swinging inward, partition right outside south wall
  const office = { id: "fp-off", type: "office", name: "사무실", x: 0, y: 0, w: 10 * GRID_MM, h: 8 * GRID_MM, z: 2600, angle: 0, color: "#475569", shape: "room", note: "" };
  const doorInward = { id: "fp-door", type: "swing_door", name: "문", x: 910, y: 8 * GRID_MM - 900, w: 900, h: 900, z: 2100, angle: 0, color: "#475569", shape: "entry", note: "" };
  const partOutside = { id: "fp-part", type: "office_partition", name: "파티션", x: 0, y: 8 * GRID_MM + 455, w: 6 * GRID_MM, h: 150, z: 1800, angle: 0, color: "#D6CEB8", shape: "wall", note: "" };

  const layout = { cols: 20, rows: 16, items: [office, doorInward, partOutside] };
  assert.equal(doorOpenings(office, [doorInward]).length, 1, "문이 사무실 남쪽 벽 개구부에 스냅되어야 합니다");

  for (const yaw of [-140, -40, 40, 140]) {
    const cam = createCamera(layout, 960, 640, { yaw, tilt: 54 }, 1.2);
    const { primitives, shadows, labelAnchors } = buildSceneGeometry(layout, cam, doorOpenings);
    assert.equal(labelAnchors.filter(a => a.item.id === doorInward.id).length, 1, "벽에 붙은 문에도 별도의 이름 위치가 필요합니다");
    for (const sh of shadows) {
      assert.equal(sh.basePts?.length, 4);
      assert.equal(sh.castPts?.length, 4);
      assert.equal(typeof sh.strength, "number");
    }
    const doorPrims = primitives.filter((p) => p.itemId === "fp-door");
    const officePrims = primitives.filter((p) => p.itemId === "fp-off");
    assert.ok(doorPrims.length >= 6, "도어는 문틀 2개·상부 프레임·문턱·문짝·손잡이로 구성되어야 합니다");

    // Hosted door shares the office's assembly sortKey so it sorts strictly inside the office walls
    assert.equal(doorPrims[0].sortKey, officePrims[0].sortKey);

    // At default angle (-40), south wall is near: inward door leaf sits behind near wall, and partition outside sits in front of office+door
    if (yaw === -40) {
      const leaf = doorPrims.find((p) => p.color === "#d4b48c");
      const nearWalls = officePrims.filter((p) => p.color === "#e3e1da" && p.layer > 29);
      const partPrims = primitives.filter((p) => p.itemId === "fp-part");
      assert.ok(leaf.layer < nearWalls[0].layer, "안쪽으로 열리는 문짝은 근거리 벽 뒤에 그려져야 합니다");
      assert.ok(partPrims.every((p) => p.sortKey > leaf.sortKey), "사무실 앞 파티션은 문짝보다 앞에 그려져야 합니다");
    }
  }
});

test("작업대기·작업완료·구획 영역 애셋은 3D 바닥 테이핑(구획 검노 사선)과 좌측끝·중간·우측끝 라벨 위치를 지원한다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const { ASSET_CATALOG, GRID_MM, encodeZoneNote, getZoneLabelAlign, getZoneShowBg, hasBgToggle, cleanZoneNote, buildPrintDocumentHtml, doorOpenings } = sandbox.SeungjinFloorPlan;
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;

  // 1) Catalog includes all 3 taped zone types aligned to 455mm grid & defaults to line-only (no background fill)
  const waiting = ASSET_CATALOG.find((a) => a.type === "work_waiting_zone");
  const done = ASSET_CATALOG.find((a) => a.type === "work_done_zone");
  const hazard = ASSET_CATALOG.find((a) => a.type === "hazard_zone");
  const shipping = ASSET_CATALOG.find((a) => a.type === "shipping_zone");
  assert.equal(waiting?.name, "작업대기");
  assert.equal(done?.name, "작업완료");
  assert.equal(hazard?.name, "구획");
  for (const z of [waiting, done, hazard]) {
    assert.equal(z.shape, "zone");
    assert.equal(z.w % GRID_MM, 0);
    assert.equal(z.h % GRID_MM, 0);
    assert.equal(hasBgToggle(z), true);
    assert.equal(getZoneShowBg(z), false);
  }
  assert.equal(hasBgToggle(shipping), true);
  assert.equal(getZoneShowBg(shipping), true);

  // 2) Label alignment & background visibility encode cleanly into note & survive server normalizeFloorPlanLayout
  const noteLeftShow = encodeZoneNote("1라인 대기", "left", true, waiting);
  assert.equal(cleanZoneNote(noteLeftShow), "1라인 대기");
  assert.equal(getZoneLabelAlign({ note: noteLeftShow }), "left");
  assert.equal(getZoneShowBg({ type: "work_waiting_zone", note: noteLeftShow }), true);
  const saved = normalizeFloorPlanLayout({
    cols: 20,
    rows: 16,
    items: [
      { id: "z-wait", type: "work_waiting_zone", name: "작업대기", x: 910, y: 910, w: 6 * GRID_MM, h: 4 * GRID_MM, z: 100, angle: 0, color: "#EA580C", shape: "zone", note: noteLeftShow },
      { id: "z-done", type: "work_done_zone", name: "작업완료", x: 4550, y: 910, w: 6 * GRID_MM, h: 4 * GRID_MM, z: 100, angle: 0, color: "#059669", shape: "zone", note: encodeZoneNote("", "center", false, done) },
      { id: "z-haz", type: "hazard_zone", name: "구획", x: 910, y: 3640, w: 6 * GRID_MM, h: 4 * GRID_MM, z: 100, angle: 0, color: "#EAB308", shape: "zone", note: encodeZoneNote("", "right", false, hazard) },
      { id: "z-ship", type: "shipping_zone", name: "출고 대기 구역", x: 4550, y: 3640, w: 6 * GRID_MM, h: 4 * GRID_MM, z: 120, angle: 0, color: "#2563EB", shape: "zone", note: encodeZoneNote("", "center", false, shipping) }
    ]
  });
  assert.equal(getZoneLabelAlign(saved.items[0]), "left");
  assert.equal(getZoneShowBg(saved.items[0]), true);
  assert.equal(getZoneLabelAlign(saved.items[1]), "center");
  assert.equal(getZoneShowBg(saved.items[1]), false);
  assert.equal(getZoneLabelAlign(saved.items[2]), "right");
  assert.equal(getZoneShowBg(saved.items[2]), false);
  assert.equal(getZoneShowBg(saved.items[3]), false);

  // 3) 3D scene builds 4-strip taped floor pads, honors background visibility toggle, and renders left/center/right floor labels
  const cam = createCamera(saved, 960, 640, { yaw: -40, tilt: 54 }, 1.1);
  const { floorPads } = buildSceneGeometry(saved, cam, doorOpenings);
  const padWait = floorPads.find((p) => p.itemId === "z-wait");
  const padDone = floorPads.find((p) => p.itemId === "z-done");
  const padHaz = floorPads.find((p) => p.itemId === "z-haz");
  assert.equal(padWait?.kind, "taped-zone");
  assert.equal(padWait.strips.length, 4);
  assert.equal(padWait.isHazard, false);
  assert.ok(padWait.fill, "배경색 보이기 설정 시 3D 내부 채움이 표시되어야 합니다");
  assert.equal(padWait.label?.align, "left");
  assert.equal(padDone?.kind, "taped-zone");
  assert.equal(padDone.fill, null, "작업완료 영역은 기본(숨기기)에서 3D 바탕색이 없어야 합니다");
  assert.equal(padDone.label?.align, "center");
  assert.equal(padHaz?.kind, "taped-zone");
  assert.equal(padHaz.isHazard, true);
  assert.equal(padHaz.fill, null, "구획 영역은 기본(숨기기)에서 3D 바탕색 없이 테이핑 선만 표시되어야 합니다");
  assert.ok(padHaz.strips.every((s) => s.hazardStripes.length > 4), "구획 영역은 4면 모두 검정·노랑 사선 테이핑이 생성되어야 합니다");
  assert.equal(padHaz.label?.align, "right");

  // 4) Print SVG respects background toggle & left/center/right text anchors
  const printHtml = buildPrintDocumentHtml(saved);
  assert.match(printHtml, /fill="none" stroke="url\(#fpHazardTape\)"/);
  assert.match(printHtml, /fill="none" stroke="#059669"/);
  assert.match(printHtml, /text-anchor="start"[^>]*>작업대기/);
  assert.match(printHtml, /text-anchor="middle"[^>]*>작업완료/);
  assert.match(printHtml, /text-anchor="end"[^>]*>구획/);
});

test("테이프 두께는 mm 단위로 저장하고 3D·인쇄에서 네임택 크기를 변경하지 않는다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const fp = sandbox.SeungjinFloorPlan;
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;
  for (const type of ["work_waiting_zone", "work_done_zone", "hazard_zone"]) {
    const spec = fp.ASSET_CATALOG.find(a => a.type === type);
    const item = { ...spec, id: "test", x: 455, y: 455, w: 1014, h: 897, angle: 0, labelPosition: "top", labelSize: 50 };
    const layout = { cols: 12, rows: 12, items: [item] };
    const camera = createCamera(layout, 960, 640, { yaw: 35, tilt: 45 }, 2);
    const pad = plan => buildSceneGeometry(plan, camera, fp.doorOpenings).floorPads[0];
    const initial = pad(layout);
    assert.ok(!Object.hasOwn(normalizeFloorPlanLayout(layout).items[0], "tapeWidthMm"));
    for (const [width, expected] of [[1, 1], [20, 20], [50, 50], [100.7, 101], [900, 448]]) {
      const input = { ...layout, items: [{ ...item, tapeWidthMm: width }] };
      const saved = normalizeFloorPlanLayout(input);
      const reloaded = fp.sanitizeLayout(saved);
      assert.equal(saved.items[0].tapeWidthMm, expected);
      assert.equal(fp.sanitizeLayout(input).items[0].tapeWidthMm, expected);
      const result = pad(reloaded);
      assert.equal(result.strips.length, 4);
      const edge = camera.project(item.x, item.y + expected, 3);
      assert.ok(Math.abs(result.strips[0].pts[3].y - edge.y) < 1e-6);
      assert.equal(result.label.badgeH, initial.label.badgeH);
      assert.equal(result.label.badgeW, initial.label.badgeW);
      assert.equal(result.label.oy, camera.project(item.x + item.w / 2, item.y + expected / 2, 4.5).y);
      assert.ok(fp.buildPrintDocumentHtml(reloaded).includes(`stroke-width="${(expected / 455 * 28).toFixed(3)}"`));
    }
    for (const raw of [0, null, -5, "invalid"]) {
      const reset = normalizeFloorPlanLayout({ ...layout, items: [{ ...item, tapeWidthMm: raw }] });
      assert.ok(!Object.hasOwn(reset.items[0], "tapeWidthMm"));
    }
    const other = normalizeFloorPlanLayout({ ...layout, items: [{ ...item, type: "custom_zone", tapeWidthMm: 25 }] });
    assert.ok(!Object.hasOwn(other.items[0], "tapeWidthMm"));
  }
});

test("2D 네임택은 글꼴 기준선을 고정하고 배경과 글자를 함께 축소한다", () => {
  const rules = fpCss.slice(fpCss.indexOf('.fp-item[data-taped-zone="true"] .fp-item-label {'),
    fpCss.indexOf('.fp-item[data-shape="entry"] {'));
  const name = rules.match(/\.fp-item-name\s*\{([^}]+)\}/)?.[1] || "";
  assert.match(name, /font-size:\s*40px;/);
  assert.doesNotMatch(name, /--fp-zone-label-scale/);
  assert.match(rules, /--tag-scale:\s*calc\(var\(--fp-zone-label-scale, 1\) \/ 4\)/);
  assert.match(rules, /transform:\s*translate\(-50%, -50%\) scale\(var\(--tag-scale\)\)/);
  assert.equal(rules.match(/rotate\(-90deg\) scale\(var\(--tag-scale\)\)/g)?.length, 2);
});

test("세 테이핑 영역의 네임택 위치 5가지와 크기는 저장·재열기·3D·인쇄에 반영된다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const fp = sandbox.SeungjinFloorPlan;
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;
  const names = ["work_waiting_zone", "work_done_zone", "hazard_zone"];
  const positions = ["top", "bottom", "left", "right", "center"];
  const memo = "메".repeat(300);
  for (const type of names) {
    const spec = fp.ASSET_CATALOG.find((item) => item.type === type);
    for (const position of positions) {
      const item = { ...spec, id: "tape", name: "네임택", x: 455, y: 455, w: 1820, h: 910,
        angle: 0, note: memo, labelPosition: position, labelSize: 50 };
      const saved = normalizeFloorPlanLayout({ cols: 20, rows: 20, items: [item] });
      const reloaded = fp.sanitizeLayout(saved);
      const actual = reloaded.items[0];
      assert.equal(fp.getZoneLabelPosition(actual), position);
      assert.equal(fp.getZoneLabelSize(actual), 50);
      assert.equal(actual.note, memo);
      const camera = createCamera(reloaded, 960, 640, { yaw: -40, tilt: 54 }, 1);
      const label = buildSceneGeometry(reloaded, camera, fp.doorOpenings).floorPads[0].label;
      assert.equal(label.position, position);
      assert.equal(label.sizeScale, 0.5);
      const inset = Math.max(70, Math.min(110, item.h * 0.085)) / 2;
      const anchor = fp.zoneLabelAnchor(position, item.w, item.h, inset);
      const expected = camera.project(item.x + anchor.x, item.y + anchor.y, 4.5);
      assert.ok(Math.abs(label.ox - expected.x) < 0.0001 && Math.abs(label.oy - expected.y) < 0.0001);
      const larger = { ...reloaded, items: [{ ...actual, labelSize: 150 }] };
      const big = buildSceneGeometry(larger, camera, fp.doorOpenings).floorPads[0].label;
      assert.equal(big.badgeW, label.badgeW * 3);
      assert.equal(big.badgeH, label.badgeH * 3);
      const reflected = { ...reloaded, items: [{ ...actual, flipX: true, flipY: true }] };
      const reflectedTag = buildSceneGeometry(reflected, camera, fp.doorOpenings).floorPads[0].label;
      assert.equal(reflectedTag.ox, label.ox);
      assert.equal(reflectedTag.oy, label.oy);
      const print = fp.buildPrintDocumentHtml(reloaded);
      assert.match(print, /font-size="4.75"[^>]*>네임택/);
      assert.equal(print.includes('rotate(-90)"'), position === "left" || position === "right");
    }
  }
  const legacy = fp.sanitizeLayout({ cols: 8, rows: 8, items: [
    { id: "old", type: "work_waiting_zone", name: "기존", x: 0, y: 0, w: 910, h: 455, note: "보관 [[align:right]]" }
  ] }).items[0];
  assert.equal(fp.getZoneLabelPosition(legacy), "bottom-right");
  assert.equal(legacy.labelPosition, undefined);
  assert.equal(fp.getZoneLabelSize(legacy), 100);
  const invalid = normalizeFloorPlanLayout({ cols: 8, rows: 8, items: [
    { ...legacy, labelPosition: "invalid", labelSize: 999 }
  ] }).items[0];
  assert.equal(invalid.labelPosition, undefined);
  assert.equal(invalid.labelSize, 200);
});

test("가벽과 파티션의 짧은 변은 회전과 격자에 관계없이 20mm까지 조절된다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const { computeEdgeResize, ASSET_CATALOG, GRID_MM, QUARTER_GRID_MM } = sandbox.SeungjinFloorPlan;
  for (const type of ["partition", "office_partition"]) {
    const spec = ASSET_CATALOG.find(item => item.type === type);
    assert.equal(spec.h, 150);
    for (const angle of [0, 35, 90, 180, 270]) {
      const rad = angle * Math.PI / 180;
      for (const step of [GRID_MM, QUARTER_GRID_MM]) {
        const item = { ...spec, x: 2000, y: 2000, angle };
        for (const delta of [113, 130, 200]) {
          const expected = Math.max(20, 150 - delta);
          const h = computeEdgeResize(item, "s", delta * Math.sin(rad), -delta * Math.cos(rad), 12000, 12000, step);
          assert.equal(h.h, expected);
          assert.equal(h.w, spec.w);
          const v = computeEdgeResize({ ...item, w: spec.h, h: spec.w }, "w", delta * Math.cos(rad), delta * Math.sin(rad), 12000, 12000, step);
          assert.equal(v.w, expected);
          assert.equal(v.h, spec.w);
          assert.equal(computeEdgeResize(h, "e", 455, 0, 12000, 12000, step).h, expected);
        }
      }
    }
  }
});

test("20mm 파티션과 가벽의 저장·재열기 및 다른 설비의 150mm 제한 유지", async () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const { sanitizeLayout, ASSET_CATALOG } = sandbox.SeungjinFloorPlan;
  const items = [];
  for (const type of ["office_partition", "partition", "silk_printer"]) {
    const spec = ASSET_CATALOG.find(item => item.type === type);
    for (const size of [1, 19, 20, 21, 149, 150]) {
      for (const [w,h] of [[size, 2730], [2730, size]]) {
        items.push({ ...spec, id: String(items.length), w, h, x: 455, y: 455, angle: 90 });
      }
    }
  }
  const layout = { cols: 32, rows: 22, items };
  let record;
  const db = async (_, init) => {
    if (init?.body) record = JSON.parse(init.body);
    return [record];
  };
  await saveFloorPlan(db, { layout, revision: "7fb333e5-7092-4142-9bd3-b9da586e301c" });
  const saved = (await readFloorPlan(db)).layout;
  for (const result of [sanitizeLayout(layout), saved, sanitizeLayout(saved)]) {
    result.items.forEach(({ w, h }, i) => {
      const min = items[i].type === "silk_printer" ? 150 : 20;
      assert.equal(w, Math.max(min, items[i].w));
      assert.equal(h, Math.max(min, items[i].h));
    });
  }
});

test("2D 겹침 순서는 선택 그룹의 상대 순서를 보존하고 잠긴 항목은 이동 대상에서 제외한다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const { layerItems, moveLayers } = sandbox.SeungjinFloorPlan;
  const items = ["swing_door", "custom_zone", "hazard_zone", "pillar", "work_waiting_zone", "room"]
    .map((type, id) => ({ type, id: String(id), locked: id === 3 }));
  const ids = rows => rows.map(it => it.id).join("");
  const ordered = layerItems({ items });
  assert.equal(ids(ordered), "241350");
  const move = (selected, action) => ids(moveLayers(ordered, new Set(selected), action));
  assert.equal(move("413", "raise"), "234150");
  assert.equal(move("413", "lower"), "412350");
  assert.equal(move("413", "front"), "235041");
  assert.equal(move("413", "back"), "412350");
  assert.equal(move("3", "front"), ids(ordered));
  assert.equal(move("0", "raise"), ids(ordered));
  assert.equal(move("2", "lower"), ids(ordered));
  assert.equal(ids(ordered), "241350");
  assert.equal(ids(items), "012345");
});

test("겹침 순서 저장·재열기·인쇄 시 삭제된 ID와 중복을 제거하고 새 항목을 맨 앞에 놓는다", async () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const { sanitizeLayout, buildPrintDocumentHtml } = sandbox.SeungjinFloorPlan;
  const items = ["hazard_zone", "custom_zone", "work_done_zone"].map((type, i) => ({
    id: String(i), name: ["A", "보관", "완료"][i], type, shape: "zone", x: 0, y: 0, w: 1300, h: 1800
  }));
  const legacy = { cols: 20, rows: 20, items };
  for (const clean of [normalizeFloorPlanLayout, sanitizeLayout]) {
    assert.equal(clean(legacy).layerOrder, undefined);
    assert.equal(clean({ ...legacy, layerOrder: "bad" }).layerOrder, undefined);
    assert.equal(clean({ ...legacy, items: [], layerOrder: ["0"] }).layerOrder, undefined);
  }
  const layout = { ...legacy, layerOrder: ["1", "deleted", "1", "0"] };
  let row;
  const db = async (_, init) => {
    if (init?.body) row = JSON.parse(init.body);
    return [row];
  };
  await saveFloorPlan(db, { layout, revision: "7fb333e5-7092-4142-9bd3-b9da586e301c" });
  const saved = (await readFloorPlan(db)).layout;
  for (const result of [sanitizeLayout(layout), saved, sanitizeLayout(saved)]) {
    assert.equal(result.layerOrder.join(","), "1,0,2");
    assert.equal(result.items.map(it => it.id).join(","), "0,1,2");
    const svg = buildPrintDocumentHtml(result);
    const positions = ["보관", "A", "완료"].map(label => svg.indexOf(">" + label + "</text>"));
    assert.ok(positions[0] >= 0 && positions[0] < positions[1] && positions[1] < positions[2]);
  }
});

test("모든 애셋의 이름 표시 설정은 저장·재열기와 인쇄에 반영되고 기존 이름은 보존된다", async () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const { ASSET_CATALOG, sanitizeLayout, buildPrintDocumentHtml } = sandbox.SeungjinFloorPlan;
  const items = ASSET_CATALOG.map((spec, i) => ({
    ...spec, id: String(i), name: "이름-" + spec.type, x: 0, y: 0, angle: 0
  }));
  const legacy = { cols: 48, rows: 32, items };
  for (const clean of [sanitizeLayout, normalizeFloorPlanLayout]) {
    assert.ok(clean(legacy).items.every(it => !("showName" in it)));
    assert.ok(clean({ ...legacy, items: items.map(it => ({ ...it, showName: "false" })) })
      .items.every(it => !("showName" in it)));
  }
  assert.doesNotMatch(buildPrintDocumentHtml(legacy), />이름-swing_door</);
  let row;
  const db = async (_, init) => {
    if (init?.body) row = JSON.parse(init.body);
    return [row];
  };
  for (const showName of [false, true]) {
    const layout = { ...legacy, items: items.map(it => ({ ...it, showName })) };
    await saveFloorPlan(db, { layout, revision: "7fb333e5-7092-4142-9bd3-b9da586e301c" });
    const loaded = sanitizeLayout((await readFloorPlan(db)).layout);
    const svg = buildPrintDocumentHtml(loaded);
    assert.equal(loaded.items.length, items.length);
    loaded.items.forEach((it, i) => {
      assert.equal(it.showName, showName);
      assert.equal(it.name, items[i].name);
      assert.equal(svg.includes(">" + it.name + "<"), showName, it.type);
    });
  }
});

test("3D 네임택을 숨겨도 테이프와 선택 영역은 유지된다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const { ASSET_CATALOG, doorOpenings } = sandbox.SeungjinFloorPlan;
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;
  const items = ASSET_CATALOG.filter(it => ["work_waiting_zone", "work_done_zone", "hazard_zone"].includes(it.type))
    .map((it, i) => ({ ...it, id: String(i), x: 100, y: i * 2000, angle: 0, showName: false, tapeWidthMm: 50 }));
  const plan = { cols: 25, rows: 18, items };
  const camera = createCamera(plan, 960, 640, { yaw: -40, tilt: 54 }, 1.1);
  const { floorPads, labelAnchors } = buildSceneGeometry(plan, camera, doorOpenings);
  assert.equal(floorPads.length, 3);
  for (const pad of floorPads) {
    assert.equal(pad.label, null);
    assert.equal(pad.strips.length, 4);
    assert.ok(labelAnchors.some(a => a.item.id === pad.itemId));
  }
});

test("잠긴 애셋은 2D·3D 뷰포트에 자물쇠 아이콘을 표시하지 않고 속성창에서만 잠금 상태를 제어한다", () => {
  assert.match(fpCss, /\.fp-item\.is-locked \+ \.fp-lock\s*\{[^}]*display:\s*none\s*!important/);
  assert.doesNotMatch(fpCss, /\.fp-item:is\([^)]*\.is-locked[^)]*\)\s*\+\s*\.fp-lock/);
  assert.match(fpJs, /\$\{item\.locked \? "" : lockButton\(item, `left:\$\{lockX\}px;top:\$\{lockY\}px`\)\}/);
  assert.doesNotMatch(fpJs, /class="fp-3d-label">\$\{item\.locked \? lockIcon\(true\)/);
  assert.match(fpJs, /선택 항목 속성[\s\S]*?\$\{lockButton\(item\)\}/);
});

test("카트 라인은 꼭짓점·박스 1/4·격자 1/4 스냅과 Shift 일직선 고정, 서버 저장·인쇄·3D 테이프 렌더링을 지원한다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const fp = sandbox.SeungjinFloorPlan;
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;

  const floorW = 32 * fp.GRID_MM;
  const floorH = 22 * fp.GRID_MM;
  const machine = {
    id: "m-1",
    type: "silk_printer",
    name: "실크 1호기",
    x: 1820,
    y: 910,
    w: 1365,
    h: 910,
    z: 1500,
    angle: 0,
    shape: "machine"
  };

  // 1) Asset corner snap (priority over 1/4)
  const cornerHit = fp.snapCartLinePoint(1850, 935, {
    items: [machine],
    floorW,
    floorH,
    cornerRadiusMm: 140,
    quarterRadiusMm: 115
  });
  assert.equal(cornerHit.x, 1820);
  assert.equal(cornerHit.y, 910);
  assert.equal(cornerHit.kind, "corner");

  // 2) Asset box edge 1/4 snap (top edge: x = 1820 + 1365 * 0.25 = 2161, y = 910)
  const quarterHit = fp.snapCartLinePoint(2175, 925, {
    items: [machine],
    floorW,
    floorH,
    cornerRadiusMm: 140,
    quarterRadiusMm: 115
  });
  assert.equal(quarterHit.x, Math.round(1820 + 1365 * 0.25));
  assert.equal(quarterHit.y, 910);
  assert.equal(quarterHit.kind, "box-quarter");

  // 3) Floor grid 1/4 snap in open space (455 / 4 = 113.75mm)
  const gridQHit = fp.snapCartLinePoint(5012, 4110, {
    items: [machine],
    floorW,
    floorH
  });
  assert.equal(gridQHit.kind, "grid-quarter");
  assert.equal(gridQHit.x, Math.round(Math.round(5012 / fp.QUARTER_GRID_MM) * fp.QUARTER_GRID_MM));
  assert.equal(gridQHit.y, Math.round(Math.round(4110 / fp.QUARTER_GRID_MM) * fp.QUARTER_GRID_MM));

  // 4) Shift straight-line horizontal & vertical lock
  const prev = { x: 1820, y: 910 };
  const shiftH = fp.snapCartLinePoint(3210, 1080, {
    items: [machine],
    floorW,
    floorH,
    prevPoint: prev,
    shiftKey: true
  });
  assert.equal(shiftH.axis, "h");
  assert.equal(shiftH.y, 910);
  // Snaps horizontally to machine's top-right corner x = 1820 + 1365 = 3185!
  assert.equal(shiftH.x, 3185);
  assert.equal(shiftH.kind, "corner");

  const shiftV = fp.snapCartLinePoint(1950, 2900, {
    items: [machine],
    floorW,
    floorH,
    prevPoint: prev,
    shiftKey: true
  });
  assert.equal(shiftV.axis, "v");
  assert.equal(shiftV.x, 1820);

  // 5) Server normalization + horizontal edge line preservation (no boundary drift)
  const edgeLine = {
    id: "cl-edge",
    type: "cart_line",
    name: "카트 라인 1",
    shape: "line",
    x: 0,
    y: floorH,
    w: 2730,
    h: 20,
    color: "#2563EB",
    tapeWidthMm: 50,
    lineStyle: "hazard",
    points: [{ x: 910, y: 0 }, { x: 3640, y: 0 }]
  };
  const saved = normalizeFloorPlanLayout({ cols: 32, rows: 22, items: [edgeLine] });
  assert.equal(saved.items.length, 1);
  const normLine = saved.items[0];
  assert.equal(normLine.shape, "line");
  assert.equal(normLine.lineStyle, "hazard");
  assert.equal(normLine.tapeWidthMm, 50);
  assert.equal(normLine.x + normLine.points[0].x, 910);
  assert.equal(normLine.y + normLine.points[0].y, floorH);
  assert.equal(normLine.x + normLine.points[1].x, 3640);
  assert.equal(normLine.y + normLine.points[1].y, floorH);

  // Invalid cart line (< 2 points) rejected by server
  assert.throws(
    () => normalizeFloorPlanLayout({ cols: 32, rows: 22, items: [{ ...edgeLine, points: [{ x: 0, y: 0 }] }] }),
    /2개 이상/
  );

  // 6) Multi-segment L-shaped cart line renders in Print SVG & 3D floorPads
  const lLine = {
    id: "cl-l",
    type: "cart_line",
    name: "메인 카트 동선",
    shape: "line",
    x: 910,
    y: 910,
    w: 2730,
    h: 1820,
    color: "#2563EB",
    tapeWidthMm: 60,
    lineStyle: "solid",
    showName: true,
    points: [{ x: 0, y: 0 }, { x: 2730, y: 0 }, { x: 2730, y: 1820 }]
  };
  const printHtml = fp.buildPrintDocumentHtml({ cols: 32, rows: 22, items: [lLine] });
  assert.match(printHtml, /<polyline points="/);
  assert.match(printHtml, />메인 카트 동선</);

  const plan3d = fp.sanitizeLayout({ cols: 32, rows: 22, items: [lLine] });
  const camera = createCamera(plan3d, 960, 640, { yaw: -40, tilt: 54 }, 1.1);
  const { floorPads, labelAnchors } = buildSceneGeometry(plan3d, camera, fp.doorOpenings);
  const cartPad = floorPads.find((p) => p.itemId === "cl-l");
  assert.equal(cartPad?.kind, "taped-zone");
  assert.equal(cartPad?.zoneType, "cart_line");
  assert.equal(cartPad?.strips.length, 2);
  assert.equal(cartPad?.label?.text, "메인 카트 동선");
  const cartAnchor = labelAnchors.find((a) => a.item.id === "cl-l");
  assert.equal(cartAnchor?.stripPolys?.length, 2);
});

test("라벨작업기는 배치 후 치수와 반전을 보존하고 저장한 이름으로 인쇄한다", async () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const api = sandbox.SeungjinFloorPlan;
  const spec = api.ASSET_CATALOG.find(a => a.type === "labeler");
  assert.equal(spec.name, "라벨작업기");
  assert.equal(spec.category, "machine");
  assert.deepEqual([spec.w, spec.h, spec.z], [1365, 910, 1820]);
  assert.ok(api.build3dModelParts(spec, 90, 60, 120).length > 5);
  const item = { ...spec, id: "label-1", name: "라벨작업기 2", x: 910, y: 910,
    w: 1550, h: 830, z: 1650, angle: 90, flipX: true };
  let record;
  const db = async (_, init) => {
    if (init?.body) record = JSON.parse(init.body);
    return [record];
  };
  await saveFloorPlan(db, {
    layout: { cols: 15, rows: 12, items: [item] }, revision: "e5513dc7-9072-4403-8a34-812533743690"
  });
  const restored = api.sanitizeLayout((await readFloorPlan(db)).layout);
  for (const key of ["type", "name", "w", "h", "z", "angle", "flipX", "shape"]) {
    assert.equal(restored.items[0][key], item[key], key);
  }
  assert.match(api.buildPrintDocumentHtml(restored), /라벨작업기 2/);
});

test("라벨작업기 회전과 반전 시 투명 가이드, 라벨 롤과 뒷판의 앞뒤 순서가 바뀐다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;
  const spec = sandbox.SeungjinFloorPlan.ASSET_CATALOG.find(a => a.type === "labeler");
  for (const angle of [0, 90, 180, 270]) {
    for (const flipY of [true, false]) {
      const item = { ...spec, id: "labeler", angle, flipY, x: 910, y: 910 };
      const layout = { cols: 12, rows: 12, items: [item] };
      const cam = createCamera(layout, 800, 500, { yaw: -40, tilt: 55 }, 2);
      const scene = buildSceneGeometry(layout, cam);
      const parts = scene.primitives;
      const guide = parts.findIndex(p => p.kind === "wheel" && p.fill);
      const roll = parts.findIndex(p => p.kind === "cylinder" && p.color === "#faf7ed");
      const back = parts.findIndex(p => p.kind === "cylinder" && p.color === "#969a9d");
      assert.ok(Math.min(guide, roll, back) >= 0);
      const front = (angle === 0 || angle === 90) !== flipY;
      assert.ok(front ? guide > roll && roll > back : guide < roll && roll < back);
      assert.ok(parts.every(p => Number.isFinite(p.sortKey) && p.itemId === item.id));
      const web = parts.find(p => p.textures?.bottom);
      assert.ok(web.pts[7].rz > web.pts[3].rz);
      assert.equal(scene.shadows.length, 1);
      assert.equal(scene.labelAnchors.length, 1);
    }
  }
});

test("라벨작업기 전용 재질은 처음 배치할 때 한 번 불러오고 조작반과 라벨지에 적용한다", async () => {
  const { layout, images, draw, calls } = textureScene();
  draw(-40);
  assert.equal(images.length, 0);
  layout.items.push({ id: "label", type: "labeler", name: "라벨작업기", w: 1365, h: 910, z: 1820, x: 1300, y: 1800 });
  draw(-40);
  assert.equal(images[0].src, "https://example.org/app/assets/labeler-uv-v1.svg");
  images[0].onload();
  await Promise.resolve();
  draw(-40);
  for (const x of [2, 262, 464]) assert.ok(calls.some(([img, u, v]) => img === images[0] && u === x && v === 2));
  draw(140);
  assert.equal(images.length, 1);
});

test("박가루 작업대는 긴 변 3칸마다 독립된 상판, 매트, 조명과 다리를 추가한다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const api = sandbox.SeungjinFloorPlan;
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;
  const spec = api.ASSET_CATALOG.find(a => a.type === "powder_bench");
  assert.deepEqual([spec.name, spec.w, spec.h, spec.z], ["박가루 작업대", 1365, 910, 1600]);
  for (const [length, n] of [[1365, 1], [2729, 1], [2730, 2], [4094, 2], [4095, 3], [5460, 4], [150, 1]]) {
    for (const vertical of [false, true]) {
      const depth = Math.min(length, 910);
      const item = { ...spec, id: "bench", x: 455, y: 455, angle: 90, flipX: true,
        w: vertical ? depth : length, h: vertical ? length : depth };
      const model = api.buildPowderBenchParts(item);
      assert.equal(model.modules.length, n);
      for (const station of model.modules) {
        for (const role of ["deck", "lamp", "hood", "mat", "shelf"]) {
          assert.equal(station.filter(p => p.role === role).length, 1, role);
        }
        assert.equal(station.filter(p => p.role === "leg").length, 4);
        const mat = station.find(p => p.role === "mat");
        if (length >= 1365) assert.equal(vertical ? mat.h : mat.w, 680);
        for (const p of station) {
          assert.ok(p.w > 0 && p.h > 0 && p.zh > 0 && p.x >= 0 && p.y >= 0 && p.z0 >= 0);
          assert.ok(p.x + p.w <= item.w + 1e-6 && p.y + p.h <= item.h + 1e-6 && p.z0 + p.zh <= item.z + 1e-6);
        }
      }
      const layout = { cols: 40, rows: 40, items: [item] };
      const scene = buildSceneGeometry(layout, createCamera(layout, 960, 640, { yaw: -40, tilt: 54 }, 1));
      assert.equal(scene.primitives.filter(p => p.kind === "box" && p.color === "#478fc5").length, n);
      assert.equal(scene.primitives.filter(p => p.kind === "cylinder" && p.color === "#e0eaf2").length, n);
      assert.equal(scene.labelAnchors.length, 1);
      assert.equal(scene.shadows.length, 1);
    }
  }
});

test("세로로 늘린 박가루 작업대는 하나로 저장되고 인쇄 시 세 대가 보인다", async () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const api = sandbox.SeungjinFloorPlan;
  const spec = api.ASSET_CATALOG.find(a => a.type === "powder_bench");
  const item = { ...spec, id: "bench", name: "박가루 A", w: 910, h: 4095, x: 2275, y: 2275, angle: 90, flipX: true };
  let record;
  const db = async (_, init) => {
    if (init?.body) record = JSON.parse(init.body);
    return [record];
  };
  await saveFloorPlan(db, {
    layout: { cols: 30, rows: 30, items: [item] }, revision: "e5513dc7-9072-4403-8a34-812533743690"
  });
  const restored = api.sanitizeLayout((await readFloorPlan(db)).layout);
  assert.equal(restored.items.length, 1);
  for (const key of ["type", "name", "w", "h", "z", "angle", "flipX"]) assert.equal(restored.items[0][key], item[key], key);
  assert.equal(api.powderBenchLayout(restored.items[0]).count, 3);
  assert.equal((api.buildPrintDocumentHtml(restored).match(/data-fp-station=/g) || []).length, 3);
});

test("에어컨 2호기는 배치한 치수와 방향으로 저장되고 인쇄물에 송풍구가 표시된다", async () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const api = sandbox.SeungjinFloorPlan;
  const spec = api.ASSET_CATALOG.find(a => a.type === "air_conditioner_2");
  assert.deepEqual([spec.category, spec.name, spec.w, spec.h, spec.z], ["utility", "에어컨 2호기", 910, 455, 2100]);
  assert.match(api.build3dModelParts(spec, 90, 45, 210).join(""), /ac-cabinet/);
  const item = { ...spec, id: "ac2", x: 910, y: 910, w: 850, h: 550, z: 1950, angle: 90, flipY: true, showName: true };
  let record;
  const db = async (_, init) => {
    if (init?.body) record = JSON.parse(init.body);
    return [record];
  };
  await saveFloorPlan(db, {
    layout: { cols: 12, rows: 14, items: [item] }, revision: "e5513dc7-9072-4403-8a34-812533743690"
  });
  const restored = api.sanitizeLayout((await readFloorPlan(db)).layout);
  for (const key of ["type", "name", "w", "h", "z", "angle", "flipY", "showName"]) {
    assert.equal(restored.items[0][key], item[key], key);
  }
  const print = api.buildPrintDocumentHtml(restored);
  assert.match(print, /fp-ac-plan[^]*?scale\(1 -1\)/);
  assert.match(print, /에어컨 2호기/);
  restored.items[0].showName = false;
  const hidden = api.buildPrintDocumentHtml(restored);
  assert.doesNotMatch(hidden, /에어컨 2호기/);
  assert.match(hidden, /fp-ac-plan/);
});

test("에어컨 2호기 재질은 한 번만 로드하고 회전과 반전 시 앞면과 뒷면을 구분한다", async () => {
  const { layout, images, draw, calls } = textureScene();
  draw(34);
  assert.equal(images.length, 0);
  const unit = { id: "ac2", type: "air_conditioner_2", name: "에어컨 2호기", w: 910, h: 455, z: 2100, x: 1800, y: 2000 };
  layout.items.push(unit);
  draw(34);
  assert.equal(images[0].src, "https://example.org/app/assets/ac-2-uv-v1.svg");
  images[0].onload();
  await Promise.resolve();
  for (const [yaw, angle, flipY, front] of [[34, 0, false, true], [145, 0, false, false], [145, 0, true, true], [34, 180, false, false]]) {
    calls.length = 0;
    layout.items[0] = { ...unit, angle, flipY };
    draw(yaw);
    const seen = (x, y) => calls.some(([image, u, v]) => image === images[0] && u === x && v === y);
    assert.equal(seen(0, 0), front);
    assert.equal(seen(908, 60), !front);
    assert.ok(seen(908, 0));
  }
  assert.equal(images.length, 1);
});

test("새 컴프레셔와 기존 컴프레셔 / 집진기는 한 도면에 별도로 저장된다", async () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const api = sandbox.SeungjinFloorPlan;
  const legacy = api.ASSET_CATALOG.find(a => a.type === "compressor");
  const spec = api.ASSET_CATALOG.find(a => a.type === "screw_compressor");
  assert.deepEqual([legacy.name, legacy.w, legacy.h, legacy.z], ["컴프레셔 / 집진기", 910, 910, 1300]);
  assert.deepEqual([spec.category, spec.name, spec.w, spec.h, spec.z], ["utility", "컴프레셔", 1365, 910, 1820]);
  assert.match(api.build3dModelParts(spec, 90, 60, 120).join(""), /data-tone="compressor"/);
  const items = [
    { ...legacy, name: "집진기 A", id: "old", x: 0, y: 0, angle: 0, locked: true },
    { ...spec, id: "new", x: 1820, y: 1820, w: 1500, h: 940, z: 1750, angle: 90, flipX: true, showName: false }
  ];
  let record;
  const db = async (_, init) => {
    if (init?.body) record = JSON.parse(init.body);
    return [record];
  };
  await saveFloorPlan(db, {
    layout: { cols: 20, rows: 20, items }, revision: "e5513dc7-9072-4403-8a34-812533743690"
  });
  const restored = api.sanitizeLayout((await readFloorPlan(db)).layout);
  assert.equal(restored.items.length, 2);
  for (const item of items) {
    const saved = restored.items.find(it => it.id === item.id);
    for (const key of ["type", "name", "w", "h", "z", "angle", "x", "y", "color"]) assert.equal(saved[key], item[key], key);
  }
  assert.ok(restored.items[0].locked);
  const print = api.buildPrintDocumentHtml(restored);
  assert.equal((print.match(/fp-compressor-plan/g) || []).length, 1);
  assert.match(print, /scale\(-1 1\)/);
  assert.doesNotMatch(print, /컴프레셔/);
});

test("컴프레셔 덕트의 굽은 부분이 회전과 반전 후에도 연결되고 설정 높이를 지킨다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;
  const spec = sandbox.SeungjinFloorPlan.ASSET_CATALOG.find(it => it.type === "screw_compressor");
  for (const angle of [0, 90, 180, 270]) {
    for (const flipY of [true, false]) {
      const item = { ...spec, id: "unit", angle, flipY, x: 910, y: 910 };
      const layout = { cols: 12, rows: 12, items: [item] };
      const cam = createCamera(layout, 800, 500, { yaw: -42, tilt: 66 }, flipY ? 1 : 4);
      const scene = buildSceneGeometry(layout, cam);
      const duct = scene.primitives.filter(p => p.axis === "duct");
      assert.ok(duct.length >= 10);
      const ends = new Set(duct.map(p => p.pB));
      assert.equal(duct.filter(p => !ends.has(p.pA)).length, 1);
      const height = cam.project(0, 0, item.z).rz;
      const points = duct.flatMap(p => [...p.pA, ...p.pB]);
      assert.ok(points.every(p => Number.isFinite(p.x + p.y) && p.rz <= height + 1e-6));
      assert.ok(Math.abs(Math.max(...points.map(p => p.rz)) - height) < 1e-6);
      assert.equal(scene.labelAnchors.length, 1);
      assert.equal(scene.shadows.length, 1);
    }
  }
});

test("컴프레셔는 전용 재질을 한 번만 읽고 반전 여부와 시점에 맞는 조작반을 그린다", async () => {
  const { layout, images, draw, calls } = textureScene();
  const unit = { id: "c", type: "compressor", name: "기존", w: 1365, h: 910, z: 1820, x: 1450, y: 1800 };
  layout.items.push(unit);
  draw(-42);
  assert.equal(images.length, 0);
  layout.items[0] = { ...unit, type: "screw_compressor" };
  draw(-42);
  assert.equal(images[0].src, "https://example.org/app/assets/compressor-uv-v1.svg");
  images[0].onload();
  await Promise.resolve();
  for (const [yaw, flipX, x, y] of [[-42, false, 0, 0], [42, true, 0, 490], [145, false, 554, 490]]) {
    calls.length = 0;
    layout.items[0].flipX = flipX;
    draw(yaw);
    assert.ok(calls.some(([image, u, v]) => image === images[0] && u === x && v === y));
  }
  assert.equal(images.length, 1);
});

test("기존 열풍 건조기와 단문형 열풍 건조기 1은 배치와 이름 설정을 별도로 저장한다", async () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const api = sandbox.SeungjinFloorPlan;
  const old = api.ASSET_CATALOG.find(a => a.type === "hot_dryer");
  const oven = api.ASSET_CATALOG.find(a => a.type === "cabinet_dryer");
  assert.deepEqual([old.name, old.w, old.h, old.z], ["열풍 건조기", 2275, 1365, 1900]);
  assert.deepEqual([oven.name, oven.category, oven.w, oven.h, oven.z], ["열풍 건조기 1", "machine", 1365, 1365, 2275]);
  assert.match(api.build3dModelParts(oven, 90, 75, 150).join(""), /dryer-controls/);
  const items = [
    { ...old, id: "existing", name: "건조실 A", x: 455, y: 455, angle: 0, locked: true },
    { ...oven, id: "cabinet", x: 3640, y: 1820, w: 1420, h: 980, z: 2110, angle: 90, flipX: true, showName: false }
  ];
  let record;
  const db = async (_, init) => {
    if (init?.body) record = JSON.parse(init.body);
    return [record];
  };
  await saveFloorPlan(db, {
    layout: { cols: 20, rows: 20, items }, revision: "e5513dc7-9072-4403-8a34-812533743690"
  });
  const restored = api.sanitizeLayout((await readFloorPlan(db)).layout);
  assert.equal(restored.items.length, 2);
  for (const item of items) {
    const saved = restored.items.find(it => it.id === item.id);
    for (const key of ["type", "name", "x", "y", "w", "h", "z", "angle", "color"]) assert.equal(saved[key], item[key], key);
  }
  assert.ok(restored.items.find(it => it.id === "existing").locked);
  const print = api.buildPrintDocumentHtml(restored);
  assert.equal((print.match(/fp-cabinet-plan/g) || []).length, 1);
  assert.match(print, /scale\(-1 1\)/);
  assert.doesNotMatch(print, /열풍 건조기 1/);
});

test("단문형 건조기는 회전과 반전 후에도 문과 제어함이 분리되고 덕트가 지정 높이 내에 있다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;
  const oven = sandbox.SeungjinFloorPlan.ASSET_CATALOG.find(it => it.type === "cabinet_dryer");
  for (const angle of [0, 90, 180, 270]) {
    for (const flipX of [true, false]) {
      const item = { ...oven, id: "oven", angle, flipX, x: 1820, y: 1820 };
      const layout = { cols: 16, rows: 16, items: [item] };
      const cam = createCamera(layout, 960, 600, { yaw: 39, tilt: 68 }, flipX ? 1 : 4);
      const scene = buildSceneGeometry(layout, cam);
      const faces = scene.primitives.filter(p => p.textures?.front);
      assert.equal(faces.length, 2);
      const duct = scene.primitives.find(p => p.duct && p.corrugated);
      assert.ok(duct.pts.length > 10);
      const top = cam.project(0, 0, item.z).rz;
      for (const part of scene.primitives) {
        assert.ok(Number.isFinite(part.sortKey));
        const pts = part.pts || [...part.pA, ...part.pB];
        assert.ok(pts.every(p => Number.isFinite(p.x + p.y) && p.rz >= -1e-6 && p.rz <= top + 1e-6));
      }
      assert.equal(scene.labelAnchors.length, 1);
      assert.equal(scene.shadows.length, 1);
    }
  }
});

test("단문형 열풍 건조기는 전용 재질을 한 번만 불러오고 뒤쪽에서 조작반을 그리지 않는다", async () => {
  const { layout, images, draw, calls } = textureScene();
  draw(39);
  assert.equal(images.length, 0);
  layout.items.push({ id: "oven", type: "cabinet_dryer", name: "열풍 건조기 1", w: 1365, h: 1365, z: 2275, x: 1500, y: 1500 });
  draw(39);
  assert.equal(images[0].src, "https://example.org/app/assets/cabinet-dryer-uv-v1.svg");
  images[0].onload();
  await Promise.resolve();
  for (const [yaw, flipY, front] of [[39, false, true], [145, false, false], [145, true, true]]) {
    calls.length = 0;
    layout.items[0].flipY = flipY;
    draw(yaw);
    const painted = (x, y) => calls.some(([image, u, v]) => image === images[0] && u === x && v === y);
    assert.equal(painted(0, 0), front);
    assert.equal(painted(222, 480), front);
    assert.ok(painted(630, 0));
    assert.ok(painted(222, 0));
  }
  assert.equal(images.length, 1);
});

test("에어컨 1호기와 2호기는 같은 도면에서 치수, 이름 표시와 송풍 방향을 따로 저장한다", async () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const api = sandbox.SeungjinFloorPlan;
  const first = api.ASSET_CATALOG.find(a => a.type === "air_conditioner_1");
  const second = api.ASSET_CATALOG.find(a => a.type === "air_conditioner_2");
  assert.deepEqual([first.category, first.name, first.w, first.h, first.z], ["utility", "에어컨 1호기", 1365, 455, 2100]);
  assert.match(api.build3dModelParts(first, 90, 30, 145).join(""), /ac-wide/);
  const items = [
    { ...first, id: "ac1", w: 1250, h: 550, z: 1950, x: 455, y: 455, angle: 90, flipY: true, showName: false },
    { ...second, id: "ac2", x: 2275, y: 910, angle: 0, locked: true, showName: true }
  ];
  let record;
  const db = async (_, init) => {
    if (init?.body) record = JSON.parse(init.body);
    return [record];
  };
  await saveFloorPlan(db, {
    layout: { cols: 12, rows: 12, items }, revision: "e5513dc7-9072-4403-8a34-812533743690"
  });
  const restored = api.sanitizeLayout((await readFloorPlan(db)).layout);
  assert.equal(restored.items.length, 2);
  for (const item of items) {
    const saved = restored.items.find(it => it.id === item.id);
    for (const key of ["type", "name", "x", "y", "w", "h", "z", "angle", "showName"]) assert.equal(saved[key], item[key], key);
  }
  assert.ok(restored.items.find(it => it.id === "ac2").locked);
  const print = api.buildPrintDocumentHtml(restored);
  assert.doesNotMatch(print, /에어컨 1호기/);
  assert.match(print, /에어컨 2호기/);
  assert.match(print, /M5 40H95 M5 43H95 M5 46H95[^>]*scale\(1 -1\)/);
  assert.match(print, /M9 43H91 M9 46H91/);
});

test("에어컨 1호기와 2호기는 각자 전용 재질을 한 번만 불러오고 시점에 맞는 면을 표시한다", async () => {
  const { layout, images, draw, calls } = textureScene();
  const first = { id: "ac1", type: "air_conditioner_1", name: "에어컨 1호기", w: 1365, h: 455, z: 2100, x: 455, y: 1820 };
  layout.items.push(first);
  draw(32);
  assert.equal(images.length, 1);
  assert.match(images[0].src, /\/assets\/ac-1-uv-v1\.svg$/);
  layout.items.push({ ...first, id: "ac2", type: "air_conditioner_2", name: "에어컨 2호기", w: 910, x: 2730 });
  draw(32);
  assert.match(images[1].src, /\/assets\/ac-2-uv-v1\.svg$/);
  for (const image of images) image.onload();
  await Promise.resolve();
  for (const [yaw, flipY, front] of [[32, false, true], [145, false, false], [145, true, true]]) {
    calls.length = 0;
    first.flipY = flipY;
    draw(yaw);
    const seen = (index, x, y, width) => calls.some(([img, u, v, w]) => img === images[index] && u === x && v === y && w === width);
    assert.equal(seen(0, 0, 0, 640), front);
    assert.equal(seen(0, 864, 60, 156), !front);
    assert.equal(seen(1, 0, 0, 448), yaw === 32);
  }
  assert.equal(images.length, 2);
});

test("일반 작업대는 긴 변 3칸마다 나무 상판과 하단 선반, 조절발을 갖춘 한 대로 표시된다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const api = sandbox.SeungjinFloorPlan;
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;
  const spec = api.ASSET_CATALOG.find(a => a.type === "general_bench");
  assert.deepEqual([spec.category, spec.name, spec.w, spec.h, spec.z], ["machine", "일반 작업대", 1365, 910, 850]);
  assert.match(api.build3dModelParts(spec, 136, 91, 85).join(""), /maple/);
  for (const [length, count] of [[1365, 1], [2729, 1], [2730, 2], [4095, 3]]) {
    for (const vertical of [false, true]) {
      const item = { ...spec, id: "table", x: 2275, y: 2275, z: 925, angle: 90, flipY: true,
        w: vertical ? 910 : length, h: vertical ? length : 910 };
      const model = api.buildBenchParts(item);
      assert.equal(model.modules.length, count);
      for (const parts of model.modules) {
        for (const role of ["foot", "stud", "leg"]) assert.equal(parts.filter(p => p.role === role).length, 4);
        for (const role of ["shelf", "deck"]) assert.equal(parts.filter(p => p.role === role).length, 1);
        assert.ok(!parts.some(p => ["hood", "mat", "lamp", "post", "box"].includes(p.role)));
        assert.ok(parts.every(p => p.z0 >= 0 && p.z0 + p.zh <= item.z + 1e-6));
        const deck = parts.find(p => p.role === "deck");
        assert.equal(deck.z0 + deck.zh, item.z);
      }
      const layout = { cols: 30, rows: 30, items: [item] };
      const scene = buildSceneGeometry(layout, createCamera(layout, 960, 640, { yaw: -40, tilt: 54 }, 1));
      assert.equal(scene.primitives.filter(p => p.material?.types.includes("general_bench") && p.textures.top).length, count);
      assert.equal(scene.labelAnchors.length, 1);
      assert.equal(scene.shadows.length, 1);
      assert.equal((api.buildPrintDocumentHtml(layout).match(/data-fp-station=/g) || []).length, count);
    }
  }
});

test("일반 작업대와 기존 포장대, 박가루 작업대를 한 도면에 저장해도 종류와 설정이 유지된다", async () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const api = sandbox.SeungjinFloorPlan;
  const items = ["general_bench", "workbench", "powder_bench"].map((type, i) => ({
    ...api.ASSET_CATALOG.find(a => a.type === type), id: type, x: 2275 + i * 2730, y: 2275,
    angle: 90, flipX: true, locked: true, showName: false
  }));
  Object.assign(items[0], { w: 910, h: 4095, name: "조립 A" });
  let record;
  const db = async (_, init) => {
    if (init?.body) record = JSON.parse(init.body);
    return [record];
  };
  await saveFloorPlan(db, { layout: { cols: 40, rows: 40, items }, revision: "e5513dc7-9072-4403-8a34-812533743690" });
  const restored = api.sanitizeLayout((await readFloorPlan(db)).layout);
  assert.equal(restored.items.length, items.length);
  for (const item of items) {
    const saved = restored.items.find(a => a.id === item.id);
    for (const key of ["type", "name", "w", "h", "z", "angle", "flipX", "locked", "showName"]) {
      assert.equal(saved[key], item[key], key);
    }
  }
  const print = api.buildPrintDocumentHtml(restored);
  assert.match(print, /fp-general-plan" data-count="3" data-vertical="true"/);
  assert.match(print, /fp-powder-plan" data-count="1"/);
  assert.doesNotMatch(print, /조립 A/);
});

test("포장대는 의자 쪽 깊이와 관계없이 가로 두 칸마다 책상과 의자가 함께 늘어난다", () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  vm.runInNewContext(fs.readFileSync(new URL("../frontend/floor-plan-3d.js", import.meta.url), "utf8"), sandbox);
  const api = sandbox.SeungjinFloorPlan;
  const { createCamera, buildSceneGeometry } = sandbox.SeungjinFloorPlan3D;
  const spec = api.ASSET_CATALOG.find(a => a.type === "packing_station");
  assert.deepEqual([spec.name, spec.category, spec.w, spec.h, spec.z], ["포장대", "machine", 910, 1365, 1000]);
  for (const [w, h, count] of [[150, 150, 1], [910, 1365, 1], [910, 2730, 1], [1819, 1365, 1], [1820, 1365, 2], [2729, 1365, 2], [2730, 1365, 3]]) {
    const item = { ...spec, id: "packing", w, h, x: 2275, y: 2275, angle: 90, flipY: true };
    const model = api.buildBenchParts(item);
    assert.equal(model.modules.length, count);
    for (const station of model.modules) {
      for (const role of ["deck", "seat", "back", "column"]) assert.equal(station.filter(p => p.role === role).length, 1);
      assert.equal(station.filter(p => p.role === "leg").length, 4);
      for (const p of station) {
        assert.ok(p.x >= 0 && p.y >= 0 && p.z0 >= 0 && p.w > 0 && p.h > 0 && p.zh > 0);
        assert.ok(p.x + p.w <= w + 1e-6 && p.y + p.h <= h + 1e-6 && p.z0 + p.zh <= item.z + 1e-6);
      }
      const seat = station.find(p => p.role === "seat");
      assert.ok(seat.y > model.deckDepth);
      if (w >= 910 && h >= 1365) assert.equal(seat.w, 500);
    }
    const layout = { cols: 32, rows: 32, items: [item] };
    assert.equal((api.buildPrintDocumentHtml(layout).match(/data-fp-station=/g) || []).length, count);
    const scene = buildSceneGeometry(layout, createCamera(layout, 960, 640, { yaw: -40, tilt: 65 }, 2));
    assert.equal(scene.primitives.filter(p => p.textures?.front && p.textures.left).length, 4 * count);
    assert.equal(scene.primitives.filter(p => p.kind === "cylinder" && p.axis === "x").length, 5 * count);
    assert.equal(scene.primitives.filter(p => p.kind === "cylinder" && p.pA.length === 20).length, 2 * count);
    assert.equal(scene.labelAnchors.length, 1);
    assert.equal(scene.shadows.length, 1 + count);
  }
});

test("포장대를 여러 세트로 저장해도 기존 작업대 / 포장대와 구분되고 하나의 항목으로 유지된다", async () => {
  const sandbox = {};
  vm.runInNewContext(fpJs, sandbox);
  const api = sandbox.SeungjinFloorPlan;
  const items = ["workbench", "packing_station"].map((type, i) => ({
    ...api.ASSET_CATALOG.find(a => a.type === type), id: type, x: 2275 + i * 2730, y: 2275,
    angle: 90, flipX: true, locked: true, showName: false
  }));
  Object.assign(items[1], { w: 2730, name: "포장 A" });
  let record;
  const db = async (_, init) => {
    if (init?.body) record = JSON.parse(init.body);
    return [record];
  };
  await saveFloorPlan(db, { layout: { cols: 40, rows: 40, items }, revision: "e5513dc7-9072-4403-8a34-812533743690" });
  const restored = api.sanitizeLayout((await readFloorPlan(db)).layout);
  assert.equal(restored.items.length, 2);
  for (const item of items) {
    const saved = restored.items.find(a => a.id === item.id);
    for (const key of ["type", "name", "w", "h", "z", "angle", "flipX", "locked", "showName"]) {
      assert.equal(saved[key], item[key], key);
    }
  }
  const print = api.buildPrintDocumentHtml(restored);
  assert.match(print, /fp-packing-plan" data-count="3"/);
  assert.doesNotMatch(print, /포장 A/);
});
