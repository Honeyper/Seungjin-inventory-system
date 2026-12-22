/* Lucian UX/UI Prompt #432 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#432 */
(function initSeungjinFileUploadU432(global) {
  const MAX_BYTES = 10 * 1024 * 1024;
  const EXT_COLORS = {
    pdf: "#E5484D",
    png: "#8E4EC6",
    jpg: "#0090FF",
    jpeg: "#0090FF",
    webp: "#119C72",
    gif: "#D6731E",
    heic: "#2F8FE0",
    doc: "#2B63D9",
    docx: "#2B63D9",
    zip: "#C27A12"
  };

  function prefersReducedMotion() {
    return Boolean(global.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
  }

  function formatSize(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return "1KB";
    return bytes < 1048576
      ? `${Math.max(1, Math.round(bytes / 1024))}KB`
      : `${(bytes / 1048576).toFixed(1)}MB`;
  }

  function escapeHtml(text) {
    return String(text ?? "").replace(/[&<>"]/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;"
    }[ch]));
  }

  function extractExt(name) {
    const match = /\.([a-z0-9]+)$/i.exec(String(name || ""));
    return (match ? match[1] : "img").toLowerCase();
  }

  function createInnerMarkup({ title, dragTitle, subtitle, statusId, showBrowseHint }) {
    const detail = escapeHtml(subtitle || "최대 10MB");
    const status = statusId ? `<span id="${escapeHtml(statusId)}">${detail}</span>` : detail;
    const browseHint = showBrowseHint
      ? `${statusId ? "" : "또는 "}<span class="u432-br">찾아보기</span> · `
      : "";
    return `
      <span class="u432-idle">
        <span class="u432-ar" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M12 16V5M7 9.5 12 4.5l5 5" />
            <path d="M5 15v2.5A2.5 2.5 0 0 0 7.5 20h9a2.5 2.5 0 0 0 2.5-2.5V15" />
          </svg>
        </span>
        <b>${escapeHtml(title || "파일을 여기로 끌어다 놓으세요")}</b>
        <b aria-hidden="true">${escapeHtml(dragTitle || "놓으면 바로 올라가요")}</b>
        <small>${browseHint}${status}</small>
      </span>
      <span class="u432-up" aria-hidden="true">
        <span class="u432-st">
          <svg class="u432-ring" viewBox="0 0 100 100">
            <circle class="tk" cx="50" cy="50" r="46" />
            <circle class="pg" cx="50" cy="50" r="46" />
          </svg>
          <svg class="u432-doc" viewBox="0 0 50 62">
            <path class="pp" d="M6 1h26l15 15v39a6 6 0 0 1-6 6H6a6 6 0 0 1-6-6V7a6 6 0 0 1 6-6z" />
            <path class="fd" d="M32 1v10a5 5 0 0 0 5 5h10z" />
            <rect class="ln" x="9" y="22" width="24" height="3" rx="1.5" />
            <rect class="ln" x="9" y="29" width="30" height="3" rx="1.5" />
            <rect class="tg" x="-4" y="40" width="28" height="14" rx="3.5" />
            <text x="10" y="50" text-anchor="middle">IMG</text>
          </svg>
          <span class="u432-ok">
            <svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
          </span>
        </span>
        <span class="u432-nm"></span>
      </span>
      <span class="u432-live" role="status"></span>
    `;
  }

  function enhanceZone({
    zone,
    input,
    title,
    dragTitle = "놓으면 바로 올라가요",
    subtitle = "최대 10MB",
    statusId = "",
    showBrowseHint = true,
    compact = false,
    preserveChildren = false,
    bindDrop = true,
    bindClick = false
  } = {}) {
    if (!zone || !input || zone.__seungjinU432) return null;
    zone.__seungjinU432 = true;

    zone.classList.add("ux", "u432", "u432-dz");
    if (compact) zone.classList.add("is-compact");

    const markup = createInnerMarkup({ title, dragTitle, subtitle, statusId, showBrowseHint });
    if (preserveChildren) {
      const oldContent = zone.querySelector(".upload-tile-content");
      if (oldContent) oldContent.remove();
      zone.insertAdjacentHTML("beforeend", markup);
    } else {
      zone.innerHTML = markup;
    }

    const ring = zone.querySelector(".u432-ring .pg");
    const nm = zone.querySelector(".u432-nm");
    const tag = zone.querySelector(".u432-doc .tg");
    const tagT = zone.querySelector(".u432-doc text");
    const live = zone.querySelector(".u432-live");

    let rafId = 0;
    let timers = [];

    function clearTimers() {
      if (rafId && global.cancelAnimationFrame) {
        global.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      timers.forEach((id) => global.clearTimeout(id));
      timers = [];
    }

    function later(fn, ms) {
      timers.push(global.setTimeout(() => {
        if (zone.isConnected) fn();
      }, ms));
    }

    function playUpload(fileList) {
      const files = Array.from(fileList || []).filter(Boolean);
      if (!files.length) {
        clearTimers();
        zone.classList.remove("is-up", "is-done", "is-out", "is-err", "is-drag");
        return;
      }
      clearTimers();

      const first = files[0];
      const ext = extractExt(first.name);
      const rm = prefersReducedMotion();
      const tooBig = files.some((f) => f.size > MAX_BYTES);
      const totalSize = files.reduce((sum, f) => sum + (f.size || 0), 0);
      const displayName = files.length > 1 ? `${first.name} 외 ${files.length - 1}장` : first.name;

      tag?.style.setProperty("--c", EXT_COLORS[ext] || "#2563EB");
      if (tagT) tagT.textContent = ext.slice(0, 4).toUpperCase();

      zone.classList.remove("is-done", "is-out", "is-err", "is-drag", "is-dragging");
      void zone.offsetWidth;
      zone.classList.add("is-up");
      if (ring) ring.style.strokeDashoffset = "289";
      if (nm) nm.innerHTML = `${escapeHtml(displayName)} <small>· 0%</small>`;

      const startAt = (global.performance?.now?.() || Date.now()) + (rm ? 0 : 60);
      const dur = rm ? 80 : 340;

      function step(now) {
        if (!zone.isConnected) return;
        const k = Math.max(0, Math.min(1, (now - startAt) / dur));
        let e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        if (tooBig) e = Math.min(e, 0.18);
        if (ring) ring.style.strokeDashoffset = (289 * (1 - e)).toFixed(1);
        const sm = nm?.querySelector("small");
        if (sm) sm.textContent = `· ${Math.round(e * 100)}%`;
        if (k < 1 && global.requestAnimationFrame) {
          rafId = global.requestAnimationFrame(step);
          return;
        }
        if (tooBig) {
          zone.classList.add("is-err");
          if (sm) sm.textContent = "· 10MB가 넘어요";
          if (live) live.textContent = "10MB가 넘어요";
        } else {
          zone.classList.add("is-done");
          if (sm) sm.textContent = `· ${formatSize(totalSize)}`;
          if (live) live.textContent = `${displayName} 준비 완료`;
        }
        later(() => {
          zone.classList.add("is-out");
          later(() => {
            zone.classList.remove("is-up", "is-done", "is-out", "is-err");
          }, rm ? 50 : 220);
        }, rm ? 220 : 420);
      }

      if (global.requestAnimationFrame) {
        rafId = global.requestAnimationFrame(step);
      } else {
        step(startAt + dur);
      }
    }

    input.addEventListener("change", () => {
      if (input.files && input.files.length) {
        playUpload(input.files);
      } else {
        clearTimers();
        zone.classList.remove("is-up", "is-done", "is-out", "is-err");
      }
    });

    if (bindClick) {
      zone.addEventListener("click", (event) => {
        if (event.target === input) return;
        input.click();
      });
      zone.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          input.click();
        }
      });
    }

    let dragDepth = 0;
    zone.addEventListener("dragenter", (event) => {
      if (!event.dataTransfer?.types?.includes?.("Files")) return;
      event.preventDefault();
      dragDepth += 1;
      zone.classList.add("is-drag");
    });
    zone.addEventListener("dragover", (event) => {
      if (!event.dataTransfer?.types?.includes?.("Files")) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
      zone.classList.add("is-drag");
    });
    zone.addEventListener("dragleave", () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (!dragDepth) zone.classList.remove("is-drag");
    });
    zone.addEventListener("drop", (event) => {
      dragDepth = 0;
      zone.classList.remove("is-drag");
      if (!bindDrop) return;
      if (!event.dataTransfer?.files?.length) return;
      event.preventDefault();
      const dropped = Array.from(event.dataTransfer.files);
      const selected = input.multiple ? dropped : dropped.slice(0, 1);
      try {
        const dt = new DataTransfer();
        selected.forEach((f) => dt.items.add(f));
        input.files = dt.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      } catch (_) {
        playUpload(selected);
      }
    });

    return { playUpload };
  }

  function enhanceStaticAdminZones(rootDoc = global.document) {
    if (!rootDoc) return;

    // 1. 입고 등록 — 거래명세서 (already bound by bindFileDropZone in admin.js)
    const invoiceBtn = rootDoc.querySelector("#inboundInvoiceUploadButton");
    const invoiceInput = rootDoc.querySelector("#inboundInvoiceFile");
    if (invoiceBtn && invoiceInput) {
      enhanceZone({
        zone: invoiceBtn,
        input: invoiceInput,
        title: "거래명세서 등록",
        subtitle: "이미지 1장 · 최대 10MB",
        showBrowseHint: false,
        compact: true,
        preserveChildren: true,
        bindDrop: false
      });
    }

    // 2. 입고 등록 — 불량 사진 (already bound by bindFileDropZone in admin.js)
    const defectBtn = rootDoc.querySelector("#inboundDefectUploadButton");
    const defectInput = rootDoc.querySelector("#inboundDefectFiles");
    if (defectBtn && defectInput) {
      enhanceZone({
        zone: defectBtn,
        input: defectInput,
        title: "불량 사진 등록",
        subtitle: "여러 장 가능 · 최대 10MB",
        showBrowseHint: false,
        compact: true,
        preserveChildren: true,
        bindDrop: false
      });
    }

    // 3. 출고 검수 모달 — 불량 사진
    const inspBtn = rootDoc.querySelector("#shippingInspectionPhotoButton");
    const inspInput = rootDoc.querySelector("#shippingInspectionDefectFiles");
    if (inspBtn && inspInput) {
      enhanceZone({
        zone: inspBtn,
        input: inspInput,
        title: "사진 선택 또는 끌어놓기",
        subtitle: "여러 장 가능 · 장당 최대 10MB",
        showBrowseHint: false,
        statusId: "shippingInspectionPhotoName",
        compact: true,
        preserveChildren: false,
        bindDrop: true
      });
    }

    // 4. 출고 완료 모달 — 불량 사진
    const compBtn = rootDoc.querySelector("#shippingCompletionPhotoButton");
    const compInput = rootDoc.querySelector("#shippingCompletionDefectFiles");
    if (compBtn && compInput) {
      enhanceZone({
        zone: compBtn,
        input: compInput,
        title: "사진 선택 또는 끌어놓기",
        subtitle: "여러 장 가능 · 장당 최대 10MB",
        showBrowseHint: false,
        statusId: "shippingCompletionPhotoName",
        compact: true,
        preserveChildren: false,
        bindDrop: true
      });
    }

    // 5. 제품 등록/수정 모달 — 제품 이미지 드롭존
    const prodZone = rootDoc.querySelector("#productImageU432Zone");
    const prodInput = rootDoc.querySelector("#productImageFile");
    if (prodZone && prodInput) {
      enhanceZone({
        zone: prodZone,
        input: prodInput,
        title: "제품 이미지를 끌어다 놓으세요",
        subtitle: "최대 10장 · 파일당 10MB",
        compact: true,
        preserveChildren: false,
        bindDrop: false,
        bindClick: true
      });
    }
  }

  if (global.document && typeof global.document.addEventListener === "function") {
    if (global.document.readyState === "loading") {
      global.document.addEventListener("DOMContentLoaded", () => enhanceStaticAdminZones(global.document), { once: true });
    } else {
      enhanceStaticAdminZones(global.document);
    }
  }

  global.SeungjinFileUploadU432 = {
    MAX_BYTES,
    EXT_COLORS,
    formatSize,
    extractExt,
    enhanceZone,
    enhanceStaticAdminZones
  };
})(typeof window !== "undefined" ? window : globalThis);
