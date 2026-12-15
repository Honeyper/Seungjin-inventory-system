import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const adminHtml = fs.readFileSync(new URL("../frontend/admin.html", import.meta.url), "utf8");
const adminJs = fs.readFileSync(new URL("../frontend/admin.js", import.meta.url), "utf8");
const u432Css = fs.readFileSync(new URL("../frontend/file-upload-u432.css", import.meta.url), "utf8");
const u432Js = fs.readFileSync(new URL("../frontend/file-upload-u432.js", import.meta.url), "utf8");

test("모든 파일 업로드 영역이 화이트 무드 Lucian #432 업로더로 연결된다", () => {
  assert.match(u432Css, /Lucian UX\/UI Prompt #432 · MIT License/);
  assert.match(u432Js, /Lucian UX\/UI Prompt #432 · MIT License/);
  assert.match(u432Css, /color-scheme:\s*light/);
  assert.match(u432Css, /:root\[data-theme="dark"\] \.u432/);
  assert.match(u432Css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(u432Css, /@keyframes u432-bob/);
  assert.match(u432Css, /@keyframes u432-drop/);

  assert.match(adminHtml, /file-upload-u432\.css\?v=/);
  assert.match(adminHtml, /file-upload-u432\.js\?v=/);
  assert.ok(adminHtml.indexOf("file-upload-u432.js") < adminHtml.indexOf("admin.js?v="));
  assert.match(adminHtml, /id="productImageU432Zone"/);
  assert.match(adminHtml, /class="product-image-header"/);
  assert.match(adminHtml, /class="product-image-body"/);
  assert.match(u432Css, /\.product-image-field:not\(:has\(\.product-image-preview\.has-image\)\) \.product-image-preview\s*\{[\s\S]*?display:\s*none;/);
  assert.match(u432Css, /\.product-image-field:has\(\.product-image-preview\.has-image\) \.product-image-body\s*\{[\s\S]*?grid-template-columns:\s*minmax\(0,\s*1fr\)\s*216px;/);
  assert.match(u432Css, /\.attachment-card\.attachment-edit-card\s*\{[\s\S]*?display:\s*flex;[\s\S]*?flex-direction:\s*column;/);
  assert.match(u432Css, /\.attachment-edit-card\.has-existing \.attachment-edit-body\s*\{[\s\S]*?grid-template-columns:\s*auto minmax\(0,\s*1fr\);/);
  assert.match(adminJs, /class="attachment-card attachment-edit-card/);
  assert.match(adminJs, /class="attachment-status-badge/);
  assert.match(adminJs, /SeungjinFileUploadU432\?\.enhanceZone/);
});

test("SeungjinFileUploadU432 파일 확장자와 용량 포맷을 정확히 계산한다", () => {
  const sandbox = {
    window: null,
    matchMedia: () => ({ matches: true })
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(u432Js, sandbox);

  const api = sandbox.SeungjinFileUploadU432;
  assert.ok(api);
  assert.equal(api.extractExt("invoice-2026.PNG"), "png");
  assert.equal(api.extractExt("noext"), "img");
  assert.equal(api.formatSize(500), "1KB");
  assert.equal(api.formatSize(512000), "500KB");
  assert.equal(api.formatSize(2.5 * 1024 * 1024), "2.5MB");
  assert.equal(api.MAX_BYTES, 10 * 1024 * 1024);
});
