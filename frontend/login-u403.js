/* Lucian UX/UI Prompt #403 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#403 */
(function initSeungjinLoginU403(global) {
  function prefersReducedMotion() {
    return Boolean(global.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
  }

  function enhance(root, options = {}) {
    if (!root) return null;
    const form = root.matches("form") ? root : root.querySelector(".u403-form") || root.querySelector("form");
    const fields = Array.from(root.querySelectorAll(".u403-f"));
    const inputs = fields.map((field) => field.querySelector(".u403-in"));
    const accountField = fields[0] || null;
    const passwordField = fields[1] || null;
    const accountInput = inputs[0] || null;
    const passwordInput = inputs[1] || null;
    const eyeButton = root.querySelector(".u403-eye");
    const submitButton = root.querySelector(".u403-go");
    const messageEl = root.querySelector(".u403-msg");
    const liveEl = root.querySelector(".u403-live");

    const busyText = options.busyText || "확인하는 중이에요";
    const okText = options.okText || "로그인했어요";

    function measureButtonWidth() {
      if (!submitButton || submitButton.classList.contains("is-busy") || submitButton.classList.contains("is-ok")) {
        return;
      }
      const parentWidth = form ? Math.round(form.clientWidth) : 0;
      if (parentWidth > 0) {
        submitButton.style.setProperty("--u403-btn-w", `${parentWidth}px`);
      }
    }

    function isAutofilled(input) {
      if (!input || typeof input.matches !== "function") return false;
      try {
        if (input.matches(":-webkit-autofill")) return true;
      } catch (_) {
        // Ignore unsupported pseudo-class
      }
      try {
        if (input.matches(":autofill")) return true;
      } catch (_) {
        // Ignore unsupported pseudo-class
      }
      return false;
    }

    function sync() {
      fields.forEach((field, index) => {
        const input = inputs[index];
        if (!field || !input) return;
        const hasValue = Boolean(input.value) || isAutofilled(input);
        field.classList.toggle("is-up", field.classList.contains("is-f") || hasValue);
      });
    }

    function clearFieldError(index) {
      const field = fields[index];
      const input = inputs[index];
      if (!field || !input) return;
      if (field.classList.contains("is-err")) {
        field.classList.remove("is-err", "is-shake");
        input.setAttribute("aria-invalid", "false");
        if (messageEl && input.getAttribute("aria-describedby") === messageEl.id) {
          input.removeAttribute("aria-describedby");
        }
      }
    }

    function clearMessage() {
      if (!messageEl) return;
      messageEl.textContent = "";
      messageEl.classList.remove("is-on", "is-info", "is-ok", "error", "success", "info");
    }

    root.addEventListener("pointerdown", (event) => {
      fields.forEach((field) => {
        field.classList.toggle("is-f", field.contains(event.target));
      });
      sync();
    });

    inputs.forEach((input, index) => {
      if (!input) return;
      input.addEventListener("focus", () => {
        fields[index]?.classList.add("is-f");
        sync();
      });
      input.addEventListener("blur", () => {
        fields[index]?.classList.remove("is-f");
        sync();
      });
      input.addEventListener("input", () => {
        clearFieldError(index);
        if (!fields.some((f) => f.classList.contains("is-err")) && messageEl?.classList.contains("is-on") && !messageEl.classList.contains("is-ok")) {
          clearMessage();
        }
        sync();
      });
      input.addEventListener("change", () => {
        sync();
      });
      input.addEventListener("animationstart", (event) => {
        if (event?.animationName === "u403-autofill-start") {
          fields[index]?.classList.add("is-up");
        } else if (event?.animationName === "u403-autofill-cancel") {
          sync();
        }
      });
    });

    function togglePassword() {
      if (!passwordInput || !eyeButton) return;
      const shouldShow = passwordInput.type === "password";
      passwordInput.type = shouldShow ? "text" : "password";
      eyeButton.setAttribute("aria-pressed", String(shouldShow));
      eyeButton.setAttribute("aria-label", shouldShow ? "비밀번호 숨기기" : "비밀번호 보기");
    }

    if (options.bindEyeToggle !== false && eyeButton) {
      eyeButton.addEventListener("click", togglePassword);
    }

    function setBusy(isBusy) {
      if (!submitButton) return;
      if (isBusy) {
        fields.forEach((field) => field.classList.remove("is-f"));
        sync();
        measureButtonWidth();
        submitButton.disabled = true;
        submitButton.classList.remove("is-ok");
        submitButton.classList.add("is-busy");
        submitButton.setAttribute("aria-busy", "true");
        if (liveEl) liveEl.textContent = busyText;
      } else {
        submitButton.classList.remove("is-busy");
        submitButton.removeAttribute("aria-busy");
        if (!submitButton.classList.contains("is-ok")) {
          submitButton.disabled = false;
        }
      }
    }

    function setSuccess(message) {
      if (messageEl) {
        if (message) {
          messageEl.textContent = message;
          messageEl.classList.remove("error", "info", "is-info");
          messageEl.classList.add("is-on", "is-ok", "success");
        } else {
          clearMessage();
        }
      }
      if (submitButton) {
        measureButtonWidth();
        submitButton.disabled = true;
        submitButton.classList.remove("is-busy");
        submitButton.removeAttribute("aria-busy");
        submitButton.classList.add("is-ok");
      }
      if (liveEl) liveEl.textContent = message || okText;
      const dwellMs = prefersReducedMotion() ? 120 : 520;
      return new Promise((resolve) => {
        global.setTimeout(resolve, dwellMs);
      });
    }

    function setInfo(message) {
      if (!messageEl) return;
      if (!message) {
        clearMessage();
        return;
      }
      messageEl.textContent = message;
      messageEl.classList.remove("error", "success", "is-ok");
      messageEl.classList.add("is-on", "is-info", "info");
    }

    function setError(message, target = "auto") {
      if (submitButton) {
        submitButton.classList.remove("is-busy", "is-ok", "is-loading");
        submitButton.removeAttribute("aria-busy");
        submitButton.disabled = false;
      }

      if (!message) {
        fields.forEach((_, idx) => clearFieldError(idx));
        clearMessage();
        return;
      }

      let targets = [];
      if (target === "account") {
        targets = [0];
      } else if (target === "password") {
        targets = [1];
      } else if (target === "both") {
        targets = [0, 1];
      } else {
        const missingAccount = !accountInput?.value.trim();
        const missingPassword = !passwordInput?.value.trim();
        if (missingAccount && missingPassword) targets = [0, 1];
        else if (missingAccount) targets = [0];
        else targets = [1];
      }

      fields.forEach((_, idx) => {
        if (!targets.includes(idx)) clearFieldError(idx);
      });

      targets.forEach((idx) => {
        const field = fields[idx];
        const input = inputs[idx];
        if (!field || !input) return;
        field.classList.remove("is-shake");
        void field.offsetWidth;
        field.classList.add("is-err", "is-shake");
        input.setAttribute("aria-invalid", "true");
        if (messageEl?.id) {
          input.setAttribute("aria-describedby", messageEl.id);
        }
      });

      if (messageEl) {
        messageEl.textContent = message;
        messageEl.classList.remove("is-info", "is-ok", "info", "success");
        messageEl.classList.add("is-on", "error");
      }
      if (liveEl) liveEl.textContent = message;

      const focusInput = inputs[targets[0]];
      if (focusInput && options.focusOnError !== false) {
        focusInput.focus({ preventScroll: true });
      }
    }

    function reset() {
      fields.forEach((field, idx) => {
        field.classList.remove("is-f", "is-err", "is-shake");
        inputs[idx]?.setAttribute("aria-invalid", "false");
      });
      clearMessage();
      if (submitButton) {
        submitButton.classList.remove("is-busy", "is-ok", "is-loading");
        submitButton.removeAttribute("aria-busy");
        submitButton.disabled = false;
      }
      if (eyeButton && passwordInput) {
        passwordInput.type = "password";
        eyeButton.setAttribute("aria-pressed", "false");
        eyeButton.setAttribute("aria-label", "비밀번호 보기");
      }
      measureButtonWidth();
      sync();
    }

    global.addEventListener("resize", measureButtonWidth);
    global.addEventListener("load", () => {
      measureButtonWidth();
      sync();
    });
    global.addEventListener("pageshow", () => {
      measureButtonWidth();
      sync();
    });
    if (global.requestAnimationFrame) {
      global.requestAnimationFrame(() => {
        measureButtonWidth();
        sync();
      });
    } else {
      measureButtonWidth();
      sync();
    }
    if (typeof global.setTimeout === "function") {
      global.setTimeout(sync, 120);
      global.setTimeout(sync, 450);
    }

    return {
      sync,
      measureButtonWidth,
      togglePassword,
      setBusy,
      setSuccess,
      setInfo,
      setError,
      clearMessage,
      reset
    };
  }

  global.SeungjinLoginU403 = { enhance };
})(typeof window !== "undefined" ? window : globalThis);
