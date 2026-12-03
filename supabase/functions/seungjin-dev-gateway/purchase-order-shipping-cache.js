import { totalShippedByProduct } from "./purchase-order-shipping.js";

const prefix = "purchase-order-shipping:v1:";

function encodeTotals(products) {
  return JSON.stringify([...(products || [])].sort(([left], [right]) => left.localeCompare(right)));
}

function storedTotals(db, ids) {
  return db.prepare(
    "SELECT key, value FROM cf_metadata WHERE key IN (SELECT ?1 || value FROM json_each(?2))"
  ).bind(prefix, JSON.stringify(ids)).all();
}

export async function readPurchaseOrderShippingTotals(db, version, managementIds, readHistory) {
  if (!managementIds.length) return new Map();
  const { results } = await storedTotals(db, managementIds);
  const totals = new Map(results.map(({ key, value }) => [key.slice(prefix.length), new Map(JSON.parse(value))]));
  const missing = managementIds.filter(id => !totals.has(id));
  if (!missing.length) return totals;

  const initial = await readHistory(missing);
  const entries = missing.map(id => [prefix + id, encodeTotals(initial.get(id))]);
  // Persist empty summaries too. The version check prevents caching a concurrent shipment's old total.
  await db.prepare(
    `INSERT INTO cf_metadata(key, value)
     SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]')
     FROM json_each(?1)
     WHERE (SELECT version FROM dev_state WHERE singleton = 1) = ?2
     ON CONFLICT(key) DO NOTHING`
  ).bind(JSON.stringify(entries), version).run();
  for (const id of missing) totals.set(id, initial.get(id) || new Map());
  return totals;
}

function summarize(rows) {
  return totalShippedByProduct(rows.map(row => ({
    box_id: row.box_id,
    management_id: row.management_id,
    product_id: row.product_id,
    quantity: row.data?.quantity,
    raw_status: row.data?.rawStatus,
    status: row.data?.status,
    shipping_type: row.data?.shippingType
  })));
}

export function purchaseOrderShippingWrites(db, before, after) {
  const previous = summarize(before);
  const current = summarize(after);
  const ids = new Set([...previous.keys(), ...current.keys()]);
  const entries = [];
  for (const id of ids) {
    const next = encodeTotals(current.get(id));
    if (next !== encodeTotals(previous.get(id))) entries.push([prefix + id, next]);
  }
  if (!entries.length) return [];
  return [db.prepare(
    `INSERT INTO cf_metadata(key, value)
     SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]')
     FROM json_each(?1) WHERE 1
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).bind(JSON.stringify(entries))];
}
