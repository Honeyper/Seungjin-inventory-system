import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import {
  buildSheetBackupNotifications,
  getSeoulDateKey
} from "../supabase/functions/seungjin-dev-gateway/backup-notifications.js";

const adminSource = fs.readFileSync(new URL("../frontend/admin.js", import.meta.url), "utf8");
const adminHtml = fs.readFileSync(new URL("../frontend/admin.html", import.meta.url), "utf8");
const adminStyles = fs.readFileSync(new URL("../frontend/styles.css", import.meta.url), "utf8");
const gatewaySource = fs.readFileSync(new URL("../frontend/supabase-gateway.js", import.meta.url), "utf8");
const edgeSource = fs.readFileSync(new URL("../supabase/functions/seungjin-dev-gateway/index.ts", import.meta.url), "utf8");
const boundedSyncMigration = fs.readFileSync(
  new URL("../supabase/migrations/20260903030000_bound_sheet_sync_batches.sql", import.meta.url),
  "utf8"
);
const singleItemSyncMigration = fs.readFileSync(
  new URL("../supabase/migrations/20260903031500_drain_sheet_sync_one_item_at_a_time.sql", import.meta.url),
  "utf8"
);
const largeAttachmentMigration = fs.readFileSync(
  new URL("../supabase/migrations/20260903033000_stream_large_sheet_sync_attachments.sql", import.meta.url),
  "utf8"
);

test("서울 날짜를 기준으로 아직 실행하지 않은 당일 백업은 알림에서 제외한다", () => {
  const result = buildSheetBackupNotifications([
    { id: 1, business_date: "2026-09-01", action: "createInbound", status: "synced", attempts: 1, synced_at: "2026-09-01T11:12:00Z" },
    { id: 2, business_date: "2026-09-02", action: "createInbound", status: "pending", attempts: 0 }
  ], new Date("2026-09-02T04:00:00Z"));

  assert.equal(getSeoulDateKey("2026-09-01T15:30:00Z"), "2026-09-02");
  assert.equal(result.notifications.length, 1);
  assert.equal(result.notifications[0].businessDate, "2026-09-01");
  assert.equal(result.notifications[0].status, "success");
});

test("당일에 이미 백업한 건 이후 새로 쌓인 작업을 실패로 집계하지 않는다", () => {
  const rows = [
    { id: 1, business_date: "2026-12-03", status: "synced", attempts: 1 },
    { id: 2, business_date: "2026-12-03", status: "pending", attempts: 0 }
  ];
  const today = new Date("2026-12-03T06:00:00Z");
  assert.equal(buildSheetBackupNotifications(rows, today).notifications[0].status, "pending");
  assert.equal(buildSheetBackupNotifications(rows, new Date("2026-12-04T06:00:00Z")).notifications[0].status, "failed");
  rows[1].status = "failed";
  rows[1].attempts = 1;
  assert.equal(buildSheetBackupNotifications(rows, today).notifications[0].status, "failed");
});

test("실패 백업은 작업 종류와 대상, 오류 원인을 항목별로 제공한다", () => {
  const result = buildSheetBackupNotifications([
    { id: 10, business_date: "2026-09-01", action: "createInbound", status: "synced", attempts: 1, synced_at: "2026-09-01T11:10:00Z" },
    {
      id: 11,
      business_date: "2026-09-01",
      action: "updateShippingStatus",
      status: "failed",
      attempts: 2,
      management_id: "IN-260901-ANP-0001-001",
      product_name: "테스트 제품",
      product_id: "ANP-0001",
      last_error: "이미 출고완료 상태입니다."
    }
  ], new Date("2026-09-02T04:00:00Z"));

  const notification = result.notifications[0];
  assert.equal(notification.status, "failed");
  assert.equal(notification.syncedCount, 1);
  assert.equal(notification.issueCount, 1);
  assert.deepEqual(notification.issues[0], {
    id: 11,
    action: "updateShippingStatus",
    actionLabel: "출고 상태 변경",
    itemLabel: "IN-260901-ANP-0001-001 · 테스트 제품 · ANP-0001",
    status: "failed",
    statusLabel: "실패",
    message: "이미 출고완료 상태입니다."
  });
});

test("재시도 결과가 바뀌면 알림 서명도 바뀐다", () => {
  const failed = buildSheetBackupNotifications([
    { id: 1, business_date: "2026-09-01", action: "createInbound", status: "failed", attempts: 1, last_error: "실패" }
  ], new Date("2026-09-02T04:00:00Z")).notifications[0];
  const synced = buildSheetBackupNotifications([
    { id: 1, business_date: "2026-09-01", action: "createInbound", status: "synced", attempts: 2, synced_at: "2026-09-02T04:10:00Z" }
  ], new Date("2026-09-02T04:20:00Z")).notifications[0];

  assert.equal(failed.status, "failed");
  assert.equal(synced.status, "success");
  assert.notEqual(failed.signature, synced.signature);
});

test("관리자 알림 버튼은 백업 결과 API, 읽음 표시, 실패 상세를 연결한다", () => {
  assert.match(adminHtml, /id="backupNotificationButton"/);
  assert.match(adminHtml, /id="backupNotificationBadge"/);
  assert.match(adminHtml, /id="backupNotificationPanel"/);
  assert.match(adminHtml, /styles\.css\?v=(?:20260918-audit-bulk-v1|20260918-inventory-detail-layout-v1|20260918-audit-unconfirmed-list-v1|20260918-audit-list-refresh-v1|20260917-login-server-recovery-v1|20260917-audit-zero-quantity-v1|20260917-audit-partial-stock-v1|20260917-audit-eligible-status-v1|20260917-inventory-list-sort-v1|20260917-product-list-sort-v1|20260917-product-detail-layout-v1|20260917-product-hourly-rate-v1|20260917-audit-card-drag-v1|20260916-audit-confirm-all-v1|20260916-order-column-sort-v1|20260916-order-column-filters-v1|20260916-order-complete-label-v1|20260916-product-column-widths-v1|20260916-label-treatment-visibility-v1|20260916-myeongsin-client-v1|20260916-label-process-v1|20260916-pc-inventory-confirm-v1|20260915-inbound-defect-upload-v1|20260915-production-print-fix-v1|20260915-order-actions-menu-v1|20260914-shipping-status-sync-v1|20260914-order-manual-completion-v1|20260911-(?:production-plan-(?:width|rows)|print-page-isolation|inventory-audit-search|production-plan-delete|production-capacity|production-inputs|remainder-save)-v1|20260910-(?:invoice-preview-clear|update-history|notification-scroll-v3|production-plan-tabs-v1|production-plan-product-v[23]|production-plan-detail-v[1234]))-(?:dev|prd)/);
  assert.match(gatewaySource, /"getSheetBackupNotifications"/);
  assert.match(adminSource, /requestApi\("getSheetBackupNotifications"\)/);
  assert.match(adminSource, /BACKUP_NOTIFICATION_READ_KEY/);
  assert.match(adminSource, /실패·미반영 항목/);
  assert.match(adminSource, /BACKUP_NOTIFICATION_POLL_MS = 5 \* 60 \* 1000/);
});

test("관리자 알림 패널은 백업 알림과 날짜별 업데이트 내역을 탭으로 제공한다", () => {
  assert.match(adminHtml, /id="backupNotificationsTab"/);
  assert.match(adminHtml, /id="updateHistoryTab"/);
  assert.match(adminHtml, /id="backupNotificationsTabPanel"/);
  assert.match(adminHtml, /id="updateHistoryTabPanel"/);
  assert.match(adminSource, /const SYSTEM_UPDATE_HISTORY = \[/);
  assert.match(adminSource, /date: "2026-09-10"/);
  assert.match(adminSource, /date: "2026-09-01"/);
  assert.match(adminSource, /date: "2026-09-02"/);
  assert.match(adminSource, /function setBackupNotificationTab\(tabName\)/);
  assert.match(adminSource, /renderSystemUpdateHistory\(\)/);
  assert.match(adminStyles, /\.backup-notification-list\s*\{[\s\S]*?grid-auto-rows: max-content;/);
  assert.match(adminStyles, /\.backup-notification-list\s*\{[\s\S]*?overflow-y: auto;/);
});

test("백업 알림 기본 조회는 대용량 첨부 payload를 읽지 않고 미반영 항목만 상세 조회한다", () => {
  assert.match(edgeSource, /const summarySelect = \[/);
  assert.match(edgeSource, /const summary = buildSheetBackupNotifications\(rows, new Date\(\)\)/);
  assert.match(edgeSource, /if \(!issueIds\.length\) return summary/);
  assert.match(edgeSource, /const issueSelect = \[/);
  assert.match(edgeSource, /id=in\.\(\$\{ids\}\)/);
  assert.match(edgeSource, /issueDetailsById/);
});

test("야간 백업은 요청 제한 시간을 넘지 않도록 한 건씩 나누어 반복 실행한다", () => {
  assert.match(edgeSource, /const maxBatches = 1;/);
  assert.match(edgeSource, /p_limit: 1/);
  assert.match(boundedSyncMigration, /'10-59\/5 11 \* \* \*'/);
  assert.match(singleItemSyncMigration, /'10-58\/2 11 \* \* \*'/);
  assert.match(singleItemSyncMigration, /'\*\/2 12-20 \* \* \*'/);
  assert.match(singleItemSyncMigration, /'0 21 \* \* \*'/);
});

test("4MB를 넘는 거래명세서는 작은 조각으로 읽어 원본 길이를 검증한 뒤 백업한다", () => {
  assert.match(largeAttachmentMigration, /length\(coalesce\(p_payload #>> '\{invoiceFile,data\}', ''\)\) > 4000000/);
  assert.match(largeAttachmentMigration, /read_dev_sheet_outbox_invoice_chunk/);
  assert.match(edgeSource, /SHEET_SYNC_ATTACHMENT_CHUNK_SIZE = 750_000/);
  assert.match(edgeSource, /invoiceData\.length !== expectedLength/);
  assert.match(edgeSource, /items: replayItems/);
});
