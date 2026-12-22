/* Lucian UX/UI Prompt #431 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#431 */
(function initSeungjinDatePickerU431(global) {
  const MONTHS = ["1월", "2월", "3월", "4월", "5월", "6월", "7월", "8월", "9월", "10월", "11월", "12월"];
  const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
  const WEEKDAYS_FULL = ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"];
  const SEOUL_TODAY_FORMAT = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });

  function prefersReducedMotion() {
    return Boolean(global.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
  }

  function todayIso() {
    const parts = Object.fromEntries(
      SEOUL_TODAY_FORMAT.formatToParts().map(({ type, value }) => [type, value])
    );
    return `${parts.year}-${parts.month}-${parts.day}`;
  }

  function parseIso(value) {
    const match = String(value || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(year, month - 1, day);
    if (
      date.getFullYear() !== year
      || date.getMonth() !== month - 1
      || date.getDate() !== day
    ) {
      return null;
    }
    return date;
  }

  function formatIso(date) {
    if (!date) return "";
    const year = String(date.getFullYear()).padStart(4, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function dayKey(date) {
    return date.getFullYear() * 10000 + date.getMonth() * 100 + date.getDate();
  }

  function monthKey(date) {
    return date.getFullYear() * 12 + date.getMonth();
  }

  function formatHeader(date) {
    return `${date.getFullYear()}년 ${MONTHS[date.getMonth()]}`;
  }

  function formatAria(date, isToday) {
    return `${date.getFullYear()}년 ${MONTHS[date.getMonth()]} ${date.getDate()}일 ${WEEKDAYS_FULL[date.getDay()]}${isToday ? ", 오늘" : ""}`;
  }

  function clampDate(date, minDate, maxDate) {
    if (minDate && dayKey(date) < dayKey(minDate)) return new Date(minDate.getFullYear(), minDate.getMonth(), minDate.getDate());
    if (maxDate && dayKey(date) > dayKey(maxDate)) return new Date(maxDate.getFullYear(), maxDate.getMonth(), maxDate.getDate());
    return date;
  }

  function createCalendarMarkup(options = {}) {
    const showClear = Boolean(options.allowClear);
    const showClose = options.showClose !== false;
    return `
      <div class="u431-c">
        <div class="u431-hd">
          <b aria-live="polite"></b>
          <button type="button" class="u431-nav" data-u431-nav="-1" aria-label="이전 달">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 6-6 6 6 6"/></svg>
          </button>
          <button type="button" class="u431-nav" data-u431-nav="1" aria-label="다음 달">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 6 6 6-6 6"/></svg>
          </button>
        </div>
        <div class="u431-wk" aria-hidden="true">${WEEKDAYS.map((w) => `<span>${w}</span>`).join("")}</div>
        <div class="u431-gw">
          <i class="u431-sel" aria-hidden="true"></i>
          <div class="u431-g" role="grid" aria-label="날짜"></div>
        </div>
        <div class="u431-ft">
          <button type="button" class="u431-act is-today" data-u431-today>오늘</button>
          <span class="u431-ft-r">
            ${showClear ? '<button type="button" class="u431-act" data-u431-clear>지우기</button>' : ""}
            ${showClose ? '<button type="button" class="u431-act" data-u431-close>닫기</button>' : ""}
          </span>
        </div>
      </div>
      <p class="u431-live" role="status"></p>
    `;
  }

  /**
   * Mounts a Lucian #431 calendar inside `container`.
   * Options: { value, min, max, allowClear, showClose, onSelect(iso, meta), onClear(), onClose() }
   */
  function mountCalendar(container, options = {}) {
    container.innerHTML = createCalendarMarkup(options);
    const hdText = container.querySelector(".u431-hd b");
    const prevBtn = container.querySelector('[data-u431-nav="-1"]');
    const nextBtn = container.querySelector('[data-u431-nav="1"]');
    const grid = container.querySelector(".u431-g");
    const selEl = container.querySelector(".u431-sel");
    const liveEl = container.querySelector(".u431-live");
    const todayBtn = container.querySelector("[data-u431-today]");
    const clearBtn = container.querySelector("[data-u431-clear]");
    const closeBtn = container.querySelector("[data-u431-close]");

    let minDate = parseIso(options.min);
    let maxDate = parseIso(options.max);
    let selected = parseIso(options.value);
    const initialAnchor = selected || parseIso(todayIso()) || new Date();
    let view = new Date(initialAnchor.getFullYear(), initialAnchor.getMonth(), 1);

    function inView(date) {
      return Boolean(date)
        && date.getFullYear() === view.getFullYear()
        && date.getMonth() === view.getMonth();
    }

    function dayButton(day) {
      return grid.querySelector(`[data-day="${day}"]`);
    }

    function isAllowed(date) {
      const k = dayKey(date);
      if (minDate && k < dayKey(minDate)) return false;
      if (maxDate && k > dayKey(maxDate)) return false;
      return true;
    }

    function moveSel(jump) {
      const btn = inView(selected) ? dayButton(selected.getDate()) : null;
      selEl.classList.toggle("is-jump", Boolean(jump));
      if (btn) {
        selEl.style.setProperty("--sx", `${btn.offsetLeft}px`);
        selEl.style.setProperty("--sy", `${btn.offsetTop}px`);
      }
      selEl.style.setProperty("--ss", btn ? "1" : "0");
      if (jump) {
        void selEl.offsetWidth;
        selEl.classList.remove("is-jump");
      }
    }

    function render(dir = 0) {
      const today = parseIso(todayIso()) || new Date();
      const y = view.getFullYear();
      const m = view.getMonth();
      const offset = new Date(y, m, 1).getDay();
      const daysInMonth = new Date(y, m + 1, 0).getDate();
      let html = "";
      for (let i = 0; i < 42; i += 1) {
        const day = i - offset + 1;
        if (day < 1 || day > daysInMonth) {
          html += '<span role="gridcell"></span>';
          continue;
        }
        const d = new Date(y, m, day);
        const iso = formatIso(d);
        const isToday = dayKey(d) === dayKey(today);
        const ok = isAllowed(d);
        const isSelected = Boolean(selected) && dayKey(d) === dayKey(selected);
        html += `<button type="button" role="gridcell" class="u431-d" data-day="${day}" data-calendar-date="${iso}" tabindex="-1" aria-selected="${isSelected}"${isToday ? ' aria-current="date"' : ""} aria-label="${formatAria(d, isToday)}"${ok ? "" : " disabled"}>${day}</button>`;
      }
      grid.innerHTML = html;

      const focusDay = inView(selected)
        ? selected.getDate()
        : (inView(today) ? today.getDate() : 1);
      const focusBtn = dayButton(focusDay);
      if (focusBtn && !focusBtn.disabled) {
        focusBtn.tabIndex = 0;
      } else {
        const firstEnabled = grid.querySelector(".u431-d:not(:disabled)");
        if (firstEnabled) firstEnabled.tabIndex = 0;
      }

      hdText.textContent = formatHeader(view);
      prevBtn.disabled = Boolean(minDate) && monthKey(view) <= monthKey(minDate);
      nextBtn.disabled = Boolean(maxDate) && monthKey(view) >= monthKey(maxDate);
      if (todayBtn) {
        todayBtn.disabled = !isAllowed(today);
      }

      grid.classList.remove("is-l", "is-r");
      if (dir && !prefersReducedMotion()) {
        void grid.offsetWidth;
        grid.classList.add(dir > 0 ? "is-l" : "is-r");
      }
      moveSel(true);
    }

    function pick(date, { focus = false, commit = true, source = "click" } = {}) {
      if (!date || !isAllowed(date)) return;
      const prev = selected;
      const wasInView = inView(prev);
      const nextDir = monthKey(date) - monthKey(view);
      selected = new Date(date.getFullYear(), date.getMonth(), date.getDate());
      if (nextDir !== 0) {
        view = new Date(selected.getFullYear(), selected.getMonth(), 1);
        render(nextDir);
      } else {
        grid.querySelectorAll(".u431-d").forEach((btn) => {
          const on = Number(btn.dataset.day) === selected.getDate();
          btn.setAttribute("aria-selected", on ? "true" : "false");
          btn.tabIndex = on ? 0 : -1;
        });
        moveSel(!wasInView);
      }
      if (!prefersReducedMotion() && typeof selEl.animate === "function") {
        selEl.animate(
          [
            { borderRadius: "50%", filter: "brightness(1.15)" },
            { borderRadius: "50%", filter: "none" }
          ],
          { duration: 400 }
        );
      }
      const today = parseIso(todayIso()) || new Date();
      liveEl.textContent = formatAria(selected, dayKey(selected) === dayKey(today));
      if (focus) {
        dayButton(selected.getDate())?.focus({ preventScroll: true });
      }
      if (commit && typeof options.onSelect === "function") {
        options.onSelect(formatIso(selected), { source });
      }
    }

    function shiftMonth(delta) {
      const nextView = new Date(view.getFullYear(), view.getMonth() + delta, 1);
      if (minDate && monthKey(nextView) < monthKey(minDate)) return false;
      if (maxDate && monthKey(nextView) > monthKey(maxDate)) return false;
      view = nextView;
      render(delta);
      return true;
    }

    prevBtn.addEventListener("click", () => shiftMonth(-1));
    nextBtn.addEventListener("click", () => shiftMonth(1));

    grid.addEventListener("click", (event) => {
      const btn = event.target.closest(".u431-d");
      if (!btn || btn.disabled) return;
      pick(new Date(view.getFullYear(), view.getMonth(), Number(btn.dataset.day)), {
        focus: false,
        commit: true,
        source: "click"
      });
    });

    grid.addEventListener("keydown", (event) => {
      const btn = event.target.closest(".u431-d");
      if (!btn) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        event.stopPropagation();
        if (!btn.disabled) {
          pick(new Date(view.getFullYear(), view.getMonth(), Number(btn.dataset.day)), {
            focus: true,
            commit: true,
            source: "keyboard"
          });
        }
        return;
      }
      const current = new Date(view.getFullYear(), view.getMonth(), Number(btn.dataset.day));
      const moves = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 };
      let nextDate = null;
      if (Object.prototype.hasOwnProperty.call(moves, event.key)) {
        nextDate = new Date(current.getFullYear(), current.getMonth(), current.getDate() + moves[event.key]);
      } else if (event.key === "PageDown" || event.key === "PageUp") {
        const monthStep = (event.key === "PageDown" ? 1 : -1) * (event.shiftKey ? 12 : 1);
        const targetYear = current.getFullYear();
        const targetMonth = current.getMonth() + monthStep;
        const maxDay = new Date(targetYear, targetMonth + 1, 0).getDate();
        nextDate = new Date(targetYear, targetMonth, Math.min(current.getDate(), maxDay));
      } else {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      nextDate = clampDate(nextDate, minDate, maxDate);
      pick(nextDate, { focus: true, commit: false, source: "arrow" });
    });

    todayBtn?.addEventListener("click", () => {
      const today = parseIso(todayIso()) || new Date();
      pick(today, { focus: false, commit: true, source: "today" });
    });

    clearBtn?.addEventListener("click", () => {
      selected = null;
      render(0);
      if (typeof options.onClear === "function") options.onClear();
    });

    closeBtn?.addEventListener("click", () => {
      if (typeof options.onClose === "function") options.onClose();
    });

    render(0);

    return {
      setState({ value, min, max } = {}) {
        if (min !== undefined) minDate = parseIso(min);
        if (max !== undefined) maxDate = parseIso(max);
        if (value !== undefined) selected = parseIso(value);
        const anchor = selected || parseIso(todayIso()) || new Date();
        view = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
        render(0);
      },
      refreshPosition() {
        moveSel(true);
      },
      focusActiveDay() {
        grid.querySelector('[tabindex="0"]')?.focus({ preventScroll: true });
      },
      getValue() {
        return formatIso(selected);
      }
    };
  }

  /**
   * Dialog-based #431 calendar for movement-plan & movement-plan-viewer triggers.
   */
  function createDialogCalendar(trigger, onSelect, options = {}) {
    const dialog = global.document.createElement("dialog");
    dialog.id = `${trigger.id}Calendar`;
    dialog.className = "ux u431 u431-dialog";
    dialog.setAttribute("aria-label", options.ariaLabel || "계획 날짜 선택");
    trigger.setAttribute("aria-controls", dialog.id);
    (trigger.closest("main") || global.document.body).append(dialog);

    let value = todayIso();
    let closeTimer = null;

    function cancelCloseTimer() {
      if (closeTimer) {
        global.clearTimeout(closeTimer);
        closeTimer = null;
      }
    }

    const calendar = mountCalendar(dialog, {
      value,
      allowClear: false,
      showClose: true,
      onSelect(iso, meta) {
        value = iso;
        cancelCloseTimer();
        const dwell = prefersReducedMotion() || meta?.source === "keyboard" ? 0 : 190;
        closeTimer = global.setTimeout(() => {
          closeTimer = null;
          if (dialog.open) dialog.close();
        }, dwell);
        if (typeof onSelect === "function") onSelect(iso);
      },
      onClose() {
        cancelCloseTimer();
        if (dialog.open) dialog.close();
      }
    });

    trigger.addEventListener("click", () => {
      cancelCloseTimer();
      calendar.setState({ value });
      trigger.setAttribute("aria-expanded", "true");
      dialog.showModal();
      calendar.refreshPosition();
      calendar.focusActiveDay();
    });

    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) {
        cancelCloseTimer();
        dialog.close();
      }
    });

    dialog.addEventListener("close", () => {
      cancelCloseTimer();
      trigger.setAttribute("aria-expanded", "false");
      global.setTimeout(() => {
        if (!dialog.open) trigger.focus({ preventScroll: true });
      }, 0);
    });

    return {
      dialog,
      setDate(iso) {
        value = iso;
        calendar.setState({ value });
      }
    };
  }

  /**
   * Shared floating #431 popover controller that upgrades every <input type="date">
   * (both static and dynamically rendered) while preserving native value & events.
   */
  function attachDateInputs(rootDoc = global.document) {
    if (!rootDoc || rootDoc.__seungjinU431Attached) return null;
    rootDoc.__seungjinU431Attached = true;

    let popoverEl = null;
    let calendar = null;
    let activeInput = null;
    let activeAnchor = null;
    let closeTimer = null;
    let allowClearState = false;

    function cancelCloseTimer() {
      if (closeTimer) {
        global.clearTimeout(closeTimer);
        closeTimer = null;
      }
    }

    function getEffectiveZoom(host) {
      if (!global.getComputedStyle) return 1;
      const bodyZoom = Number.parseFloat(global.getComputedStyle(rootDoc.body).zoom || "1");
      if (host === rootDoc.body && Number.isFinite(bodyZoom) && bodyZoom > 0) {
        return bodyZoom;
      }
      return 1;
    }

    function ensurePopover(host, allowClear) {
      const needsRebuild = !popoverEl || allowClearState !== allowClear;
      if (needsRebuild) {
        if (popoverEl) popoverEl.remove();
        allowClearState = allowClear;
        popoverEl = rootDoc.createElement("div");
        popoverEl.className = "ux u431 u431-popover";
        popoverEl.setAttribute("role", "dialog");
        popoverEl.setAttribute("aria-label", "날짜 선택");
        popoverEl.hidden = true;
        host.append(popoverEl);
        calendar = mountCalendar(popoverEl, {
          allowClear,
          showClose: true,
          onSelect(iso, meta) {
            if (!activeInput) return;
            const targetInput = activeInput;
            const restoreFocus = meta?.source === "keyboard";
            cancelCloseTimer();
            const dwell = prefersReducedMotion() || restoreFocus ? 0 : 190;
            closeTimer = global.setTimeout(() => {
              closeTimer = null;
              closePopover({ restoreFocus });
            }, dwell);
            applyInputValue(targetInput, iso);
          },
          onClear() {
            if (!activeInput) return;
            applyInputValue(activeInput, "");
            closePopover({ restoreFocus: false });
          },
          onClose() {
            closePopover({ restoreFocus: true });
          }
        });
      } else if (popoverEl.parentElement !== host) {
        host.append(popoverEl);
      }
    }

    function applyInputValue(input, iso) {
      if (!input || input.disabled || input.readOnly) return;
      const prev = input.value;
      input.value = iso;
      if (prev !== iso) {
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }

    function positionPopover() {
      if (!popoverEl || popoverEl.hidden || !activeAnchor) return;
      if (!activeAnchor.isConnected) {
        closePopover({ restoreFocus: false });
        return;
      }
      const host = popoverEl.parentElement || rootDoc.body;
      const zoom = getEffectiveZoom(host);
      const rect = activeAnchor.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        closePopover({ restoreFocus: false });
        return;
      }
      const popWidth = 292;
      const popHeight = popoverEl.offsetHeight || 314;
      const viewportW = (global.innerWidth || 1024) / zoom;
      const viewportH = (global.innerHeight || 768) / zoom;
      const anchorLeft = rect.left / zoom;
      const anchorTop = rect.top / zoom;
      const anchorBottom = rect.bottom / zoom;
      const gap = 6;
      const pad = 10;

      let left = anchorLeft;
      if (left + popWidth > viewportW - pad) {
        left = Math.max(pad, viewportW - popWidth - pad);
      }
      if (left < pad) left = pad;

      let top = anchorBottom + gap;
      let isAbove = false;
      if (top + popHeight > viewportH - pad && anchorTop - gap - popHeight >= pad) {
        top = anchorTop - gap - popHeight;
        isAbove = true;
      } else if (top + popHeight > viewportH - pad) {
        top = Math.max(pad, viewportH - popHeight - pad);
      }

      popoverEl.style.left = `${Math.round(left)}px`;
      popoverEl.style.top = `${Math.round(top)}px`;
      popoverEl.classList.toggle("is-above", isAbove);
    }

    function openForInput(input) {
      if (!input || input.disabled || input.readOnly) return;
      cancelCloseTimer();
      const host = input.closest("dialog") || rootDoc.body;
      const anchor = input.closest(".segmented-date-control") || input;
      const allowClear = !input.required && input.getAttribute("aria-required") !== "true";

      activeInput = input;
      activeAnchor = anchor;
      ensurePopover(host, allowClear);
      calendar.setState({
        value: input.value,
        min: input.min || "",
        max: input.max || ""
      });

      popoverEl.hidden = false;
      positionPopover();
      calendar.refreshPosition();
      if (global.requestAnimationFrame) {
        global.requestAnimationFrame(() => {
          if (!popoverEl || popoverEl.hidden) return;
          positionPopover();
          popoverEl.classList.add("is-open");
          calendar.refreshPosition();
        });
      } else {
        popoverEl.classList.add("is-open");
      }
    }

    function closePopover({ restoreFocus = false } = {}) {
      cancelCloseTimer();
      const prevInput = activeInput;
      activeInput = null;
      activeAnchor = null;
      if (popoverEl) {
        popoverEl.classList.remove("is-open");
        popoverEl.hidden = true;
      }
      if (restoreFocus && prevInput && typeof prevInput.focus === "function") {
        prevInput.focus({ preventScroll: true });
      }
    }

    function isManagedDateInput(target) {
      if (!target || target.tagName !== "INPUT" || target.type !== "date") return false;
      if (target.disabled || target.readOnly) return false;
      if (target.hasAttribute("data-native-date")) return false;
      return true;
    }

    rootDoc.addEventListener("click", (event) => {
      const target = event.target;
      if (popoverEl && !popoverEl.hidden && popoverEl.contains(target)) {
        return;
      }
      if (isManagedDateInput(target)) {
        event.preventDefault();
        if (activeInput === target && popoverEl && !popoverEl.hidden) {
          closePopover({ restoreFocus: false });
        } else {
          openForInput(target);
        }
        return;
      }
      if (activeInput && popoverEl && !popoverEl.hidden) {
        if (activeAnchor && activeAnchor.contains(target) && target.closest(".segmented-date-calendar-icon")) {
          event.preventDefault();
          openForInput(activeInput);
          return;
        }
        closePopover({ restoreFocus: false });
      }
    }, true);

    rootDoc.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && popoverEl && !popoverEl.hidden) {
        event.preventDefault();
        event.stopPropagation();
        closePopover({ restoreFocus: true });
        return;
      }
      const target = event.target;
      if (isManagedDateInput(target) && (event.key === "Enter" || event.key === " " || event.key === "ArrowDown")) {
        event.preventDefault();
        openForInput(target);
        calendar?.focusActiveDay();
      }
    }, true);

    rootDoc.addEventListener("input", (event) => {
      if (activeInput && event.target === activeInput && popoverEl && !popoverEl.hidden && calendar) {
        if (parseIso(activeInput.value)) {
          calendar.setState({ value: activeInput.value, min: activeInput.min || "", max: activeInput.max || "" });
        }
      }
    }, true);

    global.addEventListener("resize", positionPopover);
    global.addEventListener("scroll", positionPopover, true);

    return {
      openForInput,
      closePopover,
      isOpen: () => Boolean(popoverEl && !popoverEl.hidden)
    };
  }

  if (global.document && typeof global.document.addEventListener === "function") {
    if (global.document.readyState === "loading") {
      global.document.addEventListener("DOMContentLoaded", () => attachDateInputs(global.document), { once: true });
    } else {
      attachDateInputs(global.document);
    }
  }

  global.SeungjinDatePickerU431 = {
    todayIso,
    parseIso,
    formatIso,
    mountCalendar,
    createDialogCalendar,
    attachDateInputs
  };
})(typeof window !== "undefined" ? window : globalThis);
