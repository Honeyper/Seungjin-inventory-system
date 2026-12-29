import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { loadFunctions } from "./helpers/frontend-runtime.mjs";

const adminSource = await readFile(new URL("../frontend/admin.js", import.meta.url), "utf8");
const adminHtml = await readFile(new URL("../frontend/admin.html", import.meta.url), "utf8");

function createAutoRoundHarness({ orders = [], products = [], formMode = "create", manuallyEdited = false } = {}) {
  const state = {
    purchaseOrders: orders,
    purchaseOrderFormMode: formMode,
    purchaseOrderRoundManuallyEdited: manuallyEdited
  };
  const purchaseOrderProduct = { value: "" };
  const purchaseOrderProductId = { value: "" };
  const purchaseOrderClient = { value: "" };
  const purchaseOrderStartDate = { value: "2026-12-29" };
  const purchaseOrderRound = { value: "" };

  const ctx = loadFunctions(
    adminSource,
    [
      "parsePurchaseOrderCodeParts",
      "formatPurchaseOrderDateCode",
      "buildAutoPurchaseOrderRound",
      "syncAutoPurchaseOrderRound"
    ],
    {
      state,
      purchaseOrderProduct,
      purchaseOrderProductId,
      purchaseOrderClient,
      purchaseOrderStartDate,
      purchaseOrderRound,
      getProductByCode: (code) => products.find((item) => item.productCode === code) || null
    }
  );

  return {
    ...ctx,
    state,
    purchaseOrderProduct,
    purchaseOrderProductId,
    purchaseOrderClient,
    purchaseOrderStartDate,
    purchaseOrderRound
  };
}

test("발주명은 업체코드-날짜-제품코드-순번 형식으로 생성되고 동일 업체/날짜/제품 순번이 증가한다", () => {
  const harness = createAutoRoundHarness({
    orders: [
      { productId: "KR-0024", startDate: "2026-12-29", orderRound: "KR-261229-0024-01", status: "" },
      { productId: "KR-0024", startDate: "2026-12-28", orderRound: "KR-261228-0024-01", status: "" },
      { productId: "KR-0025", startDate: "2026-12-29", orderRound: "KR-261229-0025-01", status: "" }
    ]
  });

  assert.equal(
    harness.buildAutoPurchaseOrderRound({ productId: "KR-0024", clientName: "(주)케이알", startDate: "2026-12-29" }),
    "KR-261229-0024-02"
  );
  assert.equal(
    harness.buildAutoPurchaseOrderRound({ productId: "KR-0024", clientName: "(주)케이알", startDate: "2026-12-30" }),
    "KR-261230-0024-01"
  );
  assert.equal(
    harness.buildAutoPurchaseOrderRound({ productId: "JUS-0017", clientName: "(주)장업시스템", startDate: "2026-12-29" }),
    "JUS-261229-0017-01"
  );
  assert.equal(
    harness.buildAutoPurchaseOrderRound({ productId: "KR-0025", clientName: "(주)케이알", startDate: "2026-12-29" }),
    "KR-261229-0025-02"
  );
});

test("기존 중간 순번이나 수동 발주명이 있어도 중복 없이 다음 순번을 계산한다", () => {
  const harness = createAutoRoundHarness({
    orders: [
      { productId: "KR-0024", startDate: "2026-12-29", orderRound: "KR-261229-0024-02", status: "취소" },
      { productId: "NP-0001", startDate: "2026-12-29", orderRound: "긴급발주", status: "" }
    ]
  });

  // 취소된 02번이 있더라도 중복 방지를 위해 03으로 진행
  assert.equal(
    harness.buildAutoPurchaseOrderRound({ productId: "KR-0024", startDate: "2026-12-29" }),
    "KR-261229-0024-03"
  );
  // 같은 날짜·제품에 기존 수동 발주 1건이 있으면 다음 순번 02 부여
  assert.equal(
    harness.buildAutoPurchaseOrderRound({ productId: "NP-0001", startDate: "2026-12-29" }),
    "NP-261229-0001-02"
  );
  // 하이픈 없는 제품 ID도 업체명 폴백으로 안전하게 생성
  assert.equal(
    harness.buildAutoPurchaseOrderRound({ productId: "CUSTOM01", clientName: "(주)승진", startDate: "2026-12-29" }),
    "승진-261229-CUSTOM01-01"
  );
});

test("신규 등록에서 제품·발주일 변경 시 자동 갱신되고, 수동 수정 및 수정 모드에서는 덮어쓰지 않는다", () => {
  const harness = createAutoRoundHarness({
    products: [
      { productCode: "KR-0024", clientName: "(주)케이알", productName: "메디큐브 퍼밍멀티밤" },
      { productCode: "JUS-0017", clientName: "(주)장업시스템", productName: "헤라 센슈얼 글로스" }
    ],
    orders: [
      { productId: "KR-0024", startDate: "2026-12-29", orderRound: "KR-261229-0024-01", status: "" }
    ]
  });

  harness.purchaseOrderProduct.value = "KR-0024";
  harness.syncAutoPurchaseOrderRound();
  assert.equal(harness.purchaseOrderRound.value, "KR-261229-0024-02");

  // 날짜 변경 시 자동 갱신
  harness.purchaseOrderStartDate.value = "2026-12-30";
  harness.syncAutoPurchaseOrderRound();
  assert.equal(harness.purchaseOrderRound.value, "KR-261230-0024-01");

  // 제품 변경 시 자동 갱신
  harness.purchaseOrderProduct.value = "JUS-0017";
  harness.syncAutoPurchaseOrderRound();
  assert.equal(harness.purchaseOrderRound.value, "JUS-261230-0017-01");

  // 사용자가 직접 수정한 뒤에는 날짜/제품이 바뀌어도 덮어쓰지 않음
  harness.purchaseOrderRound.value = "장업 긴급 발주";
  harness.state.purchaseOrderRoundManuallyEdited = true;
  harness.purchaseOrderStartDate.value = "2026-12-31";
  harness.syncAutoPurchaseOrderRound();
  assert.equal(harness.purchaseOrderRound.value, "장업 긴급 발주");

  // 수정 모드에서는 기존 발주명을 유지
  harness.state.purchaseOrderFormMode = "edit";
  harness.state.purchaseOrderRoundManuallyEdited = false;
  harness.purchaseOrderRound.value = "기존발주명";
  harness.syncAutoPurchaseOrderRound();
  assert.equal(harness.purchaseOrderRound.value, "기존발주명");
});

test("신규 발주 등록 입력란 안내 문구와 날짜 변경 이벤트가 연결되어 있다", () => {
  assert.match(adminHtml, /<input id="purchaseOrderRound" placeholder="제품 선택 시 자동 생성"/);
  assert.match(adminSource, /purchaseOrderStartDateRoot\?\.addEventListener\("input", handlePurchaseOrderStartDateChange\)/);
  assert.match(adminSource, /purchaseOrderStartDate\?\.addEventListener\("change", handlePurchaseOrderStartDateChange\)/);
});
