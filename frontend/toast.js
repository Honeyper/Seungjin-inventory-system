// Lucian UX/UI Prompt #435 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#435
(() => {
  const stacks = new WeakMap();
  const MAX_TOASTS = 3;
  const TOAST_LIFETIME = 4500;
  const CLOSE_ICON = 'M6 6l12 12M18 6 6 18';
  const statusIcons = {
    success: 'm6 12.5 4 4 8-9',
    error: 'M12 5.5v7M12 17.8h.01',
    info: 'M12 7h.01M12 11v6',
    undone: 'M9 14 4.5 9.5 9 5M4.5 9.5h9a5.5 5.5 0 0 1 0 11H11'
  };

  function getType(message, explicit) {
    if (explicit === "success" || explicit === "error" || explicit === "info") return explicit;
    // Older callers pass only their existing Korean message.
    if (/실패|오류|문제가 발생|못했|정확하지 않|초과|수 없|되지 않/.test(message)) return "error";
    if (/(?:저장|등록|수정|변경|처리|삭제|복구|취소|추가|완료|설정|정렬)(?:했|됐|되었|하였)/.test(message)) return "success";
    return "info";
  }

  function createStack(root) {
    const region = root.querySelector(".u435-rg");
    const home = root.parentNode;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const cards = [];
    let isOpen = false;
    let hovered = false;
    let leaveTimer;
    let priorFocus;

    function layout() {
      const heights = cards.map(card => card.el.offsetHeight);
      let offset = 0;
      for (let i = cards.length - 1; i >= 0; i--) {
        const card = cards[i];
        const layer = cards.length - i - 1;
        const back = Boolean(layer && !isOpen);
        card.el.style.setProperty("--y", (isOpen ? -offset : -11 * layer) + "px");
        card.el.style.setProperty("--s", isOpen ? "1" : String(1 - .055 * layer));
        card.el.style.setProperty("--o", "1");
        card.el.style.zIndex = String(20 - layer);
        card.el.classList.toggle("is-back", back);
        card.el.inert = back;
        if (back) card.el.setAttribute("aria-hidden", "true");
        else card.el.removeAttribute("aria-hidden");
        offset += heights[i] + 8;
      }
      region.style.height = (isOpen ? Math.max(0, offset - 8) : (heights.at(-1) || 0) + 11 * Math.max(0, cards.length - 1)) + "px";
    }

    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(layout) : null;

    function resume(card) {
      card.started = performance.now();
      card.timer = window.setTimeout(() => dismiss(card), card.remaining);
    }

    function restart(card, ms) {
      window.clearTimeout(card.timer);
      card.remaining = ms;
      const bar = document.createElement("i");
      bar.style.setProperty("--duration", ms + "ms");
      card.el.querySelector(".u435-progress").replaceChildren(bar);
      if (!isOpen) resume(card);
    }

    function syncInteraction() {
      const open = cards.length > 0 && (hovered || region.contains(document.activeElement));
      if (open === isOpen) return;
      isOpen = open;
      region.classList.toggle("is-open", open);
      for (const card of cards) {
        if (open) {
          window.clearTimeout(card.timer);
          card.remaining = Math.max(0, card.remaining - (performance.now() - card.started));
        } else {
          resume(card);
        }
      }
      layout();
    }

    function showRegion() {
      region.hidden = false;
      if (region.showPopover && !region.matches(":popover-open")) region.showPopover();
    }

    function placeRegion() {
      const dialog = document.querySelector("dialog[open]");
      const host = dialog || home;
      if (host === root.parentNode) return;
      host.append(root);
      dialog?.addEventListener("close", () => {
        if (root.parentNode !== dialog) return;
        home.append(root);
        if (cards.length) showRegion();
        hovered = false;
        syncInteraction();
      }, { once: true });
    }

    function dismiss(card, { direction = 0, speed = 0, instant = false } = {}) {
      const index = cards.indexOf(card);
      if (index === -1) return;
      cards.splice(index, 1);
      observer?.unobserve(card.el);
      window.clearTimeout(card.timer);
      const focused = card.el.contains(document.activeElement);
      const style = getComputedStyle(card.el);
      const start = { transform: style.transform, opacity: style.opacity };
      const y = card.el.style.getPropertyValue("--y");
      const scale = card.el.style.getPropertyValue("--s");
      card.el.inert = true;
      card.el.setAttribute("aria-hidden", "true");
      card.el.classList.add("is-leaving");
      layout();

      if (focused) {
        const next = cards.at(-1)?.close || priorFocus;
        if (next?.isConnected) next.focus({ preventScroll: true });
      }
      syncInteraction();

      const done = () => {
        card.el.remove();
        if (!region.childElementCount) {
          if (region.hidePopover && region.matches(":popover-open")) region.hidePopover();
          region.hidden = true;
          hovered = false;
        }
      };

      if (instant || reduceMotion.matches || !card.el.animate) {
        done();
        return;
      }
      const transform = direction
        ? "translate3d(" + direction * 380 + "px," + y + ",0) scale(" + scale + ") rotate(" + direction * 6 + "deg)"
        : "translate3d(0,calc(" + y + " + 14px),0) scale(" + Number(scale) * .94 + ")";
      const duration = direction ? Math.max(160, Math.min(320, 380 / Math.max(1.2, Math.abs(speed)))) : 260;
      card.el.animate([start, { transform, opacity: 0 }], {
        duration, easing: direction ? "cubic-bezier(.2,.7,.3,1)" : "cubic-bezier(.4,0,.6,1)", fill: "forwards"
      }).onfinish = done;
    }

    function addSwipe(card) {
      let drag;
      const { el } = card;
      el.addEventListener("pointerdown", (event) => {
        if (drag || event.button !== 0 || event.target.closest("button")) return;
        drag = { id: event.pointerId, start: event.clientX, x: 0, lastX: event.clientX, time: event.timeStamp, speed: 0 };
        el.classList.add("is-dragging");
        el.setPointerCapture(event.pointerId);
      });
      el.addEventListener("pointermove", (event) => {
        if (drag?.id !== event.pointerId) return;
        drag.x = event.clientX - drag.start;
        if (event.timeStamp > drag.time) drag.speed = (event.clientX - drag.lastX) / (event.timeStamp - drag.time);
        drag.lastX = event.clientX;
        drag.time = event.timeStamp;
        el.style.setProperty("--x", drag.x + "px");
        el.style.setProperty("--o", String(Math.max(.35, 1 - Math.abs(drag.x) / 320)));
      });
      function end(event) {
        if (drag?.id !== event.pointerId) return;
        const { x, time, speed } = drag;
        drag = null;
        const flick = Math.abs(x) >= 12 && Math.abs(speed) > .6 && event.timeStamp - time < 120;
        if (event.type === "pointerup" && (Math.abs(x) > 80 || flick)) {
          dismiss(card, { direction: Math.sign(flick ? speed : x), speed });
          return;
        }
        el.classList.remove("is-dragging");
        el.style.setProperty("--x", "0px");
        el.style.setProperty("--o", "1");
      }
      el.addEventListener("pointerup", end);
      el.addEventListener("pointercancel", end);
      el.addEventListener("lostpointercapture", end);
    }

    function setMessage(card, message, type) {
      card.el.dataset.type = type;
      card.el.querySelector(".u435-icon path").setAttribute("d", statusIcons[type]);
      card.message.textContent = message;
      const channel = type === "error" ? ".u435-alert" : ".u435-status";
      root.querySelector(channel).replaceChildren(document.createTextNode(message));
    }

    function show(message, { type, undo } = {}) {
      placeRegion();
      showRegion();
      region.querySelectorAll(".is-leaving").forEach(el => el.remove());
      if (cards.length === MAX_TOASTS) dismiss(cards[0], { instant: true });

      const el = document.createElement("article");
      el.className = "u435-t";
      el.innerHTML = '<span class="u435-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path/></svg></span>' +
        '<span class="u435-message"></span>' +
        '<button type="button" class="u435-close" aria-label="알림 닫기" title="알림 닫기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + CLOSE_ICON + '"/></svg></button>' +
        '<span class="u435-progress" aria-hidden="true"></span>';

      const card = { el, close: el.querySelector(".u435-close"), message: el.querySelector(".u435-message") };
      card.close.addEventListener("click", () => dismiss(card));
      if (typeof undo === "function") {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "u435-undo";
        button.textContent = "실행 취소";
        button.addEventListener("click", async () => {
          button.disabled = true;
          let restored = false;
          try {
            restored = await undo() !== false;
          } catch {
            // Keep the notification visible when the underlying action could not be reversed.
          }
          if (!cards.includes(card)) return;
          setMessage(card, restored ? "되돌렸어요" : "이 작업은 실행 취소할 수 없습니다.", restored ? "undone" : "error");
          card.message.classList.add("is-updated");
          card.close.focus({ preventScroll: true });
          button.remove();
          restart(card, restored ? 2000 : TOAST_LIFETIME);
        });
        card.close.before(button);
      }
      addSwipe(card);
      cards.push(card);
      const animated = !reduceMotion.matches;
      if (animated) {
        el.classList.add("is-entering");
        el.style.setProperty("--y", "84px");
        el.style.setProperty("--s", ".9");
        el.style.setProperty("--o", "0");
        el.style.transition = "none";
      }
      region.append(el);
      observer?.observe(el);
      setMessage(card, message, getType(message, type));
      if (animated) {
        void el.offsetWidth;
        el.style.transition = "";
      }
      restart(card, TOAST_LIFETIME);
      syncInteraction();
      layout();
    }

    region.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "touch") return;
      window.clearTimeout(leaveTimer);
      hovered = true;
      syncInteraction();
    });
    region.addEventListener("pointerleave", (event) => {
      if (event.pointerType === "touch") return;
      window.clearTimeout(leaveTimer);
      leaveTimer = window.setTimeout(() => {
        hovered = false;
        syncInteraction();
      }, 120);
    });
    region.addEventListener("focusin", (event) => {
      if (!region.contains(event.relatedTarget)) priorFocus = event.relatedTarget;
      syncInteraction();
    });
    region.addEventListener("focusout", () => queueMicrotask(syncInteraction));
    region.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      const card = cards.find(item => item.el.contains(event.target));
      if (!card) return;
      event.preventDefault();
      event.stopPropagation();
      dismiss(card);
    });

    return { show };
  }

  window.SeungjinToast = {
    show(root, message, options) {
      if (!root || !message) return;
      if (!stacks.has(root)) stacks.set(root, createStack(root));
      stacks.get(root).show(String(message), options);
    }
  };
})();
