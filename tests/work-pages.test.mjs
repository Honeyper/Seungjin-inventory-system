import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import test from "node:test";

const source = fs.readFileSync(new URL("../frontend/admin.js", import.meta.url), "utf8");
const html = fs.readFileSync(new URL("../frontend/admin.html", import.meta.url), "utf8");
const styles = fs.readFileSync(new URL("../frontend/styles.css", import.meta.url), "utf8");
const routes = ["inbound", "purchase-orders", "sales-orders", "inventory", "shipping", "products", "production-plan", "movement-plan", "work-status", "floor-plan"];
const workRoutes = ["production-plan", "movement-plan", "work-status", "floor-plan"];

function navigation() {
  const pages = routes.map((view) => ({ dataset: { view }, hidden: true }));
  const links = [...html.matchAll(/<a\b[^>]*data-view-link="([^"]+)"[^>]*>/g)].map(([tag, viewLink]) => ({
    dataset: { viewLink, viewGroup: tag.includes('data-view-group="work"') ? "work" : undefined },
    classList: { toggle(name, value) { this[name] = value; } },
    setAttribute(name, value) { this[name] = value; },
    removeAttribute(name) { delete this[name]; },
  }));
  const sideMenus = ["workSubmenu", "orderSubmenu"].map(id => {
    const markup = html.split('id="' + id + '"')[1].split("</div>")[0];
    const children = links.filter(link => markup.includes('data-view-link="' + link.dataset.viewLink + '"'));
    return {
      button: { classList: { toggle(name, value) { this[name] = value; } }, setAttribute(name, value) { this[name] = value; } },
      submenu: { hidden: true, querySelector: () => children.find(link => link["aria-current"] === "page") }
    };
  });
  const listRequests = { products: 0, inbounds: 0 };
  const context = vm.createContext({
    sideMenus, workMenuButton: sideMenus[0].button, workSubmenu: sideMenus[0].submenu,
    location: { hash: "" }, pageViews: pages, viewLinks: links,
    closeRowActionMenu() {}, closeInboundRowActionMenu() {},
    document: { querySelector: () => ({ scrollTo() {} }) },
    state: {},
    ensureProductsLoaded() { listRequests.products++; },
    loadTodayInbounds() { listRequests.inbounds++; },
    scheduleTableProductNameFit() {},
    movementPlan: { activate() {}, deactivate() {} },
    loadInventoryDashboard() { throw new Error("Work pages must not load inventory"); },
    loadPurchaseOrders() {
      if (context.location.hash !== "#purchase-orders") throw new Error("Unexpected purchase order read");
      context.state.purchaseOrdersLoaded = true;
    },
  });
  const routeStart = source.indexOf("function getCurrentView()");
  vm.runInContext(source.slice(routeStart, source.indexOf("\n}\n", routeStart) + 3), context);
  const start = source.indexOf("function setActiveView(view)");
  const menuStart = source.indexOf("function setSideMenuExpanded(button, submenu, expanded)");
  vm.runInContext(source.slice(menuStart, source.indexOf("\n}\n", menuStart) + 3), context);
  vm.runInContext(source.slice(start, source.indexOf("\n}\n", start) + 3), context);
  return { context, pages, links, listRequests };
}

test("작업 메뉴는 생산계획, 입출고 계획, 작업현황을 별도 페이지로 연결한다", () => {
  assert.match(html, /id="workMenuButton" type="button" aria-expanded="false" aria-controls="workSubmenu"/);
  assert.match(html, /<span>작업관리 /);
  assert.match(html, /id="workSubmenu" hidden/);
  assert.doesNotMatch(html, /work-page-nav/);
  for (const route of workRoutes) {
    assert.match(html, new RegExp(`data-view="${route}" hidden`));
    assert.match(html, new RegExp(`href="#${route}" data-view-link="${route}"`));
  }
});

test("직접 주소와 새로고침에서 작업 경로를 유지하고 알 수 없는 경로는 입고로 보낸다", () => {
  const { context } = navigation();
  for (const route of routes) {
    context.location.hash = `#${route}`;
    assert.equal(context.getCurrentView(), route);
  }
  context.location.hash = "#unknown";
  assert.equal(context.getCurrentView(), "inbound");
});

test("작업 페이지 전환 시 하나만 표시하고 부모 메뉴와 현재 페이지 표시를 유지한다", () => {
  const { context, pages, links } = navigation();
  for (const route of [...workRoutes, "products"]) {
    context.setActiveView(route);
    assert.equal(context.workMenuButton.classList.active, route !== "products");
    assert.equal(context.workSubmenu.hidden, route === "products");
    assert.deepEqual(pages.filter((page) => !page.hidden).map((page) => page.dataset.view), [route]);
    for (const link of links) {
      const active = link.dataset.viewGroup === "work" ? route !== "products" : link.dataset.viewLink === route;
      assert.equal(link.classList.active, active);
      assert.equal(link["aria-current"], active ? (link.dataset.viewGroup ? "location" : "page") : undefined);
    }
  }
});

test("발주등록은 기존 경로를 유지하고 수주현황은 통합 ERP 수주 테이블을 표시한다", () => {
  assert.match(html, /id="orderMenuButton" type="button" aria-expanded="false" aria-controls="orderSubmenu"/);
  assert.match(html, /href="#purchase-orders" data-view-link="purchase-orders">발주등록<\/a>/);
  assert.match(html, /href="#sales-orders" data-view-link="sales-orders">수주현황<\/a>/);
  assert.match(html, /id="purchaseOrderView"[^]*?<h1>발주등록<\/h1>[^]*?id="newPurchaseOrderButton"/);
  const sales = html.split('data-view="sales-orders" hidden')[1].split('class="page-view')[0];
  assert.match(sales, /<h1>수주현황<\/h1>/);
  assert.match(sales, /id="erpOrdersCompanyTabs"/);
  assert.match(sales, /id="erpOrdersTableBody"/);
  assert.match(sales, /id="syncJeonghunErpButton"/);
  const { context, pages, links, listRequests } = navigation();
  const [work, order] = context.sideMenus;
  for (const route of ["sales-orders", "purchase-orders", "sales-orders"]) {
    context.location.hash = "#" + route;
    context.setActiveView(context.getCurrentView());
    assert.equal(order.button["aria-expanded"], "true");
    assert.equal(order.button.classList.active, true);
    assert.equal(order.submenu.hidden, false);
    assert.equal(work.submenu.hidden, true);
    assert.deepEqual(pages.filter(page => !page.hidden).map(page => page.dataset.view), [route]);
    assert.deepEqual(links.filter(link => link["aria-current"]).map(link => link.dataset.viewLink), [route]);
    assert.deepEqual(listRequests, { products: 0, inbounds: 0 });
  }
  context.setActiveView("work-status");
  assert.equal(order.submenu.hidden, true);
  assert.equal(order.button.classList.active, false);
  assert.equal(work.submenu.hidden, false);
});

test("발주관리 직접 접속에서는 제품과 입고 목록을 미리 불러오지 않는다", () => {
  const { context, listRequests } = navigation();
  context.location.hash = "#purchase-orders";
  context.setActiveView("purchase-orders");
  assert.deepEqual(listRequests, { products: 0, inbounds: 0 });
  context.setActiveView("inbound");
  context.setActiveView("products");
  assert.deepEqual(listRequests, { products: 1, inbounds: 1 });
});

test("부모 메뉴를 펼치거나 접어도 현재 페이지는 변경하지 않는다", () => {
  const { context, pages } = navigation();
  context.setActiveView("work-status");
  context.setSideMenuExpanded(context.workMenuButton, context.workSubmenu, false);
  assert.equal(context.workSubmenu.hidden, true);
  assert.equal(context.workMenuButton["aria-expanded"], "false");
  assert.equal(pages.find((page) => page.dataset.view === "work-status").hidden, false);
  context.setSideMenuExpanded(context.workMenuButton, context.workSubmenu, true);
  assert.equal(context.workSubmenu.hidden, false);
  assert.equal(context.workMenuButton["aria-expanded"], "true");
});

test("생산계획은 발주량과 제품별 시간당 생산량을 보여주는 한 표로 구성한다", () => {
  assert.match(html, /id="productionPlanTablePanel"/);
  assert.match(html, /<th>인쇄 · 설비 · 시간당<\/th>[\s\S]*<th>업체 · 제품 · 발주 · 납기<\/th>[\s\S]*<th>발주 진행 · 원재고\(입고\)<\/th>[\s\S]*<th[^>]*>목표 · 시간 · LOSS<\/th>[\s\S]*<th>작업자 \(실크2 · 박1 · 자동3\)<\/th>/);
  assert.doesNotMatch(html, /id="productionPlanDetailPanel"|id="productionPlanBoardPanel"|id="generateProductionPlanButton"/);
});

test("발주 새로고침·계획 저장·인쇄는 유지한다", () => {
  assert.match(html, /id="syncProductionPlanButton"/);
  assert.match(html, /id="saveProductionPlanButton"/);
  assert.match(html, /id="printProductionPlanButton"/);
  const save = source.slice(source.indexOf("function saveProductionPlanDraft()"), source.indexOf("function printProductionPlan()"));
  assert.match(save, /const key = getProductionPlanStorageKey\(\)/);
  assert.match(save, /localStorage\.setItem\(key, serialized\)/);
});

test("생산계획 제품 변경 시 연결된 발주 정보도 함께 갱신한다", () => {
  assert.match(source, /data-plan-product-picker/);
  assert.match(source, /openInboundProductPicker\("productionPlan"\)/);
  assert.match(source, /function selectProductionPlanProduct\(product\)/);
  assert.match(source, /function changeProductionPlanOrder\(job, purchaseOrderId\)/);
  assert.match(source, /job\.clientName = order\.clientName/);
  assert.match(source, /job\.balance = balance/);
  assert.match(source, /job\.dueDate = order\.endDate/);
  assert.match(source, /function replaceProductionPlanJobOrder\(job, purchaseOrderId\)/);
  assert.match(source, /selectProductionPlanProduct\(product\)/);
});

test("참고 실적·다중 계획 화면 없이 한 표에서 근무시간과 목표를 계산한다", () => {
  assert.doesNotMatch(source, /function renderProductionPlanDetail|function loadProductionPlanReferenceRows|function renderMachineScheduleBoard/);
  assert.doesNotMatch(source, /data-plan-detail-field|data-plan-reference/);
  assert.match(source, /product\?\.processHourlyProductionRates/);
  assert.match(source, /const PRODUCTION_STANDARD_WORK_HOURS = 8/);
});

test("좌측 사이드 메뉴는 스크롤바를 숨기고 위아래 스크롤을 유지한다", () => {
  const sidebarRule = styles.match(/\.admin-sidebar\s*\{[^}]+\}/);
  assert.ok(sidebarRule, ".admin-sidebar 규칙이 존재해야 한다");
  assert.match(sidebarRule[0], /overflow-y:\s*auto;/);
  assert.match(sidebarRule[0], /overflow-x:\s*hidden;/);
  assert.match(sidebarRule[0], /scrollbar-width:\s*none;/);
  assert.match(sidebarRule[0], /-ms-overflow-style:\s*none;/);
  assert.doesNotMatch(sidebarRule[0], /scrollbar-width:\s*thin;/);
  const webkitRule = styles.match(/\.admin-sidebar::-webkit-scrollbar\s*\{[^}]+\}/);
  assert.ok(webkitRule, ".admin-sidebar::-webkit-scrollbar 규칙이 존재해야 한다");
  assert.match(webkitRule[0], /display:\s*none;/);
});
