import assert from "node:assert/strict";
import test from "node:test";
import {saveMovementPlan} from "../supabase/functions/seungjin-dev-gateway/movement-plan.js";

const date = "2026-12-08";
const uuid = number => `00000000-0000-4000-8000-${String(number).padStart(12,"0")}`;
const makeRow = (number, extra = {}) => ({
  id: uuid(number), time:"08:30", productId:"", productName:"시험 제품",
  quantity:"10", boxes:"1", confirmed:false, note:"", ...extra
});

test("입출고 계획 확인자는 로그인 이름으로 기록되고 다음 수정이나 재시도로 덮이지 않는다", async () => {
  let stored = {
    revision: uuid(1),
    payload: {
      inbound: [makeRow(21,{inboundCompany:"시험 회사"}),makeRow(22,{confirmed:true})],
      outbound: [makeRow(23,{confirmed:true,confirmedBy:"이전 확인자"})]
    }
  };
  let writes = 0;
  async function databaseRequest(path, request) {
    if (!request) return [structuredClone(stored)];
    assert.equal(request.method, "PATCH");
    const previous = new URLSearchParams(path.split("?")[1]).get("revision").slice(3);
    if (stored.revision !== previous) return [];
    const {revision,payload} = JSON.parse(request.body);
    stored = {revision,payload};
    writes += 1;
    return [{revision}];
  }
  function save(revision, baseRevision, rows, actor) {
    return saveMovementPlan(databaseRequest,{date,baseRevision,revision,rows},actor);
  }

  const changed = structuredClone(stored.payload);
  changed.inbound[0].confirmed = true;
  changed.inbound[0].confirmedBy = "위조 이름";
  delete changed.inbound[0].inboundCompany;
  const first = await save(uuid(2),uuid(1),changed,"김확인");
  assert.equal(first.rows.inbound[0].confirmedBy,"김확인");
  assert.equal(first.rows.inbound[0].inboundCompany,"시험 회사");
  assert.equal(first.rows.inbound[1].confirmedBy,undefined);
  assert.equal(first.rows.outbound[0].confirmedBy,"이전 확인자");
  assert.equal((await save(uuid(2),uuid(1),changed,"박관리")).rows.inbound[0].confirmedBy,"김확인");
  assert.equal(await save(uuid(3),uuid(1),changed,"박관리"),null);
  assert.equal(writes,1);

  const amended = structuredClone(first.rows);
  amended.inbound[0].note = "생산 일정 확인";
  amended.outbound[0].confirmed = false;
  const second = await save(uuid(3),uuid(2),amended,"박관리");
  assert.equal(second.rows.inbound[0].confirmedBy,"김확인");
  assert.equal(second.rows.outbound[0].confirmedBy,undefined);

  const reconfirmed = structuredClone(second.rows);
  reconfirmed.outbound[0].confirmed = true;
  const third = await save(uuid(4),uuid(3),reconfirmed,"박관리");
  assert.equal(third.rows.outbound[0].confirmedBy,"박관리");
  assert.equal(writes,3);
});

test("신규 날짜 확인은 새 기록을 만들면서 브라우저가 보낸 확인자 정보를 버린다", async () => {
  let writes = 0;
  const databaseRequest = async (path, request) => {
    assert.ok(path.includes("on_conflict=plan_date"));
    assert.equal(request.method,"POST");
    writes += 1;
    return [{revision:uuid(51)}];
  };
  const result = await saveMovementPlan(databaseRequest,{
    date,baseRevision:null,revision:uuid(51),
    rows:{inbound:[],outbound:[makeRow(55,{confirmed:true,confirmedBy:"위조 이름"})]}
  },"새 확인자");
  assert.equal(result.rows.outbound[0].confirmedBy,"새 확인자");
  assert.equal(writes,1);
});
