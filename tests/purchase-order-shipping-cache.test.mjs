import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { purchaseOrderShippingWrites, readPurchaseOrderShippingTotals } from "../supabase/functions/seungjin-dev-gateway/purchase-order-shipping-cache.js";
import { totalShippedByProduct } from "../supabase/functions/seungjin-dev-gateway/purchase-order-shipping.js";

function openDatabase() {
  const raw = new DatabaseSync(":memory:");
  raw.exec(`
    CREATE TABLE dev_state (singleton INTEGER PRIMARY KEY, version INTEGER);
    INSERT INTO dev_state VALUES (1, 1);
    CREATE TABLE cf_metadata (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE dev_inventory_boxes (box_id TEXT PRIMARY KEY, management_id TEXT, product_id TEXT, data TEXT);
    CREATE TABLE dev_inbounds (record_key TEXT, management_id TEXT, product_id TEXT, data TEXT);
    CREATE TABLE dev_inventory_records (product_id TEXT);
    CREATE TABLE cf_product_management (management_id TEXT);
    CREATE TABLE cf_inventory_parts (management_id TEXT, product_id TEXT, record_key TEXT, part_index INTEGER);
    CREATE TABLE dev_sheet_outbox (business_date TEXT, id INTEGER);
  `);
  raw.exec(readFileSync(new URL("../cloudflare/migrations/0007_operational_reads.sql", import.meta.url), "utf8"));
  return {
    raw,
    prepare(sql) {
      const statement = raw.prepare(sql);
      return { bind: (...args) => ({ all: () => ({ results: statement.all(...args) }), run: () => statement.run(...args) }) };
    }
  };
}

const box = (status, quantity) => ({
  box_id: "B1", management_id: "IN1", product_id: "P1", data: { rawStatus: status, quantity }
});

test("historical totals are initialized once, including inbounds without a shipment", async () => {
  const db = openDatabase();
  const historyReads = [];
  const readHistory = ids => {
    historyReads.push(ids);
    return totalShippedByProduct([
      { box_id: "B1", management_id: "IN1", product_id: "P1", raw_status: "출고 완료", quantity: "1,200 ea" },
      { box_id: "B2", management_id: "IN1", product_id: "P1", status: "출고완료", quantity: 500, shipping_type: "반출" },
    ]);
  };

  const lookup = version => readPurchaseOrderShippingTotals(db, version, ["IN1", "IN2"], readHistory);
  assert.equal((await lookup(1)).get("IN1").get("P1"), 1200);
  db.raw.exec("UPDATE dev_state SET version = 2");
  assert.deepEqual(await lookup(2), new Map([["IN1", new Map([["P1", 1200]])], ["IN2", new Map()]]));
  assert.deepEqual(historyReads, [["IN1", "IN2"]]);
});

test("a shipping change and its cancellation update the stored total in the same transaction", async () => {
  const db = openDatabase();
  const before = box("보관", 1200);
  const shipped = box("출고완료", 1200);
  db.raw.prepare("INSERT INTO dev_inventory_boxes VALUES (?, ?, ?, ?)").run("B1", "IN1", "P1", JSON.stringify(before.data));
  const lookup = version => readPurchaseOrderShippingTotals(db, version, ["IN1"], () => { throw Error("unexpected box scan"); });
  const update = (prior, next, version) => {
    db.raw.exec("BEGIN");
    db.raw.prepare("UPDATE dev_inventory_boxes SET data = ? WHERE box_id = 'B1'").run(JSON.stringify(next.data));
    for (const statement of purchaseOrderShippingWrites(db, [prior], [next])) statement.run();
    db.raw.prepare("UPDATE dev_state SET version = ?").run(version);
    db.raw.exec("COMMIT");
  };

  update(before, shipped, 2);
  assert.equal((await lookup(2)).get("IN1").get("P1"), 1200);
  assert.equal(purchaseOrderShippingWrites(db, [shipped], [{ ...shipped, storage: "B" }]).length, 0);
  update(shipped, before, 3);
  assert.deepEqual((await lookup(3)).get("IN1"), new Map());

  db.raw.prepare("UPDATE dev_inventory_boxes SET data = ? WHERE box_id = 'B1'").run(JSON.stringify(shipped.data));
  assert.equal(db.raw.prepare("SELECT count(*) AS n FROM cf_metadata").get().n, 0);
});

test("a concurrent change prevents saving historical totals based on an older version", async () => {
  const db = openDatabase();
  await readPurchaseOrderShippingTotals(db, 1, ["IN1"], () => {
    db.raw.exec("UPDATE dev_state SET version = 2");
    return new Map();
  });
  assert.equal(db.raw.prepare("SELECT count(*) AS n FROM cf_metadata").get().n, 0);
});
