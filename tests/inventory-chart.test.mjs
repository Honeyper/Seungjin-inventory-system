import test from "node:test";
import assert from "node:assert/strict";
import { adminSource, loadFunctions } from "./helpers/frontend-runtime.mjs";

const { renderInventoryBars } = loadFunctions(adminSource, ["renderInventoryBars", "formatNumber", "escapeHtml"]);

function chart(values, unit = "box") {
  const container = {};
  const stats = values.map((value, i) => ({ label: "창고" + i, value }));
  renderInventoryBars(container, stats, unit);
  return container.innerHTML;
}

test("location chart shows absolute counts and shares of all stock, scaling bars to the peak", () => {
  const html = chart([3000, 1000], "ea");
  assert.match(html, /pathLength="100" stroke-dasharray="75 100"/);
  assert.match(html, /<strong>75%<\/strong>/);
  assert.match(html, /<small>3,000 ea<\/small>/);
  assert.match(html, /tabindex="0"\s+aria-label="창고1 1,000 ea, 25%"/);
  assert.match(html, /width:33\.33/);
  assert.match(html, /<b>25%<\/b><em>1,000 ea<\/em>/);
});

test("eight locations stay separate, nine or more fold into seven plus the remainder", () => {
  assert.match(chart(Array(8).fill(1)), /창고7/);
  const html = chart(Array(10).fill(1));
  assert.equal((html.match(/<li /g) || []).length, 8);
  assert.doesNotMatch(html, /창고7/);
  assert.match(html, /기타 3 box, 30%/);
  assert.match(html, /stroke-dasharray="10 100"/);
  assert.match(html, /<strong>10%<\/strong>/);
  assert.equal((html.match(/width:100%/g) || []).length, 1);
});

test("missing stock clears stale charts and tiny positive amounts do not appear as zero", () => {
  for (const values of [[], [0, 0]]) {
    assert.match(chart(values), /집계할 재고 데이터가 없습니다/);
  }
  assert.match(chart([10000, 1]), /&lt;0\.1%/);
  assert.match(chart([1, 0]), /width:0%/);
});

test("location names are escaped in the summary, labels and tooltips", () => {
  const container = {};
  renderInventoryBars(container, [{label: 'A"><img>', value: 12}], "box");
  assert.doesNotMatch(container.innerHTML, /<img/);
  assert.match(container.innerHTML, /A&quot;&gt;&lt;img&gt;/);
});
