import test from "node:test";
import assert from "node:assert/strict";
import {
  claimErpSyncRequest,
  completeErpSyncRequest,
  createErpSyncRequest,
  getErpSyncRequestStatus,
  normalizeCompanyCode,
  normalizeIsoDate,
  parseIntegerQuantity,
  parseJeonghunPodaHtml,
  upsertErpOrdersBatch,
  linkErpOrderPurchaseOrder,
  readErpOrders
} from "../supabase/functions/seungjin-dev-gateway/erp-orders.js";

test("normalizeCompanyCode and normalizeIsoDate handle all 3 ERP formats", () => {
  assert.equal(normalizeCompanyCode("정훈"), "jeonghun");
  assert.equal(normalizeCompanyCode("(주)케이알"), "kr");
  assert.equal(normalizeCompanyCode("(주)장업시스템"), "jangup");

  assert.equal(normalizeIsoDate("2026-11-27"), "2026-11-27");
  assert.equal(normalizeIsoDate("20261229"), "2026-12-29");
  assert.equal(normalizeIsoDate("9/1/2026"), "2026-09-01");
  assert.equal(normalizeIsoDate("2026.10.07"), "2026-10-07");
  assert.equal(normalizeIsoDate(""), "");

  assert.equal(parseIntegerQuantity("16,090"), 16090);
  assert.equal(parseIntegerQuantity("500.0"), 500);
  assert.equal(parseIntegerQuantity(""), 0);
});

test("parseJeonghunPodaHtml extracts normalized rows, photo fileId, and pagination", () => {
  const sampleHtml = `
    <div>[ 1 / 2 ] 5건</div>
    <table class="table-list">
      <tr>
        <td><input type="checkbox" id="PODA_chk_254385" /></td>
        <td><span class="table-head-value" id="254385_num_value">5</span></td>
        <td><img src="/file.do?action=thumb&id=99123&type=.jpg" /></td>
        <td></td>
        <td><span class="table-head-value" id="254385_sujuNum_value">261127-06</span></td>
        <td><span class="table-head-value" id="254385_orderDate_value">2026-11-27</span></td>
        <td><span class="table-head-value" id="254385_preProcessOrderRequestDeliveryDate_value">2026-12-24</span></td>
        <td><span class="table-head-value" id="254385_requestDeliveryDate_value">2026-12-29</span></td>
        <td><span class="table-head-value" id="254385_processType_value">인쇄</span></td>
        <td><span class="table-head-value" id="254385_sujuProductName_value">티르티르무드글라이더립앤블러쉬스틱#05멀베리포션 - 용기2</span></td>
        <td><span class="table-head-value" id="254385_shareProductName_value"></span></td>
        <td><span class="table-head-value" id="254385_partName_value">용기</span></td>
        <td><span class="table-head-value" id="254385_standard_value">PN200 타겟색상1도</span></td>
        <td><span class="table-head-value" id="254385_isConfirm_value">확인</span></td>
        <td><span class="table-head-value" id="254385_quantity_value">16,090</span></td>
        <td><span class="table-head-value" id="254385_completeQuantity_value"></span></td>
        <td><span class="table-head-value" id="254385_remainQuantity_value">16,090</span></td>
        <td><span class="table-head-value" id="254385_lastIpgoDate_value"></span></td>
        <td><span class="table-head-value" id="254385_personInCharge_value">홍길동</span></td>
        <td><span class="table-head-value" id="254385_nextProcessCompanyName_value">승진</span></td>
        <td>공정메모</td>
        <td><span class="table-head-value" id="254385_description_value">발주메모</span></td>
      </tr>
    </table>
  `;
  const parsed = parseJeonghunPodaHtml(sampleHtml);
  assert.equal(parsed.currentPage, 1);
  assert.equal(parsed.totalPages, 2);
  assert.equal(parsed.rows.length, 1);
  const row = parsed.rows[0];
  assert.equal(row.orderKey, "jeonghun:254385");
  assert.equal(row.companyCode, "jeonghun");
  assert.equal(row.externalOrderNo, "261127-06");
  assert.equal(row.orderDate, "2026-11-27");
  assert.equal(row.expectedInboundDate, "2026-12-24");
  assert.equal(row.dueDate, "2026-12-29");
  assert.equal(row.processName, "인쇄");
  assert.equal(row.orderQuantity, 16090);
  assert.equal(row.remainingQuantity, 16090);
  assert.equal(row.fileId, "99123");
  assert.match(row.note, /PN200 타겟색상1도/);
  assert.match(row.note, /공정메모/);
  assert.match(row.note, /발주메모/);
});

test("upsertErpOrdersBatch preserves linked PO and marks removed rows inactive", async () => {
  const ordersDb = new Map([
    ["jeonghun:1", {
      order_key: "jeonghun:1",
      company_code: "jeonghun",
      company_name: "(주)정훈",
      linked_purchase_order_id: "PO-100",
      linked_purchase_order_round: "JH-261127-001-01",
      linked_at: "2026-12-01T00:00:00Z",
      photo_url: "data:image/jpeg;base64,AAA",
      is_active: true
    }],
    ["jeonghun:2", {
      order_key: "jeonghun:2",
      company_code: "jeonghun",
      company_name: "(주)정훈",
      linked_purchase_order_id: "",
      linked_purchase_order_round: "",
      linked_at: null,
      photo_url: "",
      is_active: true
    }]
  ]);
  const syncRunsDb = new Map();

  const databaseRows = async (path) => {
    if (path.startsWith("seungjin_erp_orders")) {
      return [...ordersDb.values()].filter((r) => !path.includes("is_active=eq.true") || r.is_active);
    }
    if (path.startsWith("seungjin_erp_sync_runs")) {
      return [...syncRunsDb.values()];
    }
    return [];
  };

  const databaseRequest = async (path, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : null;
    if (path.startsWith("seungjin_erp_orders?on_conflict=order_key")) {
      for (const row of body) ordersDb.set(row.order_key, row);
      return null;
    }
    if (path.startsWith("seungjin_erp_orders?order_key=in.")) {
      for (const row of ordersDb.values()) {
        if (path.includes(encodeURIComponent(`"${row.order_key}"`))) {
          Object.assign(row, body);
        }
      }
      return null;
    }
    if (path.startsWith("seungjin_erp_orders?order_key=eq.")) {
      const key = decodeURIComponent(path.split("order_key=eq.")[1].split("&")[0]);
      const row = ordersDb.get(key);
      if (!row) return [];
      Object.assign(row, body);
      return [row];
    }
    if (path.startsWith("seungjin_erp_sync_runs?on_conflict=company_code")) {
      for (const row of body) syncRunsDb.set(row.company_code, row);
      return null;
    }
    return null;
  };

  const res = await upsertErpOrdersBatch({
    databaseRequest,
    databaseRows,
    payload: {
      companyCode: "jeonghun",
      orders: [{
        orderKey: "jeonghun:1",
        externalOrderNo: "261127-06",
        orderDate: "2026-11-27",
        dueDate: "2026-12-29",
        productName: "테스트 제품",
        orderQuantity: 1000,
        remainingQuantity: 1000
      }]
    },
    syncedBy: "Tester"
  });

  assert.equal(res.fetchedCount, 1);
  assert.equal(res.deactivatedCount, 1);
  assert.equal(ordersDb.get("jeonghun:1").linked_purchase_order_id, "PO-100");
  assert.equal(ordersDb.get("jeonghun:1").photo_url, "data:image/jpeg;base64,AAA");
  assert.equal(ordersDb.get("jeonghun:2").is_active, false);

  const linked = await linkErpOrderPurchaseOrder({
    databaseRequest,
    payload: { orderKey: "jeonghun:1", purchaseOrderId: "PO-200", purchaseOrderRound: "JH-261230-001-01" }
  });
  assert.equal(linked.linkedPurchaseOrderId, "PO-200");

  const read = await readErpOrders({ databaseRows, payload: {} });
  assert.equal(read.orders.length, 1);
  assert.equal(read.orders[0].linkedPurchaseOrderRound, "JH-261230-001-01");
  assert.equal(read.syncRuns.length, 3);
});

test("ERP sync request lifecycle creates, claims, completes, and returns status", async () => {
  const reqRows = [];
  const databaseRows = async (path) => {
    if (path.startsWith("seungjin_erp_sync_requests")) {
      if (path.includes("status=in.(pending,running)")) {
        return reqRows.filter((r) => r.status === "pending" || r.status === "running");
      }
      if (path.includes("status=eq.pending")) {
        return reqRows.filter((r) => r.status === "pending");
      }
      if (path.includes("id=eq.")) {
        const id = decodeURIComponent(path.split("id=eq.")[1].split("&")[0]);
        return reqRows.filter((r) => r.id === id);
      }
    }
    return [];
  };
  const databaseRequest = async (path, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : null;
    if (path === "seungjin_erp_sync_requests" && init.method === "POST") {
      const row = { id: "req-1", ...body[0] };
      reqRows.push(row);
      return [row];
    }
    if (path.startsWith("seungjin_erp_sync_requests?id=eq.") && init.method === "PATCH") {
      const id = decodeURIComponent(path.split("id=eq.")[1].split("&")[0]);
      const row = reqRows.find((r) => r.id === id);
      if (!row) return [];
      Object.assign(row, body);
      return [row];
    }
    return null;
  };

  const created = await createErpSyncRequest({
    databaseRequest,
    databaseRows,
    payload: { companyCode: "all" },
    requestedBy: "Admin"
  });
  assert.equal(created.requestId, "req-1");
  assert.equal(created.status, "pending");

  const claimed = await claimErpSyncRequest({ databaseRequest, databaseRows });
  assert.equal(claimed.request.requestId, "req-1");

  const completed = await completeErpSyncRequest({
    databaseRequest,
    payload: { requestId: "req-1", status: "done", summary: { counts: { jeonghun: 4, kr: 21, jangup: 46 } } }
  });
  assert.equal(completed.status, "done");

  const status = await getErpSyncRequestStatus({ databaseRows, payload: { requestId: "req-1" } });
  assert.equal(status.status, "done");
  assert.equal(status.summary.counts.jangup, 46);
  assert.ok(Array.isArray(status.orders));
});
