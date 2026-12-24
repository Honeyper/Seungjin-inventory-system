import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import test from "node:test";
import { applyMutation } from "../supabase/functions/seungjin-dev-gateway/state-engine.js";

const mobile = fs.readFileSync(new URL("../frontend/mobile/mobile.js", import.meta.url), "utf8");
const completeShippingItem = mobile.slice(
  mobile.indexOf("async function completeShippingItem("),
  mobile.indexOf("function getInventoryAuditProductKey(")
);
const now = new Date("2026-09-08T01:00:00Z");
function fixture(status = "보관") {
  return {
    products: [], orders: [], inbounds: [],
    records: [{ recordKey: "M-QR|P-QR|A", managementId: "M-QR", productId: "P-QR", storage: "A", inboundTotalQuantity: "240 ea" }],
    boxes: [1, 2].map((number) => ({
      boxId: `M-QR-B00${number}`, managementId: "M-QR", productId: "P-QR", number,
      storage: "A", quantity: 120, status: number === 1 ? status : "보관", rawStatus: number === 1 ? status : "보관"
    }))
  };
}
const directPayload = {
  managementId: "M-QR", productId: "P-QR", selectedBoxes: [1], selectedBoxIds: ["M-QR-B001"],
  status: "출고완료", forceCompleteShipping: true, autoShippingInspection: true,
  inspectionQuantity: 20, defectQuantity: 0, defectReason: "양호", shipper: "테스트 작업자"
};

test("모바일의 실제 바로 출고 요청은 선택 박스만 검수와 출고를 함께 완료한다", async () => {
  const source = fixture();
  let mutation;
  const context = vm.createContext({
    window: {},
    state: { user: { name: "테스트 작업자" } },
    getSelectedBoxQuantities: () => ({}),
    parseNumber: (value) => Number.parseFloat(value) || 0,
    toDateKey: () => "2026-09-08", toTimeKey: () => "10:00",
    requestApi: async (action, payload) => {
      mutation = applyMutation(action, payload, source, now);
      return mutation.result;
    }
  });
  vm.runInContext(completeShippingItem, context);
  const result = await context.completeShippingItem({ ...directPayload, trayQuantity: "20 ea", storage: "A" }, [1], "complete", ["M-QR-B001"]);
  assert.equal(result.updatedBoxRows, 1);
  assert.equal(result.isPartialShipping, true);
  assert.equal(mutation.state.boxes[0].status, "출고완료");
  assert.equal(mutation.state.boxes[0].inspectionQuantity, 20);
  assert.equal(mutation.state.boxes[0].inspectionDate, "2026-09-08");
  assert.equal(mutation.state.boxes[0].shipper, "테스트 작업자");
  assert.deepEqual(mutation.state.boxes[1], source.boxes[1]);
  assert.equal(source.boxes[0].status, "보관");
});

test("자동 검수 플래그나 검수 수량이 없으면 미검수 바로 출고를 허용하지 않는다", () => {
  for (const override of [{ forceCompleteShipping: false }, { autoShippingInspection: false }, { inspectionQuantity: 0 }, { inspectionQuantity: -1 }]) {
    assert.throws(() => applyMutation("updateShippingStatus", { ...directPayload, ...override }, fixture(), now), /검수/);
  }
  const pending = applyMutation("updateShippingStatus", { ...directPayload, forceCompleteShipping: false, autoShippingInspection: false }, fixture("출고대기"), now);
  assert.equal(pending.result.updatedBoxRows, 1);
});

test("완료·폐기 박스가 섞이면 전체 요청을 거부하고 원본 상태를 남긴다", () => {
  for (const status of ["출고완료", "출고완료(재고조정)", "폐기"]) {
    const source = fixture(status);
    const before = structuredClone(source);
    assert.throws(() => applyMutation("updateShippingStatus", {
      ...directPayload, selectedBoxes: [2, 1], selectedBoxIds: ["M-QR-B002", "M-QR-B001"]
    }, source, now), /출고/);
    assert.deepEqual(source, before);
  }
});

test("공용용기는 서버가 반환한 박스로 선택창을 열고 확정한 수량으로만 다시 요청한다", async () => {
  const shippingSource = { product: { isCommonContainer: true }, boxes: [{ boxId: "M-QR-B001", quantity: 120 }] };
  const requests = [];
  const context = vm.createContext({
    state: { user: { name: "테스트 작업자" } },
    getSelectedBoxQuantities: () => ({ 1: 40 }),
    parseNumber: Number.parseFloat,
    toDateKey: () => "2026-09-08", toTimeKey: () => "10:00",
    window: {
      SeungjinDataGateway: { canMutate: action => action === "saveMobileShipping" },
      SeungjinCommonShipping: { prepare: async (_action, payload, _request, source) => {
        assert.equal(source, shippingSource);
        return { ...payload, shippingAllocations: [{ boxId: "M-QR-B001", products: [{ productName: "제품", quantity: 40 }] }] };
      } }
    },
    requestApi: async (action, payload) => {
      requests.push({ action, payload });
      return requests.length === 1 ? { commonContainerShipping: shippingSource } : { updatedBoxRows: 1 };
    }
  });
  vm.runInContext(completeShippingItem, context);
  const result = await context.completeShippingItem({ ...directPayload, trayQuantity: "20 ea" }, [1], "complete", ["M-QR-B001"]);
  assert.equal(result.updatedBoxRows, 1);
  assert.deepEqual(requests.map(item => item.action), ["saveMobileShipping", "saveMobileShipping"]);
  assert.equal(requests[0].payload.shippingAllocations, undefined);
  assert.equal(requests[1].payload.shippingAllocations[0].products[0].quantity, 40);
});

test("모바일 QR 출고대기는 선택한 박스만 일반 상태 변경으로 저장한다", async () => {
  const source = fixture();
  const context = vm.createContext({
    window: { SeungjinDataGateway: { canMutate: () => true } },
    state: { user: { name: "테스트 관리자" } },
    getSelectedBoxQuantities: () => ({}),
    parseNumber: (value) => Number.parseFloat(value) || 0,
    toDateKey: () => "2026-09-08", toTimeKey: () => "10:00",
    requestApi: async (action, payload) => {
      assert.equal(action, "updateShippingStatus");
      assert.equal(payload.status, "출고대기");
      const mutation = applyMutation(action, payload, source, now);
      assert.equal(mutation.state.boxes[0].status, "출고대기");
      assert.equal(mutation.state.boxes[0].inspectionDate, undefined);
      assert.deepEqual(mutation.state.boxes[1], source.boxes[1]);
      return mutation.result;
    }
  });
  vm.runInContext(completeShippingItem, context);
  const result = await context.completeShippingItem(directPayload, [1], "pending", ["M-QR-B001"]);
  assert.equal(result.updatedBoxRows, 1);
});

test("모바일 QR 스캔 후 공용용기 박스 수량을 변경하고 출고대기 등록하면 변경된 수량으로 저장된다", async () => {
  const source = fixture();
  source.products = [{ productId: "P-QR", productName: "공용 용기", isCommonContainer: true, shippingProductNames: ["A", "B"] }];
  const extract = (name) => {
    const start = mobile.indexOf(`function ${name}(`);
    let paren = 0, bodyStart = start;
    for (let i = mobile.indexOf("(", start); i < mobile.length; i += 1) {
      if (mobile[i] === "(") paren += 1;
      else if (mobile[i] === ")") {
        paren -= 1;
        if (paren === 0) { bodyStart = mobile.indexOf("{", i); break; }
      }
    }
    let depth = 0, end = bodyStart;
    for (let i = bodyStart; i < mobile.length; i += 1) {
      if (mobile[i] === "{") depth += 1;
      else if (mobile[i] === "}") {
        depth -= 1;
        if (depth === 0) { end = i + 1; break; }
      }
    }
    return mobile.slice(start, end);
  };
  let savedMutation;
  const context = vm.createContext({
    window: { SeungjinDataGateway: { canMutate: () => true } },
    state: { user: { name: "현장 작업자" }, scannedShippingRows: [] },
    parseNumber: (value) => Number.parseFloat(String(value ?? "").replace(/,/g, "")) || 0,
    toDateKey: () => "2026-09-08", toTimeKey: () => "10:00",
    getScannedBox: (item) => item?.scannedBox || null,
    getKnownBoxes: (item) => item?.scannedBox ? [item.scannedBox] : [],
    getSuccessfulShippingRows: (items) => items,
    requestApi: async (action, payload) => {
      assert.equal(action, "updateShippingStatus");
      assert.equal(payload.status, "출고대기");
      assert.equal(payload.allowPendingQuantityChange, true);
      assert.deepEqual({ ...payload.expectedBoxQuantities }, { 1: 120 });
      assert.deepEqual({ ...payload.boxQuantities }, { 1: 95 });
      savedMutation = applyMutation(action, payload, source, now);
      return savedMutation.result;
    }
  });
  vm.runInContext([
    extract("getEditableBoxQuantity"),
    extract("setScannedBoxQuantity"),
    extract("getBoxCurrentQuantity"),
    extract("getSelectedBoxQuantities"),
    extract("getSelectedExpectedBoxQuantities"),
    extract("markShippingItemsPending"),
    completeShippingItem
  ].join("\n"), context);

  const scannedItem = {
    managementId: "M-QR", productId: "P-QR", storage: "A", scannedBoxNumber: "1",
    scannedBox: { boxId: "M-QR-B001", number: 1, quantity: 120, currentQuantity: "120 ea", status: "보관", rawStatus: "보관" }
  };
  // Edit quantity twice before submitting pending — baseline must remain original server quantity 120.
  context.setScannedBoxQuantity(scannedItem, 100);
  context.setScannedBoxQuantity(scannedItem, 95);
  assert.equal(scannedItem.scannedServerQuantity, 120);
  assert.equal(scannedItem.scannedQuantityEdited, true);

  const result = await context.completeShippingItem({ ...scannedItem, scannedItems: [scannedItem] }, ["1"], "pending", ["M-QR-B001"]);
  assert.equal(result.updatedBoxRows, 1);
  assert.equal(savedMutation.state.boxes[0].status, "출고대기");
  assert.equal(savedMutation.state.boxes[0].quantity, 95);
  assert.equal(savedMutation.state.boxes[0].currentQuantity, "95 ea");

  context.markShippingItemsPending([scannedItem], []);
  assert.equal(scannedItem.scannedQuantityEdited, false);
  assert.equal(scannedItem.scannedServerQuantity, 0);
});
