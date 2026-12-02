import test from "node:test";
import assert from "node:assert/strict";
import "../frontend/production-auto-planner.js";
import "../frontend/production-planner.js";
import { adminSource, loadFunctions } from "./helpers/frontend-runtime.mjs";

const { schedule } = globalThis.SeungjinProductionAutoPlanner;
const { dayType } = globalThis.SeungjinProductionPlanner;
const silk = "실크 인쇄";
const foil = "박 인쇄";
const date = "2026-12-02";
const stage = (quantity, process = silk, number = 1) => ({stage:number, process, quantity, rate:1000});
const order = (id, stages, dueDate = "2026-12-07") => ({id, stages, dueDate});

function makePlan(orders, options = {}) {
  return schedule({
    startDate:date, orders, fixedDays:new Map(), machines:{[silk]:["1호기"], [foil]:["1호기"]}, dayType, ...options
  });
}

test("existing assignments use their machine capacity and reserve only the production they already cover", () => {
  const orders = [order("A", [stage(16000)]), order("B", [stage(1000)])];
  const fixedDays = new Map([
    [date, [{purchaseOrderId:"C", stage:1, process:silk, machine:"1호기", quantity:4000, minutes:240}]],
    ["2026-12-04", [{purchaseOrderId:"A", stage:1, process:silk, machine:"1호기", quantity:8000, minutes:480}]]
  ]);
  const plan = makePlan(orders, {fixedDays});
  assert.equal(plan.assignments.filter(job => job.orderId === "A").reduce((sum, job) => sum + job.quantity, 0), 8000);
  assert.equal(plan.assignments.filter(job => job.date === date).reduce((sum, job) => sum + job.minutes, 0), 240);
  assert.ok(plan.assignments.every(job => job.date !== "2026-12-04"));
});

test("the next process starts after its preceding process and counts the exact last-day balance", () => {
  const plan = makePlan([order("A", [stage(8750), stage(8750, foil, 2)])]);
  assert.deepEqual(plan.assignments.map(job => [job.date, job.process, job.quantity]), [
    ["2026-12-02", silk, 8000], ["2026-12-03", silk, 750],
    ["2026-12-04", foil, 8000], ["2026-12-07", foil, 750]
  ]);
  assert.equal(plan.orders[0].lateQuantity, 0);
});

test("extended work is limited to cases where it reduces shortages", () => {
  const ordinary = makePlan([order("A", [stage(8000)], date)]);
  const extended = makePlan([order("A", [stage(9000)], date)]);
  const short = makePlan([order("A", [stage(12000)], date)]);
  assert.equal(ordinary.assignments[0].minutes, 480);
  assert.equal(extended.assignments[0].minutes, 540);
  assert.equal(short.assignments[0].minutes, 600);
  assert.equal(short.orders[0].lateQuantity, 2000);
});

test("Saturday can cover a shortage while a configured holiday stays free", () => {
  const work = order("A", [stage(16000)], "2026-12-05");
  const plan = makePlan([work], {startDate:"2026-12-04"});
  assert.deepEqual(plan.assignments.map(job => [job.date, job.minutes]), [["2026-12-04", 480], ["2026-12-05", 480]]);
  const holiday = makePlan([work], {startDate:"2026-12-04", extraHolidays:["2026-12-05"]});
  assert.ok(holiday.assignments.every(job => job.date !== "2026-12-05"));
  assert.equal(holiday.orders[0].lateQuantity, 6000);
});


test("company counts include unreceived orders with a delivery balance", () => {
  const open = {clientName:"케이알", status:"진행 중", totalOrderQuantity:2000, remainingShippingQuantity:2000};
  const purchaseOrders = [
    {...open, purchaseOrderId:"zero", accumulatedInboundQuantity:0},
    {...open, purchaseOrderId:"partial", accumulatedInboundQuantity:500},
    {...open, purchaseOrderId:"unknown"},
    {...open, purchaseOrderId:"shipped", accumulatedInboundQuantity:0, remainingShippingQuantity:0},
    {...open, purchaseOrderId:"cancelled", accumulatedInboundQuantity:0, status:"취소"},
    {...open, purchaseOrderId:"closed", accumulatedInboundQuantity:0, storedStatus:"임의 완료"}
  ];
  const admin = loadFunctions(adminSource, [
    "getProductionPlanBalance", "isProductionPlanOrderUnreceived", "getProductionAutoPlanOrders", "getProductionAutoPlanClientCounts"
  ], {state:{purchaseOrders}, window:{SeungjinProductionPlanner:globalThis.SeungjinProductionPlanner}});

  assert.deepEqual(Array.from(admin.getProductionAutoPlanOrders(), item => item.purchaseOrderId), ["zero", "partial", "unknown"]);
  assert.deepEqual(Array.from(admin.getProductionAutoPlanClientCounts(), count => [...count]), [["케이알", 3, 1]]);
});
