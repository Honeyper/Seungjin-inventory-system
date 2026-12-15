import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const adminHtml = fs.readFileSync(new URL("../frontend/admin.html", import.meta.url), "utf8");
const adminJs = fs.readFileSync(new URL("../frontend/admin.js", import.meta.url), "utf8");
const btnCss = fs.readFileSync(new URL("../frontend/action-buttons-ux.css", import.meta.url), "utf8");

test("입고 등록·새로고침 및 주요 액션 버튼이 화이트 무드 스프링 인터랙션으로 연결된다", () => {
  assert.match(adminHtml, /action-buttons-ux\.css\?v=/);
  assert.match(adminHtml, /id="inboundSubmitButton"/);
  assert.match(adminHtml, /class="primary-action inbound-submit ux-action-btn"/);
  assert.match(adminHtml, /class="ux-btn-spinner"/);
  assert.match(adminHtml, /class="ux-btn-check"/);
  assert.match(adminHtml, /<span class="ux-btn-label">등록<\/span>/);

  // Busy, success checkmark, error shake, refresh spin/done states
  assert.match(btnCss, /\.inbound-submit\.ux-action-btn\.is-busy/);
  assert.match(btnCss, /\.inbound-submit\.ux-action-btn\.is-ok/);
  assert.match(btnCss, /\.inbound-submit\.ux-action-btn\.is-err/);
  assert.match(btnCss, /\.inbound-submit\.ux-action-btn \.ux-btn-label\s*\{[\s\S]*?white-space:\s*nowrap;/);
  assert.match(btnCss, /\.compact-action:hover:not\(:disabled\) \.refresh-action-icon svg\s*\{[\s\S]*?rotate\(90deg\)/);
  assert.match(btnCss, /\.compact-action\.is-done/);
  assert.match(btnCss, /@media \(prefers-reduced-motion: reduce\)/);

  // admin.js hooks busy/ok/err/done transitions cleanly
  assert.match(adminJs, /inboundSubmitButton\.classList\.toggle\("is-busy", isSaving\)/);
  assert.match(adminJs, /flashInboundSubmitSuccess\(\)/);
  assert.match(adminJs, /flashInboundSubmitError\(\)/);
  assert.match(adminJs, /flashRefreshButtonDone\(refreshInboundListButton\)/);
});
