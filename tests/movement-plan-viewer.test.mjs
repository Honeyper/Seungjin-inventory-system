import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {loadFunctions} from "./helpers/frontend-runtime.mjs";

const gas = readFileSync(new URL("../gas/Code.js", import.meta.url), "utf8");

test("계정 시트의 활성 조회 계정에는 전용 역할만 발급한다", () => {
  const values = [
    ["관리자 계정","","","","시스템 계정"],
    ["이름","계정","비밀번호","활성화 여부","용도","계정","비밀번호","활성화 여부"],
    ["관리자","ADMIN","admin-fixture",true,"태블릿 입출고","TAB","test-only",true],
    ["","","","", "태블릿 입출고","PAUSED","test-only",false],
    ["","","","", "태블릿 입출고","ADMIN","different-password",true],
    ["","","","", "다른 시스템","OTHER","test-only",true]
  ];
  const app = loadFunctions(gas, ["login", "getLoginAccounts_", "collectAccountsFromBlock_", "isChecked_", "findCell_"], {
    CONFIG:{SHEETS:{ACCOUNTS:"계정정보"}},
    getSheet_:title=> {
      assert.equal(title,"계정정보");
      return {getDataRange:()=>({getValues:()=>values})};
    }
  });
  assert.equal(app.login({accountId:"TAB",password:"test-only"}).user.role,"movement_plan_viewer");
  assert.equal(app.login({accountId:"TAB",password:"wrong"}).code,"INVALID_CREDENTIALS");
  assert.equal(app.login({accountId:"PAUSED",password:"test-only"}).code,"ACCOUNT_DISABLED");
  assert.equal(app.login({accountId:"ADMIN",password:"different-password"}).code,"INVALID_CREDENTIALS");
  assert.equal(app.login({accountId:"OTHER",password:"test-only"}).code,"INVALID_CREDENTIALS");
  assert.equal(app.login({accountId:"ADMIN",password:"admin-fixture"}).user.role,"admin");
});

test("실제 게이트웨이에서 전용 계정은 날짜별 계획 읽기만 허용된다", async () => {
  const originalFetch = globalThis.fetch;
  const dataReads = [];
  let handler;
  globalThis.Deno = {
    env:{get:name=>({SUPABASE_URL:"https://fixture.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"test-secret",SUPABASE_ANON_KEY:"test-publishable"})[name]||""},
    serve:callback=>{handler=callback;}
  };
  globalThis.fetch = async (url, options) => {
    const path = new URL(url).pathname;
    if(path === "/rest/v1/app_sessions") {
      return Response.json([{expires_at:"2099-01-01T00:00:00.000Z",user_payload:{role:"movement_plan_viewer"}}]);
    }
    dataReads.push(path);
    if (path === "/rest/v1/rpc/read_movement_plan_actuals") {
      assert.deepEqual(JSON.parse(options.body),{p_date:"2026-12-08"});
      return Response.json({inbound:[{productName:"등록 제품",quantity:"500",boxes:"2"}],outbound:[]});
    }
    assert.equal(path,"/rest/v1/movement_plans");
    return Response.json([]);
  };
  try {
    await import("../supabase/functions/seungjin-dev-gateway/index.ts");
    function call(action, includeActuals = false) {
      return handler(new Request("https://fixture.supabase.co/functions/v1/seungjin-dev-gateway",{
        method:"POST",headers:{"content-type":"application/json",apikey:"test-publishable",authorization:"Bearer fixture-session"},
        body:JSON.stringify({action,payload:{date:"2026-12-08",includeActuals}})
      }));
    }
    const read = await call("getMovementPlan");
    assert.equal(read.status,200,await read.clone().text());
    assert.deepEqual((await read.json()).data, {date:"2026-12-08",revision:null,rows:{inbound:[],outbound:[]}});
    const readWithActuals = await call("getMovementPlan", true);
    assert.equal(readWithActuals.status,200);
    const data = (await readWithActuals.json()).data;
    assert.deepEqual(data.rows, {inbound:[],outbound:[]});
    assert.deepEqual(data.actualRows, {inbound:[{productName:"등록 제품",quantity:"500",boxes:"2"}],outbound:[]});
    for(const action of ["saveMovementPlan","getProducts","getInventoryDashboard","getPurchaseOrders","updateShippingStatus","getSheetBackupNotifications","getProductionPlanStaff","uploadInboundInvoice","refresh"]) {
      const response=await call(action);
      assert.equal(response.status,403,action);
    }
    assert.deepEqual(dataReads, ["/rest/v1/movement_plans", "/rest/v1/movement_plans", "/rest/v1/rpc/read_movement_plan_actuals"]);
  } finally {
    globalThis.fetch=originalFetch;
    delete globalThis.Deno;
  }
});
