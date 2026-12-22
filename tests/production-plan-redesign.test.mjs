import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { randomUUID } from "node:crypto";
import test from "node:test";
import {
  readProductionPlan,
  saveProductionPlan,
  saveProductionBaseline
} from "../supabase/functions/seungjin-dev-gateway/production-plan.js";

const adminSource = fs.readFileSync(new URL("../frontend/admin.js", import.meta.url), "utf8");

function setupProductionPlanVm() {
  const storage = new Map();
  const order1 = {
    purchaseOrderId: "PO-1", productId: "NP-0001", productName: "오브제 파운데이션 외용기",
    clientName: "뉴파트너스", orderRound: "1차", totalOrderQuantity: 10000,
    accumulatedInboundQuantity: 10000, accumulatedShippingQuantity: 0, endDate: "2026-12-30"
  };
  const order2 = {
    purchaseOrderId: "PO-2", productId: "NP-0002", productName: "메디큐브 세럼 본품",
    clientName: "에이피알", orderRound: "2차", totalOrderQuantity: 8000,
    accumulatedInboundQuantity: 0, accumulatedShippingQuantity: 0, endDate: "2026-12-30"
  };
  const overdueOrder = {
    purchaseOrderId: "PO-OVER", productId: "NP-0002", productName: "메디큐브 세럼 본품",
    clientName: "에이피알", orderRound: "지연차수", totalOrderQuantity: 5000,
    accumulatedInboundQuantity: 5000, accumulatedShippingQuantity: 0, endDate: "2026-09-01"
  };
  const context = vm.createContext({
    crypto: { randomUUID },
    window: { confirm: () => true },
    state: {
      productionPlanDate: "2026-09-11",
      productionPlanFactory: "1공장",
      productionPlanJobs: [],
      productionPlanSelectedJobId: "",
      productionPlanProcessFilter: "all",
      productionPlanKpiFilter: "all",
      productionPlanViewMode: "day",
      productionPlanQueueQuery: "",
      purchaseOrders: [order1, order2, overdueOrder],
      products: [
        { productCode: "NP-0001", productName: "오브제 파운데이션 외용기", clientName: "뉴파트너스", productionProcess: "실크 인쇄", finalProcess: "2도", processGroups: [[1], [2]], processHourlyProductionRates: { "1도": 1000, "2도": 2000 }, automaticHourlyProductionRate: 2500 },
        { productCode: "NP-0002", productName: "메디큐브 세럼 본품", clientName: "에이피알", productionProcess: "실크 인쇄", finalProcess: "1도", processGroups: [[1]], processHourlyProductionRates: { "1도": 1200 }, automaticHourlyProductionRate: 2400 }
      ],
      purchaseOrdersLoaded: true
    },
    PRODUCTION_PLAN_STORAGE_PREFIX: "redesign-test",
    ADMIN_CACHE_PREFIX: "seungjinAdminCache:v3:dev",
    ADMIN_LOCAL_CACHE_MAX_BYTES: 1024 * 1024,
    localStorage: {
      get length() { return storage.size; },
      key: (i) => [...storage.keys()][i] ?? null,
      getItem: (k) => storage.get(k) ?? null,
      setItem: (k, v) => storage.set(k, v),
      removeItem: (k) => storage.delete(k)
    },
    productionPlanTableBody: { innerHTML: "", querySelectorAll: () => [] },
    productionPlanStatus: { textContent: "", dataset: {} },
    productionPlanRowMenu: null,
    productionPlanJobCount: {},
    productionPlanTargetQuantity: {},
    productionPlanDate: null,
    document: { querySelector: () => null },
    formatNumber: (v) => Number(v || 0).toLocaleString("ko-KR"),
    escapeHtml: (v) => String(v ?? ""),
    escapeAttribute: (v) => String(v ?? ""),
    getLocalDateInputValue: () => "2026-09-11",
    showToast: () => {},
    closeInboundProductPicker: () => {},
    openInboundProductPicker: () => {},
    ensureProductsLoaded: async () => {},
    loadPurchaseOrders: async () => {},
    requestApi: async () => ({ rows: [] })
  });
  vm.runInContext(fs.readFileSync(new URL("../frontend/qr-label.js", import.meta.url), "utf8"), context);
  context.window.SeungjinQrLabel = context.SeungjinQrLabel;
  vm.runInContext(fs.readFileSync(new URL("../frontend/production-planner.js", import.meta.url), "utf8"), context);
  vm.runInContext(adminSource.slice(adminSource.indexOf("const PRODUCTION_PROCESS_ORDER"), adminSource.indexOf("const SYSTEM_UPDATE_HISTORY")), context);
  vm.runInContext(adminSource.slice(adminSource.indexOf("function getProductionPlanLegacyStorageKey()"), adminSource.indexOf("function getCurrentView()")), context);
  vm.runInContext(adminSource.slice(adminSource.indexOf("function getAdminResponseCacheKeys("), adminSource.indexOf("\n}\n", adminSource.indexOf("function writeAdminCache(")) + 3), context);
  return { c: context, order1, order2, overdueOrder };
}

test("생산계획 작업자 정원: 실크 2명(인쇄·포장), 박 1명(박), 자동 3명(메인 1 + 서브1 + 서브2)", () => {
  const { c } = setupProductionPlanVm();
  const silk = c.createProductionPlanEmptyJob(2, "실크 인쇄", "NP-0001");
  const foil = c.createProductionPlanEmptyJob(1, "박 인쇄", "NP-0001");
  const auto = c.createProductionPlanEmptyJob(2, "자동화", "NP-0001");
  auto.worker = "김메인";
  auto.subWorker1 = "박서브1";
  auto.subWorker2 = "이서브2";

  const silkHtml = c.renderProductionPlanStaffFields(silk, "실크제품");
  const foilHtml = c.renderProductionPlanStaffFields(foil, "박제품");
  const autoHtml = c.renderProductionPlanStaffFields(auto, "자동제품");

  assert.equal((silkHtml.match(/data-plan-staff-picker=/g) || []).length, 2);
  assert.match(silkHtml, />인쇄</);
  assert.match(silkHtml, />포장</);

  assert.equal((foilHtml.match(/data-plan-staff-picker=/g) || []).length, 1);
  assert.match(foilHtml, />박</);

  assert.equal((autoHtml.match(/data-plan-staff-picker=/g) || []).length, 3);
  assert.match(autoHtml, />메인</);
  assert.match(autoHtml, />서브1</);
  assert.match(autoHtml, />서브2</);
  assert.match(autoHtml, /data-plan-staff-picker="worker"/);
  assert.match(autoHtml, /data-plan-staff-picker="subWorker1"/);
  assert.match(autoHtml, /data-plan-staff-picker="subWorker2"/);
  assert.match(autoHtml, /is-main/);

  c.state.productionPlanJobs = [{ ...auto, planRowVersion: 1 }];
  assert.equal(c.saveProductionPlanDraft(), true);
  c.loadProductionPlanDraft();
  assert.equal(c.state.productionPlanJobs[0].worker, "김메인");
  assert.equal(c.state.productionPlanJobs[0].subWorker1, "박서브1");
  assert.equal(c.state.productionPlanJobs[0].subWorker2, "이서브2");
});

test("1호기 중복 배정 시 경고와 '다음 작업으로 등록' 버튼이 뜨고, 등록하면 충돌이 해소되고 2순위로 연결된다", () => {
  const { c, order1, order2 } = setupProductionPlanVm();
  const job1 = { ...c.createProductionPlanEmptyJob(2, "실크 인쇄", order1.productId), planRowVersion: 1, machine: "1호기", worker: "유순희", packagingWorker: "수쿠마" };
  c.changeProductionPlanOrder(job1, order1.purchaseOrderId);
  const job2 = { ...c.createProductionPlanEmptyJob(1, "실크 인쇄", order2.productId), planRowVersion: 1, machine: "1호기", worker: "유순희", packagingWorker: "수쿠마" };
  c.changeProductionPlanOrder(job2, order2.purchaseOrderId);
  c.state.productionPlanJobs = [job1, job2];
  c.renderProductionPlan();

  const before = c.analyzeProductionPlanSchedule(c.state.productionPlanJobs);
  assert.equal(before.machineConflictCount, 1);
  assert.equal(before.workerConflictCount, 2);
  assert.match(c.productionPlanTableBody.innerHTML, /실크 1호기 중복 배정/);
  assert.match(c.productionPlanTableBody.innerHTML, /↳ 다음 작업으로 등록/);

  assert.equal(c.registerProductionPlanNextJob(job2.planRowId), true);
  const after = c.analyzeProductionPlanSchedule(c.state.productionPlanJobs);
  assert.equal(after.machineConflictCount, 0);
  assert.equal(after.workerConflictCount, 0);
  assert.equal(after.rowMeta.get(job2.planRowId).isQueuedNext, true);
  assert.equal(after.rowMeta.get(job2.planRowId).queueRank, 2);
  assert.match(c.productionPlanTableBody.innerHTML, /↳ 다음 작업 \(2순위\)/);
  assert.match(c.productionPlanTableBody.innerHTML, /is-next-job/);

  assert.equal(c.promoteProductionPlanNextJob(job2.planRowId), true);
  assert.equal(c.state.productionPlanJobs[0].planRowId, job2.planRowId);
  assert.equal(c.state.productionPlanJobs[0].isNextJob, false);
  assert.equal(c.state.productionPlanJobs[1].planRowId, job1.planRowId);
  assert.equal(c.state.productionPlanJobs[1].isNextJob, true);
});

test("배정 대기 발주에는 납기 지난 지연 발주도 포함되며 오늘 배정 시 행이 유지된다", () => {
  const { c, overdueOrder } = setupProductionPlanVm();
  const queue = c.getProductionPlanQueueOrders();
  assert.equal(queue[0].purchaseOrderId, overdueOrder.purchaseOrderId);

  assert.equal(c.assignPurchaseOrderToProductionPlan(overdueOrder.purchaseOrderId), true);
  assert.equal(c.state.productionPlanJobs.some((j) => j.purchaseOrderId === overdueOrder.purchaseOrderId), true);
  assert.equal(c.saveProductionPlanDraft(), true);
  c.loadProductionPlanDraft();
  assert.equal(c.state.productionPlanJobs.some((j) => j.purchaseOrderId === overdueOrder.purchaseOrderId), true);
});

test("생산계획 서버 게이트웨이: 일일 계획·최근 계획·기존 생산량 저장 및 조회", async () => {
  const plansStore = new Map();
  const baselinesStore = new Map();
  const databaseRequest = async (path, options = {}) => {
    const method = options.method || "GET";
    if (path.startsWith("seungjin_production_plans") && method === "POST") {
      for (const row of JSON.parse(options.body)) {
        plansStore.set(row.plan_key, row);
      }
      return [];
    }
    if (path.startsWith("seungjin_production_baselines") && method === "POST") {
      for (const row of JSON.parse(options.body)) {
        baselinesStore.set(row.baseline_key, row);
      }
      return [];
    }
    return [];
  };
  const databaseRows = async (path) => {
    if (path.startsWith("seungjin_production_plans")) return [...plansStore.values()];
    if (path.startsWith("seungjin_production_baselines")) return [...baselinesStore.values()];
    return [];
  };

  const saved = await saveProductionPlan({
    databaseRequest,
    userName: "강경모",
    payload: {
      plans: [{
        date: "2026-12-22",
        factory: "1공장",
        jobs: [{ planRowId: "r1", process: "자동화", machine: "1호기", worker: "김메인", subWorker1: "박서브1", subWorker2: "이서브2", isNextJob: false }]
      }]
    }
  });
  assert.equal(saved.saved.length, 1);
  assert.equal(saved.updatedBy, "강경모");

  await saveProductionBaseline({
    databaseRequest,
    userName: "강경모",
    payload: {
      baselineKey: '["PO-1","NP-0001","실크인쇄",[2]]',
      purchaseOrderId: "PO-1",
      productId: "NP-0001",
      entries: [{ date: "2026-12-21", quantity: 3500 }]
    }
  });

  const read = await readProductionPlan({
    databaseRows,
    payload: { date: "2026-12-22", factory: "1공장" }
  });
  assert.equal(read.plan.jobs[0].subWorker2, "이서브2");
  assert.equal(read.recentPlans.length, 1);
  assert.equal(read.baselines['["PO-1","NP-0001","실크인쇄",[2]]'].entries[0].quantity, 3500);
});
