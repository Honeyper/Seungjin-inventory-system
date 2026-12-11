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
