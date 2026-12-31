const API_URL = window.SEUNGJIN_CONFIG?.API_URL || "";
const SESSION_KEY = "seungjinMobileSession";
const PERSISTENT_SESSION_KEY = "seungjinMobilePersistentSession";
const LOGIN_PREFERENCES_KEY = "seungjinMobileLoginPreferences";
const ROUTE_KEY = "seungjinMobileRoute";
const PERSISTENT_ROUTE_KEY = `seungjinMobilePersistentRoute:v1:${window.SEUNGJIN_CONFIG?.ENV || "prod"}`;
const RESUME_SESSION_KEY = `seungjinMobileResumeSession:v1:${window.SEUNGJIN_CONFIG?.ENV || "prod"}`;
const MOBILE_BACK_GUARD_KEY = "seungjinMobileBackGuard";
const SCANNED_ROWS_KEY = "seungjinMobileScannedRows";
const PERSISTENT_SCANNED_ROWS_KEY = "seungjinMobilePersistentScannedRows";
const MOVE_ROWS_KEY = "seungjinMobileMoveRows";
const PERSISTENT_MOVE_ROWS_KEY = `seungjinMobilePersistentMoveRows:v1:${window.SEUNGJIN_CONFIG?.ENV || "prod"}`;
const SCANNER_MODE_KEY = "seungjinMobileScannerMode";
const SCANNER_CAMERA_KEY = "seungjinMobileCamera:v1";
const DASHBOARD_CACHE_KEY = `seungjinMobileDashboardCache:v5:${window.SEUNGJIN_CONFIG?.ENV || "prod"}`;
const DASHBOARD_CACHE_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const DASHBOARD_BACKGROUND_REFRESH_MS = 45 * 1000;
const SCANNER_DEVICE_CORES = Number(navigator.hardwareConcurrency) || 8;
const SCANNER_DEVICE_MEMORY_GB = Number(navigator.deviceMemory) || 8;
const IS_ANDROID_SCANNER = /Android/i.test(navigator.userAgent);
const ANDROID_VERSION_MATCH = navigator.userAgent.match(/Android\s+(\d+)/i);
const ANDROID_MAJOR_VERSION = Number(ANDROID_VERSION_MATCH?.[1]) || 0;
const IS_LEGACY_ANDROID_SCANNER = IS_ANDROID_SCANNER && (
  (ANDROID_MAJOR_VERSION > 0 && ANDROID_MAJOR_VERSION <= 10)
  || SCANNER_DEVICE_CORES <= 4
  || SCANNER_DEVICE_MEMORY_GB <= 4
);
const IS_LOW_POWER_SCANNER = IS_LEGACY_ANDROID_SCANNER
  || SCANNER_DEVICE_CORES <= 4
  || SCANNER_DEVICE_MEMORY_GB <= 3
  || (IS_ANDROID_SCANNER && SCANNER_DEVICE_MEMORY_GB <= 4);
const BARCODE_DETECT_INTERVAL_MS = IS_LOW_POWER_SCANNER ? 280 : 210;
const JSQR_DETECT_INTERVAL_MS = IS_LOW_POWER_SCANNER ? 300 : 220;
const JSQR_FAST_MAX_EDGE = IS_LOW_POWER_SCANNER ? 480 : 640;
const JSQR_DETAIL_MAX_EDGE = IS_LOW_POWER_SCANNER ? 720 : 960;
const JSQR_DETAIL_SCAN_INTERVAL = IS_LOW_POWER_SCANNER ? 8 : 6;
const JSQR_NATIVE_FALLBACK_INTERVAL = IS_LOW_POWER_SCANNER ? 4 : 3;
const NATIVE_DETECT_TIMEOUT_MS = IS_LOW_POWER_SCANNER ? 420 : 560;
const SLOW_NATIVE_DETECT_MS = IS_LOW_POWER_SCANNER ? 150 : 190;
const SLOW_NATIVE_DETECT_LIMIT = 3;
const JSQR_TRANSIENT_ERROR_NOTICE_LIMIT = 3;
const SCAN_PROCESSING_LOCK_MS = 380;
const HARDWARE_SCANNER_RENDER_INTERVAL_MS = 100;
const HARDWARE_SCANNER_BATCH_SIZE = 8;
const HARDWARE_SCANNER_IDLE_SUBMIT_MIN_MS = 80;
const HARDWARE_SCANNER_IDLE_SUBMIT_MAX_MS = 480;
const HARDWARE_SCANNER_IDLE_GAP_MULTIPLIER = 4;
const HARDWARE_SCANNER_FAST_SUBMIT_MIN_LENGTH = 10;
const HARDWARE_SCANNER_SHORT_INPUT_SUBMIT_MS = 900;
const HARDWARE_SCANNER_INTER_KEY_RESET_MS = IS_LOW_POWER_SCANNER ? 3200 : 1400;
const HARDWARE_SCANNER_STATUS_UPDATE_MS = IS_LOW_POWER_SCANNER ? 120 : 70;
const KOREAN_SCANNER_INITIAL_KEYS = ["r", "R", "s", "e", "E", "f", "a", "q", "Q", "t", "T", "d", "w", "W", "c", "z", "x", "v", "g"];
const KOREAN_SCANNER_MEDIAL_KEYS = ["k", "o", "i", "O", "j", "p", "u", "P", "h", "hk", "ho", "hl", "y", "n", "nj", "np", "nl", "b", "m", "ml", "l"];
const KOREAN_SCANNER_FINAL_KEYS = ["", "r", "R", "rt", "s", "sw", "sg", "e", "f", "fr", "fa", "fq", "ft", "fx", "fv", "fg", "a", "q", "Q", "qt", "t", "T", "d", "w", "c", "z", "x", "v", "g"];
const KOREAN_SCANNER_COMPATIBILITY_KEYS = new Map([
  ["ㄱ", "r"], ["ㄲ", "R"], ["ㄳ", "rt"], ["ㄴ", "s"], ["ㄵ", "sw"], ["ㄶ", "sg"],
  ["ㄷ", "e"], ["ㄸ", "E"], ["ㄹ", "f"], ["ㄺ", "fr"], ["ㄻ", "fa"], ["ㄼ", "fq"],
  ["ㄽ", "ft"], ["ㄾ", "fx"], ["ㄿ", "fv"], ["ㅀ", "fg"], ["ㅁ", "a"], ["ㅂ", "q"],
  ["ㅃ", "Q"], ["ㅄ", "qt"], ["ㅅ", "t"], ["ㅆ", "T"], ["ㅇ", "d"], ["ㅈ", "w"],
  ["ㅉ", "W"], ["ㅊ", "c"], ["ㅋ", "z"], ["ㅌ", "x"], ["ㅍ", "v"], ["ㅎ", "g"],
  ["ㅏ", "k"], ["ㅐ", "o"], ["ㅑ", "i"], ["ㅒ", "O"], ["ㅓ", "j"], ["ㅔ", "p"],
  ["ㅕ", "u"], ["ㅖ", "P"], ["ㅗ", "h"], ["ㅘ", "hk"], ["ㅙ", "ho"], ["ㅚ", "hl"],
  ["ㅛ", "y"], ["ㅜ", "n"], ["ㅝ", "nj"], ["ㅞ", "np"], ["ㅟ", "nl"], ["ㅠ", "b"],
  ["ㅡ", "m"], ["ㅢ", "ml"], ["ㅣ", "l"]
]);
const SHIPPING_CLOCK_INTERVAL_MS = 1000;
const SCAN_SUCCESS_VIBRATION = [140, 45, 90];
const SCAN_DUPLICATE_VIBRATION = [60, 35, 60];
const SCAN_COMPLETE_VIBRATION = [180, 60, 120];
// Canonical inventory writes share one state version. Keep mobile batch writes
// sequential so scanned product groups do not conflict with each other.
const SHIPPING_ACTION_CONCURRENCY = 1;
const SHIPPING_BOX_ICON_SRC = "../assets/line-icons/package.svg?v=20261016-thin-r116";
const INVENTORY_STORAGE_OPTIONS = [
  "미지정",
  "현장",
  "A",
  "B-1",
  "B-2",
  "C-1",
  "C-2",
  "D-1",
  "D-2",
  "E-1",
  "E-2",
  "F-1",
  "F-2",
  "G-1",
  "G[출고대기]",
  "H-1",
  "I"
];
const INVENTORY_MOVE_SCAN_ACTIONS = {
  move: { label: "자리이동", target: "이동 위치" },
  takeout: { label: "반출", target: "반출" },
  transfer: { label: "이관", target: "이관" },
  injection: { label: "사출재고 등록", target: "사출재고" },
  audit: { label: "재고 실물 확인", target: "실물확인" },
  discard: { label: "박스 폐기", target: "폐기" },
  cancelInbound: { label: "입고 취소" }
};
const SHIPPING_SORT_OPTIONS = [
  { key: "productName", label: "이름순" },
  { key: "clientName", label: "거래처명순" },
  { key: "boxQuantity", label: "박스당 수량 많은 순" },
  { key: "scannedBoxes", label: "최근 스캔순" },
  { key: "quantity", label: "수량 많은 순" }
];
const CLIENT_TONE_CLASS_NAMES = [
  "client-tone-sky",
  "client-tone-violet",
  "client-tone-emerald",
  "client-tone-coral",
  "client-tone-amber",
  "client-tone-teal",
  "client-tone-rose"
];
const CLIENT_TONE_BY_KEY = {
  미지정: "client-tone-unassigned",
  아이원아이텍: "client-tone-iwon",
  리치코스: "client-tone-richcos",
  장업시스템: "client-tone-jangeop",
  anp: "client-tone-anp",
  정훈: "client-tone-jeonghun",
  케이알: "client-tone-kr",
  코스엔텍: "client-tone-cosentec",
  금호eng: "client-tone-kumho",
  뉴파트너스: "client-tone-newpartners",
  필립텍: "client-tone-philiptech",
  이루팩: "client-tone-irupack",
  디엠: "client-tone-dm",
  보경: "client-tone-bogyeong",
  cpi: "client-tone-cpi",
  더승진2공장: "client-tone-seungjin2",
  sj패키지: "client-tone-sjpackage",
  에스제이패키지: "client-tone-sjpackage",
  명신코스텍: "client-tone-myeongsin"
};

const state = {
  user: null,
  dashboard: [],
  dashboardSnapshot: null,
  manualShippingCatalog: null,
  mobileInventoryVersion: null,
  mobileInventoryRequest: 0,
  mobileProductOverview: new Map(),
  dashboardLoadedAt: 0,
  dashboardStateVersion: null,
  pendingShippingStateVersion: null,
  dashboardLoadPromise: null,
  filteredRows: [],
  scannedShippingRows: [],
  scannerSessionShippingKeys: [],
  scannedMoveRows: [],
  query: "",
  moveQuery: "",
  shippingSortMode: "scannedBoxes",
  showCompletedShippingBoxes: false,
  activeWorkflow: "shipping",
  selectedShippingItem: null,
  selectedShippingAction: "complete",
  isExitingMobileApp: false,
  isExitConfirmOpen: false,
  mobileBackGuardArmed: false,
  isHandlingPopState: false,
  ignoringPopStateCount: 0,
  activeTransferReturnBoxes: [],
  activeTransferReturnMode: "transfer",
  selectedInventoryMoveMode: "single",
  selectedInventoryMoveAction: "",
  inventoryMoveBoxScopes: {},
  inventoryMoveDestinationMode: "individual",
  inventoryMoveBulkStorage: "",
  inventoryMoveSurveyId: "",
  selectedInventoryAuditScope: "scannedProducts",
  selectedInventoryAuditAnchor: null,
  selectedConfirmMode: "item",
  selectedConfirmCallback: null,
  isCompletingShipping: false,
  scannerStream: null,
  scannerCameraGeneration: 0,
  scannerCameraDevices: [],
  scannerPreferredCameraId: "",
  scannerTimer: null,
  scannerCanvas: null,
  scannerCanvasContext: null,
  scannerCameraRequestPending: false,
  scannerTorchTrack: null,
  scannerTorchSupported: false,
  scannerTorchEnabled: false,
  scannerTorchPending: false,
  scannerFocusRequestPending: false,
  scannerFocusFeedbackTimer: null,
  scannerTuneTimers: [],
  scannerInputMode: "camera",
  scannerViewDirty: false,
  hardwareScannerBuffer: "",
  hardwareScannerLastInputAt: 0,
  hardwareScannerMaxInputGapMs: 0,
  hardwareScannerSubmitTimer: null,
  hardwareScannerStatusTimer: null,
  hardwareScannerBufferRevision: 0,
  hardwareScannerLastStatusAt: 0,
  hardwareScannerQueue: [],
  hardwareScannerQueueProcessing: false,
  hardwareScannerQueuePromise: null,
  hardwareScannerSession: 0,
  hardwareScannerRenderTimer: null,
  hardwareScannerViewDirty: false,
  scannerLastValue: "",
  isProcessingScan: false,
  clockTimer: null,
  scannerSheetStartY: 0,
  scannerSheetDeltaY: 0,
  scannerSheetDragging: false,
  scannerSheetMoved: false,
  boxPickerProduct: null,
  boxPickerEditingGroupKey: "",
  boxPickerTargetItems: [],
  boxPickerMode: "edit",
  boxPickerSource: "card",
  quantityEditorItems: [],
  quantityEditorSelectedIndex: -1,
  manualShippingQuery: "",
  manualShippingViewportBaseHeight: 0,
  activeProductImageUrls: [],
  activeProductImageIndex: 0,
  activeProductImageName: "",
  productImageSwipePointerId: null,
  productImageSwipeStartX: 0,
  productImageSwipeStartY: 0,
  productImageSwipeDeltaX: 0
};

let activeShippingCardMenu = null;
let dashboardQrIndex = null;
let qrDecoderLoadPromise = null;
const scannerTrackControlQueues = new WeakMap();
let quantityEditorReturnFocus = null;
let confirmDialogReturnFocus = null;

const elements = {
  loginScreen: document.querySelector("#loginScreen"),
  homeScreen: document.querySelector("#homeScreen"),
  shippingScreen: document.querySelector("#shippingScreen"),
  inventoryMoveScreen: document.querySelector("#inventoryMoveScreen"),
  bottomNav: document.querySelector("#bottomNav"),
  loginForm: document.querySelector("#mobileLoginForm"),
  accountId: document.querySelector("#mobileAccountId"),
  password: document.querySelector("#mobilePassword"),
  togglePassword: document.querySelector("#toggleMobilePassword"),
  saveAccount: document.querySelector("#saveMobileAccount"),
  savePassword: document.querySelector("#saveMobilePassword"),
  autoLogin: document.querySelector("#enableMobileAutoLogin"),
  loginMessage: document.querySelector("#mobileLoginMessage"),
  adminLoginButton: document.querySelector("#adminLoginButton"),
  logoutButton: document.querySelector("#mobileLogoutButton"),
  mobileUserName: document.querySelector("#mobileUserName"),
  shippingSearchInput: document.querySelector("#shippingSearchInput"),
  shippingSearchBatch: document.querySelector("#shippingSearchBatch"),
  shippingSearchBatchSummary: document.querySelector("#shippingSearchBatchSummary"),
  completeShippingSearchButton: document.querySelector("#completeShippingSearchButton"),
  shippingLiveDate: document.querySelector("#shippingLiveDate"),
  shippingLiveTime: document.querySelector("#shippingLiveTime"),
  mobileShippingCount: document.querySelector("#mobileShippingCount"),
  mobileShippingBoxTotal: document.querySelector("#mobileShippingBoxTotal"),
  mobileShippingQuantityTotal: document.querySelector("#mobileShippingQuantityTotal"),
  refreshShippingButton: document.querySelector("#refreshShippingButton"),
  showCompletedShippingToggle: document.querySelector("#showCompletedShippingToggle"),
  filterShippingButton: document.querySelector("#filterShippingButton"),
  shippingFilterMenu: document.querySelector("#shippingFilterMenu"),
  shippingListPanel: document.querySelector("#shippingListPanel"),
  openScannerButton: document.querySelector("#openScannerButton"),
  openManualShippingButton: document.querySelector("#openManualShippingButton"),
  manualShippingModal: document.querySelector("#manualShippingModal"),
  closeManualShippingButton: document.querySelector("#closeManualShippingButton"),
  manualShippingSearchInput: document.querySelector("#manualShippingSearchInput"),
  manualShippingProductList: document.querySelector("#manualShippingProductList"),
  shippingBoxPickerModal: document.querySelector("#shippingBoxPickerModal"),
  shippingBoxPickerTitle: document.querySelector("#shippingBoxPickerTitle"),
  closeShippingBoxPickerButton: document.querySelector("#closeShippingBoxPickerButton"),
  cancelShippingBoxPickerButton: document.querySelector("#cancelShippingBoxPickerButton"),
  boxPickerBoxStage: document.querySelector("#boxPickerBoxStage"),
  boxPickerClientName: document.querySelector("#boxPickerClientName"),
  boxPickerProductName: document.querySelector("#boxPickerProductName"),
  boxPickerProductMeta: document.querySelector("#boxPickerProductMeta"),
  boxPickerSectionTitle: document.querySelector("#boxPickerSectionTitle"),
  boxPickerSectionDescription: document.querySelector("#boxPickerSectionDescription"),
  boxPickerSelectAll: document.querySelector("#boxPickerSelectAll"),
  boxPickerBoxList: document.querySelector("#boxPickerBoxList"),
  boxPickerSelectedCount: document.querySelector("#boxPickerSelectedCount"),
  confirmShippingBoxPickerButton: document.querySelector("#confirmShippingBoxPickerButton"),
  shippingQuantityModal: document.querySelector("#shippingQuantityModal"),
  shippingQuantityForm: document.querySelector("#shippingQuantityForm"),
  closeShippingQuantityButton: document.querySelector("#closeShippingQuantityButton"),
  cancelShippingQuantityButton: document.querySelector("#cancelShippingQuantityButton"),
  confirmShippingQuantityButton: document.querySelector("#confirmShippingQuantityButton"),
  shippingQuantityClientName: document.querySelector("#shippingQuantityClientName"),
  shippingQuantityProductName: document.querySelector("#shippingQuantityProductName"),
  shippingQuantityBoxCount: document.querySelector("#shippingQuantityBoxCount"),
  shippingQuantityBoxList: document.querySelector("#shippingQuantityBoxList"),
  shippingQuantitySelectedBox: document.querySelector("#shippingQuantitySelectedBox"),
  shippingQuantityInput: document.querySelector("#shippingQuantityInput"),
  shippingQuantityMessage: document.querySelector("#shippingQuantityMessage"),
  decreaseShippingQuantityButton: document.querySelector("#decreaseShippingQuantityButton"),
  increaseShippingQuantityButton: document.querySelector("#increaseShippingQuantityButton"),
  inventoryMoveSearchInput: document.querySelector("#inventoryMoveSearchInput"),
  inventoryMoveLiveDate: document.querySelector("#inventoryMoveLiveDate"),
  inventoryMoveLiveTime: document.querySelector("#inventoryMoveLiveTime"),
  inventoryMoveCount: document.querySelector("#inventoryMoveCount"),
  refreshInventoryMoveButton: document.querySelector("#refreshInventoryMoveButton"),
  inventoryMoveListPanel: document.querySelector("#inventoryMoveListPanel"),
  openInventoryScannerButton: document.querySelector("#openInventoryScannerButton"),
  productImageModal: document.querySelector("#productImageModal"),
  productImageModalTitle: document.querySelector("#productImageModalTitle"),
  productImageModalStage: document.querySelector("#productImageModalStage"),
  productImageModalTrack: document.querySelector("#productImageModalTrack"),
  productImageModalCounter: document.querySelector("#productImageModalCounter"),
  productImageModalThumbnails: document.querySelector("#productImageModalThumbnails"),
  closeProductImageModalButton: document.querySelector("#closeProductImageModalButton"),
  confirmModal: document.querySelector("#confirmModal"),
  confirmEyebrow: document.querySelector("#confirmEyebrow"),
  confirmIcon: document.querySelector("#confirmIcon"),
  confirmTitle: document.querySelector("#confirmTitle"),
  confirmMessage: document.querySelector("#confirmMessage"),
  confirmSubjectLabel: document.querySelector("#confirmSubjectLabel"),
  confirmProductName: document.querySelector("#confirmProductName"),
  confirmMetaList: document.querySelector("#confirmMetaList"),
  mobileInventoryAuditScopeControls: document.querySelector("#mobileInventoryAuditScopeControls"),
  mobileInventoryAuditScopeList: document.querySelector("#mobileInventoryAuditScopeList"),
  mobileInventoryAuditStorage: document.querySelector("#mobileInventoryAuditStorage"),
  mobileTransferReturnControls: document.querySelector("#mobileTransferReturnControls"),
  mobileTransferReturnHeading: document.querySelector("#mobileTransferReturnHeading"),
  mobileTransferReturnBoxList: document.querySelector("#mobileTransferReturnBoxList"),
  mobileTransferReturnBoxSummary: document.querySelector("#mobileTransferReturnBoxSummary"),
  mobileTransferReturnStorage: document.querySelector("#mobileTransferReturnStorage"),
  mobileTransferReturnStatusLegend: document.querySelector("#mobileTransferReturnStatusLegend"),
  mobileTransferReturnStoredLabel: document.querySelector("#mobileTransferReturnStoredLabel"),
  mobileTransferReturnPendingHelp: document.querySelector("#mobileTransferReturnPendingHelp"),
  mobileTransferReturnMessage: document.querySelector("#mobileTransferReturnMessage"),
  closeConfirmButton: document.querySelector("#closeConfirmButton"),
  cancelConfirmButton: document.querySelector("#cancelConfirmButton"),
  acceptConfirmButton: document.querySelector("#acceptConfirmButton"),
  mobileExitModal: document.querySelector("#mobileExitModal"),
  cancelMobileExitButton: document.querySelector("#cancelMobileExitButton"),
  scannerScreen: document.querySelector("#scannerScreen"),
  scannerCamera: document.querySelector("#scannerCamera"),
  scannerTitle: document.querySelector("#scannerTitle"),
  scannerTip: document.querySelector("#scannerTip"),
  scannerVideo: document.querySelector("#scannerVideo"),
  scannerFocusButton: document.querySelector("#scannerFocusButton"),
  scannerCameraSwitchButton: document.querySelector("#scannerCameraSwitchButton"),
  hardwareScannerPanel: document.querySelector("#hardwareScannerPanel"),
  hardwareScannerStatus: document.querySelector("#hardwareScannerStatus"),
  scannerHelpText: document.querySelector("#scannerHelpText"),
  scannerListPanel: document.querySelector("#scannerListPanel"),
  scannerSheetHandle: document.querySelector("#scannerSheetHandle"),
  scannerScannedCount: document.querySelector("#scannerScannedCount"),
  scannerScannedList: document.querySelector("#scannerScannedList"),
  closeScannerButton: document.querySelector("#closeScannerButton"),
  toggleFlashButton: document.querySelector("#toggleFlashButton"),
  albumQrButton: document.querySelector("#albumQrButton"),
  scannerModeToggleButton: document.querySelector("#scannerModeToggleButton"),
  inventoryMoveActionPicker: document.querySelector("#inventoryMoveActionPicker"),
  scannerPendingButton: document.querySelector("#scannerPendingButton"),
  scannerDoneButton: document.querySelector("#scannerDoneButton"),
  scannerInjectionButton: document.querySelector("#scannerInjectionButton"),
  scannerInventoryAuditButton: document.querySelector("#scannerInventoryAuditButton"),
  toast: document.querySelector("#mobileToast")
};

initializeMobileApp();

async function initializeMobileApp() {
  renderShippingSortMenu();
  renderMobileTransferReturnStorageOptions();
  bindEvents();
  updateShippingClock();
  const loginPreferences = restoreLoginPreferences();
  syncLoginFieldStates();

  const savedSession = readSavedSession(loginPreferences);
  const requiresSupabaseSession = window.SeungjinDataGateway?.enabled;
  if (savedSession && (!requiresSupabaseSession || window.SeungjinDataGateway.hasSession(savedSession))) {
    state.user = savedSession;
    state.scannedShippingRows = readSavedScannedRows();
    state.scannedMoveRows = readSavedMoveRows();
    if (!window.SeungjinDataGateway?.canRead("getMobileInventory")) await restoreCachedDashboard();
    if (state.user !== savedSession) return;
    restoreSavedRoute();
    return;
  }

  if (savedSession && requiresSupabaseSession) {
    sessionStorage.removeItem(SESSION_KEY);
    try {
      localStorage.removeItem(PERSISTENT_SESSION_KEY);
      if (typeof RESUME_SESSION_KEY === "string") localStorage.removeItem(RESUME_SESSION_KEY);
    } catch (error) {
      // Private browsing or device policy can block persistent storage.
    }
  }

  showScreen("login");
}

function bindEvents() {
  elements.loginForm?.addEventListener("submit", handleAdminLogin);
  elements.togglePassword?.addEventListener("click", togglePassword);
  elements.accountId?.addEventListener("input", syncLoginFieldStates);
  elements.password?.addEventListener("input", syncLoginFieldStates);
  elements.saveAccount?.addEventListener("change", handleLoginPreferenceChange);
  elements.savePassword?.addEventListener("change", handleLoginPreferenceChange);
  elements.autoLogin?.addEventListener("change", handleLoginPreferenceChange);
  elements.logoutButton?.addEventListener("click", logout);
  elements.refreshShippingButton?.addEventListener("click", handleRefreshShipping);
  elements.completeShippingSearchButton?.addEventListener("click", openSearchShippingConfirmModal);
  elements.showCompletedShippingToggle?.addEventListener("click", toggleCompletedShippingBoxes);
  elements.filterShippingButton?.addEventListener("click", (event) => {
    event.stopPropagation();
    toggleShippingSortMenu();
  });
  elements.shippingFilterMenu?.addEventListener("click", handleShippingSortMenuClick);
  elements.shippingSearchInput?.addEventListener("input", (event) => {
    state.query = normalizeSearchText(event.target.value);
    applyShippingFilters();
  });
  elements.openScannerButton?.addEventListener("click", openScanner);
  elements.openManualShippingButton?.addEventListener("click", openManualShippingPicker);
  elements.closeManualShippingButton?.addEventListener("click", closeManualShippingPicker);
  elements.manualShippingSearchInput?.addEventListener("input", (event) => {
    state.manualShippingQuery = normalizeSearchText(event.target.value);
    renderManualShippingProducts();
  });
  elements.manualShippingSearchInput?.addEventListener("focus", syncManualShippingViewport);
  elements.manualShippingProductList?.addEventListener("click", handleManualShippingProductClick);
  elements.closeShippingBoxPickerButton?.addEventListener("click", closeShippingBoxPicker);
  elements.cancelShippingBoxPickerButton?.addEventListener("click", closeShippingBoxPicker);
  elements.boxPickerBoxList?.addEventListener("change", handleBoxPickerBoxChange);
  elements.boxPickerSelectAll?.addEventListener("change", handleBoxPickerSelectAll);
  elements.confirmShippingBoxPickerButton?.addEventListener("click", updateSelectedShippingBoxes);
  elements.closeShippingQuantityButton?.addEventListener("click", closeShippingQuantityEditor);
  elements.cancelShippingQuantityButton?.addEventListener("click", closeShippingQuantityEditor);
  elements.shippingQuantityForm?.addEventListener("submit", handleShippingQuantitySubmit);
  elements.shippingQuantityBoxList?.addEventListener("change", handleShippingQuantityBoxChange);
  elements.shippingQuantityInput?.addEventListener("input", syncShippingQuantityValidation);
  elements.shippingQuantityInput?.addEventListener("focus", (event) => event.target.select());
  elements.decreaseShippingQuantityButton?.addEventListener("click", () => adjustShippingQuantity(-1));
  elements.increaseShippingQuantityButton?.addEventListener("click", () => adjustShippingQuantity(1));
  elements.openInventoryScannerButton?.addEventListener("click", openInventoryMoveScanner);
  elements.refreshInventoryMoveButton?.addEventListener("click", handleRefreshInventoryMove);
  elements.closeProductImageModalButton?.addEventListener("click", closeProductImageModal);
  elements.inventoryMoveSearchInput?.addEventListener("input", (event) => {
    state.moveQuery = normalizeSearchText(event.target.value);
    renderInventoryMoveList();
  });
  elements.closeScannerButton?.addEventListener("click", closeScanner);
  elements.scannerFocusButton?.addEventListener("click", handleScannerFocusRequest);
  elements.scannerCameraSwitchButton?.addEventListener("click", switchScannerCamera);
  elements.albumQrButton?.addEventListener("click", () => {
    showToast("앨범 QR 선택은 다음 단계에서 연결합니다.");
  });
  elements.scannerModeToggleButton?.addEventListener("click", toggleScannerInputMode);
  elements.inventoryMoveActionPicker?.addEventListener("change", handleInventoryMoveActionChange);
  document.querySelectorAll("[data-move-controls]").forEach((panel) => {
    panel.addEventListener("change", handleInventoryMoveControlsChange);
    panel.addEventListener("click", (event) => {
      const button = event.target.closest("[data-move-batch]");
      if (button) openScannedInventoryMoveConfirmModal(button.dataset.moveBatch);
    });
  });
  elements.scannerScannedList?.addEventListener("click", handleScannerListClick);
  elements.scannerScannedList?.addEventListener("change", handleScannerListChange);
  elements.scannerPendingButton?.addEventListener("click", handleScannerPendingAction);
  elements.scannerDoneButton?.addEventListener("click", handleScannerDoneAction);
  elements.scannerInjectionButton?.addEventListener("click", handleScannerInjectionAction);
  elements.scannerInventoryAuditButton?.addEventListener("click", handleScannerInventoryAuditAction);
  elements.toggleFlashButton?.addEventListener("click", toggleScannerTorch);
  elements.cancelConfirmButton?.addEventListener("click", closeConfirmModal);
  elements.closeConfirmButton?.addEventListener("click", closeConfirmModal);
  elements.acceptConfirmButton?.addEventListener("click", handleConfirmShipping);
  elements.cancelMobileExitButton?.addEventListener("click", closeMobileExitConfirmModal);
  elements.mobileExitModal?.addEventListener("click", (event) => {
    if (event.target === elements.mobileExitModal) {
      closeMobileExitConfirmModal();
    }
  });
  elements.mobileInventoryAuditScopeList?.addEventListener("change", handleInventoryAuditScopeChange);
  elements.mobileTransferReturnBoxList?.addEventListener("change", syncMobileTransferReturnSummary);
  bindScannerSheetEvents();
  document.addEventListener("keydown", handleHardwareScannerKeydown);
  document.addEventListener("compositionend", handleHardwareScannerCompositionEnd);
  document.addEventListener("paste", handleHardwareScannerPaste);
  document.addEventListener("visibilitychange", handlePageVisibilityChange);
  window.addEventListener("focus", resumeShippingClock);
  window.addEventListener("pageshow", handleMobilePageShow);
  window.addEventListener("popstate", handleMobilePopState);
  document.addEventListener("touchend", handleMobileUserActivationForBackGuard, { capture: true, passive: true });
  document.addEventListener("pointerup", handleMobileUserActivationForBackGuard, { capture: true, passive: true });
  document.addEventListener("click", handleMobileUserActivationForBackGuard, { capture: true, passive: true });
  document.addEventListener("keydown", handleMobileHomeKeyGuard, true);
  document.addEventListener("click", closeShippingSortMenu);
  document.addEventListener("click", handleProductImageClick);
  document.addEventListener("click", handleShippingCardMenuDocumentClick);
  document.addEventListener("keydown", handleShippingCardMenuKeydown);
  document.addEventListener("keydown", handleShippingQuantityKeydown);
  document.addEventListener("keydown", handleConfirmDialogKeydown);
  document.addEventListener("keydown", handleProductImageKeydown);
  document.addEventListener("error", handleProductImageError, true);
  window.addEventListener("pagehide", handleMobilePageHide);
  window.addEventListener("resize", syncManualShippingViewport);
  window.addEventListener("resize", fitProductImageModalTitle);
  window.visualViewport?.addEventListener("resize", syncManualShippingViewport);
  window.visualViewport?.addEventListener("scroll", syncManualShippingViewport);

  document.querySelectorAll("[data-mobile-route]").forEach((button) => {
    button.addEventListener("click", () => navigate(button.dataset.mobileRoute));
  });

  elements.shippingListPanel?.addEventListener("click", (event) => {
    const menuSummary = event.target.closest(".shipping-card-menu > summary");
    if (menuSummary) {
      event.preventDefault();
      event.stopPropagation();
      toggleShippingCardMenu(menuSummary.parentElement);
      return;
    }

    const menuItem = event.target.closest(".shipping-card-menu-popover [role='menuitem']");
    if (menuItem) {
      closeShippingCardMenu(menuItem.closest(".shipping-card-menu"));
    }

    const detailsSummary = event.target.closest(".shipping-product-details > summary");
    if (detailsSummary) {
      event.preventDefault();
      toggleShippingProductDetails(detailsSummary.parentElement);
      return;
    }

    const addButton = event.target.closest("[data-mobile-shipping-add]");
    if (addButton) {
      const item = state.filteredRows.find((row) => getShippingKey(row) === addButton.dataset.mobileShippingAdd);
      if (item) {
        openShippingBoxAdder(item);
      }
      return;
    }

    const editButton = event.target.closest("[data-mobile-shipping-edit]");
    if (editButton) {
      const item = state.filteredRows.find((row) => getShippingKey(row) === editButton.dataset.mobileShippingEdit);
      if (item) {
        openShippingBoxEditor(item);
      }
      return;
    }

    const quantityButton = event.target.closest("[data-mobile-shipping-quantity]");
    if (quantityButton) {
      openShippingQuantityEditor(quantityButton.dataset.mobileShippingQuantity);
      return;
    }

    const removeButton = event.target.closest("[data-mobile-shipping-remove]");
    if (removeButton) {
      confirmRemoveScannedShippingGroup(removeButton.dataset.mobileShippingRemove);
      return;
    }

    const shippingButton = event.target.closest("[data-mobile-shipping]");
    if (!shippingButton) {
      return;
    }

    const key = shippingButton.dataset.mobileShipping;
    const action = shippingButton.dataset.mobileShippingAction || "complete";
    const item = state.filteredRows.find((row) => getShippingKey(row) === key);
    if (item) {
      if (action === "complete") {
        openShippingCompletionPicker(item);
      } else if (action === "cancelPending") {
        openShippingPendingCancellationPicker(item);
      } else {
        openConfirmModal(item, action);
      }
    }
  });

  elements.shippingListPanel?.addEventListener("keydown", handleShippingDetailsKeydown);

  elements.inventoryMoveListPanel?.addEventListener("click", handleInventoryMoveListClick);
  elements.inventoryMoveListPanel?.addEventListener("change", handleInventoryMoveListChange);

  elements.confirmModal?.addEventListener("click", (event) => {
    if (event.target === elements.confirmModal) {
      closeConfirmModal();
    }
  });
  elements.shippingBoxPickerModal?.addEventListener("click", (event) => {
    if (event.target === elements.shippingBoxPickerModal) {
      closeShippingBoxPicker();
    }
  });
  elements.manualShippingModal?.addEventListener("click", (event) => {
    if (event.target === elements.manualShippingModal) {
      closeManualShippingPicker();
    }
  });
  elements.shippingQuantityModal?.addEventListener("click", (event) => {
    if (event.target === elements.shippingQuantityModal) {
      closeShippingQuantityEditor();
    }
  });
  elements.productImageModal?.addEventListener("click", (event) => {
    if (event.target === elements.productImageModal) {
      closeProductImageModal();
    }
  });
  elements.productImageModalStage?.addEventListener("pointerdown", startProductImageSwipe);
  elements.productImageModalStage?.addEventListener("pointermove", moveProductImageSwipe);
  elements.productImageModalStage?.addEventListener("pointerup", endProductImageSwipe);
  elements.productImageModalStage?.addEventListener("pointercancel", cancelProductImageSwipe);
  elements.productImageModalThumbnails?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-product-image-modal-index]");
    if (!button) {
      return;
    }
    state.activeProductImageIndex = Number(button.dataset.productImageModalIndex) || 0;
    renderProductImageModal();
  });
}

function toggleShippingProductDetails(details) {
  if (!(details instanceof HTMLDetailsElement) || details.dataset.detailsAnimating === "true") {
    return;
  }

  if (details.open) {
    void setShippingProductDetailsOpen(details, false);
    return;
  }

  openShippingProductDetails(details);
}

function openShippingProductDetails(details, options = {}) {
  if (!(details instanceof HTMLDetailsElement)) {
    return;
  }

  elements.shippingListPanel?.querySelectorAll(".shipping-product-details[open]").forEach((candidate) => {
    if (candidate !== details) {
      void setShippingProductDetailsOpen(candidate, false);
    }
  });

  void setShippingProductDetailsOpen(details, true).then(() => {
    if (options.scroll) {
      details.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  });
}

function setShippingProductDetailsOpen(details, shouldOpen) {
  const content = details.querySelector(".shipping-product-details-content");
  if (!content) {
    return Promise.resolve();
  }

  if (details.dataset.detailsAnimating === "true") {
    const currentTargetIsOpen = details.dataset.detailsAnimationTarget === "open";
    const currentAnimation = details.shippingDetailsAnimationPromise || Promise.resolve();
    if (currentTargetIsOpen === shouldOpen) {
      return currentAnimation;
    }
    return currentAnimation.then(() => setShippingProductDetailsOpen(details, shouldOpen));
  }

  if (details.open === shouldOpen) {
    return Promise.resolve();
  }

  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  if (reduceMotion || typeof content.animate !== "function") {
    details.open = shouldOpen;
    return Promise.resolve();
  }

  details.dataset.detailsAnimating = "true";
  details.dataset.detailsAnimationTarget = shouldOpen ? "open" : "closed";
  content.getAnimations().forEach((animation) => animation.cancel());

  if (shouldOpen) {
    content.style.height = "0px";
    content.style.opacity = "0";
    content.style.transform = "translateY(-6px)";
    details.open = true;
  }

  const contentHeight = content.scrollHeight;
  const animation = content.animate(
    shouldOpen
      ? [
          { height: "0px", opacity: 0, transform: "translateY(-6px)" },
          { height: `${Math.round(contentHeight * 1.02)}px`, opacity: 1, transform: "translateY(1px)", offset: 0.78 },
          { height: `${contentHeight}px`, opacity: 1, transform: "translateY(0)" }
        ]
      : [
          { height: `${contentHeight}px`, opacity: 1, transform: "translateY(0)" },
          { height: "0px", opacity: 0, transform: "translateY(-5px)" }
        ],
    {
      duration: shouldOpen ? 500 : 340,
      easing: shouldOpen ? "cubic-bezier(0.16, 1, 0.3, 1)" : "cubic-bezier(0.4, 0, 0.2, 1)",
      fill: "both"
    }
  );

  const animationPromise = new Promise((resolve) => {
    const finish = () => {
      if (!shouldOpen) {
        details.open = false;
      }
      content.style.removeProperty("height");
      content.style.removeProperty("opacity");
      content.style.removeProperty("transform");
      delete details.dataset.detailsAnimating;
      delete details.dataset.detailsAnimationTarget;
      delete details.shippingDetailsAnimationPromise;
      resolve();
    };
    animation.addEventListener("finish", finish, { once: true });
    animation.addEventListener("cancel", finish, { once: true });
  });
  details.shippingDetailsAnimationPromise = animationPromise;
  return animationPromise;
}

function handleShippingDetailsKeydown(event) {
  const summary = event.target.closest(".shipping-product-details > summary");
  if (!summary) {
    return;
  }

  const details = summary.parentElement;
  if (event.key === "Escape" && details?.open) {
    event.preventDefault();
    summary.focus();
    void setShippingProductDetailsOpen(details, false);
    return;
  }

  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
    return;
  }

  const summaries = Array.from(elements.shippingListPanel.querySelectorAll(".shipping-product-details > summary"));
  const currentIndex = summaries.indexOf(summary);
  if (currentIndex < 0 || !summaries.length) {
    return;
  }

  event.preventDefault();
  let nextIndex = currentIndex;
  if (event.key === "ArrowDown") {
    nextIndex = (currentIndex + 1) % summaries.length;
  } else if (event.key === "ArrowUp") {
    nextIndex = (currentIndex - 1 + summaries.length) % summaries.length;
  } else if (event.key === "Home") {
    nextIndex = 0;
  } else if (event.key === "End") {
    nextIndex = summaries.length - 1;
  }
  summaries[nextIndex]?.focus();
}

function toggleShippingCardMenu(menu) {
  if (!(menu instanceof HTMLDetailsElement) || menu.dataset.menuAnimating === "true") {
    return;
  }

  if (menu.open) {
    closeShippingCardMenu(menu, { restoreFocus: true });
    return;
  }

  openShippingCardMenu(menu);
}

function openShippingCardMenu(menu) {
  if (!(menu instanceof HTMLDetailsElement)) {
    return;
  }

  if (activeShippingCardMenu && activeShippingCardMenu !== menu) {
    closeShippingCardMenu(activeShippingCardMenu, { immediate: true });
  }

  const summary = menu.querySelector(":scope > summary");
  const popover = menu.querySelector(":scope > .shipping-card-menu-popover");
  const gooLayer = menu.querySelector(":scope > .shipping-card-menu-goo");
  const gooMorph = gooLayer?.querySelector(".shipping-card-menu-goo-morph");
  if (!summary || !popover || !gooLayer || !gooMorph) {
    menu.open = true;
    return;
  }

  activeShippingCardMenu = menu;
  menu.open = true;
  menu.dataset.menuAnimating = "true";
  menu.dataset.menuState = "opening";
  summary.setAttribute("aria-expanded", "true");

  const items = Array.from(popover.querySelectorAll("[role='menuitem']"));
  items.forEach((item, index) => {
    item.tabIndex = index === 0 ? 0 : -1;
    item.style.setProperty("--menu-item-index", index);
  });

  const panelWidth = Math.ceil(popover.getBoundingClientRect().width);
  const panelHeight = Math.ceil(popover.scrollHeight);
  const triggerSize = Math.ceil(summary.getBoundingClientRect().width);
  const panelTop = 46;
  const layerHeight = panelTop + panelHeight;
  const closedClip = `inset(0px 0px ${layerHeight - triggerSize}px ${panelWidth - triggerSize}px round ${triggerSize / 2}px)`;
  const bridgeClip = `inset(0px 0px ${Math.max(0, layerHeight - panelTop - 18)}px ${Math.max(0, panelWidth - triggerSize - 10)}px round 17px)`;
  const openClip = `inset(${panelTop}px 0px 0px 0px round 18px)`;

  menu.style.setProperty("--shipping-menu-width", `${panelWidth}px`);
  menu.style.setProperty("--shipping-menu-height", `${panelHeight}px`);
  menu.style.setProperty("--shipping-menu-layer-height", `${layerHeight}px`);
  gooMorph.style.clipPath = closedClip;

  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  if (reduceMotion || typeof popover.animate !== "function") {
    gooMorph.style.clipPath = openClip;
    menu.dataset.menuState = "open";
    delete menu.dataset.menuAnimating;
    items[0]?.focus({ preventScroll: true });
    return;
  }

  gooMorph.getAnimations().forEach((animation) => animation.cancel());
  popover.getAnimations().forEach((animation) => animation.cancel());
  gooLayer.getAnimations().forEach((animation) => animation.cancel());

  const gooAnimation = gooMorph.animate(
    [
      { clipPath: closedClip },
      { clipPath: bridgeClip, offset: 0.42 },
      { clipPath: openClip, offset: 0.84 },
      { clipPath: openClip }
    ],
    { duration: 430, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "both" }
  );
  gooLayer.animate(
    [
      { transform: "scale(0.985)", opacity: 0.72 },
      { transform: "scale(1.012)", opacity: 1, offset: 0.74 },
      { transform: "scale(1)", opacity: 1 }
    ],
    { duration: 440, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "both" }
  );
  popover.animate(
    [
      {
        clipPath: `inset(0px 0px ${Math.max(0, panelHeight - triggerSize)}px ${Math.max(0, panelWidth - triggerSize)}px round 16px)`,
        opacity: 0,
        transform: "translateY(-8px) scale(0.97)"
      },
      { opacity: 0.42, offset: 0.38 },
      { clipPath: "inset(0px 0px 0px 0px round 18px)", opacity: 1, transform: "translateY(1px) scale(1.006)", offset: 0.82 },
      { clipPath: "inset(0px 0px 0px 0px round 18px)", opacity: 1, transform: "translateY(0) scale(1)" }
    ],
    { duration: 430, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "both" }
  );

  const finishOpen = () => {
    if (!menu.open || menu.dataset.menuState !== "opening") {
      return;
    }
    menu.dataset.menuState = "open";
    delete menu.dataset.menuAnimating;
    gooMorph.style.clipPath = openClip;
    items[0]?.focus({ preventScroll: true });
  };
  gooAnimation.addEventListener("finish", finishOpen, { once: true });
  gooAnimation.addEventListener("cancel", finishOpen, { once: true });
}

function closeShippingCardMenu(menu, options = {}) {
  if (!(menu instanceof HTMLDetailsElement) || !menu.open) {
    return;
  }

  const summary = menu.querySelector(":scope > summary");
  const popover = menu.querySelector(":scope > .shipping-card-menu-popover");
  const gooLayer = menu.querySelector(":scope > .shipping-card-menu-goo");
  const gooMorph = gooLayer?.querySelector(".shipping-card-menu-goo-morph");
  const shouldRestoreFocus = options.restoreFocus === true;
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

  const finishClose = () => {
    menu.open = false;
    summary?.setAttribute("aria-expanded", "false");
    delete menu.dataset.menuAnimating;
    delete menu.dataset.menuState;
    menu.style.removeProperty("--shipping-menu-height");
    menu.style.removeProperty("--shipping-menu-layer-height");
    popover?.getAnimations().forEach((animation) => animation.cancel());
    gooLayer?.getAnimations().forEach((animation) => animation.cancel());
    gooMorph?.getAnimations().forEach((animation) => animation.cancel());
    if (activeShippingCardMenu === menu) {
      activeShippingCardMenu = null;
    }
    if (shouldRestoreFocus) {
      summary?.focus({ preventScroll: true });
    }
  };

  if (options.immediate || reduceMotion || !popover || !gooMorph || typeof popover.animate !== "function") {
    finishClose();
    return;
  }

  if (menu.dataset.menuAnimating === "true") {
    popover.getAnimations().forEach((animation) => animation.cancel());
    gooLayer?.getAnimations().forEach((animation) => animation.cancel());
    gooMorph.getAnimations().forEach((animation) => animation.cancel());
  }

  menu.dataset.menuAnimating = "true";
  menu.dataset.menuState = "closing";
  const panelWidth = Math.ceil(popover.getBoundingClientRect().width);
  const panelHeight = Math.ceil(popover.scrollHeight);
  const triggerSize = Math.ceil(summary?.getBoundingClientRect().width || 32);
  const panelTop = 46;
  const layerHeight = panelTop + panelHeight;
  const openClip = `inset(${panelTop}px 0px 0px 0px round 18px)`;
  const closedClip = `inset(0px 0px ${layerHeight - triggerSize}px ${panelWidth - triggerSize}px round ${triggerSize / 2}px)`;

  const closeAnimation = gooMorph.animate(
    [
      { clipPath: openClip },
      { clipPath: closedClip }
    ],
    { duration: 250, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "both" }
  );
  popover.animate(
    [
      { clipPath: "inset(0px 0px 0px 0px round 18px)", opacity: 1, transform: "translateY(0) scale(1)" },
      {
        clipPath: `inset(0px 0px ${Math.max(0, panelHeight - triggerSize)}px ${Math.max(0, panelWidth - triggerSize)}px round 16px)`,
        opacity: 0,
        transform: "translateY(-7px) scale(0.97)"
      }
    ],
    { duration: 230, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "both" }
  );
  closeAnimation.addEventListener("finish", finishClose, { once: true });
}

function handleShippingCardMenuDocumentClick(event) {
  if (!activeShippingCardMenu || activeShippingCardMenu.contains(event.target)) {
    return;
  }
  closeShippingCardMenu(activeShippingCardMenu);
}

function handleShippingCardMenuKeydown(event) {
  const menu = event.target.closest?.(".shipping-card-menu");
  if (!(menu instanceof HTMLDetailsElement) || !menu.open) {
    return;
  }

  const summary = menu.querySelector(":scope > summary");
  const items = Array.from(menu.querySelectorAll(".shipping-card-menu-popover [role='menuitem']"));
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    closeShippingCardMenu(menu, { restoreFocus: true });
    return;
  }

  if (event.key === "Tab") {
    closeShippingCardMenu(menu);
    return;
  }

  if (!items.length || !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
    return;
  }

  event.preventDefault();
  const currentIndex = Math.max(0, items.indexOf(document.activeElement));
  let nextIndex = currentIndex;
  if (event.key === "ArrowDown") {
    nextIndex = (currentIndex + 1) % items.length;
  } else if (event.key === "ArrowUp") {
    nextIndex = (currentIndex - 1 + items.length) % items.length;
  } else if (event.key === "Home") {
    nextIndex = 0;
  } else if (event.key === "End") {
    nextIndex = items.length - 1;
  }
  items.forEach((item, index) => {
    item.tabIndex = index === nextIndex ? 0 : -1;
  });
  items[nextIndex]?.focus({ preventScroll: true });
  summary?.setAttribute("aria-expanded", "true");
}

function measureScannerSheetCollapsedOffset(panel) {
  if (!panel) {
    return 0;
  }
  const computedMargin = Number.parseFloat(window.getComputedStyle(panel).scrollMarginBottom);
  if (Number.isFinite(computedMargin) && computedMargin >= 0) {
    return computedMargin;
  }
  const panelHeight = panel.getBoundingClientRect().height || 0;
  return Math.max(0, Math.round(panelHeight * 0.42));
}

function getCurrentScannerSheetOffset(panel, fallbackOffset) {
  if (!panel) {
    return fallbackOffset;
  }
  const transform = window.getComputedStyle(panel).transform;
  if (!transform || transform === "none") {
    return fallbackOffset;
  }
  try {
    const matrix = new DOMMatrixReadOnly(transform);
    return Number.isFinite(matrix.m42) ? matrix.m42 : fallbackOffset;
  } catch (_error) {
    const match = transform.match(/matrix\([^,]+,[^,]+,[^,]+,[^,]+,[^,]+,\s*([^)]+)\)/);
    const parsed = match ? Number.parseFloat(match[1]) : Number.NaN;
    return Number.isFinite(parsed) ? parsed : fallbackOffset;
  }
}

function bindScannerSheetEvents() {
  const panel = elements.scannerListPanel;
  const handle = elements.scannerSheetHandle;
  if (!panel) {
    return;
  }
  const header = panel.querySelector(".scanner-list-header");
  const dragTargets = [handle, header].filter(Boolean);
  if (!dragTargets.length) {
    return;
  }

  let activePointerId = null;
  let capturedTarget = null;
  let startedOnHandle = false;
  let startY = 0;
  let startOffset = 0;
  let maxOffset = 0;
  let currentOffset = 0;
  let maxMoved = 0;
  let wasExpanded = false;
  let rafId = 0;
  let pendingOffset = null;
  let samples = [];
  let suppressHandleClickUntil = 0;

  const commitOffsetFrame = () => {
    rafId = 0;
    if (state.scannerSheetDragging && pendingOffset !== null) {
      panel.style.setProperty("--scanner-sheet-y", `${pendingOffset}px`);
    }
  };

  const cleanupWindowListeners = () => {
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerCancel);
  };

  const onPointerMove = (event) => {
    if (!state.scannerSheetDragging || event.pointerId !== activePointerId) {
      return;
    }

    const deltaY = event.clientY - startY;
    maxMoved = Math.max(maxMoved, Math.abs(deltaY));
    if (maxMoved >= 4 && event.cancelable) {
      event.preventDefault();
    }

    currentOffset = Math.max(0, Math.min(maxOffset, startOffset + deltaY));
    state.scannerSheetDeltaY = deltaY;

    const now = performance.now();
    samples.push([now, event.clientY]);
    while (samples.length > 2 && now - samples[0][0] > 110) {
      samples.shift();
    }

    pendingOffset = currentOffset;
    if (!rafId) {
      rafId = window.requestAnimationFrame(commitOffsetFrame);
    }
  };

  const finishDrag = (event, cancelled) => {
    if (!state.scannerSheetDragging) {
      return;
    }
    if (event && event.pointerId !== activePointerId) {
      return;
    }

    cleanupWindowListeners();
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (capturedTarget && activePointerId !== null) {
      try {
        capturedTarget.releasePointerCapture?.(activePointerId);
      } catch (_error) {
        // Ignore release errors when pointer capture was already released.
      }
    }

    const deltaY = state.scannerSheetDeltaY || (event ? event.clientY - startY : 0);
    const movedDistance = Math.max(maxMoved, Math.abs(deltaY));
    state.scannerSheetDragging = false;
    state.scannerSheetDeltaY = 0;
    activePointerId = null;
    capturedTarget = null;
    pendingOffset = null;

    let nextExpanded = wasExpanded;
    if (!cancelled) {
      if (movedDistance < 8) {
        if (startedOnHandle) {
          nextExpanded = !wasExpanded;
          suppressHandleClickUntil = performance.now() + 450;
          state.scannerSheetMoved = true;
        }
      } else {
        suppressHandleClickUntil = performance.now() + 450;
        state.scannerSheetMoved = true;
        let velocityY = 0;
        if (samples.length >= 2) {
          const first = samples[0];
          const last = samples[samples.length - 1];
          const dt = (last[0] - first[0]) / 1000;
          if (dt > 0.008) {
            velocityY = (last[1] - first[1]) / dt;
          }
        }
        if (velocityY <= -320 && deltaY < -10) {
          nextExpanded = true;
        } else if (velocityY >= 320 && deltaY > 10) {
          nextExpanded = false;
        } else if (maxOffset > 0) {
          const threshold = Math.min(44, maxOffset * 0.22);
          if (!wasExpanded) {
            nextExpanded = maxOffset - currentOffset >= threshold;
          } else {
            nextExpanded = currentOffset < threshold;
          }
        } else if (deltaY < -30) {
          nextExpanded = true;
        } else if (deltaY > 30) {
          nextExpanded = false;
        }
      }
    }

    panel.style.setProperty("--scanner-sheet-y", `${currentOffset}px`);
    panel.classList.remove("is-dragging");
    void panel.offsetWidth;
    panel.style.removeProperty("--scanner-sheet-y");
    setScannerSheetExpanded(nextExpanded);
  };

  const onPointerUp = (event) => finishDrag(event, false);
  const onPointerCancel = (event) => finishDrag(event, true);

  handle?.addEventListener("click", () => {
    if (performance.now() < suppressHandleClickUntil) {
      state.scannerSheetMoved = false;
      return;
    }
    if (state.scannerSheetMoved) {
      state.scannerSheetMoved = false;
      return;
    }
    toggleScannerSheet();
  });

  dragTargets.forEach((dragTarget) => {
    dragTarget.addEventListener("pointerdown", (event) => {
      if (event.isPrimary === false || (event.pointerType === "mouse" && event.button !== 0)) {
        return;
      }
      if (
        dragTarget !== handle &&
        event.target?.closest?.("button, input, select, textarea, a, label")
      ) {
        return;
      }

      maxOffset = measureScannerSheetCollapsedOffset(panel);
      wasExpanded = panel.classList.contains("expanded");
      const fallbackOffset = wasExpanded ? 0 : maxOffset;
      startOffset = Math.max(0, Math.min(maxOffset, getCurrentScannerSheetOffset(panel, fallbackOffset)));
      currentOffset = startOffset;
      startY = event.clientY;
      maxMoved = 0;
      activePointerId = event.pointerId;
      startedOnHandle = dragTarget === handle;
      samples = [[performance.now(), event.clientY]];
      state.scannerSheetDragging = true;
      state.scannerSheetStartY = event.clientY;
      state.scannerSheetDeltaY = 0;
      state.scannerSheetMoved = false;

      panel.classList.add("is-dragging");
      panel.style.setProperty("--scanner-sheet-y", `${currentOffset}px`);

      try {
        dragTarget.setPointerCapture?.(event.pointerId);
        capturedTarget = dragTarget;
      } catch (_error) {
        capturedTarget = null;
      }

      window.addEventListener("pointermove", onPointerMove, { passive: false });
      window.addEventListener("pointerup", onPointerUp);
      window.addEventListener("pointercancel", onPointerCancel);
    });
  });
}

function toggleScannerSheet() {
  setScannerSheetExpanded(!elements.scannerListPanel?.classList.contains("expanded"));
}

function setScannerSheetExpanded(expanded) {
  if (!elements.scannerListPanel) {
    return;
  }
  elements.scannerListPanel.classList.remove("is-dragging");
  elements.scannerListPanel.style.removeProperty("--scanner-sheet-y");
  elements.scannerListPanel.style.transform = "";
  elements.scannerListPanel.classList.toggle("expanded", Boolean(expanded));
  if (elements.scannerSheetHandle) {
    elements.scannerSheetHandle.setAttribute("aria-label", expanded ? "스캔 목록 접기" : "스캔 목록 펼치기");
    elements.scannerSheetHandle.setAttribute("aria-expanded", String(Boolean(expanded)));
  }
}

var mobileLoginU403 = null;

function getMobileLoginU403() {
  if (!mobileLoginU403 && elements.loginForm && window.SeungjinLoginU403?.enhance) {
    mobileLoginU403 = window.SeungjinLoginU403.enhance(
      elements.loginForm.closest(".u403") || elements.loginForm,
      { bindEyeToggle: false, busyText: "관리자 계정 확인 중입니다.", okText: "로그인했어요" }
    );
  }
  return mobileLoginU403;
}

function handleAdminLogin(event) {
  event.preventDefault();
  attemptAdminLogin();
}

async function attemptAdminLogin() {
  if (elements.adminLoginButton?.disabled) return;
  const loginU403 = getMobileLoginU403();
  const accountId = elements.accountId.value.trim();
  const password = elements.password.value.trim();
  setLoginMessage("");

  if (!accountId || !password) {
    setLoginMessage("직원번호와 비밀번호를 입력해주세요.");
    return;
  }

  if (!API_URL) {
    setLoginMessage("API 주소가 설정되지 않았습니다.");
    return;
  }

  setAdminLoginLoading(true);
  setLoginMessage("관리자 계정 확인 중입니다.", "info");

  let loginSucceeded = false;
  try {
    const result = await requestApi("login", { accountId, password }, { unwrap: false });
    const loginResult = result.data || result;

    if (!result.ok || !loginResult.success) {
      setLoginMessage(loginResult.message || result.message || "로그인에 실패했습니다.");
      return;
    }

    loginSucceeded = true;
    const signedInUser = {
      ...loginResult.user,
      supabaseSessionToken: loginResult.supabaseSessionToken || "",
      supabaseSessionExpiresAt: loginResult.supabaseSessionExpiresAt || ""
    };
    if (signedInUser.role === "movement_plan_viewer") {
      sessionStorage.setItem("seungjinAdminSession", JSON.stringify(signedInUser));
      if (loginU403) {
        await loginU403.setSuccess(loginResult.message || "로그인되었습니다.");
      }
      window.location.replace("../movement-plan-viewer.html");
      return;
    }
    state.user = signedInUser;
    saveLoginPreferences({ accountId, password });
    saveSession(state.user);
    if (!state.scannedShippingRows.length) {
      state.scannedShippingRows = readSavedScannedRows();
    }
    if (!state.scannedMoveRows.length) {
      state.scannedMoveRows = readSavedMoveRows();
    }
    const loggedInUser = state.user;
    if (loginU403) {
      await loginU403.setSuccess(loginResult.message || "로그인되었습니다.");
    }
    if (!window.SeungjinDataGateway?.canRead("getMobileInventory")) await restoreCachedDashboard();
    if (state.user !== loggedInUser) return;
    showHome();
  } catch (error) {
    setLoginMessage(error.message || "로그인 서버에 연결할 수 없습니다.");
  } finally {
    if (!loginSucceeded) {
      setAdminLoginLoading(false);
    }
  }
}

function setAdminLoginLoading(isLoading) {
  if (!elements.adminLoginButton) {
    return;
  }

  const loginU403 = getMobileLoginU403();
  if (loginU403) {
    elements.adminLoginButton.classList.remove("is-loading");
    loginU403.setBusy(isLoading);
    return;
  }

  elements.adminLoginButton.disabled = isLoading;
  elements.adminLoginButton.classList.toggle("is-loading", isLoading);
  elements.adminLoginButton.setAttribute("aria-busy", String(isLoading));

  const labelNode = Array.from(elements.adminLoginButton.childNodes).find(
    (node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim(),
  );

  if (!elements.adminLoginButton.dataset.defaultLabel && labelNode) {
    elements.adminLoginButton.dataset.defaultLabel = labelNode.textContent.trim();
  }

  if (labelNode) {
    const label = isLoading ? "로그인 중..." : elements.adminLoginButton.dataset.defaultLabel;
    labelNode.textContent = ` ${label}`;
  }
}

function togglePassword() {
  const loginU403 = getMobileLoginU403();
  if (loginU403) {
    loginU403.togglePassword();
    return;
  }
  const shouldShow = elements.password.type === "password";
  elements.password.type = shouldShow ? "text" : "password";
  elements.togglePassword.setAttribute("aria-pressed", String(shouldShow));
  elements.togglePassword.setAttribute("aria-label", shouldShow ? "비밀번호 숨기기" : "비밀번호 보기");
}

function handleLoginPreferenceChange(event) {
  if (event.target === elements.autoLogin && elements.autoLogin.checked) {
    elements.saveAccount.checked = true;
    elements.savePassword.checked = true;
  }

  if (event.target === elements.savePassword && elements.savePassword.checked) {
    elements.saveAccount.checked = true;
  }

  if (event.target === elements.saveAccount && !elements.saveAccount.checked) {
    elements.savePassword.checked = false;
    elements.autoLogin.checked = false;
  }

  if (event.target === elements.savePassword && !elements.savePassword.checked) {
    elements.autoLogin.checked = false;
  }

  saveLoginPreferences();
}

function logout() {
  releaseScannerStream();
  sessionStorage.removeItem(SESSION_KEY);
  try {
    localStorage.removeItem(PERSISTENT_SESSION_KEY);
    if (typeof RESUME_SESSION_KEY === "string") localStorage.removeItem(RESUME_SESSION_KEY);
    if (typeof PERSISTENT_ROUTE_KEY === "string") localStorage.removeItem(PERSISTENT_ROUTE_KEY);
  } catch (error) {
    // Private browsing or device policy can block persistent storage.
  }
  sessionStorage.removeItem(ROUTE_KEY);
  sessionStorage.removeItem(SCANNED_ROWS_KEY);
  sessionStorage.removeItem(MOVE_ROWS_KEY);
  clearPersistentMobileData();
  state.user = null;
  state.manualShippingCatalog = null;
  state.mobileInventoryVersion = null;
  state.mobileProductOverview = new Map();
  state.dashboard = [];
  state.dashboardSnapshot = null;
  state.dashboardLoadedAt = 0;
  state.dashboardStateVersion = null;
  state.pendingShippingStateVersion = null;
  dashboardQrIndex = null;
  state.dashboardLoadPromise = null;
  state.filteredRows = [];
  state.scannedShippingRows = [];
  state.scannedMoveRows = [];
  state.inventoryMoveSurveyId = "";
  if (elements.autoLogin) {
    elements.autoLogin.checked = false;
    saveLoginPreferences();
  }
  showScreen("login");
}

function navigate(route) {
  if (route === "home") {
    showHome();
    return;
  }

  if (route === "shipping") {
    showShipping();
    return;
  }

  if (route === "inventoryMove") {
    showInventoryMove();
    return;
  }

  showToast("아직 준비 중인 메뉴입니다.");
}

function showHome() {
  elements.mobileUserName.textContent = state.user?.name || "관리자";
  showScreen("home");
  if (typeof popMobileHistoryStepIf === "function") {
    popMobileHistoryStepIf("route");
  }
  if (!window.SeungjinDataGateway?.canRead("getMobileInventory")) void refreshDashboardInBackground();
}

function showShipping() {
  state.activeWorkflow = "shipping";
  showScreen("shipping");
  if (typeof pushMobileHistoryStep === "function") {
    pushMobileHistoryStep("route", "shipping");
  }
  startShippingClock();
  applyShippingFilters();
  void refreshDashboardInBackground();
  if (!window.SeungjinDataGateway?.canRead("getMobileInventory") && !state.scannedShippingRows.some(isShippingItemPending)) void restoreMobilePendingShipping();
}

function showInventoryMove() {
  state.activeWorkflow = "inventoryMove";
  showScreen("inventoryMove");
  if (typeof pushMobileHistoryStep === "function") {
    pushMobileHistoryStep("route", "inventoryMove");
  }
  startShippingClock();
  if (state.dashboard.length) {
    syncScannedMoveRowsFromDashboard();
  }
  renderInventoryMoveList();
  void refreshDashboardInBackground();
}

function showScreen(name) {
  const screens = {
    login: elements.loginScreen,
    home: elements.homeScreen,
    shipping: elements.shippingScreen,
    inventoryMove: elements.inventoryMoveScreen
  };

  Object.values(screens).forEach((screen) => screen?.classList.remove("active"));
  screens[name]?.classList.add("active");
  elements.bottomNav.hidden = name === "login";
  saveCurrentRoute(name);

  document.querySelectorAll("#bottomNav [data-mobile-route]").forEach((button) => {
    button.classList.toggle("active", button.dataset.mobileRoute === name);
  });

  if (name === "login") {
    getMobileLoginU403()?.reset();
    syncLoginFieldStates();
  }

  if (name === "home") {
    document.querySelector('#bottomNav [data-mobile-route="home"]')?.classList.add("active");
  }

  if (name !== "shipping" && name !== "inventoryMove") {
    stopShippingClock();
    releaseScannerStream();
  }

  window.scrollTo({ top: 0, behavior: "auto" });
}

function hasActiveMobileUserGesture() {
  if (typeof navigator === "undefined" || !navigator.userActivation) {
    return true;
  }
  return Boolean(navigator.userActivation.isActive);
}

function getMobileBaseHistoryUrl(hash = "") {
  if (typeof window === "undefined" || !window.location) {
    return hash ? `#${hash}` : "";
  }
  const base = `${window.location.pathname || ""}${window.location.search || ""}`;
  return hash ? `${base}#${hash}` : base;
}

function getCurrentMobileRouteName() {
  if (elements.shippingScreen?.classList.contains("active")) return "shipping";
  if (elements.inventoryMoveScreen?.classList.contains("active")) return "inventoryMove";
  if (elements.homeScreen?.classList.contains("active")) return "home";
  return "login";
}

function handleMobileUserActivationForBackGuard() {
  if (state.isExitConfirmOpen || state.isExitingMobileApp) {
    return;
  }
  armMobileBackGuard();
}

function armMobileBackGuard({ force = false } = {}) {
  if (state.isExitingMobileApp || state.isHandlingPopState || typeof window === "undefined" || !window.history?.pushState) {
    return false;
  }
  // Never call pushState without real user activation; Android Chrome skips un-activated entries on Back.
  if (!force && !hasActiveMobileUserGesture()) {
    return false;
  }
  const currentGuard = window.history.state?.[MOBILE_BACK_GUARD_KEY];
  if (currentGuard === "trap" || currentGuard === "route" || currentGuard === "overlay") {
    state.mobileBackGuardArmed = true;
    return true;
  }
  try {
    if (currentGuard !== "base") {
      window.history.replaceState(
        { ...(window.history.state || {}), [MOBILE_BACK_GUARD_KEY]: "base" },
        "",
        getMobileBaseHistoryUrl()
      );
    }
    const route = getCurrentMobileRouteName();
    window.history.pushState(
      { [MOBILE_BACK_GUARD_KEY]: "trap", route },
      "",
      getMobileBaseHistoryUrl(route === "login" ? "app" : route)
    );
    state.mobileBackGuardArmed = true;
    return true;
  } catch (error) {
    return false;
  }
}

function pushMobileHistoryStep(kind, detail = "") {
  if (state.isExitingMobileApp || state.isHandlingPopState || typeof window === "undefined" || !window.history?.pushState) {
    return false;
  }
  if (!hasActiveMobileUserGesture()) {
    return false;
  }
  const currentGuard = window.history.state?.[MOBILE_BACK_GUARD_KEY];
  if (!currentGuard || currentGuard === "base") {
    armMobileBackGuard();
  }
  try {
    if (kind === "route" && window.history.state?.[MOBILE_BACK_GUARD_KEY] === "route") {
      window.history.replaceState(
        { [MOBILE_BACK_GUARD_KEY]: "route", route: detail, overlay: "" },
        "",
        getMobileBaseHistoryUrl(detail || "route")
      );
      return true;
    }
    const hash = detail || kind;
    window.history.pushState(
      {
        [MOBILE_BACK_GUARD_KEY]: kind,
        route: kind === "route" ? detail : getCurrentMobileRouteName(),
        overlay: kind === "overlay" ? detail : ""
      },
      "",
      getMobileBaseHistoryUrl(hash)
    );
    state.mobileBackGuardArmed = true;
    return true;
  } catch (error) {
    return false;
  }
}

function popMobileHistoryStepIf(expectedKind, expectedDetail = "") {
  if (state.isExitingMobileApp || state.isHandlingPopState || typeof window === "undefined" || !window.history?.back) {
    return;
  }
  const historyState = window.history.state;
  if (historyState?.[MOBILE_BACK_GUARD_KEY] !== expectedKind) {
    return;
  }
  if (expectedDetail && expectedKind === "overlay" && historyState?.overlay !== expectedDetail) {
    return;
  }
  state.ignoringPopStateCount = (state.ignoringPopStateCount || 0) + 1;
  window.history.back();
}

function handleMobileHomeKeyGuard(event) {
  const key = String(event?.key || "");
  if (key !== "BrowserHome" && key !== "GoHome" && key !== "Home") {
    if (!state.isExitConfirmOpen && !state.isExitingMobileApp && typeof armMobileBackGuard === "function") {
      armMobileBackGuard();
    }
    return;
  }
  const target = event?.target;
  const tagName = String(target?.tagName || "").toUpperCase();
  const isEditable = tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT" || target?.isContentEditable === true;
  if (key === "Home" && isEditable) {
    return;
  }
  // Prevent hardware PDA/Android Home keys from closing or navigating away from the web app.
  event.preventDefault();
  event.stopPropagation();
  armMobileBackGuard();
}

function performMobileAppExitStep() {
  try {
    window.close();
  } catch (error) {
    // Mobile browsers may ignore window.close() and rely on stepping past the base entry.
  }
  if (window.history?.back) {
    window.history.back();
  }
}

function exitMobileApp() {
  if (state.user) {
    if (typeof saveScannedShippingRows === "function") {
      saveScannedShippingRows();
    }
    if (typeof saveScannedMoveRows === "function") {
      saveScannedMoveRows();
    }
    if (!elements.autoLogin?.checked && typeof RESUME_SESSION_KEY === "string") {
      try {
        localStorage.removeItem(RESUME_SESSION_KEY);
      } catch (error) {
        // Ignore storage errors while exiting.
      }
    }
  }
  releaseScannerStream();
  state.isExitConfirmOpen = false;
  state.isExitingMobileApp = true;
  state.mobileBackGuardArmed = false;

  const fallbackReset = () => {
    if (!state.isExitingMobileApp || document.hidden) {
      return;
    }
    state.isExitingMobileApp = false;
  };
  if (typeof window !== "undefined" && typeof window.setTimeout === "function") {
    window.setTimeout(fallbackReset, 1200);
  }

  const currentGuard = window.history?.state?.[MOBILE_BACK_GUARD_KEY];
  if ((currentGuard === "trap" || currentGuard === "route" || currentGuard === "overlay") && window.history?.back) {
    window.history.back();
    return;
  }
  performMobileAppExitStep();
}

function openMobileExitConfirmModal() {
  if (!elements.mobileExitModal || state.isExitConfirmOpen) {
    return;
  }
  // Persist work immediately so pressing Back a second time exits safely without losing drafts.
  if (state.user) {
    if (typeof saveScannedShippingRows === "function") {
      saveScannedShippingRows();
    }
    if (typeof saveScannedMoveRows === "function") {
      saveScannedMoveRows();
    }
  }
  state.isExitConfirmOpen = true;
  elements.mobileExitModal.hidden = false;
  document.body?.classList?.add("modal-open");
  window.requestAnimationFrame?.(() => elements.cancelMobileExitButton?.focus?.({ preventScroll: true }));
}

function closeMobileExitConfirmModal() {
  if (!elements.mobileExitModal && !state.isExitConfirmOpen) {
    return;
  }
  const wasOpen = state.isExitConfirmOpen === true || elements.mobileExitModal?.hidden === false;
  state.isExitConfirmOpen = false;
  if (elements.mobileExitModal) {
    elements.mobileExitModal.hidden = true;
  }
  document.body?.classList?.remove("modal-open");
  if (wasOpen && !state.isExitingMobileApp && !state.isHandlingPopState && typeof armMobileBackGuard === "function") {
    armMobileBackGuard();
  }
}

function handleMobilePopState() {
  if (state.ignoringPopStateCount > 0) {
    state.ignoringPopStateCount -= 1;
    return;
  }

  if (state.isExitingMobileApp) {
    performMobileAppExitStep();
    return;
  }

  state.isHandlingPopState = true;
  try {
    const openCommonDialog = document.querySelector?.("dialog.common-shipping-dialog[open]");
    if (openCommonDialog) {
      const cancelButton = openCommonDialog.querySelector("[data-cancel]");
      if (cancelButton) {
        cancelButton.click();
      } else {
        openCommonDialog.close?.();
      }
      return;
    }

    if (elements.mobileExitModal && !elements.mobileExitModal.hidden) {
      closeMobileExitConfirmModal();
      return;
    }

    if (elements.confirmModal && !elements.confirmModal.hidden) {
      closeConfirmModal();
      return;
    }

    if (elements.shippingQuantityModal && !elements.shippingQuantityModal.hidden) {
      closeShippingQuantityEditor();
      return;
    }

    if (elements.shippingBoxPickerModal && !elements.shippingBoxPickerModal.hidden) {
      closeShippingBoxPicker();
      return;
    }

    if (elements.manualShippingModal && !elements.manualShippingModal.hidden) {
      closeManualShippingPicker();
      return;
    }

    if (elements.productImageModal && !elements.productImageModal.hidden) {
      closeProductImageModal();
      return;
    }

    if (elements.shippingFilterMenu && !elements.shippingFilterMenu.hidden) {
      closeShippingSortMenu();
      return;
    }

    const openCardMenu = document.querySelector?.("details.shipping-card-menu[open]");
    if (openCardMenu) {
      closeShippingCardMenu(openCardMenu);
      return;
    }

    if (elements.scannerScreen && !elements.scannerScreen.hidden) {
      closeScanner();
      return;
    }

    if (elements.shippingScreen?.classList.contains("active") || elements.inventoryMoveScreen?.classList.contains("active")) {
      showHome();
      return;
    }

    openMobileExitConfirmModal();
  } finally {
    state.isHandlingPopState = false;
  }
}

function handleMobilePageShow() {
  state.isExitingMobileApp = false;
  resumeShippingClock();
  if (!document.hidden
    && !elements.scannerScreen?.hidden
    && state.scannerInputMode === "camera"
    && !getReusableScannerStream()) {
    void startScannerCamera({ resumeRetry: true });
  }
}

function handlePageVisibilityChange() {
  if (document.hidden) {
    if (state.user) {
      if (typeof saveScannedShippingRows === "function") {
        saveScannedShippingRows();
      }
      saveScannedMoveRows();
      if (typeof saveCurrentRoute === "function") {
        saveCurrentRoute(getCurrentMobileRouteName());
      }
    }
    stopShippingClock();
    if (!elements.scannerScreen?.hidden) {
      if (state.scannerInputMode === "hardware") {
        flushHardwareScannerView();
        return;
      }
      if (typeof stopScannerCamera === "function") {
        stopScannerCamera();
      }
    }
    return;
  }

  state.isExitingMobileApp = false;
  if (state.isExitConfirmOpen && typeof closeMobileExitConfirmModal === "function") {
    closeMobileExitConfirmModal();
  }
  if (typeof armMobileBackGuard === "function") {
    armMobileBackGuard();
  }

  if (elements.shippingScreen?.classList.contains("active") || elements.inventoryMoveScreen?.classList.contains("active")) {
    startShippingClock();
  }

  if (!elements.scannerScreen?.hidden
    && state.scannerInputMode === "camera"
    && !getReusableScannerStream()) {
    void startScannerCamera({ resumeRetry: true });
  }
}

function handleMobilePageHide() {
  if (state.user) {
    if (typeof saveScannedShippingRows === "function") {
      saveScannedShippingRows();
    }
    saveScannedMoveRows();
    if (typeof saveCurrentRoute === "function") {
      saveCurrentRoute(getCurrentMobileRouteName());
    }
  }
  if (!elements.scannerScreen?.hidden) {
    if (state.scannerInputMode === "hardware") {
      flushHardwareScannerView();
    } else if (typeof stopScannerCamera === "function") {
      stopScannerCamera();
    }
  }
}

function resumeShippingClock() {
  if (!elements.shippingScreen?.classList.contains("active")
    && !elements.inventoryMoveScreen?.classList.contains("active")) {
    return;
  }

  stopShippingClock();
  startShippingClock();
}

function readPersistentSavedRoute() {
  if (typeof PERSISTENT_ROUTE_KEY !== "string") {
    return "";
  }
  try {
    const saved = JSON.parse(localStorage.getItem(PERSISTENT_ROUTE_KEY) || "null");
    const currentUserKey = getMobileCacheUserKey();
    if (!saved || (saved.userKey && currentUserKey && saved.userKey !== currentUserKey)) {
      return "";
    }
    return String(saved.route || "");
  } catch (error) {
    return "";
  }
}

function restoreSavedRoute() {
  let persistentState = null;
  if (typeof PERSISTENT_ROUTE_KEY === "string") {
    try {
      const saved = JSON.parse(localStorage.getItem(PERSISTENT_ROUTE_KEY) || "null");
      const currentUserKey = getMobileCacheUserKey();
      if (saved && (!saved.userKey || !currentUserKey || saved.userKey === currentUserKey)) {
        persistentState = saved;
      }
    } catch (error) {
      persistentState = null;
    }
  }
  const route = sessionStorage.getItem(ROUTE_KEY) || readPersistentSavedRoute();
  const shouldReopenScanner = Boolean(
    persistentState?.scannerOpen === true
    && persistentState?.route === route
    && typeof openScanner === "function"
  );
  if (route === "shipping") {
    showShipping();
    if (shouldReopenScanner) {
      void openScanner();
    }
    return;
  }

  if (route === "inventoryMove") {
    showInventoryMove();
    if (shouldReopenScanner) {
      state.selectedInventoryMoveAction = String(persistentState.moveAction || "");
      void openScanner();
    }
    return;
  }

  showHome();
}

function saveCurrentRoute(name) {
  if (name === "home" || name === "shipping" || name === "inventoryMove") {
    const scannerOpen = Boolean(
      (name === "shipping" || name === "inventoryMove")
      && elements.scannerScreen
      && !elements.scannerScreen.hidden
    );
    const moveAction = name === "inventoryMove" && scannerOpen
      ? String(state.selectedInventoryMoveAction || "")
      : "";
    try {
      sessionStorage.setItem(ROUTE_KEY, name);
    } catch (error) {
      // Ignore unavailable session storage.
    }
    if (typeof PERSISTENT_ROUTE_KEY === "string" && state.user) {
      try {
        localStorage.setItem(PERSISTENT_ROUTE_KEY, JSON.stringify({
          userKey: getMobileCacheUserKey(),
          route: name,
          scannerOpen,
          moveAction
        }));
      } catch (error) {
        // Ignore unavailable persistent storage.
      }
    }
    return;
  }

  try {
    sessionStorage.removeItem(ROUTE_KEY);
  } catch (error) {
    // Ignore unavailable session storage.
  }
  if (typeof PERSISTENT_ROUTE_KEY === "string") {
    try {
      localStorage.removeItem(PERSISTENT_ROUTE_KEY);
    } catch (error) {
      // Ignore unavailable persistent storage.
    }
  }
}

async function loadShippingDashboard(options = {}) {
  if (options.scoped && window.SeungjinDataGateway?.canRead("getMobileInventory")) {
    return refreshMobileInventory(options);
  }
  if (state.dashboardLoadPromise) {
    return state.dashboardLoadPromise;
  }

  if (!options.silent && !state.scannedShippingRows.length) {
    renderShippingLoading();
  }

  const currentUser = state.user;
  const loadRevision = state.shippingMutationRevision || 0;
  const loadPromise = (async () => {
    try {
      let checkedVersion = null;
      if (window.SeungjinDataGateway?.canRead("getInventoryVersion")) {
        const version = await requestApi("getInventoryVersion");
        if (state.user !== currentUser) return false;
        if (loadRevision !== (state.shippingMutationRevision || 0)) return false;
        checkedVersion = getDashboardStateVersion(version?.stateVersion);
        // Confirmation counts can change at midnight without an inventory write.
        const koreanDay = timestamp => new Date(timestamp + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
        const sameDay = koreanDay(state.dashboardLoadedAt || 0) === koreanDay(Date.now());
        if (checkedVersion !== null && checkedVersion === state.dashboardStateVersion && sameDay) {
          state.dashboardLoadedAt = Date.now();
          applyShippingFilters();
          return true;
        }
      }

      const baseline = state.dashboardSnapshot;
      const baselineVersion = baseline ? getDashboardStateVersion(baseline.stateVersion) : null;
      const canReadDelta = baseline?.summary && baselineVersion !== null && window.SeungjinInventoryIncremental;
      const response = await requestApi("getInventoryDashboard", {
        knownStateVersion: checkedVersion, responseFormat: "inventory-box-table-v1",
        ...(canReadDelta ? {allowInventoryDelta:true,deltaSinceVersion:baselineVersion} : {})
      });
      if (state.user !== currentUser) return false;
      if (loadRevision !== (state.shippingMutationRevision || 0)) return false;
      const { format, boxTable, ...fields } = response;
      const decoded = { ...fields, rows: expandMobileDashboard(response) };
      const data = decoded.inventoryDelta
        ? window.SeungjinInventoryIncremental.merge(baseline, decoded) : decoded;
      state.dashboard = data.rows;
      state.dashboardSnapshot = data.summary ? {...data,stateVersion:checkedVersion,rows:state.dashboard} : null;
      state.dashboardLoadedAt = Date.now();
      // Use the version read before the rows so a concurrent write cannot mark old rows as current.
      state.dashboardStateVersion = checkedVersion;
      dashboardQrIndex = null;
      if (!Number.isSafeInteger(state.pendingShippingStateVersion) || checkedVersion >= state.pendingShippingStateVersion) {
        syncPendingShippingRowsFromDashboard();
      }
      syncScannedMoveRowsFromDashboard();
      applyShippingFilters();
      saveDashboardCache(data);
      return true;
    } catch (error) {
      if (state.user !== currentUser) return false;
      if (loadRevision !== (state.shippingMutationRevision || 0)) return false;
      if (options.silent) {
        if (!options.suppressToast) {
          showToast(error.message || "출고 목록을 불러오지 못했습니다.", { type: "error" });
        }
        return false;
      }
      renderShippingError(error.message || "출고 목록을 불러오지 못했습니다.");
      return false;
    }
  })();

  state.dashboardLoadPromise = loadPromise;
  try {
    return await loadPromise;
  } finally {
    if (state.dashboardLoadPromise === loadPromise) {
      state.dashboardLoadPromise = null;
    }
  }
}

async function restoreMobilePendingShipping() {
  if (!window.SeungjinDataGateway?.canRead("getMobilePendingShipping")) return false;
  const user = state.user;
  const revision = state.shippingMutationRevision || 0;
  try {
    const response = await requestApi("getMobilePendingShipping");
    if (!Array.isArray(response?.rows) || state.user !== user ||
      (state.shippingMutationRevision || 0) !== revision ||
      (Number.isSafeInteger(response.stateVersion) && state.dashboardStateVersion > response.stateVersion)) return false;
    const rows = expandMobileDashboard(response);
    state.pendingShippingStateVersion = response.stateVersion;
    syncPendingShippingRowsFromDashboard(rows);
    applyShippingFilters();
    return true;
  } catch (error) {
    return false;
  }
}

// Only the lots used by this workflow belong in the mobile working set.
// Never treat a partial result as a full snapshot or a delta baseline.
async function refreshMobileInventory(options = {}) {
  const user = state.user;
  const shipping = state.activeWorkflow === "shipping";
  const request = ++state.mobileInventoryRequest;
  state.mobileProductOverview.clear();
  if (options.afterWrite) {
    invalidateShippingDashboardRead();
    state.dashboard = [];
    state.manualShippingCatalog = null;
  }
  const revision = state.shippingMutationRevision || 0;
  const scans = shipping ? state.scannedShippingRows : state.scannedMoveRows;
  const managementIds = [...new Set(scans.map(row => row.managementId).filter(Boolean))].sort();
  if (!shipping && !managementIds.length) {
    state.dashboard = [];
    return true;
  }
  const previous = new Set(state.dashboard);
  try {
    const response = await requestApi("getMobileInventory", {
      scope: shipping ? "shipping" : "lots", managementIds
    });
    if (request !== state.mobileInventoryRequest || user !== state.user || revision !== (state.shippingMutationRevision || 0) ||
        shipping !== (state.activeWorkflow === "shipping") ||
        !Number.isSafeInteger(response?.stateVersion) || response.stateVersion < state.mobileInventoryVersion ||
        !Array.isArray(response.rows)) return false;
    const rows = expandMobileDashboard(response);
    // QR lookups that finished during this read already have the complete lot.
    const fresh = state.dashboard.filter(row => !previous.has(row));
    const lotKey = row => JSON.stringify([row.managementId, row.productId]);
    const freshIds = new Set(fresh.map(lotKey));
    state.dashboard = [...fresh, ...rows.filter(row => !freshIds.has(lotKey(row)))];
    state.mobileInventoryVersion = response.stateVersion;
    dashboardQrIndex = null;
    if (shipping) {
      syncPendingShippingRowsFromDashboard();
      applyShippingFilters();
    } else {
      syncScannedMoveRowsFromDashboard();
    }
    return true;
  } catch (error) {
    if (!options.suppressToast && request === state.mobileInventoryRequest && user === state.user && revision === (state.shippingMutationRevision || 0)) {
      showToast(error.message || "재고 정보를 불러오지 못했습니다.", { type: "error" });
    }
    return false;
  }
}

async function refreshDashboardInBackground() {
  const cacheAge = Date.now() - state.dashboardLoadedAt;
  if (state.dashboardLoadedAt && cacheAge >= 0 && cacheAge < DASHBOARD_BACKGROUND_REFRESH_MS) {
    return true;
  }

  const shippingActive = elements.shippingScreen?.classList.contains("active");
  const inventoryMoveActive = elements.inventoryMoveScreen?.classList.contains("active");
  if (shippingActive) {
    elements.refreshShippingButton?.classList.add("is-loading");
  }
  if (inventoryMoveActive) {
    elements.refreshInventoryMoveButton?.classList.add("is-loading");
  }

  try {
    const refreshed = await loadShippingDashboard({ scoped: true, silent: true, suppressToast: true });
    if (inventoryMoveActive) {
      renderInventoryMoveList();
    }
    return refreshed;
  } finally {
    if (shippingActive) {
      elements.refreshShippingButton?.classList.remove("is-loading");
    }
    if (inventoryMoveActive) {
      elements.refreshInventoryMoveButton?.classList.remove("is-loading");
    }
  }
}

function applyShippingFilters() {
  const query = normalizeSearchText(state.query);
  const rows = groupScannedShippingRows(state.scannedShippingRows
    .filter((row) => {
      if (!state.showCompletedShippingBoxes && isCompletedShippingItem(row)) {
        return false;
      }

      if (!query) {
        return true;
      }

      return [
        row.managementId,
        row.productId,
        row.clientName,
        row.productName,
        row.batch,
        row.finalProcess,
        row.storage,
        row.scannedBoxId,
        row.scannedBoxNumber,
        row.scannedBox?.boxId,
        row.scannedBox?.number,
        row.scannedBox?.status
      ].some((value) => normalizeSearchText(value).includes(query));
    }));

  const sortedRows = sortShippingRows(rows);
  state.filteredRows = sortedRows;
  renderShippingList(sortedRows);
  renderScannerScannedList();
}

function toggleCompletedShippingBoxes() {
  state.showCompletedShippingBoxes = !state.showCompletedShippingBoxes;
  renderCompletedShippingToggle();
  applyShippingFilters();
}

function renderCompletedShippingToggle() {
  if (!elements.showCompletedShippingToggle) {
    return;
  }

  const isActive = state.showCompletedShippingBoxes;
  elements.showCompletedShippingToggle.setAttribute("aria-pressed", String(isActive));
  elements.showCompletedShippingToggle.setAttribute("aria-label", isActive ? "출고완료 박스 숨기기" : "출고완료 박스 보기");
  elements.showCompletedShippingToggle.title = isActive ? "출고완료 박스 숨기기" : "출고완료 박스 보기";
  elements.showCompletedShippingToggle.classList.toggle("active", isActive);
}

async function handleRefreshShipping() {
  if (elements.refreshShippingButton?.disabled) {
    return;
  }

  closeShippingSortMenu();
  elements.refreshShippingButton.disabled = true;
  elements.refreshShippingButton.classList.add("is-loading");

  try {
    const didRefresh = await loadShippingDashboard({ scoped: true, silent: true, suppressToast: true });
    if (didRefresh || (!window.SeungjinDataGateway?.canRead("getMobileInventory") && await restoreMobilePendingShipping())) {
      showToast("출고 목록을 새로고침했습니다.");
    } else {
      showToast("출고 목록을 불러오지 못했습니다.");
    }
  } finally {
    elements.refreshShippingButton.disabled = false;
    elements.refreshShippingButton.classList.remove("is-loading");
  }
}

async function handleRefreshInventoryMove() {
  if (elements.refreshInventoryMoveButton?.disabled) {
    return;
  }

  elements.refreshInventoryMoveButton.disabled = true;
  elements.refreshInventoryMoveButton.classList.add("is-loading");

  try {
    const didRefresh = await loadShippingDashboard({ scoped: true, silent: true });
    renderInventoryMoveList();
    if (didRefresh) {
      showToast("재고 수정 목록을 새로고침했습니다.");
    }
  } finally {
    elements.refreshInventoryMoveButton.disabled = false;
    elements.refreshInventoryMoveButton.classList.remove("is-loading");
  }
}

function renderShippingSortMenu() {
  if (!elements.shippingFilterMenu) {
    return;
  }

  elements.shippingFilterMenu.innerHTML = SHIPPING_SORT_OPTIONS.map((option) => `
    <button type="button" role="menuitem" data-shipping-sort="${escapeHtml(option.key)}" aria-pressed="${option.key === state.shippingSortMode ? "true" : "false"}">
      ${escapeHtml(option.label)}
    </button>
  `).join("");
}

function toggleShippingSortMenu() {
  if (!elements.shippingFilterMenu) {
    return;
  }

  renderShippingSortMenu();
  const willOpen = elements.shippingFilterMenu.hidden;
  elements.shippingFilterMenu.hidden = !willOpen;
  elements.filterShippingButton?.setAttribute("aria-expanded", String(willOpen));
}

function closeShippingSortMenu() {
  if (!elements.shippingFilterMenu || elements.shippingFilterMenu.hidden) {
    return;
  }

  elements.shippingFilterMenu.hidden = true;
  elements.filterShippingButton?.setAttribute("aria-expanded", "false");
}

function handleShippingSortMenuClick(event) {
  const button = event.target.closest("[data-shipping-sort]");
  if (!button) {
    return;
  }

  event.stopPropagation();
  const previousSort = state.shippingSortMode;
  const nextSort = button.dataset.shippingSort || "scannedBoxes";
  const sortRevision = (state.shippingSortRevision || 0) + 1;
  state.shippingSortRevision = sortRevision;
  state.shippingSortMode = nextSort;
  applyShippingFilters();
  closeShippingSortMenu();
  const option = SHIPPING_SORT_OPTIONS.find((entry) => entry.key === nextSort);
  showToast(`${option?.label || "필터"}으로 정렬했습니다.`, {
    type: "success",
    undo: previousSort !== nextSort ? () => {
      if (state.shippingSortRevision !== sortRevision) return false;
      state.shippingSortRevision++;
      state.shippingSortMode = previousSort;
      applyShippingFilters();
      return true;
    } : undefined
  });
}

function sortShippingRows(rows) {
  const sortedRows = [...rows];
  const mode = state.shippingSortMode;

  sortedRows.sort((a, b) => {
    if (mode === "productName") {
      return compareShippingText(a.productName, b.productName) || compareShippingText(a.clientName, b.clientName);
    }

    if (mode === "clientName") {
      return compareShippingText(a.clientName, b.clientName) || compareShippingText(a.productName, b.productName);
    }

    if (mode === "boxQuantity") {
      return getShippingBoxUnitQuantity(b) - getShippingBoxUnitQuantity(a) || compareShippingText(a.productName, b.productName);
    }

    if (mode === "quantity") {
      return getShippingAvailableQuantity(b) - getShippingAvailableQuantity(a) || compareShippingText(a.productName, b.productName);
    }

    return parseNumber(a.scanOrder) - parseNumber(b.scanOrder);
  });

  return sortedRows;
}

function compareShippingText(a, b) {
  return normalizeDisplay(a || "").localeCompare(normalizeDisplay(b || ""), "ko");
}

function getShippingBoxCount(item) {
  if (Array.isArray(item?.scannedItems)) {
    return parseNumber(item.scannedBoxCount) || item.scannedItems.length;
  }

  const scannedBox = getScannedBox(item);
  if (scannedBox) {
    return 1;
  }

  return getKnownBoxes(item).length || parseNumber(item?.currentBoxCount || item?.boxTotalCount);
}

function getShippingTotalBoxCount(item, fallbackCount = 0) {
  const fallback = parseNumber(fallbackCount);

  if (Array.isArray(item?.scannedItems)) {
    const totalCounts = item.scannedItems.map((row) => getShippingTotalBoxCount(row, 1));
    return Math.max(fallback, ...totalCounts);
  }

  return Math.max(
    fallback,
    getKnownBoxes(item).length,
    parseNumber(item?.boxTotalCount || item?.totalBoxCount || item?.currentBoxCount)
  );
}

function getShippingAvailableQuantity(item) {
  if (Array.isArray(item?.scannedItems)) {
    return item.scannedItems.reduce((sum, row) => sum + getShippingAvailableQuantity(row), 0);
  }

  const scannedBox = getScannedBox(item);
  if (scannedBox) {
    return getBoxTotalQuantity(scannedBox, item);
  }

  return sumBoxQuantity(getKnownBoxes(item)) || parseNumber(item?.currentTotalQuantity);
}

function getShippingBoxUnitQuantity(item) {
  if (Array.isArray(item?.scannedItems)) {
    return item.scannedItems.reduce((maxQuantity, row) => Math.max(maxQuantity, getShippingBoxUnitQuantity(row)), 0);
  }

  const scannedBox = getScannedBox(item);
  if (scannedBox) {
    return getBoxTotalQuantity(scannedBox, item) || getBoxCurrentQuantity(scannedBox, item);
  }

  const quantities = getKnownBoxes(item)
    .map((box) => getBoxTotalQuantity(box, item) || getBoxCurrentQuantity(box, item))
    .filter(Boolean);

  if (quantities.length) {
    return Math.max(...quantities);
  }

  const boxCount = getShippingBoxCount(item);
  const availableQuantity = getShippingAvailableQuantity(item);
  return boxCount > 1 ? Math.round(availableQuantity / boxCount) : availableQuantity;
}

function groupScannedShippingRows(rows) {
  const groups = new Map();

  rows.forEach((row, index) => {
    const key = getShippingProductGroupKey(row);
    const registeredAt = normalizeText(row.registeredAt);
    if (!groups.has(key)) {
      groups.set(key, {
        ...row,
        registeredAt,
        productGroupKey: key,
        scannedItems: [],
        scannedBoxes: [],
        scannedBoxCount: 0,
        scannedTotalQuantity: 0,
        scannedCurrentQuantity: 0,
        scanOrder: index
      });
    }

    const group = groups.get(key);
    const scannedBox = getScannedBox(row);
    const totalQuantity = getBoxTotalQuantity(scannedBox, row);
    const currentQuantity = getBoxCurrentQuantity(scannedBox, row);

    group.scannedItems.push(row);
    if (scannedBox) {
      group.scannedBoxes.push(scannedBox);
    }
    group.scannedBoxCount += 1;
    group.scannedTotalQuantity += totalQuantity;
    group.scannedCurrentQuantity += currentQuantity;
    group.registeredAt = getLatestRegistrationDate(group.registeredAt, registeredAt);
  });

  return Array.from(groups.values());
}

function groupShippingRowsByProductFamily(rows) {
  const groups = new Map();

  rows.forEach((row) => {
    const key = getShippingDisplayGroupKey(row);
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        clientName: row.clientName,
        productName: row.productName,
        productId: row.productId,
        finalProcess: row.finalProcess,
        items: []
      });
    }

    groups.get(key).items.push(row);
  });

  return Array.from(groups.values());
}

function groupScannedInventoryMoveRows(rows) {
  const groups = new Map();

  rows.forEach((row) => {
    const key = getInventoryMoveProductGroupKey(row);
    if (!groups.has(key)) {
      groups.set(key, {
        ...row,
        productGroupKey: key,
        scannedItems: [],
        scannedBoxes: [],
        scannedBoxCount: 0,
        scannedCurrentQuantity: 0,
        moveCurrentStorage: getInventoryMoveCurrentStorage(row),
        targetStorage: row.targetStorageConfirmed === true ? row.targetStorage : "",
        targetStorageConfirmed: row.targetStorageConfirmed === true
      });
    }

    const group = groups.get(key);
    const scannedBox = getScannedBox(row);
    const currentQuantity = getBoxCurrentQuantity(scannedBox, row);

    group.scannedItems.push(row);
    if (scannedBox) {
      group.scannedBoxes.push(scannedBox);
    }
    group.scannedBoxCount += 1;
    group.scannedCurrentQuantity += currentQuantity;
  });

  return Array.from(groups.values());
}

function normalizeProductImageUrls(value, fallback = "") {
  let values = value;
  if (!Array.isArray(values)) {
    const serialized = normalizeText(values);
    if (serialized.startsWith("[")) {
      try {
        values = JSON.parse(serialized);
      } catch (_error) {
        values = [];
      }
    } else {
      values = serialized ? [serialized] : [];
    }
  }

  const urls = [...values, fallback]
    .map((url) => normalizeText(url))
    .filter((url) => /^(https?:|data:image\/|blob:)/i.test(url))
    .map(normalizeProductImageUrl);
  return [...new Set(urls)].slice(0, 10);
}

function getProductImageUrls(item) {
  const items = Array.isArray(item?.scannedItems) ? [item, ...item.scannedItems] : [item];
  const listKeys = ["productImageUrls", "제품 이미지 목록"];
  const singleKeys = [
    "productImageUrl",
    "productPhotoUrl",
    "productThumbnailUrl",
    "thumbnailUrl",
    "imageUrl",
    "photoUrl"
  ];

  const urls = [];
  for (const candidate of items) {
    for (const key of listKeys) {
      urls.push(...normalizeProductImageUrls(candidate?.[key]));
    }
    for (const key of singleKeys) {
      const value = normalizeText(candidate?.[key]);
      if (/^(https?:|data:image\/|blob:)/i.test(value)) {
        urls.push(normalizeProductImageUrl(value));
      }
    }
  }
  return [...new Set(urls)].slice(0, 10);
}

function normalizeProductImageUrl(value) {
  const url = normalizeText(value);
  const driveFileMatch = url.match(/drive\.google\.com\/file\/d\/([^/?#]+)/i);
  const driveIdMatch = url.match(/[?&]id=([^&#]+)/i);
  const fileId = driveFileMatch?.[1] || driveIdMatch?.[1] || "";
  if (!fileId || /drive\.google\.com\/thumbnail/i.test(url)) {
    return url;
  }

  const resourceKey = url.match(/[?&]resourcekey=([^&#]+)/i)?.[1] || "";
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(decodeURIComponent(fileId))}&sz=w1200${resourceKey ? `&resourcekey=${encodeURIComponent(decodeURIComponent(resourceKey))}` : ""}`;
}

function renderProductVisual(item) {
  const productImageUrls = getProductImageUrls(item);
  const productImageUrl = productImageUrls[0] || "";
  const productName = normalizeDisplay(item?.productName || "제품");
  if (!productImageUrl) {
    return `
      <span class="shipping-product-visual is-placeholder" aria-label="등록된 제품 이미지 없음">
        <i class="ti ti-photo-off" aria-hidden="true"></i>
        <small>이미지 없음</small>
      </span>
    `;
  }

  return `
    <button
      class="shipping-product-visual has-photo"
      type="button"
      data-product-image-open
      data-product-image-urls="${escapeHtml(JSON.stringify(productImageUrls))}"
      data-product-image-name="${escapeHtml(productName)}"
      aria-label="${escapeHtml(productName)} 제품 이미지 크게 보기"
    >
      <img
        src="${escapeHtml(productImageUrl)}"
        data-product-image
        alt="${escapeHtml(productName)} 제품 사진"
        loading="lazy"
      />
    </button>
  `;
}

function handleProductImageClick(event) {
  const trigger = event.target.closest("[data-product-image-open]");
  if (!trigger) {
    return;
  }

  event.preventDefault();
  event.stopPropagation();
  let imageUrls = [];
  try {
    imageUrls = JSON.parse(trigger.dataset.productImageUrls || "[]");
  } catch (_error) {
    imageUrls = [];
  }
  openProductImageModal(imageUrls, trigger.dataset.productImageName);
}

function openProductImageModal(imageUrls, productName, initialIndex = 0) {
  const urls = normalizeProductImageUrls(imageUrls);
  if (!urls.length || !elements.productImageModal || !elements.productImageModalTrack) {
    return;
  }

  state.activeProductImageUrls = urls;
  state.activeProductImageIndex = Math.max(0, Math.min(Number(initialIndex) || 0, urls.length - 1));
  state.activeProductImageName = normalizeDisplay(productName || "제품");
  elements.productImageModal.hidden = false;
  document.body.classList.add("modal-open");
  elements.productImageModalTrack.innerHTML = urls.map((url, imageIndex) => `
    <div class="product-image-lightbox-slide" data-product-image-slide="${imageIndex}">
      <img src="${escapeHtml(url)}" alt="${escapeHtml(state.activeProductImageName)} 제품 이미지 ${imageIndex + 1}" />
    </div>
  `).join("");
  renderProductImageModal({ instant: true });
  elements.closeProductImageModalButton?.focus();
}

function renderProductImageModal({ instant = false } = {}) {
  const urls = state.activeProductImageUrls;
  if (!urls.length || !elements.productImageModalTrack) {
    return;
  }
  const index = Math.max(0, Math.min(state.activeProductImageIndex, urls.length - 1));
  state.activeProductImageIndex = index;
  elements.productImageModalTitle.textContent = state.activeProductImageName;
  fitProductImageModalTitle();
  positionProductImageTrack(0, instant);
  elements.productImageModalTrack.querySelectorAll("[data-product-image-slide]").forEach((slide, slideIndex) => {
    slide.setAttribute("aria-hidden", String(slideIndex !== index));
  });
  elements.productImageModalCounter.textContent = `${index + 1} / ${urls.length}`;
  elements.productImageModalThumbnails.innerHTML = urls.map((url, thumbnailIndex) => `
    <button
      class="product-image-lightbox-thumbnail${thumbnailIndex === index ? " active" : ""}"
      type="button"
      data-product-image-modal-index="${thumbnailIndex}"
      aria-label="${thumbnailIndex + 1}번째 제품 이미지 보기"
      aria-current="${thumbnailIndex === index ? "true" : "false"}"
    >
      <img src="${escapeHtml(url)}" alt="" />
    </button>
  `).join("");
}

function fitProductImageModalTitle() {
  const title = elements.productImageModalTitle;
  if (!title || elements.productImageModal?.hidden) {
    return;
  }

  const applyFit = () => {
    if (elements.productImageModal?.hidden) {
      return;
    }

    title.classList.remove("is-multiline");
    title.style.fontSize = "19px";
    const availableWidth = title.clientWidth;
    if (!availableWidth) {
      return;
    }

    let fittedSize = 19;
    while (title.scrollWidth > availableWidth + 1 && fittedSize > 13) {
      fittedSize -= 0.5;
      title.style.fontSize = `${fittedSize}px`;
    }

    if (title.scrollWidth > availableWidth + 1) {
      title.classList.add("is-multiline");
      title.style.fontSize = "13px";
    }
  };

  window.requestAnimationFrame(() => window.requestAnimationFrame(applyFit));
  document.fonts?.ready.then(() => window.requestAnimationFrame(applyFit));
}

function moveProductImageModal(direction) {
  const count = state.activeProductImageUrls.length;
  if (count < 2) {
    return;
  }
  state.activeProductImageIndex = Math.max(0, Math.min(state.activeProductImageIndex + direction, count - 1));
  renderProductImageModal();
}

function positionProductImageTrack(offset = 0, instant = false) {
  if (!elements.productImageModalTrack) {
    return;
  }

  elements.productImageModalTrack.classList.toggle("is-instant", instant);
  elements.productImageModalTrack.style.transform = `translate3d(calc(${-state.activeProductImageIndex * 100}% + ${offset}px), 0, 0)`;
  if (instant) {
    window.requestAnimationFrame(() => elements.productImageModalTrack?.classList.remove("is-instant"));
  }
}

const PRODUCT_IMAGE_SWIPE_MIN_DISTANCE = 44;

function startProductImageSwipe(event) {
  if (state.activeProductImageUrls.length < 2 || (event.button != null && event.button !== 0)) {
    return;
  }
  state.productImageSwipePointerId = event.pointerId;
  state.productImageSwipeStartX = event.clientX;
  state.productImageSwipeStartY = event.clientY;
  state.productImageSwipeDeltaX = 0;
  elements.productImageModalStage?.classList.add("is-swiping");
  elements.productImageModalStage?.setPointerCapture?.(event.pointerId);
}

function moveProductImageSwipe(event) {
  if (event.pointerId !== state.productImageSwipePointerId) {
    return;
  }
  const deltaX = event.clientX - state.productImageSwipeStartX;
  const deltaY = event.clientY - state.productImageSwipeStartY;
  if (Math.abs(deltaX) <= Math.abs(deltaY)) {
    return;
  }
  if (event.cancelable) {
    event.preventDefault();
  }
  const lastIndex = state.activeProductImageUrls.length - 1;
  const edgeResistance = (state.activeProductImageIndex === 0 && deltaX > 0)
    || (state.activeProductImageIndex === lastIndex && deltaX < 0);
  state.productImageSwipeDeltaX = edgeResistance ? deltaX * 0.22 : deltaX;
  positionProductImageTrack(state.productImageSwipeDeltaX);
}

function endProductImageSwipe(event) {
  if (event.pointerId !== state.productImageSwipePointerId) {
    return;
  }
  const deltaX = event.clientX - state.productImageSwipeStartX;
  const deltaY = event.clientY - state.productImageSwipeStartY;
  finishProductImageSwipe(event.pointerId);
  if (Math.abs(deltaX) >= PRODUCT_IMAGE_SWIPE_MIN_DISTANCE && Math.abs(deltaX) > Math.abs(deltaY)) {
    moveProductImageModal(deltaX < 0 ? 1 : -1);
  } else {
    renderProductImageModal();
  }
}

function cancelProductImageSwipe(event) {
  if (event.pointerId === state.productImageSwipePointerId) {
    finishProductImageSwipe(event.pointerId);
    renderProductImageModal();
  }
}

function finishProductImageSwipe(pointerId = state.productImageSwipePointerId) {
  if (pointerId != null && elements.productImageModalStage?.hasPointerCapture?.(pointerId)) {
    elements.productImageModalStage.releasePointerCapture(pointerId);
  }
  elements.productImageModalStage?.classList.remove("is-swiping");
  state.productImageSwipePointerId = null;
  state.productImageSwipeStartX = 0;
  state.productImageSwipeStartY = 0;
  state.productImageSwipeDeltaX = 0;
}

function closeProductImageModal() {
  if (!elements.productImageModal || elements.productImageModal.hidden) {
    return;
  }

  elements.productImageModal.hidden = true;
  if (elements.productImageModalTrack) {
    elements.productImageModalTrack.innerHTML = "";
    elements.productImageModalTrack.style.transform = "";
  }
  state.activeProductImageUrls = [];
  state.activeProductImageIndex = 0;
  state.activeProductImageName = "";
  finishProductImageSwipe();
  document.body.classList.remove("modal-open");
}

function handleProductImageKeydown(event) {
  if (!elements.productImageModal || elements.productImageModal.hidden) {
    return;
  }
  if (event.key === "Escape") {
    event.preventDefault();
    closeProductImageModal();
  } else if (event.key === "ArrowLeft") {
    event.preventDefault();
    moveProductImageModal(-1);
  } else if (event.key === "ArrowRight") {
    event.preventDefault();
    moveProductImageModal(1);
  }
}

function handleProductImageError(event) {
  const image = event.target;
  if (!(image instanceof HTMLImageElement) || !image.matches("[data-product-image]")) {
    return;
  }

  if (image.dataset.fallbackApplied === "true") {
    return;
  }

  image.dataset.fallbackApplied = "true";
  const visual = image.closest(".shipping-product-visual");
  if (!visual) {
    return;
  }
  visual.classList.remove("has-photo");
  visual.classList.add("is-placeholder");
  visual.setAttribute("aria-label", "등록된 제품 이미지 없음");
  const fallbackIcon = document.createElement("i");
  fallbackIcon.className = "ti ti-photo-off";
  fallbackIcon.setAttribute("aria-hidden", "true");
  const fallbackLabel = document.createElement("small");
  fallbackLabel.textContent = "이미지 없음";
  visual.replaceChildren(fallbackIcon, fallbackLabel);
}

function normalizeMobileShippingStatusLabel(value) {
  const status = normalizeText(value);
  if (/일부\s*출고|부분\s*출고/.test(status)) {
    return "부분출고";
  }
  return normalizeDisplay(status);
}

function getShippingCardStatus(item, isPending, isCompleted) {
  if (isCompleted) {
    return "출고완료";
  }

  const itemStatus = normalizeMobileShippingStatusLabel(item?.stockStatus || item?.processStatus || "");
  const sourceItems = Array.isArray(item?.scannedItems) ? item.scannedItems : [item];
  const shippedBoxes = sourceItems.flatMap((row) => {
    return Array.isArray(row?.shippedShippingBoxes) ? row.shippedShippingBoxes : [];
  });
  if (itemStatus === "부분출고" || shippedBoxes.length > 0) {
    return "부분출고";
  }
  if (isPending) {
    return "출고대기";
  }
  if (itemStatus && itemStatus !== "-") {
    return itemStatus;
  }
  return "보관";
}

function getShippingStatusTone(status) {
  if (status === "부분출고") {
    return "partial";
  }
  if (status === "보관") {
    return "stored";
  }
  if (status === "출고완료") {
    return "completed";
  }
  return "pending";
}

function renderShippingList(rows) {
  elements.mobileShippingCount.textContent = String(rows.length);
  renderShippingListTotals(rows);
  renderSearchShippingAction();

  if (!rows.length) {
    const hasHiddenCompletedBoxes = !state.showCompletedShippingBoxes
      && state.scannedShippingRows.some(isCompletedShippingItem);
    elements.shippingListPanel.innerHTML = `
      <div class="empty-state">
        <div>
          <span class="empty-state-icon" aria-hidden="true">
            <i class="ti ti-package"></i>
          </span>
          <h2>${hasHiddenCompletedBoxes ? "출고할 박스가 없습니다" : "등록된 제품이 없습니다"}</h2>
          <p>${hasHiddenCompletedBoxes ? "출고완료 박스는 현재 숨겨져 있습니다." : "출고할 제품을 등록해 주세요."}</p>
          <div class="empty-shipping-actions">
            ${hasHiddenCompletedBoxes
              ? '<button class="primary-action" type="button" id="emptyShowCompletedButton">완료 박스 보기</button>'
              : '<button class="primary-action" type="button" id="emptyScanButton">QR 스캔</button>'}
          </div>
        </div>
      </div>
    `;
    document.querySelector("#emptyScanButton")?.addEventListener("click", openScanner);
    document.querySelector("#emptyShowCompletedButton")?.addEventListener("click", toggleCompletedShippingBoxes);
    return;
  }

  const productGroups = groupShippingRowsByProductFamily(rows);
  elements.shippingListPanel.innerHTML = productGroups.map(renderShippingProductGroup).join("");
}

function renderShippingProductGroup(group) {
  return `
    <section class="shipping-product-group" data-shipping-product-group="${escapeHtml(group.key)}">
      <div class="shipping-product-group-items">
        ${group.items.map(renderShippingItem).join("")}
      </div>
    </section>
  `;
}

async function openShippingBoxEditor(item) {
  return openShippingBoxPicker(item, "edit");
}

async function openShippingBoxAdder(item) {
  return openShippingBoxPicker(item, "add");
}

async function openManualShippingPicker() {
  if (!elements.manualShippingModal) {
    return;
  }

  state.manualShippingQuery = "";
  elements.manualShippingSearchInput.value = "";
  elements.manualShippingModal.hidden = false;
  document.body.classList.add("modal-open");
  if (typeof pushMobileHistoryStep === "function") {
    pushMobileHistoryStep("overlay", "manual");
  }
  state.manualShippingViewportBaseHeight = getManualShippingViewportMetrics().height;
  syncManualShippingViewport();
  elements.manualShippingProductList.innerHTML = '<p class="box-picker-empty">제품 정보를 불러오는 중입니다.</p>';

  try {
    state.manualShippingCatalog = null;
    if (window.SeungjinDataGateway?.canRead("getMobileInventory")) {
      state.manualShippingCatalog = [];
      const user = state.user;
      const catalog = await requestApi("getMobileInventory", { scope: "catalog" });
      if (state.user !== user || elements.manualShippingModal.hidden) return;
      if (!Array.isArray(catalog?.rows)) throw new Error("제품 목록을 다시 확인해주세요.");
      state.manualShippingCatalog = catalog.rows;
    } else {
      await ensureDashboardLoaded();
    }
  } catch (error) {
    elements.manualShippingProductList.innerHTML = '<p class="box-picker-empty">제품 정보를 불러오지 못했습니다.</p>';
    return;
  }

  renderManualShippingProducts();
  window.setTimeout(() => {
    try {
      elements.manualShippingSearchInput?.focus({ preventScroll: true });
    } catch (error) {
      elements.manualShippingSearchInput?.focus();
    }
    syncManualShippingViewport();
  }, 0);
}

function closeManualShippingPicker() {
  if (!elements.manualShippingModal) {
    return;
  }

  elements.manualShippingSearchInput?.blur();
  elements.manualShippingModal.hidden = true;
  elements.manualShippingModal.classList.remove("is-keyboard-open");
  elements.manualShippingModal.style.removeProperty("--manual-shipping-viewport-height");
  elements.manualShippingModal.style.removeProperty("--manual-shipping-viewport-top");
  elements.manualShippingModal.style.removeProperty("--manual-shipping-picker-height");
  state.manualShippingViewportBaseHeight = 0;
  state.manualShippingQuery = "";
  document.body.classList.remove("modal-open");
  if (typeof popMobileHistoryStepIf === "function") {
    popMobileHistoryStepIf("overlay", "manual");
  }
}

function getManualShippingViewportMetrics() {
  const viewport = window.visualViewport;
  return {
    height: Math.max(1, Math.round(viewport?.height || window.innerHeight || document.documentElement.clientHeight || 1)),
    top: Math.max(0, Math.round(viewport?.offsetTop || 0))
  };
}

function syncManualShippingViewport() {
  if (!elements.manualShippingModal || elements.manualShippingModal.hidden) {
    return;
  }

  const { height, top } = getManualShippingViewportMetrics();
  const baseHeight = state.manualShippingViewportBaseHeight || height;
  const isKeyboardOpen = baseHeight - height > 100;
  const pickerHeight = isKeyboardOpen
    ? Math.max(1, height - 6)
    : Math.min(820, Math.round(height * 0.88));

  elements.manualShippingModal.classList.toggle("is-keyboard-open", isKeyboardOpen);
  elements.manualShippingModal.style.setProperty("--manual-shipping-viewport-height", `${height}px`);
  elements.manualShippingModal.style.setProperty("--manual-shipping-viewport-top", `${top}px`);
  elements.manualShippingModal.style.setProperty("--manual-shipping-picker-height", `${pickerHeight}px`);
}

function waitForManualShippingKeyboardClose(targetHeight) {
  if (!targetHeight) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    const startedAt = performance.now();
    const checkViewport = () => {
      const currentHeight = getManualShippingViewportMetrics().height;
      if (currentHeight >= targetHeight - 64 || performance.now() - startedAt >= 400) {
        resolve();
        return;
      }
      window.requestAnimationFrame(checkViewport);
    };
    window.requestAnimationFrame(checkViewport);
  });
}

function getManualShippingProducts() {
  return (state.manualShippingCatalog ?? state.dashboard.filter(hasManualShippingBoxes))
    .filter((row) => {
      if (!state.manualShippingQuery) {
        return true;
      }
      return normalizeSearchText(row.productName).includes(normalizeSearchText(state.manualShippingQuery));
    })
    .sort((left, right) => compareShippingText(left.productName, right.productName));
}

function renderManualShippingProducts() {
  if (!elements.manualShippingProductList) {
    return;
  }

  const rows = getManualShippingProducts();
  elements.manualShippingProductList.innerHTML = rows.length ? rows.map((row) => {
    const key = getShippingProductGroupKey(row);
    const totalBoxCount = getShippingTotalBoxCount(row);
    const inboundDate = formatManualShippingInboundDate(row.inboundDate);
    return `
      <button class="box-picker-product-button manual-shipping-product-button" type="button" data-manual-shipping-product="${escapeHtml(key)}">
        <span class="manual-shipping-product-copy">
          <strong>${escapeHtml(normalizeDisplay(row.productName || "-"))}</strong>
          <small>입고일 ${escapeHtml(inboundDate)}</small>
        </span>
        <b>최초 총 ${formatNumber(totalBoxCount)}박스</b>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"></path></svg>
      </button>
    `;
  }).join("") : '<p class="box-picker-empty">출고 가능한 제품이 없습니다.</p>';
}

async function handleManualShippingProductClick(event) {
  const button = event.target.closest("[data-manual-shipping-product]");
  if (!button) {
    return;
  }

  const item = (state.manualShippingCatalog ?? state.dashboard).find((row) => getShippingProductGroupKey(row) === button.dataset.manualShippingProduct);
  if (!item) {
    showToast("선택한 제품 정보를 찾지 못했습니다.");
    return;
  }

  const viewportBaseHeight = state.manualShippingViewportBaseHeight;
  closeManualShippingPicker();
  await waitForManualShippingKeyboardClose(viewportBaseHeight);
  openShippingBoxPicker(item, "add", "manual");
}

async function openShippingBoxPicker(item, mode = "edit", source = "card") {
  if (!elements.shippingBoxPickerModal) {
    return;
  }

  syncClientToneClass(elements.shippingBoxPickerModal, item.clientName);
  state.boxPickerProduct = null;
  state.boxPickerEditingGroupKey = getShippingProductGroupKey(item);
  state.boxPickerMode = mode;
  state.boxPickerSource = source;
  elements.shippingBoxPickerModal.hidden = false;
  document.body.classList.add("modal-open");
  if (typeof pushMobileHistoryStep === "function") {
    pushMobileHistoryStep("overlay", "box-picker");
  }
  const isAddMode = mode === "add";
  elements.shippingBoxPickerTitle.textContent = isAddMode ? "박스 추가" : "박스 수정";
  elements.boxPickerSectionTitle.textContent = isAddMode ? "추가할 박스 선택" : "이번 출고 박스";
  elements.boxPickerSectionDescription.textContent = isAddMode
    ? "보관 중인 박스를 선택해 출고 등록 목록에 추가해주세요."
    : "출고할 박스를 선택하거나 선택 해제해주세요.";
  elements.boxPickerClientName.textContent = normalizeDisplay(item.clientName || "-");
  elements.boxPickerProductName.textContent = normalizeDisplay(item.productName || "-");
  elements.boxPickerProductMeta.textContent = source === "manual"
    ? `최초 총 ${formatNumber(getShippingTotalBoxCount(item))}박스`
    : [item.finalProcess, item.batch, item.storage]
      .map(normalizeDisplay)
      .filter((value) => value !== "-")
      .join(" · ") || "-";
  elements.boxPickerBoxList.innerHTML = '<p class="box-picker-empty">박스 정보를 불러오는 중입니다.</p>';
  elements.confirmShippingBoxPickerButton.disabled = true;
  elements.confirmShippingBoxPickerButton.textContent = "불러오는 중";

  try {
    let product;
    if (window.SeungjinDataGateway?.canRead("getMobileInventory")) {
      if (!item.managementId) throw new Error("입고 관리 ID를 확인해주세요.");
      const user = state.user;
      const revision = state.shippingMutationRevision;
      const response = await requestApi("getMobileInventory", { scope: "lots", managementIds: [item.managementId] });
      if (state.user !== user || elements.shippingBoxPickerModal.hidden ||
          state.boxPickerEditingGroupKey !== getShippingProductGroupKey(item)) return;
      if (revision !== state.shippingMutationRevision || !Number.isSafeInteger(response?.stateVersion) || response.stateVersion < state.mobileInventoryVersion) {
        throw new Error("재고가 변경되었습니다. 박스를 다시 선택해주세요.");
      }
      const rows = expandMobileDashboard(response);
      state.dashboard = [...rows, ...state.dashboard.filter(row => row.managementId !== item.managementId)];
      product = findBoxPickerProduct(item);
    } else {
      await ensureDashboardLoaded();
      product = findBoxPickerProduct(item);
    }
    if (!product) {
      throw new Error("수정할 제품 정보를 찾지 못했습니다.");
    }
    state.boxPickerProduct = product;
    renderBoxPickerBoxes();
  } catch (error) {
    elements.boxPickerBoxList.innerHTML = `<p class="box-picker-empty">${escapeHtml(error.message || "박스 정보를 불러오지 못했습니다.")}</p>`;
  }
}

function openShippingCompletionPicker(item) {
  if (!elements.shippingBoxPickerModal) {
    return;
  }

  const targetItems = getShippingCompletionPickerItems(item);
  if (!targetItems.length) {
    showToast("출고할 수 있는 출고대기 박스가 없습니다.");
    return;
  }

  const groupedItem = groupScannedShippingRows(targetItems)[0] || targetItems[0];
  syncClientToneClass(elements.shippingBoxPickerModal, groupedItem.clientName);
  state.boxPickerProduct = groupedItem;
  state.boxPickerEditingGroupKey = getShippingProductGroupKey(groupedItem);
  state.boxPickerTargetItems = targetItems;
  state.boxPickerMode = "complete";
  state.boxPickerSource = "shippingConfirm";

  elements.shippingBoxPickerModal.hidden = false;
  document.body.classList.add("modal-open");
  if (typeof pushMobileHistoryStep === "function") {
    pushMobileHistoryStep("overlay", "box-picker");
  }
  elements.shippingBoxPickerTitle.textContent = "출고 박스 확인";
  elements.boxPickerSectionTitle.textContent = "이번 출고 박스";
  elements.boxPickerSectionDescription.textContent = "출고하지 않을 박스는 체크를 해제해주세요. 선택한 박스만 출고됩니다.";
  elements.boxPickerClientName.textContent = normalizeDisplay(groupedItem.clientName || "-");
  elements.boxPickerProductName.textContent = normalizeDisplay(groupedItem.productName || "-");
  elements.boxPickerProductMeta.textContent = `출고대기 ${formatNumber(targetItems.length)}박스`;
  renderBoxPickerBoxes();
}

function openShippingPendingCancellationPicker(item) {
  if (!elements.shippingBoxPickerModal) {
    return;
  }

  const targetItems = getShippingCompletionPickerItems(item).filter(isShippingItemPending);
  if (!targetItems.length) {
    showToast("취소할 수 있는 출고대기 박스가 없습니다.");
    return;
  }

  const groupedItem = groupScannedShippingRows(targetItems)[0] || targetItems[0];
  syncClientToneClass(elements.shippingBoxPickerModal, groupedItem.clientName);
  state.boxPickerProduct = groupedItem;
  state.boxPickerEditingGroupKey = getShippingProductGroupKey(groupedItem);
  state.boxPickerTargetItems = targetItems;
  state.boxPickerMode = "cancelPending";
  state.boxPickerSource = "shippingCancelPending";

  elements.shippingBoxPickerModal.hidden = false;
  document.body.classList.add("modal-open");
  if (typeof pushMobileHistoryStep === "function") {
    pushMobileHistoryStep("overlay", "box-picker");
  }
  elements.shippingBoxPickerTitle.textContent = "출고대기 취소";
  elements.boxPickerSectionTitle.textContent = "취소할 박스 선택";
  elements.boxPickerSectionDescription.textContent = "보관 상태로 되돌릴 박스만 선택해주세요. 선택하지 않은 박스는 출고대기를 유지합니다.";
  elements.boxPickerClientName.textContent = normalizeDisplay(groupedItem.clientName || "-");
  elements.boxPickerProductName.textContent = normalizeDisplay(groupedItem.productName || "-");
  elements.boxPickerProductMeta.textContent = `출고대기 ${formatNumber(targetItems.length)}박스`;
  renderBoxPickerBoxes();
}

function getShippingCompletionPickerItems(item) {
  let items = Array.isArray(item?.scannedItems) ? item.scannedItems : [item];

  if (items.length === 1 && !getScannedBox(items[0])) {
    items = getKnownBoxes(item).map((box) => buildScannedBoxItem(item, box, {
      boxId: normalizeScanValue(box?.boxId || box?.id || box?.qrId),
      managementId: normalizeScanValue(item.managementId),
      productId: normalizeScanValue(item.productId),
      boxNumber: String(box?.number || box?.sequence || "").trim()
    }, box?.boxId || box?.number || box?.sequence || ""));
  }

  const pendingItems = items.filter(isShippingItemPending);
  return (pendingItems.length ? pendingItems : items.filter((row) => !isCompletedShippingItem(row)))
    .filter((row) => getScannedBox(row));
}

function closeShippingBoxPicker() {
  if (!elements.shippingBoxPickerModal) {
    return;
  }

  elements.shippingBoxPickerModal.hidden = true;
  syncClientToneClass(elements.shippingBoxPickerModal, "", { clear: true });
  state.boxPickerProduct = null;
  state.boxPickerEditingGroupKey = "";
  state.boxPickerTargetItems = [];
  state.boxPickerMode = "edit";
  state.boxPickerSource = "card";
  document.body.classList.remove("modal-open");
  if (typeof popMobileHistoryStepIf === "function") {
    popMobileHistoryStepIf("overlay", "box-picker");
  }
}

function findBoxPickerProduct(item) {
  const productKey = getShippingProductGroupKey(item);
  return state.dashboard.find((row) => getShippingProductGroupKey(row) === productKey)
    || state.dashboard.find((row) => {
      return normalizeScanValue(row.managementId) === normalizeScanValue(item.managementId)
        && normalizeScanValue(row.productId) === normalizeScanValue(item.productId);
    });
}

function getAddedShippingBoxKeys(row) {
  const productKey = getShippingProductGroupKey(row);
  return new Set(state.scannedShippingRows
    .filter((item) => getShippingProductGroupKey(item) === productKey)
    .map(getShippingCompositeBoxKey)
    .filter(Boolean));
}

function getBoxPickerBoxKey(box, row) {
  const managementKey = normalizeScanValue(row?.managementId || row?.productId || row?.productName) || "-";
  const boxKey = normalizeScanValue(box?.boxId || box?.id || box?.qrId || box?.number || box?.sequence || "");
  return boxKey ? `${managementKey}::${boxKey}` : "";
}

function getShippingCompositeBoxKey(item) {
  const box = getScannedBox(item);
  return getBoxPickerBoxKey(box, item);
}

function renderBoxPickerBoxes() {
  const row = state.boxPickerProduct;
  if (!row || !elements.boxPickerBoxList) {
    return;
  }

  const isCompletionMode = state.boxPickerMode === "complete";
  const isCancelPendingMode = state.boxPickerMode === "cancelPending";
  const isShippingActionMode = isCompletionMode || isCancelPendingMode;
  const boxes = (isShippingActionMode
    ? state.boxPickerTargetItems.map(getScannedBox).filter(Boolean)
    : getKnownBoxes(row).filter((box) => (
      state.boxPickerSource !== "manual" || isManualShippingBoxAvailable(box, row)
    )))
    .sort((left, right) => parseNumber(left?.number || left?.sequence) - parseNumber(right?.number || right?.sequence));
  const addedKeys = getAddedShippingBoxKeys(row);
  const isAddMode = state.boxPickerMode === "add";

  const clientName = normalizeDisplay(row.clientName || "-");
  elements.boxPickerClientName.textContent = state.boxPickerSource === "manual"
    ? `${clientName} · 입고일 ${formatManualShippingInboundDate(row.inboundDate)}`
    : clientName;
  elements.boxPickerProductName.textContent = normalizeDisplay(row.productName || "-");
  elements.boxPickerProductMeta.textContent = isShippingActionMode
    ? `출고대기 ${formatNumber(boxes.length)}박스`
    : state.boxPickerSource === "manual"
    ? `최초 총 ${formatNumber(getShippingTotalBoxCount(row))}박스`
    : [row.finalProcess, row.batch, row.storage]
      .map(normalizeDisplay)
      .filter((value) => value !== "-")
      .join(" · ") || "-";

  elements.boxPickerBoxList.innerHTML = boxes.length ? boxes.map((box) => {
    const key = getBoxPickerBoxKey(box, row);
    const number = normalizeDisplay(box?.number || box?.sequence || "-");
    const quantity = getBoxCurrentQuantity(box, row);
    const status = normalizeText(box?.rawStatus || box?.status);
    const isCompleted = /출고완료|폐기/.test(status) || quantity <= 0;
    const isAdded = addedKeys.has(key);
    const isChecked = isShippingActionMode || isAdded;
    const isDisabled = isShippingActionMode ? false : isCompleted || (isAddMode && isAdded);
    const statusLabel = isCancelPendingMode
      ? "취소 선택"
      : isCompletionMode
        ? "출고 선택"
      : isAdded
      ? (isAddMode ? "등록됨" : "선택됨")
      : isCompleted ? (status.includes("폐기") ? "폐기" : "출고완료") : normalizeDisplay(box?.status || "보관");

    return `
      <label class="box-picker-check-card${isDisabled ? " disabled" : ""}">
        <input type="checkbox" data-box-picker-box="${escapeHtml(key)}" data-box-status="${escapeHtml(normalizeDisplay(box?.status || "보관"))}" ${isChecked ? "checked" : ""} ${isDisabled ? "disabled" : ""} />
        <span class="box-picker-check-copy">
          <strong>${escapeHtml(number)}번 박스</strong>
          <small>${state.boxPickerSource === "manual"
            ? `${formatNumber(quantity)} ea`
            : `${escapeHtml(normalizeDisplay(box?.storage || row.storage || "미지정"))} · ${formatNumber(quantity)} ea`}</small>
          <span class="box-picker-quantity-field">
            <input type="number" min="1" step="1" inputmode="numeric" value="${quantity}" data-box-picker-quantity="${escapeHtml(key)}" aria-label="${escapeHtml(number)}번 박스 수량" ${isShippingActionMode ? "readonly" : isDisabled ? "disabled" : ""} />
            <em>ea</em>
          </span>
        </span>
        <b>${escapeHtml(statusLabel)}</b>
      </label>
    `;
  }).join("") : '<p class="box-picker-empty">등록된 박스가 없습니다.</p>';

  syncBoxPickerSelection();
}

function handleBoxPickerBoxChange(event) {
  if (!event.target.matches("[data-box-picker-box], [data-box-picker-quantity]")) {
    return;
  }
  syncBoxPickerSelection();
}

function handleBoxPickerSelectAll() {
  const checked = elements.boxPickerSelectAll.checked;
  elements.boxPickerBoxList.querySelectorAll("[data-box-picker-box]:not(:disabled)")
    .forEach((input) => {
      input.checked = checked;
    });
  syncBoxPickerSelection();
}

function syncBoxPickerSelection() {
  const checkboxes = Array.from(elements.boxPickerBoxList?.querySelectorAll("[data-box-picker-box]") || []);
  checkboxes.forEach((input) => {
    const card = input.closest(".box-picker-check-card");
    card?.classList.toggle("selected", input.checked);
    if (!input.disabled) {
      const status = card?.querySelector("b");
      if (status) {
        status.textContent = state.boxPickerMode === "cancelPending"
          ? (input.checked ? "취소 선택" : "취소 제외")
          : state.boxPickerMode === "complete"
            ? (input.checked ? "출고 선택" : "출고 제외")
          : input.checked ? "선택됨" : input.dataset.boxStatus || "보관";
      }
    }
  });
  const selectable = checkboxes.filter((input) => !input.disabled);
  const selected = selectable.filter((input) => input.checked);
  elements.boxPickerSelectedCount.textContent = String(selected.length);
  const isShippingActionMode = state.boxPickerMode === "complete" || state.boxPickerMode === "cancelPending";
  elements.confirmShippingBoxPickerButton.disabled = isShippingActionMode && selected.length === 0;
  elements.confirmShippingBoxPickerButton.textContent = state.boxPickerMode === "cancelPending"
    ? "선택 박스 취소"
    : state.boxPickerMode === "complete"
      ? "선택 박스 출고"
    : state.boxPickerMode === "add" ? "선택 박스 추가" : "수정 완료";
  elements.boxPickerSelectAll.disabled = selectable.length === 0;
  elements.boxPickerSelectAll.checked = selectable.length > 0 && selected.length === selectable.length;
  elements.boxPickerSelectAll.indeterminate = selected.length > 0 && selected.length < selectable.length;
}

function updateSelectedShippingBoxes() {
  const row = state.boxPickerProduct;
  if (!row) {
    return;
  }

  const selectedInputs = Array.from(elements.boxPickerBoxList.querySelectorAll("[data-box-picker-box]:checked:not(:disabled)"));
  const isAddMode = state.boxPickerMode === "add";
  const isCompletionMode = state.boxPickerMode === "complete";
  const isCancelPendingMode = state.boxPickerMode === "cancelPending";

  if (isCompletionMode || isCancelPendingMode) {
    if (!selectedInputs.length) {
      showToast(isCancelPendingMode ? "출고대기를 취소할 박스를 한 개 이상 선택해주세요." : "출고할 박스를 한 개 이상 선택해주세요.");
      return;
    }

    const selectedKeys = new Set(selectedInputs.map((input) => input.dataset.boxPickerBox));
    const targetItems = state.boxPickerTargetItems.filter((item) => selectedKeys.has(getShippingCompositeBoxKey(item)));
    if (!targetItems.length) {
      showToast(isCancelPendingMode ? "선택한 취소 대상 박스를 찾지 못했습니다." : "선택한 출고대기 박스를 찾지 못했습니다.");
      return;
    }

    const groupedItem = groupScannedShippingRows(targetItems)[0] || targetItems[0];
    closeShippingBoxPicker();
    openConfirmModal(groupedItem, isCancelPendingMode ? "cancelPending" : "complete");
    return;
  }

  if (isAddMode && !selectedInputs.length) {
    showToast("추가할 박스를 선택해주세요.");
    return;
  }

  const invalidQuantityInput = selectedInputs
    .map((input) => findBoxPickerQuantityInput(input.dataset.boxPickerBox))
    .find((input) => !input || parseNumber(input.value) < 1);
  if (invalidQuantityInput) {
    showToast("선택한 박스의 수량을 1개 이상 입력해주세요.");
    invalidQuantityInput?.focus();
    return;
  }

  const boxes = getKnownBoxes(row);
  const selectedRows = [];
  selectedInputs.forEach((input) => {
    const key = input.dataset.boxPickerBox;
    const box = boxes.find((candidate) => getBoxPickerBoxKey(candidate, row) === key);
    if (!box) {
      return;
    }

    const number = String(box?.number || box?.sequence || "").trim();
    const boxId = normalizeScanValue(box?.boxId || box?.id || box?.qrId);
    const quantityInput = findBoxPickerQuantityInput(key);
    const quantity = parseNumber(quantityInput.value);
    const item = buildScannedBoxItem(row, { ...box }, {
      boxId,
      managementId: normalizeScanValue(row.managementId),
      productId: normalizeScanValue(row.productId),
      boxNumber: number
    }, `manual:${boxId || number}`);
    setScannedBoxQuantity(item, quantity);
    selectedRows.push(item);
  });

  if (isAddMode) {
    const existingBoxKeys = new Set(state.scannedShippingRows.map(getShippingCompositeBoxKey).filter(Boolean));
    const rowsToAdd = selectedRows.filter((item) => !existingBoxKeys.has(getShippingCompositeBoxKey(item)));
    state.scannedShippingRows = [...state.scannedShippingRows, ...rowsToAdd];
  } else {
    const editingKey = state.boxPickerEditingGroupKey || getShippingProductGroupKey(row);
    const editingRows = state.scannedShippingRows.filter((item) => getShippingProductGroupKey(item) === editingKey);
    const editingBoxKeys = new Set(editingRows.map(getShippingKey));
    const otherRows = state.scannedShippingRows.filter((item) => getShippingProductGroupKey(item) !== editingKey);
    state.scannedShippingRows = [...selectedRows, ...otherRows];
    state.scannerSessionShippingKeys = state.scannerSessionShippingKeys.filter((key) => !editingBoxKeys.has(key));
  }
  saveScannedShippingRows();
  state.query = "";
  elements.shippingSearchInput.value = "";
  applyShippingFilters();
  closeShippingBoxPicker();
  triggerScanFeedback(SCAN_SUCCESS_VIBRATION);
  showToast(isAddMode
    ? (selectedRows.length ? `${selectedRows.length}개 박스를 출고 등록 목록에 추가했습니다.` : "추가할 박스를 선택해주세요.")
    : (selectedRows.length ? `${selectedRows.length}개 박스로 수정했습니다.` : "제품을 출고 등록 목록에서 제외했습니다."));
}

function findBoxPickerQuantityInput(key) {
  return Array.from(elements.boxPickerBoxList?.querySelectorAll("[data-box-picker-quantity]") || [])
    .find((input) => input.dataset.boxPickerQuantity === key) || null;
}

function applyInventoryMoveBulkStorage() {
  if (state.inventoryMoveDestinationMode !== "bulk") return;
  state.scannedMoveRows.forEach((row) => {
    row.targetStorage = state.inventoryMoveBulkStorage || "";
    row.targetStorageConfirmed = Boolean(row.targetStorage);
  });
}

function renderInventoryMoveControls() {
  applyInventoryMoveBulkStorage();
  const isMoveAction = getInventoryMoveScanAction() === "move";
  elements.scannerScreen?.classList.toggle("inventory-move-workflow", state.activeWorkflow === "inventoryMove" && isMoveAction);
  document.querySelectorAll("[data-move-controls]").forEach((panel) => {
    const scanner = panel.dataset.moveControls === "scanner";
    panel.hidden = scanner
      ? (state.activeWorkflow !== "inventoryMove" || !isMoveAction)
      : (!state.scannedMoveRows.length || !isMoveAction);
    const bulk = state.inventoryMoveDestinationMode === "bulk";
    const disabled = state.isCompletingShipping || isHardwareScannerBusy();
    panel.innerHTML = `
      <div class="move-destination-modes" role="radiogroup" aria-label="이동 위치 지정 방식">
        ${[["individual", "개별 자리이동"], ["bulk", "일괄 자리이동"]].map(([value, label]) => `
          <label><input type="radio" name="moveDestination-${panel.dataset.moveControls}" data-move-destination-mode value="${value}" ${bulk === (value === "bulk") ? "checked" : ""} ${disabled ? "disabled" : ""}><span>${label}</span></label>
        `).join("")}
      </div>
      ${bulk ? `<label class="move-bulk-destination">이동할 장소
        <select data-move-bulk-storage aria-label="일괄 이동할 장소" ${disabled ? "disabled" : ""}>${renderStorageOptions(state.inventoryMoveBulkStorage)}</select>
      </label>
      ${!scanner ? `<div class="move-bulk-actions">
        <button type="button" data-move-batch="single" ${disabled || !state.scannedMoveRows.length ? "disabled" : ""}>선택 박스 이동</button>
        <button type="button" data-move-batch="all" ${disabled || !state.scannedMoveRows.length ? "disabled" : ""}>같은 입고 건 전량 이동</button>
      </div>` : ""}` : ""}
    `;
  });
}

function handleInventoryMoveControlsChange(event) {
  if (state.isCompletingShipping || isHardwareScannerBusy()) return;
  if (event.target.matches("[data-move-destination-mode]")) {
    state.inventoryMoveDestinationMode = event.target.value === "bulk" ? "bulk" : "individual";
  } else if (event.target.matches("[data-move-bulk-storage]")) {
    state.inventoryMoveBulkStorage = event.target.value;
  } else return;
  applyInventoryMoveBulkStorage();
  saveScannedMoveRows();
  renderInventoryMoveList();
  renderScannerScannedList();
  updateScannerActionLabels();
}

function getInventoryMoveBatchItems(mode) {
  if (state.inventoryMoveDestinationMode !== "bulk" || !["single", "all"].includes(mode)) {
    return groupScannedInventoryMoveRows(state.scannedMoveRows);
  }
  applyInventoryMoveBulkStorage();
  let rows = state.scannedMoveRows;
  if (mode === "all") {
    const seen = new Set();
    const seenLots = new Set();
    rows = rows.flatMap((row) => {
      // A management ID identifies one inbound lot. Never expand by product name alone.
      if (!row.managementId || seenLots.has(row.managementId)) return [];
      seenLots.add(row.managementId);
      const records = state.dashboard.filter((record) => record.managementId === row.managementId);
      const sources = records.length ? records : [row];
      return sources.flatMap((record) => getMovableBoxes(record)
        .filter((box) => !/출고대기|보류/.test(normalizeText(box.rawStatus || box.status))
          && parseNumber(box.quantity ?? box.currentQuantity) > 0)
        .map((box) => {
          const key = `${row.managementId}:${box.boxId || box.number || box.sequence}`;
          if (seen.has(key)) return null;
          seen.add(key);
          return {
            ...buildInventoryMoveItem(record, box, {}, ""),
            targetStorage: state.inventoryMoveBulkStorage,
            targetStorageConfirmed: Boolean(state.inventoryMoveBulkStorage)
          };
        }).filter(Boolean));
    });
  }
  const target = normalizeScanValue(state.inventoryMoveBulkStorage);
  return groupScannedInventoryMoveRows(rows.filter((row) => mode === "single" || !target || normalizeScanValue(getInventoryMoveCurrentStorage(row)) !== target))
    .map((item) => ({ ...item, explicitMoveSelection: true }));
}

function renderInventoryMoveList() {
  renderInventoryMoveControls();
  if (!elements.inventoryMoveListPanel) {
    return;
  }

  const query = state.moveQuery;
  const matchedRows = state.scannedMoveRows.filter((row) => {
    if (!query) {
      return true;
    }

    return [
      row.managementId,
      row.productId,
      row.clientName,
      row.productName,
      row.batch,
      row.finalProcess,
      getInventoryMoveCurrentStorage(row),
      row.targetStorage,
      row.scannedBoxId,
      row.scannedBoxNumber
    ].some((value) => normalizeSearchText(value).includes(normalizeSearchText(query)));
  });
  const rows = groupScannedInventoryMoveRows(matchedRows);

  if (elements.inventoryMoveCount) {
    elements.inventoryMoveCount.textContent = String(rows.length);
  }

  if (!rows.length) {
    elements.inventoryMoveListPanel.innerHTML = `
      <div class="empty-state">
        <div>
          <span class="empty-state-icon" aria-hidden="true">
            <i class="ti ti-package-export"></i>
          </span>
          <h2>등록된 박스가 없습니다</h2>
          <p>QR 스캔으로 재고를 수정할 박스를 등록해주세요.</p>
          <button class="primary-action" type="button" id="emptyInventoryScanButton">QR 스캔</button>
        </div>
      </div>
    `;
    document.querySelector("#emptyInventoryScanButton")?.addEventListener("click", openInventoryMoveScanner);
    return;
  }

  elements.inventoryMoveListPanel.innerHTML = rows.map(renderInventoryMoveItem).join("");
}

function renderInventoryMoveItem(item) {
  const key = getInventoryMoveKey(item);
  const currentStorage = getInventoryMoveCurrentStorage(item);
  const targetStorage = item.targetStorageConfirmed === true ? item.targetStorage : "";
  const process = normalizeDisplay(item.finalProcess || "-");
  const batch = normalizeDisplay(item.batch || "-");
  const scannedBoxCount = parseNumber(item.scannedBoxCount) || getSelectedBoxNumbers(item).length || 1;
  const totalBoxCount = getInventoryMoveAllBoxNumbers(item).length || parseNumber(item.currentBoxCount || item.boxTotalCount) || scannedBoxCount;
  const quantity = parseNumber(item.scannedCurrentQuantity) || getSelectedBoxNumbers(item)
    .reduce((sum, boxNumber) => {
      const box = item.scannedBoxes?.find((candidate) => {
        return String(candidate?.number || candidate?.sequence || "").trim() === String(boxNumber || "").trim();
      });
      return sum + getBoxCurrentQuantity(box, item);
    }, 0);
  return `
    <article class="shipping-item shipping-product-card inventory-move-item ${getClientToneClass(item.clientName)}" data-inventory-move-item="${escapeHtml(key)}">
      <div class="shipping-card-head inventory-move-card-head">
        ${renderProductVisual(item)}
        <div class="shipping-item-copy">
          <div class="shipping-client">${escapeHtml(normalizeDisplay(item.clientName || "-"))}</div>
          <div class="shipping-title">
            <span class="shipping-product-name">${escapeHtml(normalizeDisplay(item.productName || "-"))}</span>
            ${getKnownBoxes(item).some(box => box.shippingAllocations?.length) ? `<small class="common-shipping-result">${escapeHtml(window.SeungjinCommonShipping.summary(getKnownBoxes(item)))}</small>` : ""}
          </div>
          <div class="shipping-card-meta">
            <span>${escapeHtml(batch)}</span>
            <span>${escapeHtml(process)}</span>
            <span>${formatNumber(scannedBoxCount)}박스 스캔</span>
          </div>
        </div>
        <div class="shipping-card-status-actions">
          <span class="shipping-status-badge inventory">재고 수정</span>
          <details class="shipping-card-menu">
            <summary aria-label="${escapeHtml(normalizeDisplay(item.productName || "제품"))} 더보기" aria-haspopup="menu" aria-expanded="false">
              <i class="ti ti-dots" aria-hidden="true"></i>
            </summary>
            <span class="shipping-card-menu-goo" aria-hidden="true">
              <span class="shipping-card-menu-goo-trigger"></span>
              <span class="shipping-card-menu-goo-morph"></span>
            </span>
            <div class="shipping-card-menu-popover" role="menu" aria-label="재고 수정 작업">
              <button type="button" role="menuitem" data-inventory-move-action="injection" data-inventory-move-key="${escapeHtml(key)}"><i class="ti ti-packages"></i>사출재고 등록</button>
              <button type="button" role="menuitem" data-inventory-move-action="audit" data-inventory-move-key="${escapeHtml(key)}"><i class="ti ti-clipboard-check"></i>재고 실물 확인</button>
              <button type="button" role="menuitem" class="danger" data-inventory-move-remove="${escapeHtml(key)}"><i class="ti ti-trash"></i>등록 취소</button>
            </div>
          </details>
        </div>
      </div>
      <div class="inventory-storage-grid">
        <span class="storage-card">
          <small>현재 보관 장소</small>
          <strong>${escapeHtml(normalizeDisplay(currentStorage))}</strong>
        </span>
        <label class="storage-card storage-select-card">
          <small>이동할 장소</small>
          <select class="inventory-storage-select" data-inventory-move-storage="${escapeHtml(key)}" ${state.inventoryMoveDestinationMode === "bulk" ? "disabled" : ""}>
            ${renderStorageOptions(targetStorage, currentStorage)}
          </select>
        </label>
      </div>
      ${renderMoveOverview(item)}
      <div class="inventory-move-summary">
        <div class="item-metrics inventory-move-metrics">
          <span class="metric">
            <span>스캔 박스</span>
            <span class="metric-value-row"><strong>${formatNumber(scannedBoxCount)}</strong><small>박스</small></span>
          </span>
          <span class="metric">
            <span>전체 박스</span>
            <span class="metric-value-row"><strong>${formatNumber(totalBoxCount)}</strong><small>박스</small></span>
          </span>
          <span class="metric">
            <span>현재 수량</span>
            <span class="metric-value-row"><strong class="blue">${formatNumber(quantity)}</strong><small>ea</small></span>
          </span>
        </div>
        <div class="inventory-move-primary-actions" ${state.inventoryMoveDestinationMode === "bulk" ? "hidden" : ""}>
          <button class="ship-pending-button" type="button" data-inventory-move-action="single" data-inventory-move-key="${escapeHtml(key)}">자리이동</button>
          <button class="ship-now-button" type="button" data-inventory-move-action="all" data-inventory-move-key="${escapeHtml(key)}">박스 전량 이동</button>
        </div>
      </div>
      <p class="item-worker"><span>등록자</span>${escapeHtml(normalizeDisplay(state.user?.name || item.registrant || item.inspector || "-"))}</p>
    </article>
  `;
}

function renderStorageOptions(selectedStorage, currentStorage = "") {
  const selected = normalizeDisplay(selectedStorage) === "-" ? "" : normalizeDisplay(selectedStorage);
  const current = normalizeDisplay(currentStorage);
  const availableOptions = [...INVENTORY_STORAGE_OPTIONS];
  if (current && current !== "-" && !availableOptions.includes(current)) availableOptions.unshift(current);
  const options = !selected || availableOptions.includes(selected) ? availableOptions : [selected, ...availableOptions];
  return `
    <option value="" ${selected ? "" : "selected"} disabled>이동 장소 선택</option>
    ${options.map((storage) => `
    <option value="${escapeHtml(storage)}" ${storage === selected ? "selected" : ""}>${escapeHtml(storage)}</option>
    `).join("")}
  `;
}

function handleInventoryMoveListClick(event) {
  const menuSummary = event.target.closest(".shipping-card-menu > summary");
  if (menuSummary) {
    event.preventDefault();
    event.stopPropagation();
    toggleShippingCardMenu(menuSummary.parentElement);
    return;
  }

  const menuItem = event.target.closest(".shipping-card-menu-popover [role='menuitem']");
  if (menuItem) {
    closeShippingCardMenu(menuItem.closest(".shipping-card-menu"));
  }

  const scopeButton = event.target.closest("[data-inventory-box-scope]");
  if (scopeButton) {
    void changeMoveOverviewScope(scopeButton, renderInventoryMoveList);
    return;
  }

  const removeButton = event.target.closest("[data-inventory-move-remove]");
  if (removeButton) {
    confirmRemoveScannedMoveGroup(removeButton.dataset.inventoryMoveRemove);
    return;
  }

  const actionButton = event.target.closest("[data-inventory-move-action]");
  if (!actionButton) {
    return;
  }

  const key = actionButton.dataset.inventoryMoveKey;
  const mode = actionButton.dataset.inventoryMoveAction || "single";
  const item = findInventoryMoveGroupByKey(key);
  if (!item) {
    showToast("이동할 박스를 찾지 못했습니다.");
    return;
  }

  handleInventoryMoveCardAction(item, mode);
}

function handleInventoryMoveListChange(event) {
  const select = event.target.closest("[data-inventory-move-storage]");
  if (!select) {
    return;
  }

  const key = select.dataset.inventoryMoveStorage;
  const changed = updateInventoryMoveGroupStorage(key, select.value);
  if (!changed) {
    return;
  }

  saveScannedMoveRows();
  renderScannerScannedList();
}

async function handleInventoryMoveCardAction(item, mode = "single") {
  if (mode === "audit") {
    openMissingInventoryAdjustmentScopePicker(item);
    return;
  }

  const currentStorage = getInventoryMoveCurrentStorage(item);
  const targetStorage = item.targetStorageConfirmed === true ? normalizeDisplay(item.targetStorage) : "-";
  const isInjectionAction = mode === "injection";
  const selectedBoxes = mode === "all" && !item.explicitMoveSelection ? getInventoryMoveAllBoxNumbers(item) : getSelectedBoxNumbers(item);
  const actionLabel = isInjectionAction ? "사출재고 등록" : mode === "all" ? "박스 전량 이동" : "자리이동";

  if (!selectedBoxes.length) {
    showToast(isInjectionAction ? "사출재고로 등록할 박스 번호가 없습니다." : "이동할 박스 번호가 없습니다.");
    return;
  }

  if (!isInjectionAction && !isInventoryMoveTargetReady(item)) {
    showToast("이동할 장소를 먼저 선택해주세요.");
    return;
  }

  openCallbackConfirm({
    eyebrow: "재고 수정",
    icon: isInjectionAction ? "ti-building-warehouse" : "ti-arrows-exchange",
    tone: "move",
    title: `${actionLabel} 확인`,
    message: isInjectionAction
      ? "선택한 박스를 사출재고로 구분합니다. 현재 수량과 보관 위치는 유지됩니다."
      : mode === "single" ? "등록한 박스는 실물 확인하고 이동합니다. 같은 입고 건의 미등록 박스는 재고조사 대상으로 표시하고 보관 위치를 미지정으로 변경합니다." : "선택한 박스의 보관 위치를 변경합니다.",
    subject: normalizeDisplay(item.productName),
    subjectLabel: "선택 제품",
    meta: isInjectionAction
      ? [`${formatNumber(selectedBoxes.length)}박스`, `현재 위치 ${normalizeDisplay(currentStorage)}`]
      : [`${normalizeDisplay(currentStorage)} → ${targetStorage}`, `${formatNumber(selectedBoxes.length)}박스`],
    acceptLabel: actionLabel,
    onConfirm: async () => {
      try {
        const result = await completeInventoryMoveItem(item, selectedBoxes, mode);
        if (isInjectionAction) {
          applyInventoryStockResultLocally(item, selectedBoxes, "사출재고");
        } else {
          applyInventoryMoveResultLocally(item, selectedBoxes, targetStorage, mode, result);
        }
        if (mode === "all") {
          removeMovedInventoryGroup(item);
        } else {
          removeScannedMoveGroup(getInventoryMoveKey(item));
        }
        renderInventoryMoveList();
        showToast(`${actionLabel}이 완료되었습니다.`);
        void loadShippingDashboard({ scoped: true, afterWrite: true, silent: true });
      } catch (error) {
        showToast(error.message || `${actionLabel} 중 문제가 발생했습니다.`, { type: "error" });
      }
    }
  });
}

function isTransferredShippingBox(box) {
  return /^이관(?:\s*\(|$)/.test(String(box?.shippingType || box?.["출고유형"] || "").trim());
}

function isTakenOutShippingBox(box) {
  return /^반출(?:\s*\(|$)/.test(String(box?.shippingType || box?.["출고유형"] || "").trim());
}

function getReturnableShippingBoxes(item, returnMode = "transfer") {
  const matchesReturnMode = returnMode === "takeout" ? isTakenOutShippingBox : isTransferredShippingBox;
  const sourceItems = Array.isArray(item?.scannedItems) ? item.scannedItems : [item];
  const results = [];
  const seen = new Set();

  sourceItems.forEach((sourceItem) => {
    const shippedBoxes = Array.isArray(sourceItem?.shippedShippingBoxes)
      ? sourceItem.shippedShippingBoxes
      : [];
    const candidates = [...shippedBoxes];
    const scannedBox = getScannedBox(sourceItem);

    if (scannedBox && isCompletedShippingItem(sourceItem) && matchesReturnMode(scannedBox)) {
      candidates.push(scannedBox);
    }

    candidates.forEach((box) => {
      if (!matchesReturnMode(box)) {
        return;
      }

      const number = parseNumber(box?.number || box?.sequence || sourceItem?.scannedBoxNumber);
      if (number <= 0) {
        return;
      }

      const managementId = normalizeScanValue(sourceItem?.managementId || item?.managementId);
      const key = `${managementId}__${number}`;
      if (seen.has(key)) {
        return;
      }
      seen.add(key);

      const shippingType = String(box?.shippingType || box?.["출고유형"] || "").trim();
      const companyMatch = shippingType.match(/^이관\s*\(([^)]+)\)/);
      results.push({
        key,
        number,
        quantity: parseNumber(box?.currentQuantity || box?.quantity || box?.boxQuantity || sourceItem?.boxQuantity),
        shippingType,
        transferCompany: box?.transferCompany || companyMatch?.[1] || "",
        sourceItem,
        managementId,
        productId: sourceItem?.productId || item?.productId || "",
        productName: sourceItem?.productName || item?.productName || "",
        clientName: sourceItem?.clientName || item?.clientName || "",
        batch: sourceItem?.batch || item?.batch || "",
        finalProcess: sourceItem?.finalProcess || item?.finalProcess || ""
      });
    });
  });

  return results;
}

function getTransferredShippingBoxes(item) {
  return getReturnableShippingBoxes(item, "transfer");
}

function getTakenOutShippingBoxes(item) {
  return getReturnableShippingBoxes(item, "takeout");
}

function renderMobileTransferReturnStorageOptions() {
  if (!elements.mobileTransferReturnStorage) {
    return;
  }

  elements.mobileTransferReturnStorage.innerHTML = [
    '<option value="">선택하세요.</option>',
    ...INVENTORY_STORAGE_OPTIONS.map((storage) => `<option value="${escapeHtml(storage)}">${escapeHtml(storage)}</option>`)
  ].join("");
}

function renderMobileTransferReturnControls(item, returnMode = "transfer") {
  const isTakeoutReturn = returnMode === "takeout";
  const boxes = isTakeoutReturn ? getTakenOutShippingBoxes(item) : getTransferredShippingBoxes(item);
  state.activeTransferReturnMode = returnMode;
  state.activeTransferReturnBoxes = boxes;

  if (elements.mobileTransferReturnHeading) {
    elements.mobileTransferReturnHeading.textContent = isTakeoutReturn ? "재입고할 반출 박스" : "복귀할 이관 박스";
  }
  if (elements.mobileTransferReturnStatusLegend) {
    elements.mobileTransferReturnStatusLegend.textContent = isTakeoutReturn ? "재입고 후 상태" : "복귀 후 상태";
  }
  if (elements.mobileTransferReturnStoredLabel) {
    elements.mobileTransferReturnStoredLabel.textContent = isTakeoutReturn ? "보관으로 재입고" : "보관으로 복귀";
  }
  if (elements.mobileTransferReturnPendingHelp) {
    elements.mobileTransferReturnPendingHelp.textContent = isTakeoutReturn
      ? "재입고 후 곧바로 출고대기로 등록합니다."
      : "복귀 후 곧바로 출고대기로 등록합니다.";
  }

  if (elements.mobileTransferReturnBoxList) {
    elements.mobileTransferReturnBoxList.innerHTML = boxes.map((box, index) => `
      <label>
        <input type="checkbox" name="mobileTransferReturnBox" value="${index}" checked />
        <span><strong>${formatNumber(box.number)}번 박스</strong><small>${formatNumber(box.quantity)} ea${box.transferCompany ? ` · ${escapeHtml(box.transferCompany)}` : ""}</small></span>
      </label>
    `).join("");
  }

  if (elements.mobileTransferReturnStorage) {
    const currentStorage = normalizeDisplay(item?.storage || "");
    elements.mobileTransferReturnStorage.value = INVENTORY_STORAGE_OPTIONS.includes(currentStorage)
      ? currentStorage
      : "";
  }
  document.querySelector('input[name="mobileTransferReturnStatus"][value="보관"]')?.click();
  if (elements.mobileTransferReturnMessage) {
    elements.mobileTransferReturnMessage.textContent = "";
  }
  syncMobileTransferReturnSummary();
}

function getSelectedMobileTransferReturnBoxes() {
  return Array.from(elements.mobileTransferReturnBoxList?.querySelectorAll('input[name="mobileTransferReturnBox"]:checked') || [])
    .map((input) => state.activeTransferReturnBoxes[Number(input.value)])
    .filter(Boolean);
}

function syncMobileTransferReturnSummary() {
  const selected = getSelectedMobileTransferReturnBoxes();
  const quantity = selected.reduce((sum, box) => sum + box.quantity, 0);
  if (elements.mobileTransferReturnBoxSummary) {
    elements.mobileTransferReturnBoxSummary.textContent = selected.length
      ? `${formatNumber(selected.length)}박스 · ${formatNumber(quantity)} ea`
      : "박스를 선택해주세요.";
  }
}

function getShippingDisplayMetrics(item) {
  const scannedBox = getScannedBox(item);
  const boxes = getKnownBoxes(item);
  if (Array.isArray(item.scannedItems)) {
    return { boxCount: parseNumber(item.scannedBoxCount), totalQuantity: parseNumber(item.scannedTotalQuantity) };
  }
  return {
    boxCount: scannedBox ? 1 : boxes.length || parseNumber(item.currentBoxCount || item.boxTotalCount),
    totalQuantity: scannedBox ? getBoxTotalQuantity(scannedBox, item) : sumBoxQuantity(boxes) || parseNumber(item.currentTotalQuantity)
  };
}

function renderShippingListTotals(rows) {
  const totals = rows.reduce((sum, item) => {
    const metrics = getShippingDisplayMetrics(item);
    sum.boxCount += metrics.boxCount;
    sum.totalQuantity += metrics.totalQuantity;
    return sum;
  }, { boxCount: 0, totalQuantity: 0 });
  if (elements.mobileShippingBoxTotal) elements.mobileShippingBoxTotal.textContent = formatNumber(totals.boxCount);
  if (elements.mobileShippingQuantityTotal) elements.mobileShippingQuantityTotal.textContent = formatNumber(totals.totalQuantity);
}

function renderShippingItem(item) {
  const key = getShippingKey(item);
  const scannedBox = getScannedBox(item);
  const displayBoxes = getKnownBoxes(item);
  const isProductGroup = Array.isArray(item.scannedItems);
  const { boxCount, totalQuantity } = getShippingDisplayMetrics(item);
  const totalBoxCount = getShippingTotalBoxCount(item, boxCount);
  const currentQuantity = isProductGroup
    ? item.scannedCurrentQuantity
    : scannedBox
      ? getBoxCurrentQuantity(scannedBox, item)
      : parseNumber(item.currentTotalQuantity);
  const process = normalizeDisplay(item.finalProcess || "-");
  const batch = normalizeDisplay(item.batch || "-");
  const pendingBoxCount = getShippingPendingBoxCount(item);
  const isPending = isShippingItemPending(item);
  const isCompleted = isShippingItemCompleted(item);
  const isTransferred = getTransferredShippingBoxes(item).length > 0;
  const isTakenOut = getTakenOutShippingBoxes(item).length > 0;
  const completedReturnAction = isTransferred
    ? { action: "returnTransfer", label: "이관 복귀" }
    : isTakenOut
      ? { action: "returnTakeout", label: "재입고" }
      : { action: "cancelCompleted", label: "출고 취소" };
  const registeredAt = formatRegistrationDate(item.registeredAt);
  const status = getShippingCardStatus(item, isPending, isCompleted);
  const statusTone = getShippingStatusTone(status);
  const pendingRegistrationLabel = status === "부분출고"
    ? pendingBoxCount > 0
      ? pendingBoxCount < boxCount
        ? `출고대기 ${formatNumber(pendingBoxCount)}/${formatNumber(boxCount)}박스`
        : `출고대기 ${formatNumber(pendingBoxCount)}박스`
      : "출고대기 미등록"
    : "";
  const primaryAction = isCompleted
    ? completedReturnAction
    : !isPending
      ? { action: "pending", label: "출고대기 등록" }
      : { action: "complete", label: "출고" };
  const metaParts = [batch, process].filter((value) => value && value !== "-");
  const productDetails = [
    ["관리 ID", normalizeDisplay(item.managementId || "-")],
    ["제품 ID", normalizeDisplay(item.productId || "-")],
    ["입고일", formatManualShippingInboundDate(item.inboundDate)],
    ["보관 장소", normalizeDisplay(item.storage || "-")],
    ["차수", batch],
    ["최종공정", process],
    ["등록 박스", `${formatNumber(boxCount)} box / 전체 ${formatNumber(totalBoxCount)} box`],
    ["박스당 수량", normalizeDisplay(item.boxQuantity || "-")],
    ["현재 수량", `${formatNumber(currentQuantity)} ea`],
    ["재고 상태", normalizeMobileShippingStatusLabel(item.stockStatus || item.processStatus || status)],
    ["등록자", normalizeDisplay(item.registrant || item.inspector || "-")],
    ["등록일", registeredAt]
  ];

  return `
    <article class="shipping-item shipping-product-card status-${escapeHtml(statusTone)} ${getClientToneClass(item.clientName)}">
      <div class="shipping-card-head">
        ${renderProductVisual(item)}
        <div class="shipping-item-copy">
          <div class="shipping-client">${escapeHtml(normalizeDisplay(item.clientName || "-"))}</div>
          <div class="shipping-title">
            <span class="shipping-product-name">${escapeHtml(normalizeDisplay(item.productName || "-"))}</span>
            ${getKnownBoxes(item).some(box => box.shippingAllocations?.length) ? `<small class="common-shipping-result">${escapeHtml(window.SeungjinCommonShipping.summary(getKnownBoxes(item)))}</small>` : ""}
          </div>
          <div class="shipping-card-meta">
            ${metaParts.map((part) => `<span>${escapeHtml(part)}</span>`).join("")}
          </div>
        </div>
        <div class="shipping-card-status-actions">
          <span class="shipping-status-stack">
            <span class="shipping-status-badge">${escapeHtml(status)}</span>
            ${pendingRegistrationLabel ? `<span class="shipping-pending-state-badge ${pendingBoxCount > 0 ? "is-registered" : "is-unregistered"}">${escapeHtml(pendingRegistrationLabel)}</span>` : ""}
          </span>
          ${isCompleted ? "" : `
            <details class="shipping-card-menu">
              <summary aria-label="${escapeHtml(normalizeDisplay(item.productName || "제품"))} 더보기" aria-haspopup="menu" aria-expanded="false">
                <i class="ti ti-dots" aria-hidden="true"></i>
              </summary>
              <span class="shipping-card-menu-goo" aria-hidden="true">
                <span class="shipping-card-menu-goo-trigger"></span>
                <span class="shipping-card-menu-goo-morph"></span>
              </span>
              <div class="shipping-card-menu-popover" role="menu" aria-label="출고 관리 작업">
                <button type="button" role="menuitem" data-mobile-shipping-add="${escapeHtml(key)}"><i class="ti ti-package-import"></i>박스 추가</button>
                <button type="button" role="menuitem" data-mobile-shipping="${escapeHtml(key)}" data-mobile-shipping-action="${isPending ? "cancelPending" : "pending"}"><i class="ti ti-clock-edit"></i>${isPending ? "출고대기 취소" : "출고대기 등록"}</button>
                <button type="button" role="menuitem" data-mobile-shipping-quantity="${escapeHtml(key)}"><i class="ti ti-adjustments"></i>수량 변경</button>
                <button type="button" role="menuitem" class="danger" data-mobile-shipping-remove="${escapeHtml(key)}"><i class="ti ti-trash"></i>등록 취소</button>
              </div>
            </details>
          `}
        </div>
      </div>
      <div class="shipping-card-footer">
        <div class="shipping-card-metrics">
          <span class="metric">
            <span class="metric-label">등록 박스 수</span>
            <span class="metric-value-row"><strong>${formatNumber(boxCount)}</strong><small>박스</small></span>
          </span>
          <span class="metric">
            <span class="metric-label">출고 수량</span>
            <span class="metric-value-row"><strong>${formatNumber(totalQuantity)}</strong><small>ea</small></span>
          </span>
        </div>
        <button
          class="shipping-primary-action${isCompleted ? " shipping-cancel-button" : ""}${primaryAction.action === "pending" ? " shipping-pending-register-button" : ""}"
          type="button"
          data-mobile-shipping="${escapeHtml(key)}"
          data-mobile-shipping-action="${escapeHtml(primaryAction.action)}"
        >${escapeHtml(primaryAction.label)}</button>
      </div>
      <details class="shipping-product-details" data-shipping-details-panel="${escapeHtml(key)}">
        <summary>
          <span class="shipping-product-details-title">제품 상세정보</span>
          <i class="ti ti-chevron-down shipping-product-details-chevron" aria-hidden="true"></i>
        </summary>
        <div class="shipping-product-details-content">
          <div class="shipping-product-details-grid">
            ${productDetails.map(([label, value]) => `
              <div class="shipping-product-detail-item">
                <span>${escapeHtml(label)}</span>
                <strong>${escapeHtml(value)}</strong>
              </div>
            `).join("")}
          </div>
        </div>
      </details>
    </article>
  `;
}

function renderShippingLoading() {
  if (elements.shippingSearchBatch) elements.shippingSearchBatch.hidden = true;
  elements.mobileShippingCount.textContent = "0";
  if (elements.mobileShippingBoxTotal) elements.mobileShippingBoxTotal.textContent = "-";
  if (elements.mobileShippingQuantityTotal) elements.mobileShippingQuantityTotal.textContent = "-";
  elements.shippingListPanel.innerHTML = `
    <div class="empty-state">
      <div>
        <span class="empty-state-icon" aria-hidden="true">
          <i class="ti ti-loader-2"></i>
        </span>
        <h2>불러오는 중입니다</h2>
        <p>출고 목록을 확인하고 있습니다.</p>
      </div>
    </div>
  `;
}

function renderShippingError(message) {
  if (elements.shippingSearchBatch) elements.shippingSearchBatch.hidden = true;
  elements.mobileShippingCount.textContent = "0";
  if (elements.mobileShippingBoxTotal) elements.mobileShippingBoxTotal.textContent = "-";
  if (elements.mobileShippingQuantityTotal) elements.mobileShippingQuantityTotal.textContent = "-";
  elements.shippingListPanel.innerHTML = `
    <div class="empty-state">
      <div>
        <span class="empty-state-icon" aria-hidden="true">
          <i class="ti ti-alert-triangle"></i>
        </span>
        <h2>목록을 불러오지 못했습니다</h2>
        <p>${escapeHtml(message)}</p>
        <button class="primary-action" type="button" id="retryShippingButton">다시 시도</button>
      </div>
    </div>
  `;
  document.querySelector("#retryShippingButton")?.addEventListener("click", loadShippingDashboard);
}

function setConfirmPresentation({ eyebrow = "출고 관리", icon = "ti-truck-delivery", tone = "primary", subjectLabel = "선택 제품" } = {}) {
  if (elements.confirmEyebrow) {
    elements.confirmEyebrow.textContent = eyebrow;
  }
  if (elements.confirmIcon) {
    elements.confirmIcon.className = `ti ${icon}`;
  }
  if (elements.confirmSubjectLabel) {
    elements.confirmSubjectLabel.textContent = subjectLabel;
  }
  if (elements.confirmModal) {
    elements.confirmModal.dataset.confirmTone = tone;
  }
}

const mobileDiscardReasonControl = window.SeungjinDiscardReason.create(document.querySelector("#mobileDiscardReasonFields"));

function showConfirmDialog() {
  if (!elements.confirmModal) {
    return;
  }

  mobileDiscardReasonControl.reset();
  mobileDiscardReasonControl.setEnabled(state.selectedConfirmMode === "inventoryMoveBatch" && state.selectedInventoryMoveMode === "discard");
  confirmDialogReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  elements.confirmModal.hidden = false;
  document.body.classList.add("modal-open");
  if (!state.isExitConfirmOpen && typeof pushMobileHistoryStep === "function") {
    pushMobileHistoryStep("overlay", "confirm");
  }
  window.requestAnimationFrame(() => elements.closeConfirmButton?.focus({ preventScroll: true }));
}

function openCallbackConfirm({
  title,
  message,
  subject,
  meta = [],
  acceptLabel = "확인",
  eyebrow = "작업 확인",
  icon = "ti-check",
  tone = "primary",
  subjectLabel = "선택 내용",
  onConfirm
}) {
  if (typeof onConfirm !== "function" || !elements.confirmModal) {
    return;
  }

  state.selectedConfirmMode = "callback";
  state.selectedConfirmCallback = onConfirm;
  state.selectedShippingItem = null;
  syncClientToneClass(elements.confirmModal, "", { clear: true });
  setConfirmPresentation({ eyebrow, icon, tone, subjectLabel });
  elements.confirmTitle.textContent = title;
  elements.confirmMessage.textContent = message;
  elements.confirmProductName.textContent = subject;
  elements.acceptConfirmButton.textContent = acceptLabel;
  renderConfirmMeta(meta);
  if (elements.mobileInventoryAuditScopeControls) {
    elements.mobileInventoryAuditScopeControls.hidden = true;
  }
  if (elements.mobileTransferReturnControls) {
    elements.mobileTransferReturnControls.hidden = true;
  }
  showConfirmDialog();
}

function openConfirmModal(item, action = "complete") {
  state.selectedConfirmMode = "item";
  state.selectedShippingItem = item;
  state.selectedShippingAction = action;
  syncClientToneClass(elements.confirmModal, item?.clientName);
  const scannedBoxLabel = getScannedBoxLabel(item);
  const boxes = getActiveBoxes(item);
  const boxText = Array.isArray(item.scannedItems)
    ? `${formatNumber(item.scannedBoxCount)}box`
    : scannedBoxLabel || (boxes.length ? `${formatNumber(boxes.length)}box` : "");
  const metaParts = [
    normalizeDisplay(item.batch || "-"),
    normalizeDisplay(item.finalProcess || "-"),
    boxText
  ].filter((value) => value && value !== "-");
  const isPendingAction = action === "pending";
  const isCancelPendingAction = action === "cancelPending";
  const isCancelCompletedAction = action === "cancelCompleted";
  const isTransferReturnAction = action === "returnTransfer";
  const isTakeoutReturnAction = action === "returnTakeout";
  const isInventoryReturnAction = isTransferReturnAction || isTakeoutReturnAction;
  const isCancelAction = isCancelPendingAction || isCancelCompletedAction;
  setConfirmPresentation({
    eyebrow: isInventoryReturnAction ? "재고 복귀" : "출고 관리",
    icon: isTakeoutReturnAction
      ? "ti-package-import"
      : isTransferReturnAction
        ? "ti-transfer-in"
        : isCancelAction
          ? "ti-arrow-back-up"
          : isPendingAction
            ? "ti-clock-check"
            : "ti-truck-delivery",
    tone: isInventoryReturnAction ? "move" : isPendingAction ? "pending" : "primary",
    subjectLabel: isInventoryReturnAction ? "복귀 대상" : "선택 제품"
  });
  if (elements.confirmTitle) {
    elements.confirmTitle.textContent = isTakeoutReturnAction
      ? "재입고"
      : isTransferReturnAction
        ? "이관 복귀"
        : isCancelCompletedAction
          ? "출고 취소 확인"
          : isCancelPendingAction
            ? "출고대기 취소 확인"
            : isPendingAction
              ? "출고대기 등록 확인"
              : "출고 확인";
  }
  if (elements.confirmMessage) {
    elements.confirmMessage.textContent = isTakeoutReturnAction
      ? "다시 들어온 반출 박스와 보관 위치를 확인해주세요."
      : isTransferReturnAction
        ? "돌아온 이관 박스와 보관 위치를 확인해주세요."
      : isCancelCompletedAction
      ? "선택한 박스의 출고 기록을 취소하고 보관 상태로 되돌립니다."
      : isCancelPendingAction
      ? "선택한 박스의 출고대기를 취소하고 보관 상태로 되돌립니다."
      : isPendingAction
        ? "선택한 박스를 출고대기로 등록합니다. 제품과 박스 정보를 확인해주세요."
        : "선택한 박스만 출고 처리합니다. 제품과 박스 정보를 한 번 더 확인해주세요.";
  }
  elements.acceptConfirmButton.textContent = isTakeoutReturnAction
    ? "재입고 처리"
    : isTransferReturnAction
      ? "복귀 처리"
      : isCancelCompletedAction ? "출고 취소" : isCancelPendingAction ? "출고대기 취소" : isPendingAction ? "출고대기 등록" : "출고";
  elements.confirmProductName.textContent = normalizeDisplay(item.productName);
  if (isInventoryReturnAction) {
    const transferBoxes = getTransferredShippingBoxes(item);
    const companies = [...new Set(transferBoxes.map((box) => box.transferCompany).filter(Boolean))];
    renderConfirmMeta([...metaParts, ...(companies.length ? [`이관처 ${companies.join(", ")}`] : [])]);
    renderMobileTransferReturnControls(item, isTakeoutReturnAction ? "takeout" : "transfer");
  } else {
    renderConfirmMeta(metaParts);
  }
  if (elements.mobileTransferReturnControls) {
    elements.mobileTransferReturnControls.hidden = !isInventoryReturnAction;
  }
  showConfirmDialog();
}

function getSearchShippingItems() {
  if (!normalizeSearchText(state.query)) return [];
  const seen = new Set();
  return state.filteredRows.flatMap((row) => row.scannedItems || [row]).filter((item) => {
    const box = getScannedBox(item);
    const boxKey = getScannedBoxKey(item);
    if (!box || !boxKey || isCompletedShippingItem(item) || !isManualShippingBoxAvailable(box, item)) return false;
    const key = [item.managementId, item.productId, boxKey].map(normalizeScanValue).join("__");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function renderSearchShippingAction() {
  if (!elements.shippingSearchBatch) return;
  elements.shippingSearchBatch.hidden = !normalizeSearchText(state.query);
  const items = getSearchShippingItems();
  const quantity = items.reduce((sum, item) => sum + getBoxCurrentQuantity(getScannedBox(item), item), 0);
  elements.shippingSearchBatchSummary.textContent = `출고 가능 ${formatNumber(items.length)}박스 · ${formatNumber(quantity)} ea`;
  elements.completeShippingSearchButton.disabled = state.isCompletingShipping || !items.length;
}

function openSearchShippingConfirmModal() {
  if (state.isCompletingShipping) return;
  const items = getSearchShippingItems();
  if (!items.length) {
    showToast("검색 결과에 출고 가능한 등록 박스가 없습니다.");
    return;
  }
  const productCount = new Set(items.map(getShippingDisplayGroupKey)).size;
  const quantity = items.reduce((sum, item) => sum + getBoxCurrentQuantity(getScannedBox(item), item), 0);
  // Capture exactly the filtered boxes; the existing batch handler groups writes by inbound.
  openConfirmModal({ scannedItems: items, scannedBoxCount: items.length, productName: "검색 결과" }, "complete");
  syncClientToneClass(elements.confirmModal, "", { clear: true });
  elements.confirmTitle.textContent = "검색 결과 일괄 출고";
  elements.confirmMessage.textContent = "검색 결과에 등록된 출고 가능한 박스만 출고합니다.";
  elements.confirmProductName.textContent = `검색어: ${elements.shippingSearchInput.value.trim()}`;
  elements.acceptConfirmButton.textContent = "일괄 출고";
  renderConfirmMeta([`${formatNumber(productCount)}개 제품`, `${formatNumber(items.length)}박스`, `${formatNumber(quantity)} ea`]);
}

function openScannedShippingConfirmModal(action = "complete") {
  if (state.isCompletingShipping) {
    return;
  }

  const items = getScannerSessionShippingRows();
  const isPendingAction = action === "pending";
  if (!items.length) {
    showToast(isPendingAction ? "출고대기로 등록할 박스를 먼저 스캔해주세요." : "출고 처리할 박스를 먼저 스캔해주세요.");
    return;
  }

  const boxCount = items.length;
  const totalQuantity = items.reduce((sum, item) => sum + getBoxCurrentQuantity(getScannedBox(item), item), 0);
  const actionLabel = isPendingAction ? "출고대기 등록" : "출고";
  state.selectedConfirmMode = "scannerBatch";
  state.selectedShippingItem = null;
  state.selectedShippingAction = action;
  syncClientToneClass(elements.confirmModal, "", { clear: true });

  setConfirmPresentation({
    eyebrow: "QR 스캔 목록",
    icon: isPendingAction ? "ti-clock-check" : "ti-truck-delivery",
    tone: isPendingAction ? "pending" : "primary",
    subjectLabel: "선택 박스"
  });
  if (elements.confirmTitle) {
    elements.confirmTitle.textContent = `${actionLabel} 확인`;
  }

  if (elements.confirmMessage) {
    elements.confirmMessage.textContent = `스캔한 ${formatNumber(boxCount)}개 박스를 ${actionLabel} 처리하시겠습니까?`;
  }
  elements.acceptConfirmButton.textContent = actionLabel;
  elements.confirmProductName.textContent = "스캔한 박스";
  renderConfirmMeta(totalQuantity
    ? [`총 ${formatNumber(boxCount)}box`, `${formatNumber(totalQuantity)}ea`]
    : [`총 ${formatNumber(boxCount)}box`]);
  showConfirmDialog();
}

function renderConfirmMeta(parts = []) {
  if (!elements.confirmMetaList) {
    return;
  }

  elements.confirmMetaList.classList.remove("inventory-move-confirm-routes");
  const values = parts
    .map((part) => normalizeDisplay(part))
    .filter((part) => part && part !== "-");

  elements.confirmMetaList.hidden = !values.length;
  elements.confirmMetaList.innerHTML = values
    .map((part) => `<span>${escapeHtml(part)}</span>`)
    .join("");
}

function closeConfirmModal(completedShippingQuantity = null) {
  const resolveCompletedShippingScan = state.resolveCompletedShippingScan;
  state.resolveCompletedShippingScan = null;
  const reopenField = document.querySelector("#completedShippingQuantityField");
  if (reopenField) reopenField.hidden = true;
  if (resolveCompletedShippingScan) resolveCompletedShippingScan(Number.isSafeInteger(completedShippingQuantity) && completedShippingQuantity > 0 ? completedShippingQuantity : null);
  const shouldResumeInventoryScanner = state.selectedConfirmMode === "inventoryMoveBatch"
    && !elements.scannerScreen?.hidden
    && state.scannerInputMode === "camera";
  state.selectedShippingItem = null;
  state.selectedShippingAction = "complete";
  state.activeTransferReturnBoxes = [];
  state.activeTransferReturnMode = "transfer";
  const wasExitConfirm = state.isExitConfirmOpen === true;
  state.selectedInventoryMoveMode = "single";
  state.selectedConfirmMode = "item";
  state.selectedConfirmCallback = null;
  state.isExitConfirmOpen = false;
  if (elements.confirmTitle) {
    elements.confirmTitle.textContent = "출고 확인";
  }
  renderConfirmMeta([]);
  if (elements.mobileInventoryAuditScopeControls) {
    elements.mobileInventoryAuditScopeControls.hidden = true;
  }
  if (elements.mobileTransferReturnControls) {
    elements.mobileTransferReturnControls.hidden = true;
  }
  if (elements.mobileTransferReturnBoxList) {
    elements.mobileTransferReturnBoxList.innerHTML = "";
  }
  if (elements.mobileTransferReturnMessage) {
    elements.mobileTransferReturnMessage.textContent = "";
  }
  setConfirmPresentation();
  syncClientToneClass(elements.confirmModal, "", { clear: true });
  elements.confirmModal.hidden = true;
  document.body.classList.remove("modal-open");
  if (wasExitConfirm) {
    if (!state.isExitingMobileApp && typeof armMobileBackGuard === "function") {
      armMobileBackGuard();
    }
  } else if (typeof popMobileHistoryStepIf === "function") {
    popMobileHistoryStepIf("overlay", "confirm");
  }
  const returnFocus = confirmDialogReturnFocus;
  confirmDialogReturnFocus = null;
  if (returnFocus?.isConnected && returnFocus.offsetParent !== null) {
    window.requestAnimationFrame(() => returnFocus.focus({ preventScroll: true }));
  }
  if (shouldResumeInventoryScanner) {
    window.requestAnimationFrame(() => {
      void startScannerCamera();
    });
  }
}

function handleConfirmDialogKeydown(event) {
  if (event.key !== "Escape") {
    return;
  }
  if (elements.mobileExitModal && !elements.mobileExitModal.hidden) {
    event.preventDefault();
    closeMobileExitConfirmModal();
    return;
  }
  if (elements.confirmModal?.hidden) {
    return;
  }

  event.preventDefault();
  closeConfirmModal();
}

async function handleReturnTransferredInventory(item) {
  if (state.isCompletingShipping) {
    return;
  }

  const isTakeoutReturn = state.activeTransferReturnMode === "takeout";
  const actionLabel = isTakeoutReturn ? "재입고" : "이관 복귀";
  const itemLabel = isTakeoutReturn ? "반출" : "이관";
  const resultLabel = isTakeoutReturn ? "재입고" : "복귀";
  const selectedBoxes = getSelectedMobileTransferReturnBoxes();
  const storage = elements.mobileTransferReturnStorage?.value || "";
  const targetStatus = document.querySelector('input[name="mobileTransferReturnStatus"]:checked')?.value || "보관";

  if (!selectedBoxes.length) {
    if (elements.mobileTransferReturnMessage) {
      elements.mobileTransferReturnMessage.textContent = `${resultLabel}할 ${itemLabel} 박스를 선택해주세요.`;
    }
    return;
  }
  if (!storage) {
    if (elements.mobileTransferReturnMessage) {
      elements.mobileTransferReturnMessage.textContent = `${resultLabel}할 보관 위치를 선택해주세요.`;
    }
    elements.mobileTransferReturnStorage?.focus();
    return;
  }

  const groups = new Map();
  selectedBoxes.forEach((box) => {
    if (!groups.has(box.managementId)) {
      groups.set(box.managementId, {
        ...box,
        selectedBoxes: []
      });
    }
    groups.get(box.managementId).selectedBoxes.push(box.number);
  });

  state.isCompletingShipping = true;
  elements.acceptConfirmButton.disabled = true;
  elements.acceptConfirmButton.textContent = "처리 중";
  if (elements.mobileTransferReturnMessage) {
    elements.mobileTransferReturnMessage.textContent = "";
  }

  try {
    const results = await mapWithConcurrency(Array.from(groups.values()), SHIPPING_ACTION_CONCURRENCY, async (group) => {
      try {
        const response = await requestApi(isTakeoutReturn ? "returnTakenOutInventory" : "returnTransferredInventory", {
          managementId: group.managementId,
          productId: group.productId,
          productName: group.productName,
          clientName: group.clientName,
          batch: group.batch,
          finalProcess: group.finalProcess,
          selectedBoxes: group.selectedBoxes,
          storage,
          targetStatus,
          returner: state.user?.name || "Admin"
        });
        return {
          count: Array.isArray(response?.returnedBoxes) ? response.returnedBoxes.length : group.selectedBoxes.length,
          error: ""
        };
      } catch (error) {
        return { count: 0, error: error?.message || `${actionLabel} 처리 중 문제가 발생했습니다.` };
      }
    });
    const returnedCount = results.reduce((sum, result) => sum + result.count, 0);
    const error = results.find((result) => result.error)?.error || "";

    if (returnedCount <= 0) {
      throw new Error(error || `${resultLabel} 처리된 ${itemLabel} 박스가 없습니다.`);
    }

    closeConfirmModal();
    await loadShippingDashboard({ scoped: true, afterWrite: true, silent: true });
    showToast(error
      ? `${formatNumber(returnedCount)}개 박스 ${resultLabel} 완료 · ${error}`
      : targetStatus === "출고대기"
        ? `${formatNumber(returnedCount)}개 박스를 ${resultLabel}하고 출고대기로 등록했습니다.`
        : `${formatNumber(returnedCount)}개 박스를 보관 재고로 ${resultLabel}했습니다.`);
  } catch (error) {
    if (elements.mobileTransferReturnMessage) {
      elements.mobileTransferReturnMessage.textContent = error.message || `${actionLabel} 처리 중 문제가 발생했습니다.`;
    }
  } finally {
    state.isCompletingShipping = false;
    elements.acceptConfirmButton.disabled = false;
    elements.acceptConfirmButton.textContent = isTakeoutReturn ? "재입고 처리" : "복귀 처리";
  }
}

async function handleConfirmShipping() {
  if (state.selectedConfirmMode === "completedShippingScan") {
    const input = document.querySelector("#completedShippingQuantity");
    const quantity = Number(input?.value);
    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      input?.reportValidity();
      showToast("처리할 실제 수량을 입력해주세요.");
      return;
    }
    closeConfirmModal(quantity);
    return;
  }
  if (state.selectedConfirmMode === "callback") {
    const callback = state.selectedConfirmCallback;
    if (typeof callback !== "function") {
      closeConfirmModal();
      return;
    }

    if (state.isExitConfirmOpen) {
      state.isExitingMobileApp = true;
    }
    closeConfirmModal();
    await callback();
    return;
  }

  if (state.selectedConfirmMode === "inventoryMoveBatch") {
    if (state.isCompletingShipping) {
      return;
    }

    const mode = state.selectedInventoryMoveMode || "single";
    const isInjectionAction = mode === "injection";
    const isInventoryShippingAction = isInventoryShippingScanAction(mode);
    const isInventoryDiscardAction = isInventoryDiscardScanAction(mode);
    if (isInventoryDiscardAction && !mobileDiscardReasonControl.validate()) return;
    const discardMemo = isInventoryDiscardAction
      ? mobileDiscardReasonControl.getMemo("모바일 QR 재고 수정에서 박스 폐기")
      : "";
    elements.acceptConfirmButton.disabled = true;
    elements.acceptConfirmButton.textContent = isInventoryDiscardAction
      ? "폐기 중"
      : isInventoryShippingAction
      ? "처리 중"
      : isInjectionAction ? "등록 중" : "이동 중";
    try {
      if (isInventoryDiscardAction) {
        await handleCompleteScannedInventoryDiscard(discardMemo);
      } else if (isInventoryShippingAction) {
        await handleCompleteScannedInventoryShipping(mode);
      } else {
        await handleCompleteScannedInventoryMove(mode);
      }
      closeConfirmModal();
    } finally {
      elements.acceptConfirmButton.disabled = false;
      elements.acceptConfirmButton.textContent = "확인";
    }
    return;
  }

  if (state.selectedConfirmMode === "scannerBatch") {
    if (state.isCompletingShipping) {
      return;
    }

    elements.acceptConfirmButton.disabled = true;
    elements.acceptConfirmButton.textContent = "처리 중";
    try {
      await handleCompleteScannedShipping(state.selectedShippingAction || "complete");
      closeConfirmModal();
    } finally {
      elements.acceptConfirmButton.disabled = false;
      elements.acceptConfirmButton.textContent = "확인";
    }
    return;
  }

  if (!state.selectedShippingItem || state.isCompletingShipping) {
    return;
  }

  const item = state.selectedShippingItem;
  const action = state.selectedShippingAction || "complete";
  if (action === "returnTransfer" || action === "returnTakeout") {
    await handleReturnTransferredInventory(item);
    return;
  }
  const groupedItems = Array.isArray(item.scannedItems) ? item.scannedItems : [item];
  const targetItems = groupedItems.filter((row) => {
    if (action === "cancelCompleted") {
      return isCompletedShippingItem(row);
    }
    if (action === "cancelPending") {
      return isShippingItemPending(row);
    }
    if (action === "pending") {
      return !isCompletedShippingItem(row) && !isShippingItemPending(row);
    }
    return !isCompletedShippingItem(row);
  });
  const selectedBoxes = targetItems.flatMap(getSelectedBoxNumbers);

  if (!selectedBoxes.length) {
    showToast(action === "cancelCompleted" ? "출고를 취소할 박스 번호가 없습니다." : action === "cancelPending" ? "출고대기를 취소할 박스 번호가 없습니다." : action === "pending" ? "출고대기로 등록할 박스 번호가 없습니다." : "출고 처리할 박스 번호가 없습니다.");
    closeConfirmModal();
    return;
  }

  state.isCompletingShipping = true;
  renderSearchShippingAction();
  elements.acceptConfirmButton.disabled = true;
  elements.acceptConfirmButton.textContent = "처리 중";

  try {
    const result = await completeShippingItems(targetItems, action);
    const actionLabel = action === "cancelCompleted" ? "출고 취소" : action === "cancelPending" ? "출고대기 취소" : action === "pending" ? "출고대기 등록" : "출고";

    closeConfirmModal();
    if (result.completedCount > 0) {
      const failedSet = new Set(result.failedItems);
      if (action === "pending") {
        markShippingItemsPending(targetItems, result.failedItems);
      } else if (action === "complete") {
        markShippingItemsCompleted(targetItems, result.failedItems, result.remainingBoxes);
      } else if (action === "cancelCompleted") {
        markShippingItemsAvailable(targetItems, result.failedItems);
      } else {
        state.scannedShippingRows = state.scannedShippingRows.filter((row) => !targetItems.includes(row) || failedSet.has(row));
      }
      saveScannedShippingRows();
      applyShippingFilters();
      showToast(result.failedItems.length
        ? `${result.completedCount}개 박스 ${actionLabel} 완료 · ${result.errors[0] || `${result.failedItems.length}건 실패`}`
        : `${result.completedCount}개 박스 ${actionLabel} 완료`);
    } else {
      showToast(result.errors[0] || (action === "cancelCompleted" ? "출고가 취소된 박스가 없습니다." : action === "cancelPending" ? "출고대기가 취소된 박스가 없습니다." : action === "pending" ? "출고대기로 등록된 박스가 없습니다." : "출고 처리된 박스가 없습니다."));
    }
    void loadShippingDashboard({ scoped: true, afterWrite: true, silent: true });
  } catch (error) {
    showToast(error.message || (action === "cancelCompleted" ? "출고 취소 중 문제가 발생했습니다." : action === "cancelPending" ? "출고대기 취소 중 문제가 발생했습니다." : action === "pending" ? "출고대기 등록 중 문제가 발생했습니다." : "출고 처리 중 문제가 발생했습니다."), { type: "error" });
  } finally {
    state.isCompletingShipping = false;
    renderSearchShippingAction();
    elements.acceptConfirmButton.disabled = false;
    elements.acceptConfirmButton.textContent = "확인";
  }
}

async function handleCompleteScannedShipping(action = "complete") {
  if (state.isCompletingShipping) {
    return;
  }

  const isPendingAction = action === "pending";
  const actionLabel = isPendingAction ? "출고대기 등록" : "출고";
  const items = getScannerSessionShippingRows();
  if (!items.length) {
    showToast(isPendingAction ? "출고대기로 등록할 박스를 먼저 스캔해주세요." : "출고 처리할 박스를 먼저 스캔해주세요.");
    return;
  }

  state.isCompletingShipping = true;
  if (elements.scannerPendingButton) {
    elements.scannerPendingButton.disabled = true;
  }
  elements.scannerDoneButton.disabled = true;
  const activeButton = isPendingAction ? elements.scannerPendingButton : elements.scannerDoneButton;
  if (activeButton) {
    activeButton.textContent = "처리 중";
  }

  try {
    const { completedCount, failedItems, errors, remainingBoxes } = await completeShippingItems(items, action);

    if (completedCount > 0) {
      triggerScanFeedback(SCAN_COMPLETE_VIBRATION);
      if (isPendingAction) {
        markShippingItemsPending(items, failedItems);
      } else {
        markShippingItemsCompleted(items, failedItems, remainingBoxes);
      }
      state.scannerSessionShippingKeys = failedItems.map(getShippingKey);
      saveScannedShippingRows();
      applyShippingFilters();
      showToast(failedItems.length
        ? `${completedCount}개 박스 ${actionLabel} 완료 · ${errors[0] || `${failedItems.length}건 실패`}`
        : `${completedCount}개 박스 ${actionLabel} 완료`);
      if (!failedItems.length) {
        closeScanner();
      }
      void loadShippingDashboard({ scoped: true, afterWrite: true, silent: true });
    } else {
      showToast(errors[0] || (isPendingAction ? "출고대기로 등록된 박스가 없습니다." : "출고 처리된 박스가 없습니다."));
    }
  } catch (error) {
    showToast(error.message || (isPendingAction ? "출고대기 등록 중 문제가 발생했습니다." : "출고 처리 중 문제가 발생했습니다."), { type: "error" });
  } finally {
    state.isCompletingShipping = false;
    updateScannerActionLabels();
  }
}

function handleScannerPendingAction() {
  if (isHardwareScannerBusy()) return;
  if (state.activeWorkflow === "inventoryMove") {
    openScannedInventoryMoveConfirmModal("single");
    return;
  }

  openScannedShippingConfirmModal("pending");
}

function handleScannerDoneAction() {
  if (isHardwareScannerBusy()) return;
  if (state.activeWorkflow === "inventoryMove") {
    const action = getInventoryMoveScanAction();
    if (!action) {
      showToast("처리 유형을 먼저 선택해주세요.");
      return;
    }
    if (action === "audit") {
      handleScannerInventoryAuditAction();
      return;
    }
    if (action === "cancelInbound") {
      openScannedInboundCancellation();
      return;
    }
    openScannedInventoryMoveConfirmModal(action === "move" ? "all" : action);
    return;
  }

  openScannedShippingConfirmModal("complete");
}

function handleScannerInjectionAction() {
  if (isHardwareScannerBusy()) return;
  if (state.activeWorkflow !== "inventoryMove") {
    return;
  }

  openScannedInventoryMoveConfirmModal("injection");
}

function handleScannerInventoryAuditAction() {
  if (isHardwareScannerBusy()) return;
  if (state.activeWorkflow !== "inventoryMove") {
    return;
  }

  const anchorItem = getInventoryAuditAnchorItem();
  openMissingInventoryAdjustmentScopePicker(anchorItem);
}

async function completeShippingItems(items, action = "complete") {
  const groups = groupScannedShippingRows(items);
  const results = await mapWithConcurrency(groups, SHIPPING_ACTION_CONCURRENCY, async (group) => {
    const selectedBoxes = getSelectedBoxNumbers(group);
    const selectedBoxIds = getSelectedBoxIds(group, selectedBoxes);
    if (!selectedBoxes.length && !selectedBoxIds.length) {
      return {
        completedCount: 0,
        failedItems: group.scannedItems,
        errors: ["처리할 박스 번호를 확인할 수 없습니다."]
      };
    }

    try {
      const result = await completeShippingItem(group, selectedBoxes, action, selectedBoxIds);
      const updatedCount = parseNumber(result?.updatedBoxRows);
      if (updatedCount <= 0) {
        throw new Error("서버에서 처리된 박스를 확인하지 못했습니다.");
      }
      const preserveDeltaBaseline = (action === "complete" || action === "pending")
        && Number.isSafeInteger(result.stateVersion);
      invalidateShippingDashboardRead({ preserveDeltaBaseline });
      return { completedCount: updatedCount, failedItems: [], errors: [], remainingBoxes: result.remainingBoxes || [] };
    } catch (error) {
      return {
        completedCount: 0,
        failedItems: group.scannedItems,
        errors: [error?.message || "출고 처리 중 문제가 발생했습니다."]
      };
    }
  });

  return results.reduce((summary, result) => {
    summary.completedCount += result.completedCount;
    summary.failedItems.push(...result.failedItems);
    summary.errors.push(...(result.errors || []));
    summary.remainingBoxes.push(...(result.remainingBoxes || []));
    return summary;
  }, { completedCount: 0, failedItems: [], errors: [], remainingBoxes: [] });
}

function invalidateShippingDashboardRead({ retainLoadedSnapshot = false, preserveDeltaBaseline = false } = {}) {
  // A response started before this successful write must never restore old pending boxes.
  state.shippingMutationRevision = (state.shippingMutationRevision || 0) + 1;
  state.dashboardLoadPromise = null;
  state.dashboardStateVersion = null;
  if (!preserveDeltaBaseline) state.dashboardSnapshot = null;
  if (!retainLoadedSnapshot) state.dashboardLoadedAt = 0;
  dashboardQrIndex = null;
}

function getSuccessfulShippingRows(items, failedItems) {
  const failedKeys = new Set(failedItems.map(getShippingKey));
  const successful = items.filter((item) => !failedKeys.has(getShippingKey(item)));
  const keys = new Set(successful.map(getShippingKey));
  // A refresh can replace row objects while the confirmation request is in flight.
  return [...new Set([...successful, ...state.scannedShippingRows.filter((row) => keys.has(getShippingKey(row)))])];
}

function markShippingItemsPending(items, failedItems = []) {
  items = getSuccessfulShippingRows(items, failedItems);

  items.forEach((item) => {
    const box = getScannedBox(item);
    if (box) {
      box.status = "출고대기";
      box.rawStatus = "출고대기";
    }
    item.stockStatus = "출고대기";
    item.processStatus = "출고대기";
    item.scannedQuantityEdited = false;
    item.scannedServerQuantity = 0;
  });
}

function markShippingItemsCompleted(items, failedItems = [], remainingBoxes = []) {
  items = getSuccessfulShippingRows(items, failedItems);

  items.forEach((item) => {
    const box = getScannedBox(item);
    const remaining = remainingBoxes.find(source => source.boxId === box?.boxId);
    if (remaining) {
      setScannedBoxQuantity(item, remaining.quantity, { preserveServerQuantity: false });
      Object.assign(item.scannedBox, remaining);
      item.stockStatus = remaining.quantity > 0 ? remaining.status : "출고완료";
      item.processStatus = item.stockStatus;
      item.scannedBox.status = item.stockStatus;
      item.scannedBox.rawStatus = item.stockStatus;
      item.syncedFromPending = false;
      item.scannedQuantityEdited = false;
      item.scannedServerQuantity = 0;
      return;
    }
    if (box) {
      box.status = "출고완료";
      box.rawStatus = "출고완료";
    }
    item.stockStatus = "출고완료";
    item.processStatus = "출고완료";
    item.syncedFromPending = false;
    item.scannedQuantityEdited = false;
    item.scannedServerQuantity = 0;
  });
}

function markShippingItemsAvailable(items, failedItems = []) {
  items = getSuccessfulShippingRows(items, failedItems);

  items.forEach((item) => {
    const box = getScannedBox(item);
    if (box) {
      box.status = "보관";
      box.rawStatus = "보관";
    }
    item.stockStatus = "보관";
    item.processStatus = "보관";
    item.scannedQuantityEdited = false;
    item.scannedServerQuantity = 0;
  });
}

function isShippingItemCompleted(item) {
  const items = Array.isArray(item?.scannedItems) ? item.scannedItems : [item];
  return items.length > 0 && items.every(isCompletedShippingItem);
}

function getShippingPendingBoxCount(item) {
  const items = Array.isArray(item?.scannedItems) ? item.scannedItems : [item];
  return items.reduce((count, row) => {
    const box = getScannedBox(row);
    const status = normalizeText(box?.rawStatus || box?.status || row?.stockStatus);
    return count + (status.includes("출고대기") ? 1 : 0);
  }, 0);
}

function isShippingItemPending(item) {
  const items = Array.isArray(item?.scannedItems) ? item.scannedItems : [item];
  return items.length > 0 && getShippingPendingBoxCount(item) === items.length;
}

async function mapWithConcurrency(items, concurrency, callback) {
  const results = new Array(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(Math.max(1, concurrency), items.length);

  async function runWorker() {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await callback(items[index], index);
    }
  }

  await Promise.all(Array.from({ length: workerCount }, runWorker));
  return results;
}

async function completeShippingItem(item, selectedBoxes, action = "complete", selectedBoxIds = getSelectedBoxIds(item, selectedBoxes)) {
  const now = new Date();
  const isPendingAction = action === "pending";
  const isCancelPendingAction = action === "cancelPending";
  const isCancelCompletedAction = action === "cancelCompleted";
  const boxQuantities = getSelectedBoxQuantities(item, selectedBoxes);
  const inspectionQuantity = parseNumber(item.trayQuantity);

  if (!isPendingAction && !isCancelPendingAction && !isCancelCompletedAction && inspectionQuantity <= 0) {
    throw new Error("제품의 트레이 수량을 확인할 수 없습니다. 목록을 새로고침한 후 다시 시도해주세요.");
  }

  const payload = {
    managementId: item.managementId,
    productId: item.productId,
    clientName: item.clientName,
    productName: item.productName,
    batch: item.batch,
    finalProcess: item.finalProcess,
    storageLocation: item.storage,
    storage: item.storage,
    status: isCancelPendingAction || isCancelCompletedAction ? "보관" : isPendingAction ? "출고대기" : "출고완료",
    shippingType: "정상출고",
    "출고유형": "정상출고",
    "출고 유형": "정상출고",
    shippingDate: toDateKey(now),
    shippingTime: toTimeKey(now),
    shipper: state.user?.name || "Admin",
    selectedBoxes,
    selectedBoxIds,
    boxQuantities
  };

  if (isPendingAction || isCancelPendingAction || isCancelCompletedAction) {
    if (isCancelCompletedAction) {
      payload.allowCancelCompleted = true;
    }
    if (isPendingAction && typeof getSelectedExpectedBoxQuantities === "function") {
      const expectedBoxQuantities = getSelectedExpectedBoxQuantities(item, selectedBoxes);
      if (Object.keys(expectedBoxQuantities).length) {
        payload.allowPendingQuantityChange = true;
        payload.expectedBoxQuantities = expectedBoxQuantities;
      }
    }
    return requestApi("updateShippingStatus", payload);
  }

  const completion = {
    ...payload,
    forceCompleteShipping: true,
    autoShippingInspection: true,
    inspectionDate: toDateKey(now),
    inspectionTime: toTimeKey(now),
    inspector: state.user?.name || "Admin",
    inspectionQuantity: inspectionQuantity || "",
    defectQuantity: 0,
    defectRate: "0%",
    defectReason: "양호"
  };
  if (!window.SeungjinDataGateway?.canMutate("saveMobileShipping")) {
    return requestApi("updateShippingStatus", completion);
  }

  const result = await requestApi("saveMobileShipping", completion);
  if (!result.commonContainerShipping) return result;

  // The first response only supplies the current product and box details.
  // Save a common-container shipment after the user has chosen its allocations.
  const prepared = await window.SeungjinCommonShipping.prepare(
    "updateShippingStatus", completion, requestApi, result.commonContainerShipping
  );
  return requestApi("saveMobileShipping", prepared);
}

function getInventoryAuditProductKey(item) {
  const productId = normalizeScanValue(item?.productId);
  if (productId) {
    return `product-id:${productId}`;
  }

  return [
    "product-name",
    normalizeScanValue(item?.clientName) || "-",
    normalizeScanValue(item?.productName) || "-"
  ].join(":");
}

function getInventoryAuditBoxKey(item, box = getScannedBox(item)) {
  const managementId = normalizeScanValue(item?.managementId);
  const boxNumber = String(box?.number || box?.sequence || item?.scannedBoxNumber || "").trim();
  return managementId && boxNumber ? `${managementId}|${boxNumber}` : "";
}

function normalizeInventoryMoveBoxScope(value) {
  return value === "product" ? "product" : "management";
}

function getInventoryMoveBoxScope(item) {
  return normalizeInventoryMoveBoxScope(
    state.inventoryMoveBoxScopes[getInventoryMoveKey(item)]
  );
}

async function changeMoveOverviewScope(scopeButton, render) {
  const key = scopeButton.dataset.inventoryMoveKey;
  const item = findInventoryMoveGroupByKey(key);
  if (!item) {
    showToast("박스 현황을 확인할 제품을 찾지 못했습니다.");
    return;
  }
  const scope = normalizeInventoryMoveBoxScope(scopeButton.dataset.inventoryBoxScope);
  if (scope === "product" && window.SeungjinDataGateway?.canRead("getMobileInventory")) {
    scopeButton.disabled = true;
    const rows = await readInventoryOverview(item.productId);
    scopeButton.disabled = false;
    if (!rows) return;
    state.mobileProductOverview.set(item.productId, rows);
  }
  state.inventoryMoveBoxScopes[key] = scope;
  render();
}

function renderMoveOverview(item) {
  const productRows = window.SeungjinDataGateway?.canRead("getMobileInventory")
    ? state.mobileProductOverview.get(item.productId) : state.dashboard;
  const boxScope = productRows ? getInventoryMoveBoxScope(item) : "management";
  const managementBoxOverview = buildInventoryMoveBoxOverview(item, "management");
  const productBoxOverview = productRows && buildInventoryMoveBoxOverview(item, "product", productRows);
  const boxOverview = boxScope === "product" ? productBoxOverview : managementBoxOverview;

  return renderInventoryMoveBoxOverview({
    key: getInventoryMoveKey(item),
    scope: boxScope,
    overview: boxOverview,
    managementBoxCount: managementBoxOverview.boxCount,
    productBoxCount: productBoxOverview?.boxCount
  });
}

async function readInventoryOverview(productId) {
  const user = state.user;
  const revision = state.shippingMutationRevision;
  const request = state.mobileInventoryRequest;
  try {
    const response = await requestApi("getMobileInventory", { scope: "overview", productId });
    if (user !== state.user || state.activeWorkflow !== "inventoryMove" ||
        revision !== state.shippingMutationRevision || request !== state.mobileInventoryRequest) return null;
    if (!Array.isArray(response?.rows)) throw new Error("재고 범위를 다시 확인해주세요.");
    return response.rows;
  } catch (error) {
    if (user === state.user) showToast(error.message || "재고 현황을 불러오지 못했습니다.", {type:"error"});
    return null;
  }
}

function buildInventoryMoveBoxOverview(anchorItem, scope = "management", rows = state.dashboard) {
  const normalizedScope = normalizeInventoryMoveBoxScope(scope);
  const anchorManagementId = normalizeScanValue(anchorItem?.managementId);
  const anchorProductKey = getInventoryAuditProductKey(anchorItem);
  const scannedBoxKeys = new Set(
    state.scannedMoveRows.map((row) => getInventoryAuditBoxKey(row)).filter(Boolean)
  );
  const seenBoxKeys = new Set();
  const boxes = [];

  rows.forEach((row) => {
    const isInScope = normalizedScope === "product"
      ? getInventoryAuditProductKey(row) === anchorProductKey
      : normalizeScanValue(row?.managementId) === anchorManagementId;
    if (!isInScope) {
      return;
    }

    getMovableBoxes(row).forEach((box) => {
      const boxKey = getInventoryAuditBoxKey(row, box);
      if (!boxKey || seenBoxKeys.has(boxKey) || isProtectedInventoryAdjustmentBox(row, box)) {
        return;
      }

      seenBoxKeys.add(boxKey);
      boxes.push({
        boxKey,
        boxNumber: String(box?.number || box?.sequence || "").trim(),
        quantity: getBoxCurrentQuantity(box, row),
        storage: normalizeDisplay(box?.storage || row?.storage || "미지정"),
        inboundDate: formatManualShippingInboundDate(row?.inboundDate),
        managementId: normalizeDisplay(row?.managementId || "-"),
        isScanned: scannedBoxKeys.has(boxKey)
      });
    });
  });

  boxes.sort((left, right) => {
    const dateOrder = String(right.inboundDate).localeCompare(String(left.inboundDate), "ko", { numeric: true });
    if (dateOrder !== 0) {
      return dateOrder;
    }
    const managementOrder = left.managementId.localeCompare(right.managementId, "ko", { numeric: true });
    if (managementOrder !== 0) {
      return managementOrder;
    }
    return parseNumber(left.boxNumber) - parseNumber(right.boxNumber);
  });

  return {
    scope: normalizedScope,
    boxes,
    boxCount: boxes.length,
    quantity: boxes.reduce((sum, box) => sum + box.quantity, 0),
    scannedBoxCount: boxes.filter((box) => box.isScanned).length
  };
}

function renderInventoryMoveBoxOverview({
  key,
  scope,
  overview,
  managementBoxCount,
  productBoxCount
}) {
  const scopeLabel = scope === "product" ? "같은 SKU 전체" : "해당 입고 건";
  const boxCards = overview.boxes.length
    ? overview.boxes.map((box) => `
      <article class="inventory-remaining-box ${box.isScanned ? "is-scanned" : ""}">
        <span class="inventory-remaining-box-head">
          <strong>${escapeHtml(normalizeDisplay(box.boxNumber))}번 박스</strong>
          <em>${box.isScanned ? "QR 확인" : "미확인"}</em>
        </span>
        <b>${formatNumber(box.quantity)} <small>ea</small></b>
        <span class="inventory-remaining-box-meta">입고 ${escapeHtml(box.inboundDate)} · ${escapeHtml(box.storage)}</span>
        <small class="inventory-remaining-box-management">${escapeHtml(box.managementId)}</small>
      </article>
    `).join("")
    : '<p class="inventory-remaining-box-empty">선택한 범위에 보관 중인 일반재고 박스가 없습니다.</p>';

  return `
    <section class="inventory-box-overview" aria-label="${escapeHtml(scopeLabel)} 남은 박스 현황">
      <div class="inventory-box-overview-head">
        <span>
          <small>남은 박스 현황</small>
          <strong>${formatNumber(overview.boxCount)}박스 · ${formatNumber(overview.quantity)}ea</strong>
        </span>
        <em>QR 확인 ${formatNumber(overview.scannedBoxCount)}</em>
      </div>
      <div class="inventory-box-scope-switch" role="group" aria-label="남은 박스 조회 범위">
        <button type="button" data-inventory-box-scope="management" data-inventory-move-key="${escapeHtml(key)}" aria-pressed="${scope === "management"}">
          <span>해당 입고 건</span>
          <small>${formatNumber(managementBoxCount)}박스</small>
        </button>
        <button type="button" data-inventory-box-scope="product" data-inventory-move-key="${escapeHtml(key)}" aria-pressed="${scope === "product"}">
          <span>같은 SKU 전체</span>
          <small>${productBoxCount == null ? "전체 보기" : formatNumber(productBoxCount) + "박스"}</small>
        </button>
      </div>
      <div class="inventory-remaining-box-list">${boxCards}</div>
      <p class="inventory-box-overview-guide">QR로 확인한 박스와 아직 확인하지 않은 박스를 구분해 보여드립니다.</p>
    </section>
  `;
}

function isExcludedFromInventoryConfirmation(box) {
  return !window.SeungjinInventoryConfirmation.isEligible(box);
}

function isProtectedInventoryAdjustmentBox(item, box) {
  const status = normalizeScanValue(box?.rawStatus || box?.status);
  return /보류|폐기|출고완료/.test(status);
}

const INVENTORY_AUDIT_SCOPE_DEFINITIONS = [
  { value: "scannedProducts", label: "스캔한 박스" },
  { value: "management", label: "현재 입고 건만" },
  { value: "product", label: "이 제품 전체" },
  { value: "allInventory", label: "전체 재고" }
];

function normalizeInventoryAuditScope(value) {
  return INVENTORY_AUDIT_SCOPE_DEFINITIONS.some((option) => option.value === value)
    ? value
    : "management";
}

function getInventoryAuditAnchorItem(selectedItem = null) {
  if (selectedItem) {
    const selectedManagementId = normalizeScanValue(selectedItem.managementId);
    const exactScan = state.scannedMoveRows.find((row) => (
      normalizeScanValue(row.managementId) === selectedManagementId
    ));
    if (exactScan) {
      return exactScan;
    }

    const selectedProductKey = getInventoryAuditProductKey(selectedItem);
    const productScan = state.scannedMoveRows.find((row) => (
      getInventoryAuditProductKey(row) === selectedProductKey
    ));
    if (productScan) {
      return productScan;
    }
  }

  return state.scannedMoveRows[state.scannedMoveRows.length - 1] || null;
}

function isInventoryAuditItemInScope(item, scope, anchorItem, scannedProductKeys) {
  if (scope === "allInventory") {
    return true;
  }
  if (scope === "scannedProducts") {
    return scannedProductKeys.has(getInventoryAuditProductKey(item));
  }
  if (scope === "product") {
    return getInventoryAuditProductKey(item) === getInventoryAuditProductKey(anchorItem);
  }
  return normalizeScanValue(item?.managementId)
    === normalizeScanValue(anchorItem?.managementId);
}

function buildMissingInventoryAdjustmentPlan({ scope = "management", selectedItem = null, rows = state.dashboard } = {}) {
  const scannedRows = state.scannedMoveRows;
  const normalizedScope = normalizeInventoryAuditScope(scope);
  const anchorItem = getInventoryAuditAnchorItem(selectedItem);
  const scannedProductKeys = new Set(scannedRows.map(getInventoryAuditProductKey).filter(Boolean));
  const isInScope = (item) => isInventoryAuditItemInScope(
    item,
    normalizedScope,
    anchorItem,
    scannedProductKeys
  );
  const scannedBoxKeys = new Set();
  const productSummaries = new Map();

  const ensureProductSummary = (row) => {
    const productKey = getInventoryAuditProductKey(row);
    if (!productSummaries.has(productKey)) {
      productSummaries.set(productKey, {
        productKey,
        clientName: normalizeDisplay(row?.clientName || "-"),
        productName: normalizeDisplay(row?.productName || "-"),
        scannedBoxKeys: new Set(),
        activeBoxCount: 0,
        unscannedBoxCount: 0,
        unscannedQuantity: 0
      });
    }
    return productSummaries.get(productKey);
  };

  scannedRows.forEach((row) => {
    if (!isInScope(row) || isExcludedFromInventoryConfirmation(getScannedBox(row))) {
      return;
    }

    const summary = ensureProductSummary(row);
    const boxKey = getInventoryAuditBoxKey(row);
    if (boxKey) {
      scannedBoxKeys.add(boxKey);
      summary.scannedBoxKeys.add(boxKey);
    }
  });

  const seenActiveBoxKeys = new Set();
  let invalidBoxCount = 0;
  let protectedBoxCount = 0;
  let activeBoxCount = 0;

  rows.forEach((row) => {
    if (!isInScope(row)) {
      return;
    }

    const productKey = getInventoryAuditProductKey(row);
    const summary = ensureProductSummary(row);
    getMovableBoxes(row).forEach((box) => {
      const boxNumber = String(box?.number || box?.sequence || "").trim();
      if (!boxNumber) {
        invalidBoxCount += 1;
        return;
      }

      const boxKey = getInventoryAuditBoxKey(row, box);
      if (!boxKey || seenActiveBoxKeys.has(boxKey)) {
        return;
      }
      seenActiveBoxKeys.add(boxKey);

      if (isExcludedFromInventoryConfirmation(box)) {
        protectedBoxCount += 1;
        return;
      }

      activeBoxCount += 1;
      summary.activeBoxCount += 1;

      if (scannedBoxKeys.has(boxKey)) {
        return;
      }

      const quantity = getBoxCurrentQuantity(box, row);
      summary.unscannedBoxCount += 1;
      summary.unscannedQuantity += quantity;
    });
  });

  const confirmationGroups = new Map();
  const seenConfirmedBoxKeys = new Set();
  scannedRows.forEach((row) => {
    if (!isInScope(row)) {
      return;
    }

    const box = getScannedBox(row);
    const boxKey = getInventoryAuditBoxKey(row, box);
    if (!boxKey || seenConfirmedBoxKeys.has(boxKey) || isExcludedFromInventoryConfirmation(box)) {
      return;
    }

    const boxNumber = Number(box?.number || box?.sequence);
    const managementId = String(row?.managementId || "").trim();
    if (!managementId || !Number.isFinite(boxNumber) || boxNumber <= 0) {
      invalidBoxCount += 1;
      return;
    }

    seenConfirmedBoxKeys.add(boxKey);
    const productKey = getInventoryAuditProductKey(row);
    const groupKey = `${managementId}|${productKey}`;
    if (!confirmationGroups.has(groupKey)) {
      confirmationGroups.set(groupKey, {
        managementId,
        productId: row.productId || "",
        clientName: row.clientName || "",
        productName: row.productName || "",
        selectedBoxes: [],
        productKey
      });
    }
    confirmationGroups.get(groupKey).selectedBoxes.push(boxNumber);
  });

  const confirmedBoxes = Array.from(confirmationGroups.values()).map((group) => ({
    ...group,
    selectedBoxes: group.selectedBoxes.slice().sort((left, right) => left - right)
  }));

  const summarizedProducts = Array.from(productSummaries.values()).map((summary) => ({
    ...summary,
    scannedBoxCount: summary.scannedBoxKeys.size
  }));
  const affectedProducts = summarizedProducts.filter((summary) => summary.scannedBoxCount > 0);

  return {
    scope: normalizedScope,
    scopeLabel: INVENTORY_AUDIT_SCOPE_DEFINITIONS.find((option) => option.value === normalizedScope)?.label || "재고 실물 확인",
    anchorItem,
    adjustments: [],
    confirmedBoxes,
    invalidBoxCount,
    protectedBoxCount,
    activeBoxCount,
    scannedBoxKeys: Array.from(seenConfirmedBoxKeys),
    productKeys: summarizedProducts.map((summary) => summary.productKey),
    productSummaries: summarizedProducts,
    affectedProductCount: affectedProducts.length,
    confirmedBoxCount: confirmedBoxes.reduce((sum, group) => sum + group.selectedBoxes.length, 0),
    unscannedBoxCount: summarizedProducts.reduce((sum, summary) => sum + summary.unscannedBoxCount, 0),
    unscannedQuantity: summarizedProducts.reduce((sum, summary) => sum + summary.unscannedQuantity, 0)
  };
}

function getInventoryAuditScopeDescription(scope, plan) {
  if (scope === "management") {
    return "현재 선택한 입고 건에서 스캔한 박스만 실물확인 처리합니다.";
  }
  if (scope === "product") {
    return "현재 제품에서 스캔한 박스만 실물확인 처리합니다.";
  }
  if (scope === "scannedProducts") {
    return "이번에 스캔한 박스만 실물확인 처리합니다.";
  }
  return "이번 조사에서 스캔한 모든 박스만 실물확인 처리합니다.";
}

function handleInventoryAuditScopeChange(event) {
  const input = event.target.closest('input[name="mobileInventoryAuditScope"]');
  if (input) {
    state.selectedInventoryAuditScope = normalizeInventoryAuditScope(input.value);
  }
}

function renderInventoryAuditScopeOptions(anchorItem, preparedPlans = null) {
  if (!elements.mobileInventoryAuditScopeControls || !elements.mobileInventoryAuditScopeList) {
    return [];
  }

  const plans = preparedPlans || INVENTORY_AUDIT_SCOPE_DEFINITIONS.map((option) => ({
    ...option,
    plan: buildMissingInventoryAdjustmentPlan({ scope: option.value, selectedItem: anchorItem })
  }));
  const availablePlans = plans.filter(({ plan }) => plan.confirmedBoxCount > 0 && plan.invalidBoxCount === 0);
  const selectedScope = availablePlans.some(({ value }) => value === state.selectedInventoryAuditScope)
    ? state.selectedInventoryAuditScope
    : availablePlans[0]?.value || "management";
  state.selectedInventoryAuditScope = selectedScope;

  elements.mobileInventoryAuditScopeList.innerHTML = plans.map(({ value, label, plan }) => {
    const disabled = plan.confirmedBoxCount <= 0 || plan.invalidBoxCount > 0;
    const metric = disabled
      ? "실물 확인할 일반재고 없음"
      : `${formatNumber(plan.activeBoxCount)}박스 범위 · 스캔 ${formatNumber(plan.confirmedBoxCount)}박스 · 미스캔 ${formatNumber(plan.unscannedBoxCount)}박스 유지`;
    return `
      <label class="mobile-inventory-audit-scope-option ${value === "allInventory" ? "danger" : ""} ${disabled ? "disabled" : ""}">
        <input type="radio" name="mobileInventoryAuditScope" value="${value}" ${value === selectedScope ? "checked" : ""} ${disabled ? "disabled" : ""} />
        <span>
          <strong>${escapeHtml(label)}</strong>
          <small>${escapeHtml(getInventoryAuditScopeDescription(value, plan))}</small>
          <em>${escapeHtml(metric)}</em>
        </span>
      </label>
    `;
  }).join("");
  elements.mobileInventoryAuditScopeControls.hidden = false;
  return availablePlans;
}

function buildImmediateAuditRows() {
  const byLot = new Map();
  const addRow = (row) => {
    if (!row?.managementId) return;
    const key = `${normalizeScanValue(row.managementId)}|${normalizeScanValue(row.productId)}`;
    if (!byLot.has(key)) byLot.set(key, row);
  };
  state.dashboard.forEach(addRow);
  state.scannedMoveRows.forEach(addRow);
  if (state.mobileProductOverview instanceof Map) {
    state.mobileProductOverview.forEach((productRows) => {
      if (Array.isArray(productRows)) productRows.forEach(addRow);
    });
  }
  return Array.from(byLot.values());
}

function openMissingInventoryAdjustmentScopePicker(selectedItem = null, preferredScope = "scannedProducts") {
  if (state.isCompletingShipping) {
    return;
  }

  if (!state.scannedMoveRows.length) {
    showToast("실물로 확인한 박스를 먼저 스캔해주세요.");
    return;
  }

  // Open immediately using already-loaded lots (0ms delay instead of blocking on a full-warehouse RPC).
  let activeRows = buildImmediateAuditRows();
  const anchorItem = getInventoryAuditAnchorItem(selectedItem);
  state.selectedInventoryAuditAnchor = anchorItem;
  state.selectedInventoryAuditScope = normalizeInventoryAuditScope(preferredScope);
  const previewPlans = INVENTORY_AUDIT_SCOPE_DEFINITIONS.map((option) => ({
    ...option,
    plan: buildMissingInventoryAdjustmentPlan({ scope: option.value, selectedItem: anchorItem, rows: activeRows })
  }));
  if (!previewPlans.some(({ plan }) => plan.confirmedBoxCount > 0 && plan.invalidBoxCount === 0)) {
    const protectedBoxCount = Math.max(...previewPlans.map(({ plan }) => plan.protectedBoxCount), 0);
    showToast(protectedBoxCount > 0
      ? "실물 확인할 박스가 없습니다. 출고대기·출고완료·보류·폐기 박스는 제외됩니다."
      : "실물 확인할 박스를 찾지 못했습니다.");
    return;
  }

  openCallbackConfirm({
    eyebrow: "재고 조사",
    icon: "ti-adjustments-horizontal",
    tone: "move",
    title: "재고 실물 확인 범위 선택",
    message: "실물 확인 처리할 스캔 박스의 범위를 선택해주세요. 스캔하지 않은 박스는 변경되지 않습니다.",
    subject: normalizeDisplay(anchorItem?.productName || "스캔 제품"),
    subjectLabel: "기준으로 스캔한 제품",
    meta: [`스캔 ${formatNumber(state.scannedMoveRows.length)}박스`, "다음 화면에서 최종 대상을 다시 확인합니다."],
    acceptLabel: "확인 대상 보기",
    onConfirm: () => openMissingInventoryAdjustmentConfirm({
      scope: state.selectedInventoryAuditScope,
      selectedItem: state.selectedInventoryAuditAnchor,
      rows: activeRows,
      targetStorage: elements.mobileInventoryAuditStorage?.value || ""
    })
  });
  renderInventoryAuditScopeOptions(anchorItem, previewPlans);
  if (elements.mobileInventoryAuditStorage) {
    elements.mobileInventoryAuditStorage.innerHTML = `<option value="">기존 위치 유지</option>${INVENTORY_STORAGE_OPTIONS.map((storage) => `<option value="${escapeHtml(storage)}">${escapeHtml(storage)}</option>`).join("")}`;
  }

  // Silently enrich sibling unscanned counts ONLY for the scanned products in the background (never the whole warehouse).
  if (window.SeungjinDataGateway?.canRead("getMobileInventory")) {
    const scannedProductIds = [...new Set(
      state.scannedMoveRows.map((row) => String(row?.productId || "").trim()).filter(Boolean)
    )].filter((pid) => !(state.mobileProductOverview instanceof Map && state.mobileProductOverview.has(pid)));
    if (scannedProductIds.length > 0 && scannedProductIds.length <= 5) {
      const openedAtRevision = state.shippingMutationRevision;
      Promise.all(scannedProductIds.map((pid) => readInventoryOverview(pid).then((rows) => ({ pid, rows }))))
        .then((results) => {
          let updated = false;
          results.forEach(({ pid, rows }) => {
            if (Array.isArray(rows) && rows.length) {
              state.mobileProductOverview.set(pid, rows);
              updated = true;
            }
          });
          if (!updated || openedAtRevision !== state.shippingMutationRevision) return;
          if (elements.confirmModal?.hidden || elements.mobileInventoryAuditScopeControls?.hidden) return;
          activeRows = buildImmediateAuditRows();
          const refreshedPlans = INVENTORY_AUDIT_SCOPE_DEFINITIONS.map((option) => ({
            ...option,
            plan: buildMissingInventoryAdjustmentPlan({ scope: option.value, selectedItem: anchorItem, rows: activeRows })
          }));
          renderInventoryAuditScopeOptions(anchorItem, refreshedPlans);
        })
        .catch(() => {});
    }
  }
}

function openMissingInventoryAdjustmentConfirm({ scope = "scannedProducts", selectedItem = null, targetStorage = "", rows = state.dashboard } = {}) {
  const plan = buildMissingInventoryAdjustmentPlan({ scope, selectedItem, rows });
  plan.targetStorage = targetStorage;
  if (plan.invalidBoxCount > 0) {
    showToast("박스 번호를 확인할 수 없는 전산 재고가 있어 조정을 중단했습니다.");
    return;
  }

  if (!plan.confirmedBoxCount) {
    showToast(plan.protectedBoxCount > 0
      ? "실물 확인할 박스가 없습니다. 출고대기·출고완료·보류·폐기 박스는 제외됩니다."
      : "실물 확인할 박스를 찾지 못했습니다.");
    return;
  }

  const affectedProducts = plan.productSummaries.filter((summary) => summary.scannedBoxCount > 0);
  const visibleProducts = affectedProducts.slice(0, 4);
  const remainingProductCount = Math.max(0, affectedProducts.length - visibleProducts.length);
  const scopeMessage = `QR로 스캔한 ${formatNumber(plan.confirmedBoxCount)}개 박스만 실물확인 처리합니다. 스캔하지 않은 박스는 변경하지 않습니다.`;
  openCallbackConfirm({
    eyebrow: "재고 조사",
    icon: "ti-clipboard-check",
    tone: "move",
    title: "재고 실물 확인 최종 확인",
    message: scopeMessage,
    subject: `${plan.scopeLabel} · 실물 확인 ${formatNumber(plan.confirmedBoxCount)}박스 · 미스캔 ${formatNumber(plan.unscannedBoxCount)}박스 유지`,
    subjectLabel: "확인 결과",
    meta: [
      `보관 위치: ${targetStorage ? targetStorage : "기존 위치 유지"}`,
      ...visibleProducts.map((summary) => (
        `${summary.productName} · 실물 확인 ${formatNumber(summary.scannedBoxCount)}박스 · 미스캔 ${formatNumber(summary.unscannedBoxCount)}박스 유지`
      )),
      ...(remainingProductCount > 0 ? [`외 ${formatNumber(remainingProductCount)}개 제품 포함`] : []),
      ...(plan.protectedBoxCount > 0
        ? [`출고대기·출고완료·보류·폐기 ${formatNumber(plan.protectedBoxCount)}박스는 대상에서 제외`]
        : [])
    ],
    acceptLabel: "재고 실물 확인",
    onConfirm: () => completeMissingInventoryAdjustment(plan)
  });
}

function patchConfirmedAuditBoxesLocally(plan, checkedAt) {
  if (!checkedAt || !Array.isArray(plan?.confirmedBoxes)) return;
  const targetStorage = String(plan.targetStorage || "").trim();
  const groupBoxes = new Map();
  plan.confirmedBoxes.forEach((group) => {
    const key = `${normalizeScanValue(group.managementId)}|${normalizeScanValue(group.productId)}`;
    const set = groupBoxes.get(key) || new Set();
    (group.selectedBoxes || []).forEach((n) => set.add(String(n)));
    groupBoxes.set(key, set);
  });
  const patchBox = (box, selectedSet) => {
    if (!selectedSet.has(String(box?.number || box?.sequence || "").trim())) return box;
    return {
      ...box,
      lastInventoryCheckedAt: checkedAt,
      inventoryConfirmationSource: "manual",
      ...(targetStorage ? { storage: targetStorage } : {})
    };
  };
  state.dashboard = state.dashboard.map((row) => {
    const key = `${normalizeScanValue(row.managementId)}|${normalizeScanValue(row.productId)}`;
    const selectedSet = groupBoxes.get(key);
    if (!selectedSet) return row;
    const patchList = (list) => Array.isArray(list) ? list.map((b) => patchBox(b, selectedSet)) : list;
    return {
      ...row,
      allShippingBoxes: patchList(row.allShippingBoxes),
      activeShippingBoxes: patchList(row.activeShippingBoxes),
      boxes: patchList(row.boxes),
      lastInventoryCheckedAt: checkedAt
    };
  });
}

async function completeMissingInventoryAdjustment(plan) {
  if (state.isCompletingShipping || !plan?.confirmedBoxes?.length) {
    return;
  }

  state.isCompletingShipping = true;
  const auditButton = elements.scannerInventoryAuditButton;
  const previousAuditLabel = auditButton?.textContent || "";
  if (auditButton) {
    auditButton.textContent = "실물 확인 저장 중...";
  }
  [
    elements.scannerPendingButton,
    elements.scannerDoneButton,
    elements.scannerInjectionButton,
    elements.scannerInventoryAuditButton
  ].forEach((button) => {
    if (button) {
      button.disabled = true;
    }
  });

  let savedSuccessfully = false;
  try {
    const result = await requestApi("adjustMissingInventory", {
      adjustments: [],
      confirmedBoxes: plan.confirmedBoxes,
      confirmationOnly: true,
      targetStorage: plan.targetStorage || "",
      userName: state.user?.name || "Admin"
    });
    const confirmedBoxCount = parseNumber(result?.confirmedBoxRows);
    if (confirmedBoxCount <= 0) {
      throw new Error("서버에서 실물 확인된 박스를 확인하지 못했습니다.");
    }

    patchConfirmedAuditBoxesLocally(plan, result?.inventoryCheckedAt || "");
    const completedScannedBoxKeys = new Set(plan.scannedBoxKeys || []);
    state.scannedMoveRows = state.scannedMoveRows.filter((row) => (
      !completedScannedBoxKeys.has(getInventoryAuditBoxKey(row))
    ));
    saveScannedMoveRows();
    renderInventoryMoveList();
    renderScannerScannedList();
    triggerScanFeedback(SCAN_COMPLETE_VIBRATION);
    showToast(`${formatNumber(confirmedBoxCount)}개 스캔 박스의 실물 확인${plan.targetStorage ? " 및 보관 위치" : ""}을 저장했습니다.`);
    if (!state.scannedMoveRows.length && !elements.scannerScreen?.hidden) {
      closeScanner();
    }
    savedSuccessfully = true;
  } catch (error) {
    showToast(error.message || "재고 실물 확인 중 문제가 발생했습니다.", { type: "error" });
  } finally {
    state.isCompletingShipping = false;
    if (auditButton && previousAuditLabel) {
      auditButton.textContent = previousAuditLabel;
    }
    updateScannerActionLabels();
    if (savedSuccessfully) {
      void loadShippingDashboard({ scoped: true, afterWrite: true, silent: true });
    }
  }
}

function openScannedInventoryMoveConfirmModal(mode = "single") {
  if (state.isCompletingShipping) {
    return;
  }

  const items = getInventoryMoveBatchItems(mode);
  const scannedBoxCount = state.scannedMoveRows.length;
  const isInjectionAction = mode === "injection";
  const isInventoryShippingAction = isInventoryShippingScanAction(mode);
  const isInventoryDiscardAction = isInventoryDiscardScanAction(mode);
  const actionInfo = INVENTORY_MOVE_SCAN_ACTIONS[mode];
  if (!scannedBoxCount) {
    showToast(isInventoryDiscardAction
      ? "폐기할 박스를 먼저 스캔해주세요."
      : isInventoryShippingAction
      ? `${actionInfo.label} 처리할 박스를 먼저 스캔해주세요.`
      : isInjectionAction ? "사출재고로 등록할 박스를 먼저 스캔해주세요." : "이동할 박스를 먼저 스캔해주세요.");
    return;
  }

  const actionLabel = actionInfo?.label || (mode === "all" ? "박스 전량 이동" : "자리이동");
  const requiresTargetStorage = !isInjectionAction && !isInventoryShippingAction && !isInventoryDiscardAction;
  if (requiresTargetStorage && !items.length) {
    showToast("이동할 박스가 없습니다. 이미 목적지에 있거나 이동 가능한 재고가 없는지 확인해주세요.");
    return;
  }
  const missingTarget = requiresTargetStorage && items.find((item) => !isInventoryMoveTargetReady(item));
  if (missingTarget) {
    setScannerSheetExpanded(true);
    showToast(state.inventoryMoveDestinationMode === "bulk" ? "일괄 이동할 장소를 먼저 선택해주세요." : "각 제품의 이동할 장소를 먼저 선택해주세요.");
    return;
  }

  const moveBoxCount = items.reduce((sum, item) => {
    const selectedBoxes = mode === "all" && !item.explicitMoveSelection ? getInventoryMoveAllBoxNumbers(item) : getSelectedBoxNumbers(item);
    return sum + selectedBoxes.length;
  }, 0);
  state.confirmedInventoryMoveItems = items;
  state.selectedConfirmMode = "inventoryMoveBatch";
  state.selectedInventoryMoveMode = mode;
  state.selectedShippingItem = null;

  setConfirmPresentation({
    eyebrow: "재고 수정",
    icon: isInventoryDiscardAction
      ? "ti-trash"
      : isInventoryShippingAction ? "ti-truck-delivery" : isInjectionAction ? "ti-building-warehouse" : "ti-arrows-exchange",
    tone: isInventoryDiscardAction ? "danger" : "move",
    subjectLabel: isInventoryDiscardAction ? "폐기 대상" : isInventoryShippingAction ? "처리 대상" : "이동 대상"
  });

  if (elements.confirmTitle) {
    elements.confirmTitle.textContent = `${actionLabel} 확인`;
  }
  if (elements.confirmMessage) {
    elements.confirmMessage.textContent = isInventoryDiscardAction
      ? "QR로 스캔한 박스를 폐기합니다. 폐기된 박스는 재고 수량에서 제외됩니다."
      : isInventoryShippingAction
      ? `QR로 스캔한 박스를 ${actionLabel} 처리합니다. 처리 후 출고 완료 재고로 분류됩니다.`
      : isInjectionAction
      ? "QR로 스캔한 박스만 사출재고로 등록합니다. 수량과 보관 위치는 유지됩니다."
      : mode === "all"
        ? (state.inventoryMoveDestinationMode === "bulk" ? "같은 입고 건의 이동 가능한 박스를 모두 이동합니다. 이미 목적지에 있는 박스와 출고대기·보류·출고완료·폐기 박스는 제외합니다." : "현재 위치에 있는 같은 제품의 전체 박스를 이동합니다.")
        : "등록한 박스는 실물 확인하고 이동합니다. 같은 입고 건의 미등록 박스는 재고조사 대상으로 표시하고 보관 위치를 미지정으로 변경합니다.";
  }
  const inboundCount = new Set(items.map((item) => item.managementId)).size;
  elements.confirmProductName.textContent = `${formatNumber(moveBoxCount)}개 박스 · ${formatNumber(inboundCount)}개 입고 건`;
  elements.acceptConfirmButton.textContent = actionLabel;
  renderInventoryMoveConfirmRoutes(items, mode);
  pauseScannerDetection();
  showConfirmDialog();
}

function renderInventoryMoveConfirmRoutes(items, mode) {
  if (!elements.confirmMetaList) {
    return;
  }

  elements.confirmMetaList.hidden = false;
  elements.confirmMetaList.classList.add("inventory-move-confirm-routes");
  const isInjectionAction = mode === "injection";
  const isInventoryShippingAction = isInventoryShippingScanAction(mode);
  const isInventoryDiscardAction = isInventoryDiscardScanAction(mode);
  elements.confirmMetaList.innerHTML = items.map((item) => {
    const currentStorage = getInventoryMoveCurrentStorage(item);
    const targetStorage = isInventoryDiscardAction
      ? INVENTORY_MOVE_SCAN_ACTIONS.discard.target
      : isInventoryShippingAction
      ? INVENTORY_MOVE_SCAN_ACTIONS[mode].target
      : isInjectionAction ? "사출재고" : normalizeDisplay(item.targetStorage);
    const selectedBoxes = mode === "all" && !item.explicitMoveSelection ? getInventoryMoveAllBoxNumbers(item) : getSelectedBoxNumbers(item);
    return `
      <span>
        <b>${escapeHtml(normalizeDisplay(item.productName))}</b>
        <em>${escapeHtml(currentStorage)} <i aria-hidden="true">→</i> ${escapeHtml(targetStorage)}</em>
        <small>${escapeHtml(normalizeDisplay(item.managementId))} · ${formatNumber(selectedBoxes.length)}박스</small>
      </span>
    `;
  }).join("");
}

async function handleCompleteScannedInventoryMove(mode = "single") {
  if (state.isCompletingShipping) {
    return;
  }

  const items = state.confirmedInventoryMoveItems || getInventoryMoveBatchItems(mode);
  state.confirmedInventoryMoveItems = null;
  const scannedBoxCount = state.scannedMoveRows.length;
  const isInjectionAction = mode === "injection";
  if (!scannedBoxCount || (!isInjectionAction && items.some((item) => !isInventoryMoveTargetReady(item)))) {
    showToast(isInjectionAction ? "사출재고로 등록할 박스를 다시 확인해주세요." : "이동할 박스와 장소를 다시 확인해주세요.");
    return;
  }

  const actionLabel = isInjectionAction ? "사출재고 등록" : mode === "all" ? "박스 전량 이동" : "자리이동";

  state.isCompletingShipping = true;
  if (elements.scannerPendingButton) {
    elements.scannerPendingButton.disabled = true;
  }
  if (elements.scannerDoneButton) {
    elements.scannerDoneButton.disabled = true;
  }
  if (elements.scannerInjectionButton) {
    elements.scannerInjectionButton.disabled = true;
  }
  if (elements.scannerInventoryAuditButton) {
    elements.scannerInventoryAuditButton.disabled = true;
  }
  const activeButton = isInjectionAction
    ? elements.scannerInjectionButton
    : mode === "single"
      ? elements.scannerPendingButton
      : elements.scannerDoneButton;
  if (activeButton) {
    activeButton.textContent = isInjectionAction ? "등록 중" : "이동 중";
  }

  try {
    const { completedCount, failedItems } = await completeInventoryMoveItems(items, mode);
    if (completedCount > 0) {
      triggerScanFeedback(SCAN_COMPLETE_VIBRATION);
      state.scannedMoveRows = failedItems.flatMap((item) => item.scannedItems || [item]);
      saveScannedMoveRows();
      renderInventoryMoveList();
      renderScannerScannedList();
      showToast(failedItems.length
        ? `${completedCount}개 박스 ${actionLabel} 완료, ${failedItems.length}건 실패`
        : `${completedCount}개 박스 ${actionLabel} 완료`);
      if (!failedItems.length) {
        closeScanner();
      }
      void loadShippingDashboard({ scoped: true, afterWrite: true, silent: true });
    } else {
      showToast(isInjectionAction ? "사출재고로 등록된 박스가 없습니다." : "이동 처리할 박스가 없습니다.");
    }
  } finally {
    state.isCompletingShipping = false;
    if (elements.scannerPendingButton) {
      elements.scannerPendingButton.disabled = false;
    }
    if (elements.scannerDoneButton) {
      elements.scannerDoneButton.disabled = false;
    }
    if (elements.scannerInjectionButton) {
      elements.scannerInjectionButton.disabled = false;
    }
    if (elements.scannerInventoryAuditButton) {
      elements.scannerInventoryAuditButton.disabled = false;
    }
    updateScannerActionLabels();
  }
}

async function completeInventoryMoveItems(items, mode = "single") {
  let completedCount = 0;
  const failedItems = [];

  for (const item of items) {
    try {
      const selectedBoxes = mode === "all" && !item.explicitMoveSelection ? getInventoryMoveAllBoxNumbers(item) : getSelectedBoxNumbers(item);
      if (!selectedBoxes.length) {
        failedItems.push(item);
        continue;
      }
      const result = await completeInventoryMoveItem(item, selectedBoxes, mode);
      if (mode === "injection") {
        applyInventoryStockResultLocally(item, selectedBoxes, "사출재고");
      } else {
        applyInventoryMoveResultLocally(
          item,
          selectedBoxes,
          normalizeDisplay(item.targetStorage),
          item.explicitMoveSelection ? "single" : mode,
          result
        );
      }
      const updatedCount = parseNumber(result?.updatedBoxRows);
      completedCount += updatedCount > 0 ? updatedCount : selectedBoxes.length;
    } catch (error) {
      failedItems.push(item);
    }
  }

  return { completedCount, failedItems };
}

function getInventoryMoveSurveyPayload(item, selectedBoxes, mode) {
  if (mode !== "single") return {};
  if (!state.inventoryMoveSurveyId) {
    state.inventoryMoveSurveyId = state.scannedMoveRows.find((row) => row.inventorySurveyId)?.inventorySurveyId
      || globalThis.crypto.randomUUID();
  }
  state.scannedMoveRows.forEach((row) => { row.inventorySurveyId = state.inventoryMoveSurveyId; });
  saveScannedMoveRows();
  return {
    inventorySurveyId: state.inventoryMoveSurveyId,
    surveyRegisteredBoxes: [...new Set([
      ...selectedBoxes,
      ...state.scannedMoveRows.filter((row) => row.managementId === item.managementId).flatMap(getSelectedBoxNumbers)
    ])]
  };
}

async function completeInventoryMoveItem(item, selectedBoxes, mode = "single") {
  const currentStorage = getInventoryMoveCurrentStorage(item);
  const targetStorage = item.targetStorageConfirmed === true ? normalizeDisplay(item.targetStorage) : "-";
  const isInjectionAction = mode === "injection";

  if (!isInjectionAction && !isInventoryMoveTargetReady(item)) {
    throw new Error("이동할 장소를 먼저 선택해주세요.");
  }

  return requestApi("updateInventoryBoxMove", {
    inventoryAction: isInjectionAction ? "setInjectionStock" : "move",
    managementId: item.managementId,
    productId: item.productId,
    clientName: item.clientName,
    productName: item.productName,
    batch: item.batch,
    finalProcess: item.finalProcess,
    storage: currentStorage,
    currentStorage,
    targetStorage,
    status: isInjectionAction ? "사출재고" : "보관",
    userName: state.user?.name || "Admin",
    selectedBoxes,
    moveAllBoxes: mode === "all" && !item.explicitMoveSelection,
    ...getInventoryMoveSurveyPayload(item, selectedBoxes, mode)
  });
}

function isInventoryShippingScanAction(action) {
  return action === "takeout" || action === "transfer";
}

function isInventoryDiscardScanAction(action) {
  return action === "discard";
}

function getInventoryMoveScanAction() {
  return INVENTORY_MOVE_SCAN_ACTIONS[state.selectedInventoryMoveAction]
    ? state.selectedInventoryMoveAction
    : "";
}

async function handleCompleteScannedInventoryShipping(mode) {
  if (state.isCompletingShipping || !isInventoryShippingScanAction(mode)) {
    return;
  }

  const items = groupScannedInventoryMoveRows(state.scannedMoveRows);
  const actionLabel = INVENTORY_MOVE_SCAN_ACTIONS[mode].label;
  if (!state.scannedMoveRows.length) {
    showToast(`${actionLabel} 처리할 박스를 다시 확인해주세요.`);
    return;
  }

  state.isCompletingShipping = true;
  updateScannerActionLabels();
  try {
    const { completedCount, failedItems, errors } = await completeInventoryShippingItems(items, mode);
    if (completedCount > 0) {
      triggerScanFeedback(SCAN_COMPLETE_VIBRATION);
      const failedKeys = new Set(failedItems.map((item) => getInventoryMoveProductGroupKey(item)));
      state.scannedMoveRows = state.scannedMoveRows.filter((row) => failedKeys.has(getInventoryMoveProductGroupKey(row)));
      saveScannedMoveRows();
      renderInventoryMoveList();
      renderScannerScannedList();
      showToast(failedItems.length
        ? `${completedCount}개 박스 ${actionLabel} 완료 · ${errors[0] || `${failedItems.length}건 실패`}`
        : `${completedCount}개 박스 ${actionLabel} 완료`);
      if (!failedItems.length) {
        closeScanner();
      }
      void loadShippingDashboard({ scoped: true, afterWrite: true, silent: true });
    } else {
      showToast(errors[0] || `${actionLabel} 처리된 박스가 없습니다.`);
    }
  } catch (error) {
    showToast(error.message || `${actionLabel} 처리 중 문제가 발생했습니다.`, { type: "error" });
  } finally {
    state.isCompletingShipping = false;
    updateScannerActionLabels();
  }
}

async function completeInventoryShippingItems(items, mode) {
  let completedCount = 0;
  const failedItems = [];
  const errors = [];

  for (const item of items) {
    const selectedBoxes = getSelectedBoxNumbers(item);
    if (!selectedBoxes.length) {
      failedItems.push(item);
      continue;
    }

    try {
      const result = await completeInventoryShippingItem(item, selectedBoxes, mode);
      applyInventoryShippingResultLocally(item, selectedBoxes, INVENTORY_MOVE_SCAN_ACTIONS[mode].label);
      const updatedCount = parseNumber(result?.updatedBoxRows);
      completedCount += updatedCount > 0 ? updatedCount : selectedBoxes.length;
    } catch (error) {
      failedItems.push(item);
      errors.push(error?.message || `${INVENTORY_MOVE_SCAN_ACTIONS[mode].label} 처리 중 문제가 발생했습니다.`);
    }
  }

  return { completedCount, failedItems, errors };
}

function completeInventoryShippingItem(item, selectedBoxes, mode) {
  const now = new Date();
  const shippingType = INVENTORY_MOVE_SCAN_ACTIONS[mode].label;
  return requestApi("updateShippingStatus", {
    managementId: item.managementId,
    productId: item.productId,
    clientName: item.clientName,
    productName: item.productName,
    batch: item.batch,
    finalProcess: item.finalProcess,
    storageLocation: getInventoryMoveCurrentStorage(item),
    storage: getInventoryMoveCurrentStorage(item),
    status: "출고완료",
    shippingType,
    "출고유형": shippingType,
    "출고 유형": shippingType,
    shippingDate: toDateKey(now),
    shippingTime: toTimeKey(now),
    shipper: state.user?.name || "Admin",
    selectedBoxes,
    selectedBoxIds: getSelectedBoxIds(item, selectedBoxes),
    boxQuantities: getSelectedBoxQuantities(item, selectedBoxes),
    allowInventoryAdjustment: true
  });
}

function applyInventoryShippingResultLocally(item, selectedBoxes, shippingType) {
  const managementId = normalizeScanValue(item?.managementId);
  const productId = normalizeScanValue(item?.productId);
  const selectedBoxNumbers = new Set(selectedBoxes.map((value) => String(value || "").trim()).filter(Boolean));

  state.dashboard.forEach((row) => {
    if (normalizeScanValue(row?.managementId) !== managementId) {
      return;
    }
    if (productId && normalizeScanValue(row?.productId) !== productId) {
      return;
    }
    getKnownBoxes(row).forEach((box) => {
      const boxNumber = String(box?.number || box?.sequence || "").trim();
      if (selectedBoxNumbers.has(boxNumber)) {
        box.status = "출고완료";
        box.rawStatus = "출고완료";
        box.shippingType = shippingType;
      }
    });
  });
}

function openScannedInboundCancellation() {
  if (state.isCompletingShipping) return;
  const [item] = state.scannedMoveRows;
  const box = getScannedBox(item);
  const managementId = String(item?.managementId || "").trim();
  const productId = String(item?.productId || "").trim();
  const boxId = String(box?.boxId || "").trim();
  const expectedQuantity = parseNumber(box?.quantity ?? box?.currentQuantity);
  if (!item?.scannedQrValue || !managementId || !productId || !boxId || !expectedQuantity) {
    showToast("입고 취소할 박스 QR을 다시 스캔해주세요.");
    return;
  }
  if (normalizeText(box.rawStatus || box.status) !== "보관") {
    showToast("보관 상태의 박스만 입고 취소할 수 있습니다.");
    return;
  }

  pauseScannerDetection();
  openCallbackConfirm({
    eyebrow: "재고 수정",
    icon: "ti-arrow-back-up",
    tone: "danger",
    title: "박스 입고 취소",
    message: "마지막으로 스캔한 박스 한 개의 입고를 취소합니다. 이 박스의 수량이 입고 및 현재 재고에서 차감됩니다.",
    subject: item.productName,
    subjectLabel: "취소 대상",
    meta: [managementId, getScannedBoxLabel(item), `${formatNumber(expectedQuantity)} ea`],
    acceptLabel: "입고 취소",
    onConfirm: () => completeScannedInboundCancellation({ managementId, productId, boxId, expectedQuantity })
  });
}

async function completeScannedInboundCancellation(payload) {
  if (state.isCompletingShipping) return;
  state.isCompletingShipping = true;
  updateScannerActionLabels();
  try {
    const result = await requestApi("cancelInboundBox", payload);
    state.scannedMoveRows = state.scannedMoveRows.filter(row =>
      row.managementId !== payload.managementId || row.productId !== payload.productId || getScannedBox(row)?.boxId !== payload.boxId
    );
    // Mark the exact local box so a scan during refresh cannot reopen it.
    state.dashboard.filter(row => row.managementId === payload.managementId && row.productId === payload.productId)
      .flatMap(getKnownBoxes).filter(box => box.boxId === payload.boxId).forEach(box => {
        Object.assign(box, { quantity: 0, currentQuantity: 0, status: "입고취소", rawStatus: "입고취소" });
      });
    saveScannedMoveRows();
    renderInventoryMoveList();
    renderScannerScannedList();
    triggerScanFeedback(SCAN_COMPLETE_VIBRATION);
    showToast(result.alreadyCancelled ? "이미 입고 취소된 박스입니다." : `${result.boxNumber}번 박스 입고를 취소했습니다.`);
    void loadShippingDashboard({ scoped: true, afterWrite: true, silent: true });
  } catch (error) {
    showToast(error.message || "박스 입고 취소에 실패했습니다.", { type: "error" });
  } finally {
    state.isCompletingShipping = false;
    updateScannerActionLabels();
  }
}

async function handleCompleteScannedInventoryDiscard(discardMemo) {
  if (state.isCompletingShipping) {
    return;
  }

  const items = groupScannedInventoryMoveRows(state.scannedMoveRows);
  if (!state.scannedMoveRows.length) {
    showToast("폐기할 박스를 다시 확인해주세요.");
    return;
  }

  state.isCompletingShipping = true;
  updateScannerActionLabels();
  try {
    const { completedCount, failedItems, errors } = await completeInventoryDiscardItems(items, discardMemo);
    if (completedCount > 0) {
      triggerScanFeedback(SCAN_COMPLETE_VIBRATION);
      const failedKeys = new Set(failedItems.map((item) => getInventoryMoveProductGroupKey(item)));
      state.scannedMoveRows = state.scannedMoveRows.filter((row) => failedKeys.has(getInventoryMoveProductGroupKey(row)));
      saveScannedMoveRows();
      renderInventoryMoveList();
      renderScannerScannedList();
      showToast(failedItems.length
        ? `${completedCount}개 박스 폐기 완료 · ${errors[0] || `${failedItems.length}건 실패`}`
        : `${completedCount}개 박스 폐기 완료`);
      if (!failedItems.length) {
        closeScanner();
      }
      void loadShippingDashboard({ scoped: true, afterWrite: true, silent: true });
    } else {
      showToast(errors[0] || "폐기 처리된 박스가 없습니다.");
    }
  } catch (error) {
    showToast(error.message || "박스 폐기 중 문제가 발생했습니다.", { type: "error" });
  } finally {
    state.isCompletingShipping = false;
    updateScannerActionLabels();
  }
}

async function completeInventoryDiscardItems(items, discardMemo = "모바일 QR 재고 수정에서 박스 폐기") {
  let completedCount = 0;
  const failedItems = [];
  const errors = [];

  for (const item of items) {
    const selectedBoxes = getSelectedBoxNumbers(item);
    if (!selectedBoxes.length) {
      failedItems.push(item);
      continue;
    }

    try {
      const boxQuantities = getSelectedBoxQuantities(item, selectedBoxes);
      const discardQuantity = Object.values(boxQuantities).reduce((sum, quantity) => sum + parseNumber(quantity), 0);
      const result = await requestApi("saveShippingInspection", {
        managementId: item.managementId,
        productId: item.productId,
        clientName: item.clientName,
        productName: item.productName,
        batch: item.batch,
        finalProcess: item.finalProcess,
        storage: getInventoryMoveCurrentStorage(item),
        inspectionDate: toDateKey(new Date()),
        inspectionTime: toTimeKey(new Date()),
        inspector: state.user?.name || "Admin",
        inspectionQuantity: discardQuantity,
        defectQuantity: discardQuantity,
        defectReasons: ["박스 폐기"],
        discardRequested: true,
        memo: discardMemo,
        selectedBoxes,
        selectedBoxIds: getSelectedBoxIds(item, selectedBoxes),
        boxQuantities
      });
      applyInventoryDiscardResultLocally(item, selectedBoxes);
      const updatedCount = parseNumber(result?.updatedBoxRows);
      completedCount += updatedCount > 0 ? updatedCount : selectedBoxes.length;
    } catch (error) {
      failedItems.push(item);
      errors.push(error?.message || "박스 폐기 중 문제가 발생했습니다.");
    }
  }

  return { completedCount, failedItems, errors };
}

function applyInventoryDiscardResultLocally(item, selectedBoxes) {
  const managementId = normalizeScanValue(item?.managementId);
  const productId = normalizeScanValue(item?.productId);
  const selectedBoxNumbers = new Set(selectedBoxes.map((value) => String(value || "").trim()).filter(Boolean));

  state.dashboard.forEach((row) => {
    if (normalizeScanValue(row?.managementId) !== managementId) {
      return;
    }
    if (productId && normalizeScanValue(row?.productId) !== productId) {
      return;
    }
    getKnownBoxes(row).forEach((box) => {
      const boxNumber = String(box?.number || box?.sequence || "").trim();
      if (selectedBoxNumbers.has(boxNumber)) {
        box.beforeDiscardQuantity = getBoxCurrentQuantity(box, row);
        box.quantity = 0;
        box.currentQuantity = 0;
        box.status = "폐기";
        box.rawStatus = "폐기";
      }
    });
  });
}

function applyInventoryMoveResultLocally(item, selectedBoxes, targetStorage, mode, result = {}) {
  const managementId = normalizeScanValue(item?.managementId);
  const productId = normalizeScanValue(item?.productId);
  const selectedBoxNumbers = new Set(
    selectedBoxes.map((value) => String(value || "").trim()).filter(Boolean)
  );
  const hasRemainingCount = result?.remainingSourceActiveRows !== undefined && result?.remainingSourceActiveRows !== null;
  const movedAllSourceBoxes = mode === "all"
    || (hasRemainingCount && parseNumber(result.remainingSourceActiveRows) === 0);

  state.dashboard.forEach((row) => {
    if (normalizeScanValue(row?.managementId) !== managementId) {
      return;
    }
    if (productId && normalizeScanValue(row?.productId) !== productId) {
      return;
    }

    getKnownBoxes(row).forEach((box) => {
      const boxNumber = String(box?.number || box?.sequence || "").trim();
      if (selectedBoxNumbers.has(boxNumber)) {
        box.storage = targetStorage;
        box.storageLocation = targetStorage;
        if (result.inventorySurveyId) {
          box.lastInventoryCheckedAt = result.inventoryCheckedAt;
          box.inventoryConfirmationSource = "manual";
          box.inventorySurveyId = result.inventorySurveyId;
        }
      }
      const reset = (result.surveyUnconfirmedBoxes || []).find((entry) => String(entry.number) === boxNumber);
      if (reset) {
        box.storage = "미지정";
        box.storageLocation = "미지정";
        box.inventoryConfirmationSource = "survey-unconfirmed";
        box.inventoryUnconfirmedAt = result.inventoryCheckedAt;
        box.inventoryLastKnownStorage = reset.inventoryLastKnownStorage;
      }
    });

    if (movedAllSourceBoxes) {
      row.storage = targetStorage;
      row.storageLocation = targetStorage;
    }
  });
}

function applyInventoryStockResultLocally(item, selectedBoxes, status) {
  const managementId = normalizeScanValue(item?.managementId);
  const productId = normalizeScanValue(item?.productId);
  const selectedBoxNumbers = new Set(
    selectedBoxes.map((value) => String(value || "").trim()).filter(Boolean)
  );

  state.dashboard.forEach((row) => {
    if (normalizeScanValue(row?.managementId) !== managementId) {
      return;
    }
    if (productId && normalizeScanValue(row?.productId) !== productId) {
      return;
    }

    getKnownBoxes(row).forEach((box) => {
      const boxNumber = String(box?.number || box?.sequence || "").trim();
      if (selectedBoxNumbers.has(boxNumber)) {
        box.status = status;
        box.rawStatus = status;
      }
    });
  });
}

function openInventoryMoveScanner() {
  state.activeWorkflow = "inventoryMove";
  state.selectedInventoryMoveAction = "";
  openScanner();
}

function handleInventoryMoveActionChange(event) {
  if (isHardwareScannerBusy()) {
    updateScannerActionLabels();
    return;
  }
  const action = event.target?.value;
  if (state.activeWorkflow !== "inventoryMove" || !INVENTORY_MOVE_SCAN_ACTIONS[action]) {
    return;
  }

  state.selectedInventoryMoveAction = action;
  if (typeof saveCurrentRoute === "function") {
    saveCurrentRoute(getCurrentMobileRouteName());
  }
  renderScannerScannedList();
  updateScannerActionLabels();
  const actionLabel = INVENTORY_MOVE_SCAN_ACTIONS[action].label;
  setScannerHelp(`${actionLabel} 처리할 박스 QR을 스캔해주세요.`);
}

async function openScanner() {
  flushScannerViewUpdates();
  if (elements.inventoryMoveScreen?.classList.contains("active")) {
    state.activeWorkflow = "inventoryMove";
  } else {
    state.activeWorkflow = "shipping";
    state.scannerSessionShippingKeys = [];
  }

  elements.scannerScreen.hidden = false;
  if (typeof saveCurrentRoute === "function") {
    saveCurrentRoute(getCurrentMobileRouteName());
  }
  if (typeof pushMobileHistoryStep === "function") {
    pushMobileHistoryStep("overlay", "scanner");
  }
  state.scannerLastValue = "";
  primeScanFeedback();
  setScannerSheetExpanded(false);
  updateScannerActionLabels();
  renderScannerScannedList();
  await setScannerInputMode(readSavedScannerMode(), { save: false });
}

function readSavedScannerMode() {
  try {
    return localStorage.getItem(SCANNER_MODE_KEY) === "hardware" ? "hardware" : "camera";
  } catch (error) {
    return "camera";
  }
}

async function toggleScannerInputMode() {
  const nextMode = state.scannerInputMode === "camera" ? "hardware" : "camera";
  await setScannerInputMode(nextMode);
}

async function setScannerInputMode(mode, options = {}) {
  const nextMode = mode === "hardware" ? "hardware" : "camera";
  if (state.scannerInputMode === "hardware" && nextMode !== "hardware") {
    const session = state.hardwareScannerSession;
    await finishHardwareScannerInput();
    if (session !== state.hardwareScannerSession) return;
  }
  state.scannerInputMode = nextMode;
  resetHardwareScannerBuffer();
  elements.scannerScreen?.classList.toggle("scanner-mode-hardware", nextMode === "hardware");
  elements.hardwareScannerPanel?.setAttribute("aria-hidden", String(nextMode !== "hardware"));
  if (elements.scannerTitle) {
    elements.scannerTitle.textContent = nextMode === "hardware" ? "외부 스캐너" : "QR 스캔";
  }
  if (elements.scannerTip) {
    elements.scannerTip.textContent = nextMode === "hardware"
      ? "스캐너로 제품 QR을 읽어주세요."
      : "QR 전체를 네모 칸 안에 맞춰주세요.";
  }

  if (elements.scannerModeToggleButton) {
    const isHardwareMode = nextMode === "hardware";
    elements.scannerModeToggleButton.classList.toggle("active", isHardwareMode);
    elements.scannerModeToggleButton.setAttribute("aria-pressed", String(isHardwareMode));
    elements.scannerModeToggleButton.setAttribute("aria-label", isHardwareMode
      ? "현재 외부 스캐너 모드. 카메라 모드로 전환"
      : "현재 카메라 모드. 외부 스캐너 모드로 전환");
    elements.scannerModeToggleButton.querySelectorAll("[data-scanner-mode]").forEach((option) => {
      option.classList.toggle("active", option.dataset.scannerMode === nextMode);
    });
  }

  renderScannerScannedList();

  if (options.save !== false) {
    try {
      localStorage.setItem(SCANNER_MODE_KEY, nextMode);
    } catch (error) {
      // Private browsing or device policy can block persistent storage.
    }
  }

  const inventoryActionLabel = INVENTORY_MOVE_SCAN_ACTIONS[getInventoryMoveScanAction()]?.label || "";
  if (nextMode === "hardware") {
    stopScannerCamera();
    setHardwareScannerStatus("스캐너 입력을 기다리고 있습니다.");
    setScannerHelp(state.activeWorkflow === "inventoryMove"
      ? (inventoryActionLabel
        ? `외부 스캐너로 ${inventoryActionLabel} 처리할 박스 QR을 읽어주세요.`
        : "처리 유형을 선택한 뒤 외부 스캐너로 박스 QR을 읽어주세요.")
      : "외부 스캐너로 제품 박스 QR을 읽으면 자동으로 등록됩니다.");
    return;
  }

  setScannerHelp(state.activeWorkflow === "inventoryMove"
    ? (inventoryActionLabel
      ? `${inventoryActionLabel} 처리할 박스 QR을 카메라에 비춰주세요.`
      : "처리 유형을 선택한 뒤 박스 QR을 카메라에 비춰주세요.")
    : "QR이 흐리면 화면 가운데를 눌러 초점을 맞춰주세요.");
  await startScannerCamera();
}

function ensureQrDecoderLoaded() {
  if (typeof window.jsQR === "function") return Promise.resolve();
  if (qrDecoderLoadPromise) return qrDecoderLoadPromise;

  qrDecoderLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const timeout = window.setTimeout(() => finish(new Error("QR 인식 코드를 불러오지 못했습니다.")), 10000);
    function finish(error) {
      window.clearTimeout(timeout);
      script.onload = null;
      script.onerror = null;
      if (error) {
        script.remove();
        qrDecoderLoadPromise = null;
        reject(error);
      } else {
        resolve();
      }
    }
    script.src = "../vendor/jsQR.min.js";
    script.async = true;
    script.onload = () => finish(typeof window.jsQR === "function" ? null : new Error("QR 인식 코드를 확인하지 못했습니다."));
    script.onerror = () => finish(new Error("QR 인식 코드를 불러오지 못했습니다."));
    document.head.append(script);
  });
  return qrDecoderLoadPromise;
}

async function startScannerCamera(options = {}) {
  if (!navigator.mediaDevices?.getUserMedia) {
    showToast("카메라를 사용할 수 없어 외부 스캐너 모드로 전환합니다.");
    await setScannerInputMode("hardware");
    return;
  }

  if (state.scannerCameraRequestPending) {
    return;
  }

  const cameraGeneration = state.scannerCameraGeneration;
  state.scannerCameraRequestPending = true;
  syncScannerTorchControl();
  try {
    await ensureQrDecoderLoaded();
    if (document.hidden || state.scannerInputMode !== "camera" || elements.scannerScreen?.hidden) return;
    const stream = await getScannerStream();
    if (document.hidden || state.scannerInputMode !== "camera" || elements.scannerScreen?.hidden) {
      stopScannerCamera();
      return;
    }
    if (elements.scannerVideo.srcObject !== stream) {
      elements.scannerVideo.srcObject = stream;
    }
    await elements.scannerVideo.play();
    if (document.hidden || state.scannerInputMode !== "camera" || elements.scannerScreen?.hidden) { stopScannerCamera(); return; }
    startBarcodeDetection();
    // Some camera drivers leave autofocus requests pending while video is already usable.
    void tuneScannerCamera(stream).catch(() => {});
    scheduleScannerCameraTuning(stream);
  } catch (error) {
    if (cameraGeneration !== state.scannerCameraGeneration || document.hidden || elements.scannerScreen?.hidden || state.scannerInputMode !== "camera") return;
    stopScannerCamera();
    if (options?.resumeRetry && !["NotAllowedError", "SecurityError"].includes(error?.name)) {
      window.setTimeout(() => {
        if (!document.hidden && !elements.scannerScreen?.hidden && state.scannerInputMode === "camera" && !getReusableScannerStream()) {
          void startScannerCamera();
        }
      }, 350);
      return;
    }
    showToast("카메라를 열지 못해 외부 스캐너 모드로 전환합니다.");
    await setScannerInputMode("hardware");
  } finally {
    state.scannerCameraRequestPending = false;
    syncScannerTorchControl();
    renderScannerCameraSwitch();
    if (cameraGeneration !== state.scannerCameraGeneration && !document.hidden && !elements.scannerScreen?.hidden && state.scannerInputMode === "camera" && !getReusableScannerStream()) {
      await startScannerCamera();
    }
  }
}

function syncScannerTorchControl() {
  const [track] = state.scannerInputMode === "camera" && !elements.scannerScreen?.hidden && !document.hidden
    ? getReusableScannerStream()?.getVideoTracks() || []
    : [];
  if (track !== state.scannerTorchTrack) {
    state.scannerTorchTrack = track || null;
    state.scannerTorchEnabled = false;
    state.scannerTorchPending = false;
  }

  // Android browsers do not consistently expose getCapabilities().torch even
  // when the rear camera accepts a torch constraint. A live track with
  // applyConstraints is therefore allowed one real capability probe on tap.
  state.scannerTorchSupported = Boolean(track?.applyConstraints) && track.readyState === "live";
  renderScannerTorchButton();
  return track || null;
}

function renderScannerTorchButton() {
  const button = elements.toggleFlashButton;
  if (!button) return;
  const ready = Boolean(state.scannerTorchTrack) && !state.scannerCameraRequestPending;
  const label = !ready ? "카메라 준비 중" : !state.scannerTorchSupported
    ? "현재 카메라에서는 플래시를 사용할 수 없습니다."
    : state.scannerTorchPending ? "플래시 변경 중" : state.scannerTorchEnabled ? "플래시 끄기" : "플래시 켜기";
  button.disabled = !ready || state.scannerTorchPending;
  button.setAttribute("aria-disabled", String(button.disabled || !state.scannerTorchSupported));
  button.setAttribute("aria-pressed", String(state.scannerTorchEnabled));
  button.setAttribute("aria-busy", String(state.scannerTorchPending));
  button.setAttribute("aria-label", label);
  button.title = label;
  button.classList.toggle("is-on", state.scannerTorchEnabled);
  button.classList.toggle("is-unavailable", !state.scannerTorchSupported);
  const text = button.querySelector("span");
  if (text) text.textContent = state.scannerTorchPending ? "..." : state.scannerTorchEnabled ? "ON" : "OFF";
}

async function toggleScannerTorch() {
  const track = syncScannerTorchControl();
  if (!track || state.scannerCameraRequestPending || state.scannerTorchPending) return;
  if (!state.scannerTorchSupported) {
    showToast("현재 카메라 또는 브라우저에서는 플래시를 사용할 수 없습니다.");
    return;
  }

  const enabled = !state.scannerTorchEnabled;
  state.scannerTorchPending = true;
  renderScannerTorchButton();
  try {
    const applied = await applyScannerTrackControls(track, { torch: enabled });
    if (applied && state.scannerTorchTrack === track && track.readyState === "live") {
      state.scannerTorchEnabled = enabled;
    }
  } catch (error) {
    if (state.scannerTorchTrack === track) {
      showToast("이 카메라에서는 플래시를 켤 수 없습니다. 기본 카메라로 다시 열어주세요.");
    }
  } finally {
    if (state.scannerTorchTrack === track) {
      state.scannerTorchPending = false;
      renderScannerTorchButton();
    }
  }
}

function updateScannerActionLabels() {
  renderInventoryMoveControls();
  if (!elements.scannerPendingButton
    || !elements.scannerDoneButton
    || !elements.scannerInjectionButton
    || !elements.scannerInventoryAuditButton) {
    return;
  }

  const scanPending = isHardwareScannerBusy();
  const scannerBottom = elements.scannerDoneButton.closest(".scanner-bottom");
  if (state.activeWorkflow === "inventoryMove") {
    const hasScannedMoveRows = state.scannedMoveRows.length > 0;
    const action = getInventoryMoveScanAction();
    const actionInfo = INVENTORY_MOVE_SCAN_ACTIONS[action] || null;
    const isMoveAction = action === "move";
    if (elements.inventoryMoveActionPicker) {
      elements.inventoryMoveActionPicker.hidden = false;
      elements.inventoryMoveActionPicker.querySelectorAll("input[name='inventoryMoveScanAction']").forEach((input) => {
        input.checked = Boolean(action) && input.value === action;
        input.disabled = scanPending || state.isCompletingShipping;
      });
    }
    elements.scannerPendingButton.hidden = !isMoveAction;
    elements.scannerDoneButton.hidden = false;
    elements.scannerInjectionButton.hidden = true;
    elements.scannerInventoryAuditButton.hidden = true;
    scannerBottom?.classList.toggle("single-action", !isMoveAction);
    scannerBottom?.classList.remove("three-actions");
    scannerBottom?.classList.remove("four-actions");
    elements.scannerPendingButton.innerHTML = `
      <svg viewBox="0 0 24 24"><path d="M8 7h12"></path><path d="M8 12h12"></path><path d="M8 17h12"></path><path d="M4 7h.01"></path><path d="M4 12h.01"></path><path d="M4 17h.01"></path></svg>
      선택 박스 이동
    `;
    elements.scannerDoneButton.innerHTML = isMoveAction ? `
      <svg viewBox="0 0 24 24"><path d="M4 12h14"></path><path d="m13 5 7 7-7 7"></path></svg>
      ${state.inventoryMoveDestinationMode === "bulk" ? "같은 입고 건 전량" : "박스 전량 이동"}
    ` : actionInfo ? `
      <svg viewBox="0 0 24 24"><path d="m20 6-11 11-5-5"></path></svg>
      ${actionInfo.label}
    ` : `
      <svg viewBox="0 0 24 24"><path d="m20 6-11 11-5-5"></path></svg>
      처리 유형 선택
    `;
    elements.scannerPendingButton.disabled = scanPending || state.isCompletingShipping || !hasScannedMoveRows;
    elements.scannerDoneButton.disabled = scanPending || state.isCompletingShipping || !hasScannedMoveRows || !actionInfo;
    return;
  }

  if (elements.inventoryMoveActionPicker) {
    elements.inventoryMoveActionPicker.hidden = true;
  }
  elements.scannerPendingButton.hidden = false;
  elements.scannerDoneButton.hidden = false;
  elements.scannerInjectionButton.hidden = true;
  elements.scannerInventoryAuditButton.hidden = true;
  scannerBottom?.classList.remove("single-action");
  scannerBottom?.classList.remove("three-actions");
  scannerBottom?.classList.remove("four-actions");
  const scannerRows = getScannerSessionShippingRows();
  elements.scannerPendingButton.innerHTML = `
    <svg viewBox="0 0 24 24"><path d="M4 12h16"></path><path d="M12 4v16"></path></svg>
    출고대기 등록
  `;
  elements.scannerPendingButton.disabled = scanPending || state.isCompletingShipping
    || !scannerRows.length
    || scannerRows.every((item) => isShippingItemPending(item));
  elements.scannerDoneButton.innerHTML = `
    <svg viewBox="0 0 24 24"><path d="m20 6-11 11-5-5"></path></svg>
    출고
  `;
  elements.scannerDoneButton.disabled = scanPending || state.isCompletingShipping || !scannerRows.length;
}

function getScannerCameraScore(device) {
  const label = String(device?.label || "").toLowerCase();
  if (/front|user|facetime|전면/.test(label)) return -1000;
  if (/ultra|macro|depth|초광각|매크로|0[.,][56]x/.test(label)) return -100;
  if (/tele|망원|[235]x/.test(label)) return -50;
  if (/main|primary|standard|기본|메인|(?:^|\s)1x(?:\s|$)/.test(label)) return 100;
  if (/wide|광각/.test(label)) return 80;
  const cameraNumber = label.match(/camera\d*\s+(\d+)\s*[,:(]/);
  if (cameraNumber && /back|rear|environment|후면/.test(label)) return 50 - Number(cameraNumber[1]);
  return /back|rear|environment|후면/.test(label) ? 20 : 0;
}

async function requestScannerCamera(deviceId = "") {
  // Ideal sizes allow the device's autofocus-capable video mode; no mandatory HD minimum.
  const camera = deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: "environment" } };
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { ...camera, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24, max: 30 } }
    });
  } catch (error) {
    if (["NotAllowedError", "SecurityError"].includes(error.name)) throw error;
    return navigator.mediaDevices.getUserMedia({ audio: false, video: camera });
  }
}

async function getScannerStream() {
  const reusableStream = getReusableScannerStream();
  if (reusableStream) return reusableStream;
  const generation = state.scannerCameraGeneration;
  let stream = await requestScannerCamera();
  const cancelIfClosed = () => {
    if (generation === state.scannerCameraGeneration && state.scannerInputMode === "camera" && !document.hidden && !elements.scannerScreen?.hidden) return;
    stream.getTracks().forEach((track) => track.stop());
    throw new Error("Scanner camera request cancelled");
  };
  cancelIfClosed();
  let devices = [];
  try { devices = await navigator.mediaDevices.enumerateDevices?.() || []; } catch (error) { /* Keep the working permission-granted camera. */ }
  cancelIfClosed();
  const [initialTrack] = stream.getVideoTracks();
  const currentId = initialTrack?.getSettings?.().deviceId || "";
  state.scannerCameraDevices = devices.filter((device) => device.kind === "videoinput" && device.deviceId && getScannerCameraScore(device) > -1000)
    .sort((a, b) => getScannerCameraScore(b) - getScannerCameraScore(a));
  if (!state.scannerPreferredCameraId) {
    try { state.scannerPreferredCameraId = localStorage.getItem(SCANNER_CAMERA_KEY) || ""; } catch (error) { /* Storage may be disabled. */ }
  }
  const preferred = state.scannerCameraDevices.find((device) => device.deviceId === state.scannerPreferredCameraId);
  const current = state.scannerCameraDevices.find((device) => device.deviceId === currentId) || { label: initialTrack?.label };
  const best = state.scannerCameraDevices[0];
  const selected = preferred || (best && getScannerCameraScore(best) > getScannerCameraScore(current) ? best : null);
  if (selected && selected.deviceId !== currentId) {
    // Samsung camera drivers can reject a second rear stream while the first is live.
    stream.getTracks().forEach((track) => track.stop());
    try { stream = await requestScannerCamera(selected.deviceId); }
    catch (error) {
      cancelIfClosed();
      state.scannerPreferredCameraId = "";
      stream = await requestScannerCamera(currentId);
    }
    cancelIfClosed();
  }
  state.scannerStream = stream;
  stream.getTracks().forEach((track) => {
    track.addEventListener("ended", () => {
      if (state.scannerStream === stream && !getReusableScannerStream()) {
        state.scannerStream = null;
        if (elements.scannerVideo?.srcObject === stream) elements.scannerVideo.srcObject = null;
        syncScannerTorchControl();
        renderScannerCameraSwitch();
      }
    });
  });
  renderScannerCameraSwitch();
  return stream;
}

function renderScannerCameraSwitch() {
  const button = elements.scannerCameraSwitchButton;
  if (!button) return;
  button.hidden = state.scannerInputMode !== "camera" || state.scannerCameraDevices.length < 2;
  button.disabled = state.scannerCameraRequestPending || !getReusableScannerStream();
}

async function switchScannerCamera() {
  if (state.scannerCameraRequestPending || state.scannerInputMode !== "camera") return;
  const [track] = getReusableScannerStream()?.getVideoTracks() || [];
  const devices = state.scannerCameraDevices;
  if (!track || devices.length < 2) return;
  const current = devices.findIndex((device) => device.deviceId === track.getSettings?.().deviceId);
  const next = devices[(current + 1) % devices.length];
  state.scannerPreferredCameraId = next.deviceId;
  stopScannerCamera();
  await startScannerCamera();
  const [active] = getReusableScannerStream()?.getVideoTracks() || [];
  if (active?.getSettings?.().deviceId === next.deviceId) {
    try { localStorage.setItem(SCANNER_CAMERA_KEY, next.deviceId); } catch (error) { /* Optional preference. */ }
    setScannerHelp("카메라를 변경했습니다. QR을 가운데에 비춰주세요.");
  }
}

function getReusableScannerStream() {
  const stream = state.scannerStream;
  if (!stream) {
    return null;
  }

  return stream.getVideoTracks().some((track) => track.readyState === "live") ? stream : null;
}

async function tuneScannerCamera(stream) {
  const [track] = stream.getVideoTracks();
  if (!track?.applyConstraints || track.readyState !== "live") return;
  let capabilities = {};
  try { capabilities = track.getCapabilities?.() || {}; } catch (error) { /* Older browser. */ }
  const supported = navigator.mediaDevices?.getSupportedConstraints?.() || {};
  const modes = Array.isArray(capabilities.focusMode) ? capabilities.focusMode : [];
  // Capability metadata can be absent in Samsung Internet. Probe continuous AF independently.
  if (!modes.length || modes.includes("continuous") || modes.includes("single-shot")) {
    try { await applyScannerTrackControls(track, { focusMode: !modes.length || modes.includes("continuous") ? "continuous" : "single-shot" }); } catch (error) { /* Keep the default camera focus. */ }
  }
  const controls = [];
  if (supported.pointsOfInterest || capabilities.pointsOfInterest) controls.push({ pointsOfInterest: [{ x: 0.5, y: 0.5 }] });
  for (const key of ["exposureMode", "whiteBalanceMode"]) {
    if (Array.isArray(capabilities[key]) && capabilities[key].includes("continuous")) controls.push({ [key]: "continuous" });
  }
  for (const control of controls) {
    try { await applyScannerTrackControls(track, control); } catch (error) { /* One unsupported control must not prevent autofocus. */ }
  }
}

async function applyScannerTrackControls(track, controls) {
  const previous = scannerTrackControlQueues.get(track) || Promise.resolve();
  const pending = previous.catch(() => {}).then(async () => {
    if (track.readyState !== "live") return false;
    let currentConstraints = {};
    try {
      currentConstraints = track.getConstraints?.() || {};
    } catch (error) {
      // Keep explicit controls available on browsers without getConstraints.
    }
    const updates = Array.isArray(controls) ? controls : [controls];
    const changedKeys = new Set(updates.flatMap((entry) => Object.keys(entry)));
    const retainUnchanged = (entry) => Object.fromEntries(Object.entries(entry).filter(([key]) => !changedKeys.has(key)));
    const { advanced = [], ...base } = currentConstraints;
    const torchUpdate = updates.find((entry) => typeof entry.torch === "boolean");
    const torch = torchUpdate?.torch ?? (state.scannerTorchTrack === track && state.scannerTorchEnabled
      ? true : undefined);
    if (torch !== undefined) changedKeys.add("torch");
    const focusMode = updates.find((entry) => typeof entry.focusMode === "string")?.focusMode;
    if (focusMode && focusMode !== "manual") changedKeys.add("focusDistance");
    const persistentControls = advanced.map(retainUnchanged).filter((entry) => Object.keys(entry).length);
    const nonTorchUpdates = updates
      .map((entry) => Object.fromEntries(Object.entries(entry).filter(([key]) => key !== "torch")))
      .filter((entry) => Object.keys(entry).length);
    const preservedBase = retainUnchanged(base);
    const attempts = torch === undefined ? [{
      ...preservedBase,
      advanced: [...persistentControls, ...nonTorchUpdates]
    }] : [{
      ...preservedBase,
      advanced: [...persistentControls, ...nonTorchUpdates, { torch }]
    }, {
      ...preservedBase,
      torch,
      advanced: [...persistentControls, ...nonTorchUpdates]
    }];

    if (focusMode) {
      const focusAttempts = attempts.map((constraints) => ({
        ...constraints,
        focusMode: { exact: focusMode },
        advanced: constraints.advanced.filter((entry) => !("focusMode" in entry))
      }));
      attempts.unshift(...focusAttempts);
    }
    let lastError;
    for (const constraints of attempts) {
      try {
        await track.applyConstraints(constraints);
        let actualFocus;
        try { actualFocus = track.getSettings?.().focusMode; } catch (error) { /* Settings metadata is optional. */ }
        if (focusMode && actualFocus && actualFocus !== focusMode) throw new Error("Camera ignored focus mode");
        return true;
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError;
  });
  scannerTrackControlQueues.set(track, pending);
  try {
    return await pending;
  } finally {
    if (scannerTrackControlQueues.get(track) === pending) scannerTrackControlQueues.delete(track);
  }
}

function scheduleScannerCameraTuning(stream) {
  clearScannerCameraTuning();
  [480, 1600].forEach((delay) => {
    const timer = window.setTimeout(() => {
      state.scannerTuneTimers = state.scannerTuneTimers.filter((entry) => entry !== timer);
      if (state.scannerStream === stream && getReusableScannerStream() === stream && !elements.scannerScreen?.hidden) {
        tuneScannerCamera(stream);
      }
    }, delay);
    state.scannerTuneTimers.push(timer);
  });
}

function clearScannerCameraTuning() {
  state.scannerTuneTimers.forEach((timer) => window.clearTimeout(timer));
  state.scannerTuneTimers = [];
}

async function handleScannerFocusRequest() {
  if (state.scannerInputMode !== "camera" || elements.scannerScreen?.hidden || state.scannerFocusRequestPending) {
    return;
  }

  const stream = getReusableScannerStream();
  const [track] = stream?.getVideoTracks?.() || [];
  if (!track) {
    showToast("카메라를 준비하는 중입니다. 잠시 후 다시 눌러주세요.");
    return;
  }

  showScannerFocusFeedback();
  setScannerHelp("화면 가운데 QR에 초점을 맞추고 있습니다.");
  state.scannerFocusRequestPending = true;

  try {
    const focusApplied = await applyScannerCenterFocus(track);
    if (focusApplied) {
      setScannerHelp("자동 초점을 다시 요청했습니다. QR을 가운데에 잠시 고정해 주세요.");
      return;
    }

    await tuneScannerCamera(stream);
    setScannerHelp(state.scannerCameraDevices.length > 1
      ? "이 카메라는 초점 제어를 지원하지 않습니다. 상단 카메라 변경 버튼으로 다른 후면 카메라를 선택해주세요."
      : "브라우저에서 초점 제어를 지원하지 않습니다. QR과 카메라 거리를 조금 늘려주세요.");
  } finally {
    state.scannerFocusRequestPending = false;
  }
}

async function applyScannerCenterFocus(track) {
  if (!track?.applyConstraints) {
    return false;
  }

  let capabilities = {};
  try {
    capabilities = track.getCapabilities?.() || {};
  } catch (error) {
    capabilities = {};
  }

  const supportedConstraints = navigator.mediaDevices?.getSupportedConstraints?.() || {};
  const focusModes = Array.isArray(capabilities.focusMode) ? capabilities.focusMode : [];
  const supportsPointOfInterest = Boolean(supportedConstraints.pointsOfInterest);
  const attempts = [];
  const pointConstraint = supportsPointOfInterest ? { pointsOfInterest: [{ x: 0.5, y: 0.5 }] } : {};

  if (focusModes.includes("single-shot")) {
    attempts.push({ ...pointConstraint, focusMode: "single-shot" });
    if (supportsPointOfInterest) {
      attempts.push({ focusMode: "single-shot" });
    }
  }
  if (focusModes.includes("continuous")) {
    attempts.push({ ...pointConstraint, focusMode: "continuous" });
    if (supportsPointOfInterest) {
      attempts.push({ focusMode: "continuous" });
    }
  }
  if (!focusModes.length) {
    attempts.push({ ...pointConstraint, focusMode: "single-shot" });
    attempts.push({ ...pointConstraint, focusMode: "continuous" });
    if (supportsPointOfInterest) {
      attempts.push({ focusMode: "single-shot" });
      attempts.push({ focusMode: "continuous" });
    }
  }
  if (!attempts.length && supportsPointOfInterest) {
    attempts.push(pointConstraint);
  }

  for (const constraints of attempts) {
    try {
      await applyScannerTrackControls(track, constraints);
      if (constraints.focusMode === "single-shot" && (!focusModes.length || focusModes.includes("continuous"))) {
        window.setTimeout(() => {
          if (track.readyState === "live") {
            const stream = getReusableScannerStream();
            if (stream) {
              tuneScannerCamera(stream);
            }
          }
        }, 900);
      }
      return true;
    } catch (error) {
      // Older Android browsers can expose a constraint but reject it at runtime.
    }
  }

  return false;
}

function showScannerFocusFeedback() {
  const button = elements.scannerFocusButton;
  if (!button) {
    return;
  }

  button.classList.remove("is-focusing");
  void button.offsetWidth;
  button.classList.add("is-focusing");

  window.clearTimeout(state.scannerFocusFeedbackTimer);
  state.scannerFocusFeedbackTimer = window.setTimeout(() => {
    button.classList.remove("is-focusing");
    state.scannerFocusFeedbackTimer = null;
  }, 850);
}

async function closeScanner() {
  const session = state.hardwareScannerSession;
  await finishHardwareScannerInput();
  if (session !== state.hardwareScannerSession) return;
  releaseScannerStream();
  if (typeof saveCurrentRoute === "function") {
    saveCurrentRoute(getCurrentMobileRouteName());
  }
  flushScannerViewUpdates();
  if (typeof popMobileHistoryStepIf === "function") {
    popMobileHistoryStepIf("overlay", "scanner");
  }
}

function flushScannerViewUpdates() {
  flushHardwareScannerView();
  if (!state.scannerViewDirty) {
    return;
  }

  state.scannerViewDirty = false;
  if (state.activeWorkflow === "inventoryMove") {
    renderInventoryMoveList();
    return;
  }

  applyShippingFilters();
}

function stopScannerCamera() {
  state.scannerCameraGeneration = (state.scannerCameraGeneration || 0) + 1;
  pauseScannerDetection();
  clearScannerCameraTuning();

  window.clearTimeout(state.scannerFocusFeedbackTimer);
  state.scannerFocusFeedbackTimer = null;
  elements.scannerFocusButton?.classList.remove("is-focusing");

  if (elements.scannerVideo) {
    elements.scannerVideo.pause();
    elements.scannerVideo.srcObject = null;
  }

  if (state.scannerStream) {
    state.scannerStream.getTracks().forEach((track) => track.stop());
    state.scannerStream = null;
  }
  syncScannerTorchControl();
}

function pauseScannerDetection() {
  if (!state.scannerTimer) {
    return;
  }

  clearInterval(state.scannerTimer);
  state.scannerTimer = null;
}

function releaseScannerStream() {
  flushHardwareScannerView();
  state.hardwareScannerSession += 1;
  state.hardwareScannerQueue = [];
  stopScannerCamera();
  resetHardwareScannerBuffer();

  if (state.hardwareScannerStatusTimer) {
    clearTimeout(state.hardwareScannerStatusTimer);
    state.hardwareScannerStatusTimer = null;
  }

  if (elements.scannerScreen) {
    elements.scannerScreen.hidden = true;
  }
}

function startBarcodeDetection() {
  pauseScannerDetection();
  let detector = createBarcodeDetector();
  const jsQr = typeof window.jsQR === "function" ? window.jsQR : null;
  if (!detector && !jsQr) {
    setScannerHelp("QR 인식 모듈을 불러오지 못했습니다. 스캐너 모드로 전환해 진행해주세요.");
    showToast("QR 인식 모듈 로딩에 실패했습니다. 스캐너 모드를 사용해주세요.");
    return;
  }

  let isDetectingFrame = false;
  let nativeMissCount = 0;
  let slowNativeDetectCount = 0;
  let jsQrScanCount = 0;
  let jsQrTransientErrorCount = 0;
  const timer = window.setInterval(async () => {
    const video = elements.scannerVideo;
    const stream = video?.srcObject;
    const isCurrentFrame = () => state.scannerTimer === timer && video?.srcObject === stream
      && !state.isProcessingScan && !document.hidden && !elements.scannerScreen.hidden;
    if (isDetectingFrame || !stream || !isCurrentFrame() || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;

    isDetectingFrame = true;
    try {
      if (detector) {
        try {
          const canvas = drawScannerGuideFrame(video, JSQR_DETAIL_MAX_EDGE);
          if (!canvas) return;
          const startedAt = performance.now();
          const codes = await detectBarcodeWithTimeout(detector, canvas);
          if (!isCurrentFrame()) return;
          const code = codes.find(({ rawValue, cornerPoints }) => rawValue && isQrInsideScannerFrame(cornerPoints, canvas));
          if (code) {
            handleQrValue(code.rawValue);
            return;
          }

          if (!jsQr) return;
          nativeMissCount += 1;
          slowNativeDetectCount = performance.now() - startedAt >= SLOW_NATIVE_DETECT_MS
            ? slowNativeDetectCount + 1
            : Math.max(0, slowNativeDetectCount - 1);
          if (slowNativeDetectCount >= SLOW_NATIVE_DETECT_LIMIT) {
            detector = null;
          } else if (nativeMissCount % JSQR_NATIVE_FALLBACK_INTERVAL !== 0) {
            return;
          }
        } catch (error) {
          if (!isCurrentFrame()) return;
          if (!jsQr) {
            pauseScannerDetection();
            setScannerHelp("QR 자동 인식이 중단되었습니다. 스캐너 모드로 전환해주세요.");
            showToast("카메라 QR 인식이 중단되었습니다.");
            return;
          }
          detector = null;
        }
      }

      jsQrScanCount += 1;
      const isDetailScan = jsQrScanCount % JSQR_DETAIL_SCAN_INTERVAL === 0;
      const canvas = drawScannerGuideFrame(video, isDetailScan ? JSQR_DETAIL_MAX_EDGE : JSQR_FAST_MAX_EDGE);
      if (!canvas) return;
      const { width, height } = canvas;
      const imageData = state.scannerCanvasContext.getImageData(0, 0, width, height);
      const qr = jsQr(imageData.data, width, height, { inversionAttempts: isDetailScan ? "attemptBoth" : "dontInvert" });
      jsQrTransientErrorCount = 0;
      if (qr?.data && qr.location) {
        const { topLeftCorner, topRightCorner, bottomLeftCorner, bottomRightCorner } = qr.location;
        if (isQrInsideScannerFrame([topLeftCorner, topRightCorner, bottomLeftCorner, bottomRightCorner], canvas)) {
          handleQrValue(qr.data);
        }
      }
    } catch (error) {
      jsQrTransientErrorCount += 1;
      resetScannerCanvas();
      if (jsQrTransientErrorCount >= JSQR_TRANSIENT_ERROR_NOTICE_LIMIT) {
        jsQrTransientErrorCount = 0;
        setScannerHelp("QR 인식을 자동으로 복구했습니다. 네모 칸 안에 QR을 다시 비춰주세요.");
      }
    } finally {
      isDetectingFrame = false;
    }
  }, jsQr ? JSQR_DETECT_INTERVAL_MS : BARCODE_DETECT_INTERVAL_MS);
  state.scannerTimer = timer;
}

function createBarcodeDetector() {
  if (!("BarcodeDetector" in window)) {
    return null;
  }

  try {
    return new BarcodeDetector({ formats: ["qr_code"] });
  } catch (error) {
    return null;
  }
}

function detectBarcodeWithTimeout(detector, canvas) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      reject(new Error("barcode-detect-timeout"));
    }, NATIVE_DETECT_TIMEOUT_MS);

    Promise.resolve(detector.detect(canvas)).then(
      (codes) => {
        if (settled) {
          return;
        }
        settled = true;
        window.clearTimeout(timeoutId);
        resolve(Array.isArray(codes) ? codes : []);
      },
      (error) => {
        if (settled) {
          return;
        }
        settled = true;
        window.clearTimeout(timeoutId);
        reject(error);
      }
    );
  });
}

function resetScannerCanvas() {
  state.scannerCanvas = document.createElement("canvas");
  state.scannerCanvasContext = state.scannerCanvas.getContext("2d", { willReadFrequently: true });
  return state.scannerCanvasContext;
}

function getScannerGuideCrop(video, insideGuide) {
  const { videoWidth, videoHeight } = video;
  const preview = video.getBoundingClientRect();
  const guide = insideGuide?.getBoundingClientRect();
  if (!videoWidth || !videoHeight || !preview.width || !preview.height || !guide?.width || !guide.height) return null;

  // The video uses centered object-fit: cover. The focus button fills the inside of the guide.
  const scale = Math.max(preview.width / videoWidth, preview.height / videoHeight);
  const videoLeft = preview.left + (preview.width - videoWidth * scale) / 2;
  const videoTop = preview.top + (preview.height - videoHeight * scale) / 2;
  const x = Math.max(0, Math.ceil((Math.max(guide.left, preview.left) - videoLeft) / scale));
  const y = Math.max(0, Math.ceil((Math.max(guide.top, preview.top) - videoTop) / scale));
  const right = Math.min(videoWidth, Math.floor((Math.min(guide.right, preview.right) - videoLeft) / scale));
  const bottom = Math.min(videoHeight, Math.floor((Math.min(guide.bottom, preview.bottom) - videoTop) / scale));
  return right > x && bottom > y ? { x, y, width: right - x, height: bottom - y } : null;
}

function drawScannerGuideFrame(video, maxEdge) {
  const crop = getScannerGuideCrop(video, elements.scannerFocusButton);
  if (!crop) return null;
  const context = state.scannerCanvasContext || resetScannerCanvas();
  if (!context) return null;

  const canvas = state.scannerCanvas;
  const scale = Math.min(1, maxEdge / Math.max(crop.width, crop.height));
  const width = Math.max(1, Math.floor(crop.width * scale));
  const height = Math.max(1, Math.floor(crop.height * scale));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  context.imageSmoothingEnabled = scale < 1;
  if (scale < 1) context.imageSmoothingQuality = "low";
  context.drawImage(video, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height);
  return canvas;
}

function isQrInsideScannerFrame(corners, { width, height }) {
  return Array.isArray(corners) && corners.length === 4 && corners.every(point =>
    point && point.x > 0 && point.x < width && point.y > 0 && point.y < height
  );
}

function setScannerHelp(message) {
  if (elements.scannerHelpText) {
    elements.scannerHelpText.textContent = message;
  }
}

function resetHardwareScannerBuffer() {
  if (state.hardwareScannerSubmitTimer) {
    clearTimeout(state.hardwareScannerSubmitTimer);
    state.hardwareScannerSubmitTimer = null;
  }
  state.hardwareScannerBufferRevision += 1;
  state.hardwareScannerBuffer = "";
  state.hardwareScannerLastInputAt = 0;
  state.hardwareScannerMaxInputGapMs = 0;
  state.hardwareScannerLastStatusAt = 0;
}

function setHardwareScannerStatus(message, tone = "waiting") {
  if (!elements.hardwareScannerStatus) {
    return;
  }

  elements.hardwareScannerStatus.classList.toggle("receiving", tone === "receiving");
  elements.hardwareScannerStatus.classList.toggle("success", tone === "success");
  const label = elements.hardwareScannerStatus.querySelector("span");
  if (label) {
    label.textContent = message;
  }
}

function clearHardwareScannerStatusTimer() {
  if (!state.hardwareScannerStatusTimer) {
    return;
  }

  clearTimeout(state.hardwareScannerStatusTimer);
  state.hardwareScannerStatusTimer = null;
}

function getHardwareScannerIdleSubmitMs() {
  if (state.hardwareScannerBuffer.trim().length < HARDWARE_SCANNER_FAST_SUBMIT_MIN_LENGTH) {
    return HARDWARE_SCANNER_SHORT_INPUT_SUBMIT_MS;
  }

  const observedGap = Math.max(0, Number(state.hardwareScannerMaxInputGapMs) || 0);
  return Math.min(
    HARDWARE_SCANNER_IDLE_SUBMIT_MAX_MS,
    Math.max(HARDWARE_SCANNER_IDLE_SUBMIT_MIN_MS, observedGap * HARDWARE_SCANNER_IDLE_GAP_MULTIPLIER)
  );
}

function scheduleHardwareScannerSubmit() {
  if (state.hardwareScannerSubmitTimer) {
    clearTimeout(state.hardwareScannerSubmitTimer);
  }

  const revision = state.hardwareScannerBufferRevision;
  const submitDelayMs = getHardwareScannerIdleSubmitMs();
  state.hardwareScannerSubmitTimer = window.setTimeout(() => {
    if (revision !== state.hardwareScannerBufferRevision) {
      return;
    }

    const elapsed = Date.now() - state.hardwareScannerLastInputAt;
    if (elapsed < submitDelayMs) {
      scheduleHardwareScannerSubmit();
      return;
    }

    const bufferedValue = state.hardwareScannerBuffer;
    state.hardwareScannerSubmitTimer = null;
    void submitHardwareScannerValue(bufferedValue);
  }, submitDelayMs);
}

function appendHardwareScannerInput(input) {
  const chunk = String(input || "");
  if (!chunk) {
    return;
  }

  // Keyboard wedges may deliver several CR/LF/Tab-terminated scans in one event.
  if (/[\r\n\t]/.test(chunk)) {
    chunk.split(/([\r\n\t]+)/).forEach((part) => {
      if (/^[\r\n\t]+$/.test(part)) {
        if (state.hardwareScannerBuffer.trim()) {
          void submitHardwareScannerValue(state.hardwareScannerBuffer);
        }
      } else if (part) {
        appendHardwareScannerInput(part);
      }
    });
    return;
  }

  clearHardwareScannerStatusTimer();

  const now = Date.now();
  const inputGapMs = state.hardwareScannerLastInputAt
    ? now - state.hardwareScannerLastInputAt
    : 0;
  if (
    state.hardwareScannerLastInputAt
    && inputGapMs > HARDWARE_SCANNER_INTER_KEY_RESET_MS
  ) {
    if (state.hardwareScannerBuffer.trim()) {
      void submitHardwareScannerValue(state.hardwareScannerBuffer);
    } else {
      resetHardwareScannerBuffer();
    }
  } else if (inputGapMs > 0) {
    state.hardwareScannerMaxInputGapMs = Math.max(state.hardwareScannerMaxInputGapMs, inputGapMs);
  }

  state.hardwareScannerBuffer += chunk;
  state.hardwareScannerLastInputAt = now;
  state.hardwareScannerBufferRevision += 1;

  if (state.hardwareScannerBuffer.length === chunk.length) {
    updateScannerActionLabels();
  }

  if (
    state.hardwareScannerBuffer.length === chunk.length
    || now - state.hardwareScannerLastStatusAt >= HARDWARE_SCANNER_STATUS_UPDATE_MS
  ) {
    setHardwareScannerStatus(`QR 입력 감지 중… ${state.hardwareScannerBuffer.length}자`, "receiving");
    state.hardwareScannerLastStatusAt = now;
  }

  const bufferedValue = state.hardwareScannerBuffer.trim();
  const isJsonInputStillReceiving = bufferedValue.startsWith("{") && !bufferedValue.endsWith("}");
  if (!isJsonInputStillReceiving && shouldSubmitHardwareScannerValueImmediately(bufferedValue)) {
    void submitHardwareScannerValue(bufferedValue);
    return;
  }

  scheduleHardwareScannerSubmit();
}

function isHardwareScannerEditableTarget(target) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.matches("textarea, select")) return true;
  return target.matches("input") && !["radio", "checkbox", "button", "submit", "reset"].includes(target.type);
}

function handleHardwareScannerKeydown(event) {
  if (elements.scannerScreen?.hidden || state.scannerInputMode !== "hardware" || event.isComposing) {
    return;
  }

  if (isHardwareScannerEditableTarget(event.target)) {
    return;
  }

  if (event.metaKey || event.ctrlKey || event.altKey) {
    return;
  }

  if (event.key === "Enter" || event.key === "Tab" || event.code === "NumpadEnter") {
    event.preventDefault();
    clearHardwareScannerStatusTimer();
    const bufferedValue = state.hardwareScannerBuffer.trim();
    if (bufferedValue) {
      void submitHardwareScannerValue(bufferedValue);
    }
    return;
  }

  if (event.key === "Escape") {
    event.preventDefault();
    resetHardwareScannerBuffer();
    updateScannerActionLabels();
    setHardwareScannerStatus("입력을 취소했습니다. 다음 QR을 스캔해주세요.");
    return;
  }

  if (event.key.length !== 1) {
    return;
  }

  appendHardwareScannerInput(event.key);
  event.preventDefault();
}

function handleHardwareScannerCompositionEnd(event) {
  if (elements.scannerScreen?.hidden || state.scannerInputMode !== "hardware") {
    return;
  }

  if (isHardwareScannerEditableTarget(event.target)) {
    return;
  }

  appendHardwareScannerInput(event.data);
}

function isCompleteHardwareScannerValue(rawValue) {
  const value = String(rawValue || "").trim();
  if (!value) {
    return false;
  }

  const restoredValue = restoreHardwareScannerQrValue(value);
  if (restoredValue.startsWith("{") && restoredValue.endsWith("}")) {
    try {
      const parsed = JSON.parse(restoredValue);
      const boxId = parsed?.b || parsed?.boxId;
      const managementId = parsed?.m || parsed?.managementId;
      const productId = parsed?.p || parsed?.productId;
      return Boolean(boxId && (managementId || productId))
        && isParsedQrIdentityConsistent(parseQrValue(restoredValue));
    } catch (error) {
      return false;
    }
  }

  const qrPayload = globalThis.SeungjinQrPayload?.parse?.(restoredValue);
  if (qrPayload?.hasChecksum) {
    return qrPayload.isValid && /^[^\s{}~]+-B\d{3}$/i.test(qrPayload.boxId);
  }

  return /^[^\s{}~]+-B\d{3}$/i.test(restoredValue);
}

function shouldSubmitHardwareScannerValueImmediately(rawValue) {
  const restoredValue = restoreHardwareScannerQrValue(rawValue);
  if (restoredValue.startsWith("{") && restoredValue.endsWith("}")) {
    return isCompleteHardwareScannerValue(restoredValue);
  }

  // Frame first, validate on submission: a bad checksum must not absorb the next QR.
  return /~[0-9a-f]{6}$/i.test(restoredValue);
}

function handleHardwareScannerPaste(event) {
  if (elements.scannerScreen?.hidden || state.scannerInputMode !== "hardware") {
    return;
  }

  if (isHardwareScannerEditableTarget(event.target)) {
    return;
  }

  const value = event.clipboardData?.getData("text") || "";
  if (!value.trim()) {
    return;
  }

  event.preventDefault();
  clearHardwareScannerStatusTimer();
  if (isCompleteHardwareScannerValue(value)) {
    void submitHardwareScannerValue(value);
  } else {
    appendHardwareScannerInput(value);
    if (state.hardwareScannerBuffer.trim()) {
      void submitHardwareScannerValue(state.hardwareScannerBuffer);
    }
  }
}

async function submitHardwareScannerValue(rawValue) {
  const value = String(rawValue || "").trim();
  resetHardwareScannerBuffer();

  if (!value) {
    updateScannerActionLabels();
    setHardwareScannerStatus("QR 입력을 인식하지 못했습니다. 다시 스캔해주세요.");
    return;
  }

  if (!isCompleteHardwareScannerValue(value)) {
    updateScannerActionLabels();
    const restoredValue = restoreHardwareScannerQrValue(value);
    const qrPayload = globalThis.SeungjinQrPayload?.parse?.(restoredValue);
    setHardwareScannerStatus(
      qrPayload?.hasChecksum && !qrPayload.isValid
        ? "QR 검증에 실패했습니다. 잘못 인식된 코드이므로 다시 스캔해주세요."
        : "QR 입력이 완성되지 않았습니다. 다시 스캔해주세요."
    );
    return;
  }

  queueHardwareScannerValue(value);
}

function queueHardwareScannerValue(value) {
  clearHardwareScannerStatusTimer();

  state.hardwareScannerQueue.push(value);
  setHardwareScannerStatus("QR을 확인하고 있습니다…", "receiving");
  void processHardwareScannerQueue();
}

function isHardwareScannerBusy() {
  return state.scannerInputMode === "hardware" && Boolean(
    state.hardwareScannerQueueProcessing || state.hardwareScannerQueue.length || state.hardwareScannerBuffer.trim()
  );
}

async function finishHardwareScannerInput() {
  if (state.scannerInputMode !== "hardware") return;
  if (state.hardwareScannerBuffer.trim()) {
    void submitHardwareScannerValue(state.hardwareScannerBuffer);
  }
  await processHardwareScannerQueue();
  flushHardwareScannerView();
}

function scheduleHardwareScannerView() {
  state.hardwareScannerViewDirty = true;
  if (state.hardwareScannerRenderTimer) return;
  state.hardwareScannerRenderTimer = window.setTimeout(flushHardwareScannerView, HARDWARE_SCANNER_RENDER_INTERVAL_MS);
}

function flushHardwareScannerView() {
  window.clearTimeout(state.hardwareScannerRenderTimer);
  state.hardwareScannerRenderTimer = null;
  if (!state.hardwareScannerViewDirty) return;
  state.hardwareScannerViewDirty = false;
  if (state.activeWorkflow === "inventoryMove") saveScannedMoveRows();
  else saveScannedShippingRows();
  renderScannerScannedList();
  updateScannerActionLabels();
}

async function waitForScannerProcessingToFinish() {
  while (state.isProcessingScan) {
    await new Promise((resolve) => window.setTimeout(resolve, 10));
  }
}

function processHardwareScannerQueue() {
  if (state.hardwareScannerQueueProcessing) {
    return state.hardwareScannerQueuePromise;
  }
  if (!state.hardwareScannerQueue.length) return Promise.resolve();

  state.hardwareScannerQueueProcessing = true;
  const session = state.hardwareScannerSession;
  updateScannerActionLabels();
  state.hardwareScannerQueuePromise = drainHardwareScannerQueue(session).finally(() => {
    state.hardwareScannerQueueProcessing = false;
    state.hardwareScannerQueuePromise = null;
    flushHardwareScannerView();
    updateScannerActionLabels();
    if (session === state.hardwareScannerSession && !state.hardwareScannerQueue.length) {
      clearHardwareScannerStatusTimer();
      setHardwareScannerStatus("스캔 완료. 다음 QR을 스캔해주세요.", "success");
      state.hardwareScannerStatusTimer = window.setTimeout(() => {
        setHardwareScannerStatus("스캐너 입력을 기다리고 있습니다.");
        state.hardwareScannerStatusTimer = null;
      }, 700);
    }
    if (state.hardwareScannerQueue.length) return processHardwareScannerQueue();
  });
  return state.hardwareScannerQueuePromise;
}

async function drainHardwareScannerQueue(session) {
  let processed = 0;
  while (session === state.hardwareScannerSession && state.hardwareScannerQueue.length) {
    await waitForScannerProcessingToFinish();
    if (session !== state.hardwareScannerSession) return;
    const value = state.hardwareScannerQueue.shift();
    try {
      await handleQrValue(value, { inputMode: "hardware", session });
      if (session !== state.hardwareScannerSession) return;
    } catch (error) {
      if (session !== state.hardwareScannerSession) return;
      showToast(error?.message || "QR 처리에 실패했습니다. 해당 박스를 다시 스캔해주세요.", { type: "error" });
    }
    processed += 1;
    // Yield in batches so keyboard events keep arriving even with a cached dashboard.
    if (processed % HARDWARE_SCANNER_BATCH_SIZE === 0) {
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    }
  }
}

function isDepletedShippingSource(box) {
  if (!box?.commonContainerSource && !box?.repackHistory?.length && !box?.repacked) return false;
  const quantity = box.quantity === "" ? box.currentQuantity : box.quantity ?? box.currentQuantity;
  return parseNumber(quantity) <= 0;
}

async function handleQrValue(rawValue, options = {}) {
  const inputMode = options.inputMode || state.scannerInputMode;
  const session = options.session ?? state.hardwareScannerSession;
  const workflow = state.activeWorkflow;
  const user = state.user;
  const isCurrentScan = () => session === state.hardwareScannerSession && workflow === state.activeWorkflow && user === state.user;
  const scannedValue = String(rawValue || "").trim();
  const value = inputMode === "hardware"
    ? restoreHardwareScannerQrValue(scannedValue)
    : scannedValue;
  if (!value) {
    return;
  }

  const parsedIdentity = parseQrValue(value);
  if (!isParsedQrIdentityConsistent(parsedIdentity)) {
    setScannerHelp("QR 입력 정보가 일치하지 않습니다. 해당 박스의 QR을 다시 스캔해주세요.");
    showToast("QR 입력이 정확하지 않습니다. 다시 스캔해주세요.");
    return;
  }

  if (state.isProcessingScan || state.scannerLastValue === value) {
    return;
  }

  state.isProcessingScan = true;
  state.scannerLastValue = value;

  try {
    const canLookupBox = window.SeungjinDataGateway?.canRead("getInventoryBoxByQr");
    if (!canLookupBox) await ensureDashboardLoaded();
    if (!isCurrentScan()) return;
    let matched = state.activeWorkflow === "inventoryMove"
      ? findInventoryMoveByQrValue(value)
      : findShippingByQrValue(value);

    if (!matched && canLookupBox) {
      const lookup = await requestApi("getInventoryBoxByQr", {
        boxId: parsedIdentity.rawBoxId, managementId: parsedIdentity.managementId,
        productId: parsedIdentity.productId, boxNumber: parsedIdentity.boxNumber
      });
      if (!isCurrentScan()) return;
      if (lookup?.box) {
        const { box, row } = lookup;
        const status = normalizeText(box.rawStatus || box.status);
        const isMovable = workflow !== "inventoryMove"
          || (row && getMovableBoxes(row).some(item => item.boxId === box.boxId));

        if (workflow === "inventoryMove" && row && !isMovable && canRestoreInventoryMoveBox(box)) {
          const sameInbound = item => item.managementId === row.managementId && item.productId === row.productId;
          state.dashboard = [row, ...state.dashboard.filter(item => !sameInbound(item))];
          const restored = await restoreCompletedInventoryMoveScan(row, box, parsedIdentity, value);
          if (!restored) return;
          matched = restored;
        } else {
          const message = workflow === "inventoryMove"
            ? (!isMovable ? describeBlockedInventoryMoveBox(box, row) : "")
            : (/입고취소/.test(status) ? "입고 취소된 박스입니다."
              : /폐기/.test(status) ? "폐기된 박스입니다."
              : !row ? "박스 기록은 있지만 현재 처리할 수 있는 재고가 없습니다." : "");
          if (message) {
            setScannerHelp(message);
            showToast(message);
            return;
          }
          // This is a full read of the matched lot, with no change to the whole-list version.
          const sameInbound = item => item.managementId === row.managementId && item.productId === row.productId;
          state.dashboard = [row, ...state.dashboard.filter(item => !sameInbound(item))];
          matched = workflow === "inventoryMove"
            ? buildInventoryMoveItem(row, box, parsedIdentity, value)
            : buildScannedBoxItem(row, box, parsedIdentity, value);
        }
      }
    } else if (!matched) {
      const refreshed = await loadShippingDashboard({ silent: true, suppressToast: true });
      if (!isCurrentScan()) return;
      if (refreshed) {
        matched = state.activeWorkflow === "inventoryMove"
          ? findInventoryMoveByQrValue(value)
          : findShippingByQrValue(value);
      }
    }

    if (!matched) {
      const inventoryActionLabel = INVENTORY_MOVE_SCAN_ACTIONS[getInventoryMoveScanAction()]?.label || "재고 수정";
      setScannerHelp(state.activeWorkflow === "inventoryMove" ? `${inventoryActionLabel} 처리할 박스를 찾지 못했습니다. QR 또는 보관 상태를 확인해주세요.` : "일치하는 박스를 찾지 못했습니다. QR 또는 박스 정보를 확인해주세요.");
      showToast(state.activeWorkflow === "inventoryMove" ? `${inventoryActionLabel} 처리할 박스가 없습니다.` : "일치하는 박스가 없습니다.");
      return;
    }

    const matchedBox = matched.scannedBox;
    if (state.activeWorkflow === "shipping" && isDepletedShippingSource(matchedBox)) {
      showToast("이 박스는 남은 수량이 없습니다. 다른 박스를 스캔해주세요.");
      return;
    }
    if (state.activeWorkflow === "shipping" && isCompletedShippingItem(matched)) {
      matched = await reopenCompletedShippingScan(matched);
      if (!matched) return;
    }

    const key = state.activeWorkflow === "inventoryMove" ? getInventoryMoveKey(matched) : getShippingKey(matched);
    const hasDuplicate = state.activeWorkflow === "inventoryMove"
      ? state.scannedMoveRows.some((row) => getInventoryMoveKey(row) === key)
      : state.scannerSessionShippingKeys.includes(key);

    if (hasDuplicate) {
      if (workflow === "inventoryMove" && getInventoryMoveScanAction() === "cancelInbound") {
        state.scannedMoveRows = [matched, ...state.scannedMoveRows.filter(row => getInventoryMoveKey(row) !== key)];
        state.scannerViewDirty = true;
      }
      triggerScanFeedback(SCAN_DUPLICATE_VIBRATION);
      setScannerHelp("이미 스캔된 박스입니다. 다른 박스를 계속 스캔할 수 있습니다.");
      showToast("이미 등록된 박스입니다.");
      return "duplicate";
    }

    if (state.activeWorkflow === "inventoryMove") {
      state.scannedMoveRows = [matched, ...state.scannedMoveRows];
      applyInventoryMoveBulkStorage();
      state.moveQuery = "";
      if (elements.inventoryMoveSearchInput) {
        elements.inventoryMoveSearchInput.value = "";
      }
      state.scannerViewDirty = true;
    } else {
      // QR scans remain local until the user explicitly chooses an action.
      const existingRow = state.scannedShippingRows.find((row) => getShippingKey(row) === key);
      if (!existingRow) {
        state.scannedShippingRows = [matched, ...state.scannedShippingRows];
      }
      state.scannerSessionShippingKeys = [key, ...state.scannerSessionShippingKeys];
      state.query = "";
      if (elements.shippingSearchInput) {
        elements.shippingSearchInput.value = "";
      }
      state.scannerViewDirty = true;
    }

    if (inputMode === "hardware") {
      scheduleHardwareScannerView();
    } else {
      if (state.activeWorkflow === "inventoryMove") saveScannedMoveRows();
      else saveScannedShippingRows();
      renderScannerScannedList();
      updateScannerActionLabels();
    }
    triggerScanFeedback(SCAN_SUCCESS_VIBRATION);
    if (state.activeWorkflow === "inventoryMove") {
      if (matched._justRestoredPhysicalConfirm) {
        delete matched._justRestoredPhysicalConfirm;
        setScannerHelp("보관 복구 및 실물 확인 완료. 다음 박스를 계속 스캔할 수 있습니다.");
      } else {
        setScannerHelp("스캔 완료. 다음 제품 박스를 계속 스캔할 수 있습니다.");
        if (inputMode !== "hardware") showToast("박스가 성공적으로 등록되었습니다.");
      }
    } else {
      const successMessage = "스캔 완료. 목록에 성공적으로 추가했습니다.";
      setScannerHelp(successMessage);
      if (inputMode !== "hardware") showToast(successMessage);
    }
    return "added";
  } catch (error) {
    if (!isCurrentScan()) return;
    setScannerHelp(error.message || "스캔한 제품 정보를 확인하지 못했습니다.");
    showToast(error.message || "제품 정보를 확인하지 못했습니다.", { type: "error" });
  } finally {
    const releaseProcessing = () => {
      state.scannerLastValue = "";
      state.isProcessingScan = false;
    };
    if (inputMode === "hardware") releaseProcessing();
    else window.setTimeout(releaseProcessing, SCAN_PROCESSING_LOCK_MS);
  }
}

function canRestoreInventoryMoveBox(box) {
  if (!box || box.sourceBoxId) return false;
  const status = normalizeText(box.rawStatus || box.status);
  if (/폐기|입고취소/.test(status)) return false;
  return /^출고완료(?:\(|$)/.test(status);
}

function getBlockedInventoryMoveReasonParts(box) {
  const rawStatus = normalizeText(box?.rawStatus || box?.status);
  const shippingType = normalizeText(box?.shippingType);
  const shippingDate = normalizeText(box?.shippingDate).replace(/^\(조정일\)/, "");
  const isAdjustment = /재고조정/.test(rawStatus.replace(/\s/g, ""))
    || /재고조정/.test(shippingType.replace(/\s/g, ""))
    || /^\(조정일\)/.test(normalizeText(box?.shippingDate));
  const isTransferOrTakeout = /^(이관|반출)/.test(shippingType);
  const quantity = parseNumber(box?.quantity);
  return { rawStatus, shippingType, shippingDate, isAdjustment, isTransferOrTakeout, quantity };
}

function describeBlockedInventoryMoveBox(box, row) {
  const { rawStatus, shippingType, shippingDate, isAdjustment, isTransferOrTakeout, quantity } = getBlockedInventoryMoveReasonParts(box);
  const boxLabel = box?.number ? `${box.number}번 박스` : "박스";
  if (/입고취소/.test(rawStatus)) return `${boxLabel}: 입고 취소된 박스입니다.`;
  if (/폐기/.test(rawStatus)) return `${boxLabel}: 폐기된 박스입니다. PC 재고관리에서 폐기 취소 후 처리할 수 있습니다.`;
  if (box?.sourceBoxId) return `${boxLabel}: 수량 출고로 분리된 기록입니다. 출고 취소에서 처리해주세요.`;
  if (!row) return `${boxLabel}: 박스 기록은 있지만 현재 재고 장부를 찾을 수 없습니다. (상태: ${rawStatus || "-"})`;
  if (isAdjustment) {
    return `${boxLabel}: 이미 재고정리(재고조정${shippingDate ? `, ${shippingDate}` : ""})된 박스입니다.`;
  }
  if (isTransferOrTakeout) {
    return `${boxLabel}: 이미 ${shippingType}${shippingDate ? `(${shippingDate})` : ""} 처리된 박스입니다.`;
  }
  if (/^출고완료/.test(rawStatus)) {
    return `${boxLabel}: 이미 출고 완료(${shippingType || "정상출고"}${shippingDate ? `, ${shippingDate}` : ""})된 박스입니다.`;
  }
  if (quantity <= 0) {
    return `${boxLabel}: 남은 수량이 0 ea인 소진 박스입니다. (현재 상태: ${rawStatus || "-"})`;
  }
  return `${boxLabel}: 현재 상태(${rawStatus || "-"}${shippingType ? ` · ${shippingType}` : ""}${shippingDate ? ` · ${shippingDate}` : ""})에서는 재고수정할 수 없습니다.`;
}

function confirmRestoreInventoryMoveScan(row, box) {
  const { rawStatus, shippingType, shippingDate, isAdjustment, isTransferOrTakeout, quantity } = getBlockedInventoryMoveReasonParts(box);
  const title = isAdjustment
    ? "재고정리 박스 실물 복구"
    : isTransferOrTakeout
      ? `${shippingType} 박스 실물 복구`
      : "출고 완료 박스 실물 복구";
  const reasonLabel = isAdjustment
    ? `재고정리(재고조정)${shippingDate ? ` · ${shippingDate}` : ""}`
    : isTransferOrTakeout
      ? `${shippingType}${shippingDate ? ` · ${shippingDate}` : ""}`
      : `${shippingType || rawStatus || "정상출고"}${shippingDate ? ` · ${shippingDate}` : ""}`;
  const message = isAdjustment
    ? "이미 재고정리(재고조정) 처리된 박스입니다. 보관 상태로 되돌리고 실물 확인 처리하시겠습니까?"
    : isTransferOrTakeout
      ? `이미 ${shippingType} 처리된 박스입니다. 보관 상태로 되돌리고 실물 확인 처리하시겠습니까?`
      : `이미 출고 완료(${shippingType || "정상출고"})된 박스입니다. 기존 출고를 취소해 보관 상태로 되돌리고 실물 확인 처리하시겠습니까?`;
  const boxLabel = box?.number ? `${box.number}번 박스` : "박스";
  return new Promise((resolve) => {
    state.resolveCompletedShippingScan = resolve;
    openCallbackConfirm({
      eyebrow: "재고 수정 · 실물 복구",
      title,
      message,
      subject: normalizeDisplay(row.productName),
      meta: [
        row.managementId,
        boxLabel,
        `이전 상태: ${reasonLabel}`,
        quantity > 0 ? `${formatNumber(quantity)} ea` : "복구할 실제 수량 입력 필요"
      ],
      acceptLabel: "보관 복구 · 실물 확인",
      tone: "move",
      icon: "ti-clipboard-check",
      onConfirm: () => {}
    });
    state.selectedConfirmMode = "completedShippingScan";
    const field = document.querySelector("#completedShippingQuantityField");
    const labelSpan = field?.querySelector("span");
    const input = document.querySelector("#completedShippingQuantity");
    if (labelSpan) labelSpan.textContent = "복구할 실제 수량 (ea)";
    if (field) field.hidden = quantity > 0;
    if (input) input.value = quantity > 0 ? String(quantity) : "";
  });
}

async function restoreCompletedInventoryMoveScan(row, box, parsedIdentity, rawValue) {
  const user = state.user;
  const workflow = state.activeWorkflow;
  const session = state.hardwareScannerSession;
  const expectedCompletedBox = {
    boxId: String(box?.boxId || ""),
    quantity: parseNumber(box?.quantity),
    rawStatus: String(box?.rawStatus || box?.status || ""),
    shippingUpdatedAt: String(box?.shippingUpdatedAt || ""),
    shippingDate: String(box?.shippingDate || ""),
    shippingType: String(box?.shippingType || "")
  };
  const quantity = await confirmRestoreInventoryMoveScan(row, box);
  if (quantity === null || user !== state.user || workflow !== state.activeWorkflow || session !== state.hardwareScannerSession) {
    const cancelReason = describeBlockedInventoryMoveBox(box, row);
    setScannerHelp(`${cancelReason} (복구 취소)`);
    return null;
  }
  const targetStorage = String(state.inventoryMoveBulkStorage || "").trim();
  setScannerHelp("보관 복구 및 실물 확인 처리 중입니다...");
  const boxIds = expectedCompletedBox.boxId ? [expectedCompletedBox.boxId] : [];
  let checkedAt = "";
  try {
    const result = await requestApi("updateShippingStatus", {
      managementId: row.managementId,
      productId: row.productId,
      selectedBoxes: [String(box.number)],
      selectedBoxIds: boxIds,
      status: "보관",
      allowRestoreToPhysicalConfirm: true,
      expectedCompletedBox,
      boxQuantities: { [box.number]: quantity },
      ...(targetStorage ? { targetStorage } : {}),
      userName: user?.name || "Admin"
    });
    if (parseNumber(result?.updatedBoxRows) !== 1) {
      throw new Error("보관 상태로 복구된 박스를 확인하지 못했습니다.");
    }
    checkedAt = new Date().toISOString();
  } catch (error) {
    // Fallback for gateways that don't yet expose allowRestoreToPhysicalConfirm:
    // reopen completed -> 출고대기 -> 보관 -> 실물 확인 using existing canonical actions.
    if (!/출고 취소 권한/.test(String(error?.message || ""))) {
      throw error;
    }
    const reopened = await requestApi("updateShippingStatus", {
      managementId: row.managementId,
      productId: row.productId,
      selectedBoxes: [String(box.number)],
      selectedBoxIds: boxIds,
      status: "출고대기",
      allowReopenCompleted: true,
      expectedCompletedBox,
      boxQuantities: { [box.number]: quantity },
      userName: user?.name || "Admin"
    });
    if (parseNumber(reopened?.updatedBoxRows) !== 1) {
      throw new Error("박스 복구 단계(출고대기 전환)를 확인하지 못했습니다.");
    }
    const returnedToStock = await requestApi("updateShippingStatus", {
      managementId: row.managementId,
      productId: row.productId,
      selectedBoxes: [String(box.number)],
      selectedBoxIds: boxIds,
      status: "보관",
      userName: user?.name || "Admin"
    });
    if (parseNumber(returnedToStock?.updatedBoxRows) !== 1) {
      throw new Error("박스 복구 단계(보관 전환)를 확인하지 못했습니다.");
    }
    const confirmed = await requestApi("adjustMissingInventory", {
      adjustments: [],
      confirmedBoxes: [{
        managementId: row.managementId,
        productId: row.productId,
        clientName: row.clientName || "",
        productName: row.productName || "",
        selectedBoxes: [Number(box.number)]
      }],
      confirmationOnly: true,
      targetStorage,
      userName: user?.name || "Admin"
    });
    if (parseNumber(confirmed?.confirmedBoxRows) <= 0) {
      throw new Error("보관 복구 후 실물 확인 저장을 확인하지 못했습니다.");
    }
    checkedAt = confirmed?.inventoryCheckedAt || new Date().toISOString();
  }
  if (user !== state.user) return null;
  const restoredBox = {
    ...box,
    quantity,
    currentQuantity: `${formatNumber(quantity)} ea`,
    status: "보관",
    rawStatus: "보관",
    storage: targetStorage || box.storage || row.storage || "",
    shippingDate: "",
    shippingTime: "",
    shippingType: "",
    transferCompany: "",
    shipper: "",
    inspectionDate: "",
    inspectionTime: "",
    inspector: "",
    inspectionQuantity: 0,
    defectQuantity: 0,
    defectRate: 0,
    defectReason: "",
    defectPhotoFolderUrl: "",
    defectPhotoCount: 0,
    lastInventoryCheckedAt: checkedAt,
    inventoryConfirmationSource: "manual"
  };
  const item = buildInventoryMoveItem(row, restoredBox, parsedIdentity, rawValue);
  const retained = patchReopenedShippingDashboard(item, restoredBox);
  invalidateShippingDashboardRead({ retainLoadedSnapshot: retained });
  if (retained && state.dashboardLoadedAt) saveDashboardCache({ rows: state.dashboard });
  if (workflow !== state.activeWorkflow || session !== state.hardwareScannerSession) return null;
  item._justRestoredPhysicalConfirm = true;
  showToast(`${box.number}번 박스를 보관 상태로 복구하고 실물 확인 완료했습니다.`);
  return item;
}

function confirmCompletedShippingScan(item) {
  const box = getScannedBox(item);
  // Use this box's saved quantity, never the product or whole-inbound quantity.
  const quantity = parseNumber(box?.quantity);
  return new Promise((resolve) => {
    state.resolveCompletedShippingScan = resolve;
    openCallbackConfirm({
      title: "출고 완료 박스 재등록",
      message: "이미 출고 완료된 박스입니다. 기존 출고를 취소하고 출고대기로 변경하시겠습니까?",
      subject: normalizeDisplay(item.productName),
      meta: [item.managementId, getScannedBoxLabel(item), quantity > 0 ? `${formatNumber(quantity)} ea` : "실제 수량 입력 필요"],
      acceptLabel: "출고대기로 변경", tone: "pending", icon: "ti-clock-check",
      onConfirm: () => {}
    });
    state.selectedConfirmMode = "completedShippingScan";
    const field = document.querySelector("#completedShippingQuantityField");
    const labelSpan = field?.querySelector("span");
    const input = document.querySelector("#completedShippingQuantity");
    if (labelSpan) labelSpan.textContent = "출고대기 수량 (ea)";
    field.hidden = quantity > 0;
    input.value = quantity > 0 ? String(quantity) : "";
  });
}

async function reopenCompletedShippingScan(item) {
  const box = getScannedBox(item);
  const user = state.user;
  const workflow = state.activeWorkflow;
  const session = state.hardwareScannerSession;
  const expectedCompletedBox = {
    boxId: String(box?.boxId || item.scannedBoxId || ""),
    quantity: parseNumber(box?.quantity),
    rawStatus: String(box?.rawStatus || box?.status || ""),
    shippingUpdatedAt: String(box?.shippingUpdatedAt || ""),
    shippingDate: String(box?.shippingDate || ""),
    shippingType: String(box?.shippingType || "")
  };
  const quantity = await confirmCompletedShippingScan(item);
  if (quantity === null || user !== state.user || workflow !== state.activeWorkflow || session !== state.hardwareScannerSession) return null;
  setScannerHelp("출고대기로 변경 중입니다.");
  const result = await requestApi("updateShippingStatus", {
    managementId: item.managementId, productId: item.productId,
    selectedBoxes: [String(box.number)], selectedBoxIds: expectedCompletedBox.boxId ? [expectedCompletedBox.boxId] : [],
    status: "출고대기", allowReopenCompleted: true, expectedCompletedBox,
    boxQuantities: { [box.number]: quantity }, userName: user?.name || "Admin"
  });
  if (parseNumber(result?.updatedBoxRows) !== 1) throw new Error("출고대기로 변경된 박스를 확인하지 못했습니다.");
  if (user !== state.user) return null;
  const pendingBox = { ...box, quantity, currentQuantity: quantity, status: "출고대기", rawStatus: "출고대기",
    shippingDate: "", shippingTime: "", shippingType: "", transferCompany: "", shipper: "",
    inspectionDate: "", inspectionTime: "", inspector: "", inspectionQuantity: 0,
    defectQuantity: 0, defectRate: 0, defectReason: "", defectPhotoFolderUrl: "", defectPhotoCount: 0 };
  const retained = patchReopenedShippingDashboard(item, pendingBox);
  invalidateShippingDashboardRead({ retainLoadedSnapshot: retained });
  if (retained && state.dashboardLoadedAt) saveDashboardCache({ rows: state.dashboard });
  if (workflow !== state.activeWorkflow || session !== state.hardwareScannerSession) return null;
  const reopened = { ...item, scannedBox: pendingBox, stockStatus: "출고대기", processStatus: "출고대기",
    shippedShippingBoxes: (item.shippedShippingBoxes || []).filter((entry) => String(entry.number) !== String(box.number)),
    scannedQuantityEdited: false, scannedServerQuantity: 0 };
  const key = getShippingKey(item);
  state.scannedShippingRows = state.scannedShippingRows.map((row) => getShippingKey(row) === key ? reopened : row);
  state.scannerSessionShippingKeys = state.scannerSessionShippingKeys.filter((entry) => entry !== key);
  return reopened;
}

function patchReopenedShippingDashboard(item, pendingBox) {
  // Apply only the acknowledged box change. Do not label the whole snapshot as
  // the server's new version: other users may have changed unrelated inventory.
  const matchesBox = entry => pendingBox.boxId
    ? String(entry?.boxId || "") === String(pendingBox.boxId)
    : String(entry?.number || "") === String(pendingBox.number);
  let patched = false;
  const patchRow = row => {
    if (String(row.managementId) !== String(item.managementId)
      || String(row.productId) !== String(item.productId)) return row;
    const known = Array.isArray(row.allShippingBoxes) && row.allShippingBoxes.length
      ? row.allShippingBoxes : getKnownBoxes(row);
    if (!known.some(matchesBox)) return row;
    const all = known.map(entry => matchesBox(entry) ? pendingBox : entry);
    const active = all.filter(entry => parseNumber(entry.quantity) > 0 && !/출고완료|폐기/.test(entry.rawStatus || entry.status));
    const shipped = all.filter(entry => /출고완료/.test(entry.rawStatus || entry.status));
    const counted = [...active, ...shipped.filter(entry => String(entry.shippingType || "").startsWith("이관"))];
    const status = shipped.length ? "일부 출고" : active[0]?.rawStatus || active[0]?.status || "출고대기";
    return { ...row, allShippingBoxes: all, activeShippingBoxes: active, shippedShippingBoxes: shipped,
      ...(Array.isArray(row.boxes) ? { boxes: row.boxes.map(entry => matchesBox(entry) ? pendingBox : entry) } : {}),
      stockStatus: status, processStatus: status, completedShippingType: "", countsAsInventory: true,
      currentBoxCount: `${formatNumber(counted.length)} box`, boxTotalCount: `${formatNumber(counted.length)} box`,
      currentTotalQuantity: `${formatNumber(counted.reduce((sum, entry) => sum + parseNumber(entry.quantity), 0))} ea` };
  };
  state.dashboard = state.dashboard.map(row => {
    const updated = patchRow(row);
    if (updated !== row) patched = true;
    return updated;
  });
  state.scannedShippingRows = state.scannedShippingRows.map(patchRow);
  Object.assign(item, patchRow(item));
  return patched;
}

function restoreHardwareScannerQrValue(rawValue) {
  const text = String(rawValue || "")
    .trim()
    .replace(/[“”]/g, "\"")
    .replace(/[‘’]/g, "'");

  if (!/[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(text)) {
    return text;
  }

  const restored = Array.from(text).map(convertKoreanScannerCharacter).join("");

  try {
    const parsed = JSON.parse(restored);
    const supportedKeys = ["t", "b", "m", "p", "n", "boxId", "managementId", "productId", "number"];
    if (parsed && typeof parsed === "object" && supportedKeys.some((key) => parsed[key] !== undefined)) {
      return restored;
    }
  } catch (error) {
    // A scanner can also be configured to emit only a box or management ID.
  }

  if (/^[a-z0-9:_-]+~[0-9a-f]{6}$/i.test(restored)) {
    return [restored, restored.toUpperCase()].find(candidate =>
      globalThis.SeungjinQrPayload?.parse?.(candidate).isValid
    ) || text;
  }

  if (/^[a-z0-9:_-]+$/i.test(restored) && /\d/.test(restored)) {
    return restored;
  }

  return text;
}

function convertKoreanScannerCharacter(character) {
  const codePoint = character.codePointAt(0);
  if (codePoint >= 0xac00 && codePoint <= 0xd7a3) {
    const syllableIndex = codePoint - 0xac00;
    const initialIndex = Math.floor(syllableIndex / 588);
    const medialIndex = Math.floor((syllableIndex % 588) / 28);
    const finalIndex = syllableIndex % 28;
    return `${KOREAN_SCANNER_INITIAL_KEYS[initialIndex]}${KOREAN_SCANNER_MEDIAL_KEYS[medialIndex]}${KOREAN_SCANNER_FINAL_KEYS[finalIndex]}`;
  }

  return KOREAN_SCANNER_COMPATIBILITY_KEYS.get(character) || character;
}

async function ensureDashboardLoaded() {
  if (state.dashboardLoadedAt) {
    return;
  }
  const loaded = await loadShippingDashboard({ silent: true, suppressToast: true });
  if (!loaded) {
    throw new Error("재고 데이터를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.");
  }
}

function syncPendingShippingRowsFromDashboard(rows = state.dashboard) {
  const pendingRows = rows.flatMap((row) => {
    const boxes = Array.isArray(row.activeShippingBoxes) ? row.activeShippingBoxes : [];
    return boxes
      .filter((box) => normalizeText(box?.rawStatus || box?.status).includes("출고대기") && !isDepletedShippingSource(box))
      .map((box) => ({
        ...buildScannedBoxItem(row, box, {
          boxId: normalizeScanValue(box?.boxId),
          managementId: normalizeScanValue(row.managementId),
          productId: normalizeScanValue(row.productId),
          boxNumber: String(box?.number || box?.sequence || "").trim()
        }, box?.boxId || ""),
        syncedFromPending: true
      }));
  });
  // Refresh every saved scan, including boxes completed from another device.
  const savedKeys = new Set(state.scannedShippingRows.map(getShippingCompositeBoxKey));
  const currentByKey = new Map();
  for (const record of rows) {
    if (!savedKeys.size) break;
    for (const box of getKnownBoxes(record)) {
      const key = getBoxPickerBoxKey(box, record);
      if (!savedKeys.has(key)) continue;
      currentByKey.set(key, buildScannedBoxItem(record, box, {
        boxId: normalizeScanValue(box?.boxId),
        boxNumber: String(box?.number || box?.sequence || "").trim()
      }, box?.boxId || ""));
    }
  }
  const pendingByKey = new Map(pendingRows.map((row) => [getShippingCompositeBoxKey(row), row]));
  const mergedRows = [];
  const mergedKeys = new Set();

  state.scannedShippingRows.forEach((row) => {
    const key = getShippingCompositeBoxKey(row);
    const currentRow = pendingByKey.get(key) || currentByKey.get(key);
    const currentBox = getScannedBox(currentRow);
    if (normalizeText(currentBox?.rawStatus || currentBox?.status) === "입고취소" ||
      isDepletedShippingSource(currentBox)) return;
    // Keep scans missing from this response; a failed/partial read is not a deletion.
    if (currentRow) {
      const editable = !/출고완료|폐기/.test(normalizeText(getScannedBox(currentRow)?.rawStatus || getScannedBox(currentRow)?.status));
      const editedQuantity = editable && row.scannedQuantityEdited === true
        ? getEditableBoxQuantity(row)
        : 0;
      const savedServerQuantity = editable && row.scannedQuantityEdited === true
        ? parseNumber(row.scannedServerQuantity) || getEditableBoxQuantity(currentRow)
        : 0;
      Object.assign(row, currentRow, { syncedFromPending: pendingByKey.has(key) });
      if (editedQuantity > 0) {
        setScannedBoxQuantity(row, editedQuantity, { serverQuantity: savedServerQuantity });
      } else if (!editable) {
        row.scannedQuantityEdited = false;
        row.scannedServerQuantity = 0;
      }
    }
    mergedRows.push(row);
    mergedKeys.add(key);
  });

  pendingRows.forEach((row) => {
    const key = getShippingCompositeBoxKey(row);
    if (!mergedKeys.has(key)) {
      mergedRows.push(row);
      mergedKeys.add(key);
    }
  });

  state.scannedShippingRows = mergedRows;
  saveScannedShippingRows();
}

function getDashboardQrCandidates(parsed) {
  if (dashboardQrIndex?.rows !== state.dashboard) {
    const byManagement = new Map();
    const byProduct = new Map();
    state.dashboard.forEach((row) => {
      for (const [index, value] of [[byManagement, row.managementId], [byProduct, row.productId]]) {
        const key = normalizeScanValue(value);
        if (!key) continue;
        const rows = index.get(key) || [];
        rows.push(row);
        index.set(key, rows);
      }
    });
    dashboardQrIndex = { rows: state.dashboard, byManagement, byProduct };
  }

  const inferredManagementId = parsed.boxId?.match(/^(.*)-B\d+$/i)?.[1];
  const managementId = parsed.managementId || inferredManagementId;
  if (managementId && dashboardQrIndex.byManagement.has(managementId)) {
    return dashboardQrIndex.byManagement.get(managementId);
  }
  if (parsed.managementId) return [];
  if (parsed.productId) return dashboardQrIndex.byProduct.get(parsed.productId) || [];
  return state.dashboard;
}

function findShippingByQrValue(rawValue) {
  const parsed = parseQrValue(rawValue);
  if (!isParsedQrIdentityConsistent(parsed)) {
    return null;
  }
  const hasExactBoxIdentity = Boolean(parsed.boxId || parsed.boxNumber);
  if (!hasExactBoxIdentity) {
    return null;
  }

  for (const row of getDashboardQrCandidates(parsed)) {
    if (parsed.managementId && normalizeScanValue(row.managementId) !== parsed.managementId) {
      continue;
    }

    if (parsed.productId && normalizeScanValue(row.productId) !== parsed.productId) {
      continue;
    }

    const matchedBox = findMatchedBox(getKnownBoxes(row), parsed);
    if (matchedBox && normalizeText(matchedBox.rawStatus || matchedBox.status) !== "입고취소") {
      return buildScannedBoxItem(row, matchedBox, parsed, rawValue);
    }

  }

  return null;
}

function findInventoryMoveByQrValue(rawValue) {
  const parsed = parseQrValue(rawValue);
  if (!isParsedQrIdentityConsistent(parsed)) {
    return null;
  }
  const hasExactBoxIdentity = Boolean(parsed.boxId || parsed.boxNumber);
  if (!hasExactBoxIdentity) {
    return null;
  }

  for (const row of getDashboardQrCandidates(parsed)) {
    if (parsed.managementId && normalizeScanValue(row.managementId) !== parsed.managementId) {
      continue;
    }

    if (parsed.productId && normalizeScanValue(row.productId) !== parsed.productId) {
      continue;
    }

    const matchedBox = findMatchedBox(getMovableBoxes(row), parsed);
    if (matchedBox) {
      return buildInventoryMoveItem(row, matchedBox, parsed, rawValue);
    }

  }

  return null;
}

function buildInventoryMoveItem(row, box, parsed, rawValue) {
  const item = buildScannedBoxItem(row, box, parsed, rawValue);
  const currentStorage = normalizeDisplay(box?.storage || row.storage || "미지정");
  return {
    ...item,
    moveCurrentStorage: currentStorage,
    targetStorage: "",
    targetStorageConfirmed: false
  };
}

function findMatchedBox(boxes, parsed) {
  if (!Array.isArray(boxes) || !boxes.length) {
    return null;
  }

  if (parsed.boxId) {
    const matchedById = boxes.find((box) => {
      return [box?.boxId, box?.id, box?.qrId].some((value) => normalizeScanValue(value) === parsed.boxId);
    });
    return matchedById || null;
  }

  if (parsed.boxNumber) {
    const matchedByNumber = boxes.find((box) => {
      return String(box?.number || box?.sequence || "").trim() === parsed.boxNumber;
    });
    if (matchedByNumber) {
      return matchedByNumber;
    }
  }

  return null;
}

function buildScannedBoxItem(row, box, parsed, rawValue) {
  const scannedBox = {
    ...(box || {}),
    boxId: box?.boxId || parsed.boxId || "",
    number: box?.number || box?.sequence || parsed.boxNumber || ""
  };

  return {
    ...row,
    scannedBox,
    scannedBoxId: scannedBox.boxId,
    scannedBoxNumber: scannedBox.number,
    scannedQrValue: rawValue
  };
}

function parseQrValue(rawValue) {
  const text = String(rawValue || "").trim();
  try {
    const parsed = JSON.parse(text);
    const rawBoxId = String(parsed.b || parsed.boxId || "").trim();
    return {
      rawBoxId,
      boxId: normalizeScanValue(rawBoxId),
      managementId: normalizeScanValue(parsed.m || parsed.managementId),
      productId: normalizeScanValue(parsed.p || parsed.productId),
      boxNumber: String(parsed.n || parsed.number || "").trim(),
      qrChecksumPresent: false,
      qrChecksumValid: true
    };
  } catch (error) {
    const qrPayload = globalThis.SeungjinQrPayload?.parse?.(text);
    const rawBoxId = qrPayload?.boxId || text;
    return {
      rawBoxId,
      boxId: normalizeScanValue(rawBoxId),
      managementId: "",
      productId: "",
      boxNumber: "",
      qrChecksumPresent: Boolean(qrPayload?.hasChecksum),
      qrChecksumValid: qrPayload?.hasChecksum ? qrPayload.isValid : true
    };
  }
}

function isParsedQrIdentityConsistent(parsed) {
  if (parsed?.qrChecksumPresent && !parsed.qrChecksumValid) {
    return false;
  }

  const boxId = normalizeScanValue(parsed?.boxId);
  const managementId = normalizeScanValue(parsed?.managementId);
  const boxNumber = String(parsed?.boxNumber || "").trim();
  if (!boxId) {
    return true;
  }

  if (managementId && !boxId.startsWith(`${managementId}-`)) {
    return false;
  }

  const boxIdNumber = boxId.match(/-B(\d{3})$/i)?.[1] || "";
  if (boxNumber && boxIdNumber && Number(boxIdNumber) !== Number(boxNumber)) {
    return false;
  }

  return true;
}

function renderScannerScannedList() {
  renderInventoryMoveControls();
  const isInventoryMove = state.activeWorkflow === "inventoryMove";
  const isMoveAction = isInventoryMove && getInventoryMoveScanAction() === "move";
  const rows = isInventoryMove ? state.scannedMoveRows : getScannerSessionShippingRows();

  if (elements.scannerScannedCount) {
    elements.scannerScannedCount.textContent = String(rows.length);
  }

  if (!elements.scannerScannedList) {
    return;
  }

  if (!rows.length) {
    const inventoryActionLabel = INVENTORY_MOVE_SCAN_ACTIONS[getInventoryMoveScanAction()]?.label || "";
    const emptyInstruction = isInventoryMove
      ? state.scannerInputMode === "hardware"
        ? (inventoryActionLabel
          ? `외부 스캐너로 ${inventoryActionLabel} 처리할 박스 QR을 읽어주세요.`
          : "처리 유형을 선택한 뒤 외부 스캐너로 박스 QR을 읽어주세요.")
        : (inventoryActionLabel
          ? `${inventoryActionLabel} 처리할 박스 QR을 카메라에 맞춰주세요.`
          : "처리 유형을 선택한 뒤 박스 QR을 카메라에 맞춰주세요.")
      : state.scannerInputMode === "hardware"
        ? "외부 스캐너로 제품 박스 QR을 읽어주세요."
        : "상단 카메라에 제품 박스 QR을 맞춰주세요.";
    elements.scannerScannedList.innerHTML = `
      <div class="scanner-empty">
        <strong>아직 스캔한 제품이 없습니다</strong>
        <span>${emptyInstruction}</span>
      </div>
    `;
    return;
  }

  let inventoryBoxOverview = "";
  if (isInventoryMove) {
    const latestGroup = groupScannedInventoryMoveRows(rows)[0];
    inventoryBoxOverview = `
      <div class="scanner-inventory-box-overview">
        <p>방금 스캔한 제품의 재고를 확인해주세요.</p>
        ${renderMoveOverview(latestGroup)}
      </div>
    `;
  }

  elements.scannerScannedList.innerHTML = inventoryBoxOverview + rows.map((item, index) => {
    const scannedBox = getScannedBox(item);
    const boxLabel = getScannedBoxLabel(item) || "박스 정보 없음";
    const boxQuantity = scannedBox ? parseNumber(scannedBox.quantity || scannedBox.currentQuantity) : 0;
    const quantityText = boxQuantity ? ` · ${formatNumber(boxQuantity)}ea` : "";
    const currentStorage = isInventoryMove ? getInventoryMoveCurrentStorage(item) : "";
    const targetStorage = isInventoryMove && item.targetStorageConfirmed === true ? item.targetStorage : "";
    const moveGroupKey = isInventoryMove ? getInventoryMoveProductGroupKey(item) : "";
    return `
      <article class="scanner-scanned-item ${isInventoryMove ? "inventory-move-scanner-item" : ""}">
        <span>${index + 1}</span>
        <div class="scanner-item-copy">
          <strong>${escapeHtml(normalizeDisplay(item.productName || "-"))}</strong>
          <small>${escapeHtml(normalizeDisplay(item.clientName || "-"))} · ${escapeHtml(normalizeDisplay(item.finalProcess || "-"))} · ${escapeHtml(boxLabel)}${quantityText}</small>
          ${isMoveAction ? `
            <div class="scanner-move-route">
              <span class="scanner-current-storage">
                <small>현재 위치</small>
                <b>${escapeHtml(currentStorage)}</b>
              </span>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M14 7l5 5-5 5"></path></svg>
              <label>
                <small>이동 위치</small>
                <select data-scanner-move-storage="${escapeHtml(moveGroupKey)}" ${state.inventoryMoveDestinationMode === "bulk" ? "disabled" : ""} aria-label="${escapeHtml(normalizeDisplay(item.productName))} 이동 위치">
                  ${renderStorageOptions(targetStorage, currentStorage)}
                </select>
              </label>
            </div>
          ` : ""}
        </div>
        ${isInventoryMove ? "" : `<button class="scanner-quantity-button" type="button" data-scanner-quantity="${index}">수량</button>`}
        <button class="scanner-remove-button" type="button" data-scanner-remove="${index}" aria-label="스캔 항목 삭제">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M18 6 6 18"></path>
            <path d="m6 6 12 12"></path>
          </svg>
        </button>
      </article>
    `;
  }).join("");
}

function handleScannerListClick(event) {
  if (isHardwareScannerBusy()) {
    showToast("받은 QR을 목록에 반영하고 있습니다.");
    return;
  }
  const scopeButton = event.target.closest("[data-inventory-box-scope]");
  if (scopeButton && state.activeWorkflow === "inventoryMove") {
    void changeMoveOverviewScope(scopeButton, renderScannerScannedList);
    return;
  }

  const quantityButton = event.target.closest("[data-scanner-quantity]");
  if (quantityButton) {
    if (state.activeWorkflow === "inventoryMove") {
      return;
    }
    openScannerQuantityEditor(Number(quantityButton.dataset.scannerQuantity));
    return;
  }

  const removeButton = event.target.closest("[data-scanner-remove]");
  if (!removeButton) {
    return;
  }

  const index = Number(removeButton.dataset.scannerRemove);
  if (state.activeWorkflow === "inventoryMove") {
    removeScannedMoveRow(index);
    return;
  }

  removeScannedShippingRow(index);
}

function handleScannerListChange(event) {
  const select = event.target.closest("[data-scanner-move-storage]");
  if (!select || state.activeWorkflow !== "inventoryMove") {
    return;
  }

  const changed = updateInventoryMoveGroupStorage(select.dataset.scannerMoveStorage, select.value);
  if (!changed) {
    return;
  }

  saveScannedMoveRows();
  state.scannerViewDirty = true;
  updateScannerActionLabels();
  renderInventoryMoveList();
  renderScannerScannedList();
  showToast(`${select.value}(으)로 이동 위치를 설정했습니다.`);
}

function openScannerQuantityEditor(index) {
  const rows = getScannerSessionShippingRows();
  if (!Number.isInteger(index) || index < 0 || index >= rows.length) {
    return;
  }

  editScannedBoxQuantity(rows[index]);
}

function getScannerSessionShippingRows() {
  const rowsByKey = new Map(state.scannedShippingRows.map((row) => [getShippingKey(row), row]));
  return state.scannerSessionShippingKeys
    .map((key) => rowsByKey.get(key))
    .filter(Boolean);
}

function openShippingQuantityEditor(key) {
  const items = getShippingQuantityItems(key);
  if (!items.length) {
    showToast("수량을 변경할 스캔 항목을 찾지 못했습니다.");
    return;
  }

  openShippingQuantityEditorModal(items);
}

function getShippingQuantityItems(key) {
  if (!key) {
    return [];
  }

  const visibleItem = state.filteredRows.find((row) => getShippingKey(row) === key);
  if (Array.isArray(visibleItem?.scannedItems)) {
    return visibleItem.scannedItems;
  }

  if (visibleItem) {
    return [visibleItem];
  }

  return state.scannedShippingRows.filter((row) => getShippingProductGroupKey(row) === key);
}

function editScannedBoxQuantity(item) {
  if (!item) {
    return;
  }

  openShippingQuantityEditorModal([item]);
}

function openShippingQuantityEditorModal(items) {
  if (!elements.shippingQuantityModal || !elements.shippingQuantityBoxList || !elements.shippingQuantityInput) {
    showToast("수량 변경 화면을 열지 못했습니다.");
    return;
  }

  const editableItems = items.filter(Boolean);
  if (!editableItems.length) {
    showToast("수량을 변경할 박스를 찾지 못했습니다.");
    return;
  }

  quantityEditorReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  state.quantityEditorItems = editableItems;
  state.quantityEditorSelectedIndex = 0;

  const firstItem = editableItems[0];
  syncClientToneClass(elements.shippingQuantityModal, firstItem.clientName);
  elements.shippingQuantityClientName.textContent = normalizeDisplay(firstItem.clientName || "-");
  elements.shippingQuantityProductName.textContent = normalizeDisplay(firstItem.productName || "-");
  elements.shippingQuantityBoxCount.textContent = `${formatNumber(editableItems.length)}개 박스`;
  elements.shippingQuantityBoxList.innerHTML = editableItems.map((item, index) => {
    const label = getShippingQuantityBoxLabel(item, index);
    const quantity = getEditableBoxQuantity(item);
    return `
      <label class="quantity-editor-box-option">
        <input type="radio" name="shippingQuantityBox" value="${index}" data-shipping-quantity-box="${index}" ${index === 0 ? "checked" : ""} />
        <span class="quantity-editor-box-number">${formatNumber(index + 1)}</span>
        <span class="quantity-editor-box-copy">
          <strong>${escapeHtml(label)}</strong>
          <small>현재 수량</small>
        </span>
        <b>${formatNumber(quantity)}<small>ea</small></b>
      </label>
    `;
  }).join("");

  elements.shippingQuantityModal.hidden = false;
  document.body.classList.add("modal-open");
  if (typeof pushMobileHistoryStep === "function") {
    pushMobileHistoryStep("overlay", "quantity");
  }
  selectShippingQuantityItem(0);

  if (editableItems.length === 1) {
    window.requestAnimationFrame(() => {
      elements.shippingQuantityInput.focus({ preventScroll: true });
      elements.shippingQuantityInput.select();
    });
  }
}

function getShippingQuantityBoxLabel(item, index) {
  return getScannedBoxLabel(item) || `${index + 1}번 박스`;
}

function handleShippingQuantityBoxChange(event) {
  const input = event.target.closest("[data-shipping-quantity-box]");
  if (!input) {
    return;
  }

  selectShippingQuantityItem(Number(input.dataset.shippingQuantityBox), { focusInput: true });
}

function selectShippingQuantityItem(index, { focusInput = false } = {}) {
  const item = state.quantityEditorItems[index];
  if (!item || !elements.shippingQuantityInput) {
    return;
  }

  state.quantityEditorSelectedIndex = index;
  const currentQuantity = getEditableBoxQuantity(item);
  const label = getShippingQuantityBoxLabel(item, index);
  elements.shippingQuantityInput.value = currentQuantity ? String(currentQuantity) : "";
  elements.shippingQuantitySelectedBox.textContent = `${label} · 현재 ${formatNumber(currentQuantity)} ea`;
  syncShippingQuantityValidation();

  if (focusInput) {
    window.requestAnimationFrame(() => {
      elements.shippingQuantityInput.focus({ preventScroll: true });
      elements.shippingQuantityInput.select();
    });
  }
}

function syncShippingQuantityValidation() {
  if (!elements.shippingQuantityInput || !elements.shippingQuantityMessage || !elements.confirmShippingQuantityButton) {
    return;
  }

  const item = state.quantityEditorItems[state.quantityEditorSelectedIndex];
  const currentQuantity = item ? getEditableBoxQuantity(item) : 0;
  const nextQuantity = parseNumber(elements.shippingQuantityInput.value);
  const isValid = Boolean(item) && Number.isInteger(nextQuantity) && nextQuantity >= 1;

  elements.shippingQuantityInput.setAttribute("aria-invalid", String(!isValid));
  elements.confirmShippingQuantityButton.disabled = !isValid;
  elements.shippingQuantityMessage.classList.toggle("is-error", !isValid);
  elements.shippingQuantityMessage.classList.toggle("is-changed", isValid && nextQuantity !== currentQuantity);
  elements.shippingQuantityMessage.textContent = !isValid
    ? "수량은 1 이상의 숫자로 입력해주세요."
    : nextQuantity === currentQuantity
      ? "현재 등록된 수량과 같습니다."
      : `${formatNumber(currentQuantity)} ea에서 ${formatNumber(nextQuantity)} ea로 변경합니다.`;
}

function adjustShippingQuantity(delta) {
  if (!elements.shippingQuantityInput) {
    return;
  }

  const item = state.quantityEditorItems[state.quantityEditorSelectedIndex];
  const fallbackQuantity = item ? getEditableBoxQuantity(item) : 1;
  const currentValue = parseNumber(elements.shippingQuantityInput.value) || fallbackQuantity || 1;
  elements.shippingQuantityInput.value = String(Math.max(1, currentValue + delta));
  syncShippingQuantityValidation();
}

function handleShippingQuantitySubmit(event) {
  event.preventDefault();
  const index = state.quantityEditorSelectedIndex;
  const item = state.quantityEditorItems[index];
  const nextQuantity = parseNumber(elements.shippingQuantityInput?.value);

  if (!item || !Number.isInteger(nextQuantity) || nextQuantity < 1) {
    syncShippingQuantityValidation();
    elements.shippingQuantityInput?.focus();
    return;
  }

  const label = getShippingQuantityBoxLabel(item, index);
  setScannedBoxQuantity(item, nextQuantity);
  closeShippingQuantityEditor();
  saveScannedShippingRows();
  if (!elements.scannerScreen?.hidden) {
    state.scannerViewDirty = true;
    renderScannerScannedList();
  } else {
    applyShippingFilters();
  }
  showToast(`${label} 수량을 ${formatNumber(nextQuantity)}ea로 변경했습니다.`);
}

function closeShippingQuantityEditor() {
  if (!elements.shippingQuantityModal || elements.shippingQuantityModal.hidden) {
    return;
  }

  elements.shippingQuantityModal.hidden = true;
  syncClientToneClass(elements.shippingQuantityModal, "", { clear: true });
  state.quantityEditorItems = [];
  state.quantityEditorSelectedIndex = -1;
  elements.shippingQuantityBoxList.innerHTML = "";
  elements.shippingQuantityInput.value = "";
  elements.shippingQuantityMessage.textContent = "";
  elements.shippingQuantityMessage.classList.remove("is-error", "is-changed");
  document.body.classList.remove("modal-open");
  if (typeof popMobileHistoryStepIf === "function") {
    popMobileHistoryStepIf("overlay", "quantity");
  }

  const returnFocus = quantityEditorReturnFocus;
  quantityEditorReturnFocus = null;
  if (returnFocus?.isConnected && returnFocus.offsetParent !== null) {
    window.requestAnimationFrame(() => returnFocus.focus({ preventScroll: true }));
  }
}

function handleShippingQuantityKeydown(event) {
  if (event.key !== "Escape" || elements.shippingQuantityModal?.hidden) {
    return;
  }

  event.preventDefault();
  closeShippingQuantityEditor();
}

function getEditableBoxQuantity(item) {
  const box = getScannedBox(item);
  return parseNumber(
    box?.currentQuantity ||
    box?.quantity ||
    box?.boxQuantity ||
    box?.totalQuantity ||
    item?.currentTotalQuantity
  );
}

function setScannedBoxQuantity(item, quantity, { preserveServerQuantity = true, serverQuantity } = {}) {
  if (!item) {
    return;
  }

  const previousQuantity = getEditableBoxQuantity(item);
  const box = getScannedBox(item) || {};
  if (preserveServerQuantity) {
    const baseline = parseNumber(serverQuantity);
    if (baseline > 0) {
      item.scannedServerQuantity = baseline;
    } else if (item.scannedQuantityEdited !== true && previousQuantity > 0) {
      item.scannedServerQuantity = previousQuantity;
    }
  } else {
    item.scannedServerQuantity = 0;
  }
  item.scannedBox = box;
  box.quantity = quantity;
  box.currentQuantity = quantity;
  box.boxQuantity = quantity;
  box.totalQuantity = quantity;
  box.originalQuantity = quantity;
  item.currentTotalQuantity = quantity;
  item.scannedQuantityEdited = true;
}

function removeScannedShippingRow(index) {
  const rows = getScannerSessionShippingRows();
  if (!Number.isInteger(index) || index < 0 || index >= rows.length) {
    return;
  }

  const key = getShippingKey(rows[index]);
  state.scannedShippingRows = state.scannedShippingRows.filter((row) => getShippingKey(row) !== key);
  state.scannerSessionShippingKeys = state.scannerSessionShippingKeys.filter((sessionKey) => sessionKey !== key);
  saveScannedShippingRows();
  state.scannerViewDirty = true;
  renderScannerScannedList();
  updateScannerActionLabels();
  triggerScanFeedback(SCAN_DUPLICATE_VIBRATION);
  showToast("스캔 목록에서 삭제했습니다.");
}

function confirmRemoveScannedShippingGroup(key) {
  if (!key) {
    return;
  }

  const items = state.scannedShippingRows.filter((row) => getShippingProductGroupKey(row) === key);
  if (!items.length) {
    return;
  }

  const representative = items[0];
  openCallbackConfirm({
    eyebrow: "출고 관리",
    icon: "ti-trash",
    tone: "danger",
    title: "등록 목록에서 삭제",
    message: "스캔한 박스를 출고 등록 목록에서만 제거합니다. 실제 재고는 변경되지 않습니다.",
    subject: normalizeDisplay(representative.productName),
    subjectLabel: "삭제 대상",
    meta: [`${formatNumber(items.length)}박스`],
    acceptLabel: "목록에서 삭제",
    onConfirm: () => removeScannedShippingGroup(key)
  });
}

function removeScannedShippingGroup(key) {
  if (!key) {
    return;
  }

  const previousCount = state.scannedShippingRows.length;
  state.scannedShippingRows = state.scannedShippingRows.filter((row) => getShippingProductGroupKey(row) !== key);
  if (state.scannedShippingRows.length === previousCount) {
    return;
  }

  saveScannedShippingRows();
  applyShippingFilters();
  triggerScanFeedback(SCAN_DUPLICATE_VIBRATION);
  showToast("출고 등록 목록에서 삭제했습니다.");
}

function startShippingClock() {
  updateShippingClock();
  if (state.clockTimer) {
    return;
  }
  scheduleShippingClockTick();
}

function scheduleShippingClockTick() {
  const delay = SHIPPING_CLOCK_INTERVAL_MS - (Date.now() % SHIPPING_CLOCK_INTERVAL_MS) + 20;
  state.clockTimer = window.setTimeout(() => {
    state.clockTimer = null;
    updateShippingClock();

    const isClockScreenActive = elements.shippingScreen?.classList.contains("active")
      || elements.inventoryMoveScreen?.classList.contains("active");
    if (!document.hidden && isClockScreenActive) {
      scheduleShippingClockTick();
    }
  }, delay);
}

function stopShippingClock() {
  if (!state.clockTimer) {
    return;
  }
  window.clearTimeout(state.clockTimer);
  state.clockTimer = null;
}

function updateShippingClock() {
  const now = new Date();
  if (elements.shippingLiveDate) {
    elements.shippingLiveDate.textContent = formatLongDate(now);
  }
  if (elements.shippingLiveTime) {
    elements.shippingLiveTime.textContent = toTimeKeyWithSeconds(now);
    elements.shippingLiveTime.dateTime = now.toISOString();
  }
  if (elements.inventoryMoveLiveDate) {
    elements.inventoryMoveLiveDate.textContent = formatLongDate(now);
  }
  if (elements.inventoryMoveLiveTime) {
    elements.inventoryMoveLiveTime.textContent = toTimeKeyWithSeconds(now);
    elements.inventoryMoveLiveTime.dateTime = now.toISOString();
  }
}

async function requestApi(action, payload = {}, options = {}) {
  if (window.SeungjinCommonShipping) {
    payload = await window.SeungjinCommonShipping.prepare(action, payload, requestApi);
  }
  if (action === "login" && window.SeungjinDataGateway?.enabled) {
    const result = await window.SeungjinDataGateway.login(payload);
    return options.unwrap === false ? result : result.data;
  }

  if (window.SeungjinDataGateway?.canMutate(action)) {
    try {
      const data = await window.SeungjinDataGateway.requestMutation(action, payload);
      return options.unwrap === false ? { ok: true, data } : data;
    } catch (error) {
      if (error?.status === 401) {
        logout();
      }
      throw error;
    }
  }

  if (window.SeungjinDataGateway?.canRead(action)) {
    try {
      const data = await window.SeungjinDataGateway.requestRead(action, payload);
      return options.unwrap === false ? { ok: true, data } : data;
    } catch (error) {
      if (error?.status === 401) {
        logout();
      }
      throw error;
    }
  }

  const result = await window.SeungjinHttp.request(API_URL, {
    method: "POST",
    body: JSON.stringify({ action, payload }),
    readOnly: action.startsWith("get"),
    timeoutMs: 65000
  });

  window.SeungjinDataGateway?.refreshForMutation(action)?.catch((error) => {
    console.warn(`Supabase ${action} 후속 동기화에 실패했습니다.`, error);
  });
  return options.unwrap === false ? result : result.data;
}

function readSavedSession(loginPreferences = {}) {
  try {
    const session = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
    if (session) {
      if (loginPreferences.autoLogin) {
        localStorage.setItem(PERSISTENT_SESSION_KEY, JSON.stringify(session));
      }
      if (typeof RESUME_SESSION_KEY === "string") {
        localStorage.setItem(RESUME_SESSION_KEY, JSON.stringify(session));
      }
      return session;
    }

    if (loginPreferences.autoLogin) {
      const persistentSession = JSON.parse(localStorage.getItem(PERSISTENT_SESSION_KEY) || "null");
      if (persistentSession) {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(persistentSession));
        return persistentSession;
      }
    }

    if (typeof RESUME_SESSION_KEY === "string") {
      const resumedSession = JSON.parse(localStorage.getItem(RESUME_SESSION_KEY) || "null");
      if (resumedSession) {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(resumedSession));
        return resumedSession;
      }
    }

    return null;
  } catch (error) {
    return null;
  }
}

function saveSession(user) {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(user));
    if (typeof RESUME_SESSION_KEY === "string") {
      localStorage.setItem(RESUME_SESSION_KEY, JSON.stringify(user));
    }
    if (elements.autoLogin?.checked) {
      localStorage.setItem(PERSISTENT_SESSION_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(PERSISTENT_SESSION_KEY);
    }
  } catch (error) {
    // Private browsing or device policy can block persistent storage.
  }
}

function readLoginPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(LOGIN_PREFERENCES_KEY) || "null");
    return saved && typeof saved === "object" ? saved : {};
  } catch (error) {
    return {};
  }
}

function restoreLoginPreferences() {
  const saved = readLoginPreferences();
  const preferences = {
    saveAccount: saved.saveAccount === true,
    savePassword: saved.saveAccount === true && saved.savePassword === true,
    autoLogin: saved.saveAccount === true && saved.savePassword === true && saved.autoLogin === true,
    accountId: saved.saveAccount === true ? String(saved.accountId || "") : "",
    password: saved.saveAccount === true && saved.savePassword === true ? String(saved.password || "") : ""
  };

  elements.saveAccount.checked = preferences.saveAccount;
  elements.savePassword.checked = preferences.savePassword;
  elements.autoLogin.checked = preferences.autoLogin;
  elements.accountId.value = preferences.accountId;
  elements.password.value = preferences.password;
  return preferences;
}

function saveLoginPreferences(credentials = null) {
  const previous = readLoginPreferences();
  const saveAccount = elements.saveAccount?.checked === true;
  const savePassword = saveAccount && elements.savePassword?.checked === true;
  const autoLogin = savePassword && elements.autoLogin?.checked === true;
  const accountId = credentials?.accountId ?? previous.accountId ?? "";
  const password = credentials?.password ?? previous.password ?? "";

  const preferences = {
    saveAccount,
    savePassword,
    autoLogin,
    accountId: saveAccount ? accountId : "",
    password: savePassword ? password : ""
  };

  try {
    localStorage.setItem(LOGIN_PREFERENCES_KEY, JSON.stringify(preferences));
    if (!autoLogin) {
      localStorage.removeItem(PERSISTENT_SESSION_KEY);
    }
  } catch (error) {
    // Private browsing or device policy can block persistent storage.
  }
}

function expandMobileDashboard(data) {
  if (!Array.isArray(data?.rows)) return [];
  if (!["mobile-box-table-v1", "inventory-box-table-v1"].includes(data.format)) return data.rows;
  if (!Array.isArray(data.boxTable)) throw new Error("재고 응답을 다시 확인해주세요.");
  return data.rows.map(source => {
    const row = {...source};
    for (const field of ["allShippingBoxes", "activeShippingBoxes", "shippedShippingBoxes"]) {
      if (!Array.isArray(source[field])) continue;
      row[field] = source[field].map(index => {
        if (!Number.isInteger(index) || index < 0 || !data.boxTable[index]) throw new Error("재고 응답을 다시 확인해주세요.");
        return data.boxTable[index];
      });
    }
    return row;
  });
}

function getMobileCacheUserKey() {
  return String(state.user?.accountId || state.user?.name || "").trim();
}

async function restoreCachedDashboard() {
  const currentUser = state.user;
  const revision = state.shippingMutationRevision || 0;
  const loadedAt = state.dashboardLoadedAt;
  try {
    const cached = await globalThis.SeungjinMobileCache?.read(`${DASHBOARD_CACHE_KEY}:${getMobileCacheUserKey()}`);
    if (state.user !== currentUser || revision !== (state.shippingMutationRevision || 0) || loadedAt !== state.dashboardLoadedAt) return false;
    const currentUserKey = getMobileCacheUserKey();
    const savedAt = Number(cached?.savedAt) || 0;
    const isExpired = !savedAt || Date.now() - savedAt > DASHBOARD_CACHE_MAX_AGE_MS;
    const isDifferentUser = cached?.userKey && currentUserKey && cached.userKey !== currentUserKey;
    if (!Array.isArray(cached?.dashboard?.rows) || isExpired || isDifferentUser) {
      if (cached) {
        void globalThis.SeungjinMobileCache?.remove(`${DASHBOARD_CACHE_KEY}:${getMobileCacheUserKey()}`);
      }
      return false;
    }

    state.dashboard = expandMobileDashboard(cached.dashboard);
    const { format, boxTable, ...dashboard } = cached.dashboard;
    state.dashboardSnapshot = dashboard.summary ? {...dashboard,stateVersion:getDashboardStateVersion(cached.stateVersion),rows:state.dashboard} : null;
    state.dashboardLoadedAt = savedAt;
    state.dashboardStateVersion = getDashboardStateVersion(cached.stateVersion);
    dashboardQrIndex = null;
    syncPendingShippingRowsFromDashboard();
    syncScannedMoveRowsFromDashboard();
    return true;
  } catch (error) {
    return false;
  }
}

function getDashboardStateVersion(value) {
  if (value === null || value === undefined || value === "") return null;
  const version = Number(value);
  return Number.isSafeInteger(version) && version >= 0 ? version : null;
}

function saveDashboardCache(dashboard) {
  if (!dashboard) return;
  void globalThis.SeungjinMobileCache?.write(`${DASHBOARD_CACHE_KEY}:${getMobileCacheUserKey()}`, {
    userKey: getMobileCacheUserKey(),
    savedAt: state.dashboardLoadedAt || Date.now(),
    stateVersion: state.dashboardStateVersion,
    dashboard
  });
  // Remove snapshots left by older versions after the new read succeeds.
  try { localStorage.removeItem(DASHBOARD_CACHE_KEY); } catch (error) {}
}

function clearPersistentMobileData() {
  void globalThis.SeungjinMobileCache?.remove(`${DASHBOARD_CACHE_KEY}:${getMobileCacheUserKey()}`);
  try {
    localStorage.removeItem(PERSISTENT_MOVE_ROWS_KEY);
  } catch (error) {
    // Private browsing or device policy can block persistent storage.
  }
  try {
    localStorage.removeItem(DASHBOARD_CACHE_KEY);
    localStorage.removeItem(PERSISTENT_SCANNED_ROWS_KEY);
  } catch (error) {
    // Private browsing or device policy can block persistent storage.
  }
}

function readSavedScannedRows() {
  try {
    const rows = JSON.parse(sessionStorage.getItem(SCANNED_ROWS_KEY) || "[]");
    if (Array.isArray(rows) && rows.length) {
      const compactRows = rows.map(compactScannedBoxRow);
      sessionStorage.setItem(SCANNED_ROWS_KEY, JSON.stringify(compactRows));
      return compactRows;
    }

    const persistent = JSON.parse(localStorage.getItem(PERSISTENT_SCANNED_ROWS_KEY) || "null");
    const currentUserKey = getMobileCacheUserKey();
    if (!Array.isArray(persistent?.rows)
      || (persistent.userKey && currentUserKey && persistent.userKey !== currentUserKey)) {
      return [];
    }

    const compactRows = persistent.rows.map(compactScannedBoxRow);
    if (compactRows.length) {
      sessionStorage.setItem(SCANNED_ROWS_KEY, JSON.stringify(compactRows));
    }
    return compactRows;
  } catch (error) {
    return [];
  }
}

function saveScannedShippingRows() {
  try {
    if (!state.scannedShippingRows.length) {
      sessionStorage.removeItem(SCANNED_ROWS_KEY);
      localStorage.removeItem(PERSISTENT_SCANNED_ROWS_KEY);
      return;
    }
    const compactRows = state.scannedShippingRows.map(compactScannedBoxRow);
    sessionStorage.setItem(SCANNED_ROWS_KEY, JSON.stringify(compactRows));
    localStorage.setItem(PERSISTENT_SCANNED_ROWS_KEY, JSON.stringify({
      userKey: getMobileCacheUserKey(),
      rows: compactRows
    }));
  } catch (error) {
    console.warn("Failed to save scanned shipping rows.", error);
  }
}

function readSavedMoveRows() {
  let rows = null;
  try {
    const savedRows = JSON.parse(sessionStorage.getItem(MOVE_ROWS_KEY) || "[]");
    if (Array.isArray(savedRows) && savedRows.length) {
      rows = savedRows;
    }
  } catch (error) {
    // A missing or unavailable tab session must not hide the persistent draft.
  }

  if (!rows) {
    try {
      const persistent = JSON.parse(localStorage.getItem(PERSISTENT_MOVE_ROWS_KEY) || "null");
      if (!Array.isArray(persistent?.rows) || persistent.userKey !== getMobileCacheUserKey()) {
        return [];
      }
      rows = persistent.rows;
    } catch (error) {
      return [];
    }
  }

  const compactRows = rows.filter((row) => row && typeof row === "object").map(compactInventoryMoveRow);
  // Also migrate scans already saved by the previous session-only version.
  saveScannedMoveRows(compactRows);
  return compactRows;
}

function saveScannedMoveRows(rows = state.scannedMoveRows) {
  const compactRows = rows.map(compactInventoryMoveRow);
  try {
    if (compactRows.length) {
      sessionStorage.setItem(MOVE_ROWS_KEY, JSON.stringify(compactRows));
    } else {
      sessionStorage.removeItem(MOVE_ROWS_KEY);
    }
  } catch (error) {
    console.warn("Failed to save inventory move session rows.", error);
  }

  try {
    if (compactRows.length) {
      localStorage.setItem(PERSISTENT_MOVE_ROWS_KEY, JSON.stringify({
        userKey: getMobileCacheUserKey(),
        rows: compactRows
      }));
    } else {
      localStorage.removeItem(PERSISTENT_MOVE_ROWS_KEY);
    }
  } catch (error) {
    console.warn("Failed to save persistent inventory move rows.", error);
  }
}

function compactInventoryMoveRow(row) {
  const compactRow = compactScannedBoxRow(row);
  const scannedBox = compactRow.scannedBox;

  return {
    ...compactRow,
    inventorySurveyId: row?.inventorySurveyId || "",
    moveCurrentStorage: row?.moveCurrentStorage || scannedBox.storage || row?.storage || "미지정",
    targetStorage: row?.targetStorageConfirmed === true ? row.targetStorage : "",
    targetStorageConfirmed: row?.targetStorageConfirmed === true
  };
}

function compactScannedBoxRow(row) {
  const box = getScannedBox(row) || {};
  const scannedBox = {
    boxId: box.boxId || box.id || box.qrId || row?.scannedBoxId || "",
    number: box.number || box.sequence || row?.scannedBoxNumber || "",
    status: box.status || "",
    rawStatus: box.rawStatus || "",
    commonContainerSource: box.commonContainerSource === true,
    repacked: Boolean(box.repacked || box.repackHistory?.length),
    sourceBoxId: box.sourceBoxId || "",
    storage: box.storage || row?.moveCurrentStorage || row?.storage || "",
    currentQuantity: box.currentQuantity ?? "",
    quantity: box.quantity ?? "",
    originalQuantity: box.originalQuantity || "",
    totalQuantity: box.totalQuantity || "",
    boxQuantity: box.boxQuantity || ""
  };

  return {
    managementId: row?.managementId || "",
    productId: row?.productId || "",
    clientName: row?.clientName || "",
    productName: row?.productName || "",
    batch: row?.batch || "",
    finalProcess: row?.finalProcess || "",
    storage: row?.storage || scannedBox.storage || "",
    stockStatus: row?.stockStatus || "",
    processStatus: row?.processStatus || "",
    inboundDate: row?.inboundDate || "",
    boxQuantity: row?.boxQuantity || "",
    currentBoxCount: row?.currentBoxCount || "",
    boxTotalCount: row?.boxTotalCount || "",
    totalBoxCount: row?.totalBoxCount || "",
    currentTotalQuantity: row?.currentTotalQuantity || "",
    trayQuantity: row?.trayQuantity || "",
    registrant: row?.registrant || "",
    registeredAt: row?.registeredAt || "",
    inspector: row?.inspector || "",
    scannedBox,
    scannedBoxId: scannedBox.boxId,
    scannedBoxNumber: scannedBox.number,
    scannedQrValue: row?.scannedQrValue || "",
    syncedFromPending: row?.syncedFromPending === true,
    scannedQuantityEdited: row?.scannedQuantityEdited === true,
    scannedServerQuantity: Number(row?.scannedServerQuantity) || 0
  };
}

function syncScannedMoveRowsFromDashboard() {
  if (!state.scannedMoveRows.length || !state.dashboard.length) {
    return;
  }

  state.scannedMoveRows = state.scannedMoveRows.map((savedRow) => {
    const match = findSavedMoveRowInDashboard(savedRow);
    if (!match) {
      return compactInventoryMoveRow(savedRow);
    }

    const refreshedRow = buildInventoryMoveItem(match.row, match.box, {
      boxId: normalizeScanValue(match.box?.boxId || match.box?.id || match.box?.qrId || savedRow.scannedBoxId),
      managementId: normalizeScanValue(match.row.managementId),
      productId: normalizeScanValue(match.row.productId),
      boxNumber: String(match.box?.number || match.box?.sequence || savedRow.scannedBoxNumber || "").trim()
    }, savedRow.scannedQrValue || "");
    const savedTarget = savedRow.targetStorageConfirmed === true
      ? normalizeDisplay(savedRow.targetStorage || "")
      : "-";
    refreshedRow.targetStorage = savedTarget !== "-" ? savedTarget : "";
    refreshedRow.targetStorageConfirmed = Boolean(refreshedRow.targetStorage);
    return refreshedRow;
  });

  saveScannedMoveRows();
}

function findSavedMoveRowInDashboard(savedRow) {
  const managementId = normalizeScanValue(savedRow?.managementId);
  const productId = normalizeScanValue(savedRow?.productId);
  const productName = normalizeScanValue(savedRow?.productName);
  const clientName = normalizeScanValue(savedRow?.clientName);
  const parsed = {
    boxId: normalizeScanValue(savedRow?.scannedBoxId || savedRow?.scannedBox?.boxId),
    boxNumber: String(savedRow?.scannedBoxNumber || savedRow?.scannedBox?.number || "").trim()
  };

  const candidates = state.dashboard.filter((row) => {
    if (managementId && normalizeScanValue(row?.managementId) !== managementId) {
      return false;
    }
    if (productId && normalizeScanValue(row?.productId) !== productId) {
      return false;
    }
    if (!managementId && !productId) {
      return normalizeScanValue(row?.productName) === productName
        && (!clientName || normalizeScanValue(row?.clientName) === clientName);
    }
    return true;
  });

  for (const row of candidates) {
    const box = findMatchedBox(getKnownBoxes(row), parsed);
    if (box) {
      return { row, box };
    }
  }

  return null;
}

function setLoginMessage(message, type = "error") {
  const loginU403 = getMobileLoginU403();
  if (loginU403) {
    if (!message) {
      loginU403.clearMessage();
      elements.loginForm?.classList.remove("has-login-error");
      return;
    }
    if (type === "info") {
      loginU403.setInfo(message);
      elements.loginForm?.classList.remove("has-login-error");
      return;
    }
    if (type === "success") {
      loginU403.setSuccess(message);
      elements.loginForm?.classList.remove("has-login-error");
      return;
    }
    const missingAccount = !elements.accountId?.value.trim();
    const missingPassword = !elements.password?.value.trim();
    const target = missingAccount && missingPassword
      ? "both"
      : missingAccount
        ? "account"
        : missingPassword
          ? "password"
          : (/직원번호|아이디|계정/.test(message) && !/비밀번호/.test(message) ? "account" : "password");
    loginU403.setError(message, target);
    elements.loginForm?.classList.add("has-login-error");
    return;
  }

  elements.loginMessage.textContent = message;
  elements.loginMessage.classList.toggle("success", type === "success");
  elements.loginMessage.classList.toggle("info", type === "info");
  elements.loginMessage.classList.toggle("error", Boolean(message) && type === "error");

  if (!message || type !== "error") {
    elements.loginForm?.classList.remove("has-login-error");
    return;
  }

  const missingAccount = !elements.accountId?.value.trim();
  const missingPassword = !elements.password?.value.trim();
  elements.accountId?.closest(".field-control")?.classList.toggle("is-invalid", missingAccount);
  elements.password?.closest(".field-control")?.classList.toggle("is-invalid", missingPassword);
  elements.accountId?.setAttribute("aria-invalid", String(missingAccount));
  elements.password?.setAttribute("aria-invalid", String(missingPassword));

  elements.loginForm?.classList.remove("has-login-error");
  void elements.loginForm?.offsetWidth;
  elements.loginForm?.classList.add("has-login-error");
}

function syncLoginFieldStates() {
  getMobileLoginU403()?.sync();
  [elements.accountId, elements.password].forEach((input) => {
    if (!input) {
      return;
    }

    const fieldControl = input.closest(".field-control");
    const hasValue = Boolean(input.value.trim());
    fieldControl?.classList.toggle("is-filled", hasValue);
    if (hasValue) {
      fieldControl?.classList.remove("is-invalid");
      input.setAttribute("aria-invalid", "false");
    }
  });

  if (elements.accountId?.value.trim() && elements.password?.value.trim()
    && elements.loginMessage?.classList.contains("error")) {
    elements.loginMessage.textContent = "";
    elements.loginMessage.classList.remove("error");
    elements.loginForm?.classList.remove("has-login-error");
  }
}

function showToast(message, options) {
  window.SeungjinToast.show(elements.toast, message, options);
}

function getShippingKey(item) {
  if (item?.productGroupKey) {
    return item.productGroupKey;
  }

  const boxKey = getScannedBoxKey(item);
  return [
    item.managementId,
    item.productId,
    item.storage,
    item.productName,
    boxKey
  ].map((value) => String(value || "").replace(/\s+/g, "_")).join("__");
}

function getShippingProductGroupKey(item) {
  return [
    item.managementId,
    item.productId,
    item.storage,
    item.productName,
    item.batch,
    item.finalProcess
  ].map((value) => normalizeScanValue(value) || "-").join("__");
}

function getShippingDisplayGroupKey(item) {
  const productIdentity = normalizeScanValue(item?.productId)
    || normalizeScanValue(item?.productName)
    || "-";

  return [
    item?.clientName,
    productIdentity,
    item?.productName,
    item?.finalProcess
  ].map((value) => normalizeScanValue(value) || "-").join("__");
}

function getScannedBox(item) {
  if (item?.scannedBox) {
    return item.scannedBox;
  }

  if (item?.scannedBoxId || item?.scannedBoxNumber) {
    return {
      boxId: item.scannedBoxId || "",
      number: item.scannedBoxNumber || "",
      status: ""
    };
  }

  return null;
}

function isCompletedShippingItem(item) {
  const box = getScannedBox(item);
  const status = normalizeText(box?.rawStatus || box?.status || item?.stockStatus || item?.processStatus);
  if (status.includes("출고완료")) {
    return true;
  }

  const scannedBoxId = normalizeScanValue(item?.scannedBoxId || box?.boxId);
  const scannedBoxNumber = String(item?.scannedBoxNumber || box?.number || box?.sequence || "").trim();
  const shippedBoxes = Array.isArray(item?.shippedShippingBoxes) ? item.shippedShippingBoxes : [];
  return shippedBoxes.some((shippedBox) => {
    const shippedBoxId = normalizeScanValue(shippedBox?.boxId || shippedBox?.id || shippedBox?.qrId);
    const shippedBoxNumber = String(shippedBox?.number || shippedBox?.sequence || "").trim();
    return (scannedBoxId && shippedBoxId === scannedBoxId)
      || (scannedBoxNumber && shippedBoxNumber === scannedBoxNumber);
  });
}

function getScannedBoxKey(item) {
  const box = getScannedBox(item);
  return normalizeScanValue(
    item?.scannedBoxId ||
    box?.boxId ||
    item?.scannedBoxNumber ||
    box?.number ||
    item?.scannedQrValue ||
    ""
  );
}

function getScannedBoxLabel(item) {
  const box = getScannedBox(item);
  const boxNumber = normalizeDisplay(item?.scannedBoxNumber || box?.number || box?.sequence || "");
  if (boxNumber !== "-") {
    return `${boxNumber}번 박스`;
  }

  const boxId = normalizeDisplay(item?.scannedBoxId || box?.boxId || "");
  return boxId !== "-" ? `박스 ${boxId}` : "";
}

function getSelectedBoxNumbers(item) {
  if (Array.isArray(item?.scannedItems)) {
    return item.scannedItems
      .flatMap((row) => getSelectedBoxNumbers(row))
      .filter(Boolean);
  }

  const scannedBox = getScannedBox(item);
  if (scannedBox) {
    const boxNumber = String(scannedBox.number || scannedBox.sequence || item?.scannedBoxNumber || "").trim();
    return boxNumber ? [boxNumber] : [];
  }

  return getKnownBoxes(item)
    .filter((box) => !normalizeText(box.status).includes("출고완료"))
    .map((box) => String(box.number || box.sequence || "").trim())
    .filter(Boolean);
}

function getSelectedBoxIds(item, selectedBoxes = []) {
  if (Array.isArray(item?.scannedItems)) {
    const seen = new Set();
    return item.scannedItems
      .flatMap((row) => getSelectedBoxIds(row, selectedBoxes))
      .filter((boxId) => {
        const normalizedBoxId = normalizeScanValue(boxId);
        if (!boxId || seen.has(normalizedBoxId)) {
          return false;
        }
        seen.add(normalizedBoxId);
        return true;
      });
  }

  const selectedSet = new Set(selectedBoxes.map((boxNumber) => String(boxNumber).trim()).filter(Boolean));
  const scannedBox = getScannedBox(item);
  const candidates = [
    scannedBox,
    ...getKnownBoxes(item)
  ].filter(Boolean);
  const seen = new Set();

  return candidates.reduce((boxIds, box) => {
    const number = String(box.number || box.sequence || item?.scannedBoxNumber || "").trim();
    if (selectedSet.size && (!number || !selectedSet.has(number))) {
      return boxIds;
    }

    const boxId = String(
      box?.boxId ||
      box?.id ||
      box?.qrId ||
      (box === scannedBox ? item?.scannedBoxId : "")
    ).trim();
    const normalizedBoxId = normalizeScanValue(boxId);
    if (!boxId || seen.has(normalizedBoxId)) {
      return boxIds;
    }

    seen.add(normalizedBoxId);
    boxIds.push(boxId);
    return boxIds;
  }, []);
}

function getSelectedBoxQuantities(item, selectedBoxes = []) {
  if (Array.isArray(item?.scannedItems)) {
    return item.scannedItems.reduce((quantities, row) => {
      return Object.assign(quantities, getSelectedBoxQuantities(row, selectedBoxes));
    }, {});
  }

  const quantities = {};
  const selectedSet = new Set(selectedBoxes.map((boxNumber) => String(boxNumber).trim()).filter(Boolean));
  const scannedBox = getScannedBox(item);
  const candidates = scannedBox ? [scannedBox] : getKnownBoxes(item);

  candidates.forEach((box) => {
    const number = String(box.number || box.sequence || item?.scannedBoxNumber || "").trim();
    if (!number || !selectedSet.has(number)) {
      return;
    }

    const quantity = getBoxCurrentQuantity(box, item);
    if (quantity) {
      quantities[number] = quantity;
    }
  });

  if (scannedBox && !Object.keys(quantities).length && selectedBoxes.length === 1) {
    const quantity = getBoxCurrentQuantity(scannedBox, item);
    if (quantity) {
      quantities[selectedBoxes[0]] = quantity;
    }
  }

  return quantities;
}

function getSelectedExpectedBoxQuantities(item, selectedBoxes = []) {
  if (Array.isArray(item?.scannedItems)) {
    return item.scannedItems.reduce((quantities, row) => {
      return Object.assign(quantities, getSelectedExpectedBoxQuantities(row, selectedBoxes));
    }, {});
  }

  if (item?.scannedQuantityEdited !== true) {
    return {};
  }

  const expectedQuantity = parseNumber(item?.scannedServerQuantity);
  if (!expectedQuantity) {
    return {};
  }

  const selectedSet = new Set(selectedBoxes.map((boxNumber) => String(boxNumber).trim()).filter(Boolean));
  const scannedBox = getScannedBox(item);
  const number = String(scannedBox?.number || scannedBox?.sequence || item?.scannedBoxNumber || "").trim();
  if (number && selectedSet.has(number)) {
    return { [number]: expectedQuantity };
  }
  if (selectedBoxes.length === 1) {
    return { [selectedBoxes[0]]: expectedQuantity };
  }
  return {};
}

function getBoxTotalQuantity(box, item) {
  return parseNumber(
    box?.originalQuantity ||
    box?.totalQuantity ||
    box?.boxQuantity ||
    box?.quantity ||
    item?.currentTotalQuantity
  );
}

function getBoxCurrentQuantity(box, item) {
  return parseNumber(
    box?.currentQuantity ||
    box?.quantity ||
    item?.currentTotalQuantity
  );
}

function canUseVibration() {
  return typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
}

function primeScanFeedback() {
  triggerScanFeedback(1, { visual: false });
}

function triggerScanFeedback(pattern = SCAN_SUCCESS_VIBRATION, options = {}) {
  if (options.visual !== false) {
    pulseScannerFeedback();
  }

  if (!canUseVibration()) {
    return false;
  }

  try {
    return navigator.vibrate(pattern) === true;
  } catch (error) {
    return false;
  }
}

function pulseScannerFeedback() {
  if (!elements.scannerScreen || elements.scannerScreen.hidden) {
    return;
  }

  elements.scannerScreen.classList.remove("is-scan-feedback");
  void elements.scannerScreen.offsetWidth;
  elements.scannerScreen.classList.add("is-scan-feedback");
  window.clearTimeout(pulseScannerFeedback.timer);
  pulseScannerFeedback.timer = window.setTimeout(() => {
    elements.scannerScreen?.classList.remove("is-scan-feedback");
  }, 420);
}

function getActiveBoxes(item) {
  const boxes = Array.isArray(item.activeShippingBoxes) ? item.activeShippingBoxes : [];
  return boxes.filter((box) => {
    const status = normalizeText(box.status);
    return status.includes("출고대기");
  });
}

function getMovableBoxes(item) {
  return getKnownBoxes(item).filter((box) => {
    const status = normalizeText(box?.status);
    const quantity = getBoxCurrentQuantity(box, item);
    return quantity > 0 && !/출고완료|폐기|입고취소/.test(status);
  });
}

function isManualShippingBoxAvailable(box, item) {
  const status = normalizeScanValue(box?.rawStatus || box?.status);
  return !/출고완료|폐기|입고취소/.test(status) && getBoxCurrentQuantity(box, item) > 0;
}

function hasManualShippingBoxes(item) {
  const itemStatuses = [item?.stockStatus, item?.processStatus]
    .map(normalizeScanValue)
    .filter(Boolean);
  if (itemStatuses.some((status) => /출고완료|폐기/.test(status))) {
    return false;
  }

  return getKnownBoxes(item).some((box) => isManualShippingBoxAvailable(box, item));
}

function getKnownBoxes(item) {
  const sources = [
    item?.activeShippingBoxes,
    item?.allShippingBoxes,
    item?.shippedShippingBoxes,
    item?.boxes
  ];
  const seen = new Set();
  const merged = [];

  sources.forEach((boxes) => {
    if (!Array.isArray(boxes)) {
      return;
    }

    boxes.forEach((box) => {
      const key = [
        box?.boxId,
        box?.number,
        box?.sequence,
        box?.status,
        box?.quantity
      ].map((value) => String(value || "")).join("|");

      if (seen.has(key)) {
        return;
      }

      seen.add(key);
      merged.push(box);
    });
  });

  return merged;
}

function getInventoryMoveKey(item) {
  if (item?.productGroupKey) {
    return item.productGroupKey;
  }

  return [
    item?.managementId,
    item?.productId,
    getInventoryMoveCurrentStorage(item),
    item?.productName,
    getScannedBoxKey(item)
  ].map((value) => String(value || "").replace(/\s+/g, "_")).join("__");
}

function getInventoryMoveProductGroupKey(item) {
  return [
    item?.managementId,
    item?.productId,
    item?.clientName,
    item?.productName,
    item?.batch,
    item?.finalProcess,
    getInventoryMoveCurrentStorage(item)
  ].map((value) => normalizeScanValue(value) || "-").join("__");
}

function findInventoryMoveGroupByKey(key) {
  return groupScannedInventoryMoveRows(state.scannedMoveRows)
    .find((group) => getInventoryMoveKey(group) === key);
}

function updateInventoryMoveGroupStorage(key, targetStorage) {
  let changed = false;
  state.scannedMoveRows.forEach((row) => {
    if (getInventoryMoveProductGroupKey(row) !== key && getInventoryMoveKey(row) !== key) {
      return;
    }

    row.targetStorage = targetStorage;
    row.targetStorageConfirmed = true;
    changed = true;
  });

  return changed;
}

function getInventoryMoveCurrentStorage(item) {
  const box = getScannedBox(item);
  return normalizeDisplay(item?.moveCurrentStorage || box?.storage || item?.storage || "미지정");
}

function isInventoryMoveTargetReady(item) {
  const targetStorage = item?.targetStorageConfirmed === true ? normalizeDisplay(item.targetStorage) : "-";
  return Boolean(targetStorage && targetStorage !== "-");
}

function getInventoryMoveAllBoxNumbers(item) {
  const currentStorage = normalizeScanValue(getInventoryMoveCurrentStorage(item));
  return getMovableBoxes(item)
    .filter((box) => normalizeScanValue(box?.storage || item?.storage || "미지정") === currentStorage)
    .map((box) => String(box?.number || box?.sequence || "").trim())
    .filter(Boolean);
}

function removeScannedMoveRow(index) {
  if (!Number.isInteger(index) || index < 0 || index >= state.scannedMoveRows.length) {
    return;
  }

  state.scannedMoveRows.splice(index, 1);
  saveScannedMoveRows();
  state.scannerViewDirty = true;
  renderScannerScannedList();
  updateScannerActionLabels();
  triggerScanFeedback(SCAN_DUPLICATE_VIBRATION);
  showToast("스캔 목록에서 삭제했습니다.");
}

function confirmRemoveScannedMoveGroup(key) {
  if (!key) {
    return;
  }

  const item = findInventoryMoveGroupByKey(key) || state.scannedMoveRows.find((row) => getInventoryMoveKey(row) === key);
  if (!item) {
    return;
  }

  const scannedBoxCount = parseNumber(item.scannedBoxCount) || getSelectedBoxNumbers(item).length || 1;
  openCallbackConfirm({
    eyebrow: "재고 수정",
    icon: "ti-trash",
    tone: "danger",
    title: "수정 목록에서 삭제",
    message: "스캔한 박스를 재고 수정 목록에서만 제거합니다. 실제 재고는 변경되지 않습니다.",
    subject: normalizeDisplay(item.productName),
    subjectLabel: "삭제 대상",
    meta: [`${formatNumber(scannedBoxCount)}박스`],
    acceptLabel: "목록에서 삭제",
    onConfirm: () => removeScannedMoveGroup(key)
  });
}

function removeScannedMoveGroup(key) {
  if (!key) {
    return;
  }

  const previousCount = state.scannedMoveRows.length;
  state.scannedMoveRows = state.scannedMoveRows.filter((row) => {
    return getInventoryMoveProductGroupKey(row) !== key && getInventoryMoveKey(row) !== key;
  });
  if (state.scannedMoveRows.length === previousCount) {
    return;
  }

  saveScannedMoveRows();
  state.scannerViewDirty = true;
  renderScannerScannedList();
  updateScannerActionLabels();
  triggerScanFeedback(SCAN_DUPLICATE_VIBRATION);
  showToast("재고 수정 목록에서 삭제했습니다.");
}

function removeMovedInventoryGroup(item) {
  const managementId = normalizeScanValue(item?.managementId);
  const productId = normalizeScanValue(item?.productId);
  const productName = normalizeScanValue(item?.productName);
  const storage = normalizeScanValue(getInventoryMoveCurrentStorage(item));

  state.scannedMoveRows = state.scannedMoveRows.filter((row) => {
    return !(
      normalizeScanValue(row.managementId) === managementId
      && normalizeScanValue(row.productId) === productId
      && normalizeScanValue(row.productName) === productName
      && normalizeScanValue(getInventoryMoveCurrentStorage(row)) === storage
    );
  });
  saveScannedMoveRows();
}

function sumBoxQuantity(boxes) {
  return boxes.reduce((sum, box) => sum + parseNumber(box.quantity), 0);
}

function normalizeText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function normalizeDisplay(value) {
  const text = normalizeText(value);
  return text && text !== "-" ? text : "-";
}

function getClientToneClass(clientName) {
  const key = String(clientName || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\(주\)|㈜|주식회사/g, "")
    .replace(/[^0-9a-z가-힣]/g, "");
  if (!key) {
    return "client-tone-unassigned";
  }

  if (CLIENT_TONE_BY_KEY[key]) {
    return CLIENT_TONE_BY_KEY[key];
  }

  let hash = 0;
  for (const character of key) {
    hash = ((hash * 31) + character.codePointAt(0)) >>> 0;
  }
  return CLIENT_TONE_CLASS_NAMES[hash % CLIENT_TONE_CLASS_NAMES.length];
}

function syncClientToneClass(element, clientName, options = {}) {
  if (!element) {
    return;
  }

  Array.from(element.classList)
    .filter((className) => className.startsWith("client-tone-"))
    .forEach((className) => element.classList.remove(className));

  if (!options.clear) {
    element.classList.add(getClientToneClass(clientName));
  }
}

function parseNumber(value) {
  const number = Number(String(value || "").replace(/[^0-9.-]/g, ""));
  return Number.isFinite(number) ? number : 0;
}

function formatNumber(value) {
  return parseNumber(value).toLocaleString("ko-KR");
}

function toDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function toTimeKey(date) {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function toTimeKeyWithSeconds(date) {
  return [
    String(date.getHours()).padStart(2, "0"),
    String(date.getMinutes()).padStart(2, "0"),
    String(date.getSeconds()).padStart(2, "0")
  ].join(":");
}

function toDateKeyFromValue(value) {
  const text = String(value || "").trim();
  if (!text || text === "-") {
    return "";
  }

  const matched = text.match(/(\d{4})[.\-/]\s*(\d{1,2})[.\-/]\s*(\d{1,2})/);
  if (!matched) {
    return "";
  }

  return [
    matched[1],
    matched[2].padStart(2, "0"),
    matched[3].padStart(2, "0")
  ].join("-");
}

function formatLongDate(date) {
  const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, "0")}.${String(date.getDate()).padStart(2, "0")} (${weekdays[date.getDay()]})`;
}

function formatManualShippingInboundDate(value) {
  const dateKey = toDateKeyFromValue(value);
  return dateKey ? dateKey.replace(/-/g, ".") : normalizeDisplay(value || "-");
}

function getLatestRegistrationDate(currentValue, candidateValue) {
  const current = normalizeText(currentValue);
  const candidate = normalizeText(candidateValue);

  if (!candidate) {
    return current;
  }

  if (!current) {
    return candidate;
  }

  const currentSortValue = getRegistrationDateSortValue(current);
  const candidateSortValue = getRegistrationDateSortValue(candidate);
  if (candidateSortValue === null) {
    return current;
  }

  return currentSortValue === null || candidateSortValue >= currentSortValue ? candidate : current;
}

function getRegistrationDateSortValue(value) {
  const text = normalizeText(value);
  const dateMatch = text.match(/(\d{4})[^\d]+(\d{1,2})[^\d]+(\d{1,2})/);
  if (!dateMatch) {
    return null;
  }

  const timeMatch = text.match(/(?:(오전|오후|am|pm)\s*)?(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/i);
  let hour = timeMatch ? Number(timeMatch[2]) : 0;
  const meridiem = String(timeMatch?.[1] || "").toLowerCase();
  if ((meridiem === "오후" || meridiem === "pm") && hour < 12) {
    hour += 12;
  } else if ((meridiem === "오전" || meridiem === "am") && hour === 12) {
    hour = 0;
  }

  return Date.UTC(
    Number(dateMatch[1]),
    Number(dateMatch[2]) - 1,
    Number(dateMatch[3]),
    hour,
    timeMatch ? Number(timeMatch[3]) : 0,
    timeMatch ? Number(timeMatch[4] || 0) : 0
  );
}

function formatRegistrationDate(value) {
  const dateKey = toDateKeyFromValue(value);
  return dateKey ? dateKey.replace(/-/g, ".") : normalizeDisplay(value || "-");
}

function normalizeScanValue(value) {
  return String(value || "").replace(/\s+/g, "").trim().toLowerCase();
}

function normalizeSearchText(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\u200B\uFEFF]+/g, "");
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
