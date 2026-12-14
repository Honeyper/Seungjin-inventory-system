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
  const { createCalendar, todayInSeoul, shiftDate, columnsFor, sortedRows, sortHeading,
    updateSortHeadings, nextSort } = window.SeungjinMovementPlanControls;
  const calendar = createCalendar(document.querySelector("#viewerDate"), selectDate);
  const status = document.querySelector("#viewerStatus");
  const refresh = document.querySelector("#viewerRefresh");
  const scale = document.querySelector("#viewerScale");
  const fullscreen = document.querySelector("#viewerFullscreen");
  const filters = [...view.querySelectorAll("[data-view]")];
  const panels = [...view.querySelectorAll("[data-plan]")];
  const scaleKey = `seungjinMovementViewerScale:${window.SEUNGJIN_CONFIG.ENV}:${session.accountId}`;
  const numbers = new Intl.NumberFormat("ko-KR");
  const sorting = {};
  let date = todayInSeoul();
  let requestSequence = 0;
  let visibleDataDate = "";
  let visibleRows;
  let visibleActualRows;
  let visibleEmptyMessage;

  function setStatus(message = "", error = false) {
    status.textContent = message;
    status.classList.toggle("is-error", error);
    status.hidden = !message;
  }

  function quantity(value, unit) {
    return value === "" || value == null ? "—" : `${numbers.format(Number(value))} ${unit}`;
  }

  function renderRows(rows, emptyMessage = "", actualRows) {
    visibleRows = rows;
    visibleActualRows = actualRows;
    visibleEmptyMessage = emptyMessage;
    panels.forEach(renderPanel);
  }

  function renderPanel(panel) {
    const direction = panel.dataset.plan;
    const inbound = direction === "inbound";
    const body = panel.querySelector("tbody");
    const items = sortedRows(visibleRows?.[direction] || [], sorting[direction]);
    body.replaceChildren();
    const actualRows = sortedRows((visibleActualRows?.[direction] || []).map(row => ({ ...row, confirmed: true })), sorting[direction]);
    const displayRows = [...items, ...actualRows];
    for (const [index, item] of displayRows.entries()) {
      if (index === items.length) {
        const heading = body.insertRow();
        heading.className = "viewer-actual-heading";
        const cell = document.createElement("th");
        cell.colSpan = inbound ? 7 : 6;
        cell.textContent = inbound ? "실제 입고 내역" : "실제 출고 내역";
        heading.append(cell);
      }
      const row = body.insertRow();
      const confirmation = item.confirmed ? item.confirmedBy || "완료" : "—";
      const fields = [
        [item.time || "—", "centered"],
        [item.productName || "—"],
        ...(inbound ? [[item.inboundCompany || "—"]] : []),
        [quantity(item.quantity, "EA"), "numeric"],
        [quantity(item.boxes, "box"), "numeric"],
        [confirmation, item.confirmed ? "centered checked" : "centered", item.confirmed ? "" : "미확인"],
        [item.note || "—"]
      ];
      fields.forEach(([value, className, label]) => {
        const cell = row.insertCell();
        cell.textContent = value;
        if (className) cell.className = className;
        if (label) cell.setAttribute("aria-label", label);
      });
    }
    if (!items.length && !actualRows.length && visibleEmptyMessage) {
      const empty = body.insertRow().insertCell();
      empty.colSpan = inbound ? 7 : 6;
      empty.className = "viewer-empty";
      empty.textContent = visibleEmptyMessage;
    }
  }

  function selectDate(value) {
    date = value;
    calendar.setDate(value);
    void load();
  }

  function leave() {
    sessionStorage.removeItem(sessionKey);
    location.replace("./index.html");
  }

  async function load() {
    const sequence = ++requestSequence;
    const selectedDate = date;
    if (visibleDataDate !== selectedDate) {
      panels.forEach(panel => panel.querySelector(".viewer-table-wrap").scrollTo(0, 0));
      renderRows(null);
    }
    setStatus("계획을 불러오는 중입니다.");
    refresh.disabled = true;
    try {
      const result = await gateway.requestRead("getMovementPlan", { date: selectedDate, includeActuals: true });
      if (sequence !== requestSequence) return;
      if (result?.date !== selectedDate || !Array.isArray(result.rows?.inbound) || !Array.isArray(result.rows?.outbound)) {
        throw new Error("입출고 계획 응답을 확인할 수 없습니다.");
      }
      renderRows(result.rows, "등록된 계획이나 실제 내역이 없습니다.", result.actualRows);
      visibleDataDate = selectedDate;
      if (result.actualRows) setStatus();
      else setStatus("실제 입출고 내역을 불러오지 못했습니다.", true);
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
  const headingClasses = { time: "centered", center: "centered", numeric: "numeric" };
  panels.forEach(panel => {
    const direction = panel.dataset.plan;
    const headings = panel.querySelector("thead tr");
    headings.innerHTML = columnsFor(direction).map(([key, label, align]) =>
      sortHeading(key, key === "quantity" ? "수량" : label, headingClasses[align])).join("");
    updateSortHeadings(panel);
    headings.addEventListener("click", event => {
      const button = event.target.closest("[data-sort-column]");
      if (!button) return;
      sorting[direction] = nextSort(sorting[direction], button.dataset.sortColumn);
      panel.querySelector(".viewer-table-wrap").scrollTop = 0;
      updateSortHeadings(panel, sorting[direction]);
      renderPanel(panel);
    });
  });
  view.querySelectorAll("[data-date-step]").forEach(button => button.addEventListener("click", () => {
    selectDate(shiftDate(date, Number(button.dataset.dateStep)));
  }));
  document.querySelector("#viewerToday").addEventListener("click", () => {
    selectDate(todayInSeoul());
  });
  refresh.addEventListener("click", load);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !refresh.disabled) void load();
  });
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

  view.hidden = false;
  selectDate(date);
})();
