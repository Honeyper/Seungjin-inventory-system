/* Lucian UX/UI Prompt #430 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#430 */
(function initSeungjinPersonPickerU430(global) {
  const AVATAR_PALETTES = {
    employee: ["#2563EB", "#2F8FE0", "#4F6DF5", "#0E87C9", "#16A37B"],
    outsourcing: ["#7C6CF2", "#9B5DE5", "#0EA5A4", "#5B7CFA"],
    company: ["#E08A2F", "#D97706", "#C26D4A", "#64748B"],
    fallback: ["#2563EB", "#7C6CF2", "#2F8FE0", "#E08A2F", "#16A37B"]
  };

  function prefersReducedMotion() {
    return Boolean(global.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
  }

  function escapeHtml(text) {
    return String(text ?? "").replace(/[&<>"]/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;"
    }[ch]));
  }

  function hashString(str) {
    let h = 0;
    const text = String(str || "");
    for (let i = 0; i < text.length; i += 1) {
      h = (h * 31 + text.charCodeAt(i)) >>> 0;
    }
    return h;
  }

  function getAvatarColor(name, type = "") {
    if (!name) return "#cbd5e1";
    const list = AVATAR_PALETTES[type] || AVATAR_PALETTES.fallback;
    return list[hashString(name) % list.length];
  }

  function getAvatarInitial(name) {
    const trimmed = String(name || "").trim();
    return trimmed ? trimmed.charAt(0) : "·";
  }

  function createFloatingPicker(rootDoc = global.document) {
    if (!rootDoc) return null;

    const uid = `u430${Math.random().toString(36).slice(2, 7)}`;
    let root = null;
    let titleEl = null;
    let statusEl = null;
    let inputEl = null;
    let tabsEl = null;
    let lbEl = null;
    let clearBtn = null;
    let closeBtn = null;
    let liveEl = null;

    let activeTrigger = null;
    let activeOptions = null;
    let shownItems = [];
    let activeIndex = -1;
    let closeTimer = null;
    let isOpenState = false;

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

    function ensureDom() {
      if (root && root.isConnected) return;
      root = rootDoc.createElement("div");
      root.className = "ux u430 u430-floating";
      root.hidden = true;
      root.innerHTML = `
        <div class="u430-pop" role="dialog" aria-label="작업자 선택">
          <div class="u430-head">
            <strong data-u430-title>작업자 선택</strong>
            <small data-u430-status role="status" aria-live="polite"></small>
          </div>
          <label class="u430-s">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="6.5" />
              <path d="m20 20-4.2-4.2" />
            </svg>
            <input
              class="u430-q"
              type="text"
              role="combobox"
              aria-expanded="false"
              aria-autocomplete="list"
              aria-controls="${uid}lb"
              aria-label="이름 또는 업체명 검색"
              placeholder="이름 또는 업체명 검색"
              autocomplete="off"
              spellcheck="false"
            />
          </label>
          <div class="u430-tabs" role="group" aria-label="작업자 구분">
            <button type="button" class="u430-tab" data-u430-filter="all" aria-pressed="true">전체</button>
            <button type="button" class="u430-tab" data-u430-filter="employee" aria-pressed="false">직원</button>
            <button type="button" class="u430-tab" data-u430-filter="outsourcing" aria-pressed="false">아웃소싱</button>
            <button type="button" class="u430-tab" data-u430-filter="company" aria-pressed="false">타업체</button>
          </div>
          <div class="u430-lb" id="${uid}lb" role="listbox" aria-label="작업자 목록"></div>
          <div class="u430-ft">
            <button type="button" class="u430-ft-btn" data-u430-clear>미지정으로 변경</button>
            <button type="button" class="u430-ft-btn" data-u430-close>닫기</button>
          </div>
        </div>
        <p class="u430-live" role="status"></p>
      `;
      rootDoc.body.append(root);

      titleEl = root.querySelector("[data-u430-title]");
      statusEl = root.querySelector("[data-u430-status]");
      inputEl = root.querySelector(".u430-q");
      tabsEl = root.querySelector(".u430-tabs");
      lbEl = root.querySelector(".u430-lb");
      clearBtn = root.querySelector("[data-u430-clear]");
      closeBtn = root.querySelector("[data-u430-close]");
      liveEl = root.querySelector(".u430-live");

      root.querySelector(".u430-pop").addEventListener("mousedown", (event) => {
        if (event.target !== inputEl) event.preventDefault();
      });

      inputEl.addEventListener("input", () => {
        if (!activeOptions) return;
        if (typeof activeOptions.onQueryChange === "function") {
          activeOptions.onQueryChange(inputEl.value);
        }
        renderList(false);
      });

      inputEl.addEventListener("keydown", (event) => {
        if (!isOpenState) return;
        const rows = lbEl.querySelectorAll(".u430-o");
        const count = rows.length;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          event.stopPropagation();
          if (count) {
            activeIndex = (activeIndex + (event.key === "ArrowDown" ? 1 : -1) + count) % count;
            paintActive(true);
          }
          return;
        }
        if (event.key === "Enter") {
          event.preventDefault();
          event.stopPropagation();
          const row = rows[activeIndex];
          if (row) chooseItem(row.dataset.u430Name, true);
          return;
        }
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          close({ restoreFocus: true });
        }
      });

      tabsEl.addEventListener("click", (event) => {
        const tab = event.target.closest("[data-u430-filter]");
        if (!tab || !activeOptions) return;
        if (typeof activeOptions.onFilterChange === "function") {
          activeOptions.onFilterChange(tab.dataset.u430Filter);
        }
        renderList(false);
        inputEl.focus({ preventScroll: true });
      });

      lbEl.addEventListener("pointermove", (event) => {
        const row = event.target.closest(".u430-o");
        if (!row) return;
        const rows = Array.from(lbEl.querySelectorAll(".u430-o"));
        const idx = rows.indexOf(row);
        if (idx >= 0 && idx !== activeIndex) {
          activeIndex = idx;
          paintActive(false);
        }
      });

      lbEl.addEventListener("click", (event) => {
        const row = event.target.closest(".u430-o");
        if (!row) return;
        chooseItem(row.dataset.u430Name, false);
      });

      clearBtn.addEventListener("click", () => {
        chooseItem("", false);
      });

      closeBtn.addEventListener("click", () => {
        close({ restoreFocus: true });
      });

      rootDoc.addEventListener("pointerdown", (event) => {
        if (!isOpenState) return;
        if (root.contains(event.target)) return;
        if (activeTrigger && activeTrigger.contains(event.target)) return;
        close({ restoreFocus: false });
      }, true);

      rootDoc.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && isOpenState) {
          event.preventDefault();
          event.stopPropagation();
          close({ restoreFocus: true });
        }
      }, true);

      global.addEventListener("resize", position);
      global.addEventListener("scroll", position, true);
    }

    function paintActive(scrollIntoView) {
      const rows = lbEl.querySelectorAll(".u430-o");
      rows.forEach((row, idx) => {
        row.classList.toggle("is-act", idx === activeIndex);
      });
      const current = rows[activeIndex];
      if (current) {
        inputEl.setAttribute("aria-activedescendant", current.id);
        if (scrollIntoView && typeof current.scrollIntoView === "function") {
          current.scrollIntoView({ block: "nearest" });
        }
      } else {
        inputEl.removeAttribute("aria-activedescendant");
      }
    }

    function highlightName(name, rawQuery) {
      const query = String(rawQuery || "").trim();
      if (!query) return escapeHtml(name);
      const lower = name.toLocaleLowerCase();
      const idx = lower.indexOf(query.toLocaleLowerCase());
      if (idx < 0) return escapeHtml(name);
      return `${escapeHtml(name.slice(0, idx))}<mark>${escapeHtml(name.slice(idx, idx + query.length))}</mark>${escapeHtml(name.slice(idx + query.length))}`;
    }

    function renderList(stagger) {
      if (!root || !activeOptions) return;
      const state = typeof activeOptions.getState === "function" ? activeOptions.getState() : null;
      if (!state) {
        close({ restoreFocus: false });
        return;
      }

      if (titleEl) titleEl.textContent = state.title || "작업자 선택";
      if (statusEl) statusEl.textContent = state.status || "";

      tabsEl.querySelectorAll("[data-u430-filter]").forEach((tab) => {
        tab.setAttribute("aria-pressed", String(tab.dataset.u430Filter === (state.filter || "all")));
      });

      const query = inputEl.value || "";
      const selectedName = state.selectedName || "";
      const items = Array.isArray(state.items) ? state.items : [];
      shownItems = items;

      if (!items.length) {
        lbEl.innerHTML = `<div class="u430-no">${escapeHtml(state.emptyText || "일치하는 작업자가 없어요")}</div>`;
        activeIndex = -1;
        paintActive(false);
        return;
      }

      lbEl.innerHTML = items.map((person, idx) => {
        const isSelected = person.name === selectedName;
        const color = getAvatarColor(person.name, person.type);
        const delayIdx = Math.min(idx, 10);
        const rowStyle = stagger ? `--i:${delayIdx}` : `--i:${delayIdx};animation:none`;
        return `<div class="u430-o" role="option" id="${uid}o${idx}" data-u430-name="${escapeHtml(person.name)}" aria-selected="${isSelected}" style="${rowStyle}">`
          + `<span class="u430-av" style="--c:${color}" aria-hidden="true">${escapeHtml(getAvatarInitial(person.name))}</span>`
          + `<b>${highlightName(person.name, query)}</b>`
          + `<small>${escapeHtml(person.label || "")}</small>`
          + `<svg class="u430-ck" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>`
          + `</div>`;
      }).join("");

      const selectedIdx = items.findIndex((p) => p.name === selectedName);
      activeIndex = query.trim() ? 0 : (selectedIdx >= 0 ? selectedIdx : 0);
      paintActive(false);
    }

    function position() {
      if (!isOpenState || !root || !activeTrigger) return;
      if (!activeTrigger.isConnected) {
        close({ restoreFocus: false });
        return;
      }
      const zoom = getEffectiveZoom(rootDoc.body);
      const rect = activeTrigger.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        close({ restoreFocus: false });
        return;
      }
      const popWidth = 288;
      const popHeight = root.offsetHeight || 360;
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

      root.style.left = `${Math.round(left)}px`;
      root.style.top = `${Math.round(top)}px`;
      root.classList.toggle("is-above", isAbove);
    }

    function chooseItem(name, fromKeyboard) {
      if (!activeOptions) return;
      const onSelect = activeOptions.onSelect;
      const rows = lbEl.querySelectorAll(".u430-o");
      rows.forEach((row) => {
        row.setAttribute("aria-selected", String(Boolean(name) && row.dataset.u430Name === name));
      });
      if (liveEl) {
        liveEl.textContent = name ? `작업자: ${name}` : "작업자: 미지정";
      }

      cancelCloseTimer();
      const dwell = prefersReducedMotion() || !name ? 0 : (fromKeyboard ? 140 : 280);
      closeTimer = global.setTimeout(() => {
        closeTimer = null;
        close({ restoreFocus: false, silent: true });
        if (typeof onSelect === "function") {
          onSelect(name, { restoreFocus: fromKeyboard });
        }
      }, dwell);
    }

    function open(trigger, options) {
      ensureDom();
      cancelCloseTimer();
      if (activeTrigger && activeTrigger !== trigger) {
        activeTrigger.setAttribute("aria-expanded", "false");
      }
      activeTrigger = trigger;
      activeOptions = options;
      isOpenState = true;

      if (trigger) {
        trigger.setAttribute("aria-expanded", "true");
        trigger.setAttribute("aria-haspopup", "listbox");
      }
      inputEl.value = "";
      inputEl.setAttribute("aria-expanded", "true");
      root.hidden = false;
      renderList(true);
      position();

      if (global.requestAnimationFrame) {
        global.requestAnimationFrame(() => {
          if (!isOpenState || !root) return;
          position();
          root.classList.add("is-open");
          inputEl.focus({ preventScroll: true });
        });
      } else {
        root.classList.add("is-open");
        inputEl.focus({ preventScroll: true });
      }
    }

    function refresh() {
      if (!isOpenState) return;
      renderList(false);
      position();
    }

    function close({ restoreFocus = false, silent = false } = {}) {
      cancelCloseTimer();
      const prevTrigger = activeTrigger;
      const onClose = activeOptions?.onClose;
      isOpenState = false;
      activeTrigger = null;
      activeOptions = null;

      if (prevTrigger) {
        prevTrigger.setAttribute("aria-expanded", "false");
      }
      if (inputEl) {
        inputEl.setAttribute("aria-expanded", "false");
      }
      if (root) {
        root.classList.remove("is-open");
        root.hidden = true;
      }
      if (!silent && typeof onClose === "function") {
        onClose();
      }
      if (restoreFocus && prevTrigger && prevTrigger.isConnected) {
        global.setTimeout(() => {
          if (!isOpenState && prevTrigger.isConnected) {
            prevTrigger.focus({ preventScroll: true });
          }
        }, 0);
      }
    }

    return {
      open,
      refresh,
      close,
      isOpen: () => isOpenState,
      getActiveTrigger: () => activeTrigger
    };
  }

  let sharedPicker = null;
  function getSharedPicker() {
    if (!sharedPicker && global.document) {
      sharedPicker = createFloatingPicker(global.document);
    }
    return sharedPicker;
  }

  global.SeungjinPersonPickerU430 = {
    getAvatarColor,
    getAvatarInitial,
    createFloatingPicker,
    getSharedPicker
  };
})(typeof window !== "undefined" ? window : globalThis);
