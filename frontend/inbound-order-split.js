(function () {
  function create({ dialog, request, onSaved }) {
    const query = selector => dialog.querySelector(selector);
    const product = query("[data-split-product]");
    const status = query("[data-split-status]");
    const editor = query("[data-split-editor]");
    const orderPicker = query("[data-split-order]");
    const assign = query("[data-split-assign]");
    const selectAll = query("[data-split-select-all]");
    const body = query("[data-split-boxes]");
    const totals = query("[data-split-totals]");
    const cancel = query("[data-split-cancel]");
    const save = query("[data-split-save]");
    const format = new Intl.NumberFormat("ko-KR");
    const UNLINKED_ORDER = "__UNLINKED__";
    const UNLINKED_LABEL = "미등록 (발주 미연결)";
    let active;

    function drawAssignments() {
      const { boxes, orderNames, rows, selected, assignments } = active;
      const assignedGroups = new Map();
      const movableCount = boxes.filter(box => !box.locked).length;
      selectAll.checked = movableCount > 0 && selected.size === movableCount;
      selectAll.indeterminate = selected.size > 0 && !selectAll.checked;
      selectAll.disabled = !movableCount || active.saving;
      orderPicker.disabled = active.saving;
      assign.disabled = !selected.size || !orderPicker.value || active.saving;

      for (const box of boxes) {
        const assigned = assignments.get(box.id);
        const { checkbox, orderCell } = rows.get(box.id);
        checkbox.checked = selected.has(box.id);
        checkbox.disabled = box.locked || active.saving;
        orderCell.textContent = orderNames.get(assigned) || "미배정";
        const group = assignedGroups.get(assigned) || { purchaseOrderId: assigned, boxIds: [], quantity: 0 };
        group.boxIds.push(box.id);
        group.quantity += box.quantity;
        assignedGroups.set(assigned, group);
      }
      const orderGroups = [...assignedGroups.values()].sort((a, b) =>
        Number(b.purchaseOrderId === active.currentOrderKey) - Number(a.purchaseOrderId === active.currentOrderKey));
      active.groups = orderGroups.map(({ purchaseOrderId, boxIds }) => ({
        purchaseOrderId: purchaseOrderId === UNLINKED_ORDER ? "" : purchaseOrderId,
        boxIds
      }));
      totals.replaceChildren(...orderGroups.map(group => {
        const item = document.createElement("li");
        item.textContent = `${orderNames.get(group.purchaseOrderId) || "미배정"} · ${format.format(group.boxIds.length)} box · ${format.format(group.quantity)} EA`;
        return item;
      }));
      save.disabled = assignedGroups.has("") || orderGroups.length < 2 || active.saving;
    }

    async function open(inbound) {
      const { managementId, productId, productName } = inbound;
      product.textContent = [productName, managementId].filter(Boolean).join(" · ");
      status.textContent = "이 입고의 박스와 발주를 불러오는 중입니다.";
      status.hidden = false;
      editor.hidden = true;
      save.disabled = true;
      const current = { managementId, productId, requestId: crypto.randomUUID(), saving: false };
      active = current;
      dialog.showModal();
      try {
        const { revision, boxes, orders, currentOrderId } = await request("getInboundOrderSplit", { managementId, productId });
        if (active !== current || !dialog.open) return;
        if (orders.length < 1) {
          status.textContent = "이 제품에 연결할 수 있는 발주가 한 건 이상 있어야 합니다.";
          return;
        }
        const orderNames = new Map([
          [UNLINKED_ORDER, UNLINKED_LABEL],
          ...orders.map(order => [order.id, [order.name, order.variant].filter(Boolean).join(" · ")])
        ]);
        const currentOrderKey = currentOrderId
          ? (orderNames.has(currentOrderId) ? currentOrderId : "")
          : UNLINKED_ORDER;
        const initial = currentOrderKey;
        const rows = new Map();
        body.replaceChildren(...boxes.map(box => {
          const row = document.createElement("tr");
          const checkbox = document.createElement("input");
          checkbox.type = "checkbox";
          checkbox.setAttribute("aria-label", `${box.number}번 박스 선택`);
          row.insertCell().append(checkbox);
          row.insertCell().textContent = `${box.number}번`;
          row.insertCell().textContent = `${format.format(box.quantity)} EA`;
          row.insertCell().textContent = [box.status, box.storage].filter(Boolean).join(" · ");
          const orderCell = row.insertCell();
          rows.set(box.id, { checkbox, orderCell });
          checkbox.addEventListener("change", () => {
            if (checkbox.checked) current.selected.add(box.id);
            else current.selected.delete(box.id);
            drawAssignments();
          });
          return row;
        }));
        orderPicker.replaceChildren(
          new Option("발주 선택", ""),
          new Option(UNLINKED_LABEL, UNLINKED_ORDER),
          ...orders.map(order =>
            new Option([orderNames.get(order.id), order.dueDate, `${format.format(order.quantity)} EA`].filter(Boolean).join(" · "), order.id))
        );
        Object.assign(current, {
          revision, boxes, rows, orderNames, currentOrderId, currentOrderKey, selected: new Set(),
          assignments: new Map(boxes.map(box => [box.id, initial]))
        });
        const hasLockedBoxes = boxes.some(box => box.locked);
        status.hidden = !hasLockedBoxes;
        status.textContent = hasLockedBoxes ? "출고대기·보류 박스는 기존 발주에 유지됩니다." : "";
        editor.hidden = false;
        drawAssignments();
      } catch (error) {
        if (active === current && dialog.open) status.textContent = error.message || "발주와 박스를 불러오지 못했습니다.";
      }
    }

    selectAll.addEventListener("change", () => {
      active.selected = new Set(selectAll.checked ? active.boxes.filter(box => !box.locked).map(box => box.id) : []);
      drawAssignments();
    });
    orderPicker.addEventListener("change", drawAssignments);
    assign.addEventListener("click", () => {
      for (const id of active.selected) active.assignments.set(id, orderPicker.value);
      active.selected.clear();
      drawAssignments();
    });
    cancel.addEventListener("click", () => dialog.close());
    dialog.addEventListener("cancel", event => { if (active?.saving) event.preventDefault(); });
    dialog.addEventListener("close", () => { if (!dialog.open) active = null; });
    query("form").addEventListener("submit", async event => {
      event.preventDefault();
      if (save.disabled || !active) return;
      const current = active;
      const { managementId, productId, revision, requestId, groups } = current;
      current.saving = true;
      cancel.disabled = true;
      drawAssignments();
      status.hidden = false;
      status.textContent = "발주별 입고를 저장하는 중입니다.";
      try {
        const result = await request("splitInboundOrders", { managementId, productId, expectedRevision: revision, requestId, groups });
        if (!result?.savedInbounds?.length) throw new Error("서버의 저장 결과를 확인할 수 없습니다.");
        dialog.close();
        onSaved(result, { managementId, productId });
      } catch (error) {
        status.textContent = error.message || "발주 나누기를 저장하지 못했습니다.";
      } finally {
        current.saving = false;
        cancel.disabled = false;
        if (dialog.open && current === active) drawAssignments();
      }
    });

    return { open };
  }
  window.SeungjinInboundOrderSplit = { create };
})();
