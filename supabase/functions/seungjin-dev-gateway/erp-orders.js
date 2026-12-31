import { ValidationError } from "./request-errors.js";

export const ERP_COMPANIES = {
  jeonghun: { code: "jeonghun", name: "(주)정훈", shortName: "정훈" },
  kr: { code: "kr", name: "(주)케이알", shortName: "케이알" },
  jangup: { code: "jangup", name: "(주)장업시스템", shortName: "장업" }
};

export function normalizeCompanyCode(value) {
  const raw = String(value || "").trim().toLowerCase();
  if (raw === "jeonghun" || raw === "정훈" || raw === "(주)정훈") return "jeonghun";
  if (raw === "kr" || raw === "케이알" || raw === "(주)케이알") return "kr";
  if (raw === "jangup" || raw === "장업" || raw === "장업시스템" || raw === "(주)장업시스템") return "jangup";
  throw new ValidationError("지원하지 않는 ERP 업체 코드입니다.");
}

export function normalizeIsoDate(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  let m = text.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
  if (m) {
    return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  }
  m = text.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) {
    return `${m[1]}-${m[2]}-${m[3]}`;
  }
  m = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) {
    return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  }
  return "";
}

export function parseIntegerQuantity(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, Math.trunc(value));
  }
  const cleaned = String(value ?? "").replaceAll(",", "").trim();
  const matched = cleaned.match(/-?\d+(?:\.\d+)?/);
  if (!matched) return 0;
  return Math.max(0, Math.trunc(Number(matched[0])));
}

function cleanText(value, maxLen = 400) {
  return String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, maxLen);
}

export function decodeHtmlEntities(text) {
  return String(text || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(Number(dec) || 32))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCodePoint(parseInt(hex, 16) || 32));
}

function stripTags(html) {
  return decodeHtmlEntities(
    String(html || "")
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<[^>]*>/g, " ")
  )
    .replace(/\s+/g, " ")
    .trim();
}

export function parseJeonghunPodaHtml(html) {
  const source = String(html || "");
  const pageMatch = source.match(/\[\s*(\d+)\s*\/\s*(\d+)\s*\]/);
  const currentPage = pageMatch ? Number(pageMatch[1]) : 1;
  const totalPages = pageMatch ? Number(pageMatch[2]) : 1;

  const rowRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  const rows = [];
  let match;
  while ((match = rowRegex.exec(source)) !== null) {
    const tr = match[1];
    const fieldMatches = [...tr.matchAll(/<span\b[^>]*id="(\d+)_([a-zA-Z0-9_]+)_value"[^>]*>([\s\S]*?)<\/span>/gi)];
    if (!fieldMatches.length) continue;

    const rowId = fieldMatches[0][1];
    const fields = {};
    for (const fm of fieldMatches) {
      fields[fm[2]] = stripTags(fm[3]);
    }
    if (!fields.sujuNum && !fields.sujuProductName) continue;

    const thumbMatch = tr.match(/file\.do\?[^"'<>]*action=thumb[^"'<>]*id=(\d+)/i)
      || tr.match(/file\.do\?[^"'<>]*id=(\d+)[^"'<>]*action=thumb/i);
    const fileId = thumbMatch ? thumbMatch[1] : "";

    const tdMatches = [...tr.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => stripTags(m[1]));
    const processNote = tdMatches.length >= 21 ? tdMatches[20] : "";

    const orderQty = parseIntegerQuantity(fields.quantity);
    const deliveredQty = parseIntegerQuantity(fields.completeQuantity);
    const remainQty = fields.remainQuantity !== undefined && fields.remainQuantity !== ""
      ? parseIntegerQuantity(fields.remainQuantity)
      : Math.max(0, orderQty - deliveredQty);

    const partSummary = [fields.partName, fields.shareProductName].filter(Boolean).join(" · ");
    const noteParts = [
      fields.standard,
      processNote && processNote !== fields.description ? processNote : "",
      fields.description,
      fields.nextProcessCompanyName ? `이동: ${fields.nextProcessCompanyName}` : ""
    ].filter(Boolean);

    rows.push({
      orderKey: `jeonghun:${rowId}`,
      companyCode: "jeonghun",
      companyName: ERP_COMPANIES.jeonghun.name,
      externalOrderNo: cleanText(fields.sujuNum, 100),
      orderDate: normalizeIsoDate(fields.orderDate),
      expectedInboundDate: normalizeIsoDate(fields.preProcessOrderRequestDeliveryDate),
      dueDate: normalizeIsoDate(fields.requestDeliveryDate),
      productCode: "",
      productName: cleanText(fields.sujuProductName, 240),
      partName: cleanText(partSummary, 200),
      processName: cleanText(fields.processType, 80),
      orderQuantity: orderQty,
      deliveredQuantity: deliveredQty,
      remainingQuantity: remainQty,
      note: cleanText(noteParts.join(" / "), 500),
      status: cleanText(fields.isConfirm || "진행중", 40),
      photoUrl: "",
      fileId,
      rawPayload: {
        rowId,
        num: fields.num || "",
        fileId,
        sujuNum: fields.sujuNum || "",
        orderDate: fields.orderDate || "",
        preProcessOrderRequestDeliveryDate: fields.preProcessOrderRequestDeliveryDate || "",
        requestDeliveryDate: fields.requestDeliveryDate || "",
        processType: fields.processType || "",
        sujuProductName: fields.sujuProductName || "",
        shareProductName: fields.shareProductName || "",
        partName: fields.partName || "",
        standard: fields.standard || "",
        isConfirm: fields.isConfirm || "",
        quantity: fields.quantity || "",
        completeQuantity: fields.completeQuantity || "",
        remainQuantity: fields.remainQuantity || "",
        lastIpgoDate: fields.lastIpgoDate || "",
        personInCharge: fields.personInCharge || "",
        nextProcessCompanyName: fields.nextProcessCompanyName || "",
        processNote,
        description: fields.description || ""
      }
    });
  }

  return { currentPage, totalPages, rows };
}

function normalizeIncomingOrder(companyCode, item) {
  const company = ERP_COMPANIES[companyCode];
  const rawKey = cleanText(item?.orderKey || item?.externalKey || item?.externalOrderNo, 160);
  if (!rawKey) throw new ValidationError("수주 고유 키가 누락되었습니다.");
  const orderKey = rawKey.startsWith(`${companyCode}:`) ? rawKey : `${companyCode}:${rawKey}`;

  const orderQuantity = parseIntegerQuantity(item?.orderQuantity);
  const deliveredQuantity = parseIntegerQuantity(item?.deliveredQuantity);
  const remainingQuantity = item?.remainingQuantity !== undefined && item?.remainingQuantity !== null && item?.remainingQuantity !== ""
    ? parseIntegerQuantity(item.remainingQuantity)
    : Math.max(0, orderQuantity - deliveredQuantity);

  const rawPayload = item?.rawPayload && typeof item.rawPayload === "object" && !Array.isArray(item.rawPayload)
    ? item.rawPayload
    : {};

  const photoUrl = String(item?.photoUrl || "").trim();
  const safePhotoUrl = photoUrl.startsWith("data:image/") || photoUrl.startsWith("https://")
    ? photoUrl.slice(0, 60000)
    : "";

  return {
    order_key: orderKey,
    company_code: company.code,
    company_name: company.name,
    external_order_no: cleanText(item?.externalOrderNo, 100),
    order_date: normalizeIsoDate(item?.orderDate),
    expected_inbound_date: normalizeIsoDate(item?.expectedInboundDate),
    due_date: normalizeIsoDate(item?.dueDate),
    product_code: cleanText(item?.productCode, 80),
    product_name: cleanText(item?.productName, 240),
    part_name: cleanText(item?.partName, 200),
    process_name: cleanText(item?.processName, 80),
    order_quantity: orderQuantity,
    delivered_quantity: deliveredQuantity,
    remaining_quantity: remainingQuantity,
    note: cleanText(item?.note, 500),
    status: cleanText(item?.status, 40),
    photo_url: safePhotoUrl,
    raw_payload: rawPayload
  };
}

function formatDbOrderRow(row) {
  return {
    orderKey: row.order_key || "",
    companyCode: row.company_code || "",
    companyName: row.company_name || ERP_COMPANIES[row.company_code]?.name || "",
    externalOrderNo: row.external_order_no || "",
    orderDate: row.order_date || "",
    expectedInboundDate: row.expected_inbound_date || "",
    dueDate: row.due_date || "",
    productCode: row.product_code || "",
    productName: row.product_name || "",
    partName: row.part_name || "",
    processName: row.process_name || "",
    orderQuantity: Number(row.order_quantity) || 0,
    deliveredQuantity: Number(row.delivered_quantity) || 0,
    remainingQuantity: Number(row.remaining_quantity) || 0,
    note: row.note || "",
    status: row.status || "",
    photoUrl: row.photo_url || "",
    rawPayload: row.raw_payload && typeof row.raw_payload === "object" ? row.raw_payload : {},
    linkedPurchaseOrderId: row.linked_purchase_order_id || "",
    linkedPurchaseOrderRound: row.linked_purchase_order_round || "",
    linkedAt: row.linked_at || "",
    isActive: row.is_active !== false,
    syncedAt: row.synced_at || "",
    updatedAt: row.updated_at || ""
  };
}

function formatSyncRunRow(row) {
  return {
    companyCode: row.company_code || "",
    companyName: row.company_name || ERP_COMPANIES[row.company_code]?.name || "",
    status: row.status || "idle",
    fetchedCount: Number(row.fetched_count) || 0,
    activeCount: Number(row.active_count) || 0,
    sourceMode: row.source_mode || "",
    message: row.message || "",
    syncedAt: row.synced_at || "",
    syncedBy: row.synced_by || ""
  };
}

export async function readErpOrders({ databaseRows, payload }) {
  const companyFilter = payload?.companyCode ? normalizeCompanyCode(payload.companyCode) : "";
  const includeInactive = payload?.includeInactive === true;

  const filters = [];
  if (companyFilter) filters.push(`company_code=eq.${encodeURIComponent(companyFilter)}`);
  if (!includeInactive) filters.push("is_active=eq.true");
  const filterQuery = filters.length ? `${filters.join("&")}&` : "";

  const [orderRows, syncRows] = await Promise.all([
    databaseRows(
      `seungjin_erp_orders?${filterQuery}select=order_key,company_code,company_name,external_order_no,order_date,expected_inbound_date,due_date,product_code,product_name,part_name,process_name,order_quantity,delivered_quantity,remaining_quantity,note,status,photo_url,raw_payload,linked_purchase_order_id,linked_purchase_order_round,linked_at,is_active,synced_at,updated_at&order=due_date.asc,order_date.desc,order_key.desc`
    ),
    databaseRows(
      "seungjin_erp_sync_runs?select=company_code,company_name,status,fetched_count,active_count,source_mode,message,synced_at,synced_by&order=company_code.asc"
    )
  ]);

  const syncByCode = new Map(syncRows.map((row) => [row.company_code, formatSyncRunRow(row)]));
  const syncRuns = Object.values(ERP_COMPANIES).map((company) => (
    syncByCode.get(company.code) || {
      companyCode: company.code,
      companyName: company.name,
      status: "idle",
      fetchedCount: 0,
      activeCount: 0,
      sourceMode: "",
      message: "아직 동기화되지 않았습니다.",
      syncedAt: "",
      syncedBy: ""
    }
  ));

  return {
    orders: orderRows.map(formatDbOrderRow),
    syncRuns
  };
}

export async function upsertErpOrdersBatch({ databaseRequest, databaseRows, payload, syncedBy = "Admin" }) {
  const companyCode = normalizeCompanyCode(payload?.companyCode);
  const company = ERP_COMPANIES[companyCode];
  const rawOrders = Array.isArray(payload?.orders) ? payload.orders : null;
  if (!rawOrders) throw new ValidationError("동기화할 수주 목록 배열이 필요합니다.");
  if (rawOrders.length > 2000) throw new ValidationError("한 번에 동기화할 수 있는 수주 건수를 초과했습니다.");

  const replaceActive = payload?.replaceActive !== false;
  const sourceMode = cleanText(payload?.sourceMode || "mac-sync", 40);
  const actor = cleanText(syncedBy || "Admin", 60);
  const nowIso = new Date().toISOString();

  const deduped = new Map();
  for (const item of rawOrders) {
    const normalized = normalizeIncomingOrder(companyCode, item);
    deduped.set(normalized.order_key, normalized);
  }
  const incomingList = [...deduped.values()];
  const incomingKeys = new Set(incomingList.map((r) => r.order_key));

  const existingRows = await databaseRows(
    `seungjin_erp_orders?company_code=eq.${encodeURIComponent(companyCode)}&select=order_key,photo_url,linked_purchase_order_id,linked_purchase_order_round,linked_at,is_active`
  );
  const existingByKey = new Map(existingRows.map((row) => [row.order_key, row]));

  const rowsToUpsert = incomingList.map((row) => {
    const prev = existingByKey.get(row.order_key);
    return {
      ...row,
      photo_url: row.photo_url || prev?.photo_url || "",
      linked_purchase_order_id: prev?.linked_purchase_order_id || "",
      linked_purchase_order_round: prev?.linked_purchase_order_round || "",
      linked_at: prev?.linked_at || null,
      is_active: true,
      synced_at: nowIso,
      updated_at: nowIso
    };
  });

  if (rowsToUpsert.length > 0) {
    const chunkSize = 200;
    for (let i = 0; i < rowsToUpsert.length; i += chunkSize) {
      const chunk = rowsToUpsert.slice(i, i + chunkSize);
      await databaseRequest("seungjin_erp_orders?on_conflict=order_key", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify(chunk)
      });
    }
  }

  let deactivatedCount = 0;
  if (replaceActive) {
    const toDeactivate = existingRows
      .filter((row) => row.is_active !== false && !incomingKeys.has(row.order_key))
      .map((row) => row.order_key);
    deactivatedCount = toDeactivate.length;
    if (toDeactivate.length > 0) {
      const chunkSize = 100;
      for (let i = 0; i < toDeactivate.length; i += chunkSize) {
        const chunk = toDeactivate.slice(i, i + chunkSize);
        const inExpr = chunk.map((k) => `"${String(k).replaceAll('"', '\\"')}"`).join(",");
        await databaseRequest(
          `seungjin_erp_orders?order_key=in.(${encodeURIComponent(inExpr)})`,
          {
            method: "PATCH",
            headers: { Prefer: "return=minimal" },
            body: JSON.stringify({ is_active: false, updated_at: nowIso })
          }
        );
      }
    }
  }

  const syncRun = {
    company_code: company.code,
    company_name: company.name,
    status: "ok",
    fetched_count: incomingList.length,
    active_count: incomingList.length,
    source_mode: sourceMode,
    message: `${incomingList.length}건 동기화 완료`,
    synced_at: nowIso,
    synced_by: actor
  };
  await databaseRequest("seungjin_erp_sync_runs?on_conflict=company_code", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify([syncRun])
  });

  return {
    companyCode: company.code,
    companyName: company.name,
    fetchedCount: incomingList.length,
    deactivatedCount,
    syncedAt: nowIso,
    syncRun: formatSyncRunRow(syncRun)
  };
}

export async function linkErpOrderPurchaseOrder({ databaseRequest, payload }) {
  const orderKey = cleanText(payload?.orderKey, 160);
  if (!orderKey) throw new ValidationError("연결할 수주 항목을 선택해주세요.");
  const purchaseOrderId = cleanText(payload?.purchaseOrderId, 120);
  const purchaseOrderRound = cleanText(payload?.purchaseOrderRound, 120);
  const nowIso = new Date().toISOString();

  const updated = await databaseRequest(
    `seungjin_erp_orders?order_key=eq.${encodeURIComponent(orderKey)}&select=order_key,linked_purchase_order_id,linked_purchase_order_round,linked_at`,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        linked_purchase_order_id: purchaseOrderId,
        linked_purchase_order_round: purchaseOrderId ? purchaseOrderRound : "",
        linked_at: purchaseOrderId ? nowIso : null,
        updated_at: nowIso
      })
    }
  );
  if (!Array.isArray(updated) || !updated.length) {
    throw new ValidationError("수주 항목을 찾을 수 없습니다.");
  }
  return {
    orderKey,
    linkedPurchaseOrderId: updated[0].linked_purchase_order_id || "",
    linkedPurchaseOrderRound: updated[0].linked_purchase_order_round || "",
    linkedAt: updated[0].linked_at || ""
  };
}

function extractCookies(headers) {
  const cookies = [];
  if (typeof headers.getSetCookie === "function") {
    for (const c of headers.getSetCookie()) {
      const pair = String(c || "").split(";")[0].trim();
      if (pair) cookies.push(pair);
    }
  } else {
    const raw = headers.get("set-cookie") || "";
    for (const part of raw.split(/,(?=\s*[A-Za-z0-9_.-]+=)/)) {
      const pair = part.split(";")[0].trim();
      if (pair) cookies.push(pair);
    }
  }
  return cookies.join("; ");
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function syncJeonghunErpOrders({
  databaseRequest,
  databaseRows,
  account,
  password,
  syncedBy = "Admin",
  baseUrl = "http://coerp.jeong-hun.co.kr"
}) {
  const userAccount = String(account || "").trim();
  const userPassword = String(password || "").trim();
  if (!userAccount || !userPassword) {
    throw new ValidationError("정훈 웹 ERP 동기화 계정이 설정되지 않았습니다. Mac 동기화 도구 또는 서버 시크릿 설정 후 다시 시도해주세요.");
  }

  const loginBody = new URLSearchParams({ account: userAccount, password: userPassword }).toString();
  const loginRes = await fetch(`${baseUrl}/login.do`, {
    method: "POST",
    redirect: "manual",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: loginBody
  });
  const cookieHeader = extractCookies(loginRes.headers);
  if (!cookieHeader) {
    throw new Error("정훈 ERP 로그인 세션을 받지 못했습니다.");
  }

  const allRows = [];
  let totalPages = 1;
  for (let page = 1; page <= Math.min(totalPages, 10); page += 1) {
    const listUrl = page === 1
      ? `${baseUrl}/list.do?fid=PODA`
      : `${baseUrl}/list.do?fid=PODA&PODA_pageno=${page}`;
    const listRes = await fetch(listUrl, {
      method: "GET",
      headers: { Cookie: cookieHeader }
    });
    if (!listRes.ok) {
      throw new Error(`정훈 ERP 수주 목록 조회 실패 (${listRes.status})`);
    }
    const html = await listRes.text();
    if (html.includes("id=\"login_form\"")) {
      throw new Error("정훈 ERP 로그인 인증에 실패했습니다.");
    }
    const parsed = parseJeonghunPodaHtml(html);
    totalPages = parsed.totalPages || 1;
    allRows.push(...parsed.rows);
  }

  // Fetch small JPEG thumbnails (safe cap: up to 40 photos, <= 35KB each) as data URIs for HTTPS display.
  const thumbCache = new Map();
  let fetchedPhotos = 0;
  for (const row of allRows) {
    if (!row.fileId || fetchedPhotos >= 40) continue;
    if (thumbCache.has(row.fileId)) {
      row.photoUrl = thumbCache.get(row.fileId);
      continue;
    }
    try {
      const imgRes = await fetch(`${baseUrl}/file.do?action=thumb&id=${encodeURIComponent(row.fileId)}&type=.jpg`, {
        method: "GET",
        headers: { Cookie: cookieHeader }
      });
      if (imgRes.ok) {
        const buf = await imgRes.arrayBuffer();
        if (buf.byteLength > 0 && buf.byteLength <= 35000) {
          const contentType = (imgRes.headers.get("content-type") || "image/jpeg").split(";")[0].trim();
          const dataUri = `data:${contentType};base64,${arrayBufferToBase64(buf)}`;
          thumbCache.set(row.fileId, dataUri);
          row.photoUrl = dataUri;
          fetchedPhotos += 1;
        }
      }
    } catch (_err) {
      // Photo is optional; keep row sync resilient.
    }
  }

  const summary = await upsertErpOrdersBatch({
    databaseRequest,
    databaseRows,
    payload: {
      companyCode: "jeonghun",
      orders: allRows,
      replaceActive: true,
      sourceMode: "edge-http"
    },
    syncedBy
  });

  const latest = await readErpOrders({ databaseRows, payload: {} });
  return {
    ...summary,
    ...latest
  };
}

function normalizeSyncRequestCompany(value) {
  const raw = String(value || "all").trim().toLowerCase();
  if (raw === "all" || raw === "") return "all";
  return normalizeCompanyCode(raw);
}

export async function createErpSyncRequest({ databaseRequest, databaseRows, payload, requestedBy = "Admin" }) {
  const companyCode = normalizeSyncRequestCompany(payload?.companyCode);
  const nowIso = new Date().toISOString();
  const recentCutoff = new Date(Date.now() - 15 * 1000).toISOString();

  // Reuse an active pending/running request created within the last 15s to prevent duplicate storms.
  const existing = await databaseRows(
    `seungjin_erp_sync_requests?status=in.(pending,running)&requested_at=gte.${encodeURIComponent(recentCutoff)}&order=requested_at.desc&limit=1`
  );
  if (existing.length) {
    return {
      requestId: existing[0].id,
      companyCode: existing[0].company_code,
      status: existing[0].status,
      requestedAt: existing[0].requested_at
    };
  }

  const inserted = await databaseRequest("seungjin_erp_sync_requests", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify([{
      company_code: companyCode,
      status: "pending",
      requested_by: cleanText(requestedBy, 80) || "Admin",
      requested_at: nowIso,
      summary: {},
      error_message: ""
    }])
  });
  const row = Array.isArray(inserted) ? inserted[0] : inserted;
  return {
    requestId: row?.id || "",
    companyCode: row?.company_code || companyCode,
    status: row?.status || "pending",
    requestedAt: row?.requested_at || nowIso
  };
}

export async function getErpSyncRequestStatus({ databaseRows, payload }) {
  const requestId = cleanText(payload?.requestId, 80);
  if (!requestId) throw new ValidationError("동기화 요청 ID가 필요합니다.");
  const rows = await databaseRows(
    `seungjin_erp_sync_requests?id=eq.${encodeURIComponent(requestId)}&limit=1`
  );
  if (!rows.length) {
    throw new ValidationError("동기화 요청을 찾을 수 없습니다.");
  }
  const reqRow = rows[0];
  const base = {
    requestId: reqRow.id,
    companyCode: reqRow.company_code,
    status: reqRow.status,
    requestedAt: reqRow.requested_at || "",
    startedAt: reqRow.started_at || "",
    finishedAt: reqRow.finished_at || "",
    summary: reqRow.summary || {},
    errorMessage: reqRow.error_message || ""
  };
  if (reqRow.status === "done") {
    const latest = await readErpOrders({ databaseRows, payload: {} });
    return { ...base, ...latest };
  }
  return base;
}

export async function claimErpSyncRequest({ databaseRequest, databaseRows }) {
  const staleCutoff = new Date(Date.now() - 120 * 1000).toISOString();
  const pending = await databaseRows(
    `seungjin_erp_sync_requests?status=eq.pending&requested_at=gte.${encodeURIComponent(staleCutoff)}&order=requested_at.asc&limit=1`
  );
  if (!pending.length) {
    return { request: null };
  }
  const target = pending[0];
  const nowIso = new Date().toISOString();
  const updated = await databaseRequest(
    `seungjin_erp_sync_requests?id=eq.${encodeURIComponent(target.id)}&status=eq.pending`,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ status: "running", started_at: nowIso })
    }
  );
  const claimed = Array.isArray(updated) && updated.length ? updated[0] : null;
  if (!claimed) return { request: null };
  return {
    request: {
      requestId: claimed.id,
      companyCode: claimed.company_code,
      requestedBy: claimed.requested_by || "",
      requestedAt: claimed.requested_at || ""
    }
  };
}

export async function completeErpSyncRequest({ databaseRequest, payload }) {
  const requestId = cleanText(payload?.requestId, 80);
  if (!requestId) throw new ValidationError("동기화 요청 ID가 필요합니다.");
  const status = payload?.status === "error" ? "error" : "done";
  const nowIso = new Date().toISOString();
  const summary = payload?.summary && typeof payload.summary === "object" ? payload.summary : {};
  const errorMessage = cleanText(payload?.errorMessage, 500);
  await databaseRequest(
    `seungjin_erp_sync_requests?id=eq.${encodeURIComponent(requestId)}`,
    {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        status,
        finished_at: nowIso,
        summary,
        error_message: errorMessage
      })
    }
  );
  return { requestId, status, finishedAt: nowIso };
}
