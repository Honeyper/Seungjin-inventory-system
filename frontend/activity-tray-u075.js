/* Lucian UX/UI Prompt #075 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#075 */
(function initSeungjinActivityU075(global) {
  const SILENT_ACTIONS = new Set([
    "getInventoryVersion",
    "getServerUsage",
    "getD1Quota",
    "getSheetBackupNotifications",
    "validateSession",
    "ping"
  ]);

  // Only genuinely heavy full-dataset reads should surface the bottom-right activity tray.
  // Routine list reads, tab switches, and background/incremental polls stay quiet.
  const HEAVY_READ_ACTIONS = new Set([
    "getInventoryDashboard",
    "getMobileInventory"
  ]);

  const HEAVY_LOAD_DELAY_MS = 1000;
  const SLOW_SAVE_DELAY_MS = 2500;

  function isIncrementalOrScopedRead(payload) {
    if (!payload || typeof payload !== "object") return false;
    if (payload.silent === true || payload.background === true) return true;
    if (payload.allowInventoryDelta === true || payload.deltaSinceVersion != null) return true;
    if (payload.knownVersion != null || payload.since != null) return true;
    if (payload.scope && payload.scope !== "all" && payload.scope !== "full") return true;
    if (payload.productId || (Array.isArray(payload.managementIds) && payload.managementIds.length)) return true;
    return false;
  }

  const ACTION_META = {
    uploadInboundInvoice: { label: "거래명세서 업로드", badge: "IMG", kind: "upload", color: "linear-gradient(140deg,#7B61FF,#2563EB)" },
    uploadInboundDefectPhotos: { label: "입고 불량 사진 업로드", badge: "IMG", kind: "upload", color: "linear-gradient(140deg,#8E4EC6,#3D8BFF)" },
    uploadProductImage: { label: "제품 이미지 업로드", badge: "IMG", kind: "upload", color: "linear-gradient(140deg,#2F8FE0,#119C72)" },
    uploadShippingDefectPhotos: { label: "출고 불량 사진 업로드", badge: "IMG", kind: "upload", color: "linear-gradient(140deg,#FF7A45,#E5484D)" },
    getProducts: { label: "제품 목록 불러오기", badge: "DATA", kind: "load", color: "linear-gradient(140deg,#3D8BFF,#2563EB)" },
    getPurchaseOrders: { label: "발주 현황 불러오기", badge: "DATA", kind: "load", color: "linear-gradient(140deg,#3D8BFF,#2563EB)" },
    getTodayInbounds: { label: "입고 목록 불러오기", badge: "DATA", kind: "load", color: "linear-gradient(140deg,#3D8BFF,#2563EB)" },
    getInventoryDashboard: { label: "재고 현황 불러오기", badge: "DATA", kind: "load", color: "linear-gradient(140deg,#3D8BFF,#2563EB)" },
    getMobileInventory: { label: "재고 현황 불러오기", badge: "DATA", kind: "load", color: "linear-gradient(140deg,#3D8BFF,#2563EB)" },
    getMobilePendingShipping: { label: "출고 대기 목록 불러오기", badge: "DATA", kind: "load", color: "linear-gradient(140deg,#3D8BFF,#2563EB)" },
    getMovementPlan: { label: "입출고 계획 불러오기", badge: "PLAN", kind: "load", color: "linear-gradient(140deg,#4F6DF5,#2563EB)" },
    getFloorPlan: { label: "현장 도면 불러오기", badge: "PLAN", kind: "load", color: "linear-gradient(140deg,#4F6DF5,#2563EB)" },
    listFloorPlans: { label: "도면 목록 불러오기", badge: "LIST", kind: "load", color: "linear-gradient(140deg,#4F6DF5,#2563EB)" },
    getProductionPlans: { label: "생산계획 불러오기", badge: "PLAN", kind: "load", color: "linear-gradient(140deg,#4F6DF5,#2563EB)" },
    getProductionPlanStaff: { label: "작업자 목록 불러오기", badge: "LIST", kind: "load", color: "linear-gradient(140deg,#4F6DF5,#2563EB)" },
    createInbound: { label: "입고 내역 저장", badge: "SAVE", kind: "save", color: "linear-gradient(140deg,#082A62,#2563EB)" },
    updateInbound: { label: "입고 정보 수정", badge: "SAVE", kind: "save", color: "linear-gradient(140deg,#082A62,#2563EB)" },
    deleteInbound: { label: "입고 내역 삭제", badge: "SYNC", kind: "save", color: "linear-gradient(140deg,#082A62,#2563EB)" },
    createProduct: { label: "제품 정보 등록", badge: "SAVE", kind: "save", color: "linear-gradient(140deg,#082A62,#2563EB)" },
    updateProduct: { label: "제품 정보 수정", badge: "SAVE", kind: "save", color: "linear-gradient(140deg,#082A62,#2563EB)" },
    createPurchaseOrder: { label: "발주 등록", badge: "SAVE", kind: "save", color: "linear-gradient(140deg,#082A62,#2563EB)" },
    updatePurchaseOrder: { label: "발주 정보 수정", badge: "SAVE", kind: "save", color: "linear-gradient(140deg,#082A62,#2563EB)" },
    saveShippingInspection: { label: "출고 검수 저장", badge: "SAVE", kind: "save", color: "linear-gradient(140deg,#082A62,#2563EB)" },
    updateShippingStatus: { label: "출고 상태 반영", badge: "SAVE", kind: "save", color: "linear-gradient(140deg,#082A62,#2563EB)" },
    saveProductionPlan: { label: "생산계획 저장", badge: "SAVE", kind: "save", color: "linear-gradient(140deg,#082A62,#2563EB)" },
    saveMovementPlan: { label: "입출고 계획 저장", badge: "SAVE", kind: "save", color: "linear-gradient(140deg,#082A62,#2563EB)" },
    saveFloorPlan: { label: "현장 도면 저장", badge: "SAVE", kind: "save", color: "linear-gradient(140deg,#082A62,#2563EB)" },
    deleteFloorPlan: { label: "현장 도면 삭제", badge: "SYNC", kind: "save", color: "linear-gradient(140deg,#082A62,#2563EB)" }
  };

  function prefersReducedMotion() {
    return Boolean(global.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
  }

  function extractExtBadge(name, fallback = "IMG") {
    const m = /\.([a-z0-9]+)$/i.exec(String(name || ""));
    return m ? m[1].slice(0, 4).toUpperCase() : fallback;
  }

  function describeAction(action, payload) {
    if (!action || SILENT_ACTIONS.has(action)) return null;
    const base = ACTION_META[action];
    const isUpload = action.startsWith("upload");
    if (isUpload) {
      const names = [];
      for (const field of ["invoiceFile", "imageFile", "imageFiles", "defectFiles"]) {
        const value = payload?.[field];
        const list = Array.isArray(value) ? value : value ? [value] : [];
        list.forEach((f) => {
          if (f?.name) names.push(f.name);
        });
      }
      const first = names[0] || "";
      const label = names.length > 1
        ? `${first} 외 ${names.length - 1}개`
        : (first || base?.label || "파일 업로드");
      return {
        label,
        badge: extractExtBadge(first, base?.badge || "IMG"),
        kind: "upload",
        color: base?.color || "linear-gradient(140deg,#7B61FF,#2563EB)",
        immediate: true,
        delayMs: 0
      };
    }

    const isRead = base ? base.kind === "load" : (action.startsWith("get") || action.startsWith("list"));
    if (isRead) {
      if (!HEAVY_READ_ACTIONS.has(action) || isIncrementalOrScopedRead(payload)) {
        return null;
      }
      return {
        ...(base || { label: "데이터 불러오는 중", badge: "DATA", kind: "load", color: "linear-gradient(140deg,#3D8BFF,#2563EB)" }),
        immediate: false,
        delayMs: HEAVY_LOAD_DELAY_MS
      };
    }

    if (base) {
      return { ...base, immediate: false, delayMs: SLOW_SAVE_DELAY_MS };
    }
    return {
      label: "변경 사항 저장 중",
      badge: "SAVE",
      kind: "save",
      color: "linear-gradient(140deg,#082A62,#2563EB)",
      immediate: false,
      delayMs: SLOW_SAVE_DELAY_MS
    };
  }

  function createTray(rootDoc = global.document) {
    if (!rootDoc) return null;

    let root = null;
    let pan = null;
    let hd = null;
    let closeBtn = null;
    let ring = null;
    let hb = null;
    let hs = null;
    let ul = null;

    const tasks = [];
    let nextId = 1;
    let rafId = 0;
    let lastTick = 0;
    let hideTimer = null;
    let isHovered = false;
    let isVisible = false;

    function ensureDom() {
      if (root && root.isConnected) return;
      root = rootDoc.createElement("div");
      root.className = "ux u075";
      root.innerHTML = `
        <section class="u075-pan" aria-label="진행 중인 작업" aria-hidden="true">
          <div class="u075-hd-row">
            <button class="u075-hd" type="button" aria-expanded="true" tabindex="-1">
              <span class="u075-ring" aria-hidden="true">
                <svg viewBox="0 0 38 38">
                  <circle class="t" cx="19" cy="19" r="16" />
                  <circle class="p" cx="19" cy="19" r="16" pathLength="100" />
                </svg>
                <i><svg viewBox="0 0 18 18"><path d="M4 9.4l3.2 3.2L14 5.6" /></svg></i>
              </span>
              <span class="u075-ht" aria-live="polite"><b></b><small></small></span>
              <svg class="u075-chev" viewBox="0 0 18 18" aria-hidden="true"><path d="M5 7l4 4 4-4" /></svg>
            </button>
            <button class="u075-x" type="button" aria-label="닫기" hidden>
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
            </button>
          </div>
          <div class="u075-body"><ul></ul></div>
        </section>
      `;
      rootDoc.body.append(root);
      pan = root.querySelector(".u075-pan");
      hd = root.querySelector(".u075-hd");
      closeBtn = root.querySelector(".u075-x");
      ring = root.querySelector(".u075-ring");
      hb = hd.querySelector("b");
      hs = hd.querySelector("small");
      ul = root.querySelector(".u075-body ul");

      hd.addEventListener("click", () => {
        const fold = !root.classList.contains("is-fold");
        root.classList.toggle("is-fold", fold);
        hd.setAttribute("aria-expanded", String(!fold));
      });
      closeBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        isHovered = false;
        dismiss();
      });
      root.addEventListener("pointerenter", () => { isHovered = true; cancelHide(); });
      root.addEventListener("pointerleave", () => {
        isHovered = false;
        maybeScheduleHide();
      });
    }

    function cancelHide() {
      if (hideTimer) {
        global.clearTimeout(hideTimer);
        hideTimer = null;
      }
    }

    function dismiss() {
      cancelHide();
      if (rafId && global.cancelAnimationFrame) {
        global.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      isVisible = false;
      tasks.length = 0;
      if (root) {
        root.classList.remove("is-on", "is-done", "is-err", "is-fold");
        pan?.setAttribute("aria-hidden", "true");
        if (hd) hd.tabIndex = -1;
        if (ul) ul.innerHTML = "";
      }
    }

    function showPanel() {
      ensureDom();
      cancelHide();
      if (!isVisible) {
        isVisible = true;
        root.classList.add("is-on");
        root.classList.remove("is-fold");
        pan.setAttribute("aria-hidden", "false");
        hd.tabIndex = 0;
        hd.setAttribute("aria-expanded", "true");
      }
    }

    function buildRow(task) {
      ensureDom();
      const li = rootDoc.createElement("li");
      li.className = "u075-f";
      li.innerHTML = `
        <span class="u075-ic" style="--c:${task.color}" aria-hidden="true">${task.badge}</span>
        <span class="u075-fx">
          <b><span></span><small>0%</small></b>
          <span class="u075-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></span>
        </span>
        <span class="u075-st"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M4 9.4l3.2 3.2L14 5.6" /></svg></span>
      `;
      li.querySelector("b span").textContent = task.label;
      li.querySelector(".u075-bar").setAttribute("aria-label", `${task.label} 진행률`);
      ul.append(li);
      task.li = li;
    }

    function attachRetryButton(task) {
      if (!task.li || typeof task.retry !== "function") return;
      const st = task.li.querySelector(".u075-st");
      const btn = rootDoc.createElement("button");
      btn.type = "button";
      btn.className = "u075-retry";
      btn.setAttribute("aria-label", `${task.label} 다시 시도`);
      btn.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.5v2.5h-2.5"/></svg>';
      st.innerHTML = "";
      st.append(btn);
      btn.addEventListener("click", () => {
        task.state = "up";
        task.p = 0.08;
        task.startedAt = global.performance?.now?.() || Date.now();
        task.li.classList.remove("bad", "ok");
        st.innerHTML = '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M4 9.4l3.2 3.2L14 5.6" /></svg>';
        startLoop();
        Promise.resolve().then(() => task.retry()).then(
          () => completeTask(task),
          () => failTask(task)
        );
      });
    }

    function paint() {
      const visibleTasks = tasks.filter((t) => t.shown);
      if (!visibleTasks.length) return;
      let sum = 0;
      let active = 0;
      let ok = 0;
      let bad = 0;
      let hasUpload = false;

      visibleTasks.forEach((task) => {
        sum += task.p;
        if (task.kind === "upload") hasUpload = true;
        if (task.state === "up") active += 1;
        else if (task.state === "ok") ok += 1;
        else if (task.state === "bad") bad += 1;

        if (!task.li) buildRow(task);
        const pct = Math.round(task.p * 100);
        const bar = task.li.querySelector(".u075-bar");
        bar.style.setProperty("--p", task.p.toFixed(3));
        bar.setAttribute("aria-valuenow", String(pct));
        task.li.querySelector("b small").textContent =
          task.state === "bad" ? `실패 · ${pct}%`
            : task.state === "ok" ? (task.doneLabel || "완료")
              : `${pct}%`;
      });

      const overall = sum / visibleTasks.length;
      ring.style.setProperty("--p", overall.toFixed(3));
      const allDone = ok === visibleTasks.length;
      root.classList.toggle("is-done", allDone);
      root.classList.toggle("is-err", !active && bad > 0);
      closeBtn.hidden = active > 0;

      if (allDone) {
        hb.textContent = hasUpload
          ? `파일 ${ok}개를 올렸어요`
          : (ok === 1 ? `${visibleTasks[0].label} 완료` : `작업 ${ok}건을 완료했어요`);
        hs.textContent = "100% · 완료됨";
      } else if (active > 0) {
        const activeTask = visibleTasks.find((t) => t.state === "up");
        const nowMs = global.performance?.now?.() || Date.now();
        const elapsedMs = activeTask ? nowMs - (activeTask.startedAt || nowMs) : 0;
        hb.textContent = hasUpload
          ? `파일 ${active}개 올리는 중`
          : (active === 1 ? `${activeTask.label}` : `작업 ${active}건 처리 중`);
        const phaseText = !hasUpload && elapsedMs > 4000 ? "서버 응답 대기 중" : "진행 중";
        hs.textContent = `${Math.round(overall * 100)}% · ${phaseText}`;
      } else if (bad > 0) {
        hb.textContent = `${bad}건을 완료하지 못했어요`;
        hs.textContent = "다시 시도하거나 닫을 수 있어요";
      }
    }

    function maybeScheduleHide() {
      cancelHide();
      const visibleTasks = tasks.filter((t) => t.shown);
      if (!visibleTasks.length) return;
      const anyActive = visibleTasks.some((t) => t.state === "up");
      const anyBad = visibleTasks.some((t) => t.state === "bad");
      if (anyActive || anyBad || isHovered) return;
      hideTimer = global.setTimeout(() => dismiss(), prefersReducedMotion() ? 650 : 1150);
    }

    function loop(now) {
      if (!root?.isConnected) {
        rafId = 0;
        return;
      }
      const dt = Math.min(64, Math.max(0, now - lastTick)) / 1000;
      lastTick = now;
      let anyActive = false;
      tasks.forEach((task) => {
        if (!task.shown || task.state !== "up") return;
        anyActive = true;
        if (task.manualProgress) return;
        // Smooth two-stage asymptotic progress (avoids racing to 90% and freezing)
        if (task.p < 0.82) {
          const speed = task.kind === "upload" ? 0.45 : 0.42;
          task.p = Math.min(0.82, task.p + (0.82 - task.p) * dt * speed);
        } else if (task.p < 0.95) {
          task.p = Math.min(0.95, task.p + (0.95 - task.p) * dt * 0.08);
        }
      });
      paint();
      if (anyActive && global.requestAnimationFrame) {
        rafId = global.requestAnimationFrame(loop);
      } else {
        rafId = 0;
      }
    }

    function startLoop() {
      if (rafId || !global.requestAnimationFrame) {
        paint();
        return;
      }
      lastTick = global.performance?.now?.() || Date.now();
      rafId = global.requestAnimationFrame(loop);
    }

    function revealTask(task) {
      if (task.shown || task.settledBeforeReveal) return;
      task.shown = true;
      showPanel();
      if (!task.li) buildRow(task);
      paint();
      startLoop();
    }

    function completeTask(task, doneLabel) {
      if (task.revealTimer) {
        global.clearTimeout(task.revealTimer);
        task.revealTimer = null;
      }
      if (!task.shown) {
        task.settledBeforeReveal = true;
        const idx = tasks.indexOf(task);
        if (idx >= 0) tasks.splice(idx, 1);
        return;
      }
      task.state = "ok";
      task.p = 1;
      if (doneLabel) task.doneLabel = doneLabel;
      task.li?.classList.remove("bad");
      task.li?.classList.add("ok");
      paint();
      maybeScheduleHide();
    }

    function failTask(task) {
      if (task.revealTimer) {
        global.clearTimeout(task.revealTimer);
        task.revealTimer = null;
      }
      if (!task.shown) {
        if (task.kind === "upload") {
          revealTask(task);
        } else {
          task.settledBeforeReveal = true;
          const idx = tasks.indexOf(task);
          if (idx >= 0) tasks.splice(idx, 1);
          return;
        }
      }
      task.state = "bad";
      task.li?.classList.remove("ok");
      task.li?.classList.add("bad");
      attachRetryButton(task);
      paint();
    }

    function track(options = {}) {
      // Clear finished old tasks before starting a fresh wave
      if (tasks.length && tasks.every((t) => t.state !== "up")) {
        tasks.length = 0;
        if (ul) ul.innerHTML = "";
        root?.classList.remove("is-done", "is-err");
      }

      // Avoid duplicate active rows for the same heavy load action
      if (options.kind === "load" && options.action) {
        const existing = tasks.find((t) => t.action === options.action && t.state === "up");
        if (existing) {
          return {
            done: (doneLabel) => completeTask(existing, doneLabel),
            fail: () => failTask(existing),
            setProgress: (ratio) => {
              if (existing.state !== "up") return;
              existing.manualProgress = true;
              existing.p = Math.max(existing.p, Math.min(0.98, Number(ratio) || 0));
              if (existing.shown) paint();
            }
          };
        }
      }

      const task = {
        id: nextId++,
        action: options.action || "",
        label: options.label || "처리 중",
        badge: options.badge || "SYNC",
        kind: options.kind || "load",
        color: options.color || "linear-gradient(140deg,#3D8BFF,#2563EB)",
        doneLabel: options.doneLabel || "완료",
        retry: typeof options.retry === "function" ? options.retry : null,
        p: 0.08,
        manualProgress: false,
        startedAt: global.performance?.now?.() || Date.now(),
        state: "up",
        shown: false,
        settledBeforeReveal: false,
        revealTimer: null,
        li: null
      };
      tasks.push(task);

      if (options.immediate) {
        revealTask(task);
      } else {
        const delayMs = Number.isFinite(options.delayMs) ? options.delayMs : HEAVY_LOAD_DELAY_MS;
        task.revealTimer = global.setTimeout(() => {
          task.revealTimer = null;
          if (task.state === "up") revealTask(task);
        }, delayMs);
      }

      return {
        done: (doneLabel) => completeTask(task, doneLabel),
        fail: () => failTask(task),
        setProgress: (ratio) => {
          if (task.state !== "up") return;
          task.manualProgress = true;
          task.p = Math.max(task.p, Math.min(0.98, Number(ratio) || 0));
          if (task.shown) paint();
        }
      };
    }

    function reportProgress(action, ratio) {
      if (!action) return;
      const target = [...tasks].reverse().find((t) => t.action === action && t.state === "up");
      if (!target) return;
      target.manualProgress = true;
      target.p = Math.max(target.p, Math.min(0.98, Number(ratio) || 0));
      if (target.shown) paint();
    }

    return { track, reportProgress, dismiss, isVisible: () => isVisible };
  }

  let sharedTray = null;
  function getTray() {
    if (!sharedTray && global.document) {
      sharedTray = createTray(global.document);
    }
    return sharedTray;
  }

  function wrapFn(obj, methodName, actionIndex, payloadIndex) {
    if (!obj || typeof obj[methodName] !== "function" || obj[methodName].__u075Wrapped) return;
    const original = obj[methodName];
    const wrapped = function wrappedWithU075(...args) {
      const action = args[actionIndex];
      const payload = args[payloadIndex];
      const meta = describeAction(action, payload);
      const tray = meta ? getTray() : null;
      if (!tray || !meta) {
        return original.apply(this, args);
      }
      const retry = meta.kind === "load" ? () => original.apply(this, args) : null;
      const handle = tray.track({ ...meta, action, retry });
      try {
        const res = original.apply(this, args);
        if (res && typeof res.then === "function") {
          return res.then(
            (val) => { handle.done(); return val; },
            (err) => { handle.fail(); throw err; }
          );
        }
        handle.done();
        return res;
      } catch (err) {
        handle.fail();
        throw err;
      }
    };
    wrapped.__u075Wrapped = true;
    obj[methodName] = wrapped;
  }

  function installInterceptors() {
    if (global.SeungjinDataGateway) {
      wrapFn(global.SeungjinDataGateway, "requestRead", 0, 1);
      wrapFn(global.SeungjinDataGateway, "requestMutation", 0, 1);
    }
    if (global.SeungjinAttachments) {
      wrapFn(global.SeungjinAttachments, "uploadOnce", 0, 1);
    }
  }

  if (global.document && typeof global.document.addEventListener === "function") {
    installInterceptors();
    if (global.document.readyState === "loading") {
      global.document.addEventListener("DOMContentLoaded", installInterceptors, { once: true });
    }
  }

  global.SeungjinActivityU075 = {
    describeAction,
    createTray,
    getTray,
    installInterceptors,
    reportProgress: (action, ratio) => sharedTray?.reportProgress?.(action, ratio),
    track: (opts) => getTray()?.track(opts) || { done() {}, fail() {}, setProgress() {} }
  };
})(typeof window !== "undefined" ? window : globalThis);
