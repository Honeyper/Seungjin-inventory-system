import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { applyMutation } from "../supabase/functions/seungjin-dev-gateway/state-engine.js";
import {
  buildOrderShippingLinks,
  summarizePurchaseOrderShipping,
  sortOpenCommonContainerOrders,
  formatPurchaseOrders,
  totalShippedByOrder
} from "../supabase/functions/seungjin-dev-gateway/purchase-order-shipping.js";
import { adminSource, loadFunctions } from "./helpers/frontend-runtime.mjs";
import "../frontend/production-planner.js";

const now = new Date("2026-12-08T01:00:00Z");

function baseState() {
  return {
    products: [{
      productId: "P-NOONI",
      productCode: "P-NOONI",
      clientName: "누니",
      productName: "누니 오버캡",
      isCommonContainer: true,
      commonContainerProduct: "유",
      shippingProductNames: ["애플베리", "피치", "체리"],
      finalProcess: "1도",
      processStage1: "실크",
      processGroups: [[1]],
      processHourlyProductionRates: { "1도": 1250 },
      automaticHourlyProductionRate: 2250,
      boxQuantity: "500 ea",
      trayQuantity: "50 ea"
    }],
    orders: [],
    inbounds: [],
    records: [{
      recordKey: "IN-1|P-NOONI|A",
      managementId: "IN-1",
      productId: "P-NOONI",
      productName: "누니 오버캡",
      storage: "A",
      inboundTotalQuantity: "10,000 ea"
    }],
    boxes: [1, 2].map((number) => ({
      boxId: `B${number}`,
      number,
      managementId: "IN-1",
      productId: "P-NOONI",
      quantity: 5000,
      currentQuantity: "5,000 ea",
      status: "출고대기",
      rawStatus: "출고대기",
      storage: "A",
      qrData: `qr-${number}`,
      shippingUpdatedAt: ""
    }))
  };
}

function makeOrder(state, overrides = {}) {
  return applyMutation("createPurchaseOrder", {
    productId: "P-NOONI",
    clientName: "누니",
    productName: "누니 오버캡",
    shippingProductName: "애플베리",
    orderRound: "1차",
    startDate: "2026-12-01",
    endDate: "2026-12-15",
    deliveryType: "date",
    totalOrderQuantity: 3000,
    ...overrides
  }, state, now);
}

test("공용용기 세부 제품별 발주는 같은 차수라도 세부 제품이 다르면 각각 등록되고 같으면 중복 거절한다", () => {
  let state = baseState();
  state = makeOrder(state, { shippingProductName: "애플베리", orderRound: "12월 발주", totalOrderQuantity: 3000 }).state;
  state = makeOrder(state, { shippingProductName: "피치", orderRound: "12월 발주", totalOrderQuantity: 4000 }).state;
  assert.equal(state.orders.length, 2);
  assert.deepEqual(state.orders.map((o) => o.shippingProductName), ["애플베리", "피치"]);
  assert.throws(() => makeOrder(state, { shippingProductName: "애플베리", orderRound: "12월 발주", totalOrderQuantity: 1000 }), /이미 등록/);
});

test("공용용기 출고는 납기 빠른 순으로 자동 차감·이월하고 100% 도달 시 자동 완료하며 취소 시 원복한다", () => {
  let state = baseState();
  const r1 = makeOrder(state, { shippingProductName: "애플베리", orderRound: "1차", endDate: "2026-12-15", totalOrderQuantity: 3000 });
  state = r1.state;
  const po1 = r1.result.purchaseOrderId;
  const r2 = makeOrder(state, { shippingProductName: "애플베리", orderRound: "2차", endDate: "2026-12-22", totalOrderQuantity: 5000 });
  state = r2.state;
  const po2 = r2.result.purchaseOrderId;

  state.commonContainerOpenOrders = sortOpenCommonContainerOrders(formatPurchaseOrders(state.orders, new Map()));
  const shipped = applyMutation("updateShippingStatus", {
    managementId: "IN-1",
    productId: "P-NOONI",
    selectedBoxIds: ["B1"],
    selectedBoxes: [1],
    status: "출고완료",
    shippingType: "정상출고",
    shipper: "현장",
    commonContainerPartialShipment: true,
    commonContainerShipmentId: "ship-fifo-0001",
    boxQuantities: { 1: 4000 },
    shippingAllocations: [{
      boxId: "B1",
      expectedQuantity: 5000,
      expectedShippingUpdatedAt: "",
      products: [{ productName: "애플베리", quantity: 4000 }]
    }]
  }, state, now);

  const shipmentBox = shipped.result.shippedBoxes[0];
  assert.deepEqual(shipmentBox.shippingAllocations[0].orderAllocations, [
    { purchaseOrderId: po1, orderRound: "1차", quantity: 3000 },
    { purchaseOrderId: po2, orderRound: "2차", quantity: 1000 }
  ]);

  const summary = summarizePurchaseOrderShipping(shipped.state.orders, buildOrderShippingLinks(shipped.state.orders, []), shipped.state.boxes);
  const o1 = summary.find((o) => o.purchaseOrderId === po1);
  const o2 = summary.find((o) => o.purchaseOrderId === po2);
  assert.equal(o1.accumulatedShippingQuantity, 3000);
  assert.equal(o1.status, "발주완료");
  assert.equal(o1.automaticallyCompleted, true);
  assert.equal(o2.accumulatedShippingQuantity, 1000);
  assert.equal(o2.remainingShippingQuantity, 4000);

  // 출고 취소 시 원래 박스 복구 + 양쪽 발주 출고량 원복
  const cancelled = applyMutation("updateShippingStatus", {
    managementId: "IN-1",
    productId: "P-NOONI",
    selectedBoxIds: [shipmentBox.boxId],
    status: "보관",
    allowCancelCompleted: true
  }, shipped.state, now);
  const afterCancel = summarizePurchaseOrderShipping(cancelled.state.orders, new Map(), cancelled.state.boxes);
  assert.equal(afterCancel.find((o) => o.purchaseOrderId === po1).accumulatedShippingQuantity, 0);
  assert.equal(afterCancel.find((o) => o.purchaseOrderId === po1).automaticallyCompleted, false);
  assert.equal(afterCancel.find((o) => o.purchaseOrderId === po2).accumulatedShippingQuantity, 0);
});

test("우선 출고 지정과 명시적 발주 선택, 사후 발주 변경이 모두 발주 출고량에 정확히 반영된다", () => {
  let state = baseState();
  const r1 = makeOrder(state, { shippingProductName: "애플베리", orderRound: "1차", endDate: "2026-12-15", totalOrderQuantity: 3000 });
  state = r1.state;
  const po1 = r1.result.purchaseOrderId;
  const r2 = makeOrder(state, { shippingProductName: "애플베리", orderRound: "2차", endDate: "2026-12-22", totalOrderQuantity: 5000 });
  state = r2.state;
  const po2 = r2.result.purchaseOrderId;

  // 2차에 우선 출고 지정
  const prioritized = applyMutation("updatePurchaseOrder", { purchaseOrderId: po2, completionAction: "setPriority" }, state, now);
  state = prioritized.state;
  assert.equal(state.orders.find((o) => o.purchaseOrderId === po2).priorityShipping, true);

  state.commonContainerOpenOrders = sortOpenCommonContainerOrders(formatPurchaseOrders(state.orders, new Map()));
  assert.equal(state.commonContainerOpenOrders[0].purchaseOrderId, po2);

  // 현장 출고 시 발주 미지정이어도 우선 출고(2차)로 자동 차감
  const shipped = applyMutation("updateShippingStatus", {
    managementId: "IN-1",
    productId: "P-NOONI",
    selectedBoxIds: ["B1"],
    selectedBoxes: [1],
    status: "출고완료",
    shippingType: "정상출고",
    shipper: "현장",
    commonContainerPartialShipment: true,
    commonContainerShipmentId: "ship-prio-0001",
    boxQuantities: { 1: 2000 },
    shippingAllocations: [{
      boxId: "B1",
      expectedQuantity: 5000,
      expectedShippingUpdatedAt: "",
      products: [{ productName: "애플베리", quantity: 2000 }]
    }]
  }, state, now);
  const shipmentBox = shipped.result.shippedBoxes[0];
  assert.equal(shipmentBox.shippingAllocations[0].purchaseOrderId, po2);
  assert.equal(totalShippedByOrder(shipped.state.boxes).get(po2), 2000);

  // PC 출고 상세에서 사후 발주 변경 (2차 → 1차)
  const reassigned = applyMutation("reassignCommonContainerShippingOrder", {
    boxId: shipmentBox.boxId,
    productId: "P-NOONI",
    productName: "애플베리",
    purchaseOrderId: po1,
    userName: "관리자"
  }, shipped.state, now);
  assert.equal(reassigned.result.purchaseOrderId, po1);
  assert.equal(totalShippedByOrder(reassigned.state.boxes).get(po1), 2000);
  assert.equal(totalShippedByOrder(reassigned.state.boxes).get(po2) || 0, 0);
  assert.equal(reassigned.state.boxes.find((b) => b.boxId === shipmentBox.boxId).commonContainerShippingHistory.at(-1).action, "발주변경");

  // 명시적 발주 미연결 출고는 어떤 발주에도 합산하지 않는다
  const unlinkedShip = applyMutation("updateShippingStatus", {
    managementId: "IN-1",
    productId: "P-NOONI",
    selectedBoxIds: ["B2"],
    selectedBoxes: [2],
    status: "출고완료",
    shippingType: "정상출고",
    shipper: "현장",
    commonContainerPartialShipment: true,
    commonContainerShipmentId: "ship-unlinked-0001",
    boxQuantities: { 2: 1000 },
    shippingAllocations: [{
      boxId: "B2",
      expectedQuantity: 5000,
      expectedShippingUpdatedAt: "",
      products: [{ productName: "애플베리", quantity: 1000, purchaseOrderId: "", manualOrderSelected: true }]
    }]
  }, { ...reassigned.state, commonContainerOpenOrders: sortOpenCommonContainerOrders(formatPurchaseOrders(reassigned.state.orders, totalShippedByOrder(reassigned.state.boxes))) }, now);
  assert.equal(unlinkedShip.result.shippedBoxes[0].shippingAllocations[0].purchaseOrderId, undefined);
  assert.equal(totalShippedByOrder(unlinkedShip.state.boxes).get(po1), 2000);
});

test("제품관리 세부 제품별 예외 공정은 검증·저장되고 생산계획 공정·생산량 및 공용재고 입고 판정에 연동된다", () => {
  const saved = applyMutation("updateProduct", {
    productId: "P-NOONI",
    "업체명": "누니",
    "제품명": "누니 오버캡",
    "최종공정": "1도",
    "1도 공정": "실크",
    "박스당 수량": "500 ea",
    "트레이 수량": "50 ea",
    "사용 여부": "사용중",
    "공용용기 제품": "유",
    "출고시 제품 종류 수": 2,
    "출고시 제품명 목록": JSON.stringify(["애플베리", "체리"]),
    processHourlyProductionRates: { "1도": 1250 },
    automaticHourlyProductionRate: 2250,
    shippingProductProcessOverrides: {
      "체리": {
        finalProcess: "2도",
        processStage1: "실크",
        processStage2: "박",
        processGroups: [[1], [2]],
        processHourlyProductionRates: { "1도": 812.5, "2도": 700 },
        automaticHourlyProductionRate: 2250
      },
      "삭제된제품": { finalProcess: "1도", processStage1: "박" }
    }
  }, baseState(), now);

  const product = saved.changes.products.upserts[0].data;
  assert.ok(product.shippingProductProcessOverrides["체리"]);
  assert.equal(product.shippingProductProcessOverrides["체리"].finalProcess, "2도");
  assert.equal(product.shippingProductProcessOverrides["체리"].processRoute, "1도 실크 → 2도 박");
  assert.equal(product.shippingProductProcessOverrides["삭제된제품"], undefined);

  const app = loadFunctions(adminSource, [
    "getProductionPlanProduct",
    "getProductionPlanEffectiveProduct",
    "isProductionPlanOrderUnreceived"
  ], {
    state: {
      products: [product],
      purchaseOrders: [
        { purchaseOrderId: "PO-A", productId: "P-NOONI", shippingProductName: "애플베리", accumulatedInboundQuantity: 0, availableProductQuantity: 5000, isCommonContainerProduct: true },
        { purchaseOrderId: "PO-C", productId: "P-NOONI", shippingProductName: "체리", accumulatedInboundQuantity: 0, availableProductQuantity: 0, isCommonContainerProduct: true }
      ]
    },
    window: { SeungjinProductionPlanner: globalThis.SeungjinProductionPlanner }
  });

  // 기본 공정 상속 vs 예외 공정 적용
  assert.equal(app.getProductionPlanEffectiveProduct("P-NOONI", "PO-A").finalProcess, "1도");
  assert.equal(app.getProductionPlanEffectiveProduct("P-NOONI", "PO-C").finalProcess, "2도");
  assert.equal(app.getProductionPlanEffectiveProduct("P-NOONI", "PO-C").processHourlyProductionRates["2도"], 700);
  // 공용용기 가용재고가 있으면 작업 가능(미입고 아님), 0이면 미입고
  assert.equal(app.isProductionPlanOrderUnreceived(app.state.purchaseOrders[0]), false);
  assert.equal(app.isProductionPlanOrderUnreceived(app.state.purchaseOrders[1]), true);
});

test("입고 등록에서 공용용기 선택 시 진행 중 세부 발주 자동 연동 안내를 표시하고 공용용기 출고 창 유틸이 발주 옵션을 포맷한다", () => {
  const inboundPurchaseOrder = { value: "", disabled: true };
  const inboundDueDate = { value: "" };
  const orders = [
    { purchaseOrderId: "PO1", productId: "P-NOONI", shippingProductName: "애플베리", totalOrderQuantity: 3000, remainingShippingQuantity: 3000, accumulatedInboundQuantity: 0 },
    { purchaseOrderId: "PO2", productId: "P-NOONI", shippingProductName: "피치", totalOrderQuantity: 4000, remainingShippingQuantity: 2500, accumulatedInboundQuantity: 0 }
  ];
  const app = loadFunctions(adminSource, [
    "isPurchaseOrderInboundComplete", "getPurchaseOrderDisplayStatus", "getPurchaseOrderById",
    "isSharedInbound", "normalizeCommonContainerProductNames", "normalizeEditableValue",
    "getInboundPurchaseOrder", "getInboundPurchaseOrderLabel", "populateInboundPurchaseOrders",
    "applySelectedInboundPurchaseOrder", "isCommonContainerProduct"
  ], {
    state: { purchaseOrders: orders, products: [{ productCode: "P-NOONI", isCommonContainer: true }] },
    getProductByCode: (code) => code === "P-NOONI" ? { productCode: "P-NOONI", isCommonContainer: true } : null,
    inboundPurchaseOrder, inboundDueDate, escapeAttribute: String, escapeHtml: String, updateInboundSummary() {}
  });
  app.populateInboundPurchaseOrders("P-NOONI");
  assert.match(inboundPurchaseOrder.innerHTML, /공용용기 통합 입고 \(진행 세부 발주 2건 · 잔여 5,500ea 자동 연동\)/);

  const ctx = vm.createContext({});
  vm.runInContext(readFileSync(new URL("../frontend/common-container-shipping.js", import.meta.url), "utf8"), ctx);
  const ui = ctx.SeungjinCommonShipping;
  const openOrders = [
    { purchaseOrderId: "PO2", shippingProductName: "애플베리", orderRound: "2차", endDate: "2026-12-22", remainingShippingQuantity: 5000, priorityShipping: true },
    { purchaseOrderId: "PO1", shippingProductName: "애플베리", orderRound: "1차", endDate: "2026-12-15", remainingShippingQuantity: 3000 }
  ];
  assert.equal(ui.matchingOrders(openOrders, "애플베리").length, 2);
  assert.equal(ui.matchingOrders(openOrders, "미등록").length, 0);
  assert.match(ui.orderOptionLabel(openOrders[0]), /★ 2차 · 납기 12\/22 \(잔여 5,000\)/);
});
