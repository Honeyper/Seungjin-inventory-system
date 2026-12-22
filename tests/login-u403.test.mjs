import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const pcHtml = fs.readFileSync(new URL("../frontend/index.html", import.meta.url), "utf8");
const mobileHtml = fs.readFileSync(new URL("../frontend/mobile/index.html", import.meta.url), "utf8");
const u403Css = fs.readFileSync(new URL("../frontend/login-u403.css", import.meta.url), "utf8");
const u403Js = fs.readFileSync(new URL("../frontend/login-u403.js", import.meta.url), "utf8");

test("PC와 모바일 로그인 화면이 Lucian #403 구조와 기존 폼 ID·속성을 유지한다", () => {
  assert.match(u403Css, /Lucian UX\/UI Prompt #403 · MIT License/);
  assert.match(u403Js, /Lucian UX\/UI Prompt #403 · MIT License/);
  assert.match(u403Css, /@media \(prefers-color-scheme: dark\)/);
  assert.match(u403Css, /:root\[data-theme="dark"\] \.u403/);
  assert.match(u403Css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(u403Css, /\.u403 \.u403-f\.is-shake/);
  assert.match(u403Css, /\.u403 \.u403-go\.is-busy,\s*\.u403 \.u403-go\.is-ok/);
  // White UI mood default + autofill floating label rules
  assert.match(pcHtml, /<html lang="ko" data-theme="light">/);
  assert.match(mobileHtml, /<html lang="ko" data-theme="light">/);
  assert.match(u403Css, /\.u403 \.u403-in:-webkit-autofill \+ label/);
  assert.match(u403Css, /\.u403 \.u403-in:autofill \+ label/);
  assert.match(u403Css, /@keyframes u403-autofill-start/);

  // PC login preserves existing IDs and #403 classes
  assert.match(pcHtml, /login-u403\.css\?v=/);
  assert.match(pcHtml, /login-u403\.js\?v=/);
  assert.match(pcHtml, /class="ux u403 u403-shell"/);
  assert.match(pcHtml, /id="loginForm"/);
  assert.match(pcHtml, /id="accountId"/);
  assert.match(pcHtml, /id="password"/);
  assert.match(pcHtml, /class="u403-eye show-password"/);
  assert.match(pcHtml, /<g class="lid">[\s\S]*?<g class="lash">/);
  assert.match(pcHtml, /id="loginMessage"/);
  assert.match(pcHtml, /class="u403-go login-button"/);

  // Mobile login preserves all existing IDs, preferences, and #403 classes
  assert.match(mobileHtml, /\.\.\/login-u403\.css\?v=/);
  assert.match(mobileHtml, /\.\.\/login-u403\.js\?v=/);
  assert.match(mobileHtml, /class="ux u403 mobile-card login-card"/);
  assert.match(mobileHtml, /id="mobileLoginForm"/);
  assert.match(mobileHtml, /id="mobileAccountId"/);
  assert.match(mobileHtml, /id="mobilePassword"/);
  assert.match(mobileHtml, /id="toggleMobilePassword"/);
  assert.match(mobileHtml, /id="saveMobileAccount"/);
  assert.match(mobileHtml, /id="saveMobilePassword"/);
  assert.match(mobileHtml, /id="enableMobileAutoLogin"/);
  assert.match(mobileHtml, /id="mobileLoginMessage"/);
  assert.match(mobileHtml, /id="adminLoginButton"/);
  assert.match(mobileHtml, /id="workerLoginButton"/);
});

function createFakeElement(tag = "div", props = {}) {
  const classes = new Set(props.classes || []);
  const attrs = new Map(Object.entries(props.attrs || {}));
  const listeners = new Map();
  const styles = new Map();
  return {
    tagName: tag.toUpperCase(),
    id: props.id || "",
    type: props.type || "",
    value: props.value || "",
    disabled: false,
    textContent: "",
    clientWidth: props.clientWidth || 320,
    offsetWidth: props.offsetWidth || 320,
    children: props.children || [],
    style: {
      setProperty(k, v) { styles.set(k, v); },
      getPropertyValue(k) { return styles.get(k) || ""; }
    },
    classList: {
      add(...names) { names.forEach((n) => classes.add(n)); },
      remove(...names) { names.forEach((n) => classes.delete(n)); },
      toggle(name, force) {
        if (force === undefined) {
          if (classes.has(name)) { classes.delete(name); return false; }
          classes.add(name); return true;
        }
        if (force) classes.add(name); else classes.delete(name);
        return force;
      },
      contains(name) { return classes.has(name); }
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    removeAttribute(k) { attrs.delete(k); },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatch(type, event = {}) {
      (listeners.get(type) || []).forEach((fn) => fn(event));
    },
    focus() { this.focused = true; },
    contains(target) { return target === this || this.children.includes(target); },
    matches() { return false; },
    querySelector(sel) {
      return props.queryMap?.[sel] || null;
    },
    querySelectorAll(sel) {
      return props.queryAllMap?.[sel] || [];
    }
  };
}

test("SeungjinLoginU403 컨트롤러가 라벨 플로팅, 눈 토글, 오류 흔들림, 로딩→체크 전환을 처리한다", async () => {
  const accountInput = createFakeElement("input", { id: "accountId", type: "text" });
  const passwordInput = createFakeElement("input", { id: "password", type: "password" });
  const accountField = createFakeElement("div", {
    classes: ["u403-f"],
    children: [accountInput],
    queryMap: { ".u403-in": accountInput }
  });
  const passwordField = createFakeElement("div", {
    classes: ["u403-f", "u403-pw"],
    children: [passwordInput],
    queryMap: { ".u403-in": passwordInput }
  });
  const eyeBtn = createFakeElement("button", { classes: ["u403-eye"], attrs: { "aria-pressed": "false" } });
  const goBtn = createFakeElement("button", { classes: ["u403-go"] });
  const msgEl = createFakeElement("p", { id: "loginMessage", classes: ["u403-msg"] });
  const liveEl = createFakeElement("p", { classes: ["u403-live"] });
  const formEl = createFakeElement("form", { classes: ["u403-form"], clientWidth: 324 });
  const rootEl = createFakeElement("div", {
    classes: ["u403"],
    queryMap: {
      ".u403-form": formEl,
      ".u403-eye": eyeBtn,
      ".u403-go": goBtn,
      ".u403-msg": msgEl,
      ".u403-live": liveEl
    },
    queryAllMap: {
      ".u403-f": [accountField, passwordField]
    }
  });

  const sandbox = {
    window: null,
    matchMedia: () => ({ matches: true }),
    addEventListener() {},
    setTimeout: (fn) => { fn(); return 1; },
    requestAnimationFrame: (fn) => fn()
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(u403Js, sandbox);

  const ctrl = sandbox.SeungjinLoginU403.enhance(rootEl);
  assert.ok(ctrl);
  assert.equal(goBtn.style.getPropertyValue("--u403-btn-w"), "324px");

  // Focus floats label up; empty blur drops it back
  accountInput.dispatch("focus");
  assert.equal(accountField.classList.contains("is-f"), true);
  assert.equal(accountField.classList.contains("is-up"), true);
  accountInput.dispatch("blur");
  assert.equal(accountField.classList.contains("is-up"), false);

  // Autofill animationstart & :-webkit-autofill pseudo-class float label immediately
  accountInput.value = "";
  accountInput.dispatch("blur");
  assert.equal(accountField.classList.contains("is-up"), false);
  accountInput.dispatch("animationstart", { animationName: "u403-autofill-start" });
  assert.equal(accountField.classList.contains("is-up"), true);
  accountInput.matches = (sel) => sel === ":-webkit-autofill";
  accountInput.dispatch("blur");
  assert.equal(accountField.classList.contains("is-up"), true);
  accountInput.matches = () => false;
  accountInput.dispatch("animationstart", { animationName: "u403-autofill-cancel" });
  assert.equal(accountField.classList.contains("is-up"), false);

  // Typing keeps label floating
  accountInput.value = "admin";
  accountInput.dispatch("input");
  assert.equal(accountField.classList.contains("is-up"), true);

  // Blinking eye toggle
  eyeBtn.dispatch("click");
  assert.equal(passwordInput.type, "text");
  assert.equal(eyeBtn.getAttribute("aria-pressed"), "true");
  eyeBtn.dispatch("click");
  assert.equal(passwordInput.type, "password");
  assert.equal(eyeBtn.getAttribute("aria-pressed"), "false");

  // Error shakes password field & sets red underline + ARIA
  passwordInput.value = "wrong";
  ctrl.setError("비밀번호가 맞지 않아요", "password");
  assert.equal(passwordField.classList.contains("is-err"), true);
  assert.equal(passwordField.classList.contains("is-shake"), true);
  assert.equal(passwordInput.getAttribute("aria-invalid"), "true");
  assert.equal(passwordInput.getAttribute("aria-describedby"), "loginMessage");
  assert.equal(msgEl.classList.contains("is-on"), true);
  assert.equal(passwordInput.focused, true);

  // Typing clears error
  passwordInput.value = "correct";
  passwordInput.dispatch("input");
  assert.equal(passwordField.classList.contains("is-err"), false);
  assert.equal(msgEl.classList.contains("is-on"), false);

  // Busy -> Success morph
  ctrl.setBusy(true);
  assert.equal(goBtn.classList.contains("is-busy"), true);
  assert.equal(goBtn.disabled, true);
  assert.equal(goBtn.getAttribute("aria-busy"), "true");

  await ctrl.setSuccess("로그인되었습니다.");
  assert.equal(goBtn.classList.contains("is-busy"), false);
  assert.equal(goBtn.classList.contains("is-ok"), true);
  assert.equal(liveEl.textContent, "로그인되었습니다.");

  // Reset restores idle state
  ctrl.reset();
  assert.equal(goBtn.classList.contains("is-ok"), false);
  assert.equal(goBtn.disabled, false);
});
