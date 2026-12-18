const APP_ENVIRONMENTS = {
  prod: {
    label: 'PRD',
    scriptId: '1Fk0-HC_EFMXUbu-DcKoKXy2jkuFc1_rI7boX838uRjnntaXC7HYjik1U',
    spreadsheetId: '1XkrXqPFpB2dtGrT8KiV3OyUzM6PbVAxHlZlQeDUFQAI',
    driveRootFolderId: '1iHb4bqT45OHkzvYZR8bfH943i071UdPV',
    defectPhotoRootFolderId: '1iHb4bqT45OHkzvYZR8bfH943i071UdPV'
  },
  dev: {
    label: 'DEV',
    scriptId: '1_hEv8hS-RslSbT4J1hYHMvdHwoHgRvs2vLsNBdXrbyxZFiUgbfT_5c4T',
    spreadsheetId: '1__av_Ww7cuUeVrqPgtDRwGsbI0gmfqppxcULpI4WIhg',
    driveRootFolderId: '1nHvct8X2B7cX9cPHgq7F3A8x8EAlDQo3',
    defectPhotoRootFolderId: '1nHvct8X2B7cX9cPHgq7F3A8x8EAlDQo3'
  }
};

const CONFIG = buildRuntimeConfig_();
const API_READ_CACHE_TTL_SECONDS = 45;
const INVENTORY_DASHBOARD_CACHE_TTL_SECONDS = 300;
const INVENTORY_QR_LOOKUP_CACHE_TTL_SECONDS = 300;
const INVENTORY_QR_HEADER_CACHE_TTL_SECONDS = 21600;
const API_READ_CACHE_CHUNK_SIZE = 70000;
const API_READ_CACHE_SCHEMA_VERSION = 'v7';
const API_READ_CACHE_VERSION_PROPERTY = 'API_READ_CACHE_VERSION';
const SUPABASE_ENVIRONMENTS = {
  prod: {
    gatewayUrl: 'https://seungjin-inventory-api.seungjin-cloudflare-20261123.workers.dev',
    publishableKey: 'sb_publishable_sLam9G9WsRekLtl11pw0Mw_sXAv0fVN'
  },
  dev: {
    gatewayUrl: 'https://lponwunagtixddwqkzxx.supabase.co/functions/v1/seungjin-dev-gateway',
    publishableKey: 'sb_publishable_kjj59xENATbzJwnUlKsmGg_uA5lwI0R'
  }
};
const SUPABASE_LAST_SYNCED_OUTBOX_PROPERTY = 'SUPABASE_LAST_SYNCED_OUTBOX_ID';

function buildRuntimeConfig_() {
  const env = getAppEnvironment_();
  const environment = APP_ENVIRONMENTS[env] || APP_ENVIRONMENTS.prod;

  return {
    ENV: env,
    ENV_LABEL: environment.label,
    SPREADSHEET_ID: environment.spreadsheetId,
    DRIVE_ROOT_FOLDER_ID: environment.driveRootFolderId,
    DEFECT_PHOTO_ROOT_FOLDER_ID: environment.defectPhotoRootFolderId,
    SHEET_IDS: {
      STOCK_DB: 425625267,
      BOX_DB: 523859013
    },
    SHEETS: {
      PRODUCTS: '제품DB',
      PURCHASE_ORDERS: '발주관리 DB',
      INBOUND: '입고내역',
      INBOUND_BOXES: '입고박스내역',
      STOCK_DB: '재고 DB',
      BOX_DB: '박스관리 DB',
      INVENTORY: '재고목록',
      INVENTORY_HISTORY: '재고변경이력',
      OUTBOUND: '출고내역',
      WORKS: '작업관리',
      WORK_SCANS: '작업스캔내역',
      USERS: '사용자관리',
      ACCOUNTS: '계정정보'
    }
  };
}

function getAppEnvironment_() {
  try {
    const env = PropertiesService.getScriptProperties().getProperty('APP_ENV');
    const normalized = String(env || '').trim().toLowerCase();
    if (normalized && APP_ENVIRONMENTS[normalized]) {
      return normalized;
    }
  } catch (error) {
    // Ignore property access errors and fall back to script id detection.
  }

  try {
    const scriptId = ScriptApp.getScriptId();
    const matchedEnv = Object.keys(APP_ENVIRONMENTS).find((env) => APP_ENVIRONMENTS[env].scriptId === scriptId);
    return matchedEnv || 'prod';
  } catch (error) {
    return 'prod';
  }
}

function setAppEnvironmentDev() {
  return setAppEnvironment_('dev');
}

function setAppEnvironmentProd() {
  return setAppEnvironment_('prod');
}

function setAppEnvironment_(env) {
  const normalized = String(env || '').trim().toLowerCase();

  if (!APP_ENVIRONMENTS[normalized]) {
    throw new Error(`지원하지 않는 환경입니다: ${env}`);
  }

  PropertiesService.getScriptProperties().setProperty('APP_ENV', normalized);
  return {
    env: normalized,
    label: APP_ENVIRONMENTS[normalized].label,
    spreadsheetId: APP_ENVIRONMENTS[normalized].spreadsheetId
  };
}

function doGet() {
  return jsonResponse({
    ok: true,
    service: 'seungjin-inventory-api',
    env: CONFIG.ENV,
    envLabel: CONFIG.ENV_LABEL,
    message: 'Apps Script API is running.'
  });
}

function doPost(e) {
  try {
    const body = parseBody(e);
    const action = body.action;
    const payload = body.payload || {};

    const routes = getApiRoutes_();

    if (!routes[action]) {
      return jsonResponse({
        ok: false,
        error: 'UNKNOWN_ACTION',
        message: `Unknown action: ${action}`
      });
    }

    const data = routes[action](payload);
    if (isApiMutationAction_(action)) {
      clearApiReadCaches_();
    }

    return jsonResponse({
      ok: true,
      data
    });
  } catch (error) {
    return jsonResponse({
      ok: false,
      error: error.name || 'ERROR',
      message: error.message
    });
  }
}

function getApiRoutes_() {
  return {
    healthCheck,
    authorizeDrive,
    normalizeStockAttachmentLinks,
    login,
    setupSheets,
    getProductionPlanReference,
    getProductionPlanStaff,
    backfillProductProductionRates,
    getProducts: getProductsCached_,
    getPurchaseOrders: getPurchaseOrdersCached_,
    getTodayInbounds: getTodayInboundsCached_,
    getInventoryDashboard: getInventoryDashboardCached_,
    getInventoryByQr,
    getInboundBoxQrs,
    uploadInboundInvoice,
    uploadInboundDefectPhotos,
    uploadProductImage,
    uploadShippingDefectPhotos,
    saveShippingInspection,
    cancelDiscardedBoxes,
    classifyRemainingInventory,
    adjustRemainingInventory,
    updateShippingStatus,
    adjustMissingInventory,
    ensureInventoryAuditColumns,
    ensurePurchaseOrderSheet,
    returnTransferredInventory,
    returnTakenOutInventory,
    updateInventoryBoxMove,
    createProduct,
    updateProduct,
    deleteProduct,
    createPurchaseOrder,
    updatePurchaseOrder,
    deletePurchaseOrder,
    createInbound,
    updateInbound,
    deleteInbound,
    formatProductRows,
    applySupabaseOutbox,
    readSheetBackupRows,
    applySheetBackupRows
  };
}

function getSupabaseEnvironment_() {
  const environment = SUPABASE_ENVIRONMENTS[CONFIG.ENV];

  if (!environment || !environment.gatewayUrl || !environment.publishableKey) {
    throw new Error(`Supabase ${CONFIG.ENV_LABEL || CONFIG.ENV} 환경 설정을 확인할 수 없습니다.`);
  }
  return environment;
}

function verifySupabaseSheetSyncToken_(token) {
  const environment = getSupabaseEnvironment_();
  const response = UrlFetchApp.fetch(environment.gatewayUrl, {
    method: 'post',
    contentType: 'application/json',
    headers: {
      apikey: environment.publishableKey
    },
    payload: JSON.stringify({
      action: 'verifySheetSyncToken',
      payload: { token }
    }),
    muteHttpExceptions: true
  });
  const status = response.getResponseCode();
  const result = JSON.parse(response.getContentText() || '{}');

  if (status !== 200 || !result.ok || !result.data || result.data.valid !== true) {
    throw new Error(result.message || 'Supabase 동기화 토큰을 확인할 수 없습니다.');
  }
}

function authorizeSupabaseSheetSync() {
  try {
    verifySupabaseSheetSyncToken_('authorization-check');
  } catch (error) {
    if (/권한|権限|permission|authorization/i.test(String(error.message || error))) {
      throw error;
    }
  }
  return { authorized: true, env: CONFIG.ENV };
}

function buildSupabaseReplayPayload_(item) {
  const payload = Object.assign({}, item.payload || {});
  const result = item.canonical_result || item.canonicalResult || {};

  if (result.productId) {
    payload.productId = result.productId;
    payload.productCode = result.productId;
    payload['제품 ID'] = result.productId;
  }
  if (result.purchaseOrderId) {
    payload.purchaseOrderId = result.purchaseOrderId;
    payload['발주ID'] = result.purchaseOrderId;
  }
  if (result.managementId) {
    payload.managementId = result.managementId;
    payload['관리 ID'] = result.managementId;
  }
  return payload;
}

function isSupabaseReplaySupersededError_(action, error) {
  if (action !== 'updateShippingStatus') {
    return false;
  }
  const message = String(error && error.message ? error.message : error || '');
  return message.includes('현재 상태에서 변경할 수 있는 박스가 없습니다.')
    || message.includes('선택한 박스는 이미 출고완료 상태입니다.');
}

function applySupabaseOutbox(payload) {
  const token = String(payload.token || '').trim();
  const items = Array.isArray(payload.items) ? payload.items.slice(0, 100) : [];

  if (!token || !items.length) {
    throw new Error('동기화 토큰과 항목이 필요합니다.');
  }
  verifySupabaseSheetSyncToken_(token);

  const allowedActions = new Set([
    'registerAdditionalProduction',
    'createProduct', 'updateProduct', 'deleteProduct', 'backfillProductProductionRates',
    'createPurchaseOrder', 'updatePurchaseOrder', 'deletePurchaseOrder',
    'createInbound', 'updateInbound', 'deleteInbound',
    'getInboundBoxQrs', 'saveShippingInspection', 'cancelDiscardedBoxes',
    'classifyRemainingInventory', 'adjustRemainingInventory', 'updateShippingStatus', 'adjustMissingInventory',
    'updateInventoryBoxMove', 'returnTransferredInventory', 'returnTakenOutInventory'
  ]);
  const routes = getApiRoutes_();
  const properties = PropertiesService.getScriptProperties();
  const propertyName = `${SUPABASE_LAST_SYNCED_OUTBOX_PROPERTY}_${CONFIG.ENV.toUpperCase()}`;
  let lastSyncedId = Number(properties.getProperty(propertyName) || 0);
  const results = [];
  let stoppedByFailure = false;

  items.sort((left, right) => Number(left.id) - Number(right.id));
  items.forEach((item) => {
    const id = Number(item.id);
    const action = String(item.action || '');

    if (!Number.isFinite(id) || id <= 0 || !allowedActions.has(action) || (!routes[action] && action !== 'registerAdditionalProduction')) {
      results.push({ id: item.id, ok: false, message: `지원하지 않는 동기화 항목입니다: ${action}` });
      stoppedByFailure = true;
      return;
    }
    if (id <= lastSyncedId) {
      results.push({ id, ok: true, data: { alreadySynced: true } });
      return;
    }
    if (stoppedByFailure) {
      results.push({ id, ok: false, message: '앞선 항목 실패로 실행을 보류했습니다.' });
      return;
    }

    try {
      const canonical = item.canonical_result || item.canonicalResult || {};
      const data = action === 'registerAdditionalProduction'
        ? replayAdditionalProductionChanges_(canonical)
        : action === 'backfillProductProductionRates'
        ? applyProductProductionRateBackfill_(buildSupabaseReplayPayload_(item))
        : action === 'updateShippingStatus' && canonical.commonContainerBoxChanges
        ? replayCommonContainerBoxChanges_(buildSupabaseReplayPayload_(item), canonical)
        : routes[action](buildSupabaseReplayPayload_(item));
      lastSyncedId = id;
      properties.setProperty(propertyName, String(id));
      results.push({ id, ok: true, data: data || {} });
    } catch (error) {
      if (isSupabaseReplaySupersededError_(action, error)) {
        lastSyncedId = id;
        properties.setProperty(propertyName, String(id));
        results.push({
          id,
          ok: true,
          data: { alreadyApplied: true, superseded: true, message: error.message || String(error) }
        });
        return;
      }
      stoppedByFailure = true;
      results.push({ id, ok: false, message: error.message || String(error) });
    }
  });

  clearApiReadCaches_();
  return { results, lastSyncedId };
}

function getProductsCached_() {
  return getCachedApiData_('products', getProducts);
}

function getPurchaseOrdersCached_() {
  return getCachedApiData_('purchase-orders', getPurchaseOrders);
}

function getInventoryDashboardCached_() {
  return getCachedApiData_(
    'inventory-dashboard-with-category-totals-v3',
    getInventoryDashboard,
    INVENTORY_DASHBOARD_CACHE_TTL_SECONDS
  );
}

function getInventoryByQr(payload) {
  const qr = parseInventoryQrLookup_(payload);
  if (!qr.boxId && !qr.managementId && !qr.productId && !qr.boxNumber) {
    throw new Error('조회할 QR 정보가 없습니다.');
  }

  const cacheKey = getInventoryQrLookupCacheKey_(qr);
  const cachedLookup = readInventoryQrLookupCache_(cacheKey);
  if (cachedLookup?.row) {
    return {
      ...cachedLookup,
      lookupSource: 'qr-cache'
    };
  }

  const dashboardLookup = findInventoryByQrInCachedDashboard_(qr);
  if (dashboardLookup?.row) {
    writeInventoryQrLookupCache_(cacheKey, dashboardLookup);
    return {
      ...dashboardLookup,
      lookupSource: 'dashboard-cache'
    };
  }

  const sheetLookup = findInventoryByQrInSheets_(qr);
  if (sheetLookup?.row) {
    writeInventoryQrLookupCache_(cacheKey, sheetLookup);
  }
  return {
    ...sheetLookup,
    lookupSource: 'sheet'
  };
}

function getInventoryQrLookupCacheKey_(qr) {
  const parts = [
    qr.boxId || '-',
    qr.managementId || '-',
    qr.productId || '-',
    qr.boxNumber || '-'
  ].map((value) => normalizeInventoryQrLookupValue_(value).replace(/[^a-z0-9._-]/g, '_'));
  return `inventory-qr-lookup-v2-${parts.join('-')}`.slice(0, 180);
}

function readInventoryQrLookupCache_(key) {
  try {
    const cached = CacheService.getScriptCache().get(getApiCacheKey_(key));
    return cached ? JSON.parse(cached) : null;
  } catch (error) {
    return null;
  }
}

function writeInventoryQrLookupCache_(key, value) {
  try {
    CacheService.getScriptCache().put(
      getApiCacheKey_(key),
      JSON.stringify(value),
      INVENTORY_QR_LOOKUP_CACHE_TTL_SECONDS
    );
  } catch (error) {
    // QR lookup cache failures must not block the live sheet lookup.
  }
}

function findInventoryByQrInCachedDashboard_(qr) {
  const dashboard = readChunkedApiCache_('inventory-dashboard-with-categories-v2');
  const rows = Array.isArray(dashboard?.rows) ? dashboard.rows : [];

  for (const row of rows) {
    if (qr.managementId && normalizeInventoryQrLookupValue_(row?.managementId) !== qr.managementId) {
      continue;
    }
    if (qr.productId && normalizeInventoryQrLookupValue_(row?.productId) !== qr.productId) {
      continue;
    }

    const matchedBox = getInventoryQrLookupBoxes_(row)
      .find((box) => isInventoryQrLookupBoxMatch_(box, qr));
    if (matchedBox) {
      return { row, box: matchedBox };
    }
  }

  return null;
}

function findInventoryByQrInSheets_(qr) {
  const stockSheet = getSheetByNameOrId_(CONFIG.SHEETS.STOCK_DB, CONFIG.SHEET_IDS.STOCK_DB, '재고 DB');
  const boxSheet = getSheetByNameOrId_(CONFIG.SHEETS.BOX_DB, CONFIG.SHEET_IDS.BOX_DB, '박스관리 DB');
  const boxContext = getInventoryQrSheetContext_(boxSheet, ['박스ID', '관리ID', '제품명']);
  let boxRows = [];

  if (qr.managementId) {
    boxRows = findInventoryQrRowsByValue_(boxSheet, boxContext, ['관리ID', '관리 ID'], qr.managementId);
  } else if (qr.boxId) {
    boxRows = findInventoryQrRowsByValue_(boxSheet, boxContext, ['박스ID', '박스 ID'], qr.boxId);
  }

  const seedBoxRow = boxRows.find((row) => isInventoryQrSourceBoxMatch_(row, qr)) || boxRows[0] || null;
  const managementId = normalizeInventoryQrLookupValue_(
    qr.managementId || (seedBoxRow ? getObjectCell_(seedBoxRow, ['관리ID', '관리 ID']) : '')
  );
  const productId = normalizeInventoryQrLookupValue_(
    qr.productId || (seedBoxRow ? getObjectCell_(seedBoxRow, ['제품ID', '제품 ID']) : '')
  );

  if (!managementId && !productId) {
    return { row: null, box: null };
  }

  if (managementId && (!boxRows.length || !qr.managementId)) {
    boxRows = findInventoryQrRowsByValue_(boxSheet, boxContext, ['관리ID', '관리 ID'], managementId);
  }
  if (productId) {
    boxRows = boxRows.filter((row) => {
      const rowProductId = normalizeInventoryQrLookupValue_(getObjectCell_(row, ['제품ID', '제품 ID']));
      return !rowProductId || rowProductId === productId;
    });
  }

  const stockContext = getInventoryQrSheetContext_(stockSheet, ['관리 ID', '입고일', '제품명']);
  let stockRows = managementId
    ? findInventoryQrRowsByValue_(stockSheet, stockContext, ['관리 ID', '관리ID'], managementId)
    : findInventoryQrRowsByValue_(stockSheet, stockContext, ['제품ID', '제품 ID'], productId);
  if (productId) {
    stockRows = stockRows.filter((row) => {
      return normalizeInventoryQrLookupValue_(getObjectCell_(row, ['제품ID', '제품 ID'])) === productId;
    });
  }
  if (!stockRows.length) {
    return { row: null, box: null };
  }

  const seedStorage = normalizeInventoryQrLookupValue_(
    seedBoxRow ? getObjectCell_(seedBoxRow, ['보관 위치', '보관위치', '보관 장소']) : ''
  );
  const stockRow = stockRows.find((row) => {
    return seedStorage
      && normalizeInventoryQrLookupValue_(getObjectCell_(row, ['보관위치', '보관 위치'])) === seedStorage;
  }) || stockRows[0];

  const resolvedProductId = getObjectCell_(stockRow, ['제품ID', '제품 ID'])
    || (seedBoxRow ? getObjectCell_(seedBoxRow, ['제품ID', '제품 ID']) : '');
  const productMap = {};
  if (resolvedProductId) {
    productMap[resolvedProductId] = {
      productId: resolvedProductId,
      clientName: getObjectCell_(stockRow, ['업체명', '거래처명']),
      productName: getObjectCell_(stockRow, ['제품명']),
      trayQuantity: getObjectCell_(stockRow, ['트레이 수량', '트레이수량']),
      dueDate: getObjectCell_(stockRow, ['납기일'])
    };
  }
  const boxSummaryMap = buildInventoryBoxSummaryMap_(boxRows);
  const todayKey = normalizeDateKey_(Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd'));
  const row = buildInventoryQrDashboardRow_(stockRow, productMap, boxSummaryMap, todayKey);
  const matchedBox = getInventoryQrLookupBoxes_(row).find((box) => isInventoryQrLookupBoxMatch_(box, qr)) || null;

  return { row, box: matchedBox };
}

function getInventoryQrSheetContext_(sheet, requiredHeaders) {
  const lastRow = sheet.getLastRow();
  const headerCacheKey = `sj-${CONFIG.ENV}-inventory-qr-headers-v1-${sheet.getSheetId()}`;
  try {
    const cached = JSON.parse(CacheService.getScriptCache().get(headerCacheKey) || 'null');
    if (cached?.headers?.length && cached?.indexes && cached?.lastColumn) {
      return {
        headers: cached.headers,
        indexes: cached.indexes,
        rowIndex: Number(cached.rowIndex),
        lastRow,
        lastColumn: Number(cached.lastColumn)
      };
    }
  } catch (error) {
    // Header cache misses must fall through to the sheet probe.
  }

  const lastColumn = sheet.getLastColumn();
  if (!lastRow || !lastColumn) {
    return { headers: [], indexes: {}, rowIndex: -1, lastRow, lastColumn };
  }

  const probeRowCount = Math.min(lastRow, 12);
  const values = sheet.getRange(1, 1, probeRowCount, lastColumn).getDisplayValues();
  const headerInfo = findHeaderRow_(values, requiredHeaders);
  if (!headerInfo) {
    return { headers: [], indexes: {}, rowIndex: -1, lastRow, lastColumn };
  }

  const context = {
    headers: headerInfo.headers,
    indexes: indexHeaders_(headerInfo.headers),
    rowIndex: headerInfo.rowIndex,
    lastRow,
    lastColumn
  };
  try {
    CacheService.getScriptCache().put(
      headerCacheKey,
      JSON.stringify({
        headers: context.headers,
        indexes: context.indexes,
        rowIndex: context.rowIndex,
        lastColumn: context.lastColumn
      }),
      INVENTORY_QR_HEADER_CACHE_TTL_SECONDS
    );
  } catch (error) {
    // Header cache failures must not block QR lookup.
  }
  return context;
}

function findInventoryQrRowsByValue_(sheet, context, columnNames, value) {
  const normalizedValue = String(value || '').trim();
  const columnIndex = findHeaderIndex_(context?.indexes || {}, columnNames);
  const startRow = Number(context?.rowIndex) + 2;
  const rowCount = Number(context?.lastRow) - startRow + 1;
  if (!normalizedValue || columnIndex < 0 || startRow < 2 || rowCount <= 0) {
    return [];
  }

  const matches = sheet
    .getRange(startRow, columnIndex + 1, rowCount, 1)
    .createTextFinder(normalizedValue)
    .matchCase(false)
    .matchEntireCell(true)
    .findAll();

  if (!matches.length) {
    return [];
  }

  const rowNumbers = matches.map((match) => match.getRow());
  const firstRow = Math.min.apply(null, rowNumbers);
  const lastRow = Math.max.apply(null, rowNumbers);
  const valuesByRow = sheet
    .getRange(firstRow, 1, lastRow - firstRow + 1, context.lastColumn)
    .getDisplayValues();

  return rowNumbers.map((rowNumber) => {
    const values = valuesByRow[rowNumber - firstRow] || [];
    return context.headers.reduce((row, header, index) => {
      const normalizedHeader = String(header || '').trim();
      if (normalizedHeader) {
        row[normalizedHeader] = String(values[index] || '').trim();
      }
      return row;
    }, {});
  });
}

function isInventoryQrSourceBoxMatch_(row, qr) {
  if (!row) {
    return false;
  }
  if (qr.boxId && normalizeInventoryQrLookupValue_(getObjectCell_(row, ['박스ID', '박스 ID'])) === qr.boxId) {
    return true;
  }
  return Boolean(qr.boxNumber)
    && String(getObjectCell_(row, ['박스번호', '박스 번호', '박스번호']) || '').trim() === qr.boxNumber;
}

function buildInventoryQrDashboardRow_(stockRow, productMap, boxSummaryMap, todayKey) {
  const managementId = getObjectCell_(stockRow, ['관리 ID', '관리ID']);
  const productId = getObjectCell_(stockRow, ['제품ID', '제품 ID']);
  const product = productMap[productId] || {};
  const clientName = normalizeClientName_(getObjectCell_(stockRow, ['업체명', '거래처명']) || product.clientName);
  const productName = getObjectCell_(stockRow, ['제품명']) || product.productName;
  const stockStorage = getObjectCell_(stockRow, ['보관위치', '보관 위치']) || '미지정';
  const boxSummary = getInventoryBoxSummaryForStock_(
    boxSummaryMap,
    managementId,
    productId,
    productName,
    stockStorage
  );
  const hasBoxSummary = Boolean(boxSummary.managementId);
  const dueDate = getObjectCell_(stockRow, ['납기일']) || product.dueDate || '';
  const dueStatus = getDueStatus_(dueDate, todayKey);
  const boxTotalCount = hasBoxSummary
    ? boxSummary.boxCount
    : displayQuantityToNumber_(getObjectCell_(stockRow, ['박스 총 수량', '박스총수량']));
  const currentTotalQuantity = hasBoxSummary
    ? boxSummary.currentQuantity
    : displayQuantityToNumber_(getObjectCell_(stockRow, ['입고 총 수량', '입고총수량']));
  const rawStockStatus = normalizeStockStatusText_(getObjectCell_(stockRow, ['상태']) || boxSummary.status || '보관');
  const hasPartialShipping = (boxSummary.activeShippingBoxes || []).length > 0
    && (boxSummary.shippedShippingBoxes || []).length > 0;
  const hasOnlyShippedBoxes = hasBoxSummary
    && !(boxSummary.activeShippingBoxes || []).length
    && (boxSummary.shippedShippingBoxes || []).length > 0;
  const completedShippingType = hasOnlyShippedBoxes
    ? getCompletedShippingTypeLabel_(boxSummary.shippedShippingBoxes)
    : '';
  const transferredInventoryBoxes = getTransferredInventoryBoxes_(boxSummary);
  const inventoryBoxCount = boxTotalCount + transferredInventoryBoxes.length;
  const inventoryTotalQuantity = currentTotalQuantity + transferredInventoryBoxes.reduce(
    (sum, box) => sum + displayQuantityToNumber_(box.quantity),
    0
  );
  const stockStatus = hasPartialShipping
    ? '일부 출고'
    : hasOnlyShippedBoxes
      ? '출고완료'
      : rawStockStatus;
  const qrGeneratedCount = boxSummary.qrGeneratedCount || 0;
  const qrPrintStatus = boxTotalCount > 0 && qrGeneratedCount >= boxTotalCount ? 'QR 생성' : '미인쇄';
  const processStatus = stockStatus || '보관';

  return {
    managementId,
    productId,
    clientName,
    productName,
    stockStatus,
    registrant: getObjectCell_(stockRow, ['등록자']),
    registeredAt: getObjectCell_(stockRow, ['등록 일시', '등록일시']),
    inboundDate: getObjectCell_(stockRow, ['입고일']),
    inboundTime: getObjectCell_(stockRow, ['입고 시간', '입고시간']),
    inboundType: getObjectCell_(stockRow, ['입고 유형', '입고유형']),
    batch: getObjectCell_(stockRow, ['차수']),
    finalProcess: getObjectCell_(stockRow, ['최종공정', '최종 공정']),
    dustRemovalStatus: product.dustRemovalStatus || '무',
    flameTreatmentStatus: product.flameTreatmentStatus || '무',
    storage: boxSummary.primaryStorage || stockStorage,
    boxQuantity: getObjectCell_(stockRow, ['박스당 수량', '박스당수량']),
    trayQuantity: product.trayQuantity || '',
    inboundBoxCount: getObjectCell_(stockRow, ['입고 박스 수', '입고박스수']),
    remainQuantity: getObjectCell_(stockRow, ['잔량 수량', '잔량수량', '잔량']),
    remainderQuantities: parseRemainderQuantities_(
      getObjectCell_(stockRow, ['잔량 상세', '잔량상세']),
      getObjectCell_(stockRow, ['잔량 수량', '잔량수량', '잔량'])
    ),
    boxTotalCount: formatBox_(inventoryBoxCount),
    currentBoxCount: formatBox_(inventoryBoxCount),
    inboundTotalQuantity: getObjectCell_(stockRow, ['입고 총 수량', '입고총수량']),
    currentTotalQuantity: formatEa_(inventoryTotalQuantity),
    inspectionQuantity: getObjectCell_(stockRow, ['검수 수량', '검수수량']),
    defectQuantity: getObjectCell_(stockRow, ['불량 수량', '불량수량']),
    defectRate: getObjectCell_(stockRow, ['불량률']),
    defectReason: getObjectCell_(stockRow, ['불량 사유', '불량사유']),
    shippingInspectionCount: boxSummary.shippingInspectionCount || 0,
    shippingInspectionQuantity: boxSummary.shippingInspectionQuantity ? formatEa_(boxSummary.shippingInspectionQuantity) : '',
    shippingDefectQuantity: boxSummary.shippingDefectQuantity ? formatEa_(boxSummary.shippingDefectQuantity) : '',
    shippingDefectRate: boxSummary.shippingDefectRate ? `${formatPercentNumber_(boxSummary.shippingDefectRate)}%` : '',
    shippingDefectReason: boxSummary.shippingDefectReason || '',
    defectPhotoFolderUrl: boxSummary.defectPhotoFolderUrl || '',
    defectPhotoCount: boxSummary.defectPhotoCount || 0,
    shippingInspectionDate: boxSummary.shippingInspectionDate || '',
    shippingDate: boxSummary.shippingDate || getObjectCell_(stockRow, ['출고일']),
    completedShippingType,
    countsAsInventory: isInventorySummaryRow_({
      stockStatus,
      completedShippingType,
      currentTotalQuantity: inventoryTotalQuantity
    }),
    activeShippingBoxes: boxSummary.activeShippingBoxes || [],
    shippedShippingBoxes: boxSummary.shippedShippingBoxes || [],
    discardedShippingBoxes: boxSummary.discardedShippingBoxes || [],
    note: getObjectCell_(stockRow, ['비고']),
    dueDate,
    dueLabel: dueStatus.label,
    dueDays: dueStatus.days,
    processStatus,
    qrPrintStatus,
    qrGeneratedCount
  };
}

function parseInventoryQrLookup_(payload) {
  const rawValue = String(payload?.rawValue || payload?.qrValue || '').trim();
  let parsed = {};

  if (rawValue) {
    try {
      parsed = JSON.parse(rawValue) || {};
    } catch (error) {
      parsed = {};
    }
  }

  return {
    rawValue: normalizeInventoryQrLookupValue_(rawValue),
    boxId: normalizeInventoryQrLookupValue_(payload?.boxId || parsed.b || parsed.boxId || (!Object.keys(parsed).length ? rawValue : '')),
    managementId: normalizeInventoryQrLookupValue_(payload?.managementId || parsed.m || parsed.managementId),
    productId: normalizeInventoryQrLookupValue_(payload?.productId || parsed.p || parsed.productId),
    boxNumber: String(payload?.boxNumber || payload?.number || parsed.n || parsed.number || '').trim()
  };
}

function getInventoryQrLookupBoxes_(row) {
  const sources = [
    row?.activeShippingBoxes,
    row?.allShippingBoxes,
    row?.shippedShippingBoxes,
    row?.boxes
  ];
  const seen = {};
  const boxes = [];

  sources.forEach((source) => {
    if (!Array.isArray(source)) {
      return;
    }
    source.forEach((box) => {
      const key = [box?.boxId, box?.number, box?.sequence, box?.status, box?.quantity]
        .map((value) => String(value || ''))
        .join('|');
      if (seen[key]) {
        return;
      }
      seen[key] = true;
      boxes.push(box);
    });
  });

  return boxes;
}

function isInventoryQrLookupBoxMatch_(box, qr) {
  if (qr.boxId) {
    const matchedById = [box?.boxId, box?.id, box?.qrId]
      .some((value) => normalizeInventoryQrLookupValue_(value) === qr.boxId);
    if (matchedById) {
      return true;
    }
  }

  return Boolean(qr.boxNumber)
    && String(box?.number || box?.sequence || '').trim() === qr.boxNumber;
}

function normalizeInventoryQrLookupValue_(value) {
  return String(value || '').replace(/\s+/g, '').trim().toLowerCase();
}

function getTodayInboundsCached_(payload) {
  const timezone = 'Asia/Seoul';
  const defaultDate = Utilities.formatDate(new Date(), timezone, 'yyyy-MM-dd');
  const requestedStartDate = normalizeDateKey_(payload?.startDate || payload?.date || defaultDate);
  const requestedEndDate = normalizeDateKey_(payload?.endDate || payload?.date || requestedStartDate);
  const startDate = requestedStartDate <= requestedEndDate ? requestedStartDate : requestedEndDate;
  const endDate = requestedStartDate <= requestedEndDate ? requestedEndDate : requestedStartDate;

  return getCachedApiData_(
    `today-inbounds-${startDate}-${endDate}`,
    () => getTodayInbounds({ ...payload, startDate, endDate }),
    20
  );
}

function getCachedApiData_(key, loader, ttlSeconds = API_READ_CACHE_TTL_SECONDS) {
  const cached = readChunkedApiCache_(key);
  if (cached !== null) {
    return cached;
  }

  const data = loader();
  writeChunkedApiCache_(key, data, ttlSeconds);
  return data;
}

function getApiReadCacheVersion_() {
  try {
    return PropertiesService.getScriptProperties().getProperty(API_READ_CACHE_VERSION_PROPERTY) || '1';
  } catch (error) {
    return '1';
  }
}

function getApiCacheKey_(key) {
  return `sj-${CONFIG.ENV}-${API_READ_CACHE_SCHEMA_VERSION}-${getApiReadCacheVersion_()}-${key}`;
}

function readChunkedApiCache_(key) {
  try {
    const cache = CacheService.getScriptCache();
    const baseKey = getApiCacheKey_(key);
    const meta = JSON.parse(cache.get(`${baseKey}:meta`) || 'null');
    const chunkCount = Number(meta?.chunkCount || 0);

    if (!chunkCount) {
      return null;
    }

    const chunkKeys = Array.from({ length: chunkCount }, (_, index) => `${baseKey}:${index}`);
    const chunks = cache.getAll(chunkKeys);
    const encoded = chunkKeys.map((chunkKey) => chunks[chunkKey] || '').join('');

    if (!encoded) {
      return null;
    }

    const compressed = Utilities.base64Decode(encoded);
    const serialized = Utilities.ungzip(Utilities.newBlob(compressed)).getDataAsString('UTF-8');
    return JSON.parse(serialized);
  } catch (error) {
    return null;
  }
}

function writeChunkedApiCache_(key, data, ttlSeconds = API_READ_CACHE_TTL_SECONDS) {
  try {
    const cache = CacheService.getScriptCache();
    const serialized = JSON.stringify(data);
    const compressed = Utilities.gzip(Utilities.newBlob(serialized, 'application/json')).getBytes();
    const encoded = Utilities.base64Encode(compressed);
    const baseKey = getApiCacheKey_(key);
    const chunkCount = Math.max(1, Math.ceil(encoded.length / API_READ_CACHE_CHUNK_SIZE));
    const entries = {
      [`${baseKey}:meta`]: JSON.stringify({ chunkCount })
    };

    for (let index = 0; index < chunkCount; index += 1) {
      entries[`${baseKey}:${index}`] = encoded.slice(
        index * API_READ_CACHE_CHUNK_SIZE,
        (index + 1) * API_READ_CACHE_CHUNK_SIZE
      );
    }

    cache.putAll(entries, ttlSeconds);
  } catch (error) {
    // Cache failures must not block normal API responses.
  }
}

function clearApiReadCaches_() {
  try {
    PropertiesService.getScriptProperties().setProperty(
      API_READ_CACHE_VERSION_PROPERTY,
      `${Date.now()}-${Utilities.getUuid()}`
    );
  } catch (error) {
    // Cache invalidation is best effort.
  }
}

function isApiMutationAction_(action) {
  return [
    'createProduct',
    'updateProduct',
    'deleteProduct',
    'createPurchaseOrder',
    'updatePurchaseOrder',
    'deletePurchaseOrder',
    'createInbound',
    'updateInbound',
    'deleteInbound',
    'getInboundBoxQrs',
    'saveShippingInspection',
    'cancelDiscardedBoxes',
    'classifyRemainingInventory',
    'adjustRemainingInventory',
    'adjustMissingInventory',
    'ensureInventoryAuditColumns',
    'ensurePurchaseOrderSheet',
    'updateShippingStatus',
    'returnTransferredInventory',
    'returnTakenOutInventory',
    'updateInventoryBoxMove',
    'formatProductRows',
    'applySupabaseOutbox'
  ].includes(action);
}

function healthCheck() {
  const ss = getSpreadsheet_();
  const invoiceFolder = DriveApp.getFolderById(CONFIG.DRIVE_ROOT_FOLDER_ID);
  const defectPhotoFolder = DriveApp.getFolderById(CONFIG.DEFECT_PHOTO_ROOT_FOLDER_ID);
  const invoiceDriveWriteCheck = verifyDriveWriteAccess_(invoiceFolder);
  const defectPhotoDriveWriteCheck = verifyDriveWriteAccess_(defectPhotoFolder);

  return {
    env: CONFIG.ENV,
    envLabel: CONFIG.ENV_LABEL,
    spreadsheetId: ss.getId(),
    spreadsheetName: ss.getName(),
    invoiceDriveFolderId: invoiceFolder.getId(),
    invoiceDriveFolderName: invoiceFolder.getName(),
    invoiceDriveWriteCheck,
    defectPhotoDriveFolderId: defectPhotoFolder.getId(),
    defectPhotoDriveFolderName: defectPhotoFolder.getName(),
    defectPhotoDriveWriteCheck,
    checkedAt: new Date().toISOString()
  };
}

function authorizeDrive() {
  const ss = getSpreadsheet_();
  const invoiceFolder = DriveApp.getFolderById(CONFIG.DRIVE_ROOT_FOLDER_ID);
  const defectPhotoFolder = DriveApp.getFolderById(CONFIG.DEFECT_PHOTO_ROOT_FOLDER_ID);
  const invoiceDriveWriteCheck = verifyDriveWriteAccess_(invoiceFolder);
  const defectPhotoDriveWriteCheck = verifyDriveWriteAccess_(defectPhotoFolder);

  return {
    env: CONFIG.ENV,
    envLabel: CONFIG.ENV_LABEL,
    spreadsheetName: ss.getName(),
    invoiceDriveFolderId: invoiceFolder.getId(),
    invoiceDriveFolderName: invoiceFolder.getName(),
    invoiceDriveWriteCheck,
    defectPhotoDriveFolderId: defectPhotoFolder.getId(),
    defectPhotoDriveFolderName: defectPhotoFolder.getName(),
    defectPhotoDriveWriteCheck,
    checkedAt: new Date().toISOString()
  };
}

function normalizeStockAttachmentLinks() {
  const stockSheet = getSheetByNameOrId_(CONFIG.SHEETS.STOCK_DB, CONFIG.SHEET_IDS.STOCK_DB, '재고 DB');
  const dataRange = stockSheet.getDataRange();
  const values = dataRange.getDisplayValues();
  const richValues = dataRange.getRichTextValues();
  const headerInfo = findHeaderRow_(values, ['관리 ID', '입고일', '제품명']);

  if (!headerInfo) {
    throw new Error('재고 DB 시트의 헤더를 찾을 수 없습니다.');
  }

  const indexes = indexHeaders_(headerInfo.headers);
  let updatedCount = 0;

  for (let rowIndex = headerInfo.rowIndex + 1; rowIndex < values.length; rowIndex += 1) {
    const row = values[rowIndex];
    const richRow = richValues[rowIndex] || [];

    if (!row.some((cell) => String(cell || '').trim())) {
      continue;
    }

    const invoiceUrl = pickCellLinkOrValue_(row, richRow, indexes, ['거래명세표', '거래명세서']);
    const defectValue = pickCellLinkOrValue_(row, richRow, indexes, ['불량 사진', '불량사진', '불량 사진 URL', '불량사진 URL']);
    const defectFolderUrl = getDriveFolderUrlFromLinks_(defectValue);

    if (invoiceUrl && invoiceUrl !== '-') {
      setLinkedCell_(stockSheet, rowIndex + 1, indexes, ['거래명세표', '거래명세서'], invoiceUrl, '📁 링크');
      updatedCount += 1;
    }

    if (defectFolderUrl && defectFolderUrl !== '-') {
      setLinkedCell_(stockSheet, rowIndex + 1, indexes, ['불량 사진', '불량사진', '불량 사진 URL', '불량사진 URL'], defectFolderUrl, '📁 링크');
      updatedCount += 1;
    }
  }

  return {
    updatedCount
  };
}

function verifyDriveWriteAccess_(folder) {
  const tempFolderName = `_permission_check_${Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMdd_HHmmss')}`;
  const tempFolder = folder.createFolder(tempFolderName);
  const result = {
    tempFolderId: tempFolder.getId(),
    tempFolderName
  };

  tempFolder.setTrashed(true);
  return result;
}

function login(payload) {
  const accountId = String(payload.accountId || '').trim();
  const password = String(payload.password || '').trim();

  if (!accountId || !password) {
    return {
      success: false,
      code: 'MISSING_CREDENTIALS',
      message: '계정ID와 비밀번호를 입력해주세요.'
    };
  }

  const accounts = getLoginAccounts_();
  const account = accounts.find((item) => item.accountId === accountId && item.password === password);

  if (!account) {
    return {
      success: false,
      code: 'INVALID_CREDENTIALS',
      message: '계정ID 또는 비밀번호가 올바르지 않습니다.'
    };
  }

  if (!account.isActive) {
    return {
      success: false,
      code: 'ACCOUNT_DISABLED',
      message: '비활성화된 계정입니다. 관리자에게 문의해주세요.'
    };
  }

  if (account.role !== 'admin' && account.role !== 'movement_plan_viewer') {
    return {
      success: false,
      code: 'ACCESS_DENIED',
      message: '접근 권한이 없습니다. 작업자 계정은 모바일 작업자 화면에서만 사용할 수 있습니다.'
    };
  }

  return {
    success: true,
    user: {
      name: account.name,
      accountId: account.accountId,
      role: account.role
    },
    message: `${account.name}님, 환영합니다.`
  };
}

function getLoginAccounts_() {
  const sheet = getSheet_(CONFIG.SHEETS.ACCOUNTS);
  const values = sheet.getDataRange().getValues();
  const accounts = [];

  collectAccountsFromBlock_(values, '관리자 계정', 'admin', accounts);
  collectAccountsFromBlock_(values, '작업자 계정', 'worker', accounts);
  const systemAccounts = [];
  collectAccountsFromBlock_(values, '시스템 계정', 'movement_plan_viewer', systemAccounts);
  const staffIds = new Set(accounts.map(account => account.accountId));

  return accounts.concat(systemAccounts.filter(account => !staffIds.has(account.accountId)));
}

function collectAccountsFromBlock_(values, blockTitle, role, accounts) {
  const position = findCell_(values, blockTitle);
  if (!position) {
    return;
  }

  const headerRowIndex = position.row + 1;
  const dataStartRowIndex = position.row + 2;
  const startColIndex = position.col;
  const headerRow = values[headerRowIndex] || [];
  const headers = headerRow.slice(startColIndex, startColIndex + 4).map((header) => String(header || '').trim());

  const isSystem = role === 'movement_plan_viewer';
  const nameOffset = headers.indexOf(isSystem ? '용도' : '이름');
  const accountOffset = headers.indexOf('계정');
  const passwordOffset = headers.indexOf('비밀번호');
  const activeOffset = headers.indexOf('활성화 여부');

  if (nameOffset < 0 || accountOffset < 0 || passwordOffset < 0 || activeOffset < 0) {
    if (isSystem) return;
    throw new Error(`${blockTitle} 영역의 헤더를 확인해주세요.`);
  }

  for (let rowIndex = dataStartRowIndex; rowIndex < values.length; rowIndex += 1) {
    const row = values[rowIndex] || [];
    const name = String(row[startColIndex + nameOffset] || '').trim();
    const accountId = String(row[startColIndex + accountOffset] || '').trim();
    const password = String(row[startColIndex + passwordOffset] || '').trim();
    const isActive = isChecked_(row[startColIndex + activeOffset]);

    if (!name && !accountId && !password && !isActive) {
      break;
    }

    if (accountId && password && (!isSystem || name === '태블릿 입출고')) {
      accounts.push({
        name,
        accountId,
        password,
        isActive,
        role
      });
    }
  }
}

function isChecked_(value) {
  if (value === true) {
    return true;
  }

  const normalized = String(value || '').trim().toLowerCase();
  return ['true', '1', 'yes', 'y', 'on', 'checked', '활성', '사용', '사용함', '예', 'o', '✓', '✔'].includes(normalized);
}

function isCommonContainerProduct_(value) {
  if (value === true) {
    return true;
  }

  return ['유', '예', 'true', '1', 'yes', 'y', 'on', 'checked'].includes(String(value || '').trim().toLowerCase());
}

function normalizeCommonContainerProductNames_(value) {
  let names = value;

  if (!Array.isArray(names)) {
    const normalized = String(value || '').trim();
    if (!normalized || normalized === '-') {
      return [];
    }

    if (normalized.charAt(0) === '[') {
      try {
        names = JSON.parse(normalized);
      } catch (error) {
        names = normalized.split(/\r?\n|\|/);
      }
    } else {
      names = normalized.split(/\r?\n|\|/);
    }
  }

  if (!Array.isArray(names)) {
    return [];
  }

  return names.map((name) => String(name || '').trim()).filter(Boolean);
}

function normalizeProductImageUrls_(value, fallback) {
  let urls = value;
  if (!Array.isArray(urls)) {
    const normalized = String(value || '').trim();
    if (normalized.charAt(0) === '[') {
      try {
        urls = JSON.parse(normalized);
      } catch (error) {
        urls = [];
      }
    } else {
      urls = normalized ? [normalized] : [];
    }
  }

  const fallbackUrl = String(fallback || '').trim();
  const uniqueUrls = [];
  (Array.isArray(urls) ? urls : []).concat(fallbackUrl ? [fallbackUrl] : []).forEach((url) => {
    const normalizedUrl = String(url || '').trim();
    if (normalizedUrl && uniqueUrls.indexOf(normalizedUrl) < 0) {
      uniqueUrls.push(normalizedUrl);
    }
  });
  return uniqueUrls.slice(0, 10);
}

function getCommonContainerProductPayload_(payload) {
  const isCommonContainer = isCommonContainerProduct_(
    payload['공용용기 제품'] || payload.commonContainerProduct || payload.isCommonContainer
  );
  const shippingProductNames = isCommonContainer
    ? normalizeCommonContainerProductNames_(payload['출고시 제품명 목록'] || payload.shippingProductNames)
    : [];
  const requestedCount = Number(
    payload['출고시 제품 종류 수'] || payload.shippingProductTypeCount || shippingProductNames.length || 0
  );

  if (isCommonContainer) {
    if (!Number.isInteger(requestedCount) || requestedCount < 1) {
      throw new Error('출고 시 제품 종류 수를 선택해주세요.');
    }
    if (shippingProductNames.length !== requestedCount) {
      throw new Error('출고 시 제품 종류 수만큼 제품명을 모두 입력해주세요.');
    }
    if (new Set(shippingProductNames).size !== shippingProductNames.length) {
      throw new Error('출고 시 제품명은 서로 다르게 입력해주세요.');
    }
  }

  return {
    isCommonContainer,
    shippingProductTypeCount: isCommonContainer ? requestedCount : 0,
    shippingProductNames
  };
}

function findCell_(values, target) {
  for (let row = 0; row < values.length; row += 1) {
    for (let col = 0; col < values[row].length; col += 1) {
      if (String(values[row][col] || '').trim() === target) {
        return { row, col };
      }
    }
  }
  return null;
}

function setupSheets() {
  const headers = {
    [CONFIG.SHEETS.PRODUCTS]: [
      '제품 ID',
      '업체명',
      '제품명',
      '공용용기 제품',
      '출고시 제품 종류 수',
      '출고시 제품명 목록',
      '기본 차수',
      '최종공정',
      '1도 공정',
      '2도 공정',
      '3도 공정',
      '박가루제거 유무',
      '화염처리 유무',
      '박스당 수량',
      '사용 여부',
      '비고',
      '등록일',
      '수정일'
    ],
    [CONFIG.SHEETS.INBOUND]: [
      '관리ID',
      '입고일',
      '입고시간',
      '입고처',
      '입고 담당자',
      '입고 타입',
      '업체명',
      '제품ID',
      '제품명',
      '차수',
      '최종공정',
      '박스당 수량',
      '입고 박스 수',
      '잔량 수량',
      '실 박스 수',
      '입고 총 수량',
      '검사 수량',
      '불량 수량',
      '불량률',
      '불량 사유',
      '보관 장소',
      '거래명세표',
      '불량 사진',
      'QR 출력 여부',
      '비고',
      '등록일시',
      '수정일시'
    ],
    [CONFIG.SHEETS.INBOUND_BOXES]: [
      '박스ID',
      '관리ID',
      '제품ID',
      '업체명',
      '제품명',
      '차수',
      '최종공정',
      '박스 번호',
      '전체 박스 수',
      '박스당 수량',
      '현재 수량',
      '보관 장소',
      'QR 데이터',
      'QR 출력 여부',
      '재고 상태',
      '공정 상태',
      '잔량 여부',
      '입고일',
      '등록일시',
      '수정일시'
    ],
    [CONFIG.SHEETS.BOX_DB]: [
      '박스ID',
      '관리ID',
      '박스순번',
      '제품ID',
      '제품명',
      '박스당 수량',
      '현재 수량',
      '보관 위치',
      '상태',
      '등록 일시',
      'QR 생성 여부',
      'QR 생성 일시',
      'QR 데이터',
      '작업자',
      '출고유형',
      '출고일',
      '출고시간',
      '출고자',
      '검수일',
      '검수시간',
      '검수자',
      '검수수량',
      '불량 수량',
      '불량 사유',
      '불량률',
      '불량 사진',
      '폐기 전 수량',
      '비고',
      '최종재고 확인일시'
    ],
    [CONFIG.SHEETS.INVENTORY]: [
      '관리ID',
      '업체명',
      '제품ID',
      '제품명',
      '차수',
      '최종공정',
      '대표 박스',
      '총 박스 수',
      '현재 박스 수',
      '잔량 박스 수',
      '박스당 수량',
      '현재 총 수량',
      '보관 장소',
      '재고 상태',
      '공정 상태',
      '잔량 여부',
      '입고일',
      'QR 출력 여부',
      '수정일',
      '작업'
    ],
    [CONFIG.SHEETS.INVENTORY_HISTORY]: [
      '이력ID',
      '변경일시',
      '작업자',
      '관리ID',
      '박스ID',
      '제품ID',
      '제품명',
      '변경 유형',
      '변경 전 수량',
      '변경 후 수량',
      '변경 전 보관 장소',
      '변경 후 보관 장소',
      '변경 전 재고 상태',
      '변경 후 재고 상태',
      '변경 전 공정 상태',
      '변경 후 공정 상태',
      '변경 사유',
      '비고'
    ],
    [CONFIG.SHEETS.OUTBOUND]: [
      '출고ID',
      '출고일',
      '출고시간',
      '출고 담당자',
      '관리ID',
      '업체명',
      '제품ID',
      '제품명',
      '차수',
      '최종공정',
      '출고 박스 수',
      '잔량 수량',
      '총 출고 수량',
      '보관 장소',
      '검수 여부',
      '검수자',
      '검수일시',
      '이상 사진',
      '출고 상태',
      '비고',
      '등록일시'
    ],
    [CONFIG.SHEETS.WORKS]: [
      '작업ID',
      '제품ID',
      '업체명',
      '제품명',
      '차수',
      '생산유형',
      '목표 수량',
      '완료 수량',
      '작업자',
      '파트너',
      '상태',
      '작업 시작일',
      '예상 완료일',
      '보관장소',
      '메모',
      '등록일시',
      '수정일시'
    ],
    [CONFIG.SHEETS.WORK_SCANS]: [
      '스캔ID',
      '작업ID',
      '박스ID',
      '작업자',
      '제품ID',
      '제품명',
      '차수',
      '박스당 수량',
      '잔량',
      '총 작업 수량',
      '스캔일시',
      '상태'
    ],
    [CONFIG.SHEETS.USERS]: [
      '사용자ID',
      '이름',
      '역할',
      '직원번호',
      '사용 여부',
      '등록일',
      '수정일'
    ]
  };

  const ss = getSpreadsheet_();
  Object.keys(headers).forEach((sheetName) => {
    const sheet = getOrCreateSheet_(ss, sheetName);
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(headers[sheetName]);
      sheet.setFrozenRows(1);
    }
  });
  ensureProductCommonContainerHeaders_(getProductSheet_());
  ensureBoxDbInventoryCheckHeader_(
    getSheetByNameOrId_(CONFIG.SHEETS.BOX_DB, CONFIG.SHEET_IDS.BOX_DB, '박스관리 DB')
  );
  ensurePurchaseOrderSheet_(ss);
  ensureStockDbPurchaseOrderHeaders_(
    getSheetByNameOrId_(CONFIG.SHEETS.STOCK_DB, CONFIG.SHEET_IDS.STOCK_DB, '재고 DB')
  );

  return {
    createdOrCheckedSheets: [...Object.keys(headers), CONFIG.SHEETS.PURCHASE_ORDERS]
  };
}

function parseProductProcessHourlyRates_(value) {
  if (!value || value === '-') return {};
  const rates = typeof value === 'string' ? JSON.parse(value) : value;
  if (!rates || typeof rates !== 'object' || Array.isArray(rates)) throw new Error('공정별 시간당 생산량을 확인해주세요.');
  return Object.fromEntries(Object.entries(rates).map(([key, rate]) => [key, parseProductHourlyProductionRate_(rate)]));
}

function parseProductHourlyProductionRate_(value) {
  if (value === null || value === undefined || String(value).trim() === '' || String(value).trim() === '-') return null;
  const rate = typeof value === 'number' ? value : Number(String(value).replace(/,/g, '').trim());
  if (!Number.isFinite(rate) || rate <= 0 || rate > Number.MAX_SAFE_INTEGER) throw new Error('시간당 평균 생산량은 0보다 큰 숫자로 입력해주세요.');
  return rate;
}

function ensureProductCommonContainerHeaders_(sheet) {
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['제품 ID', '업체명', '제품명']);

  if (!headerInfo) {
    return;
  }

  const requiredHeaders = [
    '공용용기 제품',
    '출고시 제품 종류 수',
    '출고시 제품명 목록',
    '박가루제거 유무',
    '화염처리 유무',
    '1도 공정',
    '2도 공정',
    '3도 공정',
    '제품 이미지',
    '제품 이미지 목록',
    '시간당 평균 생산량',
    '공정별 시간당 생산량',
    '자동 인쇄 시간당 생산량'
  ];
  const existingHeaders = new Set(headerInfo.headers.map((header) => normalizeHeaderKey_(header)));
  const missingHeaders = requiredHeaders.filter((header) => !existingHeaders.has(normalizeHeaderKey_(header)));

  if (!missingHeaders.length) {
    return;
  }

  const startColumn = Math.max(sheet.getLastColumn(), headerInfo.headers.length) + 1;
  const headerRowNumber = headerInfo.rowIndex + 1;
  ensureSheetWriteCapacity_(sheet, headerRowNumber, startColumn + missingHeaders.length - 1);
  sheet.getRange(headerRowNumber, startColumn, 1, missingHeaders.length).setValues([missingHeaders]);
  sheet.setColumnWidths(startColumn, missingHeaders.length, 130);

  if (startColumn > 1) {
    const sourceHeader = sheet.getRange(headerRowNumber, startColumn - 1, 1, 1);
    const targetHeaders = sheet.getRange(headerRowNumber, startColumn, 1, missingHeaders.length);
    sourceHeader.copyTo(targetHeaders, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);

    const bodyRowCount = Math.max(0, sheet.getLastRow() - headerRowNumber);
    if (bodyRowCount > 0) {
      const sourceBody = sheet.getRange(headerRowNumber + 1, startColumn - 1, bodyRowCount, 1);
      const targetBody = sheet.getRange(headerRowNumber + 1, startColumn, bodyRowCount, missingHeaders.length);
      sourceBody.copyTo(targetBody, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
      sourceBody.copyTo(targetBody, SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION, false);
    }
  }
}

function normalizeProductProcessMethod_(value) {
  const normalized = String(value || '').replace(/\s/g, '').trim();

  if (normalized === '실크') {
    return '실크';
  }

  if (normalized === '박') {
    return '박';
  }

  return '';
}

function getProductProcessPayload_(payload) {
  const stage1 = normalizeProductProcessMethod_(payload['1도 공정'] || payload.stage1Process);
  const stage2 = normalizeProductProcessMethod_(payload['2도 공정'] || payload.stage2Process);
  const stage3 = normalizeProductProcessMethod_(payload['3도 공정'] || payload.stage3Process);
  const storedFinalProcess = String(payload['최종공정'] || payload['최종 공정'] || payload.finalProcess || '').trim();

  if (stage3 && !stage2) {
    throw new Error('3도 공정을 등록하려면 2도 공정을 먼저 선택해주세요.');
  }

  if (stage2 && !stage1) {
    throw new Error('2도 공정을 등록하려면 1도 공정을 먼저 선택해주세요.');
  }

  const finalProcess = stage3
    ? '3도'
    : stage2
      ? '2도'
      : stage1
        ? '1도'
        : storedFinalProcess;

  return {
    finalProcess,
    stage1,
    stage2,
    stage3
  };
}

function formatProductProcessRoute_(finalProcess, stage1, stage2, stage3) {
  const stages = [stage1, stage2, stage3]
    .map((method, index) => {
      const normalizedMethod = normalizeProductProcessMethod_(method);
      return normalizedMethod ? `${index + 1}도 ${normalizedMethod}` : '';
    })
    .filter(Boolean);

  return stages.length ? stages.join(' → ') : String(finalProcess || '').trim();
}

function getProductProcessInfo_(productId, productName) {
  const normalizedProductId = String(productId || '').trim();
  const normalizedProductName = String(productName || '').trim();

  if (!normalizedProductId && !normalizedProductName) {
    return null;
  }

  const sheet = getProductSheet_();
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['제품 ID', '업체명', '제품명']);

  if (!headerInfo) {
    return null;
  }

  const indexes = indexHeaders_(headerInfo.headers);
  const row = values.slice(headerInfo.rowIndex + 1).find((candidate) => {
    const candidateId = pickCell_(candidate, indexes, ['제품 ID', '제품ID']);
    const candidateName = pickCell_(candidate, indexes, ['제품명']);
    return (normalizedProductId && candidateId === normalizedProductId)
      || (!normalizedProductId && normalizedProductName && candidateName === normalizedProductName);
  });

  if (!row) {
    return null;
  }

  const finalProcess = pickCell_(row, indexes, ['최종공정', '최종 공정']);
  const stage1 = pickCell_(row, indexes, ['1도 공정']);
  const stage2 = pickCell_(row, indexes, ['2도 공정']);
  const stage3 = pickCell_(row, indexes, ['3도 공정']);

  return {
    finalProcess,
    stage1: normalizeProductProcessMethod_(stage1),
    stage2: normalizeProductProcessMethod_(stage2),
    stage3: normalizeProductProcessMethod_(stage3),
    route: formatProductProcessRoute_(finalProcess, stage1, stage2, stage3),
    dustRemovalStatus: String(pickCell_(row, indexes, ['박가루제거 유무', '박가루 제거 유무']) || '무').trim(),
    flameTreatmentStatus: String(pickCell_(row, indexes, ['화염처리 유무', '화염 처리 유무']) || '무').trim()
  };
}

function formatProductProcess_(process, productProcessInfo) {
  return String(productProcessInfo?.finalProcess || process || '').trim();
}

function getProducts() {
  const sheet = getProductSheet_();
  ensureProductCommonContainerHeaders_(sheet);
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['제품 ID', '업체명', '제품명']);

  if (!headerInfo) {
    return {
      products: []
    };
  }

  const { headers, rowIndex: headerRowIndex } = headerInfo;
  const indexes = indexHeaders_(headers);
  const accumulatedInboundQuantityMap = getProductInboundQuantityMap_();
  const products = values.slice(headerRowIndex + 1)
    .filter((row) => row.some((cell) => String(cell || '').trim()))
    .map((row) => {
      const productCode = pickCell_(row, indexes, ['제품 ID', '제품ID']);
      const registeredAt = pickCell_(row, indexes, ['등록일']);
      const shippingProductNames = normalizeCommonContainerProductNames_(
        pickCell_(row, indexes, ['출고시 제품명 목록', '출고 시 제품명 목록'])
      );
      const isCommonContainer = isCommonContainerProduct_(
        pickCell_(row, indexes, ['공용용기 제품', '공용 용기 제품'])
      ) || shippingProductNames.length > 0;
      const storedShippingProductTypeCount = Number.parseInt(
        String(pickCell_(row, indexes, ['출고시 제품 종류 수', '출고 시 제품 종류 수']) || '').replace(/[^0-9]/g, ''),
        10
      ) || 0;
      const finalProcess = pickCell_(row, indexes, ['최종공정', '최종 공정']);
      const processStage1 = normalizeProductProcessMethod_(pickCell_(row, indexes, ['1도 공정']));
      const processStage2 = normalizeProductProcessMethod_(pickCell_(row, indexes, ['2도 공정']));
      const processStage3 = normalizeProductProcessMethod_(pickCell_(row, indexes, ['3도 공정']));

      return {
        registeredAt,
        registeredTime: pickCell_(row, indexes, ['등록시간']),
        createdBy: pickCell_(row, indexes, ['등록자']),
        productId: productCode,
        productCode,
        clientName: normalizeClientName_(pickCell_(row, indexes, ['업체명', '거래처명'])),
        productName: pickCell_(row, indexes, ['제품명']),
        isCommonContainer,
        commonContainerProduct: isCommonContainer ? '유' : '무',
        shippingProductTypeCount: isCommonContainer
          ? Math.max(storedShippingProductTypeCount, shippingProductNames.length)
          : 0,
        shippingProductNames: isCommonContainer ? shippingProductNames : [],
        color: pickCell_(row, indexes, ['색상']),
        dustRemovalStatus: pickCell_(row, indexes, ['박가루제거 유무', '박가루 제거 유무']) || '무',
        flameTreatmentStatus: pickCell_(row, indexes, ['화염처리 유무', '화염 처리 유무']) || '무',
        useStatus: pickCell_(row, indexes, ['사용 여부', '사용여부']),
        finalProcess,
        processStage1,
        processStage2,
        processStage3,
        processRoute: formatProductProcessRoute_(finalProcess, processStage1, processStage2, processStage3),
        orderQuantity: pickCell_(row, indexes, ['발주량', '주문량']),
        accumulatedInboundQuantity: formatEa_(accumulatedInboundQuantityMap[productCode] || 0),
        boxQuantity: pickCell_(row, indexes, ['박스당 수량', '박스당수량']),
        trayQuantity: pickCell_(row, indexes, ['트레이 수량', '트레이수량']),
        hourlyProductionRate: parseProductHourlyProductionRate_(pickCell_(row, indexes, ['시간당 평균 생산량'])),
        automaticHourlyProductionRate: parseProductHourlyProductionRate_(pickCell_(row, indexes, ['자동 인쇄 시간당 생산량'])),
        processHourlyProductionRates: parseProductProcessHourlyRates_(pickCell_(row, indexes, ['공정별 시간당 생산량'])),
        productImageUrl: pickCell_(row, indexes, ['제품 이미지', '제품 이미지 URL']),
        productImageUrls: normalizeProductImageUrls_(
          pickCell_(row, indexes, ['제품 이미지 목록']),
          pickCell_(row, indexes, ['제품 이미지', '제품 이미지 URL'])
        ),
        dueDate: pickCell_(row, indexes, ['납기일']),
        updatedAt: pickCell_(row, indexes, ['최종 수정일', '수정일']),
        updatedTime: pickCell_(row, indexes, ['최종 수정시간', '수정시간']),
        note: pickCell_(row, indexes, ['비고'])
      };
    });

  return {
    products
  };
}

function getProductDueDateMap_() {
  const sheet = getProductSheet_();
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['제품 ID', '업체명', '제품명']);

  if (!headerInfo) {
    return {};
  }

  const indexes = indexHeaders_(headerInfo.headers);
  return values.slice(headerInfo.rowIndex + 1).reduce((map, row) => {
    const productId = pickCell_(row, indexes, ['제품 ID', '제품ID']);

    if (productId) {
      map[productId] = pickCell_(row, indexes, ['납기일']);
    }

    return map;
  }, {});
}

function getProductInboundQuantityMap_() {
  const stockSheet = getSheetByNameOrId_(CONFIG.SHEETS.STOCK_DB, CONFIG.SHEET_IDS.STOCK_DB, '재고 DB');
  const boxSheet = getSheetByNameOrId_(CONFIG.SHEETS.BOX_DB, CONFIG.SHEET_IDS.BOX_DB, '박스관리 DB');
  const values = stockSheet.getDataRange().getDisplayValues();
  const boxInfo = readDisplayRowsByHeaders_(boxSheet, ['박스ID', '관리ID', '제품명']);
  const boxSummaryMap = buildInventoryBoxSummaryMap_(boxInfo.rows);
  const headerInfo = findHeaderRow_(values, ['제품ID', '입고 총 수량'])
    || findHeaderRow_(values, ['제품 ID', '입고 총 수량']);

  if (!headerInfo) {
    return {};
  }

  const indexes = indexHeaders_(headerInfo.headers);
  return values.slice(headerInfo.rowIndex + 1).reduce((map, row) => {
    const productId = pickCell_(row, indexes, ['제품ID', '제품 ID']);

    if (productId) {
      const managementId = pickCell_(row, indexes, ['관리 ID', '관리ID']);
      const productName = pickCell_(row, indexes, ['제품명']);
      const storage = pickCell_(row, indexes, ['보관위치', '보관 위치']) || '미지정';
      const summary = boxSummaryMap[getInventoryIdentityKey_(managementId, productId, productName, storage)] || {};
      const inboundQuantity = displayQuantityToNumber_(pickCell_(row, indexes, ['입고 총 수량', '입고총수량']));
      const excludedQuantity = getNonInventoryShippingQuantity_(summary);
      map[productId] = (map[productId] || 0) + Math.max(0, inboundQuantity - excludedQuantity);
    }

    return map;
  }, {});
}

function getInventoryDashboard() {
  const stockSheet = getSheetByNameOrId_(CONFIG.SHEETS.STOCK_DB, CONFIG.SHEET_IDS.STOCK_DB, '재고 DB');
  const boxSheet = getSheetByNameOrId_(CONFIG.SHEETS.BOX_DB, CONFIG.SHEET_IDS.BOX_DB, '박스관리 DB');
  const productSheet = getProductSheet_();
  ensureBoxDbShippingInspectionHeaders_(boxSheet);
  const stockInfo = readDisplayRowsByHeaders_(stockSheet, ['관리 ID', '입고일', '제품명'], {
    includeSheetRowNumber: true
  });
  const boxInfo = readDisplayRowsByHeaders_(boxSheet, ['박스ID', '관리ID', '제품명']);
  const productInfo = readDisplayRowsByHeaders_(productSheet, ['제품 ID', '업체명', '제품명']);
  const productMap = buildInventoryProductMap_(productInfo.rows);
  const boxSummaryMap = buildInventoryBoxSummaryMap_(boxInfo.rows);
  syncStockStatusesFromBoxSummary_(stockSheet, boxSummaryMap);
  const todayKey = normalizeDateKey_(Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd'));
  const stockIndexes = indexHeaders_(stockInfo.headers);
  const invoiceColumnIndex = findHeaderIndex_(stockIndexes, ['거래명세표', '거래명세서']);
  const defectPhotoColumnIndex = findHeaderIndex_(stockIndexes, ['불량 사진', '불량사진', '불량 사진 URL', '불량사진 URL']);
  const stockSheetRowNumbers = stockInfo.rows.map((row) => row.__sheetRowNumber);
  const invoiceLinksByRow = readRichColumnLinksBySheetRows_(stockSheet, stockSheetRowNumbers, invoiceColumnIndex);
  const defectPhotoLinksByRow = readRichColumnLinksBySheetRows_(stockSheet, stockSheetRowNumbers, defectPhotoColumnIndex);

  const rows = stockInfo.rows.map((stockRow) => {
    const managementId = getObjectCell_(stockRow, ['관리 ID', '관리ID']);
    const productId = getObjectCell_(stockRow, ['제품ID', '제품 ID']);
    const product = productMap[productId] || {};
    const clientName = normalizeClientName_(getObjectCell_(stockRow, ['업체명', '거래처명']) || product.clientName);
    const productName = getObjectCell_(stockRow, ['제품명']) || product.productName;
    const stockStorage = getObjectCell_(stockRow, ['보관위치', '보관 위치']) || '미지정';
    const boxSummary = getInventoryBoxSummaryForStock_(
      boxSummaryMap,
      managementId,
      productId,
      productName,
      stockStorage
    );
    const hasBoxSummary = Boolean(boxSummary.managementId);
    const dueDate = getObjectCell_(stockRow, ['납기일']) || product.dueDate || '';
    const dueStatus = getDueStatus_(dueDate, todayKey);
    const boxTotalCount = hasBoxSummary ? boxSummary.boxCount : displayQuantityToNumber_(getObjectCell_(stockRow, ['박스 총 수량', '박스총수량']));
    const currentTotalQuantity = hasBoxSummary ? boxSummary.currentQuantity : displayQuantityToNumber_(getObjectCell_(stockRow, ['입고 총 수량', '입고총수량']));
    const rawStockStatus = normalizeStockStatusText_(getObjectCell_(stockRow, ['상태']) || boxSummary.status || '보관');
    const hasPartialShipping = (boxSummary.activeShippingBoxes || []).length > 0
      && (boxSummary.shippedShippingBoxes || []).length > 0;
    const hasOnlyShippedBoxes = hasBoxSummary
      && !(boxSummary.activeShippingBoxes || []).length
      && (boxSummary.shippedShippingBoxes || []).length > 0;
    const completedShippingType = hasOnlyShippedBoxes
      ? getCompletedShippingTypeLabel_(boxSummary.shippedShippingBoxes)
      : '';
    const transferredInventoryBoxes = getTransferredInventoryBoxes_(boxSummary);
    const inventoryBoxCount = boxTotalCount + transferredInventoryBoxes.length;
    const inventoryTotalQuantity = currentTotalQuantity + transferredInventoryBoxes.reduce(
      (sum, box) => sum + displayQuantityToNumber_(box.quantity),
      0
    );
    const stockStatus = hasPartialShipping
      ? '일부 출고'
      : hasOnlyShippedBoxes
        ? '출고완료'
        : rawStockStatus;
    const qrGeneratedCount = boxSummary.qrGeneratedCount || 0;
    const qrPrintStatus = boxTotalCount > 0 && qrGeneratedCount >= boxTotalCount ? 'QR 생성' : '미인쇄';
    const processStatus = stockStatus || '보관';
    const inventoryCategoryStats = buildInventoryCategoryStats_(boxSummary.allShippingBoxes || []);
    const inventoryCategories = uniqueSorted_(Object.keys(inventoryCategoryStats));

    return {
      managementId,
      productId,
      clientName,
      productName,
      productImageUrl: product.productImageUrl || '',
      productImageUrls: product.productImageUrls || (product.productImageUrl ? [product.productImageUrl] : []),
      stockStatus,
      registrant: getObjectCell_(stockRow, ['등록자']),
      registeredAt: getObjectCell_(stockRow, ['등록 일시', '등록일시']),
      inboundDate: getObjectCell_(stockRow, ['입고일']),
      inboundTime: getObjectCell_(stockRow, ['입고 시간', '입고시간']),
      inboundType: getObjectCell_(stockRow, ['입고 유형', '입고유형']),
      purchaseOrderId: getObjectCell_(stockRow, ['발주ID', '발주 ID']),
      purchaseOrderRound: getObjectCell_(stockRow, ['발주 차수']),
      batch: getObjectCell_(stockRow, ['차수']),
      finalProcess: getObjectCell_(stockRow, ['최종공정', '최종 공정']),
      dustRemovalStatus: product.dustRemovalStatus || '무',
      flameTreatmentStatus: product.flameTreatmentStatus || '무',
      storage: boxSummary.primaryStorage || stockStorage,
      boxQuantity: getObjectCell_(stockRow, ['박스당 수량', '박스당수량']),
      trayQuantity: product.trayQuantity || '',
      inboundBoxCount: getObjectCell_(stockRow, ['입고 박스 수', '입고박스수']),
      remainQuantity: getObjectCell_(stockRow, ['잔량 수량', '잔량수량', '잔량']),
      remainderQuantities: parseRemainderQuantities_(
        getObjectCell_(stockRow, ['잔량 상세', '잔량상세']),
        getObjectCell_(stockRow, ['잔량 수량', '잔량수량', '잔량'])
      ),
      boxTotalCount: formatBox_(inventoryBoxCount),
      currentBoxCount: formatBox_(inventoryBoxCount),
      inboundTotalQuantity: getObjectCell_(stockRow, ['입고 총 수량', '입고총수량']),
      currentTotalQuantity: formatEa_(inventoryTotalQuantity),
      inspectionQuantity: getObjectCell_(stockRow, ['검수 수량', '검수수량']),
      defectQuantity: getObjectCell_(stockRow, ['불량 수량', '불량수량']),
      defectRate: getObjectCell_(stockRow, ['불량률']),
      defectReason: getObjectCell_(stockRow, ['불량 사유', '불량사유']),
      invoiceFileUrl: invoiceLinksByRow[stockRow.__sheetRowNumber]
        || getObjectCell_(stockRow, ['거래명세표', '거래명세서']),
      defectPhotoUrls: defectPhotoLinksByRow[stockRow.__sheetRowNumber]
        || getObjectCell_(stockRow, ['불량 사진', '불량사진', '불량 사진 URL', '불량사진 URL']),
      shippingInspectionCount: boxSummary.shippingInspectionCount || 0,
      shippingInspectionQuantity: boxSummary.shippingInspectionQuantity ? formatEa_(boxSummary.shippingInspectionQuantity) : '',
      shippingDefectQuantity: boxSummary.shippingDefectQuantity ? formatEa_(boxSummary.shippingDefectQuantity) : '',
      shippingDefectRate: boxSummary.shippingDefectRate ? `${formatPercentNumber_(boxSummary.shippingDefectRate)}%` : '',
      shippingDefectReason: boxSummary.shippingDefectReason || '',
      defectPhotoFolderUrl: boxSummary.defectPhotoFolderUrl || '',
      defectPhotoCount: boxSummary.defectPhotoCount || 0,
      shippingInspectionDate: boxSummary.shippingInspectionDate || '',
      shippingDate: boxSummary.shippingDate || getObjectCell_(stockRow, ['출고일']),
      shippingUpdatedAt: boxSummary.shippingUpdatedAt || '',
      lastInventoryCheckedAt: boxSummary.lastInventoryCheckedAt || '',
      inventoryCheckedBoxCount: boxSummary.inventoryCheckedBoxCount || 0,
      inventoryAdjustmentBoxCount: boxSummary.inventoryAdjustmentBoxCount || 0,
      inventoryAdjustmentQuantity: boxSummary.inventoryAdjustmentQuantity || 0,
      lastInventoryAdjustmentAt: boxSummary.lastInventoryAdjustmentAt || '',
      completedShippingType,
      inventoryCategories,
      inventoryCategoryStats,
      countsAsInventory: inventoryCategories.length > 0 || isInventorySummaryRow_({
        stockStatus,
        completedShippingType,
        currentTotalQuantity: inventoryTotalQuantity
      }),
      allShippingBoxes: boxSummary.allShippingBoxes || [],
      activeShippingBoxes: boxSummary.activeShippingBoxes || [],
      shippedShippingBoxes: boxSummary.shippedShippingBoxes || [],
      discardedShippingBoxes: boxSummary.discardedShippingBoxes || [],
      note: getObjectCell_(stockRow, ['비고']),
      dueDate,
      dueLabel: dueStatus.label,
      dueDays: dueStatus.days,
      processStatus,
      qrPrintStatus,
      qrGeneratedCount
    };
  }).filter((row) => row.managementId);

  const visibleRows = rows.filter((row) => {
    const status = normalizeStockStatusText_(row.stockStatus);
    const quantity = displayQuantityToNumber_(row.currentTotalQuantity);
    const hasDiscardedBoxes = Array.isArray(row.discardedShippingBoxes) && row.discardedShippingBoxes.length > 0;
    return hasDiscardedBoxes
      || (!status.includes('폐기')
        && (quantity > 0 || ['출고대기', '보류', '일부 출고', '출고완료'].includes(status)));
  });
  const activeRows = visibleRows.filter(isInventorySummaryRow_);
  const locationBoxStats = buildInventoryLocationStats_(boxSummaryMap, 'box');
  const locationQuantityStats = buildInventoryLocationStats_(boxSummaryMap, 'quantity');
  const uniqueProductIds = new Set(activeRows
    .map((row) => String(row.productId || row.productName || '').trim())
    .filter(Boolean));
  const totalBoxes = activeRows.reduce((sum, row) => sum + displayQuantityToNumber_(row.currentBoxCount), 0);
  const totalQuantity = activeRows.reduce((sum, row) => sum + displayQuantityToNumber_(row.currentTotalQuantity), 0);
  const dueSoonCount = activeRows.filter((row) => Number.isFinite(row.dueDays) && row.dueDays <= 3).length;
  const physicalMissingCount = visibleRows.filter((row) => row.inventoryAdjustmentBoxCount > 0).length;
  const unspecifiedStorageCount = activeRows.filter((row) => isUnspecifiedStorage_(row.storage)).length;
  const holdOrDiscardCount = rows.filter(isHoldOrDiscardInventoryRow_).length;
  const stockStatuses = uniqueSorted_(visibleRows.reduce((statuses, row) => (
    statuses.concat(getInventoryRowStockStatuses_(row))
  ), []).concat(['보류', '폐기']));

  return {
    summary: {
      totalItems: uniqueProductIds.size || activeRows.length,
      totalBoxes,
      totalQuantity,
      dueSoonCount
    },
    filters: {
      clients: uniqueSorted_(visibleRows.map((row) => row.clientName)),
      storages: uniqueSorted_(visibleRows.map((row) => row.storage)),
      stockStatuses,
      processStatuses: uniqueSorted_(visibleRows.map((row) => row.processStatus))
    },
    locationBoxStats,
    locationQuantityStats,
    attention: {
      physicalMissingCount,
      unspecifiedStorageCount,
      holdOrDiscardCount
    },
    rows: visibleRows.reverse()
  };
}

function buildInventoryCategoryStats_(boxes) {
  return (Array.isArray(boxes) ? boxes : []).reduce((stats, box) => {
    const category = normalizeExistingStockInventoryCategory_(box && box.inventoryCategory);
    const status = normalizeStockStatusText_(box && box.status);
    const quantity = displayQuantityToNumber_(box && box.quantity);

    if (!category || quantity <= 0 || /출고완료|폐기/.test(status)) {
      return stats;
    }

    if (!stats[category]) {
      stats[category] = { boxCount: 0, quantity: 0 };
    }

    stats[category].boxCount += 1;
    stats[category].quantity += quantity;
    return stats;
  }, {});
}

function getInventoryRowStockStatuses_(row) {
  const statuses = {};
  const addStatus = (value) => {
    const normalized = normalizeStockStatusText_(value);
    if (normalized) {
      statuses[normalized] = true;
    }
  };

  addStatus(row && row.stockStatus);
  ['activeShippingBoxes', 'shippedShippingBoxes', 'discardedShippingBoxes'].forEach((key) => {
    const boxes = row && Array.isArray(row[key]) ? row[key] : [];
    boxes.forEach((box) => addStatus(box && box.status));
  });

  if (row && Array.isArray(row.discardedShippingBoxes) && row.discardedShippingBoxes.length) {
    statuses['폐기'] = true;
  }

  return Object.keys(statuses);
}

function isHoldOrDiscardInventoryRow_(row) {
  return getInventoryRowStockStatuses_(row).some((status) => status === '보류' || status === '폐기');
}

function getStockStatusFromBoxSummary_(summary) {
  if (!summary || !summary.managementId) {
    return '';
  }

  const shippedCount = Array.isArray(summary.shippedShippingBoxes) ? summary.shippedShippingBoxes.length : 0;
  const activeCount = Array.isArray(summary.activeShippingBoxes) ? summary.activeShippingBoxes.length : 0;

  if (shippedCount > 0 && activeCount > 0) {
    return '일부 출고';
  }

  if (shippedCount > 0 && activeCount === 0) {
    return '출고완료';
  }

  return '';
}

function getCompletedShippingTypeLabel_(boxes) {
  const completedBoxes = Array.isArray(boxes) ? boxes : [];
  const latestTypedBox = completedBoxes
    .filter((box) => box && box.shippingType)
    .sort((left, right) => String(right.shippingUpdatedAt || '').localeCompare(String(left.shippingUpdatedAt || '')))[0];
  const shippingType = String(latestTypedBox && latestTypedBox.shippingType || '').replace(/\s+/g, '').trim();

  if (shippingType.indexOf('반출') === 0) {
    return '반출';
  }

  if (shippingType.indexOf('이관') === 0) {
    return '이관';
  }

  if (shippingType.indexOf('재고조정') === 0) {
    return '재고조정';
  }

  return '';
}

function getNonInventoryShippingQuantity_(summary) {
  const shippedBoxes = summary && Array.isArray(summary.shippedShippingBoxes)
    ? summary.shippedShippingBoxes
    : [];

  return shippedBoxes.reduce((sum, box) => {
    const shippingType = String(box && box.shippingType || '').replace(/\s+/g, '').trim();

    if (shippingType.indexOf('반출') !== 0) {
      return sum;
    }

    return sum + displayQuantityToNumber_(box.quantity);
  }, 0);
}

function getTransferredInventoryBoxes_(summary) {
  const shippedBoxes = summary && Array.isArray(summary.shippedShippingBoxes)
    ? summary.shippedShippingBoxes
    : [];

  return shippedBoxes.filter((box) => {
    const shippingType = String(box && box.shippingType || '').replace(/\s+/g, '').trim();
    return shippingType.indexOf('이관') === 0;
  });
}

function isInventorySummaryRow_(row) {
  const currentQuantity = displayQuantityToNumber_(row && row.currentTotalQuantity);
  const stockStatus = normalizeStockStatusText_(row && row.stockStatus);
  const completedShippingType = String(row && row.completedShippingType || '').replace(/\s+/g, '').trim();
  const statusText = `${stockStatus} ${completedShippingType}`;
  const isTransfer = statusText.indexOf('이관') >= 0;

  if (currentQuantity <= 0 || /반출|폐기/.test(statusText)) {
    return false;
  }

  return isTransfer || stockStatus.indexOf('출고완료') < 0;
}

function syncStockStatusesFromBoxSummary_(sheet, boxSummaryMap) {
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['관리 ID', '상태']) || findHeaderRow_(values, ['관리ID', '상태']);

  if (!headerInfo) {
    return 0;
  }

  const indexes = indexHeaders_(headerInfo.headers);
  const statusIndex = findHeaderIndex_(indexes, ['상태']);

  if (statusIndex < 0) {
    return 0;
  }

  let updatedRows = 0;

  for (let rowIndex = headerInfo.rowIndex + 1; rowIndex < values.length; rowIndex += 1) {
    const row = values[rowIndex];
    const managementId = pickCell_(row, indexes, ['관리 ID', '관리ID']);

    if (!managementId) {
      continue;
    }

    const summaryKey = getRowInventoryIdentityKey_(row, indexes, ['관리 ID', '관리ID']);
    const derivedStatus = getStockStatusFromBoxSummary_(boxSummaryMap[summaryKey]);
    const currentStatus = normalizeStockStatusText_(row[statusIndex]);

    if (derivedStatus && currentStatus !== derivedStatus) {
      sheet.getRange(rowIndex + 1, statusIndex + 1).setValue(derivedStatus);
      updatedRows += 1;
    }
  }

  return updatedRows;
}

function createProduct(payload) {
  const processPayload = getProductProcessPayload_(payload);
  const hasHourlyProductionRate = Object.prototype.hasOwnProperty.call(payload, '시간당 평균 생산량') || Object.prototype.hasOwnProperty.call(payload, 'hourlyProductionRate');
  const hourlyProductionRate = parseProductHourlyProductionRate_(Object.prototype.hasOwnProperty.call(payload, '시간당 평균 생산량') ? payload['시간당 평균 생산량'] : payload.hourlyProductionRate);
  const hasAutomaticHourlyProductionRate = Object.prototype.hasOwnProperty.call(payload, '자동 인쇄 시간당 생산량') || Object.prototype.hasOwnProperty.call(payload, 'automaticHourlyProductionRate');
  const automaticHourlyProductionRate = parseProductHourlyProductionRate_(Object.prototype.hasOwnProperty.call(payload, '자동 인쇄 시간당 생산량') ? payload['자동 인쇄 시간당 생산량'] : payload.automaticHourlyProductionRate);
  const required = ['업체명', '제품명', '박스당 수량', '트레이 수량'];
  required.forEach((field) => {
    if (!payload[field]) {
      throw new Error(`${field} 값이 필요합니다.`);
    }
  });

  if (!processPayload.finalProcess) {
    throw new Error('SKU 고정 공정을 선택해주세요.');
  }

  const commonContainerProduct = getCommonContainerProductPayload_(payload);
  const sheet = getProductSheet_();
  ensureProductCommonContainerHeaders_(sheet);
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['제품 ID', '업체명', '제품명']);

  if (!headerInfo) {
    throw new Error('제품 DB 헤더를 찾을 수 없습니다.');
  }

  const { headers, rowIndex: headerRowIndex } = headerInfo;
  const indexes = indexHeaders_(headers);
  const now = new Date();
  const timezone = 'Asia/Seoul';
  const clientName = normalizeClientName_(payload['업체명']);
  const productId = payload['제품 ID'] || payload['제품ID'] || makeClientProductId_(clientName, values, indexes);
  const row = new Array(headers.length).fill('');

  setRowValue_(row, indexes, ['등록일'], Utilities.formatDate(now, timezone, 'yyyy.MM.dd'));
  setRowValue_(row, indexes, ['등록시간'], Utilities.formatDate(now, timezone, 'HH:mm'));
  setRowValue_(row, indexes, ['등록자'], payload['등록자'] || 'Admin');
  setRowValue_(row, indexes, ['제품 ID', '제품ID'], productId);
  setRowValue_(row, indexes, ['업체명', '거래처명'], clientName);
  setRowValue_(row, indexes, ['제품명'], payload['제품명']);
  setRowValue_(row, indexes, ['공용용기 제품', '공용 용기 제품'], commonContainerProduct.isCommonContainer ? '유' : '무');
  setRowValue_(row, indexes, ['출고시 제품 종류 수', '출고 시 제품 종류 수'], commonContainerProduct.shippingProductTypeCount || '');
  setRowValue_(row, indexes, ['출고시 제품명 목록', '출고 시 제품명 목록'], JSON.stringify(commonContainerProduct.shippingProductNames));
  setRowValue_(row, indexes, ['색상'], payload['색상'] || '');
  setRowValue_(row, indexes, ['박가루제거 유무', '박가루 제거 유무'], payload['박가루제거 유무'] || payload['박가루 제거 유무'] || '무');
  setRowValue_(row, indexes, ['화염처리 유무', '화염 처리 유무'], payload['화염처리 유무'] || payload['화염 처리 유무'] || '무');
  setRowValue_(row, indexes, ['사용 여부', '사용여부'], payload['사용 여부'] || payload['사용여부'] || '사용중');
  setRowValue_(row, indexes, ['최종공정', '최종 공정'], processPayload.finalProcess);
  setRowValue_(row, indexes, ['1도 공정'], processPayload.stage1);
  setRowValue_(row, indexes, ['2도 공정'], processPayload.stage2);
  setRowValue_(row, indexes, ['3도 공정'], processPayload.stage3);
  setRowValue_(row, indexes, ['발주량', '주문량'], payload['발주량'] || payload['주문량'] || '');
  setRowValue_(row, indexes, ['박스당 수량', '박스당수량'], payload['박스당 수량'] || payload['박스당수량'] || '');
  setRowValue_(row, indexes, ['트레이 수량', '트레이수량'], payload['트레이 수량'] || payload['트레이수량'] || '');
  if (hasHourlyProductionRate) setRowValue_(row, indexes, ['시간당 평균 생산량'], hourlyProductionRate === null ? '' : hourlyProductionRate);
      if (hasAutomaticHourlyProductionRate) setRowValue_(row, indexes, ['자동 인쇄 시간당 생산량'], automaticHourlyProductionRate === null ? '' : automaticHourlyProductionRate);
  if (Object.prototype.hasOwnProperty.call(payload, 'processHourlyProductionRates')) setRowValue_(row, indexes, ['공정별 시간당 생산량'], JSON.stringify(parseProductProcessHourlyRates_(payload.processHourlyProductionRates)));
  setRowValue_(row, indexes, ['제품 이미지', '제품 이미지 URL'], payload.productImageUrl || payload['제품 이미지'] || '');
  setRowValue_(row, indexes, ['제품 이미지 목록'], JSON.stringify(normalizeProductImageUrls_(
    payload.productImageUrls || payload['제품 이미지 목록'],
    payload.productImageUrl || payload['제품 이미지']
  )));
  setRowValue_(row, indexes, ['납기일'], payload['납기일'] || '');
  setRowValue_(row, indexes, ['최종 수정일', '수정일'], Utilities.formatDate(now, timezone, 'yyyy.MM.dd'));
  setRowValue_(row, indexes, ['최종 수정시간', '수정시간'], Utilities.formatDate(now, timezone, 'HH:mm'));
  setRowValue_(row, indexes, ['비고'], payload['비고'] || '');

  const writeRange = getHeaderWriteRange_(row, headers);
  const targetRowNumber = Math.max(sheet.getLastRow() + 1, headerRowIndex + 2);

  applyProductRowTemplate_(sheet, headerRowIndex + 2, targetRowNumber, headers.length);
  sheet.getRange(targetRowNumber, writeRange.startColumn, 1, writeRange.row.length)
    .setValues([fillBlankCells_(writeRange.row, writeRange.headers)]);
  clearLeadingBlankHeaderCells_(sheet, targetRowNumber, headers);

  return {
    productId
  };
}

function getTodayInbounds(payload) {
  const stockSheet = getSheetByNameOrId_(CONFIG.SHEETS.STOCK_DB, CONFIG.SHEET_IDS.STOCK_DB, '재고 DB');
  const boxSheet = getSheetByNameOrId_(CONFIG.SHEETS.BOX_DB, CONFIG.SHEET_IDS.BOX_DB, '박스관리 DB');
  const dataRange = stockSheet.getDataRange();
  const values = dataRange.getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['관리 ID', '입고일', '제품명']);

  if (!headerInfo) {
    return {
      inbounds: []
    };
  }

  const { headers, rowIndex: headerRowIndex } = headerInfo;
  const indexes = indexHeaders_(headers);
  const timezone = 'Asia/Seoul';
  const defaultDate = Utilities.formatDate(new Date(), timezone, 'yyyy-MM-dd');
  const requestedStartDate = normalizeDateKey_(payload?.startDate || payload?.date || defaultDate);
  const requestedEndDate = normalizeDateKey_(payload?.endDate || payload?.date || requestedStartDate);
  const startDate = requestedStartDate <= requestedEndDate ? requestedStartDate : requestedEndDate;
  const endDate = requestedStartDate <= requestedEndDate ? requestedEndDate : requestedStartDate;
  const productInfo = readDisplayRowsByHeaders_(getProductSheet_(), ['제품 ID', '업체명', '제품명']);
  const productMap = buildInventoryProductMap_(productInfo.rows);
  const boxInfo = readDisplayRowsByHeaders_(boxSheet, ['박스ID', '관리ID', '제품명']);
  const boxSummaryMap = buildInventoryBoxSummaryMap_(boxInfo.rows);
  const selectedRows = values.slice(headerRowIndex + 1)
    .map((row, offset) => ({
      row,
      sheetRowNumber: headerRowIndex + 2 + offset
    }))
    .filter(({ row }) => row.some((cell) => String(cell || '').trim()))
    .filter(({ row }) => {
      const inboundDate = normalizeDateKey_(pickCell_(row, indexes, ['입고일']));
      return inboundDate >= startDate && inboundDate <= endDate;
    })
    .filter(({ row }) => !isExistingStockInboundType_(pickCell_(row, indexes, ['입고 유형', '입고유형'])));
  const richRowsBySheetRow = readRichRowsBySheetRows_(
    stockSheet,
    selectedRows.map(({ sheetRowNumber }) => sheetRowNumber),
    headers.length
  );
  const inbounds = selectedRows
    .map(({ row, sheetRowNumber }) => {
      const richRow = richRowsBySheetRow[sheetRowNumber] || [];
      const productId = pickCell_(row, indexes, ['제품ID', '제품 ID']);
      const product = productMap[productId] || {};

      const managementId = pickCell_(row, indexes, ['관리 ID', '관리ID']);
      const productName = pickCell_(row, indexes, ['제품명']);
      const storage = pickCell_(row, indexes, ['보관위치', '보관 위치']) || '미지정';
      const boxSummary = boxSummaryMap[getInventoryIdentityKey_(managementId, productId, productName, storage)] || {};
      const boxTotalCount = displayQuantityToNumber_(pickCell_(row, indexes, ['박스 총 수량', '박스총수량']));
      const qrGeneratedCount = boxSummary.qrGeneratedCount || 0;
      const qrPrintStatus = boxTotalCount > 0 && qrGeneratedCount >= boxTotalCount ? 'QR 생성' : '미인쇄';

      return {
        managementId,
        status: pickCell_(row, indexes, ['상태']),
        registeredAt: pickCell_(row, indexes, ['등록 일시', '등록일시']),
        inboundDate: pickCell_(row, indexes, ['입고일']),
        inboundTime: pickCell_(row, indexes, ['입고 시간', '입고시간']),
        dueDate: pickCell_(row, indexes, ['납기일']) || product.dueDate || '',
        purchaseOrderId: pickCell_(row, indexes, ['발주ID', '발주 ID']),
        purchaseOrderRound: pickCell_(row, indexes, ['발주 차수']),
        clientName: normalizeClientName_(pickCell_(row, indexes, ['업체명', '거래처명'])),
        inboundType: pickCell_(row, indexes, ['입고 유형', '입고유형']),
        productId,
        productName,
        batch: pickCell_(row, indexes, ['차수']),
        process: pickCell_(row, indexes, ['최종공정', '최종 공정']),
        dustRemovalStatus: product.dustRemovalStatus || '무',
        flameTreatmentStatus: product.flameTreatmentStatus || '무',
        storage: pickCell_(row, indexes, ['보관위치', '보관 위치']),
        boxQuantity: pickCell_(row, indexes, ['박스당 수량', '박스당수량']),
        inboundBoxCount: pickCell_(row, indexes, ['입고 박스 수', '입고박스수']),
        remainQuantity: pickCell_(row, indexes, ['잔량 수량', '잔량']),
        remainderQuantities: parseRemainderQuantities_(
          pickCell_(row, indexes, ['잔량 상세', '잔량상세']),
          pickCell_(row, indexes, ['잔량 수량', '잔량'])
        ),
        inboundTotalQuantity: pickCell_(row, indexes, ['입고 총 수량', '입고총수량']),
        boxTotalCount: pickCell_(row, indexes, ['박스 총 수량', '박스총수량']),
        qrPrintStatus,
        qrGeneratedCount,
        inspectionQuantity: pickCell_(row, indexes, ['검수 수량', '검수수량']),
        defectQuantity: pickCell_(row, indexes, ['불량 수량', '불량수량']),
        defectRate: pickCell_(row, indexes, ['불량률']),
        defectReason: pickCell_(row, indexes, ['불량 사유', '불량사유']),
        invoiceFileUrl: pickCellLinkOrValue_(row, richRow, indexes, ['거래명세표', '거래명세서']),
        defectPhotoUrls: pickCellLinkOrValue_(row, richRow, indexes, ['불량 사진', '불량사진', '불량 사진 URL', '불량사진 URL']),
        note: pickCell_(row, indexes, ['비고']),
        registrant: pickCell_(row, indexes, ['등록자'])
      };
    })
    .reverse();

  return {
    startDate,
    endDate,
    inbounds
  };
}

function getInboundBoxQrs(payload) {
  const managementId = String(payload?.managementId || payload?.['관리ID'] || payload?.['관리 ID'] || '').trim();
  const productIdFilter = String(payload?.productId || payload?.productCode || payload?.['제품ID'] || payload?.['제품 ID'] || '').trim();

  if (!managementId) {
    throw new Error('입고 관리 ID가 필요합니다.');
  }

  const sheet = getSheetByNameOrId_(CONFIG.SHEETS.BOX_DB, CONFIG.SHEET_IDS.BOX_DB, '박스관리 DB');
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['박스ID', '관리ID', '제품명']);

  if (!headerInfo) {
    throw new Error('박스관리 DB 헤더를 찾을 수 없습니다.');
  }

  const { headers, rowIndex: headerRowIndex } = headerInfo;
  const indexes = indexHeaders_(headers);
  const managementIndex = findHeaderIndex_(indexes, ['관리ID', '관리 ID']);

  if (managementIndex < 0) {
    throw new Error('박스관리 DB의 관리ID 컬럼을 찾을 수 없습니다.');
  }

  const generatedAt = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy. M. d HH:mm');
  const boxes = [];

  for (let rowIndex = headerRowIndex + 1; rowIndex < values.length; rowIndex += 1) {
    const sourceRow = values[rowIndex];

    if (!sourceRow.some((cell) => String(cell || '').trim())) {
      continue;
    }

    if (String(sourceRow[managementIndex] || '').trim() !== managementId) {
      continue;
    }

    if (productIdFilter) {
      const rowProductId = String(pickCell_(sourceRow, indexes, ['제품ID', '제품 ID']) || '').trim();

      if (rowProductId !== productIdFilter) {
        continue;
      }
    }

    const row = sourceRow.slice(0, headers.length);
    let commonShipping = {};
    try { commonShipping = JSON.parse(pickCell_(row, indexes, ['공용용기 출고 정보']) || '{}'); } catch (_) {}
    if (commonShipping.sourceBoxId) continue;
    const boxId = pickCell_(row, indexes, ['박스ID']);
    const sequenceText = pickCell_(row, indexes, ['박스순번', '박스 순번', '박스 번호']);
    const sequence = Number(sequenceText) || boxes.length + 1;
    const productId = pickCell_(row, indexes, ['제품ID', '제품 ID']);
    const productName = pickCell_(row, indexes, ['제품명']);
    const boxQuantity = pickCell_(row, indexes, ['박스당 수량', '박스당수량']);
    const currentQuantity = pickCell_(row, indexes, ['현재 수량', '현재수량']);
    const storage = pickCell_(row, indexes, ['보관 위치', '보관위치', '보관 장소']);
    const status = pickCell_(row, indexes, ['상태', '재고 상태']);
    const note = pickCell_(row, indexes, ['비고', '메모', '참고']);

    if (isInventoryEditRetiredBox_(status, note, currentQuantity)) {
      continue;
    }

    let qrData = pickCell_(row, indexes, ['QR 데이터']);

    if (!qrData || qrData === '-') {
      qrData = buildBoxQrData_({
        boxId,
        managementId,
        sequence,
        productId,
        productName
      });
    }

    setRowValue_(row, indexes, ['QR 생성 여부', 'QR 출력 여부'], '생성');
    setRowValue_(row, indexes, ['QR 생성 일시'], pickCell_(row, indexes, ['QR 생성 일시']) || generatedAt);
    setRowValue_(row, indexes, ['QR 데이터'], qrData);
    sheet.getRange(rowIndex + 1, 1, 1, headers.length).setValues([row]);

    boxes.push({
      boxId,
      managementId,
      sequence,
      productId,
      productName,
      boxQuantity,
      currentQuantity,
      storage,
      status,
      qrData
    });
  }

  if (!boxes.length) {
    throw new Error('해당 입고 내역의 박스 QR 데이터를 찾을 수 없습니다.');
  }

  boxes.sort((left, right) => Number(left.sequence) - Number(right.sequence));

  const firstBox = boxes[0];
  const productProcessInfo = getProductProcessInfo_(
    firstBox.productId || productIdFilter,
    firstBox.productName
  );

  return {
    managementId,
    generatedAt,
    boxCount: boxes.length,
    productProcessInfo,
    boxes
  };
}

function updateProduct(payload) {
  const productId = String(payload.productId || payload.productCode || payload['제품 ID'] || payload['제품ID'] || '').trim();
  const processPayload = getProductProcessPayload_(payload);
  const hasHourlyProductionRate = Object.prototype.hasOwnProperty.call(payload, '시간당 평균 생산량') || Object.prototype.hasOwnProperty.call(payload, 'hourlyProductionRate');
  const hourlyProductionRate = parseProductHourlyProductionRate_(Object.prototype.hasOwnProperty.call(payload, '시간당 평균 생산량') ? payload['시간당 평균 생산량'] : payload.hourlyProductionRate);
  const hasAutomaticHourlyProductionRate = Object.prototype.hasOwnProperty.call(payload, '자동 인쇄 시간당 생산량') || Object.prototype.hasOwnProperty.call(payload, 'automaticHourlyProductionRate');
  const automaticHourlyProductionRate = parseProductHourlyProductionRate_(Object.prototype.hasOwnProperty.call(payload, '자동 인쇄 시간당 생산량') ? payload['자동 인쇄 시간당 생산량'] : payload.automaticHourlyProductionRate);
  const required = ['업체명', '제품명', '박스당 수량', '트레이 수량'];

  if (!productId) {
    throw new Error('수정할 제품 ID가 필요합니다.');
  }

  required.forEach((field) => {
    if (!payload[field]) {
      throw new Error(`${field} 값이 필요합니다.`);
    }
  });

  if (!processPayload.finalProcess) {
    throw new Error('SKU 고정 공정을 선택해주세요.');
  }

  const commonContainerProduct = getCommonContainerProductPayload_(payload);
  const sheet = getProductSheet_();
  ensureProductCommonContainerHeaders_(sheet);
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['제품 ID', '업체명', '제품명']);

  if (!headerInfo) {
    throw new Error('제품 DB 헤더를 찾을 수 없습니다.');
  }

  const { headers, rowIndex: headerRowIndex } = headerInfo;
  const indexes = indexHeaders_(headers);
  const productIdIndex = findHeaderIndex_(indexes, ['제품 ID', '제품ID']);

  if (productIdIndex < 0) {
    throw new Error('제품 ID 컬럼을 찾을 수 없습니다.');
  }

  for (let rowIndex = headerRowIndex + 1; rowIndex < values.length; rowIndex += 1) {
    const rowProductId = String(values[rowIndex][productIdIndex] || '').trim();

    if (rowProductId === productId) {
      const now = new Date();
      const timezone = 'Asia/Seoul';
      const row = headers.map((_, columnIndex) => values[rowIndex][columnIndex] || '');
      const hasProductImageValue = Object.prototype.hasOwnProperty.call(payload, 'productImageUrl')
        || Object.prototype.hasOwnProperty.call(payload, '제품 이미지');
      const productImageUrl = hasProductImageValue
        ? String(payload.productImageUrl ?? payload['제품 이미지'] ?? '').trim()
        : pickCell_(row, indexes, ['제품 이미지', '제품 이미지 URL']);
      const hasProductImageUrlsValue = Object.prototype.hasOwnProperty.call(payload, 'productImageUrls')
        || Object.prototype.hasOwnProperty.call(payload, '제품 이미지 목록');
      const productImageUrls = hasProductImageUrlsValue
        ? normalizeProductImageUrls_(payload.productImageUrls ?? payload['제품 이미지 목록'], productImageUrl)
        : normalizeProductImageUrls_(pickCell_(row, indexes, ['제품 이미지 목록']), productImageUrl);

      setRowValue_(row, indexes, ['업체명', '거래처명'], normalizeClientName_(payload['업체명']));
      setRowValue_(row, indexes, ['제품명'], payload['제품명']);
      setRowValue_(row, indexes, ['공용용기 제품', '공용 용기 제품'], commonContainerProduct.isCommonContainer ? '유' : '무');
      setRowValue_(row, indexes, ['출고시 제품 종류 수', '출고 시 제품 종류 수'], commonContainerProduct.shippingProductTypeCount || '');
      setRowValue_(row, indexes, ['출고시 제품명 목록', '출고 시 제품명 목록'], JSON.stringify(commonContainerProduct.shippingProductNames));
      setRowValue_(row, indexes, ['색상'], payload['색상'] || '');
      setRowValue_(row, indexes, ['최종공정', '최종 공정'], processPayload.finalProcess);
      setRowValue_(row, indexes, ['1도 공정'], processPayload.stage1);
      setRowValue_(row, indexes, ['2도 공정'], processPayload.stage2);
      setRowValue_(row, indexes, ['3도 공정'], processPayload.stage3);
      setRowValue_(row, indexes, ['박가루제거 유무', '박가루 제거 유무'], payload['박가루제거 유무'] || payload['박가루 제거 유무'] || '무');
      setRowValue_(row, indexes, ['화염처리 유무', '화염 처리 유무'], payload['화염처리 유무'] || payload['화염 처리 유무'] || '무');
      setRowValue_(row, indexes, ['사용 여부', '사용여부'], payload['사용 여부'] || payload['사용여부'] || '사용중');
      setRowValue_(row, indexes, ['발주량', '주문량'], payload['발주량'] || payload['주문량'] || '');
      setRowValue_(row, indexes, ['박스당 수량', '박스당수량'], payload['박스당 수량'] || payload['박스당수량'] || '');
      setRowValue_(row, indexes, ['트레이 수량', '트레이수량'], payload['트레이 수량'] || payload['트레이수량'] || '');
      if (hasHourlyProductionRate) setRowValue_(row, indexes, ['시간당 평균 생산량'], hourlyProductionRate === null ? '' : hourlyProductionRate);
      if (hasAutomaticHourlyProductionRate) setRowValue_(row, indexes, ['자동 인쇄 시간당 생산량'], automaticHourlyProductionRate === null ? '' : automaticHourlyProductionRate);
  if (Object.prototype.hasOwnProperty.call(payload, 'processHourlyProductionRates')) setRowValue_(row, indexes, ['공정별 시간당 생산량'], JSON.stringify(parseProductProcessHourlyRates_(payload.processHourlyProductionRates)));
      setRowValue_(row, indexes, ['제품 이미지', '제품 이미지 URL'], productImageUrl);
      setRowValue_(row, indexes, ['제품 이미지 목록'], JSON.stringify(productImageUrls));
      setRowValue_(row, indexes, ['납기일'], payload['납기일'] || '');
      setRowValue_(row, indexes, ['최종 수정일', '수정일'], Utilities.formatDate(now, timezone, 'yyyy.MM.dd'));
      setRowValue_(row, indexes, ['최종 수정시간', '수정시간'], Utilities.formatDate(now, timezone, 'HH:mm'));
      setRowValue_(row, indexes, ['비고'], payload['비고'] || '');

      const writeRange = getHeaderWriteRange_(row, headers);

      sheet.getRange(rowIndex + 1, writeRange.startColumn, 1, writeRange.row.length)
        .setValues([fillBlankCells_(writeRange.row, writeRange.headers)]);
      clearLeadingBlankHeaderCells_(sheet, rowIndex + 1, headers);
      applyProductRowTemplate_(sheet, headerRowIndex + 2, rowIndex + 1, headers.length);

      return {
        productId,
        updated: true
      };
    }
  }

  throw new Error('수정할 제품을 찾을 수 없습니다.');
}

function deleteProduct(payload) {
  const productId = String(payload.productId || payload.productCode || payload['제품 ID'] || payload['제품ID'] || '').trim();

  if (!productId) {
    throw new Error('삭제할 제품 ID가 필요합니다.');
  }

  const sheet = getProductSheet_();
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['제품 ID', '업체명', '제품명']);

  if (!headerInfo) {
    throw new Error('제품 DB 헤더를 찾을 수 없습니다.');
  }

  const indexes = indexHeaders_(headerInfo.headers);
  const productIdIndex = findHeaderIndex_(indexes, ['제품 ID', '제품ID']);

  if (productIdIndex < 0) {
    throw new Error('제품 ID 컬럼을 찾을 수 없습니다.');
  }

  for (let rowIndex = headerInfo.rowIndex + 1; rowIndex < values.length; rowIndex += 1) {
    const rowProductId = String(values[rowIndex][productIdIndex] || '').trim();

    if (rowProductId === productId) {
      sheet.deleteRow(rowIndex + 1);
      return {
        productId,
        deleted: true
      };
    }
  }

  throw new Error('삭제할 제품을 찾을 수 없습니다.');
}

function deleteInbound(payload) {
  const managementId = String(payload.managementId || payload['관리 ID'] || payload['관리ID'] || '').trim();
  const productId = String(payload.productId || payload.productCode || payload['제품ID'] || payload['제품 ID'] || '').trim();

  if (!managementId) {
    throw new Error('삭제할 입고 관리 ID가 필요합니다.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const stockSheet = getSheetByNameOrId_(CONFIG.SHEETS.STOCK_DB, CONFIG.SHEET_IDS.STOCK_DB, '재고 DB');
    const boxSheet = getSheetByNameOrId_(CONFIG.SHEETS.BOX_DB, CONFIG.SHEET_IDS.BOX_DB, '박스관리 DB');
    const deletedStockRows = deleteRowsByHeaderValueAndIdentity_(
      stockSheet,
      ['관리 ID', '관리ID'],
      managementId,
      { productId },
      ['관리 ID', '입고일', '제품명']
    );
    const deletedBoxRows = deleteRowsByHeaderValueAndIdentity_(
      boxSheet,
      ['관리ID', '관리 ID'],
      managementId,
      { productId },
      ['박스ID', '관리ID', '제품명']
    );

    if (!deletedStockRows) {
      throw new Error('삭제할 입고 내역을 찾을 수 없습니다.');
    }

    refreshPurchaseOrderProgressIfAvailable_(stockSheet);

    return {
      managementId,
      deletedStockRows,
      deletedBoxRows
    };
  } finally {
    lock.releaseLock();
  }
}

function formatProductRows() {
  const sheet = getProductSheet_();
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['제품 ID', '업체명', '제품명']);

  if (!headerInfo) {
    throw new Error('제품 DB 헤더를 찾을 수 없습니다.');
  }

  const templateRowNumber = headerInfo.rowIndex + 2;
  const lastRow = sheet.getLastRow();
  let formattedRows = 0;

  for (let rowNumber = templateRowNumber + 1; rowNumber <= lastRow; rowNumber += 1) {
    const rowValues = sheet.getRange(rowNumber, 1, 1, headerInfo.headers.length).getDisplayValues()[0];
    const hasContent = rowValues.some((value) => String(value || '').trim());

    if (hasContent) {
      applyProductRowTemplate_(sheet, templateRowNumber, rowNumber, headerInfo.headers.length);
      formattedRows += 1;
    }
  }

  return {
    formattedRows
  };
}

function normalizeInboundCategory_(payload) {
  const rawValues = [
    payload.category,
    payload.entryCategory,
    payload.inboundType
  ];
  const isExistingStock = rawValues.some((value) => (
    String(value || '').replace(/\s/g, '') === '기존재고'
  ));

  return isExistingStock ? '기존재고' : '신규입고';
}

function isExistingStockInboundType_(value) {
  return String(value || '').replace(/\s/g, '') === '기존재고';
}

function normalizeExistingStockInventoryCategory_(value) {
  const normalized = String(value || '').replace(/\s+/g, '').trim();

  if (['자사재고', '인쇄재고'].includes(normalized)) {
    return '자사재고';
  }
  if (['사출보관재고', '사출재고'].includes(normalized)) {
    return '사출 보관재고';
  }

  return '';
}

function createInbound(payload) {
  payload.productId = String(payload.productId || payload.productCode || payload['제품ID'] || payload['제품 ID'] || '').trim();
  payload.productName = String(payload.productName || payload['제품명'] || '').trim();
  payload.clientName = String(payload.clientName || payload['업체명'] || payload['거래처명'] || '').trim();
  const productProcessInfo = getProductProcessInfo_(payload.productId, payload.productName);
  payload.process = formatProductProcess_(
    String(payload.process || payload['최종공정'] || payload['최종 공정'] || '').trim(),
    productProcessInfo
  );
  payload.storage = String(payload.storage || payload.storageLocation || payload['보관위치'] || payload['보관 위치'] || '').trim();
  payload.purchaseOrderId = String(payload.purchaseOrderId || payload['발주ID'] || '').trim();
  payload.defectReason = String(payload.defectReason || payload['불량 사유'] || payload['불량사유'] || '').trim() || '양호';

  const category = normalizeInboundCategory_(payload);
  const isExistingStock = category === '기존재고';
  const inventoryCategory = isExistingStock
    ? normalizeExistingStockInventoryCategory_(payload.inventoryCategory || payload['재고 구분'])
    : '';
  const required = [
    ['productId', '제품 ID'],
    ['productName', '제품명'],
    ['clientName', '거래처명'],
    ['inboundDate', '입고일'],
    ['inboundTime', '입고 시간'],
    ['inboundType', '입고 유형'],
    ['process', '최종공정'],
    ['storage', '보관위치']
  ];

  if (!isExistingStock) {
    required.push(['defectReason', '불량 사유']);
  }

  if (isExistingStock && !inventoryCategory) {
    throw new Error('재고 유형을 선택해주세요.');
  }

  required.forEach(([key, label]) => {
    if (!String(payload[key] || '').trim()) {
      throw new Error(`${label} 값이 필요합니다.`);
    }
  });

  const boxQuantity = toPositiveNumber_(payload.boxQuantity, '박스당 수량');
  const inboundBoxCount = toNonNegativeNumber_(payload.inboundBoxCount, '완박스 수');
  const remainderQuantities = normalizeRemainderQuantities_(payload);
  const remainQuantity = remainderQuantities.reduce((sum, value) => sum + value, 0);
  const inspectionQuantity = isExistingStock
    ? toNumber_(payload.inspectionQuantity || boxQuantity)
    : toPositiveNumber_(payload.inspectionQuantity, '검수 수량');
  const defectQuantity = toNumber_(payload.defectQuantity);

  if (remainQuantity < 0 || defectQuantity < 0) {
    throw new Error('수량은 0 이상의 숫자로 입력해주세요.');
  }

  if (inboundBoxCount === 0 && remainQuantity === 0) {
    throw new Error('완박스 수와 잔량을 모두 0으로 등록할 수 없습니다.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const stockSheet = getSheetByNameOrId_(CONFIG.SHEETS.STOCK_DB, CONFIG.SHEET_IDS.STOCK_DB, '재고 DB');
    const boxSheet = getSheetByNameOrId_(CONFIG.SHEETS.BOX_DB, CONFIG.SHEET_IDS.BOX_DB, '박스관리 DB');
    ensureStockDbAttachmentHeaders_(stockSheet);
    ensureBoxDbShippingInspectionHeaders_(boxSheet);
    ensureStockDbPurchaseOrderHeaders_(stockSheet);
    const purchaseOrder = !isExistingStock && payload.purchaseOrderId
      ? getPurchaseOrderForInbound_(payload.purchaseOrderId, payload.productId, stockSheet)
      : null;
    const now = new Date();
    const timezone = 'Asia/Seoul';
    const registeredDate = Utilities.formatDate(now, timezone, 'yyyy. M. d');
    const inventoryClassifiedAt = Utilities.formatDate(now, timezone, 'yyyy-MM-dd HH:mm:ss');
    const managementDate = Utilities.formatDate(now, timezone, 'yyMMdd');
    const managementId = String(payload.managementId || payload['관리 ID'] || '').trim()
      || generateInboundManagementId_(stockSheet, boxSheet, managementDate, payload.productId);
    const totalBoxCount = inboundBoxCount + remainderQuantities.length;
    const totalQuantity = boxQuantity * inboundBoxCount + remainQuantity;
    const defectRate = inspectionQuantity > 0 ? Math.round((defectQuantity / inspectionQuantity) * 100) : 0;
    const note = dash_(payload.note);
    const invoiceFileUrl = uploadInboundInvoice_(payload, {
      managementId,
      registeredDate
    }) || String(payload.invoiceFileUrl || '').trim();
    const defectPhotoUrls = uploadInboundDefectPhotos_(payload, {
      managementId,
      registeredDate
    }) || String(payload.defectPhotoUrls || '').trim();
    const stockRecord = {
      status: '보관',
      managementId,
      clientName: dash_(payload.clientName),
      registrant: dash_(payload.registrant || 'Admin'),
      registeredDate,
      inboundDate: dash_(payload.inboundDate),
      inboundTime: dash_(payload.inboundTime),
      inboundType: dash_(isExistingStock ? '기존 재고' : payload.inboundType),
      dueDate: dash_(purchaseOrder?.endDate || payload.dueDate),
      purchaseOrderId: purchaseOrder?.purchaseOrderId || '',
      purchaseOrderRound: purchaseOrder?.orderRound || '',
      productId: dash_(payload.productId),
      productName: dash_(payload.productName),
      batch: dash_(payload.batch),
      process: dash_(payload.process),
      storage: dash_(payload.storage),
      boxQuantity: formatEa_(boxQuantity),
      inboundBoxCount: formatBox_(inboundBoxCount),
      remainQuantity: formatEa_(remainQuantity),
      remainderDetails: serializeRemainderQuantities_(remainderQuantities),
      boxTotalCount: formatBox_(totalBoxCount),
      inboundTotalQuantity: formatEa_(totalQuantity),
      inspectionQuantity: formatEa_(inspectionQuantity),
      defectQuantity: formatEa_(defectQuantity),
      defectRate: `${defectRate}%`,
      defectReason: dash_(isExistingStock ? '-' : payload.defectReason),
      invoiceFileUrl,
      defectPhotoUrls,
      note
    };

    const stockRow = appendStockDbRow_(stockSheet, stockRecord);
    const boxRecords = [];

    for (let index = 1; index <= totalBoxCount; index += 1) {
      const remainderIndex = index - inboundBoxCount - 1;
      const currentQuantity = remainderIndex >= 0 ? remainderQuantities[remainderIndex] : boxQuantity;
      const boxId = `${managementId}-B${String(index).padStart(3, '0')}`;

      boxRecords.push({
        boxId,
        managementId,
        sequence: index,
        productId: dash_(payload.productId),
        productName: dash_(payload.productName),
        boxQuantity: formatEa_(boxQuantity),
        currentQuantity: formatEa_(currentQuantity),
        storage: dash_(payload.storage),
        status: '보관',
        registeredDate,
        inventoryCategory,
        inventoryClassifiedAt: inventoryCategory ? inventoryClassifiedAt : '',
        inventoryClassifier: inventoryCategory ? String(payload.registrant || 'Admin').trim() || 'Admin' : ''
      });
    }

    const boxStartRow = appendBoxManagementRows_(boxSheet, boxRecords);
    refreshPurchaseOrderProgressIfAvailable_(stockSheet);

    return {
      managementId,
      stockRow,
      boxStartRow,
      boxCount: boxRecords.length,
      boxIds: boxRecords.map((record) => record.boxId),
      inventoryCategory,
      invoiceFileUrl,
      defectPhotoUrls
    };
  } finally {
    lock.releaseLock();
  }
}

function updateInbound(payload) {
  const managementId = String(payload.managementId || payload['관리 ID'] || payload['관리ID'] || '').trim();
  const payloadProductId = String(payload.productId || payload.productCode || payload['제품ID'] || payload['제품 ID'] || '').trim();
  const hasPurchaseOrderSelection = Object.prototype.hasOwnProperty.call(payload, 'purchaseOrderId')
    || Object.prototype.hasOwnProperty.call(payload, '발주ID');
  const requestedPurchaseOrderId = String(payload.purchaseOrderId || payload['발주ID'] || '').trim();

  if (!managementId) {
    throw new Error('수정할 입고 관리 ID가 필요합니다.');
  }

  const inboundDate = String(payload.inboundDate || payload['입고일'] || '').trim();
  const inboundTime = String(payload.inboundTime || payload['입고 시간'] || payload['입고시간'] || '').trim();
  const inboundType = String(payload.inboundType || payload['입고 유형'] || payload['입고유형'] || '').trim();
  const productProcessInfo = getProductProcessInfo_(payloadProductId, payload.productName || payload['제품명']);
  let process = formatProductProcess_(
    String(payload.process || payload['최종공정'] || '').trim(),
    productProcessInfo
  );
  const storage = String(payload.storage || payload['보관위치'] || '').trim();
  const stockStatus = String(payload.stockStatus || payload.status || payload['상태'] || payload['재고 상태'] || '보관').trim();
  const defectReason = String(payload.defectReason || payload['불량 사유'] || payload['불량사유'] || '').trim();
  const hasNotePayload = Object.prototype.hasOwnProperty.call(payload, 'note')
    || Object.prototype.hasOwnProperty.call(payload, '비고');
  const note = String(payload.note ?? payload['비고'] ?? '').trim();

  if (!inboundDate) {
    throw new Error('입고일 값이 필요합니다.');
  }

  if (!inboundTime) {
    throw new Error('입고 시간 값이 필요합니다.');
  }

  if (!inboundType) {
    throw new Error('입고 유형 값이 필요합니다.');
  }

  if (!process) {
    throw new Error('최종공정 값이 필요합니다.');
  }

  if (!storage) {
    throw new Error('보관위치 값이 필요합니다.');
  }

  if (!stockStatus) {
    throw new Error('상태 값이 필요합니다.');
  }

  if (!defectReason) {
    throw new Error('불량 사유 값이 필요합니다.');
  }

  let boxQuantity = toPositiveNumber_(payload.boxQuantity, '박스당 수량');
  const inboundBoxCount = toNonNegativeNumber_(payload.inboundBoxCount, '완박스 수');
  const remainderQuantities = normalizeRemainderQuantities_(payload);
  const remainQuantity = remainderQuantities.reduce((sum, value) => sum + value, 0);
  let inspectionQuantity = toPositiveNumber_(payload.inspectionQuantity, '검수 수량');
  const defectQuantity = toNumber_(payload.defectQuantity);

  if (remainQuantity < 0 || defectQuantity < 0) {
    throw new Error('수량은 0 이상의 숫자로 입력해주세요.');
  }

  if (inboundBoxCount === 0 && remainQuantity === 0) {
    throw new Error('완박스 수와 잔량을 모두 0으로 등록할 수 없습니다.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const stockSheet = getSheetByNameOrId_(CONFIG.SHEETS.STOCK_DB, CONFIG.SHEET_IDS.STOCK_DB, '재고 DB');
    const boxSheet = getSheetByNameOrId_(CONFIG.SHEETS.BOX_DB, CONFIG.SHEET_IDS.BOX_DB, '박스관리 DB');
    ensureStockDbAttachmentHeaders_(stockSheet);
    ensureStockDbPurchaseOrderHeaders_(stockSheet);
    const identityData = {
      productId: payloadProductId,
      productName: payload.productName || payload['제품명'],
      clientName: payload.clientName || payload['업체명'] || payload['거래처명']
    };
    const rowInfo = findStockRowForInboundUpdate_(stockSheet, managementId, identityData);

    if (!rowInfo) {
      throw new Error('수정할 입고 내역을 찾을 수 없습니다.');
    }

    const row = rowInfo.rowValues.slice();
    const storedRemainders = parseRemainderQuantities_(
      pickCell_(row, rowInfo.indexes, ['잔량 상세', '잔량상세']),
      pickCell_(row, rowInfo.indexes, ['잔량 수량', '잔량수량'])
    );
    const preserveBoxQuantities = (storage !== String(pickCell_(row, rowInfo.indexes, ['보관위치']) || '').trim()
      || stockStatus === String(pickCell_(row, rowInfo.indexes, ['상태', '재고 상태']) || '').trim())
      && boxQuantity === displayQuantityToNumber_(pickCell_(row, rowInfo.indexes, ['박스당 수량', '박스당수량']))
      && inboundBoxCount === displayQuantityToNumber_(pickCell_(row, rowInfo.indexes, ['입고 박스 수', '입고박스수']))
      && JSON.stringify(remainderQuantities) === JSON.stringify(storedRemainders);
    const storedDueDate = pickCell_(row, rowInfo.indexes, ['납기일']);
    const storedPurchaseOrderId = pickCell_(row, rowInfo.indexes, ['발주ID', '발주 ID']);
    const storedPurchaseOrderRound = pickCell_(row, rowInfo.indexes, ['발주 차수']);
    const storedProductId = pickCell_(row, rowInfo.indexes, ['제품ID', '제품 ID']);
    const nextProductId = payloadProductId || storedProductId;
    const nextPurchaseOrderId = hasPurchaseOrderSelection ? requestedPurchaseOrderId : storedPurchaseOrderId;
    const purchaseOrder = nextPurchaseOrderId
      ? getPurchaseOrderForInbound_(nextPurchaseOrderId, nextProductId, stockSheet)
      : null;
    process = String(pickCell_(row, rowInfo.indexes, ['최종공정', '최종 공정']) || '').trim();

    if (!process) {
      throw new Error('제품 등록 정보에서 최종공정 값을 찾을 수 없습니다.');
    }

    const totalBoxCount = inboundBoxCount + remainderQuantities.length;
    const totalQuantity = boxQuantity * inboundBoxCount + remainQuantity;
    const defectRate = inspectionQuantity > 0 ? Math.round((defectQuantity / inspectionQuantity) * 100) : 0;
    const productId = dash_(nextProductId);
    const productName = dash_(pickCell_(row, rowInfo.indexes, ['제품명']));
    const clientName = dash_(pickCell_(row, rowInfo.indexes, ['업체명', '거래처명']));
    const registeredDate = dash_(pickCell_(row, rowInfo.indexes, ['등록 일시', '등록일시']));
    const filePayload = Object.assign({}, payload, {
      productName,
      clientName,
      inboundDate
    });
    const invoiceFileUrl = uploadInboundInvoice_(filePayload, {
      managementId,
      registeredDate
    }) || String(payload.invoiceFileUrl || '').trim();
    const defectPhotoUrls = uploadInboundDefectPhotos_(filePayload, {
      managementId,
      registeredDate
    }) || String(payload.defectPhotoUrls || '').trim();
    const finalInvoiceFileUrl = invoiceFileUrl || pickCellLinkOrValue_(
      row,
      rowInfo.richRowValues,
      rowInfo.indexes,
      ['거래명세표', '거래명세서']
    );
    const finalDefectPhotoUrls = defectPhotoUrls || pickCellLinkOrValue_(
      row,
      rowInfo.richRowValues,
      rowInfo.indexes,
      ['불량 사진', '불량사진', '불량 사진 URL', '불량사진 URL']
    );

    setRowValue_(row, rowInfo.indexes, ['입고일'], inboundDate);
    setRowValue_(row, rowInfo.indexes, ['입고 시간', '입고시간'], inboundTime);
    setRowValue_(row, rowInfo.indexes, ['입고 유형', '입고유형'], inboundType);
    setRowValue_(row, rowInfo.indexes, ['납기일'], dash_(purchaseOrder?.endDate || payload.dueDate || storedDueDate));
    setRowValue_(row, rowInfo.indexes, ['발주ID', '발주 ID'], nextPurchaseOrderId);
    setRowValue_(row, rowInfo.indexes, ['발주 차수'], purchaseOrder
      ? purchaseOrder.orderRound
      : hasPurchaseOrderSelection ? '' : storedPurchaseOrderRound);
    setRowValue_(row, rowInfo.indexes, ['제품ID', '제품 ID'], productId);
    setRowValue_(row, rowInfo.indexes, ['차수'], dash_(payload.batch));
    setRowValue_(row, rowInfo.indexes, ['최종공정'], process);
    setRowValue_(row, rowInfo.indexes, ['보관위치'], storage);
    setRowValue_(row, rowInfo.indexes, ['상태', '재고 상태'], stockStatus);
    setRowValue_(row, rowInfo.indexes, ['박스당 수량', '박스당수량'], formatEa_(boxQuantity));
    setRowValue_(row, rowInfo.indexes, ['입고 박스 수', '입고박스수'], formatBox_(inboundBoxCount));
    setRowValue_(row, rowInfo.indexes, ['잔량 수량', '잔량수량'], formatEa_(remainQuantity));
    setRowValue_(row, rowInfo.indexes, ['잔량 상세', '잔량상세'], serializeRemainderQuantities_(remainderQuantities));
    setRowValue_(row, rowInfo.indexes, ['박스 총 수량', '박스총수량'], formatBox_(totalBoxCount));
    setRowValue_(row, rowInfo.indexes, ['입고 총 수량', '입고총수량'], formatEa_(totalQuantity));
    setRowValue_(row, rowInfo.indexes, ['검수 수량', '검수수량'], formatEa_(inspectionQuantity));
    setRowValue_(row, rowInfo.indexes, ['불량 수량', '불량수량'], formatEa_(defectQuantity));
    setRowValue_(row, rowInfo.indexes, ['불량률'], `${defectRate}%`);
    setRowValue_(row, rowInfo.indexes, ['불량 사유', '불량사유'], dash_(defectReason));
    if (hasNotePayload) {
      setRowValue_(row, rowInfo.indexes, ['비고'], dash_(note));
    }
    if (invoiceFileUrl) {
      setRowValue_(row, rowInfo.indexes, ['거래명세표', '거래명세서'], invoiceFileUrl);
    }
    if (defectPhotoUrls) {
      setRowValue_(row, rowInfo.indexes, ['불량 사진', '불량사진', '불량 사진 URL', '불량사진 URL'], defectPhotoUrls);
    }

    stockSheet.getRange(rowInfo.rowNumber, 1, 1, rowInfo.headers.length).setValues([row]);
    applyProductRowTemplate_(stockSheet, rowInfo.headerRowIndex + 2, rowInfo.rowNumber, rowInfo.headers.length);
    setStockDbAttachmentLinks_(stockSheet, rowInfo.rowNumber, rowInfo.indexes, {
      invoiceFileUrl: finalInvoiceFileUrl,
      defectPhotoUrls: finalDefectPhotoUrls
    });
    refreshPurchaseOrderProgressIfAvailable_(stockSheet);

    const boxRecords = [];

    for (let index = 1; index <= totalBoxCount; index += 1) {
      const remainderIndex = index - inboundBoxCount - 1;
      const currentQuantity = remainderIndex >= 0 ? remainderQuantities[remainderIndex] : boxQuantity;
      const boxIdBase = productId && !String(managementId).includes(productId)
        ? `${managementId}-${productId}`
        : managementId;
      const boxId = `${boxIdBase}-B${String(index).padStart(3, '0')}`;

      boxRecords.push({
        boxId,
        managementId,
        sequence: index,
        productId,
        productName,
        boxQuantity: formatEa_(boxQuantity),
        currentQuantity: formatEa_(currentQuantity),
        storage,
        status: stockStatus,
        registeredDate
      });
    }

    const boxSync = syncInboundBoxManagementRows_(boxSheet, managementId, boxRecords, { preserveBoxQuantities });

    return {
      managementId,
      updated: true,
      stockRow: rowInfo.rowNumber,
      boxStartRow: boxSync.firstRowNumber,
      boxCount: boxRecords.length,
      boxIds: boxRecords.map((record) => record.boxId),
      boxUpdatedRows: boxSync.updatedRows,
      boxDeletedRows: boxSync.deletedRows,
      boxInsertedRows: boxSync.insertedRows,
      invoiceFileUrl: finalInvoiceFileUrl,
      defectPhotoUrls: finalDefectPhotoUrls
    };
  } finally {
    lock.releaseLock();
  }
}

function applyProductRowTemplate_(sheet, templateRowNumber, targetRowNumber, columnCount) {
  ensureSheetWriteCapacity_(sheet, targetRowNumber, columnCount);
  if (targetRowNumber === templateRowNumber || templateRowNumber > sheet.getLastRow()) {
    return;
  }

  const sourceRange = sheet.getRange(templateRowNumber, 1, 1, columnCount);
  const targetRange = sheet.getRange(targetRowNumber, 1, 1, columnCount);

  sourceRange.copyTo(targetRange, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  sourceRange.copyTo(targetRange, SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION, false);
  sheet.setRowHeight(targetRowNumber, sheet.getRowHeight(templateRowNumber));
}

function appendStyledRangeRow_(sheet, startColumn, rowValues, templateRowNumber) {
  return appendStyledRangeRows_(sheet, startColumn, [rowValues], templateRowNumber);
}

function appendStyledRangeRows_(sheet, startColumn, rows, templateRowNumber) {
  if (!rows.length) {
    return 0;
  }

  const targetStartRow = Math.max(sheet.getLastRow() + 1, templateRowNumber);
  const columnCount = rows[0].length;
  ensureSheetWriteCapacity_(sheet, targetStartRow + rows.length - 1, startColumn + columnCount - 1);
  const templateRange = sheet.getRange(templateRowNumber, startColumn, 1, columnCount);
  const targetRange = sheet.getRange(targetStartRow, startColumn, rows.length, columnCount);
  const targetEndRow = targetStartRow + rows.length - 1;

  templateRange.copyFormatToRange(
    sheet.getSheetId(),
    startColumn,
    startColumn + columnCount - 1,
    targetStartRow,
    targetEndRow
  );
  const templateValidations = templateRange.getDataValidations()[0];
  targetRange.setDataValidations(rows.map(() => templateValidations.slice()));
  sheet.setRowHeights(targetStartRow, rows.length, sheet.getRowHeight(templateRowNumber));
  targetRange.setValues(rows);
  return targetStartRow;
}

function appendStockDbRow_(sheet, record) {
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['관리 ID', '입고일', '제품명']);

  if (!headerInfo) {
    throw new Error(`${sheet.getName()} 시트의 헤더를 찾을 수 없습니다.`);
  }

  const startColumn = 2;
  const templateRowNumber = headerInfo.rowIndex + 2;
  const indexes = indexHeaders_(headerInfo.headers);
  const row = new Array(headerInfo.headers.length).fill('');

  setRowValue_(row, indexes, ['상태'], record.status);
  setRowValue_(row, indexes, ['관리 ID', '관리ID'], record.managementId);
  setRowValue_(row, indexes, ['업체명'], record.clientName);
  setRowValue_(row, indexes, ['등록자'], record.registrant);
  setRowValue_(row, indexes, ['등록 일시', '등록일시'], record.registeredDate);
  setRowValue_(row, indexes, ['입고일'], record.inboundDate);
  setRowValue_(row, indexes, ['입고 시간', '입고시간'], record.inboundTime);
  setRowValue_(row, indexes, ['입고 유형', '입고유형'], record.inboundType);
  setRowValue_(row, indexes, ['납기일'], record.dueDate);
  setRowValue_(row, indexes, ['발주ID', '발주 ID'], record.purchaseOrderId || '');
  setRowValue_(row, indexes, ['발주 차수'], record.purchaseOrderRound || '');
  setRowValue_(row, indexes, ['제품ID', '제품 ID'], record.productId);
  setRowValue_(row, indexes, ['제품명'], record.productName);
  setRowValue_(row, indexes, ['차수'], record.batch);
  setRowValue_(row, indexes, ['최종공정'], record.process);
  setRowValue_(row, indexes, ['보관위치', '보관 위치'], record.storage);
  setRowValue_(row, indexes, ['박스당 수량', '박스당수량'], record.boxQuantity);
  setRowValue_(row, indexes, ['입고 박스 수', '입고박스수'], record.inboundBoxCount);
  setRowValue_(row, indexes, ['잔량 수량', '잔량수량'], record.remainQuantity);
  setRowValue_(row, indexes, ['잔량 상세', '잔량상세'], record.remainderDetails || '[]');
  setRowValue_(row, indexes, ['박스 총 수량', '박스총수량'], record.boxTotalCount);
  setRowValue_(row, indexes, ['입고 총 수량', '입고총수량'], record.inboundTotalQuantity);
  setRowValue_(row, indexes, ['검수 수량', '검수수량', '검사 수량'], record.inspectionQuantity);
  setRowValue_(row, indexes, ['불량 수량', '불량수량'], record.defectQuantity);
  setRowValue_(row, indexes, ['불량률'], record.defectRate);
  setRowValue_(row, indexes, ['불량 사유', '불량사유'], record.defectReason);
  setRowValue_(row, indexes, ['거래명세표', '거래명세서'], record.invoiceFileUrl || '-');
  setRowValue_(row, indexes, ['불량 사진', '불량사진', '불량 사진 URL', '불량사진 URL'], record.defectPhotoUrls || '-');
  setRowValue_(row, indexes, ['비고'], record.note);

  const rowNumber = appendStyledRangeRows_(sheet, startColumn, [row.slice(startColumn - 1)], templateRowNumber);
  setStockDbAttachmentLinks_(sheet, rowNumber, indexes, record);
  return rowNumber;
}

function ensureStockDbAttachmentHeaders_(sheet) {
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['관리 ID', '입고일', '제품명']);

  if (!headerInfo) {
    return;
  }

  const requiredHeaders = ['거래명세표', '불량 사진', '잔량 상세'];
  const existingHeaders = headerInfo.headers.map((header) => String(header || '').trim());
  let nextColumn = existingHeaders.length + 1;

  requiredHeaders.forEach((header) => {
    if (existingHeaders.includes(header)) {
      return;
    }

    sheet.getRange(headerInfo.rowIndex + 1, nextColumn).setValue(header);
    existingHeaders.push(header);
    nextColumn += 1;
  });
}

function ensureBoxDbShippingInspectionHeaders_(sheet) {
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['박스ID', '관리ID', '제품명']);

  if (!headerInfo) {
    return;
  }

  const requiredHeaders = [
    '불량 수량',
    '불량 사유',
    '불량 사진',
    '폐기 전 수량',
    '출고 수정일시',
    '재고 구분',
    '재고 구분일시',
    '재고 구분자',
    '최종재고 확인일시'
  ];
  const existingHeaders = headerInfo.headers.map((header) => String(header || '').trim());
  let nextColumn = existingHeaders.length + 1;

  requiredHeaders.forEach((header) => {
    if (existingHeaders.includes(header)) {
      return;
    }

    sheet.getRange(headerInfo.rowIndex + 1, nextColumn).setValue(header);
    existingHeaders.push(header);
    nextColumn += 1;
  });
}

function ensureBoxDbInventoryCheckHeader_(sheet) {
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['박스ID', '관리ID', '제품명']);

  if (!headerInfo) {
    throw new Error(`${sheet.getName()} 시트의 헤더를 찾을 수 없습니다.`);
  }

  const header = '최종재고 확인일시';
  const existingHeaders = headerInfo.headers.map((value) => String(value || '').trim());
  const existingIndex = findHeaderIndex_(indexHeaders_(headerInfo.headers), [header, '최종 재고 확인일시']);
  if (existingIndex >= 0) {
    return {
      created: false,
      columnNumber: existingIndex + 1
    };
  }

  const columnNumber = existingHeaders.length + 1;
  sheet.getRange(headerInfo.rowIndex + 1, columnNumber).setValue(header);
  sheet.setColumnWidth(columnNumber, 170);
  return {
    created: true,
    columnNumber
  };
}

function ensureInventoryAuditColumns() {
  const sheet = getSheetByNameOrId_(CONFIG.SHEETS.BOX_DB, CONFIG.SHEET_IDS.BOX_DB, '박스관리 DB');
  const result = ensureBoxDbInventoryCheckHeader_(sheet);
  return {
    env: CONFIG.ENV,
    sheetName: sheet.getName(),
    header: '최종재고 확인일시',
    ...result
  };
}

// Append new fields after existing operator columns, including backup metadata.
function ensurePurchaseOrderDeliveryHeaders_(sheet) {
  const info = findHeaderRow_(sheet.getDataRange().getDisplayValues(), ['발주ID', '제품ID', '제품명']);
  if (!info) throw new Error('발주 시트의 헤더를 찾을 수 없습니다.');
  const headers = [...info.headers];
  for (const name of ['납기유형', '일 최소 생산량']) {
    if (findHeaderIndex_(indexHeaders_(headers), [name]) >= 0) continue;
    headers.push(name);
    if (sheet.getMaxColumns() < headers.length) sheet.insertColumnsAfter(sheet.getMaxColumns(), headers.length - sheet.getMaxColumns());
    sheet.getRange(info.rowIndex + 1, headers.length).setValue(name);
  }
  return headers;
}

function getPurchaseOrderHeaders_() {
  return [
    '발주ID',
    '제품ID',
    '업체명',
    '제품명',
    '발주 차수',
    '발주 시작일',
    '납기일',
    '총 발주량',
    '누적 입고량',
    '미입고 수량',
    '입고율',
    '상태',
    '비고',
    '등록자',
    '등록일시',
    '수정일시'
  ];
}

function normalizePurchaseOrderRoundText_(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return Utilities.formatDate(value, 'Asia/Seoul', 'MM/dd');
  }

  const text = String(value == null ? '' : value).trim();
  if (!/^\d{5}(?:\.\d+)?$/.test(text)) {
    return text;
  }

  const serial = Number(text);
  const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86400000);
  const year = date.getUTCFullYear();
  if (year < 2000 || year > 2100) {
    return text;
  }

  return `${String(date.getUTCMonth() + 1).padStart(2, '0')}/${String(date.getUTCDate()).padStart(2, '0')}`;
}

function ensurePurchaseOrderRoundTextColumn_(sheet, headerRow, headers) {
  const indexes = indexHeaders_(headers);
  const roundIndex = findHeaderIndex_(indexes, ['발주 차수']);
  if (roundIndex < 0) {
    return { columnNumber: 0, normalizedCount: 0 };
  }

  const bodyStartRow = headerRow + 1;
  const rowCount = Math.max(sheet.getLastRow() - headerRow, 1);
  const range = sheet.getRange(bodyStartRow, roundIndex + 1, rowCount, 1);
  const values = range.getValues();
  const formats = range.getNumberFormats();
  let normalizedCount = 0;
  const normalizedValues = values.map(([value]) => {
    const normalized = normalizePurchaseOrderRoundText_(value);
    if (value instanceof Date || String(value == null ? '' : value).trim() !== normalized) {
      normalizedCount += 1;
    }
    return [normalized];
  });

  if (formats.some(([format]) => format !== '@')) {
    range.setNumberFormat('@');
  }
  if (normalizedCount > 0) {
    range.setValues(normalizedValues);
  }

  return {
    columnNumber: roundIndex + 1,
    normalizedCount
  };
}

function ensurePurchaseOrderSheet() {
  const ss = getSpreadsheet_();
  const sheetName = CONFIG.SHEETS.PURCHASE_ORDERS;
  const existingSheet = ss.getSheetByName(sheetName);
  const result = ensurePurchaseOrderSheet_(ss);
  const sheet = result.sheet;
  const stockSheet = getSheetByNameOrId_(CONFIG.SHEETS.STOCK_DB, CONFIG.SHEET_IDS.STOCK_DB, '재고 DB');
  const stockHeaders = ensureStockDbPurchaseOrderHeaders_(stockSheet);
  SpreadsheetApp.flush();
  const headerCell = sheet.getRange(result.headerRow, 1);
  const headerTextStyle = headerCell.getTextStyle();

  return {
    env: CONFIG.ENV,
    sheetName,
    sheetId: sheet.getSheetId(),
    created: !existingSheet,
    headerRow: result.headerRow,
    referenceHeaderStyleColumn: result.referenceHeaderStyleColumn,
    columnCount: result.headers.length,
    headers: result.headers,
    stockHeaders,
    frozenRows: sheet.getFrozenRows(),
    filterEnabled: Boolean(sheet.getFilter()),
    headerStyle: {
      fontFamily: headerTextStyle.getFontFamily(),
      fontSize: headerTextStyle.getFontSize(),
      bold: headerTextStyle.isBold(),
      background: headerCell.getBackground(),
      horizontalAlignment: headerCell.getHorizontalAlignment(),
      verticalAlignment: headerCell.getVerticalAlignment()
    }
  };
}

function ensurePurchaseOrderSheet_(ss) {
  const sheetName = CONFIG.SHEETS.PURCHASE_ORDERS;
  const headers = getPurchaseOrderHeaders_();
  const referenceSheet = getSheetByNameOrId_(CONFIG.SHEETS.BOX_DB, CONFIG.SHEET_IDS.BOX_DB, '박스관리 DB');
  const referenceValues = referenceSheet.getDataRange().getDisplayValues();
  const referenceHeaderInfo = findHeaderRow_(referenceValues, ['박스ID', '관리ID', '제품명']);

  if (!referenceHeaderInfo) {
    throw new Error('박스관리 DB에서 기준 헤더 서식을 찾을 수 없습니다.');
  }

  const headerRow = referenceHeaderInfo.rowIndex + 1;
  let sheet = ss.getSheetByName(sheetName);

  if (sheet) {
    const targetValues = sheet.getDataRange().getDisplayValues();
    const targetHeaderInfo = findHeaderRow_(targetValues, ['발주ID', '제품ID', '제품명']);
    const hasOtherData = targetValues.some((row) => row.some((cell) => String(cell || '').trim()));
    if (!targetHeaderInfo && hasOtherData) {
      throw new Error(`${sheetName} 시트에 기존 데이터가 있어 자동 초기화하지 않았습니다.`);
    }
    if (targetHeaderInfo && targetHeaderInfo.rowIndex + 1 !== headerRow) {
      throw new Error(`${sheetName} 시트의 기존 헤더 위치가 기준 시트와 달라 자동 변경하지 않았습니다.`);
    }
  } else {
    sheet = ss.insertSheet(sheetName);
  }

  if (sheet.getMaxColumns() < headers.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), headers.length - sheet.getMaxColumns());
  }
  if (sheet.getMaxRows() <= headerRow) {
    sheet.insertRowsAfter(sheet.getMaxRows(), headerRow + 1 - sheet.getMaxRows());
  }

  const targetHeaderRange = sheet.getRange(headerRow, 1, 1, headers.length);
  const currentHeaders = targetHeaderRange.getDisplayValues()[0].map((value) => String(value || '').trim());
  const compatibleCurrentHeaders = currentHeaders.map((value) => value === '발주 종료일' ? '납기일' : value);
  if (compatibleCurrentHeaders.some((value, index) => value && value !== headers[index])) {
    throw new Error(`${sheetName} 시트의 기존 헤더가 달라 자동 변경하지 않았습니다.`);
  }

  if (headerRow > 1) {
    referenceSheet
      .getRange(1, 1, headerRow - 1, headers.length)
      .copyFormatToRange(sheet, 1, headers.length, 1, headerRow - 1);
  }
  const referenceHeaderRange = referenceSheet.getRange(headerRow, 1, 1, referenceHeaderInfo.headers.length);
  const referenceHeaderBackgrounds = referenceHeaderRange.getBackgrounds()[0];
  const referenceHeaderFontWeights = referenceHeaderRange.getFontWeights()[0];
  const referenceHeaderStyleIndex = referenceHeaderBackgrounds.findIndex((background, index) => {
    const normalizedBackground = String(background || '').toLowerCase();
    return (normalizedBackground && normalizedBackground !== '#ffffff' && normalizedBackground !== 'white')
      || String(referenceHeaderFontWeights[index] || '').toLowerCase() === 'bold';
  });
  const referenceHeaderStyleColumn = Math.max(0, referenceHeaderStyleIndex) + 1;
  referenceSheet
    .getRange(headerRow, referenceHeaderStyleColumn)
    .copyFormatToRange(sheet, 1, headers.length, headerRow, headerRow);

  const bodyStartRow = headerRow + 1;
  if (bodyStartRow <= sheet.getMaxRows()) {
    referenceSheet
      .getRange(bodyStartRow, 1, 1, headers.length)
      .copyFormatToRange(sheet, 1, headers.length, bodyStartRow, sheet.getMaxRows());
    const bodyRowCount = sheet.getMaxRows() - headerRow;
    sheet.getRange(bodyStartRow, 6, bodyRowCount, 2).setNumberFormat('yyyy-mm-dd');
    sheet.getRange(bodyStartRow, 8, bodyRowCount, 3).setNumberFormat('#,##0" ea"');
    sheet.getRange(bodyStartRow, 11, bodyRowCount, 1).setNumberFormat('0%');
    sheet.getRange(bodyStartRow, 15, bodyRowCount, 2).setNumberFormat('yyyy-mm-dd hh:mm:ss');
  }

  ensurePurchaseOrderRoundTextColumn_(sheet, headerRow, headers);
  for (let column = 1; column <= headers.length; column += 1) {
    sheet.setColumnWidth(column, referenceSheet.getColumnWidth(column));
  }
  for (let row = 1; row <= bodyStartRow; row += 1) {
    sheet.setRowHeight(row, referenceSheet.getRowHeight(row));
  }

  targetHeaderRange.setValues([headers]);
  sheet.setFrozenRows(referenceSheet.getFrozenRows() || headerRow);
  sheet.setFrozenColumns(referenceSheet.getFrozenColumns());
  sheet.setHiddenGridlines(referenceSheet.hasHiddenGridlines());
  const tabColor = referenceSheet.getTabColor();
  if (tabColor) {
    sheet.setTabColor(tabColor);
  }

  const existingFilter = sheet.getFilter();
  if (existingFilter) {
    existingFilter.remove();
  }
  sheet.getRange(headerRow, 1, sheet.getMaxRows() - headerRow + 1, headers.length).createFilter();

  return {
    sheet,
    headerRow,
    headers: ensurePurchaseOrderDeliveryHeaders_(sheet),
    referenceHeaderStyleColumn
  };
}

function ensureStockDbPurchaseOrderHeaders_(sheet) {
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['관리 ID', '입고일', '제품명']);
  if (!headerInfo) {
    throw new Error(`${sheet.getName()} 시트의 헤더를 찾을 수 없습니다.`);
  }

  const requiredHeaders = ['발주ID', '발주 차수'];
  const existingHeaders = headerInfo.headers.map((header) => String(header || '').trim());
  const createdHeaders = [];
  let nextColumn = existingHeaders.length + 1;

  requiredHeaders.forEach((header) => {
    if (existingHeaders.includes(header)) return;
    if (sheet.getMaxColumns() < nextColumn) {
      sheet.insertColumnAfter(sheet.getMaxColumns());
    }
    const sourceColumn = Math.max(1, nextColumn - 1);
    sheet.getRange(headerInfo.rowIndex + 1, sourceColumn)
      .copyFormatToRange(sheet, nextColumn, nextColumn, headerInfo.rowIndex + 1, headerInfo.rowIndex + 1);
    if (headerInfo.rowIndex + 2 <= sheet.getMaxRows()) {
      sheet.getRange(headerInfo.rowIndex + 2, sourceColumn)
        .copyFormatToRange(sheet, nextColumn, nextColumn, headerInfo.rowIndex + 2, sheet.getMaxRows());
    }
    sheet.getRange(headerInfo.rowIndex + 1, nextColumn).setValue(header);
    sheet.setColumnWidth(nextColumn, 170);
    existingHeaders.push(header);
    createdHeaders.push(header);
    nextColumn += 1;
  });

  const roundTextResult = ensurePurchaseOrderRoundTextColumn_(
    sheet,
    headerInfo.rowIndex + 1,
    existingHeaders
  );

  return {
    createdHeaders,
    headers: requiredHeaders,
    normalizedRoundCount: roundTextResult.normalizedCount
  };
}

function getPurchaseOrders() {
  const sheet = getSheet_(CONFIG.SHEETS.PURCHASE_ORDERS);
  const stockSheet = getSheetByNameOrId_(CONFIG.SHEETS.STOCK_DB, CONFIG.SHEET_IDS.STOCK_DB, '재고 DB');
  const result = readPurchaseOrders_(sheet, stockSheet, false);
  return {
    purchaseOrders: result.orders
  };
}

function createPurchaseOrder(payload) {
  const data = normalizePurchaseOrderPayload_(payload);
  validatePurchaseOrderPayload_(data);
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const ss = getSpreadsheet_();
    const setup = ensurePurchaseOrderSheet_(ss);
    const sheet = setup.sheet;
    const stockSheet = getSheetByNameOrId_(CONFIG.SHEETS.STOCK_DB, CONFIG.SHEET_IDS.STOCK_DB, '재고 DB');
    ensureStockDbPurchaseOrderHeaders_(stockSheet);
    const existing = readPurchaseOrders_(sheet, stockSheet, false).orders;
    if (data.orderRound && existing.some((order) => order.productId === data.productId && order.orderRound === data.orderRound)) {
      throw new Error(`${data.productName}의 ${data.orderRound} 발주가 이미 등록되어 있습니다.`);
    }

    const now = new Date();
    const timezone = 'Asia/Seoul';
    const purchaseOrderId = String(payload.purchaseOrderId || payload['발주ID'] || '').trim()
      || generatePurchaseOrderId_(existing, data.productId, now);
    const registeredAt = Utilities.formatDate(now, timezone, 'yyyy-MM-dd HH:mm:ss');
    const row = buildPurchaseOrderRow_(setup.headers, {
      ...data,
      purchaseOrderId,
      accumulatedInboundQuantity: 0,
      remainingQuantity: data.totalOrderQuantity,
      inboundRate: 0,
      status: resolvePurchaseOrderStatus_(data, 0),
      registeredAt,
      updatedAt: registeredAt
    });
    const rowNumber = appendStyledRangeRow_(sheet, 1, row, setup.headerRow + 1);
    return {
      purchaseOrderId,
      rowNumber
    };
  } finally {
    lock.releaseLock();
  }
}

function updatePurchaseOrder(payload) {
  if (["complete", "reopen"].includes(payload.completionAction)) return setPurchaseOrderCompletion_(payload);
  const purchaseOrderId = String(payload.purchaseOrderId || payload['발주ID'] || '').trim();
  if (!purchaseOrderId) throw new Error('수정할 발주 ID가 필요합니다.');
  const data = normalizePurchaseOrderPayload_(payload);
  validatePurchaseOrderPayload_(data);
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const sheet = getSheet_(CONFIG.SHEETS.PURCHASE_ORDERS);
    ensurePurchaseOrderDeliveryHeaders_(sheet);
    const stockSheet = getSheetByNameOrId_(CONFIG.SHEETS.STOCK_DB, CONFIG.SHEET_IDS.STOCK_DB, '재고 DB');
    const result = readPurchaseOrders_(sheet, stockSheet, false);
    const current = result.orders.find((order) => order.purchaseOrderId === purchaseOrderId);
    if (!current) throw new Error('수정할 발주를 찾을 수 없습니다.');
    if (payload.deliveryType == null && payload['납기유형'] == null) {
      data.deliveryType = current.deliveryType;
      data.dailyMinimumQuantity = current.deliveryType === 'daily'
        ? Number(payload.dailyMinimumQuantity ?? current.dailyMinimumQuantity) : null;
      if (data.deliveryType === 'daily') data.endDate = '';
      validatePurchaseOrderPayload_(data);
    }
    if (current.accumulatedInboundQuantity > 0 && current.productId !== data.productId) {
      throw new Error('입고가 연결된 발주는 제품을 변경할 수 없습니다.');
    }
    if (data.orderRound && result.orders.some((order) => (
      order.purchaseOrderId !== purchaseOrderId
      && order.productId === data.productId
      && order.orderRound === data.orderRound
    ))) {
      throw new Error(`${data.productName}의 ${data.orderRound} 발주가 이미 등록되어 있습니다.`);
    }
    if (
      data.totalOrderQuantity < current.totalOrderQuantity
      && data.totalOrderQuantity < current.accumulatedInboundQuantity
    ) {
      throw new Error('총 발주량은 현재 누적 입고량보다 작게 변경할 수 없습니다.');
    }

    const updatedAt = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
    if (current.status === "임의 완료") data.status = "임의 완료";
    const next = {
      ...data,
      purchaseOrderId,
      accumulatedInboundQuantity: current.accumulatedInboundQuantity,
      remainingQuantity: Math.max(data.totalOrderQuantity - current.accumulatedInboundQuantity, 0),
      inboundRate: data.totalOrderQuantity > 0 ? current.accumulatedInboundQuantity / data.totalOrderQuantity : 0,
      status: data.status === '취소'
        ? '취소'
        : resolvePurchaseOrderStatus_(data, current.accumulatedInboundQuantity),
      registeredAt: current.registeredAt,
      updatedAt
    };
    const row = buildPurchaseOrderRow_(result.headers, next);
    const existingRow = sheet.getRange(current.sheetRowNumber, 1, 1, result.headers.length).getValues()[0];
    const managedHeaders = new Set([...getPurchaseOrderHeaders_(), '발주 종료일', '납기유형', '일 최소 생산량']);
    result.headers.forEach((header, index) => { if (!managedHeaders.has(header)) row[index] = existingRow[index]; });
    sheet.getRange(current.sheetRowNumber, 1, 1, result.headers.length).setValues([row]);
    return { purchaseOrderId, updatedAt };
  } finally {
    lock.releaseLock();
  }
}

function deletePurchaseOrder(payload) {
  const purchaseOrderId = String(payload.purchaseOrderId || payload['발주ID'] || '').trim();
  if (!purchaseOrderId) throw new Error('삭제할 발주 ID가 필요합니다.');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const sheet = getSheet_(CONFIG.SHEETS.PURCHASE_ORDERS);
    const stockSheet = getSheetByNameOrId_(CONFIG.SHEETS.STOCK_DB, CONFIG.SHEET_IDS.STOCK_DB, '재고 DB');
    const result = readPurchaseOrders_(sheet, stockSheet, false);
    const order = result.orders.find((item) => item.purchaseOrderId === purchaseOrderId);
    if (!order) throw new Error('삭제할 발주를 찾을 수 없습니다.');
    if (order.accumulatedInboundQuantity > 0) {
      throw new Error('입고 내역이 연결된 발주는 삭제할 수 없습니다. 상태를 취소로 변경해주세요.');
    }
    sheet.deleteRow(order.sheetRowNumber);
    return { purchaseOrderId, deleted: true };
  } finally {
    lock.releaseLock();
  }
}

function normalizePurchaseOrderPayload_(payload) {
  const rawType = String(payload.deliveryType ?? payload['납기유형'] ?? 'date').trim();
  const deliveryType = ['daily', '매일생산', '매일 생산·납기'].includes(rawType) ? 'daily'
    : ['date', '지정 납기일'].includes(rawType) ? 'date' : rawType;
  return {
    deliveryType,
    dailyMinimumQuantity: deliveryType === 'daily' ? Number(String(payload.dailyMinimumQuantity ?? payload['일 최소 생산량'] ?? '').replace(/,/g, '')) : null,
    productId: String(payload.productId || payload['제품ID'] || payload['제품 ID'] || '').trim(),
    clientName: String(payload.clientName || payload['업체명'] || payload['거래처명'] || '').trim(),
    productName: String(payload.productName || payload['제품명'] || '').trim(),
    orderRound: String(payload.orderRound || payload.purchaseOrderRound || payload['발주 차수'] || '').trim(),
    startDate: normalizeDateKey_(payload.startDate || payload['발주 시작일']),
    endDate: deliveryType === 'daily' ? '' : normalizeDateKey_(payload.endDate || payload.dueDate || payload['납기일'] || payload['발주 종료일']),
    totalOrderQuantity: displayQuantityToNumber_(payload.totalOrderQuantity || payload['총 발주량']),
    status: String(payload.status || payload['상태'] || '').trim(),
    note: String(payload.note || payload['비고'] || '').trim(),
    registrant: String(payload.registrant || payload.userName || payload['등록자'] || 'Admin').trim()
  };
}

function validatePurchaseOrderPayload_(data) {
  if (!['date', 'daily'].includes(data.deliveryType)) throw new Error('납기 방식을 확인해주세요.');
  if (data.deliveryType === 'daily' && (!Number.isSafeInteger(data.dailyMinimumQuantity) || data.dailyMinimumQuantity <= 0)) {
    throw new Error('일 최소 생산량은 1 이상의 정수로 입력해주세요.');
  }
  const required = [
    ['productId', '제품'],
    ['clientName', '거래처명'],
    ['productName', '제품명'],
    ['startDate', '발주 시작일']
  ];
  const missing = required.find(([key]) => !data[key]);
  if (missing) throw new Error(`${missing[1]} 값이 필요합니다.`);
  if (!Number.isInteger(data.totalOrderQuantity) || data.totalOrderQuantity <= 0) {
    throw new Error('총 발주량은 1 이상의 정수로 입력해주세요.');
  }
  if (data.endDate && data.startDate > data.endDate) {
    throw new Error('납기일은 발주 시작일보다 빠를 수 없습니다.');
  }
}

function readPurchaseOrders_(sheet, stockSheet, writeProgress) {
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['발주ID', '제품ID', '제품명']);
  if (!headerInfo) throw new Error(`${sheet.getName()} 시트의 헤더를 찾을 수 없습니다.`);
  const indexes = indexHeaders_(headerInfo.headers);
  const inboundMap = buildPurchaseOrderInboundQuantityMap_(stockSheet);
  const orders = [];
  const progressRows = [];

  for (let rowIndex = headerInfo.rowIndex + 1; rowIndex < values.length; rowIndex += 1) {
    const row = values[rowIndex];
    if (!row.some((cell) => String(cell || '').trim())) continue;
    const purchaseOrderId = String(pickCell_(row, indexes, ['발주ID', '발주 ID']) || '').trim();
    if (!purchaseOrderId) continue;
    const totalOrderQuantity = displayQuantityToNumber_(pickCell_(row, indexes, ['총 발주량']));
    const accumulatedInboundQuantity = inboundMap[purchaseOrderId] || 0;
    const remainingQuantity = Math.max(totalOrderQuantity - accumulatedInboundQuantity, 0);
    const inboundRate = totalOrderQuantity > 0 ? accumulatedInboundQuantity / totalOrderQuantity : 0;
    const deliveryType = ['daily', '매일생산', '매일 생산·납기'].includes(String(pickCell_(row, indexes, ['납기유형']) || '').trim()) ? 'daily' : 'date';
    const base = {
      deliveryType,
      dailyMinimumQuantity: deliveryType === 'daily' ? displayQuantityToNumber_(pickCell_(row, indexes, ['일 최소 생산량'])) : null,
      purchaseOrderId,
      productId: pickCell_(row, indexes, ['제품ID', '제품 ID']),
      clientName: pickCell_(row, indexes, ['업체명', '거래처명']),
      productName: pickCell_(row, indexes, ['제품명']),
      orderRound: pickCell_(row, indexes, ['발주 차수']),
      startDate: normalizeDateKey_(pickCell_(row, indexes, ['발주 시작일'])),
      endDate: deliveryType === 'daily' ? '' : normalizeDateKey_(pickCell_(row, indexes, ['납기일', '발주 종료일'])),
      totalOrderQuantity,
      accumulatedInboundQuantity,
      remainingQuantity,
      inboundRate,
      storedStatus: pickCell_(row, indexes, ['상태']),
      note: pickCell_(row, indexes, ['비고']),
      registrant: pickCell_(row, indexes, ['등록자']),
      registeredAt: pickCell_(row, indexes, ['등록일시']),
      updatedAt: pickCell_(row, indexes, ['수정일시']),
      sheetRowNumber: rowIndex + 1
    };
    const status = base.storedStatus === '취소'
      ? '취소'
      : resolvePurchaseOrderStatus_(base, accumulatedInboundQuantity);
    const order = { ...base, status };
    orders.push(order);

    if (writeProgress) {
      progressRows.push({
        sheetRowNumber: rowIndex + 1,
        values: [accumulatedInboundQuantity, remainingQuantity, inboundRate, status]
      });
    }
  }

  if (writeProgress && progressRows.length) {
    writePurchaseOrderProgressRows_(sheet, indexes, progressRows);
  }

  orders.sort((left, right) => String(right.registeredAt || '').localeCompare(String(left.registeredAt || '')));
  return { orders, headers: headerInfo.headers };
}

function writePurchaseOrderProgressRows_(sheet, indexes, progressRows) {
  const columnIndexes = [
    findHeaderIndex_(indexes, ['누적 입고량']),
    findHeaderIndex_(indexes, ['미입고 수량']),
    findHeaderIndex_(indexes, ['입고율']),
    findHeaderIndex_(indexes, ['상태'])
  ];
  const hasSequentialColumns = columnIndexes.every((columnIndex, index) => (
    columnIndex >= 0 && (index === 0 || columnIndex === columnIndexes[0] + index)
  ));

  if (!hasSequentialColumns) {
    progressRows.forEach((progressRow) => {
      const rowIndex = progressRow.sheetRowNumber - 1;
      setSheetCellByHeader_(sheet, rowIndex, indexes, ['누적 입고량'], progressRow.values[0]);
      setSheetCellByHeader_(sheet, rowIndex, indexes, ['미입고 수량'], progressRow.values[1]);
      setSheetCellByHeader_(sheet, rowIndex, indexes, ['입고율'], progressRow.values[2]);
      setSheetCellByHeader_(sheet, rowIndex, indexes, ['상태'], progressRow.values[3]);
    });
    return;
  }

  let groupStart = 0;
  for (let index = 1; index <= progressRows.length; index += 1) {
    const isGroupEnd = index === progressRows.length
      || progressRows[index].sheetRowNumber !== progressRows[index - 1].sheetRowNumber + 1;
    if (!isGroupEnd) continue;

    const group = progressRows.slice(groupStart, index);
    sheet.getRange(group[0].sheetRowNumber, columnIndexes[0] + 1, group.length, columnIndexes.length)
      .setValues(group.map((progressRow) => progressRow.values));
    groupStart = index;
  }
}

function buildPurchaseOrderInboundQuantityMap_(stockSheet) {
  const values = stockSheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['관리 ID', '입고일', '제품명']);
  if (!headerInfo) return {};
  const indexes = indexHeaders_(headerInfo.headers);
  return values.slice(headerInfo.rowIndex + 1).reduce((map, row) => {
    const purchaseOrderId = String(pickCell_(row, indexes, ['발주ID', '발주 ID']) || '').trim();
    if (!purchaseOrderId || isExistingStockInboundType_(pickCell_(row, indexes, ['입고 유형', '입고유형']))) return map;
    map[purchaseOrderId] = (map[purchaseOrderId] || 0)
      + displayQuantityToNumber_(pickCell_(row, indexes, ['입고 총 수량', '입고총수량']));
    return map;
  }, {});
}

function buildPurchaseOrderRow_(headers, order) {
  const row = new Array(headers.length).fill('');
  const indexes = indexHeaders_(headers);
  setRowValue_(row, indexes, ['발주ID'], order.purchaseOrderId);
  setRowValue_(row, indexes, ['제품ID'], order.productId);
  setRowValue_(row, indexes, ['업체명'], order.clientName);
  setRowValue_(row, indexes, ['제품명'], order.productName);
  setRowValue_(row, indexes, ['발주 차수'], order.orderRound);
  setRowValue_(row, indexes, ['발주 시작일'], order.startDate);
  setRowValue_(row, indexes, ['납기일', '발주 종료일'], order.deliveryType === 'daily' ? '' : order.endDate);
  setRowValue_(row, indexes, ['납기유형'], order.deliveryType || 'date');
  setRowValue_(row, indexes, ['일 최소 생산량'], order.deliveryType === 'daily' ? order.dailyMinimumQuantity : '');
  setRowValue_(row, indexes, ['총 발주량'], order.totalOrderQuantity);
  setRowValue_(row, indexes, ['누적 입고량'], order.accumulatedInboundQuantity);
  setRowValue_(row, indexes, ['미입고 수량'], order.remainingQuantity);
  setRowValue_(row, indexes, ['입고율'], order.inboundRate);
  setRowValue_(row, indexes, ['상태'], order.status);
  setRowValue_(row, indexes, ['비고'], order.note || '');
  setRowValue_(row, indexes, ['등록자'], order.registrant || 'Admin');
  setRowValue_(row, indexes, ['등록일시'], order.registeredAt);
  setRowValue_(row, indexes, ['수정일시'], order.updatedAt);
  return row;
}

function resolvePurchaseOrderStatus_(order, accumulatedInboundQuantity) {
  if ([order.status, order.storedStatus].includes('임의 완료')) return '임의 완료';
  const total = Number(order.totalOrderQuantity || 0);
  if (total > 0 && accumulatedInboundQuantity >= total) return '입고완료';
  const today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
  if (order.startDate && today < order.startDate) return '예정';
  if (order.endDate && today > order.endDate) return '기간 경과';
  return '진행 중';
}

function generatePurchaseOrderId_(orders, productId, now) {
  const datePart = Utilities.formatDate(now, 'Asia/Seoul', 'yyMMdd');
  const productPart = String(productId || 'PRODUCT').replace(/[^A-Za-z0-9-]/g, '').slice(0, 24) || 'PRODUCT';
  const prefix = `PO-${datePart}-${productPart}-`;
  const maxSequence = orders.reduce((max, order) => {
    const id = String(order.purchaseOrderId || '');
    if (!id.startsWith(prefix)) return max;
    const sequence = Number(id.slice(prefix.length));
    return Number.isInteger(sequence) ? Math.max(max, sequence) : max;
  }, 0);
  return `${prefix}${String(maxSequence + 1).padStart(3, '0')}`;
}

function getPurchaseOrderForInbound_(purchaseOrderId, productId, stockSheet) {
  const sheet = getSheet_(CONFIG.SHEETS.PURCHASE_ORDERS);
  const result = readPurchaseOrders_(sheet, stockSheet, false);
  const order = result.orders.find((item) => item.purchaseOrderId === purchaseOrderId);
  if (!order) {
    throw new Error('선택한 발주 건을 찾을 수 없습니다. 발주 목록을 새로고침해주세요.');
  }
  if (String(order.productId || '').trim() !== String(productId || '').trim()) {
    throw new Error('선택한 발주와 입고 제품이 일치하지 않습니다.');
  }
  if (order.status === '취소') {
    throw new Error('취소된 발주에는 입고를 등록할 수 없습니다.');
  }
  return order;
}

function refreshPurchaseOrderProgressIfAvailable_(stockSheet) {
  const sheet = getSpreadsheet_().getSheetByName(CONFIG.SHEETS.PURCHASE_ORDERS);
  if (!sheet) return;
  readPurchaseOrders_(sheet, stockSheet, true);
}

function appendBoxManagementRows_(sheet, boxRecords) {
  if (!boxRecords.length) {
    return 0;
  }

  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['박스ID', '관리ID', '제품명']);

  if (!headerInfo) {
    throw new Error(`${sheet.getName()} 시트의 헤더를 찾을 수 없습니다.`);
  }

  const startColumn = 2;
  const templateRowNumber = headerInfo.rowIndex + 2;
  const indexes = indexHeaders_(headerInfo.headers);
  const rows = boxRecords.map((record) => {
    const row = new Array(headerInfo.headers.length).fill('');

    setRowValue_(row, indexes, ['박스ID'], record.boxId);
    setRowValue_(row, indexes, ['관리ID', '관리 ID'], record.managementId);
    setRowValue_(row, indexes, ['박스순번', '박스 순번', '박스 번호'], record.sequence);
    setRowValue_(row, indexes, ['제품ID', '제품 ID'], record.productId);
    setRowValue_(row, indexes, ['제품명'], record.productName);
    setRowValue_(row, indexes, ['박스당 수량', '박스당수량'], record.boxQuantity);
    setRowValue_(row, indexes, ['현재 수량', '현재수량'], record.currentQuantity);
    setRowValue_(row, indexes, ['보관 위치', '보관위치', '보관 장소'], record.storage);
    setRowValue_(row, indexes, ['상태', '재고 상태'], record.status || '보관');
    setRowValue_(row, indexes, ['등록 일시', '등록일시'], record.registeredDate);
    setRowValue_(row, indexes, ['QR 생성 여부', 'QR 출력 여부'], '');
    setRowValue_(row, indexes, ['QR 생성 일시'], '');
    setRowValue_(row, indexes, ['QR 데이터'], '');
    setRowValue_(row, indexes, ['작업자'], '');
    setRowValue_(row, indexes, ['출고일'], '');
    setRowValue_(row, indexes, ['출고시간'], '');
    setRowValue_(row, indexes, ['출고자'], '');
    setRowValue_(row, indexes, ['검수일'], '');
    setRowValue_(row, indexes, ['검수시간'], '');
    setRowValue_(row, indexes, ['검수자'], '');
    setRowValue_(row, indexes, ['검수수량'], '');
    setRowValue_(row, indexes, ['불량률'], '');
    setRowValue_(row, indexes, ['비고'], '-');
    setRowValue_(row, indexes, ['재고 구분', '재고구분'], record.inventoryCategory || '');
    setRowValue_(row, indexes, ['재고 구분일시', '재고구분일시'], record.inventoryClassifiedAt || '');
    setRowValue_(row, indexes, ['재고 구분자', '재고구분자'], record.inventoryClassifier || '');

    return row.slice(startColumn - 1);
  });

  return appendStyledRangeRows_(sheet, startColumn, rows, templateRowNumber);
}

function syncInboundBoxManagementRows_(sheet, managementId, boxRecords, options) {
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['박스ID', '관리ID', '제품명']);

  if (!headerInfo) {
    throw new Error(`${sheet.getName()} 시트의 헤더를 찾을 수 없습니다.`);
  }

  const indexes = indexHeaders_(headerInfo.headers);
  const managementIdIndex = findHeaderIndex_(indexes, ['관리ID', '관리 ID']);

  if (managementIdIndex < 0) {
    throw new Error(`${sheet.getName()} 시트에서 관리 ID 컬럼을 찾을 수 없습니다.`);
  }

  const identityRows = [];
  const managementRows = [];
  const identityData = boxRecords.length
    ? {
      productId: boxRecords[0].productId,
      productName: boxRecords[0].productName
    }
    : {};

  for (let rowIndex = headerInfo.rowIndex + 1; rowIndex < values.length; rowIndex += 1) {
    const rowManagementId = String(values[rowIndex][managementIdIndex] || '').trim();

    if (rowManagementId !== managementId) {
      continue;
    }

    const rowInfo = {
      rowNumber: rowIndex + 1,
      rowValues: values[rowIndex],
      sequence: getBoxSequenceFromRow_(values[rowIndex], indexes)
    };

    managementRows.push(rowInfo);

    if (isMatchingInventoryRow_(values[rowIndex], indexes, ['관리ID', '관리 ID'], managementId, identityData)) {
      identityRows.push(rowInfo);
    }
  }

  const existingRows = identityRows.length ? identityRows : managementRows;
  if (options && options.preserveBoxQuantities) {
    const storageIndex = findHeaderIndex_(indexes, ['보관 위치', '보관위치', '보관 장소']);
    const targetStorage = boxRecords[0] && boxRecords[0].storage;
    let updatedRows = 0;
    if (storageIndex >= 0 && targetStorage) {
      existingRows.forEach((rowInfo) => {
        const row = rowInfo.rowValues;
        const status = normalizeHeaderValue_(pickCell_(row, indexes, ['상태', '재고 상태']));
        const quantity = displayQuantityToNumber_(pickCell_(row, indexes, ['현재 수량', '현재수량']));
        if (quantity <= 0 || /출고완료|폐기/.test(status) || row[storageIndex] === targetStorage) return;
        sheet.getRange(rowInfo.rowNumber, storageIndex + 1).setValue(targetStorage);
        updatedRows += 1;
      });
    }
    return { firstRowNumber: existingRows[0]?.rowNumber || 0, updatedRows, deletedRows: 0, retiredRows: 0, insertedRows: 0 };
  }
  const targetSequenceSet = new Set(boxRecords.map((record) => Number(record.sequence)));
  const rowsBySequence = new Map();
  const extraRows = [];

  existingRows.forEach((rowInfo) => {
    if (
      Number.isFinite(rowInfo.sequence)
      && targetSequenceSet.has(rowInfo.sequence)
      && !rowsBySequence.has(rowInfo.sequence)
    ) {
      rowsBySequence.set(rowInfo.sequence, rowInfo);
      return;
    }

    extraRows.push(rowInfo);
  });

  let updatedRows = 0;
  let retiredRows = 0;
  const recordsToAppend = [];

  boxRecords.forEach((record) => {
    const existingRow = rowsBySequence.get(Number(record.sequence));

    if (!existingRow) {
      recordsToAppend.push(record);
      return;
    }

    updatedRows += updateInboundBoxRowCells_(sheet, existingRow.rowNumber, existingRow.rowValues, indexes, record);
  });

  extraRows.forEach((rowInfo) => {
    retiredRows += retireInboundBoxRow_(sheet, rowInfo.rowNumber, rowInfo.rowValues, indexes);
  });

  const appendedStartRow = appendBoxManagementRows_(sheet, recordsToAppend);
  const firstExistingRow = existingRows.length
    ? Math.min.apply(null, existingRows.map((rowInfo) => rowInfo.rowNumber))
    : 0;

  return {
    firstRowNumber: firstExistingRow || appendedStartRow || 0,
    updatedRows,
    deletedRows: 0,
    retiredRows,
    insertedRows: recordsToAppend.length
  };
}

function getBoxSequenceFromRow_(row, indexes) {
  const sequence = displayQuantityToNumber_(pickCell_(row, indexes, ['박스순번', '박스 순번', '박스 번호']));

  return Number.isFinite(sequence) && sequence > 0 ? sequence : 0;
}

function isMutableInboundBoxRow_(row, indexes) {
  const status = normalizeHeaderValue_(pickCell_(row, indexes, ['상태', '재고 상태']));

  if (status && status !== '-' && status !== '보관') {
    return false;
  }

  const historyHeaders = [
    'QR 생성 여부',
    'QR 출력 여부',
    'QR 생성 일시',
    'QR 데이터',
    '작업자',
    '출고유형',
    '출고 유형',
    '출고일',
    '출고시간',
    '출고자',
    '출고 검수일',
    '출고검수일',
    '출고 검수시간',
    '출고검수시간',
    '출고 검수자',
    '출고검수자',
    '출고 검수 수량',
    '출고검수수량',
    '검수일',
    '검수시간',
    '검수자',
    '검수수량',
    '불량률',
    '불량 수량',
    '불량수량',
    '불량 사유',
    '불량사유',
    '불량 사진',
    '불량사진'
  ];

  return !historyHeaders.some((header) => {
    const value = normalizeHeaderValue_(pickCell_(row, indexes, [header]));
    return value && value !== '-';
  });
}

function hasBoxQrHistory_(row, indexes) {
  return [
    'QR 생성 여부',
    'QR 출력 여부',
    'QR 생성 일시',
    'QR 데이터'
  ].some((header) => {
    const value = normalizeHeaderValue_(pickCell_(row, indexes, [header]));
    return value && value !== '-';
  });
}

function hasBoxOperationalHistory_(row, indexes) {
  const status = normalizeHeaderValue_(pickCell_(row, indexes, ['상태', '재고 상태']));

  if (status && !['-', '보관', '폐기'].includes(status)) {
    return true;
  }

  return [
    '작업자',
    '출고유형',
    '출고 유형',
    '출고일',
    '출고시간',
    '출고자',
    '출고 검수일',
    '출고검수일',
    '출고 검수시간',
    '출고검수시간',
    '출고 검수자',
    '출고검수자',
    '출고 검수 수량',
    '출고검수수량',
    '검수일',
    '검수시간',
    '검수자',
    '검수수량',
    '불량률',
    '불량 수량',
    '불량수량',
    '불량 사유',
    '불량사유',
    '불량 사진',
    '불량사진'
  ].some((header) => {
    const value = normalizeHeaderValue_(pickCell_(row, indexes, [header]));
    return value && value !== '-';
  });
}

function retireInboundBoxRow_(sheet, rowNumber, row, indexes) {
  if (hasBoxOperationalHistory_(row, indexes)) {
    return 0;
  }

  const changes = [
    [['현재 수량', '현재수량'], formatEa_(0)],
    [['상태', '재고 상태'], '폐기'],
    [['비고'], '재고 수정으로 제외']
  ];
  const updatedRow = row.slice();
  let updated = 0;

  changes.forEach(([headers, value]) => {
    const index = findHeaderIndex_(indexes, headers);

    if (index < 0 || String(row[index] ?? '') === String(value ?? '')) {
      return;
    }

    updatedRow[index] = value;
    updated += 1;
  });

  if (updated) {
    sheet.getRange(rowNumber, 1, 1, updatedRow.length).setValues([updatedRow]);
  }
  return updated ? 1 : 0;
}

function normalizeHeaderValue_(value) {
  return String(value || '').trim();
}

function isInventoryEditRetiredBox_(status, note, currentQuantity) {
  const normalizedStatus = normalizeHeaderValue_(status);
  const normalizedNote = normalizeHeaderValue_(note);
  const quantity = displayQuantityToNumber_(currentQuantity);

  return quantity <= 0
    && normalizedStatus === '폐기'
    && normalizedNote.indexOf('재고 수정으로 제외') >= 0;
}

function updateInboundBoxRowCells_(sheet, rowNumber, row, indexes, record) {
  const hasQrHistory = hasBoxQrHistory_(row, indexes);
  const hasOperationalHistory = hasBoxOperationalHistory_(row, indexes);
  const wasRetiredByInventoryEdit = isInventoryEditRetiredBox_(
    pickCell_(row, indexes, ['상태', '재고 상태']),
    pickCell_(row, indexes, ['비고', '메모', '참고']),
    pickCell_(row, indexes, ['현재 수량', '현재수량'])
  );
  const changes = [
    [['관리ID', '관리 ID'], record.managementId],
    [['박스순번', '박스 순번', '박스 번호'], record.sequence],
    [['제품ID', '제품 ID'], record.productId],
    [['제품명'], record.productName],
    [['보관 위치', '보관위치', '보관 장소'], record.storage]
  ];

  if (!hasQrHistory) {
    changes.unshift([['박스ID'], record.boxId]);
  }

  if (!hasOperationalHistory) {
    changes.push(
      [['박스당 수량', '박스당수량'], record.boxQuantity],
      [['현재 수량', '현재수량'], record.currentQuantity],
      [['상태', '재고 상태'], record.status || '보관'],
      [['등록 일시', '등록일시'], record.registeredDate]
    );

    if (wasRetiredByInventoryEdit) {
      changes.push([['비고', '메모', '참고'], '-']);
    }
  }

  const updatedRow = row.slice();
  let updated = 0;

  changes.forEach(([headers, value]) => {
    const index = findHeaderIndex_(indexes, headers);

    if (index < 0) {
      return;
    }

    const normalizedValue = String(value ?? '');
    if (String(row[index] ?? '') === normalizedValue) {
      return;
    }

    updatedRow[index] = value;
    updated += 1;
  });

  if (updated) {
    sheet.getRange(rowNumber, 1, 1, updatedRow.length).setValues([updatedRow]);
  }
  return updated ? 1 : 0;
}

function buildBoxQrData_(record) {
  return JSON.stringify({
    t: 'SJ_BOX',
    b: record.boxId,
    m: record.managementId,
    p: record.productId,
    n: record.sequence
  });
}

function deleteRowsByHeaderValue_(sheet, headerNames, targetValue, requiredHeaders) {
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, requiredHeaders);

  if (!headerInfo) {
    throw new Error(`${sheet.getName()} 시트의 헤더를 찾을 수 없습니다.`);
  }

  const indexes = indexHeaders_(headerInfo.headers);
  const targetIndex = findHeaderIndex_(indexes, headerNames);

  if (targetIndex < 0) {
    throw new Error(`${sheet.getName()} 시트에서 관리 ID 컬럼을 찾을 수 없습니다.`);
  }

  const rowNumbers = [];

  for (let rowIndex = headerInfo.rowIndex + 1; rowIndex < values.length; rowIndex += 1) {
    const value = String(values[rowIndex][targetIndex] || '').trim();

    if (value === targetValue) {
      rowNumbers.push(rowIndex + 1);
    }
  }

  rowNumbers.reverse().forEach((rowNumber) => {
    sheet.deleteRow(rowNumber);
  });

  return rowNumbers.length;
}

function deleteRowsByHeaderValueAndIdentity_(sheet, headerNames, targetValue, identityData, requiredHeaders) {
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, requiredHeaders);

  if (!headerInfo) {
    throw new Error(`${sheet.getName()} 시트의 헤더를 찾을 수 없습니다.`);
  }

  const indexes = indexHeaders_(headerInfo.headers);
  const targetIndex = findHeaderIndex_(indexes, headerNames);

  if (targetIndex < 0) {
    throw new Error(`${sheet.getName()} 시트에서 관리 ID 컬럼을 찾을 수 없습니다.`);
  }

  const rowNumbers = [];

  for (let rowIndex = headerInfo.rowIndex + 1; rowIndex < values.length; rowIndex += 1) {
    const row = values[rowIndex];
    const value = String(row[targetIndex] || '').trim();

    if (value === targetValue && isMatchingInventoryRow_(row, indexes, headerNames, targetValue, identityData || {})) {
      rowNumbers.push(rowIndex + 1);
    }
  }

  rowNumbers.reverse().forEach((rowNumber) => {
    sheet.deleteRow(rowNumber);
  });

  return rowNumbers.length;
}

function findRowByHeaderValueAndIdentity_(sheet, headerNames, targetValue, identityData, requiredHeaders) {
  const dataRange = sheet.getDataRange();
  const values = dataRange.getDisplayValues();
  const richValues = dataRange.getRichTextValues();
  const headerInfo = findHeaderRow_(values, requiredHeaders);

  if (!headerInfo) {
    throw new Error(`${sheet.getName()} 시트의 헤더를 찾을 수 없습니다.`);
  }

  const indexes = indexHeaders_(headerInfo.headers);
  const targetIndex = findHeaderIndex_(indexes, headerNames);

  if (targetIndex < 0) {
    throw new Error(`${sheet.getName()} 시트에서 관리 ID 컬럼을 찾을 수 없습니다.`);
  }

  const matches = [];

  for (let rowIndex = headerInfo.rowIndex + 1; rowIndex < values.length; rowIndex += 1) {
    const row = values[rowIndex];
    const value = String(row[targetIndex] || '').trim();

    if (value !== targetValue) {
      continue;
    }

    matches.push({
      rowNumber: rowIndex + 1,
      rowValues: row,
      richRowValues: richValues[rowIndex] || [],
      headerRowIndex: headerInfo.rowIndex,
      headers: headerInfo.headers,
      indexes
    });
  }

  if (!matches.length) {
    return null;
  }

  const identityMatches = matches.filter((match) => (
    isMatchingInventoryRow_(match.rowValues, indexes, headerNames, targetValue, identityData || {})
  ));

  if (identityMatches.length) {
    return identityMatches[0];
  }

  return matches.length === 1 ? matches[0] : null;
}

function findRowByHeaderValue_(sheet, headerNames, targetValue, requiredHeaders) {
  const dataRange = sheet.getDataRange();
  const values = dataRange.getDisplayValues();
  const richValues = dataRange.getRichTextValues();
  const headerInfo = findHeaderRow_(values, requiredHeaders);

  if (!headerInfo) {
    throw new Error(`${sheet.getName()} 시트의 헤더를 찾을 수 없습니다.`);
  }

  const indexes = indexHeaders_(headerInfo.headers);
  const targetIndex = findHeaderIndex_(indexes, headerNames);

  if (targetIndex < 0) {
    throw new Error(`${sheet.getName()} 시트에서 관리 ID 컬럼을 찾을 수 없습니다.`);
  }

  for (let rowIndex = headerInfo.rowIndex + 1; rowIndex < values.length; rowIndex += 1) {
    const value = String(values[rowIndex][targetIndex] || '').trim();

    if (value === targetValue) {
      return {
        rowNumber: rowIndex + 1,
        rowValues: values[rowIndex],
        richRowValues: richValues[rowIndex] || [],
        headerRowIndex: headerInfo.rowIndex,
        headers: headerInfo.headers,
        indexes
      };
    }
  }

  return null;
}

function findStockRowForInboundUpdate_(sheet, managementId, data = {}) {
  const dataRange = sheet.getDataRange();
  const values = dataRange.getDisplayValues();
  const richValues = dataRange.getRichTextValues();
  const headerInfo = findHeaderRow_(values, ['관리 ID', '입고일', '제품명'])
    || findHeaderRow_(values, ['관리ID', '입고일', '제품명']);

  if (!headerInfo) {
    throw new Error(`${sheet.getName()} 시트의 헤더를 찾을 수 없습니다.`);
  }

  const indexes = indexHeaders_(headerInfo.headers);
  const managementIndex = findHeaderIndex_(indexes, ['관리 ID', '관리ID']);

  if (managementIndex < 0) {
    throw new Error(`${sheet.getName()} 시트에서 관리 ID 컬럼을 찾을 수 없습니다.`);
  }

  const candidates = [];

  for (let rowIndex = headerInfo.rowIndex + 1; rowIndex < values.length; rowIndex += 1) {
    const rowManagementId = String(values[rowIndex][managementIndex] || '').trim();

    if (rowManagementId !== managementId) {
      continue;
    }

    candidates.push({
      rowNumber: rowIndex + 1,
      rowValues: values[rowIndex],
      richRowValues: richValues[rowIndex] || [],
      headerRowIndex: headerInfo.rowIndex,
      headers: headerInfo.headers,
      indexes
    });
  }

  if (!candidates.length) {
    return null;
  }

  const identityMatches = candidates.filter((candidate) => (
    isMatchingInventoryRow_(candidate.rowValues, indexes, ['관리 ID', '관리ID'], managementId, data)
  ));

  if (identityMatches.length) {
    return identityMatches[0];
  }

  return candidates.length === 1 ? candidates[0] : null;
}

function fillBlankCells_(row, headers = []) {
  return row.map((value, index) => {
    if (!String(headers[index] || '').trim()) {
      return '';
    }
    return String(value || '').trim() ? value : '-';
  });
}

function getFirstFilledHeaderIndex_(headers = []) {
  const headerIndex = headers.findIndex((header) => String(header || '').trim());
  return headerIndex >= 0 ? headerIndex : 0;
}

function getHeaderWriteRange_(row, headers = []) {
  const firstHeaderIndex = getFirstFilledHeaderIndex_(headers);

  return {
    startColumn: firstHeaderIndex + 1,
    row: row.slice(firstHeaderIndex),
    headers: headers.slice(firstHeaderIndex)
  };
}

function clearLeadingBlankHeaderCells_(sheet, rowNumber, headers = []) {
  const firstHeaderIndex = getFirstFilledHeaderIndex_(headers);

  if (firstHeaderIndex > 0) {
    sheet.getRange(rowNumber, 1, 1, firstHeaderIndex).clearContent();
  }
}

function buildBoxQuantityMap_(value) {
  if (!value) {
    return {};
  }

  if (Array.isArray(value)) {
    return value.reduce((map, item) => {
      const number = Number(item?.number ?? item?.boxNumber ?? item?.sequence);
      const quantity = displayQuantityToNumber_(item?.quantity ?? item?.currentQuantity ?? item?.value);

      if (Number.isFinite(number) && number > 0 && Number.isFinite(quantity) && quantity >= 0) {
        map[number] = quantity;
      }
      return map;
    }, {});
  }

  if (typeof value === 'object') {
    return Object.keys(value).reduce((map, key) => {
      const number = Number(key);
      const quantity = displayQuantityToNumber_(value[key]);

      if (Number.isFinite(number) && number > 0 && Number.isFinite(quantity) && quantity >= 0) {
        map[number] = quantity;
      }
      return map;
    }, {});
  }

  return {};
}

function parseBody(e) {
  if (!e || !e.postData || !e.postData.contents) {
    return {};
  }
  return JSON.parse(e.postData.contents);
}

function jsonResponse(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function getSpreadsheet_() {
  return SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
}

function getSheet_(sheetName) {
  const sheet = getSpreadsheet_().getSheetByName(sheetName);
  if (!sheet) {
    throw new Error(`${sheetName} 시트를 찾을 수 없습니다. setupSheets를 먼저 실행하세요.`);
  }
  return sheet;
}

function getSheetByNameOrId_(sheetName, sheetId, displayName) {
  const ss = getSpreadsheet_();
  const byName = ss.getSheetByName(sheetName);

  if (byName) {
    return byName;
  }

  const byId = ss.getSheets().find((sheet) => sheet.getSheetId() === sheetId);

  if (byId) {
    return byId;
  }

  throw new Error(`${displayName || sheetName} 시트를 찾을 수 없습니다. 시트 탭 이름 또는 gid를 확인해주세요.`);
}

function getProductSheet_() {
  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(CONFIG.SHEETS.PRODUCTS) || ss.getSheetByName('제품 DB');
  if (!sheet) {
    throw new Error('제품DB 시트를 찾을 수 없습니다.');
  }
  return sheet;
}

function inboundUploadCacheKey_(kind, payload, file) {
  const id = String(file && file.uploadId || '');
  if (!/^[A-Za-z0-9-]{8,100}$/.test(id)) return '';
  try {
    const context = [CONFIG.ENV, kind, payload.managementId || '', payload.inboundDate || '', payload.clientName || '', payload.productName || '', id, file.mimeType, file.name, file.data];
    if (kind === 'product' || kind === 'shipping') context.push(payload.productId || '', payload.shippingDate || payload.inspectionDate || '');
    return 'inbound-file:v1:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(context)));
  } catch (_) { return ''; }
}

function readInboundUploadCache_(key) {
  if (!key) return null;
  try { return JSON.parse(CacheService.getScriptCache().get(key) || 'null'); } catch (_) { return null; }
}

function rememberInboundUpload_(key, result) {
  if (!key) return;
  try { CacheService.getScriptCache().put(key, JSON.stringify(result), 21600); } catch (_) {}
}

function driveFolderFastCacheKey_(rootFolderId, folderNames) {
  const names = folderNames.map(sanitizeDriveName_);
  return 'drive-folder-fast:v1:' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify([String(rootFolderId || ''), names]))
  );
}

function readCachedDriveFolderFast_(rootFolderId, folderNames) {
  try {
    const raw = CacheService.getScriptCache().get(driveFolderFastCacheKey_(rootFolderId, folderNames));
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && parsed.id && parsed.url) return parsed;
  } catch (_) {}
  return null;
}

function writeCachedDriveFolderFast_(rootFolderId, folderNames, info) {
  if (!info || !info.id || !info.url) return;
  try {
    CacheService.getScriptCache().put(driveFolderFastCacheKey_(rootFolderId, folderNames), JSON.stringify(info), 21600);
  } catch (_) {}
}

function clearCachedDriveFolderFast_(rootFolderId, folderNames) {
  try {
    CacheService.getScriptCache().remove(driveFolderFastCacheKey_(rootFolderId, folderNames));
  } catch (_) {}
}

function isDriveMultipartUploadAvailable_() {
  if (typeof UrlFetchApp === 'undefined' || typeof ScriptApp === 'undefined') return false;
  try {
    return CacheService.getScriptCache().get('inbound-drive-multipart-disabled:' + CONFIG.ENV) !== '1';
  } catch (_) {
    return true;
  }
}

function resolveInboundDriveTargetFolder_(rootFolderId, folderNames) {
  const canFastPath = isDriveMultipartUploadAvailable_();
  if (canFastPath) {
    const cached = readCachedDriveFolderFast_(rootFolderId, folderNames);
    if (cached) {
      return {
        folderId: cached.id,
        folderUrl: cached.url,
        folder: null,
        fromFastCache: true,
        refresh: () => {
          clearCachedDriveFolderFast_(rootFolderId, folderNames);
          const rootFolder = DriveApp.getFolderById(rootFolderId);
          const folder = getOrCreateDriveFolderPath_(rootFolder, folderNames);
          const info = { id: folder.getId(), url: folder.getUrl() };
          writeCachedDriveFolderFast_(rootFolderId, folderNames, info);
          return { folderId: info.id, folderUrl: info.url, folder };
        }
      };
    }
  }
  const rootFolder = DriveApp.getFolderById(rootFolderId);
  const folder = getOrCreateDriveFolderPath_(rootFolder, folderNames);
  const folderId = folder.getId();
  const folderUrl = folder.getUrl();
  writeCachedDriveFolderFast_(rootFolderId, folderNames, { id: folderId, url: folderUrl });
  return { folderId, folderUrl, folder, fromFastCache: false, refresh: null };
}

function makeInboundDriveUploadRequest_(job, token) {
  if (!/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(job.mimeType)) throw new Error('첨부파일 형식을 확인해주세요.');
  const boundary = 'sj_' + Utilities.getUuid().replace(/-/g, '');
  const parentId = job.folderId || job.folder.getId();
  const metadata = { name: job.name, parents: [parentId], description: job.description };
  const head = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'
    + JSON.stringify(metadata) + '\r\n--' + boundary + '\r\nContent-Type: ' + job.mimeType + '\r\n\r\n';
  const bytes = Utilities.newBlob(head).getBytes().concat(job.bytes, Utilities.newBlob('\r\n--' + boundary + '--\r\n').getBytes());
  return {
    url: 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink,resourceKey',
    method: 'post', contentType: 'multipart/related; boundary=' + boundary,
    headers: { Authorization: 'Bearer ' + token }, payload: bytes, muteHttpExceptions: true
  };
}

function createInboundDriveFiles_(jobs) {
  if (!jobs.length) return [];
  const results = new Array(jobs.length);
  const disabledKey = 'inbound-drive-multipart-disabled:' + CONFIG.ENV;
  let disabled = false;
  try { disabled = CacheService.getScriptCache().get(disabledKey) === '1'; } catch (_) {}
  const ensureFolder = (job) => {
    if (job.folder) return job.folder;
    if (typeof job.resolveFolder === 'function') {
      const refreshed = job.resolveFolder();
      job.folder = refreshed.folder;
      job.folderId = refreshed.folderId;
      if (refreshed.folderUrl) job.folderUrl = refreshed.folderUrl;
      return job.folder;
    }
    return DriveApp.getFolderById(job.folderId);
  };
  const native = (job, index) => {
    const folder = ensureFolder(job);
    const file = folder.createFile(Utilities.newBlob(job.bytes, job.mimeType, job.name));
    file.setDescription(job.description);
    const result = { fileUrl: file.getUrl(), folderUrl: job.folderUrl || folder.getUrl?.() || '', ...(job.imageLink ? {fileId:file.getId(),resourceKey:file.getResourceKey?.() || ""} : {}) };
    results[index] = result;
    if (job.saved) job.saved(result);
  };
  const canUpload = typeof UrlFetchApp !== 'undefined' && typeof ScriptApp !== 'undefined';
  let next = 0;
  while (next < jobs.length) {
    if (!canUpload || disabled || jobs[next].bytes.length > 5 * 1024 * 1024) { native(jobs[next], next++); continue; }
    const indexes = []; let size = 0;
    while (next < jobs.length && indexes.length < 8 && jobs[next].bytes.length <= 5 * 1024 * 1024
      && (!indexes.length || size + jobs[next].bytes.length <= 4 * 1024 * 1024)) {
      indexes.push(next); size += jobs[next].bytes.length; next += 1;
    }
    const token = ScriptApp.getOAuthToken();
    const requests = indexes.map(index => makeInboundDriveUploadRequest_(jobs[index], token));
    // File and metadata are written in one request. Never retry an uncertain write here.
    const responses = UrlFetchApp.fetchAll(requests);
    let failure = null;
    responses.forEach((response, offset) => {
      const index = indexes[offset], job = jobs[index], status = response.getResponseCode();
      let data = {}; try { data = JSON.parse(response.getContentText() || '{}'); } catch (_) {}
      try {
        if (status >= 200 && status < 300 && data.id) {
          const result = { fileId: data.id, resourceKey: data.resourceKey || '', folderUrl: job.folderUrl || '', fileUrl: data.webViewLink || 'https://drive.google.com/file/d/' + encodeURIComponent(data.id) + '/view' };
          results[index] = result;
          if (job.saved) job.saved(result);
        } else if (status === 404 && job.fromFastCache && typeof job.resolveFolder === 'function') {
          // Cached folder was deleted/moved externally; re-resolve and upload once.
          const refreshed = job.resolveFolder();
          job.folder = refreshed.folder;
          job.folderId = refreshed.folderId;
          job.folderUrl = refreshed.folderUrl || job.folderUrl;
          job.fromFastCache = false;
          const retryResponse = UrlFetchApp.fetchAll([makeInboundDriveUploadRequest_(job, token)])[0];
          const retryStatus = retryResponse.getResponseCode();
          let retryData = {}; try { retryData = JSON.parse(retryResponse.getContentText() || '{}'); } catch (_) {}
          if (retryStatus >= 200 && retryStatus < 300 && retryData.id) {
            const result = { fileId: retryData.id, resourceKey: retryData.resourceKey || '', folderUrl: job.folderUrl || '', fileUrl: retryData.webViewLink || 'https://drive.google.com/file/d/' + encodeURIComponent(retryData.id) + '/view' };
            results[index] = result;
            if (job.saved) job.saved(result);
          } else {
            throw new Error('Drive에 첨부파일을 저장하지 못했습니다. 잠시 후 다시 확인해주세요.');
          }
        } else if (status === 403 && ((data.error?.errors || []).some(error => ['accessNotConfigured', 'serviceDisabled'].includes(error.reason))
          || (data.error?.details || []).some(detail => detail.reason === 'SERVICE_DISABLED'))) {
          disabled = true;
          try { CacheService.getScriptCache().put(disabledKey, '1', 21600); } catch (_) {}
          native(job, index);
        } else {
          throw new Error('Drive에 첨부파일을 저장하지 못했습니다. 잠시 후 다시 확인해주세요.');
        }
      } catch (error) { if (!failure) failure = error; }
    });
    if (failure) throw failure;
  }
  return results;
}

function uploadInboundInvoice_(payload, context) {
  const file = payload.invoiceFile;

  if (!file || !String(file.data || '').trim()) {
    return '';
  }

  const uploadKey = inboundUploadCacheKey_('invoice', payload, file);
  const existing = readInboundUploadCache_(uploadKey);
  if (existing && existing.fileUrl) return existing.fileUrl;
  const productName = dash_(payload.productName);
  const clientName = dash_(payload.clientName);
  const dateFolderName = sanitizeDriveName_(dash_(payload.inboundDate || context.registeredDate));
  const extension = getFileExtension_(file.name, file.mimeType);
  const fileName = `${sanitizeDriveName_(productName)}${extension}`;
  const bytes = context.invoiceBytes || Utilities.base64Decode(String(file.data).trim());
  const mimeType = String(file.mimeType || 'application/octet-stream').trim();
  const target = resolveInboundDriveTargetFolder_(CONFIG.DRIVE_ROOT_FOLDER_ID, [
    '거래명세서',
    '입고',
    dateFolderName,
    sanitizeDriveName_(clientName)
  ]);
  const result = createInboundDriveFiles_([{
    bytes, mimeType, name: fileName,
    folder: target.folder, folderId: target.folderId, folderUrl: target.folderUrl,
    fromFastCache: target.fromFastCache, resolveFolder: target.refresh,
    description: `관리ID: ${context.managementId}`,
    saved: value => rememberInboundUpload_(uploadKey, value)
  }])[0];
  return result.fileUrl;
}

function uploadInboundInvoice(payload) {
  const started = Date.now();
  const file = payload && payload.invoiceFile;
  const encodedData = String(file && file.data || '').trim();
  const mimeType = String(file && file.mimeType || '').trim().toLowerCase();

  if (!encodedData) {
    throw new Error('업로드할 거래명세서가 없습니다.');
  }
  if (!/^image\//.test(mimeType)) {
    throw new Error('거래명세서는 이미지 파일만 등록할 수 있습니다.');
  }

  const bytes = Utilities.base64Decode(encodedData);
  if (bytes.length > 10 * 1024 * 1024) {
    throw new Error('거래명세서는 10MB 이하로 등록해주세요.');
  }

  const validatedAt = Date.now();
  const invoiceFileUrl = uploadInboundInvoice_(payload, {
    invoiceBytes: bytes,
    managementId: String(payload.managementId || '').trim() || '-',
    registeredDate: Utilities.formatDate(
      new Date(),
      Session.getScriptTimeZone() || 'Asia/Seoul',
      'yyyy. M. d'
    )
  });
  if (!invoiceFileUrl) {
    throw new Error('거래명세서 링크를 생성하지 못했습니다.');
  }

  const timingMs = { validation: validatedAt - started, drive: Date.now() - validatedAt, total: Date.now() - started };
  console.info(JSON.stringify({ event: 'inbound_attachment_upload', kind: 'invoice', fileCount: 1, bytes: bytes.length, timingMs }));
  return { invoiceFileUrl, timingMs };
}

function uploadInboundDefectPhotos(payload) {
  const started = Date.now();
  const files = payload && Array.isArray(payload.defectFiles) ? payload.defectFiles : [];
  if (!files.length) throw new Error('업로드할 불량사진이 없습니다.');
  // Validate the whole request before writing any files.
  const preparedBytes = files.map((file) => {
    const data = String(file && file.data || '').trim();
    const mimeType = String(file && file.mimeType || '').trim().toLowerCase();
    if (!data) throw new Error('불량사진 데이터를 읽지 못했습니다.');
    if (!/^image\//.test(mimeType)) throw new Error('불량사진은 이미지 파일만 등록할 수 있습니다.');
    const bytes = Utilities.base64Decode(data);
    if (bytes.length > 10 * 1024 * 1024) {
      throw new Error('불량사진은 개별 10MB 이하로 등록해주세요.');
    }
    return bytes;
  });
  const validatedAt = Date.now();
  const defectPhotoUrls = uploadInboundDefectPhotos_(payload, {
    preparedBytes,
    managementId: String(payload.managementId || '').trim() || '-',
    registeredDate: Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd')
  });
  if (!defectPhotoUrls) throw new Error('불량사진 링크를 생성하지 못했습니다.');
  const timingMs = { validation: validatedAt - started, drive: Date.now() - validatedAt, total: Date.now() - started };
  console.info(JSON.stringify({ event: 'inbound_attachment_upload', kind: 'defect', fileCount: files.length, bytes: preparedBytes.reduce((sum, bytes) => sum + bytes.length, 0), timingMs }));
  return { defectPhotoUrls, uploadedCount: files.length, timingMs };
}

function uploadInboundDefectPhotos_(payload, context) {
  const files = Array.isArray(payload.defectFiles) ? payload.defectFiles : [];
  if (!files.length) return '';
  const entries = files.map(file => {
    const key = inboundUploadCacheKey_('defect', payload, file);
    return { file, key, cached: readInboundUploadCache_(key) };
  });
  let target = null;
  if (entries.some(entry => !entry.cached?.folderUrl)) {
    const dateFolderName = sanitizeDriveName_(dash_(payload.inboundDate || context.registeredDate));
    target = resolveInboundDriveTargetFolder_(CONFIG.DEFECT_PHOTO_ROOT_FOLDER_ID, [
      '입고',
      dateFolderName,
      sanitizeDriveName_(dash_(payload.clientName))
    ]);
  }
  const baseFileName = sanitizeDriveName_(dash_(payload.productName));
  const jobs = entries.flatMap((entry, index) => {
    if (entry.cached?.folderUrl) return [];
    const file = entry.file;
    if (!file || !String(file.data || '').trim()) return [];
    const extension = getFileExtension_(file.name, file.mimeType);
    const defaultFolderUrl = target.folderUrl;
    return [{
      bytes: context.preparedBytes?.[index] || Utilities.base64Decode(String(file.data).trim()),
      mimeType: String(file.mimeType || 'application/octet-stream').trim(), name: `${baseFileName}_${index + 1}${extension}`,
      folder: target.folder, folderId: target.folderId, folderUrl: defaultFolderUrl,
      fromFastCache: target.fromFastCache, resolveFolder: target.refresh,
      description: `관리ID: ${context.managementId}, 불량사진 ${index + 1}`,
      saved: value => {
        const finalFolderUrl = value.folderUrl || defaultFolderUrl;
        entry.cached = { folderUrl: finalFolderUrl };
        rememberInboundUpload_(entry.key, { folderUrl: finalFolderUrl, fileUrl: value.fileUrl });
      }
    }];
  });
  createInboundDriveFiles_(jobs);
  return [...new Set(entries.map(entry => entry.cached?.folderUrl).filter(Boolean))].join(' ');
}

function preparePhotoUploadEntries_(files, payload, kind, label) {
  return files.map(file => {
    const data = String(file?.data || '').trim();
    const mimeType = String(file?.mimeType || '').trim().toLowerCase();
    if (!data) throw new Error(label + ' 데이터를 읽지 못했습니다.');
    if (!/^image\//.test(mimeType)) throw new Error(label + '는 이미지 파일만 등록할 수 있습니다.');
    const bytes = Utilities.base64Decode(data);
    if (!bytes.length || bytes.length > 10 * 1024 * 1024) throw new Error(label + '는 개별 10MB 이하로 등록해주세요.');
    const key = inboundUploadCacheKey_(kind, payload, file);
    return {file, bytes, mimeType, key, cached: readInboundUploadCache_(key)};
  });
}

function uploadShippingDefectPhotos(payload) {
  const started = Date.now();
  const files = Array.isArray(payload.defectFiles) ? payload.defectFiles : [];
  if (!files.length) return {folderUrl:'',uploadedCount:0,fileUrls:[]};
  const dateFolderName = sanitizeDriveName_(dash_(payload.shippingDate || payload.inspectionDate || Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Seoul', 'yyyy-MM-dd')));
  const context = {...payload,shippingDate:dateFolderName};
  const entries = preparePhotoUploadEntries_(files, context, 'shipping', '출고 불량사진');
  const validatedAt = Date.now();
  let targetFolder;
  if (entries.some(entry => !entry.cached?.fileUrl)) {
    const rootFolder = DriveApp.getFolderById(CONFIG.DRIVE_ROOT_FOLDER_ID);
    targetFolder = getOrCreateDriveFolderPath_(rootFolder, [
      '불량사진','출고',dateFolderName,sanitizeDriveName_(dash_(payload.clientName)),sanitizeDriveName_(dash_(payload.productName))
    ]);
  }
  const baseFileName = sanitizeDriveName_(dash_(payload.productName));
  const jobs = entries.flatMap((entry,index) => entry.cached?.fileUrl ? [] : [{
    bytes:entry.bytes,mimeType:entry.mimeType,name:`${baseFileName}_${index + 1}${getFileExtension_(entry.file.name,entry.mimeType)}`,
    folder:targetFolder,description:`관리ID: ${dash_(payload.managementId)}, 출고 불량사진 ${index + 1}`,
    saved:value => {entry.cached={...value,folderUrl:targetFolder.getUrl()};rememberInboundUpload_(entry.key,entry.cached);}
  }]);
  createInboundDriveFiles_(jobs);
  const timingMs={validation:validatedAt-started,drive:Date.now()-validatedAt,total:Date.now()-started};
  console.info(JSON.stringify({event:'photo_upload',kind:'shipping',fileCount:files.length,bytes:entries.reduce((n,e)=>n+e.bytes.length,0),timingMs}));
  return {folderUrl:[...new Set(entries.map(e=>e.cached.folderUrl))].join(' '),uploadedCount:entries.length,fileUrls:entries.map(e=>e.cached.fileUrl),timingMs};
}

function uploadProductImage(payload) {
  const started = Date.now();
  const files = Array.isArray(payload?.imageFiles) ? payload.imageFiles : [payload?.imageFile].filter(Boolean);
  if (!files.length) throw new Error('업로드할 제품 이미지가 없습니다.');
  const entries = preparePhotoUploadEntries_(files, payload, 'product', '제품 이미지');
  const validatedAt = Date.now();
  const productId = String(payload.productId || '').trim();
  const productName = dash_(payload.productName),clientName = dash_(payload.clientName);
  let targetFolder;
  if (entries.some(entry => !entry.cached?.imageUrl)) {
    const rootFolder=DriveApp.getFolderById(CONFIG.DRIVE_ROOT_FOLDER_ID);
    targetFolder=getOrCreateDriveFolderPath_(rootFolder,['제품이미지',sanitizeDriveName_(clientName),sanitizeDriveName_(productId || productName)]);
  }
  const timestamp=Utilities.formatDate(new Date(),Session.getScriptTimeZone() || 'Asia/Seoul','yyyyMMdd_HHmmss');
  const baseFileName=sanitizeDriveName_(`${productId || productName}_${timestamp}`);
  createInboundDriveFiles_(entries.flatMap((entry,index) => entry.cached?.imageUrl ? [] : [{
    bytes:entry.bytes,mimeType:entry.mimeType,name:`${baseFileName}${files.length > 1 ? '_' + (index + 1) : ''}${getFileExtension_(entry.file.name,entry.mimeType)}`,
    folder:targetFolder,imageLink:true,description:`제품 이미지 · ${clientName} · ${productName}${productId ? ' · ' + productId : ''}`,
    saved:value => {
      const createdFile=DriveApp.getFileById(value.fileId);
      try {createdFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK,DriveApp.Permission.VIEW);}
      catch(error){createdFile.setTrashed(true);throw new Error('모바일에서 이미지를 볼 수 있도록 Google Drive 링크 공유 권한을 설정하지 못했습니다.');}
      const resourceKey=value.resourceKey || (typeof createdFile.getResourceKey === 'function' ? String(createdFile.getResourceKey() || '').trim() : '');
      const query=resourceKey ? '&resourcekey=' + encodeURIComponent(resourceKey) : '';
      entry.cached={fileId:value.fileId,imageUrl:`https://drive.google.com/thumbnail?id=${encodeURIComponent(value.fileId)}&sz=w1200${query}`,driveUrl:value.fileUrl,folderUrl:targetFolder.getUrl()};
      rememberInboundUpload_(entry.key,entry.cached);
    }
  }]));
  const timingMs={validation:validatedAt-started,drive:Date.now()-validatedAt,total:Date.now()-started};
  console.info(JSON.stringify({event:'photo_upload',kind:'product',fileCount:files.length,bytes:entries.reduce((n,e)=>n+e.bytes.length,0),timingMs}));
  const images=entries.map(entry=>entry.cached);
  return {...images[0],...(Array.isArray(payload.imageFiles)?{imageUrls:images.map(image=>image.imageUrl)}:{}),timingMs};
}

function saveShippingInspection(payload) {
  const managementId = String(payload.managementId || '').trim();

  if (!managementId) {
    throw new Error('관리 ID가 없습니다.');
  }

  const defectReasons = normalizeDefectReasons_(payload.defectReasons);

  if (!defectReasons.length) {
    throw new Error('불량내역을 하나 이상 선택해주세요.');
  }

  const timezone = Session.getScriptTimeZone() || 'Asia/Seoul';
  const now = new Date();
  const inspectionDate = dash_(payload.inspectionDate || Utilities.formatDate(now, timezone, 'yyyy-MM-dd'));
  const inspectionTime = dash_(payload.inspectionTime || Utilities.formatDate(now, timezone, 'HH:mm'));
  const inspector = dash_(payload.inspector || payload.inspectionUser || payload.userName || 'Admin');
  const hasGoodReason = defectReasons.includes('양호');
  const anomalyStatus = hasGoodReason ? '정상' : '이상';
  const holdRequested = payload.holdRequested === true || String(payload.holdRequested || '').toLowerCase() === 'true';
  const discardRequested = payload.discardRequested === true || String(payload.discardRequested || '').toLowerCase() === 'true';

  if (holdRequested && discardRequested) {
    throw new Error('출고 보류와 박스 폐기는 동시에 선택할 수 없습니다.');
  }

  const stockStatus = discardRequested ? '폐기' : holdRequested ? '보류' : '출고대기(검수완료)';
  const inspectionQuantity = toNumber_(payload.inspectionQuantity);
  const defectQuantity = toNumber_(payload.defectQuantity);

  if (inspectionQuantity < 0) {
    throw new Error('검수 수량은 0 이상의 숫자로 입력해주세요.');
  }

  if (defectQuantity < 0) {
    throw new Error('불량 갯수는 0 이상의 숫자로 입력해주세요.');
  }

  const defectRateNumber = inspectionQuantity > 0 ? (defectQuantity / inspectionQuantity) * 100 : 0;
  const defectRate = `${formatPercentNumber_(defectRateNumber)}%`;
  const defectReason = defectReasons.join(', ');
  const defectPhotoFolderUrl = String(payload.defectPhotoFolderUrl || '').trim();
  const memo = String(payload.memo || payload.note || '').trim();

  const boxSheet = getSheetByNameOrId_(CONFIG.SHEETS.BOX_DB, CONFIG.SHEET_IDS.BOX_DB, '박스관리 DB');
  const stockSheet = getSheetByNameOrId_(CONFIG.SHEETS.STOCK_DB, CONFIG.SHEET_IDS.STOCK_DB, '재고 DB');
  ensureBoxDbShippingInspectionHeaders_(boxSheet);
  const clearShippingWaiting = payload.clearShippingWaiting === true
    || String(payload.clearShippingWaiting || '').toLowerCase() === 'true';
  const boxUpdateResult = updateShippingInspectionBoxRows_(boxSheet, managementId, {
    productId: payload.productId || payload['제품ID'] || payload['제품 ID'],
    productName: payload.productName || payload['제품명'],
    clientName: payload.clientName || payload['업체명'] || payload['거래처명'],
    batch: payload.batch || payload['차수'],
    finalProcess: payload.finalProcess || payload['최종공정'] || payload['최종 공정'],
    storage: payload.storage || payload.storageLocation || payload['보관위치'] || payload['보관 위치'],
    inspectionDate,
    inspectionTime,
    inspector,
    inspectionQuantity: formatEa_(inspectionQuantity),
    defectQuantity: formatEa_(defectQuantity),
    defectRate,
    defectReason,
    defectPhotoFolderUrl,
    defectPhotoCount: toNumber_(payload.defectPhotoCount),
    status: stockStatus,
    preserveHolds: Array.isArray(payload.inspectionSnapshot),
    reinspectHeld: payload.reinspectHeld === true,
    clearShippingWaiting,
    selectedBoxes: Array.isArray(payload.selectedBoxes) ? payload.selectedBoxes : [],
    boxQuantities: payload.boxQuantities || payload.selectedBoxQuantities || {},
    note: memo || '-'
  });
  const resolvedStockStatus = boxUpdateResult.remainingShippedRows > 0
    ? boxUpdateResult.remainingActiveRows > 0 ? '일부 출고' : '출고완료'
    : clearShippingWaiting
      ? '보관'
      : discardRequested
        ? boxUpdateResult.remainingActiveRows > 0
          ? boxUpdateResult.remainingStatusCounts['출고대기'] || boxUpdateResult.remainingStatusCounts['출고대기(검수완료)'] || boxUpdateResult.remainingStatusCounts['검수완료']
            ? '출고대기'
            : boxUpdateResult.remainingStatusCounts['보류']
              ? '보류'
              : '보관'
          : '폐기'
        : stockStatus;
  const updatedStockRows = updateStockStatusRows_(stockSheet, managementId, resolvedStockStatus, payload);

  return {
    managementId,
    inspectionStatus: '검수 완료',
    anomalyStatus,
    stockStatus: resolvedStockStatus,
    updatedBoxRows: boxUpdateResult.updatedRows,
    updatedStockRows,
    defectPhotoFolderUrl,
    defectPhotoCount: toNumber_(payload.defectPhotoCount),
    defectQuantity,
    defectRate: defectRateNumber,
    defectReason,
    inspectionQuantity,
    inspectionDate,
    inspectionTime
  };
}

function normalizeDefectReasons_(value) {
  if (Array.isArray(value)) {
    return value.map((reason) => String(reason || '').trim()).filter(Boolean);
  }

  return String(value || '')
    .split(',')
    .map((reason) => reason.trim())
    .filter(Boolean);
}

function normalizeStockStatusText_(value) {
  const normalized = String(value || '').trim();

  if (!normalized || normalized === '-') {
    return '보관';
  }

  const compact = normalized.replace(/\s+/g, '');
  const aliases = {
    '검수완료': '출고대기',
    '출고대기': '출고대기',
    '출고대기(검수완료)': '출고대기',
    '출고완료': '출고완료',
    '출고완료(재고조정)': '출고완료',
    '일부출고': '일부 출고',
    '부분출고': '일부 출고',
    '부분 출고': '일부 출고',
    '출고보류': '보류'
  };

  return aliases[compact] || normalized;
}

function normalizeClientName_(value) {
  const normalized = String(value || '').trim();
  const aliases = {
    '필림텍': '필립텍'
  };

  return aliases[normalized] || normalized;
}

function normalizeInventoryIdentityPart_(value) {
  return String(value || '')
    .replace(/\s+/g, '')
    .trim()
    .toLowerCase();
}

function getInventoryIdentityKey_(managementId, productId, productName, storage) {
  const id = String(managementId || '').trim();
  const productIdKey = normalizeInventoryIdentityPart_(productId);
  const productNameKey = normalizeInventoryIdentityPart_(productName);
  const storageKey = normalizeInventoryIdentityPart_(storage);

  if (productIdKey) {
    return `${id}|pid:${productIdKey}|storage:${storageKey}`;
  }

  return `${id}|pname:${productNameKey}|storage:${storageKey}`;
}

function getRowInventoryIdentityKey_(row, indexes, managementIdNames) {
  return getInventoryIdentityKey_(
    pickCell_(row, indexes, managementIdNames),
    pickCell_(row, indexes, ['제품ID', '제품 ID']),
    pickCell_(row, indexes, ['제품명']),
    pickCell_(row, indexes, ['보관위치', '보관 위치', '보관 장소'])
  );
}

function isMatchingInventoryRow_(row, indexes, managementIdNames, managementId, data) {
  if (String(pickCell_(row, indexes, managementIdNames) || '').trim() !== managementId) {
    return false;
  }

  const productId = normalizeInventoryIdentityPart_(data.productId || data['제품ID'] || data['제품 ID']);
  const productName = normalizeInventoryIdentityPart_(data.productName || data['제품명']);
  const storage = normalizeInventoryIdentityPart_(data.storage || data.storageLocation || data['보관위치'] || data['보관 위치'] || data['보관 장소']);
  const clientName = normalizeInventoryIdentityPart_(data.clientName || data['업체명'] || data['거래처명']);
  const batch = normalizeInventoryIdentityPart_(data.batch || data['차수']);
  const finalProcess = normalizeInventoryIdentityPart_(data.finalProcess || data['최종공정'] || data['최종 공정']);

  if (!productId && !productName && !storage && !clientName && !batch && !finalProcess) {
    return true;
  }

  const rowProductId = normalizeInventoryIdentityPart_(pickCell_(row, indexes, ['제품ID', '제품 ID']));
  const rowProductName = normalizeInventoryIdentityPart_(pickCell_(row, indexes, ['제품명']));
  const rowStorage = normalizeInventoryIdentityPart_(pickCell_(row, indexes, ['보관위치', '보관 위치', '보관 장소']));
  const rowClientName = normalizeInventoryIdentityPart_(pickCell_(row, indexes, ['업체명', '거래처명']));
  const rowBatch = normalizeInventoryIdentityPart_(pickCell_(row, indexes, ['차수']));
  const rowFinalProcess = normalizeInventoryIdentityPart_(pickCell_(row, indexes, ['최종공정', '최종 공정']));

  if (data.ignoreStorage !== true && storage && rowStorage && rowStorage !== storage) {
    return false;
  }

  if (clientName && rowClientName && rowClientName !== clientName) {
    return false;
  }

  if (batch && rowBatch && rowBatch !== batch) {
    return false;
  }

  if (finalProcess && rowFinalProcess && rowFinalProcess !== finalProcess) {
    return false;
  }

  if (productId && rowProductId) {
    return rowProductId === productId;
  }

  if (productName && rowProductName) {
    return rowProductName === productName;
  }

  return false;
}

function updateShippingInspectionBoxRows_(sheet, managementId, data) {
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['관리ID', '제품명']) || findHeaderRow_(values, ['관리 ID', '제품명']);

  if (!headerInfo) {
    throw new Error(`${sheet.getName()} 시트의 헤더를 찾을 수 없습니다.`);
  }

  const indexes = indexHeaders_(headerInfo.headers);
  const managementIndex = findHeaderIndex_(indexes, ['관리ID', '관리 ID']);
  const statusIndex = findHeaderIndex_(indexes, ['상태', '재고 상태']);
  const currentQuantityIndex = findHeaderIndex_(indexes, ['현재 수량', '현재수량']);
  const sequenceIndex = findHeaderIndex_(indexes, ['박스순번', '박스 순번', '박스 번호']);
  const selectedBoxNumbers = new Set(
    (data.selectedBoxes || [])
      .map((value) => Number(value))
      .filter((value) => Number.isFinite(value) && value > 0)
  );
  const selectedBoxQuantityMap = buildBoxQuantityMap_(data.boxQuantities || data.selectedBoxQuantities);
  const requiresSelectedBoxes = ['출고대기', '출고대기(검수완료)', '검수완료', '출고완료', '폐기'].includes(data.status);
  const clearShippingWaiting = data.clearShippingWaiting === true;

  if (managementIndex < 0) {
    throw new Error(`${sheet.getName()} 시트에서 관리 ID 컬럼을 찾을 수 없습니다.`);
  }

  if (requiresSelectedBoxes && !selectedBoxNumbers.size && !clearShippingWaiting) {
    throw new Error('처리할 박스가 없습니다. 박스관리 DB의 박스별 상태를 확인해주세요.');
  }

  let updatedRows = 0;
  let matchedBoxNumber = 0;
  let wroteInspectionMetric = false;

  for (let rowIndex = headerInfo.rowIndex + 1; rowIndex < values.length; rowIndex += 1) {
    const row = values[rowIndex].slice(0, headerInfo.headers.length);
    if (!isMatchingInventoryRow_(row, indexes, ['관리ID', '관리 ID'], managementId, data)) {
      continue;
    }

    matchedBoxNumber += 1;
    const sequence = sequenceIndex >= 0 ? displayQuantityToNumber_(row[sequenceIndex]) : matchedBoxNumber;
    const currentStatus = statusIndex >= 0 ? normalizeStockStatusText_(row[statusIndex]) : '보관';
    if (clearShippingWaiting || (selectedBoxNumbers.size && !selectedBoxNumbers.has(sequence))) {
      if (!data.reinspectHeld && ['출고대기', '보류'].includes(currentStatus) && !(data.preserveHolds && (currentStatus === '보류' || data.status === '폐기' || data.status === '보류'))) {
        setRowValue_(row, indexes, ['출고 검수일', '검수일'], '-');
        setRowValue_(row, indexes, ['출고 검수시간', '검수시간'], '-');
        setRowValue_(row, indexes, ['출고 검수자', '검수자'], '-');
        setRowValue_(row, indexes, ['출고 검수 수량', '출고검수수량', '검수수량'], '-');
        setRowValue_(row, indexes, ['불량 수량', '불량수량'], '-');
        setRowValue_(row, indexes, ['불량 사유', '불량사유', '불량내역'], '-');
        setRowValue_(row, indexes, ['불량률'], '-');
        setRowValue_(row, indexes, ['불량 사진', '불량사진', '불량 사진 URL', '불량사진 URL'], '-');
        setRowValue_(row, indexes, ['상태', '재고 상태'], '보관');
        sheet.getRange(rowIndex + 1, 1, 1, headerInfo.headers.length).setValues([row]);
        values[rowIndex] = row;
        updatedRows += 1;
      }
      continue;
    }

    const changedQuantity = selectedBoxQuantityMap[sequence];
    if (currentQuantityIndex >= 0) {
      if (data.status === '폐기') {
        const quantityBeforeDiscard = Number.isFinite(changedQuantity) && changedQuantity >= 0
          ? changedQuantity
          : displayQuantityToNumber_(row[currentQuantityIndex]);
        setRowValue_(row, indexes, ['폐기 전 수량', '폐기전수량'], formatEa_(quantityBeforeDiscard));
        row[currentQuantityIndex] = formatEa_(0);
      } else if (Number.isFinite(changedQuantity) && changedQuantity >= 0) {
        row[currentQuantityIndex] = formatEa_(changedQuantity);
      }
    }

    const currentQuantity = Number.isFinite(changedQuantity) && changedQuantity >= 0
      ? formatEa_(changedQuantity)
      : currentQuantityIndex >= 0 ? dash_(row[currentQuantityIndex]) : '-';
    const inspectionQuantity = !wroteInspectionMetric ? (data.inspectionQuantity || currentQuantity) : '';
    const defectQuantity = !wroteInspectionMetric ? data.defectQuantity : '';
    const defectRate = !wroteInspectionMetric ? data.defectRate : '';

    setRowValue_(row, indexes, ['출고 검수일', '검수일'], data.inspectionDate);
    setRowValue_(row, indexes, ['출고 검수시간', '검수시간'], data.inspectionTime);
    setRowValue_(row, indexes, ['출고 검수자', '검수자'], data.inspector);
    setRowValue_(row, indexes, ['출고 검수 수량', '출고검수수량', '검수수량'], inspectionQuantity);
    setRowValue_(row, indexes, ['불량 수량', '불량수량'], defectQuantity);
    setRowValue_(row, indexes, ['불량 사유', '불량사유', '불량내역'], data.defectReason);
    setRowValue_(row, indexes, ['불량률'], defectRate);
    setRowValue_(row, indexes, ['불량 사진', '불량사진', '불량 사진 URL', '불량사진 URL'], data.defectPhotoFolderUrl || '-');
    setRowValue_(row, indexes, ['상태', '재고 상태'], data.status);
    setRowValue_(row, indexes, ['비고'], data.note);
    sheet.getRange(rowIndex + 1, 1, 1, headerInfo.headers.length).setValues([row]);
    values[rowIndex] = row;
    updatedRows += 1;
    wroteInspectionMetric = true;
  }

  if (!updatedRows) {
    throw new Error(`박스관리 DB에서 관리 ID ${managementId}를 찾을 수 없습니다.`);
  }

  const statusSummary = summarizeShippingInspectionBoxRows_(sheet, managementId, data, values, headerInfo);
  return {
    updatedRows,
    remainingActiveRows: statusSummary.remainingActiveRows,
    remainingShippedRows: statusSummary.remainingShippedRows,
    remainingStatusCounts: statusSummary.remainingStatusCounts
  };
}

function summarizeShippingInspectionBoxRows_(sheet, managementId, data, sourceValues, sourceHeaderInfo) {
  const values = sourceValues || sheet.getDataRange().getDisplayValues();
  const headerInfo = sourceHeaderInfo
    || findHeaderRow_(values, ['관리ID', '제품명'])
    || findHeaderRow_(values, ['관리 ID', '제품명']);

  if (!headerInfo) {
    return { remainingActiveRows: 0, remainingShippedRows: 0, remainingStatusCounts: {} };
  }

  const indexes = indexHeaders_(headerInfo.headers);
  const statusIndex = findHeaderIndex_(indexes, ['상태', '재고 상태']);
  const quantityIndex = findHeaderIndex_(indexes, ['현재 수량', '현재수량']);
  let remainingActiveRows = 0;
  let remainingShippedRows = 0;
  const remainingStatusCounts = {};

  for (let rowIndex = headerInfo.rowIndex + 1; rowIndex < values.length; rowIndex += 1) {
    const row = values[rowIndex];
    if (!isMatchingInventoryRow_(row, indexes, ['관리ID', '관리 ID'], managementId, data)) {
      continue;
    }

    const status = statusIndex >= 0 ? normalizeStockStatusText_(row[statusIndex]) : '보관';
    const quantity = quantityIndex >= 0 ? displayQuantityToNumber_(row[quantityIndex]) : 0;
    if (/출고완료/.test(status)) {
      remainingShippedRows += 1;
    } else if (!/폐기/.test(status) && (quantity > 0 || ['출고대기', '검수완료', '보류'].includes(status))) {
      remainingActiveRows += 1;
      remainingStatusCounts[status] = (remainingStatusCounts[status] || 0) + 1;
    }
  }

  return { remainingActiveRows, remainingShippedRows, remainingStatusCounts };
}

function classifyRemainingInventory(payload) {
  const managementId = String(payload.managementId || '').trim();
  const inventoryCategory = String(payload.inventoryCategory || '').trim();
  const allowedCategories = ['자사재고', '사출 보관재고'];
  const selectedBoxes = new Set(
    (Array.isArray(payload.selectedBoxes) ? payload.selectedBoxes : [])
      .map((value) => Number(value))
      .filter((value) => Number.isFinite(value) && value > 0)
  );
  const selectedBoxIds = new Set(
    (Array.isArray(payload.selectedBoxIds) ? payload.selectedBoxIds : [])
      .map((value) => normalizeInventoryIdentityPart_(value))
      .filter(Boolean)
  );

  if (!managementId) {
    throw new Error('관리 ID가 없습니다.');
  }
  if (!allowedCategories.includes(inventoryCategory)) {
    throw new Error('재고 구분을 선택해주세요.');
  }
  if (!selectedBoxes.size && !selectedBoxIds.size) {
    throw new Error('등록할 남은 박스를 선택해주세요.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const boxSheet = getSheetByNameOrId_(CONFIG.SHEETS.BOX_DB, CONFIG.SHEET_IDS.BOX_DB, '박스관리 DB');
    ensureBoxDbShippingInspectionHeaders_(boxSheet);
    const values = boxSheet.getDataRange().getDisplayValues();
    const headerInfo = findHeaderRow_(values, ['관리ID', '제품명']) || findHeaderRow_(values, ['관리 ID', '제품명']);

    if (!headerInfo) {
      throw new Error(`${boxSheet.getName()} 시트의 헤더를 찾을 수 없습니다.`);
    }

    const indexes = indexHeaders_(headerInfo.headers);
    const sequenceIndex = findHeaderIndex_(indexes, ['박스순번', '박스 순번', '박스 번호']);
    const boxIdIndex = findHeaderIndex_(indexes, ['박스ID', '박스 ID']);
    const statusIndex = findHeaderIndex_(indexes, ['상태', '재고 상태']);
    const quantityIndex = findHeaderIndex_(indexes, ['현재 수량', '현재수량']);
    const categoryIndex = findHeaderIndex_(indexes, ['재고 구분', '재고구분']);
    const classifiedAtIndex = findHeaderIndex_(indexes, ['재고 구분일시', '재고구분일시']);
    const classifierIndex = findHeaderIndex_(indexes, ['재고 구분자', '재고구분자']);
    if (categoryIndex < 0 || classifiedAtIndex < 0 || classifierIndex < 0) {
      throw new Error('박스관리 DB의 재고 구분 저장 열을 준비하지 못했습니다.');
    }
    const timezone = Session.getScriptTimeZone() || 'Asia/Seoul';
    const classifiedAt = Utilities.formatDate(new Date(), timezone, 'yyyy-MM-dd HH:mm:ss');
    const classifier = String(payload.userName || payload.registrant || 'Admin').trim() || 'Admin';
    let updatedRows = 0;
    let totalQuantity = 0;
    let matchedBoxNumber = 0;
    const selectedRowIndexes = [];

    for (let rowIndex = headerInfo.rowIndex + 1; rowIndex < values.length; rowIndex += 1) {
      const row = values[rowIndex].slice(0, headerInfo.headers.length);
      const rowManagementId = String(pickCell_(row, indexes, ['관리ID', '관리 ID']) || '').trim();
      if (rowManagementId !== managementId) {
        continue;
      }

      matchedBoxNumber += 1;
      const sequence = sequenceIndex >= 0 ? displayQuantityToNumber_(row[sequenceIndex]) : matchedBoxNumber;
      const boxId = boxIdIndex >= 0 ? normalizeInventoryIdentityPart_(row[boxIdIndex]) : '';
      const isSelected = selectedBoxIds.size > 0
        ? selectedBoxIds.has(boxId) || (!boxId && selectedBoxes.has(sequence))
        : selectedBoxes.has(sequence);
      const status = statusIndex >= 0 ? normalizeStockStatusText_(row[statusIndex]) : '보관';
      const quantity = quantityIndex >= 0 ? displayQuantityToNumber_(row[quantityIndex]) : 0;

      if (!isSelected || quantity <= 0 || status !== '보관') {
        continue;
      }

      selectedRowIndexes.push(rowIndex + 1);
      updatedRows += 1;
      totalQuantity += quantity;
    }

    if (!updatedRows) {
      throw new Error('등록할 수 있는 남은 박스를 찾지 못했습니다. 최신 목록을 다시 불러와주세요.');
    }

    const rowGroups = selectedRowIndexes.reduce((groups, sheetRow) => {
      const lastGroup = groups[groups.length - 1];
      if (lastGroup && lastGroup[lastGroup.length - 1] + 1 === sheetRow) {
        lastGroup.push(sheetRow);
      } else {
        groups.push([sheetRow]);
      }
      return groups;
    }, []);

    rowGroups.forEach((group) => {
      const startRow = group[0];
      const rowCount = group.length;
      boxSheet.getRange(startRow, categoryIndex + 1, rowCount, 1)
        .setValues(Array.from({ length: rowCount }, () => [inventoryCategory]));
      boxSheet.getRange(startRow, classifiedAtIndex + 1, rowCount, 1)
        .setValues(Array.from({ length: rowCount }, () => [classifiedAt]));
      boxSheet.getRange(startRow, classifierIndex + 1, rowCount, 1)
        .setValues(Array.from({ length: rowCount }, () => [classifier]));
    });

    SpreadsheetApp.flush();
    return {
      managementId,
      inventoryCategory,
      classifiedAt,
      classifier,
      updatedRows,
      totalQuantity
    };
  } finally {
    lock.releaseLock();
  }
}

function adjustRemainingInventory(payload) {
  const managementId = String(payload.managementId || '').trim();
  const selectedBoxes = Array.isArray(payload.selectedBoxes) ? payload.selectedBoxes : [];
  const selectedBoxIds = Array.isArray(payload.selectedBoxIds) ? payload.selectedBoxIds : [];
  const boxQuantities = buildBoxQuantityMap_(payload.boxQuantities || payload.selectedBoxQuantities);
  const note = String(payload.note || payload.memo || '').trim();

  if (!managementId) {
    throw new Error('관리 ID가 없습니다.');
  }
  if (!selectedBoxes.length) {
    throw new Error('조정할 박스를 하나 이상 선택해주세요.');
  }
  const invalidQuantityBoxes = selectedBoxes
    .map((value) => Number(value))
    .filter((boxNumber) => !Number.isFinite(boxQuantities[boxNumber])
      || boxQuantities[boxNumber] < 0
      || !Number.isInteger(boxQuantities[boxNumber]));
  if (invalidQuantityBoxes.length) {
    throw new Error(`${invalidQuantityBoxes[0]}번 박스의 조정 수량을 0 이상의 정수로 입력해주세요.`);
  }

  const timezone = Session.getScriptTimeZone() || 'Asia/Seoul';
  const now = new Date();
  const adjustmentDate = normalizeDateKey_(
    payload.adjustmentDate || Utilities.formatDate(now, timezone, 'yyyy-MM-dd')
  );
  if (!/^\d{4}-\d{2}-\d{2}$/.test(adjustmentDate)) {
    throw new Error('조정일 형식이 올바르지 않습니다.');
  }

  const shippingDate = `(조정일)${adjustmentDate}`;
  const shippingTime = Utilities.formatDate(now, timezone, 'HH:mm');
  const shippingUpdatedAt = Utilities.formatDate(now, timezone, 'yyyy-MM-dd HH:mm:ss');
  const adjuster = String(payload.userName || payload.registrant || 'Admin').trim() || 'Admin';
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const boxSheet = getSheetByNameOrId_(CONFIG.SHEETS.BOX_DB, CONFIG.SHEET_IDS.BOX_DB, '박스관리 DB');
    const stockSheet = getSheetByNameOrId_(CONFIG.SHEETS.STOCK_DB, CONFIG.SHEET_IDS.STOCK_DB, '재고 DB');
    ensureBoxDbShippingInspectionHeaders_(boxSheet);
    const boxUpdateResult = updateShippingStatusBoxRows_(boxSheet, managementId, {
      productId: payload.productId || payload['제품ID'] || payload['제품 ID'],
      productName: payload.productName || payload['제품명'],
      clientName: payload.clientName || payload['업체명'] || payload['거래처명'],
      batch: payload.batch || payload['차수'],
      finalProcess: payload.finalProcess || payload['최종공정'] || payload['최종 공정'],
      status: '출고완료',
      persistedCompleteStatus: '출고완료(재고조정)',
      allowedSourceStatuses: payload.protectClassifiedInventory === true
        ? ['보관', '일부 출고', '작업중', '출고대기']
        : ['보관', '일부 출고'],
      shippingType: '재고조정',
      shippingDate,
      shippingTime,
      shippingUpdatedAt,
      shipper: adjuster,
      selectedBoxes,
      selectedBoxIds,
      boxQuantities,
      note,
      forceCompleteShipping: true,
      inventoryAdjustment: true,
      protectClassifiedInventory: payload.protectClassifiedInventory === true,
      ignoreStorage: true
    });
    const finalStatus = boxUpdateResult.remainingActiveRows > 0
      ? '일부 출고'
      : '출고완료(재고조정)';
    const updatedStockRows = updateStockStatusRows_(stockSheet, managementId, finalStatus, {
      ...payload,
      ignoreStorage: true
    });
    SpreadsheetApp.flush();

    return {
      managementId,
      status: finalStatus,
      adjustmentDate,
      shippingDate,
      shippingTime,
      adjuster,
      updatedBoxRows: boxUpdateResult.updatedRows,
      updatedStockRows,
      remainingActiveRows: boxUpdateResult.remainingActiveRows,
      isPartialShipping: finalStatus === '일부 출고'
    };
  } finally {
    lock.releaseLock();
  }
}

function cancelDiscardedBoxes(payload) {
  const managementId = String(payload.managementId || '').trim();
  const selectedBoxes = new Set(
    (Array.isArray(payload.selectedBoxes) ? payload.selectedBoxes : [])
      .map((value) => Number(value))
      .filter((value) => Number.isFinite(value) && value > 0)
  );
  const selectedBoxIds = new Set(
    (Array.isArray(payload.selectedBoxIds) ? payload.selectedBoxIds : [])
      .map((value) => normalizeInventoryIdentityPart_(value))
      .filter(Boolean)
  );

  if (!managementId) {
    throw new Error('관리 ID가 없습니다.');
  }

  if (!selectedBoxes.size && !selectedBoxIds.size) {
    throw new Error('폐기 취소할 박스가 없습니다.');
  }

  const boxSheet = getSheetByNameOrId_(CONFIG.SHEETS.BOX_DB, CONFIG.SHEET_IDS.BOX_DB, '박스관리 DB');
  const stockSheet = getSheetByNameOrId_(CONFIG.SHEETS.STOCK_DB, CONFIG.SHEET_IDS.STOCK_DB, '재고 DB');
  ensureBoxDbShippingInspectionHeaders_(boxSheet);
  const values = boxSheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['관리ID', '제품명']) || findHeaderRow_(values, ['관리 ID', '제품명']);

  if (!headerInfo) {
    throw new Error(`${boxSheet.getName()} 시트의 헤더를 찾을 수 없습니다.`);
  }

  const indexes = indexHeaders_(headerInfo.headers);
  const sequenceIndex = findHeaderIndex_(indexes, ['박스순번', '박스 순번', '박스 번호']);
  const boxIdIndex = findHeaderIndex_(indexes, ['박스ID', '박스 ID']);
  const statusIndex = findHeaderIndex_(indexes, ['상태', '재고 상태']);
  const currentQuantityIndex = findHeaderIndex_(indexes, ['현재 수량', '현재수량']);
  const beforeDiscardQuantityIndex = findHeaderIndex_(indexes, ['폐기 전 수량', '폐기전수량']);
  const originalQuantityIndex = findHeaderIndex_(indexes, ['박스당 수량', '박스당수량', '입고 수량', '입고수량']);
  const userName = String(payload.userName || payload.registrant || 'Admin').trim() || 'Admin';
  let updatedRows = 0;
  let restoredQuantity = 0;
  let matchedBoxNumber = 0;

  for (let rowIndex = headerInfo.rowIndex + 1; rowIndex < values.length; rowIndex += 1) {
    const row = values[rowIndex].slice(0, headerInfo.headers.length);
    const rowManagementId = String(pickCell_(row, indexes, ['관리ID', '관리 ID']) || '').trim();
    if (rowManagementId !== managementId) {
      continue;
    }

    matchedBoxNumber += 1;
    const sequence = sequenceIndex >= 0 ? displayQuantityToNumber_(row[sequenceIndex]) : matchedBoxNumber;
    const boxId = boxIdIndex >= 0 ? String(row[boxIdIndex] || '').trim() : '';
    const normalizedBoxId = normalizeInventoryIdentityPart_(boxId);
    const isSelected = selectedBoxIds.size > 0
      ? selectedBoxIds.has(normalizedBoxId) || (!boxId && selectedBoxes.has(sequence))
      : selectedBoxes.has(sequence);
    const status = statusIndex >= 0 ? normalizeStockStatusText_(row[statusIndex]) : '';

    if (!isSelected || !/폐기/.test(status) || !isMatchingInventoryRow_(row, indexes, ['관리ID', '관리 ID'], managementId, payload)) {
      continue;
    }

    const beforeDiscardQuantity = beforeDiscardQuantityIndex >= 0
      ? displayQuantityToNumber_(row[beforeDiscardQuantityIndex])
      : 0;
    const originalQuantity = originalQuantityIndex >= 0
      ? displayQuantityToNumber_(row[originalQuantityIndex])
      : 0;
    const restoreQuantity = beforeDiscardQuantity > 0 ? beforeDiscardQuantity : originalQuantity;

    if (restoreQuantity <= 0) {
      throw new Error(`${sequence}번 박스의 복구할 수량을 확인할 수 없습니다.`);
    }

    if (currentQuantityIndex >= 0) {
      row[currentQuantityIndex] = formatEa_(restoreQuantity);
    }
    setRowValue_(row, indexes, ['폐기 전 수량', '폐기전수량'], '');
    setRowValue_(row, indexes, ['상태', '재고 상태'], '보관');
    setRowValue_(row, indexes, ['출고유형', '출고 유형', '출고타입', '출고 타입', '출고구분', '출고 구분'], '');
    setRowValue_(row, indexes, ['출고일'], '');
    setRowValue_(row, indexes, ['출고시간'], '');
    setRowValue_(row, indexes, ['출고자'], '');
    setRowValue_(row, indexes, ['출고 검수일', '검수일'], '');
    setRowValue_(row, indexes, ['출고 검수시간', '검수시간'], '');
    setRowValue_(row, indexes, ['출고 검수자', '검수자'], '');
    setRowValue_(row, indexes, ['출고 검수 수량', '출고검수수량', '검수수량'], '');
    setRowValue_(row, indexes, ['불량 수량', '불량수량'], '');
    setRowValue_(row, indexes, ['불량 사유', '불량사유', '불량내역'], '');
    setRowValue_(row, indexes, ['불량률'], '');
    setRowValue_(row, indexes, ['불량 사진', '불량사진', '불량 사진 URL', '불량사진 URL'], '');
    setRowValue_(row, indexes, ['비고'], `폐기 취소 (${userName})`);
    boxSheet.getRange(rowIndex + 1, 1, 1, headerInfo.headers.length).setValues([row]);
    values[rowIndex] = row;
    updatedRows += 1;
    restoredQuantity += restoreQuantity;
  }

  if (!updatedRows) {
    throw new Error('폐기 취소할 박스를 찾을 수 없습니다. 새로고침 후 다시 시도해주세요.');
  }

  const statusSummary = summarizeShippingInspectionBoxRows_(boxSheet, managementId, payload, values, headerInfo);
  const remainingCounts = statusSummary.remainingStatusCounts || {};
  const stockStatus = statusSummary.remainingShippedRows > 0 && statusSummary.remainingActiveRows > 0
    ? '일부 출고'
    : statusSummary.remainingShippedRows > 0
      ? '출고완료'
      : remainingCounts['출고대기'] || remainingCounts['출고대기(검수완료)'] || remainingCounts['검수완료']
        ? '출고대기'
        : remainingCounts['보류']
          ? '보류'
          : '보관';
  const updatedStockRows = updateStockStatusRows_(stockSheet, managementId, stockStatus, payload);
  SpreadsheetApp.flush();

  return {
    managementId,
    stockStatus,
    updatedBoxRows: updatedRows,
    updatedStockRows,
    restoredQuantity
  };
}

// Only authenticated Supabase outbox replay calls this; never trust a client snapshot.
function replayCommonContainerBoxChanges_(payload, canonical) {
  const sheet = getSheetByNameOrId_(CONFIG.SHEETS.BOX_DB, CONFIG.SHEET_IDS.BOX_DB, '박스관리 DB');
  let values = sheet.getDataRange().getDisplayValues();
  let header = findHeaderRow_(values, ['박스ID', '관리ID', '제품명']);
  if (!header) throw new Error('박스관리 DB 헤더를 확인해주세요.');
  if (!header.headers.includes('공용용기 출고 정보')) {
    ensureSheetWriteCapacity_(sheet, header.rowIndex + 1, header.headers.length + 1);
    sheet.getRange(header.rowIndex + 1, header.headers.length + 1).setValue('공용용기 출고 정보');
    values = sheet.getDataRange().getDisplayValues();
    header = findHeaderRow_(values, ['박스ID', '관리ID', '제품명']);
  }
  const indexes = indexHeaders_(header.headers);
  const idColumn = findHeaderIndex_(indexes, ['박스ID', '박스 ID']);
  const snapshots = canonical.commonContainerBoxChanges;
  const rows = new Map();
  values.slice(header.rowIndex + 1).forEach((row, index) => rows.set(String(row[idColumn] || ''), { row, index: header.rowIndex + 2 + index }));
  const pending = [];
  (snapshots.upserts || []).forEach(box => {
    const existing = rows.get(box.boxId);
    const original = existing || rows.get(box.sourceBoxId);
    if (!original) throw new Error('부분출고 원래 박스의 시트 행을 찾지 못했습니다.');
    const row = original.row.slice(0, header.headers.length);
    const set = (names, value) => setRowValue_(row, indexes, names, value == null ? '' : value);
    set(['박스ID', '박스 ID'], box.boxId);
    set(['박스순번', '박스 순번', '박스 번호'], box.number);
    set(['현재 수량', '현재수량'], formatEa_(box.quantity));
    set(['상태', '재고 상태'], box.rawStatus || box.status);
    const shippingTypeColumn = findShippingTypeHeaderIndex_(indexes);
    if (shippingTypeColumn >= 0) row[shippingTypeColumn] = box.shippingType || '';
    set(['출고일'], box.shippingDate);
    set(['출고시간'], box.shippingTime);
    set(['출고자'], box.shipper);
    set(['출고 수정일시', '출고수정일시'], box.shippingUpdatedAt);
    set(['출고 검수일', '검수일'], box.inspectionDate);
    set(['출고 검수시간', '검수시간'], box.inspectionTime);
    set(['출고 검수자', '검수자'], box.inspector);
    set(['출고 검수 수량', '출고검수수량', '검수수량'], box.inspectionQuantity || '');
    set(['불량 수량', '불량수량'], box.defectQuantity || '');
    set(['불량 사유', '불량사유', '불량내역'], box.defectReason);
    set(['불량률'], box.defectRate || '');
    if (box.stockCorrections?.length) {
      set(['비고', '메모', '참고'], box.note);
      set(['재고 구분', '재고구분'], box.inventoryCategory);
      set(['재고 구분일시', '재고구분일시'], box.inventoryClassifiedAt);
      set(['재고 구분자', '재고구분자'], box.inventoryClassifier);
    }
    set(['공용용기 출고 정보'], JSON.stringify({ stockCorrections: box.stockCorrections, sourceBoxId: box.sourceBoxId || '', sourceBoxNumber: box.sourceBoxNumber,
      repackHistory: box.repackHistory, ordinaryQuantityShipment: box.ordinaryQuantityShipment, commonContainerSource: box.commonContainerSource, originalCommonContainerQuantity: box.originalCommonContainerQuantity,
      commonContainerShipmentId: box.commonContainerShipmentId, shippingAllocations: box.shippingAllocations || [],
      commonContainerShippingHistory: box.commonContainerShippingHistory || [] }));
    if (box.sourceBoxId) {
      set(['박스당 수량', '박스당수량'], formatEa_(box.quantity));
      set(['QR 데이터'], ''); set(['QR 생성 여부', 'QR 출력 여부'], ''); set(['QR 생성 일시'], '');
      set(['비고', '메모', '참고'], `원래 ${box.sourceBoxNumber}번 박스에서 수량 출고 · ${(box.shippingAllocations || []).map(item => `${item.productName} ${item.quantity}개`).join(' / ')}`);
    }
    pending.push({ row, index: existing ? existing.index : null });
  });
  // Validate all templates before writing. Replays write snapshots and are idempotent.
  pending.filter(item => item.index).forEach(item => sheet.getRange(item.index, 1, 1, header.headers.length).setValues([item.row]));
  const additions = pending.filter(item => !item.index).map(item => item.row);
  if (additions.length) {
    const first = sheet.getLastRow() + 1;
    ensureSheetWriteCapacity_(sheet, first + additions.length - 1, header.headers.length);
    sheet.getRange(first, 1, additions.length, header.headers.length).setValues(additions);
  }
  (snapshots.deletes || []).map(id => rows.get(id)?.index).filter(Boolean).sort((a, b) => b - a).forEach(index => sheet.deleteRow(index));
  const stock = getSheetByNameOrId_(CONFIG.SHEETS.STOCK_DB, CONFIG.SHEET_IDS.STOCK_DB, '재고 DB');
  updateStockStatusRows_(stock, payload.managementId, canonical.status, { ...payload, ignoreStorage: true });
  SpreadsheetApp.flush();
  return { updatedBoxRows: canonical.updatedBoxRows, status: canonical.status };
}

function updateShippingStatus(payload) {
  if (payload.commonContainerPartialShipment === true) throw new Error('공용용기 수량 출고는 최신 서버 연결에서 진행해주세요.');
  const managementId = String(payload.managementId || '').trim();
  const status = String(payload.status || '').trim();
  const allowedStatuses = ['보관', '검수완료', '보류', '출고대기', '출고대기(검수완료)', '출고완료'];

  if (!managementId) {
    throw new Error('관리 ID가 없습니다.');
  }

  if (!allowedStatuses.includes(status)) {
    throw new Error('변경할 수 없는 출고 상태입니다.');
  }

  const timezone = Session.getScriptTimeZone() || 'Asia/Seoul';
  const now = new Date();
  const boxSheet = getSheetByNameOrId_(CONFIG.SHEETS.BOX_DB, CONFIG.SHEET_IDS.BOX_DB, '박스관리 DB');
  const stockSheet = getSheetByNameOrId_(CONFIG.SHEETS.STOCK_DB, CONFIG.SHEET_IDS.STOCK_DB, '재고 DB');
  const shippingDate = dash_(payload.shippingDate || Utilities.formatDate(now, timezone, 'yyyy-MM-dd'));
  const shippingTime = dash_(payload.shippingTime || Utilities.formatDate(now, timezone, 'HH:mm'));
  const shippingType = dash_(payload.shippingType || payload['출고유형'] || payload['출고 유형'] || '정상출고');
  const shipper = dash_(payload.shipper || payload.userName || 'Admin');
  const autoShippingInspection = payload.autoShippingInspection === true || String(payload.autoShippingInspection || '').toLowerCase() === 'true';
  const inspectionDate = dash_(payload.inspectionDate || shippingDate);
  const inspectionTime = dash_(payload.inspectionTime || shippingTime);
  const inspector = dash_(payload.inspector || shipper);
  const selectedBoxes = Array.isArray(payload.selectedBoxes) ? payload.selectedBoxes : [];
  const selectedBoxIds = Array.isArray(payload.selectedBoxIds) ? payload.selectedBoxIds : [];
  const boxQuantities = payload.boxQuantities || payload.selectedBoxQuantities || {};
  const boxUpdateResult = updateShippingStatusBoxRows_(boxSheet, managementId, {
    productId: payload.productId || payload['제품ID'] || payload['제품 ID'],
    productName: payload.productName || payload['제품명'],
    clientName: payload.clientName || payload['업체명'] || payload['거래처명'],
    batch: payload.batch || payload['차수'],
    finalProcess: payload.finalProcess || payload['최종공정'] || payload['최종 공정'],
    storage: payload.storage || payload.storageLocation || payload['보관위치'] || payload['보관 위치'],
    status,
    shippingType,
    shippingDate,
    shippingTime,
    shipper,
    selectedBoxes,
    selectedBoxIds,
    boxQuantities,
    allowCancelCompleted: payload.allowCancelCompleted === true || String(payload.allowCancelCompleted || '').toLowerCase() === 'true',
    forceCompleteShipping: payload.forceCompleteShipping === true || String(payload.forceCompleteShipping || '').toLowerCase() === 'true',
    autoShippingInspection,
    inspectionDate,
    inspectionTime,
    inspector,
    inspectionQuantity: payload.inspectionQuantity,
    defectQuantity: payload.defectQuantity,
    defectRate: payload.defectRate || '0%',
    defectReason: payload.defectReason || '양호',
    defectPhotoFolderUrl: payload.defectPhotoFolderUrl || '-',
    ignoreStorage: true
  });
  let finalStatus = status === '출고완료' && boxUpdateResult.remainingActiveRows > 0
    ? '일부 출고'
    : status;
  if (status === '보관') {
    const remainingCounts = boxUpdateResult.remainingStatusCounts || {};
    finalStatus = boxUpdateResult.remainingShippedRows > 0 && boxUpdateResult.remainingActiveRows > 0
      ? '일부 출고'
      : remainingCounts['출고대기'] || remainingCounts['출고대기(검수완료)'] || remainingCounts['검수완료']
        ? '출고대기'
        : remainingCounts['보류']
          ? '보류'
          : '보관';
  }
  const updatedStockRows = updateStockStatusRows_(stockSheet, managementId, finalStatus, {
    ...payload,
    ignoreStorage: true
  });
  SpreadsheetApp.flush();

  return {
    managementId,
    status: finalStatus,
    updatedStockRows,
    updatedBoxRows: boxUpdateResult.updatedRows,
    remainingActiveRows: boxUpdateResult.remainingActiveRows,
    isPartialShipping: status === '출고완료' && finalStatus !== '출고완료',
    shippingDate: status === '출고완료' ? shippingDate : '',
    shippingTime: status === '출고완료' ? shippingTime : ''
  };
}

function adjustMissingInventory(payload) {
  const rawAdjustments = payload.confirmationOnly === true
    ? []
    : Array.isArray(payload.adjustments) ? payload.adjustments : [];
  const rawConfirmedBoxes = Array.isArray(payload.confirmedBoxes) ? payload.confirmedBoxes : [];
  if (!rawAdjustments.length && !rawConfirmedBoxes.length) {
    throw new Error('재고 실물 확인 또는 재고조정할 박스가 없습니다.');
  }

  const normalizeGroups = (rawGroups, targetLabel) => {
    const grouped = new Map();
    rawGroups.forEach((item) => {
      const managementId = String(item.managementId || '').trim();
      const productId = String(item.productId || '').trim();
      const productName = String(item.productName || '').trim();
      const selectedBoxes = (Array.isArray(item.selectedBoxes) ? item.selectedBoxes : [])
        .map((value) => Number(value))
        .filter((value) => Number.isFinite(value) && value > 0);

      if (!managementId || (!productId && !productName) || !selectedBoxes.length) {
        throw new Error(`${targetLabel} 대상의 관리 ID, 제품 또는 박스 번호를 확인해주세요.`);
      }

      const groupKey = [
        managementId,
        normalizeInventoryIdentityPart_(productId),
        normalizeInventoryIdentityPart_(productName)
      ].join('|');
      if (!grouped.has(groupKey)) {
        grouped.set(groupKey, {
          managementId,
          productId,
          productName,
          clientName: String(item.clientName || '').trim(),
          selectedBoxes: new Set()
        });
      }
      selectedBoxes.forEach((boxNumber) => grouped.get(groupKey).selectedBoxes.add(boxNumber));
    });

    return Array.from(grouped.values()).map((item) => ({
      ...item,
      selectedBoxes: Array.from(item.selectedBoxes).sort((left, right) => left - right)
    }));
  };

  const adjustments = normalizeGroups(rawAdjustments, '재고조정');
  const confirmedBoxes = normalizeGroups(rawConfirmedBoxes, '재고 실물 확인');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);

  try {
    const timezone = Session.getScriptTimeZone() || 'Asia/Seoul';
    const now = new Date();
    const adjustmentDate = Utilities.formatDate(now, timezone, 'yyyy-MM-dd');
    const adjustmentTime = Utilities.formatDate(now, timezone, 'HH:mm');
    const adjustmentUpdatedAt = Utilities.formatDate(now, timezone, 'yyyy-MM-dd HH:mm:ss');
    const adjuster = dash_(payload.userName || payload.adjuster || 'Admin');
    const boxSheet = getSheetByNameOrId_(CONFIG.SHEETS.BOX_DB, CONFIG.SHEET_IDS.BOX_DB, '박스관리 DB');
    const stockSheet = getSheetByNameOrId_(CONFIG.SHEETS.STOCK_DB, CONFIG.SHEET_IDS.STOCK_DB, '재고 DB');
    ensureBoxDbShippingInspectionHeaders_(boxSheet);
    validateMissingInventoryAdjustmentTargets_(boxSheet, adjustments);
    validateInventoryConfirmationTargets_(boxSheet, confirmedBoxes);

    const confirmedBoxRows = updateInventoryConfirmationRows_(
      boxSheet,
      confirmedBoxes,
      adjustmentUpdatedAt
    );

    let updatedBoxRows = 0;
    let updatedStockRows = 0;
    const results = adjustments.map((adjustment) => {
      const boxQuantities = adjustment.selectedBoxes.reduce((quantities, boxNumber) => {
        quantities[boxNumber] = 0;
        return quantities;
      }, {});
      const updateResult = updateShippingStatusBoxRows_(boxSheet, adjustment.managementId, {
        productId: adjustment.productId,
        productName: adjustment.productName,
        clientName: adjustment.clientName,
        status: '출고완료',
        persistedCompleteStatus: '출고완료(재고조정)',
        allowedSourceStatuses: ['보관'],
        shippingType: '재고조정',
        shippingDate: `(조정일) ${adjustmentDate}`,
        shippingTime: adjustmentTime,
        shipper: adjuster,
        shippingUpdatedAt: adjustmentUpdatedAt,
        selectedBoxes: adjustment.selectedBoxes,
        boxQuantities,
        forceCompleteShipping: true,
        inventoryAdjustment: true,
        protectClassifiedInventory: true,
        note: '재고 조사 미스캔 처리'
      });
      const finalStatus = updateResult.remainingActiveRows > 0 ? '일부 출고' : '출고완료(재고조정)';
      const stockRows = updateStockStatusRows_(stockSheet, adjustment.managementId, finalStatus, adjustment);
      updatedBoxRows += updateResult.updatedRows;
      updatedStockRows += stockRows;

      return {
        managementId: adjustment.managementId,
        productId: adjustment.productId,
        productName: adjustment.productName,
        adjustedBoxes: updateResult.updatedRows,
        remainingActiveRows: updateResult.remainingActiveRows,
        status: finalStatus
      };
    });

    SpreadsheetApp.flush();
    return {
      updatedBoxRows,
      updatedStockRows,
      confirmedBoxRows,
      inventoryCheckedAt: adjustmentUpdatedAt,
      adjustmentDate,
      adjustmentTime,
      results
    };
  } finally {
    lock.releaseLock();
  }
}

function validateInventoryConfirmationTargets_(sheet, confirmations) {
  if (!confirmations.length) {
    return;
  }

  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['관리ID', '제품명']) || findHeaderRow_(values, ['관리 ID', '제품명']);
  if (!headerInfo) {
    throw new Error(`${sheet.getName()} 시트의 헤더를 찾을 수 없습니다.`);
  }

  const indexes = indexHeaders_(headerInfo.headers);
  const statusIndex = findHeaderIndex_(indexes, ['상태', '재고 상태']);
  const quantityIndex = findHeaderIndex_(indexes, ['현재 수량', '현재수량']);
  const sequenceIndex = findHeaderIndex_(indexes, ['박스순번', '박스 순번', '박스 번호']);

  confirmations.forEach((confirmation) => {
    const expectedBoxes = new Set(confirmation.selectedBoxes);
    const foundBoxes = new Set();
    let matchedBoxNumber = 0;

    for (let rowIndex = headerInfo.rowIndex + 1; rowIndex < values.length; rowIndex += 1) {
      if (!isMatchingInventoryRow_(values[rowIndex], indexes, ['관리ID', '관리 ID'], confirmation.managementId, confirmation)) {
        continue;
      }

      matchedBoxNumber += 1;
      const sequence = sequenceIndex >= 0
        ? displayQuantityToNumber_(values[rowIndex][sequenceIndex])
        : matchedBoxNumber;
      if (!expectedBoxes.has(sequence)) {
        continue;
      }

      if (isProtectedInventoryAdjustmentRow_(values[rowIndex], indexes)) {
        throw new Error(`${confirmation.productName} ${sequence}번 박스는 사출·인쇄·자사재고로 실물 확인 대상에서 제외됩니다.`);
      }

      const status = statusIndex >= 0 ? normalizeStockStatusText_(values[rowIndex][statusIndex]) : '보관';
      const quantity = quantityIndex >= 0 ? displayQuantityToNumber_(values[rowIndex][quantityIndex]) : 0;
      if (quantity <= 0 || /출고완료|폐기/.test(status)) {
        throw new Error(`${confirmation.productName} ${sequence}번 박스는 현재 실물 확인할 수 없는 상태입니다.`);
      }
      foundBoxes.add(sequence);
    }

    const missingBoxes = Array.from(expectedBoxes).filter((boxNumber) => !foundBoxes.has(boxNumber));
    if (missingBoxes.length) {
      throw new Error(`${confirmation.productName}의 ${missingBoxes.join(', ')}번 박스를 전산 재고에서 찾지 못했습니다.`);
    }
  });
}

function updateInventoryConfirmationRows_(sheet, confirmations, checkedAt) {
  if (!confirmations.length) {
    return 0;
  }

  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['관리ID', '제품명']) || findHeaderRow_(values, ['관리 ID', '제품명']);
  const indexes = indexHeaders_(headerInfo.headers);
  const sequenceIndex = findHeaderIndex_(indexes, ['박스순번', '박스 순번', '박스 번호']);
  let updatedRows = 0;

  confirmations.forEach((confirmation) => {
    const selectedBoxes = new Set(confirmation.selectedBoxes);
    let matchedBoxNumber = 0;

    for (let rowIndex = headerInfo.rowIndex + 1; rowIndex < values.length; rowIndex += 1) {
      if (!isMatchingInventoryRow_(values[rowIndex], indexes, ['관리ID', '관리 ID'], confirmation.managementId, confirmation)) {
        continue;
      }

      matchedBoxNumber += 1;
      const sequence = sequenceIndex >= 0
        ? displayQuantityToNumber_(values[rowIndex][sequenceIndex])
        : matchedBoxNumber;
      if (!selectedBoxes.has(sequence)) {
        continue;
      }

      setSheetCellByHeader_(
        sheet,
        rowIndex,
        indexes,
        ['최종재고 확인일시', '최종 재고 확인일시'],
        checkedAt
      );
      updatedRows += 1;
    }
  });

  return updatedRows;
}

function isProtectedInventoryAdjustmentRow_(row, indexes) {
  const inventoryCategory = normalizeInventoryIdentityPart_(
    pickCell_(row, indexes, ['재고 구분', '재고구분'])
  );
  const status = normalizeInventoryIdentityPart_(
    pickCell_(row, indexes, ['상태', '재고 상태'])
  );
  return inventoryCategory === normalizeInventoryIdentityPart_('자사재고')
    || /사출|인쇄/.test(`${inventoryCategory} ${status}`);
}

function validateMissingInventoryAdjustmentTargets_(sheet, adjustments) {
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['관리ID', '제품명']) || findHeaderRow_(values, ['관리 ID', '제품명']);
  if (!headerInfo) {
    throw new Error(`${sheet.getName()} 시트의 헤더를 찾을 수 없습니다.`);
  }

  const indexes = indexHeaders_(headerInfo.headers);
  const statusIndex = findHeaderIndex_(indexes, ['상태', '재고 상태']);
  const quantityIndex = findHeaderIndex_(indexes, ['현재 수량', '현재수량']);
  const sequenceIndex = findHeaderIndex_(indexes, ['박스순번', '박스 순번', '박스 번호']);

  adjustments.forEach((adjustment) => {
    const expectedBoxes = new Set(adjustment.selectedBoxes);
    const foundBoxes = new Set();
    let matchedBoxNumber = 0;

    for (let rowIndex = headerInfo.rowIndex + 1; rowIndex < values.length; rowIndex += 1) {
      if (!isMatchingInventoryRow_(values[rowIndex], indexes, ['관리ID', '관리 ID'], adjustment.managementId, adjustment)) {
        continue;
      }

      matchedBoxNumber += 1;
      const sequence = sequenceIndex >= 0
        ? displayQuantityToNumber_(values[rowIndex][sequenceIndex])
        : matchedBoxNumber;
      if (!expectedBoxes.has(sequence)) {
        continue;
      }

      if (isProtectedInventoryAdjustmentRow_(values[rowIndex], indexes)) {
        throw new Error(`${adjustment.productName} ${sequence}번 박스는 사출·인쇄재고로 등록되어 재고조정할 수 없습니다.`);
      }

      const status = statusIndex >= 0 ? normalizeStockStatusText_(values[rowIndex][statusIndex]) : '보관';
      const quantity = quantityIndex >= 0 ? displayQuantityToNumber_(values[rowIndex][quantityIndex]) : 0;
      if (quantity <= 0 || /출고완료|폐기/.test(status)) {
        throw new Error(`${adjustment.productName} ${sequence}번 박스는 현재 재고조정할 수 없는 상태입니다.`);
      }
      foundBoxes.add(sequence);
    }

    const missingBoxes = Array.from(expectedBoxes).filter((boxNumber) => !foundBoxes.has(boxNumber));
    if (missingBoxes.length) {
      throw new Error(`${adjustment.productName}의 ${missingBoxes.join(', ')}번 박스를 전산 재고에서 찾지 못했습니다.`);
    }
  });
}

function updateInventoryBoxMove(payload) {
  const managementId = String(payload.managementId || '').trim();
  const currentStorage = String(payload.currentStorage || payload.storage || payload.storageLocation || payload['보관위치'] || payload['보관 위치'] || '').trim();
  const targetStorage = String(payload.targetStorage || payload.targetStorageLocation || payload['이동 보관위치'] || payload['이동 보관 위치'] || '').trim();
  const selectedBoxes = Array.isArray(payload.selectedBoxes) ? payload.selectedBoxes : [];
  const moveAllBoxes = payload.moveAllBoxes === true || String(payload.moveAllBoxes || '').toLowerCase() === 'true';

  if (!managementId) {
    throw new Error('관리 ID가 없습니다.');
  }

  if (!currentStorage) {
    throw new Error('현재 보관 장소가 없습니다.');
  }

  if (!targetStorage) {
    throw new Error('이동할 보관 장소를 선택해주세요.');
  }

  if (normalizeInventoryIdentityPart_(currentStorage) === normalizeInventoryIdentityPart_(targetStorage)) {
    throw new Error('이동할 장소는 현재 보관 장소와 달라야 합니다.');
  }

  if (!selectedBoxes.length) {
    throw new Error('이동할 박스가 없습니다.');
  }

  const boxSheet = getSheetByNameOrId_(CONFIG.SHEETS.BOX_DB, CONFIG.SHEET_IDS.BOX_DB, '박스관리 DB');
  const stockSheet = getSheetByNameOrId_(CONFIG.SHEETS.STOCK_DB, CONFIG.SHEET_IDS.STOCK_DB, '재고 DB');
  const data = {
    productId: payload.productId || payload['제품ID'] || payload['제품 ID'],
    productName: payload.productName || payload['제품명'],
    clientName: payload.clientName || payload['업체명'] || payload['거래처명'],
    batch: payload.batch || payload['차수'],
    finalProcess: payload.finalProcess || payload['최종공정'] || payload['최종 공정'],
    storage: currentStorage,
    targetStorage,
    status: payload.status || '보관',
    userName: payload.userName || payload.worker || 'Admin',
    selectedBoxes,
    moveAllBoxes
  };
  const boxUpdateResult = updateInventoryBoxMoveRows_(boxSheet, managementId, data);
  const shouldMoveStockRow = moveAllBoxes || boxUpdateResult.remainingSourceActiveRows === 0;
  const updatedStockRows = shouldMoveStockRow
    ? updateInventoryMoveStockRows_(stockSheet, managementId, data)
    : 0;

  SpreadsheetApp.flush();

  return {
    managementId,
    currentStorage,
    targetStorage,
    updatedBoxRows: boxUpdateResult.updatedRows,
    remainingSourceActiveRows: boxUpdateResult.remainingSourceActiveRows,
    updatedStockRows
  };
}

function updateInventoryBoxMoveRows_(sheet, managementId, data) {
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['관리ID', '제품명']) || findHeaderRow_(values, ['관리 ID', '제품명']);

  if (!headerInfo) {
    throw new Error(`${sheet.getName()} 시트의 헤더를 찾을 수 없습니다.`);
  }

  const indexes = indexHeaders_(headerInfo.headers);
  const managementIndex = findHeaderIndex_(indexes, ['관리ID', '관리 ID']);
  const sequenceIndex = findHeaderIndex_(indexes, ['박스순번', '박스 순번', '박스 번호']);
  const statusIndex = findHeaderIndex_(indexes, ['상태', '재고 상태']);
  const quantityIndex = findHeaderIndex_(indexes, ['현재 수량', '현재수량']);
  const selectedBoxNumbers = new Set(
    (data.selectedBoxes || [])
      .map((value) => Number(value))
      .filter((value) => Number.isFinite(value) && value > 0)
  );

  if (managementIndex < 0) {
    throw new Error(`${sheet.getName()} 시트에서 관리 ID 컬럼을 찾을 수 없습니다.`);
  }

  if (!selectedBoxNumbers.size) {
    throw new Error('이동할 박스 번호가 없습니다.');
  }

  let updatedRows = 0;
  let matchedBoxNumber = 0;
  let remainingSourceActiveRows = 0;

  for (let rowIndex = headerInfo.rowIndex + 1; rowIndex < values.length; rowIndex += 1) {
    const row = values[rowIndex];
    if (!isMatchingInventoryRow_(row, indexes, ['관리ID', '관리 ID'], managementId, data)) {
      continue;
    }

    matchedBoxNumber += 1;
    const sequence = sequenceIndex >= 0 ? displayQuantityToNumber_(row[sequenceIndex]) : matchedBoxNumber;
    const rowStatus = statusIndex >= 0 ? normalizeStockStatusText_(row[statusIndex]) : '보관';
    const currentQuantity = quantityIndex >= 0 ? displayQuantityToNumber_(row[quantityIndex]) : 0;
    const isActive = currentQuantity > 0 && !/출고완료|폐기/.test(rowStatus);
    const isSelectedBox = selectedBoxNumbers.has(sequence);

    if (!isActive) {
      continue;
    }

    if (isSelectedBox) {
      setSheetCellByHeader_(sheet, rowIndex, indexes, ['보관 위치', '보관위치', '보관 장소'], data.targetStorage);
      setSheetCellByHeader_(sheet, rowIndex, indexes, ['상태', '재고 상태'], data.status || '보관');
      setSheetCellByHeader_(sheet, rowIndex, indexes, ['비고', '메모', '참고'], `재고 이동: ${data.storage} → ${data.targetStorage} (${data.userName || 'Admin'})`);
      updatedRows += 1;
      continue;
    }

    remainingSourceActiveRows += 1;
  }

  if (!updatedRows) {
    throw new Error(`박스관리 DB에서 이동할 박스를 찾을 수 없습니다.`);
  }

  return {
    updatedRows,
    remainingSourceActiveRows
  };
}

function updateInventoryMoveStockRows_(sheet, managementId, data = {}) {
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['관리 ID', '상태']) || findHeaderRow_(values, ['관리ID', '상태']);

  if (!headerInfo) {
    throw new Error(`${sheet.getName()} 시트의 헤더를 찾을 수 없습니다.`);
  }

  const indexes = indexHeaders_(headerInfo.headers);
  const managementIndex = findHeaderIndex_(indexes, ['관리 ID', '관리ID']);

  if (managementIndex < 0) {
    throw new Error(`${sheet.getName()} 시트에서 관리 ID 컬럼을 찾을 수 없습니다.`);
  }

  let updatedRows = 0;

  for (let rowIndex = headerInfo.rowIndex + 1; rowIndex < values.length; rowIndex += 1) {
    if (!isMatchingInventoryRow_(values[rowIndex], indexes, ['관리 ID', '관리ID'], managementId, data)) {
      continue;
    }

    setSheetCellByHeader_(sheet, rowIndex, indexes, ['보관위치', '보관 위치', '보관 장소'], data.targetStorage);
    setSheetCellByHeader_(sheet, rowIndex, indexes, ['상태'], data.status || '보관');
    updatedRows += 1;
  }

  return updatedRows;
}

function returnTransferredInventory(payload) {
  return returnCompletedOutboundInventory_(payload, 'transfer');
}

function returnTakenOutInventory(payload) {
  return returnCompletedOutboundInventory_(payload, 'takeout');
}

function returnCompletedOutboundInventory_(payload, returnMode) {
  const isTakeoutReturn = returnMode === 'takeout';
  const sourceLabel = isTakeoutReturn ? '반출' : '이관';
  const actionLabel = isTakeoutReturn ? '재입고' : '이관 복귀';
  const managementId = String(payload.managementId || '').trim();
  const targetStatus = String(payload.targetStatus || payload.status || '').trim();
  const storage = String(payload.storage || payload.storageLocation || '').trim();
  const returner = String(payload.returner || payload.userName || payload.shipper || 'Admin').trim() || 'Admin';
  const selectedBoxes = Array.isArray(payload.selectedBoxes) ? payload.selectedBoxes : [];
  const selectedBoxNumbers = new Set(
    selectedBoxes
      .map((value) => Number(value))
      .filter((value) => Number.isFinite(value) && value > 0)
  );

  if (!managementId) {
    throw new Error('관리 ID가 없습니다.');
  }

  if (!['보관', '출고대기'].includes(targetStatus)) {
    throw new Error(`${actionLabel} 상태는 보관 또는 출고대기만 선택할 수 있습니다.`);
  }

  if (!storage) {
    throw new Error(`${isTakeoutReturn ? '재입고할' : '복귀할'} 보관 위치를 선택해주세요.`);
  }

  if (!selectedBoxNumbers.size) {
    throw new Error(`${isTakeoutReturn ? '재입고할 반출' : '복귀할 이관'} 박스를 선택해주세요.`);
  }

  const timezone = Session.getScriptTimeZone() || 'Asia/Seoul';
  const now = new Date();
  const returnedAt = Utilities.formatDate(now, timezone, 'yyyy-MM-dd HH:mm:ss');
  const boxSheet = getSheetByNameOrId_(CONFIG.SHEETS.BOX_DB, CONFIG.SHEET_IDS.BOX_DB, '박스관리 DB');
  const stockSheet = getSheetByNameOrId_(CONFIG.SHEETS.STOCK_DB, CONFIG.SHEET_IDS.STOCK_DB, '재고 DB');
  ensureBoxDbShippingInspectionHeaders_(boxSheet);
  const result = returnTransferredInventoryBoxRows_(boxSheet, managementId, {
    productId: payload.productId || payload['제품ID'] || payload['제품 ID'],
    productName: payload.productName || payload['제품명'],
    clientName: payload.clientName || payload['업체명'] || payload['거래처명'],
    batch: payload.batch || payload['차수'],
    finalProcess: payload.finalProcess || payload['최종공정'] || payload['최종 공정'],
    targetStatus,
    storage,
    returner,
    returnedAt,
    selectedBoxNumbers,
    returnMode,
    sourceLabel,
    actionLabel
  });
  const updatedStockRows = updateReturnedTransferStockRows_(stockSheet, managementId, result.finalStatus, storage, {
    productId: payload.productId || payload['제품ID'] || payload['제품 ID'],
    productName: payload.productName || payload['제품명'],
    clientName: payload.clientName || payload['업체명'] || payload['거래처명'],
    batch: payload.batch || payload['차수'],
    finalProcess: payload.finalProcess || payload['최종공정'] || payload['최종 공정'],
    returnedAt
  });
  SpreadsheetApp.flush();

  return {
    managementId,
    status: result.finalStatus,
    returnStatus: targetStatus,
    returnMode,
    storage,
    returnedAt,
    returnedBoxes: result.returnedBoxes,
    updatedBoxRows: result.updatedRows,
    updatedStockRows
  };
}

function updateReturnedTransferStockRows_(sheet, managementId, status, storage, data = {}) {
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['관리 ID', '상태']) || findHeaderRow_(values, ['관리ID', '상태']);

  if (!headerInfo) {
    throw new Error(`${sheet.getName()} 시트의 헤더를 찾을 수 없습니다.`);
  }

  const indexes = indexHeaders_(headerInfo.headers);
  const managementIndex = findHeaderIndex_(indexes, ['관리 ID', '관리ID']);
  const statusIndex = findHeaderIndex_(indexes, ['상태']);
  const storageIndex = findHeaderIndex_(indexes, ['보관위치', '보관 위치', '보관 장소']);
  const shippingUpdatedAtIndex = findHeaderIndex_(indexes, ['출고 수정일시', '출고수정일시']);

  if (managementIndex < 0 || statusIndex < 0 || storageIndex < 0) {
    throw new Error(`${sheet.getName()} 시트에서 관리 ID, 상태 또는 보관 위치 컬럼을 찾을 수 없습니다.`);
  }

  let updatedRows = 0;

  for (let rowIndex = headerInfo.rowIndex + 1; rowIndex < values.length; rowIndex += 1) {
    if (!isMatchingInventoryRow_(values[rowIndex], indexes, ['관리 ID', '관리ID'], managementId, data)) {
      continue;
    }

    sheet.getRange(rowIndex + 1, statusIndex + 1).setValue(status);
    sheet.getRange(rowIndex + 1, storageIndex + 1).setValue(storage);
    if (shippingUpdatedAtIndex >= 0 && data.returnedAt) {
      sheet.getRange(rowIndex + 1, shippingUpdatedAtIndex + 1).setValue(data.returnedAt);
    }
    updatedRows += 1;
  }

  return updatedRows;
}

function returnTransferredInventoryBoxRows_(sheet, managementId, data) {
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['관리ID', '제품명']) || findHeaderRow_(values, ['관리 ID', '제품명']);

  if (!headerInfo) {
    throw new Error(`${sheet.getName()} 시트의 헤더를 찾을 수 없습니다.`);
  }

  const indexes = indexHeaders_(headerInfo.headers);
  const statusIndex = findHeaderIndex_(indexes, ['상태', '재고 상태']);
  const currentQuantityIndex = findHeaderIndex_(indexes, ['현재 수량', '현재수량']);
  const sequenceIndex = findHeaderIndex_(indexes, ['박스순번', '박스 순번', '박스 번호']);
  const storageIndex = findHeaderIndex_(indexes, ['보관위치', '보관 위치', '보관 장소']);
  const noteIndex = findHeaderIndex_(indexes, ['비고', '메모', '참고']);
  const shippingTypeIndex = findShippingTypeHeaderIndex_(indexes);
  const shippingDateIndex = findHeaderIndex_(indexes, ['출고일']);
  const shippingTimeIndex = findHeaderIndex_(indexes, ['출고시간']);
  const shipperIndex = findHeaderIndex_(indexes, ['출고자']);

  if (statusIndex < 0 || currentQuantityIndex < 0 || sequenceIndex < 0 || shippingTypeIndex < 0) {
    throw new Error(`${sheet.getName()} 시트에서 ${data.actionLabel || '이관 복귀'}에 필요한 컬럼을 찾을 수 없습니다.`);
  }

  let updatedRows = 0;
  const returnedBoxes = [];
  const selectedMatches = new Set();

  for (let rowIndex = headerInfo.rowIndex + 1; rowIndex < values.length; rowIndex += 1) {
    if (!isMatchingTransferReturnRow_(values[rowIndex], indexes, managementId, data)) {
      continue;
    }

    const sequence = displayQuantityToNumber_(values[rowIndex][sequenceIndex]);
    if (!data.selectedBoxNumbers.has(sequence)) {
      continue;
    }

    const rowStatus = normalizeStockStatusText_(values[rowIndex][statusIndex]);
    const shippingType = String(values[rowIndex][shippingTypeIndex] || '').trim();
    const currentQuantity = displayQuantityToNumber_(values[rowIndex][currentQuantityIndex]);

    const isMatchingShippingType = data.returnMode === 'takeout'
      ? /^반출(?:\s*\(|$)/.test(shippingType)
      : /^이관(?:\s*\(|$)/.test(shippingType);
    if (rowStatus !== '출고완료' || !isMatchingShippingType) {
      continue;
    }

    if (currentQuantity <= 0) {
      throw new Error(`${sequence}번 박스의 현재 수량이 0이라 ${data.returnMode === 'takeout' ? '재입고' : '복귀'}할 수 없습니다.`);
    }

    const transferCompany = extractTransferCompanyFromShippingType_(shippingType)
      || extractTransferCompanyFromNote_(noteIndex >= 0 ? values[rowIndex][noteIndex] : '');
    const shippingDate = shippingDateIndex >= 0 ? String(values[rowIndex][shippingDateIndex] || '').trim() : '';
    const shippingTime = shippingTimeIndex >= 0 ? String(values[rowIndex][shippingTimeIndex] || '').trim() : '';
    const previousShipper = shipperIndex >= 0 ? String(values[rowIndex][shipperIndex] || '').trim() : '';
    const previousNote = noteIndex >= 0 ? String(values[rowIndex][noteIndex] || '').trim() : '';
    const auditNote = buildTransferReturnAuditNote_({
      previousNote,
      transferCompany,
      shippingDate,
      shippingTime,
      previousShipper,
      returnedAt: data.returnedAt,
      returner: data.returner,
      targetStatus: data.targetStatus,
      storage: data.storage,
      sequence,
      returnMode: data.returnMode
    });

    setSheetCellByHeader_(sheet, rowIndex, indexes, ['상태', '재고 상태'], data.targetStatus);
    setSheetCellByHeader_(sheet, rowIndex, indexes, ['보관위치', '보관 위치', '보관 장소'], data.storage);
    setSheetCellByHeader_(sheet, rowIndex, indexes, ['출고 수정일시', '출고수정일시'], data.returnedAt);
    setSheetCellByHeader_(sheet, rowIndex, indexes, ['출고유형', '출고 유형', '출고타입', '출고 타입', '출고구분', '출고 구분'], '');
    setSheetCellByHeader_(sheet, rowIndex, indexes, ['출고일'], '');
    setSheetCellByHeader_(sheet, rowIndex, indexes, ['출고시간'], '');
    setSheetCellByHeader_(sheet, rowIndex, indexes, ['출고자'], '');
    setSheetCellByHeader_(sheet, rowIndex, indexes, ['출고 검수일', '검수일'], '');
    setSheetCellByHeader_(sheet, rowIndex, indexes, ['출고 검수시간', '검수시간'], '');
    setSheetCellByHeader_(sheet, rowIndex, indexes, ['출고 검수자', '검수자'], '');
    setSheetCellByHeader_(sheet, rowIndex, indexes, ['출고 검수 수량', '출고검수수량', '검수수량'], '');
    setSheetCellByHeader_(sheet, rowIndex, indexes, ['불량 수량', '불량수량'], '');
    setSheetCellByHeader_(sheet, rowIndex, indexes, ['불량 사유', '불량사유', '불량내역'], '');
    setSheetCellByHeader_(sheet, rowIndex, indexes, ['불량률'], '');
    setSheetCellByHeader_(sheet, rowIndex, indexes, ['불량 사진', '불량사진', '불량 사진 URL', '불량사진 URL'], '');
    setSheetCellByHeader_(sheet, rowIndex, indexes, ['비고', '메모', '참고'], auditNote);

    values[rowIndex][statusIndex] = data.targetStatus;
    values[rowIndex][shippingTypeIndex] = '';
    if (storageIndex >= 0) {
      values[rowIndex][storageIndex] = data.storage;
    }
    selectedMatches.add(sequence);
    returnedBoxes.push({
      number: sequence,
      quantity: currentQuantity,
      transferCompany,
      previousShippingDate: shippingDate,
      previousShippingTime: shippingTime
    });
    updatedRows += 1;
  }

  const missingBoxes = Array.from(data.selectedBoxNumbers).filter((number) => !selectedMatches.has(number));
  if (missingBoxes.length) {
    throw new Error(`${data.sourceLabel || '이관'} 완료 상태가 아닌 박스가 포함되어 있습니다: ${missingBoxes.join(', ')}번`);
  }

  const statusSummary = summarizeInventoryRowStatuses_(values, headerInfo, indexes, managementId, data);

  return {
    updatedRows,
    returnedBoxes,
    finalStatus: resolveInventoryAggregateStatus_(statusSummary)
  };
}

function isMatchingTransferReturnRow_(row, indexes, managementId, data) {
  return isMatchingInventoryRow_(row, indexes, ['관리ID', '관리 ID'], managementId, {
    productId: data.productId,
    productName: data.productName,
    clientName: data.clientName,
    batch: data.batch,
    finalProcess: data.finalProcess
  });
}

function summarizeInventoryRowStatuses_(values, headerInfo, indexes, managementId, data) {
  const statusIndex = findHeaderIndex_(indexes, ['상태', '재고 상태']);
  const currentQuantityIndex = findHeaderIndex_(indexes, ['현재 수량', '현재수량']);
  const counts = {
    active: 0,
    shipped: 0,
    pending: 0,
    hold: 0,
    stored: 0
  };

  for (let rowIndex = headerInfo.rowIndex + 1; rowIndex < values.length; rowIndex += 1) {
    if (!isMatchingTransferReturnRow_(values[rowIndex], indexes, managementId, data)) {
      continue;
    }

    const quantity = currentQuantityIndex >= 0 ? displayQuantityToNumber_(values[rowIndex][currentQuantityIndex]) : 0;
    const status = statusIndex >= 0 ? normalizeStockStatusText_(values[rowIndex][statusIndex]) : '보관';
    if (quantity <= 0 || status === '폐기') {
      continue;
    }
    if (status === '출고완료') {
      counts.shipped += 1;
      continue;
    }

    counts.active += 1;
    if (status === '출고대기' || status === '검수완료') {
      counts.pending += 1;
    } else if (status === '보류') {
      counts.hold += 1;
    } else {
      counts.stored += 1;
    }
  }

  return counts;
}

function resolveInventoryAggregateStatus_(counts) {
  if (counts.active > 0 && counts.shipped > 0) {
    return '일부 출고';
  }
  if (counts.active === 0 && counts.shipped > 0) {
    return '출고완료';
  }
  if (counts.pending > 0) {
    return '출고대기';
  }
  if (counts.hold > 0) {
    return '보류';
  }
  return '보관';
}

function buildTransferReturnAuditNote_(data) {
  const previousNote = String(data.previousNote || '').trim();
  const previous = previousNote && previousNote !== '-' ? `${previousNote}\n` : '';
  const outboundAt = [data.shippingDate, data.shippingTime].filter(Boolean).join(' ') || '-';
  const previousShipper = data.previousShipper || '-';
  if (data.returnMode === 'takeout') {
    return `${previous}[재입고 ${data.returnedAt}] ${data.sequence}번 박스 · 반출 ${outboundAt} · 반출자 ${previousShipper} · 재입고자 ${data.returner} · ${data.targetStatus} · 보관위치 ${data.storage}`;
  }
  const transferCompany = data.transferCompany || '-';
  return `${previous}[이관 복귀 ${data.returnedAt}] ${data.sequence}번 박스 · 이관처 ${transferCompany} · 이관 ${outboundAt} · 이관자 ${previousShipper} · 복귀자 ${data.returner} · ${data.targetStatus} · 보관위치 ${data.storage}`;
}

function updateShippingStatusBoxRows_(sheet, managementId, data) {
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['관리ID', '제품명']) || findHeaderRow_(values, ['관리 ID', '제품명']);

  if (!headerInfo) {
    throw new Error(`${sheet.getName()} 시트의 헤더를 찾을 수 없습니다.`);
  }

  const indexes = indexHeaders_(headerInfo.headers);
  const managementIndex = findHeaderIndex_(indexes, ['관리ID', '관리 ID']);
  const statusIndex = findHeaderIndex_(indexes, ['상태', '재고 상태']);
  const currentQuantityIndex = findHeaderIndex_(indexes, ['현재 수량', '현재수량']);
  const sequenceIndex = findHeaderIndex_(indexes, ['박스순번', '박스 순번', '박스 번호']);
  const boxIdIndex = findHeaderIndex_(indexes, ['박스ID', '박스 ID']);
  const shippingTypeIndex = findShippingTypeHeaderIndex_(indexes);
  const selectedBoxNumbers = new Set(
    (data.selectedBoxes || [])
      .map((value) => Number(value))
      .filter((value) => Number.isFinite(value) && value > 0)
  );
  const selectedBoxIds = new Set(
    (data.selectedBoxIds || [])
      .map((value) => normalizeInventoryIdentityPart_(value))
      .filter(Boolean)
  );
  const allowedSourceStatuses = new Set(
    (Array.isArray(data.allowedSourceStatuses) ? data.allowedSourceStatuses : [])
      .map((value) => normalizeStockStatusText_(value))
      .filter(Boolean)
  );
  const selectedBoxQuantityMap = buildBoxQuantityMap_(data.boxQuantities || data.selectedBoxQuantities);
  const requiresSelectedBoxes = ['보관', '출고대기', '출고대기(검수완료)', '검수완료', '출고완료'].includes(data.status);

  if (managementIndex < 0) {
    throw new Error(`${sheet.getName()} 시트에서 관리 ID 컬럼을 찾을 수 없습니다.`);
  }

  if (requiresSelectedBoxes && !selectedBoxNumbers.size && !selectedBoxIds.size) {
    throw new Error('처리할 박스가 없습니다. 박스관리 DB의 박스별 상태를 확인해주세요.');
  }

  if (data.status === '출고완료' && shippingTypeIndex < 0) {
    throw new Error(`${sheet.getName()} 시트에서 출고유형 컬럼을 찾을 수 없습니다.`);
  }

  let updatedRows = 0;
  let remainingActiveRows = 0;
  let remainingShippedRows = 0;
  const remainingStatusCounts = {};
  let matchedBoxNumber = 0;
  let wroteAutoInspectionMetric = false;
  let matchedManagementRows = 0;
  let matchedSelectedRows = 0;
  let matchedAlreadyShippedRows = 0;

  for (let rowIndex = headerInfo.rowIndex + 1; rowIndex < values.length; rowIndex += 1) {
    const row = values[rowIndex].slice(0, headerInfo.headers.length);
    const rowBoxId = boxIdIndex >= 0 ? String(row[boxIdIndex] || '').trim() : '';
    const normalizedRowBoxId = normalizeInventoryIdentityPart_(rowBoxId);
    const isDirectBoxIdMatch = Boolean(normalizedRowBoxId && selectedBoxIds.has(normalizedRowBoxId));
    const rowManagementId = String(pickCell_(row, indexes, ['관리ID', '관리 ID']) || '').trim();
    const isSameManagementId = rowManagementId === managementId;
    const isIdentityMatch = isMatchingInventoryRow_(row, indexes, ['관리ID', '관리 ID'], managementId, data);
    const canUseBoxIdScope = selectedBoxIds.size > 0 && (isSameManagementId || isDirectBoxIdMatch);

    if (isSameManagementId) {
      matchedManagementRows += 1;
    }

    if (!isIdentityMatch && !canUseBoxIdScope) {
      continue;
    }

    matchedBoxNumber += 1;
    const sequence = sequenceIndex >= 0 ? displayQuantityToNumber_(row[sequenceIndex]) : matchedBoxNumber;
    const rawRowStatus = statusIndex >= 0 ? String(row[statusIndex] || '').trim() : '';
    let rowStatus = statusIndex >= 0 ? normalizeStockStatusText_(row[statusIndex]) : '보관';
    const inventoryCategory = String(pickCell_(row, indexes, ['재고 구분', '재고구분']) || '').trim();
    const isProtectedInventory = data.protectClassifiedInventory === true
      && (inventoryCategory === '자사재고' || /사출|인쇄/.test(`${inventoryCategory} ${rawRowStatus}`));
    const isAlreadyShipped = /출고완료/.test(rowStatus);
    // A box ID identifies the exact row. Sequence numbers are only a fallback
    // for legacy rows that do not send box IDs.
    const isSelectedBox = selectedBoxIds.size > 0
      ? isDirectBoxIdMatch || (!normalizedRowBoxId && selectedBoxNumbers.has(sequence))
      : selectedBoxNumbers.has(sequence);
    if (isSelectedBox) {
      matchedSelectedRows += 1;
      if (isAlreadyShipped) {
        matchedAlreadyShippedRows += 1;
      }
    }
    const forceCompleteShipping = data.forceCompleteShipping === true;
    const canCancelCompleted = data.status === '보관'
      && data.allowCancelCompleted === true
      && isSelectedBox
      && isAlreadyShipped;
    const canCompleteShipping = data.status === '출고완료'
      && isSelectedBox
      && (
        forceCompleteShipping
          ? !isAlreadyShipped
            && !/폐기/.test(rowStatus)
            && !isProtectedInventory
            && (!allowedSourceStatuses.size || allowedSourceStatuses.has(rowStatus))
          : isShippingCompletionReadyBoxRow_(row, indexes, rawRowStatus)
      );
    const shouldUpdate = data.status === '출고완료'
      ? canCompleteShipping
      : isSelectedBox && (!isAlreadyShipped || canCancelCompleted);
    const currentQuantity = currentQuantityIndex >= 0 ? displayQuantityToNumber_(row[currentQuantityIndex]) : 0;

    if (shouldUpdate) {
      const adjustedQuantity = selectedBoxQuantityMap[sequence];
      const shouldPersistSelectedQuantity = ['출고대기', '출고완료'].includes(data.status)
        && currentQuantityIndex >= 0
        && Number.isInteger(adjustedQuantity)
        && adjustedQuantity >= 0;
      if (shouldPersistSelectedQuantity) {
        row[currentQuantityIndex] = formatEa_(adjustedQuantity);
      }
      rowStatus = data.status;
      const persistedStatus = data.status === '출고완료' && data.persistedCompleteStatus
        ? data.persistedCompleteStatus
        : data.status;
      setRowValue_(row, indexes, ['상태', '재고 상태'], persistedStatus);

      if (data.status === '출고완료') {
        row[shippingTypeIndex] = data.shippingType;
        setRowValue_(row, indexes, ['출고일'], data.shippingDate);
        setRowValue_(row, indexes, ['출고시간'], data.shippingTime);
        setRowValue_(row, indexes, ['출고자'], data.shipper);
        if (data.shippingUpdatedAt) {
          setRowValue_(row, indexes, ['출고 수정일시', '출고수정일시'], data.shippingUpdatedAt);
        }
        if (data.inventoryAdjustment === true) {
          const previousNote = String(pickCell_(row, indexes, ['비고', '메모', '참고']) || '').trim();
          const notePrefix = previousNote && previousNote !== '-' ? `${previousNote}\n` : '';
          const adjustmentNote = String(data.note || '').trim();
          const noteSuffix = adjustmentNote ? ` · 비고 ${adjustmentNote}` : '';
          setRowValue_(
            row,
            indexes,
            ['비고', '메모', '참고'],
            `${notePrefix}[재고조정 ${data.shippingUpdatedAt}] ${sequence}번 박스 · ${formatEa_(adjustedQuantity)} · 조정자 ${data.shipper}${noteSuffix}`
          );
        }
        if (data.defectPhotoFolderUrl && data.defectPhotoFolderUrl !== '-') {
          const existingDefectPhotoUrls = pickCell_(row, indexes, ['불량 사진', '불량사진', '불량 사진 URL', '불량사진 URL']);
          setRowValue_(
            row,
            indexes,
            ['불량 사진', '불량사진', '불량 사진 URL', '불량사진 URL'],
            mergeAttachmentUrls_(existingDefectPhotoUrls, data.defectPhotoFolderUrl)
          );
        }

        if (data.autoShippingInspection === true) {
          const payloadInspectionQuantity = displayQuantityToNumber_(data.inspectionQuantity);
          const shouldWriteInspectionMetric = !wroteAutoInspectionMetric;
          const inspectionQuantity = shouldWriteInspectionMetric
            ? payloadInspectionQuantity > 0
              ? formatEa_(payloadInspectionQuantity)
              : currentQuantity > 0 ? formatEa_(currentQuantity) : '-'
            : '';
          setRowValue_(row, indexes, ['출고 검수일', '검수일'], data.inspectionDate);
          setRowValue_(row, indexes, ['출고 검수시간', '검수시간'], data.inspectionTime);
          setRowValue_(row, indexes, ['출고 검수자', '검수자'], data.inspector);
          setRowValue_(row, indexes, ['출고 검수 수량', '출고검수수량', '검수수량'], inspectionQuantity);
          setRowValue_(row, indexes, ['불량 수량', '불량수량'], shouldWriteInspectionMetric ? formatEa_(displayQuantityToNumber_(data.defectQuantity)) : '');
          setRowValue_(row, indexes, ['불량 사유', '불량사유', '불량내역'], data.defectReason || '양호');
          setRowValue_(row, indexes, ['불량률'], shouldWriteInspectionMetric ? data.defectRate || '0%' : '');
          wroteAutoInspectionMetric = true;
        }
      } else if (data.status === '검수완료' || data.status === '보관') {
        if (shippingTypeIndex >= 0) {
          row[shippingTypeIndex] = '';
        }
        setRowValue_(row, indexes, ['출고일'], '');
        setRowValue_(row, indexes, ['출고시간'], '');
        setRowValue_(row, indexes, ['출고자'], '');
        if (data.status === '보관') {
          setRowValue_(row, indexes, ['출고 검수일', '검수일'], '');
          setRowValue_(row, indexes, ['출고 검수시간', '검수시간'], '');
          setRowValue_(row, indexes, ['출고 검수자', '검수자'], '');
          setRowValue_(row, indexes, ['출고 검수 수량', '출고검수수량', '검수수량'], '');
          setRowValue_(row, indexes, ['불량 수량', '불량수량'], '');
          setRowValue_(row, indexes, ['불량 사유', '불량사유', '불량내역'], '');
          setRowValue_(row, indexes, ['불량률'], '');
          setRowValue_(row, indexes, ['불량 사진', '불량사진', '불량 사진 URL', '불량사진 URL'], '');
        }
      }

      sheet.getRange(rowIndex + 1, 1, 1, headerInfo.headers.length).setValues([row]);
      updatedRows += 1;
    }

    if (!/출고완료|폐기/.test(rowStatus)
      && (currentQuantity > 0 || ['출고대기', '검수완료', '보류'].includes(rowStatus))) {
      remainingActiveRows += 1;
      const normalizedStatus = rowStatus || '보관';
      remainingStatusCounts[normalizedStatus] = (remainingStatusCounts[normalizedStatus] || 0) + 1;
    }
    if (/출고완료/.test(rowStatus)) {
      remainingShippedRows += 1;
    }
  }

  if (!updatedRows) {
    if (!matchedManagementRows) {
      throw new Error(`박스관리 DB에서 관리 ID ${managementId}를 찾을 수 없습니다.`);
    }
    if (!matchedSelectedRows) {
      throw new Error('선택한 박스 정보가 최신 서버 정보와 다릅니다. 목록을 새로고침한 후 다시 선택해주세요.');
    }
    if (matchedAlreadyShippedRows === matchedSelectedRows) {
      throw new Error('선택한 박스는 이미 출고완료 상태입니다. 먼저 출고 취소한 뒤 새로고침 후 다시 출고해주세요.');
    }
    throw new Error('현재 상태에서 변경할 수 있는 박스가 없습니다. 목록을 새로고침한 후 다시 확인해주세요.');
  }

  return {
    updatedRows,
    remainingActiveRows,
    remainingShippedRows,
    remainingStatusCounts
  };
}

function isShippingCompletionReadyBoxRow_(row, indexes, rawStatus) {
  const statusText = String(rawStatus || '').replace(/\s+/g, '');
  const hasExplicitShippingReadyStatus = statusText.includes('출고대기');
  const isLegacyInspectedStatus = statusText.includes('검수완료');
  const inspectionDate = pickCell_(row, indexes, ['출고 검수일', '검수일']);
  const inspectionTime = pickCell_(row, indexes, ['출고 검수시간', '검수시간']);
  const inspector = pickCell_(row, indexes, ['출고 검수자', '검수자']);
  const inspectionQuantity = displayQuantityToNumber_(pickCell_(row, indexes, ['출고 검수 수량', '출고검수수량', '검수수량']));
  const hasShippingInspection = Boolean(
    (inspectionDate && inspectionDate !== '-')
    || (inspectionTime && inspectionTime !== '-')
    || (inspector && inspector !== '-')
    || inspectionQuantity > 0
  );

  return hasExplicitShippingReadyStatus || (isLegacyInspectedStatus && hasShippingInspection);
}

function findShippingTypeHeaderIndex_(indexes) {
  const directIndex = findHeaderIndex_(indexes, ['출고유형', '출고 유형', '출고타입', '출고 타입', '출고구분', '출고 구분']);

  if (directIndex >= 0) {
    return directIndex;
  }

  const workerIndex = findHeaderIndex_(indexes, ['작업자']);
  const shippingDateIndex = findHeaderIndex_(indexes, ['출고일']);

  if (workerIndex >= 0 && shippingDateIndex === workerIndex + 2) {
    return workerIndex + 1;
  }

  if (shippingDateIndex > 0) {
    return shippingDateIndex - 1;
  }

  return -1;
}

function extractTransferCompanyFromNote_(note) {
  const text = String(note || '').trim();
  const match = text.match(/이관\s*업체\s*:\s*([^,\n]+)/);
  return match ? match[1].trim() : '';
}

function extractTransferCompanyFromShippingType_(shippingType) {
  const text = String(shippingType || '').trim();
  const match = text.match(/^이관\s*\(([^)]+)\)$/);
  return match ? match[1].trim() : '';
}

function updateStockStatusRows_(sheet, managementId, status, data = {}) {
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['관리 ID', '상태']) || findHeaderRow_(values, ['관리ID', '상태']);

  if (!headerInfo) {
    throw new Error(`${sheet.getName()} 시트의 헤더를 찾을 수 없습니다.`);
  }

  const indexes = indexHeaders_(headerInfo.headers);
  const managementIndex = findHeaderIndex_(indexes, ['관리 ID', '관리ID']);
  const statusIndex = findHeaderIndex_(indexes, ['상태']);

  if (managementIndex < 0 || statusIndex < 0) {
    throw new Error(`${sheet.getName()} 시트에서 관리 ID 또는 상태 컬럼을 찾을 수 없습니다.`);
  }

  let updatedRows = 0;

  for (let rowIndex = headerInfo.rowIndex + 1; rowIndex < values.length; rowIndex += 1) {
    if (!isMatchingInventoryRow_(values[rowIndex], indexes, ['관리 ID', '관리ID'], managementId, data)) {
      continue;
    }

    sheet.getRange(rowIndex + 1, statusIndex + 1).setValue(status);
    updatedRows += 1;
  }

  return updatedRows;
}

function setSheetCellByHeader_(sheet, rowIndex, indexes, names, value) {
  const columnIndex = findHeaderIndex_(indexes, names);

  if (columnIndex >= 0) {
    sheet.getRange(rowIndex + 1, columnIndex + 1).setValue(value);
  }
}

function getOrCreateDriveFolderPath_(rootFolder, folderNames) {
  const names = folderNames.map(sanitizeDriveName_);
  if (!names.length) return rootFolder;
  let cache = null, keys = [], cached = {};
  let parent = rootFolder, start = 0;
  try {
    const rootId = rootFolder.getId();
    keys = names.map((_, index) => 'drive-folder:v2:' + Utilities.base64EncodeWebSafe(
      Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify([rootId, names.slice(0, index + 1)]))
    ));
    cache = CacheService.getScriptCache();
    cached = typeof cache.getAll === 'function' ? cache.getAll(keys) : Object.fromEntries(keys.map(key => [key, cache.get(key)]));
    // Reuse the longest valid prefix, including the shared date folder for a new client.
    for (let index = names.length - 1; index >= 0; index -= 1) {
      if (!cached[keys[index]]) continue;
      try {
        const folder = DriveApp.getFolderById(cached[keys[index]]);
        if (!folder.isTrashed() && folder.getName() === names[index]) { parent = folder; start = index + 1; break; }
      } catch (_) {}
      cache.remove(keys[index]);
    }
  } catch (_) { cache = null; parent = rootFolder; start = 0; }
  const discovered = {};
  for (let index = start; index < names.length; index += 1) {
    const folders = parent.getFoldersByName(names[index]);
    parent = folders.hasNext() ? folders.next() : parent.createFolder(names[index]);
    if (cache && keys[index]) discovered[keys[index]] = parent.getId();
  }
  if (cache && Object.keys(discovered).length) {
    try {
      if (typeof cache.putAll === 'function') cache.putAll(discovered, 21600);
      else Object.entries(discovered).forEach(([key, value]) => cache.put(key, value, 21600));
    } catch (_) {}
  }
  return parent;
}

function sanitizeDriveName_(value) {
  const name = String(value || '').trim().replace(/[\\/:*?"<>|#{}\[\]]/g, ' ').replace(/\s+/g, ' ');
  return name || '-';
}

function getFileExtension_(fileName, mimeType) {
  const name = String(fileName || '').trim();
  const match = name.match(/(\.[A-Za-z0-9]{1,8})$/);

  if (match) {
    return match[1].toLowerCase();
  }

  const extensionByMime = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/gif': '.gif',
    'image/webp': '.webp',
    'image/heic': '.heic',
    'image/heif': '.heif'
  };

  return extensionByMime[String(mimeType || '').toLowerCase()] || '';
}

function getOrCreateSheet_(ss, sheetName) {
  return ss.getSheetByName(sheetName) || ss.insertSheet(sheetName);
}

function findHeaderRow_(values, requiredHeaders) {
  for (let rowIndex = 0; rowIndex < values.length; rowIndex += 1) {
    const headers = values[rowIndex].map((cell) => String(cell || '').trim());
    const hasAllHeaders = requiredHeaders.every((header) => headers.includes(header));

    if (hasAllHeaders) {
      return {
        rowIndex,
        headers
      };
    }
  }

  return null;
}

function indexHeaders_(headers) {
  return headers.reduce((indexes, header, index) => {
    const normalized = String(header || '').trim();
    if (normalized) {
      indexes[normalized] = index;
      indexes[normalizeHeaderKey_(normalized)] = index;
    }
    return indexes;
  }, {});
}

function normalizeHeaderKey_(value) {
  return String(value || '')
    .replace(/[\s\u200B-\u200D\uFEFF]/g, '')
    .trim();
}

function pickCell_(row, indexes, names) {
  const index = findHeaderIndex_(indexes, names);
  return index >= 0 ? String(row[index] || '').trim() : '';
}

function pickCellLinkOrValue_(row, richRow, indexes, names) {
  const index = findHeaderIndex_(indexes, names);

  if (index < 0) {
    return '';
  }

  const linkUrl = getRichTextLinkUrl_(richRow[index]);
  if (linkUrl) {
    return linkUrl;
  }

  return String(row[index] || '').trim();
}

function setRowValue_(row, indexes, names, value) {
  const index = findHeaderIndex_(indexes, names);
  if (index >= 0) {
    row[index] = value;
  }
}

function mergeAttachmentUrls_(...values) {
  const urls = [];
  values.forEach((value) => {
    String(value || '')
      .split(/\s+/)
      .map((url) => url.trim())
      .filter((url) => url && url !== '-')
      .forEach((url) => {
        if (!urls.includes(url)) {
          urls.push(url);
        }
      });
  });
  return urls.join(' ') || '-';
}

function setStockDbAttachmentLinks_(sheet, rowNumber, indexes, record) {
  setLinkedCell_(sheet, rowNumber, indexes, ['거래명세표', '거래명세서'], record.invoiceFileUrl, '📁 링크');
  setLinkedCell_(sheet, rowNumber, indexes, ['불량 사진', '불량사진', '불량 사진 URL', '불량사진 URL'], record.defectPhotoUrls, '📁 링크');
}

function setLinkedCell_(sheet, rowNumber, indexes, names, url, label) {
  const index = findHeaderIndex_(indexes, names);

  if (index < 0) {
    return;
  }

  const range = sheet.getRange(rowNumber, index + 1);
  const normalizedUrl = String(url || '').trim();

  if (!normalizedUrl || normalizedUrl === '-') {
    range.setValue('-');
    return;
  }

  const richText = SpreadsheetApp.newRichTextValue()
    .setText(label || '링크')
    .setLinkUrl(normalizedUrl)
    .build();

  range.setRichTextValue(richText);
}

function getRichTextLinkUrl_(richTextValue) {
  if (!richTextValue) {
    return '';
  }

  const directUrl = richTextValue.getLinkUrl && richTextValue.getLinkUrl();
  if (directUrl) {
    return directUrl;
  }

  const runs = richTextValue.getRuns ? richTextValue.getRuns() : [];
  for (let i = 0; i < runs.length; i += 1) {
    const url = runs[i].getLinkUrl && runs[i].getLinkUrl();
    if (url) {
      return url;
    }
  }

  return '';
}

function getDriveFolderUrlFromLinks_(value) {
  const text = String(value || '').trim();

  if (!text || text === '-') {
    return '';
  }

  const folderMatch = text.match(/https:\/\/drive\.google\.com\/drive\/folders\/[A-Za-z0-9_-]+/);
  if (folderMatch) {
    return folderMatch[0];
  }

  const fileIds = [];
  const filePathRegex = /\/file\/d\/([A-Za-z0-9_-]+)/g;
  const queryIdRegex = /[?&]id=([A-Za-z0-9_-]+)/g;
  let match;

  while ((match = filePathRegex.exec(text)) !== null) {
    fileIds.push(match[1]);
  }

  while ((match = queryIdRegex.exec(text)) !== null) {
    fileIds.push(match[1]);
  }

  if (!fileIds.length && /^https?:\/\//.test(text)) {
    return text.split(/\s+/)[0];
  }

  for (let i = 0; i < fileIds.length; i += 1) {
    try {
      const parents = DriveApp.getFileById(fileIds[i]).getParents();
      if (parents.hasNext()) {
        return parents.next().getUrl();
      }
    } catch (error) {
      // Keep trying the next URL when a stale or inaccessible file link exists.
    }
  }

  return '';
}

function findHeaderIndex_(indexes, names) {
  for (let i = 0; i < names.length; i += 1) {
    if (Object.prototype.hasOwnProperty.call(indexes, names[i])) {
      return indexes[names[i]];
    }
    const normalizedName = normalizeHeaderKey_(names[i]);
    if (Object.prototype.hasOwnProperty.call(indexes, normalizedName)) {
      return indexes[normalizedName];
    }
  }
  return -1;
}

function makeClientProductId_(clientName, values, indexes) {
  const clientCode = makeClientCode_(clientName);
  const productIdIndex = findHeaderIndex_(indexes, ['제품 ID', '제품ID']);
  let maxSequence = 0;

  if (productIdIndex >= 0) {
    values.forEach((row) => {
      const productId = String(row[productIdIndex] || '').trim();
      const match = productId.match(new RegExp(`^${clientCode}-(\\d+)$`));
      if (match) {
        maxSequence = Math.max(maxSequence, Number(match[1]));
      }
    });
  }

  return `${clientCode}-${String(maxSequence + 1).padStart(4, '0')}`;
}

function makeClientCode_(clientName) {
  const name = String(clientName || '').replace(/\s+/g, '');
  const knownCodes = {
    '아이원(아이텍)': 'ION',
    '(주)리치코스': 'RCS',
    '(주)장업시스템': 'JUS',
    '(주)ANP': 'ANP',
    '(주)정훈': 'JH',
    '(주)케이알': 'KR',
    '(주)코스엔텍': 'CNT',
    '(주)금호ENG': 'KHE',
    '뉴파트너스': 'NP',
    '필림텍': 'PLT',
    '필립텍': 'PLT',
    '이루팩': 'IRP',
    '(주)디엠': 'DM',
    '보경': 'BK',
    'CPI': 'CPI',
    '더승진(2공장)': 'SJ2',
    'SJ패키지': 'SJP',
    '명신코스텍': 'MSK'
  };

  if (knownCodes[name]) {
    return knownCodes[name];
  }

  const asciiCode = name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 3).toUpperCase();
  if (asciiCode) {
    return asciiCode.padEnd(3, 'X');
  }

  const koreanSeed = Array.from(name.replace(/\(주\)|주식회사|[()]/g, '')).slice(0, 3);
  const numericCode = koreanSeed
    .map((letter) => letter.charCodeAt(0).toString(36).slice(-1).toUpperCase())
    .join('');

  return (numericCode || 'PRD').padEnd(3, 'X').slice(0, 3);
}

function readDisplayRowsByHeaders_(sheet, requiredHeaders, options) {
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, requiredHeaders);

  if (!headerInfo) {
    return {
      headers: [],
      rows: []
    };
  }

  const includeSheetRowNumber = Boolean(options && options.includeSheetRowNumber);
  const rows = values.slice(headerInfo.rowIndex + 1)
    .map((row, offset) => ({ row, sheetRowNumber: headerInfo.rowIndex + offset + 2 }))
    .filter(({ row }) => row.some((cell) => String(cell || '').trim()))
    .map(({ row, sheetRowNumber }) => {
      const item = headerInfo.headers.reduce((record, header, index) => {
        const normalizedHeader = String(header || '').trim();

        if (normalizedHeader) {
          record[normalizedHeader] = String(row[index] || '').trim();
        }

        return record;
      }, {});

      if (includeSheetRowNumber) {
        item.__sheetRowNumber = sheetRowNumber;
      }

      return item;
    });

  return {
    headers: headerInfo.headers,
    rows
  };
}

function readRichColumnLinksBySheetRows_(sheet, sheetRowNumbers, columnIndex) {
  if (columnIndex < 0) {
    return {};
  }

  const rowNumbers = Array.from(new Set(
    (sheetRowNumbers || [])
      .map((value) => Number(value))
      .filter((value) => Number.isInteger(value) && value > 0)
  )).sort((left, right) => left - right);
  const result = {};

  if (!rowNumbers.length) {
    return result;
  }

  const groups = [];
  let groupStart = rowNumbers[0];
  let previousRow = rowNumbers[0];

  for (let index = 1; index < rowNumbers.length; index += 1) {
    const currentRow = rowNumbers[index];

    if (currentRow !== previousRow + 1) {
      groups.push({ start: groupStart, end: previousRow });
      groupStart = currentRow;
    }

    previousRow = currentRow;
  }

  groups.push({ start: groupStart, end: previousRow });
  groups.forEach(({ start, end }) => {
    const richValues = sheet.getRange(start, columnIndex + 1, end - start + 1, 1).getRichTextValues();
    richValues.forEach((richRow, offset) => {
      const linkUrl = getRichTextLinkUrl_(richRow[0]);
      if (linkUrl) {
        result[start + offset] = linkUrl;
      }
    });
  });

  return result;
}
function buildInventoryProductMap_(productRows) {
  return productRows.reduce((map, row) => {
    const productId = getObjectCell_(row, ['제품 ID', '제품ID']);

    if (productId) {
      map[productId] = {
        productId,
        clientName: getObjectCell_(row, ['업체명', '거래처명']),
        productName: getObjectCell_(row, ['제품명']),
        productImageUrl: getObjectCell_(row, ['제품 이미지', '제품 이미지 URL']),
        productImageUrls: normalizeProductImageUrls_(
          getObjectCell_(row, ['제품 이미지 목록']),
          getObjectCell_(row, ['제품 이미지', '제품 이미지 URL'])
        ),
        orderQuantity: getObjectCell_(row, ['발주량', '주문량']),
        trayQuantity: getObjectCell_(row, ['트레이 수량', '트레이수량']),
        dustRemovalStatus: getObjectCell_(row, ['박가루제거 유무', '박가루 제거 유무']) || '무',
        flameTreatmentStatus: getObjectCell_(row, ['화염처리 유무', '화염 처리 유무']) || '무',
        dueDate: getObjectCell_(row, ['납기일'])
      };
    }

    return map;
  }, {});
}

function getInventoryBoxSummaryForStock_(summaryMap, managementId, productId, productName, storage) {
  const exactKey = getInventoryIdentityKey_(managementId, productId, productName, storage);
  const exactSummary = summaryMap[exactKey];
  const normalizedManagementId = String(managementId || '').trim();
  const normalizedProductId = normalizeInventoryIdentityPart_(productId);
  const normalizedProductName = normalizeInventoryIdentityPart_(productName);
  const matches = Object.keys(summaryMap || {})
    .map((key) => summaryMap[key])
    .filter((summary) => {
      if (!summary || String(summary.managementId || '').trim() !== normalizedManagementId) {
        return false;
      }

      const summaryProductId = normalizeInventoryIdentityPart_(summary.productId);
      const summaryProductName = normalizeInventoryIdentityPart_(summary.productName);
      if (normalizedProductId && summaryProductId) {
        return normalizedProductId === summaryProductId;
      }
      return Boolean(normalizedProductName && summaryProductName === normalizedProductName);
    });

  if (matches.length <= 1) {
    return exactSummary || matches[0] || {};
  }

  return mergeInventoryBoxSummaries_(matches, {
    managementId: normalizedManagementId,
    productId,
    productName
  });
}

function mergeInventoryBoxSummaries_(summaries, identity) {
  const merged = {
    managementId: identity.managementId,
    productId: identity.productId,
    productName: identity.productName,
    boxCount: 0,
    currentQuantity: 0,
    qrGeneratedCount: 0,
    shippingInspectionCount: 0,
    shippingInspectionQuantity: 0,
    shippingDefectQuantity: 0,
    shippingDefectRateTotal: 0,
    shippingDefectRateCount: 0,
    shippingDefectReasonCounts: {},
    defectPhotoUrlCounts: {},
    shippingInspectionDateCounts: {},
    shippingDateCounts: {},
    shippingUpdatedAt: '',
    lastInventoryCheckedAt: '',
    inventoryCheckedBoxCount: 0,
    inventoryAdjustmentBoxCount: 0,
    inventoryAdjustmentQuantity: 0,
    lastInventoryAdjustmentAt: '',
    statusCounts: {},
    storageCounts: {},
    allShippingBoxes: [],
    activeShippingBoxes: [],
    shippedShippingBoxes: [],
    discardedShippingBoxes: [],
    boxes: []
  };

  summaries.forEach((summary) => {
    merged.boxCount += displayQuantityToNumber_(summary.boxCount);
    merged.currentQuantity += displayQuantityToNumber_(summary.currentQuantity);
    merged.qrGeneratedCount += displayQuantityToNumber_(summary.qrGeneratedCount);
    merged.shippingInspectionCount += displayQuantityToNumber_(summary.shippingInspectionCount);
    merged.shippingInspectionQuantity += displayQuantityToNumber_(summary.shippingInspectionQuantity);
    merged.shippingDefectQuantity += displayQuantityToNumber_(summary.shippingDefectQuantity);
    merged.inventoryCheckedBoxCount += displayQuantityToNumber_(summary.inventoryCheckedBoxCount);
    merged.inventoryAdjustmentBoxCount += displayQuantityToNumber_(summary.inventoryAdjustmentBoxCount);
    merged.inventoryAdjustmentQuantity += displayQuantityToNumber_(summary.inventoryAdjustmentQuantity);
    merged.shippingDefectRateTotal += displayQuantityToNumber_(summary.shippingDefectRateTotal);
    merged.shippingDefectRateCount += displayQuantityToNumber_(summary.shippingDefectRateCount);
    mergeInventoryCountMap_(merged.shippingDefectReasonCounts, summary.shippingDefectReasonCounts);
    mergeInventoryCountMap_(merged.defectPhotoUrlCounts, summary.defectPhotoUrlCounts);
    mergeInventoryCountMap_(merged.shippingInspectionDateCounts, summary.shippingInspectionDateCounts);
    mergeInventoryCountMap_(merged.shippingDateCounts, summary.shippingDateCounts);
    mergeInventoryCountMap_(merged.statusCounts, summary.statusCounts);
    mergeInventoryCountMap_(merged.storageCounts, summary.storageCounts);
    merged.allShippingBoxes = merged.allShippingBoxes.concat(summary.allShippingBoxes || []);
    merged.activeShippingBoxes = merged.activeShippingBoxes.concat(summary.activeShippingBoxes || []);
    merged.shippedShippingBoxes = merged.shippedShippingBoxes.concat(summary.shippedShippingBoxes || []);
    merged.discardedShippingBoxes = merged.discardedShippingBoxes.concat(summary.discardedShippingBoxes || []);
    merged.boxes = merged.boxes.concat(summary.boxes || []);

    if (String(summary.shippingUpdatedAt || '') > merged.shippingUpdatedAt) {
      merged.shippingUpdatedAt = String(summary.shippingUpdatedAt || '');
    }
    if (String(summary.lastInventoryCheckedAt || '') > merged.lastInventoryCheckedAt) {
      merged.lastInventoryCheckedAt = String(summary.lastInventoryCheckedAt || '');
    }
    if (String(summary.lastInventoryAdjustmentAt || '') > merged.lastInventoryAdjustmentAt) {
      merged.lastInventoryAdjustmentAt = String(summary.lastInventoryAdjustmentAt || '');
    }
  });

  merged.primaryStorage = pickTopKey_(merged.storageCounts) || '미지정';
  merged.status = pickTopKey_(merged.statusCounts) || '보관';
  merged.shippingDefectRate = merged.shippingDefectRateCount
    ? merged.shippingDefectRateTotal / merged.shippingDefectRateCount
    : 0;
  merged.shippingDefectReason = pickTopKey_(merged.shippingDefectReasonCounts) || '';
  merged.defectPhotoFolderUrl = Object.keys(merged.defectPhotoUrlCounts).join(' ');
  merged.defectPhotoCount = Object.keys(merged.defectPhotoUrlCounts).length;
  merged.shippingInspectionDate = pickTopKey_(merged.shippingInspectionDateCounts) || '';
  merged.shippingDate = pickTopKey_(merged.shippingDateCounts) || '';
  merged.allShippingBoxes.sort((left, right) => left.number - right.number);
  merged.activeShippingBoxes.sort((left, right) => left.number - right.number);
  merged.shippedShippingBoxes.sort((left, right) => left.number - right.number);
  merged.discardedShippingBoxes.sort((left, right) => left.number - right.number);
  merged.boxes.sort((left, right) => left.number - right.number);
  return merged;
}

function mergeInventoryCountMap_(target, source) {
  Object.keys(source || {}).forEach((key) => {
    target[key] = (target[key] || 0) + displayQuantityToNumber_(source[key]);
  });
}

function buildInventoryBoxSummaryMap_(boxRows) {
  const map = {};

  boxRows.forEach((row) => {
    const managementId = getObjectCell_(row, ['관리ID', '관리 ID']);

    if (!managementId) {
      return;
    }

    const productId = getObjectCell_(row, ['제품ID', '제품 ID']);
    const productName = getObjectCell_(row, ['제품명']);
    const rawStatus = getObjectCell_(row, ['상태', '재고 상태']);
    const status = normalizeStockStatusText_(rawStatus);
    const currentQuantityCell = getObjectCell_(row, ['현재 수량', '현재수량']);
    const currentQuantity = displayQuantityToNumber_(currentQuantityCell);
    const originalQuantity = displayQuantityToNumber_(getObjectCell_(row, ['박스당 수량', '박스당수량', '입고 수량', '입고수량']));
    const boxNote = getObjectCell_(row, ['비고', '메모', '참고']);

    if (isInventoryEditRetiredBox_(rawStatus, boxNote, currentQuantity)) {
      return;
    }

    const hasShippingWorkflowStatus = ['출고대기', '검수완료', '보류'].includes(status);
    const isActiveBox = (currentQuantity > 0 || hasShippingWorkflowStatus) && !/출고완료|폐기/.test(status);
    const storage = getObjectCell_(row, ['보관 위치', '보관위치', '보관 장소']) || '미지정';
    const summaryKey = getInventoryIdentityKey_(managementId, productId, productName, storage);
    const qrState = getObjectCell_(row, ['QR 생성 여부', 'QR 출력 여부']);

    if (!map[summaryKey]) {
      map[summaryKey] = {
        managementId,
        productId,
        productName,
        boxCount: 0,
        currentQuantity: 0,
        qrGeneratedCount: 0,
        shippingInspectionCount: 0,
        shippingInspectionQuantity: 0,
        shippingDefectQuantity: 0,
        shippingDefectRateTotal: 0,
        shippingDefectRateCount: 0,
        shippingDefectReasonCounts: {},
        defectPhotoUrlCounts: {},
        shippingInspectionDateCounts: {},
        shippingDateCounts: {},
        shippingUpdatedAt: '',
        lastInventoryCheckedAt: '',
        inventoryCheckedBoxCount: 0,
        inventoryAdjustmentBoxCount: 0,
        inventoryAdjustmentQuantity: 0,
        lastInventoryAdjustmentAt: '',
        statusCounts: {},
        storageCounts: {},
        allShippingBoxes: [],
        activeShippingBoxes: [],
        shippedShippingBoxes: [],
        discardedShippingBoxes: [],
        boxes: []
      };
    }
    const summary = map[summaryKey];

    const shippingInspectionQuantity = displayQuantityToNumber_(getObjectCell_(row, ['출고 검수 수량', '출고검수수량', '검수수량']));
    const shippingDefectQuantity = displayQuantityToNumber_(getObjectCell_(row, ['불량 수량', '불량수량']));
    const shippingDefectRateText = getObjectCell_(row, ['불량률']);
    const shippingDefectRate = displayQuantityToNumber_(shippingDefectRateText);
    const shippingDefectReason = getObjectCell_(row, ['불량 사유', '불량사유', '불량내역']);
    const defectPhotoFolderUrl = getObjectCell_(row, ['불량 사진', '불량사진', '불량 사진 URL', '불량사진 URL']);
    const sequence = displayQuantityToNumber_(getObjectCell_(row, ['박스순번', '박스 순번', '박스 번호']));
    const discardedQuantity = displayQuantityToNumber_(getObjectCell_(row, ['폐기 전 수량', '폐기전수량']));
    const shippingInspectionDate = normalizeDateKey_(getObjectCell_(row, ['출고 검수일', '검수일']));
    const shippingInspectionTime = getObjectCell_(row, ['출고 검수시간', '검수시간']);
    const shippingDate = normalizeDateKey_(getObjectCell_(row, ['출고일']));
    const shippingType = getObjectCell_(row, ['출고유형', '출고 유형', '출고타입', '출고 타입', '출고구분', '출고 구분']);
    const shippingUpdatedAt = getObjectCell_(row, ['출고 수정일시', '출고수정일시']);
    const transferCompanyCell = getObjectCell_(row, ['이관업체', '이관 업체', '출고 이관 업체', '출고이관업체']);
    const transferCompany = transferCompanyCell || extractTransferCompanyFromShippingType_(shippingType) || extractTransferCompanyFromNote_(boxNote);
    const inventoryCategory = getObjectCell_(row, ['재고 구분', '재고구분']);
    const inventoryClassifiedAt = getObjectCell_(row, ['재고 구분일시', '재고구분일시']);
    const inventoryClassifier = getObjectCell_(row, ['재고 구분자', '재고구분자']);
    const normalizedInventoryCategory = String(inventoryCategory || '').replace(/\s+/g, '');
    const isClassifiedRemainingInventory = status === '보관'
      && ['자사재고', '사출보관재고'].includes(normalizedInventoryCategory);
    const lastInventoryCheckedAt = getObjectCell_(row, ['최종재고 확인일시', '최종 재고 확인일시']);
    const boxInfo = {
      number: sequence || summary.boxes.length + 1,
      boxId: getObjectCell_(row, ['박스ID', '박스 ID']),
      quantity: /폐기/.test(status)
        ? discardedQuantity || originalQuantity || shippingInspectionQuantity
        : currentQuantityCell && currentQuantityCell !== '-'
          ? currentQuantity
          : originalQuantity || shippingInspectionQuantity,
      status,
      storage
    };
    try { Object.assign(boxInfo, JSON.parse(getObjectCell_(row, ['공용용기 출고 정보']) || '{}')); } catch (_) {}
    if (lastInventoryCheckedAt && lastInventoryCheckedAt !== '-') boxInfo.lastInventoryCheckedAt = lastInventoryCheckedAt;
    if (inventoryCategory && inventoryCategory !== '-') boxInfo.inventoryCategory = inventoryCategory;
    if (inventoryClassifiedAt && inventoryClassifiedAt !== '-') boxInfo.inventoryClassifiedAt = inventoryClassifiedAt;
    if (inventoryClassifier && inventoryClassifier !== '-') boxInfo.inventoryClassifier = inventoryClassifier;
    if (rawStatus && rawStatus !== status) boxInfo.rawStatus = rawStatus;
    if (shippingInspectionDate) boxInfo.inspectionDate = shippingInspectionDate;
    if (shippingInspectionTime && shippingInspectionTime !== '-') boxInfo.inspectionTime = shippingInspectionTime;
    if (shippingInspectionQuantity > 0) boxInfo.inspectionQuantity = shippingInspectionQuantity;
    if (shippingDefectQuantity > 0) boxInfo.defectQuantity = shippingDefectQuantity;
    if (shippingDefectRateText && shippingDefectRateText !== '-') boxInfo.defectRate = shippingDefectRate;
    if (shippingDefectReason && shippingDefectReason !== '-') boxInfo.defectReason = shippingDefectReason;
    if (defectPhotoFolderUrl && defectPhotoFolderUrl !== '-') boxInfo.defectPhotoFolderUrl = defectPhotoFolderUrl;
    if (shippingDate) boxInfo.shippingDate = getObjectCell_(row, ['출고일']);
    const shippingTime = getObjectCell_(row, ['출고시간']);
    if (shippingTime && shippingTime !== '-') boxInfo.shippingTime = shippingTime;
    if (shippingType && shippingType !== '-') boxInfo.shippingType = shippingType;
    if (shippingUpdatedAt && shippingUpdatedAt !== '-') boxInfo.shippingUpdatedAt = shippingUpdatedAt;
    if (transferCompany) boxInfo.transferCompany = transferCompany;
    const shipper = getObjectCell_(row, ['출고자']);
    if (shipper && shipper !== '-') boxInfo.shipper = shipper;
    const hasShippingInspection = Boolean(
      (shippingInspectionDate && shippingInspectionDate !== '-')
      || shippingInspectionQuantity > 0
      || (shippingDefectRateText && shippingDefectRateText !== '-')
    );

    summary.allShippingBoxes.push(boxInfo);

    if (!/폐기/.test(status)) {
      summary.storageCounts[storage] = (summary.storageCounts[storage] || 0) + 1;
    }

    if (isActiveBox) {
      summary.boxCount += 1;
      summary.currentQuantity += currentQuantity;
      summary.statusCounts[status] = (summary.statusCounts[status] || 0) + 1;
      if (!isClassifiedRemainingInventory) {
        summary.activeShippingBoxes.push(boxInfo);
      }

      if (hasShippingInspection) {
        summary.shippingInspectionCount += 1;
        summary.shippingInspectionQuantity += shippingInspectionQuantity || currentQuantity;
        summary.shippingDefectQuantity += shippingDefectQuantity;

        if (shippingDefectRateText && shippingDefectRateText !== '-') {
          summary.shippingDefectRateTotal += shippingDefectRate;
          summary.shippingDefectRateCount += 1;
        }

        if (shippingDefectReason && shippingDefectReason !== '-') {
          summary.shippingDefectReasonCounts[shippingDefectReason] = (summary.shippingDefectReasonCounts[shippingDefectReason] || 0) + 1;
        }

        if (defectPhotoFolderUrl && defectPhotoFolderUrl !== '-') {
          summary.defectPhotoUrlCounts[defectPhotoFolderUrl] = (summary.defectPhotoUrlCounts[defectPhotoFolderUrl] || 0) + 1;
        }

        if (shippingInspectionDate) {
          summary.shippingInspectionDateCounts[shippingInspectionDate] = (summary.shippingInspectionDateCounts[shippingInspectionDate] || 0) + 1;
        }
      }
    } else if (/출고완료/.test(status)) {
      summary.shippedShippingBoxes.push(boxInfo);
    } else if (/폐기/.test(status)) {
      summary.discardedShippingBoxes.push(boxInfo);
    }

    if (lastInventoryCheckedAt && lastInventoryCheckedAt !== '-') {
      summary.inventoryCheckedBoxCount += 1;
      if (lastInventoryCheckedAt > summary.lastInventoryCheckedAt) {
        summary.lastInventoryCheckedAt = lastInventoryCheckedAt;
      }
    }

    if (/출고완료/.test(status) && normalizeInventoryIdentityPart_(shippingType) === normalizeInventoryIdentityPart_('재고조정')) {
      summary.inventoryAdjustmentBoxCount += 1;
      summary.inventoryAdjustmentQuantity += originalQuantity || shippingInspectionQuantity;
      if (shippingUpdatedAt && shippingUpdatedAt > summary.lastInventoryAdjustmentAt) {
        summary.lastInventoryAdjustmentAt = shippingUpdatedAt;
      }
    }

    if (qrState && qrState !== '-') {
      summary.qrGeneratedCount += 1;
    }

    if (shippingDate) {
      summary.shippingDateCounts[shippingDate] = (summary.shippingDateCounts[shippingDate] || 0) + 1;
    }
    if (shippingUpdatedAt && shippingUpdatedAt !== '-' && String(shippingUpdatedAt) > summary.shippingUpdatedAt) {
      summary.shippingUpdatedAt = String(shippingUpdatedAt);
    }

    summary.boxes.push(boxInfo);
  });

  Object.keys(map).forEach((managementId) => {
    const summary = map[managementId];
    summary.primaryStorage = pickTopKey_(summary.storageCounts) || summary.boxes[0]?.storage || '미지정';
    summary.status = pickTopKey_(summary.statusCounts) || '보관';
    summary.shippingDefectRate = summary.shippingDefectRateCount
      ? summary.shippingDefectRateTotal / summary.shippingDefectRateCount
      : 0;
    summary.shippingDefectReason = pickTopKey_(summary.shippingDefectReasonCounts) || '';
    summary.defectPhotoFolderUrl = Object.keys(summary.defectPhotoUrlCounts).join(' ');
    summary.defectPhotoCount = Object.keys(summary.defectPhotoUrlCounts).length;
    summary.shippingInspectionDate = pickTopKey_(summary.shippingInspectionDateCounts) || '';
    summary.shippingDate = pickTopKey_(summary.shippingDateCounts) || '';
    summary.allShippingBoxes.sort((left, right) => left.number - right.number);
    summary.activeShippingBoxes.sort((left, right) => left.number - right.number);
    summary.shippedShippingBoxes.sort((left, right) => left.number - right.number);
    summary.discardedShippingBoxes.sort((left, right) => left.number - right.number);
  });

  return map;
}

function buildInventoryLocationStats_(boxSummaryMap, mode) {
  const totals = {};

  Object.keys(boxSummaryMap).forEach((summaryKey) => {
    const summary = boxSummaryMap[summaryKey];

    summary.boxes.forEach((box) => {
      const status = normalizeStockStatusText_(box.status);
      const currentQuantity = displayQuantityToNumber_(box.quantity);
      const shippingType = String(box.shippingType || '').replace(/\s+/g, '').trim();
      const statusText = `${status} ${shippingType}`;
      const isTransfer = statusText.indexOf('이관') >= 0;

      if (
        currentQuantity <= 0
        || /반출|폐기/.test(statusText)
        || (!isTransfer && status.indexOf('출고완료') >= 0)
      ) {
        return;
      }

      const storage = box.storage || '미지정';
      const increment = mode === 'quantity' ? currentQuantity : 1;
      totals[storage] = (totals[storage] || 0) + increment;
    });
  });

  return Object.keys(totals)
    .map((label) => ({
      label,
      value: totals[label]
    }))
    .sort((left, right) => right.value - left.value);
}

function getObjectCell_(row, names) {
  for (let i = 0; i < names.length; i += 1) {
    const value = row[names[i]];

    if (value !== undefined && String(value || '').trim()) {
      return String(value || '').trim();
    }
  }

  return '';
}

function pickTopKey_(counts) {
  return Object.keys(counts || {}).sort((left, right) => counts[right] - counts[left])[0] || '';
}

function uniqueSorted_(values) {
  return Array.from(new Set(values.map((value) => String(value || '').trim()).filter(Boolean))).sort();
}

function isUnspecifiedStorage_(value) {
  const normalized = String(value || '').trim();
  return !normalized || normalized === '-' || normalized === '미지정';
}

function getDueStatus_(dueDate, todayKey) {
  const dueKey = normalizeDateKey_(dueDate);

  if (!dueKey || dueKey === '-') {
    return {
      label: '-',
      days: null
    };
  }

  const dueTime = new Date(`${dueKey}T00:00:00+09:00`).getTime();
  const todayTime = new Date(`${todayKey}T00:00:00+09:00`).getTime();

  if (!Number.isFinite(dueTime) || !Number.isFinite(todayTime)) {
    return {
      label: dueDate,
      days: null
    };
  }

  const days = Math.round((dueTime - todayTime) / (24 * 60 * 60 * 1000));

  return {
    label: days === 0 ? '오늘' : `D${days > 0 ? '-' : '+'}${Math.abs(days)}`,
    days
  };
}

function readObjects_(sheet) {
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) {
    return [];
  }

  const headers = values[0];
  return values.slice(1).filter((row) => row.some(Boolean)).map((row) => {
    return headers.reduce((item, header, index) => {
      item[header] = row[index];
      return item;
    }, {});
  });
}

function makeId_(prefix) {
  const date = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyMMdd');
  const random = Math.floor(Math.random() * 100000).toString().padStart(5, '0');
  return `${prefix}-${date}-${random}`;
}

function normalizeManagementIdProductPart_(productId) {
  return String(productId || 'NO-PRODUCT')
    .replace(/\s+/g, '')
    .replace(/[^0-9A-Za-z가-힣_-]/g, '')
    .toUpperCase() || 'NO-PRODUCT';
}

function getMaxManagementSequenceFromSheet_(sheet, prefix) {
  const values = sheet.getDataRange().getDisplayValues();
  const headerInfo = findHeaderRow_(values, ['관리 ID']) || findHeaderRow_(values, ['관리ID']);
  let maxSequence = 0;

  if (headerInfo) {
    const indexes = indexHeaders_(headerInfo.headers);
    const managementIndex = findHeaderIndex_(indexes, ['관리 ID', '관리ID']);

    if (managementIndex >= 0) {
      values.slice(headerInfo.rowIndex + 1).forEach((row) => {
        const id = String(row[managementIndex] || '').trim();

        if (id.startsWith(prefix)) {
          const sequence = Number(id.slice(prefix.length));
          if (!Number.isNaN(sequence)) {
            maxSequence = Math.max(maxSequence, sequence);
          }
        }
      });
    }
  }

  return maxSequence;
}

function generateInboundManagementId_(stockSheet, boxSheet, datePart, productId) {
  const productPart = normalizeManagementIdProductPart_(productId);
  const prefix = `IN-${datePart}-${productPart}-`;
  const maxSequence = Math.max(
    getMaxManagementSequenceFromSheet_(stockSheet, prefix),
    boxSheet ? getMaxManagementSequenceFromSheet_(boxSheet, prefix) : 0
  );

  return `${prefix}${String(maxSequence + 1).padStart(3, '0')}`;
}

function toNumber_(value) {
  const normalized = String(value ?? '').replace(/,/g, '').trim();
  const number = Number(normalized || 0);

  if (!Number.isFinite(number)) {
    throw new Error('수량은 숫자로 입력해주세요.');
  }

  return number;
}

function normalizeRemainderQuantities_(payload) {
  const source = Array.isArray(payload && payload.remainderQuantities)
    ? payload.remainderQuantities
    : null;

  if (source) {
    const values = source.map((value) => toNumber_(value));
    const isMultiple = Boolean(payload.multipleRemainders);

    if (isMultiple && values.length < 2) {
      throw new Error('잔량 박스를 2개 이상 입력해주세요.');
    }

    if (values.some((value) => value <= 0)) {
      throw new Error('각 잔량 박스 수량은 1 이상으로 입력해주세요.');
    }

    return values;
  }

  const fallback = toNumber_(payload && payload.remainQuantity);
  if (fallback < 0) {
    throw new Error('잔량은 0 이상의 숫자로 입력해주세요.');
  }
  return fallback > 0 ? [fallback] : [];
}

function serializeRemainderQuantities_(values) {
  return JSON.stringify((values || []).map((value) => Number(value || 0)).filter((value) => value > 0));
}

function parseRemainderQuantities_(value, fallbackValue) {
  const source = String(value || '').trim();

  if (source) {
    try {
      const parsed = JSON.parse(source);
      if (Array.isArray(parsed)) {
        const values = parsed
          .map((item) => Number(item))
          .filter((item) => Number.isFinite(item) && item > 0);
        if (values.length) {
          return values;
        }
      }
    } catch (error) {
      const values = source
        .split(/[,/|]/)
        .map((item) => displayQuantityToNumber_(item))
        .filter((item) => item > 0);
      if (values.length) {
        return values;
      }
    }
  }

  const fallback = displayQuantityToNumber_(fallbackValue);
  return fallback > 0 ? [fallback] : [];
}

function displayQuantityToNumber_(value) {
  const matched = String(value ?? '').replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  return matched ? Number(matched[0]) : 0;
}

function toPositiveNumber_(value, label) {
  const number = toNumber_(value);

  if (number <= 0) {
    throw new Error(`${label}은 1 이상의 숫자로 입력해주세요.`);
  }

  return number;
}

function toNonNegativeNumber_(value, label) {
  const number = toNumber_(value);

  if (number < 0) {
    throw new Error(`${label}은 0 이상의 숫자로 입력해주세요.`);
  }

  return number;
}

function dash_(value) {
  const normalized = String(value ?? '').trim();
  return normalized || '-';
}

function formatEa_(value) {
  return `${Number(value || 0).toLocaleString('ko-KR')} ea`;
}

function formatPercentNumber_(value) {
  const number = Number(value || 0);

  if (!Number.isFinite(number)) {
    return '0';
  }

  return Math.abs(number - Math.round(number)) < 0.05 ? String(Math.round(number)) : number.toFixed(1);
}

function formatBox_(value) {
  return `${Number(value || 0).toLocaleString('ko-KR')} box`;
}

function readRichRowsBySheetRows_(sheet, sheetRowNumbers, columnCount) {
  const rowNumbers = Array.from(new Set(
    (sheetRowNumbers || [])
      .map((value) => Number(value))
      .filter((value) => Number.isInteger(value) && value > 0)
  )).sort((left, right) => left - right);
  const result = {};

  if (!rowNumbers.length || !columnCount) {
    return result;
  }

  const groups = [];
  let groupStart = rowNumbers[0];
  let previousRow = rowNumbers[0];

  for (let index = 1; index < rowNumbers.length; index += 1) {
    const currentRow = rowNumbers[index];

    if (currentRow !== previousRow + 1) {
      groups.push({ start: groupStart, end: previousRow });
      groupStart = currentRow;
    }

    previousRow = currentRow;
  }

  groups.push({ start: groupStart, end: previousRow });
  groups.forEach(({ start, end }) => {
    const richRows = sheet.getRange(start, 1, end - start + 1, columnCount).getRichTextValues();
    richRows.forEach((richRow, offset) => {
      result[start + offset] = richRow;
    });
  });

  return result;
}

function normalizeDateKey_(value) {
  const normalized = String(value || '').trim();
  const matched = normalized.match(/(\d{4})[.\-/]\s*(\d{1,2})[.\-/]\s*(\d{1,2})/);

  if (!matched) {
    return normalized;
  }

  return [
    matched[1],
    String(matched[2]).padStart(2, '0'),
    String(matched[3]).padStart(2, '0')
  ].join('-');
}

function setPurchaseOrderCompletion_(payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sheet = getSheet_(CONFIG.SHEETS.PURCHASE_ORDERS);
    const stockSheet = getSheetByNameOrId_(CONFIG.SHEETS.STOCK_DB, CONFIG.SHEET_IDS.STOCK_DB, '재고 DB');
    const result = readPurchaseOrders_(sheet, stockSheet, false);
    const current = result.orders.find(order => order.purchaseOrderId === payload.purchaseOrderId);
    if (!current) throw new Error('수정할 발주를 찾을 수 없습니다.');
    if (current.status === '취소') throw new Error('취소된 발주는 완료 처리할 수 없습니다.');
    const storedStatus = payload.completionAction === 'complete' ? '임의 완료' : '진행 중';
    const next = { ...current, storedStatus, status: storedStatus,
      updatedAt: Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss') };
    const reason = String(payload.completionReason || '').trim();
    if (storedStatus === '임의 완료' && 'completionReason' in payload && !reason) throw new Error('마감 사유를 입력해주세요.');
    next.note = [current.note, [next.updatedAt, payload.userName, storedStatus === '임의 완료' ? '수동 마감' : '마감 취소', reason].filter(Boolean).join(' · ')].filter(Boolean).join('\n');
    next.status = resolvePurchaseOrderStatus_(next, current.accumulatedInboundQuantity);
    sheet.getRange(current.sheetRowNumber, 1, 1, result.headers.length).setValues([buildPurchaseOrderRow_(result.headers, next)]);
    return { purchaseOrderId: current.purchaseOrderId, status: next.status };
  } finally { lock.releaseLock(); }
}
