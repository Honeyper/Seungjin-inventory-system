import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import {
  applyMutation, buildInventoryDashboard, getInboundOrderSplitPreview, getShippedBoxOrderLinks, matchesInventoryBoxQrIdentity
} from "../supabase/functions/seungjin-dev-gateway/state-engine.js";
import {
  buildOrderShippingLinks, summarizePurchaseOrderShipping
} from "../supabase/functions/seungjin-dev-gateway/purchase-order-shipping.js";

const productId = "SKU-0001";
const managementId = "IN-261208-SKU-0001-001";
const date = new Date("2026-12-08T04:00:00Z");
const key = number => `${managementId}-B${String(number).padStart(3, "0")}`;
const draft = {
  managementId, productId, productName: "분할시험", inboundDate: "2026-12-07", inboundTime: "11:00",
  inboundType: "정상입고", storage: "A-1", clientName: "시험 업체", purchaseOrderId: "PO-1",
  boxQuantity: "100 ea", inboundBoxCount: "3 box", remainQuantity: "40 ea",
  remainderQuantities: [40], boxTotalCount: "4 box", inboundTotalQuantity: "340 ea",
  inspectionQuantity: "25 ea", defectQuantity: "2 ea", defectRate: "8%",
  invoiceFileUrl: "https://example.test/invoice", qrPrintStatus: "QR 생성", qrGeneratedCount: 4
};

function source() {
  return {
    inboundOrderSplitRevision: "original",
    products: [{ productId, productName: "분할시험", finalProcess: "1도", trayQuantity: 10 }],
    orders: ["PO-1", "PO-2", "PO-3"].map((purchaseOrderId, i) => ({
      purchaseOrderId, productId, orderRound: `발주 ${i + 1}`, totalOrderQuantity: 300,
      accumulatedInboundQuantity: i === 0 ? 340 : i === 1 ? 15 : 0
    })),
    inbounds: [structuredClone(draft), {
      managementId: "OTHER", productId, purchaseOrderId: "PO-2", inboundTotalQuantity: "15 ea"
    }],
    records: [{ ...structuredClone(draft), recordKey: `${managementId}|${productId}|A-1`, stockStatus: "보관" }],
    boxes: [100, 100, 100, 40].map((quantity, index) => ({
      managementId, productId, boxId: key(index + 1), number: index + 1,
      quantity, status: "보관", storage: index === 1 ? "B-2" : "A-1",
      qrData: JSON.stringify({ b: key(index + 1), m: managementId, p: productId, n: index + 1 })
    }))
  };
}

const groups = [
  { purchaseOrderId: "PO-1", boxIds: [key(1)] },
  { purchaseOrderId: "PO-2", boxIds: [key(2), key(4)] },
  { purchaseOrderId: "PO-3", boxIds: [key(3)] }
];
const request = (groupsForRequest = groups, revision = "original") => ({
  managementId, productId, requestId: "test-request", expectedRevision: revision,
  groups: groupsForRequest, fingerprint: createHash("sha256").update(JSON.stringify([revision, groupsForRequest])).digest("hex")
});

test("한 입고를 세 발주로 나누면서 입고·재고·QR·정상 출고 수량을 그대로 보존한다", () => {
  const input = source();
  Object.assign(input.boxes[2], { status: "출고완료", shippingType: "정상출고", shippingDate: "2026-12-08" });
  input.boxes[1].quantity = 90;
  const preview = getInboundOrderSplitPreview(input, { managementId, productId });
  assert.deepEqual(preview.boxes.map(item => item.quantity), [100, 100, 100, 40]);

  const {state, changes, result} = applyMutation("splitInboundOrders", request(), input, date);
  const [first, second, third] = result.savedInbounds;
  assert.equal(first.managementId, managementId);
  assert.equal(new Set(result.managementIds).size, 3);
  assert.deepEqual(result.savedInbounds.map(row => row.inboundTotalQuantity), ["100 ea", "140 ea", "100 ea"]);
  assert.deepEqual(result.savedInbounds.map(row => row.qrGeneratedCount), [1, 2, 1]);
  assert.deepEqual(second.remainderQuantities, [40]);
  assert.equal(second.inboundSplitSourceId, managementId);
  assert.equal(second.invoiceFileUrl, draft.invoiceFileUrl);
  assert.equal(first.inspectionQuantity, "25 ea");
  assert.equal(second.inspectionQuantity, "0 ea");
  assert.deepEqual(state.orders.map(order => order.accumulatedInboundQuantity), [100, 155, 100]);
  assert.deepEqual(changes.inventoryBoxes.deletes, []);
  assert.deepEqual(state.boxes.map(box => [box.boxId, box.number, box.quantity, box.qrData]),
    input.boxes.map(box => [box.boxId, box.number, box.quantity, box.qrData]));
  assert.equal(state.boxes[1].managementId, second.managementId);
  assert.equal(state.boxes[1].purchaseOrderId, "PO-2");
  assert.equal(state.boxes[2].managementId, third.managementId);

  const legacy = { boxId: key(2), managementId, productId, boxNumber: "2" };
  assert.equal(matchesInventoryBoxQrIdentity(state.boxes[1], legacy), true);
  assert.equal(matchesInventoryBoxQrIdentity(state.boxes[1], { ...legacy, boxId: key(4) }), false);
  assert.equal(matchesInventoryBoxQrIdentity(state.boxes[1], { ...legacy, managementId: "WRONG" }), false);

  const dashboard = buildInventoryDashboard(state.records, state.boxes, state.products);
  assert.deepEqual(dashboard.rows.map(row => row.currentTotalQuantity).sort(), ["0 ea", "100 ea", "130 ea"]);
  const links = buildOrderShippingLinks(state.orders, state.inbounds.map(row => ({
    management_id: row.managementId, product_id: row.productId, purchase_order_id: row.purchaseOrderId
  })));
  const shipments = state.boxes.map(box => ({
    ...box, box_id: box.boxId, management_id: box.managementId, product_id: box.productId
  }));
  assert.deepEqual(summarizePurchaseOrderShipping(state.orders, links, shipments)
    .map(order => order.accumulatedShippingQuantity), [0, 0, 100]);

  const retry = applyMutation("splitInboundOrders", request(), state, date);
  assert.equal(retry.result.alreadySplit, true);
  assert.equal(retry.changes.inventoryBoxes.upserts.length, 0);
  assert.throws(() => applyMutation("splitInboundOrders", request(groups.slice().reverse()), state, date), /이미 저장/);
});

test("누락·중복·다른 제품 발주·출고대기 이동과 오래된 화면을 거절한다", () => {
  const run = (values = groups, input = source(), revision) => applyMutation("splitInboundOrders", request(values, revision), input, date);
  assert.throws(() => run(groups, source(), "stale"), /변경되었습니다/);
  assert.throws(() => run(groups.slice(0, 2)), /모든 박스/);
  assert.throws(() => run([...groups.slice(0, 2), { purchaseOrderId: "PO-3", boxIds: [key(2)] }]), /한 건에만/);
  const other = source();
  other.orders[1].productId = "OTHER";
  assert.throws(() => run(groups, other), /입고 제품의 발주/);
  const pending = source();
  pending.boxes[1].status = "출고대기(검수완료)";
  assert.throws(() => run(groups, pending), /기존 발주에 남겨/);
  const altered = source();
  altered.boxes[1].sourceBoxId = key(1);
  assert.throws(() => run(groups, altered), /박스 분할이나 추가 생산/);
});

test("분할한 입고 수정을 해도 QR이 유지되고 추가 박스 ID가 옮긴 QR과 겹치지 않는다", () => {
  const { state, result } = applyMutation("splitInboundOrders", request(), source(), date);
  const updated = applyMutation("updateInbound", {
    ...result.savedInbounds[0], inboundBoxCount: 1, boxQuantity: 100, remainQuantity: 0, remainderQuantities: [],
    inspectionQuantity: 25, defectQuantity: 2, stockStatus: "보관", note: "수정"
  }, state, date);
  assert.equal(updated.result.preservedSplitBoxes, true);
  assert.deepEqual(updated.state.boxes.map(box => box.boxId), state.boxes.map(box => box.boxId));
  assert.throws(() => applyMutation("updateInbound", {
    ...result.savedInbounds[0], inboundBoxCount: 2, boxQuantity: 100, remainQuantity: 0, remainderQuantities: []
  }, state, date), /기존 박스와 QR을 유지/);

  const locallyScoped = { ...updated.state, boxes: updated.state.boxes.filter(box => box.managementId === managementId) };
  const added = applyMutation("registerAdditionalProduction", {
    managementId, productId, requestId: "add-box-test", registrationMode: "boxes-only", boxQuantities: [20]
  }, locallyScoped, date);
  assert.deepEqual(added.result.boxIds, [key(5)]);
});

test("발주가 1건뿐일 때도 발주 1건과 미등록(미연결)으로 발주 나누기를 저장할 수 있다", () => {
  const input = source();
  input.orders = [input.orders[0]];
  input.inbounds = [input.inbounds[0]];
  Object.assign(input.boxes[2], { status: "출고완료", shippingType: "정상출고", shippingDate: "2026-12-08" });
  Object.assign(input.boxes[3], { status: "출고완료", shippingType: "정상출고", shippingDate: "2026-12-08" });

  const splitGroups = [
    { purchaseOrderId: "PO-1", boxIds: [key(1), key(3)] },
    { purchaseOrderId: "", boxIds: [key(2), key(4)] }
  ];
  const { state, result } = applyMutation("splitInboundOrders", request(splitGroups), input, date);
  assert.equal(result.savedInbounds.length, 2);
  assert.equal(result.savedInbounds[0].purchaseOrderId, "PO-1");
  assert.equal(result.savedInbounds[0].inboundTotalQuantity, "200 ea");
  assert.equal(result.savedInbounds[1].purchaseOrderId, "");
  assert.equal(result.savedInbounds[1].purchaseOrderRound, "");
  assert.equal(result.savedInbounds[1].dueDate, "-");
  assert.equal(result.savedInbounds[1].inboundTotalQuantity, "140 ea");
  assert.equal(state.orders[0].accumulatedInboundQuantity, 200);
  assert.deepEqual(result.affectedPurchaseOrderIds, ["PO-1"]);

  const links = buildOrderShippingLinks(state.orders, state.inbounds.map(row => ({
    management_id: row.managementId, product_id: row.productId, purchase_order_id: row.purchaseOrderId
  })));
  const shipments = state.boxes.map(box => ({
    ...box, box_id: box.boxId, management_id: box.managementId, product_id: box.productId
  }));
  assert.deepEqual(summarizePurchaseOrderShipping(state.orders, links, shipments)
    .map(order => order.accumulatedShippingQuantity), [100]);

  // 중복 미등록 그룹은 거절한다.
  assert.throws(() => applyMutation("splitInboundOrders", request([
    { purchaseOrderId: "", boxIds: [key(1), key(2)] },
    { purchaseOrderId: "", boxIds: [key(3), key(4)] }
  ]), input, date), /중복 없이/);

  // 원래 미등록 입고의 출고대기 박스는 미등록 그룹(index 0)에 유지하고 나머지를 PO-1로 나눌 수 있다.
  const unlinkedSource = source();
  unlinkedSource.orders = [{ ...unlinkedSource.orders[0], accumulatedInboundQuantity: 0 }];
  unlinkedSource.inbounds = [{ ...unlinkedSource.inbounds[0], purchaseOrderId: "", purchaseOrderRound: "" }];
  unlinkedSource.records[0].purchaseOrderId = "";
  unlinkedSource.boxes[0].status = "출고대기(검수완료)";
  const fromUnlinked = applyMutation("splitInboundOrders", request([
    { purchaseOrderId: "", boxIds: [key(1)] },
    { purchaseOrderId: "PO-1", boxIds: [key(2), key(3), key(4)] }
  ]), unlinkedSource, date);
  assert.equal(fromUnlinked.result.savedInbounds[0].purchaseOrderId, "");
  assert.equal(fromUnlinked.result.savedInbounds[1].purchaseOrderId, "PO-1");
  assert.equal(fromUnlinked.state.orders[0].accumulatedInboundQuantity, 240);
});

test("공용용기 부분출고 행이 있어도 입고 수정에서 발주 변경이 가능하고 기 출고 박스를 발주별로 연결할 수 있다", () => {
  const commonProductId = "JH-0003";
  const commonMgmtId = "IN-261204-JH-0003-001";
  const inboundRow = {
    managementId: commonMgmtId, productId: commonProductId, productName: "스틱 용기",
    inboundDate: "2026-12-04", inboundTime: "10:00", inboundType: "정상입고",
    storage: "A-1", clientName: "(주)정훈", purchaseOrderId: "", purchaseOrderRound: "",
    boxQuantity: "1,000 ea", inboundBoxCount: "2 box", remainQuantity: "500 ea",
    remainderQuantities: [500], boxTotalCount: "3 box", inboundTotalQuantity: "2,500 ea",
    inspectionQuantity: "100 ea", defectQuantity: "0 ea", defectRate: "0%", defectReason: "양호"
  };
  const state = {
    shippedBoxOrderLinksRevision: "rev-1",
    products: [{
      productId: commonProductId, productName: "스틱 용기", finalProcess: "1도", trayQuantity: 50,
      isCommonContainer: true, shippingProductNames: ["#01피치", "#02로즈"]
    }],
    orders: [
      { purchaseOrderId: "PO-A", productId: commonProductId, shippingProductName: "#01피치", orderRound: "1차", totalOrderQuantity: 5000, status: "진행 중", storedStatus: "진행 중" },
      { purchaseOrderId: "PO-B", productId: commonProductId, shippingProductName: "#02로즈", orderRound: "2차", totalOrderQuantity: 5000, status: "진행 중", storedStatus: "진행 중" }
    ],
    inbounds: [structuredClone(inboundRow)],
    records: [{ ...structuredClone(inboundRow), recordKey: `${commonMgmtId}|${commonProductId}|A-1`, stockStatus: "출고완료" }],
    boxes: [
      // Legacy shipped box without shippingAllocations
      { boxId: `${commonMgmtId}-B001`, managementId: commonMgmtId, productId: commonProductId, number: 1, quantity: 1000, status: "출고완료", rawStatus: "출고완료", shippingType: "정상출고", shippingDate: "2026-12-04", storage: "A-1" },
      // Exhausted common-container source box + child shipment box
      { boxId: `${commonMgmtId}-B002`, managementId: commonMgmtId, productId: commonProductId, number: 2, quantity: 0, status: "보관", rawStatus: "보관", commonContainerSource: true, storage: "A-1", commonContainerShippingHistory: [{ action: "출고완료" }] },
      { boxId: `${commonMgmtId}-B003`, managementId: commonMgmtId, productId: commonProductId, number: 3, quantity: 500, status: "보관", rawStatus: "보관", storage: "A-1" },
      {
        boxId: `${commonMgmtId}-B002-S-1`, managementId: commonMgmtId, productId: commonProductId, number: 4,
        sourceBoxId: `${commonMgmtId}-B002`, sourceBoxNumber: 2, quantity: 1000,
        status: "출고완료", rawStatus: "출고완료", shippingType: "정상출고", shippingDate: "2026-12-08", storage: "A-1",
        shippingAllocations: [{ productName: "#01피치", quantity: 1000, purchaseOrderId: "PO-A", purchaseOrderRound: "1차", orderAllocations: [{ purchaseOrderId: "PO-A", orderRound: "1차", quantity: 1000 }] }]
      }
    ]
  };

  // Previously threw INBOUND_BOX_CONFIGURATION_CONFLICT because boxes.length (4) !== 3.
  const updated = applyMutation("updateInbound", {
    ...inboundRow,
    purchaseOrderId: "PO-A",
    boxQuantity: 1000,
    inboundBoxCount: 2,
    remainQuantity: 500,
    remainderQuantities: [500],
    inspectionQuantity: 100,
    defectQuantity: 0,
    stockStatus: "일부 출고"
  }, state, date);
  assert.equal(updated.result.purchaseOrderChanged, true);
  assert.equal(updated.result.purchaseOrderId, "PO-A");
  assert.equal(updated.result.shippedBoxSummary.total, 2);
  assert.equal(updated.result.shippedBoxSummary.needsReview, 1);
  assert.equal(updated.state.boxes.length, 4);

  // Preview and link legacy box B001 to PO-B, keep B002-S-1 on PO-A.
  const preview = getShippedBoxOrderLinks(updated.state, { managementId: commonMgmtId, productId: commonProductId });
  assert.equal(preview.items.length, 2);
  assert.equal(preview.items[0].boxId, `${commonMgmtId}-B001`);
  assert.equal(preview.items[0].followsInboundOrder, true);
  assert.equal(preview.items[1].boxId, `${commonMgmtId}-B002-S-1`);
  assert.equal(preview.items[1].currentOrderId, "PO-A");

  const linked = applyMutation("linkShippedBoxesToOrder", {
    managementId: commonMgmtId,
    productId: commonProductId,
    expectedRevision: "rev-1",
    links: [
      { boxId: `${commonMgmtId}-B001`, allocationIndex: null, purchaseOrderId: "PO-B" },
      { boxId: `${commonMgmtId}-B002-S-1`, allocationIndex: 0, purchaseOrderId: "" }
    ]
  }, updated.state, date);
  assert.equal(linked.result.updatedBoxRows, 2);

  const linksMap = buildOrderShippingLinks(linked.state.orders, linked.state.inbounds.map(row => ({
    management_id: row.managementId, product_id: row.productId, purchase_order_id: row.purchaseOrderId
  })));
  const shippedSummary = summarizePurchaseOrderShipping(
    linked.state.orders,
    linksMap,
    linked.state.boxes.map(box => ({ ...box, box_id: box.boxId, management_id: box.managementId, product_id: box.productId }))
  );
  // B001 (1000) -> PO-B; B002-S-1 (1000) -> unlinked (must NOT fall back to inbound PO-A!).
  assert.deepEqual(shippedSummary.map(order => [order.purchaseOrderId, order.accumulatedShippingQuantity]), [
    ["PO-A", 0],
    ["PO-B", 1000]
  ]);
});

test("일반 제품 기 출고 박스를 발주별 연결·미연결해도 이중 집계 없이 정확히 반영된다", () => {
  const input = source();
  input.shippedBoxOrderLinksRevision = "rev-norm";
  input.boxes.forEach((box) => Object.assign(box, { status: "출고완료", rawStatus: "출고완료", shippingType: "정상출고", shippingDate: "2026-12-08" }));

  const linked = applyMutation("linkShippedBoxesToOrder", {
    managementId,
    productId,
    expectedRevision: "rev-norm",
    links: [
      { boxId: key(2), allocationIndex: null, purchaseOrderId: "PO-2" },
      { boxId: key(3), allocationIndex: null, purchaseOrderId: "" }
    ]
  }, input, date);
  // Box 1 (100) + Box 4 (40) follow inbound PO-1; Box 2 (100) -> PO-2; Box 3 (100) -> unlinked.
  const linksMap = buildOrderShippingLinks(linked.state.orders, linked.state.inbounds.map(row => ({
    management_id: row.managementId, product_id: row.productId, purchase_order_id: row.purchaseOrderId
  })));
  const summary = summarizePurchaseOrderShipping(
    linked.state.orders,
    linksMap,
    linked.state.boxes.map(box => ({ ...box, box_id: box.boxId, management_id: box.managementId, product_id: box.productId }))
  );
  assert.deepEqual(summary.map(order => [order.purchaseOrderId, order.accumulatedShippingQuantity]), [
    ["PO-1", 140],
    ["PO-2", 100],
    ["PO-3", 0]
  ]);
  assert.throws(() => applyMutation("linkShippedBoxesToOrder", {
    managementId, productId, expectedRevision: "stale", links: [{ boxId: key(1), purchaseOrderId: "PO-2" }]
  }, linked.state, date), /변경되었습니다/);
});
