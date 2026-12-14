import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const adminHtml = fs.readFileSync(new URL("../frontend/admin.html", import.meta.url), "utf8");
const viewerHtml = fs.readFileSync(new URL("../frontend/movement-plan-viewer.html", import.meta.url), "utf8");
const u317Css = fs.readFileSync(new URL("../frontend/sort-u317.css", import.meta.url), "utf8");
const u317Js = fs.readFileSync(new URL("../frontend/sort-u317.js", import.meta.url), "utf8");

test("관리자 화면과 입출고 계획 뷰어가 화이트 무드 Lucian #317 정렬 인터랙션을 연결한다", () => {
  assert.match(u317Css, /Lucian UX\/UI Prompt #317 · MIT License/);
  assert.match(u317Js, /Lucian UX\/UI Prompt #317 · MIT License/);
  assert.match(u317Css, /:root\[data-theme="dark"\]/);
  assert.match(u317Css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(u317Css, /\.u317-r-anim/);
  assert.match(u317Css, /\.u317-r-up/);
  assert.match(u317Css, /\.u317-r-dn/);
  assert.match(u317Css, /\.u317-delta/);

  assert.match(adminHtml, /sort-u317\.css\?v=/);
  assert.match(adminHtml, /sort-u317\.js\?v=/);
  assert.match(viewerHtml, /sort-u317\.css\?v=/);
  assert.match(viewerHtml, /sort-u317\.js\?v=/);
});

test("SeungjinSortU317이 행 키를 추출해 순번 열이 바뀌어도 같은 행을 매칭한다", () => {
  const sandbox = {
    window: null,
    matchMedia: () => ({ matches: true })
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(u317Js, sandbox);

  const api = sandbox.SeungjinSortU317;
  assert.ok(api);

  const rowWithAttr = {
    tagName: "TR",
    getAttribute(name) { return name === "data-purchase-order-id" ? "PO-1" : null; },
    querySelector() { return null; }
  };
  assert.equal(api.extractRowKey(rowWithAttr, 0), "data-purchase-order-id:PO-1");

  const rowWithNumberedFirstCell1 = {
    tagName: "TR",
    getAttribute() { return null; },
    querySelector() { return null; },
    cells: [{ textContent: "1" }, { textContent: "2차" }, { textContent: "누니" }, { textContent: "5,000 ea" }]
  };
  const rowWithNumberedFirstCell3 = {
    tagName: "TR",
    getAttribute() { return null; },
    querySelector() { return null; },
    cells: [{ textContent: "3" }, { textContent: "2차 ▲2" }, { textContent: "누니" }, { textContent: "5,000 ea" }]
  };
  assert.equal(
    api.extractRowKey(rowWithNumberedFirstCell1, 0),
    api.extractRowKey(rowWithNumberedFirstCell3, 2)
  );
});
