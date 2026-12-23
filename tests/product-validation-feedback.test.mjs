import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import test from "node:test";

const source = fs.readFileSync(new URL("../frontend/admin.js", import.meta.url), "utf8");

function makeInput(value) {
  const classes = new Set();
  const attrs = new Map();
  let focused = false;
  let scrolled = false;
  return {
    value,
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c)
    },
    setAttribute: (k, v) => attrs.set(k, v),
    removeAttribute: (k) => attrs.delete(k),
    getAttribute: (k) => attrs.get(k),
    focus: () => { focused = true; },
    scrollIntoView: () => { scrolled = true; },
    get _focused() { return focused; },
    get _scrolled() { return scrolled; }
  };
}

function setup(inputs = []) {
  const toasts = [];
  const formMessages = [];
  const context = vm.createContext({
    state: { isSavingProduct: false, productFormMode: "edit", editingProductCode: "JUS-0030" },
    productProcessType: { value: "print" },
    productFinalProcess: { value: "1도", dataset: {} },
    productOrderQuantity: { value: "" },
    productBoxQuantity: { value: "500" },
    productTrayQuantity: { value: "50" },
    productFormMessage: { textContent: "", scrollIntoView() {} },
    productShippingProductNames: {
      querySelectorAll(selector) {
        if (selector === "input.is-validation-error") {
          return inputs.filter((item) => item.classList.contains("is-validation-error"));
        }
        return inputs;
      }
    },
    normalizeCommonContainerProductNames(raw) {
      return Array.isArray(raw) ? raw.map((v) => String(v || "").trim()).filter(Boolean) : JSON.parse(raw || "[]").map((v) => String(v || "").trim()).filter(Boolean);
    },
    setFormMessage(msg) { formMessages.push(msg); },
    showToast(msg, opts) { toasts.push({ msg, opts }); },
    setProductSaving() {},
    resolveProductImageUrls: async () => [],
    requestApi: async () => { throw new Error("서버 저장 오류 테스트"); },
    getProductFormPayload() {
      return {
        "업체명": "(주)장업시스템",
        "제품명": "누니 립오일 캡코팅",
        "최종공정": "1도",
        "1도 공정": "실크",
        "사용 여부": "사용중",
        "박스당 수량": "500 ea",
        "트레이 수량": "50 ea",
        "공용용기 제품": "유",
        "출고시 제품 종류 수": inputs.length,
        "출고시 제품명 목록": JSON.stringify(inputs.map((i) => i.value.trim()).filter(Boolean))
      };
    }
  });
  const helpers = source.slice(
    source.indexOf("function clearCommonContainerNameErrors()"),
    source.indexOf("function getCommonContainerProductNameValues()")
  );
  const saveBlock = source.slice(
    source.indexOf("async function saveProduct()"),
    source.indexOf("function getProductFormPayload()")
  );
  const validateBlock = source.slice(
    source.indexOf("function validateProductPayload("),
    source.indexOf("function setProductSaving(")
  );
  vm.runInContext(helpers + "\n" + saveBlock + "\n" + validateBlock, context);
  return { context, toasts, formMessages };
}

test("공용용기 출고 제품명이 중복되면 정확한 번호와 이름을 토스트 알림으로 표시하고 중복 입력칸을 강조한다", async () => {
  const inputs = Array.from({ length: 26 }, (_, i) => makeInput(`제품 ${i + 1}`));
  inputs[15] = makeInput("애플 애플휘그 립오일");
  inputs[25] = makeInput("애플 애플휘그 립오일");
  const { context, toasts, formMessages } = setup(inputs);

  await context.saveProduct();

  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].opts.type, "error");
  assert.match(toasts[0].msg, /16번 · 26번/);
  assert.match(toasts[0].msg, /애플 애플휘그 립오일/);
  assert.equal(formMessages[0], toasts[0].msg);
  assert.equal(inputs[15].classList.contains("is-validation-error"), true);
  assert.equal(inputs[25].classList.contains("is-validation-error"), true);
  assert.equal(inputs[25]._focused, true);
  assert.equal(inputs[25]._scrolled, true);
});

test("공용용기 출고 제품명이 비어 있으면 해당 번호를 토스트 알림으로 표시하고 강조한다", async () => {
  const inputs = [makeInput("제품 A"), makeInput(""), makeInput("제품 C")];
  const { context, toasts } = setup(inputs);

  await context.saveProduct();

  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].opts.type, "error");
  assert.match(toasts[0].msg, /2번/);
  assert.equal(inputs[1].classList.contains("is-validation-error"), true);
  assert.equal(inputs[1]._focused, true);
});

test("서버 저장 실패 시에도 토스트 알림으로 오류 메시지를 즉시 표시한다", async () => {
  const inputs = [makeInput("제품 A"), makeInput("제품 B")];
  const { context, toasts } = setup(inputs);

  await context.saveProduct();

  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].opts.type, "error");
  assert.match(toasts[0].msg, /서버 저장 오류 테스트/);
});
