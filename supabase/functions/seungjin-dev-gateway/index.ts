import { savedRegistrationRecord } from "./registration-result.js";
import { readInventoryDelta } from "./inventory-incremental.js";
import { compactInventoryDashboard, createJsonResponse } from "./inventory-transport.js";
import { createInventoryReadCache } from "./inventory-read-cache.js";
import { createProductionPlanStaffReader } from "./production-plan-staff-cache.js";
import { compactMobileDashboard } from "./state-engine.js";
import { commonContainerInfo } from "./common-container-shipping.js";
import { readRequestBody, publicError, ValidationError } from "./request-errors.js";
import {
  applyMutation,
  getAdditionalProductionSources,
  getInboundOrderSplitPreview,
  getInboundProductCorrectionImpact,
  getShippedBoxOrderLinks,
  isInboundCancelledBox,
  matchesInventoryBoxQrIdentity,
  ShippingStateConflict,
  buildInventoryDashboard,
  INBOUND_BOX_CONFIGURATION_CONFLICT,
  INVENTORY_ADJUSTMENT_CONFLICT,
  SUPABASE_MUTATION_ACTIONS
} from "./state-engine.js";
import { buildSheetBackupNotifications } from "./backup-notifications.js";
import {
  formatPurchaseOrders,
  readPurchaseOrdersWithShipping,
  readOrderMovements,
  sortOpenCommonContainerOrders,
  totalShippedByOrder
} from "./purchase-order-shipping.js";
import { createOperationalReadCache } from "./operational-read-cache.js";
import { readMovementPlan, readMovementPlanWithActuals, saveMovementPlan } from "./movement-plan.js";
import { deleteFloorPlan, listFloorPlans, readFloorPlan, saveFloorPlan } from "./floor-plan.js";
import { readProductionPlan, saveProductionBaseline, saveProductionPlan } from "./production-plan.js";
import {
  claimErpSyncRequest,
  completeErpSyncRequest,
  createErpSyncRequest,
  getErpSyncRequestStatus,
  linkErpOrderPurchaseOrder,
  readErpOrders,
  syncJeonghunErpOrders,
  upsertErpOrdersBatch
} from "./erp-orders.js";

const operationalReads = createOperationalReadCache();


const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const PROJECT_REF = (() => {
  try {
    return new URL(SUPABASE_URL).hostname.split(".")[0] || "";
  } catch (_error) {
    return "";
  }
})();
const USE_PRODUCTION_TOTALS = PROJECT_REF === "zicvuuzpzcfeeegwhmif";
const APPS_SCRIPT_URLS: Record<string, string> = {
  lponwunagtixddwqkzxx:
    "https://script.google.com/macros/s/AKfycbzSz-9IspdGb_wcAIUVhokQdQR0egaiR5M1sJ9PQVX5pjm_w7-FPU3gaj-cmLwjAvxvsg/exec",
  zicvuuzpzcfeeegwhmif:
    "https://script.google.com/macros/s/AKfycbyPiTM2wEZ5d549g0R8pqLQB2FKE0Hz-7h_GYGfA_MVUq45-F3tTyITbT4A-yJ1ZldOCA/exec"
};
const APPS_SCRIPT_URL = APPS_SCRIPT_URLS[PROJECT_REF] || "";
const SESSION_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_CACHE_TTL_MS = 60 * 1000;
const readInventorySnapshotCached = createInventoryReadCache();
const readActiveInventorySnapshotCached = createInventoryReadCache();
const readProductionPlanStaff = createProductionPlanStaffReader({
  loadSnapshot: async () => (await databaseRows("production_plan_staff_cache?id=eq.staff&select=payload,fetched_at&limit=1"))[0] || null,
  claimRefresh: async () => {
    const started = new Date().toISOString();
    const cutoff = new Date(Date.now() - 3 * 60 * 1000).toISOString();
    const condition = encodeURIComponent(`(refresh_started_at.is.null,refresh_started_at.lt.${cutoff})`);
    const rows = await databaseRequest(`production_plan_staff_cache?id=eq.staff&or=${condition}&select=refresh_started_at`, {
      method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({refresh_started_at:started})
    }) as JsonRecord[];
    return rows?.[0]?.refresh_started_at ? String(rows[0].refresh_started_at) : null;
  },
  saveSnapshot: async (row: JsonRecord, lease: string) => {
    const rows = await databaseRequest(`production_plan_staff_cache?id=eq.staff&refresh_started_at=eq.${encodeURIComponent(lease)}&select=fetched_at`, {
      method:"PATCH",headers:{Prefer:"return=representation"},
      body:JSON.stringify({payload:row.payload,fetched_at:row.fetched_at,refresh_started_at:null})
    }) as JsonRecord[];
    return Boolean(rows?.length);
  },
  fetchSource: async () => {
    const token = await createSheetSyncToken("apps_script",60 * 1000);
    return await fetchAppsScript("getProductionPlanStaff",{token},25000);
  },
  runInBackground: (pending: Promise<unknown>) => {
    const runtime = (globalThis as typeof globalThis & {EdgeRuntime?: {waitUntil?: (promise:Promise<unknown>) => void}}).EdgeRuntime;
    if (runtime?.waitUntil) runtime.waitUntil(pending);
  },
  onError: (error: unknown) => console.error("Staff sheet refresh failed:",error instanceof Error ? error.message : String(error))
});
const FREE_DATABASE_LIMIT_BYTES = 500 * 1024 * 1024;
const ALLOWED_ORIGINS = new Set([
  "https://honeyper.github.io",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
  "http://localhost:8766",
  "http://127.0.0.1:8766"
]);
const CLIENT_SAFE_ERROR_MESSAGES = new Map([
  ["납기 방식을 확인해주세요.", "납기 방식을 확인해주세요."],
  ["일 최소 생산량은 1 이상의 정수로 입력해주세요.", "일 최소 생산량은 1 이상의 정수로 입력해주세요."],
  [INVENTORY_ADJUSTMENT_CONFLICT, INVENTORY_ADJUSTMENT_CONFLICT],
  [
    "동일 제품과 발주 차수가 이미 등록되어 있습니다.",
    "같은 제품에 동일한 발주 차수가 이미 등록되어 있습니다. 기존 발주를 수정하거나 다른 발주 차수를 입력해주세요."
  ],
  [
    INBOUND_BOX_CONFIGURATION_CONFLICT,
    INBOUND_BOX_CONFIGURATION_CONFLICT
  ],
  [
    "총 발주량은 현재 누적 입고량보다 작게 변경할 수 없습니다.",
    "총 발주량을 줄이려면 누적 입고량 이상으로 입력해주세요. 발주명과 다른 정보는 그대로 수정할 수 있습니다."
  ]
]);

type JsonRecord = Record<string, unknown>;
type SnapshotDataset = "products" | "purchase_orders" | "inbounds" | "inventory_dashboard";
type SessionRecord = { user_payload: JsonRecord; expires_at: string };

const sessionCache = new Map<string, { value: SessionRecord; validUntil: number }>();

interface SnapshotDefinition {
  action: string;
  payload: JsonRecord;
  getRecordCount: (data: JsonRecord) => number;
}

const SNAPSHOT_DEFINITIONS: Record<SnapshotDataset, SnapshotDefinition> = {
  products: {
    action: "getProducts",
    payload: {},
    getRecordCount: (data) => Array.isArray(data.products) ? data.products.length : 0
  },
  purchase_orders: {
    action: "getPurchaseOrders",
    payload: {},
    getRecordCount: (data) => Array.isArray(data.purchaseOrders) ? data.purchaseOrders.length : 0
  },
  inbounds: {
    action: "getTodayInbounds",
    payload: { startDate: "2000-01-01", endDate: "2100-12-31" },
    getRecordCount: (data) => Array.isArray(data.inbounds) ? data.inbounds.length : 0
  },
  inventory_dashboard: {
    action: "getInventoryDashboard",
    payload: {},
    getRecordCount: (data) => Array.isArray(data.rows) ? data.rows.length : 0
  }
};

const ACTION_DATASETS: Record<string, SnapshotDataset> = {
  getProducts: "products",
  getPurchaseOrders: "purchase_orders",
  getTodayInbounds: "inbounds",
  getInventoryDashboard: "inventory_dashboard"
};

function getCorsHeaders(request: Request) {
  const origin = request.headers.get("origin") || "";
  const allowedOrigin = ALLOWED_ORIGINS.has(origin) ? origin : "https://honeyper.github.io";
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
    "Vary": "Origin"
  };
}

function jsonResponse(request: Request, body: JsonRecord, status = 200) {
  return createJsonResponse(request, body, status, getCorsHeaders(request));
}

function getNamedKey(environmentName: string, legacyName: string) {
  const encodedKeys = Deno.env.get(environmentName);
  if (encodedKeys) {
    try {
      const keys = JSON.parse(encodedKeys) as Record<string, string>;
      return keys.default || Object.values(keys)[0] || "";
    } catch (_error) {
      return "";
    }
  }
  return Deno.env.get(legacyName) || "";
}

const SUPABASE_SECRET_KEY = getNamedKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
const SUPABASE_PUBLISHABLE_KEY = getNamedKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");

async function databaseRequest(path: string, init: RequestInit = {}) {
  const url = `${SUPABASE_URL}/rest/v1/${path}`;
  const options = {
    ...init,
    headers: {
      apikey: SUPABASE_SECRET_KEY,
      "Content-Type": "application/json",
      ...(init.headers || {})
    }
  };
  const retryDelays = [250, 750, 1750];

  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(url, options);
    if (response.status === 204) return null;
    const body = await response.text();
    if (response.ok) return body ? JSON.parse(body) : null;

    // The Data API rejected routing before executing the request.
    const retryDelay = retryDelays[attempt];
    if (response.status === 400 && body.trim() === "Project not specified." && retryDelay !== undefined) {
      console.warn("Supabase Data API routing rejected; retrying", path.split("?")[0], attempt + 1);
      await new Promise((resolve) => setTimeout(resolve, retryDelay));
      continue;
    }

    const error = new Error(`Database request failed (${response.status}): ${body}`) as Error & {
      status?: number;
      responseText?: string;
    };
    error.status = response.status;
    error.responseText = body;
    throw error;
  }
}

async function databaseRows(path: string) {
  const pageSize = 1000;
  const rows: JsonRecord[] = [];
  let offset = 0;

  while (true) {
    const separator = path.includes("?") ? "&" : "?";
    const page = await databaseRequest(`${path}${separator}limit=${pageSize}&offset=${offset}`) as JsonRecord[];
    rows.push(...page);
    if (page.length < pageSize) return rows;
    offset += pageSize;
  }
}

function buildInboundQrFilters(payload: JsonRecord) {
  const managementId = String(payload.managementId || "").trim();
  const productId = String(payload.productId || "").trim();
  if (!managementId) throw new Error("입고 관리 ID가 필요합니다.");
  return {
    managementId,
    productId,
    query: `management_id=eq.${encodeURIComponent(managementId)}${productId ? `&product_id=eq.${encodeURIComponent(productId)}` : ""}`
  };
}

async function loadInboundQrState(payload: JsonRecord) {
  const { query } = buildInboundQrFilters(payload);
  const [version, inboundRows, boxRows] = await Promise.all([
    loadStateVersion(),
    databaseRows(`dev_inbounds?${query}&select=record_key,management_id,product_id,inbound_date,data`),
    databaseRows(`dev_inventory_boxes?${query}&select=box_id,management_id,product_id,storage,box_number,data&order=box_number.asc`)
  ]);
  return {
    version,
    products: [],
    orders: [],
    inbounds: inboundRows.map((row) => row.data),
    records: [],
    boxes: mapInventoryBoxRows(boxRows)
  };
}

function formatQrQuantity(value: unknown) {
  const matched = String(value ?? "").replaceAll(",", "").match(/-?\d+(?:\.\d+)?/);
  const quantity = matched ? Math.max(0, Math.trunc(Number(matched[0]))) : 0;
  return `${quantity.toLocaleString("en-US")} ea`;
}

function buildBoxQrData(box: JsonRecord) {
  return JSON.stringify({
    t: "SJ_BOX",
    b: String(box.boxId || ""),
    m: String(box.qrOriginalManagementId || box.managementId || ""),
    p: String(box.productId || ""),
    n: Number(box.number) || 0
  });
}

async function readOpenOrdersForCommonContainer(productId: string) {
  const normalizedId = String(productId || "").trim();
  if (!normalizedId) return [];
  if (USE_PRODUCTION_TOTALS) {
    const { purchaseOrders } = await readProductionPurchaseOrders();
    return sortOpenCommonContainerOrders(
      purchaseOrders.filter((order: JsonRecord) =>
        String(order.productId || "").trim() === normalizedId
        && Boolean(String(order.shippingProductName || "").trim())
      )
    );
  }
  const encodedId = encodeURIComponent(normalizedId);
  const [orderRows, boxRows] = await Promise.all([
    databaseRows(`dev_purchase_orders?product_id=eq.${encodedId}&select=data&order=updated_at.desc,purchase_order_id.desc`),
    databaseRows(`dev_inventory_boxes?product_id=eq.${encodedId}&select=box_id,management_id,product_id,quantity:data->>quantity,status:data->>status,raw_status:data->>rawStatus,shipping_type:data->>shippingType,shipping_allocations:data->shippingAllocations`)
  ]);
  const orders = orderRows
    .map((row) => row.data as JsonRecord)
    .filter((order) => Boolean(String(order?.shippingProductName || "").trim()));
  if (!orders.length) return [];
  const totals = totalShippedByOrder(boxRows);
  return sortOpenCommonContainerOrders(formatPurchaseOrders(orders, totals));
}

// Read shipment contents without generating QR codes or changing QR print status.
async function readCommonContainerShipping(payload: JsonRecord) {
  const { productId, query } = buildInboundQrFilters(payload);
  if (!productId) throw new Error("출고할 제품 ID가 필요합니다.");
  const products = await databaseRows(`dev_products?product_id=eq.${encodeURIComponent(productId)}&select=data&limit=1`);
  const product = products[0]?.data as JsonRecord | undefined;
  if (!product || !commonContainerInfo(product).isCommonContainer) return { product: product || null, boxes: [] };
  const boxes = await databaseRows(`dev_inventory_boxes?${query}&select=box_id,management_id,product_id,storage,box_number,data&order=box_number.asc`);
  return { product, boxes: mapInventoryBoxRows(boxes) };
}

async function readInboundBoxQrs(payload: JsonRecord) {
  const { managementId, productId, query } = buildInboundQrFilters(payload);
  const boxRows = await databaseRows(
    `dev_inventory_boxes?${query}&select=box_id,management_id,product_id,storage,box_number,data&order=box_number.asc`
  );
  const boxes = mapInventoryBoxRows(boxRows).filter(box => !box.sourceBoxId && !isInboundCancelledBox(box)).map((box) => {
    const quantity = box.currentQuantity ?? box.quantity ?? box.boxQuantity ?? 0;
    return {
      ...box,
      sequence: Number(box.number) || 0,
      qrData: String(box.qrData || "").trim() || buildBoxQrData(box),
      boxQuantity: box.boxQuantity || formatQrQuantity(quantity),
      currentQuantity: box.currentQuantity || formatQrQuantity(quantity)
    };
  });
  const resolvedProductId = productId || String(boxes[0]?.productId || "").trim();
  const productRows = resolvedProductId
    ? await databaseRows(`dev_products?product_id=eq.${encodeURIComponent(resolvedProductId)}&select=data&limit=1`)
    : [];
  const product = productRows[0]?.data;
  return {
    managementId,
    generatedAt: new Date().toISOString(),
    boxCount: boxes.length,
    boxes: product?.productName ? boxes.map(box => box.productId === resolvedProductId
      ? { ...box, productName: product.productName }
      : box) : boxes,
    productProcessInfo: product || null
  };
}

async function readInventoryBoxByQr(payload: JsonRecord) {
  const boxId = String(payload.boxId || "").trim();
  const managementId = String(payload.managementId || "").trim().toUpperCase();
  const productId = String(payload.productId || "").trim().toUpperCase();
  const boxNumber = String(payload.boxNumber || "").trim();
  const validId = /^[A-Za-z0-9][A-Za-z0-9:._-]{0,159}$/;
  if ([boxId, managementId, productId].some(value => value && !validId.test(value)) ||
    (boxNumber && !/^[0-9]{1,9}$/.test(boxNumber)) || (!boxId && !(managementId && Number(boxNumber) > 0))) {
    return { box: null, row: null };
  }

  const boxFields = "box_id,management_id,product_id,storage,box_number,data";
  const ids = Array.from(new Set([boxId, boxId.toUpperCase()]));
  const boxFilter = boxId
    ? ids.length === 1 ? `box_id=eq.${encodeURIComponent(boxId)}` : `box_id=in.${encodeURIComponent(`(${ids.join(",")})`)}`
    : `management_id=eq.${encodeURIComponent(managementId)}&box_number=eq.${Number(boxNumber)}`;
  const scopedProduct = productId && !boxId ? `&product_id=eq.${encodeURIComponent(productId)}` : "";
  const matches = await databaseRequest(`dev_inventory_boxes?${boxFilter}${scopedProduct}&select=${boxFields}&limit=2`) as JsonRecord[];
  if (matches.length !== 1) return { box: null, row: null };

  const [box] = mapInventoryBoxRows(matches);
  const identity = { boxId, managementId, productId, boxNumber };
  if (!matchesInventoryBoxQrIdentity(box, identity)) return { box: null, row: null };

  if (isInboundCancelledBox(box) || /폐기/.test(box.rawStatus || box.status)) return { box, row: null };
  const lot = `management_id=eq.${encodeURIComponent(box.managementId)}&product_id=eq.${encodeURIComponent(box.productId)}`;
  const [records, siblings, products] = await Promise.all([
    databaseRows(`dev_inventory_records?${lot}&select=record_key,storage,data&order=record_key`),
    databaseRows(`dev_inventory_boxes?${lot}&select=${boxFields}&order=box_number,box_id`),
    databaseRows(`dev_products?product_id=eq.${encodeURIComponent(box.productId)}&select=data`)
  ]);
  const boxes = mapInventoryBoxRows(siblings);
  const currentBox = boxes.find(item => item.boxId === box.boxId);
  if (!currentBox || !matchesInventoryBoxQrIdentity(currentBox, identity)) return { box: null, row: null };
  const dashboard = buildInventoryDashboard(mapInventoryRecordRows(records), boxes, products.map(item => item.data));
  const row = dashboard.rows[0] || null;
  return { box: row?.allShippingBoxes.find(item => item.boxId === box.boxId) || currentBox, row };
}

async function readMobileInventory(payload: JsonRecord) {
  const {scope, managementIds = []} = payload;
  if (scope === "overview") {
    const {productId} = payload;
    if (productId !== undefined && (typeof productId !== "string" || !productId.trim() || productId.length > 160)) {
      throw new ValidationError("제품 ID를 확인해주세요.");
    }
    return await databaseRequest("rpc/read_dev_mobile_overview", {
      method: "POST", body: JSON.stringify({ p_products: productId ? [productId] : [] })
    });
  }
  if ((scope !== "shipping" && scope !== "lots" && scope !== "catalog") ||
      !Array.isArray(managementIds) || managementIds.length > 2000 ||
      managementIds.some(id => typeof id !== "string" || !id.trim() || id.length > 160)) {
    throw new ValidationError("모바일 재고 조회 범위를 확인해주세요.");
  }
  const snapshot = await databaseRequest("rpc/read_dev_mobile_inventory", {
    method: "POST",
    body: JSON.stringify({ p_scope: scope, p_ids: [...new Set(managementIds)] })
  });
  if (scope === "catalog") return snapshot;
  const {recordRows, boxRows, products, stateVersion} = snapshot;
  const {rows} = buildInventoryDashboard(mapInventoryRecordRows(recordRows), mapInventoryBoxRows(boxRows), products);
  return compactInventoryDashboard({ rows, stateVersion: Number(stateVersion) });
}

async function loadFullCanonicalState() {
  return await databaseRequest("rpc/read_dev_canonical_state", {
    method: "POST",
    body: "{}"
  }) as JsonRecord;
}

async function loadStateVersion() {
  // Read the version first. Any write that lands while the scoped rows are
  // loading increments this version and is rejected safely at commit time.
  const stateRows = await databaseRequest(
    "dev_state?singleton=eq.true&select=version&limit=1"
  ) as Array<{ version: number }>;
  const version = stateRows?.[0]?.version;
  if (!Number.isFinite(Number(version))) {
    throw new Error("재고 데이터 버전을 확인할 수 없습니다.");
  }
  return version;
}

function mapInventoryRecordRows(rows: JsonRecord[]) {
  return rows.map((row) => ({
    ...(row.data as JsonRecord),
    recordKey: row.record_key,
    originalStorage: row.storage
  }));
}

function mapInventoryBoxRows(rows: JsonRecord[]) {
  return rows.map((row) => ({
    ...(row.data as JsonRecord),
    boxId: row.box_id,
    managementId: row.management_id,
    productId: row.product_id,
    storage: row.storage,
    number: row.box_number
  }));
}

async function loadInboundUpdateState(payload: JsonRecord, creating = false, projectHistory = false, previousProductId = "") {
  const productId = String(payload.productId || "").trim();
  if (!productId) return loadFullCanonicalState();

  const version = await loadStateVersion();
  const encodedProductId = encodeURIComponent(productId);
  const productFilter = previousProductId
    ? `product_id=in.${encodeURIComponent(`(${[previousProductId, productId].map(id => JSON.stringify(id)).join(",")})`)}`
    : `product_id=eq.${encodedProductId}`;
  const boxPath = `dev_inventory_boxes?${productFilter}&select=box_id,management_id,product_id,storage,box_number`;
  const scopedManagementId = projectHistory && !creating ? String(payload.managementId || "").trim() : "";
  const boxFields = creating || scopedManagementId
    ? ",quantity:data->>quantity,status:data->>status,raw_status:data->>rawStatus,shipping_type:data->>shippingType"
    : ",data";
  const [productRows, orderRows, inboundRows, recordRows, loadedBoxRows, targetRows] = await Promise.all([
    databaseRows(`dev_products?${productFilter}&select=product_id,data`),
    databaseRows(`dev_purchase_orders?${productFilter}&select=purchase_order_id,product_id,data`),
    databaseRows(`dev_inbounds?${productFilter}&select=record_key,management_id,product_id,inbound_date,data`),
    databaseRows(`dev_inventory_records?${productFilter}&select=record_key,management_id,product_id,storage,data`),
    databaseRows(boxPath + boxFields),
    scopedManagementId ? databaseRows(boxPath + `,data&management_id=eq.${encodeURIComponent(scopedManagementId)}`) : Promise.resolve([])
  ]);

  const knownIds = new Set([...inboundRows, ...recordRows].map(row => String(row.management_id || "")));
  // Legacy orphan boxes may collide with a generated ID. Preserve their full
  // state and processed-box protections instead of using projected references.
  const referencesOnly = creating && loadedBoxRows.every(row => knownIds.has(String(row.management_id || "")));
  const boxRows = creating && !referencesOnly ? await databaseRows(boxPath + ",data") : loadedBoxRows;
  let boxes = referencesOnly || scopedManagementId ? boxRows.map(row => ({
    boxId:row.box_id, managementId:row.management_id, productId:row.product_id,
    storage:row.storage, number:row.box_number, quantity:row.quantity,
    status:row.status, rawStatus:row.raw_status, shippingType:row.shipping_type
  })) : mapInventoryBoxRows(boxRows);
  if (scopedManagementId) {
    // Read the target's complete state, but retain only aggregation references for other inbounds.
    boxes = [...boxes.filter(box => String(box.managementId) !== scopedManagementId), ...mapInventoryBoxRows(targetRows)];
  }
  return {
    version,
    products: productRows.map((row) => row.data),
    orders: orderRows.map((row) => row.data),
    inbounds: inboundRows.map((row) => row.data),
    records: mapInventoryRecordRows(recordRows),
    boxes
  };
}

async function loadInboundOrderSplitState(payload: JsonRecord, previewOnly = false) {
  const { query, managementId, productId } = buildInboundQrFilters(payload);
  const productFilter = `product_id=eq.${encodeURIComponent(productId)}`;
  const version = previewOnly ? 0 : await loadStateVersion();
  const [inbounds, orders, records, boxes] = await Promise.all([
    databaseRows(`dev_inbounds?${previewOnly ? query : productFilter}&select=management_id,data,updated_at&order=record_key`),
    databaseRows(`dev_purchase_orders?${productFilter}&select=data&order=updated_at.desc,purchase_order_id`),
    databaseRows(`dev_inventory_records?${query}&select=record_key,storage,data`),
    databaseRows(`dev_inventory_boxes?${query}&select=box_id,management_id,product_id,storage,box_number,data,updated_at&order=box_id`)
  ]);
  const target = inbounds.find(row => row.management_id === managementId);
  const revision = await sha256(JSON.stringify([target?.updated_at, boxes.map(box => [box.box_id, box.updated_at])]));
  return {
    version, products: [], inbounds: inbounds.map(row => row.data), orders: orders.map(row => row.data),
    records: mapInventoryRecordRows(records), boxes: mapInventoryBoxRows(boxes),
    inboundOrderSplitRevision: revision
  };
}

async function readInboundProductCorrectionSnapshot(
  state: {inbounds: unknown[]; boxes: JsonRecord[]}, managementId: string, productId: string
) {
  const sameInbound = (row: JsonRecord) => row.managementId === managementId && row.productId === productId;
  const inbound = state.inbounds.find(row => sameInbound(row as JsonRecord)) as JsonRecord | undefined;
  const boxes = state.boxes.filter(sameInbound).sort((a, b) => String(a.boxId).localeCompare(String(b.boxId)));
  const revision = await sha256(JSON.stringify([inbound?.purchaseOrderId, boxes]));
  return { inbound, boxes, revision };
}

async function loadProductMutationState() {
  const [version, productRows] = await Promise.all([
    loadStateVersion(),
    databaseRows("dev_products?select=product_id,data")
  ]);
  return { version, products: productRows.map((row) => row.data), orders: [], inbounds: [], records: [], boxes: [] };
}

async function loadPurchaseOrderMutationState() {
  const [version, orderRows] = await Promise.all([
    loadStateVersion(),
    databaseRows("dev_purchase_orders?select=purchase_order_id,product_id,data")
  ]);
  return { version, products: [], orders: orderRows.map((row) => row.data), inbounds: [], records: [], boxes: [] };
}

async function loadShippingMutationState(payload: JsonRecord) {
  const productId = String(payload.productId || "").trim();
  const managementId = String(payload.managementId || "").trim();
  const status = String(payload.status || "").replace(/\s+/g, "");
  const shippingType = String(payload.shippingType || payload["출고유형"] || "").replace(/\s+/g, "");
  const needsProductScope = status === "보관"
    || (status === "출고완료" && shippingType.startsWith("반출"));
  const scopeColumn = needsProductScope && productId ? "product_id" : "management_id";
  const scopeValue = scopeColumn === "product_id" ? productId : managementId;
  if (!scopeValue || (!productId && ["출고대기", "출고완료"].includes(status))) return loadFullCanonicalState();

  const version = await loadStateVersion();

  const encodedScopeValue = encodeURIComponent(scopeValue);
  const needsProductDefinition = needsProductScope || ["출고대기", "출고완료", "수량출고"].includes(status);
  const productRowsPromise = needsProductDefinition && productId
    ? databaseRows(`dev_products?product_id=eq.${encodeURIComponent(productId)}&select=product_id,data`)
    : Promise.resolve([] as JsonRecord[]);
  const [productRows, recordRows, boxRows] = await Promise.all([
    productRowsPromise,
    databaseRows(`dev_inventory_records?${scopeColumn}=eq.${encodedScopeValue}&select=record_key,management_id,product_id,storage,data`),
    databaseRows(`dev_inventory_boxes?${scopeColumn}=eq.${encodedScopeValue}&select=box_id,management_id,product_id,storage,box_number,data`)
  ]);

  // Check the order at the same optimistic state version as the boxes, including on retries.
  const shippingOrder = payload.shippingOrderId && ["수량출고", "출고완료"].includes(status)
    ? (await (USE_PRODUCTION_TOTALS ? readProductionPurchaseOrders() : readPurchaseOrdersWithShipping(databaseRows)))
        .purchaseOrders.find((order: JsonRecord) => order.purchaseOrderId === payload.shippingOrderId)
    : undefined;
  const isNormalCompletion = status === "출고완료" && (!shippingType || shippingType === "정상출고");
  const isCommonContainer = Boolean(productRows[0]?.data && commonContainerInfo(productRows[0].data).isCommonContainer);
  const commonContainerOpenOrders = isNormalCompletion && isCommonContainer && productId
    ? await readOpenOrdersForCommonContainer(productId)
    : [];

  return {
    version,
    // Management-scoped reads must not recalculate product-wide inbound totals.
    products: needsProductScope ? productRows.map((row) => row.data) : [],
    shippingProductReferences: productRows.map((row) => row.data),
    commonContainerOpenOrders,
    shippingOrder,
    orders: [],
    inbounds: [],
    records: mapInventoryRecordRows(recordRows),
    boxes: mapInventoryBoxRows(boxRows)
  };
}

async function loadShippedBoxOrderLinksState(payload: JsonRecord, previewOnly = false) {
  const { query, managementId, productId } = buildInboundQrFilters(payload);
  const productFilter = `product_id=eq.${encodeURIComponent(productId)}`;
  const version = previewOnly ? 0 : await loadStateVersion();
  const [products, inbounds, orders, records, boxes] = await Promise.all([
    databaseRows(`dev_products?${productFilter}&select=product_id,data`),
    databaseRows(`dev_inbounds?${query}&select=management_id,data,updated_at&order=record_key`),
    databaseRows(`dev_purchase_orders?${productFilter}&select=data&order=updated_at.desc,purchase_order_id`),
    databaseRows(`dev_inventory_records?${query}&select=record_key,storage,data`),
    databaseRows(`dev_inventory_boxes?${query}&select=box_id,management_id,product_id,storage,box_number,data,updated_at&order=box_id`)
  ]);
  const target = inbounds.find((row) => row.management_id === managementId);
  const revision = await sha256(JSON.stringify([
    target?.updated_at,
    (target?.data as JsonRecord | undefined)?.purchaseOrderId || "",
    boxes.map((box) => [box.box_id, box.updated_at])
  ]));
  return {
    version,
    products: products.map((row) => row.data),
    inbounds: inbounds.map((row) => row.data),
    orders: orders.map((row) => row.data),
    records: mapInventoryRecordRows(records),
    boxes: mapInventoryBoxRows(boxes),
    shippedBoxOrderLinksRevision: revision
  };
}

async function loadReassignCommonShippingOrderState(payload: JsonRecord) {
  const boxId = String(payload.boxId || "").trim();
  const productId = String(payload.productId || "").trim();
  if (!boxId) throw new ValidationError("발주를 변경할 출고 박스를 선택해주세요.");
  const version = await loadStateVersion();
  const boxRows = await databaseRows(
    `dev_inventory_boxes?box_id=eq.${encodeURIComponent(boxId)}&select=box_id,management_id,product_id,storage,box_number,data&limit=1`
  );
  const boxes = mapInventoryBoxRows(boxRows);
  const resolvedProductId = productId || String(boxes[0]?.productId || "").trim();
  const orderRows = resolvedProductId
    ? await databaseRows(`dev_purchase_orders?product_id=eq.${encodeURIComponent(resolvedProductId)}&select=purchase_order_id,product_id,data`)
    : [];
  return {
    version,
    products: [],
    orders: orderRows.map((row) => row.data),
    inbounds: [],
    records: [],
    boxes
  };
}

async function loadAdditionalProductionState(payload: JsonRecord) {
  const productId=String(payload.productId || "").trim();
  if(!productId || !String(payload.managementId || "").trim()) throw new ValidationError("추가 생산할 제품과 입고를 선택해주세요.");
  const version=await loadStateVersion();
  const filter = payload.registrationMode === "boxes-only"
    ? `management_id=eq.${encodeURIComponent(String(payload.managementId).trim())}`
    : `product_id=eq.${encodeURIComponent(productId)}`;
  const [records,boxes]=await Promise.all([
    databaseRows(`dev_inventory_records?${filter}&select=record_key,management_id,product_id,storage,data`),
    databaseRows(`dev_inventory_boxes?${filter}&select=box_id,management_id,product_id,storage,box_number,data`)
  ]);
  return {version,products:[],orders:[],inbounds:[],records:mapInventoryRecordRows(records),boxes:mapInventoryBoxRows(boxes)};
}

async function loadInventoryAuditMutationState(payload: JsonRecord) {
  const confirmations = Array.isArray(payload.confirmedBoxes) ? payload.confirmedBoxes : [];
  const adjustments = payload.confirmationOnly !== true && Array.isArray(payload.adjustments)
    ? payload.adjustments
    : [];
  const managementIds = [...new Set([...confirmations, ...adjustments].map((group) =>
    String(group?.managementId ?? "").trim()
  ))];
  if (!managementIds.length || managementIds.includes("")) {
    throw new ValidationError("실물 확인 또는 재고 정리할 입고 건을 선택해주세요.");
  }

  const version = await loadStateVersion();
  const records: JsonRecord[] = [];
  const boxes: JsonRecord[] = [];
  // Record summaries depend on every box in these inbounds, including unselected ones.
  const batchSize = 50;
  for (let offset = 0; offset < managementIds.length; offset += batchSize) {
    const ids = managementIds.slice(offset, offset + batchSize)
      .map((id) => `"${id.replace(/[\\"]/g, "\\$&")}"`).join(",");
    const filter = `management_id=in.(${encodeURIComponent(ids)})`;
    const [recordRows, boxRows] = await Promise.all([
      databaseRows(`dev_inventory_records?${filter}&select=record_key,management_id,product_id,storage,data&order=management_id,product_id,storage,record_key`),
      databaseRows(`dev_inventory_boxes?${filter}&select=box_id,management_id,product_id,storage,box_number,data&order=management_id,product_id,box_number,box_id`)
    ]);
    records.push(...recordRows);
    boxes.push(...boxRows);
  }

  return { version, products: [], orders: [], inbounds: [], records: mapInventoryRecordRows(records), boxes: mapInventoryBoxRows(boxes) };
}

async function loadCanonicalState(action: string, payload: JsonRecord) {
  if (action === "splitInboundOrders") return loadInboundOrderSplitState(payload);
  if (action === "adjustMissingInventory") {
    return loadInventoryAuditMutationState(payload);
  }
  if(action==="registerAdditionalProduction") return loadAdditionalProductionState(payload);
  if (action === "getInboundBoxQrs") {
    return loadInboundQrState(payload);
  }
  if (action === "cancelInboundBox") return loadInboundUpdateState(payload, false, true);
  if (action === "changeInboundProduct") {
    const managementId = String(payload.managementId).trim();
    const previousProductId = String(payload.previousProductId).trim();
    const state = await loadInboundUpdateState(payload, false, true, previousProductId);
    if (!payload.expectedCorrectionRevision) return state;
    const snapshot = await readInboundProductCorrectionSnapshot(state, managementId, previousProductId);
    return { ...state, inboundProductCorrectionRevision: snapshot.revision };
  }
  if (action === "createInbound" || action === "updateInbound" || action === "deleteInbound") {
    return loadInboundUpdateState(payload, action === "createInbound" && !String(payload.managementId || "").trim(), action === "updateInbound");
  }
  if (["createProduct", "updateProduct", "deleteProduct"].includes(action)) {
    return loadProductMutationState();
  }
  if (["createPurchaseOrder", "updatePurchaseOrder", "deletePurchaseOrder"].includes(action)) {
    return loadPurchaseOrderMutationState();
  }
  if (action === "adjustRemainingInventory") {
    return loadShippingMutationState(payload);
  }
  if (action === "saveShippingInspection" || action === "cancelDiscardedBoxes") {
    // Inspection, disposal and its cancellation only change this inbound's boxes and summaries.
    // Ignore shipping-status fields so they cannot widen this read to a product.
    return loadShippingMutationState({ managementId: payload.managementId, productId: payload.productId });
  }
  if (action === "updateShippingStatus" || action === "updateInventoryBoxMove") {
    return loadShippingMutationState(payload);
  }
  if (action === "reassignCommonContainerShippingOrder") {
    return loadReassignCommonShippingOrderState(payload);
  }
  if (action === "linkShippedBoxesToOrder") {
    return loadShippedBoxOrderLinksState(payload);
  }
  return loadFullCanonicalState();
}

function isStateVersionConflict(error: unknown) {
  return error instanceof Error && error.message.includes("DEV_STATE_VERSION_CONFLICT");
}

async function commitCanonicalMutation(action: string, payload: JsonRecord, outboxResult: JsonRecord | null = null, mobileShipping = false) {
  let lastError: unknown = null;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const readStarted = Date.now();
    const state = await loadCanonicalState(action, payload);
    if (mobileShipping && payload.status === "출고완료" && payload.shippingAllocations === undefined
      && "shippingProductReferences" in state) {
      const product = state.shippingProductReferences?.[0];
      if (!product) throw new ValidationError("출고할 제품 정보를 다시 불러와주세요.");
      if (commonContainerInfo(product).isCommonContainer) {
        return {
          commonContainerShipping: {
            product,
            boxes: state.boxes.filter(box => box.productId === payload.productId),
            openOrders: state.commonContainerOpenOrders || []
          }
        };
      }
    }
    const readFinished = Date.now();
    const mutation = applyMutation(action, payload, state, new Date()) as {
      changes: JsonRecord;
      result: JsonRecord;
      state: {records: JsonRecord[]; boxes: JsonRecord[]; products: JsonRecord[]; inbounds: JsonRecord[]};
    };

    if ((action === "cancelInboundBox" && mutation.result.alreadyCancelled) ||
        (action === "changeInboundProduct" && mutation.result.alreadyChanged) ||
        (action === "splitInboundOrders" && mutation.result.alreadySplit)) {
      return { ...mutation.result, stateVersion: state.version };
    }
    // A retry of an already saved adjustment must not enqueue or write it again.
    if(action==="registerAdditionalProduction" && mutation.result.alreadyRegistered) return {...mutation.result,stateVersion:state.version};
    if (action === "adjustRemainingInventory" && mutation.result.updatedBoxRows === 0
      && Number(mutation.result.alreadyAdjustedBoxRows) > 0) {
      return { ...mutation.result, stateVersion: state.version };
    }

    try {
      const commitStarted = Date.now();
      const commit = await databaseRequest("rpc/commit_dev_state_mutation", {
        method: "POST",
        body: JSON.stringify({
          p_expected_version: state.version,
          p_changes: mutation.changes,
          p_action: action,
          p_payload: payload,
          p_result: outboxResult || mutation.result,
          p_enqueue_sheet: true
        })
      });
      if (Date.now() - readStarted > 1000) console.info(JSON.stringify({
        event:"registration_timing",action,attempt:attempt+1,
        readMs:Math.round(readFinished-readStarted),commitMs:Math.round(Date.now()-commitStarted)
      }));
      const savedRecord = payload.returnSavedRecord === true ? savedRegistrationRecord(action, mutation.changes, mutation.result) : undefined;
      const savedInventoryRows = ["updateInbound", "changeInboundProduct", "linkShippedBoxesToOrder"].includes(action) && payload.returnInventoryRows === true
        ? buildInventoryDashboard(
          mutation.state.records.filter(row => row.managementId === payload.managementId && row.productId === payload.productId),
          mutation.state.boxes.filter(box => box.managementId === payload.managementId && box.productId === payload.productId),
          mutation.state.products, new Date(), mutation.state.inbounds).rows : undefined;
      return {
        ...mutation.result,
        ...(savedInventoryRows ? {savedInventoryRows} : {}),
        ...(savedRecord ? {savedRecord} : {}),
        stateVersion: (commit as JsonRecord)?.version,
        sheetOutboxId: (commit as JsonRecord)?.outboxId
      };
    } catch (error) {
      lastError = error;
      if (!isStateVersionConflict(error)) throw error;
      if (attempt < 4) {
        const backoffMs = 60 * (2 ** attempt) + Math.floor(Math.random() * 40);
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      }
    }
  }

  if (isStateVersionConflict(lastError)) {
    throw new Error("동시 작업이 많아 저장하지 못했습니다. 잠시 후 다시 시도해주세요.");
  }
  throw lastError || new Error("동시 작업 충돌로 저장하지 못했습니다. 다시 시도해주세요.");
}

function scheduleInboundQrStatusUpdate(payload: JsonRecord, result: JsonRecord) {
  const update = databaseRequest("rpc/mark_dev_inbound_qr_generated", {
    method: "POST",
    body: JSON.stringify({
      p_management_id: String(result.managementId || payload.managementId || "").trim(),
      p_product_id: String(payload.productId || "").trim(),
      p_box_count: Number(result.boxCount) || 0
    })
  }).catch((error) => {
    console.error("Inbound QR status update failed:", error instanceof Error ? error.message : String(error));
  });
  const edgeRuntime = (globalThis as typeof globalThis & {
    EdgeRuntime?: { waitUntil?: (promise: Promise<unknown>) => void };
  }).EdgeRuntime;
  if (edgeRuntime?.waitUntil) edgeRuntime.waitUntil(update);
}

async function readProductionPurchaseOrders() {
  const rows = await databaseRequest("rpc/read_seungjin_purchase_order_list", {
    method: "POST",
    body: "{}"
  }) as Array<[JsonRecord, number, number?, boolean?]>;
  const extraByOrderId = new Map<string, JsonRecord>();
  for (const row of rows) {
    const order = row[0];
    if (!order?.purchaseOrderId) continue;
    if (row.length >= 3) {
      extraByOrderId.set(String(order.purchaseOrderId), {
        availableProductQuantity: Math.max(0, Number(row[2]) || 0),
        isCommonContainerProduct: Boolean(row[3])
      });
    }
  }
  return {
    purchaseOrders: formatPurchaseOrders(
      rows.map(([order]) => order),
      new Map(rows.map(([order, quantity]) => [order.purchaseOrderId, Number(quantity)])),
      extraByOrderId.size ? extraByOrderId : null
    )
  };
}

async function readCanonicalAction(action: string, payload: JsonRecord): Promise<JsonRecord> {
  if (action === "getProducts") {
    return operationalReads.products({
      knownVersion: Number.isSafeInteger(payload.knownVersion) ? payload.knownVersion : undefined,
      readVersion: async () => Number(await loadStateVersion()),
      readSnapshot: async () => {
        const rows = await databaseRows("dev_products?select=data&order=product_id.asc");
        return { products: rows.map((row) => row.data) };
      }
    });
  }
  if (action === "getPurchaseOrders") {
    if (Array.isArray(payload.photoProductIds)) {
      const ids = payload.photoProductIds.slice(0,100).filter(id => typeof id === "string" && id.length <= 150);
      if (!ids.length) return {photos:[]};
      const filter = encodeURIComponent(`(${ids.map(id => JSON.stringify(id)).join(",")})`);
      const photos = await databaseRows(`dev_products?product_id=in.${filter}&select=productId:product_id,productImageUrl:data->>productImageUrl,productImageUrls:data->productImageUrls`);
      return { photos };
    }
    if (payload.detailPurchaseOrderId) {
      return readOrderMovements(databaseRows, String(payload.detailPurchaseOrderId));
    }
    return operationalReads.purchaseOrders({
      knownVersion: Number.isSafeInteger(payload.knownVersion) ? payload.knownVersion : undefined,
      readVersion: async () => Number(await loadStateVersion()),
      readSnapshot: USE_PRODUCTION_TOTALS
        ? readProductionPurchaseOrders
        : () => readPurchaseOrdersWithShipping(databaseRows)
    });
  }
  if (action === "getTodayInbounds") {
    const requestedStart = String(payload.startDate || payload.date || "2000-01-01");
    const requestedEnd = String(payload.endDate || payload.date || requestedStart);
    const startDate = requestedStart <= requestedEnd ? requestedStart : requestedEnd;
    const endDate = requestedStart <= requestedEnd ? requestedEnd : requestedStart;
    const rows = await databaseRows(
      `dev_inbounds?select=product_id,data&inbound_date=gte.${encodeURIComponent(startDate)}&inbound_date=lte.${encodeURIComponent(endDate)}&order=inbound_date.desc,management_id.desc`
    );
    const ids = [...new Set(rows.map(row => row.product_id).filter(Boolean))];
    const names = new Map();
    for (let offset = 0; offset < ids.length; offset += 100) {
      const values = ids.slice(offset, offset + 100).map(id => JSON.stringify(id)).join(",");
      const products = await databaseRows(
        `dev_products?product_id=in.${encodeURIComponent(`(${values})`)}&select=product_id,product_name:data->>productName`
      );
      products.forEach(row => names.set(row.product_id, row.product_name));
    }
    return {
      startDate,
      endDate,
      inbounds: rows.map(row => ({ ...row.data, productName: names.get(row.product_id) || row.data.productName }))
    };
  }
  if (action === "getInventoryDashboard") {
    const version = await readCanonicalAction("getInventoryVersion", {});
    if (payload.allowInventoryDelta === true) {
      const delta = await readInventoryDelta(payload, version, databaseRows, (records, boxes, products, qrRows) =>
        buildInventoryDashboard(mapInventoryRecordRows(records), mapInventoryBoxRows(boxes), products.map(row => row.data), new Date(), qrRows.map(row => ({managementId:row.management_id,productId:row.product_id,qrGeneratedCount:row.qr_generated_count}))));
      if (delta) return compactInventoryDashboard(delta);
    }
    const dateKey = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const key = JSON.stringify([version.stateVersion, version.qrStatusVersion, dateKey]);
    const mapProductRow = (row: JsonRecord) => ({
      productId: row.product_id,
      productName: row.product_name,
      isCommonContainer: row.is_common_container ?? row.common_container_product,
      shippingProductNames: row.shipping_product_names,
      trayQuantity: row.tray_quantity,
      boxQuantity: row.box_quantity,
      productImageUrl: row.product_image_url,
      productImageUrls: Array.isArray(row.product_image_urls) ? row.product_image_urls : []
    });
    const dashboard = payload.inventoryScope === "active"
      ? await readActiveInventorySnapshotCached(key, async () => {
        const snapshot = await databaseRequest("rpc/read_dev_active_inventory_snapshot_bytes", {
          method: "POST",
          headers: { Accept: "application/vnd.seungjin.inventory+json" },
          body: "{}"
        }) as {
          recordRows?: JsonRecord[];
          boxRows?: JsonRecord[];
          products?: JsonRecord[];
          qrInbounds?: JsonRecord[];
        };
        const products = Array.isArray(snapshot.products) ? snapshot.products.map(mapProductRow) : [];
        const records = Array.isArray(snapshot.recordRows) ? mapInventoryRecordRows(snapshot.recordRows) : [];
        const boxes = Array.isArray(snapshot.boxRows) ? mapInventoryBoxRows(snapshot.boxRows) : [];
        const qrInboundRows = Array.isArray(snapshot.qrInbounds) ? snapshot.qrInbounds : [];
        return {
          ...(buildInventoryDashboard(records, boxes, products, new Date(), qrInboundRows.map((row) => ({
            managementId: row.management_id,
            productId: row.product_id,
            qrGeneratedCount: row.qr_generated_count
          }))) as JsonRecord),
          stateVersion: version.stateVersion,
          qrStatusVersion: version.qrStatusVersion,
          inventoryScope: "active"
        };
      })
      : await readInventorySnapshotCached(key, async () => {
        const [state, productRows, qrInboundRows] = await Promise.all([
          databaseRequest("rpc/read_dev_inventory_snapshot_bytes", {
            method: "POST",
            // The snapshot is already JSON. PostgREST's raw bytea handler avoids
            // aggregating and parsing the entire JSON document a second time.
            headers: { Accept: "application/vnd.seungjin.inventory+json" },
            body: "{}"
          }) as Promise<{
            records?: JsonRecord[];
            boxes?: JsonRecord[];
            recordRows?: JsonRecord[];
            boxRows?: JsonRecord[];
          }>,
          databaseRows("dev_products?select=product_id,product_name:data->>productName,tray_quantity:data->>trayQuantity,box_quantity:data->>boxQuantity,product_image_url:data->>productImageUrl,product_image_urls:data->productImageUrls,is_common_container:data->isCommonContainer,common_container_product:data->>commonContainerProduct,shipping_product_names:data->shippingProductNames"),
          databaseRows("dev_inbounds?select=management_id,product_id,qr_generated_count:data->>qrGeneratedCount")
        ]);
        const products = productRows.map(mapProductRow);
        const records = Array.isArray(state.recordRows)
          ? mapInventoryRecordRows(state.recordRows)
          : state.records || [];
        const boxes = Array.isArray(state.boxRows)
          ? mapInventoryBoxRows(state.boxRows)
          : state.boxes || [];
        return {
          ...(buildInventoryDashboard(records, boxes, products, new Date(), qrInboundRows.map((row) => ({
            managementId: row.management_id,
            productId: row.product_id,
            qrGeneratedCount: row.qr_generated_count
          }))) as JsonRecord),
          stateVersion: version.stateVersion,
          qrStatusVersion: version.qrStatusVersion,
          inventoryScope: "full"
        };
      });
    return payload.responseFormat === "inventory-box-table-v1" ? compactInventoryDashboard(dashboard)
      : payload.responseFormat === "mobile-box-table-v1" ? compactMobileDashboard(dashboard) : dashboard;
  }
  if (action === "getInventoryVersion") {
    const [stateRows, qrRows] = await Promise.all([
      databaseRequest("dev_state?singleton=eq.true&select=version&limit=1") as Promise<Array<{ version: number }>>,
      databaseRequest("dev_inbounds?select=updated_at&order=updated_at.desc&limit=1") as Promise<Array<{ updated_at: string }>>
    ]);
    // The fast QR write updates inbounds without changing the inventory version.
    return {
      stateVersion: Number(stateRows?.[0]?.version) || null,
      qrStatusVersion: String(qrRows?.[0]?.updated_at || "empty")
    };
  }
  throw new Error(`지원하지 않는 Supabase 조회 요청입니다: ${action}`);
}

async function readSheetBackupNotifications() {
  const startDate = new Date(Date.now() - 35 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const summarySelect = [
    "id",
    "action",
    "status",
    "business_date",
    "attempts",
    "last_error",
    "synced_at",
    "processing_started_at"
  ].join(",");
  const rows = await databaseRows(
    `dev_sheet_outbox?select=${encodeURIComponent(summarySelect)}&business_date=gte.${startDate}&order=business_date.desc,id.asc`
  );
  const summary = buildSheetBackupNotifications(rows, new Date());
  const issueIds = [...new Set(
    (summary.notifications || [])
      .flatMap((notification: JsonRecord) => Array.isArray(notification.issues) ? notification.issues : [])
      .map((issue: JsonRecord) => Number(issue.id || 0))
      .filter((id: number) => id > 0)
  )];

  if (!issueIds.length) return summary;

  const issueSelect = [
    "id",
    "management_id:payload->>managementId",
    "purchase_order_id:payload->>purchaseOrderId",
    "product_id:payload->>productId",
    "product_code:payload->>productCode",
    "product_name:payload->>productName",
    "legacy_product_name:payload->>제품명"
  ].join(",");
  const issueDetails: JsonRecord[] = [];
  for (let offset = 0; offset < issueIds.length; offset += 100) {
    const ids = issueIds.slice(offset, offset + 100).join(",");
    issueDetails.push(...await databaseRows(
      `dev_sheet_outbox?select=${encodeURIComponent(issueSelect)}&id=in.(${ids})`
    ));
  }
  const issueDetailsById = new Map(
    issueDetails.map((row) => [Number(row.id || 0), row])
  );
  return buildSheetBackupNotifications(
    rows.map((row) => ({ ...row, ...(issueDetailsById.get(Number(row.id || 0)) || {}) })),
    new Date()
  );
}

async function readServerUsage() {
  const rows = await databaseRequest("rpc/read_seungjin_database_usage", {
    method: "POST",
    body: "{}"
  }) as Array<{ database_bytes?: number | string; measured_at?: string }>;
  const databaseBytes = Number(rows?.[0]?.database_bytes);
  if (!Number.isFinite(databaseBytes) || databaseBytes < 0) {
    throw new Error("데이터베이스 사용량을 확인할 수 없습니다.");
  }

  return {
    databaseBytes,
    databaseLimitBytes: FREE_DATABASE_LIMIT_BYTES,
    databaseUsagePercent: Math.round((databaseBytes / FREE_DATABASE_LIMIT_BYTES) * 1000) / 10,
    measuredAt: String(rows?.[0]?.measured_at || new Date().toISOString())
  };
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function createSessionToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function createOneTimeToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function hasValidPublishableKey(request: Request) {
  const providedKey = request.headers.get("apikey") || "";
  return Boolean(SUPABASE_PUBLISHABLE_KEY) && providedKey === SUPABASE_PUBLISHABLE_KEY;
}

async function readSession(request: Request) {
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!token) return null;

  const tokenHash = await sha256(token);
  const cached = sessionCache.get(tokenHash);
  if (cached && cached.validUntil > Date.now()) {
    return cached.value;
  }
  if (cached) sessionCache.delete(tokenHash);

  const now = new Date().toISOString();
  const rows = await databaseRequest(
    `app_sessions?token_hash=eq.${tokenHash}&expires_at=gt.${encodeURIComponent(now)}&select=user_payload,expires_at&limit=1`
  ) as SessionRecord[];
  const session = rows?.[0] || null;
  if (session) {
    sessionCache.set(tokenHash, {
      value: session,
      validUntil: Math.min(Date.now() + SESSION_CACHE_TTL_MS, new Date(session.expires_at).getTime())
    });
    if (sessionCache.size > 500) {
      const oldestKey = sessionCache.keys().next().value;
      if (oldestKey) sessionCache.delete(oldestKey);
    }
  }
  return session;
}

async function fetchAppsScript(action: string, payload: JsonRecord, timeoutMs = 0) {
  if (!APPS_SCRIPT_URL) {
    throw new Error(`지원하지 않는 Supabase 프로젝트입니다: ${PROJECT_REF || "unknown"}`);
  }

  const response = await fetch(APPS_SCRIPT_URL, {
    method: "POST",
    body: JSON.stringify({ action, payload }),
    ...(timeoutMs ? {signal:AbortSignal.timeout(timeoutMs)} : {})
  });
  const result = await response.json() as { ok?: boolean; data?: JsonRecord; message?: string };
  if (!response.ok || !result.ok) {
    throw new Error(result.message || `${action} 요청에 실패했습니다.`);
  }
  return result.data || {};
}

async function consumeSheetSyncToken(token: string, purpose: "cron" | "apps_script") {
  if (!token) return false;
  return await databaseRequest("rpc/consume_dev_sheet_sync_token", {
    method: "POST",
    body: JSON.stringify({
      p_token_hash: await sha256(token),
      p_purpose: purpose
    })
  }) === true;
}

async function createSheetSyncToken(purpose: "cron" | "apps_script", lifetimeMs: number) {
  const token = createOneTimeToken();
  await databaseRequest("rpc/create_dev_sheet_sync_token", {
    method: "POST",
    body: JSON.stringify({
      p_token_hash: await sha256(token),
      p_purpose: purpose,
      p_expires_at: new Date(Date.now() + lifetimeMs).toISOString()
    })
  });
  return token;
}

async function finishSheetOutbox(results: JsonRecord[]) {
  return await databaseRequest("rpc/finish_dev_sheet_outbox", {
    method: "POST",
    body: JSON.stringify({ p_results: results })
  }) as JsonRecord;
}

const SHEET_SYNC_ATTACHMENT_CHUNK_SIZE = 750_000;

async function hydrateSheetOutboxItem(item: JsonRecord) {
  const payload = { ...((item.payload || {}) as JsonRecord) };
  const outboxId = Number(payload._sheetSyncLargeInvoiceOutboxId || 0);
  const expectedLength = Number(payload._sheetSyncLargeInvoiceLength || 0);
  delete payload._sheetSyncLargeInvoiceOutboxId;
  delete payload._sheetSyncLargeInvoiceLength;

  if (!outboxId || !expectedLength) {
    return { ...item, payload };
  }

  let invoiceData = "";
  for (let offset = 0; offset < expectedLength; offset += SHEET_SYNC_ATTACHMENT_CHUNK_SIZE) {
    const chunk = await databaseRequest("rpc/read_dev_sheet_outbox_invoice_chunk", {
      method: "POST",
      body: JSON.stringify({
        p_id: outboxId,
        p_offset: offset,
        p_length: Math.min(SHEET_SYNC_ATTACHMENT_CHUNK_SIZE, expectedLength - offset)
      })
    });
    invoiceData += String(chunk || "");
  }

  if (invoiceData.length !== expectedLength) {
    throw new Error(`거래명세서 데이터를 완전히 읽지 못했습니다: ${invoiceData.length}/${expectedLength}`);
  }

  payload.invoiceFile = {
    ...((payload.invoiceFile || {}) as JsonRecord),
    data: invoiceData
  };
  return { ...item, payload };
}

async function applyInboundAttachmentResults(items: JsonRecord[], results: JsonRecord[]) {
  const itemsById = new Map(items.map((item) => [String(item.id), item]));
  for (const result of results) {
    if (result.ok !== true) continue;
    const item = itemsById.get(String(result.id));
    if (!item || !["createInbound", "updateInbound"].includes(String(item.action))) continue;
    await databaseRequest("rpc/apply_dev_sheet_attachment_result", {
      method: "POST",
      body: JSON.stringify({
        p_action: item.action,
        p_payload: item.payload || {},
        p_result: result.data || {}
      })
    });
  }
}

function hasPendingDriveAttachment(item: JsonRecord) {
  const payload = (item.payload || {}) as JsonRecord;
  const hasFileData = (value: unknown) => Boolean(value && typeof value === "object" && String((value as JsonRecord).data || "").trim());
  if (hasFileData(payload.invoiceFile) || hasFileData(payload.imageFile)) return true;
  if (Array.isArray(payload.imageFiles) && payload.imageFiles.some(hasFileData)) return true;
  if (Array.isArray(payload.defectFiles) && payload.defectFiles.some(hasFileData)) return true;
  return false;
}

function collectCanonicalBackupTargets(item: JsonRecord) {
  const action = String(item.action || "").trim();
  const payload = (item.payload || {}) as JsonRecord;
  const canonical = (item.canonical_result || {}) as JsonRecord;
  const cleanId = (value: unknown) => {
    const text = String(value || "").trim();
    return text && text !== "-" ? text : "";
  };
  const managementIds = [...new Set([
    payload.managementId,
    canonical.managementId,
    ...(Array.isArray(canonical.managementIds) ? canonical.managementIds : []),
    ...(Array.isArray(payload.confirmedBoxes) ? payload.confirmedBoxes.map((entry) => (entry as JsonRecord)?.managementId) : []),
    ...(Array.isArray(payload.adjustments) ? payload.adjustments.map((entry) => (entry as JsonRecord)?.managementId) : []),
    ...(Array.isArray(payload.items) ? payload.items.map((entry) => (entry as JsonRecord)?.managementId) : [])
  ].map(cleanId).filter(Boolean))];
  const orderIds = [...new Set([
    payload.purchaseOrderId,
    canonical.purchaseOrderId,
    canonical.previousPurchaseOrderId,
    (canonical.purchaseOrder as JsonRecord | undefined)?.purchaseOrderId,
    ...(Array.isArray(canonical.affectedPurchaseOrderIds) ? canonical.affectedPurchaseOrderIds : [])
  ].map(cleanId).filter(Boolean))];
  const isProductAction = ["createProduct", "updateProduct", "deleteProduct", "backfillProductProductionRates"].includes(action);
  const productIds = isProductAction
    ? [...new Set([
      payload.productId,
      canonical.productId,
      (canonical.product as JsonRecord | undefined)?.productId
    ].map(cleanId).filter(Boolean))]
    : [];
  return { managementIds, orderIds, productIds };
}

function shouldUseDirectCanonicalBackup(item: JsonRecord) {
  const action = String(item.action || "").trim();
  const payload = (item.payload || {}) as JsonRecord;
  const canonical = (item.canonical_result || {}) as JsonRecord;
  if (["cancelInboundBox", "changeInboundProduct", "splitInboundOrders", "linkShippedBoxesToOrder",
    "deletePurchaseOrder", "adjustRemainingInventory", "adjustMissingInventory"].includes(action)) {
    return true;
  }
  if (action === "updateInbound" && (canonical.preservedSplitBoxes || canonical.preservedCanonicalBoxes)) {
    return true;
  }
  if (action === "updatePurchaseOrder" && ["setPriority", "clearPriority"].includes(String(payload.completionAction || ""))) {
    return true;
  }
  if (action === "saveShippingInspection" && !hasPendingDriveAttachment(item)) {
    return true;
  }
  return false;
}

async function syncCanonicalSheetBackup(item: JsonRecord) {
  const { managementIds, orderIds, productIds } = collectCanonicalBackupTargets(item);
  if (!managementIds.length && !orderIds.length && !productIds.length) {
    throw new Error("백업할 대상 ID가 없습니다.");
  }
  const canonical = (item.canonical_result || {}) as JsonRecord;
  const quotedIds = (ids: string[]) => encodeURIComponent(`(${ids.map(id => JSON.stringify(id)).join(",")})`);
  const includeSplitInbounds = item.action === "splitInboundOrders"
    || Boolean(canonical?.preservedSplitBoxes)
    || Boolean(canonical?.preservedCanonicalBoxes);
  const [stockRows, boxRows, inboundRows, orderRows, productRows] = await Promise.all([
    managementIds.length ? databaseRows(`dev_inventory_records?management_id=in.${quotedIds(managementIds)}&select=record_key,management_id,product_id,storage,data`) : [],
    managementIds.length ? databaseRows(`dev_inventory_boxes?management_id=in.${quotedIds(managementIds)}&select=box_id,management_id,product_id,storage,box_number,data`) : [],
    managementIds.length && includeSplitInbounds ? databaseRows(`dev_inbounds?management_id=in.${quotedIds(managementIds)}&select=data`) : [],
    orderIds.length ? databaseRows(`dev_purchase_orders?purchase_order_id=in.${quotedIds(orderIds)}&select=purchase_order_id,data`) : [],
    productIds.length ? databaseRows(`dev_products?product_id=in.${quotedIds(productIds)}&select=product_id,data`) : []
  ]);
  const inboundByKey = new Map(inboundRows.map(row => {
    const data = row.data as JsonRecord;
    return [JSON.stringify([data.managementId, data.productId]), data] as const;
  }));
  const writeBatched = async (dataset: string, keys: string[], records: JsonRecord[], scopeField: string) => {
    for (let offset = 0; offset < keys.length; offset += 15) {
      const batchKeys = keys.slice(offset, offset + 15);
      const keySet = new Set(batchKeys);
      const batchRecords = records.filter((record) => keySet.has(String(record[scopeField] || "").trim()));
      const token = await createSheetSyncToken("apps_script", 10 * 60 * 1000);
      await fetchAppsScript("applySheetBackupRows", { token, dataset, keys: batchKeys, records: batchRecords });
    }
  };
  if (managementIds.length) {
    await writeBatched("boxes", managementIds, mapInventoryBoxRows(boxRows), "managementId");
    const mappedStock = mapInventoryRecordRows(stockRows).map(row => {
      const inbound = inboundByKey.get(JSON.stringify([row.managementId, row.productId]));
      return {
        ...row,
        storage: String(row.storage || row.originalStorage || "미지정").trim() || "미지정",
        boxTotalCount: inbound?.boxTotalCount ?? row.boxTotalCount,
        status: row.stockStatus
      };
    });
    await writeBatched("stock", managementIds, mappedStock, "managementId");
  }
  if (orderIds.length) {
    const mappedOrders = orderRows.map(row => ({
      ...(row.data as JsonRecord),
      purchaseOrderId: String((row.data as JsonRecord)?.purchaseOrderId || row.purchase_order_id || "").trim()
    }));
    await writeBatched("orders", orderIds, mappedOrders, "purchaseOrderId");
  }
  if (productIds.length) {
    const mappedProducts = productRows.map(row => ({
      ...(row.data as JsonRecord),
      productId: String((row.data as JsonRecord)?.productId || row.product_id || "").trim()
    }));
    await writeBatched("products", productIds, mappedProducts, "productId");
  }
}

async function runNightlySheetSync() {
  let claimed = 0;
  let synced = 0;
  let failed = 0;
  const maxBatches = 1;

  for (let batchIndex = 0; batchIndex < maxBatches; batchIndex += 1) {
    const items = await databaseRequest("rpc/claim_dev_sheet_outbox", {
      method: "POST",
      body: JSON.stringify({ p_limit: 1 })
    }) as JsonRecord[];
    if (!items.length) break;
    claimed += items.length;

    let results: JsonRecord[];
    let replayItems = items;
    try {
      replayItems = await Promise.all(items.map((item) => hydrateSheetOutboxItem(item)));
      const [item] = replayItems;
      if (shouldUseDirectCanonicalBackup(item)) {
        await syncCanonicalSheetBackup(item);
        results = [{ id: item.id, ok: true, data: { canonicalSynced: true } }];
      } else {
        const token = await createSheetSyncToken("apps_script", 10 * 60 * 1000);
        const response = await fetchAppsScript("applySupabaseOutbox", { token, items: replayItems });
        results = Array.isArray(response.results) ? response.results as JsonRecord[] : [];
        const firstResult = results.find((entry) => String(entry.id) === String(item.id));
        if (firstResult && firstResult.ok !== true && !hasPendingDriveAttachment(item)) {
          const targets = collectCanonicalBackupTargets(item);
          if (targets.managementIds.length || targets.orderIds.length || targets.productIds.length) {
            await syncCanonicalSheetBackup(item);
            results = [{
              id: item.id,
              ok: true,
              data: { canonicalFallbackSynced: true, replayError: String(firstResult.message || "") }
            }];
          }
        }
      }
      const returnedIds = new Set(results.map((result) => String(result.id)));
      for (const item of items) {
        if (!returnedIds.has(String(item.id))) {
          results.push({ id: item.id, ok: false, message: "Apps Script 동기화 결과가 누락되었습니다." });
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      results = items.map((item) => ({ id: item.id, ok: false, message }));
    }

    await applyInboundAttachmentResults(replayItems, results);
    const summary = await finishSheetOutbox(results);
    synced += Number(summary.synced || 0);
    failed += Number(summary.failed || 0);
    if (results.some((result) => result.ok !== true)) break;
  }

  return { claimed, synced, failed, source: "supabase-outbox" };
}

async function syncDataset(dataset: SnapshotDataset) {
  const definition = SNAPSHOT_DEFINITIONS[dataset];
  const data = await fetchAppsScript(definition.action, definition.payload);
  const now = new Date().toISOString();
  await databaseRequest("api_snapshots?on_conflict=dataset", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      dataset,
      payload: data,
      record_count: definition.getRecordCount(data),
      source_refreshed_at: now,
      updated_at: now
    })
  });
  return { dataset, recordCount: definition.getRecordCount(data), refreshedAt: now };
}

async function syncDatasets(datasets: SnapshotDataset[]) {
  return Promise.all(datasets.map((dataset) => syncDataset(dataset)));
}

async function handleLogin(request: Request, payload: JsonRecord) {
  const loginData = await fetchAppsScript("login", payload);
  if (loginData.success !== true) {
    return jsonResponse(request, { ok: false, data: loginData, message: loginData.message || "로그인에 실패했습니다." }, 401);
  }

  const token = createSessionToken();
  const tokenHash = await sha256(token);
  const expiresAt = new Date(Date.now() + SESSION_LIFETIME_MS).toISOString();
  await databaseRequest("app_sessions", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      token_hash: tokenHash,
      user_payload: (loginData.user as JsonRecord) || {},
      expires_at: expiresAt
    })
  });

  void databaseRequest(`app_sessions?expires_at=lt.${encodeURIComponent(new Date().toISOString())}`, {
    method: "DELETE"
  }).catch(() => null);

  return jsonResponse(request, {
    ok: true,
    data: {
      ...loginData,
      supabaseSessionToken: token,
      supabaseSessionExpiresAt: expiresAt
    }
  });
}

async function handleBootstrap(request: Request) {
  const existing = await databaseRequest("api_snapshots?select=dataset&limit=1") as JsonRecord[];
  if (existing.length) {
    return jsonResponse(request, { ok: false, message: "초기 동기화가 이미 완료되었습니다." }, 409);
  }
  const synced = await syncDatasets(Object.keys(SNAPSHOT_DEFINITIONS) as SnapshotDataset[]);
  return jsonResponse(request, { ok: true, data: { synced } });
}

async function handleRequest(request: Request) {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: getCorsHeaders(request) });
  }
  if (request.method !== "POST") {
    return jsonResponse(request, { ok: false, message: "POST 요청만 지원합니다." }, 405);
  }
  if (!hasValidPublishableKey(request)) {
    return jsonResponse(request, { ok: false, message: "유효하지 않은 애플리케이션 키입니다." }, 401);
  }

  const { action, payload } = await readRequestBody(request);

  if (action === "login") return handleLogin(request, payload);
  if (action === "bootstrap") return handleBootstrap(request);
  if (action === "verifySheetSyncToken") {
    const valid = await consumeSheetSyncToken(String(payload.token || ""), "apps_script");
    return jsonResponse(request, {
      ok: valid,
      data: { valid },
      message: valid ? undefined : "유효하지 않거나 만료된 동기화 토큰입니다."
    }, valid ? 200 : 401);
  }
  if (action === "runNightlySheetSync") {
    const valid = await consumeSheetSyncToken(String(payload.token || ""), "cron");
    if (!valid) {
      return jsonResponse(request, { ok: false, message: "유효하지 않거나 만료된 예약 작업 토큰입니다." }, 401);
    }
    return jsonResponse(request, { ok: true, data: await runNightlySheetSync() });
  }
  if (
    action === "syncErpOrdersBatch"
    || action === "claimErpSyncRequest"
    || action === "completeErpSyncRequest"
  ) {
    const authHeader = request.headers.get("authorization") || "";
    const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (bearer.startsWith("erp_sync_")) {
      const tokenHash = await sha256(bearer);
      const tokenRows = await databaseRows(
        `seungjin_erp_sync_tokens?token_hash=eq.${encodeURIComponent(tokenHash)}&is_active=eq.true&select=token_hash,label&limit=1`
      );
      if (!tokenRows.length) {
        return jsonResponse(request, { ok: false, message: "유효하지 않은 ERP 동기화 토큰입니다." }, 401);
      }
      const actor = String(tokenRows[0].label || "MacSync").trim();
      if (action === "syncErpOrdersBatch") {
        void databaseRequest(
          `seungjin_erp_sync_tokens?token_hash=eq.${encodeURIComponent(tokenHash)}`,
          {
            method: "PATCH",
            headers: { Prefer: "return=minimal" },
            body: JSON.stringify({ last_used_at: new Date().toISOString() })
          }
        ).catch(() => null);
        return jsonResponse(request, {
          ok: true,
          data: await upsertErpOrdersBatch({ databaseRequest, databaseRows, payload, syncedBy: actor })
        });
      }
      if (action === "claimErpSyncRequest") {
        return jsonResponse(request, {
          ok: true,
          data: await claimErpSyncRequest({ databaseRequest, databaseRows })
        });
      }
      return jsonResponse(request, {
        ok: true,
        data: await completeErpSyncRequest({ databaseRequest, payload })
      });
    }
  }

  const session = await readSession(request);
  if (!session) {
    return jsonResponse(request, { ok: false, message: "로그인이 만료되었습니다. 다시 로그인해주세요." }, 401);
  }
  const movementPlanViewer = session.user_payload?.role === "movement_plan_viewer";
  if (movementPlanViewer && action !== "getMovementPlan") {
    return jsonResponse(request, { ok: false, message: "조회 전용 계정은 입출고 계획만 볼 수 있습니다." }, 403);
  }

  if (action === "refresh") {
    return jsonResponse(request, {
      ok: true,
      data: {
        synced: [],
        source: "supabase-canonical",
        message: "Supabase 원본 데이터는 별도 스프레드시트 새로고침이 필요하지 않습니다."
      }
    });
  }

  if (action === "getProductionPlanStaff") {
    // Always authenticate first, including when returning an existing staff snapshot.
    return jsonResponse(request, {ok:true,data:await readProductionPlanStaff()});
  }
  if (action === "getProductionPlanReference") {
    const token = await createSheetSyncToken("apps_script",60 * 1000);
    return jsonResponse(request, {ok:true,data:await fetchAppsScript(action,{token})});
  }

  if (action === "getMovementPlan" || action === "saveMovementPlan") {
    if (session.user_payload.role !== "admin" && !movementPlanViewer) {
      return jsonResponse(request, { ok: false, message: "관리자만 입출고 계획을 이용할 수 있습니다." }, 403);
    }
    const data = action === "getMovementPlan"
      ? await (payload.includeActuals === true ? readMovementPlanWithActuals : readMovementPlan)(databaseRequest, payload.date)
      : await saveMovementPlan(databaseRequest, payload, String(session.user_payload.name || "").trim() || session.user_payload.accountId);
    return data ? jsonResponse(request, { ok: true, data })
      : jsonResponse(request, { ok: false, message: "다른 화면에서 이 날짜의 계획을 변경했습니다." }, 409);
  }

  if (action === "getProductionPlan" || action === "saveProductionPlan" || action === "saveProductionBaseline") {
    if (session.user_payload.role !== "admin") {
      return jsonResponse(request, { ok: false, message: "관리자만 생산계획을 이용할 수 있습니다." }, 403);
    }
    const actor = String(session.user_payload.name || "").trim() || session.user_payload.accountId;
    if (action === "getProductionPlan") {
      return jsonResponse(request, { ok: true, data: await readProductionPlan({ databaseRows: databaseRequest, payload }) });
    }
    if (action === "saveProductionPlan") {
      return jsonResponse(request, { ok: true, data: await saveProductionPlan({ databaseRequest, payload, userName: actor }) });
    }
    return jsonResponse(request, { ok: true, data: await saveProductionBaseline({ databaseRequest, payload, userName: actor }) });
  }

  if (
    action === "getErpOrders"
    || action === "syncErpOrdersBatch"
    || action === "syncJeonghunErpOrders"
    || action === "linkErpOrderPurchaseOrder"
    || action === "requestErpSync"
    || action === "getErpSyncRequestStatus"
  ) {
    if (session.user_payload.role !== "admin") {
      return jsonResponse(request, { ok: false, message: "관리자만 수주현황을 이용할 수 있습니다." }, 403);
    }
    const actor = String(session.user_payload.name || "").trim() || session.user_payload.accountId;
    if (action === "getErpOrders") {
      return jsonResponse(request, { ok: true, data: await readErpOrders({ databaseRows, payload }) });
    }
    if (action === "requestErpSync") {
      return jsonResponse(request, {
        ok: true,
        data: await createErpSyncRequest({ databaseRequest, databaseRows, payload, requestedBy: actor })
      });
    }
    if (action === "getErpSyncRequestStatus") {
      return jsonResponse(request, {
        ok: true,
        data: await getErpSyncRequestStatus({ databaseRows, payload })
      });
    }
    if (action === "syncErpOrdersBatch") {
      return jsonResponse(request, {
        ok: true,
        data: await upsertErpOrdersBatch({ databaseRequest, databaseRows, payload, syncedBy: actor })
      });
    }
    if (action === "syncJeonghunErpOrders") {
      return jsonResponse(request, {
        ok: true,
        data: await syncJeonghunErpOrders({
          databaseRequest,
          databaseRows,
          account: Deno.env.get("JEONGHUN_ERP_ID") || "",
          password: Deno.env.get("JEONGHUN_ERP_PW") || "",
          syncedBy: actor
        })
      });
    }
    return jsonResponse(request, {
      ok: true,
      data: await linkErpOrderPurchaseOrder({ databaseRequest, payload })
    });
  }

  if (action === "listFloorPlans" || action === "getFloorPlan" || action === "saveFloorPlan" || action === "deleteFloorPlan") {
    if (session.user_payload.role !== "admin") {
      return jsonResponse(request, { ok: false, message: "관리자만 현장 도면을 이용할 수 있습니다." }, 403);
    }
    if (action === "listFloorPlans") {
      return jsonResponse(request, { ok: true, data: await listFloorPlans(databaseRequest) });
    }
    if (action === "deleteFloorPlan") {
      return jsonResponse(request, { ok: true, data: await deleteFloorPlan(databaseRequest, payload.planKey) });
    }
    const data = action === "getFloorPlan"
      ? await readFloorPlan(databaseRequest, payload.planKey)
      : await saveFloorPlan(databaseRequest, payload, String(session.user_payload.name || "").trim() || session.user_payload.accountId);
    return data ? jsonResponse(request, { ok: true, data })
      : jsonResponse(request, { ok: false, message: "다른 화면에서 현장 도면을 먼저 수정했습니다. 새로고침 후 다시 저장해주세요." }, 409);
  }

  if (action === "getSheetBackupNotifications") {
    return jsonResponse(request, {
      ok: true,
      data: await operationalReads.backupNotifications({
        force: payload.force === true && session.user_payload.role === "admin",
        readSnapshot: readSheetBackupNotifications
      }),
      meta: { source: "supabase-sheet-outbox" }
    });
  }

  if (action === "getServerUsage") {
    return jsonResponse(request, {
      ok: true,
      data: await readServerUsage(),
      meta: { source: "supabase-live-database-size" }
    });
  }

  if (action === "getCommonContainerShipping") {
    const shipping = await readCommonContainerShipping(payload);
    const resolvedProductId = String(shipping.product?.productId || shipping.product?.productCode || payload.productId || "").trim();
    const openOrders = shipping.product && commonContainerInfo(shipping.product).isCommonContainer && resolvedProductId
      ? await readOpenOrdersForCommonContainer(resolvedProductId)
      : [];
    return jsonResponse(request, { ok: true, data: { ...shipping, openOrders } });
  }

  if (action === "getMobilePendingShipping" || action === "getMobileInventory") {
    const scope = action === "getMobilePendingShipping" ? {scope: "shipping"} : payload;
    return jsonResponse(request, { ok: true, data: await readMobileInventory(scope) });
  }

  if (action === "getInventoryBoxByQr") {
    return jsonResponse(request, { ok: true, data: await readInventoryBoxByQr(payload) });
  }

  if (action === "getInboundBoxQrs") {
    const result = await readInboundBoxQrs(payload);
    scheduleInboundQrStatusUpdate(payload, result);
    return jsonResponse(request, {
      ok: true,
      data: result,
      meta: { source: "supabase-canonical-scoped" }
    });
  }

  if (action === "saveMobileShipping") {
    if (!String(payload.managementId || "").trim() || !String(payload.productId || "").trim()) {
      throw new ValidationError("출고할 입고 건과 제품을 다시 선택해주세요.");
    }
    const isCompletion = payload.status === "출고완료";
    if (payload.status !== "출고대기" && !isCompletion) throw new ValidationError("출고 상태를 확인해주세요.");
    const data = await commitCanonicalMutation("updateShippingStatus", payload, null, isCompletion);
    return jsonResponse(request, { ok: true, data });
  }

  if (action === "getInboundProductCorrection" || action === "changeInboundProduct") {
    if (session.user_payload.role !== "admin") {
      return jsonResponse(request, { ok: false, message: "관리자만 입고 제품을 변경할 수 있습니다." }, 403);
    }
    const { managementId, previousProductId, productId, purchaseOrderId, expectedPurchaseOrderId, expectedCorrectionRevision } = payload;
    if (action === "getInboundProductCorrection") {
      if (![managementId, productId].every(value => typeof value === "string" && value.trim())) {
        throw new ValidationError("제품을 변경할 입고를 선택해주세요.");
      }
      const identity = { managementId: String(managementId).trim(), productId: String(productId).trim() };
      const state = await loadInboundQrState(identity);
      const snapshot = await readInboundProductCorrectionSnapshot(state, identity.managementId, identity.productId);
      return jsonResponse(request, { ok: true, data: {
        ...getInboundProductCorrectionImpact(snapshot.inbound, snapshot.boxes),
        currentPurchaseOrderId: snapshot.inbound?.purchaseOrderId || "",
        revision: snapshot.revision
      } });
    }
    if (![managementId, previousProductId, productId].every(value => typeof value === "string" && value.trim())
      || String(productId).trim() === String(previousProductId).trim()) {
      throw new ValidationError("변경할 입고와 새 제품을 선택해주세요.");
    }
    if (expectedCorrectionRevision !== undefined && (typeof expectedCorrectionRevision !== "string" ||
      !/^[0-9a-f]{64}$/.test(expectedCorrectionRevision))) throw new ValidationError("제품 변경을 다시 열어주세요.");
    if (expectedCorrectionRevision && typeof purchaseOrderId !== "string") {
      throw new ValidationError("새 제품의 발주 또는 미연결을 선택해주세요.");
    }
    const result = await commitCanonicalMutation(action, {
      managementId: managementId.trim(), previousProductId: previousProductId.trim(), productId: productId.trim(),
      purchaseOrderId, expectedPurchaseOrderId, expectedCorrectionRevision,
      returnInventoryRows: true, userName: session.user_payload.name
    });
    return jsonResponse(request, { ok: true, data: result });
  }

  if (action === "getInboundOrderSplit" || action === "splitInboundOrders") {
    if (session.user_payload.role !== "admin") {
      return jsonResponse(request, { ok: false, message: "관리자만 입고 발주를 나눌 수 있습니다." }, 403);
    }
    const { managementId, productId, expectedRevision, requestId, groups } = payload;
    if (![managementId, productId].every(value => typeof value === "string" && value.trim())) {
      throw new ValidationError("발주를 나눌 입고를 선택해주세요.");
    }
    const inbound = { managementId: managementId.trim(), productId: productId.trim() };
    if (action === "getInboundOrderSplit") {
      const state = await loadInboundOrderSplitState(inbound, true);
      return jsonResponse(request, { ok: true, data: getInboundOrderSplitPreview(state, inbound) });
    }
    if (typeof expectedRevision !== "string" || !/^[0-9a-f]{64}$/.test(expectedRevision) ||
        typeof requestId !== "string" || !/^[0-9a-f-]{36}$/i.test(requestId)) {
      throw new ValidationError("발주 나누기 화면을 다시 열어주세요.");
    }
    const result = await commitCanonicalMutation(action, {
      ...inbound, expectedRevision, requestId, groups,
      fingerprint: await sha256(JSON.stringify([expectedRevision, groups])),
      userName: session.user_payload.name
    });
    return jsonResponse(request, { ok: true, data: result });
  }

  if (action === "cancelInboundBox") {
    if (session.user_payload.role !== "admin") {
      return jsonResponse(request, { ok: false, message: "관리자만 박스 입고를 취소할 수 있습니다." }, 403);
    }
    const { managementId, productId, boxId, expectedQuantity } = payload;
    if (![managementId, productId, boxId].every(value => typeof value === "string" && value.trim())
      || !Number.isSafeInteger(expectedQuantity) || expectedQuantity <= 0) {
      throw new ValidationError("취소할 박스 QR과 수량을 다시 확인해주세요.");
    }
    const result = await commitCanonicalMutation(action, {
      managementId, productId, boxId, expectedQuantity, userName: session.user_payload.name
    });
    return jsonResponse(request, { ok: true, data: result });
  }

  if (action === "getShippedBoxOrderLinks" || action === "linkShippedBoxesToOrder") {
    if (session.user_payload.role !== "admin") {
      return jsonResponse(request, { ok: false, message: "관리자만 기 출고 박스 발주를 연결할 수 있습니다." }, 403);
    }
    const { managementId, productId, expectedRevision, links } = payload;
    if (![managementId, productId].every((value) => typeof value === "string" && value.trim())) {
      throw new ValidationError("기 출고 박스를 연결할 입고를 선택해주세요.");
    }
    const identity = { managementId: managementId.trim(), productId: productId.trim() };
    if (action === "getShippedBoxOrderLinks") {
      const state = await loadShippedBoxOrderLinksState(identity, true);
      return jsonResponse(request, { ok: true, data: getShippedBoxOrderLinks(state, identity) });
    }
    if (expectedRevision !== undefined && (typeof expectedRevision !== "string" || !/^[0-9a-f]{64}$/.test(expectedRevision))) {
      throw new ValidationError("기 출고 발주 연결 창을 다시 열어주세요.");
    }
    const result = await commitCanonicalMutation(action, {
      ...identity,
      expectedRevision,
      links,
      returnInventoryRows: true,
      userName: session.user_payload.name
    });
    return jsonResponse(request, { ok: true, data: result });
  }

  if (action === "reassignCommonContainerShippingOrder") {
    if (session.user_payload.role !== "admin") {
      return jsonResponse(request, { ok: false, message: "관리자만 출고 연결 발주를 변경할 수 있습니다." }, 403);
    }
    const result = await commitCanonicalMutation(action, {
      boxId: String(payload.boxId || "").trim(),
      productId: String(payload.productId || "").trim(),
      productName: String(payload.productName || "").trim(),
      purchaseOrderId: String(payload.purchaseOrderId || "").trim(),
      userName: session.user_payload.name
    });
    return jsonResponse(request, { ok: true, data: result });
  }

  if (SUPABASE_MUTATION_ACTIONS.has(action)) {
    const result = await commitCanonicalMutation(action, payload);
    return jsonResponse(request, {
      ok: true,
      data: result,
      meta: { source: "supabase-canonical" }
    });
  }

  if(action==="getAdditionalProductionSources") {
    const state=await loadAdditionalProductionState(payload);
    return jsonResponse(request,{ok:true,data:{boxes:getAdditionalProductionSources(state,payload),stateVersion:state.version}});
  }

  if (ACTION_DATASETS[action] || action === "getInventoryVersion") {
    const data = await readCanonicalAction(action, payload);
    return jsonResponse(request, {
      ok: true,
      data,
      meta: { source: "supabase-canonical" }
    });
  }

  return jsonResponse(request, { ok: false, message: `지원하지 않는 요청입니다: ${action}` }, 400);
}

Deno.serve(async (request) => {
  try {
    return await handleRequest(request);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const clientError = publicError(error, CLIENT_SAFE_ERROR_MESSAGES, ShippingStateConflict);
    console.error("Seungjin DEV gateway error:", errorMessage);
    return jsonResponse(request, {
      ok: false,
      message: clientError.message
    }, clientError.status);
  }
});
