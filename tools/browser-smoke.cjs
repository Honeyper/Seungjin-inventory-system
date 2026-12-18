const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const frontend = path.resolve(__dirname, '../frontend');
const origin = 'https://seungjin.test';
const contentTypes = {
  '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2'
};

async function installFixtures(context, state) {
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.href === 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js' && process.env.QRCODE_GENERATOR_FILE) {
      return route.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(process.env.QRCODE_GENERATOR_FILE) });
    }
    // No request, including fonts or images, reaches an external service.
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith('/api/')) {
      const { action, payload } = route.request().postDataJSON();
      (state.actions ||= []).push(action);
      if (state.discards && ['getInventoryDashboard', 'saveShippingInspection', 'cancelDiscardedBoxes'].includes(action)) {
        const engine = await import('../supabase/functions/seungjin-dev-gateway/state-engine.js');
        let data;
        if (action === 'getInventoryDashboard') {
          data = engine.buildInventoryDashboard(state.discards.records, state.discards.boxes, state.mockProducts || []);
        } else {
          (state.discardCalls ||= []).push({ action, payload });
          if (state.failInventoryDiscard) {
            state.failInventoryDiscard = false;
            return route.fulfill({ status: 400, json: { ok: false, message: '시험: 폐기 저장 실패' } });
          }
          const mutation = engine.applyMutation(action, payload, state.discards);
          state.discards = mutation.state;
          data = mutation.result;
        }
        return route.fulfill({ json: { ok: true, data: { ...data, stateVersion: (state.discardCalls || []).length + 1 } } });
      }
      if(state.additional && ['getAdditionalProductionSources','registerAdditionalProduction','getInventoryDashboard','getTodayInbounds','getInboundBoxQrs'].includes(action)) {
        const engine=await import('../supabase/functions/seungjin-dev-gateway/state-engine.js');
        let data;
        if(action==='getAdditionalProductionSources')data={boxes:engine.getAdditionalProductionSources(state.additional,payload)};
        if(action==='getInventoryDashboard')data=engine.buildInventoryDashboard(state.additional.records,state.additional.boxes);
        if(action==='getTodayInbounds')data={inbounds:state.additional.inbounds};
        if(action==='getInboundBoxQrs')data=engine.applyMutation(action,payload,state.additional).result;
        if(action==='registerAdditionalProduction'){
          state.additionalCalls=(state.additionalCalls||0)+1;
          const mutation=engine.applyMutation(action,payload,state.additional);state.additional=mutation.state;data=mutation.result;
          if(state.loseAdditionalResponse){state.loseAdditionalResponse=false;return route.fulfill({status:503,json:{ok:false,message:'응답 유실 시험'}});}
        }
        return route.fulfill({json:{ok:true,data}});
      }
      if (state.inventory && ['getInventoryDashboard', 'getInventoryVersion', 'adjustMissingInventory'].includes(action)) {
        const engine = await import('../supabase/functions/seungjin-dev-gateway/state-engine.js');
        let data;
        if (action === 'adjustMissingInventory') {
          state.confirmations.push(payload);
          const mutation = engine.applyMutation(action, payload, state.inventory, state.now);
          state.inventory = mutation.state;
          state.version++;
          data = mutation.result;
        } else if (action === 'getInventoryDashboard') {
          state.inventoryReads++;
          data = engine.buildInventoryDashboard(state.inventory.records, state.inventory.boxes, [], state.now);
        } else data = {};
        return route.fulfill({ json: { ok: true, data: { ...data, stateVersion: state.version } } });
      }
      if (action === 'getPurchaseOrders' && payload.photoProductIds) {
        const photos = (state.mockProducts || []).filter(p => payload.photoProductIds.includes(p.productId));
        return route.fulfill({json:{ok:true,data:{photos}}});
      }
      if (action === 'getPurchaseOrders' && payload.detailPurchaseOrderId) {
        return route.fulfill({json:{ok:true,data:{
          inbound:[{date:'2026-09-01',id:'IN-1',quantity:8000}],
          outbound:[{date:'2026-09-08',id:'BOX-1',quantity:5000}]
        }}});
      }
      if (['createPurchaseOrder', 'updatePurchaseOrder'].includes(action)) {
        const engine = await import('../supabase/functions/seungjin-dev-gateway/state-engine.js');
        const mutation = engine.applyMutation(action, payload, {products: state.mockProducts || [], orders: state.mockOrders || [], records: [], boxes: [], inbounds: []}, new Date('2026-10-12T05:00:00Z'));
        state.mockOrders = mutation.state.orders;
        return route.fulfill({json: {ok:true,data:{...mutation.result,stateVersion:1}}});
      }
      if (action === 'getMovementPlan') {
        const rows = { inbound: [], outbound: [] };
        return route.fulfill({ json: { ok: true, data: { rows, actualRows: rows, revision: null } } });
      }
      if (action === 'login') {
        state.loginCalls++;
        await new Promise(resolve => setTimeout(resolve, 30));
        return route.fulfill({ status: 401, json: { ok: false, message: '계정 정보가 일치하지 않습니다.' } });
      }
      if (action === 'uploadProductImage') {
        state.photoSaved ||= new Set();state.photoRequests=(state.photoRequests||0)+1;
        const files=payload.imageFiles||[payload.imageFile];let failed=false;
        await new Promise(resolve=>setTimeout(resolve,20));
        for(const file of files){
          if(state.photoSaved.has(file.name))continue;
          state.uploads.push(file.name);
          if(state.failPhoto&&file.name==='2.png'){failed=true;continue;}
          state.photoSaved.add(file.name);
        }
        if(failed)return route.fulfill({status:503,json:{ok:false,message:'사진 업로드 실패'}});
        const urls=files.map(file=>`${origin}/image/${file.name}`);
        return route.fulfill({json:{ok:true,data:{imageUrl:urls[0],...(payload.imageFiles?{imageUrls:urls}:{})}}});
      }
      const data = { products: state.mockProducts || [], purchaseOrders: state.mockOrders || [], inbounds: [], rows: [], notifications: [], stateVersion: 1, source: 'test' };
      return route.fulfill({ json: { ok: true, data } });
    }
    if (url.pathname.endsWith('/config.js')) {
      const config = {
        ENV: 'dev', API_URL: `${origin}/api/gas`, SUPABASE_GATEWAY_URL: `${origin}/api/gateway`,
        SUPABASE_PUBLISHABLE_KEY: 'fixture', SUPABASE_CANONICAL_WRITES: true
      };
      return route.fulfill({ contentType: 'application/javascript', body: `window.SEUNGJIN_CONFIG=${JSON.stringify(config)};` });
    }
    const relative = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).slice(1);
    const file = path.resolve(frontend, relative);
    if (!file.startsWith(`${frontend}${path.sep}`) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      return route.fulfill({ status: 404, body: 'missing' });
    }
    return route.fulfill({ contentType: contentTypes[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
}

async function verifyLogin(page, state) {
  await page.goto(`${origin}/index.html`);
  await page.locator('#accountId').fill('fixture');
  await page.locator('#password').fill('fixture');
  await page.evaluate(() => { handleLogin(); handleLogin(); });
  await page.waitForFunction(() => document.querySelector('#loginMessage').textContent.includes('일치하지'));
  assert.equal(state.loginCalls, 1);
  assert.equal(await page.locator('.login-button').isEnabled(), true);

  await page.evaluate(() => sessionStorage.setItem('seungjinAdminSession', '{broken'));
  await page.goto(`${origin}/admin.html`);
  await page.waitForURL('**/index.html');
  await page.evaluate(() => sessionStorage.setItem('seungjinAdminSession', JSON.stringify({
    name: 'Fixture', role: 'admin', supabaseSessionToken: 'fixture', supabaseSessionExpiresAt: '2099-01-01'
  })));
}

async function verifyManagementHeadings(page) {
  const views = await page.locator('.admin-main > [data-view]').evaluateAll(nodes => nodes.map(node => node.dataset.view));
  for (const [width, height] of [[1672, 941], [1366, 768], [1280, 720], [1100, 510], [1024, 768], [768, 1024], [720, 520], [390, 844]]) {
    await page.setViewportSize({ width, height });
    let reference;
    for (const view of views) {
      await page.evaluate(name => { location.hash = name; }, view);
      const heading = page.locator(`[data-view="${view}"] > .management-page-heading`);
      await heading.waitFor({ state: 'visible' });
      const metrics = await heading.evaluate(async element => {
        await document.fonts.ready;
        const main = element.closest('main').getBoundingClientRect();
        const measure = selector => {
          const node = element.querySelector(selector);
          const { left, top, height } = node.getBoundingClientRect();
          const { fontSize, fontWeight, paddingLeft, borderLeftWidth } = getComputedStyle(node);
          return [left - main.left, top - main.top, height, fontSize, fontWeight, paddingLeft, borderLeftWidth];
        };
        return {
          category: measure('.eyebrow'), title: measure('h1'),
          overflow: element.scrollWidth > element.clientWidth + 1
        };
      });
      assert.equal(metrics.overflow, false, `${width} ${view} heading overflow`);
      reference ??= metrics;
      assert.deepEqual(metrics, reference, `${width} ${view} heading alignment`);
    }
    const menuOffsets = await page.locator('.side-nav-item').evaluateAll(items => items.map(item => {
      const range = document.createRange();
      range.selectNodeContents(item.matches('button') ? item.lastElementChild.firstChild : item.lastChild);
      const label = range.getBoundingClientRect();
      const icon = item.querySelector('.side-icon').getBoundingClientRect();
      return getComputedStyle(item).flexDirection === 'column'
        ? label.x + label.width / 2 - icon.x - icon.width / 2
        : label.x - item.closest('.side-nav-row').getBoundingClientRect().x;
    }));
    assert.ok(Math.max(...menuOffsets) - Math.min(...menuOffsets) < 1, `${width} menu alignment: ${menuOffsets}`);
    console.log(`${width}×${height} aligned ${views.length} headings`);
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(() => { location.hash = 'shipping'; });
  for (const section of ['review', 'history', 'settlement', 'work']) {
    const tab = page.locator(`[data-ship-section="${section}"]`);
    await tab.click();
    assert.equal(await tab.getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#shippingView h1').innerText(), '출고 현황');
  }
}

async function verifyAdminViews(page) {
  const views = { inbound: 'inboundView', products: 'productView', 'purchase-orders': 'purchaseOrderView',
    inventory: 'inventoryView', shipping: 'shippingView', 'production-plan': 'productionPlanView', 'work-status': 'workStatusView' };
  for (const [view, elementId] of Object.entries(views)) {
    await page.goto(`${origin}/admin.html#${view}`);
    await page.waitForFunction(() => typeof requestApi === 'function');
    await page.waitForTimeout(120);
    assert.equal(await page.locator(`#${elementId}`).isVisible(), true, `${view} visible`);
  }
}

async function verifyProductionPlanPilot(page, fixture) {
  fixture.mockProducts = [
    { productId: 'NP-0001', productCode: 'NP-0001', productName: '오브제 파운데이션 외용기', clientName: '뉴파트너스',
      processStage1: '실크', processStage2: '실크', finalProcess: '2도', processRoute: '1도 실크 → 2도 실크', processGroups: [[1],[2]], processHourlyProductionRates: {'1도':1000,'2도':2000}, boxQuantity: '567 ea', trayQuantity: '80 ea' },
    { productId: 'OTHER', productCode: 'OTHER', productName: '다른 제품', clientName: '다른 업체', finalProcess: '2도' }
  ];
  fixture.mockOrders = [
    {purchaseOrderId:'PO-OBJET-1',productId:'NP-0001',productName:'오브제 파운데이션 외용기',clientName:'뉴파트너스',
      totalOrderQuantity:10000,remainingShippingQuantity:10000,status:'작업중',endDate:'2026-11-30'},
    {purchaseOrderId:'PO-OBJET-2',productId:'NP-0001',productName:'오브제 파운데이션 외용기',totalOrderQuantity:20000,status:'작업중'},
    {purchaseOrderId:'PO-OTHER',productId:'OTHER',productName:'다른 제품',totalOrderQuantity:30000,status:'작업중'}
  ];
  await page.goto(origin + '/admin.html#production-plan');
  await page.reload();
  await page.waitForFunction(() => typeof applyProductsResult === 'function' && state.purchaseOrdersLoaded && !state.productsLoadPromise);
  const rows = page.locator('#productionPlanTableBody [data-plan-row-id]');
  assert.equal(await rows.count(), 1);
  assert.match((await rows.allTextContents()).join(' '), /실크.*오브제.*외용기/s);
  assert.equal(await page.locator('[data-plan-add-process], [data-plan-delete-row], #singleProductionPlan, #productionPlanProcessFilter').count(), 0);
  assert.match(await page.locator('#productionPlanJobCount').textContent(), /1/);
  const machine = rows.first().locator('[data-plan-field=machine]');
  assert.deepEqual(await machine.locator('option').evaluateAll(opts => opts.map(o => o.value)), ['', ...Array.from({length:12}, (_,i) => (i+1)+'호기')]);
  await machine.selectOption('1호기');
  await machine.selectOption('12호기');
  await rows.first().locator('[data-plan-field=worker]').selectOption('유순희');
  const stage = rows.first().locator('[data-plan-field=stage]');
  assert.equal(await stage.inputValue(), '2');
  assert.deepEqual(await stage.locator('option').allTextContents(), ['1도', '2도']);
  await rows.first().locator('[data-plan-product-picker]').click();
  await page.waitForFunction(() => !document.querySelector('#inboundProductPickerModal').hidden);
  assert.equal(await page.locator('#inboundProductPickerList .picker-product').count(), 2);
  assert.equal(await page.locator('#inboundProductPickerList .picker-product[data-product="NP-0001"]').getAttribute('data-product'), 'NP-0001');
  assert.equal(await page.locator('#createProductFromPickerButton').isVisible(), false);
  assert.equal(await page.locator('#inboundProductPickerList [data-copy-picker-product], #inboundProductPickerList [data-edit-picker-product]').count(), 0);
  await page.locator('#inboundProductPickerList .picker-product[data-product="NP-0001"]').click();
  assert.equal(await rows.first().locator('[data-plan-field=worker]').inputValue(), '유순희');
  assert.deepEqual(await rows.first().locator('[data-plan-field=worker] option').allTextContents(), ['미지정','유순희']);
  assert.deepEqual(await rows.first().locator('[data-plan-field=packagingWorker] option').allTextContents(), ['미지정','수쿠마 (아웃소싱)']);
  await rows.first().locator('[data-plan-field=packagingWorker]').selectOption('');
  await rows.first().locator('[data-plan-field=packagingWorker]').selectOption('수쿠마');
  const actionCount = fixture.actions.length;
  await page.locator('#saveProductionPlanButton').click();
  assert.equal(fixture.actions.slice(actionCount).some(a => /^(create|update|delete|save)/.test(a)), false);
  await page.reload();
  await page.waitForFunction(() => state.purchaseOrdersLoaded && !state.productsLoadPromise);
  assert.equal(await rows.count(), 1);
  assert.equal(await rows.first().locator('[data-plan-field=worker]').inputValue(), '유순희');
  assert.equal(await rows.first().locator('[data-plan-field=machine]').inputValue(), '12호기');
  assert.equal(await stage.inputValue(), '2');
  assert.equal(await rows.first().locator('[data-plan-field=packagingWorker]').inputValue(), '수쿠마');
  const staff = await page.evaluate(() => state.productionPlanJobs.map(row => [row.worker,row.workerType,row.packagingWorker,row.packagingWorkerType]));
  assert.deepEqual(staff,[['유순희','employee','수쿠마','outsourcing']]);
  assert.equal(await page.evaluate(() => state.productionPlanJobs[0].targetQuantity), 10000);
  await stage.selectOption('1');
  assert.equal(await rows.count(), 1);
  assert.equal(await machine.inputValue(), '');
  assert.equal(await page.evaluate(() => state.productionPlanJobs[0].targetQuantity), 8000);
  await machine.selectOption('2호기');
  await page.locator('#saveProductionPlanButton').click();
  await page.reload();
  await page.waitForFunction(() => state.purchaseOrdersLoaded && !state.productsLoadPromise);
  assert.equal(await stage.inputValue(), '1');
  assert.equal(await machine.inputValue(), '2호기');
  await stage.selectOption('2');
  assert.equal(await machine.inputValue(), '12호기');
  assert.equal(await page.evaluate(() => state.productionPlanJobs[0].targetQuantity), 10000);
  await page.locator('#saveProductionPlanButton').click();
  await page.locator('#syncProductionPlanButton').click();
  await page.waitForFunction(() => !document.querySelector('#syncProductionPlanButton').disabled);
  assert.equal(await rows.count(), 1);
  assert.equal(await stage.inputValue(), '2');
  await page.screenshot({path:'/private/tmp/seungjin-selected-stage.png',fullPage:true});
  await page.evaluate(() => { selectProductionPlanProduct({productCode:'OTHER'}); });
  assert.match((await rows.allTextContents()).join(' '), /오브제.*외용기/);
  await page.evaluate(() => openInboundProductPicker('inbound'));
  assert.equal(await page.locator('#inboundProductPickerList .picker-product').count(), 2);
  assert.equal(await page.locator('#createProductFromPickerButton').isVisible(), true);
  await page.locator('#closeInboundProductPicker').click();
}

async function verifyProductionPlanPrintTypes(page, fixture) {
  fixture.mockProducts.push(
    {productCode:'FOIL',productId:'FOIL',productName:'박 인쇄 제품',clientName:'박 업체',finalProcess:'2도',processStage1:'박',processStage2:'박',processGroups:[[1],[2]]},
    {productCode:'MIXED',productId:'MIXED',productName:'혼합 공정 제품',finalProcess:'3도',processStage1:'실크',processStage2:'박',processStage3:'실크'},
    {productCode:'COATING',productId:'COATING',productName:'코팅 제품',finalProcess:'코팅',processRoute:'코팅'}
  );
  fixture.mockOrders.push({purchaseOrderId:'PO-FOIL',productId:'FOIL',productName:'박 인쇄 제품',clientName:'박 업체',totalOrderQuantity:10000,status:'작업중',endDate:'2026-10-14'},
    {purchaseOrderId:'PO-MIXED',productId:'MIXED',productName:'혼합 공정 제품',totalOrderQuantity:10000,status:'작업중',endDate:'2026-10-14'});
  await page.reload();
  await page.waitForFunction(() => state.purchaseOrdersLoaded && !state.productsLoadPromise);
  const row = page.locator('#productionPlanTableBody [data-plan-row-id]');
  const process = row.locator('[data-plan-field=process]');
  const stage = row.locator('[data-plan-field=stage]');
  assert.deepEqual(await process.locator('option').allTextContents(), ['박','실크','자동화']);
  const products = page.locator('#inboundProductPickerList .picker-product');
  const ids = () => products.evaluateAll(nodes => nodes.map(node=>node.dataset.product).sort());
  await row.locator('[data-plan-product-picker]').click();
  assert.deepEqual(await ids(), ['NP-0001','OTHER']);
  await page.locator('#closeInboundProductPicker').click();
  await process.selectOption('자동화');
  assert.equal(await stage.inputValue(), '2');
  const autoMachine = row.locator('[data-plan-field=machine]');
  assert.deepEqual(await autoMachine.locator('option').evaluateAll(nodes=>nodes.map(node=>node.value)), ['', '1호기', '2호기', '3호기', '4호기']);
  await autoMachine.selectOption('4호기');
  await page.locator('#saveProductionPlanButton').click();
  await page.reload();
  await page.waitForFunction(() => state.purchaseOrdersLoaded && !state.productsLoadPromise);
  assert.equal(await process.inputValue(), '자동화');
  assert.equal(await autoMachine.inputValue(), '4호기');
  await row.locator('[data-plan-product-picker]').click();
  assert.deepEqual(await ids(), ['NP-0001','OTHER']);
  await page.locator('#inboundProductPickerList .picker-product[data-product=OTHER]').click();
  assert.equal(await page.evaluate(() => state.productionPlanJobs[0].productId), 'OTHER');
  assert.equal(await stage.inputValue(), '1');
  await process.selectOption('박 인쇄');
  assert.equal(await page.evaluate(() => state.productionPlanJobs[0].purchaseOrderId), '');
  await row.locator('[data-plan-product-picker]').click();
  assert.deepEqual(await ids(), ['FOIL','MIXED']);
  assert.match(await page.locator('#inboundProductPickerTitle').evaluate(node=>node.nextElementSibling.textContent), /박 인쇄/);
  await page.locator('#inboundProductPickerList .picker-product[data-product=MIXED]').click();
  assert.deepEqual(await stage.locator('option').allTextContents(), ['2도']);
  await row.locator('[data-plan-product-picker]').click();
  await page.locator('#inboundProductPickerList .picker-product[data-product=FOIL]').click();
  await stage.selectOption('2');
  await row.locator('[data-plan-field=machine]').selectOption('3호기');
  await page.locator('#saveProductionPlanButton').click();
  await page.reload();
  await page.waitForFunction(() => state.purchaseOrdersLoaded && !state.productsLoadPromise);
  assert.equal(await process.inputValue(), '박 인쇄');
  assert.equal(await stage.inputValue(), '2');
  assert.equal(await row.locator('[data-plan-field=machine]').inputValue(), '3호기');
  await page.locator('#syncProductionPlanButton').click();
  await page.waitForFunction(() => !document.querySelector('#syncProductionPlanButton').disabled);
  assert.equal(await page.evaluate(() => state.productionPlanJobs[0].productId), 'FOIL');
  assert.equal(await process.inputValue(), '박 인쇄');
  await page.screenshot({path:'/private/tmp/seungjin-print-types-foil.png',fullPage:true});
  await process.selectOption('실크 인쇄');
  await row.locator('[data-plan-product-picker]').click();
  assert.deepEqual(await ids(), ['NP-0001','OTHER']);
  await page.locator('#inboundProductPickerList .picker-product[data-product="NP-0001"]').click();
  assert.equal(await stage.inputValue(), '2');
  await page.locator('#saveProductionPlanButton').click();
  assert.equal(fixture.actions.includes('getProductionPlanReference'), false);
  await page.screenshot({path:'/private/tmp/seungjin-simple-planning.png',fullPage:true});
}

async function verifyProductionPlanDetails(page, fixture) {
  const rows=page.locator('#productionPlanTableBody [data-plan-row-id]');
  const buttons=rows.locator('[data-plan-details-toggle]');
  const before=await page.evaluate(()=>JSON.stringify(state.productionPlanJobs));
  const status=await page.locator('#productionPlanStatus').textContent();
  const actions=fixture.actions.length;
  assert.equal(await buttons.getAttribute('aria-expanded'),'false');
  assert.equal(await page.locator('.production-plan-details-row').isVisible(),false);
  await rows.locator('td').nth(2).click();
  assert.equal(await buttons.getAttribute('aria-expanded'),'true');
  await rows.locator('td').nth(2).click();assert.equal(await buttons.getAttribute('aria-expanded'),'false');
  await rows.locator('td').nth(4).click();assert.equal(await buttons.getAttribute('aria-expanded'),'true');
  await buttons.click();assert.equal(await buttons.getAttribute('aria-expanded'),'false');
  await rows.locator('[data-plan-field=note]').click();assert.equal(await buttons.getAttribute('aria-expanded'),'false');
  await buttons.click();
  assert.equal(await buttons.getAttribute('aria-expanded'),'true');
  assert.equal(await buttons.locator('.production-plan-details-toggle-label').textContent(),'세부사항 닫기');
  await page.locator('.production-plan-details-row').waitFor({state:'visible'});
  assert.equal(await page.locator('.production-plan-details-row').isVisible(),true);
  assert.equal(await page.locator('.production-plan-details-row td').getAttribute('colspan'),'10');
  assert.equal(await rows.evaluate(row=>row.nextElementSibling.classList.contains('production-plan-details-row')),true);
  await page.locator('.production-plan-table-wrap').screenshot({path:'/private/tmp/seungjin-plan-details-open.png'});
  await buttons.press('Enter');
  assert.equal(await buttons.getAttribute('aria-expanded'),'false');
  await buttons.press('Space');
  assert.equal(await buttons.getAttribute('aria-expanded'),'true');
  await page.evaluate(()=>renderProductionPlan());
  assert.equal(await buttons.getAttribute('aria-expanded'),'true');
  await page.evaluate(()=>{
    window.detailsOriginalJobs=state.productionPlanJobs;
    const first=state.productionPlanJobs[0];
    state.productionPlanJobs=[first,...[1,2].map(i=>({...first,planRowId:`DETAIL-ROW-${i}`}))];
    renderProductionPlanTable();
  });
  assert.equal(await buttons.count(),3);
  await rows.nth(1).locator('td').nth(2).click();
  await buttons.nth(0).click();
  assert.deepEqual(await buttons.evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-expanded'))),['false','true','false']);
  await page.waitForFunction(()=>document.querySelectorAll('.production-plan-details-row:not([hidden])').length===1);
  assert.equal(await page.locator('.production-plan-details-row:visible').count(),1);
  await page.evaluate(()=>renderProductionPlanTable());
  assert.deepEqual(await buttons.evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-expanded'))),['false','true','false']);
  await page.evaluate(()=>{
    state.productionPlanJobs=window.detailsOriginalJobs;delete window.detailsOriginalJobs;
    state.productionPlanExpandedRows=new Set();renderProductionPlanTable();
  });
  assert.equal(await page.evaluate(()=>JSON.stringify(state.productionPlanJobs)),before);
  assert.equal(await page.locator('#productionPlanStatus').textContent(),status);
  assert.equal(fixture.actions.length,actions);
  assert.equal(await rows.count(),1);
  console.log(JSON.stringify({planDetails:true,rowClickOpens:true,repeatedClickCollapses:true,inputClickPreserved:true,keyboard:true,independentRows:true,planUnchanged:true}));
}

async function verifyProductionPlanDelivery(page, fixture) {
  const order=fixture.mockOrders.find(o=>o.productId==='NP-0001');
  const previous={deliveryType:order.deliveryType,dailyMinimumQuantity:order.dailyMinimumQuantity,endDate:order.endDate};
  Object.assign(order,{deliveryType:'daily',dailyMinimumQuantity:7000,endDate:'2020-01-01'});
  const target=await page.evaluate(()=>state.productionPlanJobs[0].targetQuantity);
  await page.evaluate(()=>{
    Object.assign(state.purchaseOrders.find(o=>o.purchaseOrderId===state.productionPlanJobs[0].purchaseOrderId),{deliveryType:'daily',dailyMinimumQuantity:7000,endDate:'2020-01-01'});
    renderProductionPlan();
  });
  const row=page.locator('#productionPlanTableBody [data-plan-row-id]');
  assert.equal((await page.locator('.production-plan-table th').nth(5).textContent()).trim(),'납기');
  assert.match(await row.locator('td').nth(5).textContent(),/일 7,000개 이상/);
  assert.doesNotMatch(await row.textContent(),/2,000 개\/시간|2020-01-01/);
  assert.equal(await page.evaluate(()=>state.productionPlanJobs[0].targetQuantity),target);
  await row.locator('[data-plan-details-toggle]').click();
  assert.match(await page.locator('.production-plan-details-region').textContent(),/시간당 생산량.*2,000 개\/시간/s);
  await row.locator('[data-plan-field=stage]').selectOption('1');
  assert.match(await page.locator('.production-plan-details-region').textContent(),/1,000 개\/시간/);
  await row.locator('[data-plan-field=stage]').selectOption('2');
  await page.locator('.production-plan-table-wrap').screenshot({path:'/private/tmp/seungjin-plan-delivery-details.png'});
  await page.locator('#saveProductionPlanButton').click();
  await page.reload();
  await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise && state.productionPlanJobs[0].dailyMinimumQuantity===7000);
  assert.match(await row.locator('td').nth(5).textContent(),/일 7,000개 이상/);
  Object.assign(order,{deliveryType:'date',dailyMinimumQuantity:null,endDate:'2026-10-30'});
  await page.evaluate(()=>{
    Object.assign(state.purchaseOrders.find(o=>o.purchaseOrderId===state.productionPlanJobs[0].purchaseOrderId),{deliveryType:'date',dailyMinimumQuantity:null,endDate:'2026-10-30'});
    renderProductionPlan();
  });
  assert.equal((await row.locator('td').nth(5).textContent()).trim(),'2026-10-30');
  Object.assign(order,previous);
  await page.reload();
  await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise && state.productionPlanJobs[0].hourlyRate===2000);
  console.log(JSON.stringify({planDelivery:true,dailyMinimum7000:true,fixedDate:true,hourlyRateInDetails:true,stageChanges:true}));
}

async function verifyProductionPlanMetrics(page) {
  const row=page.locator('#productionPlanTableBody [data-plan-row-id]');
  const details=page.locator('.production-plan-details-row');
  await row.locator('[data-plan-details-toggle]').click();
  assert.equal(await details.locator('dt').count(),13);
  assert.deepEqual(await details.locator('dt').allTextContents(),['잔여 작업일','일일 목표 시간','총 소요 시간(예상)','발주량','최대 허용 LOSS','누적 생산량','잔여 수량','누적 시간','실 근무시간','시간당 생산량','일일 필수 생산량','금일 생산량','달성률']);
  const target=await page.evaluate(()=>state.productionPlanJobs[0].targetQuantity);
  for(const [field,value] of Object.entries({loss:'200',actualWorkHours:'2',actualProduction:'800'})) {
    await details.locator(`[data-plan-field=${field}]`).fill(value);
  }
  assert.equal(await details.locator('[data-plan-detail-value=dailyRequired]').textContent(),'10,000 ea');
  assert.equal(await details.locator('[data-plan-detail-value=achievementRate]').textContent(),'8%');
  assert.equal(await details.locator('[data-plan-detail-value=remainingProduction]').textContent(),'9,200 ea');
  assert.equal(await page.evaluate(()=>state.productionPlanJobs[0].targetQuantity),target);
  await page.locator('#saveProductionPlanButton').click();
  await page.reload();
  await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise && state.productionPlanJobs[0].actualProduction===800);
  await row.locator('[data-plan-details-toggle]').click();
  assert.equal(await details.locator('[data-plan-detail-value=workDays]').textContent(),'0.6일');
  assert.equal(await details.locator('[data-plan-detail-value=remainingProduction]').textContent(),'9,200 ea');
  await row.locator('[data-plan-field=stage]').selectOption('1');
  await details.locator('[data-plan-field=actualProduction]').fill('100');
  await row.locator('[data-plan-field=stage]').selectOption('2');
  assert.equal(await details.locator('[data-plan-field=actualProduction]').inputValue(),'800');
  assert.equal(await details.locator('[data-plan-field=loss]').inputValue(),'200');
  await details.locator('[data-plan-field=actualProduction]').fill('-1');
  await page.locator('#saveProductionPlanButton').click();
  assert.match(await page.locator('#productionPlanStatus').textContent(),/입력값/);
  await details.locator('[data-plan-field=actualProduction]').fill('800');
  await page.locator('#saveProductionPlanButton').click();
  assert.match(await page.locator('#productionPlanStatus').textContent(),/저장했습니다/);
  for(const width of [1920,1280,960]) {
    await page.setViewportSize({width,height:900});
    const bounds=await page.locator('.production-plan-table-wrap').evaluate(wrap=>({width:wrap.clientWidth,scroll:wrap.scrollWidth}));
    assert.ok(bounds.scroll<=bounds.width+1);
    await page.locator('.production-plan-table-wrap').screenshot({path:`/private/tmp/seungjin-plan-metrics-${width}.png`});
  }
  await page.setViewportSize({width:1280,height:900});
  await row.locator('[data-plan-details-toggle]').click();
  console.log(JSON.stringify({planMetrics:13,inputsSaveReload:true,perStage:true,invalidInputsBlocked:true,mainTargetUnchanged:true}));
}

async function verifyProductionPlanSlide(page) {
  await page.waitForFunction(()=>document.querySelector('.production-plan-details-row').hidden);
  const before=await page.evaluate(()=>JSON.stringify(state.productionPlanJobs));
  const opening=await page.evaluate(()=>{
    const button=document.querySelector('[data-plan-details-toggle]');button.click();
    const row=document.querySelector('.production-plan-details-row');
    const wrapper=row.querySelector('.production-plan-details-collapse');
    const animation=wrapper.planDetailsAnimation;animation.pause();animation.currentTime=80;
    return {height:wrapper.getBoundingClientRect().height,full:wrapper.querySelector('.production-plan-details-space').getBoundingClientRect().height,hidden:row.hidden,inert:row.inert,expanded:button.getAttribute('aria-expanded')};
  });
  assert.ok(opening.height>0 && opening.height<opening.full,JSON.stringify(opening));
  assert.equal(opening.hidden,false);assert.equal(opening.inert,false);assert.equal(opening.expanded,'true');
  await page.evaluate(()=>document.querySelector('.production-plan-details-collapse').planDetailsAnimation.finish());
  await page.waitForFunction(()=>!document.querySelector('.production-plan-details-collapse').planDetailsAnimation);
  const closing=await page.evaluate(()=>{
    const button=document.querySelector('[data-plan-details-toggle]');button.click();
    const row=document.querySelector('.production-plan-details-row'),wrapper=row.querySelector('.production-plan-details-collapse');
    const animation=wrapper.planDetailsAnimation;animation.pause();animation.currentTime=80;
    return {height:wrapper.getBoundingClientRect().height,full:wrapper.querySelector('.production-plan-details-space').getBoundingClientRect().height,hidden:row.hidden,inert:row.inert,expanded:button.getAttribute('aria-expanded')};
  });
  assert.ok(closing.height>0 && closing.height<closing.full,JSON.stringify(closing));
  assert.equal(closing.hidden,false);assert.equal(closing.inert,true);assert.equal(closing.expanded,'false');
  await page.evaluate(()=>document.querySelector('.production-plan-details-collapse').planDetailsAnimation.finish());
  await page.waitForFunction(()=>document.querySelector('.production-plan-details-row').hidden);
  const rapid=await page.evaluate(()=>{
    const button=document.querySelector('[data-plan-details-toggle]'),wrapper=document.querySelector('.production-plan-details-collapse');
    button.click();wrapper.planDetailsAnimation.pause();wrapper.planDetailsAnimation.currentTime=80;
    const height=wrapper.getBoundingClientRect().height;
    button.click();button.click();
    const resumed=wrapper.getBoundingClientRect().height;
    const count=wrapper.getAnimations().length;wrapper.planDetailsAnimation.finish();
    return {height,resumed,count,expanded:button.getAttribute('aria-expanded')};
  });
  assert.ok(Math.abs(rapid.height-rapid.resumed)<1,JSON.stringify(rapid));assert.equal(rapid.count,1);assert.equal(rapid.expanded,'true');
  await page.waitForFunction(()=>!document.querySelector('.production-plan-details-collapse').planDetailsAnimation);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('[data-plan-details-toggle]').click();
  assert.equal(await page.locator('.production-plan-details-row').evaluate(row=>row.hidden),true);
  await page.locator('[data-plan-details-toggle]').click();
  assert.equal(await page.locator('.production-plan-details-collapse').evaluate(wrapper=>wrapper.getAnimations().length),0);
  assert.equal(await page.evaluate(()=>JSON.stringify(state.productionPlanJobs)),before);
  await page.locator('[data-plan-details-toggle]').click();
  await page.emulateMedia({reducedMotion:'no-preference'});
  console.log(JSON.stringify({detailsSlide:true,opening,closing,rapid,reducedMotion:true,inputsUnchanged:true}));
}

async function verifyProductionPlanAutoDays(page, fixture) {
  const product=fixture.mockProducts.find(p=>p.productCode==='NP-0001');
  const order=fixture.mockOrders.find(o=>o.productId==='NP-0001');
  const previousRate=product.processHourlyProductionRates['2도'];
  const previous={totalOrderQuantity:order.totalOrderQuantity,deliveryType:order.deliveryType,dailyMinimumQuantity:order.dailyMinimumQuantity,endDate:order.endDate};
  product.processHourlyProductionRates['2도']=751;
  Object.assign(order,{totalOrderQuantity:99100,deliveryType:'daily',dailyMinimumQuantity:7000});
  await page.evaluate(()=>{
    const job=state.productionPlanJobs[0];job.workDays=5;job.actualWorkHours=0;job.actualProduction=null;
    state.products.find(p=>p.productCode===job.productId).processHourlyProductionRates['2도']=751;
    Object.assign(state.purchaseOrders.find(o=>o.purchaseOrderId===job.purchaseOrderId),{totalOrderQuantity:99100,deliveryType:'daily',dailyMinimumQuantity:7000});
    renderProductionPlan();
  });
  const row=page.locator('#productionPlanTableBody [data-plan-row-id]'),details=page.locator('.production-plan-details-row');
  await row.locator('[data-plan-details-toggle]').click();
  assert.equal(await details.locator('[data-plan-field=workDays]').count(),0);
  assert.equal(await details.locator('[data-plan-detail-value=workDays]').textContent(),'16.5일');
  assert.equal(await details.locator('[data-plan-detail-value=totalExpectedHours]').textContent(),'131시간 58분');
  assert.equal(await details.locator('[data-plan-detail-value=dailyRequired]').textContent(),'7,000 ea');
  await page.locator('.production-plan-table-wrap').screenshot({path:'/private/tmp/seungjin-plan-auto-days.png'});
  await page.locator('#saveProductionPlanButton').click();
  await page.reload();
  await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise && state.productionPlanJobs[0].hourlyRate===751);
  await row.locator('[data-plan-details-toggle]').click();
  assert.equal(await details.locator('[data-plan-detail-value=workDays]').textContent(),'16.5일');
  await page.evaluate(()=>{
    const job=state.productionPlanJobs[0];
    state.products.find(p=>p.productCode===job.productId).processHourlyProductionRates['2도']=1000;
    Object.assign(state.purchaseOrders.find(o=>o.purchaseOrderId===job.purchaseOrderId),{totalOrderQuantity:68000,deliveryType:'date'});
    renderProductionPlan();
  });
  assert.equal(await details.locator('[data-plan-detail-value=workDays]').textContent(),'8.5일');
  assert.equal(await details.locator('[data-plan-detail-value=dailyRequired]').textContent(),'8,000 ea');
  product.processHourlyProductionRates['2도']=previousRate;Object.assign(order,previous);
  await page.reload();
  await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise && state.productionPlanJobs[0].hourlyRate===2000);
  console.log(JSON.stringify({autoWorkDays:true,sample:'16.5일',hours68:'8.5일',legacyManualIgnored:true,daily7000Unchanged:true,saveReload:true}));
}

async function verifyProductionPlanRemainingDays(page, fixture) {
  const product=fixture.mockProducts.find(p=>p.productCode==='NP-0001'),order=fixture.mockOrders.find(o=>o.productId==='NP-0001');
  const previousRate=product.processHourlyProductionRates['2도'],quantity=order.totalOrderQuantity;
  product.processHourlyProductionRates['2도']=1000;order.totalOrderQuantity=92000;
  const stage1Actual=await page.evaluate(()=>String(state.productionPlanJobs[0].stageDrafts?.[1]?.actualProduction??''));
  await page.evaluate(()=>{
    const job=state.productionPlanJobs[0];job.actualWorkHours=8;job.actualProduction=null;
    state.products.find(p=>p.productCode===job.productId).processHourlyProductionRates['2도']=1000;
    state.purchaseOrders.find(o=>o.purchaseOrderId===job.purchaseOrderId).totalOrderQuantity=92000;
    renderProductionPlan();
  });
  const row=page.locator('#productionPlanTableBody [data-plan-row-id]'),details=page.locator('.production-plan-details-row');
  await row.locator('[data-plan-details-toggle]').click();
  const input=details.locator('[data-plan-field=actualProduction]'),hours=details.locator('[data-plan-field=actualWorkHours]'),days=details.locator('[data-plan-detail-value=workDays]');
  const target=await page.evaluate(()=>state.productionPlanJobs[0].targetQuantity);
  for(const [production,label] of [['','11.5일'],['8000','10.5일'],['16800','9.4일'],['91990','0.1일'],['92000','0일'],['100000','0일'],['','11.5일']]) {
    await input.fill(production);assert.equal(await days.textContent(),label);
    assert.equal(await details.locator('[data-plan-detail-value=totalExpectedHours]').textContent(),'92시간');
    assert.equal(await page.evaluate(()=>state.productionPlanJobs[0].targetQuantity),target);
  }
  await input.fill('8000');await hours.fill('16');assert.equal(await days.textContent(),'10.5일');await hours.fill('8');
  await page.locator('#saveProductionPlanButton').click();await page.reload();
  await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise && state.productionPlanJobs[0].actualProduction===8000);
  await row.locator('[data-plan-details-toggle]').click();assert.equal(await days.textContent(),'10.5일');
  await row.locator('[data-plan-field=stage]').selectOption('1');assert.equal(await input.inputValue(),stage1Actual);
  await row.locator('[data-plan-field=stage]').selectOption('2');assert.equal(await input.inputValue(),'8000');assert.equal(await days.textContent(),'10.5일');
  await input.fill('0');await hours.fill('0');await page.locator('#saveProductionPlanButton').click();
  product.processHourlyProductionRates['2도']=previousRate;order.totalOrderQuantity=quantity;
  await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise && state.productionPlanJobs[0].hourlyRate===2000);
  console.log(JSON.stringify({remainingWorkDays:true,productionBased:true,hoursDoNotSubtractAgain:true,minimumZero:true,saveReload:true,perStage:true,targetUnchanged:true}));
}

async function verifyProductionPlanLossDefault(page, fixture) {
  const row=page.locator('#productionPlanTableBody [data-plan-row-id]'),details=page.locator('.production-plan-details-row');
  const order=fixture.mockOrders.find(o=>o.productId==='NP-0001'),product=fixture.mockProducts.find(p=>p.productCode==='NP-0001');
  const quantity=order.totalOrderQuantity,rate=product.processHourlyProductionRates['2도'];
  await row.locator('[data-plan-details-toggle]').click();
  const input=details.locator('[data-plan-field=loss]');
  assert.equal(await input.inputValue(),'200');
  await input.fill('');await details.locator('dt').first().click();
  assert.equal(await input.inputValue(),'500');
  assert.equal(await page.evaluate(()=>state.productionPlanJobs[0].lossMode),'auto');
  order.totalOrderQuantity=99100;product.processHourlyProductionRates['2도']=751;
  await page.evaluate(()=>{
    const job=state.productionPlanJobs[0];
    state.purchaseOrders.find(o=>o.purchaseOrderId===job.purchaseOrderId).totalOrderQuantity=99100;
    state.products.find(p=>p.productCode===job.productId).processHourlyProductionRates['2도']=751;
    renderProductionPlan();
  });
  assert.equal(await input.inputValue(),'4955');
  assert.equal(await details.locator('[data-plan-detail-value=workDays]').textContent(),'16.5일');
  const target=await page.evaluate(()=>state.productionPlanJobs[0].targetQuantity);
  await page.locator('.production-plan-table-wrap').screenshot({path:'/private/tmp/seungjin-plan-loss-default.png'});
  await page.locator('#saveProductionPlanButton').click();
  await page.reload();
  await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise && state.productionPlanJobs[0].hourlyRate===751);
  await row.locator('[data-plan-details-toggle]').click();assert.equal(await input.inputValue(),'4955');
  await input.fill('123');await page.locator('#saveProductionPlanButton').click();
  await page.reload();
  await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise && state.productionPlanJobs[0].loss===123);
  await row.locator('[data-plan-details-toggle]').click();assert.equal(await input.inputValue(),'123');
  await input.fill('0');await page.locator('#saveProductionPlanButton').click();
  await page.reload();
  await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise && state.productionPlanJobs[0].lossMode==='manual');
  await row.locator('[data-plan-details-toggle]').click();assert.equal(await input.inputValue(),'0');
  assert.equal(await page.evaluate(()=>state.productionPlanJobs[0].targetQuantity),target);
  await page.evaluate(()=>{
    state.purchaseOrders.find(o=>o.purchaseOrderId===state.productionPlanJobs[0].purchaseOrderId).totalOrderQuantity=20000;
    renderProductionPlan();
  });
  assert.equal(await input.inputValue(),'0');
  await input.fill('');await details.locator('dt').first().click();assert.equal(await input.inputValue(),'1000');
  order.totalOrderQuantity=quantity;product.processHourlyProductionRates['2도']=rate;
  await page.reload();
  await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise && state.productionPlanJobs[0].hourlyRate===2000);
  await page.evaluate(()=>{
    const job=state.productionPlanJobs[0];job.loss=null;job.lossMode='auto';renderProductionPlan();
  });
  console.log(JSON.stringify({lossDefault5Percent:true,example99100:4955,manual123Preserved:true,manualZeroPreserved:true,clearResetsDefault:true,targetUnchanged:true}));
}

async function verifyProductionPlanCumulative(page) {
  const setup=await page.evaluate(()=>{
    const job=state.productionPlanJobs[0],prefix=PRODUCTION_PLAN_STORAGE_PREFIX;
    for(const key of Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)))if(key?.startsWith(prefix+':'))localStorage.removeItem(key);
    const sample=actual=>({...job,actualProduction:actual,stageDrafts:{}});
    const put=(factory,date,jobs,legacy=false)=>{
      const key=legacy?`${prefix}:${factory}:${date}`:`${prefix}:selected-job:${factory}:${date}`;
      localStorage.setItem(key,JSON.stringify({factory,date,jobs}));return key;
    };
    const priorKey=put('1공장','2026-09-16',[sample(1000)]);
    put('1공장','2026-09-16',[sample(9999)],true);
    put('1공장','2026-09-17',[{...sample(9000),stage:1,stageGroup:[1],stageDrafts:{2:{stageGroup:[2],actualProduction:2000}}}]);
    put('2공장','2026-09-18',[sample(700)]);
    put('1공장','2026-09-19',[sample(9000)]);
    put('1공장','2026-09-15',[{...sample(999),purchaseOrderId:'OTHER'},{...sample(999),process:'박 인쇄'}]);
    put('1공장','2026-09-18',[sample(3000)]);
    Object.assign(job,{actualProduction:500,cumulativeProduction:123456});
    invalidateProductionPlanActualLedger();renderProductionPlan();
    return {priorKey,priorJob:sample(1500)};
  });
  const row=page.locator('#productionPlanTableBody [data-plan-row-id]'),details=page.locator('.production-plan-details-row');
  await row.locator('[data-plan-details-toggle]').click();
  const input=details.locator('[data-plan-field=actualProduction]'),total=details.locator('[data-plan-detail-value=cumulativeProduction]');
  assert.equal(await details.locator('[data-plan-field=cumulativeProduction]').count(),0);
  assert.match(await input.getAttribute('aria-label'),/금일 생산량/);
  assert.equal(await total.textContent(),'4,200 ea');
  await page.locator('#saveProductionPlanButton').click();await page.locator('#saveProductionPlanButton').click();
  await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise && state.productionPlanJobs[0].actualProduction===500);
  await row.locator('[data-plan-details-toggle]').click();assert.equal(await total.textContent(),'4,200 ea');
  await input.fill('600');assert.equal(await total.textContent(),'4,300 ea');
  await input.fill('');assert.equal(await total.textContent(),'3,700 ea');
  await input.fill('0');assert.equal(await total.textContent(),'3,700 ea');
  await input.fill('500');
  await page.evaluate(()=>window.productionInputBefore=document.querySelector('[data-plan-field=actualProduction]'));
  const other=await page.context().newPage();await other.goto(origin+'/storage-test.html');
  await other.evaluate(data=>localStorage.setItem(data.priorKey,JSON.stringify({jobs:[data.priorJob]})),setup);
  await page.waitForFunction(()=>document.querySelector('[data-plan-detail-value=cumulativeProduction]').textContent==='4,700 ea');
  assert.equal(await input.inputValue(),'500');
  assert.equal(await page.evaluate(()=>window.productionInputBefore===document.querySelector('[data-plan-field=actualProduction]')),true);
  await other.close();
  await page.locator('#saveProductionPlanButton').click();
  await page.locator('.production-plan-table-wrap').screenshot({path:'/private/tmp/seungjin-plan-cumulative.png'});
  await row.locator('[data-plan-details-toggle]').click();
  console.log(JSON.stringify({cumulativeProduction:true,total4700:true,currentEditImmediate:true,savesNotDuplicated:true,futureAndOtherOrdersExcluded:true,legacyDuplicatesExcluded:true,stageDraftsIncluded:true,crossTabRefresh:true,fieldLabel:'금일 생산량'}));
}

async function verifyProductionPlanCumulativeHours(page) {
  const setup=await page.evaluate(()=>{
    const job=state.productionPlanJobs[0],prefix=PRODUCTION_PLAN_STORAGE_PREFIX;
    for(const key of Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)))if(key?.startsWith(prefix+':'))localStorage.removeItem(key);
    const sample=hours=>({...job,actualWorkHours:hours,cumulativeHours:99999,stageDrafts:{}});
    const put=(factory,date,jobs,legacy=false)=>{
      const key=legacy?`${prefix}:${factory}:${date}`:`${prefix}:selected-job:${factory}:${date}`;
      localStorage.setItem(key,JSON.stringify({jobs}));return key;
    };
    const priorKey=put('1공장','2026-09-16',[sample(8)]);
    put('1공장','2026-09-16',[sample(999)],true);
    put('1공장','2026-09-17',[{...sample(99),stage:1,stageGroup:[1],stageDrafts:{2:{stageGroup:[2],actualWorkHours:4.5}}}]);
    put('2공장','2026-09-18',[sample(2.25)]);put('1공장','2026-09-19',[sample(999)]);
    put('1공장','2026-09-15',[{...sample(999),purchaseOrderId:'OTHER'},{...sample(999),process:'박 인쇄'}]);
    put('1공장','2026-09-18',[sample(999)]);Object.assign(job,{actualWorkHours:7.25,cumulativeHours:99999});
    invalidateProductionPlanActualLedger();renderProductionPlan();return {priorKey,priorJob:sample(10)};
  });
  const row=page.locator('#productionPlanTableBody [data-plan-row-id]'),details=page.locator('.production-plan-details-row');
  await row.locator('[data-plan-details-toggle]').click();
  const input=details.locator('[data-plan-field=actualWorkHours]'),hours=details.locator('[data-plan-detail-value=cumulativeHours]');
  assert.equal(await details.locator('[data-plan-field=cumulativeHours]').count(),0);assert.equal(await input.getAttribute('step'),'0.01');
  const labels=await details.locator('dt').allTextContents();assert.equal(labels[labels.indexOf('누적 시간')+1],'실 근무시간');
  assert.equal(await hours.textContent(),'22시간');
  await page.locator('#saveProductionPlanButton').click();await page.locator('#saveProductionPlanButton').click();
  await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise && state.productionPlanJobs[0].actualWorkHours===7.25);
  await row.locator('[data-plan-details-toggle]').click();assert.equal(await hours.textContent(),'22시간');
  await input.fill('8.25');assert.equal(await hours.textContent(),'23시간');
  await input.fill('');assert.equal(await hours.textContent(),'14.75시간');await input.fill('0');assert.equal(await hours.textContent(),'14.75시간');
  await input.fill('-1');await page.locator('#saveProductionPlanButton').click();assert.match(await page.locator('#productionPlanStatus').textContent(),/입력값/);
  await input.fill('7.25');await input.focus();
  await page.evaluate(()=>window.hoursInputBefore=document.querySelector('[data-plan-field=actualWorkHours]'));
  const other=await page.context().newPage();await other.goto(origin+'/storage-test.html');
  await other.evaluate(data=>localStorage.setItem(data.priorKey,JSON.stringify({jobs:[data.priorJob]})),setup);
  await page.waitForFunction(()=>document.querySelector('[data-plan-detail-value=cumulativeHours]').textContent==='24시간');
  assert.equal(await input.inputValue(),'7.25');assert.equal(await page.evaluate(()=>window.hoursInputBefore===document.activeElement),true);await other.close();
  await page.locator('#saveProductionPlanButton').click();
  for(const width of [1920,1280,960]) {
    await page.setViewportSize({width,height:900});
    const bounds=await page.locator('.production-plan-details-metrics').evaluate(grid=>{
      const a=grid.querySelector('[data-plan-detail-value=cumulativeHours]').closest('div').getBoundingClientRect(),b=grid.querySelector('[data-plan-field=actualWorkHours]').closest('div').getBoundingClientRect();
      return {width:grid.clientWidth,scroll:grid.scrollWidth,sameRow:Math.abs(a.y-b.y)<1,right:b.x>a.x};
    });
    assert.ok(bounds.scroll<=bounds.width+1);assert.ok(bounds.sameRow && bounds.right);
    await page.locator('.production-plan-table-wrap').screenshot({path:`/private/tmp/seungjin-plan-work-hours-${width}.png`});
  }
  await page.setViewportSize({width:1280,height:900});await row.locator('[data-plan-details-toggle]').click();
  console.log(JSON.stringify({cumulativeHours:true,sum24:true,legacyManualIgnored:true,savesNotDuplicated:true,stageDraftsIncluded:true,otherFactoryIncluded:true,futureExcluded:true,crossTabFocusPreserved:true,adjacentHoursFields:true}));
}

async function verifyProductionPlanScheduling(page,fixture) {
  const product=fixture.mockProducts.find(p=>p.productCode==='NP-0001'),order=fixture.mockOrders.find(o=>o.productId==='NP-0001');
  const previousRate=product.processHourlyProductionRates['2도'],previousOrder={...order};
  const row=page.locator('#productionPlanTableBody [data-plan-row-id]'),details=page.locator('.production-plan-details-row');
  async function scenario(quantity,date,due,rate=1000) {
    Object.assign(order,{totalOrderQuantity:quantity,deliveryType:'date',endDate:due});product.processHourlyProductionRates['2도']=rate;
    await page.evaluate(({quantity,date,due,rate})=>{
      for(const key of Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)))if(key?.startsWith(PRODUCTION_PLAN_STORAGE_PREFIX+':'))localStorage.removeItem(key);
      const job=state.productionPlanJobs[0];state.productionPlanDate=date;productionPlanDate.value=date;
      Object.assign(state.purchaseOrders.find(o=>o.purchaseOrderId===job.purchaseOrderId),{totalOrderQuantity:quantity,deliveryType:'date',endDate:due});
      state.products.find(p=>p.productCode===job.productId).processHourlyProductionRates['2도']=rate;
      invalidateProductionPlanActualLedger();state.productionPlanJobs=buildProductionPlanJobs();renderProductionPlan();
    },{quantity,date,due,rate});
  }
  async function openDetails(){if(await row.locator('[data-plan-details-toggle]').getAttribute('aria-expanded')==='false')await row.locator('[data-plan-details-toggle]').click();}
  await scenario(24000,'2026-10-19','2026-10-23');
  assert.equal(await row.locator('[data-plan-target]').textContent(),'8,000 ea');assert.equal(await row.locator('[data-plan-hours]').textContent(),'8시간');
  await scenario(17500,'2026-10-19','2026-10-20');
  assert.equal(await row.locator('[data-plan-target]').textContent(),'9,000 ea');assert.equal(await row.locator('[data-plan-hours]').textContent(),'9시간');
  await openDetails();assert.equal(await details.locator('[data-plan-detail-value=dailyTargetHours]').textContent(),'9시간');
  assert.equal(await details.locator('[data-plan-detail-value=dailyRequired]').textContent(),'9,000 ea');
  for(const width of [2560,1920,1440,1280,1024,960]) {
    await page.setViewportSize({width,height:900});
    const bounds=await page.locator('.production-plan-table-wrap').evaluate(wrap=>({width:wrap.clientWidth,scroll:wrap.scrollWidth,height:wrap.querySelector('[data-plan-row-id]').getBoundingClientRect().height}));
    assert.ok(bounds.scroll<=bounds.width+1);assert.ok(bounds.height<85,JSON.stringify(bounds));
    await page.locator('.production-plan-table-wrap').screenshot({path:`/private/tmp/seungjin-plan-cost-aware-${width}.png`});
  }
  await page.setViewportSize({width:1280,height:900});
  const setup=await page.evaluate(()=>{
    const job=state.productionPlanJobs[0],key=`${PRODUCTION_PLAN_STORAGE_PREFIX}:selected-job:2공장:2026-10-16`;
    const record={...job,actualProduction:8000,stageDrafts:{}};localStorage.setItem(key,JSON.stringify({jobs:[record]}));invalidateProductionPlanActualLedger();
    refreshProductionPlanTargets();return {key,record:{...record,actualProduction:16000}};
  });
  assert.equal(await row.locator('[data-plan-target]').textContent(),'8,000 ea');assert.equal(await row.locator('[data-plan-hours]').textContent(),'8시간');
  const input=details.locator('[data-plan-field=actualProduction]');await input.fill('300');
  assert.equal(await row.locator('[data-plan-target]').textContent(),'8,000 ea');
  await page.locator('#saveProductionPlanButton').click();await page.locator('#saveProductionPlanButton').click();
  await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise);
  await page.evaluate(()=>setProductionPlanDate('2026-10-19'));await openDetails();assert.equal(await input.inputValue(),'300');
  assert.equal(await row.locator('[data-plan-target]').textContent(),'8,000 ea');
  await input.focus();await page.evaluate(()=>window.scheduleInputBefore=document.querySelector('[data-plan-field=actualProduction]'));
  const other=await page.context().newPage();await other.goto(origin+'/storage-test.html');
  await other.evaluate(data=>localStorage.setItem(data.key,JSON.stringify({jobs:[data.record]})),setup);
  await page.waitForFunction(()=>document.querySelector('[data-plan-target]').textContent==='1,500 ea');
  assert.equal(await input.inputValue(),'300');assert.equal(await page.evaluate(()=>window.scheduleInputBefore===document.activeElement),true);await other.close();
  await page.evaluate(()=>setProductionPlanDate('2026-10-20'));assert.equal(await row.locator('[data-plan-target]').textContent(),'1,200 ea');
  await scenario(19000,'2026-10-17','2026-10-20');assert.equal(await row.locator('[data-plan-hours]').textContent(),'8시간');assert.equal(await row.locator('[data-plan-target]').textContent(),'8,000 ea');
  await scenario(13000,'2026-10-16','2026-10-18');assert.match(await row.locator('[data-plan-target]').getAttribute('title'),/주말/);assert.equal(await row.locator('[data-plan-hours]').textContent(),'8시간');
  const weekendShift=await page.evaluate(()=>getProductionPlanCalculations(state.productionPlanJobs[0]).schedule);
  assert.equal(weekendShift.filter(day=>day.type==='weekend').length,1);
  assert.ok(weekendShift.every(day=>day.hours===8));
  await scenario(13000,'2026-10-17','2026-10-18');assert.equal(await row.locator('[data-plan-hours]').textContent(),'8시간');
  await scenario(12000,'2026-10-09','2026-10-10');assert.match(await row.locator('[data-plan-target]').getAttribute('title'),/공휴일/);assert.equal(await row.locator('[data-plan-hours]').textContent(),'8시간');
  await scenario(11000,'2026-10-09','2026-10-09');assert.match(await row.locator('[data-plan-target]').getAttribute('title'),/1,000개 부족/);
  await scenario(250,'2026-10-19','2026-10-20');assert.equal(await row.locator('[data-plan-target]').textContent(),'250 ea');assert.equal(await row.locator('[data-plan-hours]').textContent(),'8시간');
  await scenario(99100,'2026-10-19','2026-11-30',751);assert.equal(await row.locator('[data-plan-target]').textContent(),'6,000 ea');assert.equal(await row.locator('[data-plan-hours]').textContent(),'8시간');
  await scenario(10000,'2026-10-19','2028-01-01');assert.equal(await row.locator('[data-plan-target]').textContent(),'계산 확인 필요');assert.equal(await row.locator('[data-plan-hours]').textContent(),'—');
  await scenario(45000,'2026-10-19','2026-10-23');assert.equal(await row.locator('[data-plan-hours]').textContent(),'9시간');
  await scenario(47000,'2026-10-19','2026-10-24');assert.equal(await row.locator('[data-plan-hours]').textContent(),'8시간');assert.match(await row.locator('[data-plan-target]').getAttribute('title'),/토요일 8시간/);
  const balanced=await page.evaluate(()=>getProductionPlanCalculations(state.productionPlanJobs[0]).schedule);
  assert.equal(balanced.find(day=>day.date==='2026-10-24').hours,8);assert.ok(balanced.every(day=>day.hours===8));
  await scenario(10000,'2026-10-19','2026-10-19',1023);assert.equal(await row.locator('[data-plan-hours]').textContent(),'10시간');
  await scenario(49000,'2026-10-21','2026-10-24');
  await page.evaluate(()=>{
    const job=state.productionPlanJobs[0];
    for(const date of ['2026-10-19','2026-10-20'])localStorage.setItem(`${PRODUCTION_PLAN_STORAGE_PREFIX}:selected-job:${state.productionPlanFactory}:${date}`,JSON.stringify({jobs:[{...job,actualProduction:10000,actualWorkHours:10,stageDrafts:{}}]}));
    invalidateProductionPlanActualLedger();renderProductionPlan();
  });
  assert.equal(await row.locator('[data-plan-hours]').textContent(),'8시간');assert.match(await row.locator('[data-plan-target]').getAttribute('title'),/토요일 8시간/);
  assert.ok(await page.evaluate(()=>getProductionPlanCalculations(state.productionPlanJobs[0]).schedule.every(day=>Number.isInteger(day.hours))));
  Object.assign(order,previousOrder);product.processHourlyProductionRates['2도']=previousRate;
  await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise);
  console.log(JSON.stringify({integerShiftsOnly:true,saturdayBeforeWeekdayOvertime:true,weekdayEightFirst:true,actualHoursHistory:true,costAwareScheduling:true,regular8Hours:true,onlyRequiredOvertime:true,weekendsBeforeHolidays:true,shortfallVisible:true,finalRemainder250:true,historyDeduplicated:true,currentTargetStable:true,crossTabTargetRefresh:true,focusPreserved:true,widths:[2560,1920,1440,1280,1024,960]}));
}

async function verifyProductionPlanThreeSavedDays(page,fixture) {
  const product=fixture.mockProducts.find(p=>p.productCode==='NP-0001'),order=fixture.mockOrders.find(o=>o.productId==='NP-0001');
  const previousRate=product.processHourlyProductionRates['2도'],previousOrder={...order};
  product.processHourlyProductionRates['2도']=1023;Object.assign(order,{totalOrderQuantity:99100,deliveryType:'daily',dailyMinimumQuantity:7000});
  await page.evaluate(()=>{
    for(const key of Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)))if(key?.startsWith(PRODUCTION_PLAN_STORAGE_PREFIX+':'))localStorage.removeItem(key);
  });
  await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise && state.productionPlanJobs[0].hourlyRate===1023);
  const row=page.locator('#productionPlanTableBody [data-plan-row-id]'),details=page.locator('.production-plan-details-row');
  async function selectDate(date){await page.locator('#productionPlanDate').fill(date);await page.locator('#productionPlanDate').dispatchEvent('change');}
  async function openDetails(){if(await row.locator('[data-plan-details-toggle]').getAttribute('aria-expanded')==='false')await row.locator('[data-plan-details-toggle]').click();}
  let total=0;
  for(const [date,actual,process] of [['2026-10-12',8000,'실크 인쇄'],['2026-10-13',8000,'자동화'],['2026-10-14',8000,'실크 인쇄']]) {
    await selectDate(date);await row.locator('[data-plan-field=process]').selectOption(process);await openDetails();await details.locator('[data-plan-field=actualWorkHours]').fill('8');await details.locator('[data-plan-field=actualProduction]').fill(String(actual));
    total+=actual;assert.equal(await details.locator('[data-plan-detail-value=cumulativeProduction]').textContent(),total.toLocaleString('ko-KR')+' ea');
    await page.locator('#saveProductionPlanButton').click();
  }
  await selectDate('2026-10-15');await openDetails();
  const days=details.locator('[data-plan-detail-value=workDays]');
  assert.equal(await details.locator('[data-plan-detail-value=cumulativeProduction]').textContent(),'24,000 ea');
  assert.equal(await details.locator('[data-plan-detail-value=cumulativeHours]').textContent(),'24시간');assert.equal(await days.textContent(),'9.2일');
  await details.locator('[data-plan-field=actualWorkHours]').fill('8');assert.equal(await days.textContent(),'9.2일');
  await details.locator('[data-plan-field=actualProduction]').fill('2000');assert.equal(await days.textContent(),'9일');
  assert.equal(await details.locator('[data-plan-detail-value=cumulativeProduction]').textContent(),'26,000 ea');
  await page.locator('#saveProductionPlanButton').click();await page.locator('#saveProductionPlanButton').click();
  await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise);await selectDate('2026-10-15');await openDetails();
  assert.equal(await days.textContent(),'9일');assert.equal(await details.locator('[data-plan-detail-value=cumulativeProduction]').textContent(),'26,000 ea');
  await page.setViewportSize({width:1920,height:1000});await page.locator('.production-plan-table-wrap').screenshot({path:'/private/tmp/seungjin-mixed-print-three-days.png'});
  Object.assign(order,previousOrder);product.processHourlyProductionRates['2도']=previousRate;
  await page.evaluate(()=>{
    for(const key of Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)))if(key?.startsWith(PRODUCTION_PLAN_STORAGE_PREFIX+':'))localStorage.removeItem(key);
  });
  await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise);
  console.log(JSON.stringify({threeSavedDays:true,dates:[12,13,14],mixedSilkAutomation:true,cumulative24000:true,actualHours24:true,remaining9_2Days:true,today2000Remaining9Days:true,saveReload:true,noDoubleCounting:true}));
}

async function verifyProductionPlanSetupCarryover(page) {
  const clear = () => {
    for (const key of Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)))
      if (key?.startsWith(PRODUCTION_PLAN_STORAGE_PREFIX+':')) localStorage.removeItem(key);
  };
  await page.evaluate(clear);await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise);
  const row=page.locator('#productionPlanTableBody [data-plan-row-id]'), details=page.locator('.production-plan-details-row');
  const process=row.locator('[data-plan-field=process]'), machine=row.locator('[data-plan-field=machine]'), stage=row.locator('[data-plan-field=stage]');
  async function date(value){await page.locator('#productionPlanDate').fill(value);await page.locator('#productionPlanDate').dispatchEvent('change');}
  async function open(){if(await row.locator('[data-plan-details-toggle]').getAttribute('aria-expanded')==='false')await row.locator('[data-plan-details-toggle]').click();}
  await date('2026-10-12');await process.selectOption('자동화');await stage.selectOption('1');await machine.selectOption('3호기');await open();
  await details.locator('[data-plan-field=actualProduction]').fill('8000');await details.locator('[data-plan-field=actualWorkHours]').fill('8');await page.locator('#saveProductionPlanButton').click();
  await date('2026-10-13');assert.equal(await process.inputValue(),'자동화');assert.equal(await stage.inputValue(),'1');assert.equal(await machine.inputValue(),'3호기');await open();
  assert.equal(await details.locator('[data-plan-field=actualProduction]').inputValue(),'');assert.equal(await details.locator('[data-plan-field=actualWorkHours]').inputValue(),'');
  assert.equal(await details.locator('[data-plan-detail-value=cumulativeProduction]').textContent(),'8,000 ea');
  await stage.selectOption('2');await machine.selectOption('4호기');await page.locator('#saveProductionPlanButton').click();
  await date('2026-10-14');assert.equal(await stage.inputValue(),'2');assert.equal(await machine.inputValue(),'4호기');await machine.selectOption('');await page.locator('#saveProductionPlanButton').click();
  await date('2026-10-19');assert.equal(await machine.inputValue(),'');assert.equal(await process.inputValue(),'자동화');
  await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise);await date('2026-10-13');
  assert.equal(await process.inputValue(),'자동화');assert.equal(await stage.inputValue(),'2');assert.equal(await machine.inputValue(),'4호기');
  await page.evaluate(clear);await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise);
  console.log(JSON.stringify({setupCarryover:true,printTypeStageMachine:true,actualsBlank:true,savedSettingsWin:true,explicitUnassigned:true,skipUnsavedDays:true,reload:true}));
}

async function verifyProductionPlanNoUnassignedHistory(page) {
  const clear=()=>{for(const key of Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)))if(key?.startsWith(PRODUCTION_PLAN_STORAGE_PREFIX+':'))localStorage.removeItem(key);};
  await page.evaluate(clear);await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise);
  const row=page.locator('#productionPlanTableBody [data-plan-row-id]');
  async function date(value){await page.locator('#productionPlanDate').fill(value);await page.locator('#productionPlanDate').dispatchEvent('change');}
  await date('2026-10-12');await row.locator('[data-plan-field=machine]').selectOption('3호기');
  await row.locator('[data-plan-details-toggle]').click();await page.locator('.production-plan-details-row [data-plan-field=actualProduction]').fill('8000');await page.locator('#saveProductionPlanButton').click();
  const saved=await page.evaluate(()=>localStorage.getItem(getProductionPlanStorageKey()));
  for(const value of ['2026-10-11','2026-10-10','2026-09-01']){
    await date(value);assert.equal(await row.locator('[data-plan-product-picker] strong').textContent(),'제품 선택');
    assert.equal(await page.evaluate(()=>getProductionPlanActiveJobs().length),0);
    assert.equal(await page.locator('#productionPlanTargetQuantity').textContent(),'0 ea');
  }
  await page.locator('#syncProductionPlanButton').click();assert.equal(await page.evaluate(()=>getProductionPlanActiveJobs().length),0);
  await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise);await date('2026-10-11');assert.equal(await page.evaluate(()=>getProductionPlanActiveJobs().length),0);
  await date('2026-10-12');assert.equal(await row.locator('[data-plan-field=machine]').inputValue(),'3호기');assert.equal(await page.evaluate(()=>localStorage.getItem(getProductionPlanStorageKey())),saved);
  await date('2026-10-13');assert.equal(await row.locator('[data-plan-field=machine]').inputValue(),'3호기');assert.equal(await page.evaluate(()=>getProductionPlanCumulativeProduction(state.productionPlanJobs[0])),8000);
  await page.evaluate(clear);await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise);
  console.log(JSON.stringify({noUnassignedHistory:true,beforeStartEmpty:true,summaryZero:true,syncReloadNoReappearance:true,registeredActualsPreserved:true,followingDayCarryover:true}));
}

async function verifyProductionPlanDeadlineWindow(page,fixture) {
  const previousOrders=fixture.mockOrders;
  fixture.mockOrders=[{...previousOrders.find(order=>order.productId==='NP-0001'),endDate:'2026-10-14',deliveryType:'date'}];
  const clear=()=>{for(const key of Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)))if(key?.startsWith(PRODUCTION_PLAN_STORAGE_PREFIX+':'))localStorage.removeItem(key);};
  await page.evaluate(clear);await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && state.purchaseOrders.length===1 && !state.productsLoadPromise);
  const row=page.locator('#productionPlanTableBody [data-plan-row-id]');
  async function date(value){await page.locator('#productionPlanDate').fill(value);await page.locator('#productionPlanDate').dispatchEvent('change');}
  async function open(){if(await row.locator('[data-plan-details-toggle]').getAttribute('aria-expanded')==='false')await row.locator('[data-plan-details-toggle]').click();}
  await date('2026-10-12');await row.locator('[data-plan-field=machine]').selectOption('3호기');await open();
  await page.locator('.production-plan-details-row [data-plan-field=actualProduction]').fill('8000');await page.locator('#saveProductionPlanButton').click();
  await date('2026-10-13');assert.equal(await row.locator('[data-plan-field=machine]').inputValue(),'3호기');
  await date('2026-10-14');assert.equal(await page.evaluate(()=>getProductionPlanActiveJobs().length),1);assert.equal(await row.locator('[data-plan-field=machine]').inputValue(),'3호기');
  await open();await page.locator('.production-plan-details-row [data-plan-field=actualProduction]').fill('8000');await page.locator('#saveProductionPlanButton').click();
  const saved=await page.evaluate(()=>Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).filter(key=>key?.startsWith(PRODUCTION_PLAN_STORAGE_PREFIX+':')).sort().map(key=>[key,localStorage.getItem(key)]));
  await date('2026-10-15');assert.equal(await row.locator('[data-plan-product-picker] strong').textContent(),'제품 선택');assert.equal(await page.evaluate(()=>getProductionPlanActiveJobs().length),0);
  assert.equal(await page.locator('#productionPlanTargetQuantity').textContent(),'0 ea');await page.locator('#syncProductionPlanButton').click();await page.waitForFunction(()=>!document.querySelector('#syncProductionPlanButton').disabled);
  assert.equal(await page.evaluate(()=>getProductionPlanActiveJobs().length),0);
  await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise);await date('2026-10-15');assert.equal(await page.evaluate(()=>getProductionPlanActiveJobs().length),0);
  assert.deepEqual(await page.evaluate(()=>Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).filter(key=>key?.startsWith(PRODUCTION_PLAN_STORAGE_PREFIX+':')).sort().map(key=>[key,localStorage.getItem(key)])),saved);
  await date('2026-10-14');await open();assert.equal(await page.locator('.production-plan-details-row [data-plan-detail-value=cumulativeProduction]').textContent(),'16,000 ea');
  fixture.mockOrders[0].endDate='2026-10-16';await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && state.purchaseOrders[0]?.endDate==='2026-10-16' && !state.productsLoadPromise);await date('2026-10-15');
  assert.equal(await page.evaluate(()=>getProductionPlanActiveJobs().length),1);assert.equal(await row.locator('[data-plan-field=machine]').inputValue(),'3호기');
  fixture.mockOrders=previousOrders;await page.evaluate(clear);await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise);
  console.log(JSON.stringify({deadlineWindow:true,inclusiveDeadline:true,afterDeadlineHidden:true,settingsCarryover:true,reloadAndSync:true,storedHistoryPreserved:true,extensionRestores:true}));
}

async function verifyProductionPlanDailyWindowAndWeekday(page,fixture) {
  const previousOrders=fixture.mockOrders, product=fixture.mockProducts.find(item=>item.productCode==='NP-0001');
  const previousRate=product.processHourlyProductionRates['2도'];
  fixture.mockOrders=[{...previousOrders.find(item=>item.productId==='NP-0001'),totalOrderQuantity:99100,endDate:'',deliveryType:'daily',dailyMinimumQuantity:7000}];
  product.processHourlyProductionRates['2도']=1023;
  const clear=()=>{for(const key of Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)))if(key?.startsWith(PRODUCTION_PLAN_STORAGE_PREFIX+':'))localStorage.removeItem(key);};
  await page.evaluate(clear);await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && state.purchaseOrders.length===1 && !state.productsLoadPromise);
  const row=page.locator('#productionPlanTableBody [data-plan-row-id]'),details=page.locator('.production-plan-details-row');
  async function date(value){await page.locator('#productionPlanDate').fill(value);await page.locator('#productionPlanDate').dispatchEvent('change');}
  async function open(){if(await row.locator('[data-plan-details-toggle]').getAttribute('aria-expanded')==='false')await row.locator('[data-plan-details-toggle]').click();}
  await date('2026-10-15');assert.equal(await page.locator('#productionPlanWeekday').textContent(),'(목)');
  await page.locator('#previousProductionPlanDate').click();assert.equal(await page.locator('#productionPlanWeekday').textContent(),'(수)');
  await page.locator('#nextProductionPlanDate').click();assert.equal(await page.locator('#productionPlanWeekday').textContent(),'(목)');
  await page.locator('#todayProductionPlanDate').click();assert.equal(await page.locator('#productionPlanDate').inputValue(),await page.evaluate(()=>getLocalDateInputValue()));
  assert.equal(await page.locator('#productionPlanWeekday').textContent(),await page.evaluate(()=>`(${'일월화수목금토'[new Date(state.productionPlanDate+'T00:00:00Z').getUTCDay()]})`));
  for(const value of ['2026-10-12','2026-10-13','2026-10-14']) {
    await date(value);await row.locator('[data-plan-field=machine]').selectOption('3호기');await open();
    await details.locator('[data-plan-field=actualProduction]').fill('8000');await details.locator('[data-plan-field=actualWorkHours]').fill('8');await page.locator('#saveProductionPlanButton').click();
  }
  assert.equal(await details.locator('[data-plan-detail-value=cumulativeProduction]').textContent(),'24,000 ea');
  assert.equal(await details.locator('[data-plan-detail-value=remainingProduction]').textContent(),'75,100 ea');
  for(const width of [1920,1280,960]) {
    await page.setViewportSize({width,height:900});
    const boxes=await details.evaluate(element=>['cumulativeProduction','remainingProduction'].map(key=>{const r=element.querySelector(`[data-plan-detail-value=${key}]`).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width};}));
    assert.ok(Math.abs(boxes[0].y-boxes[1].y)<1);assert.ok(boxes[1].x>boxes[0].x+boxes[0].width);
    await page.locator('.production-plan-shell').screenshot({path:`/private/tmp/seungjin-remaining-weekday-${width}.png`});
  }
  assert.equal(await page.evaluate(()=>getProductionPlanDailyCompletionDate(state.purchaseOrders[0])),'2026-10-28');
  await date('2026-10-28');assert.equal(await page.evaluate(()=>getProductionPlanActiveJobs().length),1);
  await date('2026-10-29');assert.equal(await page.evaluate(()=>getProductionPlanActiveJobs().length),0);
  await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise);await date('2026-10-29');assert.equal(await page.evaluate(()=>getProductionPlanActiveJobs().length),0);
  await date('2026-10-14');await open();assert.equal(await details.locator('[data-plan-detail-value=remainingProduction]').textContent(),'75,100 ea');
  fixture.mockOrders=previousOrders;product.processHourlyProductionRates['2도']=previousRate;
  await page.evaluate(clear);await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise);
  console.log(JSON.stringify({dailyCompletionWindow:true,finishDate:'2026-10-28',afterCompletionHidden:true,remainingQuantity75100:true,remainingAdjacent:true,weekdayNavigation:true,historyPreserved:true}));
}

async function verifyProductionPlanOrderPicker(page,fixture) {
  const previous=fixture.mockOrders,base=previous.find(order=>order.productId==='NP-0001');
  fixture.mockOrders=[{...base,purchaseOrderId:'ORDER-44',orderRound:'44차 발주',totalOrderQuantity:99100,deliveryType:'date',endDate:'2026-11-30'},
    {...base,purchaseOrderId:'ORDER-45',orderRound:'45차 발주',totalOrderQuantity:45000,deliveryType:'date',endDate:'2026-11-30'}];
  const clear=()=>{for(const key of Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)))if(key?.startsWith(PRODUCTION_PLAN_STORAGE_PREFIX+':'))localStorage.removeItem(key);};
  await page.evaluate(clear);await page.goto(origin+'/admin.html#production-plan');await page.reload();
  await page.waitForFunction(()=>state.purchaseOrdersLoaded && state.purchaseOrders.length===2 && !state.productsLoadPromise);
  const row=page.locator('#productionPlanTableBody [data-plan-row-id]'),details=page.locator('.production-plan-details-row');
  const select=row.locator('[data-plan-field=purchaseOrderId]');
  async function date(value){await page.locator('#productionPlanDate').fill(value);await page.locator('#productionPlanDate').dispatchEvent('change');}
  async function open(){if(await row.locator('[data-plan-details-toggle]').getAttribute('aria-expanded')==='false')await row.locator('[data-plan-details-toggle]').click();}
  await date('2026-10-12');assert.deepEqual(await select.locator('option').allTextContents(),['44차 발주','45차 발주']);assert.equal(await select.isEnabled(),true);
  await row.locator('[data-plan-field=machine]').selectOption('3호기');await open();
  await details.locator('[data-plan-field=actualProduction]').fill('8000');await details.locator('[data-plan-field=actualWorkHours]').fill('8');await row.locator('[data-plan-field=note]').fill('44차 입력');
  await select.selectOption('ORDER-45');assert.equal(await row.locator('[data-plan-field=stage]').inputValue(),'2');
  assert.equal(await details.locator('[data-plan-field=actualProduction]').inputValue(),'');assert.equal(await details.locator('[data-plan-field=actualWorkHours]').inputValue(),'');
  assert.equal(await details.locator('[data-plan-detail-value=cumulativeProduction]').textContent(),'0 ea');assert.equal(await details.locator('[data-plan-detail-value=remainingProduction]').textContent(),'45,000 ea');
  await details.locator('[data-plan-field=actualProduction]').fill('3000');await details.locator('[data-plan-field=actualWorkHours]').fill('3');await row.locator('[data-plan-field=note]').fill('45차 입력');
  await select.selectOption('ORDER-44');assert.equal(await details.locator('[data-plan-field=actualProduction]').inputValue(),'8000');assert.equal(await row.locator('[data-plan-field=note]').inputValue(),'44차 입력');
  assert.equal(await details.locator('[data-plan-detail-value=remainingProduction]').textContent(),'91,100 ea');
  await page.locator('#saveProductionPlanButton').click();await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise);await date('2026-10-12');
  assert.equal(await select.inputValue(),'ORDER-44');await open();await select.selectOption('ORDER-45');assert.equal(await details.locator('[data-plan-field=actualProduction]').inputValue(),'3000');
  assert.equal(await row.locator('[data-plan-field=note]').inputValue(),'45차 입력');assert.equal(await details.locator('[data-plan-detail-value=remainingProduction]').textContent(),'42,000 ea');
  await page.locator('#saveProductionPlanButton').click();await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise);await date('2026-10-12');assert.equal(await select.inputValue(),'ORDER-45');
  await date('2026-10-13');assert.equal(await select.inputValue(),'ORDER-45');await open();assert.equal(await details.locator('[data-plan-field=actualProduction]').inputValue(),'');
  assert.equal(await details.locator('[data-plan-detail-value=cumulativeProduction]').textContent(),'3,000 ea');await select.selectOption('ORDER-44');assert.equal(await details.locator('[data-plan-detail-value=cumulativeProduction]').textContent(),'8,000 ea');
  await details.locator('[data-plan-field=actualProduction]').fill('1000');await page.locator('#saveProductionPlanButton').click();assert.equal(await details.locator('[data-plan-detail-value=cumulativeProduction]').textContent(),'9,000 ea');
  for(const width of [1920,1280,960]) {
    await page.setViewportSize({width,height:1000});
    const bounds=await page.locator('.production-plan-table-wrap').evaluate(wrap=>({width:wrap.clientWidth,scroll:wrap.scrollWidth}));assert.ok(bounds.scroll<=bounds.width+1);
    const alignment=await row.locator('.production-plan-product-fields').evaluate(fields=>{
      const controls=[...fields.querySelectorAll('select')].map(node=>{const r=node.getBoundingClientRect();return {left:r.left,right:r.right,center:r.top+r.height/2,width:r.width};});
      const r=fields.getBoundingClientRect();return {controls,left:r.left,right:r.right,overflow:fields.scrollWidth-fields.clientWidth};
    });
    assert.equal(alignment.controls.length,2);
    assert.ok(Math.abs(alignment.controls[0].center-alignment.controls[1].center)<1,`selector vertical alignment at ${width}`);
    assert.ok(alignment.controls.every(control=>control.left>=alignment.left && control.right<=alignment.right && control.width>=34),`selector fit at ${width}: ${JSON.stringify(alignment)}`);
    assert.ok(alignment.controls[0].right<alignment.controls[1].left && alignment.overflow<=1,`selectors share one row at ${width}`);
    await row.screenshot({path:`/private/tmp/seungjin-plan-order-picker-${width}.png`});
  }
  await date('2026-10-12');assert.equal(await select.inputValue(),'ORDER-45');await open();assert.equal(await details.locator('[data-plan-detail-value=cumulativeProduction]').textContent(),'3,000 ea');
  fixture.mockOrders=previous;await page.evaluate(clear);await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise);await date('2026-10-12');
  console.log(JSON.stringify({orderPicker44And45:true,sameStage2:true,separateActuals:true,draftsRetained:true,saveReload:true,nextDaySelection:true,previousDateUnchanged:true,noHorizontalScroll:true}));
}

async function verifyProductionPlanOrderContinuation(page,fixture) {
  const previous=fixture.mockOrders,base=previous.find(order=>order.productId==='NP-0001');
  const product=fixture.mockProducts.find(item=>item.productCode==='NP-0001'),rate=product.processHourlyProductionRates['2도'];
  product.processHourlyProductionRates['2도']=1000;
  fixture.mockOrders=[{...base,purchaseOrderId:'CONT-44',orderRound:'44차 발주',totalOrderQuantity:3000,deliveryType:'date',endDate:'2026-10-17'},
    {...base,purchaseOrderId:'CONT-45',orderRound:'45차 발주',totalOrderQuantity:15000,deliveryType:'date',endDate:'2026-10-30'}];
  const clear=()=>{for(const key of Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)))if(key?.startsWith(PRODUCTION_PLAN_STORAGE_PREFIX+':'))localStorage.removeItem(key);};
  await page.evaluate(clear);await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && state.purchaseOrders.length===2 && !state.productsLoadPromise);
  const row=page.locator('#productionPlanTableBody [data-plan-row-id]'),details=page.locator('.production-plan-details-row');
  async function date(value){await page.locator('#productionPlanDate').fill(value);await page.locator('#productionPlanDate').dispatchEvent('change');}
  async function open(){if(await row.locator('[data-plan-details-toggle]').getAttribute('aria-expanded')==='false')await row.locator('[data-plan-details-toggle]').click();}
  await date('2026-10-17');await row.locator('[data-plan-field=machine]').selectOption('3호기');await open();
  assert.equal(await row.locator('[data-plan-target]').textContent(),'3,000 ea');assert.equal(await row.locator('[data-plan-hours]').textContent(),'8시간');
  assert.match(await details.locator('[data-plan-shift-breakdown]').textContent(),/44차 발주 3시간 · 3,000개 → 45차 발주 5시간 · 5,000개/);
  assert.match(await page.locator('#productionPlanTargetQuantity').textContent(),/8,000/);
  for(const width of [1920,960]) {
    await page.setViewportSize({width,height:1000});
    const bounds=await details.locator('.production-plan-details-region').evaluate(node=>({width:node.clientWidth,scroll:node.scrollWidth}));assert.ok(bounds.scroll<=bounds.width+1);
    await details.locator('.production-plan-details-region').screenshot({path:`/private/tmp/seungjin-plan-order-continuation-${width}.png`});
  }
  await details.locator('[data-plan-field=actualProduction]').fill('3000');await details.locator('[data-plan-field=actualWorkHours]').fill('3');
  await row.locator('[data-plan-field=purchaseOrderId]').selectOption('CONT-45');
  assert.equal(await row.locator('[data-plan-target]').textContent(),'5,000 ea');assert.equal(await row.locator('[data-plan-hours]').textContent(),'8시간');
  assert.equal(await details.locator('[data-plan-field=actualProduction]').inputValue(),'');
  await details.locator('[data-plan-field=actualProduction]').fill('5000');await details.locator('[data-plan-field=actualWorkHours]').fill('5');await page.locator('#saveProductionPlanButton').click();
  await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise);await date('2026-10-17');await open();
  assert.equal(await row.locator('[data-plan-field=purchaseOrderId]').inputValue(),'CONT-45');assert.equal(await details.locator('[data-plan-detail-value=cumulativeProduction]').textContent(),'5,000 ea');
  await row.locator('[data-plan-field=purchaseOrderId]').selectOption('CONT-44');assert.equal(await details.locator('[data-plan-detail-value=cumulativeProduction]').textContent(),'3,000 ea');
  await date('2026-10-19');assert.equal(await row.locator('[data-plan-field=purchaseOrderId]').inputValue(),'CONT-45');assert.equal(await row.locator('[data-plan-field=machine]').inputValue(),'3호기');
  assert.equal(await row.locator('[data-plan-target]').textContent(),'8,000 ea');assert.equal(await details.locator('[data-plan-field=actualProduction]').inputValue(),'');
  assert.equal(await details.locator('[data-plan-detail-value=cumulativeProduction]').textContent(),'5,000 ea');
  assert.deepEqual(await page.evaluate(()=>getProductionPlanPreviousWorkSchedule(state.productionPlanJobs[0])),[{date:'2026-10-17',hours:8}]);
  fixture.mockOrders=previous;product.processHourlyProductionRates['2도']=rate;await page.evaluate(clear);await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise);
  console.log(JSON.stringify({orderContinuation44To45:true,sharedShift8:true,split3And5:true,separateTargetsAndActuals:true,saveReload:true,nextDateContinues45:true,historyTotal8:true}));
}

async function verifyProductionPlanDateDetails(page) {
  const row=page.locator('#productionPlanTableBody [data-plan-row-id]'),details=page.locator('.production-plan-details-row');
  const button=row.locator('[data-plan-details-toggle]');
  async function date(value){await page.locator('#productionPlanDate').fill(value);await page.locator('#productionPlanDate').dispatchEvent('change');}
  async function expanded(value){assert.equal(await button.getAttribute('aria-expanded'),String(value));await details.waitFor({state:value?'visible':'hidden'});assert.equal(await details.isVisible(),value);}
  await date('2026-10-12');
  const saved=await page.evaluate(()=>{
    const key=`${PRODUCTION_PLAN_STORAGE_PREFIX}:selected-job:${state.productionPlanFactory}:2026-10-13`,raw=localStorage.getItem(key);
    const job={...state.productionPlanJobs[0],planRowId:'DATE-DETAILS-SAVED',machine:'3호기',actualProduction:321,actualWorkHours:2,stageDrafts:{}};
    const data=JSON.stringify({jobs:[job]});localStorage.setItem(key,data);return {key,raw,data};
  });
  await button.click();await expanded(true);
  await page.locator('#nextProductionPlanDate').click();await expanded(true);assert.equal(await row.getAttribute('data-plan-row-id'),'DATE-DETAILS-SAVED');
  assert.equal(await details.locator('[data-plan-field=actualProduction]').inputValue(),'321');
  await page.locator('#nextProductionPlanDate').click();await expanded(true);assert.notEqual(await row.getAttribute('data-plan-row-id'),'DATE-DETAILS-SAVED');
  assert.equal(await details.locator('[data-plan-field=actualProduction]').inputValue(),'');
  await page.locator('#previousProductionPlanDate').click();await expanded(true);assert.equal(await details.locator('[data-plan-field=actualProduction]').inputValue(),'321');
  await date('2026-10-16');await expanded(true);await page.locator('#todayProductionPlanDate').click();await expanded(true);
  assert.equal(await page.locator('#productionPlanDate').inputValue(),await page.evaluate(()=>getLocalDateInputValue()));
  await date('2026-10-13');await expanded(true);await button.click();await expanded(false);
  await page.locator('#nextProductionPlanDate').click();await expanded(false);await page.locator('#previousProductionPlanDate').click();await expanded(false);
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),saved.key),saved.data);
  await page.evaluate(({key,raw})=>raw===null?localStorage.removeItem(key):localStorage.setItem(key,raw),saved);
  await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise);
  console.log(JSON.stringify({dateDetailsStayOpen:true,previousNextTodayAndPicker:true,savedAndNewRowIds:true,manualClosePreserved:true,dateSpecificActuals:true,storedDataUnchanged:true}));
}

async function verifyAdminPopupEscape(page) {
  await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise);
  const modalIds=await page.locator('.modal-backdrop').evaluateAll(nodes=>nodes.map(node=>node.id));
  for(const id of modalIds) {
    await page.evaluate(id=>{
      const modal=document.getElementById(id);modal.hidden=false;document.body.classList.add('modal-open');modal.querySelector('.modal-close').focus();
    },id);
    assert.equal(await page.locator('#'+id).isVisible(),true,id+' starts visible');
    await page.keyboard.press('Escape');assert.equal(await page.locator('#'+id).getAttribute('hidden'),'',id+' closes on Escape');
  }
  await page.evaluate(()=>{adminUserMenu.hidden=false;inboundQrModal.hidden=false;document.querySelector('#closeInboundQrModal').focus();});
  await page.keyboard.press('Escape');assert.equal(await page.locator('#inboundQrModal').isVisible(),false);assert.equal(await page.locator('#adminUserMenu').isVisible(),true);
  await page.keyboard.press('Escape');assert.equal(await page.locator('#adminUserMenu').isVisible(),false);
  const groupedQr=await page.evaluate(()=>{
    productDetailModal.hidden=false;inboundQrModal.hidden=false;document.body.classList.add('modal-open');
    state.activeQrBoxes=[{number:1}];const grouped=Array.isArray(state.activeQrGroups);
    if(grouped){state.activeQrGroups=[{}];state.isLoadingInboundQrs=true;document.documentElement.classList.add('qr-print-work-layout');document.body.classList.add('qr-print-work-layout');}
    document.querySelector('#closeInboundQrModal').focus();return grouped;
  });
  await page.keyboard.press('Escape');assert.equal(await page.locator('#inboundQrModal').isVisible(),false);assert.equal(await page.locator('#productDetailModal').isVisible(),true);
  assert.deepEqual(await page.evaluate(()=>({boxes:state.activeQrBoxes.length,locked:document.body.classList.contains('modal-open')})),{boxes:0,locked:true});
  if(groupedQr)assert.deepEqual(await page.evaluate(()=>({groups:state.activeQrGroups.length,loading:state.isLoadingInboundQrs,print:document.body.classList.contains('qr-print-work-layout')})),{groups:0,loading:false,print:false});
  await page.keyboard.press('Escape');assert.equal(await page.locator('#productDetailModal').isVisible(),false);
  await page.evaluate(()=>{
    existingStockModal.hidden=false;inboundProductPickerModal.hidden=false;productModal.hidden=false;document.body.classList.add('modal-open');document.querySelector('#closeProductModal').focus();
  });
  for(const [close,keep] of [['productModal','inboundProductPickerModal'],['inboundProductPickerModal','existingStockModal'],['existingStockModal',null]]){
    await page.keyboard.press('Escape');assert.equal(await page.locator('#'+close).isVisible(),false);if(keep)assert.equal(await page.locator('#'+keep).isVisible(),true);
  }
  await page.evaluate(()=>{
    inboundDetailModal.hidden=false;inboundDetailContent.innerHTML='<button id="inboundEditDefectReasonButton" aria-expanded="true">불량 사유</button><div id="inboundEditDefectReasonPanel" class="multi-select-panel" role="listbox">불량 사유 선택</div>';
    document.body.classList.add('modal-open');document.querySelector('#inboundEditDefectReasonButton').focus();
  });
  await page.keyboard.press('Escape');assert.equal(await page.locator('#inboundEditDefectReasonPanel').isVisible(),false);assert.equal(await page.locator('#inboundDetailModal').isVisible(),true);
  assert.equal(await page.locator('#inboundEditDefectReasonButton').getAttribute('aria-expanded'),'false');await page.keyboard.press('Escape');
  await page.evaluate(()=>setActiveView('inbound'));
  for(const id of ['adminUserMenu','backupNotificationPanel','purchaseOrderActionMenu','rowActionMenu','inboundRowActionMenu','shippingRowActionMenu','inboundDefectReasonPanel']) {
    await page.evaluate(id=>{const node=document.getElementById(id);node.hidden=false;if(id==='inboundDefectReasonPanel')inboundDefectReasonButton.setAttribute('aria-expanded','true');},id);
    assert.equal(await page.locator('#'+id).isVisible(),true,id+' starts visible');
    await page.keyboard.press('Escape');assert.equal(await page.locator('#'+id).getAttribute('hidden'),'',id+' closes on Escape');
  }
  await page.evaluate(()=>{
    inboundQrModal.hidden=false;document.body.classList.add('modal-open');openProductImageGallery(['https://seungjin.test/assets/logo-generated.png','https://seungjin.test/assets/app-icon-192.png'],'테스트 제품');
  });
  await page.keyboard.press('ArrowRight');assert.equal(await page.evaluate(()=>state.activeProductImageIndex),1);
  await page.keyboard.press('Escape');assert.equal(await page.locator('#productImageGalleryModal').isVisible(),false);assert.equal(await page.locator('#inboundQrModal').isVisible(),true);await page.keyboard.press('Escape');
  await page.evaluate(()=>{
    shippingWaitingConfirmModal.hidden=false;document.body.classList.add('modal-open');window.nativeCancelled='';
    window.SeungjinCommonShipping.prepare('updateShippingStatus',{managementId:'ESC-TEST',productId:'COMMON',status:'출고완료',selectedBoxes:[1]},async()=>({product:{isCommonContainer:true,shippingProductNames:['제품 A'],productName:'공용용기'},boxes:[{boxId:'box1',number:1,quantity:100,status:'출고대기'}]})).catch(error=>window.nativeCancelled=error.message);
  });
  await page.locator('dialog[open]').waitFor({state:'visible'});await page.keyboard.press('Escape');await page.locator('dialog[open]').waitFor({state:'detached'});
  assert.match(await page.evaluate(()=>window.nativeCancelled),/취소/);assert.equal(await page.locator('#shippingWaitingConfirmModal').isVisible(),true);await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>document.body.classList.contains('modal-open')),false);
  await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded && !state.productsLoadPromise);
  console.log(JSON.stringify({popupEscape:true,modalCount:modalIds.length,allModals:true,menusAndReasons:true,topmostOnly:true,qrCleanup:true,bodyLock:true,nativeDialogParentPreserved:true,galleryArrows:true}));
}

async function verifyProductionPlanStorageQuota(page) {
  const filled = await page.evaluate(() => {
    const cacheKey = 'seungjinAdminCache:v3:dev:inbounds:quota-test';
    let value = '', chunk = 512 * 1024, blocked = false;
    while (chunk >= 1) {
      try { localStorage.setItem(cacheKey, value + 'x'.repeat(chunk)); value += 'x'.repeat(chunk); }
      catch(error) { if(error.name !== 'QuotaExceededError') throw error; blocked = true; chunk = Math.floor(chunk/2); }
    }
    state.productionPlanDate = '2026-09-19';
    Object.assign(state.productionPlanJobs[0], {machine:'4호기',cumulativeProduction:11000,cumulativeHours:11,loss:0,note:'입력 내용 보존'});
    return {blocked,cacheLength:value.length,key:getProductionPlanStorageKey()};
  });
  assert.equal(filled.blocked,true);
  await page.locator('#saveProductionPlanButton').click();
  assert.match(await page.locator('#productionPlanStatus').textContent(), /저장했습니다/);
  const saved = await page.evaluate(key => ({draft:JSON.parse(localStorage.getItem(key)),cache:localStorage.getItem('seungjinAdminCache:v3:dev:inbounds:quota-test')}), filled.key);
  assert.equal(saved.cache,null);
  assert.equal(saved.draft.jobs[0].cumulativeProduction,11000);
  assert.equal(saved.draft.jobs[0].cumulativeHours,11);
  assert.equal(saved.draft.jobs[0].note,'입력 내용 보존');
  await page.reload();
  await page.waitForFunction(() => state.purchaseOrdersLoaded && !state.productsLoadPromise);
  await page.evaluate(() => setProductionPlanDate('2026-09-19'));
  const loaded = await page.evaluate(() => state.productionPlanJobs[0]);
  assert.equal(loaded.cumulativeProduction,11000);assert.equal(loaded.cumulativeHours,11);assert.equal(loaded.note,'입력 내용 보존');
  console.log(JSON.stringify({quotaRecovery:true,cacheCharacters:filled.cacheLength}));
}

async function verifyInboundOpenOrders(page, fixture) {
  const product = {
    productId: 'NP-0001', productCode: 'NP-0001', productName: '오브제 파운데이션 외용기',
    clientName: '뉴파트너스', finalProcess: '2도', boxQuantity: '567 ea', trayQuantity: '80 ea'
  };
  const order = { productId: product.productId, clientName: product.clientName, productName: product.productName,
    totalOrderQuantity: 130000, startDate: '2026-11-06', endDate: '2026-11-30' };
  fixture.mockProducts = [product];
  fixture.mockOrders = [
    { ...order, purchaseOrderId: 'PO-46', orderRound: '46차 발주', accumulatedInboundQuantity: 78000, accumulatedShippingQuantity: 1643, inboundRate: 0.6 },
    { ...order, purchaseOrderId: 'PO-45', orderRound: '45차 발주', accumulatedInboundQuantity: 136500, accumulatedShippingQuantity: 128563, inboundRate: 1.05 },
    { ...order, purchaseOrderId: 'PO-44', orderRound: '44차 발주', accumulatedInboundQuantity: 130000, inboundRate: 1 }
  ];
  await page.goto(`${origin}/admin.html?fixture=inbound-open-orders#inbound`);
  await page.waitForFunction(() => state.purchaseOrdersLoaded && state.products.length === 1);
  await page.locator('#inboundProductName').click();
  await page.locator('#inboundProductPickerList .picker-product[data-product="NP-0001"]').click();
  const picker = page.locator('#inboundPurchaseOrder');
  assert.deepEqual(await picker.locator('option').evaluateAll(options => options.map(option => option.value)), ['', 'PO-46']);

  await picker.selectOption('PO-46');
  assert.equal(await page.locator('#inboundDueDate').inputValue(), '2026-11-30');
  assert.match(await page.locator('#calcOrderProgressText').textContent(), /46차 발주/);

  fixture.mockOrders[0] = { ...fixture.mockOrders[0], accumulatedInboundQuantity: 130000, inboundRate: 1 };
  await page.evaluate(() => loadPurchaseOrders());
  assert.equal(await picker.isDisabled(), true);
  assert.equal(await picker.inputValue(), '');
  assert.equal(await page.locator('#inboundDueDate').inputValue(), '');
  assert.doesNotMatch(await page.locator('#calcOrderProgressText').textContent(), /46차 발주/);

  await page.locator('[data-view-link="purchase-orders"]').click();
  await page.waitForFunction(() => !state.purchaseOrdersLoadPromise);
  assert.match(await page.locator('#purchaseOrderTableBody').textContent(), /45차 발주/);
}

async function verifyCompactOrders(page, fixture) {
  const shot = async name => {
    if (process.env.PO_QA_DIR) await page.screenshot({path:path.join(process.env.PO_QA_DIR, name+'.png')});
  };
  const clients = "다온 뷰티코 이노뷰티 클레어 라움 하늘바이오 네이처 에버뷰티 모아코스 엘라 지유 그린코스 더마랩 코스메카".split(" ");
  fixture.mockProducts = [
    "글로우 쿠션 용기","앰플 유리병 30ml","선크림 튜브 50ml","수분크림 용기 50g","클렌징 오일 펌프 200ml",
    "토너 용기 150ml","미스트 스프레이 100ml","세럼 드로퍼 캡","아이크림 용기 30g","핸드크림 튜브 75ml",
    "바디로션 펌프 300ml","스킨 크림 용기 50g","비타C 앰플 병 30ml","클렌징 워터 용기 400ml"
  ].map((productName,i) => ({productCode:'DA-00'+(21+i),productId:'DA-00'+(21+i),clientName:clients[i],productName}));
  fixture.mockOrders = Array.from({length:103}, (_, index) => {
    const i = index % 14;
    const total = [10000,24000,15000,36000,8000,12000,60600,5000,20000,18000,30000,12000,16000,22000][i];
    return {
      ...fixture.mockProducts[i], purchaseOrderId:'PO-0'+(101+index), orderRound:'09/'+String(i+1).padStart(2,'0')+' 발주',
      startDate:'2026-09-01',endDate:i===8||i===9?'':i?'2026-09-'+(19+i%12):'2026-09-08',
      deliveryType:i===9?'daily':'date',dailyMinimumQuantity:i===9?1000:null,totalOrderQuantity:total,
      accumulatedInboundQuantity:[8000,24000,0,18000,8000,12000,0,5200,10000,9000,0,6000,8000,11000][i],
      accumulatedShippingQuantity:index>=14?total:[5000,8000,0,6000,4000,0,0,3200,0,9000,0,2000,0,4000][i],
      isCommonContainerProduct:i===0||i===6,availableProductQuantity:i===6?16800:3600,status:'진행 중'
    };
  });
  // Exercise the image path with a local fixture, without contacting Drive.
  fixture.mockProducts.push({productId:'PO-PHOTO',productCode:'PO-PHOTO',productName:'사진 테스트',productImageUrl:origin+'/assets/app-icon-192.png'});
  fixture.mockOrders[20].productId='PO-PHOTO';
  await page.setViewportSize({width:1672,height:941});
  await page.goto(origin+'/admin.html?fixture=compact#purchase-orders');
  const rows = page.locator('#purchaseOrderTableBody tr');
  await rows.first().locator('.po-round').waitFor();
  assert.equal(await rows.count(),14);
  await page.locator('#poTabs [data-scope="전체"]').click();
  await page.locator('#poPages [data-page="2"]').first().click();
  assert.match(await rows.first().innerText(),/PO-0121/);
  await page.waitForFunction(() => document.querySelector('#purchaseOrderTableBody img.po-photo')?.naturalWidth > 0);
  await page.locator('#resetPurchaseOrderFiltersButton').click();
  await rows.nth(6).locator('.po-product').click();
  assert.match(await page.locator('.po-expanded').innerText(),/43,800개/);
  await shot('orders');
  const dialog = page.locator('.po-window:visible');
  const bounds = async () => Promise.all([dialog,dialog.locator('header .modal-close'),dialog.locator('footer button:last-child')].map(el=>el.boundingBox()));
  await page.locator('#newPurchaseOrderButton').click();
  await page.locator('#purchaseOrderProductSearchButton').click();
  await page.locator('#inboundProductPickerList .picker-product[data-product="DA-0021"]').click();
  await page.waitForFunction(() => document.activeElement === document.querySelector('#purchaseOrderRound'));
  await page.locator('#purchaseOrderRound').fill('12/17 발주');
  await page.locator('#purchaseOrderQuantity').fill('10000');
  await page.locator('[data-delivery="daily"]').click();
  await page.locator('#purchaseOrderDailyMinimumQuantity').fill('1000');
  const form = await bounds();
  assert.equal(form[0].width,662);
  assert.equal(form[0].height,505);
  await shot('register');
  await page.locator('#cancelPurchaseOrderModal').click();
  await rows.first().getByText('상세').click();
  assert.deepEqual(await bounds(),form);
  for (const [tab, expected] of [['입고 내역','IN-1'],['출고 내역','BOX-1'],['생산 현황','이 기기']]) {
    await page.locator('#poDetailTabs').getByText(tab).click();
    await page.locator('#poDetailBody').getByText(expected,{exact:false}).waitFor();
  }
  await page.locator('#poDetail [aria-haspopup="menu"]').click();
  await page.locator('#purchaseOrderActionMenu [data-purchase-order-menu-action="edit"]').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('#purchaseOrderActionMenu').waitFor({state:'hidden'});
  assert.equal(await dialog.isVisible(),true);
  await page.locator('#poCloseOrder').click();
  await page.locator('#poCloseOrder').click();
  assert.match(await page.locator('#poWarning').innerText(),/마감 사유/);
  await page.locator('#poReason').fill('거래처 요청으로 잔여 물량 취소');
  await shot('detail');
  await page.locator('#poCloseOrder').click();
  await page.locator('#poDetail').waitFor({state:'hidden'});
  await page.locator('#poTabs [data-scope="마감 완료"]').click();
  await rows.first().getByText('상세').click();
  await page.locator('#poDetailTabs').getByText('변경 이력').click();
  assert.match(await page.locator('#poDetailBody').innerText(),/잔여 물량 취소/);
  await page.locator('#poCloseOrder').click();
  await page.locator('#poCloseOrder').click();
  await page.locator('#poDetail').waitFor({state:'hidden'});
  assert.equal(fixture.mockOrders[0].changeHistory.at(-1).action,'마감 취소');
  await page.locator('#resetPurchaseOrderFiltersButton').click();
  for (const viewport of [{width:1366,height:768},{width:1100,height:510}]) {
    await page.setViewportSize(viewport);
    await page.locator('#newPurchaseOrderButton').click();
    const smallForm = await bounds();
    await page.locator('#cancelPurchaseOrderModal').click();
    await rows.first().getByText('상세').click();
    assert.deepEqual(await bounds(),smallForm);
    const [frame] = smallForm;
    assert.ok(frame.y>=0 && frame.y+frame.height<=viewport.height);
    await page.locator('#poCancel').click();
  }
  await page.setViewportSize({ width:1280,height:900 });
}


async function verifyPurchaseOrderDelivery(page, fixture) {
  await page.goto(origin + '/admin.html#purchase-orders');
  await page.reload();
  await page.waitForFunction(() => state.purchaseOrdersLoaded && !state.productsLoadPromise);
  await page.locator('#newPurchaseOrderButton').click();
  assert.equal(await page.locator('#purchaseOrderDeliveryType').inputValue(), 'unset');
  assert.equal(await page.locator('#purchaseOrderEndDateField').isVisible(), false);
  assert.equal(await page.locator('#purchaseOrderDailyMinimumField').isVisible(), false);
  await page.locator('#purchaseOrderProductSearchButton').click();
  await page.locator('#inboundProductPickerList .picker-product[data-product="NP-0001"]').click();
  // The picker deliberately focuses the order name on its next event turn.
  await page.waitForFunction(() => document.activeElement === document.querySelector('#purchaseOrderRound'));
  await page.locator('#purchaseOrderRound').fill('일 생산 테스트');
  await page.locator('#purchaseOrderQuantity').fill('100000');
  await page.locator('[data-delivery="daily"]').click();
  assert.equal(await page.locator('#purchaseOrderEndDateField').isVisible(), false);
  assert.equal(await page.locator('#purchaseOrderDailyMinimumField').isVisible(), true);
  await page.locator('#purchaseOrderDailyMinimumQuantity').fill('0');
  const prepared = await page.evaluate(() => getPurchaseOrderPayload());
  assert.equal(prepared.productId, 'NP-0001');
  assert.equal(prepared.totalOrderQuantity, 100000);
  assert.match(prepared.startDate, /^\d{4}-\d{2}-\d{2}$/);
  const writes = fixture.actions.filter(a => a === 'createPurchaseOrder').length;
  await page.evaluate(() => savePurchaseOrder());
  assert.match(await page.locator('#purchaseOrderFormMessage').textContent(), /1 이상의 정수/);
  assert.equal(fixture.actions.filter(a => a === 'createPurchaseOrder').length, writes);
  await page.locator('#purchaseOrderDailyMinimumQuantity').fill('10000');
  await page.locator('#savePurchaseOrderButton').click();
  await page.waitForFunction(() => document.querySelector('#purchaseOrderModal').hidden);
  const row = fixture.mockOrders.find(o => o.orderRound === '일 생산 테스트');
  assert.equal(row.deliveryType, 'daily');
  assert.equal(row.dailyMinimumQuantity, 10000);
  assert.equal(row.endDate, '');
  assert.equal(await page.locator('#purchaseOrderTableBody [title="일 최소 생산량 10,000개"]').count(), 1);
  await page.reload();
  await page.waitForFunction(() => state.purchaseOrdersLoaded && !state.productsLoadPromise);
  await page.evaluate(id => openPurchaseOrderModal(getPurchaseOrderById(id)), row.purchaseOrderId);
  assert.equal(await page.locator('#purchaseOrderDeliveryType').inputValue(), 'daily');
  assert.equal(await page.locator('#purchaseOrderDailyMinimumQuantity').inputValue(), '10,000');
  await page.locator('#purchaseOrderDailyMinimumQuantity').fill('12000');
  await page.locator('#savePurchaseOrderButton').click();
  await page.waitForFunction(() => document.querySelector('#purchaseOrderModal').hidden);
  assert.equal(fixture.mockOrders.find(o => o.purchaseOrderId === row.purchaseOrderId).dailyMinimumQuantity, 12000);
  await page.evaluate(id => openPurchaseOrderModal(getPurchaseOrderById(id)), row.purchaseOrderId);
  await page.screenshot({path:'/private/tmp/seungjin-daily-delivery-form.png',fullPage:true});
  await page.evaluate(() => closePurchaseOrderModal());
  await page.goto(origin + '/admin.html#production-plan');
  await page.waitForFunction(() => state.purchaseOrdersLoaded && state.products.length && !state.productsLoadPromise);
  await page.evaluate(id => {
    const job = state.productionPlanJobs[0];
    if (!changeProductionPlanOrder(job, id)) throw new Error('발주 선택 실패');
    renderProductionPlan();
    state.productionPlanJobs.forEach(row => { row.cumulativeProduction = 20000; row.cumulativeHours = 5; row.loss = 0; });
    renderProductionPlan();
  }, row.purchaseOrderId);
  assert.equal(await page.locator('#productionPlanDetailPanel, #productionPlanBoardPanel, #generateProductionPlanButton').count(), 0);
  const scheduled = await page.evaluate(() => ({target:state.productionPlanJobs[0].targetQuantity,missing:state.productionPlanJobs[0].planMissing}));
  assert.equal(scheduled.missing, false);
  assert.equal(scheduled.target, 16000);
  await page.goto(origin + '/admin.html#purchase-orders');
  await page.waitForFunction(() => state.purchaseOrdersLoaded);
  await page.evaluate(id => openPurchaseOrderModal(getPurchaseOrderById(id)), row.purchaseOrderId);
  await page.locator('[data-delivery="date"]').click();
  assert.equal(await page.locator('#purchaseOrderDailyMinimumField').isVisible(), false);
  assert.equal(await page.locator('#purchaseOrderDailyMinimumQuantity').isDisabled(), true);
  await page.evaluate(() => purchaseOrderEndDateControl.setValue('2026-10-30'));
  await page.locator('#savePurchaseOrderButton').click();
  await page.waitForFunction(() => document.querySelector('#purchaseOrderModal').hidden);
  const dated = fixture.mockOrders.find(o => o.purchaseOrderId === row.purchaseOrderId);
  assert.equal(dated.deliveryType, 'date');
  assert.equal(dated.dailyMinimumQuantity, null);
  assert.equal(dated.endDate, '2026-10-30');
  assert.equal(await page.locator('#purchaseOrderTableBody [title="2026-10-30"]').count() > 0, true);
}

async function assertAdditionalProductionLabelFits(menu) {
  const label = menu.getByRole('menuitem', { name: '추가 생산 박스 등록' }).locator('span');
  const layout = await label.evaluate(span => {
    const text = document.createRange();
    text.selectNodeContents(span);
    const [firstLine, ...otherLines] = text.getClientRects();
    const bounds = span.closest('[role="menu"]').getBoundingClientRect();
    const button = span.closest('button').getBoundingClientRect();
    return {
      lines: firstLine ? 1 + otherLines.length : 0,
      labelFits: firstLine?.right <= button.right,
      menuFits: bounds.left >= 0 && bounds.right <= window.innerWidth
    };
  });
  assert.deepEqual(layout, { lines: 1, labelFits: true, menuFits: true });
}

async function verifyInventoryTableFit(page) {
  await page.goto(origin+'/admin.html#inventory');
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>state.inventoryLoaded && !state.inventoryLoadPromise);
  await page.evaluate(()=>{
    const products=['메디큐브 이지에프 엔에이디 퍼밍멀티밤 10g','(A0008)Nude by Nature MICRO BROW DETAILER 용기 #BrownBlack','SPNR414-PREQUER SKIN JUMBO SILICON SCAR STICK 충진료 보호관','에인케어 블루클레이 블랙헤드 멀티밤 17g 오버캡'];
    const rows=Array.from({length:10},(_,index)=>({managementId:`IN-261013-KR-0024-${String(index+1).padStart(3,'0')}`,productId:'KR-0024',
      inboundDate:'2026-10-13',clientName:index%2?'(주)창엄시스템':'(주)케이알',productName:products[index%products.length],batch:index%2?'2도 - 2공장':'-',purchaseOrderRound:'09/14 발주',
      finalProcess:'1도',currentBoxCount:'17 box',currentTotalQuantity:'111,016 ea',storage:'현장',processStatus:index%2?'일부 출고':'보관',stockStatus:'보관',dueLabel:index%2?'일 7,000개 이상':'2026-10-30',
      shippedShippingBoxes:index%2?Array.from({length:21},()=>({})):[]}));
    state.inventoryRows=rows;state.filteredInventoryRows=rows;state.inventoryPage=1;state.inventoryPageSize=10;renderInventoryTable();
  });
  for(const width of [2560,2048,1920,1440,1280,1024,960]) {
    await page.setViewportSize({width,height:1000});
    const bounds=await page.locator('.inventory-table').evaluate(table=>{
      const wrap=table.closest('.table-scroll'),r=table.getBoundingClientRect(),last=table.querySelector('tbody tr td:last-child').getBoundingClientRect();
      return {width:wrap.clientWidth,scroll:wrap.scrollWidth,tableWidth:r.width,lastRight:last.right,wrapRight:wrap.getBoundingClientRect().right,
        clipped:[...table.querySelectorAll('th,td,button,.inventory-badge,.table-product-name,.table-product-name-text')].filter(el=>el.scrollWidth>el.clientWidth+2).map(el=>({tag:el.tagName,text:el.textContent.trim(),width:el.clientWidth,scroll:el.scrollWidth}))};
    });
    assert.ok(bounds.scroll<=bounds.width+1,JSON.stringify({viewport:width,...bounds}));
    assert.ok(bounds.lastRight<=bounds.wrapRight+1);assert.deepEqual(bounds.clipped,[],JSON.stringify({viewport:width,...bounds}));
    assert.equal(await page.locator('#inventoryTableBody tr:first-child td').count(),14);
    const firstRow = page.locator('#inventoryTableBody tr').first();
    assert.equal(await firstRow.locator('td:last-child button').count(), 1);
    const menuButton = await firstRow.locator('td:last-child button').evaluate(button => ({
      height: button.getBoundingClientRect().height,
      rem: parseFloat(getComputedStyle(document.documentElement).fontSize)
    }));
    assert.ok(menuButton.height <= 2.1 * menuButton.rem + 1, JSON.stringify({ width, ...menuButton }));
    await page.locator('.inventory-list-panel').screenshot({path:`/private/tmp/seungjin-inventory-fit-${width}.png`});
  }
  await page.setViewportSize({width:1280,height:900});
  await page.locator('.inventory-column-sort-button').filter({hasText:'제품명'}).click();
  assert.equal(await page.locator('.inventory-table th[aria-sort]').count(),1);
  const rowActions = page.locator('#inventoryTableBody [data-inbound-record]');
  assert.equal(await rowActions.count(), 10);
  const trigger = rowActions.first();
  const menu = page.getByRole('menu', { name: '재고 관리' });
  await trigger.click();
  assert.deepEqual(await menu.getByRole('menuitem').allTextContents().then(labels => labels.map(label => label.trim())), [
    '상세보기', '추가 생산 박스 등록', '삭제'
  ]);
  await assertAdditionalProductionLabelFits(menu);
  await page.keyboard.press('Escape');
  assert.equal(await menu.isVisible(), false);
  assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
  assert.ok(await trigger.evaluate(button => document.activeElement === button));
  console.log(JSON.stringify({inventoryTableFit:true,columns:14,noHorizontalScroll:true,noClippedTextOrButtons:true,sortPreserved:true,widths:[2560,2048,1920,1440,1280,1024,960]}));
}

async function verifyPartialUpload(page, fixture) {
  // Actual FileReader, image preparation, requestApi and product upload helper.
  const firstError = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 10;
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    state.editingProductCode = 'TEST';
    state.productImageUrls = [];
    state.productImagePendingFiles = [1, 2, 3].map(index => {
      const file = new File([blob], `${index}.png`, { type: 'image/png' });
      return { file, previewUrl: URL.createObjectURL(file) };
    });
    try {
      await resolveProductImageUrls({ '업체명': 'Fixture', '제품명': '테스트' });
      return '';
    } catch (error) {
      return error.message;
    }
  });
  assert.equal(firstError, '사진 업로드 실패');
  assert.deepEqual(fixture.uploads.slice().sort(), ['1.png', '2.png', '3.png']);
  fixture.failPhoto = false;
  const urls = await page.evaluate(() => resolveProductImageUrls({ '업체명': 'Fixture', '제품명': '테스트' }));
  assert.equal(urls.length, 3);
  assert.deepEqual(fixture.uploads, ['1.png', '2.png', '3.png', '2.png']);
  assert.equal(fixture.photoRequests,2);
}

async function verifyMonthlyConfirmation(page, fixture) {
  const record = { managementId: 'MONTHLY-UI', productId: 'P1', productName: '월간 확인 테스트', clientName: 'Fixture', storage: 'A', inboundDate: '2026-10-01' };
  fixture.inventory = { products: [], orders: [], inbounds: [], records: [record], boxes: [
    { ...record, boxId: 'B1', number: 1, quantity: 100, status: '보관', lastInventoryCheckedAt: '2026-10-01 14:20:30' },
    { ...record, boxId: 'B2', number: 2, quantity: 100, status: '출고대기' },
    { ...record, boxId: 'B3', number: 3, quantity: 100, status: '출고완료' }
  ] };
  fixture.now = new Date('2026-10-29T14:59:29Z');
  fixture.version = 12;
  fixture.inventoryReads = 0;
  fixture.confirmations = [];
  await page.clock.setSystemTime(fixture.now);
  await page.goto(`${origin}/admin.html#inventory`);
  await page.waitForFunction(() => state.inventoryRows.some(row => row.managementId === 'MONTHLY-UI'));
  assert.equal((await page.locator('#inventoryPhysicalMissing').textContent()).trim(), '0');
  await page.evaluate(() => setActiveView('shipping'));
  assert.equal(await page.locator('#shippingView').isVisible(), true);
  assert.ok((await page.locator('#shippingView tbody').textContent()).includes('MONTHLY-UI'));
  await page.evaluate(() => setActiveView('inventory'));
  await page.waitForFunction(() => !state.inventoryLoadPromise);
  const menuTrigger = page.locator('#inventoryTableBody [data-inbound-record="MONTHLY-UI"]');
  await menuTrigger.scrollIntoViewIfNeeded();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await menuTrigger.click();
  await page.getByRole('menuitem', { name: '상세보기' }).click();
  assert.equal(await page.locator('.inventory-audit-box-card.confirmed').count(), 1);
  assert.equal(await page.locator('.inventory-audit-box-card.unconfirmed').count(), 0);
  fixture.now = new Date('2026-10-29T15:00:31Z');
  const reads = fixture.inventoryReads;
  await page.clock.runFor(62000);
  assert.equal((await page.locator('#inventoryPhysicalMissing').textContent()).trim(), '1');
  assert.equal(await page.locator('.inventory-audit-box-card.unconfirmed').count(), 1);
  assert.equal(await page.locator('.inventory-audit-box-card.confirmed').count(), 0);
  assert.equal(fixture.inventoryReads, reads); // Expiry works without a data version change or full read.
  await page.locator('[data-inventory-audit-confirm-all]').click();
  await page.waitForFunction(() => !state.isSavingInventoryConfirmation && document.querySelectorAll('.inventory-audit-box-card.confirmed').length === 1);
  assert.equal((await page.locator('#inventoryPhysicalMissing').textContent()).trim(), '0');
  await page.evaluate(() => setActiveView('shipping'));
  assert.equal(await page.locator('#shippingView').isVisible(), true);
  assert.ok((await page.locator('#shippingView tbody').textContent()).includes('MONTHLY-UI'));
  await page.evaluate(() => setActiveView('inventory'));
  assert.deepEqual(fixture.confirmations[0].confirmedBoxes[0].selectedBoxes, [1]);
  assert.deepEqual(fixture.inventory.boxes.map(box => [box.status, box.quantity]), [['보관', 100], ['출고대기', 100], ['출고완료', 100]]);
}

async function measureBatch(page) {
  return page.evaluate(async () => {
    const items = Array.from({ length: 10 }, (_, index) => index);
    const work = () => new Promise(resolve => setTimeout(resolve, 20));
    let started = performance.now();
    for (const item of items) await work(item);
    const serialMs = Math.round(performance.now() - started);
    started = performance.now();
    await SeungjinAttachments.uploadBatch(items, work);
    return { serialMs, batchMs: Math.round(performance.now() - started) };
  });
}

async function verifyAdditionalProduction(page,fixture) {
  const inbound={managementId:'IN-ADDITIONAL',productId:'P-ADD',productName:'추가 생산 시험',clientName:'시험',storage:'A-1',boxQuantity:'100 ea',inboundBoxCount:'10 box',inboundTotalQuantity:'1000 ea',inboundDate:'2026-09-18',inboundTime:'10:00',inboundType:'정상입고',process:'1도'};
  fixture.additional={products:[],orders:[],inbounds:[inbound],records:[inbound,{...inbound,managementId:'RAW',storage:'H-1',stockStatus:'사출재고'}],
    boxes:[...Array.from({length:10},(_,i)=>({boxId:`IN-ADDITIONAL-B${String(i+1).padStart(3,'0')}`,managementId:inbound.managementId,productId:inbound.productId,number:i+1,quantity:100,status:'보관',storage:'A-1'})),
      {boxId:'RAW-B001',managementId:'RAW',productId:inbound.productId,number:1,quantity:150,status:'사출재고',storage:'H-1'}]};
  fixture.loseAdditionalResponse=true;
  await page.goto(`${origin}/admin.html?fixture=additional-production#inventory`);
  const trigger = page.locator('#inventoryTableBody [data-inbound-record="IN-ADDITIONAL"]');
  const menu = page.getByRole('menu', { name: '재고 관리' });
  const open = async () => {
    await trigger.click();
    await menu.getByRole('menuitem', { name: '추가 생산 박스 등록' }).click();
  };
  await trigger.scrollIntoViewIfNeeded();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await trigger.click();
  const deleteDialog = page.waitForEvent('dialog').then(async dialog => {
    const message = dialog.message();
    await dialog.dismiss();
    return message;
  });
  await menu.getByRole('menuitem', { name: '삭제' }).click();
  assert.match(await deleteDialog, /IN-ADDITIONAL/);
  await page.keyboard.press('Escape');
  await open();
  const modal=page.locator('#additionalProductionModal');
  await modal.locator('[name=boxCount]').waitFor();
  assert.equal(await modal.locator('input').count(), 2);
  assert.equal(await modal.locator('[name=boxCount]').inputValue(), '1');
  assert.equal(await modal.locator('[type=submit]').isEnabled(), true);
  await page.keyboard.press('Escape');assert.equal(await modal.isVisible(),false);
  await open();
  await modal.locator('[name=boxCount]').fill('2');
  assert.equal(await modal.locator('[data-boxes] input').count(), 2);
  await modal.locator('[data-boxes] input').nth(0).fill('80');
  await modal.locator('[data-boxes] input').nth(1).fill('120');
  assert.match(await modal.locator('[data-summary]').textContent(), /2박스.*200 ea/);
  assert.equal((fixture.actions || []).filter(action => action === 'getAdditionalProductionSources').length, 0);
  await modal.locator('[type=submit]').click();
  await page.waitForFunction(()=>document.querySelector('#additionalProductionModal [data-message]').textContent.includes('응답 유실'));
  await modal.locator('[type=submit]').click();
  await page.waitForFunction(()=>document.querySelector('#additionalProductionModal').hidden);
  await page.waitForFunction(()=>document.querySelectorAll('#inboundQrSheet .box-qr-label-reference').length===2);
  assert.equal(fixture.additionalCalls,2);assert.equal(fixture.additional.boxes.length,13);
  assert.equal(fixture.additional.boxes.find(b=>b.boxId==='RAW-B001').quantity,150);
  assert.deepEqual(await page.locator('#inboundQrSheet .box-qr-reference-quantity-number').allTextContents(), ['80', '120']);
  assert.match((await page.locator('#inboundQrSheet .box-qr-reference-box-count').allTextContents()).join(' '),/추가 1 Box.*추가 2 Box/);
  if (process.env.QRCODE_GENERATOR_FILE) {
    await page.waitForFunction(() => !document.querySelector('#printInboundQrButton').disabled);
    assert.equal(await page.locator('#inboundQrSheet img[data-qr-value]').evaluateAll(images => images.every(image => image.complete && image.naturalWidth > 0)), true);
  }
  if (process.env.ADDITIONAL_PRODUCTION_OUTPUT) {
    fs.mkdirSync(process.env.ADDITIONAL_PRODUCTION_OUTPUT, { recursive: true });
    await page.screenshot({ path: path.join(process.env.ADDITIONAL_PRODUCTION_OUTPUT, 'new-box-qr.png') });
  }
  await page.keyboard.press('Escape');await open();
  for(const width of [1280,390]){
    await page.setViewportSize({width,height:900});
    const fits=await modal.evaluate(el=>el.querySelector('section').scrollWidth<=el.querySelector('section').clientWidth+1);
    assert.ok(fits,`additional production dialog fits ${width}px`);
    assert.ok((await modal.locator('[data-boxes] input').first().boundingBox()).width>=120,'box quantity remains readable');
    if(process.env.ADDITIONAL_PRODUCTION_OUTPUT){fs.mkdirSync(process.env.ADDITIONAL_PRODUCTION_OUTPUT,{recursive:true});await page.screenshot({path:path.join(process.env.ADDITIONAL_PRODUCTION_OUTPUT,`dialog-${width}.png`)});}
  }
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`${origin}/admin.html?fixture=inbound-menu#inbound`);
  const inboundTrigger = page.locator('#inboundTableBody [data-inbound-record="IN-ADDITIONAL"]');
  await inboundTrigger.scrollIntoViewIfNeeded();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await inboundTrigger.click();
  const inboundMenu = page.getByRole('menu', { name: '입고 관리' });
  assert.equal(await inboundMenu.getByRole('menuitem', { name: '수정' }).isVisible(), true);
  await assertAdditionalProductionLabelFits(inboundMenu);
  await page.keyboard.press('Escape');
}

async function verifyDiscardReasons(page, fixture) {
  const product = { productId: 'P-DISCARD', productCode: 'P-DISCARD', productName: '폐기 사유 시험',
    clientName: '시험', trayQuantity: '20 ea', boxQuantity: '100 ea', finalProcess: '1도' };
  const makeState = () => ({
    products: [product], orders: [], inbounds: [],
    records: [{ managementId: 'IN-DISCARD', productId: product.productId, productName: product.productName,
      clientName: product.clientName, storage: 'A-1', inboundDate: '2026-09-18', finalProcess: '1도' }],
    boxes: [1, 2].map(number => ({ boxId: `IN-DISCARD-B00${number}`, managementId: 'IN-DISCARD',
      productId: product.productId, number, quantity: 100, status: '보관', rawStatus: '보관', storage: 'A-1' }))
  });
  fixture.mockProducts = [product];
  for (const [index, reason] of ['박스병합', '인쇄중 불량', '기타'].entries()) {
    fixture.discards = makeState();
    fixture.discardCalls = [];
    await page.goto(`${origin}/admin.html?fixture=discard-${index}#shipping`);
    await page.waitForFunction(() => state.inventoryLoaded && !state.inventoryLoadPromise);
    await page.locator('[data-shipping-action="inspect"]').first().click();
    const modal = page.locator('#shippingInspectionModal');
    const control = page.locator('#shippingDiscardReasonFields');
    assert.equal(await control.isVisible(), false);
    await modal.locator('input[name="shippingInspectionBox"][value="2"]').uncheck();
    await page.locator('#shippingInspectionDiscardStatus').check();
    await modal.locator('[type=submit]').click();
    assert.equal(fixture.discardCalls.length, 0, '사유를 고르기 전에는 저장하지 않는다');
    await control.locator('select').selectOption(reason);
    if (reason === '기타') await control.locator('textarea').fill('포장재 손상');
    await page.locator('#shippingInspectionNote').fill('관리자 확인');
    if (process.env.DISCARD_REASON_OUTPUT) {
      fs.mkdirSync(process.env.DISCARD_REASON_OUTPUT, { recursive: true });
      await control.scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(process.env.DISCARD_REASON_OUTPUT, `pc-${index}.png`) });
    }
    await modal.locator('[type=submit]').click();
    await page.waitForFunction(() => document.querySelector('#shippingInspectionModal').hidden);
    assert.equal(fixture.discardCalls.length, 1);
    const saved = fixture.discards.boxes[0];
    const label = reason === '기타' ? '기타 (포장재 손상)' : reason;
    assert.equal(saved.note, `폐기 사유: ${label}\n관리자 확인`);
    assert.equal(saved.status, '폐기');
    assert.equal(saved.beforeDiscardQuantity, 100);
    assert.equal(fixture.discards.boxes[1].quantity, 100);
    await page.waitForFunction(() => !state.inventoryLoadPromise && state.inventoryRows[0]?.allShippingBoxes.some(box => box.status === '폐기'));
    await page.evaluate(() => openShippingInventoryDetail(shippingTableBody.querySelector('tr[data-management-id]')));
    assert.match(await page.locator('.discarded-box-reasons').textContent(), new RegExp(reason));
    await page.keyboard.press('Escape');
    await page.locator('[data-shipping-action="inspect"]').first().click();
    assert.equal(await control.isVisible(), false, '재검수 시 이전 사유를 초기화한다');
    await page.keyboard.press('Escape');
  }

  fixture.discards = makeState();
  fixture.discardCalls = [];
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/mobile/index.html?fixture=discard`);
  await page.evaluate(() => sessionStorage.setItem('seungjinMobileSession', JSON.stringify({
    name: 'Fixture', role: 'admin', supabaseSessionToken: 'fixture', supabaseSessionExpiresAt: '2099-01-01'
  })));
  await page.reload();
  await page.waitForFunction(() => state.user);
  await page.locator('[data-mobile-route="inventoryMove"]:visible').first().click();
  await page.waitForFunction(() => state.dashboard.length > 0 && !state.dashboardLoadPromise);
  await page.evaluate(() => {
    const row = state.dashboard.find(row => row.managementId === 'IN-DISCARD');
    state.scannedMoveRows = [{ ...row, scannedBox: row.allShippingBoxes.find(box => box.number === 1) }];
    openScannedInventoryMoveConfirmModal('discard');
  });
  const mobileControl = page.locator('#mobileDiscardReasonFields');
  await page.locator('#acceptConfirmButton').click();
  assert.equal(fixture.discardCalls.length, 0);
  await mobileControl.locator('select').selectOption('인쇄중 불량');
  if (process.env.DISCARD_REASON_OUTPUT) {
    await page.screenshot({ path: path.join(process.env.DISCARD_REASON_OUTPUT, 'mobile.png') });
  }
  await page.locator('#acceptConfirmButton').click();
  await page.waitForFunction(() => !state.isCompletingShipping);
  assert.equal(fixture.discardCalls.length, 1);
  assert.equal(fixture.discards.boxes[0].note, '폐기 사유: 인쇄중 불량\n모바일 QR 재고 수정에서 박스 폐기');
  assert.equal(fixture.discards.boxes[1].status, '보관');
  console.log(JSON.stringify({ discardReasons: 3, otherText: true, pcAndMobile: true, persisted: true }));
}

async function verifyInventoryDiscard(page, fixture) {
  const product = { productId: 'P-STOCK', productCode: 'P-STOCK', productName: '재고 폐기 시험', clientName: '시험' };
  fixture.mockProducts = [product];
  fixture.discardCalls = [];
  fixture.discards = {
    products: [product], orders: [], inbounds: [],
    records: ['P-STOCK', 'P-OTHER'].map(productId => ({ managementId: 'IN-STOCK', productId,
      productName: productId === 'P-STOCK' ? product.productName : '다른 제품', storage: 'A-1', inboundDate: '2026-09-18' })),
    boxes: ['보관', '보류', '출고대기', '출고완료', '폐기'].map((status, index) => ({
      boxId: `STOCK-${index + 1}`, managementId: 'IN-STOCK', productId: 'P-STOCK', number: index + 1,
      quantity: status === '폐기' ? 0 : 100, status, rawStatus: status, storage: 'A-1'
    })).concat({ boxId: 'OTHER-1', managementId: 'IN-STOCK', productId: 'P-OTHER', number: 1, quantity: 200,
      status: '보관', rawStatus: '보관', storage: 'B-1' })
  };
  await page.goto(`${origin}/admin.html?fixture=inventory-discard#inventory`);
  await page.waitForFunction(() => state.inventoryLoaded && !state.inventoryLoadPromise);
  const menuButton = () => page.locator('#inventoryTableBody [data-inbound-record="IN-STOCK"][data-inbound-product="P-STOCK"]');
  const openMenu = async () => {
    await menuButton().scrollIntoViewIfNeeded();
    await page.waitForTimeout(100); // Let the page's scroll-dismiss handler finish before opening the menu.
    await menuButton().click();
  };
  await openMenu();
  await page.locator('[data-inbound-menu-action="discard"]').click();
  const modal = page.locator('#inventoryDiscardModal');
  await modal.waitFor({ state: 'visible' });
  assert.equal(await modal.locator('[data-boxes] input').count(), 3, '출고완료·폐기 박스는 제외');
  assert.equal(await modal.locator('[data-boxes] input:checked').count(), 0, '폐기 대상을 기본 선택하지 않는다');
  assert.equal(await modal.locator('[type="submit"]').isDisabled(), true);
  await modal.locator('[data-select-all]').check();
  assert.equal(await modal.locator('[data-boxes] input:checked').count(), 3);
  await modal.locator('[data-select-all]').uncheck();
  await modal.getByRole('checkbox', { name: '1번 박스 폐기 선택', exact: true }).check();
  await modal.locator('[type="submit"]').click();
  assert.equal(fixture.discardCalls.length, 0, '사유 없이는 폐기하지 않는다');
  await modal.locator('[data-discard-reason]').selectOption('박스병합');
  if (process.env.INVENTORY_DISCARD_OUTPUT) {
    fs.mkdirSync(process.env.INVENTORY_DISCARD_OUTPUT, { recursive: true });
    await page.screenshot({ path: path.join(process.env.INVENTORY_DISCARD_OUTPUT, 'inventory.png') });
  }
  fixture.failInventoryDiscard = true;
  await modal.locator('[type="submit"]').click();
  await modal.locator('[data-message]').filter({ hasText: '시험: 폐기 저장 실패' }).waitFor();
  assert.equal(fixture.discards.boxes[0].status, '보관');
  assert.equal(await modal.locator('[data-boxes] input:checked').count(), 1, '실패 후 선택 유지');
  assert.equal(await modal.locator('[data-discard-reason]').inputValue(), '박스병합');
  // Another administrator changes the quantity after this list was opened.
  fixture.discards.boxes[0].quantity = 80;
  await modal.locator('[type="submit"]').click();
  await modal.waitFor({ state: 'hidden' });
  assert.equal(fixture.discardCalls.length, 2);
  assert.equal(fixture.discards.boxes[0].status, '폐기');
  assert.equal(fixture.discards.boxes[0].beforeDiscardQuantity, 80, '서버의 최신 수량을 보존');
  assert.equal(fixture.discards.boxes[0].note, '폐기 사유: 박스병합\n재고관리에서 박스 폐기');
  assert.equal(fixture.discards.boxes[5].quantity, 200, '관리ID·박스번호가 같아도 다른 제품 보존');
  assert.equal(fixture.discards.boxes[1].quantity, 100);
  await page.waitForFunction(() => !state.inventoryLoadPromise
    && state.inventoryRows.find(item => item.productId === 'P-STOCK')?.allShippingBoxes.find(box => box.number === 1)?.status === '폐기');
  await openMenu();
  await page.locator('[data-inbound-menu-action="view"]').click();
  await page.locator('#inventoryDiscardFromDetailButton').click();
  assert.equal(await modal.locator('[data-boxes] input').count(), 2);
  await page.keyboard.press('Escape');
  assert.equal(await modal.isVisible(), false);
  assert.equal(await page.locator('#inboundDetailModal').isVisible(), true, 'Esc 시 재고 상세는 유지');
  await page.locator('#inventoryDiscardFromDetailButton').click();
  await modal.locator('[data-select-all]').check();
  await modal.locator('[data-discard-reason]').selectOption('기타');
  await modal.locator('[data-discard-other]').fill('보관 중 손상');
  await modal.locator('[type="submit"]').click();
  await modal.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => !state.inventoryLoadPromise
    && state.inventoryRows.find(item => item.productId === 'P-STOCK')?.allShippingBoxes.filter(box => box.status === '폐기').length === 4);
  assert.equal(fixture.discards.boxes[3].status, '출고완료');
  assert.equal(fixture.discards.boxes[1].note, '폐기 사유: 기타 (보관 중 손상)\n재고관리에서 박스 폐기');
  assert.equal(fixture.discardCalls.length, 3);
  // Inventory's action is not exposed in the inbound management menu.
  await page.evaluate(() => {
    state.todayInbounds = [{ managementId: 'IN-STOCK', productId: 'P-STOCK', productName: '재고 폐기 시험', inboundDate: getLocalDateInputValue() }];
    renderTodayInbounds();
    setActiveView('inbound');
  });
  await page.locator('#inboundTableBody [data-inbound-record]').first().click();
  assert.equal(await page.locator('[data-inbound-menu-action="discard"]').isVisible(), false);
  console.log(JSON.stringify({ inventoryDiscard: true, selectedOnly: true, preservedOtherProduct: true, serverQuantity: true, errorRetry: true, detailAndMenu: true }));
}

async function verifyDiscardedInventoryView(page, fixture) {
  const product = { productId: 'P-HISTORY', productCode: 'P-HISTORY', productName: '폐기 조회 시험', clientName: '시험' };
  fixture.mockProducts = [product];
  fixture.discardCalls = [];
  fixture.discards = { products: [product], orders: [], inbounds: [],
    records: ['ALL', 'MIXED'].map(key => ({managementId: `IN-HISTORY-${key}`, productId: product.productId,
      productName: product.productName, clientName: product.clientName, inboundDate: '2026-09-18', stockStatus: '보관', storage: 'A-1'})),
    boxes: [
      {boxId:'D-ALL',managementId:'IN-HISTORY-ALL',productId:product.productId,number:1,status:'폐기',quantity:0,beforeDiscardQuantity:100,note:'폐기 사유: 박스병합',inspectionDate:'2026-09-18',inspectionTime:'14:00',inspector:'담당자',storage:'A-1'},
      {boxId:'D-MIXED',managementId:'IN-HISTORY-MIXED',productId:product.productId,number:2,status:'폐기',quantity:0,beforeDiscardQuantity:40,note:'폐기 사유: 기타 (파손)',storage:'A-1'},
      {boxId:'A-MIXED',managementId:'IN-HISTORY-MIXED',productId:product.productId,number:1,status:'보관',quantity:80,storage:'A-1'}
    ]
  };
  await page.goto(`${origin}/admin.html?fixture=discard-history#inventory`);
  await page.waitForFunction(() => state.inventoryLoaded && !state.inventoryLoadPromise);
  assert.equal(await page.locator('#inventoryTableBody [data-inbound-record="IN-HISTORY-ALL"]').count(), 0);
  const totals = await page.locator('#inventoryListTotals').textContent();
  assert.match(totals, /80 ea/);
  await page.locator('#toggleInventoryDiscardedButton').scrollIntoViewIfNeeded();
  await page.waitForTimeout(100);
  await page.locator('#toggleInventoryDiscardedButton').click();
  assert.equal(await page.locator('#toggleInventoryDiscardedButton').getAttribute('aria-pressed'), 'true');
  const full = page.locator('#inventoryTableBody [data-inbound-record="IN-HISTORY-ALL"]');
  assert.equal(await full.count(), 1);
  assert.match(await page.locator('#inventoryListTotals').textContent(), /80 ea/);
  assert.match(await full.locator('xpath=ancestor::tr').textContent(), /폐기 1box/);
  await page.locator('#inventorySearch').fill('IN-HISTORY-ALL');
  assert.equal(await page.locator('#inventoryTableBody [data-inbound-record]').count(), 1);
  if (process.env.DISCARD_HISTORY_OUTPUT) {
    fs.mkdirSync(process.env.DISCARD_HISTORY_OUTPUT, {recursive:true});
    await page.screenshot({path:path.join(process.env.DISCARD_HISTORY_OUTPUT,'list.png')});
  }
  await full.scrollIntoViewIfNeeded();
  await page.waitForTimeout(100);
  await full.click();
  await page.locator('[data-inbound-menu-action="view"]').click();
  const history = page.locator('[data-inventory-discard-history]');
  assert.match(await history.textContent(), /1번 박스 · 폐기 전 100 ea/);
  assert.match(await history.textContent(), /박스병합/);
  assert.match(await history.textContent(), /2026-09-18 · 14:00 · 담당자/);
  assert.equal(await page.locator('#inventoryDiscardFromDetailButton').isVisible(), false);
  if (process.env.DISCARD_HISTORY_OUTPUT) {
    await history.scrollIntoViewIfNeeded();
    await page.screenshot({path:path.join(process.env.DISCARD_HISTORY_OUTPUT,'detail.png')});
  }
  await page.keyboard.press('Escape');
  await page.locator('#inventorySearch').fill('');
  await page.locator('#toggleInventoryDiscardedButton').click();
  assert.equal(await full.count(), 0);
  await page.locator('#inventoryStockFilter').selectOption('폐기');
  assert.equal(await full.count(), 1, '재고 상태에서 폐기를 직접 선택해도 조회');
  assert.equal(await page.locator('#inventoryTableBody [data-inbound-record="IN-HISTORY-MIXED"]').count(), 1, '일부 박스만 폐기된 입고 건도 조회');
  await page.locator('#inventoryStockFilter').selectOption('');
  console.log(JSON.stringify({discardedInventoryView:true,fullyDiscarded:true,history:true,unchangedInventoryTotals:true,searchAndStatusFilter:true}));
}

async function verifyCancelDiscardedBoxes(page, fixture) {
  const product = {productId:'P-CANCEL',productCode:'P-CANCEL',productName:'폐기 취소 시험'};
  fixture.mockProducts=[product];fixture.discardCalls=[];
  fixture.discards={products:[product],orders:[],inbounds:[],
    records:[{managementId:'IN-CANCEL',productId:product.productId,productName:product.productName,stockStatus:'보관',storage:'A-1',inboundDate:'2026-09-18'}],
    boxes:[
      {managementId:'IN-CANCEL',productId:product.productId,boxId:'CANCEL-1',number:1,status:'폐기',rawStatus:'폐기',quantity:0,beforeDiscardQuantity:75,note:'폐기 사유: 박스병합',storage:'A-1'},
      {managementId:'IN-CANCEL',productId:product.productId,boxId:'CANCEL-2',number:2,status:'보관',rawStatus:'보관',quantity:50,storage:'A-1'},
      {managementId:'IN-CANCEL',productId:product.productId,boxId:'CANCEL-3',number:3,status:'출고완료',rawStatus:'출고완료',quantity:200,storage:'A-1'}
    ]};
  await page.goto(`${origin}/admin.html?fixture=cancel-discard#shipping`);
  await page.waitForFunction(()=>state.inventoryLoaded&&!state.inventoryLoadPromise);
  await page.evaluate(()=>openShippingInventoryDetail(shippingTableBody.querySelector('tr[data-management-id]')));
  const cancel=page.locator('[data-cancel-discarded-boxes]');
  await cancel.waitFor({state:'visible'});
  page.once('dialog',dialog=>dialog.accept());
  await cancel.click();
  await page.waitForFunction(()=>document.querySelector('#inboundDetailModal').hidden&&!state.inventoryLoadPromise);
  assert.equal(fixture.discardCalls.length,1);
  assert.equal(fixture.discardCalls[0].action,'cancelDiscardedBoxes');
  assert.deepEqual(fixture.discardCalls[0].payload.selectedBoxIds,['CANCEL-1']);
  assert.equal(fixture.discards.boxes[0].quantity,75);
  assert.equal(fixture.discards.boxes[0].status,'보관');
  assert.equal(fixture.discards.boxes[0].beforeDiscardQuantity,0);
  assert.equal(fixture.discards.boxes[1].quantity,50);
  assert.equal(fixture.discards.boxes[2].status,'출고완료');
  assert.equal(fixture.discards.boxes[2].quantity,200);
  const row=await page.evaluate(()=>state.inventoryRows.find(row=>row.managementId==='IN-CANCEL'));
  assert.equal(row.currentTotalQuantity,'125 ea');
  assert.equal(row.currentBoxCount,'2 box');
  console.log(JSON.stringify({cancelDiscardedBoxes:true,restoredQuantity:75,inventoryQuantity:125,unselectedPreserved:true}));
}

async function verifyProductionBaseline(page, fixture) {
  fixture.mockProducts=[{productId:'NP-0001',productCode:'NP-0001',productName:'기존 생산량 시험',clientName:'시험',finalProcess:'2도',processStage1:'실크',processStage2:'실크',processGroups:[[1],[2]],processHourlyProductionRates:{'1도':1250,'2도':1000},automaticHourlyProductionRate:2250}];
  fixture.mockOrders=[{purchaseOrderId:'PO-BASELINE',productId:'NP-0001',productName:'기존 생산량 시험',orderRound:'45차',clientName:'시험',totalOrderQuantity:130000,remainingShippingQuantity:130000,status:'작업중',deliveryType:'daily',dailyMinimumQuantity:7500}];
  await page.clock.setFixedTime(new Date('2026-11-20T02:00:00Z'));
  await page.goto(`${origin}/admin.html?fixture=baseline#production-plan`);
  await page.waitForFunction(()=>state.purchaseOrdersLoaded&&!state.productsLoadPromise&&state.productionPlanJobs[0]?.purchaseOrderId==='PO-BASELINE');
  const original=await page.evaluate(()=>{
    const job=state.productionPlanJobs[0];Object.assign(job,{machine:'4호기',actualProduction:8000,actualWorkHours:8});
    const key=`${PRODUCTION_PLAN_STORAGE_PREFIX}:selected-job:1공장:2026-11-19`;
    const raw=JSON.stringify({jobs:[{...job,actualProduction:6500,actualWorkHours:7}]});
    localStorage.setItem(key,raw);invalidateProductionPlanActualLedger();renderProductionPlan();saveProductionPlanDraft();
    return {key,raw,baselineKey:window.SeungjinProductionBaseline.key(PRODUCTION_PLAN_STORAGE_PREFIX,job)};
  });
  const row=page.locator('#productionPlanTableBody [data-plan-row-id]').first();
  const details=page.locator('#productionPlanTableBody [data-plan-details-row]').first();
  await row.locator('[data-plan-details-toggle]').click();
  const total=details.locator('[data-plan-detail-value="cumulativeProduction"]');
  assert.equal(await total.textContent(),'14,500 ea');
  await details.locator('[data-plan-baseline]').click();
  const modal=page.locator('#productionPlanBaselineModal');
  assert.equal(await modal.locator('[name="baselineDate"]').inputValue(),'2026-11-19');
  await modal.locator('[name="baselineQuantity"]').fill('60000');
  await modal.locator('[name="baselineDate"]').fill('2026-11-21');
  await modal.locator('[type="submit"]').click();
  assert.equal(await modal.isVisible(),true,'미래 기준일은 저장하지 않는다');
  await modal.locator('[name="baselineDate"]').fill('2026-11-19');
  if(process.env.PRODUCTION_BASELINE_OUTPUT){fs.mkdirSync(process.env.PRODUCTION_BASELINE_OUTPUT,{recursive:true});await page.screenshot({path:path.join(process.env.PRODUCTION_BASELINE_OUTPUT,'dialog.png')});}
  await page.evaluate(()=>{
    window.baselineOriginalSet=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){if(key.includes(':baseline:'))throw new DOMException('Quota exceeded','QuotaExceededError');return window.baselineOriginalSet.call(this,key,value);};
  });
  await modal.locator('[type="submit"]').click();
  assert.equal(await modal.isVisible(),true,'저장 실패 시 입력 유지');
  assert.equal(await modal.locator('[name="baselineQuantity"]').inputValue(),'60000');
  assert.equal(await total.textContent(),'14,500 ea');
  await page.evaluate(()=>{Storage.prototype.setItem=window.baselineOriginalSet;});
  await modal.locator('[type="submit"]').click();
  await modal.waitFor({state:'hidden'});
  assert.equal(await total.textContent(),'68,000 ea');
  assert.equal(await details.locator('[data-plan-detail-value="remainingProduction"]').textContent(),'62,000 ea');
  assert.equal(await details.locator('[data-plan-detail-value="workDays"]').textContent(),'7.8일');
  assert.equal(await details.locator('[data-plan-detail-value="cumulativeHours"]').textContent(),'15시간');
  assert.equal(await page.evaluate(({key})=>localStorage.getItem(key),original),original.raw,'과거 일별 기록 보존');
  await page.reload();await page.waitForFunction(()=>state.purchaseOrdersLoaded&&!state.productsLoadPromise&&state.productionPlanJobs[0]?.actualProduction===8000);
  await row.locator('[data-plan-details-toggle]').click();
  assert.equal(await total.textContent(),'68,000 ea','기준은 별도 계획 저장 없이 재조회된다');
  await row.locator('[data-plan-field="stage"]').selectOption('1');
  assert.equal(await total.textContent(),'0 ea','다른 공정에 기존 생산량이 섞이지 않는다');
  await row.locator('[data-plan-field="stage"]').selectOption('2');
  assert.equal(await total.textContent(),'68,000 ea');
  await details.locator('[data-plan-baseline]').click();
  assert.equal(await modal.locator('[name="baselineQuantity"]').inputValue(),'60000');
  await page.keyboard.press('Escape');
  assert.equal(await modal.isVisible(),false);
  assert.equal(await details.isVisible(),true,'팝업을 닫아도 세부사항은 유지');
  const currentInput=details.locator('[data-plan-field="actualProduction"]');
  await page.evaluate(()=>window.baselineProductionInput=document.querySelector('[data-plan-field="actualProduction"]'));
  const other=await page.context().newPage();await other.goto(`${origin}/storage-test.html`);
  await other.evaluate(key=>localStorage.setItem(key,JSON.stringify({version:1,entries:[{date:'2026-11-19',quantity:61000}]})),original.baselineKey);
  await page.waitForFunction(()=>document.querySelector('[data-plan-detail-value="cumulativeProduction"]').textContent==='69,000 ea');
  assert.equal(await currentInput.inputValue(),'8000');
  assert.equal(await page.evaluate(()=>window.baselineProductionInput===document.querySelector('[data-plan-field="actualProduction"]')),true);
  await other.close();
  if(process.env.PRODUCTION_BASELINE_OUTPUT){await details.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(process.env.PRODUCTION_BASELINE_OUTPUT,'details.png')});}
  await details.locator('[data-plan-baseline]').click();
  page.once('dialog',dialog=>dialog.accept());
  await modal.locator('[data-remove]').click();await modal.waitFor({state:'hidden'});
  assert.equal(await total.textContent(),'14,500 ea');
  assert.equal(await page.evaluate(({key})=>localStorage.getItem(key),original),original.raw);
  console.log(JSON.stringify({productionBaseline:true,baseline60000PlusDaily8000:true,reload:true,stageIsolation:true,crossTab:true,storageFailurePreserved:true,originalDailyRecordsPreserved:true}));
}

async function main() {
  const browser = await chromium.launch({
    ...(process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : {}), headless: true
  });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const fixture = { uploads: [], failPhoto: true, loginCalls: 0 };
    const errors = [];
    await installFixtures(context, fixture);
    const page = await context.newPage();
    await page.clock.install({ time: new Date('2026-09-18T05:20:20Z') });
    page.on('pageerror', error => errors.push(error.message));
    await verifyLogin(page, fixture);
    if (process.argv.includes('--headings-only')) {
      await page.goto(origin + '/admin.html#inbound');
      await verifyManagementHeadings(page);
      assert.deepEqual(errors, []);
      return;
    }
    await verifyAdminViews(page);
    if (process.argv.includes('--production-baseline-only')) {
      await verifyProductionBaseline(page,fixture);
      assert.deepEqual(errors, []);
      return;
    }
    if (process.argv.includes('--discard-cancel-only')) {
      await verifyCancelDiscardedBoxes(page,fixture);
      assert.deepEqual(errors, []);
      return;
    }
    if (process.argv.includes('--discard-history-only')) {
      await verifyDiscardedInventoryView(page, fixture);
      await verifyInventoryDiscard(page, fixture);
      assert.deepEqual(errors, []);
      return;
    }
    if (process.argv.includes('--inventory-discard-only')) {
      await verifyInventoryDiscard(page, fixture);
      await verifyDiscardReasons(page, fixture);
      assert.deepEqual(errors, []);
      return;
    }
    if (process.argv.includes('--discard-reasons-only')) {
      await verifyDiscardReasons(page, fixture);
      assert.deepEqual(errors, []);
      return;
    }
    if (process.argv.includes('--purchase-orders-only')) {
      await verifyCompactOrders(page,fixture);
      await verifyInboundOpenOrders(page,fixture);
      Object.assign(fixture.mockProducts[0], {
        processStage1:'실크',processStage2:'실크',processGroups:[[1],[2]],
        processHourlyProductionRates:{'1도':1000,'2도':2000}
      });
      await verifyPurchaseOrderDelivery(page,fixture);
      assert.deepEqual(errors, []);
      console.log('Purchase order dialogs, completion, delivery and inbound selection verified');
      return;
    }
    if (process.argv.includes('--inbound-open-orders-only')) {
      await verifyInboundOpenOrders(page, fixture);
      assert.deepEqual(errors, []);
      console.log('Inbound order selection verified');
      return;
    }
    if (process.argv.includes('--inventory-menu-only')) {
      await verifyInventoryTableFit(page);
      await verifyMonthlyConfirmation(page, fixture);
      await verifyAdditionalProduction(page, fixture);
      assert.deepEqual(errors, []);
      console.log(JSON.stringify({ inventoryMenu: true, additionalCalls: fixture.additionalCalls, consoleErrors: errors.length }));
      return;
    }
    if(process.argv.includes('--additional-production-only')){
      await verifyAdditionalProduction(page,fixture);assert.equal(errors.length,0);
      console.log(JSON.stringify({passed:true,additionalCalls:fixture.additionalCalls,consoleErrors:errors}));return;
    }
    if (process.argv.includes('--uploads-only')) {
      await verifyPartialUpload(page,fixture);
      const timing=await measureBatch(page);
      assert.ok(timing.batchMs<timing.serialMs);assert.equal(errors.length,0);
      console.log(JSON.stringify({passed:true,uploadRequests:fixture.photoRequests,uploads:fixture.uploads,timing,consoleErrors:errors.length}));return;
    }
    await verifyProductionPlanPilot(page, fixture);
    await verifyProductionPlanPrintTypes(page, fixture);
    await verifyProductionPlanDetails(page, fixture);
    await verifyProductionPlanDelivery(page, fixture);
    await verifyProductionPlanMetrics(page);
    await verifyProductionPlanSlide(page);
    await verifyProductionPlanAutoDays(page, fixture);
    await verifyProductionPlanRemainingDays(page, fixture);
    await verifyProductionPlanLossDefault(page, fixture);
    await verifyProductionPlanCumulative(page);
    await verifyProductionPlanCumulativeHours(page);
    await verifyProductionPlanScheduling(page, fixture);
    await verifyProductionPlanThreeSavedDays(page, fixture);
    await verifyProductionPlanSetupCarryover(page);
    await verifyProductionPlanNoUnassignedHistory(page);
    await verifyProductionPlanDeadlineWindow(page, fixture);
    await verifyProductionPlanDailyWindowAndWeekday(page, fixture);
    await verifyProductionPlanOrderPicker(page, fixture);
    await verifyProductionPlanOrderContinuation(page, fixture);
    await verifyProductionPlanDateDetails(page);
    await verifyAdminPopupEscape(page);
    await verifyProductionPlanStorageQuota(page);
    await verifyPurchaseOrderDelivery(page, fixture);
    await verifyInboundOpenOrders(page, fixture);
    await verifyMonthlyConfirmation(page, fixture);
    await verifyInventoryTableFit(page);
    await verifyPartialUpload(page, fixture);
    const timing = await measureBatch(page);

    await page.goto(`${origin}/mobile/index.html`);
    await page.waitForFunction(() => typeof attemptAdminLogin === 'function');
    await page.evaluate(() => {
      elements.accountId.value = elements.password.value = 'fixture';
      attemptAdminLogin(); attemptAdminLogin();
    });
    await page.waitForFunction(() => !elements.adminLoginButton.disabled);
    assert.equal(fixture.loginCalls, 2);
    await page.setViewportSize({ width: 390, height: 844 });
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ passed: true, purchaseOrderDelivery: true, productionPlanPilot: true, productionPlanPrintTypes: true, productionPlanQuotaRecovery: true, monthlyConfirmation: true, uploads: fixture.uploads, timing, consoleErrors: errors.length }));
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
