/*
 * Seungjin Mobile UI — Lucian UX/UI Prompt Micro-Interactions (DEV)
 * Inspired by https://lucianlabs.dev/uxui-prompt/ (MIT)
 * Progressive enhancement layer — preserves all mobile.js handlers, state & ARIA.
 */
(function initSeungjinMobileLucian() {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return;
  }

  const prefersReducedMotion = () =>
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);

  function restartAnimationClass(element, className) {
    if (!element || prefersReducedMotion()) {
      return;
    }
    element.classList.remove(className);
    void element.offsetWidth;
    element.classList.add(className);
  }

  /* 1. #039 / #041 Sliding Active Pill on Bottom Navigation */
  function setupSlidingBottomNav() {
    const nav = document.getElementById("bottomNav");
    if (!nav) return;

    let pill = nav.querySelector(".lucian-nav-pill");
    if (!pill) {
      pill = document.createElement("span");
      pill.className = "lucian-nav-pill";
      pill.setAttribute("aria-hidden", "true");
      nav.append(pill);
    }

    let initialized = false;
    const syncPill = (instant = false) => {
      if (nav.hidden) {
        initialized = false;
        return;
      }
      const active = nav.querySelector("button.active");
      if (!active) {
        pill.style.opacity = "0";
        return;
      }
      const x = active.offsetLeft;
      const w = active.offsetWidth;
      if (!w) return;
      if (instant || !initialized || prefersReducedMotion()) {
        pill.style.transition = "none";
        pill.style.setProperty("--pill-x", `${x}px`);
        pill.style.setProperty("--pill-w", `${w}px`);
        pill.style.opacity = "1";
        void pill.offsetWidth;
        pill.style.transition = "";
        initialized = true;
      } else {
        pill.style.opacity = "1";
        pill.style.setProperty("--pill-x", `${x}px`);
        pill.style.setProperty("--pill-w", `${w}px`);
      }
    };

    const observer = new MutationObserver(() => {
      window.requestAnimationFrame(() => syncPill(false));
    });
    observer.observe(nav, {
      attributes: true,
      subtree: true,
      attributeFilter: ["class", "hidden"]
    });
    window.addEventListener("resize", () => syncPill(true));
    window.requestAnimationFrame(() => syncPill(true));
  }

  /* 2. #013 Elastic Stretch Switch on 완료 박스 Toggle */
  function setupStretchToggle() {
    const toggle = document.getElementById("showCompletedShippingToggle");
    if (!toggle) return;
    let timer = 0;
    const triggerStretch = () => {
      if (prefersReducedMotion()) return;
      toggle.classList.add("u013-stretch");
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        toggle.classList.remove("u013-stretch");
      }, 170);
    };
    toggle.addEventListener("click", triggerStretch);
  }

  /* 3. #426 Odometer Stat Roll Micro-Animation on Totals & Counts */
  function setupOdometerStats() {
    const ids = [
      "mobileShippingBoxTotal",
      "mobileShippingQuantityTotal",
      "mobileShippingCount",
      "inventoryMoveCount"
    ];
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      let previous = el.textContent;
      const observer = new MutationObserver(() => {
        const next = el.textContent;
        if (next === previous) return;
        previous = next;
        restartAnimationClass(el, "lucian-stat-roll");
      });
      observer.observe(el, { childList: true, characterData: true, subtree: true });
    });
  }

  /* 4. #085 Pull-to-Refresh + Staggered Card Reveal + #092 Filter Reset */
  function setupListPanelEnhancements({ panelId, refreshButtonId, searchInputId }) {
    const panel = document.getElementById(panelId);
    const refreshButton = document.getElementById(refreshButtonId);
    const searchInput = document.getElementById(searchInputId);
    const shell = panel?.closest(".scroll-veil-shell");
    if (!panel || !shell) return;

    // Inject #085 Pull-to-Refresh circular SVG indicator
    let indicator = shell.querySelector(".lucian-ptr-indicator");
    if (!indicator) {
      indicator = document.createElement("div");
      indicator.className = "lucian-ptr-indicator";
      indicator.setAttribute("aria-hidden", "true");
      indicator.innerHTML =
        '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5" transform="rotate(-90 12 12)"></circle></svg>';
      shell.prepend(indicator);
    }
    const ring = indicator.querySelector("svg");

    let startY = 0;
    let startX = 0;
    let pulling = false;
    let pull = 0;
    let loading = false;
    let loadingTimer = 0;
    const THRESHOLD = 54;

    const resetPtr = () => {
      pull = 0;
      pulling = false;
      indicator.classList.remove("is-ready", "is-loading");
      indicator.classList.add("is-release");
      panel.classList.add("lucian-ptr-list-release");
      indicator.style.opacity = "0";
      indicator.style.transform = "translateY(-44px) scale(0.85)";
      if (ring) ring.style.strokeDashoffset = "56";
      panel.style.transform = "";
      window.setTimeout(() => {
        indicator.classList.remove("is-release");
        panel.classList.remove("lucian-ptr-list-release");
      }, 460);
    };

    if (refreshButton) {
      const btnObs = new MutationObserver(() => {
        if (loading && !refreshButton.classList.contains("is-loading")) {
          loading = false;
          window.clearTimeout(loadingTimer);
          resetPtr();
        }
      });
      btnObs.observe(refreshButton, { attributes: true, attributeFilter: ["class"] });
    }

    panel.addEventListener(
      "touchstart",
      (event) => {
        if (loading || event.touches.length !== 1 || panel.scrollTop > 2) return;
        startY = event.touches[0].clientY;
        startX = event.touches[0].clientX;
        pulling = true;
        pull = 0;
        indicator.classList.remove("is-release");
        panel.classList.remove("lucian-ptr-list-release");
      },
      { passive: true }
    );

    panel.addEventListener(
      "touchmove",
      (event) => {
        if (!pulling || loading || event.touches.length !== 1) return;
        if (panel.scrollTop > 2) {
          pulling = false;
          return;
        }
        const dy = event.touches[0].clientY - startY;
        const dx = Math.abs(event.touches[0].clientX - startX);
        if (dy <= 6 || dx > dy) {
          if (pull > 0) resetPtr();
          return;
        }
        // #085 exponential rubber-band damping
        pull = 84 * (1 - Math.exp(-(dy - 6) / 120));
        const progress = Math.min(1, pull / THRESHOLD);
        indicator.style.opacity = String(Math.min(1, pull / 22));
        indicator.style.transform = `translateY(${Math.min(pull, 68) - 40}px) rotate(${pull * 3.2}deg) scale(${0.86 + progress * 0.14})`;
        if (ring) {
          ring.style.strokeDashoffset = String(56 - progress * 44);
        }
        indicator.classList.toggle("is-ready", pull >= THRESHOLD);
        if (!prefersReducedMotion()) {
          panel.style.transform = `translateY(${Math.round(pull * 0.65)}px)`;
        }
      },
      { passive: true }
    );

    const finishTouch = () => {
      if (!pulling) return;
      pulling = false;
      if (pull >= THRESHOLD && refreshButton && !refreshButton.disabled) {
        loading = true;
        indicator.classList.remove("is-ready");
        indicator.classList.add("is-loading");
        panel.classList.add("lucian-ptr-list-release");
        panel.style.transform = "";
        refreshButton.click();
        window.clearTimeout(loadingTimer);
        loadingTimer = window.setTimeout(() => {
          loading = false;
          resetPtr();
        }, 1600);
      } else if (pull > 0) {
        resetPtr();
      }
    };

    panel.addEventListener("touchend", finishTouch, { passive: true });
    panel.addEventListener("touchcancel", finishTouch, { passive: true });

    // Staggered card entrance + #092 Filter-Reset Empty State
    const panelObserver = new MutationObserver(() => {
      const cards = panel.querySelectorAll(".shipping-product-card");
      if (cards.length && !prefersReducedMotion()) {
        cards.forEach((card, index) => {
          if (index < 6 && !card.dataset.lucianEntered) {
            card.dataset.lucianEntered = "1";
            card.style.setProperty("--lucian-i", String(index));
            card.classList.add("lucian-card-fresh");
          }
        });
      }

      const emptyBox = panel.querySelector(".empty-state > div");
      const query = searchInput?.value?.trim() || "";
      if (emptyBox && query && !emptyBox.querySelector(".lucian-reset-filter-btn")) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "lucian-reset-filter-btn";
        btn.textContent = "검색어 초기화";
        btn.addEventListener("click", () => {
          if (!searchInput) return;
          searchInput.value = "";
          searchInput.dispatchEvent(new Event("input", { bubbles: true }));
          searchInput.focus();
        });
        const actionsRow = emptyBox.querySelector(".empty-shipping-actions");
        (actionsRow || emptyBox).appendChild(btn);
      }
    });
    panelObserver.observe(panel, { childList: true });
  }

  /* 5. #336 Spring Drag-to-Dismiss Bottom Sheets + Underlying Screen Scale */
  function setupSpringBottomSheets() {
    const sheets = [
      {
        backdropId: "confirmModal",
        sheetSelector: ".mobile-action-dialog",
        headerSelector: ".action-dialog-header",
        closeId: "closeConfirmButton"
      },
      {
        backdropId: "shippingQuantityModal",
        sheetSelector: ".mobile-quantity-editor",
        headerSelector: ".quantity-editor-header",
        closeId: "closeShippingQuantityButton"
      },
      {
        backdropId: "shippingBoxPickerModal",
        sheetSelector: ".mobile-box-picker",
        headerSelector: ".box-picker-header",
        closeId: "closeShippingBoxPickerButton"
      },
      {
        backdropId: "manualShippingModal",
        sheetSelector: ".manual-shipping-picker",
        headerSelector: ".box-picker-header",
        closeId: "closeManualShippingButton"
      }
    ];

    const syncOpenState = () => {
      const anyOpen = sheets.some((cfg) => {
        const el = document.getElementById(cfg.backdropId);
        return el && !el.hidden;
      });
      document.body.classList.toggle("lucian-sheet-open", anyOpen);
    };

    sheets.forEach((cfg) => {
      const backdrop = document.getElementById(cfg.backdropId);
      const sheet = backdrop?.querySelector(cfg.sheetSelector);
      const header = sheet?.querySelector(cfg.headerSelector);
      if (!backdrop || !sheet || !header) return;

      let grabber = sheet.querySelector(".lucian-sheet-grabber");
      if (!grabber) {
        grabber = document.createElement("div");
        grabber.className = "lucian-sheet-grabber";
        grabber.setAttribute("aria-hidden", "true");
        sheet.prepend(grabber);
      }

      const obs = new MutationObserver(() => {
        if (!backdrop.hidden) {
          sheet.style.transform = "";
          sheet.style.transition = "";
          backdrop.style.backgroundColor = "";
        }
        syncOpenState();
      });
      obs.observe(backdrop, { attributes: true, attributeFilter: ["hidden"] });

      let dragging = false;
      let startY = 0;
      let currentY = 0;
      let samples = [];

      const onPointerDown = (event) => {
        if (event.target.closest("button, input, select, a")) return;
        dragging = true;
        startY = event.clientY;
        currentY = 0;
        samples = [[performance.now(), event.clientY]];
        sheet.style.transition = "none";
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch (_err) {
          // Ignore pointer capture errors on synthetic events.
        }
      };

      const onPointerMove = (event) => {
        if (!dragging) return;
        const rawDy = event.clientY - startY;
        // #336 rubber-band resistance upward, 1:1 follow downward
        currentY = rawDy < 0 ? -Math.min(28, Math.pow(-rawDy, 0.72)) : rawDy;
        sheet.style.transform = `translateY(${currentY}px)`;
        samples.push([performance.now(), event.clientY]);
        if (samples.length > 6) samples.shift();
      };

      const onPointerUp = () => {
        if (!dragging) return;
        dragging = false;
        let velocityY = 0;
        if (samples.length >= 2) {
          const first = samples[0];
          const last = samples[samples.length - 1];
          const dt = (last[0] - first[0]) / 1000;
          if (dt > 0.005) {
            velocityY = (last[1] - first[1]) / dt;
          }
        }
        const shouldClose = currentY > 86 || (velocityY > 520 && currentY > 28);
        if (shouldClose) {
          sheet.style.transition = "transform 0.24s cubic-bezier(0.2, 0.8, 0.2, 1)";
          sheet.style.transform = "translateY(100%)";
          window.setTimeout(() => {
            const closeBtn = document.getElementById(cfg.closeId);
            closeBtn?.click();
            sheet.style.transition = "";
            sheet.style.transform = "";
          }, 180);
        } else {
          sheet.style.transition = "transform 0.44s cubic-bezier(0.34, 1.45, 0.64, 1)";
          sheet.style.transform = "";
          window.setTimeout(() => {
            sheet.style.transition = "";
          }, 450);
        }
      };

      [grabber, header].forEach((handle) => {
        handle.addEventListener("pointerdown", onPointerDown);
        handle.addEventListener("pointermove", onPointerMove);
        handle.addEventListener("pointerup", onPointerUp);
        handle.addEventListener("pointercancel", onPointerUp);
      });
    });

    syncOpenState();
  }

  /* 6. #018 Rolling Quantity Stepper & Limit-Hit Shake */
  function setupOdometerQuantityStepper() {
    const decBtn = document.getElementById("decreaseShippingQuantityButton");
    const incBtn = document.getElementById("increaseShippingQuantityButton");
    const input = document.getElementById("shippingQuantityInput");
    const stepper = input?.closest(".quantity-editor-stepper");
    if (!decBtn || !incBtn || !input || !stepper) return;

    let beforeValue = Number(input.value || 0);
    const snapshot = () => {
      beforeValue = Number(input.value || 0);
    };

    decBtn.addEventListener("pointerdown", snapshot);
    incBtn.addEventListener("pointerdown", snapshot);

    decBtn.addEventListener("click", () => {
      const after = Number(input.value || 0);
      if (after >= beforeValue || after <= 1 && beforeValue <= 1) {
        restartAnimationClass(stepper, "u018-shake");
      } else {
        input.classList.remove("u018-bump-up");
        restartAnimationClass(input, "u018-bump-down");
      }
    });

    incBtn.addEventListener("click", () => {
      const after = Number(input.value || 0);
      if (after <= beforeValue) {
        restartAnimationClass(stepper, "u018-shake");
      } else {
        input.classList.remove("u018-bump-down");
        restartAnimationClass(input, "u018-bump-up");
      }
    });
  }

  /* 7. #062 Login Card Error Wobble & CapsLock Indicator */
  function setupLoginCardFeedback() {
    const form = document.getElementById("mobileLoginForm");
    const message = document.getElementById("mobileLoginMessage");
    const passwordInput = document.getElementById("mobilePassword");
    if (!form || !message || form.classList.contains("u403-form")) return;

    const msgObserver = new MutationObserver(() => {
      if (message.classList.contains("error") && message.textContent.trim()) {
        restartAnimationClass(form, "u062-shake");
      }
    });
    msgObserver.observe(message, {
      attributes: true,
      childList: true,
      characterData: true,
      subtree: true
    });

    if (passwordInput) {
      const label = document.querySelector('label[for="mobilePassword"]');
      let capsBadge = null;
      const updateCaps = (event) => {
        if (!label || typeof event.getModifierState !== "function") return;
        const on = event.getModifierState("CapsLock");
        if (on && !capsBadge) {
          capsBadge = document.createElement("span");
          capsBadge.className = "lucian-caps-badge";
          capsBadge.textContent = "CapsLock 켜짐";
          label.appendChild(capsBadge);
        } else if (!on && capsBadge) {
          capsBadge.remove();
          capsBadge = null;
        }
      };
      passwordInput.addEventListener("keydown", updateCaps);
      passwordInput.addEventListener("keyup", updateCaps);
      passwordInput.addEventListener("blur", () => {
        capsBadge?.remove();
        capsBadge = null;
      });
    }
  }

  /* 8. #070 / #435 Smart Toast Tone Detection & Horizontal Swipe-to-Dismiss */
  function setupToastSwipe() {
    const toast = document.getElementById("mobileToast");
    if (!toast) return;

    const classifyTone = (text) => {
      if (/(실패|오류|없습니다|불가|초과|입력해|잘못|일치하지)/.test(text)) return "error";
      if (/(취소|주의|확인해|잠시)/.test(text)) return "warn";
      return "ok";
    };

    const obs = new MutationObserver(() => {
      const tone = classifyTone(toast.textContent || "");
      if (toast.dataset.lucianTone !== tone) toast.dataset.lucianTone = tone;
      if (!toast.classList.contains("show")) {
        toast.style.setProperty("--toast-dx", "0px");
        toast.style.opacity = "";
      }
    });
    obs.observe(toast, {
      attributes: true,
      attributeFilter: ["class"],
      childList: true,
      characterData: true,
      subtree: true
    });

    let swiping = false;
    let startX = 0;
    let dx = 0;

    toast.addEventListener("pointerdown", (event) => {
      if (!toast.classList.contains("show")) return;
      swiping = true;
      startX = event.clientX;
      dx = 0;
      toast.style.transition = "none";
      try {
        toast.setPointerCapture(event.pointerId);
      } catch (_err) {
        // Ignore capture failure.
      }
    });

    toast.addEventListener("pointermove", (event) => {
      if (!swiping) return;
      dx = event.clientX - startX;
      toast.style.setProperty("--toast-dx", `${dx}px`);
      toast.style.opacity = String(Math.max(0.2, 1 - Math.abs(dx) / 180));
    });

    const endSwipe = () => {
      if (!swiping) return;
      swiping = false;
      toast.style.transition = "";
      if (Math.abs(dx) > 64) {
        toast.style.setProperty("--toast-dx", `${dx > 0 ? 280 : -280}px`);
        toast.style.opacity = "0";
        window.setTimeout(() => {
          toast.classList.remove("show");
          toast.style.setProperty("--toast-dx", "0px");
          toast.style.opacity = "";
        }, 200);
      } else {
        toast.style.setProperty("--toast-dx", "0px");
        toast.style.opacity = "";
      }
    };

    toast.addEventListener("pointerup", endSwipe);
    toast.addEventListener("pointercancel", endSwipe);
  }

  function boot() {
    document.body.classList.add("lucian-mobile");
    setupSlidingBottomNav();
    setupStretchToggle();
    setupOdometerStats();
    setupListPanelEnhancements({
      panelId: "shippingListPanel",
      refreshButtonId: "refreshShippingButton",
      searchInputId: "shippingSearchInput"
    });
    setupListPanelEnhancements({
      panelId: "inventoryMoveListPanel",
      refreshButtonId: "refreshInventoryMoveButton",
      searchInputId: "inventoryMoveSearchInput"
    });
    setupSpringBottomSheets();
    setupOdometerQuantityStepper();
    setupLoginCardFeedback();
    setupToastSwipe();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
