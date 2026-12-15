import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { mobileSource, loadFunctions } from './helpers/frontend-runtime.mjs';
import { compactInventoryDashboard } from '../supabase/functions/seungjin-dev-gateway/inventory-transport.js';
import { buildInventoryDashboard } from '../supabase/functions/seungjin-dev-gateway/state-engine.js';

const lot = id => ({managementId:id, productId:'P',productName:'제품',activeShippingBoxes:[],allShippingBoxes:[]});
function mobile(requestApi) {
  const state = {user:{},activeWorkflow:'shipping',scannedShippingRows:[],scannedMoveRows:[],dashboard:[],
    mobileProductOverview:new Map(),mobileInventoryRequest:0, mobileInventoryVersion:null};
  return loadFunctions(mobileSource, ['loadShippingDashboard','refreshMobileInventory','expandMobileDashboard',
    'invalidateShippingDashboardRead','getManualShippingProducts','showHome'], {
    state, requestApi, window:{SeungjinDataGateway:{canRead:a=>a==='getMobileInventory'}},
    elements:{mobileUserName:{}}, showScreen(){},dashboardQrIndex:null, applyShippingFilters(){},
    syncPendingShippingRowsFromDashboard(){state.shippingSync=true;},
    syncScannedMoveRowsFromDashboard(){state.moveSync=true;},showToast(){}
  });
}
const scoped = {scoped:true, silent:true};
test('mobile home makes no inventory read, empty moves need no network, saved scans request only distinct lots',async()=>{
  const reads=[];
  const app=mobile(async(action,p)=>{reads.push([action,p.scope,...p.managementIds]);return {rows:[lot('A')],stateVersion:1};});
  app.showHome();
  app.state.activeWorkflow='inventoryMove';
  assert.equal(await app.loadShippingDashboard(scoped),true);
  assert.equal(reads.length,0);
  app.state.scannedMoveRows=[lot('A'),lot('A')];
  await app.loadShippingDashboard(scoped);
  assert.ok(app.state.moveSync);
  app.state.activeWorkflow='shipping';
  app.state.scannedShippingRows=[lot('B'),lot('B'),lot('C')];
  await app.loadShippingDashboard({...scoped,afterWrite:true});
  assert.ok(app.state.shippingSync);
  assert.deepEqual(reads,[['getMobileInventory','lots','A'],['getMobileInventory','shipping','B','C']]);
  assert.equal(app.state.dashboardSnapshot,null);
  assert.equal(app.state.dashboardLoadedAt,0);
});
test('out-of-order refresh, logout and writes cannot replace newer scans or turn a partial result into full stock',async()=>{
  const reads=[];
  const app=mobile(()=>new Promise(resolve=>reads.push(resolve)));
  const first=app.loadShippingDashboard(scoped),second=app.loadShippingDashboard(scoped);
  app.state.dashboard=[lot('qr')];
  reads[1]({stateVersion:2,rows:[lot('pending')]});
  assert.equal(await second,true);
  reads[0]({stateVersion:1,rows:[]});
  assert.equal(await first,false);
  for(const change of [()=>app.invalidateShippingDashboardRead(),()=>{app.state.user={};}]){
    const next=app.loadShippingDashboard(scoped);
    change();
    reads.at(-1)({stateVersion:3,rows:[]});
    assert.equal(await next,false);
  }
  assert.deepEqual(Array.from(app.state.dashboard,r=>r.managementId),['qr','pending']);
  app.state.manualShippingCatalog=[lot('other')];
  assert.equal(app.getManualShippingProducts()[0].managementId,'other');
});
test('gateway uses one scoped read, preserves every sibling and rejects invalid scopes',async()=>{
  const source=readFileSync(new URL('../supabase/functions/seungjin-dev-gateway/index.ts',import.meta.url),'utf8');
  const slice=source.slice(source.indexOf('async function readMobileInventory('),source.indexOf('async function loadFullCanonicalState('))
    +source.slice(source.indexOf('function mapInventoryRecordRows('),source.indexOf('async function loadInboundUpdateState('));
  let calls=0;
  const api=loadFunctions(stripTypeScriptTypes(slice),['readMobileInventory','mapInventoryRecordRows','mapInventoryBoxRows'],{
    compactInventoryDashboard, buildInventoryDashboard,ValidationError:Error,
    databaseRequest:async(path,options)=>{
      calls++;
      assert.equal(path,'rpc/read_dev_mobile_inventory');
      assert.deepEqual(JSON.parse(options.body),{p_scope:'shipping',p_ids:['ID']});
      return {stateVersion:4,products:[],recordRows:[{data:lot('ID'),record_key:'R'}],
        boxRows:['출고대기','출고완료','보관'].map((status,i)=>({management_id:'ID',product_id:'P',box_id:'B'+i,
          box_number:i+1,storage:'A',data:{quantity:12,status}}))};
    }
  });
  const packed=await api.readMobileInventory({scope:'shipping',managementIds:['ID','ID']});
  const [row]=mobile().expandMobileDashboard(packed);
  assert.equal(row.allShippingBoxes.length,3);
  assert.equal(row.activeShippingBoxes.length,2);
  assert.equal(row.shippedShippingBoxes.length,1);
  await assert.rejects(api.readMobileInventory({scope:'all'}));
  await assert.rejects(api.readMobileInventory({scope:'lots',managementIds:[null]}));
  assert.equal(calls,1);
});
