import { canApplyPendingQuantityChange, commonContainerInfo, planCommonContainerShipping, recordCommonContainerShipping } from "./common-container-shipping.js";
import { ValidationError } from "./request-errors.js";
import "./inventory-confirmation.js";

const inventoryConfirmation = globalThis.SeungjinInventoryConfirmation;

export class ShippingStateConflict extends Error {}

export const INVENTORY_ADJUSTMENT_CONFLICT = "이미 처리됐거나 수량이 변경되어 재고조정 대상이 아닙니다. 최신 재고를 확인해주세요.";

const CLIENT_CODES = {
  "아이원(아이텍)": "ION",
  "(주)리치코스": "RCS",
  "(주)장업시스템": "JUS",
  "(주)ANP": "ANP",
  "(주)정훈": "JH",
  "(주)케이알": "KR",
  "(주)코스엔텍": "CNT",
  "(주)금호ENG": "KHE",
  "뉴파트너스": "NP",
  "필립텍": "PLT",
  "이루팩": "IRP",
  "(주)디엠": "DM",
  "보경": "BK",
  "CPI": "CPI",
  "더승진(2공장)": "SJ2",
  "SJ패키지": "SJP"
};

export const SUPABASE_MUTATION_ACTIONS = new Set([
  "createProduct",
  "updateProduct",
  "deleteProduct",
  "createPurchaseOrder",
  "updatePurchaseOrder",
  "deletePurchaseOrder",
  "createInbound",
  "registerAdditionalProduction",
  "updateInbound",
  "changeInboundProduct",
  "splitInboundOrders",
  "deleteInbound",
  "cancelInboundBox",
  "saveShippingInspection",
  "cancelDiscardedBoxes",
  "classifyRemainingInventory",
  "adjustRemainingInventory",
  "updateShippingStatus",
  "reassignCommonContainerShippingOrder",
  "linkShippedBoxesToOrder",
  "adjustMissingInventory",
  "updateInventoryBoxMove",
  "returnTransferredInventory",
  "returnTakenOutInventory"
]);

export const INBOUND_BOX_CONFIGURATION_CONFLICT = "출고 또는 재고 처리된 박스가 변경 범위에 포함되어 박스 수를 수정할 수 없습니다.";

function text(value) {
  return String(value ?? "").trim();
}

function number(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const matched = text(value).replaceAll(",", "").match(/-?\d+(?:\.\d+)?/);
  return matched ? Number(matched[0]) : 0;
}

function integer(value) {
  return Math.max(0, Math.trunc(number(value)));
}

function formatEa(value) {
  return `${integer(value).toLocaleString("en-US")} ea`;
}

function formatBox(value) {
  return `${integer(value).toLocaleString("en-US")} box`;
}

function dash(value) {
  return text(value) || "-";
}

function stringList(value, fallback = "") {
  let values = value;
  if (!Array.isArray(values)) {
    const serialized = text(values);
    if (serialized.startsWith("[")) {
      try {
        values = JSON.parse(serialized);
      } catch (_error) {
        values = [];
      }
    } else {
      values = serialized ? [serialized] : [];
    }
  }
  const urls = [...values, text(fallback)].map(text).filter(Boolean);
  return [...new Set(urls)].slice(0, 10);
}

function dateParts(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  }).formatToParts(now).map((part) => [part.type, part.value]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    shortDate: `${parts.year.slice(-2)}${parts.month}${parts.day}`,
    displayDate: `${Number(parts.year)}. ${Number(parts.month)}. ${Number(parts.day)}`,
    time: `${parts.hour}:${parts.minute}`,
    timestamp: `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`,
    qrTimestamp: `${Number(parts.year)}. ${Number(parts.month)}. ${Number(parts.day)} ${parts.hour}:${parts.minute}`
  };
}

function normalizeStatus(value) {
  const raw = text(value);
  const compact = raw.replace(/\s+/g, "");
  if (compact.startsWith("출고완료")) return "출고완료";
  if (compact.startsWith("출고대기")) return "출고대기";
  const aliases = {
    "": "보관",
    "-": "보관",
    "검수완료": "출고대기",
    "출고대기(검수완료)": "출고대기",
    "출고대기": "출고대기",
    "출고완료": "출고완료",
    "일부출고": "일부 출고",
    "부분출고": "일부 출고",
    "출고보류": "보류"
  };
  return aliases[compact] || raw || "보관";
}

function isProcessedInboundBox(box) {
  return /출고완료|폐기|출고대기|보류/.test(normalizeStatus(box?.rawStatus || box?.status));
}

export function isInboundCancelledBox(box) {
  return Boolean(box?.inboundCancelledAt) || normalizeStatus(box?.rawStatus || box?.status) === "입고취소";
}

export function matchesInventoryBoxQrIdentity(box, { boxId, managementId, productId, boxNumber }) {
  if (boxId && text(box.boxId).toUpperCase() !== text(boxId).toUpperCase()) return false;
  const matchesManagement = !managementId || text(box.managementId).toUpperCase() === managementId ||
    (boxId && text(box.qrOriginalManagementId).toUpperCase() === managementId);
  const matchesProduct = !productId || text(box.productId).toUpperCase() === productId ||
    (boxId && Array.isArray(box.previousInboundProductIds) &&
      box.previousInboundProductIds.some(id => text(id).toUpperCase() === productId));
  return Boolean(matchesManagement && matchesProduct && (!boxNumber || Number(box.number) === Number(boxNumber)));
}

function normalizeRemainders(payload) {
  if (Array.isArray(payload.remainderQuantities)) {
    return payload.remainderQuantities.map(integer).filter((value) => value > 0);
  }
  const remainQuantity = integer(payload.remainQuantity);
  return remainQuantity > 0 ? [remainQuantity] : [];
}

function inventoryKey(managementId, productId, storage) {
  return [text(managementId), text(productId), text(storage) || "미지정"].join("|");
}

function inboundKey(managementId, productId) {
  return [text(managementId), text(productId)].join("|");
}

function emptyChanges() {
  return {
    products: { upserts: [], deletes: [] },
    purchaseOrders: { upserts: [], deletes: [] },
    inbounds: { upserts: [], deletes: [] },
    inventoryRecords: { upserts: [], deletes: [] },
    inventoryBoxes: { upserts: [], deletes: [] }
  };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function getProductProcess(payload, current = {}) {
  const requestedFinal = text(payload["최종공정"] ?? payload.finalProcess ?? current.finalProcess);
  const single = ["코팅", "라벨"].includes(requestedFinal);
  const stages = Array.from({ length: 6 }, (_, index) => {
    const step = index + 1;
    const method = single ? "" : text(payload[`${step}도 공정`] ?? payload[`stage${step}Process`] ?? current[`processStage${step}`]);
    if (method && !["실크", "박"].includes(method)) throw new ValidationError(`${step}도 공정은 실크 또는 박을 선택해주세요.`);
    return method;
  });
  stages.forEach((method, index) => {
    if (method && index > 0 && !stages[index - 1]) throw new ValidationError(`${index + 1}도 공정을 등록하려면 ${index}도 공정을 먼저 선택해주세요.`);
  });
  const count = stages.filter(Boolean).length;
  const finalProcess = count ? `${count}도` : requestedFinal;
  if (!finalProcess) throw new ValidationError("SKU 고정 공정을 선택해주세요.");
  const finalCount = single ? 0 : Number(/^([1-6])도$/.exec(finalProcess)?.[1] || 0);
  if (!single && !finalCount) throw new ValidationError("최종공정은 1도부터 6도까지 선택해주세요.");
  const defaultGroups = Array.from({ length: finalCount }, (_, index) => [index + 1]);
  const hasGroups = Object.prototype.hasOwnProperty.call(payload, "processGroups");
  const groups = single ? [] : hasGroups ? payload.processGroups
    : current.finalProcess === finalProcess && Array.isArray(current.processGroups) ? current.processGroups : defaultGroups;
  if (!Array.isArray(groups) || groups.some(group => !Array.isArray(group) || !group.length)
    || JSON.stringify(groups.flat()) !== JSON.stringify(defaultGroups.flat())) {
    throw new ValidationError("동시 공정은 1도부터 최종공정까지 중복이나 누락 없이 순서대로 묶어주세요.");
  }
  return { stages, groups, finalProcess };
}

function makeClientCode(clientName) {
  const name = text(clientName).replace(/\s+/g, "");
  if (CLIENT_CODES[name]) return CLIENT_CODES[name];
  const ascii = name.replace(/[^a-zA-Z0-9]/g, "").slice(0, 3).toUpperCase();
  if (ascii) return ascii.padEnd(3, "X");
  const korean = Array.from(name.replace(/\(주\)|주식회사|[()]/g, "")).slice(0, 3);
  const code = korean.map((letter) => letter.charCodeAt(0).toString(36).slice(-1).toUpperCase()).join("");
  return (code || "PRD").padEnd(3, "X").slice(0, 3);
}

function generateProductId(products, clientName) {
  const code = makeClientCode(clientName);
  const maximum = products.reduce((max, product) => {
    const matched = text(product.productCode || product.productId).match(new RegExp(`^${code}-(\\d+)$`));
    return matched ? Math.max(max, Number(matched[1])) : max;
  }, 0);
  return `${code}-${String(maximum + 1).padStart(4, "0")}`;
}

function generatePurchaseOrderId(orders, productId, now) {
  const date = dateParts(now).shortDate;
  const product = text(productId).replace(/[^A-Za-z0-9-]/g, "").slice(0, 24) || "PRODUCT";
  const prefix = `PO-${date}-${product}-`;
  const maximum = orders.reduce((max, order) => {
    const id = text(order.purchaseOrderId);
    const sequence = id.startsWith(prefix) ? Number(id.slice(prefix.length)) : 0;
    return Number.isInteger(sequence) ? Math.max(max, sequence) : max;
  }, 0);
  return `${prefix}${String(maximum + 1).padStart(3, "0")}`;
}

function generateManagementId(inbounds, records, productId, now) {
  const product = text(productId).replace(/\s+/g, "").replace(/[^0-9A-Za-z가-힣_-]/g, "").toUpperCase() || "NO-PRODUCT";
  const prefix = `IN-${dateParts(now).shortDate}-${product}-`;
  const ids = [...inbounds, ...records].map((item) => text(item.managementId));
  const maximum = ids.reduce((max, id) => {
    const sequence = id.startsWith(prefix) ? Number(id.slice(prefix.length)) : 0;
    return Number.isInteger(sequence) ? Math.max(max, sequence) : max;
  }, 0);
  return `${prefix}${String(maximum + 1).padStart(3, "0")}`;
}

function purchaseOrderStatus(order, today) {
  if ([order.status, order.storedStatus].includes("임의 완료")) return "임의 완료";
  if (text(order.status || order.storedStatus) === "취소") return "취소";
  if (number(order.totalOrderQuantity) > 0 && number(order.accumulatedInboundQuantity) >= number(order.totalOrderQuantity)) return "입고완료";
  if (text(order.startDate) && today < text(order.startDate)) return "예정";
  if (text(order.endDate) && today > text(order.endDate)) return "기간 경과";
  return "진행 중";
}

function recalculateOrders(orders, inbounds, changes, today) {
  orders.forEach((order) => {
    const accumulated = inbounds
      .filter((inbound) => text(inbound.purchaseOrderId) === text(order.purchaseOrderId))
      .reduce((sum, inbound) => sum + number(inbound.inboundTotalQuantity), 0);
    const next = {
      ...order,
      accumulatedInboundQuantity: accumulated,
      remainingQuantity: Math.max(number(order.totalOrderQuantity) - accumulated, 0),
      inboundRate: number(order.totalOrderQuantity) > 0 ? accumulated / number(order.totalOrderQuantity) : 0
    };
    next.status = purchaseOrderStatus(next, today);
    Object.assign(order, next);
    changes.purchaseOrders.upserts.push({ purchase_order_id: order.purchaseOrderId, product_id: order.productId, data: order });
  });
}

function recalculateProductInbound(products, records, boxes, changes, affectedProductIds = null) {
  const affected = affectedProductIds
    ? new Set([...affectedProductIds].map(text).filter(Boolean))
    : null;
  const totals = new Map();
  const countedRecords = new Set();

  records.forEach((record) => {
    const productId = text(record.productId);
    const managementId = text(record.managementId);
    if (affected && !affected.has(productId)) return;
    const key = inboundKey(managementId, productId);
    if (!productId || !managementId || countedRecords.has(key)) return;
    countedRecords.add(key);

    const takenOutQuantity = boxes
      .filter((box) => (
        text(box.managementId) === managementId
        && text(box.productId) === productId
        && normalizeStatus(box.rawStatus || box.status) === "출고완료"
        && text(box.shippingType).replace(/\s+/g, "").startsWith("반출")
      ))
      .reduce((sum, box) => sum + number(box.quantity), 0);
    const accumulated = Math.max(0, number(record.inboundTotalQuantity) - takenOutQuantity);
    totals.set(productId, (totals.get(productId) || 0) + accumulated);
  });

  products.forEach((product) => {
    const productId = text(product.productId || product.productCode);
    if (affected && !affected.has(productId)) return;
    const total = totals.get(productId) || 0;
    product.accumulatedInboundQuantity = formatEa(total);
    changes.products.upserts.push({ product_id: productId, data: product });
  });
}

function clearShippingInspection(box) {
  box.inspectionDate = "";
  box.inspectionTime = "";
  box.inspector = "";
  box.inspectionQuantity = 0;
  box.defectQuantity = 0;
  box.defectRate = 0;
  box.defectReason = "";
  box.defectPhotoFolderUrl = "";
  box.defectPhotoCount = 0;
}

function mergeAttachmentUrls(...values) {
  return [...new Set(values
    .flatMap((value) => text(value).split(/\s+/))
    .map(text)
    .filter((value) => value && value !== "-"))]
    .join(" ");
}

function resolveAggregateStockStatus(boxes) {
  const available = boxes.filter((box) => !isInboundCancelledBox(box) && !/폐기/.test(normalizeStatus(box.rawStatus || box.status)));
  if (boxes.length && boxes.every(isInboundCancelledBox)) return "입고취소";
  const shipped = available.filter((box) => normalizeStatus(box.rawStatus || box.status) === "출고완료");
  const active = available.filter((box) => (
    number(box.quantity) > 0
    && normalizeStatus(box.rawStatus || box.status) !== "출고완료"
  ));
  if (active.length && shipped.length) return "일부 출고";
  if (!active.length && shipped.length) return "출고완료";
  if (active.some((box) => normalizeStatus(box.rawStatus || box.status) === "출고대기")) return "출고대기";
  if (active.some((box) => normalizeStatus(box.rawStatus || box.status) === "보류")) return "보류";
  return "보관";
}

function getBoxSelection(payload) {
  return {
    numbers: new Set((Array.isArray(payload.selectedBoxes) ? payload.selectedBoxes : []).map(integer).filter(Boolean)),
    ids: new Set((Array.isArray(payload.selectedBoxIds) ? payload.selectedBoxIds : []).map(text).filter(Boolean))
  };
}

function getBoxQuantityMap(payload) {
  const source = payload.boxQuantities || payload.selectedBoxQuantities || {};
  return Object.entries(source).reduce((result, [key, value]) => {
    const boxNumber = integer(key);
    const quantity = number(value);
    if (boxNumber > 0 && Number.isFinite(quantity) && quantity >= 0) result.set(boxNumber, quantity);
    return result;
  }, new Map());
}

function selectBoxes(state, payload, { allowEmpty = false, requireSelection = false } = {}) {
  const managementId = text(payload.managementId);
  const productId = text(payload.productId || payload["제품ID"] || payload["제품 ID"]);
  const { numbers: selectedNumbers, ids: selectedIds } = getBoxSelection(payload);
  if (requireSelection && !selectedNumbers.size && !selectedIds.size) throw new ValidationError("처리할 박스를 선택해주세요.");
  const matches = state.boxes.filter((box) => (
    text(box.managementId) === managementId
    && (!productId || text(box.productId) === productId)
    && ((!selectedNumbers.size && !selectedIds.size) || selectedNumbers.has(integer(box.number)) || selectedIds.has(text(box.boxId)))
  ));
  if (!allowEmpty && !matches.length) throw new ValidationError("처리할 박스를 찾을 수 없습니다. 최신 목록을 다시 불러와주세요.");
  return matches;
}

export function getAdditionalProductionSources(state, payload) {
  const target = state.records.find(row => text(row.managementId) === text(payload.managementId) && text(row.productId) === text(payload.productId));
  if (!target) throw new ValidationError("추가 생산할 입고·재고를 찾을 수 없습니다.");
  return state.boxes.filter(box => {
    const row = state.records.find(item => text(item.managementId) === text(box.managementId) && text(item.productId) === text(box.productId));
    return row && box.productId === target.productId && box.managementId !== target.managementId
      && number(box.quantity) > 0 && !/출고|폐기|보류|사용완료/.test(normalizeStatus(box.rawStatus || box.status))
      && [box.inventoryCategory, box.rawStatus, box.status, row.inventoryCategory, row.stockStatus, row.processStatus]
        .some(value => ["사출재고", "사출보관재고"].includes(text(value).replace(/\s/g,"")));
  }).map(box => ({boxId:box.boxId, managementId:box.managementId, number:box.number, quantity:number(box.quantity), storage:box.storage,
    productName:target.productName}));
}

function registerAdditionalProduction(payload, state, changes, now) {
  const managementId=text(payload.managementId), productId=text(payload.productId), requestId=text(payload.requestId);
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(requestId)) throw new ValidationError("등록 요청 번호가 없습니다. 창을 다시 열어주세요.");
  const target=state.records.find(row=>text(row.managementId)===managementId && text(row.productId)===productId);
  if (!target) throw new ValidationError("추가 생산할 입고·재고를 찾을 수 없습니다.");
  const boxesOnly = payload.registrationMode === "boxes-only";
  const fingerprint=JSON.stringify([managementId,productId,payload.boxQuantities,payload.sourceUses,payload.lossQuantity,payload.productionDate,payload.storage,text(payload.note),...(boxesOnly ? ["boxes-only"] : [])]);
  const saved=(target.additionalProductionEvents || []).find(event=>event.requestId===requestId);
  if (saved) {
    if(saved.fingerprint!==fingerprint) throw new ValidationError("이미 처리된 등록 요청입니다. 최신 재고를 확인한 뒤 창을 다시 열어주세요.");
    return {...saved.result,alreadyRegistered:true};
  }
  const positive=value=>Number.isSafeInteger(Number(value)) && Number(value)>0;
  const quantities=payload.boxQuantities;
  const uses = boxesOnly ? [] : payload.sourceUses;
  const loss=Number(payload.lossQuantity ?? 0);
  const parts = dateParts(now);
  const productionDate = text(payload.productionDate) || (boxesOnly ? parts.date : "");
  const storage = text(payload.storage) || (boxesOnly ? text(target.storage) || "미지정" : "");
  if (boxesOnly && (loss !== 0 || (payload.sourceUses !== undefined && (!Array.isArray(payload.sourceUses) || payload.sourceUses.length)))) {
    throw new ValidationError("추가 박스의 수량을 확인해주세요.");
  }
  if(!/^\d{4}-\d{2}-\d{2}$/.test(productionDate) || Number.isNaN(Date.parse(productionDate+'T00:00:00Z'))
    || new Date(productionDate+'T00:00:00Z').toISOString().slice(0,10)!==productionDate || productionDate>parts.date) throw new ValidationError("실제 생산일을 오늘 이전 날짜로 입력해주세요.");
  if(!storage || storage.length>100 || text(payload.note).length>500) throw new ValidationError("보관 위치와 비고를 확인해주세요.");
  if(!Array.isArray(quantities) || !quantities.length || quantities.length>100 || quantities.some(q=>!positive(q))) throw new ValidationError("추가 박스별 수량을 양의 정수로 입력해주세요. 한 번에 100박스까지 등록할 수 있습니다.");
  if(!Number.isSafeInteger(loss) || loss<0) throw new ValidationError("로스 수량은 0 이상의 정수로 입력해주세요.");
  if (!boxesOnly && (!Array.isArray(uses) || !uses.length || uses.length>100
    || new Set(uses.map(use=>text(use.boxId))).size!==uses.length)) {
    throw new ValidationError("사용할 사출 재고를 중복 없이 선택해주세요.");
  }
  const eligible = new Map((boxesOnly ? [] : getAdditionalProductionSources(state,payload)).map(box=>[box.boxId,box]));
  let used=0;
  for(const use of uses){
    const source=eligible.get(text(use.boxId));
    if(!source || !positive(use.quantity) || Number(use.quantity)>source.quantity || Number(use.expectedQuantity)!==source.quantity) throw new ValidationError("선택한 사출 재고의 수량이나 상태가 변경됐습니다. 창을 다시 열어 확인해주세요.");
    used+=Number(use.quantity);
  }
  const produced=quantities.reduce((sum,q)=>sum+Number(q),0);
  if (!Number.isSafeInteger(produced + loss)) throw new ValidationError("추가 박스 수량의 합계를 확인해주세요.");
  if (!boxesOnly && used !== produced + loss) throw new ValidationError("사출 사용량은 추가 생산 수량과 로스 수량의 합계와 같아야 합니다.");
  const userName=text(payload.userName)||"Admin";
  const note=`[추가생산 ${parts.timestamp}] ${managementId} · 생산 ${produced} ea${boxesOnly ? "" : ` · 로스 ${loss} ea`} · ${userName}${text(payload.note)?' · '+text(payload.note):''}`;
  const changed=[];
  for(const use of uses){
    const box=state.boxes.find(box=>box.boxId===text(use.boxId));
    box.quantity=number(box.quantity)-Number(use.quantity);
    box.currentQuantity=formatEa(box.quantity);
    if(box.quantity===0)box.status=box.rawStatus="사용완료";
    box.productionUses=[...(box.productionUses||[]),{requestId,managementId,quantity:Number(use.quantity),productionDate,registeredAt:parts.timestamp,userName}];
    box.note=[text(box.note)==="-"?"":text(box.note),note].filter(Boolean).join("\n");
    changed.push(box);
  }
  let sequence=Math.max(integer(target.inboundSplitMaxBoxNumber),...state.boxes.filter(box=>text(box.managementId)===managementId).map(box=>integer(box.number)));
  let additionalNumber=Math.max(0,...state.boxes.filter(box=>box.managementId===managementId && box.productId===productId).map(box=>integer(box.additionalProductionNumber)));
  const created=quantities.map(quantity=>{
    let boxId;do{boxId=`${managementId}-B${String(++sequence).padStart(3,"0")}`;}while(state.boxes.some(box=>box.boxId===boxId));
    return {boxId,managementId,productId,productName:target.productName,number:sequence,quantity:Number(quantity),currentQuantity:formatEa(quantity),boxQuantity:formatEa(quantity),
      clientName:text(target.clientName),batch:text(target.batch),purchaseOrderId:text(target.purchaseOrderId),purchaseOrderRound:text(target.purchaseOrderRound),
      finalProcess:text(target.finalProcess || target.process),process:text(target.process || target.finalProcess),inboundDate:text(target.inboundDate),inboundType:"추가생산",dueDate:text(target.dueDate),
      status:"보관",rawStatus:"보관",storage,isAdditionalProduction:true,additionalProductionNumber:++additionalNumber,productionRequestId:requestId,productionDate,
      registeredAt:parts.timestamp,lastInventoryCheckedAt:parts.timestamp,inventoryConfirmationSource:"additional-production",note,
      productionSourceUses:uses.map(use=>({boxId:use.boxId,quantity:Number(use.quantity)}))};
  });
  state.boxes.push(...created);
  upsertBoxes([...changed,...created],changes);
  const result={managementId,productId,requestId,boxIds:created.map(box=>box.boxId),addedBoxCount:created.length,producedQuantity:produced,usedQuantity:used,lossQuantity:loss};
  target.additionalProductionEvents=[...(target.additionalProductionEvents||[]),{requestId,fingerprint,productionDate,registeredAt:parts.timestamp,userName,note:text(payload.note),result}];
  target.note=[text(target.note)==="-"?"":text(target.note),note].filter(Boolean).join("\n");
  touchInventoryRecords(state,[managementId,...changed.map(box=>box.managementId)],changes);
  // Authenticated outbox replay writes these canonical snapshots, never repeats deductions.
  return {...result,additionalProductionChanges:{boxes:changes.inventoryBoxes.upserts.map(row=>row.data),stock:changes.inventoryRecords.upserts.map(row=>row.data),stockDeletes:changes.inventoryRecords.deletes}};
}

function upsertBoxes(boxes, changes) {
  boxes.filter(box => box.commonContainerSource).forEach(box => { box.currentQuantity = formatEa(box.quantity); });
  boxes.forEach((box) => changes.inventoryBoxes.upserts.push({
    box_id: box.boxId,
    management_id: box.managementId,
    product_id: box.productId,
    storage: text(box.storage) || "미지정",
    box_number: integer(box.number),
    data: box
  }));
}

// Numbers are display labels. A stale edit must never select a replacement box with the same number.
function checkShippingSnapshot(boxes, snapshot) {
  if (!Array.isArray(snapshot) || !snapshot.length || snapshot.length !== boxes.length) {
    throw new ShippingStateConflict("대상 박스가 변경되었습니다. 목록을 다시 확인해주세요.");
  }
  const expected = new Map(snapshot.map(item => [item.boxId, item]));
  for (const box of boxes) {
    const item = expected.get(box.boxId);
    if (!box.boxId || !item || item.quantity !== number(box.quantity) || item.number !== integer(box.number)
        || normalizeStatus(item.status) !== normalizeStatus(box.rawStatus || box.status)
        || text(item.shippingUpdatedAt) !== text(box.shippingUpdatedAt)
        || (item.shippingType !== undefined && text(item.shippingType) !== text(box.shippingType))
        || (item.shippingDate !== undefined && text(item.shippingDate) !== text(box.shippingDate))
        || (item.correctionCount !== undefined && item.correctionCount !== (box.stockCorrections?.length || 0))
        || text(item.inventoryCategory) !== text(box.inventoryCategory)) {
      throw new ShippingStateConflict(`${box.number}번 박스의 수량 또는 상태가 변경되었습니다. 다시 확인해주세요.`);
    }
  }
}

function moveBoxBalance(state, boxes, payload, changes, parts) {
  checkShippingSnapshot(boxes, payload.expectedBoxes);
  const source = boxes.find(b => b.boxId === payload.fromBoxId);
  const target = boxes.find(b => b.boxId === payload.toBoxId);
  const amount = payload.moveQuantity;
  if (!payload.productId || !payload.managementId || boxes.length !== 2 || !source || !target || source === target
      || boxes.some(b => b.productId !== payload.productId || b.managementId !== payload.managementId
        || b.sourceBoxId || number(b.quantity) <= 0 || normalizeStatus(b.rawStatus || b.status) !== "보관"
        || /자사재고|사출보관재고/.test(text(b.inventoryCategory).replace(/\s/g, "")))
      || !Number.isSafeInteger(amount) || amount <= 0 || amount > number(source.quantity)
      || !Number.isSafeInteger(number(target.quantity) + amount)) {
    throw new ValidationError("같은 입고 건의 서로 다른 보관 박스와 이동 수량을 확인해주세요.");
  }
  for (const box of boxes) {
    const before = number(box.quantity);
    box.quantity = before + (box === source ? -amount : amount);
    box.currentQuantity = formatEa(box.quantity);
    box.shippingUpdatedAt = parts.timestamp;
    box.repackHistory = [...(box.repackHistory || []), {
      from:source.boxId, to:target.boxId, quantity:amount, before, after:box.quantity,
      at:parts.timestamp, actor:text(payload.userName || "Admin")
    }];
  }
  upsertBoxes(boxes, changes);
  touchInventoryRecords(state, [source.managementId], changes, {preserveStorage:true});
  const related = state.boxes.filter(b => b.managementId === source.managementId && b.productId === source.productId);
  return {managementId:source.managementId, status:resolveAggregateStockStatus(related), updatedBoxRows:2,
    commonContainerBoxChanges:{upserts:boxes.map(clone), deletes:[]}};
}

// Corrections are per physical box. Only a completely missing box leaves active stock.
function correctShippingStock(state, boxes, payload, changes, parts) {
  checkShippingSnapshot(boxes, payload.expectedBoxes);
  const action = payload.status;
  const reason = text(payload.note);
  if (!reason || !payload.productId || !payload.managementId) throw new ValidationError("대상 제품과 처리 사유를 확인해주세요.");
  const actor = text(payload.userName || "Admin");
  for (const box of boxes) {
    const status = normalizeStatus(box.rawStatus || box.status);
    const stored = status === "보관" && number(box.quantity) > 0;
    const classified = /^(자사재고|사출보관재고)$/.test(text(box.inventoryCategory).replace(/\s/g, ""));
    const history = box.stockCorrections || [];
    if (box.sourceBoxId || box.productId !== payload.productId || box.managementId !== payload.managementId) {
      throw new ValidationError("원래 재고 박스만 선택해주세요.");
    }
    const entry = {action, reason, actor, at:parts.timestamp, before:number(box.quantity), category:text(box.inventoryCategory)};
    if (action === "보관구분해제") {
      if (!stored || !classified) throw new ShippingStateConflict("보관 재고 구분을 다시 확인해주세요.");
      Object.assign(box, {inventoryCategory:"", inventoryClassifiedAt:"", inventoryClassifier:""});
    } else if (action === "재고차감") {
      const missing = payload.boxQuantities?.[box.number];
      if (!stored || classified || !Number.isSafeInteger(missing) || missing < 1 || missing > entry.before) {
        throw new ValidationError(`${box.number}번의 보관 상태와 부족 수량을 확인해주세요.`);
      }
      entry.missing = missing;
      if (missing === entry.before) {
        Object.assign(box, {status:"출고완료", rawStatus:"출고완료(재고조정)", shippingType:"재고조정",
          shippingDate:`(조정일)${parts.date}`, shippingTime:parts.time, shipper:actor});
      } else {
        box.quantity = entry.before - missing;
      }
    } else {
      const previous = history.at(-1);
      const fullyRemoved = status === "출고완료" && box.shippingType === "재고조정";
      if (classified || (!stored && !fullyRemoved) || previous?.action !== "재고차감"
          || (fullyRemoved && previous.before !== number(box.quantity))
          || previous.at !== box.shippingUpdatedAt || previous.after !== (fullyRemoved ? 0 : number(box.quantity))
          || payload.correctionIndexes?.[box.number] !== history.length) {
        throw new ShippingStateConflict("조정 뒤 변경된 박스입니다. 최근 처리 내역을 다시 확인해주세요.");
      }
      entry.before = previous.after;
      box.quantity = previous.before;
      if (fullyRemoved) Object.assign(box, {status:"보관",rawStatus:"보관",shippingType:"",shippingDate:"",shippingTime:"",shipper:""});
    }
    entry.after = box.shippingType === "재고조정" ? 0 : number(box.quantity);
    box.currentQuantity = formatEa(box.quantity);
    box.shippingUpdatedAt = parts.timestamp;
    box.stockCorrections = [...history, entry];
    box.note = [text(box.note), `[${action} ${parts.timestamp}] ${entry.before} → ${entry.after}개 · ${actor} · ${reason}`].filter(Boolean).join("\n");
  }
  upsertBoxes(boxes, changes);
  touchInventoryRecords(state, [payload.managementId], changes, {preserveStorage:true});
  const related = state.boxes.filter(b => b.managementId === payload.managementId && b.productId === payload.productId);
  return {managementId:payload.managementId, status:resolveAggregateStockStatus(related), updatedBoxRows:boxes.length,
    commonContainerBoxChanges:{upserts:boxes.map(clone), deletes:[]}};
}


function validateShippingOrder(state, payload, quantity) {
  if (!payload.shippingOrderId) return;
  const record = state.records.find(r => r.managementId === payload.managementId && r.productId === payload.productId);
  const order = state.shippingOrder;
  if (!order || order.purchaseOrderId !== payload.shippingOrderId || order.productId !== payload.productId
      || record?.purchaseOrderId !== payload.shippingOrderId || ["발주완료","임의 완료","취소"].includes(order.status)
      || !Number.isSafeInteger(order.remainingShippingQuantity) || quantity > order.remainingShippingQuantity) {
    throw new ShippingStateConflict("발주 연결 또는 미출고 수량이 변경되었습니다. 발주와 출고 수량을 다시 확인해주세요.");
  }
}

function applyQuantityShipping(state, boxes, payload, changes, parts, plans, completesWithInspection, ordinary = false) {
  const cancelling = payload.status === "보관";
  const touched = new Map();
  const shippedBoxes = [];
  const remainingBoxes = [];
  if (cancelling && payload.expectedSourceBoxes) {
    const sourceIds = new Set(boxes.map(box => box.sourceBoxId).filter(Boolean));
    const originals = state.boxes.filter(box => sourceIds.has(box.boxId) &&
      box.managementId === payload.managementId && box.productId === payload.productId);
    if (originals.length !== sourceIds.size) throw new ShippingStateConflict("원래 박스가 변경되었습니다. 최신 목록을 확인해주세요.");
    checkShippingSnapshot(originals, payload.expectedSourceBoxes);
  }
  if (!cancelling && !/^[A-Za-z0-9-]{8,100}$/.test(text(payload.commonContainerShipmentId))) {
    throw new ValidationError("출고 요청을 다시 확인해주세요.");
  }
  for (const box of boxes) {
    if (cancelling) {
      if (payload.allowCancelCompleted === true && !box.sourceBoxId && isNormalCompletedShipment(box)) {
        recordCommonContainerShipping(box, null, "보관", parts, payload);
        Object.assign(box, {status:"보관", rawStatus:"보관", shippingDate:"", shippingTime:"", shippingType:"", shipper:"", shippingUpdatedAt:parts.timestamp});
        clearShippingInspection(box);
        touched.set(box.boxId, box);
        continue;
      }
      if (!payload.allowCancelCompleted || !box.sourceBoxId || normalizeStatus(box.rawStatus || box.status) !== "출고완료") {
        throw new ValidationError("수량 출고 내역을 선택해 출고 취소해주세요.");
      }
      const source = state.boxes.find(item => item.boxId === box.sourceBoxId && item.managementId === box.managementId && item.productId === box.productId);
      if (!source || /출고완료|폐기|보류/.test(normalizeStatus(source.rawStatus || source.status))) {
        throw new ValidationError("원래 박스 상태를 확인한 후 출고를 취소해주세요.");
      }
      if ((box.ordinaryQuantityShipment && normalizeStatus(source.rawStatus || source.status) !== "보관")
          || /자사재고|사출보관재고/.test(text(source.inventoryCategory).replace(/\s/g, ""))) {
        throw new ValidationError("원래 박스의 대기 또는 보관 구분을 확인한 후 취소해주세요.");
      }
      source.quantity = number(source.quantity) + number(box.quantity);
      source.currentQuantity = formatEa(source.quantity);
      source.shippingUpdatedAt = parts.timestamp;
      source.commonContainerShippingHistory = [...(source.commonContainerShippingHistory || []), {
        action: "출고취소", at: parts.timestamp, actor: text(payload.userName || payload.shipper || "Admin"),
        shipmentBoxId: box.boxId, products: clone(box.shippingAllocations || []), remainingQuantity: source.quantity
      }];
      touched.set(source.boxId, source);
      changes.inventoryBoxes.deletes.push(box.boxId);
      state.boxes = state.boxes.filter(item => item.boxId !== box.boxId);
      continue;
    }
    const status = normalizeStatus(box.rawStatus || box.status);
    if (/출고완료|폐기|보류/.test(status) || box.sourceBoxId || number(box.quantity) <= 0) {
      throw new ShippingStateConflict(`${box.number}번 박스는 출고할 잔량이 없거나 출고할 수 없는 상태입니다.`);
    }
    if (status !== "출고대기" && !completesWithInspection) throw new ValidationError(`${box.number}번 박스는 출고 검수가 완료되지 않았습니다.`);
    if ((box.commonContainerShippingHistory || []).some(item => item.shipmentId === payload.commonContainerShipmentId)) {
      throw new ShippingStateConflict("이미 처리된 출고 요청입니다. 최신 잔량을 확인해주세요.");
    }
    const allocations = plans.get(box.boxId);
    if (!ordinary && !allocations) throw new ValidationError("공용용기 출고 제품을 다시 지정해주세요.");
    const quantity = ordinary ? payload.boxQuantities[box.number] : allocations.reduce((sum, item) => sum + item.quantity, 0);
    const shipment = { ...clone(box),
      boxId: `${box.boxId}-S-${payload.commonContainerShipmentId}`,
      number: Math.max(0, ...state.boxes.filter(item => item.managementId === box.managementId && item.productId === box.productId).map(item => integer(item.number))) + 1,
      sourceBoxId: box.boxId, sourceBoxNumber: box.number, commonContainerShipmentId: payload.commonContainerShipmentId,
      quantity, currentQuantity: formatEa(quantity), boxQuantity: formatEa(quantity),
      status: "출고완료", rawStatus: "출고완료", shippingUpdatedAt: parts.timestamp,
      shippingDate: text(payload.shippingDate || parts.date), shippingTime: text(payload.shippingTime || parts.time),
      shippingType: "정상출고", shipper: text(payload.shipper || payload.userName || "Admin"),
      qrData: "", qrGeneratedAt: "", shippingAllocations: clone(allocations), commonContainerShippingHistory: []
    };
    if (ordinary) {
      shipment.ordinaryQuantityShipment = true;
      shipment.defectPhotoFolderUrl = mergeAttachmentUrls(box.defectPhotoFolderUrl, payload.defectPhotoFolderUrl);
      shipment.defectPhotoCount = number(box.defectPhotoCount) + number(payload.defectPhotoCount);
      delete shipment.repackHistory;
    }
    delete shipment.stockCorrections;
    delete shipment.commonContainerSource;
    delete shipment.originalCommonContainerQuantity;
    if (state.boxes.some(item => item.boxId === shipment.boxId)) throw new ShippingStateConflict("이미 처리된 출고 요청입니다.");
    if (payload.autoShippingInspection) Object.assign(shipment, {
      inspectionDate: text(payload.inspectionDate || parts.date), inspectionTime: text(payload.inspectionTime || parts.time),
      inspector: text(payload.inspector || payload.shipper || "Admin"), inspectionQuantity: number(payload.inspectionQuantity),
      defectQuantity: number(payload.defectQuantity), defectRate: number(payload.defectRate), defectReason: text(payload.defectReason || "양호")
    });
    recordCommonContainerShipping(shipment, allocations, "출고완료", parts, payload);
    box.originalCommonContainerQuantity ??= number(box.quantity);
    box.commonContainerSource = true;
    box.quantity = number(box.quantity) - quantity;
    box.currentQuantity = formatEa(box.quantity);
    box.shippingUpdatedAt = parts.timestamp;
    box.shippingAllocations = [];
    if (ordinary || box.quantity === 0) { box.status = "보관"; box.rawStatus = "보관"; clearShippingInspection(box); }
    // Even an exhausted source retains its identity. Only shipment rows count as shipped stock.
    box.commonContainerShippingHistory = [...(box.commonContainerShippingHistory || []), {
      action: "출고완료", at: parts.timestamp, actor: shipment.shipper,
      shipmentId: payload.commonContainerShipmentId, shipmentBoxId: shipment.boxId,
      products: clone(allocations), shippedQuantity: quantity, remainingQuantity: box.quantity
    }];
    touched.set(box.boxId, box);
    touched.set(shipment.boxId, shipment);
    state.boxes.push(shipment);
    shippedBoxes.push(shipment);
  }
  for (const box of touched.values()) if (!box.sourceBoxId) remainingBoxes.push(clone(box));
  upsertBoxes([...touched.values()], changes);
  touchInventoryRecords(state, boxes.map(box => box.managementId), changes);
  const related = state.boxes.filter(box => box.managementId === payload.managementId && (!payload.productId || box.productId === payload.productId));
  return {
    managementId: payload.managementId, status: resolveAggregateStockStatus(related), updatedBoxRows: boxes.length,
    isPartialShipping: related.some(box => number(box.quantity) > 0 && !/출고완료|폐기/.test(normalizeStatus(box.rawStatus || box.status))),
    selectedBoxes: boxes.map(box => box.number), remainingBoxes, shippedBoxes,
    commonContainerBoxChanges: { upserts: [...touched.values()].map(box => clone(box)), deletes: [...changes.inventoryBoxes.deletes] }
  };
}

function touchInventoryRecords(state, managementIds, changes, { preserveStorage = false } = {}) {
  const ids = new Set(managementIds.map(text));
  state.records.filter((row) => ids.has(text(row.managementId))).forEach((row) => {
    const related = state.boxes.filter((box) => text(box.managementId) === text(row.managementId) && text(box.productId) === text(row.productId));
    const active = related.filter((box) => number(box.quantity) > 0 && !/출고완료|폐기/.test(normalizeStatus(box.rawStatus || box.status)));
    const shipped = related.filter((box) => /출고완료/.test(normalizeStatus(box.rawStatus || box.status)));
    row.storage = (preserveStorage ? row.storage : active[0]?.storage || row.storage) || "미지정";
    row.stockStatus = resolveAggregateStockStatus(related);
    row.processStatus = row.stockStatus;
    row.currentBoxCount = formatBox(active.length);
    row.boxTotalCount = formatBox(active.length);
    row.currentTotalQuantity = formatEa(active.reduce((sum, box) => sum + number(box.quantity), 0));
    row.shippingDate = shipped.map((box) => text(box.shippingDate)).sort().at(-1) || "";
    row.shippingUpdatedAt = related.map((box) => text(box.shippingUpdatedAt)).sort().at(-1) || "";
    row.inventoryAdjustmentBoxCount = shipped.filter((box) => text(box.shippingType) === "재고조정").length;
    row.inventoryAdjustmentQuantity = shipped.filter((box) => text(box.shippingType) === "재고조정").reduce((sum, box) => sum + number(box.quantity), 0);
    row.lastInventoryCheckedAt = related.map((box) => text(box.lastInventoryCheckedAt)).sort().at(-1) || row.lastInventoryCheckedAt || "";
    const oldKey = text(row.recordKey || inventoryKey(row.managementId, row.productId, row.originalStorage || row.storage));
    const nextKey = preserveStorage ? oldKey : inventoryKey(row.managementId, row.productId, row.storage);
    if (oldKey !== nextKey) changes.inventoryRecords.deletes.push(oldKey);
    row.recordKey = nextKey;
    row.originalStorage = row.storage;
    changes.inventoryRecords.upserts.push({
      record_key: nextKey,
      management_id: row.managementId,
      product_id: row.productId,
      storage: row.storage,
      data: row
    });
  });
}

function parseProductHourlyProductionRate(value) {
  if (value === null || value === undefined || String(value).trim() === "" || String(value).trim() === "-") return null;
  const rate = typeof value === "number" ? value : Number(String(value).replaceAll(",", "").trim());
  if (!Number.isFinite(rate) || rate <= 0 || rate > Number.MAX_SAFE_INTEGER) throw new ValidationError("시간당 평균 생산량은 0보다 큰 숫자로 입력해주세요.");
  return rate;
}

function createOrUpdateProduct(action, payload, state, changes, now) {
  const products = state.products;
  const requestedId = text(payload.productId || payload.productCode || payload["제품 ID"] || payload["제품ID"]);
  const current = action === "updateProduct"
    ? products.find((item) => text(item.productId || item.productCode) === requestedId)
    : null;
  if (action === "updateProduct" && !current) throw new ValidationError("수정할 제품을 찾을 수 없습니다.");
  const clientName = text(payload["업체명"] ?? payload.clientName ?? current?.clientName);
  const productName = text(payload["제품명"] ?? payload.productName ?? current?.productName);
  const boxQuantity = payload["박스당 수량"] ?? payload.boxQuantity ?? current?.boxQuantity;
  const trayQuantity = payload["트레이 수량"] ?? payload.trayQuantity ?? current?.trayQuantity;
  if (!clientName || !productName || number(boxQuantity) <= 0 || number(trayQuantity) <= 0) throw new ValidationError("제품 필수값과 수량을 확인해주세요.");
  const hourlyProductionRate = parseProductHourlyProductionRate(
    Object.prototype.hasOwnProperty.call(payload, "시간당 평균 생산량") ? payload["시간당 평균 생산량"]
      : Object.prototype.hasOwnProperty.call(payload, "hourlyProductionRate") ? payload.hourlyProductionRate : current?.hourlyProductionRate
  );
  const automaticHourlyProductionRate = parseProductHourlyProductionRate(
    Object.prototype.hasOwnProperty.call(payload, "자동 인쇄 시간당 생산량") ? payload["자동 인쇄 시간당 생산량"]
      : Object.prototype.hasOwnProperty.call(payload, "automaticHourlyProductionRate") ? payload.automaticHourlyProductionRate : current?.automaticHourlyProductionRate
  );
  const process = getProductProcess(payload, current || {});
  const rateKeys = process.groups.length
    ? process.groups.map(group => group.map(step => `${step}도`).join("+"))
    : [process.finalProcess];
  const submittedRates = payload.processHourlyProductionRates;
  if (submittedRates !== undefined && (!submittedRates || typeof submittedRates !== "object" || Array.isArray(submittedRates))) {
    throw new ValidationError("공정별 시간당 생산량을 확인해주세요.");
  }
  if (submittedRates && Object.keys(submittedRates).some(key => !rateKeys.includes(key))) {
    throw new ValidationError("생산량의 공정 구성이 현재 제품과 일치하지 않습니다.");
  }
  const previousRates = current?.processHourlyProductionRates || {};
  const processHourlyProductionRates = Object.fromEntries(rateKeys.map(key =>
    [key, parseProductHourlyProductionRate(submittedRates === undefined ? previousRates[key] : submittedRates[key])]));
  const productId = current?.productId || requestedId || generateProductId(products, clientName);
  const parts = dateParts(now);
  const namesValue = payload["출고시 제품명 목록"] ?? current?.shippingProductNames ?? [];
  let shippingProductNames = Array.isArray(namesValue) ? namesValue.map(text).filter(Boolean) : [];
  if (!Array.isArray(namesValue)) {
    try { shippingProductNames = JSON.parse(text(namesValue) || "[]").map(text).filter(Boolean); } catch (_error) { shippingProductNames = []; }
  }
  const isCommonContainer = [true, "유", "예", "true", "1"].includes(payload["공용용기 제품"] ?? current?.isCommonContainer ?? false);
  const rawOverrides = Object.prototype.hasOwnProperty.call(payload, "shippingProductProcessOverrides")
    ? payload.shippingProductProcessOverrides
    : current?.shippingProductProcessOverrides;
  let parsedOverrides = {};
  if (isCommonContainer && rawOverrides !== undefined && rawOverrides !== null && rawOverrides !== "") {
    let sourceOverrides = rawOverrides;
    if (typeof sourceOverrides === "string") {
      try { sourceOverrides = JSON.parse(sourceOverrides); } catch (_error) { throw new ValidationError("세부 제품 공정 설정 형식을 확인해주세요."); }
    }
    if (!sourceOverrides || typeof sourceOverrides !== "object" || Array.isArray(sourceOverrides)) {
      throw new ValidationError("세부 제품 공정 설정 형식을 확인해주세요.");
    }
    const allowedNames = new Set(shippingProductNames);
    for (const [variantName, overrideInput] of Object.entries(sourceOverrides)) {
      const cleanName = text(variantName);
      if (!cleanName || !allowedNames.has(cleanName) || !overrideInput || typeof overrideInput !== "object") continue;
      const overrideProcess = getProductProcess(overrideInput, overrideInput);
      const overrideRateKeys = overrideProcess.groups.length
        ? overrideProcess.groups.map(group => group.map(step => `${step}도`).join("+"))
        : [overrideProcess.finalProcess];
      const overrideSubmittedRates = overrideInput.processHourlyProductionRates;
      if (overrideSubmittedRates !== undefined && (!overrideSubmittedRates || typeof overrideSubmittedRates !== "object" || Array.isArray(overrideSubmittedRates))) {
        throw new ValidationError(`${cleanName} 공정의 시간당 생산량을 확인해주세요.`);
      }
      if (overrideSubmittedRates && Object.keys(overrideSubmittedRates).some(key => !overrideRateKeys.includes(key))) {
        throw new ValidationError(`${cleanName} 생산량의 공정 구성이 일치하지 않습니다.`);
      }
      const overrideRates = Object.fromEntries(overrideRateKeys.map(key => [
        key,
        parseProductHourlyProductionRate(overrideSubmittedRates ? overrideSubmittedRates[key] : undefined)
      ]));
      const overrideAutoRate = parseProductHourlyProductionRate(overrideInput.automaticHourlyProductionRate);
      parsedOverrides[cleanName] = {
        finalProcess: overrideProcess.finalProcess,
        ...Object.fromEntries(overrideProcess.stages.map((method, index) => [`processStage${index + 1}`, method])),
        processGroups: overrideProcess.groups,
        processRoute: overrideProcess.groups.map(group => {
          const methods = group.map(step => overrideProcess.stages[step - 1]);
          return methods.every(method => method === methods[0])
            ? `${group.map(step => `${step}도`).join("+")}${methods[0] ? ` ${methods[0]}` : ""}`
            : group.map(step => `${step}도 ${overrideProcess.stages[step - 1]}`).join("+");
        }).join(" → ") || overrideProcess.finalProcess,
        processHourlyProductionRates: overrideRates,
        automaticHourlyProductionRate: overrideAutoRate
      };
    }
  }
  const productImageUrls = stringList(
    payload.productImageUrls ?? payload["제품 이미지 목록"] ?? current?.productImageUrls,
    payload.productImageUrl ?? payload["제품 이미지"] ?? current?.productImageUrl
  );
  const product = {
    ...(current || {}),
    registeredAt: current?.registeredAt || parts.date.replaceAll("-", "."),
    registeredTime: current?.registeredTime || parts.time,
    createdBy: current?.createdBy || text(payload["등록자"] || "Admin"),
    productId,
    productCode: productId,
    clientName,
    productName,
    color: dash(payload["색상"] ?? current?.color),
    isCommonContainer,
    commonContainerProduct: isCommonContainer ? "유" : "무",
    shippingProductTypeCount: isCommonContainer ? number(payload["출고시 제품 종류 수"] ?? shippingProductNames.length) : 0,
    shippingProductNames: isCommonContainer ? shippingProductNames : [],
    ...(isCommonContainer && Object.keys(parsedOverrides).length ? { shippingProductProcessOverrides: parsedOverrides } : {}),
    dustRemovalStatus: text(payload["박가루제거 유무"] ?? current?.dustRemovalStatus) || "무",
    flameTreatmentStatus: text(payload["화염처리 유무"] ?? current?.flameTreatmentStatus) || "무",
    useStatus: text(payload["사용 여부"] ?? current?.useStatus) || "사용중",
    finalProcess: process.finalProcess,
    ...Object.fromEntries(process.stages.map((method, index) => [`processStage${index + 1}`, method])),
    processGroups: process.groups,
    processRoute: process.groups.map(group => {
      const methods = group.map(step => process.stages[step - 1]);
      return methods.every(method => method === methods[0])
        ? `${group.map(step => `${step}도`).join("+")}${methods[0] ? ` ${methods[0]}` : ""}`
        : group.map(step => `${step}도 ${process.stages[step - 1]}`).join("+");
    }).join(" → ") || process.finalProcess,
    orderQuantity: text(payload["발주량"] ?? current?.orderQuantity) || "-",
    accumulatedInboundQuantity: current?.accumulatedInboundQuantity || "0 ea",
    boxQuantity: formatEa(number(boxQuantity)),
    trayQuantity: formatEa(number(trayQuantity)),
    hourlyProductionRate,
    automaticHourlyProductionRate,
    processHourlyProductionRates,
    productImageUrl: productImageUrls[0] || "",
    productImageUrls,
    dueDate: dash(payload["납기일"] ?? current?.dueDate),
    note: dash(payload["비고"] ?? current?.note),
    updatedAt: parts.date.replaceAll("-", "."),
    updatedTime: parts.time
  };
  if (!isCommonContainer || !Object.keys(parsedOverrides).length) delete product.shippingProductProcessOverrides;
  if (current) Object.assign(current, product); else products.push(product);
  if (current && (!isCommonContainer || !Object.keys(parsedOverrides).length)) delete current.shippingProductProcessOverrides;
  changes.products.upserts.push({ product_id: productId, data: product });
  return { productId, updated: Boolean(current) };
}

function createOrUpdatePurchaseOrder(action, payload, state, changes, now) {
  const id = text(payload.purchaseOrderId);
  const current = action === "updatePurchaseOrder" ? state.orders.find((item) => text(item.purchaseOrderId) === id) : null;
  if (action === "updatePurchaseOrder" && !current) throw new ValidationError("수정할 발주를 찾을 수 없습니다.");
  const logOrder = (order, action, reason = "") => {
    const event = { action, reason, at: order.updatedAt, by: text(payload.userName || payload.registrant || "Admin") };
    order.changeHistory = [...(Array.isArray(order.changeHistory) ? order.changeHistory : []), event];
  };
  if (current && ["complete", "reopen"].includes(payload.completionAction)) {
    const closed = payload.completionAction === "complete";
    if (current.status === "취소") throw new ValidationError("취소된 발주는 완료 처리할 수 없습니다.");
    const reason = text(payload.completionReason);
    if (closed && "completionReason" in payload && !reason) throw new ValidationError("마감 사유를 입력해주세요.");
    if (reason.length > 300) throw new ValidationError("마감 사유는 300자까지 입력해주세요.");
    current.status = closed ? "임의 완료" : "진행 중";
    current.storedStatus = current.status;
    if (closed) current.priorityShipping = false;
    current.updatedAt = dateParts(now).timestamp;
    current.manualCompletedAt = closed ? current.updatedAt : "";
    current.manualCompletedBy = closed ? text(payload.userName || "Admin") : "";
    current.manualCompletionReason = closed ? reason : "";
    logOrder(current, closed ? "수동 마감" : "마감 취소", reason);
    current.status = purchaseOrderStatus(current, dateParts(now).date);
    changes.purchaseOrders.upserts.push({ purchase_order_id: current.purchaseOrderId, product_id: current.productId, data: current });
    return { purchaseOrderId: current.purchaseOrderId, status: current.status };
  }
  if (current && ["setPriority", "clearPriority"].includes(payload.completionAction)) {
    const enable = payload.completionAction === "setPriority";
    if (enable && [current.status, current.storedStatus].some((s) => ["취소", "임의 완료"].includes(s))) {
      throw new ValidationError("완료되거나 취소된 발주는 우선 출고로 지정할 수 없습니다.");
    }
    const timestamp = dateParts(now).timestamp;
    const variant = text(current.shippingProductName);
    if (enable) {
      for (const sibling of state.orders) {
        if (sibling !== current && text(sibling.productId) === text(current.productId) && text(sibling.shippingProductName) === variant && sibling.priorityShipping) {
          sibling.priorityShipping = false;
          sibling.updatedAt = timestamp;
          logOrder(sibling, "우선 출고 해제");
          changes.purchaseOrders.upserts.push({ purchase_order_id: sibling.purchaseOrderId, product_id: sibling.productId, data: sibling });
        }
      }
    }
    current.priorityShipping = enable;
    current.updatedAt = timestamp;
    logOrder(current, enable ? "우선 출고 지정" : "우선 출고 해제");
    changes.purchaseOrders.upserts.push({ purchase_order_id: current.purchaseOrderId, product_id: current.productId, data: current });
    return { purchaseOrderId: current.purchaseOrderId, priorityShipping: enable };
  }
  const productId = text(payload.productId || current?.productId);
  const shippingProductName = text(Object.prototype.hasOwnProperty.call(payload, "shippingProductName") ? payload.shippingProductName : current?.shippingProductName);
  const total = integer(payload.totalOrderQuantity ?? current?.totalOrderQuantity);
  const startDate = text(payload.startDate || current?.startDate);
  const deliveryType = text(payload.deliveryType ?? current?.deliveryType ?? "date");
  if (!["date", "daily"].includes(deliveryType)) throw new ValidationError("납기 방식을 확인해주세요.");
  const dailyMinimumQuantity = deliveryType === "daily" ? Number(payload.dailyMinimumQuantity ?? current?.dailyMinimumQuantity) : null;
  if (deliveryType === "daily" && (!Number.isSafeInteger(dailyMinimumQuantity) || dailyMinimumQuantity <= 0)) {
    throw new ValidationError("일 최소 생산량은 1 이상의 정수로 입력해주세요.");
  }
  const endDate = deliveryType === "daily" ? "" : text(payload.endDate ?? current?.endDate);
  if (!productId || !text(payload.clientName || current?.clientName) || !text(payload.productName || current?.productName) || !startDate || total <= 0) throw new ValidationError("발주 필수값을 확인해주세요.");
  if (endDate && startDate > endDate) throw new ValidationError("납기일은 발주 시작일보다 빠를 수 없습니다.");
  const currentTotal = integer(current?.totalOrderQuantity);
  const accumulatedInbound = number(current?.accumulatedInboundQuantity);
  if (current && total < currentTotal && total < accumulatedInbound) throw new ValidationError("총 발주량은 현재 누적 입고량보다 작게 변경할 수 없습니다.");
  const orderRound = text(payload.orderRound ?? current?.orderRound);
  if (orderRound && state.orders.some((item) => item !== current && text(item.productId) === productId && text(item.shippingProductName) === shippingProductName && text(item.orderRound) === orderRound)) throw new ValidationError("동일 제품과 발주 차수가 이미 등록되어 있습니다.");
  const parts = dateParts(now);
  const orderId = current?.purchaseOrderId || generatePurchaseOrderId(state.orders, productId, now);
  const nextStatus = [current?.status, current?.storedStatus].includes("임의 완료") ? "임의 완료" : text(payload.status) === "취소" ? "취소" : "진행 중";
  const order = {
    ...(current || {}),
    purchaseOrderId: orderId,
    productId,
    clientName: text(payload.clientName || current?.clientName),
    productName: text(payload.productName || current?.productName),
    ...(shippingProductName ? { shippingProductName } : {}),
    orderRound,
    startDate,
    endDate,
    deliveryType,
    dailyMinimumQuantity,
    totalOrderQuantity: total,
    accumulatedInboundQuantity: accumulatedInbound,
    remainingQuantity: Math.max(total - accumulatedInbound, 0),
    inboundRate: total > 0 ? accumulatedInbound / total : 0,
    status: nextStatus,
    storedStatus: nextStatus,
    ...(current?.priorityShipping || payload.priorityShipping ? { priorityShipping: nextStatus === "취소" || nextStatus === "임의 완료" ? false : Boolean(payload.priorityShipping ?? current?.priorityShipping) } : {}),
    note: text(payload.note ?? current?.note),
    registrant: text(current?.registrant || payload.registrant || "Admin"),
    registeredAt: current?.registeredAt || parts.timestamp,
    updatedAt: parts.timestamp
  };
  if (!shippingProductName) delete order.shippingProductName;
  order.status = purchaseOrderStatus(order, parts.date);
  if (current) {
    const fields = { productId:"제품", shippingProductName:"세부 제품", orderRound:"발주명", totalOrderQuantity:"발주량",
      startDate:"발주일", endDate:"납기일", deliveryType:"납기 조건", dailyMinimumQuantity:"일 최소 생산량", note:"비고" };
    const changed = Object.entries(fields).filter(([key]) => String(current[key] ?? "") !== String(order[key] ?? "")).map(([,label]) => label);
    logOrder(order, nextStatus === "취소" ? "발주 취소" : current.status === "취소" ? "발주 복구" : "발주 수정", changed.join(", "));
    Object.assign(current, order);
    if (!shippingProductName) delete current.shippingProductName;
  } else state.orders.push(order);
  changes.purchaseOrders.upserts.push({ purchase_order_id: orderId, product_id: productId, data: order });
  return { purchaseOrderId: orderId };
}

function makeInboundRecord(payload, managementId, product, order, now, current = {}) {
  const remainders = normalizeRemainders(payload);
  const boxQuantity = integer(payload.boxQuantity);
  const fullBoxes = integer(payload.inboundBoxCount);
  const totalBoxes = fullBoxes + remainders.length;
  const totalQuantity = boxQuantity * fullBoxes + remainders.reduce((sum, value) => sum + value, 0);
  const inspectionQuantity = integer(payload.inspectionQuantity);
  const defectQuantity = integer(payload.defectQuantity);
  if (!text(payload.inboundDate) || !text(payload.inboundTime) || !text(payload.inboundType) || !text(payload.storage) || boxQuantity <= 0 || totalBoxes <= 0) throw new ValidationError("입고 필수값과 수량을 확인해주세요.");
  const parts = dateParts(now);
  return {
    ...current,
    status: text(payload.stockStatus || payload.status || current.status) || "보관",
    managementId,
    registeredAt: current.registeredAt || parts.displayDate,
    registrant: text(payload.registrant || current.registrant || "Admin"),
    inboundDate: text(payload.inboundDate),
    inboundTime: text(payload.inboundTime),
    inboundType: text(payload.inboundType),
    dueDate: dash(order?.endDate || payload.dueDate || current.dueDate),
    purchaseOrderId: order?.purchaseOrderId || text(payload.purchaseOrderId),
    purchaseOrderRound: order?.orderRound || "",
    clientName: text(payload.clientName || product?.clientName || current.clientName),
    productId: text(payload.productId || product?.productId || current.productId),
    productName: text(product?.productName || payload.productName || current.productName),
    batch: dash(payload.batch),
    process: text(product?.finalProcess || payload.process || current.process),
    storage: text(payload.storage),
    boxQuantity: formatEa(boxQuantity),
    trayQuantity: formatEa(number(product?.trayQuantity || payload.trayQuantity || current.trayQuantity)),
    inboundBoxCount: formatBox(fullBoxes),
    remainQuantity: formatEa(remainders.reduce((sum, value) => sum + value, 0)),
    remainderQuantities: remainders,
    boxTotalCount: formatBox(totalBoxes),
    inboundTotalQuantity: formatEa(totalQuantity),
    inspectionQuantity: formatEa(inspectionQuantity),
    defectQuantity: formatEa(defectQuantity),
    defectRate: `${inspectionQuantity > 0 ? Math.round((defectQuantity / inspectionQuantity) * 100) : 0}%`,
    defectReason: dash(payload.defectReason || "양호"),
    invoiceFileUrl: text(payload.invoiceFileUrl) || current.invoiceFileUrl || "-",
    defectPhotoUrls: text(payload.defectPhotoUrls) || current.defectPhotoUrls || "-",
    qrPrintStatus: current.qrPrintStatus || "미인쇄",
    qrGeneratedCount: number(current.qrGeneratedCount),
    note: dash(payload.note)
  };
}

function createOrUpdateInbound(action, payload, state, changes, now) {
  const parts = dateParts(now);
  const productId = text(payload.productId);
  const product = state.products.find((item) => text(item.productId || item.productCode) === productId);
  if (!product) throw new ValidationError("선택한 제품을 찾을 수 없습니다.");
  const requestedOrderId = text(payload.purchaseOrderId);
  const order = requestedOrderId ? state.orders.find((item) => text(item.purchaseOrderId) === requestedOrderId) : null;
  if (requestedOrderId && !order) throw new ValidationError("선택한 발주 건을 찾을 수 없습니다.");
  if (order && text(order.productId) !== productId) throw new ValidationError("선택한 발주와 입고 제품이 일치하지 않습니다.");
  if (order?.status === "취소") throw new ValidationError("취소된 발주에는 입고를 등록할 수 없습니다.");
  const currentManagementId = text(payload.managementId);
  const currentInbound = action === "updateInbound" ? state.inbounds.find((item) => text(item.managementId) === currentManagementId && (!productId || text(item.productId) === productId)) : null;
  const currentRecord = action === "updateInbound" ? state.records.find((item) => text(item.managementId) === currentManagementId && (!productId || text(item.productId) === productId)) : null;
  if (action === "updateInbound" && !currentRecord) throw new ValidationError("수정할 입고 내역을 찾을 수 없습니다.");
  const managementId = currentManagementId || generateManagementId(state.inbounds, state.records, productId, now);
  const rawPreviousOrderId = text(currentInbound?.purchaseOrderId ?? currentRecord?.purchaseOrderId);
  const previousPurchaseOrderId = rawPreviousOrderId === "-" ? "" : rawPreviousOrderId;
  const inbound = makeInboundRecord(payload, managementId, product, order, now, currentInbound || currentRecord || {});
  const nextPurchaseOrderId = text(inbound.purchaseOrderId) === "-" ? "" : text(inbound.purchaseOrderId);
  const purchaseOrderChanged = action === "updateInbound" && previousPurchaseOrderId !== nextPurchaseOrderId;
  const previousBoxes = state.boxes.filter((box) => text(box.managementId) === managementId && text(box.productId) === productId);
  const hasProcessedBoxes = previousBoxes.some(isProcessedInboundBox);
  const baselineRecord = currentInbound || currentRecord || {};
  const currentRemainders = normalizeRemainders(baselineRecord);
  const nextRemainders = normalizeRemainders(payload);
  const previousBoxesByNumber = [...previousBoxes].sort((left, right) => integer(left.number) - integer(right.number));
  const currentFullBoxCount = integer(baselineRecord.inboundBoxCount);
  const nextFullBoxCount = integer(payload.inboundBoxCount);
  const nextBoxQuantity = integer(payload.boxQuantity);
  const nextQuantities = [...Array.from({ length: nextFullBoxCount }, () => nextBoxQuantity), ...nextRemainders];
  const preservesBoxConfiguration = action === "updateInbound"
    && Boolean(currentRecord)
    && nextBoxQuantity === integer(baselineRecord.boxQuantity)
    && nextFullBoxCount === currentFullBoxCount
    && nextRemainders.length === currentRemainders.length
    && nextRemainders.every((quantity, index) => quantity === currentRemainders[index]);
  const preservesProcessedBoxIdentity = currentRecord
    && integer(payload.boxQuantity) === integer(currentRecord.boxQuantity)
    && integer(payload.inboundBoxCount) === integer(currentRecord.inboundBoxCount)
    && nextRemainders.length === normalizeRemainders(currentRecord).length
    && previousBoxesByNumber.length === integer(currentRecord.inboundBoxCount) + normalizeRemainders(currentRecord).length;
  const updatesProcessedInventoryInPlace = action === "updateInbound"
    && hasProcessedBoxes
    && preservesProcessedBoxIdentity;
  const relocatesProcessedInventory = updatesProcessedInventoryInPlace
    && text(currentRecord.storage) !== text(inbound.storage);
  const hasProductionHistory=previousBoxes.some(box=>box.isAdditionalProduction || box.productionUses?.length);
  const hasInboundCancellation = previousBoxes.some(isInboundCancelledBox);
  const hasCommonContainerBoxes = previousBoxes.some(box => box.sourceBoxId || box.commonContainerSource || box.stockCorrections?.length || box.repackHistory?.length || box.commonContainerShippingHistory?.length);
  const preservesSplitBoxes = Boolean(currentInbound?.inboundSplitSourceId || currentRecord?.inboundSplitSourceId);
  const isCommonContainerProduct = Boolean(product && commonContainerInfo(product).isCommonContainer);
  const summarizeShippedBoxes = (boxes) => {
    const shippedBoxes = boxes.filter(box => isNormalCompletedShipment(box) && number(box.quantity) > 0);
    let autoLinkedToOrder = 0;
    let needsReview = 0;
    for (const box of shippedBoxes) {
      const allocs = Array.isArray(box.shippingAllocations) ? box.shippingAllocations : [];
      if (allocs.length) {
        const matchesNext = allocs.every((alloc) => {
          const ids = Array.isArray(alloc?.orderAllocations) && alloc.orderAllocations.length
            ? alloc.orderAllocations.map((entry) => text(entry?.purchaseOrderId)).filter(Boolean)
            : (text(alloc?.purchaseOrderId) ? [text(alloc.purchaseOrderId)] : []);
          if (!nextPurchaseOrderId) return ids.length === 0;
          return ids.length === 1 && ids[0] === nextPurchaseOrderId;
        });
        if (!matchesNext) needsReview += 1;
        continue;
      }
      const directOrderId = text(box.shippingPurchaseOrderId);
      const explicitUnlinked = text(box.shippingOrderOverride) === "unlinked";
      if (directOrderId || explicitUnlinked) {
        if (directOrderId !== nextPurchaseOrderId) needsReview += 1;
        continue;
      }
      if (isCommonContainerProduct) {
        if (nextPurchaseOrderId) autoLinkedToOrder += 1;
        needsReview += 1;
      } else if (nextPurchaseOrderId) {
        autoLinkedToOrder += 1;
      }
    }
    return { total: shippedBoxes.length, autoLinkedToOrder, needsReview, isCommonContainer: isCommonContainerProduct };
  };
  if (preservesSplitBoxes && (
    nextBoxQuantity !== integer(currentRecord.boxQuantity) ||
    nextFullBoxCount !== currentFullBoxCount ||
    JSON.stringify(nextRemainders) !== JSON.stringify(currentRemainders)
  )) {
    throw new ValidationError("발주를 나눈 입고는 기존 박스와 QR을 유지하기 위해 박스 구성을 변경할 수 없습니다.");
  }
  if (action === "updateInbound" && hasInboundCancellation && (
    nextBoxQuantity !== integer(currentRecord.boxQuantity) ||
    nextFullBoxCount !== currentFullBoxCount ||
    JSON.stringify(nextRemainders) !== JSON.stringify(currentRemainders)
  )) throw new ValidationError("입고 취소 이력이 있어 기존 박스 구성은 변경할 수 없습니다.");

  if(action==="updateInbound" && hasProductionHistory && (nextBoxQuantity!==integer(currentRecord.boxQuantity)
    || nextFullBoxCount!==currentFullBoxCount || JSON.stringify(nextRemainders)!==JSON.stringify(currentRemainders))) {
    throw new ValidationError("추가 생산·사출 사용 이력이 있어 입고 박스 구성을 변경할 수 없습니다. 기존 수량과 QR을 유지해주세요.");
  }
  const existingStock = text(payload.category || payload.entryCategory || payload.inboundType).replace(/\s/g, "") === "기존재고";
  if (!existingStock) {
    const oldKey = currentInbound ? inboundKey(currentInbound.managementId, currentInbound.productId) : "";
    const key = inboundKey(managementId, productId);
    if (oldKey && oldKey !== key) changes.inbounds.deletes.push(oldKey);
    if (currentInbound) Object.assign(currentInbound, inbound); else state.inbounds.push(inbound);
    changes.inbounds.upserts.push({ record_key: key, management_id: managementId, product_id: productId, inbound_date: inbound.inboundDate, data: inbound });
  }
  const record = {
    ...(currentRecord || inbound),
    ...inbound,
    finalProcess: inbound.process,
    stockStatus: inbound.status,
    processStatus: inbound.status,
    currentBoxCount: inbound.boxTotalCount,
    currentTotalQuantity: inbound.inboundTotalQuantity,
    countsAsInventory: true,
    allShippingBoxes: undefined,
    activeShippingBoxes: undefined,
    shippedShippingBoxes: undefined
  };

  // Metadata, purchase-order and location-only edits preserve canonical boxes, including partial/shipped/common-container boxes.
  const relocatesWithoutQuantityChange = preservesBoxConfiguration
    && text(currentRecord.storage) !== text(inbound.storage);
  const preservesCanonicalBoxes = action === "updateInbound"
    && (relocatesWithoutQuantityChange
      || hasProductionHistory
      || hasInboundCancellation
      || preservesSplitBoxes
      || (preservesBoxConfiguration && previousBoxes.length > 0 && (hasProcessedBoxes || hasCommonContainerBoxes || purchaseOrderChanged)));
  if (preservesCanonicalBoxes) {
    Object.assign(currentRecord, record);
    const movedBoxes = text(currentRecord.originalStorage || currentRecord.storage) !== text(inbound.storage) || relocatesWithoutQuantityChange
      ? previousBoxes.filter((box) => number(box.quantity) > 0
        && !box.sourceBoxId
        && !/출고완료|폐기/.test(normalizeStatus(box.rawStatus || box.status))
        && text(box.storage) !== text(inbound.storage))
      : [];
    movedBoxes.forEach((box) => {
      box.storage = inbound.storage;
      box.inventoryMovedAt = parts.timestamp;
      box.inventoryMover = text(payload.registrant || payload.userName || "Admin");
    });
    const relinkedBoxes = preservesSplitBoxes && purchaseOrderChanged
      ? previousBoxes.filter(box => !isInboundCancelledBox(box)) : [];
    relinkedBoxes.forEach(box => Object.assign(box, {
      purchaseOrderId: inbound.purchaseOrderId, purchaseOrderRound: inbound.purchaseOrderRound, dueDate: inbound.dueDate
    }));
    const touchedBoxes = [...new Set([...movedBoxes, ...relinkedBoxes])];
    upsertBoxes(touchedBoxes, changes);
    touchInventoryRecords(state, [managementId], changes);
    recalculateOrders(state.orders, state.inbounds, changes, parts.date);
    recalculateProductInbound(state.products, state.records, state.boxes, changes, new Set([productId]));
    const shippedBoxSummary = summarizeShippedBoxes(previousBoxes);
    return {
      managementId,
      boxCount: previousBoxes.length,
      boxIds: previousBoxes.map((box) => box.boxId),
      updatedBoxRows: touchedBoxes.length,
      storage: inbound.storage,
      previousPurchaseOrderId,
      purchaseOrderId: nextPurchaseOrderId,
      purchaseOrderChanged,
      shippedBoxSummary,
      ...(preservesSplitBoxes ? { preservedSplitBoxes: true } : {}),
      ...(hasCommonContainerBoxes || hasProcessedBoxes || purchaseOrderChanged ? { preservedCanonicalBoxes: true } : {})
    };
  }

  if (updatesProcessedInventoryInPlace) {
    Object.assign(currentRecord, record);
    const changedBoxesById = new Map();
    previousBoxesByNumber.slice(currentFullBoxCount).forEach((box, index) => {
      if (number(box.quantity) === nextRemainders[index]) return;
      box.quantity = nextRemainders[index];
      box.quantityAdjustedAt = parts.timestamp;
      box.quantityAdjuster = text(payload.registrant || payload.userName || "Admin");
      changedBoxesById.set(box.boxId, box);
    });
    const movableBoxes = relocatesProcessedInventory
      ? previousBoxes.filter((box) => (
        number(box.quantity) > 0
        && !box.sourceBoxId
        && !/출고완료|폐기/.test(normalizeStatus(box.rawStatus || box.status))
      ))
      : [];
    if (relocatesProcessedInventory) {
      movableBoxes.forEach((box) => {
        box.storage = inbound.storage;
        box.inventoryMovedAt = parts.timestamp;
        box.inventoryMover = text(payload.registrant || payload.userName || "Admin");
        changedBoxesById.set(box.boxId, box);
      });
    }
    const changedBoxes = [...changedBoxesById.values()];
    upsertBoxes(changedBoxes, changes);
    touchInventoryRecords(state, [managementId], changes);
    recalculateOrders(state.orders, state.inbounds, changes, parts.date);
    recalculateProductInbound(state.products, state.records, state.boxes, changes, new Set([productId]));
    return {
      managementId,
      boxCount: previousBoxes.length,
      boxIds: previousBoxes.map((box) => box.boxId),
      updatedBoxRows: changedBoxes.length,
      storage: inbound.storage,
      previousPurchaseOrderId,
      purchaseOrderId: nextPurchaseOrderId,
      purchaseOrderChanged,
      shippedBoxSummary: summarizeShippedBoxes(previousBoxes)
    };
  }

  const oldRecordKey = currentRecord ? text(currentRecord.recordKey || inventoryKey(currentRecord.managementId, currentRecord.productId, currentRecord.storage)) : "";
  const recordKey = inventoryKey(managementId, productId, inbound.storage);
  if (oldRecordKey && oldRecordKey !== recordKey) changes.inventoryRecords.deletes.push(oldRecordKey);
  record.recordKey = recordKey;
  record.originalStorage = inbound.storage;
  if (currentRecord) Object.assign(currentRecord, record); else state.records.push(record);

  if (action === "updateInbound" && hasProcessedBoxes) {
    if (!preservesProcessedBoxIdentity) {
      const protectedBoxConflict = previousBoxesByNumber.some((box) => {
        if (!isProcessedInboundBox(box)) return false;
        const nextQuantity = nextQuantities[integer(box.number) - 1];
        return nextQuantity === undefined || nextQuantity !== integer(box.quantity);
      });
      if (protectedBoxConflict) throw new ValidationError(INBOUND_BOX_CONFIGURATION_CONFLICT);

      const previousBoxesById = new Map(previousBoxes.map((box) => [text(box.boxId), box]));
      const changedBoxes = [];
      const boxes = nextQuantities.map((quantity, index) => {
        const number = index + 1;
        const boxId = `${managementId}-B${String(number).padStart(3, "0")}`;
        const existingBox = previousBoxesById.get(boxId);
        if (existingBox && integer(existingBox.quantity) === quantity) {
          if (
            text(existingBox.storage) !== text(inbound.storage)
            && !/출고완료|폐기/.test(normalizeStatus(existingBox.rawStatus || existingBox.status))
          ) {
            existingBox.storage = inbound.storage;
            existingBox.inventoryMovedAt = parts.timestamp;
            existingBox.inventoryMover = text(payload.registrant || payload.userName || "Admin");
            changedBoxes.push(existingBox);
          }
          return existingBox;
        }
        const replacement = inventoryConfirmation.withInboundConfirmation({
          boxId,
          managementId,
          number,
          productId,
          productName: inbound.productName,
          quantity,
          status: "보관",
          rawStatus: "보관",
          storage: inbound.storage,
          inspectionDate: "",
          inspectionTime: "",
          inspectionQuantity: 0,
          defectQuantity: 0,
          defectRate: 0,
          defectReason: "",
          defectPhotoFolderUrl: "",
          shippingUpdatedAt: "",
          shippingDate: "",
          shippingTime: "",
          shippingType: "",
          transferCompany: "",
          shipper: "",
          ...(existingBox?.previousInboundProductIds ? { previousInboundProductIds: existingBox.previousInboundProductIds } : {}),
          lastInventoryCheckedAt: existingBox?.lastInventoryCheckedAt,
          inventoryConfirmationSource: existingBox?.inventoryConfirmationSource
        }, inbound);
        changedBoxes.push(replacement);
        return replacement;
      });
      const nextBoxIds = new Set(boxes.map((box) => box.boxId));
      previousBoxes
        .filter((box) => !nextBoxIds.has(box.boxId))
        .forEach((box) => changes.inventoryBoxes.deletes.push(box.boxId));
      state.boxes = state.boxes.filter((box) => !previousBoxes.includes(box));
      state.boxes.push(...boxes);
      upsertBoxes(changedBoxes, changes);
      touchInventoryRecords(state, [managementId], changes);
      recalculateOrders(state.orders, state.inbounds, changes, parts.date);
      recalculateProductInbound(state.products, state.records, state.boxes, changes, new Set([productId]));
      return {
        managementId,
        boxCount: boxes.length,
        boxIds: boxes.map((box) => box.boxId),
        updatedBoxRows: changedBoxes.length,
        deletedBoxRows: changes.inventoryBoxes.deletes.length
      };
    }
    const updatedRemainderBoxes = [];
    previousBoxesByNumber.slice(currentFullBoxCount).forEach((box, index) => {
      if (number(box.quantity) === nextRemainders[index]) return;
      box.quantity = nextRemainders[index];
      box.quantityAdjustedAt = parts.timestamp;
      box.quantityAdjuster = text(payload.registrant || payload.userName || "Admin");
      updatedRemainderBoxes.push(box);
    });
    upsertBoxes(updatedRemainderBoxes, changes);
    touchInventoryRecords(state, [managementId], changes);
    recalculateOrders(state.orders, state.inbounds, changes, dateParts(now).date);
    recalculateProductInbound(state.products, state.records, state.boxes, changes, new Set([productId]));
    return {
      managementId,
      boxCount: previousBoxes.length,
      boxIds: previousBoxes.map((box) => box.boxId),
      updatedBoxRows: updatedRemainderBoxes.length
    };
  }
  // Processed boxes save the final inventory summary through touchInventoryRecords above.
  changes.inventoryRecords.upserts.push({ record_key: recordKey, management_id: managementId, product_id: productId, storage: inbound.storage, data: record });
  state.boxes = state.boxes.filter((box) => !previousBoxes.includes(box));
  const previousConfirmations = new Map(previousBoxes.map(box => [integer(box.number), box]));
  const boxes = nextQuantities.map((quantity, index) => inventoryConfirmation.withInboundConfirmation({
    boxId: `${managementId}-B${String(index + 1).padStart(3, "0")}`,
    managementId,
    number: index + 1,
    productId,
    productName: inbound.productName,
    quantity,
    status: "보관",
    rawStatus: "보관",
    storage: inbound.storage,
    inspectionDate: "",
    inspectionTime: "",
    inspectionQuantity: 0,
    defectQuantity: 0,
    defectRate: 0,
    defectReason: "",
    defectPhotoFolderUrl: "",
    shippingUpdatedAt: "",
    shippingDate: "",
    shippingTime: "",
    shippingType: "",
    transferCompany: "",
    shipper: "",
    ...(previousConfirmations.get(index + 1)?.previousInboundProductIds
      ? { previousInboundProductIds: previousConfirmations.get(index + 1).previousInboundProductIds } : {}),
    lastInventoryCheckedAt: previousConfirmations.get(index + 1)?.lastInventoryCheckedAt,
    inventoryConfirmationSource: previousConfirmations.get(index + 1)?.inventoryConfirmationSource
  }, inbound));
  const nextBoxIds = new Set(boxes.map((box) => box.boxId));
  previousBoxes
    .filter((box) => !nextBoxIds.has(box.boxId))
    .forEach((box) => changes.inventoryBoxes.deletes.push(box.boxId));
  state.boxes.push(...boxes);
  upsertBoxes(boxes, changes);
  recalculateOrders(state.orders, state.inbounds, changes, dateParts(now).date);
  recalculateProductInbound(state.products, state.records, state.boxes, changes, new Set([productId]));
  return { managementId, boxCount: boxes.length, boxIds: boxes.map((box) => box.boxId) };
}

const hasCorrectionValue = value => !["", "-"].includes(text(value));

function isNormalCompletedShipment(box) {
  const status = text(box.rawStatus || box.status).replace(/\s+/g, "");
  const type = text(box.shippingType).replace(/\s+/g, "");
  return status === "출고완료" && ["", "정상출고"].includes(type);
}

export function getInboundProductCorrectionImpact(inbound, boxes) {
  if (!inbound || !boxes.length) throw new ValidationError("제품을 변경할 원래 입고 내역을 찾을 수 없습니다.");
  let shippedBoxes = 0;
  let shippedQuantity = 0;
  let hasShippingHistory = false;
  for (const box of boxes) {
    const shipped = isNormalCompletedShipment(box);
    const history = Array.isArray(box.shippingReopenHistory) ? box.shippingReopenHistory : [];
    const protectedHistory = isInboundCancelledBox(box) || number(box.quantity) <= 0 || box.isAdditionalProduction ||
      hasCorrectionValue(box.sourceBoxId) || box.productionUses?.length || box.commonContainerShippingHistory?.length ||
      box.shippingAllocations?.length || number(box.beforeDiscardQuantity) > 0 ||
      history.some(event => !isNormalCompletedShipment(event));
    const stored = normalizeStatus(box.rawStatus || box.status) === "보관" &&
      !hasCorrectionValue(box.shippingDate) && !hasCorrectionValue(box.inspectionDate) &&
      !hasCorrectionValue(box.shippingType) && number(box.inspectionQuantity) === 0;
    if (protectedHistory || (!shipped && !stored)) {
      throw new ValidationError("출고대기·반출·이관·검수 중이거나 공용용기 배분·폐기·생산 이력이 있는 박스는 제품을 변경할 수 없습니다.");
    }
    if (shipped) {
      shippedBoxes += 1;
      shippedQuantity += number(box.quantity);
    }
    hasShippingHistory ||= shipped || history.length > 0;
  }
  return { boxCount: boxes.length, shippedBoxes, shippedQuantity, hasShippingHistory };
}

function changeInboundProduct(payload, state, changes, now) {
  const managementId = text(payload.managementId);
  const previousProductId = text(payload.previousProductId);
  const productId = text(payload.productId);
  const purchaseOrderId = text(payload.purchaseOrderId);
  if (!managementId || !previousProductId || !productId || productId === previousProductId) {
    throw new ValidationError("변경할 입고와 새 제품을 선택해주세요.");
  }

  const matches = (row, id) => text(row.managementId) === managementId && text(row.productId) === id;
  const inbound = state.inbounds.find(row => matches(row, previousProductId));
  const existingTarget = state.inbounds.find(row => matches(row, productId));
  if (!inbound && existingTarget?.productCorrection?.previousProductId === previousProductId &&
    text(existingTarget.purchaseOrderId) === purchaseOrderId) {
    return { managementId, productId, alreadyChanged: true, savedInbound: existingTarget };
  }
  const records = state.records.filter(row => matches(row, previousProductId));
  const boxes = state.boxes.filter(row => matches(row, previousProductId));
  if (!inbound || !records.length || !boxes.length) throw new ValidationError("제품을 변경할 입고 내역을 찾을 수 없습니다.");
  if (existingTarget || state.records.some(row => matches(row, productId)) || state.boxes.some(row => matches(row, productId))) {
    throw new ValidationError("같은 관리 ID에 이미 이 제품의 입고가 등록되어 있습니다.");
  }
  const impact = getInboundProductCorrectionImpact(inbound, boxes);
  if ((impact.hasShippingHistory || payload.expectedCorrectionRevision !== undefined) &&
      (!payload.expectedCorrectionRevision || payload.expectedCorrectionRevision !== state.inboundProductCorrectionRevision)) {
    throw new ValidationError("입고 또는 출고 정보가 변경되었습니다. 제품 변경을 다시 열어 확인해주세요.");
  }
  if (impact.shippedBoxes && !Object.hasOwn(payload, "purchaseOrderId")) {
    throw new ValidationError("정정한 출고 수량을 반영할 발주 또는 미연결을 선택해주세요.");
  }

  const product = state.products.find(row => text(row.productId || row.productCode) === productId);
  if (!product) throw new ValidationError("변경할 제품을 찾을 수 없습니다.");
  const oldProduct = state.products.find(row => text(row.productId || row.productCode) === previousProductId);
  if (impact.hasShippingHistory && [oldProduct, product].some(item => item && commonContainerInfo(item).isCommonContainer)) {
    throw new ValidationError("출고 이력이 있는 공용용기는 품목별 출고 내역을 확인한 후 변경할 수 있습니다.");
  }
  const order = state.orders.find(row => text(row.purchaseOrderId) === purchaseOrderId && text(row.productId) === productId);
  const unavailableOrderStatuses = impact.hasShippingHistory ? ["취소"] : ["취소", "임의 완료", "발주완료"];
  if (purchaseOrderId && (!order || [order.status, order.storedStatus].some(status => unavailableOrderStatuses.includes(status)))) {
    throw new ValidationError("새 제품에 연결할 발주를 확인해주세요.");
  }
  const previousPurchaseOrderId = hasCorrectionValue(inbound.purchaseOrderId) ? text(inbound.purchaseOrderId) : "";
  if (payload.expectedPurchaseOrderId !== undefined && text(payload.expectedPurchaseOrderId) !== previousPurchaseOrderId) {
    throw new ValidationError("입고에 연결된 발주가 변경됐습니다. 입고 상세를 다시 열어주세요.");
  }

  const parts = dateParts(now);
  const productFields = {
    productId,
    productName: product.productName,
    clientName: product.clientName,
    process: text(product.finalProcess),
    trayQuantity: formatEa(number(product.trayQuantity)),
    purchaseOrderId,
    purchaseOrderRound: order?.orderRound || "",
    dueDate: dash(order?.endDate)
  };
  const correction = {
    previousProductId, previousProductName: inbound.productName, previousClientName: inbound.clientName,
    previousPurchaseOrderId, productId, purchaseOrderId, shippedBoxes: impact.shippedBoxes,
    shippedQuantity: impact.shippedQuantity, at: parts.timestamp, by: text(payload.userName)
  };
  const previousCorrections = Array.isArray(inbound.productCorrectionHistory) ? inbound.productCorrectionHistory
    : inbound.productCorrection ? [inbound.productCorrection] : [];
  Object.assign(inbound, productFields, {
    productCorrection: correction, productCorrectionHistory: [...previousCorrections, correction]
  });
  changes.inbounds.deletes.push(inboundKey(managementId, previousProductId));
  changes.inbounds.upserts.push({
    record_key: inboundKey(managementId, productId), management_id: managementId,
    product_id: productId, inbound_date: inbound.inboundDate, data: inbound
  });
  records.forEach(record => {
    const storage = text(record.originalStorage || record.storage) || "미지정";
    changes.inventoryRecords.deletes.push(record.recordKey || inventoryKey(managementId, previousProductId, storage));
    const recordKey = inventoryKey(managementId, productId, storage);
    Object.assign(record, productFields, { recordKey, finalProcess: productFields.process });
    changes.inventoryRecords.upserts.push({
      record_key: recordKey, management_id: managementId, product_id: productId, storage, data: record
    });
  });
  boxes.forEach(box => {
    const previousIds = Array.isArray(box.previousInboundProductIds) ? box.previousInboundProductIds : [];
    Object.assign(box, productFields, {
      finalProcess: productFields.process,
      previousInboundProductIds: [...new Set([...previousIds, previousProductId])]
    });
  });
  upsertBoxes(boxes, changes);
  const affectedOrders = new Set([previousPurchaseOrderId, purchaseOrderId].filter(Boolean));
  recalculateOrders(state.orders.filter(row => affectedOrders.has(text(row.purchaseOrderId))), state.inbounds, changes, parts.date);
  recalculateProductInbound(state.products, state.records, state.boxes, changes, new Set([previousProductId, productId]));
  return { managementId, productId, previousProductId, previousPurchaseOrderId, purchaseOrderId,
    updatedBoxRows: boxes.length, shippedBoxes: impact.shippedBoxes, savedInbound: inbound };
}

export function getInboundOrderSplitPreview(state, payload) {
  const managementId = text(payload.managementId);
  const productId = text(payload.productId);
  const belongsToInbound = row => text(row.managementId) === managementId && text(row.productId) === productId;
  const inbound = state.inbounds.find(belongsToInbound);
  const records = state.records.filter(belongsToInbound);
  if (!inbound || records.length !== 1) throw new ValidationError("발주를 나눌 입고와 재고 장부를 확인할 수 없습니다.");
  const sorted = state.boxes.filter(box => belongsToInbound(box) && !isInboundCancelledBox(box))
    .sort((a, b) => integer(a.number) - integer(b.number));
  if (sorted.some(box => box.isAdditionalProduction || box.sourceBoxId || box.stockCorrections?.length || box.repackHistory?.length || box.productionUses?.length || box.commonContainerShippingHistory?.length)) {
    throw new ValidationError("박스 분할이나 추가 생산 이력이 있어 이 입고는 발주를 나눌 수 없습니다.");
  }
  const fullCount = integer(inbound.inboundBoxCount);
  const remainderQuantities = normalizeRemainders(inbound);
  const boxQuantity = integer(inbound.boxQuantity);
  const total = fullCount * boxQuantity + remainderQuantities.reduce((sum, value) => sum + value, 0);
  if (sorted.length < 2 || sorted.length !== fullCount + remainderQuantities.length ||
      total !== number(inbound.inboundTotalQuantity) || (fullCount && !boxQuantity) ||
      new Set(sorted.map(box => integer(box.number))).size !== sorted.length) {
    throw new ValidationError("입고 수량과 원래 박스 구성이 일치하는 입고만 발주를 나눌 수 있습니다.");
  }
  const currentOrderId = text(inbound.purchaseOrderId) === "-" ? "" : text(inbound.purchaseOrderId);
  return {
    revision: state.inboundOrderSplitRevision,
    currentOrderId,
    orders: state.orders.filter(order => text(order.productId) === productId &&
      (order.purchaseOrderId === currentOrderId || ![order.status, order.storedStatus].includes("취소"))
    ).map(order => ({
      id: order.purchaseOrderId, name: order.orderRound || order.purchaseOrderId,
      variant: text(order.shippingProductName), dueDate: order.endDate, quantity: number(order.totalOrderQuantity)
    })),
    boxes: sorted.map((box, index) => {
      const status = normalizeStatus(box.rawStatus || box.status);
      return {
        id: box.boxId, number: integer(box.number), status,
        storage: text(box.storage), full: index < fullCount,
        quantity: index < fullCount ? boxQuantity : remainderQuantities[index - fullCount],
        locked: status === "출고대기" || status === "보류",
        printed: index < integer(inbound.qrGeneratedCount) || Boolean(text(box.qrGeneratedAt)) || box.qrGenerated === true
      };
    })
  };
}

function splitInboundOrders(payload, state, changes, now) {
  const managementId = text(payload.managementId);
  const productId = text(payload.productId);
  const inbound = state.inbounds.find(row => row.managementId === managementId && row.productId === productId);
  const lastSplit = inbound?.lastInboundOrderSplit;
  const fingerprint = payload.fingerprint;
  if (lastSplit?.requestId && lastSplit.requestId === payload.requestId) {
    if (lastSplit.fingerprint !== fingerprint) throw new ValidationError("이미 저장된 분할입니다. 입고 상세를 다시 열어주세요.");
    return {
      alreadySplit: true, managementId, productId,
      savedInbounds: lastSplit.managementIds.map(id => state.inbounds.find(row => row.managementId === id && row.productId === productId)).filter(Boolean)
    };
  }
  const preview = getInboundOrderSplitPreview(state, payload);
  if (payload.expectedRevision !== preview.revision) throw new ValidationError("입고나 박스 정보가 변경되었습니다. 발주 나누기를 다시 열어주세요.");
  const groups = payload.groups;
  if (!Array.isArray(groups) || groups.length < 2 || groups.length > 100) {
    throw new ValidationError("발주 두 건 이상에 박스를 배정해주세요.");
  }
  const boxesById = new Map(preview.boxes.map(box => [box.id, box]));
  const assigned = new Set();
  const orderIds = new Set();
  const groupsWithBoxes = groups.map((group, index) => {
    const rawId = text(group?.purchaseOrderId);
    const id = rawId === "-" ? "" : rawId;
    const isUnlinked = id === "";
    const order = isUnlinked
      ? { id: "", name: "", dueDate: "" }
      : preview.orders.find(order => order.id === id);
    if ((!isUnlinked && !order) || orderIds.has(id) || !Array.isArray(group.boxIds) || !group.boxIds.length) {
      throw new ValidationError("입고 제품의 발주 또는 미등록을 중복 없이 선택해주세요.");
    }
    orderIds.add(id);
    const boxes = group.boxIds.map(boxId => {
      const box = boxesById.get(boxId);
      if (!box || assigned.has(boxId)) throw new ValidationError("각 박스는 발주 한 건에만 배정할 수 있습니다.");
      if (box.locked && (index !== 0 || id !== preview.currentOrderId)) {
        throw new ValidationError("출고대기 또는 보류 상태인 박스는 기존 발주에 남겨주세요.");
      }
      assigned.add(boxId);
      return box;
    }).sort((a, b) => a.number - b.number);
    return { order, boxes };
  });
  if (assigned.size !== preview.boxes.length) throw new ValidationError("모든 박스를 배정해야 저장할 수 있습니다.");

  const originalRecord = state.records.find(row => row.managementId === managementId && row.productId === productId);
  const sourceId = inbound.inboundSplitSourceId || managementId;
  const sourceBoxes = new Map(state.boxes.filter(box => box.managementId === managementId && box.productId === productId).map(box => [box.boxId, box]));
  const maxSourceNumber = Math.max(integer(inbound.inboundSplitMaxBoxNumber), ...Array.from(sourceBoxes.values(), box => integer(box.number)));
  const savedInbounds = groupsWithBoxes.map(({ order, boxes }, index) => {
    const id = index === 0 ? managementId : generateManagementId(state.inbounds, state.records, productId, now);
    const remainderQuantities = boxes.filter(box => !box.full).map(box => box.quantity);
    const printed = boxes.filter(box => box.printed).length;
    const orderFields = { purchaseOrderId: order.id, purchaseOrderRound: order.name, dueDate: dash(order.dueDate) };
    const quantities = {
      inboundBoxCount: formatBox(boxes.length - remainderQuantities.length),
      remainderQuantities,
      remainQuantity: formatEa(remainderQuantities.reduce((sum, value) => sum + value, 0)),
      inboundTotalQuantity: formatEa(boxes.reduce((sum, box) => sum + box.quantity, 0)),
      boxTotalCount: formatBox(boxes.length)
    };
    const next = {
      ...inbound, managementId: id, ...orderFields, ...quantities, inboundSplitSourceId: sourceId,
      inboundSplitMaxBoxNumber: index === 0 ? maxSourceNumber : Math.max(...boxes.map(box => box.number)),
      qrGeneratedCount: printed, qrPrintStatus: printed === boxes.length ? "QR 생성" : "미인쇄"
    };
    if (index > 0) {
      delete next.lastInboundOrderSplit;
      Object.assign(next, { inspectionQuantity: formatEa(0), defectQuantity: formatEa(0), defectRate: "0%", defectReason: "-" });
      state.inbounds.push(next);
    } else {
      state.inbounds[state.inbounds.indexOf(inbound)] = next;
    }

    const record = { ...originalRecord, ...next };
    if (index > 0) {
      delete record.lastInboundOrderSplit;
      record.lastInventoryCheckedAt = "";
      record.recordKey = inventoryKey(id, productId, record.storage);
      state.records.push(record);
    } else {
      Object.assign(originalRecord, record);
    }

    const updatedBoxes = boxes.map(({ id: boxId }) => {
      const box = sourceBoxes.get(boxId);
      if (index > 0) box.qrOriginalManagementId ||= box.managementId;
      return Object.assign(box, { managementId: id }, orderFields);
    });
    upsertBoxes(updatedBoxes, changes);
    changes.inbounds.upserts.push({
      record_key: inboundKey(id, productId), management_id: id, product_id: productId, inbound_date: next.inboundDate, data: next
    });
    return next;
  });
  const managementIds = savedInbounds.map(row => row.managementId);
  const parts = dateParts(now);
  savedInbounds[0].lastInboundOrderSplit = {
    requestId: payload.requestId, fingerprint, managementIds, at: parts.timestamp, by: text(payload.userName)
  };
  const affectedOrderIds = new Set([...orderIds, preview.currentOrderId].filter(Boolean));
  recalculateOrders(state.orders.filter(order => affectedOrderIds.has(order.purchaseOrderId)), state.inbounds, changes, parts.date);
  touchInventoryRecords({ ...state, records: state.records.filter(row => row.productId === productId) }, managementIds, changes);
  return { managementId, productId, managementIds, affectedPurchaseOrderIds: [...affectedOrderIds], savedInbounds };
}

function cancelInboundBox(payload, state, changes, now) {
  const managementId = text(payload.managementId);
  const productId = text(payload.productId);
  const boxId = text(payload.boxId);
  if (!managementId || !productId || !boxId) throw new ValidationError("취소할 박스 QR을 다시 스캔해주세요.");

  const belongsToInbound = (row) => text(row.managementId) === managementId && text(row.productId) === productId;
  const box = state.boxes.find((row) => belongsToInbound(row) && text(row.boxId) === boxId);
  if (!box) throw new ValidationError("입고 취소할 박스를 찾을 수 없습니다.");
  if (isInboundCancelledBox(box)) return { boxId, alreadyCancelled: true };

  const inbound = state.inbounds.find(belongsToInbound);
  const records = state.records.filter(belongsToInbound);
  if (!inbound || !records.length) throw new ValidationError("원래 입고 내역을 찾을 수 없습니다.");
  const boxes = state.boxes.filter(belongsToInbound);
  const quantity = number(box.quantity);
  if (normalizeStatus(box.rawStatus || box.status) !== "보관" || quantity <= 0 ||
      box.isAdditionalProduction || box.sourceBoxId || box.stockCorrections?.length || box.repackHistory?.length || box.productionUses?.length ||
      box.inspectionDate || number(box.inspectionQuantity) > 0 || box.shippingDate ||
      box.shippingReopenHistory?.length || box.commonContainerShippingHistory?.length ||
      number(box.beforeDiscardQuantity) > 0 || boxes.some((row) => text(row.sourceBoxId) === boxId)) {
    throw new ValidationError("출고·검수·폐기·생산 이력이 있는 박스는 입고 취소할 수 없습니다.");
  }
  if (Number(payload.expectedQuantity) !== quantity) {
    throw new ValidationError("스캔한 이후 박스 수량이 변경되었습니다. 다시 스캔해주세요.");
  }

  const originalBoxes = boxes.filter((row) => !row.isAdditionalProduction && !row.sourceBoxId && !isInboundCancelledBox(row))
    .sort((left, right) => integer(left.number) - integer(right.number));
  const index = originalBoxes.indexOf(box);
  const fullBoxes = integer(inbound.inboundBoxCount);
  const remainders = normalizeRemainders(inbound);
  const fullBox = index < fullBoxes;
  const registeredQuantity = fullBox ? number(inbound.boxQuantity) : remainders[index - fullBoxes];
  if (originalBoxes.length !== fullBoxes + remainders.length || registeredQuantity !== quantity ||
      quantity > number(inbound.inboundTotalQuantity)) {
    throw new ValidationError("입고 장부와 박스 수량이 일치하지 않아 취소할 수 없습니다.");
  }

  if (!fullBox) remainders.splice(index - fullBoxes, 1);
  const parts = dateParts(now);
  const actor = text(payload.userName) || "Admin";
  const qrGeneratedCount = Math.max(0, number(inbound.qrGeneratedCount) - 1);
  const inboundTotals = {
    inboundBoxCount: formatBox(fullBoxes - (fullBox ? 1 : 0)),
    remainderQuantities: remainders,
    remainQuantity: formatEa(remainders.reduce((sum, value) => sum + value, 0)),
    boxTotalCount: formatBox(originalBoxes.length - 1),
    inboundTotalQuantity: formatEa(number(inbound.inboundTotalQuantity) - quantity),
    qrGeneratedCount,
    qrPrintStatus: qrGeneratedCount > 0 && qrGeneratedCount >= originalBoxes.length - 1 ? "QR 생성" : "미인쇄"
  };
  Object.assign(inbound, inboundTotals);
  if (originalBoxes.length === 1) inbound.status = "입고취소";
  changes.inbounds.upserts.push({
    record_key: inboundKey(managementId, productId), management_id: managementId,
    product_id: productId, inbound_date: inbound.inboundDate, data: inbound
  });
  records.forEach((row) => Object.assign(row, inboundTotals));
  Object.assign(box, {
    quantity: 0, currentQuantity: formatEa(0), status: "입고취소", rawStatus: "입고취소",
    inboundCancelledAt: parts.timestamp, inboundCancelledBy: actor, inboundCancelledQuantity: quantity
  });
  box.note = [text(box.note), `[입고 취소 ${parts.timestamp}] ${formatEa(quantity)} · ${actor}`].filter(Boolean).join("\n");
  upsertBoxes([box], changes);
  touchInventoryRecords({ ...state, records }, [managementId], changes, { preserveStorage: true });
  const purchaseOrderId = text(inbound.purchaseOrderId);
  recalculateOrders(state.orders.filter((row) => text(row.purchaseOrderId) === purchaseOrderId), state.inbounds, changes, parts.date);
  recalculateProductInbound(state.products, state.records, state.boxes, changes, new Set([productId]));

  return { managementId, productId, purchaseOrderId, boxId, boxNumber: box.number, cancelledQuantity: quantity };
}

function mutateInventory(action, payload, state, changes, now) {
  const parts = dateParts(now);
  const clearShippingWaiting = action === "saveShippingInspection" && payload.clearShippingWaiting === true;
  let boxes = selectBoxes(state, payload, {
    requireSelection: action !== "getInboundBoxQrs" && !clearShippingWaiting
  });
  if (action === "getInboundBoxQrs") {
    boxes = boxes.filter((box) => !box.sourceBoxId && !isInboundCancelledBox(box));
    const qrBoxes = boxes.map((box) => ({
      ...box,
      qrData: text(box.qrData) || JSON.stringify({
        t: "SJ_BOX",
        b: box.boxId,
        m: box.managementId,
        p: box.productId,
        n: box.number
      }),
      sequence: box.number,
      boxQuantity: formatEa(box.quantity),
      currentQuantity: formatEa(box.quantity)
    }));
    const inbounds = state.inbounds.filter((row) => (
      text(row.managementId) === text(payload.managementId)
      && (!text(payload.productId) || text(row.productId) === text(payload.productId))
    ));
    inbounds.forEach((row) => {
      row.qrGeneratedCount = boxes.length;
      row.qrPrintStatus = "QR 생성";
      changes.inbounds.upserts.push({
        record_key: inboundKey(row.managementId, row.productId),
        management_id: row.managementId,
        product_id: row.productId,
        inbound_date: row.inboundDate,
        data: row
      });
    });
    return { managementId: text(payload.managementId), generatedAt: parts.qrTimestamp, boxCount: boxes.length, boxes: qrBoxes };
  }

  if (boxes.some(isInboundCancelledBox)) throw new ValidationError("입고 취소된 박스입니다.");

  if (action === "classifyRemainingInventory") {
    if (payload.expectedBoxes) checkShippingSnapshot(boxes, payload.expectedBoxes);
    const category = text(payload.inventoryCategory);
    if (!["자사재고", "사출 보관재고"].includes(category)) throw new ValidationError("재고 구분을 선택해주세요.");
    boxes.forEach((box) => {
      if (normalizeStatus(box.rawStatus || box.status) !== "보관" || number(box.quantity) <= 0) throw new ValidationError("등록할 수 있는 남은 박스가 아닙니다.");
      box.inventoryCategory = category;
      box.inventoryClassifiedAt = parts.timestamp;
      box.inventoryClassifier = text(payload.userName || "Admin");
    });
    upsertBoxes(boxes, changes);
    return { managementId: text(payload.managementId), inventoryCategory: category, classifiedAt: parts.timestamp, classifier: text(payload.userName || "Admin"), updatedRows: boxes.length, totalQuantity: boxes.reduce((sum, box) => sum + number(box.quantity), 0) };
  }

  if (action === "adjustRemainingInventory") {
    const adjustmentDate = text(payload.adjustmentDate || parts.date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(adjustmentDate)) throw new ValidationError("조정일 형식이 올바르지 않습니다.");
    const quantityMap = getBoxQuantityMap(payload);
    const adjuster = text(payload.userName || payload.registrant || "Admin") || "Admin";
    const note = text(payload.note || payload.memo);
    const changedBoxes = [];
    let alreadyAdjustedBoxRows = 0;
    boxes.forEach((box) => {
      const boxNumber = integer(box.number);
      const adjustedQuantity = quantityMap.get(boxNumber);
      if (!Number.isInteger(adjustedQuantity) || adjustedQuantity < 0) {
        throw new ValidationError(`${boxNumber}번 박스의 조정 수량을 0 이상의 정수로 입력해주세요.`);
      }
      const currentStatus = normalizeStatus(box.rawStatus || box.status);
      const isSameAdjustment = /^출고완료/.test(currentStatus)
        && text(box.shippingType) === "재고조정"
        && number(box.quantity) === adjustedQuantity
        && text(box.shippingDate).replace(/^\(조정일\)/, "") === adjustmentDate;
      if (isSameAdjustment) {
        alreadyAdjustedBoxRows += 1;
        return;
      }
      const allowedSourceStatuses = payload.protectClassifiedInventory === true
        ? ["보관", "일부 출고", "작업중", "출고대기", "사출재고", "사출 보관재고", "인쇄재고", "자사재고"]
        : ["보관", "일부 출고"];
      const expectedQuantity = payload.expectedBoxQuantities?.[boxNumber];
      const staleAuditQuantity = payload.protectClassifiedInventory === true
        && expectedQuantity !== undefined
        && (!Number.isFinite(Number(expectedQuantity)) || Number(expectedQuantity) !== number(box.quantity));
      if (!allowedSourceStatuses.includes(currentStatus) || number(box.quantity) <= 0 || staleAuditQuantity) {
        throw new ValidationError(INVENTORY_ADJUSTMENT_CONFLICT);
      }
      box.quantity = adjustedQuantity;
      box.status = "출고완료";
      box.rawStatus = "출고완료(재고조정)";
      box.shippingType = "재고조정";
      box.shippingDate = `(조정일)${adjustmentDate}`;
      box.shippingTime = parts.time;
      box.shippingUpdatedAt = parts.timestamp;
      box.shipper = adjuster;
      box.transferCompany = "";
      const adjustmentNote = `[재고조정 ${parts.timestamp}] ${boxNumber}번 박스 · ${formatEa(adjustedQuantity)} · 조정자 ${adjuster}${note ? ` · 비고 ${note}` : ""}`;
      box.note = [text(box.note) && text(box.note) !== "-" ? text(box.note) : "", adjustmentNote].filter(Boolean).join("\n");
      changedBoxes.push(box);
    });
    upsertBoxes(changedBoxes, changes);
    touchInventoryRecords(state, changedBoxes.map((box) => box.managementId), changes);
    const related = state.boxes.filter((box) => text(box.managementId) === text(payload.managementId));
    const remainingActiveRows = related.filter((box) => (
      number(box.quantity) > 0
      && !/출고완료|폐기/.test(normalizeStatus(box.rawStatus || box.status))
    )).length;
    const finalStatus = remainingActiveRows > 0 ? "일부 출고" : "출고완료(재고조정)";
    return {
      managementId: text(payload.managementId),
      status: finalStatus,
      adjustmentDate,
      shippingDate: `(조정일)${adjustmentDate}`,
      shippingTime: parts.time,
      adjuster,
      updatedBoxRows: changedBoxes.length,
      alreadyAdjustedBoxRows,
      updatedStockRows: new Set(changedBoxes.map((box) => box.managementId)).size,
      remainingActiveRows,
      isPartialShipping: finalStatus === "일부 출고"
    };
  }

  if (action === "cancelDiscardedBoxes") {
    boxes.forEach((box) => {
      if (!/폐기/.test(normalizeStatus(box.rawStatus || box.status))) throw new ValidationError("폐기 상태가 아닌 박스가 포함되어 있습니다.");
      const restoredQuantity = number(box.beforeDiscardQuantity) || number(box.originalQuantity) || number(box.quantity);
      if (restoredQuantity <= 0) throw new ValidationError(`${box.number}번 박스의 복구할 수량을 확인할 수 없습니다.`);
      box.quantity = restoredQuantity;
      box.beforeDiscardQuantity = 0;
      box.status = "보관";
      box.rawStatus = "보관";
      box.shippingDate = "";
      box.shippingTime = "";
      box.shippingType = "";
      box.transferCompany = "";
      box.shipper = "";
      clearShippingInspection(box);
      box.note = `폐기 취소 (${text(payload.userName || payload.registrant || "Admin")})`;
      box.shippingUpdatedAt = parts.timestamp;
    });
    upsertBoxes(boxes, changes);
    touchInventoryRecords(state, boxes.map((box) => box.managementId), changes);
    const related = state.boxes.filter((box) => text(box.managementId) === text(payload.managementId));
    return { managementId: text(payload.managementId), stockStatus: resolveAggregateStockStatus(related), updatedBoxRows: boxes.length, updatedRows: boxes.length, restoredQuantity: boxes.reduce((sum, box) => sum + number(box.quantity), 0) };
  }

  if (action === "saveShippingInspection") {
    const reasons = Array.isArray(payload.defectReasons) ? payload.defectReasons.map(text).filter(Boolean) : text(payload.defectReasons).split(",").map(text).filter(Boolean);
    if (!reasons.length) throw new ValidationError("불량내역을 하나 이상 선택해주세요.");
    const clear = clearShippingWaiting;
    const released = [];
    if (payload.inspectionSnapshot) {
      const active = state.boxes.filter(box => box.managementId === payload.managementId && box.productId === payload.productId
        && number(box.quantity) > 0 && !/출고완료|폐기/.test(normalizeStatus(box.rawStatus || box.status))
        && !(normalizeStatus(box.rawStatus || box.status) === "보관" && /자사재고|사출보관재고/.test(text(box.inventoryCategory).replace(/\s/g, ""))));
      checkShippingSnapshot(active, payload.inspectionSnapshot);
      if (!clear && boxes.some(box => !active.includes(box))) throw new ShippingStateConflict("검수 대상이 변경되었습니다.");
      if (payload.reinspectHeld && (clear || boxes.some(box => normalizeStatus(box.rawStatus || box.status) !== "보류"))) {
        throw new ShippingStateConflict("보류 상태가 변경되었습니다. 다시 확인해주세요.");
      }
      if (!clear && !payload.discardRequested) {
        const defects = payload.defectQuantity;
        if (!Number.isSafeInteger(defects) || defects < 0 || !Number.isSafeInteger(payload.inspectionQuantity)
            || defects > payload.inspectionQuantity || (defects > 0 && reasons.includes("양호"))
            || (reasons.includes("양호") && reasons.length > 1)) throw new ValidationError("검수 수량과 불량 수량, 사유를 확인해주세요.");
        if (boxes.some(box => normalizeStatus(box.rawStatus || box.status) === "보류")
            && !payload.holdRequested && !payload.releaseHold) throw new ValidationError("보류 해제를 확인해주세요.");
        for (const box of active) {
          if (!payload.reinspectHeld && !payload.holdRequested && !boxes.includes(box) && normalizeStatus(box.rawStatus || box.status) === "출고대기") {
            clearShippingInspection(box);
            Object.assign(box, {status:"보관",rawStatus:"보관",shippingUpdatedAt:parts.timestamp});
            released.push(box);
          }
        }
      }
      if (clear) boxes = active.filter(box => normalizeStatus(box.rawStatus || box.status) === "출고대기");
    }
    const discard = payload.discardRequested === true;
    const hold = payload.holdRequested === true;
    if (hold && discard) throw new ValidationError("출고 보류와 박스 폐기는 동시에 선택할 수 없습니다.");
    if (clear) {
      boxes = boxes.filter((box) => ["출고대기", "보류"].includes(normalizeStatus(box.rawStatus || box.status)));
      if (!boxes.length) throw new ValidationError("해제할 출고대기 박스를 찾을 수 없습니다.");
    }
    const quantityMap = payload.inspectionSnapshot ? new Map() : getBoxQuantityMap(payload);
    boxes.sort((left, right) => integer(left.number) - integer(right.number)).forEach((box, index) => {
      const currentStatus = normalizeStatus(box.rawStatus || box.status);
      if ((box.stockCorrections?.length || box.repackHistory?.length || box.commonContainerSource) && (number(box.quantity) <= 0 ||
          (quantityMap.has(integer(box.number)) && quantityMap.get(integer(box.number)) !== number(box.quantity)))) {
        throw new ShippingStateConflict("옮겨 담기 또는 부분출고 후 남은 수량을 다시 확인해주세요.");
      }
      if (!clear && /출고완료|폐기/.test(currentStatus)) throw new ValidationError(`${box.number}번 박스는 출고 검수 대상이 아닙니다.`);
      const changedQuantity = quantityMap.get(integer(box.number));
      if (!discard && changedQuantity !== undefined) box.quantity = changedQuantity;
      if (discard) {
        box.beforeDiscardQuantity = changedQuantity !== undefined ? changedQuantity : number(box.quantity);
        box.status = "폐기";
        box.rawStatus = "폐기";
        box.quantity = 0;
      } else if (clear) {
        box.status = "보관";
        box.rawStatus = "보관";
        clearShippingInspection(box);
      } else if (hold) {
        box.status = "보류";
        box.rawStatus = "보류";
      } else {
        box.status = "출고대기";
        box.rawStatus = "출고대기(검수완료)";
      }
      if (!clear) {
        box.inspectionDate = text(payload.inspectionDate || parts.date);
        box.inspectionTime = text(payload.inspectionTime || parts.time);
        box.inspector = text(payload.inspector || payload.userName || "Admin");
        box.inspectionQuantity = index === 0 ? number(payload.inspectionQuantity) : 0;
        box.defectQuantity = index === 0 ? number(payload.defectQuantity) : 0;
        box.defectRate = index === 0 && number(payload.inspectionQuantity) > 0
          ? number(payload.defectQuantity) / number(payload.inspectionQuantity) * 100
          : 0;
        box.defectReason = reasons.join(", ");
        box.defectPhotoFolderUrl = text(payload.defectPhotoFolderUrl);
        box.note = text(payload.memo || payload.note);
      }
      box.shippingUpdatedAt = parts.timestamp;
    });
    upsertBoxes([...boxes, ...released], changes);
    touchInventoryRecords(state, boxes.map((box) => box.managementId), changes);
    return { managementId: text(payload.managementId), inspectionStatus: "검수 완료", anomalyStatus: reasons.includes("양호") ? "정상" : "이상", updatedBoxRows: boxes.length, defectPhotoFolderUrl: text(payload.defectPhotoFolderUrl), defectPhotoCount: number(payload.defectPhotoCount), defectQuantity: number(payload.defectQuantity), defectRate: number(payload.inspectionQuantity) > 0 ? number(payload.defectQuantity) / number(payload.inspectionQuantity) * 100 : 0, defectReason: reasons.join(", "), inspectionQuantity: number(payload.inspectionQuantity), inspectionDate: text(payload.inspectionDate || parts.date), inspectionTime: text(payload.inspectionTime || parts.time) };
  }

  if (action === "updateShippingStatus") {
    const status = normalizeStatus(payload.status);
    if (["재고차감", "재고차감취소", "보관구분해제"].includes(status)) return correctShippingStock(state, boxes, payload, changes, parts);
    if (status === "잔량이동") return moveBoxBalance(state, boxes, payload, changes, parts);
    if (payload.expectedBoxes || status === "수량출고") checkShippingSnapshot(boxes, payload.expectedBoxes);
    if (status === "보관" && payload.allowCancelCompleted && boxes.some(box =>
        /재고조정/.test(text(box.shippingType || box.rawStatus).replace(/\s/g, "")) || /^\(조정일\)/.test(text(box.shippingDate)))) {
      throw new ValidationError("재고 조정 이력은 일반 출고 취소로 변경할 수 없습니다.");
    }
    if (status === "보관" && payload.allowCancelCompleted && payload.expectedBoxes &&
        boxes.some(box => normalizeStatus(box.rawStatus || box.status) !== "출고완료" || /^(이관|반출)/.test(text(box.shippingType)))) {
      throw new ValidationError("정상 출고만 취소할 수 있습니다. 이관·반출은 복귀로 처리해주세요.");
    }
    if (status === "수량출고") {
      const product = (state.shippingProductReferences || state.products).find(p => (p.productId || p.productCode) === payload.productId);
      if (!product || commonContainerInfo(product).isCommonContainer || payload.shippingType !== "정상출고"
          || payload.shippingAllocations || payload.autoShippingInspection || boxes.some(box => {
            const qty = payload.boxQuantities?.[box.number];
            return !Number.isSafeInteger(qty) || qty <= 0 || qty > number(box.quantity);
          })) throw new ValidationError("일반 제품의 정상 출고 수량을 확인해주세요.");
      validateShippingOrder(state, payload, boxes.reduce((sum,b) => sum + payload.boxQuantities[b.number], 0));
      const plans = new Map(boxes.map(box => [box.boxId, []]));
      return applyQuantityShipping(state, boxes, payload, changes, parts, plans, false, true);
    }
    if (status === "출고완료") validateShippingOrder(state, payload, boxes.reduce((sum,b) => sum + number(b.quantity), 0));
    const rawStatus = text(payload.status) || status;
    const allowed = ["보관", "보류", "출고대기", "출고완료"];
    if (!allowed.includes(status)) throw new ValidationError("지원하지 않는 출고 상태입니다.");
    // Mobile QR shipping records inspection and completion in this same mutation.
    // forceCompleteShipping alone must not bypass the inspection requirement.
    const completesWithInspection = payload.forceCompleteShipping === true
      && payload.autoShippingInspection === true
      && number(payload.inspectionQuantity) > 0;
    const quantityMap = getBoxQuantityMap(payload);
    const allocationPlans = planCommonContainerShipping(
      state.shippingProductReferences ?? state.products,
      boxes,
      payload,
      quantityMap,
      state.commonContainerOpenOrders || []
    );
    const reopensCompleted = payload.allowReopenCompleted === true;
    const restoresToPhysicalConfirm = payload.allowRestoreToPhysicalConfirm === true;
    if (restoresToPhysicalConfirm && boxes.some(box => box.sourceBoxId)) {
      throw new ValidationError("수량 출고로 분리된 기록은 출고 취소에서 처리해주세요.");
    }
    if (payload.commonContainerPartialShipment === true || (status === "보관" && !restoresToPhysicalConfirm && boxes.some(box => box.sourceBoxId))) {
      return applyQuantityShipping(state, boxes, payload, changes, parts, allocationPlans, completesWithInspection);
    }
    if (boxes.some(box => box.sourceBoxId)) throw new ValidationError("수량 출고 기록은 출고 취소로만 변경할 수 있습니다.");
    if (reopensCompleted && (status !== "출고대기" || boxes.length !== 1)) {
      throw new ValidationError("QR로 확인한 출고 완료 박스 한 개만 출고대기로 변경할 수 있습니다.");
    }
    if (restoresToPhysicalConfirm && (status !== "보관" || boxes.length !== 1)) {
      throw new ValidationError("QR로 확인한 박스 한 개만 보관 및 실물 확인으로 복구할 수 있습니다.");
    }
    const restoreTargetStorage = restoresToPhysicalConfirm ? text(payload.targetStorage) : "";
    if (restoreTargetStorage === "-") throw new ValidationError("유효한 보관 위치를 선택해주세요.");
    boxes.forEach((box) => {
      const currentStatus = normalizeStatus(box.rawStatus || box.status);
      if (reopensCompleted || restoresToPhysicalConfirm) {
        const expected = payload.expectedCompletedBox;
        const quantity = quantityMap.get(integer(box.number));
        const matchesSnapshot = expected
          && text(expected.boxId) === text(box.boxId)
          && Number(expected.quantity) === number(box.quantity)
          && text(expected.rawStatus) === text(box.rawStatus || box.status)
          && ["shippingUpdatedAt", "shippingDate", "shippingType"].every((key) => text(expected[key]) === text(box[key]));
        if (!/^출고완료(?:\(|$)/.test(currentStatus) || /폐기|입고취소/.test(currentStatus) || !matchesSnapshot) {
          throw new ShippingStateConflict(`${box.number}번 박스의 출고 상태가 변경되었습니다. QR을 다시 스캔해주세요.`);
        }
        if (!Number.isSafeInteger(quantity) || quantity <= 0 || (number(box.quantity) > 0 && quantity !== number(box.quantity))) {
          throw new ValidationError("해당 박스의 실제 수량을 확인해주세요.");
        }
        const previousShipment = Object.fromEntries(["quantity", "status", "rawStatus", "shippingDate", "shippingTime", "shippingType", "transferCompany", "shipper", "shippingUpdatedAt", "inspectionDate", "inspectionTime", "inspector", "inspectionQuantity", "defectQuantity", "defectRate", "defectReason", "defectPhotoFolderUrl", "defectPhotoCount"].map((key) => [key, box[key] ?? ""]));
        box.shippingReopenHistory = [...(Array.isArray(box.shippingReopenHistory) ? box.shippingReopenHistory : []),
          {
            ...previousShipment,
            reopenedAt: parts.timestamp,
            reopenedBy: text(payload.userName || "Admin"),
            reopenedQuantity: quantity,
            ...(restoresToPhysicalConfirm ? { reopenMode: "physical-confirm" } : {})
          }];
        const auditNote = restoresToPhysicalConfirm
          ? `[실물 확인 복구 ${parts.timestamp}] 이전 ${text(box.shippingType) || currentStatus} ${text(box.shippingDate) || "-"} · 처리자 ${text(payload.userName || "Admin")}`
          : `[출고대기 재등록 ${parts.timestamp}] 이전 출고 ${text(box.shippingDate) || "-"} · ${text(box.shippingType) || "-"} · 처리자 ${text(payload.userName || "Admin")}`;
        box.note = [text(box.note) && text(box.note) !== "-" ? text(box.note) : "", auditNote].filter(Boolean).join("\n");
      }
      if (status === "출고완료" && /출고완료|폐기/.test(currentStatus)) {
        throw new ShippingStateConflict(`${box.number}번 박스는 이미 출고되었거나 폐기되어 출고할 수 없습니다.`);
      }
      if (status === "출고완료" && currentStatus !== "출고대기" && payload.allowInventoryAdjustment !== true && !completesWithInspection) {
        throw new ValidationError(`${box.number}번 박스는 출고 검수가 완료되지 않았습니다.`);
      }
      if (status === "출고대기" && /출고완료|폐기/.test(currentStatus) && !reopensCompleted) {
        throw new ShippingStateConflict(`${text(box.managementId)} · ${box.number}번 박스는 이미 ${currentStatus} 상태입니다${text(box.shippingDate) ? ` (${text(box.shippingDate)})` : ""}. 최신 목록에서 처리 상태를 확인해주세요.`);
      }
      if (status === "보류" && /출고완료|폐기/.test(currentStatus)) {
        throw new ValidationError(`${box.number}번 박스는 출고 보류로 변경할 수 없는 상태입니다.`);
      }
      if (status === "보관" && currentStatus === "출고완료" && payload.allowCancelCompleted !== true && !restoresToPhysicalConfirm) {
        throw new ValidationError(`${box.number}번 박스의 출고 취소 권한을 확인해주세요.`);
      }
      if (status === "보관" && /폐기/.test(currentStatus)) {
        throw new ValidationError(`${box.number}번 박스는 보관 상태로 변경할 수 없습니다.`);
      }
      const changedQuantity = quantityMap.get(integer(box.number));
      const allowsPendingEdit = canApplyPendingQuantityChange(box, payload, changedQuantity);
      if (["출고대기", "출고완료"].includes(status) && (box.stockCorrections?.length || box.repackHistory?.length || box.commonContainerSource)
          && (number(box.quantity) <= 0 || (changedQuantity !== undefined && changedQuantity !== number(box.quantity) && !allowsPendingEdit))) {
        throw new ShippingStateConflict("옮겨 담기 또는 부분출고 후 남은 수량을 다시 확인해주세요.");
      }
      if ((["출고대기", "출고완료"].includes(status) || restoresToPhysicalConfirm) && changedQuantity !== undefined) {
        if (changedQuantity !== number(box.quantity) && !allocationPlans.get(box.boxId) && Array.isArray(box.shippingAllocations) && box.shippingAllocations.length) {
          box.shippingAllocations = [];
        }
        box.quantity = changedQuantity;
        box.currentQuantity = formatEa(changedQuantity);
      }
      recordCommonContainerShipping(box, allocationPlans.get(box.boxId), status, parts, payload);
      box.status = status;
      box.rawStatus = rawStatus;
      box.shippingUpdatedAt = parts.timestamp;
      if (status === "출고완료") {
        box.shippingDate = text(payload.shippingDate || parts.date);
        box.shippingTime = text(payload.shippingTime || parts.time);
        box.shippingType = text(payload.shippingType || payload["출고유형"] || "정상출고");
        box.transferCompany = text(payload.transferCompany) || text(text(box.shippingType).match(/^이관\s*\((.+)\)$/)?.[1]);
        box.shipper = text(payload.shipper || "Admin");
        box.defectPhotoFolderUrl = mergeAttachmentUrls(box.defectPhotoFolderUrl, payload.defectPhotoFolderUrl);
        box.defectPhotoCount = number(box.defectPhotoCount) + number(payload.defectPhotoCount);
      } else if (status === "보관" || reopensCompleted) {
        box.shippingDate = "";
        box.shippingTime = "";
        box.shippingType = "";
        box.transferCompany = "";
        box.shipper = "";
        clearShippingInspection(box);
      }
      if (restoresToPhysicalConfirm) {
        box.lastInventoryCheckedAt = parts.timestamp;
        box.inventoryConfirmationSource = "manual";
        if (restoreTargetStorage) {
          box.storage = restoreTargetStorage;
        }
      }
      if (payload.autoShippingInspection) {
        box.inspectionDate = text(payload.inspectionDate || parts.date);
        box.inspectionTime = text(payload.inspectionTime || parts.time);
        box.inspector = text(payload.inspector || payload.shipper || "Admin");
        box.inspectionQuantity = number(payload.inspectionQuantity);
        box.defectQuantity = number(payload.defectQuantity);
        box.defectRate = number(payload.defectRate);
        box.defectReason = text(payload.defectReason || "양호");
      }
    });
    upsertBoxes(boxes, changes);
    touchInventoryRecords(state, boxes.map((box) => box.managementId), changes);
    recalculateProductInbound(state.products, state.records, state.boxes, changes, new Set(boxes.map((box) => box.productId)));
    const related = state.boxes.filter((box) => text(box.managementId) === text(payload.managementId));
    const finalStatus = resolveAggregateStockStatus(related);
    const remainingActiveRows = related.filter((box) => number(box.quantity) > 0 && !/출고완료|폐기/.test(normalizeStatus(box.rawStatus || box.status))).length;
    return { managementId: text(payload.managementId), status: finalStatus, updatedBoxRows: boxes.length, remainingActiveRows, isPartialShipping: status === "출고완료" && finalStatus !== "출고완료", shippingDate: status === "출고완료" ? text(payload.shippingDate || parts.date) : "", shippingTime: status === "출고완료" ? text(payload.shippingTime || parts.time) : "", selectedBoxes: boxes.map((box) => box.number) };
  }

  if (action === "updateInventoryBoxMove") {
    const injection = text(payload.inventoryAction) === "setInjectionStock";
    const targetStorage = text(payload.targetStorage);
    if (!injection && !targetStorage) throw new ValidationError("이동할 보관 위치를 선택해주세요.");
    const surveyId = text(payload.inventorySurveyId);
    const survey = !injection && Boolean(surveyId);
    if (survey && (!/^[a-zA-Z0-9_-]{8,100}$/.test(surveyId) || payload.moveAllBoxes === true)) {
      throw new ValidationError("재고조사 이동 정보를 다시 확인해주세요.");
    }
    const registered = new Set([
      ...(Array.isArray(payload.surveyRegisteredBoxes) ? payload.surveyRegisteredBoxes : []),
      ...boxes.map((box) => box.number)
    ].map((value) => integer(value)));
    const unconfirmed = survey ? state.boxes.filter((box) =>
      text(box.managementId) === text(payload.managementId)
      && inventoryConfirmation.isEligible(box)
      && !registered.has(integer(box.number))
      && text(box.inventorySurveyId) !== surveyId
    ) : [];
    boxes.forEach((box) => {
      const status = normalizeStatus(box.rawStatus || box.status);
      if (/출고완료|폐기|출고대기|보류/.test(status) || number(box.quantity) <= 0) throw new ValidationError(`${box.number}번 박스는 현재 변경할 수 없는 상태입니다.`);
      if (injection) {
        box.status = "사출재고";
        box.rawStatus = "사출재고";
        box.inventoryCategory = "사출 보관재고";
      } else {
        box.storage = targetStorage;
      }
      if (survey) {
        box.lastInventoryCheckedAt = parts.timestamp;
        box.inventoryConfirmationSource = "manual";
        box.inventorySurveyId = surveyId;
      }
      box.inventoryMovedAt = parts.timestamp;
      box.inventoryMover = text(payload.userName || "Admin");
    });
    unconfirmed.forEach((box) => {
      if (text(box.storage) && text(box.storage) !== "미지정") box.inventoryLastKnownStorage = box.storage;
      box.storage = "미지정";
      box.inventoryConfirmationSource = "survey-unconfirmed";
      box.inventoryUnconfirmedAt = parts.timestamp;
      box.inventoryUnconfirmedBy = text(payload.userName || "Admin");
    });
    upsertBoxes([...boxes, ...unconfirmed], changes);
    touchInventoryRecords(state, boxes.map((box) => box.managementId), changes);
    return { inventorySurveyId: surveyId, inventoryCheckedAt: survey ? parts.timestamp : "", surveyUnconfirmedBoxes: unconfirmed.map((box) => ({ boxId: box.boxId, number: box.number, inventoryLastKnownStorage: box.inventoryLastKnownStorage })), managementId: text(payload.managementId), inventoryAction: injection ? "setInjectionStock" : "move", updatedBoxRows: boxes.length, targetStorage: injection ? text(payload.currentStorage || payload.storage) : targetStorage, remainingSourceActiveRows: state.boxes.filter((box) => text(box.managementId) === text(payload.managementId) && text(box.storage) === text(payload.currentStorage || payload.storage) && number(box.quantity) > 0 && !/출고완료|폐기/.test(normalizeStatus(box.rawStatus || box.status))).length };
  }

  throw new ValidationError(`지원하지 않는 재고 작업입니다: ${action}`);
}

function adjustMissingInventory(payload, state, changes, now) {
  const parts = dateParts(now);
  const targetStorage = text(payload.targetStorage);
  if (targetStorage === "-") throw new ValidationError("유효한 보관 위치를 선택해주세요.");
  const confirmations = Array.isArray(payload.confirmedBoxes) ? payload.confirmedBoxes : [];
  let confirmedBoxRows = 0;
  confirmations.forEach((group) => {
    selectBoxes(state, { ...group, productId: group.productId }, { allowEmpty: true, requireSelection: true }).forEach((box) => {
      // Recheck the live state, including shipments made after the scanner loaded its list.
      if (!inventoryConfirmation.isEligible(box)) {
        throw new ValidationError(`${box.number}번 박스는 현재 실물 확인 대상이 아닙니다. 출고대기·출고완료·보류·폐기 상태와 현재 수량을 확인해주세요.`);
      }
      box.lastInventoryCheckedAt = parts.timestamp;
      box.inventoryConfirmationSource = "manual";
      if (targetStorage) box.storage = targetStorage;
      changes.inventoryBoxes.upserts.push({ box_id: box.boxId, management_id: box.managementId, product_id: box.productId, storage: box.storage, box_number: integer(box.number), data: box });
      confirmedBoxRows += 1;
    });
  });
  const adjustments = payload.confirmationOnly === true
    ? []
    : Array.isArray(payload.adjustments) ? payload.adjustments : [];
  const adjusted = [];
  adjustments.forEach((group) => {
    selectBoxes(state, { ...group, productId: group.productId }, { requireSelection: true }).forEach((box) => {
      if (number(box.quantity) <= 0 || /보류|폐기|출고완료/.test(normalizeStatus(box.rawStatus || box.status))) throw new ValidationError(`${group.productName || "제품"} ${box.number}번 박스는 재고조정 대상에서 제외됩니다.`);
      box.status = "출고완료";
      box.rawStatus = "출고완료";
      box.shippingType = "재고조정";
      box.shippingDate = parts.date;
      box.shippingTime = parts.time;
      box.shipper = text(payload.userName || "Admin");
      box.shippingUpdatedAt = parts.timestamp;
      box.lastInventoryCheckedAt = parts.timestamp;
      adjusted.push(box);
    });
  });
  upsertBoxes(adjusted, changes);
  touchInventoryRecords(state, [...adjusted.map((box) => box.managementId), ...confirmations.map((group) => group.managementId)], changes);
  return { updatedBoxRows: adjusted.length, updatedStockRows: new Set(adjusted.map((box) => box.managementId)).size, confirmedBoxRows, inventoryCheckedAt: parts.timestamp, adjustmentDate: parts.date, adjustmentTime: parts.time, results: adjustments };
}

function returnInventory(action, payload, state, changes, now) {
  const parts = dateParts(now);
  const boxes = selectBoxes(state, payload, { requireSelection: true });
  if (payload.expectedBoxes) checkShippingSnapshot(boxes, payload.expectedBoxes);
  const mode = action === "returnTakenOutInventory" ? "takeout" : "transfer";
  const requiredPrefix = mode === "takeout" ? "반출" : "이관";
  const targetStatus = normalizeStatus(payload.targetStatus || payload.status);
  if (!["보관", "출고대기"].includes(targetStatus)) throw new ValidationError("복귀 상태는 보관 또는 출고대기만 선택할 수 있습니다.");
  const storage = text(payload.storage || payload.storageLocation);
  if (!storage) throw new ValidationError("복귀할 보관 위치를 선택해주세요.");
  boxes.forEach((box) => {
    if (normalizeStatus(box.rawStatus || box.status) !== "출고완료" || !text(box.shippingType).startsWith(requiredPrefix)) throw new ValidationError(`${box.number}번 박스는 ${requiredPrefix} 복귀 대상이 아닙니다.`);
    const previousShippingDate = text(box.shippingDate);
    const previousShippingTime = text(box.shippingTime);
    const previousShipper = text(box.shipper);
    const previousTransferCompany = text(box.transferCompany) || text(text(box.shippingType).match(/^이관\s*\((.+)\)$/)?.[1]);
    box.status = targetStatus;
    box.rawStatus = targetStatus;
    box.storage = storage;
    box.shippingDate = "";
    box.shippingTime = "";
    box.shippingType = "";
    box.transferCompany = "";
    box.shipper = "";
    clearShippingInspection(box);
    box.shippingUpdatedAt = parts.timestamp;
    box.returner = text(payload.returner || payload.userName || "Admin");
    const actionLabel = mode === "takeout" ? "재입고" : "이관 복귀";
    const outboundAt = [previousShippingDate, previousShippingTime].filter(Boolean).join(" ") || "-";
    const audit = mode === "takeout"
      ? `[${actionLabel} ${parts.timestamp}] ${box.number}번 박스 · 반출 ${outboundAt} · 반출자 ${previousShipper || "-"} · 재입고자 ${box.returner} · ${targetStatus} · 보관위치 ${storage}`
      : `[${actionLabel} ${parts.timestamp}] ${box.number}번 박스 · 이관처 ${previousTransferCompany || "-"} · 이관 ${outboundAt} · 이관자 ${previousShipper || "-"} · 복귀자 ${box.returner} · ${targetStatus} · 보관위치 ${storage}`;
    box.note = [text(box.note) && text(box.note) !== "-" ? text(box.note) : "", audit].filter(Boolean).join("\n");
  });
  upsertBoxes(boxes, changes);
  touchInventoryRecords(state, boxes.map((box) => box.managementId), changes);
  recalculateProductInbound(state.products, state.records, state.boxes, changes, new Set(boxes.map((box) => box.productId)));
  const related = state.boxes.filter((box) => text(box.managementId) === text(payload.managementId));
  return { managementId: text(payload.managementId), status: resolveAggregateStockStatus(related), returnStatus: targetStatus, returnMode: mode, storage, returnedAt: parts.timestamp, returnedBoxes: boxes.map((box) => ({ number: box.number, quantity: number(box.quantity) })), updatedBoxRows: boxes.length };
}

export function getShippedBoxOrderLinks(state, payload) {
  const managementId = text(payload.managementId);
  const productId = text(payload.productId);
  const belongsToInbound = (row) => text(row.managementId) === managementId && text(row.productId) === productId;
  const inbound = state.inbounds.find(belongsToInbound) || state.records.find(belongsToInbound);
  if (!inbound) throw new ValidationError("기 출고 박스를 연결할 입고 내역을 찾을 수 없습니다.");
  const product = state.products.find((row) => text(row.productId || row.productCode) === productId) || null;
  const isCommonContainer = Boolean(product && commonContainerInfo(product).isCommonContainer);
  const rawInboundOrderId = text(inbound.purchaseOrderId);
  const inboundPurchaseOrderId = rawInboundOrderId === "-" ? "" : rawInboundOrderId;
  const ordersById = new Map(state.orders.map((order) => [text(order.purchaseOrderId), order]));
  const orders = state.orders
    .filter((order) => text(order.productId) === productId && ![order.status, order.storedStatus].includes("취소"))
    .map((order) => ({
      id: order.purchaseOrderId,
      name: order.orderRound || order.purchaseOrderId,
      variant: text(order.shippingProductName),
      dueDate: order.deliveryType === "daily" ? "" : text(order.endDate),
      deliveryType: text(order.deliveryType || "date"),
      dailyMinimumQuantity: number(order.dailyMinimumQuantity),
      quantity: number(order.totalOrderQuantity),
      status: text(order.status),
      priorityShipping: Boolean(order.priorityShipping)
    }));
  const shippedBoxes = state.boxes
    .filter((box) => belongsToInbound(box) && !isInboundCancelledBox(box) && isNormalCompletedShipment(box) && number(box.quantity) > 0)
    .sort((a, b) => integer(a.number) - integer(b.number));
  const items = [];
  for (const box of shippedBoxes) {
    const allocs = Array.isArray(box.shippingAllocations) ? box.shippingAllocations : [];
    if (allocs.length) {
      allocs.forEach((alloc, allocationIndex) => {
        const allocOrderIds = Array.isArray(alloc?.orderAllocations) && alloc.orderAllocations.length
          ? alloc.orderAllocations.map((entry) => text(entry?.purchaseOrderId)).filter(Boolean)
          : (text(alloc?.purchaseOrderId) ? [text(alloc.purchaseOrderId)] : []);
        const currentOrderId = allocOrderIds.length === 1 ? allocOrderIds[0] : "";
        const multiOrderLabel = allocOrderIds.length > 1
          ? alloc.orderAllocations.map((entry) => `${text(entry.orderRound || entry.purchaseOrderId)} ${integer(entry.quantity).toLocaleString("ko-KR")}ea`).join(" + ")
          : "";
        items.push({
          itemKey: `${box.boxId}::${allocationIndex}`,
          boxId: box.boxId,
          allocationIndex,
          boxNumber: integer(box.number),
          sourceBoxNumber: integer(box.sourceBoxNumber),
          shippingDate: text(box.shippingDate),
          shippingTime: text(box.shippingTime),
          quantity: number(alloc?.quantity),
          productName: text(alloc?.productName),
          currentOrderId,
          currentOrderLabel: multiOrderLabel || (currentOrderId ? (ordersById.get(currentOrderId)?.orderRound || text(alloc?.purchaseOrderRound) || currentOrderId) : "발주 미연결"),
          hasSplitOrders: allocOrderIds.length > 1,
          followsInboundOrder: false
        });
      });
    } else {
      const explicitUnlinked = text(box.shippingOrderOverride) === "unlinked";
      const directOrderId = text(box.shippingPurchaseOrderId);
      const effectiveOrderId = explicitUnlinked ? "" : (directOrderId || inboundPurchaseOrderId);
      const followsInboundOrder = !explicitUnlinked && !directOrderId && Boolean(inboundPurchaseOrderId);
      const matchedOrder = effectiveOrderId ? ordersById.get(effectiveOrderId) : null;
      items.push({
        itemKey: `${box.boxId}::box`,
        boxId: box.boxId,
        allocationIndex: null,
        boxNumber: integer(box.number),
        sourceBoxNumber: integer(box.sourceBoxNumber),
        shippingDate: text(box.shippingDate),
        shippingTime: text(box.shippingTime),
        quantity: number(box.quantity),
        productName: isCommonContainer ? "" : text(box.productName || inbound.productName),
        currentOrderId: effectiveOrderId,
        currentOrderLabel: effectiveOrderId
          ? (matchedOrder?.orderRound || text(box.shippingPurchaseOrderRound || inbound.purchaseOrderRound) || effectiveOrderId)
          : "발주 미연결",
        hasSplitOrders: false,
        followsInboundOrder
      });
    }
  }
  const inboundOrder = inboundPurchaseOrderId ? ordersById.get(inboundPurchaseOrderId) : null;
  return {
    revision: state.shippedBoxOrderLinksRevision || "",
    managementId,
    productId,
    productName: text(product?.productName || inbound.productName),
    isCommonContainer,
    inboundPurchaseOrderId,
    inboundPurchaseOrderRound: text(inboundOrder?.orderRound || inbound.purchaseOrderRound),
    orders,
    items
  };
}

function linkShippedBoxesToOrder(payload, state, changes, now) {
  const managementId = text(payload.managementId);
  const productId = text(payload.productId);
  const preview = getShippedBoxOrderLinks(state, { managementId, productId });
  if (payload.expectedRevision !== undefined && payload.expectedRevision !== preview.revision) {
    throw new ValidationError("출고 박스 또는 발주 정보가 변경되었습니다. 창을 다시 열어주세요.");
  }
  const links = payload.links;
  if (!Array.isArray(links) || !links.length || links.length > 500) {
    throw new ValidationError("발주를 연결할 기 출고 박스를 선택해주세요.");
  }
  const ordersById = new Map(
    state.orders
      .filter((order) => text(order.productId) === productId)
      .map((order) => [text(order.purchaseOrderId), order])
  );
  const boxesById = new Map(
    state.boxes
      .filter((box) => text(box.managementId) === managementId && text(box.productId) === productId)
      .map((box) => [text(box.boxId), box])
  );
  const parts = dateParts(now);
  const actor = text(payload.userName || "Admin") || "Admin";
  const touchedBoxes = new Map();
  const affectedOrderIds = new Set();
  if (preview.inboundPurchaseOrderId) affectedOrderIds.add(preview.inboundPurchaseOrderId);

  for (const entry of links) {
    const boxId = text(entry?.boxId);
    const rawTargetOrderId = text(entry?.purchaseOrderId);
    const targetOrderId = rawTargetOrderId === "-" ? "" : rawTargetOrderId;
    const box = boxesById.get(boxId);
    if (!box || isInboundCancelledBox(box) || !isNormalCompletedShipment(box) || number(box.quantity) <= 0) {
      throw new ValidationError("정상 출고완료된 박스만 발주에 연결할 수 있습니다.");
    }
    let targetOrder = null;
    if (targetOrderId) {
      targetOrder = ordersById.get(targetOrderId);
      if (!targetOrder) throw new ValidationError("선택한 발주가 이 제품과 일치하지 않습니다.");
      if ([targetOrder.status, targetOrder.storedStatus].includes("취소")) {
        throw new ValidationError("취소된 발주로는 연결할 수 없습니다.");
      }
      affectedOrderIds.add(targetOrder.purchaseOrderId);
    }

    const hasAllocationIndex = entry?.allocationIndex !== null && entry?.allocationIndex !== undefined && entry?.allocationIndex !== "";
    const allocationIndex = hasAllocationIndex ? Number(entry.allocationIndex) : null;
    const allocs = Array.isArray(box.shippingAllocations) ? box.shippingAllocations : [];

    if (allocationIndex !== null) {
      if (!Number.isInteger(allocationIndex) || allocationIndex < 0 || allocationIndex >= allocs.length) {
        throw new ValidationError("대상 출고 배분 항목을 찾을 수 없습니다.");
      }
      const alloc = allocs[allocationIndex];
      const previousOrderIds = Array.isArray(alloc.orderAllocations) && alloc.orderAllocations.length
        ? alloc.orderAllocations.map((item) => text(item.purchaseOrderId)).filter(Boolean)
        : (text(alloc.purchaseOrderId) ? [text(alloc.purchaseOrderId)] : []);
      previousOrderIds.forEach((id) => affectedOrderIds.add(id));
      if (targetOrder) {
        if (text(targetOrder.shippingProductName)) alloc.productName = text(targetOrder.shippingProductName);
        alloc.purchaseOrderId = targetOrder.purchaseOrderId;
        if (text(targetOrder.orderRound)) alloc.purchaseOrderRound = text(targetOrder.orderRound);
        else delete alloc.purchaseOrderRound;
        alloc.orderAllocations = [{
          purchaseOrderId: targetOrder.purchaseOrderId,
          orderRound: text(targetOrder.orderRound),
          quantity: number(alloc.quantity)
        }];
      } else {
        delete alloc.purchaseOrderId;
        delete alloc.purchaseOrderRound;
        delete alloc.orderAllocations;
      }
      box.commonContainerShippingHistory = [
        ...(Array.isArray(box.commonContainerShippingHistory) ? box.commonContainerShippingHistory : []),
        {
          action: "발주연결",
          at: parts.timestamp,
          actor,
          productName: text(alloc.productName),
          previousPurchaseOrderIds: previousOrderIds,
          purchaseOrderId: targetOrder ? targetOrder.purchaseOrderId : "",
          purchaseOrderRound: targetOrder ? text(targetOrder.orderRound) : "",
          quantity: number(alloc.quantity)
        }
      ];
      touchedBoxes.set(box.boxId, box);
      continue;
    }

    if (allocs.length) {
      throw new ValidationError("세부 제품 배분이 있는 박스는 항목별로 발주를 연결해주세요.");
    }

    const previousOrderId = text(box.shippingOrderOverride) === "unlinked"
      ? ""
      : (text(box.shippingPurchaseOrderId) || preview.inboundPurchaseOrderId);
    if (previousOrderId) affectedOrderIds.add(previousOrderId);

    if (preview.isCommonContainer) {
      if (targetOrder) {
        const variantName = text(targetOrder.shippingProductName) || text(box.productName) || "미등록";
        box.shippingAllocations = [{
          productName: variantName,
          quantity: number(box.quantity),
          purchaseOrderId: targetOrder.purchaseOrderId,
          ...(text(targetOrder.orderRound) ? { purchaseOrderRound: text(targetOrder.orderRound) } : {}),
          orderAllocations: [{
            purchaseOrderId: targetOrder.purchaseOrderId,
            orderRound: text(targetOrder.orderRound),
            quantity: number(box.quantity)
          }]
        }];
        delete box.shippingPurchaseOrderId;
        delete box.shippingPurchaseOrderRound;
        delete box.shippingOrderOverride;
        box.commonContainerShippingHistory = [
          ...(Array.isArray(box.commonContainerShippingHistory) ? box.commonContainerShippingHistory : []),
          {
            action: "발주연결",
            at: parts.timestamp,
            actor,
            productName: variantName,
            previousPurchaseOrderIds: previousOrderId ? [previousOrderId] : [],
            purchaseOrderId: targetOrder.purchaseOrderId,
            purchaseOrderRound: text(targetOrder.orderRound),
            quantity: number(box.quantity)
          }
        ];
      } else {
        delete box.shippingPurchaseOrderId;
        delete box.shippingPurchaseOrderRound;
        if (preview.inboundPurchaseOrderId) box.shippingOrderOverride = "unlinked";
        else delete box.shippingOrderOverride;
      }
    } else if (targetOrder) {
      if (targetOrder.purchaseOrderId === preview.inboundPurchaseOrderId) {
        delete box.shippingPurchaseOrderId;
        delete box.shippingPurchaseOrderRound;
        delete box.shippingOrderOverride;
      } else {
        box.shippingPurchaseOrderId = targetOrder.purchaseOrderId;
        if (text(targetOrder.orderRound)) box.shippingPurchaseOrderRound = text(targetOrder.orderRound);
        else delete box.shippingPurchaseOrderRound;
        delete box.shippingOrderOverride;
      }
    } else {
      delete box.shippingPurchaseOrderId;
      delete box.shippingPurchaseOrderRound;
      if (preview.inboundPurchaseOrderId) box.shippingOrderOverride = "unlinked";
      else delete box.shippingOrderOverride;
    }

    box.shippingOrderLinkHistory = [
      ...(Array.isArray(box.shippingOrderLinkHistory) ? box.shippingOrderLinkHistory : []),
      {
        action: "발주연결",
        at: parts.timestamp,
        actor,
        previousPurchaseOrderId: previousOrderId,
        purchaseOrderId: targetOrder ? targetOrder.purchaseOrderId : "",
        purchaseOrderRound: targetOrder ? text(targetOrder.orderRound) : "",
        quantity: number(box.quantity)
      }
    ];
    touchedBoxes.set(box.boxId, box);
  }

  for (const box of touchedBoxes.values()) {
    box.shippingUpdatedAt = parts.timestamp;
    if (Array.isArray(box.shippingAllocations) && box.shippingAllocations.length) {
      const hasAnyLinked = box.shippingAllocations.some((alloc) => (
        (Array.isArray(alloc?.orderAllocations) && alloc.orderAllocations.some((entry) => text(entry?.purchaseOrderId)))
        || Boolean(text(alloc?.purchaseOrderId))
      ));
      if (!hasAnyLinked && preview.inboundPurchaseOrderId) box.shippingOrderOverride = "unlinked";
      else delete box.shippingOrderOverride;
    }
  }

  const updatedBoxes = [...touchedBoxes.values()];
  upsertBoxes(updatedBoxes, changes);
  return {
    managementId,
    productId,
    updatedBoxRows: updatedBoxes.length,
    affectedPurchaseOrderIds: [...affectedOrderIds]
  };
}

function reassignCommonContainerShippingOrder(payload, state, changes, now) {
  const boxId = text(payload.boxId);
  const productName = text(payload.productName);
  const targetOrderId = text(payload.purchaseOrderId);
  if (!boxId || !productName || productName === "미등록") {
    throw new ValidationError("발주를 변경할 공용용기 출고 내역을 선택해주세요.");
  }
  const box = state.boxes.find((item) => text(item.boxId) === boxId);
  if (!box) throw new ValidationError("대상 출고 박스를 찾을 수 없습니다.");
  if (normalizeStatus(box.rawStatus || box.status) !== "출고완료") {
    throw new ValidationError("출고완료된 박스만 연결 발주를 변경할 수 있습니다.");
  }
  const shippingType = normalizeStatus(box.shippingType);
  if (shippingType && shippingType !== "정상출고") {
    throw new ValidationError("정상출고 내역만 연결 발주를 변경할 수 있습니다.");
  }
  if (!Array.isArray(box.shippingAllocations) || !box.shippingAllocations.length) {
    throw new ValidationError("공용용기 출고 배분 정보가 없는 박스입니다.");
  }
  const allocation = box.shippingAllocations.find((item) => text(item?.productName) === productName);
  if (!allocation) {
    throw new ValidationError("해당 박스에서 선택한 출고 제품을 찾을 수 없습니다.");
  }
  let targetOrder = null;
  if (targetOrderId) {
    targetOrder = state.orders.find((order) =>
      text(order.purchaseOrderId) === targetOrderId
      && text(order.productId) === text(box.productId)
      && text(order.shippingProductName) === productName
    );
    if (!targetOrder) {
      throw new ValidationError("선택한 발주가 이 제품과 일치하지 않습니다.");
    }
    if ([targetOrder.status, targetOrder.storedStatus].includes("취소")) {
      throw new ValidationError("취소된 발주로는 변경할 수 없습니다.");
    }
  }
  const previousOrderIds = Array.isArray(allocation.orderAllocations) && allocation.orderAllocations.length
    ? allocation.orderAllocations.map((entry) => text(entry.purchaseOrderId)).filter(Boolean)
    : (text(allocation.purchaseOrderId) ? [text(allocation.purchaseOrderId)] : []);
  if (targetOrder) {
    allocation.purchaseOrderId = targetOrder.purchaseOrderId;
    if (text(targetOrder.orderRound)) allocation.purchaseOrderRound = text(targetOrder.orderRound);
    else delete allocation.purchaseOrderRound;
    allocation.orderAllocations = [{
      purchaseOrderId: targetOrder.purchaseOrderId,
      orderRound: text(targetOrder.orderRound),
      quantity: number(allocation.quantity),
    }];
  } else {
    delete allocation.purchaseOrderId;
    delete allocation.purchaseOrderRound;
    delete allocation.orderAllocations;
  }
  const parts = dateParts(now);
  box.shippingUpdatedAt = parts.timestamp;
  box.commonContainerShippingHistory = [
    ...(Array.isArray(box.commonContainerShippingHistory) ? box.commonContainerShippingHistory : []),
    {
      action: "발주변경",
      at: parts.timestamp,
      actor: text(payload.userName || "Admin"),
      productName,
      previousPurchaseOrderIds: previousOrderIds,
      purchaseOrderId: targetOrder ? targetOrder.purchaseOrderId : "",
      purchaseOrderRound: targetOrder ? text(targetOrder.orderRound) : "",
      quantity: number(allocation.quantity),
    }
  ];
  upsertBoxes([box], changes);
  return {
    boxId: box.boxId,
    managementId: box.managementId,
    productId: box.productId,
    productName,
    purchaseOrderId: targetOrder ? targetOrder.purchaseOrderId : "",
    purchaseOrderRound: targetOrder ? text(targetOrder.orderRound) : "",
    shippingAllocations: clone(box.shippingAllocations),
  };
}

export function applyMutation(action, payload, sourceState, now = new Date()) {
  const state = clone(sourceState);
  const changes = emptyChanges();
  let result;

  if (action === "createProduct" || action === "updateProduct") {
    result = createOrUpdateProduct(action, payload, state, changes, now);
  } else if (action === "deleteProduct") {
    const productId = text(payload.productId || payload.productCode);
    if (!state.products.some((item) => text(item.productId || item.productCode) === productId)) throw new ValidationError("삭제할 제품을 찾을 수 없습니다.");
    state.products = state.products.filter((item) => text(item.productId || item.productCode) !== productId);
    changes.products.deletes.push(productId);
    result = { productId, deleted: true };
  } else if (action === "createPurchaseOrder" || action === "updatePurchaseOrder") {
    result = createOrUpdatePurchaseOrder(action, payload, state, changes, now);
  } else if (action === "deletePurchaseOrder") {
    const id = text(payload.purchaseOrderId);
    const order = state.orders.find((item) => text(item.purchaseOrderId) === id);
    if (!order) throw new ValidationError("삭제할 발주를 찾을 수 없습니다.");
    if (number(order.accumulatedInboundQuantity) > 0) throw new ValidationError("입고 내역이 연결된 발주는 삭제할 수 없습니다. 상태를 취소로 변경해주세요.");
    state.orders = state.orders.filter((item) => item !== order);
    changes.purchaseOrders.deletes.push(id);
    result = { purchaseOrderId: id, deleted: true };
  } else if (action === "createInbound" || action === "updateInbound") {
    result = createOrUpdateInbound(action, payload, state, changes, now);
  } else if (action === "registerAdditionalProduction") {
    result = registerAdditionalProduction(payload,state,changes,now);
  } else if (action === "changeInboundProduct") {
    result = changeInboundProduct(payload, state, changes, now);
  } else if (action === "splitInboundOrders") {
    result = splitInboundOrders(payload, state, changes, now);
  } else if (action === "cancelInboundBox") {
    result = cancelInboundBox(payload, state, changes, now);
  } else if (action === "deleteInbound") {
    const managementId = text(payload.managementId);
    const productId = text(payload.productId);
    const inbound = state.inbounds.find((item) => text(item.managementId) === managementId && (!productId || text(item.productId) === productId));
    const records = state.records.filter((item) => text(item.managementId) === managementId && (!productId || text(item.productId) === productId));
    const boxes = state.boxes.filter((item) => text(item.managementId) === managementId && (!productId || text(item.productId) === productId));
    if(boxes.some(box=>box.isAdditionalProduction || box.productionUses?.length)) throw new ValidationError("추가 생산·사출 사용 이력이 있는 입고는 삭제할 수 없습니다.");
    if (!inbound && !records.length) throw new ValidationError("삭제할 입고 내역을 찾을 수 없습니다.");
    if (inbound) changes.inbounds.deletes.push(inboundKey(inbound.managementId, inbound.productId));
    records.forEach((row) => changes.inventoryRecords.deletes.push(text(row.recordKey || inventoryKey(row.managementId, row.productId, row.storage))));
    boxes.forEach((box) => changes.inventoryBoxes.deletes.push(box.boxId));
    state.inbounds = state.inbounds.filter((item) => item !== inbound);
    state.records = state.records.filter((item) => !records.includes(item));
    state.boxes = state.boxes.filter((item) => !boxes.includes(item));
    recalculateOrders(state.orders, state.inbounds, changes, dateParts(now).date);
    const affectedProductIds = new Set([
      ...records.map((row) => row.productId),
      ...boxes.map((box) => box.productId),
      inbound?.productId
    ]);
    recalculateProductInbound(state.products, state.records, state.boxes, changes, affectedProductIds);
    result = { managementId, deletedStockRows: records.length, deletedBoxRows: boxes.length };
  } else if (["getInboundBoxQrs", "saveShippingInspection", "cancelDiscardedBoxes", "classifyRemainingInventory", "adjustRemainingInventory", "updateShippingStatus", "updateInventoryBoxMove"].includes(action)) {
    result = mutateInventory(action, payload, state, changes, now);
  } else if (action === "reassignCommonContainerShippingOrder") {
    result = reassignCommonContainerShippingOrder(payload, state, changes, now);
  } else if (action === "linkShippedBoxesToOrder") {
    result = linkShippedBoxesToOrder(payload, state, changes, now);
  } else if (action === "adjustMissingInventory") {
    result = adjustMissingInventory(payload, state, changes, now);
  } else if (action === "returnTransferredInventory" || action === "returnTakenOutInventory") {
    result = returnInventory(action, payload, state, changes, now);
  } else {
    throw new ValidationError(`지원하지 않는 Supabase 쓰기 요청입니다: ${action}`);
  }

  return { state, changes, result };
}

export function buildInventoryDashboard(records, boxes, products = [], now = new Date(), qrInbounds = []) {
  const qrCountsByInbound = new Map(qrInbounds.map((inbound) => [
    `${text(inbound.managementId)}\u0000${text(inbound.productId)}`,
    number(inbound.qrGeneratedCount)
  ]));
  const productsById = new Map(products.map((product) => [
    text(product.productId || product.productCode),
    product
  ]));
  const boxesByInbound = new Map();
  boxes.forEach((box) => {
    const key = `${text(box.managementId)}\u0000${text(box.productId)}`;
    const related = boxesByInbound.get(key) || [];
    related.push(box);
    boxesByInbound.set(key, related);
  });
  boxesByInbound.forEach((related) => {
    related.sort((left, right) => integer(left.number) - integer(right.number));
  });

  const rows = records.map((source) => {
    const row = { ...source };
    const product = productsById.get(text(row.productId));
    if (product) {
      Object.assign(row, commonContainerInfo(product));
      row.productName = text(product.productName) || row.productName;
      row.trayQuantity = text(product.trayQuantity) || row.trayQuantity || "";
      // Existing inbound packing is historical data, not the current product default.
      if (number(row.boxQuantity) <= 0) row.boxQuantity = text(product.boxQuantity) || row.boxQuantity || "";
      row.productImageUrl = text(product.productImageUrl) || row.productImageUrl || "";
      row.productImageUrls = stringList(product.productImageUrls, product.productImageUrl);
    }
    const relatedKey = `${text(row.managementId)}\u0000${text(row.productId)}`;
    const targetProductName = product?.productName ? row.productName : "";
    const all = (boxesByInbound.get(relatedKey) || []).map((box) => {
      const namedBox = targetProductName && box.productName !== targetProductName
        ? { ...box, productName: targetProductName }
        : box;
      return inventoryConfirmation.withInboundConfirmation(namedBox, row);
    });
    const checkedBoxes = all.filter(box => box.lastInventoryCheckedAt && box.lastInventoryCheckedAt !== "-");
    row.lastInventoryCheckedAt = checkedBoxes.map(box => text(box.lastInventoryCheckedAt)).sort().at(-1) || row.lastInventoryCheckedAt || "";
    const active = all.filter((box) => number(box.quantity) > 0 && !/출고완료|폐기/.test(normalizeStatus(box.rawStatus || box.status)));
    const shipped = all.filter((box) => /출고완료/.test(normalizeStatus(box.rawStatus || box.status)));
    const transfer = shipped.filter((box) => text(box.shippingType).startsWith("이관"));
    const counted = [...active, ...transfer];
    row.allShippingBoxes = all;
    row.activeShippingBoxes = active;
    row.shippedShippingBoxes = shipped;
    row.stockStatus = active.length && shipped.length ? "일부 출고" : !active.length && shipped.length ? "출고완료" : !active.length && all.some(box => normalizeStatus(box.rawStatus || box.status) === "폐기") ? "폐기" : normalizeStatus(active[0]?.rawStatus || active[0]?.status || row.stockStatus);
    row.processStatus = row.stockStatus;
    row.storage = active[0]?.storage || transfer[0]?.storage || row.storage || "미지정";
    row.currentBoxCount = formatBox(counted.length);
    row.boxTotalCount = formatBox(counted.length);
    row.currentTotalQuantity = formatEa(counted.reduce((sum, box) => sum + number(box.quantity), 0));
    row.completedShippingType = !active.length && shipped.length ? (shipped.some((box) => text(box.shippingType).startsWith("반출")) ? "반출" : shipped.some((box) => text(box.shippingType).startsWith("이관")) ? "이관" : "") : "";
    row.countsAsInventory = counted.length > 0 && !row.completedShippingType.startsWith("반출");
    // QR generation is recorded on the inbound by the fast QR endpoint.
    // Inventory records may still contain the earlier "미인쇄" snapshot.
    const recordedQrCount = Math.max(qrCountsByInbound.get(relatedKey) || 0, number(row.qrGeneratedCount));
    row.qrGeneratedCount = Math.max(
      all.filter((box) => !box.sourceBoxId && !isInboundCancelledBox(box) && (box.qrData || box.qrGeneratedAt)).length,
      recordedQrCount
    );
    const qrBoxCount = all.filter(box => !box.sourceBoxId && !isInboundCancelledBox(box)).length;
    row.qrPrintStatus = qrBoxCount > 0 && row.qrGeneratedCount >= qrBoxCount ? "QR 생성" : "미인쇄";
    row.shippingInspectionCount = active.filter((box) => box.inspectionDate || number(box.inspectionQuantity) > 0).length;
    row.shippingInspectionQuantity = formatEa(active.reduce((sum, box) => sum + number(box.inspectionQuantity), 0));
    row.shippingDefectQuantity = formatEa(active.reduce((sum, box) => sum + number(box.defectQuantity), 0));
    row.defectPhotoFolderUrl = [...new Set(active.map((box) => text(box.defectPhotoFolderUrl)).filter(Boolean))].join(" ");
    row.defectPhotoCount = row.defectPhotoFolderUrl ? row.defectPhotoFolderUrl.split(/\s+/).length : 0;
    const inventoryAuditBoxes = active.filter((box) => {
      const status = normalizeStatus(box.rawStatus || box.status);
      return !/보류|폐기/.test(status);
    });
    const physicalConfirmationBoxes = active.filter(inventoryConfirmation.isEligible);
    row.inventoryAuditTargetBoxCount = inventoryAuditBoxes.length;
    row.inventoryConfirmedBoxCount = physicalConfirmationBoxes.filter((box) => inventoryConfirmation.isConfirmed(box, now)).length;
    row.inventoryUnconfirmedBoxCount = physicalConfirmationBoxes.length - row.inventoryConfirmedBoxCount;
    return row;
  }).filter((row) => row.allShippingBoxes.some(box => normalizeStatus(box.rawStatus || box.status) === "폐기")
    || (!text(row.stockStatus).includes("폐기") && (number(row.currentTotalQuantity) > 0 || text(row.stockStatus).includes("출고완료")))).reverse();

  const activeRows = rows.filter((row) => row.countsAsInventory);
  const locations = new Map();
  boxes.forEach((box) => {
    const status = normalizeStatus(box.rawStatus || box.status);
    const shippingType = text(box.shippingType);
    const isTransfer = shippingType.startsWith("이관");
    if (number(box.quantity) <= 0 || shippingType.startsWith("반출") || /폐기/.test(status) || (!isTransfer && /출고완료/.test(status))) return;
    const storage = text(box.storage) || "미지정";
    const current = locations.get(storage) || { boxes: 0, quantity: 0 };
    current.boxes += 1;
    current.quantity += number(box.quantity);
    locations.set(storage, current);
  });
  const locationBoxStats = [...locations].map(([label, value]) => ({ label, value: value.boxes })).sort((a, b) => b.value - a.value);
  const locationQuantityStats = [...locations].map(([label, value]) => ({ label, value: value.quantity })).sort((a, b) => b.value - a.value);
  const unique = (values) => [...new Set(values.map(text).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ko"));
  return {
    summary: {
      totalItems: new Set(activeRows.map((row) => row.productId).filter(Boolean)).size || activeRows.length,
      totalBoxes: activeRows.reduce((sum, row) => sum + number(row.currentBoxCount), 0),
      totalQuantity: activeRows.reduce((sum, row) => sum + number(row.currentTotalQuantity), 0),
      dueSoonCount: activeRows.filter((row) => Number.isFinite(row.dueDays) && row.dueDays <= 3).length
    },
    filters: {
      clients: unique(rows.map((row) => row.clientName)),
      storages: unique(rows.map((row) => row.storage)),
      stockStatuses: unique(rows.map((row) => row.stockStatus)),
      processStatuses: unique(rows.map((row) => row.processStatus))
    },
    locationBoxStats,
    locationQuantityStats,
    attention: {
      physicalMissingCount: rows.reduce((sum, row) => sum + number(row.inventoryUnconfirmedBoxCount), 0),
      unspecifiedStorageCount: activeRows.filter((row) => row.activeShippingBoxes.some((box) => !text(box.storage) || text(box.storage) === "미지정")).length,
      holdOrDiscardCount: rows.filter((row) => /보류|폐기/.test(text(row.stockStatus))).length
    },
    rows
  };
}

// Mobile transports each canonical box once instead of repeating it in every
// inbound's all/active/shipped lists. Keep every field and all historical boxes.
export function compactMobileDashboard(dashboard) {
  const boxTable = [];
  const indexes = new Map();
  const rows = dashboard.rows.map(source => {
    const row = {...source};
    for (const field of ['allShippingBoxes', 'activeShippingBoxes', 'shippedShippingBoxes']) {
      if (!Array.isArray(source[field])) continue;
      row[field] = source[field].map(box => {
        if (!indexes.has(box)) { indexes.set(box, boxTable.length); boxTable.push(box); }
        return indexes.get(box);
      });
    }
    return row;
  });
  return {format: 'mobile-box-table-v1', rows, boxTable, stateVersion: dashboard.stateVersion};
}
