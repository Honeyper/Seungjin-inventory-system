import { ValidationError } from "./request-errors.js";
import { allocateQuantityToCommonOrders, sortOpenCommonContainerOrders } from "./purchase-order-shipping.js";

const UNREGISTERED_SHIPPING_PRODUCT = "미등록";

export function commonContainerInfo(product = {}) {
  const flag = product.isCommonContainer ?? product.commonContainerProduct ?? product["공용용기 제품"];
  const enabled = flag === true || ["true", "유", "예", "1"].includes(String(flag).trim().toLowerCase());
  let names = product.shippingProductNames ?? product["출고시 제품명 목록"] ?? [];
  if (typeof names === "string") {
    try { names = JSON.parse(names); } catch { names = names.split(/\n|\|/); }
  }
  return { isCommonContainer: enabled, shippingProductNames: Array.isArray(names) ? [...new Set(names.map(name => String(name).trim()).filter(Boolean))] : [] };
}

export function commonContainerProcessOverrides(product = {}) {
  let overrides = product?.shippingProductProcessOverrides;
  if (typeof overrides === "string") {
    try { overrides = JSON.parse(overrides); } catch { overrides = {}; }
  }
  return overrides && typeof overrides === "object" && !Array.isArray(overrides) ? overrides : {};
}

export function canApplyPendingQuantityChange(box, payload, requested) {
  if (String(payload?.status || "") !== "출고대기" || payload?.allowPendingQuantityChange !== true) return false;
  const current = Number(box?.quantity);
  if (!Number.isFinite(current) || current <= 0) return false;
  if (!Number.isSafeInteger(requested) || requested <= 0) return false;
  const expectedMap = payload?.expectedBoxQuantities;
  if (!expectedMap || typeof expectedMap !== "object") return false;
  const expectedRaw = expectedMap[box.number] ?? expectedMap[String(box.number)];
  const expected = Number(expectedRaw);
  return Number.isSafeInteger(expected) && expected === current;
}

// Allocations describe a shipment from a source box; the stock product ID stays unchanged.
export function planCommonContainerShipping(products, boxes, payload, quantityMap, openOrders = []) {
  const status = String(payload.status || "");
  const type = String(payload.shippingType || payload["출고유형"] || "정상출고");
  const normalCompletion = status === "출고완료" && type === "정상출고";
  const supplied = payload.shippingAllocations;
  if (supplied !== undefined && !Array.isArray(supplied)) throw new ValidationError("출고 제품별 수량 형식을 확인해주세요.");
  const plans = new Map();
  const entries = new Map();
  for (const entry of supplied || []) {
    const id = String(entry?.boxId || "");
    if (!id || entries.has(id) || !boxes.some(box => box.boxId === id)) throw new ValidationError("출고 제품을 지정한 박스를 다시 확인해주세요.");
    entries.set(id, entry);
  }
  const remainingByOrderId = new Map();
  for (const order of openOrders || []) {
    if (!order?.purchaseOrderId) continue;
    const remaining = Number.isFinite(order.remainingShippingQuantity)
      ? Math.max(0, Number(order.remainingShippingQuantity))
      : Math.max(0, Number(order.totalOrderQuantity || 0) - Number(order.accumulatedShippingQuantity || 0));
    remainingByOrderId.set(order.purchaseOrderId, remaining);
  }
  for (const box of boxes) {
    const product = products.find(item => (item.productId || item.productCode) === box.productId);
    const info = commonContainerInfo(product);
    const entry = entries.get(box.boxId);
    if (!info.isCommonContainer) {
      if (payload.commonContainerPartialShipment === true) throw new ValidationError("공용용기 설정이 변경되었습니다. 다시 확인해주세요.");
      if (entry) throw new ValidationError("공용용기 설정이 변경되었습니다. 제품 정보를 다시 확인해주세요.");
      continue;
    }
    const requested = quantityMap.get(Number(box.number));
    const allowsPendingEdit = canApplyPendingQuantityChange(box, payload, requested);
    if (["출고대기", "출고완료"].includes(status) && payload.commonContainerPartialShipment !== true
      && ((status === "출고완료" && box.commonContainerSource) || (requested !== undefined && requested !== Number(box.quantity) && !allowsPendingEdit))) {
      throw new ValidationError(`${box.number}번 공용용기 박스의 수량이 변경되었습니다. 최신 수량으로 출고 제품·수량을 지정해주세요.`);
    }
    if (!normalCompletion && !(status === "출고대기" && entry)) continue;
    const allocation = entry?.products ?? box.shippingAllocations;
    const expected = quantityMap.has(Number(box.number)) ? quantityMap.get(Number(box.number)) : Number(box.quantity);
    const partial = payload.commonContainerPartialShipment === true;
    if (partial && (!normalCompletion || box.sourceBoxId || !entry
      || entry.expectedQuantity !== Number(box.quantity)
      || String(entry.expectedShippingUpdatedAt || "") !== String(box.shippingUpdatedAt || ""))) {
      throw new ValidationError(`${box.number}번 박스의 잔량이나 상태가 변경되었습니다. 다시 스캔해주세요.`);
    }
    // Legacy requests may only ship whole boxes; partial shipments need a fresh snapshot.
    if (!Number.isSafeInteger(expected) || expected <= 0 || (partial ? expected > Number(box.quantity) : (!allowsPendingEdit && expected !== Number(box.quantity)))) {
      throw new ValidationError(`${box.number}번 공용용기 박스의 수량이 변경되었습니다. 최신 박스 수량으로 다시 출고해주세요.`);
    }
    if (!Array.isArray(allocation) || !allocation.length) throw new ValidationError(`${box.number}번 박스의 실제 출고 제품을 선택해주세요.`);
    const seen = new Set();
    let total = 0;
    const normalized = allocation.map(item => {
      const name = String(item?.productName || "").trim();
      const quantity = Number(item?.quantity);
      const allowed = name === UNREGISTERED_SHIPPING_PRODUCT || info.shippingProductNames.includes(name);
      if (!allowed || seen.has(name)) throw new ValidationError(`${box.number}번 박스의 출고 제품이 등록 목록과 다르거나 중복됩니다.`);
      if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new ValidationError(`${box.number}번 박스의 제품별 수량은 1 이상의 정수여야 합니다.`);
      seen.add(name);
      total += quantity;
      const result = { productName: name, quantity };
      if (normalCompletion && name !== UNREGISTERED_SHIPPING_PRODUCT) {
        const matchingOrders = sortOpenCommonContainerOrders(
          (openOrders || []).filter(order =>
            String(order.productId || "").trim() === String(box.productId || "").trim()
            && String(order.shippingProductName || "").trim() === name
          )
        );
        const requestedOrderId = String(item?.purchaseOrderId || "").trim();
        const explicitUnlinked = item?.manualOrderSelected === true && !requestedOrderId;
        if (requestedOrderId && !matchingOrders.some(order => order.purchaseOrderId === requestedOrderId)) {
          throw new ValidationError(`${box.number}번 박스의 선택한 발주가 현재 진행 중인 발주와 일치하지 않습니다. 최신 목록을 확인해주세요.`);
        }
        const orderAllocations = allocateQuantityToCommonOrders(
          quantity,
          matchingOrders,
          requestedOrderId,
          explicitUnlinked,
          remainingByOrderId
        );
        if (orderAllocations.length) {
          result.purchaseOrderId = orderAllocations[0].purchaseOrderId;
          if (orderAllocations[0].orderRound) result.purchaseOrderRound = orderAllocations[0].orderRound;
          result.orderAllocations = orderAllocations;
        }
      }
      return result;
    });
    if (total !== expected) throw new ValidationError(`${box.number}번 박스의 제품별 합계가 박스 수량(${expected} ea)과 다릅니다.`);
    plans.set(box.boxId, normalized);
  }
  return plans;
}

export function recordCommonContainerShipping(box, allocation, status, parts, payload) {
  if (allocation) box.shippingAllocations = allocation;
  if (!Array.isArray(box.shippingAllocations) || !box.shippingAllocations.length) return;
  if (status === "출고완료" || status === "보관") {
    box.commonContainerShippingHistory = [...(Array.isArray(box.commonContainerShippingHistory) ? box.commonContainerShippingHistory : []), {
      action: status === "출고완료" ? "출고완료" : "출고취소",
      at: parts.timestamp,
      actor: String(payload.shipper || payload.userName || "Admin"),
      shippingDate: String(payload.shippingDate || box.shippingDate || parts.date),
      products: box.shippingAllocations.map(item => ({ ...item }))
    }];
  }
  if (status === "보관") box.shippingAllocations = [];
}
