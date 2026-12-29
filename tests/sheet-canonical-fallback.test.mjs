import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { stripTypeScriptTypes } from "node:module";
import { loadFunctions } from "./helpers/frontend-runtime.mjs";

const gateway = stripTypeScriptTypes(
  fs.readFileSync(new URL("../supabase/functions/seungjin-dev-gateway/index.ts", import.meta.url), "utf8")
);

test("collectCanonicalBackupTargets collects managementIds, orderIds, and productIds across failed action shapes", () => {
  const c = loadFunctions(gateway, [
    "hasPendingDriveAttachment",
    "collectCanonicalBackupTargets",
    "shouldUseDirectCanonicalBackup"
  ]);

  assert.deepEqual(
    JSON.parse(JSON.stringify(c.collectCanonicalBackupTargets({
      action: "adjustMissingInventory",
      payload: {
        confirmedBoxes: [{ managementId: "IN-1" }, { managementId: "IN-2" }],
        adjustments: [{ managementId: "IN-2" }, { managementId: "IN-3" }]
      }
    }))),
    { managementIds: ["IN-1", "IN-2", "IN-3"], orderIds: [], productIds: [] }
  );

  assert.deepEqual(
    JSON.parse(JSON.stringify(c.collectCanonicalBackupTargets({
      action: "createPurchaseOrder",
      payload: { purchaseOrderId: "" },
      canonical_result: { purchaseOrderId: "PO-261208-KR-0055-002" }
    }))),
    { managementIds: [], orderIds: ["PO-261208-KR-0055-002"], productIds: [] }
  );

  assert.equal(
    c.shouldUseDirectCanonicalBackup({
      action: "updatePurchaseOrder",
      payload: { purchaseOrderId: "PO-1", completionAction: "setPriority" }
    }),
    true
  );
  assert.equal(
    c.shouldUseDirectCanonicalBackup({
      action: "saveShippingInspection",
      payload: { managementId: "IN-1", defectFiles: [] }
    }),
    true
  );
  assert.equal(
    c.shouldUseDirectCanonicalBackup({
      action: "saveShippingInspection",
      payload: { managementId: "IN-1", defectFiles: [{ name: "a.jpg", data: "base64..." }] }
    }),
    false
  );
});
