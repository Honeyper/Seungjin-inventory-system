import test from "node:test";
import assert from "node:assert/strict";
import {applyMutation, buildInventoryDashboard} from "../supabase/functions/seungjin-dev-gateway/state-engine.js";
import {adminSource, loadFunctions} from "./helpers/frontend-runtime.mjs";

const now = new Date("2026-12-17T04:00Z");
test("검수 상태에 따라 대기 등록·해제, 재검수, 보류, 폐기 동작을 구분한다", () => {
  const {shippingInspectionAction: action} = loadFunctions(adminSource, ["shippingInspectionAction"]);
  assert.equal(action("waiting", false, 0, false).label, "출고대기 등록");
  assert.equal(action("waiting", false, 1, true).label, "출고대기 등록");
  assert.equal(action("waiting", false, 0, true).clearWaiting, true);
  assert.equal(action("waiting", true, 1, false).label, "출고대기 전환");
  assert.equal(action("hold", true, 1, false).label, "보류 유지");
  assert.equal(action("hold", false, 0, true).label, "출고 보류");
  assert.equal(action("discard", false, 0, true).label, "박스 폐기");
});

const key = {managementId:"IN", productId:"P"};
const ui = loadFunctions(adminSource, [
  "shippingSnapshot", "getShippingRowBoxes", "getShippingCorrectionTargets", "getRemainingInventoryTargetBoxes",
  "canUndoStockCorrection", "isClassifiedRemainingInventoryBox", "normalizeInventoryStockStatus",
  "parseShippingSettlementNumber", "getShippingWorkflowActiveBoxes", "getShippingBoxStatusCounts",
  "isTransferredShippingBox", "isTakenOutShippingBox", "isNormalShippingBox", "isShippingSettlementInventoryAdjustment",
  "getCancelableCompletedShippingBoxes", "hasShippingChanges", "shippingChangeEntries", "renderShippingRowAction", "getEffectiveShippingStatus"
], {formatNumber:String, renderShippingActionSet:(first, more) => [first,...more].map(a=>a.action)});

test("검수와 출고 사진 등록은 업로드 영역이 교체된 뒤에도 선택한 장수를 표시하고 초기화한다", () => {
  for (const stage of ["Inspection", "Completion"]) {
    let status = {};
    const preview = {};
    const app = loadFunctions(adminSource, [
      "setShippingPhotoStatus", "escapeHtml", `updateShipping${stage}PhotoPreview`, `resetShipping${stage}PhotoPreview`
    ], {
      [`shipping${stage}PhotoButton`]: {querySelector: () => status},
      [`shipping${stage}PhotoPreview`]: preview,
      [`shipping${stage}DefectFiles`]: {files: Array.from({length:5}, (_,i) => ({name:`사진${i}.jpg`}))}
    });
    app[`resetShipping${stage}PhotoPreview`]();
    status = {};
    app[`updateShipping${stage}PhotoPreview`]();
    assert.equal(status.textContent, "사진 5장 선택됨");
    assert.match(preview.innerHTML, /외 1개/);
    app[`resetShipping${stage}PhotoPreview`]();
    assert.match(status.textContent, /최대 10MB/);
    assert.equal(preview.hidden, true);
  }
});

function fixture(statuses = ["보관","보관"]) {
  return {
    products:[{productId:"P", productName:"용기"}], orders:[], inbounds:[],
    records:[{...key, recordKey:"IN|P|A", storage:"A", inboundTotalQuantity:"1,000 ea"}],
    boxes:statuses.map((status,i) => ({
      ...key, number:i+1, boxId:"B"+i, qrData:"QR"+i, storage:"A", quantity:500, status, rawStatus:status
    }))
  };
}
function row(s) {
  const item = buildInventoryDashboard(s.records,s.boxes,s.products,now).rows[0];
  return {...item, dataset:{allShippingBoxes:JSON.stringify(item.allShippingBoxes),
    shippedShippingBoxes:JSON.stringify(item.shippedShippingBoxes), activeShippingBoxes:JSON.stringify(item.activeShippingBoxes)}};
}
const snapshot = boxes => structuredClone(ui.shippingSnapshot(boxes));
function correct(s, status="재고차감", extra={}) {
  const mode = {"재고차감":"adjust", "재고차감취소":"restore","보관구분해제":"unclassify"}[status];
  const targets = ui.getShippingCorrectionTargets(row(s), mode).filter(b=>b.number === 1);
  return applyMutation("updateShippingStatus", {
    ...key, status, selectedBoxes:[1], selectedBoxIds:["B0"], note:"실사 확인", userName:"홍길동",
    expectedBoxes:snapshot(targets), boxQuantities:{1:200}, correctionIndexes:{1:targets[0]?.stockCorrections.length}, ...extra
  }, s, now);
}

for (const missing of [200,500]) {
  test(`500개 중 ${missing}개 차감, 동일 QR 잔량·이력·복원 및 중복 요청 확인`,()=>{
    const s = fixture();
    const {state,result} = correct(s,"재고차감",{boxQuantities:{1:missing}});
    assert.equal(row(state).currentTotalQuantity,(1000-missing)+" ea");
    assert.equal(state.boxes[0].qrData,"QR0");
    assert.equal(result.commonContainerBoxChanges.upserts[0].stockCorrections[0].after,500-missing);
    assert.equal(state.boxes[0].stockCorrections[0].reason,"실사 확인");
    assert.equal(ui.getCancelableCompletedShippingBoxes(row(state)).length,0);
    assert.throws(()=>correct(state,"재고차감",{expectedBoxes:snapshot(s.boxes.slice(0,1))}),/변경/);
    if (missing === 500) {
      assert.throws(()=>applyMutation("updateShippingStatus",{...key,selectedBoxes:[1],status:"보관",allowCancelCompleted:true},state,now),/재고 조정/);
    }
    const restored=correct(state,"재고차감취소").state;
    assert.equal(restored.boxes[0].quantity,500);
    assert.equal(restored.boxes[0].status,"보관");
    assert.equal(restored.boxes[0].stockCorrections.length,2);
    assert.throws(()=>correct(restored,"재고차감취소"));
  });
}

test("빈 사유, 음수, 소수, 초과, 다른 QR, 검수 중 박스와 일부만 유효한 일괄 차감은 거부",()=>{
  const s = fixture(["보관","보류"]);
  for (const qty of [-1,0,0.2,501,"2",Infinity]) {
    assert.throws(()=>correct(s,"재고차감",{boxQuantities:{1:qty}}),/부족 수량/);
  }
  assert.throws(()=>correct(s,"재고차감",{note:" "}),/사유/);
  assert.throws(()=>correct(s,"재고차감",{expectedBoxes:[{...snapshot(s.boxes)[0],boxId:"other"}]}),/변경/);
  assert.throws(()=>correct(s,"재고차감",{selectedBoxes:[1,2],expectedBoxes:snapshot(s.boxes),boxQuantities:{1:100,2:100}}));
  assert.equal(s.boxes[0].quantity,500);
  const adjusted = correct(s).state;
  const old = snapshot(adjusted.boxes.slice(0,1));
  adjusted.boxes[0].shippingUpdatedAt = "2026-12-17 14:00";
  assert.throws(()=>correct(adjusted,"재고차감취소",{expectedBoxes:old}),/변경/);
  assert.ok(!ui.canUndoStockCorrection(adjusted.boxes[0]));
});

test("분류 박스는 보관 구분을 해제해야 다시 조정할 수 있다",()=>{
  const s=fixture();
  const classified = applyMutation("classifyRemainingInventory",{
    ...key,selectedBoxes:[1],inventoryCategory:"사출 보관재고",expectedBoxes:snapshot(s.boxes.slice(0,1))
  },s,now).state;
  assert.throws(()=>correct(classified,"재고차감",{expectedBoxes:snapshot(classified.boxes.slice(0,1))}));
  const released = correct(classified,"보관구분해제").state;
  assert.equal(released.boxes[0].inventoryCategory,"");
  assert.equal(released.boxes[0].quantity,500);
  assert.equal(correct(released).state.boxes[0].quantity,300);
});

test("보류 재검수와 선택 보류는 다른 박스의 대기·보류 상태를 변경하지 않는다",()=>{
  const s=fixture(["출고대기","보류","보류","보관"]);
  const inspect = extra => applyMutation("saveShippingInspection",{
    ...key,selectedBoxes:[2],inspectionSnapshot:snapshot(s.boxes),defectReasons:["양호"],inspectionQuantity:10,
    defectQuantity:0,reinspectHeld:true,...extra
  },s,now).state.boxes.map(b=>b.status);
  assert.throws(()=>inspect({}),/해제/);
  assert.deepEqual(inspect({releaseHold:true}),["출고대기","출고대기","보류","보관"]);
  assert.deepEqual(inspect({selectedBoxes:[4],reinspectHeld:false,holdRequested:true}),["출고대기","보류","보류","보류"]);
  assert.throws(()=>inspect({selectedBoxes:[1],discardRequested:true}),/보류/);
});

test("한 입고 건의 혼합 상태에서 모든 작업 표시, 이관·반출은 해당 복귀로만 처리",()=>{
  const s=fixture(["출고완료","출고완료","보류","출고대기","보관","보관"]);
  s.boxes[0].shippingType="이관(외주)";
  s.boxes[1].shippingType="반출";
  const actions=ui.renderShippingRowAction(row(s));
  for (const action of ["ship","inspect","holdGuide","returnTransfer","returnTakeout","detail","repack","classifyRemaining","adjustInventory"]) {
    assert.ok(actions.includes(action),action);
  }
  assert.ok(!actions.includes("cancelShip"));
  assert.equal(ui.getEffectiveShippingStatus(row(s)),"출고대기");
  const payload = {...key,selectedBoxes:[1],expectedBoxes:snapshot(s.boxes.slice(0,1)),targetStatus:"보관",storage:"A"};
  assert.throws(()=>applyMutation("updateShippingStatus",{...payload,status:"보관",allowCancelCompleted:true},s,now),/복귀/);
  assert.throws(()=>applyMutation("returnTakenOutInventory",payload,s,now),/반출/);
  assert.throws(()=>applyMutation("returnTransferredInventory",{...payload,storage:""},s,now),/위치/);
  assert.equal(applyMutation("returnTransferredInventory",payload,s,now).state.boxes[0].status,"보관");
  s.boxes[0].shippingDate="2026-12-17";
  assert.throws(()=>applyMutation("returnTransferredInventory",payload,s,now),/변경/);
});

test("잔량 이동은 양쪽 QR에 기록하되 내역에는 한 번만 표시",()=>{
  const s=correct(fixture()).state;
  const moved=applyMutation("updateShippingStatus",{
    ...key,status:"잔량이동",selectedBoxIds:["B0","B1"],fromBoxId:"B0",toBoxId:"B1",moveQuantity:100,
    expectedBoxes:snapshot(s.boxes),userName:"작업자"
  },s,new Date(now.getTime()+60000)).state;
  const entries=ui.shippingChangeEntries(moved.boxes);
  assert.equal(entries.length,2);
  assert.equal(entries[0].title,"1번 → 2번 · 옮겨 담기");
  assert.equal(entries[0].actor,"작업자");
  assert.equal(entries[1].detail,"500개 → 300개 · 실사 확인");
  assert.ok(ui.renderShippingRowAction(row(moved)).includes("changes"));
  assert.ok(!ui.canUndoStockCorrection(moved.boxes[0]));
});
