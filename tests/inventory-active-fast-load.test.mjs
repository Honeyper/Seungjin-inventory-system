import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { readInventoryDelta } from "../supabase/functions/seungjin-dev-gateway/inventory-incremental.js";
import { buildInventoryDashboard } from "../supabase/functions/seungjin-dev-gateway/state-engine.js";
import { adminSource, loadFunctions } from "./helpers/frontend-runtime.mjs";

const migrationSql = fs.readFileSync(
  new URL("../supabase/migrations/20261228162000_optimize_active_inventory_reads.sql", import.meta.url),
  "utf8"
);
const gatewaySource = fs.readFileSync(
  new URL("../supabase/functions/seungjin-dev-gateway/index.ts", import.meta.url),
  "utf8"
);

test("active inventory migration defines partial active index, delta lookup indexes, and service_role RPC", () => {
  assert.match(migrationSql, /create index if not exists dev_inventory_boxes_active_inbounds_idx/i);
  assert.match(migrationSql, /create index if not exists dev_sheet_outbox_state_version_idx/i);
  assert.match(migrationSql, /create index if not exists dev_inventory_boxes_product_id_idx/i);
  assert.match(migrationSql, /create index if not exists dev_inventory_records_product_id_idx/i);
  assert.match(migrationSql, /create or replace function public\.read_dev_active_inventory_snapshot_bytes\(\)/i);
  assert.match(migrationSql, /revoke execute on function public\.read_dev_active_inventory_snapshot_bytes\(\) from public, anon, authenticated/i);
  assert.match(migrationSql, /grant execute on function public\.read_dev_active_inventory_snapshot_bytes\(\) to service_role/i);
  assert.match(gatewaySource, /payload\.inventoryScope === "active"/);
  assert.match(gatewaySource, /rpc\/read_dev_active_inventory_snapshot_bytes/);
});

test("cold inventory view load uses active scope first and hydrates full history in background", async () => {
  const calls = [];
  const applied = [];
  const cached = [];
  const state = {
    activeView: "inventory",
    inventoryLoaded: false,
    inventoryScope: "full",
    inventoryStateVersion: null,
    inventoryQrStatusVersion: null,
    showCompletedInventory: false
  };
  let hydrated = 0;
  const app = loadFunctions(adminSource, ["loadInventoryDashboardRequest"], {
    state,
    refreshInventoryConfirmationStatus() {},
    readAdminLargeCache: async () => null,
    renderInventoryLoading() {},
    renderShippingLoading() {},
    window: { SeungjinDataGateway: { canRead: () => true } },
    requestApi: async (action, payload) => {
      calls.push({ action, payload });
      return { rows: [{ managementId: "IN1" }], stateVersion: 42, qrStatusVersion: "qr42", inventoryScope: "active" };
    },
    applyInventoryDashboardResult(result) { applied.push(result); },
    hydrateFullInventoryDashboardInBackground() { hydrated += 1; return Promise.resolve(true); },
    writeAdminLargeCache(_key, value) { cached.push(value); },
    showToast() {}
  });

  assert.equal(await app.loadInventoryDashboardRequest(false), true);
  assert.deepEqual(
    JSON.parse(JSON.stringify(calls)),
    [{ action: "getInventoryDashboard", payload: { inventoryScope: "active" } }]
  );
  assert.equal(applied.length, 1);
  assert.equal(applied[0].inventoryScope, "active");
  assert.equal(hydrated, 1);
  assert.equal(cached.length, 0, "partial active snapshot must not overwrite full IndexedDB cache");
});

test("applyInventoryDashboardResult skips shipping table render while viewing inventory", () => {
  let shippingRenders = 0;
  let inventoryFilters = 0;
  const state = { activeView: "inventory", inventoryLoaded: false, inventoryScope: "full" };
  const app = loadFunctions(adminSource, ["applyInventoryDashboardResult"], {
    state,
    normalizeInventoryRows: (rows) => rows,
    applyMasterFinalProcess: (row) => row,
    renderInventorySummary() {},
    buildInventoryAttentionSummary: () => ({}),
    renderInventoryFilterOptions() {},
    buildInventoryFilterOptions: () => ({}),
    renderInventoryBars() {},
    inventoryLocationBoxBars: null,
    inventoryLocationQuantityBars: null,
    applyInventoryFilters() { inventoryFilters += 1; },
    renderShippingTable() { shippingRenders += 1; },
    refreshOpenInventoryAttentionList() {}
  });

  app.applyInventoryDashboardResult({ rows: [], stateVersion: 10, inventoryScope: "active" });
  assert.equal(inventoryFilters, 1);
  assert.equal(shippingRenders, 0);
  assert.equal(state.inventoryScope, "active");

  state.activeView = "shipping";
  app.applyInventoryDashboardResult({ rows: [], stateVersion: 10, inventoryScope: "full" });
  assert.equal(shippingRenders, 1);
  assert.equal(state.inventoryScope, "full");
});

test("readInventoryDelta skips product and PO no-op actions without forcing full reload", async () => {
  const paths = [];
  const db = async (path) => {
    paths.push(path);
    if (path.startsWith("dev_sheet_outbox?")) {
      return [
        { state_version: 11, action: "createProduct", product_id: null },
        { state_version: 12, action: "updatePurchaseOrder", product_id: null },
        { state_version: 13, action: "createPurchaseOrder", product_id: "P1" }
      ];
    }
    if (path.startsWith("dev_inbounds?")) {
      return [{ management_id: "IN1", product_id: "P1", qr_generated_count: 1 }];
    }
    throw new Error(`Unexpected full table query: ${path}`);
  };
  const build = (records, boxes, products, qr) =>
    buildInventoryDashboard(records, boxes, products, new Date("2026-12-28T00:00:00Z"), qr);

  const delta = await readInventoryDelta(
    { deltaSinceVersion: 10 },
    { stateVersion: 13, qrStatusVersion: "qr13" },
    db,
    build
  );
  assert.ok(delta);
  assert.deepEqual(delta.inventoryDelta, { fromVersion: 10, productIds: [] });
  assert.equal(delta.stateVersion, 13);
  assert.equal(paths.length, 2, "only outbox and qrInbounds should be queried for no-op versions");
});
