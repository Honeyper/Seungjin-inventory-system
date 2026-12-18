import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import vm from "node:vm";
import { readOrderMovements, buildOrderShippingLinks, summarizePurchaseOrderShipping, readPurchaseOrdersWithShipping } from "../supabase/functions/seungjin-dev-gateway/purchase-order-shipping.js";

const orders = [
  { purchaseOrderId: "PO1", productId: "P1", totalOrderQuantity: 1000, accumulatedInboundQuantity: 1400 },
  { purchaseOrderId: "PO2", productId: "P1", totalOrderQuantity: 1000 },
  { purchaseOrderId: "PO3", productId: "P2", totalOrderQuantity: 0 },
];
const inbounds = [
  { management_id: "IN1", product_id: "P1", purchase_order_id: "PO1" },
  { management_id: "IN2", product_id: "P1", purchase_order_id: "PO2" },
];
const box = (id, overrides = {}) => ({ box_id: id, management_id: "IN1", product_id: "P1", quantity: 100, status: "출고완료", shipping_type: "정상출고", ...overrides });

test("입고 100% 경계와 출고 우선 상태를 필터 및 요약에도 동일하게 적용한다", () => {
  const source = fs.readFileSync(new URL("../frontend/admin.js", import.meta.url), "utf8");
  const functions = source.slice(source.indexOf("function applyPurchaseOrderFilters("), source.indexOf("function getPurchaseOrderById("));
  const fixtures = [
    { totalOrderQuantity: 1000, accumulatedInboundQuantity: 0 },
    { totalOrderQuantity: 1000, accumulatedInboundQuantity: 999.9 },
    { totalOrderQuantity: 1000, accumulatedInboundQuantity: 1000 },
    { totalOrderQuantity: 1000, accumulatedInboundQuantity: 1400 },
    { totalOrderQuantity: 1000, accumulatedInboundQuantity: 500, accumulatedShippingQuantity: 1 },
    { totalOrderQuantity: 1000, accumulatedInboundQuantity: 1400, accumulatedShippingQuantity: 1000 },
    { totalOrderQuantity: 1000, accumulatedInboundQuantity: 1400, accumulatedShippingQuantity: 1400 },
    { status: "취소", totalOrderQuantity: 1000, accumulatedInboundQuantity: 1400 },
  ];
  const context = { purchaseOrderColumnSort: null, state: { orderPhotos:new Map(), purchaseOrders: fixtures, purchaseOrderQuery: "", orderTab:"진행 중",expandedOrder:null }, closePurchaseOrderActionMenu() {}, purchaseOrderTableBody: {}, purchaseOrderListStatus: {}, purchaseOrderCountLabel: {}, poPages:{}, poTabs:{}, poClient:{}, formatNumber:n=>Number(n).toLocaleString("ko-KR"),getCurrentView:()=>"purchase-orders",getProductByCode(){return {}},getProductImageUrls:()=>[], escapeHtml: String, escapeAttribute: String };
  vm.runInNewContext(functions + "\napplyPurchaseOrderFilters();", context);
  const statuses = fixtures.map((order) => context.getPurchaseOrderDisplayStatus(order));
  assert.deepEqual(statuses, ["입고중", "입고중", "입고완료", "입고완료", "작업중", "발주완료", "발주완료", "취소"]);
  assert.match(context.poTabs.innerHTML,/진행 중 <span>5/);
  assert.match(context.poTabs.innerHTML,/마감 완료 <span>2/);
  assert.match(context.poTabs.innerHTML,/취소 <span>1/);
  context.state.orderTab = "부분출고";
  vm.runInNewContext("applyPurchaseOrderFilters();", context);
  assert.equal(context.state.filteredPurchaseOrders.length, 1);
  assert.match(context.purchaseOrderTableBody.innerHTML, /data-status="부분출고"/);
  context.state.orderTab = "마감 완료";
  vm.runInNewContext("applyPurchaseOrderFilters();", context);
  assert.equal(context.state.filteredPurchaseOrders.length, 2);
  assert.match(context.purchaseOrderTableBody.innerHTML, /data-status="출고완료"/);
  assert.equal(context.getPurchaseOrderDisplayStatus({ ...fixtures[4], accumulatedShippingQuantity: 0 }), "입고중");
  assert.equal(context.getPurchaseOrderDisplayStatus({ totalOrderQuantity: 0, accumulatedShippingQuantity: 1 }), "작업중");
});

test("발주 표 열 너비는 합계 100%이고 발주량을 오른쪽에 정렬한다", () => {
  const html = fs.readFileSync(new URL("../frontend/admin.html", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../frontend/purchase-orders.css", import.meta.url), "utf8");
  const columns = html.match(/po-table">\s*<colgroup>([\s\S]*?)<\/colgroup>/)[1];
  const widths = [...columns.matchAll(/width:([\d.]+)%/g)].map((match) => Number(match[1]));
  assert.equal(widths.length, 10);
  assert.equal(widths.reduce((a, b) => a + b, 0), 100);
  assert.match(css, /\.po-table\s*\{[^}]*table-layout: fixed/);
  assert.match(css, /\.po-table :is\(th,td\):nth-child\(5\)\s*\{ text-align: right/);
});

test("해당 발주에 연결된 정상 출고 박스만 집계하고 취소 및 특수출고는 제외한다", () => {
  const links = buildOrderShippingLinks(orders, [...inbounds, inbounds[0]]);
  const result = summarizePurchaseOrderShipping(orders, links, [
    box("B1", { quantity: "600 ea" }), box("B1"),
    box("B2", { management_id: "IN2", quantity: "1,400" }),
    box("B3", { management_id: "UNLINKED" }), box("B4", { product_id: "P2" }),
    ...["보관", "출고대기", "폐기", "출고보류"].map((status) => box(status, { status })),
    ...["반출", "이관(코팅)", "이관(2공장)", "재고조정"].map((shipping_type) => box(shipping_type, { shipping_type })),
    box("adjustment", { raw_status: "출고완료(재고조정)" }),
    box("cancelled", { raw_status: "보관" }),
  ]);
  assert.deepEqual(result.map((o) => [o.accumulatedShippingQuantity, o.shippingRate, o.remainingShippingQuantity]), [[600, 0.6, 400], [1400, 1.4, 0], [0, null, 0]]);
  assert.equal(result[0].accumulatedInboundQuantity, 1400);
  assert.equal(orders[0].accumulatedShippingQuantity, undefined);
});

test("연결 모호성, SKU 불일치, 잘못된 수량은 다른 발주에 합산하지 않는다", () => {
  const links = buildOrderShippingLinks(orders, [...inbounds, { ...inbounds[0], purchase_order_id: "PO2" }, { management_id: "IN3", product_id: "P2", purchase_order_id: "PO1" }]);
  assert.equal(summarizePurchaseOrderShipping(orders, links, [box("B1"), box("B2", { management_id: "IN3" })])[0].accumulatedShippingQuantity, 0);
  const valid = buildOrderShippingLinks(orders, inbounds);
  const result = summarizePurchaseOrderShipping(orders, valid, [box("negative", { quantity: -1 }), box("nan", { quantity: "bad" }), box("legacy", { quantity: 50, shipping_type: null })]);
  assert.equal(result[0].accumulatedShippingQuantity, 50);
});

test("발주가 없으면 추가 조회 없이 종료하고 조회 실패를 숨기지 않는다", async () => {
  let calls = 0;
  assert.deepEqual(await readPurchaseOrdersWithShipping(async () => { calls++; return []; }), { purchaseOrders: [] });
  assert.equal(calls, 1);
  await assert.rejects(readPurchaseOrdersWithShipping(async () => { throw Error("database unavailable"); }), /database unavailable/);
});

test("연결 입고 ID만 50개씩 제한 조회하며 큰 data 본문을 읽지 않는다", async () => {
  const paths = [];
  const result = await readPurchaseOrdersWithShipping(async (path) => {
    paths.push(path);
    if (path.startsWith("dev_purchase_orders?")) return orders.map((data) => ({ data }));
    if (path.startsWith("dev_inbounds?")) return Array.from({ length: 51 }, (_, i) => ({ ...inbounds[0], management_id: `IN${i}` }));
    const ids = JSON.parse(`[${decodeURIComponent(path.match(/in\.\((.*?)\)/)[1])}]`);
    assert.ok(ids.length <= 50);
    assert.match(path, /quantity:data->>quantity/);
    assert.doesNotMatch(path, /select=data(?:&|$)/);
    return ids.map((id) => box(id, { management_id: id }));
  });
  assert.equal(paths.length, 4);
  assert.equal(result.purchaseOrders[0].accumulatedShippingQuantity, 5100);
});

test("발주 표에 입고와 출고를 분리한 10칸을 표시하고 초과율은 잘리지 않는다", () => {
  const source = fs.readFileSync(new URL("../frontend/admin.js", import.meta.url), "utf8");
  const html = fs.readFileSync(new URL("../frontend/admin.html", import.meta.url), "utf8");
  const renderer = source.slice(source.indexOf("function renderPurchaseOrders("), source.indexOf("function getPurchaseOrderById("));
  const context = { state: { orderPhotos:new Map(), purchaseOrders: orders, filteredPurchaseOrders: [{ ...orders[0], accumulatedShippingQuantity: 1400, shippingRate: 1.4, remainingShippingQuantity: 0 }] }, closePurchaseOrderActionMenu() {}, purchaseOrderTableBody: {}, purchaseOrderListStatus: {}, purchaseOrderCountLabel: {}, poPages:{}, poTabs:{}, poClient:{}, formatNumber:n=>Number(n).toLocaleString("ko-KR"),getCurrentView:()=>"purchase-orders",getProductByCode(){return {}},getProductImageUrls:()=>[], escapeHtml: String, escapeAttribute: String };
  vm.runInNewContext(renderer + "\nrenderPurchaseOrders();", context);
  assert.equal((context.purchaseOrderTableBody.innerHTML.match(/<td>/g) || []).length, 10);
  assert.match(context.purchaseOrderTableBody.innerHTML, /140%/);
  assert.match(context.purchaseOrderTableBody.innerHTML, /1,400개/);
  assert.match(context.purchaseOrderTableBody.innerHTML, /max="100" value="100"/);
  for (const label of ["발주량", "입고 현황", "출고 현황"]) assert.ok(html.includes(label));
  context.state.filteredPurchaseOrders = [];
  vm.runInNewContext("renderPurchaseOrders();", context);
  assert.match(context.purchaseOrderTableBody.innerHTML, /colspan="10"/);
  context.state.filteredPurchaseOrders = [orders[0]];
  vm.runInNewContext("renderPurchaseOrders();", context);
  assert.match(context.purchaseOrderTableBody.innerHTML, /<td>—<\/td>/);
});

test("공용 가용량과 실입고를 중복 차감하지 않으며 가용량이 없으면 임의 추산하지 않는다", () => {
  const source = fs.readFileSync(new URL("../frontend/admin.js", import.meta.url), "utf8");
  const context = {};
  vm.runInNewContext(source.slice(source.indexOf("function orderQuantities("),source.indexOf("function orderBalances(")),context);
  const row = {totalOrderQuantity:10000, accumulatedInboundQuantity:8000, accumulatedShippingQuantity:5000, shippingProductName:"세부"};
  assert.equal(context.orderQuantities(row).needed,null);
  assert.equal(context.orderQuantities({...row,availableProductQuantity:3600}).needed,1400);
  assert.equal(context.orderQuantities({...row,availableProductQuantity:6000}).needed,0);
  assert.equal(context.orderQuantities({...row,shippingProductName:""}).needed,2000);
});
test("상세 내역은 지정 배분을 우선하고 타 발주·연결해제·중복·특수출고를 제외한다",async()=>{
  const db = async query => query.startsWith("dev_purchase_orders") ? [{product_id:"P1"}] :
    query.startsWith("dev_inbounds") ? inbounds.map(record=>({...record,quantity:"1,200 ea"})) : [
      box("B1"),box("B1"),box("B2",{shipping_order_override:"unlinked"}),box("B3",{shipping_type:"이관"}),
      box("B4",{shipping_purchase_order_id:"PO2"}),box("B5",{management_id:"IN2",shipping_allocations:[
        {orderAllocations:[{purchaseOrderId:"PO1",quantity:40},{purchaseOrderId:"PO2",quantity:60}]}]})
    ];
  const result=await readOrderMovements(db,"PO1");
  assert.deepEqual(result.inbound.map(row=>row.quantity),[1200]);
  assert.deepEqual(result.outbound.map(row=>[row.id,row.quantity]),[["B1",100],["B5",40]]);
});
