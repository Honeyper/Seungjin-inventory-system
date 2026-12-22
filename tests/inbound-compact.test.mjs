import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { adminSource, loadFunctions } from "./helpers/frontend-runtime.mjs";

const ui = loadFunctions(adminSource, [
  "renderListProductThumb", "shippingThumbnailUrl", "normalizeInboundSummaryProductImageUrl",
  "getProductImageUrls", "normalizeProductImageUrls", "findMasterProductForRegisteredRow", "normalizeSearchText",
  "isSharedInbound", "isCommonContainerProduct", "normalizeCommonContainerProductNames", "normalizeEditableValue", "inboundOrderName",
  "listProductForRow", "renderListProductCell", "renderInboundListRow", "inboundListAmount", "formatNumber", "normalizeDisplayValue",
  "parseShippingSettlementNumber", "renderQrActionButton", "isQrGeneratedForItem",
  "getInboundQrSelectionKey", "renderInboundRowActionButton", "escapeAttribute", "escapeHtml"
], { MAX_PRODUCT_IMAGE_COUNT: 10, state: { products: [
  { productId: "P1", productName: "용기", productImageUrls: ["https://example.com/a.png", "https://example.com/b.png"] },
  { productCode: "P2", productName: "용기", productImageUrl: "https://example.com/c.png" }
], inboundQrSelection: new Set() } });

test("입고 제품 사진은 같은 이름이어도 제품 코드로 구분하고 사진이 없으면 아이콘만 남긴다", () => {
  const row = productId => ui.renderInboundListRow({ productId, productName: "용기" });
  assert.ok(row("P1").includes('src="https://example.com/a.png"'));
  assert.ok(row("P1").includes("https://example.com/b.png"));
  assert.ok(row("P2").includes('src="https://example.com/c.png"'));
  assert.ok(row("P2").indexOf("<img ") < row("P2").indexOf("<strong>용기"));
  assert.match(row("P3"), /ti-package/);
  assert.doesNotMatch(row("P3"), /data-list-images|<img /);
});

test("입고 목록 QR 버튼에 아이콘과 상태별 전체 문구를 표시한다", () => {
  for (const [qrPrintStatus, label] of [["", "QR 생성"], ["QR 생성", "QR 보기"]]) {
    const button = ui.renderQrActionButton({ qrPrintStatus }, "inbound");
    assert.match(button, /<svg /);
    assert.ok(button.includes(`<span>${label}</span>`));
    assert.ok(button.includes(`aria-label="${label}"`));
  }
});

test("입고 목록 10열에서 수량과 박스 구성, QR과 관리 대상이 일치한다", () => {
  const row = ui.renderInboundListRow({
    managementId: "IN-1", productId: "YNJ-0012", productName: "A <B>", clientName: "YNJ",
    inboundDate: "2026-12-22", inboundTime: "10:25", registrant: "등록자", inboundType: "이관",
    batch: "2차", purchaseOrderRound: "본생산", process: "박 인쇄",
    boxQuantity: "500 ea", inboundBoxCount: "24 box", remainQuantity: "120ea",
    inboundTotalQuantity: "12,120 ea", boxTotalCount: "25 box", inspectionQuantity: 12120,
    defectQuantity: "12 ea", defectRate: "0.10%"
  });
  const cells = Array.from(row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g), m => m[1]);
  assert.equal(cells.length, 10);
  assert.match(cells[0], /data-qr-inbound="IN-1"/);
  assert.match(cells[9], /data-inbound-record="IN-1" data-inbound-product="YNJ-0012"/);
  assert.deepEqual(cells.slice(1, 9).map(cell => cell.replace(/<[^>]+>/g, " ").replace(/\s+/g, "")), [
    "2026.12.2210:25·등록자", "A&lt;B&gt;YNJ", "본생산2차", "이관박인쇄",
    "500ea×24box+120ea", "12,12025박스", "12,120", "120.10%"
  ]);
});

test("0과 미입력 수량을 구분하고 단위나 HTML을 중복 삽입하지 않는다", () => {
  for (const value of [0, "0 ea", "0개"]) assert.equal(ui.inboundListAmount(value, "ea").replace(/<[^>]+>/g, ""), "0ea");
  for (const value of [null, undefined, "", "-"]) assert.equal(ui.inboundListAmount(value, "box"), "—");
  assert.equal(ui.inboundListAmount("1,200 BOX", "박스"), "1,200박스");
  assert.equal(ui.inboundListAmount("<img>"), "&lt;img&gt;");
});

test("묶은 입고 열에 16가지 정렬 기준이 모두 남아 있다", () => {
  const html = readFileSync(new URL("../frontend/admin.html", import.meta.url), "utf8");
  const head = html.split('class="product-table inbound-table">')[1].split("</thead>")[0];
  assert.equal(head.match(/<th\b/g).length, 10);
  const keys = Array.from(head.matchAll(/data-inbound-sort="(\d+)"/g), m => Number(m[1]));
  for (const key of [8, 9, 10]) {
    for (const dir of ["asc", "desc"]) assert.ok(head.includes(`value="${key}:${dir}"`));
    keys.push(key);
  }
  assert.deepEqual(keys.sort((a,b) => a-b), Array.from({length: 16}, (_,i) => i+1));
});

test("입고 목록의 여섯 열은 기본 제목만 표시하고 보조 정렬에는 접근 가능한 이름을 둔다", () => {
  const html = readFileSync(new URL("../frontend/admin.html", import.meta.url), "utf8");
  const groups = Array.from(html.matchAll(/<div class="in-sort-main">([\s\S]*?)<\/div>/g), m => m[1]);
  assert.deepEqual(groups.map(group => group.replace(/<[^>]+>/g, "").trim()),
    ["입고일", "제품명", "발주명", "입고 유형", "입고 수량", "불량 수량"]);
  ["등록자", "거래처", "차수", "최종공정", "총 박스", "불량률"].forEach((name, i) => {
    assert.ok(groups[i].includes(`aria-label="${name} 정렬"`));
  });
});
