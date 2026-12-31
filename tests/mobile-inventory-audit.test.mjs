import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { applyMutation, buildInventoryDashboard } from "../supabase/functions/seungjin-dev-gateway/state-engine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mobileSource = fs.readFileSync(path.join(__dirname, "../frontend/mobile/mobile.js"), "utf8");

test("mobile inventory audit sends only scanned boxes for physical confirmation and opens immediately", () => {
  assert.match(mobileSource, /requestApi\("adjustMissingInventory", \{\s*adjustments: \[\],\s*confirmedBoxes: plan\.confirmedBoxes,\s*confirmationOnly: true,/);
  assert.match(mobileSource, /스캔하지 않은 박스는 변경하지 않습니다/);
  assert.match(mobileSource, /미스캔 .*박스 유지/);
  assert.doesNotMatch(mobileSource, /개 미확인 박스 재고조정 완료/);
  // Must NOT block modal opening on a full-warehouse readInventoryOverview() call
  assert.doesNotMatch(mobileSource, /await readInventoryOverview\(\)/);
  assert.match(mobileSource, /function openMissingInventoryAdjustmentScopePicker\(/);
});

test("allowRestoreToPhysicalConfirm restores shipped and adjusted boxes to 보관 with physical confirmation", () => {
  const now = new Date("2026-12-31T01:00:00Z");
  const makeState = ({ quantity = 300, status = "출고완료", rawStatus = "출고완료", shippingType = "정상출고", shippingDate = "2026-12-28", sourceBoxId = "" } = {}) => ({
    products: [{ productId: "P-1", productCode: "P-1", productName: "테스트 제품", accumulatedInboundQuantity: 300 }],
    orders: [],
    inbounds: [],
    records: [{ managementId: "IN-1", productId: "P-1", storage: "A-1", inboundTotalQuantity: "300 ea" }],
    boxes: [{
      boxId: "IN-1-B001",
      managementId: "IN-1",
      productId: "P-1",
      storage: "A-1",
      number: 1,
      quantity,
      status,
      rawStatus,
      shippingDate,
      shippingTime: "10:00",
      shippingType,
      shippingUpdatedAt: "2026-12-28 10:00:00",
      shipper: "작업자",
      inspectionQuantity: 10,
      defectQuantity: 0,
      note: "기존 메모",
      ...(sourceBoxId ? { sourceBoxId } : {})
    }]
  });

  // 1) Normal shipped box -> restored to 보관 + physical confirmation
  const shippedState = makeState();
  const b1 = shippedState.boxes[0];
  const r1 = applyMutation("updateShippingStatus", {
    managementId: "IN-1",
    productId: "P-1",
    selectedBoxes: ["1"],
    selectedBoxIds: [b1.boxId],
    status: "보관",
    allowRestoreToPhysicalConfirm: true,
    expectedCompletedBox: {
      boxId: b1.boxId,
      quantity: b1.quantity,
      rawStatus: b1.rawStatus,
      shippingUpdatedAt: b1.shippingUpdatedAt,
      shippingDate: b1.shippingDate,
      shippingType: b1.shippingType
    },
    boxQuantities: { 1: 300 },
    targetStorage: "B-2",
    userName: "강경모"
  }, shippedState, now);
  const restored1 = r1.state.boxes[0];
  assert.equal(restored1.status, "보관");
  assert.equal(restored1.rawStatus, "보관");
  assert.equal(restored1.storage, "B-2");
  assert.equal(restored1.quantity, 300);
  assert.equal(restored1.shippingDate, "");
  assert.equal(restored1.shippingType, "");
  assert.equal(restored1.inventoryConfirmationSource, "manual");
  assert.ok(restored1.lastInventoryCheckedAt);
  assert.equal(restored1.shippingReopenHistory.length, 1);
  assert.equal(restored1.shippingReopenHistory[0].reopenMode, "physical-confirm");
  assert.match(restored1.note, /실물 확인 복구/);
  assert.equal(buildInventoryDashboard(r1.state.records, r1.state.boxes, r1.state.products).rows[0].currentTotalQuantity, "300 ea");

  // 2) Zero-quantity inventory-adjusted (재고정리) box -> restored with user-entered actual quantity
  const adjState = makeState({
    quantity: 0,
    status: "출고완료",
    rawStatus: "출고완료(재고조정)",
    shippingType: "재고조정",
    shippingDate: "(조정일)2026-12-28"
  });
  const b2 = adjState.boxes[0];
  const r2 = applyMutation("updateShippingStatus", {
    managementId: "IN-1",
    productId: "P-1",
    selectedBoxes: ["1"],
    selectedBoxIds: [b2.boxId],
    status: "보관",
    allowRestoreToPhysicalConfirm: true,
    expectedCompletedBox: {
      boxId: b2.boxId,
      quantity: 0,
      rawStatus: b2.rawStatus,
      shippingUpdatedAt: b2.shippingUpdatedAt,
      shippingDate: b2.shippingDate,
      shippingType: b2.shippingType
    },
    boxQuantities: { 1: 250 },
    userName: "강경모"
  }, adjState, now);
  const restored2 = r2.state.boxes[0];
  assert.equal(restored2.status, "보관");
  assert.equal(restored2.quantity, 250);
  assert.equal(restored2.currentQuantity, "250 ea");
  assert.equal(restored2.shippingType, "");
  assert.equal(restored2.inventoryConfirmationSource, "manual");

  // 3) Discarded box & sourceBoxId partial-shipment derivative must be rejected
  const discardedState = makeState({ status: "폐기", rawStatus: "폐기" });
  assert.throws(() => applyMutation("updateShippingStatus", {
    managementId: "IN-1",
    productId: "P-1",
    selectedBoxes: ["1"],
    status: "보관",
    allowRestoreToPhysicalConfirm: true,
    expectedCompletedBox: {
      boxId: "IN-1-B001", quantity: 300, rawStatus: "폐기",
      shippingUpdatedAt: "2026-12-28 10:00:00", shippingDate: "2026-12-28", shippingType: "정상출고"
    },
    boxQuantities: { 1: 300 }
  }, discardedState, now));

  const partialState = makeState({ sourceBoxId: "IN-1-B000" });
  assert.throws(() => applyMutation("updateShippingStatus", {
    managementId: "IN-1",
    productId: "P-1",
    selectedBoxes: ["1"],
    status: "보관",
    allowRestoreToPhysicalConfirm: true,
    expectedCompletedBox: {
      boxId: "IN-1-B001", quantity: 300, rawStatus: "출고완료",
      shippingUpdatedAt: "2026-12-28 10:00:00", shippingDate: "2026-12-28", shippingType: "정상출고"
    },
    boxQuantities: { 1: 300 }
  }, partialState, now), /수량 출고/);

  // 4) Canonical 3-step fallback sequence (compatible with v118 gateway before v119 deploy)
  const fallbackState = makeState({
    quantity: 0,
    status: "출고완료",
    rawStatus: "출고완료(재고조정)",
    shippingType: "재고조정",
    shippingDate: "(조정일)2026-12-28"
  });
  const fbBox = fallbackState.boxes[0];
  const step1 = applyMutation("updateShippingStatus", {
    managementId: "IN-1",
    productId: "P-1",
    selectedBoxes: ["1"],
    selectedBoxIds: [fbBox.boxId],
    status: "출고대기",
    allowReopenCompleted: true,
    expectedCompletedBox: {
      boxId: fbBox.boxId,
      quantity: 0,
      rawStatus: fbBox.rawStatus,
      shippingUpdatedAt: fbBox.shippingUpdatedAt,
      shippingDate: fbBox.shippingDate,
      shippingType: fbBox.shippingType
    },
    boxQuantities: { 1: 180 },
    userName: "강경모"
  }, fallbackState, now);
  const step2 = applyMutation("updateShippingStatus", {
    managementId: "IN-1",
    productId: "P-1",
    selectedBoxes: ["1"],
    selectedBoxIds: [fbBox.boxId],
    status: "보관",
    userName: "강경모"
  }, step1.state, now);
  const step3 = applyMutation("adjustMissingInventory", {
    adjustments: [],
    confirmedBoxes: [{ managementId: "IN-1", productId: "P-1", selectedBoxes: [1] }],
    confirmationOnly: true,
    targetStorage: "C-1",
    userName: "강경모"
  }, step2.state, now);
  const finalBox = step3.state.boxes[0];
  assert.equal(finalBox.status, "보관");
  assert.equal(finalBox.storage, "C-1");
  assert.equal(finalBox.quantity, 180);
  assert.equal(finalBox.inventoryConfirmationSource, "manual");
  assert.ok(finalBox.lastInventoryCheckedAt);
});
