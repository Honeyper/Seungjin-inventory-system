import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const adminHtml = fs.readFileSync(new URL("../frontend/admin.html", import.meta.url), "utf8");
const adminJs = fs.readFileSync(new URL("../frontend/admin.js", import.meta.url), "utf8");
const movementPlanJs = fs.readFileSync(new URL("../frontend/movement-plan.js", import.meta.url), "utf8");
const btnCss = fs.readFileSync(new URL("../frontend/action-buttons-ux.css", import.meta.url), "utf8");

test("입고·작업관리(생산계획·입출고 계획·현장 도면) 및 전체 주요 버튼이 화이트 무드 스프링 인터랙션으로 연결된다", () => {
  assert.match(adminHtml, /action-buttons-ux\.css\?v=/);
  assert.ok(adminHtml.indexOf("movement-plan.css") < adminHtml.indexOf("action-buttons-ux.css"));
  assert.ok(adminHtml.indexOf("floor-plan.css") < adminHtml.indexOf("action-buttons-ux.css"));
  assert.match(adminHtml, /id="inboundSubmitButton"/);
  assert.match(adminHtml, /class="primary-action inbound-submit ux-action-btn"/);
  assert.match(adminHtml, /class="ux-btn-spinner"/);
  assert.match(adminHtml, /class="ux-btn-check"/);
  assert.match(adminHtml, /<span class="ux-btn-label">등록<\/span>/);

  // Global coverage: inbound, work-management (production-plan, movement-plan, floor-plan), modals, shipping
  assert.match(btnCss, /\.production-plan-button\.primary/);
  assert.match(btnCss, /\.production-plan-button\.secondary/);
  assert.match(btnCss, /\.production-plan-date-control > button/);
  assert.match(btnCss, /\.movement-plan-views button\[aria-pressed="true"\]/);
  assert.match(btnCss, /\.fp-btn\.primary/);
  assert.match(btnCss, /\.primary-modal-action:not\(\.shipping-cancel-confirm-button\)/);
  assert.match(btnCss, /\.secondary-modal-action/);
  assert.match(btnCss, /\.shipping-row-button\.primary/);

  // Busy, success checkmark, error shake, refresh spin/done states
  assert.match(btnCss, /\.inbound-submit\.ux-action-btn\.is-busy/);
  assert.match(btnCss, /\.inbound-submit\.ux-action-btn\.is-ok/);
  assert.match(btnCss, /\.inbound-submit\.ux-action-btn\.is-err/);
  assert.match(btnCss, /\.inbound-submit\.ux-action-btn \.ux-btn-label\s*\{[\s\S]*?white-space:\s*nowrap;/);
  assert.match(btnCss, /\.compact-action:hover:not\(:disabled\) \.refresh-action-icon svg\s*\{[\s\S]*?rotate\(90deg\)/);
  assert.match(btnCss, /\.production-plan-button:hover:not\(:disabled\) \.ti-refresh/);
  assert.match(btnCss, /\.production-plan-button\.secondary\.is-loading/);
  assert.match(btnCss, /\.production-plan-button\.primary\.is-busy/);
  assert.match(btnCss, /\.compact-action\.is-done/);
  assert.match(btnCss, /@media \(prefers-reduced-motion: reduce\)/);

  // admin.js & movement-plan.js hooks busy/ok/err/done transitions cleanly
  assert.match(adminJs, /inboundSubmitButton\.classList\.toggle\("is-busy", isSaving\)/);
  assert.match(adminJs, /flashInboundSubmitSuccess\(\)/);
  assert.match(adminJs, /flashInboundSubmitError\(\)/);
  assert.match(adminJs, /flashRefreshButtonDone\(refreshInboundListButton\)/);
  assert.match(adminJs, /syncProductionPlanButton\.classList\.add\("is-loading"\)/);
  assert.match(adminJs, /flashRefreshButtonDone\(saveProductionPlanButton\)/);
  assert.match(movementPlanJs, /save\.classList\?\.toggle\("is-busy", isSaving\)/);
  assert.match(movementPlanJs, /refresh\.classList\?\.toggle\("is-loading", isRefreshing\)/);
  assert.match(movementPlanJs, /flashButtonDone\(save\)/);
});
