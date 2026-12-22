import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const adminHtml = fs.readFileSync(new URL("../frontend/admin.html", import.meta.url), "utf8");
const viewerHtml = fs.readFileSync(new URL("../frontend/movement-plan-viewer.html", import.meta.url), "utf8");
const controlsJs = fs.readFileSync(new URL("../frontend/movement-plan-controls.js", import.meta.url), "utf8");
const u431Css = fs.readFileSync(new URL("../frontend/date-picker-u431.css", import.meta.url), "utf8");
const u431Js = fs.readFileSync(new URL("../frontend/date-picker-u431.js", import.meta.url), "utf8");

test("관리자 화면과 입출고 계획 뷰어가 Lucian #431 화이트 무드 달력을 연결한다", () => {
  assert.match(u431Css, /Lucian UX\/UI Prompt #431 · MIT License/);
  assert.match(u431Js, /Lucian UX\/UI Prompt #431 · MIT License/);
  assert.match(u431Css, /color-scheme:\s*light/);
  assert.match(u431Css, /:root\[data-theme="dark"\] \.u431/);
  assert.match(u431Css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(u431Css, /\.u431 \.u431-sel/);
  assert.match(u431Css, /@keyframes u431-l/);
  assert.match(u431Css, /@keyframes u431-r/);

  assert.match(adminHtml, /<html lang="ko" class="admin-root" data-theme="light">/);
  assert.match(adminHtml, /date-picker-u431\.css\?v=/);
  assert.match(adminHtml, /date-picker-u431\.js\?v=/);
  assert.ok(adminHtml.indexOf("date-picker-u431.js") < adminHtml.indexOf("movement-plan-controls.js"));

  assert.match(viewerHtml, /<html lang="ko" class="movement-viewer-root" data-theme="light">/);
  assert.match(viewerHtml, /date-picker-u431\.css\?v=/);
  assert.match(viewerHtml, /date-picker-u431\.js\?v=/);
  assert.ok(viewerHtml.indexOf("date-picker-u431.js") < viewerHtml.indexOf("movement-plan-controls.js"));

  assert.match(controlsJs, /SeungjinDatePickerU431\?\.createDialogCalendar/);
});

test("SeungjinDatePickerU431 날짜 파싱·포맷이 과거와 미래 날짜를 자유롭게 처리한다", () => {
  const sandbox = {
    window: null,
    matchMedia: () => ({ matches: true })
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(u431Js, sandbox);

  const api = sandbox.SeungjinDatePickerU431;
  assert.ok(api);
  assert.match(api.todayIso(), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(api.formatIso(api.parseIso("2024-02-29")), "2024-02-29");
  assert.equal(api.formatIso(api.parseIso("2028-01-15")), "2028-01-15");
  assert.equal(api.parseIso("2026-02-30"), null);
  assert.equal(api.parseIso(""), null);
});
