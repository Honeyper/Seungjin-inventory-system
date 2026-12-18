// Read-only, order-scoped shipping totals. Never infer a link from SKU alone.
const keyFor = (managementId, productId) => JSON.stringify([managementId, productId]);
const normalized = (value) => String(value || "").replace(/\s/g, "");
const quantity = (value) => {
  const parsed = Number(String(value ?? 0).replace(/,/g, "").replace(/\s*ea\s*$/i, ""));
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
};

export function buildOrderShippingLinks(orders, inbounds) {
  const byId = new Map(orders.map((order) => [order.purchaseOrderId, order]));
  const links = new Map();
  for (const inbound of inbounds) {
    const order = byId.get(inbound.purchase_order_id);
    if (!order || !inbound.management_id || order.productId !== inbound.product_id) continue;
    const key = keyFor(inbound.management_id, inbound.product_id);
    if (links.has(key) && links.get(key) !== order.purchaseOrderId) links.set(key, null);
    else if (!links.has(key)) links.set(key, order.purchaseOrderId);
  }
  return links;
}

// Shared by historical reads and the summaries written with inventory changes.
export function extractBoxOrderAllocations(box) {
  if (!box) return [];
  if (normalized(box.raw_status || box.rawStatus || box.status) !== "출고완료") return [];
  const shippingType = normalized(box.shipping_type || box.shippingType);
  if (shippingType && shippingType !== "정상출고") return [];
  const allocations = box.shipping_allocations || box.shippingAllocations;
  if (Array.isArray(allocations) && allocations.length) {
    const rows = [];
    for (const alloc of allocations) {
      if (!alloc || typeof alloc !== "object") continue;
      if (Array.isArray(alloc.orderAllocations) && alloc.orderAllocations.length) {
        for (const entry of alloc.orderAllocations) {
          const orderId = String(entry?.purchaseOrderId || "").trim();
          const amount = quantity(entry?.quantity);
          if (orderId && amount > 0) rows.push({ purchaseOrderId: orderId, quantity: amount });
        }
      } else {
        const orderId = String(alloc.purchaseOrderId || "").trim();
        const amount = quantity(alloc.quantity);
        if (orderId && amount > 0) rows.push({ purchaseOrderId: orderId, quantity: amount });
      }
    }
    return rows;
  }
  const directOrderId = String(box.shipping_purchase_order_id || box.shippingPurchaseOrderId || "").trim();
  const directAmount = quantity(box.quantity);
  return directOrderId && directAmount > 0 ? [{ purchaseOrderId: directOrderId, quantity: directAmount }] : [];
}

export function totalShippedByOrder(boxes) {
  const totals = new Map();
  const seen = new Set();
  for (const box of boxes) {
    const id = box.box_id || box.boxId;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    for (const entry of extractBoxOrderAllocations(box)) {
      totals.set(entry.purchaseOrderId, (totals.get(entry.purchaseOrderId) || 0) + entry.quantity);
    }
  }
  return totals;
}

export function totalShippedByProduct(boxes) {
  const totals = new Map();
  const seen = new Set();
  for (const box of boxes) {
    if (!box.box_id || seen.has(box.box_id)) continue;
    seen.add(box.box_id);
    if (normalized(box.raw_status || box.status) !== "출고완료") continue;
    const shippingType = normalized(box.shipping_type || box.shippingType);
    if (shippingType && shippingType !== "정상출고") continue;
    if (String(box.shipping_order_override || box.shippingOrderOverride || "").trim() === "unlinked") continue;
    if (extractBoxOrderAllocations(box).length > 0) continue;
    const amount = quantity(box.quantity);
    if (!amount) continue;
    const products = totals.get(box.management_id) ?? new Map();
    totals.set(box.management_id, products);
    products.set(box.product_id, (products.get(box.product_id) || 0) + amount);
  }
  return totals;
}

export function summarizePurchaseOrderShipping(orders, links, boxes) {
  return summarizePurchaseOrderTotals(orders, links, totalShippedByProduct(boxes), totalShippedByOrder(boxes));
}

function summarizePurchaseOrderTotals(orders, links, byManagement, byOrder = null) {
  const totals = new Map();
  for (const [managementId, products] of byManagement) {
    for (const [productId, amount] of products) {
      const orderId = links.get(keyFor(managementId, productId));
      if (orderId) totals.set(orderId, (totals.get(orderId) || 0) + amount);
    }
  }
  if (byOrder) {
    for (const [orderId, amount] of byOrder) {
      if (orderId && amount > 0) totals.set(orderId, (totals.get(orderId) || 0) + amount);
    }
  }
  return formatPurchaseOrders(orders, totals);
}

export function formatPurchaseOrders(orders, totals, extraByOrderId = null) {
  return orders.map((order) => {
    const shipped = totals.get(order.purchaseOrderId) || 0;
    const total = quantity(order.totalOrderQuantity);
    const manualCompleted = [order.status, order.storedStatus].includes("임의 완료");
    const cancelled = [order.status, order.storedStatus].includes("취소");
    const automaticallyCompleted = !manualCompleted && !cancelled && total > 0 && shipped >= total;
    const baselineStatus = order.status === "발주완료"
      ? (quantity(order.accumulatedInboundQuantity) >= total && total > 0 ? "입고완료" : "진행 중")
      : order.status;
    const extra = extraByOrderId?.get(order.purchaseOrderId);
    return {
      ...order,
      status: cancelled ? "취소" : manualCompleted ? "임의 완료" : automaticallyCompleted ? "발주완료" : baselineStatus,
      automaticallyCompleted,
      accumulatedShippingQuantity: shipped,
      shippingRate: total > 0 ? shipped / total : null,
      remainingShippingQuantity: Math.max(0, total - shipped),
      ...(extra ? extra : {}),
    };
  });
}

export function sortOpenCommonContainerOrders(orders = []) {
  return orders
    .filter((order) => {
      if (!order?.purchaseOrderId) return false;
      const status = String(order.status || "");
      const storedStatus = String(order.storedStatus || "");
      if (["취소", "임의 완료", "발주완료"].includes(status) || ["취소", "임의 완료"].includes(storedStatus)) return false;
      const total = quantity(order.totalOrderQuantity);
      const shipped = quantity(order.accumulatedShippingQuantity);
      const remaining = Number.isFinite(order.remainingShippingQuantity) ? Math.max(0, Number(order.remainingShippingQuantity)) : Math.max(0, total - shipped);
      return total > 0 && remaining > 0;
    })
    .sort((a, b) => {
      const priorityDiff = Number(Boolean(b.priorityShipping)) - Number(Boolean(a.priorityShipping));
      if (priorityDiff !== 0) return priorityDiff;
      const aDue = a.deliveryType === "daily" ? "" : String(a.endDate || "").trim();
      const bDue = b.deliveryType === "daily" ? "" : String(b.endDate || "").trim();
      if (aDue && bDue && aDue !== bDue) return aDue.localeCompare(bDue);
      if (aDue !== bDue) return aDue ? -1 : 1;
      const aStart = String(a.startDate || "").trim();
      const bStart = String(b.startDate || "").trim();
      if (aStart !== bStart) return aStart.localeCompare(bStart);
      return String(a.registeredAt || a.purchaseOrderId).localeCompare(String(b.registeredAt || b.purchaseOrderId));
    });
}

export function allocateQuantityToCommonOrders(amount, openOrders = [], preferredOrderId = "", explicitUnlinked = false, remainingMap = null) {
  if (explicitUnlinked || !Number.isSafeInteger(amount) || amount <= 0 || !openOrders.length) return [];
  const preferredId = String(preferredOrderId || "").trim();
  const ordered = preferredId
    ? [...openOrders.filter((o) => o.purchaseOrderId === preferredId), ...openOrders.filter((o) => o.purchaseOrderId !== preferredId)]
    : [...openOrders];
  const allocations = [];
  let left = amount;
  for (let index = 0; index < ordered.length && left > 0; index += 1) {
    const order = ordered[index];
    const isLast = index === ordered.length - 1;
    const currentRemaining = remainingMap?.has(order.purchaseOrderId)
      ? remainingMap.get(order.purchaseOrderId)
      : Number.isFinite(order.remainingShippingQuantity)
        ? Math.max(0, Number(order.remainingShippingQuantity))
        : Math.max(0, quantity(order.totalOrderQuantity) - quantity(order.accumulatedShippingQuantity));
    if (!isLast && currentRemaining <= 0) continue;
    const take = isLast ? left : Math.min(left, currentRemaining);
    if (take <= 0) continue;
    allocations.push({
      purchaseOrderId: order.purchaseOrderId,
      orderRound: String(order.orderRound || "").trim(),
      quantity: take,
    });
    if (remainingMap) remainingMap.set(order.purchaseOrderId, Math.max(0, currentRemaining - take));
    left -= take;
  }
  return allocations;
}

export async function readPurchaseOrdersWithShipping(databaseRows, loadTotals = null) {
  const rows = await databaseRows("dev_purchase_orders?select=data&order=updated_at.desc,purchase_order_id.desc");
  const orders = rows.map((row) => row.data);
  if (!orders.length) return { purchaseOrders: [] };
  const inbounds = await databaseRows("dev_inbounds?select=management_id,product_id,purchase_order_id:data->>purchaseOrderId&data->>purchaseOrderId=not.is.null&order=record_key.asc");
  const links = buildOrderShippingLinks(orders, inbounds);
  const managementIds = [...new Set([...links].filter(([, id]) => id).map(([key]) => JSON.parse(key)[0]))];
  const readTotals = async (ids) => totalShippedByProduct(await readLinkedBoxes(databaseRows, ids));
  const totals = loadTotals ? await loadTotals(managementIds, readTotals) : await readTotals(managementIds);
  return { purchaseOrders: summarizePurchaseOrderTotals(orders, links, totals) };
}

async function readLinkedBoxes(databaseRows, managementIds) {
  const boxes = [];
  // Fetch only the linked boxes and small scalar fields; databaseRows handles pagination.
  let cursor = 0;
  await Promise.all(Array.from({length:Math.min(3, Math.ceil(managementIds.length / 50))}, async () => {
    while (cursor < managementIds.length) {
      const offset = cursor;
      cursor += 50;
      const ids = managementIds.slice(offset, offset + 50).map((id) => `"${String(id).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`).join(",");
      boxes.push(...await databaseRows(`dev_inventory_boxes?management_id=in.(${encodeURIComponent(ids)})&select=box_id,management_id,product_id,quantity:data->>quantity,status:data->>status,raw_status:data->>rawStatus,shipping_type:data->>shippingType,shipping_allocations:data->shippingAllocations,shipping_purchase_order_id:data->>shippingPurchaseOrderId,shipping_order_override:data->>shippingOrderOverride&order=box_id.asc`));
    }
  }));
  return boxes;
}

// Fetch history only for the requested product. A shared product can have multiple orders.
export async function readOrderMovements(databaseRows, orderId) {
  const [order] = await databaseRows(`dev_purchase_orders?purchase_order_id=eq.${encodeURIComponent(orderId)}&select=product_id`);
  if (!order?.product_id) throw new Error("발주를 찾을 수 없습니다.");
  const filter = `product_id=eq.${encodeURIComponent(order.product_id)}`;
  const [receipts, boxes] = await Promise.all([
    databaseRows(`dev_inbounds?${filter}&select=management_id,product_id,inbound_date,purchase_order_id:data->>purchaseOrderId,quantity:data->>inboundTotalQuantity&order=inbound_date.desc,record_key.asc`),
    databaseRows(`dev_inventory_boxes?${filter}&select=box_id,management_id,product_id,quantity:data->>quantity,status:data->>status,raw_status:data->>rawStatus,shipping_type:data->>shippingType,shipping_date:data->>shippingDate,shipping_allocations:data->shippingAllocations,shipping_purchase_order_id:data->>shippingPurchaseOrderId,shipping_order_override:data->>shippingOrderOverride&order=box_id.asc`)
  ]);
  const linked = receipts.filter(row => row.purchase_order_id);
  const links = buildOrderShippingLinks(linked.map(row => ({
    purchaseOrderId: row.purchase_order_id, productId: row.product_id
  })), linked);
  const inbound = linked.filter(row => row.purchase_order_id === orderId)
    .map(row => ({ date: row.inbound_date, id: row.management_id, quantity: quantity(row.quantity) }));
  const outbound = [];
  const seen = new Set();
  for (const box of boxes) {
    if (!box.box_id || seen.has(box.box_id)) continue;
    seen.add(box.box_id);
    let amount = totalShippedByOrder([box]).get(orderId);
    if (!amount && links.get(keyFor(box.management_id, box.product_id)) === orderId) {
      amount = totalShippedByProduct([box]).get(box.management_id)?.get(box.product_id);
    }
    if (amount) outbound.push({date: box.shipping_date || "", id: box.box_id, quantity: amount});
  }
  outbound.sort((a,b) => b.date.localeCompare(a.date));
  return { inbound, outbound };
}
