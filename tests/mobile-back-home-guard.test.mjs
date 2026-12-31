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

function createMobileRuntime({ activeScreen = "home", local = makeStorage(), session = makeStorage(), isActive = false } = {}) {
  const userActivation = { isActive, hasBeenActive: isActive };
  // Model Chromium HistoryManipulationIntervention: pushState without active user gesture poisons the departed entry as skippable.
  const historyStack = [{ idx: 0, state: null, url: "/mobile/", skippable: false }];
  let historyIndex = 0;
  let closedCalls = 0;
  let shownHome = 0;
  let closedScanner = 0;
  let openedScanner = 0;
  let stoppedCamera = 0;
  let startedCamera = 0;
  let releasedStream = 0;
  let closedQuantity = 0;
  let closedConfirm = 0;
  let savedShipping = 0;
  let savedMove = 0;
  let exitModalPayload = null;
  let exitedPastBase = false;

  const history = {
    get length() { return historyStack.length; },
    get state() { return historyStack[historyIndex]?.state ?? null; },
    replaceState(state, _title, url) {
      historyStack[historyIndex] = { ...historyStack[historyIndex], state, url: url || historyStack[historyIndex].url };
    },
    pushState(state, _title, url) {
      if (!userActivation.isActive) {
        historyStack[historyIndex].skippable = true;
      }
      historyStack.splice(historyIndex + 1);
      historyStack.push({ idx: historyStack.length, state, url: url || "/mobile/", skippable: false });
      historyIndex = historyStack.length - 1;
    },
    back() {
      let next = historyIndex - 1;
      while (next >= 0 && historyStack[next].skippable) {
        next -= 1;
      }
      if (next < 0) {
        exitedPastBase = true;
        return false;
      }
      historyIndex = next;
      return true;
    }
  };

  const elements = {
    homeScreen: { classList: makeClassList(activeScreen === "home" ? ["active"] : []) },
    shippingScreen: { classList: makeClassList(activeScreen === "shipping" ? ["active"] : []) },
    inventoryMoveScreen: { classList: makeClassList(activeScreen === "inventoryMove" ? ["active"] : []) },
    loginScreen: { classList: makeClassList(activeScreen === "login" ? ["active"] : []) },
    scannerScreen: { hidden: true },
    confirmModal: { hidden: true },
    mobileExitModal: { hidden: true },
    cancelMobileExitButton: { focus() {} },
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
    navigator: { userActivation },
    window: {
      SEUNGJIN_CONFIG: { ENV: "prod" },
      location: { pathname: "/mobile/", search: "" },
      history,
      close() { closedCalls += 1; },
      setTimeout() { return 1; }
    },
    document: {
      hidden: false,
      body: { classList: makeClassList([]) },
      querySelector: () => null
    },
    state: {
      user: { accountId: "worker1", name: "작업자" },
      isExitingMobileApp: false,
      isExitConfirmOpen: false,
      mobileBackGuardArmed: false,
      isHandlingPopState: false,
      ignoringPopStateCount: 0,
      scannedShippingRows: [],
      scannedMoveRows: [],
      scannerInputMode: "camera",
      selectedInventoryMoveAction: ""
    },
    elements,
    releaseScannerStream() {
      releasedStream += 1;
      elements.scannerScreen.hidden = true;
    },
    stopScannerCamera() { stoppedCamera += 1; },
    stopShippingClock() {},
    startShippingClock() {},
    resumeShippingClock() {},
    flushHardwareScannerView() {},
    getReusableScannerStream: () => null,
    startScannerCamera: () => { startedCamera += 1; return Promise.resolve(); },
    openScanner() {
      openedScanner += 1;
      elements.scannerScreen.hidden = false;
      context.saveCurrentRoute(context.getCurrentMobileRouteName());
    },
    saveScannedShippingRows() { savedShipping += 1; },
    saveScannedMoveRows() { savedMove += 1; },
    showHome() {
      shownHome += 1;
      elements.shippingScreen.classList.remove("active");
      elements.inventoryMoveScreen.classList.remove("active");
      elements.homeScreen.classList.add("active");
      context.popMobileHistoryStepIf("route");
    },
    showShipping() {
      elements.homeScreen.classList.remove("active");
      elements.shippingScreen.classList.add("active");
      context.pushMobileHistoryStep("route", "shipping");
    },
    showInventoryMove() {
      elements.homeScreen.classList.remove("active");
      elements.inventoryMoveScreen.classList.add("active");
      context.pushMobileHistoryStep("route", "inventoryMove");
    },
    closeScanner() {
      closedScanner += 1;
      elements.scannerScreen.hidden = true;
      context.popMobileHistoryStepIf("overlay", "scanner");
    },
    closeShippingQuantityEditor() {
      closedQuantity += 1;
      elements.shippingQuantityModal.hidden = true;
      context.popMobileHistoryStepIf("overlay", "quantity");
    },
    closeShippingBoxPicker() { elements.shippingBoxPickerModal.hidden = true; },
    closeManualShippingPicker() { elements.manualShippingModal.hidden = true; },
    closeProductImageModal() { elements.productImageModal.hidden = true; },
    closeShippingSortMenu() { elements.shippingFilterMenu.hidden = true; },
    closeShippingCardMenu() {},
    closeConfirmModal() {
      const wasExit = context.state.isExitConfirmOpen === true;
      closedConfirm += 1;
      elements.confirmModal.hidden = true;
      context.state.isExitConfirmOpen = false;
      if (wasExit && !context.state.isExitingMobileApp) {
        context.armMobileBackGuard();
      }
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
    "hasActiveMobileUserGesture", "getMobileBaseHistoryUrl", "getCurrentMobileRouteName",
    "handleMobileUserActivationForBackGuard", "armMobileBackGuard", "pushMobileHistoryStep", "popMobileHistoryStepIf",
    "handleMobileHomeKeyGuard", "performMobileAppExitStep", "exitMobileApp",
    "openMobileExitConfirmModal", "closeMobileExitConfirmModal", "handleMobilePopState", "handleMobilePageShow",
    "handlePageVisibilityChange", "handleMobilePageHide",
    "readPersistentSavedRoute", "restoreSavedRoute", "saveCurrentRoute",
    "readSavedSession", "saveSession"
  ]) {
    const match = source.match(new RegExp(`^function ${name}\\([^]*?\\n\\}`, "m"));
    assert.ok(match, `missing function ${name}`);
    vm.runInContext(match[0], context);
  }

  function pressBack() {
    userActivation.isActive = false;
    const stayed = history.back();
    if (stayed) {
      context.handleMobilePopState();
    }
    return stayed;
  }

  function tap(fn) {
    userActivation.isActive = true;
    userActivation.hasBeenActive = true;
    context.handleMobileUserActivationForBackGuard();
    if (fn) fn();
    userActivation.isActive = false;
  }

  return {
    context,
    elements,
    local,
    session,
    history,
    historyStack,
    pressBack,
    tap,
    stats: () => ({
      closedCalls, shownHome, closedScanner, openedScanner, stoppedCamera, startedCamera, releasedStream, closedQuantity, closedConfirm,
      savedShipping, savedMove, exitModalPayload, historyIndex, historyLength: historyStack.length, exitedPastBase
    })
  };
}

test("PWA 매니페스트는 홈버튼 후 재실행 시 기존 앱 창을 유지하도록 launch_handler를 선언한다", () => {
  assert.deepEqual(manifest.launch_handler, { client_mode: ["focus-existing", "auto"] });
  assert.equal(manifest.display, "standalone");
});

test("초기 로드 시 사용자 제스처 전에는 pushState로 base 엔트리를 오염시키지 않고, 첫 터치 시에만 가드를 활성화한다", () => {
  const app = createMobileRuntime({ activeScreen: "home", isActive: false });
  assert.equal(app.context.armMobileBackGuard(), false);
  assert.equal(app.stats().historyLength, 1);
  assert.equal(app.historyStack[0].skippable, false);

  // User taps anywhere on screen (touchend / click)
  app.tap();
  assert.equal(app.stats().historyLength, 2);
  assert.equal(app.historyStack[0].skippable, false);
  assert.equal(app.history.state.seungjinMobileBackGuard, "trap");

  // Pressing back must land on base (NOT skipped by Chromium!) and show exit confirm modal
  assert.equal(app.pressBack(), true);
  assert.equal(app.stats().exitedPastBase, false);
  assert.equal(app.context.state.isExitConfirmOpen, true);
  assert.equal(app.elements.mobileExitModal.hidden, false);
});

test("하위 화면·스캐너·모달에서 연속 뒤로가기 눌러도 크롬에 건너뛰어지지 않고 순서대로 닫힌 뒤 종료 확인 팝업을 띄운다", () => {
  const app = createMobileRuntime({ activeScreen: "home", isActive: false });

  // 1) User taps 출고 관리 -> pushes [base, trap(home), route(shipping)]
  app.tap(() => app.context.showShipping());
  assert.equal(app.historyStack.every((entry) => !entry.skippable), true);

  // 2) User taps QR 스캔 -> pushes overlay(scanner)
  app.tap(() => {
    app.elements.scannerScreen.hidden = false;
    app.context.pushMobileHistoryStep("overlay", "scanner");
  });

  // 3) User taps 수량 -> pushes overlay(quantity)
  app.tap(() => {
    app.elements.shippingQuantityModal.hidden = false;
    app.context.pushMobileHistoryStep("overlay", "quantity");
  });

  // Consecutive Back presses with ZERO intermediate taps:
  assert.equal(app.pressBack(), true);
  assert.equal(app.stats().closedQuantity, 1);
  assert.equal(app.elements.scannerScreen.hidden, false);

  assert.equal(app.pressBack(), true);
  assert.equal(app.stats().closedScanner, 1);
  assert.equal(app.elements.shippingScreen.classList.contains("active"), true);

  assert.equal(app.pressBack(), true);
  assert.equal(app.stats().shownHome, 1);
  assert.equal(app.elements.homeScreen.classList.contains("active"), true);
  assert.equal(app.context.state.isExitConfirmOpen, false);

  // 4th Back on main screen lands at base, auto-saves work, and opens dedicated exit prompt!
  assert.equal(app.pressBack(), true);
  assert.equal(app.stats().exitedPastBase, false);
  assert.equal(app.context.state.isExitConfirmOpen, true);
  assert.equal(app.elements.mobileExitModal.hidden, false);
  assert.equal(app.stats().savedShipping, 1);
  assert.equal(app.stats().savedMove, 1);

  // Tapping 계속 사용하기 closes popup and re-arms trap with real user activation
  app.tap(() => app.context.closeMobileExitConfirmModal());
  assert.equal(app.context.state.isExitConfirmOpen, false);
  assert.equal(app.elements.mobileExitModal.hidden, true);
  assert.equal(app.history.state.seungjinMobileBackGuard, "trap");

  // Back #1 again shows exit prompt at base; Back #2 exits natively past base!
  assert.equal(app.pressBack(), true);
  assert.equal(app.context.state.isExitConfirmOpen, true);
  assert.equal(app.pressBack(), false);
  assert.equal(app.stats().exitedPastBase, true);
});

test("하드웨어 홈 키는 입력창 밖에서 앱 이탈을 막고, 백그라운드 전환 후에도 세션과 현재 화면을 복원한다", () => {
  const local = makeStorage();
  const app = createMobileRuntime({ activeScreen: "shipping", local, isActive: true });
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

test("QR 스캔 화면에서 홈으로 나갔다 돌아와도 스캐너가 닫히지 않고 카메라만 재시작하며, OS 재로딩 시에도 스캐너와 처리유형을 복원한다", () => {
  const local = makeStorage();
  const app = createMobileRuntime({ activeScreen: "inventoryMove", local, isActive: true });
  app.context.state.selectedInventoryMoveAction = "audit";
  app.elements.scannerScreen.hidden = false;
  app.context.saveCurrentRoute("inventoryMove");

  // 1) Home button -> visibilitychange(hidden) + pagehide
  app.context.document.hidden = true;
  app.context.handlePageVisibilityChange();
  app.context.handleMobilePageHide();

  // Scanner UI must remain open (only camera stream stopped, releaseScannerStream not called)
  assert.equal(app.elements.scannerScreen.hidden, false);
  assert.equal(app.stats().releasedStream, 0);
  assert.ok(app.stats().stoppedCamera >= 2);

  // 2) Return to app -> visibilitychange(visible) + pageshow
  app.context.document.hidden = false;
  app.context.handlePageVisibilityChange();
  app.context.handleMobilePageShow();
  assert.equal(app.elements.scannerScreen.hidden, false);
  assert.ok(app.stats().startedCamera >= 2);

  // 3) Even if OS discarded and reloaded the PWA tab, restoreSavedRoute reopens scanner + selected action
  const reloaded = createMobileRuntime({ activeScreen: "login", local, session: makeStorage() });
  reloaded.context.restoreSavedRoute();
  assert.equal(reloaded.elements.inventoryMoveScreen.classList.contains("active"), true);
  assert.equal(reloaded.elements.scannerScreen.hidden, false);
  assert.equal(reloaded.stats().openedScanner, 1);
  assert.equal(reloaded.context.state.selectedInventoryMoveAction, "audit");
});
