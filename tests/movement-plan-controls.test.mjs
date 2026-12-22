import assert from "node:assert/strict";
import test from "node:test";
import "../frontend/movement-plan-controls.js";

const { columnsFor, formatDate, nextSort, shiftDate, sortedRows } = globalThis.SeungjinMovementPlanControls;

test("입출고 계획은 한국어 날짜를 표시하고 월말·윤일에도 날짜를 이동한다", () => {
  assert.equal(formatDate("2026-12-11"), "2026. 12. 11. (금)");
  assert.equal(shiftDate("2026-12-31", 1), "2027-01-01");
  assert.equal(shiftDate("2024-03-01", -1), "2024-02-29");
});

test("계획 표의 숫자와 시간을 값 순서로 정렬하고 빈 칸을 뒤에 둔다", () => {
  const rows = [
    { id: "a", quantity: "100", boxes: "9", time: "12:05" },
    { id: "b", quantity: "", boxes: "11", time: "" },
    { id: "c", quantity: "9", boxes: "2", time: "07:55" },
    { id: "d", quantity: "9", boxes: "0", time: "07:55" }
  ];
  const asc = nextSort(null, "quantity");
  const desc = nextSort(asc, "quantity");
  const keys = (sort) => sortedRows(rows, sort).map(row => row.id);
  assert.deepEqual(keys(asc), ["c", "d", "a", "b"]);
  assert.deepEqual(keys(desc), ["a", "c", "d", "b"]);
  assert.deepEqual(keys(nextSort(desc, "time")), ["c", "d", "a", "b"]);
  assert.deepEqual(keys(nextSort(null, "boxes")), ["d", "c", "a", "b"]);
  assert.deepEqual(rows.map(row => row.id), ["a", "b", "c", "d"]);
});

test("입고처에만 해당 열을 제공하고 확인은 체크 여부와 이름으로 정렬한다", () => {
  assert.ok(columnsFor("inbound").some(([key]) => key === "inboundCompany"));
  assert.ok(!columnsFor("outbound").some(([key]) => key === "inboundCompany"));
  const rows = [
    { id: "김", confirmed: true, confirmedBy: "김테스트" },
    { id: "박", confirmed: true, confirmedBy: "박테스트" },
    { id: "미확인", confirmed: false }
  ];
  assert.deepEqual(sortedRows(rows, { key: "confirmed" }).map(row => row.id), ["미확인", "김", "박"]);
  assert.deepEqual(sortedRows(rows, { key: "inboundCompany" }, row => row.id === "박" ? "가 업체" : "").map(row => row.id),
    ["박", "김", "미확인"]);
});

test("계획과 자동 반영 행을 함께 정렬하며 원본과 저장할 계획은 보존한다", () => {
  const { planTableRows } = globalThis.SeungjinMovementPlanControls;
  const plans = [{ id: "a", productName: "같은 제품", time: "10:00", quantity: "20", confirmed: false }];
  const actuals = [
    { productName: "같은 제품", time: "09:23", quantity: "5440", confirmedBy: "김테스트" },
    { productName: "같은 제품", time: "11:23", quantity: "8" }
  ];
  const byTime = planTableRows(plans, actuals, { key: "time" });
  assert.deepEqual(byTime.map(row => row.time), ["09:23", "10:00", "11:23"]);
  assert.equal(byTime[1], plans[0]);
  assert.equal(byTime[0].confirmed, true);
  assert.equal(byTime[0].confirmedBy, "김테스트");
  assert.equal(byTime[0].actual, true);
  assert.deepEqual(planTableRows(plans, actuals, { key: "quantity" }).map(row => row.quantity), ["8", "20", "5440"]);
  assert.equal(plans.length, 1);
  assert.equal(plans[0].confirmed, false);
  assert.equal(actuals[0].actual, undefined);
  assert.equal(actuals[0].confirmed, undefined);
});

test("수동 계획이 없어도 처리 내역을 표시하고 취소나 조회 실패로 빈 경우도 처리한다", () => {
  const { planTableRows } = globalThis.SeungjinMovementPlanControls;
  const completed = [{ time: "06:12", productName: "출고 제품", boxes: "15" }];
  const manual = [{ id: "a", time: "", productName: "수동 제품" }];
  assert.equal(planTableRows([], completed)[0].boxes, "15");
  assert.deepEqual(planTableRows(manual, completed).map(row => row.productName), ["수동 제품", "출고 제품"]);
  assert.deepEqual(planTableRows(manual, undefined), manual);
  assert.deepEqual(planTableRows([], []), []);
});
