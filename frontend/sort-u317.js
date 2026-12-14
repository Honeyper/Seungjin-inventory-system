/* Lucian UX/UI Prompt #317 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#317 */
(function initSeungjinSortU317(global) {
  const MAX_ANIMATED_ROWS = 120;
  const DATA_KEY_ATTRS = [
    "data-purchase-order-id",
    "data-order-menu",
    "data-inbound-record",
    "data-inventory-qr",
    "data-management-id",
    "data-product-code",
    "data-product-id",
    "data-movement-row",
    "data-plan-row-id",
    "data-shipping-key"
  ];

  function prefersReducedMotion() {
    return Boolean(global.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
  }

  function getRows(container) {
    if (!container) return [];
    if (container.tagName === "TBODY") {
      return Array.from(container.children).filter(
        (el) => el.tagName === "TR" && !el.hidden && !el.querySelector(".empty-cell, .movement-plan-empty")
      );
    }
    return Array.from(container.children).filter((el) => !el.hidden);
  }

  function extractRowKey(row, fallbackIndex) {
    if (!row) return `idx:${fallbackIndex}`;
    for (const attr of DATA_KEY_ATTRS) {
      const own = row.getAttribute?.(attr);
      if (own) return `${attr}:${own}`;
      const child = row.querySelector?.(`[${attr}]`);
      const val = child?.getAttribute?.(attr);
      if (val) return `${attr}:${val}`;
    }

    const cells = row.tagName === "TR" ? Array.from(row.cells || []) : [row];
    const tokens = [];
    for (let i = 0; i < cells.length; i += 1) {
      const cloneText = String(cells[i].textContent || "").replace(/[▲▼]\d+/g, "").replace(/\s+/g, " ").trim();
      if (!cloneText || cloneText === "-" || cloneText === "—") continue;
      if (i === 0 && /^\d+$/.test(cloneText)) continue;
      tokens.push(cloneText.slice(0, 48));
      if (tokens.length >= 4) break;
    }
    return tokens.length ? `txt:${tokens.join("|")}` : `idx:${fallbackIndex}`;
  }

  function capture(container) {
    const rows = getRows(container);
    if (rows.length < 2 || rows.length > MAX_ANIMATED_ROWS) return null;
    const seen = new Map();
    const map = new Map();
    rows.forEach((row, index) => {
      const baseKey = extractRowKey(row, index);
      const count = seen.get(baseKey) || 0;
      seen.set(baseKey, count + 1);
      const key = count ? `${baseKey}#${count}` : baseKey;
      const rect = row.getBoundingClientRect();
      map.set(key, { index, top: rect.top });
    });
    return { container, map };
  }

  function attachDeltaBadge(row, rankDelta) {
    if (!rankDelta) return null;
    const host = row.tagName === "TR"
      ? (row.cells?.[1] || row.cells?.[0] || row)
      : row;
    if (!host) return null;

    host.querySelectorAll(".u317-delta").forEach((el) => el.remove());
    const em = global.document.createElement("em");
    em.className = `u317-delta ${rankDelta > 0 ? "is-up" : "is-dn"}`;
    em.setAttribute("aria-hidden", "true");
    em.textContent = rankDelta > 0 ? `▲${rankDelta}` : `▼${-rankDelta}`;
    host.append(em);
    return em;
  }

  function highlightColumn(container, colIndex) {
    if (!container || container.tagName !== "TBODY") return;
    container.querySelectorAll("td.u317-col-k").forEach((td) => td.classList.remove("u317-col-k"));
    if (typeof colIndex !== "number" || colIndex < 0) return;
    getRows(container).forEach((row) => {
      const cell = row.cells?.[colIndex];
      if (cell) cell.classList.add("u317-col-k");
    });
  }

  function play(snapshot, { colIndex = -1 } = {}) {
    if (!snapshot || !snapshot.container || !snapshot.container.isConnected) return 0;
    const container = snapshot.container;
    highlightColumn(container, colIndex);

    const rows = getRows(container);
    if (rows.length < 2 || rows.length > MAX_ANIMATED_ROWS) return 0;

    const rm = prefersReducedMotion();
    const seen = new Map();
    const moved = [];

    rows.forEach((row, newIndex) => {
      const baseKey = extractRowKey(row, newIndex);
      const count = seen.get(baseKey) || 0;
      seen.set(baseKey, count + 1);
      const key = count ? `${baseKey}#${count}` : baseKey;
      const prev = snapshot.map.get(key);
      if (!prev) return;

      const rankDelta = prev.index - newIndex;
      const nextTop = row.getBoundingClientRect().top;
      const deltaY = Math.round(prev.top - nextTop);
      if (!rankDelta && Math.abs(deltaY) < 2) return;

      moved.push({ row, rankDelta, deltaY });
    });

    if (!moved.length) return 0;

    const badges = [];
    moved.forEach(({ row, rankDelta, deltaY }) => {
      row.classList.remove("u317-r-anim", "u317-r-up", "u317-r-dn");
      if (!rm && Math.abs(deltaY) >= 2) {
        row.style.transition = "none";
        row.style.transform = `translateY(${deltaY}px)`;
      }
      if (rankDelta > 0) row.classList.add("u317-r-up");
      else if (rankDelta < 0) row.classList.add("u317-r-dn");
      const badge = attachDeltaBadge(row, rankDelta);
      if (badge) badges.push(badge);
    });

    // Force layout before releasing transform to 0 (FLIP Invert -> Play)
    void container.offsetHeight;

    moved.forEach(({ row }) => {
      if (!rm) {
        row.style.transition = "";
        row.classList.add("u317-r-anim");
        row.style.transform = "translateY(0)";
      }
    });

    if (global.requestAnimationFrame) {
      global.requestAnimationFrame(() => {
        badges.forEach((b) => b.classList.add("show"));
      });
    } else {
      badges.forEach((b) => b.classList.add("show"));
    }

    global.setTimeout(() => {
      moved.forEach(({ row }) => {
        if (!row.isConnected) return;
        row.classList.remove("u317-r-up", "u317-r-dn", "u317-r-anim");
        row.style.transform = "";
      });
      badges.forEach((b) => {
        b.classList.remove("show");
        global.setTimeout(() => b.remove(), rm ? 0 : 260);
      });
    }, rm ? 650 : 1250);

    return moved.length;
  }

  function pulseButton(button) {
    if (!button || prefersReducedMotion()) return;
    button.classList.remove("u317-btn-pulse");
    void button.offsetWidth;
    button.classList.add("u317-btn-pulse");
    global.setTimeout(() => button.classList.remove("u317-btn-pulse"), 380);
  }

  function resolveSortTarget(target, rootDoc) {
    if (!target || typeof target.closest !== "function") return null;

    // 1. Table header sort buttons (발주, 재고, 입고 목록, 입출고 계획, 뷰어)
    const headerBtn = target.closest(
      ".purchase-column-sort-button, .inventory-column-sort-button, .movement-column-sort, th[aria-sort] button"
    );
    if (headerBtn) {
      const table = headerBtn.closest("table");
      const tbody = table?.tBodies?.[0] || null;
      const colIndex = headerBtn.closest("th")?.cellIndex ?? -1;
      return tbody ? { container: tbody, colIndex, button: headerBtn } : null;
    }

    // 2. Compact movement-plan sort select/button
    const compactSort = target.closest("[data-compact-sort], [data-compact-sort-direction]");
    if (compactSort) {
      const section = compactSort.closest("[data-movement-section], .viewer-panel");
      const tbody = section?.querySelector("tbody") || null;
      return tbody ? { container: tbody, colIndex: -1, button: compactSort.tagName === "BUTTON" ? compactSort : null } : null;
    }

    // 3. Product list sort select
    if (target.id === "productSortSelect") {
      const tbody = rootDoc.querySelector("#productTableBody");
      return tbody ? { container: tbody, colIndex: -1, button: null } : null;
    }

    // 4. Shipping list sort select / direction button
    if (target.id === "shippingSortKey" || target.closest("#shippingSortDirection")) {
      const tbody = rootDoc.querySelector("#shippingTableBody");
      const btn = target.closest("#shippingSortDirection");
      return tbody ? { container: tbody, colIndex: -1, button: btn } : null;
    }

    // 5. Product picker modal sort select / direction button
    if (target.id === "inboundProductPickerSort" || target.closest("#inboundProductPickerSortDirection")) {
      const list = rootDoc.querySelector("#inboundProductPickerList");
      const btn = target.closest("#inboundProductPickerSortDirection");
      return list ? { container: list, colIndex: -1, button: btn } : null;
    }

    return null;
  }

  function armFlip(target, rootDoc) {
    const resolved = resolveSortTarget(target, rootDoc);
    if (!resolved) return;
    if (resolved.button) pulseButton(resolved.button);

    const snapshot = capture(resolved.container);
    if (!snapshot) return;

    let played = false;
    let observer = null;
    const runPlay = () => {
      if (played) return;
      played = true;
      observer?.disconnect();
      play(snapshot, { colIndex: resolved.colIndex });
    };

    // Observe the container (or parent tables container if movement-plan rebuilds sections)
    const sectionEl = resolved.container.closest("[data-movement-section], .viewer-panel");
    const sectionKey = sectionEl?.dataset?.movementSection || sectionEl?.dataset?.plan || "";
    const watchRoot = sectionEl?.parentElement || resolved.container;
    const findLiveContainer = () => {
      if (resolved.container.isConnected) return resolved.container;
      if (sectionKey && watchRoot) {
        return watchRoot.querySelector(`[data-movement-section="${sectionKey}"] tbody, [data-plan="${sectionKey}"] tbody`);
      }
      return watchRoot?.querySelector?.("tbody") || null;
    };

    if (typeof global.MutationObserver === "function" && watchRoot) {
      observer = new global.MutationObserver(() => {
        const liveContainer = findLiveContainer();
        if (liveContainer) snapshot.container = liveContainer;
        runPlay();
      });
      observer.observe(watchRoot, { childList: true, subtree: true });
    }

    global.setTimeout(() => {
      if (!played) {
        const liveContainer = findLiveContainer();
        if (liveContainer) snapshot.container = liveContainer;
        runPlay();
      }
    }, 60);
  }

  function attachAll(rootDoc = global.document) {
    if (!rootDoc || rootDoc.__seungjinU317Attached) return;
    rootDoc.__seungjinU317Attached = true;

    rootDoc.addEventListener("click", (event) => {
      const target = event.target;
      if (target?.tagName === "SELECT") return;
      armFlip(target, rootDoc);
    }, true);

    rootDoc.addEventListener("change", (event) => {
      const target = event.target;
      if (target?.tagName !== "SELECT") return;
      armFlip(target, rootDoc);
    }, true);
  }

  if (global.document && typeof global.document.addEventListener === "function") {
    if (global.document.readyState === "loading") {
      global.document.addEventListener("DOMContentLoaded", () => attachAll(global.document), { once: true });
    } else {
      attachAll(global.document);
    }
  }

  global.SeungjinSortU317 = {
    extractRowKey,
    capture,
    play,
    resolveSortTarget,
    attachAll
  };
})(typeof window !== "undefined" ? window : globalThis);
