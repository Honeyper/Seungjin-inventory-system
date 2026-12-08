(function initializeMovementPlanViewer() {
  const sessionKey = "seungjinAdminSession";
  const gateway = window.SeungjinDataGateway;
  let session;
  try {
    session = JSON.parse(sessionStorage.getItem(sessionKey));
  } catch {}
  if (session?.role !== "movement_plan_viewer" || !gateway?.enabled || !gateway.hasSession(session)) {
    location.replace("./index.html");
    return;
  }

  const view = document.querySelector("#movementViewer");
  const date = document.querySelector("#viewerDate");
  const status = document.querySelector("#viewerStatus");
  const refresh = document.querySelector("#viewerRefresh");
  const scale = document.querySelector("#viewerScale");
  const fullscreen = document.querySelector("#viewerFullscreen");
  const filters = [...view.querySelectorAll("[data-view]")];
  const panels = [...view.querySelectorAll("[data-plan]")];
  const scaleKey = `seungjinMovementViewerScale:${window.SEUNGJIN_CONFIG.ENV}:${session.accountId}`;
  const numbers = new Intl.NumberFormat("ko-KR");
  const seoulDay = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit"
  });
  let requestSequence = 0;
  let visibleDataDate = "";

  function today() {
    const fields = Object.fromEntries(seoulDay.formatToParts().map(({ type, value }) => [type, value]));
    return `${fields.year}-${fields.month}-${fields.day}`;
  }

  function setStatus(message = "", error = false) {
    status.textContent = message;
    status.classList.toggle("is-error", error);
    status.hidden = !message;
  }

  function quantity(value, unit) {
    return value === "" || value == null ? "—" : `${numbers.format(Number(value))} ${unit}`;
  }

  function renderRows(rows, emptyMessage = "") {
    panels.forEach(panel => {
      const direction = panel.dataset.plan;
      const inbound = direction === "inbound";
      const body = panel.querySelector("tbody");
      const items = rows?.[direction] || [];
      body.replaceChildren();
      for (const item of items) {
        const row = body.insertRow();
        const fields = [
          [item.time || "—", "centered"],
          [item.productName || "—"],
          ...(inbound ? [[item.inboundCompany || "—"]] : []),
          [quantity(item.quantity, "EA"), "numeric"],
          [quantity(item.boxes, "box"), "numeric"],
          [item.confirmed ? "✓" : "—", item.confirmed ? "centered confirmed checked" : "centered confirmed"],
          [item.note || "—"]
        ];
        fields.forEach(([value, className]) => {
          const cell = row.insertCell();
          cell.textContent = value;
          if (className) cell.className = className;
        });
        const confirmation = row.querySelector(".confirmed");
        if (item.confirmed) {
          const name = document.createElement("span");
          name.textContent = item.confirmedBy || "이름 미기록";
          confirmation.append(name);
          confirmation.setAttribute("aria-label", `확인됨, ${name.textContent}`);
        } else {
          confirmation.setAttribute("aria-label", "미확인");
        }
      }
      if (!items.length && emptyMessage) {
        const empty = body.insertRow().insertCell();
        empty.colSpan = inbound ? 7 : 6;
        empty.className = "viewer-empty";
        empty.textContent = emptyMessage;
      }
    });
  }

  function leave() {
    sessionStorage.removeItem(sessionKey);
    location.replace("./index.html");
  }

  async function load() {
    const sequence = ++requestSequence;
    const selectedDate = date.value;
    if (visibleDataDate !== selectedDate) renderRows(null);
    setStatus("계획을 불러오는 중입니다.");
    refresh.disabled = true;
    try {
      const result = await gateway.requestRead("getMovementPlan", { date: selectedDate });
      if (sequence !== requestSequence) return;
      if (result?.date !== selectedDate || !Array.isArray(result.rows?.inbound) || !Array.isArray(result.rows?.outbound)) {
        throw new Error("입출고 계획 응답을 확인할 수 없습니다.");
      }
      renderRows(result.rows, "등록된 계획이 없습니다.");
      visibleDataDate = selectedDate;
      setStatus();
    } catch (error) {
      if (sequence !== requestSequence) return;
      if ([401, 403].includes(error.status)) {
        leave();
        return;
      }
      setStatus(error.message || "계획을 불러오지 못했습니다. 다시 시도해 주세요.", true);
    } finally {
      if (sequence === requestSequence) refresh.disabled = false;
    }
  }

  function applyScale() {
    document.documentElement.style.setProperty("--viewer-scale", scale.value);
  }

  try {
    const saved = localStorage.getItem(scaleKey);
    if ([...scale.options].some(option => option.value === saved)) scale.value = saved;
  } catch {}
  applyScale();
  scale.addEventListener("change", () => {
    applyScale();
    try {
      localStorage.setItem(scaleKey, scale.value);
    } catch {}
  });

  filters.forEach(button => button.addEventListener("click", () => {
    const filter = button.dataset.view;
    filters.forEach(item => item.setAttribute("aria-pressed", String(item === button)));
    panels.forEach(panel => { panel.hidden = filter !== "all" && filter !== panel.dataset.plan; });
  }));
  view.querySelectorAll("[data-date-step]").forEach(button => button.addEventListener("click", () => {
    if (Number(button.dataset.dateStep) < 0) date.stepDown();
    else date.stepUp();
    void load();
  }));
  date.addEventListener("change", () => {
    if (date.value) void load();
    else date.value = visibleDataDate || today();
  });
  document.querySelector("#viewerToday").addEventListener("click", () => {
    date.value = today();
    void load();
  });
  refresh.addEventListener("click", load);
  document.querySelector("#viewerLogout").addEventListener("click", leave);

  fullscreen.hidden = !document.fullscreenEnabled;
  fullscreen.addEventListener("click", async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setStatus("이 브라우저에서 전체화면을 열 수 없습니다.", true);
    }
  });
  document.addEventListener("fullscreenchange", () => {
    fullscreen.textContent = document.fullscreenElement ? "전체화면 종료" : "전체화면";
  });

  date.value = today();
  view.hidden = false;
  void load();
})();
