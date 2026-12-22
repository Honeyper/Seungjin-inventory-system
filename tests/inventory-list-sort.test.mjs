import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {adminSource,loadFunctions} from './helpers/frontend-runtime.mjs';
import '../frontend/inventory-list-sort.js';
const {sort}=globalThis.InventoryListSort;
const rows=[
 {managementId:'IN-2',productId:'P',inboundDate:'2026-09-16',productName:'용기 10',currentBoxCount:'13 box',currentTotalQuantity:'6,240 ea',dueDate:'2026-10-01'},
 {managementId:'IN-10',productId:'P',inboundDate:'2026-09-15',productName:'용기 2',currentBoxCount:'5 box',currentTotalQuantity:'2,400 ea',dueDate:''},
 {managementId:'IN-3',productId:'P',inboundDate:'2026.9.17',productName:'용기 3',currentBoxCount:'12 box',currentTotalQuantity:'5,760 ea',dueDate:'2026-09-30'},
 {managementId:'IN-1',productId:'P',inboundDate:'2026-09-14',productName:'용기 1',currentBoxCount:'2 box',currentTotalQuantity:'960 ea',dueDate:'-'}
];
const ids=items=>items.map(item=>item.managementId);
test('default inventory order is newest inbound first, independent of response order',()=>{
 assert.deepEqual(ids(sort(rows)),['IN-3','IN-2','IN-10','IN-1']);
 assert.deepEqual(ids(sort([...rows].reverse())),ids(sort(rows)));
 assert.deepEqual(ids(rows),['IN-2','IN-10','IN-3','IN-1']);
});
test('display quantities sort numerically, including zero and missing',()=>{
 const extra=[...rows,{managementId:'ZERO',currentBoxCount:0},{managementId:'EMPTY',currentBoxCount:'-'}];
 assert.deepEqual(ids(sort(extra,'currentBoxCount','asc')),['ZERO','IN-1','IN-10','IN-3','IN-2','EMPTY']);
 assert.deepEqual(ids(sort(extra,'currentBoxCount','desc')),['IN-2','IN-3','IN-10','IN-1','ZERO','EMPTY']);
 assert.deepEqual(ids(sort(rows,'currentTotalQuantity','asc')),['IN-1','IN-10','IN-3','IN-2']);
});
test('dates support mixed formats and missing or invalid dates always follow actual dates',()=>{
 const extra=[...rows,{managementId:'INVALID',dueDate:'2026-02-30'}];
 assert.deepEqual(ids(sort(extra,'dueDate','asc')),['IN-3','IN-2','IN-1','IN-10','INVALID']);
 assert.deepEqual(ids(sort(extra,'dueDate','desc')),['IN-2','IN-3','IN-1','IN-10','INVALID']);
});
test('names use natural sorting and ties use management ID then product ID',()=>{
 assert.deepEqual(ids(sort(rows,'productName','asc')),['IN-1','IN-10','IN-3','IN-2']);
 const ties=[{managementId:'IN-10',productId:'2',inboundDate:'2026-09-17'},
 {managementId:'IN-2',productId:'2',inboundDate:'2026-09-17'},
 {managementId:'IN-2',productId:'1',inboundDate:'2026-09-17'}];
 assert.deepEqual(sort(ties).map(x=>x.managementId+'/'+x.productId),['IN-2/1','IN-2/2','IN-10/2']);
});
test('actual renderer sorts all filtered records before paging and keeps totals separate',()=>{
 const source=readFileSync(new URL('../frontend/admin.js',import.meta.url),'utf8');
 const fn=source.match(/^function renderInventoryTable\([\s\S]*?^}/m)[0];
 const rowRenderer=source.match(/^function renderInventoryListRow\([\s\S]*?^}/m)[0];
 const actionRenderer=source.match(/^function renderInboundRowActionButton\([\s\S]*?^}/m)[0];
 const state={filteredInventoryRows:[...rows],inventoryPage:2,inventoryPageSize:2,inventoryFilters:{},inventoryRows:rows};
 const body={innerHTML:'',contains:()=>false,querySelectorAll:()=>[]};let totals;
 const ctx=vm.createContext({state,inventoryTableBody:body,inventoryCountLabel:{},inventoryColumnSort:{sort},
 renderInventoryListTotals:r=>totals=r, listProductForRow:()=>null, renderListProductCell:()=>"",
 normalizeDisplayValue:String, normalizeEditableValue:v=>v||"", inboundOrderName:()=>"", inventoryListLocations:()=>"", inboundListAmount:String,
 renderQrActionButton:()=>'',escapeHtml:String,escapeAttribute:String,renderInventoryProcessBadge:()=>'',renderInventoryDueBadge:()=>'',renderInventoryPagination:()=>{},scheduleTableProductNameFit:()=>{}});
 vm.runInContext([rowRenderer,actionRenderer,fn].join('\n'),ctx);ctx.renderInventoryTable();
 assert.equal(totals.length,4);
 assert.equal((body.innerHTML.match(/<tr>/g) || []).length, 2);
 assert.deepEqual([...body.innerHTML.matchAll(/<small>(IN-\d+)<\/small>/g)].map(m=>m[1]), ['IN-10','IN-1']);
 assert.ok(!body.innerHTML.includes('<small>IN-3</small>'));
});

test('재고 목록은 9열에서 12가지 정렬 기준을 유지한다', () => {
 const html = readFileSync(new URL('../frontend/admin.html', import.meta.url),'utf8');
 const table = html.split('class="product-table inventory-table"')[1].split('</table>')[0];
 assert.equal(table.match(/<th\b/g).length,9);
 const fields = [...table.matchAll(/data-fields="([^"]+)"/g)].flatMap(m => m[1].split(' '));
 assert.deepEqual(fields.sort(), ['inboundDate','managementId','clientName','productName','batch','purchaseOrderRound',
   'finalProcess','currentBoxCount','currentTotalQuantity','storage','processStatus','dueDate'].sort());
});

test('보류는 재고에 포함하고 두 곳을 넘으면 펼쳐 보며 위치·분류 필터를 반영한다', () => {
 const app = loadFunctions(adminSource, ['getInventoryStorageGroups','inventoryListLocations','normalizeInventoryCategory',
   'normalizeInventoryStockStatus','parseShippingSettlementNumber','formatNumber','normalizeDisplayValue','escapeHtml'],
   {state: {inventoryFilters: {}}, INVENTORY_CATEGORY_FILTERS: ['자사재고','사출 보관재고']});
 const item = {allShippingBoxes: [
   {storage:'A',quantity:200,status:'보관',inventoryCategory:'자사재고'},
   {storage:'A',quantity:300,status:'출고대기'},
   {storage:'B',quantity:'1,250 ea',status:'출고 보류'},
   {storage:'<C>',quantity:600,status:'보관'},
   {storage:'D',quantity:800,status:'폐기'},
   {storage:'E',quantity:700,status:'출고완료'}
 ]};
 item.storageGroups = app.getInventoryStorageGroups(item);
 const original = structuredClone(item);
 const cells = app.inventoryListLocations(item);
 assert.match(cells,/500 ea/);
 assert.match(cells,/보류 1,250 ea/);
 assert.match(cells,/외 1곳/);
 assert.match(cells,/&lt;C&gt;/);
 assert.doesNotMatch(cells,/800 ea|700 ea|<C>/);
 app.state.inventoryFilters.storage = 'B';
 assert.match(app.inventoryListLocations(item),/class="stock-place"><span>B<\/span>/);
 app.state.inventoryFilters = {stock:'자사재고'};
 assert.doesNotMatch(app.inventoryListLocations(item),/보류|외 1곳|&lt;C&gt;/);
 assert.equal(JSON.stringify(item),JSON.stringify(original));
 assert.match(app.inventoryListLocations({storage:'E-1'}),/E-1/);
});
