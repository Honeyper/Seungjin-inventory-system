/* Shared by PC and mobile. Product names are shipment snapshots, never stock IDs. */
(function (root) {
  "use strict";
  const UNREGISTERED_SHIPPING_PRODUCT = "미등록";
  const text = value => String(value ?? "").trim();
  const escape = value => text(value).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  const format = value => Number(value || 0).toLocaleString("ko-KR");
  let queue = Promise.resolve();
  let cancelRevision = 0;

  function info(product = {}) {
    const flag = product.isCommonContainer ?? product.commonContainerProduct ?? product["공용용기 제품"];
    let names = product.shippingProductNames ?? product["출고시 제품명 목록"] ?? [];
    if (typeof names === "string") {
      try { names = JSON.parse(names); } catch { names = names.split(/\n|\|/); }
    }
    return {
      enabled: flag === true || ["true", "유", "예", "1"].includes(text(flag).toLowerCase()),
      names: Array.isArray(names) ? [...new Set(names.map(text).filter(Boolean))] : []
    };
  }

  function matchingOrders(openOrders = [], productName = "") {
    const name = text(productName);
    if (!name || name === UNREGISTERED_SHIPPING_PRODUCT || !Array.isArray(openOrders)) return [];
    return openOrders.filter(order => text(order?.shippingProductName) === name && text(order?.purchaseOrderId));
  }

  function orderOptionLabel(order) {
    const round = text(order?.orderRound) || text(order?.purchaseOrderId);
    const due = order?.deliveryType === "daily"
      ? `일 ${format(order.dailyMinimumQuantity)}`
      : text(order?.endDate) ? `납기 ${text(order.endDate).slice(5).replace("-", "/")}` : "납기 미정";
    const remaining = Number.isFinite(order?.remainingShippingQuantity)
      ? Math.max(0, Number(order.remainingShippingQuantity))
      : Math.max(0, Number(order?.totalOrderQuantity || 0) - Number(order?.accumulatedShippingQuantity || 0));
    return `${order?.priorityShipping ? "★ " : ""}${round} · ${due} (잔여 ${format(remaining)})`;
  }

  function allocationError(box, products, names) {
    const seen = new Set();
    let total = 0;
    for (const item of products) {
      if (!names.includes(item.productName)) return `${box.number}번 박스의 출고 제품을 선택해주세요.`;
      if (seen.has(item.productName)) return `${box.number}번 박스에 같은 제품이 중복되었습니다.`;
      if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0) return `${box.number}번 박스의 수량을 확인해주세요.`;
      seen.add(item.productName);
      total += item.quantity;
    }
    return total > 0 && total <= box.quantity ? "" : `${box.number}번 박스: 출고 수량은 잔량 ${format(box.quantity)} ea 이하여야 합니다.`;
  }

  function choose(product, names, boxes, payload, openOrders = []) {
    return new Promise((resolve, reject) => {
      const previousFocus = document.activeElement;
      const dialog = document.createElement("dialog");
      dialog.className = "common-shipping-dialog";
      dialog.setAttribute("aria-labelledby", "commonShippingTitle");
      const drafts = boxes.map(box => ({
        boxId: box.boxId, number: box.number, expectedQuantity: box.quantity, expectedShippingUpdatedAt: text(box.shippingUpdatedAt),
        products: box.shippingAllocations?.length
          ? box.shippingAllocations.map(item => {
            const matched = matchingOrders(openOrders, item.productName);
            const autoOrderId = matched[0]?.purchaseOrderId || "";
            return {
              productName: item.productName,
              quantity: item.quantity,
              purchaseOrderId: text(item.purchaseOrderId) || autoOrderId,
              manualOrderSelected: false
            };
          })
          : [{ productName: "", quantity: box.requestedQuantity ?? box.quantity, purchaseOrderId: "", manualOrderSelected: false }]
      }));
      let bulkOrderId = "";
      let bulkManualOrder = false;
      const options = selected => '<option value="">제품 선택</option>' + names.map(name => `<option value="${escape(name)}" ${name === selected ? "selected" : ""}>${escape(name)}</option>`).join("");
      const orderSelectHtml = (productName, selectedId, attrName, ariaLabel) => {
        const matched = matchingOrders(openOrders, productName);
        if (!matched.length) return "";
        const resolvedId = selectedId === "__UNLINKED__" ? "" : (matched.some(o => o.purchaseOrderId === selectedId) ? selectedId : matched[0].purchaseOrderId);
        return `<label class="common-shipping-order-row"><span>적용 발주</span><select ${attrName} aria-label="${escape(ariaLabel)}">${matched.map(order => `<option value="${escape(order.purchaseOrderId)}" ${order.purchaseOrderId === resolvedId ? "selected" : ""}>${escape(orderOptionLabel(order))}</option>`).join("")}<option value="" ${resolvedId === "" ? "selected" : ""}>발주 미연결</option></select></label>`;
      };
      dialog.innerHTML = `
        <form class="common-shipping-form">
          <header><div><span>공용용기 출고</span><h2 id="commonShippingTitle">출고 제품·수량 지정</h2></div><button type="button" data-cancel aria-label="출고 제품 지정 닫기">×</button></header>
          <div class="common-shipping-body">
            <div class="common-shipping-source"><strong>${escape(product.productName || payload.productName)}</strong><span>${escape(payload.managementId)} · ${boxes.length} box · ${format(boxes.reduce((sum, box) => sum + box.quantity, 0))} ea</span></div>
            <div class="common-shipping-bulk">
              <div class="common-shipping-bulk-row">
                <label><span>전체 박스 제품</span><select data-bulk aria-label="전체 박스 출고 제품">${options("")}</select></label>
                <button type="button" data-apply>전체 적용</button>
              </div>
              <div data-bulk-order-wrap hidden></div>
            </div>
            <p class="common-shipping-help">출고 제품과 수량을 지정하세요. 남은 수량은 기존 QR에 유지됩니다.</p>
            <div data-boxes></div>
          </div>
          <footer><p role="status" aria-live="polite" data-summary></p><p role="alert" data-error></p><div><button type="button" data-cancel>취소</button><button type="submit" class="common-shipping-submit">지정 완료 · 출고</button></div></footer>
        </form>`;
      const boxList = dialog.querySelector("[data-boxes]");
      const bulkSelect = dialog.querySelector("[data-bulk]");
      const bulkOrderWrap = dialog.querySelector("[data-bulk-order-wrap]");
      function renderBulkOrder() {
        const selectedName = bulkSelect.value;
        const matched = matchingOrders(openOrders, selectedName);
        if (!matched.length) {
          bulkOrderWrap.hidden = true;
          bulkOrderWrap.innerHTML = "";
          bulkOrderId = "";
          bulkManualOrder = false;
          return;
        }
        if (!bulkManualOrder || (bulkOrderId && !matched.some(o => o.purchaseOrderId === bulkOrderId))) {
          bulkOrderId = matched[0].purchaseOrderId;
          bulkManualOrder = false;
        }
        bulkOrderWrap.hidden = false;
        bulkOrderWrap.innerHTML = orderSelectHtml(selectedName, bulkManualOrder && !bulkOrderId ? "__UNLINKED__" : bulkOrderId, "data-bulk-order", "전체 박스 적용 발주");
      }
      function render() {
        boxList.innerHTML = drafts.map((draft, index) => `<section class="common-shipping-box" data-box="${index}">
          <div class="common-shipping-box-heading"><strong>${draft.number}번 박스</strong><span>잔량 ${format(boxes[index].quantity)} ea</span></div>
          <div>${draft.products.map((item, line) => `<div class="common-shipping-line-group" data-line="${line}"><div class="common-shipping-line">
            <label><span>출고 제품</span><select data-name aria-label="${draft.number}번 박스 출고 제품 ${line + 1}">${options(item.productName)}</select></label>
            <label><span>수량</span><input data-quantity type="number" min="1" step="1" inputmode="numeric" value="${escape(item.quantity)}" aria-label="${draft.number}번 박스 ${line + 1} 제품 수량"></label>
            <button type="button" data-remove ${draft.products.length === 1 ? "disabled" : ""} aria-label="${draft.number}번 박스 제품 ${line + 1} 삭제">×</button>
          </div>${orderSelectHtml(item.productName, item.manualOrderSelected && !item.purchaseOrderId ? "__UNLINKED__" : item.purchaseOrderId, "data-order", `${draft.number}번 박스 ${line + 1} 적용 발주`)}</div>`).join("")}</div><button type="button" class="common-shipping-add" data-add ${draft.products.length >= names.length ? "disabled" : ""}>+ 다른 제품 나누기</button>
          <p class="common-shipping-balance" data-balance></p>
        </section>`).join("");
        updateSummary();
      }
      function updateSummary() {
        const error = drafts.map((draft, index) => allocationError(boxes[index], draft.products, names)).find(Boolean);
        const count = drafts.filter((draft, index) => !allocationError(boxes[index], draft.products, names)).length;
        let shipped = 0;
        drafts.forEach((draft, index) => {
          const total = draft.products.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
          shipped += total;
          boxList.querySelector(`[data-box="${index}"] [data-balance]`).textContent = `출고 ${format(total)} ea · 잔량 ${format(boxes[index].quantity - total)} ea`;
        });
        const remaining = boxes.reduce((sum, box) => sum + box.quantity, 0) - shipped;
        dialog.querySelector("[data-summary]").textContent = `${count}/${boxes.length}박스 · 출고 ${format(shipped)} ea · 잔량 ${format(remaining)} ea`;
        dialog.querySelector("[data-error]").textContent = error || "";
        dialog.querySelector('[type="submit"]').disabled = Boolean(error);
      }
      function serializeDrafts() {
        return drafts.map(draft => ({
          boxId: draft.boxId,
          number: draft.number,
          expectedQuantity: draft.expectedQuantity,
          expectedShippingUpdatedAt: draft.expectedShippingUpdatedAt,
          products: draft.products.map(item => {
            const matched = matchingOrders(openOrders, item.productName);
            const entry = { productName: item.productName, quantity: item.quantity };
            if (matched.length) {
              if (item.manualOrderSelected && !item.purchaseOrderId) {
                entry.purchaseOrderId = "";
                entry.manualOrderSelected = true;
              } else {
                const resolvedId = matched.some(o => o.purchaseOrderId === item.purchaseOrderId)
                  ? item.purchaseOrderId
                  : matched[0].purchaseOrderId;
                entry.purchaseOrderId = resolvedId;
                if (item.manualOrderSelected) entry.manualOrderSelected = true;
              }
            }
            return entry;
          })
        }));
      }
      function finish(value) {
        dialog.close();
        dialog.remove();
        if (previousFocus?.isConnected) previousFocus.focus();
        if (value) resolve(value);
        else { cancelRevision += 1; reject(new Error("공용용기 출고를 취소했습니다.")); }
      }
      dialog.addEventListener("cancel", event => { event.preventDefault(); event.stopPropagation(); finish(null); });
      dialog.addEventListener("keydown", event => {
        // The parent confirmation modal must remain open when this dialog is cancelled.
        if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); finish(null); }
      });
      bulkSelect.addEventListener("change", () => {
        bulkManualOrder = false;
        bulkOrderId = "";
        renderBulkOrder();
      });
      bulkOrderWrap.addEventListener("change", event => {
        if (!event.target.matches("[data-bulk-order]")) return;
        bulkOrderId = event.target.value;
        bulkManualOrder = true;
      });
      dialog.addEventListener("click", event => {
        if (event.target.closest("[data-cancel]")) return finish(null);
        if (event.target.closest("[data-apply]")) {
          const selected = bulkSelect.value;
          if (!selected) return;
          const matched = matchingOrders(openOrders, selected);
          const appliedOrderId = bulkManualOrder ? bulkOrderId : (matched[0]?.purchaseOrderId || "");
          drafts.forEach((draft, index) => {
            draft.products = [{
              productName: selected,
              quantity: boxes[index].requestedQuantity ?? boxes[index].quantity,
              purchaseOrderId: appliedOrderId,
              manualOrderSelected: bulkManualOrder
            }];
          });
          render();
          return;
        }
        const section = event.target.closest("[data-box]");
        if (!section) return;
        const draft = drafts[Number(section.dataset.box)];
        if (event.target.closest("[data-add]")) {
          draft.products.push({ productName: "", quantity: "", purchaseOrderId: "", manualOrderSelected: false });
          render();
        } else if (event.target.closest("[data-remove]") && draft.products.length > 1) {
          draft.products.splice(Number(event.target.closest("[data-line]").dataset.line), 1);
          render();
        }
      });
      dialog.addEventListener("input", event => {
        const section = event.target.closest("[data-box]");
        const line = event.target.closest("[data-line]");
        if (!section || !line) return;
        const item = drafts[Number(section.dataset.box)].products[Number(line.dataset.line)];
        if (event.target.matches("[data-name]")) {
          item.productName = event.target.value;
          const matched = matchingOrders(openOrders, item.productName);
          item.purchaseOrderId = matched[0]?.purchaseOrderId || "";
          item.manualOrderSelected = false;
          render();
          return;
        }
        if (event.target.matches("[data-order]")) {
          item.purchaseOrderId = event.target.value;
          item.manualOrderSelected = true;
          updateSummary();
          return;
        }
        if (event.target.matches("[data-quantity]")) item.quantity = Number(event.target.value);
        updateSummary();
      });
      dialog.addEventListener("change", event => {
        const section = event.target.closest("[data-box]");
        const line = event.target.closest("[data-line]");
        if (!section || !line) return;
        if (!event.target.matches("[data-order]")) return;
        const item = drafts[Number(section.dataset.box)].products[Number(line.dataset.line)];
        item.purchaseOrderId = event.target.value;
        item.manualOrderSelected = true;
        updateSummary();
      });
      dialog.querySelector("form").addEventListener("submit", event => {
        event.preventDefault();
        if (drafts.some((draft, index) => allocationError(boxes[index], draft.products, names))) return;
        finish(serializeDrafts());
      });
      document.body.append(dialog);
      render();
      dialog.showModal();
      bulkSelect.focus();
    });
  }

  async function prepare(action, payload, request, shippingSource) {
    if (action !== "updateShippingStatus" || payload.status !== "출고완료"
      || (payload.shippingType || payload["출고유형"] || "정상출고") !== "정상출고"
      || payload.shippingAllocations !== undefined) return payload;
    const revision = cancelRevision;
    const result = shippingSource ?? await request("getCommonContainerShipping", { managementId: payload.managementId, productId: payload.productId });
    const product = result.product;
    if (!product) throw new Error("출고할 제품 정보를 다시 불러와주세요.");
    const { enabled, names: registeredNames } = info(product);
    if (!enabled) return payload;
    const openOrders = Array.isArray(result.openOrders) ? result.openOrders : [];
    const names = [...new Set([UNREGISTERED_SHIPPING_PRODUCT, ...registeredNames])];
    const next = queue.catch(() => {}).then(async () => {
      if (revision !== cancelRevision) throw new Error("공용용기 출고를 취소했습니다.");
      const ids = new Set((payload.selectedBoxIds || []).map(text));
      const numbers = new Set((payload.selectedBoxes || []).map(Number));
      const boxes = (result.boxes || []).filter(box => ids.has(text(box.boxId)) || numbers.has(Number(box.number)))
        .map(box => ({ ...box, quantity: Number(box.quantity), number: Number(box.number) }));
      if (!boxes.length || boxes.some(box => box.sourceBoxId || box.quantity <= 0 || /출고완료|폐기|보류/.test(box.rawStatus || box.status))) throw new Error("출고 대상 박스의 상태가 변경되었습니다. 목록을 새로고침해주세요.");
      const quantityMap = payload.boxQuantities || payload.selectedBoxQuantities || {};
      boxes.forEach(box => {
        const requested = quantityMap[box.number] === undefined ? box.quantity : Number(quantityMap[box.number]);
        if (!Number.isSafeInteger(requested) || requested <= 0 || requested > box.quantity) throw new Error(`${box.number}번 박스의 출고 수량은 현재 잔량 ${format(box.quantity)} ea 이하여야 합니다.`);
        box.requestedQuantity = requested;
      });
      const shippingAllocations = await choose(product, names, boxes, payload, openOrders);
      return { ...payload, commonContainerPartialShipment: true,
        commonContainerShipmentId: root.crypto?.randomUUID?.() || `shipment-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        shippingAllocations,
        boxQuantities: Object.fromEntries(shippingAllocations.map(entry => [entry.number, entry.products.reduce((sum, item) => sum + item.quantity, 0)]))
      };
    });
    queue = next;
    return next;
  }

  function summary(boxes = []) {
    const totals = new Map();
    boxes.forEach(box => (box.shippingAllocations || []).forEach(item => {
      totals.set(item.productName, (totals.get(item.productName) || 0) + Number(item.quantity || 0));
    }));
    return [...totals].map(([name, quantity]) => `${name} · ${format(quantity)} ea`).join(" / ");
  }
  root.SeungjinCommonShipping = { prepare, summary, info, allocationError, matchingOrders, orderOptionLabel };
})(typeof window !== "undefined" ? window : globalThis);
