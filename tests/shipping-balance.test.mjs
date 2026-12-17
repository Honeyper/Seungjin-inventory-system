import test from "node:test";
import assert from "node:assert/strict";
import {applyMutation, buildInventoryDashboard} from "../supabase/functions/seungjin-dev-gateway/state-engine.js";
import {adminSource, loadFunctions} from "./helpers/frontend-runtime.mjs";

const now = new Date("2026-12-10T09:00:00Z");
const key = {managementId:"IN", productId:"P"};
const ui = loadFunctions(adminSource, ["parseShippingSettlementNumber","normalizeInventoryStockStatus","normalizeEditableValue","toDateInputValue",
  "isShippingSettlementInventoryAdjustment","isClassifiedRemainingInventoryBox","getShippingWorkflowActiveBoxes",
  "shippingTodayKst","shippingBalanceAge","shippingSnapshot","applyShippingSection"]);
const snapshot = boxes => structuredClone(ui.shippingSnapshot(boxes));
function fixture() {
  return {
    products:[{productId:"P", productName:"용기"}], orders:[], inbounds:[],
    records:[{...key, recordKey:"IN|P|A", storage:"A", purchaseOrderId:"PO", inboundTotalQuantity:"1,000 ea"}],
    shippingOrder:{productId:"P", purchaseOrderId:"PO", remainingShippingQuantity:800},
    boxes:[1,2].map(number => ({...key, number, boxId:"B"+number, status:"출고대기", rawStatus:"출고대기(검수완료)",
      quantity:500, storage:"A", qrData:"QR"+number}))
  };
}
const dashboard = s => buildInventoryDashboard(s.records,s.boxes,s.products,now).rows[0];
const ship = (s, extra={}) => applyMutation("updateShippingStatus", {
  ...key, status:"수량출고", shippingType:"정상출고", shippingOrderId:"PO", selectedBoxes:[1,2],
  expectedBoxes:snapshot(s.boxes), boxQuantities:{1:500,2:300}, commonContainerShipmentId:"shipping-001", ...extra
},s,now);
const move = (s, extra={}) => applyMutation("updateShippingStatus", {
  ...key, status:"잔량이동", fromBoxId:"B2", toBoxId:"B1", moveQuantity:200, selectedBoxIds:["B1","B2"],
  expectedBoxes:snapshot(s.boxes.slice(0,2)), ...extra
},s,now);
test("500개 두 박스 중 800개 출고, 2번 QR 잔여 200개, 출고 취소 시 복원", () => {
  const {state,result} = ship(fixture());
  assert.equal(result.isPartialShipping,true);
  const row = dashboard(state);
  assert.equal(row.currentTotalQuantity,"200 ea");
  assert.equal(row.activeShippingBoxes.length,1);
  assert.equal(row.activeShippingBoxes[0].qrData,"QR2");
  assert.equal(row.activeShippingBoxes[0].status,"보관");
  assert.equal(row.shippedShippingBoxes.reduce((n,b) => n+b.quantity,0),800);
  assert.ok(row.shippedShippingBoxes.every(b => !b.qrData));
  assert.equal(applyMutation("getInboundBoxQrs",key,state,now).result.boxes.length,2);
  assert.equal(ui.shippingBalanceAge(row,"2026-12-16").needsReview,false);
  assert.equal(ui.shippingBalanceAge(row,"2026-12-17").needsReview,true);
  const assigned = applyMutation("classifyRemainingInventory",{...key,selectedBoxes:[2],inventoryCategory:"자사재고"},state,now);
  assert.equal(ui.shippingBalanceAge(dashboard(assigned.state),"2026-12-17").needsReview,false);
  assert.equal(dashboard(assigned.state).currentTotalQuantity,"200 ea");
  const cancelled = applyMutation("updateShippingStatus",{...key,selectedBoxIds:result.shippedBoxes.map(b=>b.boxId),
    status:"보관",allowCancelCompleted:true},state,now);
  assert.deepEqual(cancelled.state.boxes.map(b=>b.quantity),[500,500]);
  assert.equal(ui.shippingBalanceAge(dashboard(cancelled.state),"2026-12-17").needsReview,false);
});
test("입고 건 내 옮겨 담기, 빈 박스 제외, 중복 요청과 변경된 수량 차단", () => {
  const {state} = ship(fixture(),{boxQuantities:{1:400,2:300}});
  const old = snapshot(state.boxes.slice(0,2));
  const moved = move(state);
  assert.deepEqual(moved.state.boxes.slice(0,2).map(b=>b.quantity),[300,0]);
  assert.equal(dashboard(moved.state).activeShippingBoxes.length,1);
  assert.equal(dashboard(moved.state).currentTotalQuantity,"300 ea");
  assert.equal(moved.result.commonContainerBoxChanges.upserts.length,2);
  assert.equal(moved.state.boxes[0].repackHistory[0].from,"B2");
  assert.throws(()=>move(moved.state,{expectedBoxes:old}),/변경/);
  for (const moveQuantity of [0,-1,201,1.2]) assert.throws(()=>move(state,{moveQuantity}));
  assert.throws(()=>move(state,{toBoxId:"B2"}));
  assert.throws(()=>move(fixture()));
  state.boxes[1].productId="other";
  assert.throws(()=>move(state));
});
test("발주 잔량 초과, 분수, 보류, 공용용기, 오래된 검수 화면은 출고 차단",()=>{
  const state = fixture();
  assert.throws(()=>ship(state,{boxQuantities:{1:500,2:301}}),/발주/);
  assert.throws(()=>ship(state,{boxQuantities:{1:10,2:0.5}}));
  assert.throws(()=>ship(state,{status:"출고완료",boxQuantities:undefined}),/발주/);
  const expectedBoxes = snapshot(state.boxes);
  state.boxes[0].rawStatus="보류";
  assert.throws(()=>ship(state,{expectedBoxes}),/변경/);
  assert.throws(()=>ship(state),/출고/);
  const common = fixture();
  common.products[0].isCommonContainer=true;
  assert.throws(()=>ship(common));
});
test("대기 선택 변경 시 제외한 박스만 해제하고 기존 보류는 유지",()=>{
  const state = fixture();
  state.boxes.push({...state.boxes[0],number:3,boxId:"B3",status:"보류",rawStatus:"보류"});
  const inspect = extra => applyMutation("saveShippingInspection", {...key, inspectionSnapshot:snapshot(state.boxes),
    selectedBoxes:[2],defectReasons:["양호"],defectQuantity:0,inspectionQuantity:10,...extra},state,now);
  assert.deepEqual(inspect().state.boxes.map(b=>b.status),["보관","출고대기","보류"]);
  assert.deepEqual(inspect({clearShippingWaiting:true,selectedBoxes:[]}).state.boxes.map(b=>b.status),["보관","보관","보류"]);
  assert.throws(()=>inspect({defectQuantity:12}));
  assert.throws(()=>inspect({selectedBoxes:[3]}));
});
test("한국 자정, 최종 정상 출고일, 조정·반출·이관 제외, 오래된 순서와 필터 전 건수",()=>{
  assert.equal(ui.shippingTodayKst(Date.parse("2026-12-16T15:00Z")),"2026-12-17");
  ui.shippingTodayKst=()=>"2026-12-17";
  const row = dashboard(ship(fixture()).state);
  const old = structuredClone(row);
  old.shippedShippingBoxes.forEach(b=>b.shippingDate="2026-12-01");
  for (const shippingType of ["재고조정","반출","이관(외주)"]) row.shippedShippingBoxes.push({shippingType,shippingDate:"2026-12-16"});
  const recent = structuredClone(row);
  recent.shippedShippingBoxes.push({shippingType:"정상출고",shippingDate:"2026-12-15"});
  const rows=[recent,row,old,dashboard(fixture()),{...row,activeShippingBoxes:[]}];
  const count={};
  ui.state={shippingSection:"review"};
  ui.document={querySelector:sel=>sel==="#shippingReviewCount"?count:{classList:{toggle(){}}},querySelectorAll:()=>[]};
  assert.deepEqual(ui.applyShippingSection(rows,rows),[old,row]);
  assert.deepEqual(ui.applyShippingSection([row],rows),[row]);
  assert.equal(count.textContent,2);
});
test("옮겨 담아 비운 QR은 이전 모바일 요청으로 되살릴 수 없다",()=>{
  const state=fixture();
  for (const box of state.boxes) box.status=box.rawStatus="보관";
  const moved=move(state,{moveQuantity:500}).state;
  assert.equal(moved.boxes[1].quantity,0);
  const stale={...key, selectedBoxes:[2],boxQuantities:{2:500}};
  assert.throws(()=>applyMutation("updateShippingStatus",{...stale,status:"출고대기"},moved,now),/남은 수량/);
  assert.throws(()=>applyMutation("saveShippingInspection",{...stale,defectReasons:["양호"]},moved,now),/남은 수량/);
});
test("대기 박스 중 0개는 유지하고 발주 잔량을 넘는 수량은 막는다",()=>{
  const boxes=fixture().boxes;
  const inputs=[{valueAsNumber:500},{valueAsNumber:300}];
  const app=loadFunctions(adminSource,["shippingQuantityPlan","getShippingOrder"],{
    shippingCompletionType:{value:"정상출고"},
    shippingCompletionBoxList:{querySelectorAll:()=>inputs},
    getShippingRowBoxes:()=>boxes, formatNumber:String,
    state:{purchaseOrders:[fixture().shippingOrder]}
  });
  const plan=()=>app.shippingQuantityPlan({dataset:{productId:"P",orderId:"PO"}},boxes);
  assert.equal(plan().error,"");
  assert.equal(plan().balance,200);
  assert.equal(plan().boxCount,1);
  assert.equal(plan().split,true);
  inputs[1].valueAsNumber=301;
  assert.match(plan().error,/발주/);
  inputs[1].valueAsNumber=0;
  assert.equal(plan().selected.length,1);
  assert.equal(plan().split,false);
  assert.equal(plan().balance,500);
});

test("부분출고 취소 중 원래 QR의 잔량이 바뀌면 재확인하고, 같은 QR의 중복 복원을 막는다",()=>{
  const {state,result}=ship(fixture(),{boxQuantities:{1:400,2:300}});
  const shipped = result.shippedBoxes[0];
  const original = state.boxes.find(b=>b.boxId===shipped.sourceBoxId);
  const payload = {...key,status:"보관",allowCancelCompleted:true,selectedBoxIds:[shipped.boxId],
    expectedBoxes:snapshot([shipped]), expectedSourceBoxes:snapshot([original])};
  const moved = move(state,{moveQuantity:20}).state;
  assert.throws(()=>applyMutation("updateShippingStatus",payload,moved,now),/변경/);
  const restored = applyMutation("updateShippingStatus",payload,state,now).state;
  assert.equal(restored.boxes.find(b=>b.boxId===original.boxId).quantity,500);
  assert.throws(()=>applyMutation("updateShippingStatus",payload,restored,now));
});
