import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import {
  applyMutation, buildInventoryDashboard, getInboundOrderSplitPreview, matchesInventoryBoxQrIdentity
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
