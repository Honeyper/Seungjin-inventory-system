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
export function totalShippedByProduct(boxes) {
  const totals = new Map();
  const seen = new Set();
  for (const box of boxes) {
    if (!box.box_id || seen.has(box.box_id)) continue;
    seen.add(box.box_id);
    if (normalized(box.raw_status || box.status) !== "출고완료") continue;
    const shippingType = normalized(box.shipping_type);
    if (shippingType && shippingType !== "정상출고") continue;
    const amount = quantity(box.quantity);
    if (!amount) continue;
    const products = totals.get(box.management_id) ?? new Map();
    totals.set(box.management_id, products);
    products.set(box.product_id, (products.get(box.product_id) || 0) + amount);
  }
  return totals;
}

export function summarizePurchaseOrderShipping(orders, links, boxes) {
  return summarizePurchaseOrderTotals(orders, links, totalShippedByProduct(boxes));
}

function summarizePurchaseOrderTotals(orders, links, byManagement) {
  const totals = new Map();
  for (const [managementId, products] of byManagement) {
    for (const [productId, amount] of products) {
      const orderId = links.get(keyFor(managementId, productId));
      if (orderId) totals.set(orderId, (totals.get(orderId) || 0) + amount);
    }
  }
  return formatPurchaseOrders(orders, totals);
}

export function formatPurchaseOrders(orders, totals) {
  return orders.map((order) => {
    const shipped = totals.get(order.purchaseOrderId) || 0;
    const total = quantity(order.totalOrderQuantity);
    const manualCompleted = [order.status, order.storedStatus].includes("임의 완료");
    const cancelled = [order.status, order.storedStatus].includes("취소");
    const automaticallyCompleted = !manualCompleted && !cancelled && total > 0 && shipped >= total;
    const baselineStatus = order.status === "발주완료"
      ? (quantity(order.accumulatedInboundQuantity) >= total && total > 0 ? "입고완료" : "진행 중")
      : order.status;
    return {
      ...order,
      status: cancelled ? "취소" : manualCompleted ? "임의 완료" : automaticallyCompleted ? "발주완료" : baselineStatus,
      automaticallyCompleted,
      accumulatedShippingQuantity: shipped,
      shippingRate: total > 0 ? shipped / total : null,
      remainingShippingQuantity: Math.max(0, total - shipped),
    };
  });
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
      boxes.push(...await databaseRows(`dev_inventory_boxes?management_id=in.(${encodeURIComponent(ids)})&select=box_id,management_id,product_id,quantity:data->>quantity,status:data->>status,raw_status:data->>rawStatus,shipping_type:data->>shippingType&order=box_id.asc`));
    }
  }));
  return boxes;
}
