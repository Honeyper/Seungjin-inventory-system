(function initSeungjinErpOrdersModule() {
  const COMPANIES = [
    { code: "all", shortName: "전체", name: "전체 업체" },
    { code: "jeonghun", shortName: "정훈", name: "(주)정훈" },
    { code: "kr", shortName: "케이알", name: "(주)케이알" },
    { code: "jangup", shortName: "장업", name: "(주)장업시스템" }
  ];

  const COMPANY_META = {
    jeonghun: { shortName: "정훈", name: "(주)정훈", matchTokens: ["정훈"] },
    kr: { shortName: "케이알", name: "(주)케이알", matchTokens: ["케이알", "kr"] },
    jangup: { shortName: "장업", name: "(주)장업시스템", matchTokens: ["장업"] }
  };

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function formatNum(value) {
    const n = Number(value) || 0;
    return n.toLocaleString("ko-KR");
  }

  function normalizeCompare(value) {
    return String(value || "")
      .toLowerCase()
      .replace(/\(주\)|주식회사/g, "")
      .replace(/[^a-z0-9가-힣]/g, "");
  }

  function computeDueBadge(dueDate) {
    const text = String(dueDate || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
    const now = new Date();
    const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const [y, m, d] = text.split("-").map(Number);
    const targetUtc = Date.UTC(y, m - 1, d);
    const diffDays = Math.round((targetUtc - todayUtc) / 86400000);
    if (diffDays < 0) return { label: `D+${Math.abs(diffDays)} 지연`, tone: "overdue" };
    if (diffDays === 0) return { label: "오늘 마감", tone: "overdue" };
    if (diffDays <= 5) return { label: `D-${diffDays}`, tone: "soon" };
    return { label: `D-${diffDays}`, tone: "normal" };
  }

  function formatRelativeSyncTime(iso) {
    if (!iso) return "미동기화";
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return "미동기화";
    const diffMin = Math.floor((Date.now() - ms) / 60000);
    if (diffMin < 1) return "방금 전";
    if (diffMin < 60) return `${diffMin}분 전`;
    const diffHour = Math.floor(diffMin / 60);
    if (diffHour < 24) return `${diffHour}시간 전`;
    const dt = new Date(ms);
    const mm = String(dt.getMonth() + 1).padStart(2, "0");
    const dd = String(dt.getDate()).padStart(2, "0");
    const hh = String(dt.getHours()).padStart(2, "0");
    const mi = String(dt.getMinutes()).padStart(2, "0");
    return `${mm}.${dd} ${hh}:${mi}`;
  }

  function matchBestProduct(erpOrder, products) {
    const list = Array.isArray(products) ? products : [];
    if (!list.length) return null;
    const meta = COMPANY_META[erpOrder.companyCode];
    const companyProducts = meta
      ? list.filter((p) => {
        const cn = String(p?.clientName || "").toLowerCase();
        return meta.matchTokens.some((tok) => cn.includes(tok));
      })
      : list;
    const pool = companyProducts.length ? companyProducts : list;

    const targetCode = normalizeCompare(erpOrder.productCode);
    if (targetCode) {
      const codeHit = pool.find((p) => {
        const pc = normalizeCompare(p?.productCode);
        return pc === targetCode || (targetCode.length >= 4 && pc.endsWith(targetCode));
      });
      if (codeHit) return codeHit;
    }

    const targetName = normalizeCompare(erpOrder.productName);
    if (!targetName) return null;

    let best = null;
    let bestScore = 0;
    for (const p of pool) {
      const pn = normalizeCompare(p?.productName);
      if (!pn) continue;
      if (pn === targetName) return p;
      let score = 0;
      if (targetName.includes(pn) || pn.includes(targetName)) {
        score = Math.min(pn.length, targetName.length) / Math.max(pn.length, targetName.length);
      } else {
        const tokens = String(erpOrder.productName || "")
          .split(/[\s\-_()/#·,]+/)
          .map((t) => normalizeCompare(t))
          .filter((t) => t.length >= 2);
        if (tokens.length) {
          let hits = 0;
          for (const t of tokens) {
            if (pn.includes(t)) hits += 1;
          }
          score = (hits / tokens.length) * 0.85;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    return bestScore >= 0.45 ? best : null;
  }

  function createErpOrdersController(deps) {
    const state = {
      orders: [],
      syncRuns: [],
      loaded: false,
      loading: false,
      syncing: false,
      selectedCompany: "all",
      linkFilter: "all",
      sortKey: "dueDate",
      sortDir: "asc",
      search: "",
      selectedOrderKey: ""
    };

    const SORT_DEFAULTS = {
      company: "asc",
      orderDate: "desc",
      expectedInboundDate: "asc",
      dueDate: "asc",
      productName: "asc",
      processName: "asc",
      orderQuantity: "desc",
      remainingQuantity: "desc",
      note: "asc",
      linked: "asc"
    };

    const SORT_LABELS = {
      company: "업체",
      orderDate: "발주일자",
      expectedInboundDate: "입고일자",
      dueDate: "완료요청일자",
      productName: "제품명",
      processName: "공정",
      orderQuantity: "발주량",
      remainingQuantity: "미납수량",
      note: "비고",
      linked: "발주 연결"
    };

    const els = {
      statusTabs: document.querySelector("#erpOrdersStatusTabs"),
      companyTabs: document.querySelector("#erpOrdersCompanyTabs"),
      search: document.querySelector("#erpOrdersSearch"),
      sortBy: document.querySelector("#erpOrdersSort"),
      tableHead: document.querySelector("#erpOrdersTableHead"),
      syncAllBtn: document.querySelector("#syncAllErpButton") || document.querySelector("#syncJeonghunErpButton"),
      refreshBtn: document.querySelector("#refreshErpOrdersButton"),
      statusBar: document.querySelector("#erpOrdersStatusBar"),
      tableBody: document.querySelector("#erpOrdersTableBody"),
      detailModal: document.querySelector("#erpOrderDetailModal"),
      detailTitle: document.querySelector("#erpOrderDetailTitle"),
      detailBody: document.querySelector("#erpOrderDetailBody"),
      detailRegisterBtn: document.querySelector("#erpOrderDetailRegisterButton"),
      detailCloseBtn: document.querySelector("#closeErpOrderDetailModal"),
      detailCancelBtn: document.querySelector("#cancelErpOrderDetailModal")
    };

    function findOrderByKey(orderKey) {
      return state.orders.find((o) => o.orderKey === orderKey) || null;
    }

    function matchesSearch(order) {
      const q = String(state.search || "").trim().toLowerCase();
      if (!q) return true;
      const hay = [
        order.companyName,
        order.externalOrderNo,
        order.productCode,
        order.productName,
        order.partName,
        order.processName,
        order.note,
        order.linkedPurchaseOrderRound
      ].join(" ").toLowerCase();
      return hay.includes(q);
    }

    function matchesCompany(order) {
      if (state.selectedCompany === "all") return true;
      return order.companyCode === state.selectedCompany;
    }

    function compareEmptyLast(aVal, bVal, cmpFn, dir) {
      const aEmpty = aVal === "" || aVal === null || aVal === undefined;
      const bEmpty = bVal === "" || bVal === null || bVal === undefined;
      if (aEmpty && bEmpty) return 0;
      if (aEmpty) return 1;
      if (bEmpty) return -1;
      const diff = cmpFn(aVal, bVal);
      return dir === "desc" ? -diff : diff;
    }

    function compareKoreanText(a, b) {
      return String(a || "").localeCompare(String(b || ""), "ko-KR", { numeric: true, sensitivity: "base" });
    }

    function getFilteredOrders() {
      const filtered = state.orders.filter((order) => {
        if (!matchesCompany(order)) return false;
        const isLinked = Boolean(order.linkedPurchaseOrderId);
        if (state.linkFilter === "unlinked" && isLinked) return false;
        if (state.linkFilter === "linked" && !isLinked) return false;
        if (!matchesSearch(order)) return false;
        return true;
      });

      const key = state.sortKey || "dueDate";
      const dir = state.sortDir === "desc" ? "desc" : "asc";
      filtered.sort((a, b) => {
        let primary = 0;
        switch (key) {
          case "company": {
            const aCo = COMPANY_META[a.companyCode]?.shortName || a.companyName || "";
            const bCo = COMPANY_META[b.companyCode]?.shortName || b.companyName || "";
            primary = compareEmptyLast(aCo, bCo, compareKoreanText, dir);
            break;
          }
          case "orderDate":
            primary = compareEmptyLast(a.orderDate || "", b.orderDate || "", (x, y) => x.localeCompare(y), dir);
            break;
          case "expectedInboundDate":
            primary = compareEmptyLast(a.expectedInboundDate || "", b.expectedInboundDate || "", (x, y) => x.localeCompare(y), dir);
            break;
          case "dueDate":
            primary = compareEmptyLast(a.dueDate || "", b.dueDate || "", (x, y) => x.localeCompare(y), dir);
            break;
          case "productName":
            primary = compareEmptyLast(a.productName || "", b.productName || "", compareKoreanText, dir);
            break;
          case "processName":
            primary = compareEmptyLast(a.processName || "", b.processName || "", compareKoreanText, dir);
            break;
          case "orderQuantity": {
            const diff = (Number(a.orderQuantity) || 0) - (Number(b.orderQuantity) || 0);
            primary = dir === "desc" ? -diff : diff;
            break;
          }
          case "remainingQuantity": {
            const aQty = Number(a.remainingQuantity ?? a.orderQuantity) || 0;
            const bQty = Number(b.remainingQuantity ?? b.orderQuantity) || 0;
            const diff = aQty - bQty;
            primary = dir === "desc" ? -diff : diff;
            break;
          }
          case "note":
            primary = compareEmptyLast(a.note || "", b.note || "", compareKoreanText, dir);
            break;
          case "linked": {
            const aRank = a.linkedPurchaseOrderId ? 1 : 0;
            const bRank = b.linkedPurchaseOrderId ? 1 : 0;
            const diff = aRank - bRank;
            primary = dir === "desc" ? -diff : diff;
            break;
          }
          default:
            primary = compareEmptyLast(a.dueDate || "", b.dueDate || "", (x, y) => x.localeCompare(y), "asc");
            break;
        }
        if (primary !== 0) return primary;
        return (a.dueDate || "9999-99-99").localeCompare(b.dueDate || "9999-99-99")
          || (b.orderDate || "").localeCompare(a.orderDate || "")
          || compareKoreanText(a.productName, b.productName);
      });
      return filtered;
    }

    function syncSortUi() {
      const key = state.sortKey || "dueDate";
      const dir = state.sortDir === "desc" ? "desc" : "asc";
      if (els.tableHead) {
        els.tableHead.querySelectorAll("button[data-eo-sort]").forEach((btn) => {
          const btnKey = btn.dataset.eoSort;
          const isSorted = btnKey === key;
          const th = btn.closest("th");
          btn.classList.toggle("is-sorted", isSorted);
          if (th) {
            th.setAttribute("aria-sort", isSorted ? (dir === "desc" ? "descending" : "ascending") : "none");
          }
          const arrow = btn.querySelector(".eo-sort-arrow");
          if (arrow) {
            arrow.textContent = isSorted ? (dir === "desc" ? "▼" : "▲") : "↕";
          }
        });
      }
      if (els.sortBy) {
        let preset = "";
        if (key === "dueDate" && dir === "asc") preset = "due_asc";
        else if (key === "orderDate" && dir === "desc") preset = "order_desc";
        else if (key === "remainingQuantity" && dir === "desc") preset = "qty_desc";

        let customOpt = els.sortBy.querySelector('option[data-eo-custom-sort="1"]');
        if (preset) {
          if (customOpt) customOpt.remove();
          els.sortBy.value = preset;
        } else {
          if (!customOpt) {
            customOpt = document.createElement("option");
            customOpt.value = "custom";
            customOpt.dataset.eoCustomSort = "1";
            els.sortBy.appendChild(customOpt);
          }
          const label = SORT_LABELS[key] || key;
          customOpt.textContent = `${label} ${dir === "desc" ? "내림차순" : "오름차순"}`;
          els.sortBy.value = "custom";
        }
      }
    }

    function renderStatusTabs() {
      if (!els.statusTabs) return;
      const scoped = state.orders.filter((o) => matchesCompany(o) && matchesSearch(o));
      const allCount = scoped.length;
      const unlinkedCount = scoped.filter((o) => !o.linkedPurchaseOrderId).length;
      const linkedCount = allCount - unlinkedCount;
      const tabs = [
        { key: "all", label: "전체", count: allCount },
        { key: "unlinked", label: "발주 미등록", count: unlinkedCount },
        { key: "linked", label: "발주 등록 완료", count: linkedCount }
      ];
      els.statusTabs.innerHTML = tabs.map((t) => {
        const active = state.linkFilter === t.key ? " is-active" : "";
        return `
          <button type="button" class="eo-tab${active}" data-eo-link="${t.key}" aria-pressed="${state.linkFilter === t.key}">
            <span>${escapeHtml(t.label)}</span>
            <span class="eo-tab-count">${formatNum(t.count)}</span>
          </button>
        `;
      }).join("");
    }

    function renderCompanySelector() {
      if (!els.companyTabs) return;
      const scoped = state.orders.filter((o) => {
        const isLinked = Boolean(o.linkedPurchaseOrderId);
        if (state.linkFilter === "unlinked" && isLinked) return false;
        if (state.linkFilter === "linked" && !isLinked) return false;
        return matchesSearch(o);
      });
      const counts = { all: scoped.length, jeonghun: 0, kr: 0, jangup: 0 };
      for (const order of scoped) {
        if (counts[order.companyCode] !== undefined) counts[order.companyCode] += 1;
      }
      els.companyTabs.innerHTML = COMPANIES.map((c) => {
        const active = state.selectedCompany === c.code;
        const count = counts[c.code] || 0;
        const zeroClass = c.code !== "all" && count === 0 ? " is-zero" : "";
        const title = c.code === "all" ? "전체 업체 보기" : `${c.name} 수주 보기`;
        return `
          <button type="button" class="eo-co-btn${active ? " is-active" : ""}${zeroClass}" data-eo-company="${c.code}" aria-pressed="${active}" title="${escapeHtml(title)}">
            <span>${escapeHtml(c.shortName)}</span>
            <span class="eo-co-count">${formatNum(count)}</span>
          </button>
        `;
      }).join("");
    }

    function renderTable() {
      if (!els.tableBody) return;
      renderStatusTabs();
      renderCompanySelector();
      syncSortUi();

      if (state.loading && !state.loaded) {
        if (els.statusBar) els.statusBar.textContent = "업체별 ERP 수주현황을 불러오는 중입니다...";
        els.tableBody.innerHTML = `<tr><td colspan="10" class="eo-empty">수주 데이터를 불러오는 중입니다.</td></tr>`;
        return;
      }

      const rows = getFilteredOrders();
      const unlinkedCount = rows.filter((r) => !r.linkedPurchaseOrderId).length;
      const runMap = new Map(state.syncRuns.map((r) => [r.companyCode, r]));
      const syncSummary = ["jeonghun", "kr", "jangup"].map((code) => {
        const label = COMPANY_META[code].shortName;
        const run = runMap.get(code);
        return `${label} ${run?.syncedAt ? formatRelativeSyncTime(run.syncedAt) : "미동기화"}`;
      }).join(" · ");
      if (els.statusBar) {
        els.statusBar.innerHTML = `
          <span>표시 <strong>${formatNum(rows.length)}건</strong> · 발주 미등록 <strong>${formatNum(unlinkedCount)}건</strong></span>
          <span>동기화: ${escapeHtml(syncSummary)}</span>
        `;
      }

      if (!rows.length) {
        els.tableBody.innerHTML = `
          <tr>
            <td colspan="10" class="eo-empty">
              <strong>표시할 수주 항목이 없습니다.</strong>
              상단의 ‘전체 동기화’ 버튼으로 최신 수주를 불러와 주세요.
            </td>
          </tr>
        `;
        return;
      }

      els.tableBody.innerHTML = rows.map((order) => {
        const shortCo = COMPANY_META[order.companyCode]?.shortName || order.companyName;
        const dueBadge = computeDueBadge(order.dueDate);
        const subMeta = [order.externalOrderNo, order.partName, order.productCode].filter(Boolean).join(" · ");
        const isLinked = Boolean(order.linkedPurchaseOrderId);
        const thumbHtml = order.photoUrl
          ? `<img class="eo-thumb" src="${escapeHtml(order.photoUrl)}" alt="" loading="lazy" />`
          : "";
        return `
          <tr data-eo-key="${escapeHtml(order.orderKey)}">
            <td class="eo-align-center"><span class="eo-company-text">${escapeHtml(shortCo)}</span></td>
            <td class="eo-align-center eo-date-cell${order.orderDate ? "" : " is-empty"}">${escapeHtml(order.orderDate || "—")}</td>
            <td class="eo-align-center eo-date-cell${order.expectedInboundDate ? "" : " is-empty"}">${escapeHtml(order.expectedInboundDate || "—")}</td>
            <td class="eo-align-center eo-date-cell${order.dueDate ? "" : " is-empty"}">
              <div class="eo-due-wrap">
                <span>${escapeHtml(order.dueDate || "—")}</span>
                ${dueBadge ? `<span class="eo-dday-text ${dueBadge.tone}">${escapeHtml(dueBadge.label)}</span>` : ""}
              </div>
            </td>
            <td class="eo-align-left">
              <div class="eo-product-cell">
                ${thumbHtml}
                <div class="eo-product-meta">
                  <span class="eo-product-name" data-eo-action="detail" title="${escapeHtml(order.productName)}">${escapeHtml(order.productName || "제품명 없음")}</span>
                  <span class="eo-product-sub" title="${escapeHtml(subMeta)}">${escapeHtml(subMeta || "—")}</span>
                </div>
              </div>
            </td>
            <td class="eo-align-center">${order.processName ? `<span class="eo-process-text" title="${escapeHtml(order.processName)}">${escapeHtml(order.processName)}</span>` : '<span class="eo-date-cell is-empty">—</span>'}</td>
            <td class="eo-align-right eo-qty-cell">
              <div class="eo-qty-main">${formatNum(order.orderQuantity)}개</div>
              <div class="eo-qty-sub">납품 ${formatNum(order.deliveredQuantity)} · <span class="remain">미납 ${formatNum(order.remainingQuantity)}</span></div>
            </td>
            <td class="eo-align-left"><div class="eo-note-cell" data-eo-action="detail" title="${escapeHtml(order.note)}">${escapeHtml(order.note || "—")}</div></td>
            <td class="eo-align-center">
              ${isLinked
                ? `<span class="eo-status-dot linked">발주 등록 완료</span>
                   <span class="eo-link-round" title="${escapeHtml(order.linkedPurchaseOrderRound)}">${escapeHtml(order.linkedPurchaseOrderRound || order.linkedPurchaseOrderId)}</span>`
                : `<span class="eo-status-dot unlinked">미등록</span>`}
            </td>
            <td class="eo-align-center">
              <div class="eo-actions">
                ${isLinked
                  ? `<button type="button" class="eo-view-btn" data-eo-action="open-po">발주 보기</button>`
                  : `<button type="button" class="eo-register-btn" data-eo-action="register-po">발주 등록</button>`}
              </div>
            </td>
          </tr>
        `;
      }).join("");
    }

    function openDetailModal(orderKey) {
      const order = findOrderByKey(orderKey);
      if (!order || !els.detailModal || !els.detailBody) return;
      state.selectedOrderKey = order.orderKey;
      const shortCo = COMPANY_META[order.companyCode]?.shortName || order.companyName;
      if (els.detailTitle) {
        els.detailTitle.textContent = `${shortCo} ERP 수주 상세 · ${order.externalOrderNo || order.orderKey}`;
      }
      const rawEntries = Object.entries(order.rawPayload || {})
        .filter(([_k, v]) => v !== "" && v !== null && v !== undefined)
        .slice(0, 30);

      els.detailBody.innerHTML = `
        <div class="eo-detail-hero">
          ${order.photoUrl ? `<img src="${escapeHtml(order.photoUrl)}" alt="" />` : ""}
          <div style="min-width:0;flex:1">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;flex-wrap:wrap;font-size:12px;color:#566683">
              <strong style="color:#102042">${escapeHtml(order.companyName)}</strong>
              ${order.processName ? `<span>· ${escapeHtml(order.processName)}</span>` : ""}
              ${order.status ? `<span>· ${escapeHtml(order.status)}</span>` : ""}
            </div>
            <div style="font-size:0.95rem;font-weight:700;color:#0f172a;line-height:1.35">${escapeHtml(order.productName || "제품명 없음")}</div>
            <div style="margin-top:0.2rem;font-size:0.78rem;color:#64748b">${escapeHtml([order.externalOrderNo, order.partName, order.productCode].filter(Boolean).join(" · "))}</div>
          </div>
        </div>
        <dl class="eo-detail-grid">
          <div class="eo-detail-item"><dt>발주일자</dt><dd>${escapeHtml(order.orderDate || "—")}</dd></div>
          <div class="eo-detail-item"><dt>입고일자 (예상)</dt><dd>${escapeHtml(order.expectedInboundDate || "—")}</dd></div>
          <div class="eo-detail-item"><dt>완료요청일자 (납기)</dt><dd>${escapeHtml(order.dueDate || "—")}</dd></div>
          <div class="eo-detail-item"><dt>발주 / 납품 / 미납</dt><dd>${formatNum(order.orderQuantity)}개 / ${formatNum(order.deliveredQuantity)}개 / <strong>${formatNum(order.remainingQuantity)}개</strong></dd></div>
          <div class="eo-detail-item" style="grid-column:1 / -1"><dt>통합 비고</dt><dd>${escapeHtml(order.note || "—")}</dd></div>
          <div class="eo-detail-item" style="grid-column:1 / -1"><dt>연결된 발주</dt><dd>${order.linkedPurchaseOrderId ? `${escapeHtml(order.linkedPurchaseOrderRound || order.linkedPurchaseOrderId)} (${escapeHtml(order.linkedPurchaseOrderId)})` : "미등록"}</dd></div>
        </dl>
        ${rawEntries.length ? `
          <details>
            <summary style="cursor:pointer;font-size:0.78rem;font-weight:600;color:#475569;margin-bottom:0.5rem">ERP 원본 필드 전체 보기 (${rawEntries.length}개)</summary>
            <dl class="eo-detail-grid">
              ${rawEntries.map(([k, v]) => `<div class="eo-detail-item"><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(typeof v === "object" ? JSON.stringify(v) : String(v))}</dd></div>`).join("")}
            </dl>
          </details>
        ` : ""}
      `;
      if (els.detailRegisterBtn) {
        els.detailRegisterBtn.textContent = order.linkedPurchaseOrderId ? "연결된 발주 보기" : "발주관리로 등록";
      }
      els.detailModal.hidden = false;
      document.body.classList.add("modal-open");
    }

    function closeDetailModal() {
      if (!els.detailModal) return;
      els.detailModal.hidden = true;
      state.selectedOrderKey = "";
      document.body.classList.remove("modal-open");
    }

    async function loadOrders({ force = false } = {}) {
      if (state.loading && !force) return;
      state.loading = true;
      renderTable();
      try {
        const data = await deps.requestApi("getErpOrders", {});
        state.orders = Array.isArray(data?.orders) ? data.orders : [];
        state.syncRuns = Array.isArray(data?.syncRuns) ? data.syncRuns : [];
        state.loaded = true;
      } catch (err) {
        deps.showToast?.(err?.message || "수주현황을 불러오지 못했습니다.", "error");
      } finally {
        state.loading = false;
        renderTable();
      }
    }

    async function syncAllErps() {
      if (state.syncing) return;
      state.syncing = true;
      if (els.syncAllBtn) {
        els.syncAllBtn.disabled = true;
        els.syncAllBtn.innerHTML = `<i class="ti ti-loader-2" aria-hidden="true"></i> 3개 업체 동기화 중...`;
      }
      try {
        const req = await deps.requestApi("requestErpSync", { companyCode: "all" });
        const requestId = req?.requestId;
        if (!requestId) throw new Error("동기화 요청을 생성하지 못했습니다.");

        let finished = null;
        const deadline = Date.now() + 22000;
        while (Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 1200));
          const st = await deps.requestApi("getErpSyncRequestStatus", { requestId });
          if (st?.status === "done") {
            finished = st;
            break;
          }
          if (st?.status === "error") {
            throw new Error(st?.errorMessage || "ERP 동기화 중 오류가 발생했습니다.");
          }
        }

        if (finished) {
          if (Array.isArray(finished.orders)) state.orders = finished.orders;
          if (Array.isArray(finished.syncRuns)) state.syncRuns = finished.syncRuns;
          state.loaded = true;
          const counts = finished.summary?.counts || {};
          const parts = [
            counts.jeonghun !== undefined ? `정훈 ${formatNum(counts.jeonghun)}건` : "",
            counts.kr !== undefined ? `케이알 ${formatNum(counts.kr)}건` : "",
            counts.jangup !== undefined ? `장업 ${formatNum(counts.jangup)}건` : ""
          ].filter(Boolean);
          deps.showToast?.(parts.length ? `전체 수주 동기화 완료 (${parts.join(" · ")})` : "전체 수주 동기화를 완료했습니다.");
        } else {
          await loadOrders({ force: true });
          deps.showToast?.("동기화 요청을 전달했습니다. 백그라운드 동기화 완료 후 자동 반영됩니다.");
        }
      } catch (err) {
        deps.showToast?.(err?.message || "ERP 동기화에 실패했습니다.", "error");
      } finally {
        state.syncing = false;
        if (els.syncAllBtn) {
          els.syncAllBtn.disabled = false;
          els.syncAllBtn.innerHTML = `<i class="ti ti-arrows-exchange" aria-hidden="true"></i> 전체 동기화`;
        }
        renderTable();
      }
    }

    async function triggerRegisterPo(orderKey) {
      const order = findOrderByKey(orderKey);
      if (!order) return;
      if (order.linkedPurchaseOrderId) {
        closeDetailModal();
        deps.openLinkedPurchaseOrder?.(order.linkedPurchaseOrderId);
        return;
      }
      closeDetailModal();
      await deps.ensureProductsAndOrdersLoaded?.();
      const matched = matchBestProduct(order, deps.getProducts?.() || []);
      deps.openPurchaseOrderFromErp?.(order, matched);
    }

    async function markOrderLinked(orderKey, purchaseOrderId, purchaseOrderRound) {
      if (!orderKey || !purchaseOrderId) return;
      try {
        const linked = await deps.requestApi("linkErpOrderPurchaseOrder", {
          orderKey,
          purchaseOrderId,
          purchaseOrderRound
        });
        const target = findOrderByKey(orderKey);
        if (target) {
          target.linkedPurchaseOrderId = linked?.linkedPurchaseOrderId || purchaseOrderId;
          target.linkedPurchaseOrderRound = linked?.linkedPurchaseOrderRound || purchaseOrderRound;
          target.linkedAt = linked?.linkedAt || new Date().toISOString();
          renderTable();
        }
      } catch (err) {
        deps.showToast?.(err?.message || "발주는 등록됐지만 수주 연결 표시에 실패했습니다.", "error");
      }
    }

    function bindEvents() {
      els.statusTabs?.addEventListener("click", (event) => {
        const btn = event.target.closest("[data-eo-link]");
        if (!btn) return;
        state.linkFilter = btn.dataset.eoLink || "all";
        renderTable();
      });
      els.companyTabs?.addEventListener("click", (event) => {
        const btn = event.target.closest("[data-eo-company]");
        if (!btn) return;
        state.selectedCompany = btn.dataset.eoCompany || "all";
        renderTable();
      });
      els.search?.addEventListener("input", () => {
        state.search = els.search.value;
        renderTable();
      });
      els.tableHead?.addEventListener("click", (event) => {
        const btn = event.target.closest("button[data-eo-sort]");
        if (!btn) return;
        const nextKey = btn.dataset.eoSort;
        if (!nextKey) return;
        if (state.sortKey === nextKey) {
          state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
        } else {
          state.sortKey = nextKey;
          state.sortDir = SORT_DEFAULTS[nextKey] || "asc";
        }
        renderTable();
      });
      els.sortBy?.addEventListener("change", () => {
        const val = els.sortBy.value;
        if (val === "order_desc") {
          state.sortKey = "orderDate";
          state.sortDir = "desc";
        } else if (val === "qty_desc") {
          state.sortKey = "remainingQuantity";
          state.sortDir = "desc";
        } else if (val === "due_asc") {
          state.sortKey = "dueDate";
          state.sortDir = "asc";
        }
        renderTable();
      });
      els.refreshBtn?.addEventListener("click", () => void loadOrders({ force: true }));
      els.syncAllBtn?.addEventListener("click", () => void syncAllErps());

      els.tableBody?.addEventListener("click", (event) => {
        const actionEl = event.target.closest("[data-eo-action]");
        if (!actionEl) return;
        const tr = actionEl.closest("tr[data-eo-key]");
        const key = tr?.dataset.eoKey;
        if (!key) return;
        const action = actionEl.dataset.eoAction;
        if (action === "detail") openDetailModal(key);
        else if (action === "register-po" || action === "open-po") void triggerRegisterPo(key);
      });

      els.detailCloseBtn?.addEventListener("click", closeDetailModal);
      els.detailCancelBtn?.addEventListener("click", closeDetailModal);
      els.detailModal?.addEventListener("click", (event) => {
        if (event.target === els.detailModal) closeDetailModal();
      });
      els.detailRegisterBtn?.addEventListener("click", () => {
        if (state.selectedOrderKey) void triggerRegisterPo(state.selectedOrderKey);
      });
    }

    bindEvents();

    return {
      activate() {
        if (!state.loaded) void loadOrders();
        else renderTable();
      },
      reload: () => loadOrders({ force: true }),
      markOrderLinked,
      matchBestProduct
    };
  }

  window.SeungjinErpOrders = {
    createController: createErpOrdersController,
    matchBestProduct
  };
})();
