function createPurchaseOrderDetail(root) {
  const find = selector => root.querySelector(selector);
  const identity = find("#poIdentity");
  const body = find("#poDetailBody");
  const tabs = find("#poDetailTabs");
  const warning = find("#poWarning");
  const action = find("#poCloseOrder");
  const cancel = find("#poCancel");
  const menu = find("[data-purchase-order-action]");
  const names = ["현황","입고 내역","출고 내역","생산 현황","변경 이력"];
  tabs.innerHTML = names.map(name => `<button type="button">${name}</button>`).join("");
  let order, previousFocus, movements;
  let pending = false;
  let confirming = false;
  let revision = 0;
  let reason = "";

  function hide() {
    if (pending || root.hidden) return;
    revision++;
    closePurchaseOrderActionMenu();
    root.hidden = true;
    document.body.classList.remove("modal-open");
    previousFocus?.focus({preventScroll:true});
  }

  function open(item, confirm = false) {
    if (root.hidden) previousFocus = document.activeElement;
    order = item;
    movements = null;
    reason = "";
    menu.dataset.purchaseOrderId = order.purchaseOrderId;
    identity.innerHTML = `${orderPhoto(order.productId)}
      <div><strong>${escapeHtml(order.shippingProductName || order.productName)}</strong> ${orderBadge(order)}
      <small>${[order.clientName,order.productId,order.orderRound,order.purchaseOrderId].filter(Boolean).map(escapeHtml).join(" · ")}</small></div>
      <span>${orderDeadline(order,orderToday())}</span>`;
    root.hidden = false;
    document.body.classList.add("modal-open");
    render("현황",confirm);
    if (!confirm) find(".modal-close").focus({preventScroll:true});
  }

  function summary(reopen) {
    const q = orderQuantities(order);
    const metric = (name, value, color) => {
      const rate = color && q.total && value !== null ? ` <em style="color:${color}">(${Math.round(value/q.total*1000)/10}%)</em>` : "";
      return `<span>${name}<b>${value === null ? "—" : formatNumber(value)+"개"}${rate}</b></span>`;
    };
    const prompt = reopen ? "수동 마감을 취소하시겠습니까?" : q.unshipped === null ? "미출고 수량을 확인할 수 없습니다." : `미출고 ${formatNumber(q.unshipped)}개가 남아 있습니다.`;
    const details = [
      "발주일 "+(order.startDate || "미정"),
      order.deliveryType === "daily" ? `일 최소 ${formatNumber(order.dailyMinimumQuantity)}개` : "납기일 "+(order.endDate || "미정"),
      order.shippingProductName && "공용 용기 "+order.productName
    ];
    return `<div class="po-metrics">${metric("총 발주",q.total)}${metric(q.shared ? "직접 입고" : "실제 입고",q.received,q.shared ? "" : "#204fe4")}${metric("누적 출고",q.shipped,"#00776c")}</div>
      <div class="po-metrics${q.shared ? "" : " balances"}">${orderBalances(q)}</div>
      ${q.shared ? '<p><i class="ti ti-alert-circle" aria-hidden="true"></i>공용 가용 수량은 제품 전체 재고입니다. 다른 발주와 공유하며 실제 입고량에 합산하지 않습니다.</p>'  : ""}
      ${confirming ? `<div class="po-confirm"><strong><i class="ti ti-alert-triangle" aria-hidden="true"></i>${prompt}</strong>
        <p>기존 입출고 실적은 유지됩니다.${reopen && q.unshipped===0 ? " 전량 출고된 발주는 자동 마감됩니다." : ""}</p>
        ${reopen ? "" : `<label>마감 사유 <b>*</b><input id="poReason" required maxlength="300" placeholder="마감 사유를 입력하세요" value="${escapeAttribute(reason)}"></label>`}</div>` :
        `<div class="po-note">${details.filter(Boolean).map(escapeHtml).join("　·　")}
        ${order.note ? `<p>비고　${escapeHtml(order.note)}</p>` : ""}
        ${order.manualCompletionReason ? `<p>마감 사유　${escapeHtml(order.manualCompletionReason)}</p>` : ""}</div>`}`;
  }

  function rows(headers, entries, hint = "") {
    const row = values => `<tr>${values.map(value => `<td>${escapeHtml(String(value || "—"))}</td>`).join("")}</tr>`;
    return (hint ? `<p>${escapeHtml(hint)}</p>` : "") + (entries.length ?
      `<table><thead>${row(headers)}</thead><tbody>${entries.map(row).join("")}</tbody></table>` : "<p>표시할 내역이 없습니다.</p>");
  }

  function history() {
    const events = [...(order.changeHistory || [])];
    if (!events.length && order.manualCompletedAt) {
      events.push({at:order.manualCompletedAt, by:order.manualCompletedBy, action:"수동 마감", reason:order.manualCompletionReason});
    }
    if (order.updatedAt && order.updatedAt !== order.registeredAt && !events.some(event => event.at === order.updatedAt)) {
      events.push({at:order.updatedAt, action:"최근 갱신"});
    }
    events.unshift({at:order.registeredAt, by:order.registrant, action:"발주 등록"});
    return rows(["일시","처리자","구분","내용"],events.reverse().map(event => [event.at,event.by,event.action,event.reason]));
  }

  function production() {
    const ledger = readProductionPlanActualLedger();
    if (!ledger) return "<p>이 기기의 생산계획을 읽을 수 없습니다.</p>";
    const entries = ledger.flatMap(snapshot => snapshot.jobs
      .filter(job => job?.purchaseOrderId === order.purchaseOrderId && (!job.productId || job.productId === order.productId))
      .map(job => [snapshot.date,snapshot.factory,job.process,job.stage,job.actualProduction == null || job.actualProduction === "" ? "미입력" : formatNumber(job.actualProduction)+"개"]));
    return rows(["작업일","공장","공정","단계","실적"],entries.sort((a,b) => b[0].localeCompare(a[0])),"이 기기에 저장된 생산계획 기준입니다.");
  }

  async function render(tab, confirm = false) {
    const token = ++revision;
    const status = getPurchaseOrderDisplayStatus(order);
    const reopen = status === "임의 완료";
    confirming = confirm && !["취소","발주완료"].includes(status);
    action.hidden = ["취소","발주완료"].includes(status);
    action.textContent = reopen ? "마감 취소" : "수동 마감";
    action.classList.toggle("confirming", confirming);
    cancel.textContent = confirming ? "취소" : "닫기";
    warning.textContent = "";
    for (const button of tabs.children) button.setAttribute("aria-pressed",String(button.textContent === tab));
    find(".po-content").scrollTop = 0;
    if (tab === "현황") {
      body.innerHTML = summary(reopen);
      if (confirming) (find("#poReason") || cancel).focus();
    } else if (tab === "변경 이력") body.innerHTML = history();
    else if (tab === "생산 현황") body.innerHTML = production();
    else {
      body.textContent = "내역을 불러오는 중입니다.";
      try {
        movements ??= requestApi("getPurchaseOrders",{detailPurchaseOrderId:order.purchaseOrderId});
        const result = await movements;
        if (revision !== token) return;
        const inbound = tab === "입고 내역";
        const items = inbound ? result.inbound : result.outbound;
        if (!Array.isArray(items)) throw new Error("현재 서버에서 발주별 내역을 제공하지 않습니다.");
        const total = items.reduce((sum,item) => sum + item.quantity,0);
        body.innerHTML = rows([inbound?"입고일":"출고일",inbound?"관리 ID":"박스 ID","수량"],
          items.map(item => [item.date,item.id,formatNumber(item.quantity)+"개"]),
          `${items.length}건 · 합계 ${formatNumber(total)}개${inbound ? " · 최초 입고 기준" : " · 정상 출고 기준"}`);
      } catch (error) {
        if (revision !== token) return;
        movements = null;
        body.textContent = error.message || "내역 조회에 실패했습니다. 탭을 다시 선택해주세요.";
      }
    }
  }

  tabs.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (button && !pending) render(button.textContent, confirming && button.textContent === "현황");
  });
  body.addEventListener("input",event => {
    if (event.target.id === "poReason") {
      reason = event.target.value;
      warning.textContent = "";
    }
  });
  find(".modal-close").addEventListener("click",hide);
  cancel.addEventListener("click",() => confirming ? render("현황") : hide());
  find("#poEdit").addEventListener("click", async () => {
    const token = revision;
    await ensureProductsLoaded();
    if (token !== revision || pending) return;
    hide();
    openPurchaseOrderModal(order);
  });
  action.addEventListener("click",async () => {
    if (pending) return;
    if (!confirming) return render("현황",true);
    const reopen = getPurchaseOrderDisplayStatus(order) === "임의 완료";
    if (!reopen && !reason.trim()) {
      warning.textContent = "마감 사유를 입력해주세요.";
      find("#poReason").focus();
      return;
    }
    const controls = root.querySelectorAll("button,input");
    pending = true;
    controls.forEach(control => {control.disabled = true;});
    let saved = false;
    try {
      await requestApi("updatePurchaseOrder",{
        purchaseOrderId:order.purchaseOrderId, completionAction:reopen ? "reopen" : "complete",
        completionReason:reopen ? "" : reason.trim(), userName:signedInAdminName
      });
      saved = true;
    } catch (error) {
      warning.textContent = error.message || "처리에 실패했습니다. 다시 시도해주세요.";
    } finally {
      pending = false;
      controls.forEach(control => {control.disabled = false;});
    }
    if (!saved) return;
    hide();
    const refreshed = await loadPurchaseOrders();
    showToast(!refreshed ? "처리되었습니다. 목록을 새로고침해주세요." : reopen ? "수동 마감을 취소했습니다." : "발주를 수동 마감했습니다.");
  });
  return {open,hide};
}
