(function () {
  function create({ dialog, request, onSaved }) {
    const query = (selector) => dialog.querySelector(selector);
    const productEl = query("[data-shipped-link-product]");
    const statusEl = query("[data-shipped-link-status]");
    const editorEl = query("[data-shipped-link-editor]");
    const orderPicker = query("[data-shipped-link-order]");
    const assignBtn = query("[data-shipped-link-assign]");
    const selectAll = query("[data-shipped-link-select-all]");
    const bodyEl = query("[data-shipped-link-boxes]");
    const totalsEl = query("[data-shipped-link-totals]");
    const cancelBtn = query("[data-shipped-link-cancel]");
    const saveBtn = query("[data-shipped-link-save]");
    const format = new Intl.NumberFormat("ko-KR");
    const UNLINKED_KEY = "__UNLINKED__";
    const UNLINKED_LABEL = "발주 미연결";
    const KEEP_SPLIT_KEY = "__KEEP_SPLIT__";
    let active = null;

    function formatOrderOption(order) {
      const due = order.deliveryType === "daily"
        ? `일 ${format.format(order.dailyMinimumQuantity || 0)}개`
        : (order.dueDate ? `납기 ${order.dueDate}` : "납기 미정");
      const name = [order.name, order.variant].filter(Boolean).join(" · ");
      const statusSuffix = order.status ? ` (${order.status})` : "";
      return `${order.priorityShipping ? "★ " : ""}${name} · ${due} · ${format.format(order.quantity || 0)} EA${statusSuffix}`;
    }

    function draw() {
      if (!active) return;
      const { items, orderNames, rows, selected, assignments, initialAssignments } = active;
      const selectableCount = items.length;
      selectAll.checked = selectableCount > 0 && selected.size === selectableCount;
      selectAll.indeterminate = selected.size > 0 && !selectAll.checked;
      selectAll.disabled = !selectableCount || active.saving;
      orderPicker.disabled = active.saving;
      assignBtn.disabled = !selected.size || !orderPicker.value || active.saving;

      const summaryGroups = new Map();
      const changedLinks = [];

      for (const item of items) {
        const currentKey = assignments.get(item.itemKey);
        const initialKey = initialAssignments.get(item.itemKey);
        const changed = currentKey !== initialKey;
        const rowRefs = rows.get(item.itemKey);
        rowRefs.checkbox.checked = selected.has(item.itemKey);
        rowRefs.checkbox.disabled = active.saving;
        rowRefs.row.classList.toggle("is-changed", changed);

        const label = currentKey === KEEP_SPLIT_KEY
          ? item.currentOrderLabel
          : (orderNames.get(currentKey) || UNLINKED_LABEL);
        rowRefs.orderCell.replaceChildren();
        const pill = document.createElement("span");
        pill.className = `shipped-link-pill${currentKey === UNLINKED_KEY ? " is-unlinked" : ""}${changed ? " is-changed" : ""}`;
        pill.textContent = label;
        rowRefs.orderCell.append(pill);
        if (changed) {
          const mark = document.createElement("em");
          mark.className = "shipped-link-changed-tag";
          mark.textContent = "변경";
          rowRefs.orderCell.append(mark);
        } else if (item.followsInboundOrder && currentKey !== UNLINKED_KEY) {
          const hint = document.createElement("em");
          hint.className = "shipped-link-follow-tag";
          hint.textContent = "입고 발주";
          rowRefs.orderCell.append(hint);
        }

        const summaryKey = currentKey === KEEP_SPLIT_KEY ? `${KEEP_SPLIT_KEY}:${item.currentOrderLabel}` : currentKey;
        const group = summaryGroups.get(summaryKey) || { label, count: 0, quantity: 0 };
        group.count += 1;
        group.quantity += Number(item.quantity || 0);
        summaryGroups.set(summaryKey, group);

        if (changed && currentKey !== KEEP_SPLIT_KEY) {
          changedLinks.push({
            boxId: item.boxId,
            allocationIndex: item.allocationIndex,
            purchaseOrderId: currentKey === UNLINKED_KEY ? "" : currentKey
          });
        }
      }

      active.changedLinks = changedLinks;
      totalsEl.replaceChildren(...[...summaryGroups.values()].map((group) => {
        const li = document.createElement("li");
        li.textContent = `${group.label} · ${format.format(group.count)}건 · ${format.format(group.quantity)} EA`;
        return li;
      }));
      saveBtn.disabled = !changedLinks.length || active.saving;
    }

    async function open({ managementId, productId, productName = "", suggestedOrderId, introMessage = "" }) {
      productEl.textContent = [productName, managementId].filter(Boolean).join(" · ");
      statusEl.textContent = "기 출고된 박스와 발주 목록을 불러오는 중입니다.";
      statusEl.hidden = false;
      editorEl.hidden = true;
      saveBtn.disabled = true;
      const current = { managementId, productId, saving: false };
      active = current;
      dialog.showModal();
      try {
        const data = await request("getShippedBoxOrderLinks", { managementId, productId });
        if (active !== current || !dialog.open) return;
        const { revision, orders = [], items = [], isCommonContainer = false, inboundPurchaseOrderId = "", inboundPurchaseOrderRound = "" } = data || {};
        if (data?.productName) {
          productEl.textContent = [data.productName, managementId].filter(Boolean).join(" · ");
        }
        if (!items.length) {
          statusEl.textContent = "정상 출고완료된 박스가 없습니다.";
          return;
        }
        const orderNames = new Map([
          [UNLINKED_KEY, UNLINKED_LABEL],
          ...orders.map((order) => [order.id, [order.name, order.variant].filter(Boolean).join(" · ")])
        ]);
        const initialAssignments = new Map();
        const assignments = new Map();
        const selected = new Set();
        const rows = new Map();

        const hasSuggested = suggestedOrderId !== undefined;
        const normalizedSuggestedKey = hasSuggested
          ? (suggestedOrderId && orderNames.has(suggestedOrderId) ? suggestedOrderId : UNLINKED_KEY)
          : "";

        bodyEl.replaceChildren(...items.map((item) => {
          const initialKey = item.hasSplitOrders
            ? KEEP_SPLIT_KEY
            : (item.currentOrderId && orderNames.has(item.currentOrderId)
              ? item.currentOrderId
              : (item.currentOrderId ? item.currentOrderId : UNLINKED_KEY));
          if (item.currentOrderId && !orderNames.has(item.currentOrderId)) {
            orderNames.set(item.currentOrderId, item.currentOrderLabel || item.currentOrderId);
          }
          initialAssignments.set(item.itemKey, initialKey);
          assignments.set(item.itemKey, initialKey);
          if (hasSuggested && initialKey !== normalizedSuggestedKey) {
            selected.add(item.itemKey);
          }

          const row = document.createElement("tr");
          const checkbox = document.createElement("input");
          checkbox.type = "checkbox";
          const boxLabel = item.sourceBoxNumber
            ? `${item.boxNumber}번 (원본 ${item.sourceBoxNumber}번)`
            : `${item.boxNumber}번`;
          checkbox.setAttribute("aria-label", `${boxLabel} 선택`);
          row.insertCell().append(checkbox);
          row.insertCell().textContent = boxLabel;
          row.insertCell().textContent = item.shippingDate || "-";
          row.insertCell().textContent = `${format.format(item.quantity || 0)} EA`;
          const variantCell = row.insertCell();
          variantCell.textContent = isCommonContainer ? (item.productName || "미지정") : "-";
          const orderCell = row.insertCell();
          rows.set(item.itemKey, { row, checkbox, orderCell });
          checkbox.addEventListener("change", () => {
            if (checkbox.checked) current.selected.add(item.itemKey);
            else current.selected.delete(item.itemKey);
            draw();
          });
          return row;
        }));

        orderPicker.replaceChildren(
          new Option("연결할 발주 선택", ""),
          new Option(UNLINKED_LABEL, UNLINKED_KEY),
          ...orders.map((order) => new Option(formatOrderOption(order), order.id))
        );
        if (normalizedSuggestedKey) {
          orderPicker.value = normalizedSuggestedKey;
        } else if (inboundPurchaseOrderId && orderNames.has(inboundPurchaseOrderId)) {
          orderPicker.value = inboundPurchaseOrderId;
        }

        Object.assign(current, {
          revision,
          orders,
          items,
          isCommonContainer,
          inboundPurchaseOrderId,
          inboundPurchaseOrderRound,
          orderNames,
          rows,
          selected,
          initialAssignments,
          assignments,
          changedLinks: []
        });

        const baseHint = introMessage || (inboundPurchaseOrderId
          ? `현재 입고 발주: ${inboundPurchaseOrderRound || inboundPurchaseOrderId} · 기 출고된 박스의 연결 발주를 개별 또는 일괄 변경할 수 있습니다.`
          : "기 출고된 박스를 선택해 연결할 발주를 지정하세요.");
        statusEl.textContent = !orders.length
          ? "이 제품에 연결할 수 있는 진행 중·완료 발주가 없습니다. 발주 미연결로만 해제할 수 있습니다."
          : baseHint;
        statusEl.hidden = false;
        editorEl.hidden = false;
        draw();
      } catch (error) {
        if (active === current && dialog.open) {
          statusEl.textContent = error.message || "기 출고 박스 목록을 불러오지 못했습니다.";
        }
      }
    }

    selectAll.addEventListener("change", () => {
      if (!active) return;
      active.selected = new Set(selectAll.checked ? active.items.map((item) => item.itemKey) : []);
      draw();
    });
    orderPicker.addEventListener("change", draw);
    assignBtn.addEventListener("click", () => {
      if (!active || !orderPicker.value) return;
      for (const key of active.selected) {
        active.assignments.set(key, orderPicker.value);
      }
      active.selected.clear();
      draw();
    });
    cancelBtn.addEventListener("click", () => dialog.close());
    dialog.addEventListener("cancel", (event) => {
      if (active?.saving) event.preventDefault();
    });
    dialog.addEventListener("close", () => {
      if (!dialog.open) active = null;
    });
    query("form").addEventListener("submit", async (event) => {
      event.preventDefault();
      if (saveBtn.disabled || !active || !active.changedLinks?.length) return;
      const current = active;
      const { managementId, productId, revision, changedLinks } = current;
      current.saving = true;
      cancelBtn.disabled = true;
      draw();
      statusEl.hidden = false;
      statusEl.textContent = "기 출고 박스 발주 연결을 저장하는 중입니다.";
      try {
        const result = await request("linkShippedBoxesToOrder", {
          managementId,
          productId,
          expectedRevision: revision,
          links: changedLinks
        });
        dialog.close();
        onSaved(result, { managementId, productId });
      } catch (error) {
        statusEl.textContent = error.message || "기 출고 박스 발주 연결을 저장하지 못했습니다.";
      } finally {
        current.saving = false;
        cancelBtn.disabled = false;
        if (dialog.open && current === active) draw();
      }
    });

    return { open };
  }

  window.SeungjinShippedBoxOrderLink = { create };
})();
