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

test("an order uses the shortest shift that can meet its due date", () => {
  for (const [quantity, hours, minutes] of [[8000,8,480], [8650,9,519], [9600,10,576]]) {
    const plan = makePlan([order("A", [stage(quantity)], date)]);
    assert.equal(plan.assignments[0].minutes, minutes);
    assert.equal(plan.assignments[0].shiftHours, hours);
    assert.equal(plan.orders[0].lateQuantity, 0);
  }
  const impossible = makePlan([order("A", [stage(12000)], date)]);
  assert.equal(impossible.assignments[0].shiftHours, 8);
  assert.equal(impossible.orders[0].lateQuantity, 4000);
});

test("one order getting overtime does not extend other orders, including unreachable deadlines", () => {
  const orders = [
    order("impossible", [{...stage(401406),rate:3.5}], "2026-12-07"),
    order("urgent", [stage(9700)], date),
    order("foil-a", [{...stage(6050, foil),rate:700}], "2026-12-10"),
    order("foil-b", [{...stage(11200, foil),rate:700}], "2026-12-11")
  ];
  const plan = makePlan(orders, {machines:{[silk]:["1호기","2호기"], [foil]:["1호기","2호기"]}});
  assert.deepEqual(plan.assignments.filter(job => job.shiftHours > 8).map(job => [job.orderId, job.shiftHours]), [["urgent",10]]);
  assert.equal(plan.assignments.find(job => job.orderId === "foil-a").quantity, 5600);
  assert.ok(plan.orders.find(item => item.id === "impossible").lateQuantity > 0);
});

test("overtime is removed from workdays whose regular shift can still meet the due date", () => {
  const plan = makePlan([order("A", [stage(16900)], "2026-12-03")]);
  assert.deepEqual(plan.assignments.map(job => job.shiftHours).sort(), [8,9]);
  const longer = makePlan([order("A", [stage(18500)], "2026-12-03")]);
  assert.deepEqual(longer.assignments.map(job => job.shiftHours).sort(), [10,9]);
});

test("jobs sharing a machine use minute capacity but display the shift they need", () => {
  const plan = makePlan([order("A", [stage(6000)], date), order("B", [stage(2800)], date)]);
  assert.deepEqual(plan.assignments.map(job => [job.orderId, job.minutes, job.shiftHours]), [["A",360,8],["B",168,9]]);
});

test("Saturday can cover a shortage while a configured holiday stays free", () => {
  const work = order("A", [stage(16000)], "2026-12-05");
  const plan = makePlan([work], {startDate:"2026-12-04"});
  assert.deepEqual(plan.assignments.map(job => [job.date, job.minutes]), [["2026-12-04", 480], ["2026-12-05", 480]]);
  const holiday = makePlan([work], {startDate:"2026-12-04", extraHolidays:["2026-12-05"]});
  assert.ok(holiday.assignments.every(job => job.date !== "2026-12-05"));
  assert.equal(holiday.orders[0].lateQuantity, 8000);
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


test("recalculation can refresh legacy automatic rows while preserving manually edited or current work", () => {
  const {canReplaceEarlierAutomaticPlan} = loadFunctions(adminSource, ["canReplaceEarlierAutomaticPlan"]);
  const scheduled = {date, orderId:"A", stage:1, process:silk, machine:"1호기"};
  const row = {purchaseOrderId:"A", stage:1, process:silk, machine:"1호기", autoSchedule:scheduled};
  const selected = new Set(["A"]);
  assert.equal(canReplaceEarlierAutomaticPlan(row, date, selected), true);
  assert.equal(canReplaceEarlierAutomaticPlan({...row, worker:"작업자"}, date, selected), false);
  assert.equal(canReplaceEarlierAutomaticPlan({...row, actualProduction:0}, date, selected), false);
  assert.equal(canReplaceEarlierAutomaticPlan({...row, machine:"2호기"}, date, selected), false);
  assert.equal(canReplaceEarlierAutomaticPlan({...row, autoSchedule:{...scheduled, shiftHours:8}}, date, selected), false);
  assert.equal(canReplaceEarlierAutomaticPlan(row, date, new Set(["B"])), false);
});
