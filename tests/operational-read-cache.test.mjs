import { strict as assert } from "node:assert";
import test from "node:test";
import { createOperationalReadCache } from "../supabase/functions/seungjin-dev-gateway/operational-read-cache.js";

test("purchase-order reads share one calculation per version and skip it when the caller already has that version", async () => {
  let version = 71;
  let scans = 0;
  const cache = createOperationalReadCache();
  const args = { readVersion: async () => version, readSnapshot: async () => ({ purchaseOrders: [++scans] }) };

  const first = await Promise.all([cache.purchaseOrders(args), cache.purchaseOrders(args)]);
  assert.deepEqual(first, [{ purchaseOrders: [1], stateVersion: 71 }, { purchaseOrders: [1], stateVersion: 71 }]);
  assert.deepEqual(await cache.purchaseOrders({ ...args, knownVersion: 71 }), { stateVersion: 71, unchanged: true });
  version++;
  assert.deepEqual(await cache.purchaseOrders({ ...args, knownVersion: 71 }), { purchaseOrders: [2], stateVersion: 72 });
});

test("backup notifications reuse the daily result until 09:00 KST and respect manual refresh", async () => {
  let time = Date.parse("2026-12-03T09:10:00+09:00");
  let calls = 0;
  const cache = createOperationalReadCache({ now: () => time });
  const args = { readSnapshot: async () => ++calls };

  assert.deepEqual(await Promise.all([cache.backupNotifications(args), cache.backupNotifications(args)]), [1, 1]);
  time = Date.parse("2026-12-03T17:00:00+09:00");
  assert.equal(await cache.backupNotifications(args), 1);
  assert.equal(await cache.backupNotifications({ ...args, force: true }), 2);
  time = Date.parse("2026-12-04T08:59:59+09:00");
  assert.equal(await cache.backupNotifications(args), 2);
  time = Date.parse("2026-12-04T09:00:00+09:00");
  assert.equal(await cache.backupNotifications(args), 3);
});

test("failed reads can retry without caching an error", async () => {
  const cache = createOperationalReadCache();
  const readVersion = async () => 80;
  const readSnapshot = async () => { throw Error("database unavailable"); };
  await assert.rejects(cache.purchaseOrders({readVersion, readSnapshot}));
  assert.deepEqual(await cache.purchaseOrders({readVersion, readSnapshot: async () => ({ purchaseOrders: [] })}),
    {stateVersion: 80, purchaseOrders: []});
});
