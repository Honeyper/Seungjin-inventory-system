import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const adminHtml = fs.readFileSync(new URL("../frontend/admin.html", import.meta.url), "utf8");
const adminJs = fs.readFileSync(new URL("../frontend/admin.js", import.meta.url), "utf8");
const u430Css = fs.readFileSync(new URL("../frontend/person-picker-u430.css", import.meta.url), "utf8");
const u430Js = fs.readFileSync(new URL("../frontend/person-picker-u430.js", import.meta.url), "utf8");

test("생산계획 작업자 선택이 화이트 무드 Lucian #430 피커로 연결된다", () => {
  assert.match(u430Css, /Lucian UX\/UI Prompt #430 · MIT License/);
  assert.match(u430Js, /Lucian UX\/UI Prompt #430 · MIT License/);
  assert.match(u430Css, /color-scheme:\s*light/);
  assert.match(u430Css, /:root\[data-theme="dark"\] \.u430/);
  assert.match(u430Css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(u430Css, /@keyframes u430-row/);
  assert.match(u430Css, /@keyframes u430-swap/);
  assert.match(u430Css, /\.u430 \.u430-o\[aria-selected="true"\] \.u430-ck/);

  assert.match(adminHtml, /person-picker-u430\.css\?v=/);
  assert.match(adminHtml, /person-picker-u430\.js\?v=/);
  assert.ok(adminHtml.indexOf("person-picker-u430.js") < adminHtml.indexOf("admin.js?v="));
  assert.match(adminJs, /SeungjinPersonPickerU430\?\.getSharedPicker/);
  assert.match(adminJs, /u430-tr-inline/);
});

test("SeungjinPersonPickerU430 아바타 색상과 이니셜이 일관되게 생성된다", () => {
  const sandbox = {
    window: null,
    matchMedia: () => ({ matches: true })
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(u430Js, sandbox);

  const api = sandbox.SeungjinPersonPickerU430;
  assert.ok(api);
  assert.equal(api.getAvatarInitial("김철수"), "김");
  assert.equal(api.getAvatarInitial(""), "·");
  assert.equal(api.getAvatarColor("", "employee"), "#cbd5e1");
  assert.equal(api.getAvatarColor("김철수", "employee"), api.getAvatarColor("김철수", "employee"));
  assert.match(api.getAvatarColor("진성", "company"), /^#[0-9A-Fa-f]{6}$/);
});
