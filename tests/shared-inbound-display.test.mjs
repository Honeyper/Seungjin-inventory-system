import test from "node:test";
import assert from "node:assert/strict";
import { adminSource, loadFunctions } from "./helpers/frontend-runtime.mjs";

const shared = { productId: "C", isCommonContainer: true };
const receipt = { productId: "C", purchaseOrderId: "", inboundTotalQuantity: "21,000 ea" };
const variants = [6000, 10000].map((totalOrderQuantity, i) => ({
  productId: "C", purchaseOrderId: "PO" + i, orderRound: "발주" + i,
  shippingProductName: "세부" + i, totalOrderQuantity, availableProductQuantity: 21000,
  accumulatedInboundQuantity: 0, accumulatedShippingQuantity: 0
}));

function runtime() {
  return loadFunctions(adminSource, [
    "isSharedInbound", "isCommonContainerProduct", "normalizeCommonContainerProductNames", "normalizeEditableValue",
    "inboundOrderName", "renderInboundEditPurchaseOrderOptions", "getInboundPurchaseOrderLabel", "getInboundEditPayload",
    "getPurchaseOrderDisplayStatus", "isPurchaseOrderInboundComplete", "orderQuantities", "orderLabel", "orderBalances",
    "renderOrderReceipt", "orderProgress", "renderPurchaseOrderSummary", "orderDays", "orderToday",
    "escapeAttribute", "escapeHtml", "formatNumber"
  ], {
    state: { products: [shared], purchaseOrders: variants, activeDetailInboundRecord: receipt },
    poTabs: {}, poClient: {}, hasNormalShippedBoxesForInbound: () => false,
    inboundDetailContent: { querySelector: () => null },
    MAX_INVOICE_FILE_SIZE: 1, MAX_DEFECT_PHOTO_FILE_SIZE: 1,
    getNumberValue: () => 0, getFilePayloadFromInput: () => null, getFilePayloadsFromInput: () => []
  });
}

test("통합 입고를 기본 선택하고 개별 발주 정정과 빈 발주 ID 저장을 유지한다", async () => {
  const app = runtime();
  const html = app.renderInboundEditPurchaseOrderOptions(receipt);
  assert.match(html, /value="" selected>공용용기 통합 입고</);
  assert.doesNotMatch(html, /미연결|0 \/ /);
  assert.match(html, /개별 발주 직접 연결/);
  assert.match(html, /발주 6,000ea/);
  assert.match(html, /발주 10,000ea/);
  assert.equal(app.inboundOrderName(receipt), "공용용기 통합 입고");
  for (const value of ["", "PO1"]) {
    app.inboundDetailContent.querySelector = id => id === "#inboundEditPurchaseOrder" ? { value } : null;
    assert.equal((await app.getInboundEditPayload()).purchaseOrderId, value);
  }
  const linked = { ...receipt, purchaseOrderId: "PO1", purchaseOrderRound: "발주1" };
  assert.equal(app.inboundOrderName(linked), "발주1");
  assert.match(app.renderInboundEditPurchaseOrderOptions(linked), /value="PO1" selected/);
  app.state.purchaseOrders = [];
  assert.match(app.renderInboundEditPurchaseOrderOptions(linked), /value="PO1" selected/);
  assert.match(app.renderInboundEditPurchaseOrderOptions(receipt), /공용용기 통합 입고/);
});

test("일반 입고와 공용 입고를 제품 코드로 구분하며 제품 조회 중에는 같은 제품의 발주 정보만 사용한다", () => {
  const app = runtime();
  app.state.products = [];
  assert.match(app.renderInboundEditPurchaseOrderOptions(receipt), /공용용기 통합 입고/);
  assert.match(app.renderInboundEditPurchaseOrderOptions({ productId: "B" }), /미연결 · 추후 연결 가능/);
  app.state.products = [{ productCode: "B", commonContainerProduct: "유" }];
  assert.equal(app.inboundOrderName({ productId: "B" }), "공용용기 통합 입고");
});

test("두 세부 발주의 공용 가용량은 각각의 실입고량이나 예약량으로 누적하지 않는다", () => {
  const app = runtime();
  for (const order of variants) {
    const q = app.orderQuantities(order);
    assert.equal(q.received, 0);
    assert.equal(q.available, 21000);
    assert.equal(q.needed, 0);
    assert.equal(app.orderLabel(order), "공용재고");
    assert.match(app.renderOrderReceipt(q), /공용 가용.*21,000개/);
    assert.doesNotMatch(app.renderOrderReceipt(q), /progress/);
    assert.doesNotMatch(app.orderBalances(q), /미입고/);
  }
  const empty = { ...variants[0], availableProductQuantity: 0 };
  const tabs = app.renderPurchaseOrderSummary([...variants, empty]);
  assert.equal(tabs.find(t => t.key === "미입고").orders.length, 1);
  assert.equal(tabs.find(t => t.key === "진행 중").orders.length, 3);
  assert.equal(app.orderLabel(empty), "미입고");
  assert.equal(app.orderLabel({ ...empty, availableProductQuantity: null }), "재고 확인");
  assert.equal(app.orderLabel({ ...empty, availableProductQuantity: 500 }), "재고 부족");
  assert.equal(app.orderLabel({ ...variants[0], shippingProductName: "" }), "미입고");
  assert.equal(app.orderLabel({ ...variants[0], accumulatedInboundQuantity: 300 }), "부분입고");
  assert.equal(app.orderLabel({ ...variants[0], accumulatedShippingQuantity: 300 }), "부분출고");
  assert.equal(app.orderLabel({ ...variants[0], accumulatedShippingQuantity: 6000 }), "출고완료");
  assert.equal(app.orderLabel({ ...variants[0], status: "취소" }), "취소");
});
