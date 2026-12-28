import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";

const source = readFileSync(new URL("../frontend/mobile/mobile.js", import.meta.url), "utf8");
const manifest = JSON.parse(readFileSync(new URL("../frontend/mobile/manifest.webmanifest", import.meta.url), "utf8"));

function makeStorage() {
  const map = new Map();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key)
  };
}

function makeClassList(initial = []) {
  const set = new Set(initial);
  return {
    add: (...names) => names.forEach((n) => set.add(n)),
    remove: (...names) => names.forEach((n) => set.delete(n)),
    contains: (name) => set.has(name),
    toggle: (name, force) => (force === undefined ? (set.has(name) ? (set.delete(name), false) : (set.add(name), true)) : (force ? set.add(name) : set.delete(name), Boolean(force)))
  };
}

function createMobileRuntime({ activeScreen = "home", local = makeStorage(), session = makeStorage() } = {}) {
  const historyStack = [{ idx: 0, state: null }];
  let historyIndex = 0;
  let closedCalls = 0;
  let shownHome = 0;
  let closedScanner = 0;
  let closedQuantity = 0;
  let closedConfirm = 0;
  let savedShipping = 0;
  let savedMove = 0;
  let exitModalPayload = null;

  const history = {
    get length() { return historyStack.length; },
    get state() { return historyStack[historyIndex]?.state ?? null; },
    replaceState(state) {
      historyStack[historyIndex] = { idx: historyIndex, state };
    },
    pushState(state) {
      historyStack.splice(historyIndex + 1);
      historyStack.push({ idx: historyStack.length, state });
      historyIndex = historyStack.length - 1;
    },
    back() {
      if (historyIndex > 0) {
        historyIndex -= 1;
      }
    }
  };

  const elements = {
    homeScreen: { classList: makeClassList(activeScreen === "home" ? ["active"] : []) },
    shippingScreen: { classList: makeClassList(activeScreen === "shipping" ? ["active"] : []) },
    inventoryMoveScreen: { classList: makeClassList(activeScreen === "inventoryMove" ? ["active"] : []) },
    loginScreen: { classList: makeClassList(activeScreen === "login" ? ["active"] : []) },
    scannerScreen: { hidden: true },
    confirmModal: { hidden: true },
    shippingQuantityModal: { hidden: true },
    shippingBoxPickerModal: { hidden: true },
    manualShippingModal: { hidden: true },
    productImageModal: { hidden: true },
    shippingFilterMenu: { hidden: true },
    autoLogin: { checked: false }
  };

  const context = vm.createContext({
    localStorage: local,
    sessionStorage: session,
    console: { warn() {} },
    window: {
      SEUNGJIN_CONFIG: { ENV: "prod" },
      history,
      close() { closedCalls += 1; },
      setTimeout() { return 1; }
    },
    document: {
      hidden: false,
      querySelector: () => null
    },
    state: {
      user: { accountId: "worker1", name: "작업자" },
      isExitingMobileApp: false,
      isExitConfirmOpen: false,
      mobileBackGuardArmed: false,
      scannedShippingRows: [],
      scannedMoveRows: []
    },
    elements,
    releaseScannerStream() {},
    stopShippingClock() {},
    startShippingClock() {},
    flushHardwareScannerView() {},
    getReusableScannerStream: () => null,
    startScannerCamera: () => Promise.resolve(),
    saveScannedShippingRows() { savedShipping += 1; },
    saveScannedMoveRows() { savedMove += 1; },
    showHome() {
      shownHome += 1;
      elements.shippingScreen.classList.remove("active");
      elements.inventoryMoveScreen.classList.remove("active");
      elements.homeScreen.classList.add("active");
    },
    showShipping() {
      elements.homeScreen.classList.remove("active");
      elements.shippingScreen.classList.add("active");
    },
    showInventoryMove() {
      elements.homeScreen.classList.remove("active");
      elements.inventoryMoveScreen.classList.add("active");
    },
    closeScanner() {
      closedScanner += 1;
      elements.scannerScreen.hidden = true;
    },
    closeShippingQuantityEditor() {
      closedQuantity += 1;
      elements.shippingQuantityModal.hidden = true;
    },
    closeShippingBoxPicker() { elements.shippingBoxPickerModal.hidden = true; },
    closeManualShippingPicker() { elements.manualShippingModal.hidden = true; },
    closeProductImageModal() { elements.productImageModal.hidden = true; },
    closeShippingSortMenu() { elements.shippingFilterMenu.hidden = true; },
    closeShippingCardMenu() {},
    closeConfirmModal() {
      closedConfirm += 1;
      elements.confirmModal.hidden = true;
      context.state.isExitConfirmOpen = false;
    },
    openCallbackConfirm(payload) {
      exitModalPayload = payload;
      elements.confirmModal.hidden = false;
    },
    getMobileCacheUserKey() {
      return String(context.state.user?.accountId || "");
    }
  });

  for (const name of ["SESSION_KEY", "PERSISTENT_SESSION_KEY", "ROUTE_KEY", "PERSISTENT_ROUTE_KEY", "RESUME_SESSION_KEY", "MOBILE_BACK_GUARD_KEY"]) {
    const match = source.match(new RegExp(`^const ${name} = [^]*?;`, "m"));
    assert.ok(match, `missing const ${name}`);
    vm.runInContext(match[0], context);
  }
  for (const name of [
    "armMobileBackGuard", "handleMobileHomeKeyGuard", "performMobileAppExitStep",
    "exitMobileApp", "openMobileExitConfirmModal", "handleMobilePopState",
    "handleMobilePageShow", "handlePageVisibilityChange", "handleMobilePageHide",
    "readPersistentSavedRoute", "restoreSavedRoute", "saveCurrentRoute",
    "readSavedSession", "saveSession"
  ]) {
    const match = source.match(new RegExp(`^function ${name}\\([^]*?\\n\\}`, "m"));
    assert.ok(match, `missing function ${name}`);
    vm.runInContext(match[0], context);
  }

  return {
    context,
    elements,
    local,
    session,
    history,
    stats: () => ({
      closedCalls, shownHome, closedScanner, closedQuantity, closedConfirm,
      savedShipping, savedMove, exitModalPayload, historyIndex, historyLength: historyStack.length
    })
  };
}

test("PWA 매니페스트는 홈버튼 후 재실행 시 기존 앱 창을 유지하도록 launch_handler를 선언한다", () => {
  assert.deepEqual(manifest.launch_handler, { client_mode: ["focus-existing", "auto"] });
  assert.equal(manifest.display, "standalone");
});

test("하위 화면·스캐너·모달에서 뒤로가기 누르면 앱이 꺼지지 않고 순서대로 닫히고 메인으로 이동한다", () => {
  const app = createMobileRuntime({ activeScreen: "shipping" });
  app.context.armMobileBackGuard();
  assert.equal(app.history.state.seungjinMobileBackGuard, "trap");

  // 1) Quantity modal open above scanner -> closes quantity modal first
  app.elements.scannerScreen.hidden = false;
  app.elements.shippingQuantityModal.hidden = false;
  app.history.back();
  app.context.handleMobilePopState();
  assert.equal(app.stats().closedQuantity, 1);
  assert.equal(app.elements.scannerScreen.hidden, false);
  assert.equal(app.history.state.seungjinMobileBackGuard, "trap");

  // 2) Scanner open on shipping screen -> closes scanner next
  app.history.back();
  app.context.handleMobilePopState();
  assert.equal(app.stats().closedScanner, 1);
  assert.equal(app.elements.shippingScreen.classList.contains("active"), true);

  // 3) Shipping screen -> navigates back to home screen without opening exit confirm
  app.history.back();
  app.context.handleMobilePopState();
  assert.equal(app.stats().shownHome, 1);
  assert.equal(app.elements.homeScreen.classList.contains("active"), true);
  assert.equal(app.stats().exitModalPayload, null);
});

test("메인 화면에서 뒤로가기 누르면 종료 확인 팝업을 띄우고, 취소 시 유지·종료 선택 시에만 빠져나간다", () => {
  const app = createMobileRuntime({ activeScreen: "home" });
  app.context.armMobileBackGuard();

  // First back on main screen -> opens exit confirmation popup
  app.history.back();
  app.context.handleMobilePopState();
  assert.equal(app.context.state.isExitConfirmOpen, true);
  assert.equal(app.elements.confirmModal.hidden, false);
  assert.equal(app.stats().exitModalPayload?.title, "앱 종료 확인");
  assert.equal(app.stats().exitModalPayload?.acceptLabel, "종료");
  assert.equal(app.stats().closedCalls, 0);

  // Pressing back while exit modal is open dismisses it and keeps app alive
  app.history.back();
  app.context.handleMobilePopState();
  assert.equal(app.stats().closedConfirm, 1);
  assert.equal(app.context.state.isExitConfirmOpen, false);
  assert.equal(app.context.state.isExitingMobileApp, false);

  // Back again -> open exit modal -> confirm exit
  app.history.back();
  app.context.handleMobilePopState();
  const onConfirm = app.stats().exitModalPayload.onConfirm;
  app.context.closeConfirmModal();
  onConfirm();
  assert.equal(app.context.state.isExitingMobileApp, true);
  assert.equal(app.stats().savedShipping, 1);
  assert.equal(app.stats().savedMove, 1);

  // Simulated popstate from stepping past trap triggers final exit step
  app.context.handleMobilePopState();
  assert.equal(app.stats().closedCalls, 1);
});

test("하드웨어 홈 키는 입력창 밖에서 앱 이탈을 막고, 백그라운드 전환 후에도 세션과 현재 화면을 복원한다", () => {
  const local = makeStorage();
  const app = createMobileRuntime({ activeScreen: "shipping", local });
  app.context.saveSession({ accountId: "worker1", name: "작업자" });
  app.context.saveCurrentRoute("shipping");

  let prevented = false;
  app.context.handleMobileHomeKeyGuard({
    key: "BrowserHome",
    target: { tagName: "BODY" },
    preventDefault() { prevented = true; },
    stopPropagation() {}
  });
  assert.equal(prevented, true);

  let inputPrevented = false;
  app.context.handleMobileHomeKeyGuard({
    key: "Home",
    target: { tagName: "INPUT" },
    preventDefault() { inputPrevented = true; },
    stopPropagation() {}
  });
  assert.equal(inputPrevented, false);

  // Simulate OS Home button backgrounding and sessionStorage eviction
  app.context.document.hidden = true;
  app.context.handlePageVisibilityChange();
  app.context.handleMobilePageHide();
  assert.ok(app.stats().savedShipping >= 2);
  assert.ok(app.stats().savedMove >= 2);

  const freshSession = makeStorage();
  const resumed = createMobileRuntime({ activeScreen: "login", local, session: freshSession });
  const restoredUser = resumed.context.readSavedSession({ autoLogin: false });
  assert.equal(restoredUser?.accountId, "worker1");
  resumed.context.restoreSavedRoute();
  assert.equal(resumed.elements.shippingScreen.classList.contains("active"), true);
});
