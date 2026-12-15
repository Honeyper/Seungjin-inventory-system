(function () {
  const directions = { inbound: "입고 계획", outbound: "출고 계획" };
  const maxRows = 100;
  const quantityFields = new Set(["quantity", "boxes"]);
  const formatQuantity = value => value.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const printQuantity = (value, unit) => value === "" ? unit : `${formatQuantity(value)} ${unit}`;
  const { createCalendar, todayInSeoul: today, shiftDate, columnsFor, sortedRows, planTableRows, sortHeading,
    updateSortHeadings, nextSort } = window.SeungjinMovementPlanControls;
  const headingClasses = {
    time: "movement-plan-text-heading", text: "movement-plan-text-heading",
    numeric: "movement-plan-number-heading", center: "movement-plan-center-heading"
  };

  function create({ view, request, chooseProduct, getProductByCode, escape, storageKey, confirmingUser }) {
    const calendar = createCalendar(view.querySelector("#movementPlanDate"), value => void showDate(value));
    const tables = view.querySelector("#movementPlanTables");
    const status = view.querySelector("#movementPlanStatus");
    const save = view.querySelector("[data-movement-save]");
    const print = view.querySelector("[data-movement-print]");
    const refresh = view.querySelector("[data-movement-refresh]");
    const actualsStatus = view.querySelector("#movementActualsStatus");
    const printSheet = document.querySelector("#movementPlanPrint");
    const reload = view.querySelector("[data-movement-reload]");
    const viewButtons = view.querySelectorAll("[data-movement-view]");
    const days = new Map();
    const sorting = {};
    const dateKey = `${storageKey}:date`;
    let date = readStored(dateKey) || today();
    let active = false;
    let planView = "all";

    const current = () => days.get(date);
    const rowSelector = (id) => `[data-movement-row="${CSS.escape(id)}"]`;
    const findRow = (day, id) => day && [...day.rows.inbound, ...day.rows.outbound].find(row => row.id === id);

    function readStored(key) {
      try {
        return JSON.parse(sessionStorage.getItem(key));
      } catch {
        return null;
      }
    }

    function writeStored(key, value) {
      try {
        if (value === null) sessionStorage.removeItem(key);
        else sessionStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch {
        return false;
      }
    }

    function persistDraft(day) {
      const hasDraftRows = Object.values(day.rows).some(items => items.some(row => !isReady(row)));
      return writeStored(`${storageKey}:${day.date}`, day.dirty || hasDraftRows ? {
        rows: day.rows, revision: day.revision, saveId: day.saveId, dirty: day.dirty
      } : null);
    }

    function hasRows(rows) {
      return Object.values(rows).some(items => items.length > 0);
    }

    function isReady(row) {
      return Boolean(row.productName && (row.quantity !== "" || row.boxes !== ""));
    }

    function hasRowContent(row) {
      return Boolean(row.productName || row.inboundCompany || row.quantity !== "" || row.boxes !== "" || row.note || row.confirmed);
    }

    function isIncomplete(row) {
      return hasRowContent(row) && !isReady(row);
    }

    function inboundCompany(row) {
      return row.inboundCompany ?? (row.productId ? getProductByCode(row.productId)?.clientName || "" : "");
    }

    function displayedRows(day, direction) {
      return planTableRows(day?.rows[direction], day?.actualRows?.[direction], sorting[direction], inboundCompany);
    }

    function refreshInboundCompanies() {
      tables.querySelectorAll('[data-movement-row] [data-movement-field="inboundCompany"][readonly]').forEach(input => {
        const row = findRow(current(), input.closest("[data-movement-row]").dataset.movementRow);
        if (row) input.title = input.value = inboundCompany(row);
      });
    }

    function mergeSavedRows(draftRows, savedRows) {
      return Object.fromEntries(Object.keys(directions).map(direction => {
        const savedById = new Map(savedRows[direction].map(row => [row.id, row]));
        return [direction, draftRows[direction].map(row => isReady(row) ? savedById.get(row.id) || row : row)];
      }));
    }

    function flashButtonDone(button) {
      if (!button?.classList) return;
      if (button._uxDoneTimer) clearTimeout(button._uxDoneTimer);
      button.classList.add("is-done");
      button._uxDoneTimer = setTimeout(() => {
        button.classList.remove("is-done");
        button._uxDoneTimer = 0;
      }, 680);
    }

    function updateStatus() {
      const day = current();
      const wasRefreshing = Boolean(refresh.classList?.contains("is-loading"));
      const isRefreshing = Boolean(day?.actualsPending);
      const isSaving = Boolean(day?.saving);
      status.textContent = day?.message || "";
      status.dataset.error = String(Boolean(day?.error));
      save.disabled = !day?.loaded || !day.dirty || day.saving || day.error === "conflict";
      save.classList?.toggle("is-busy", isSaving);
      save.setAttribute?.("aria-busy", String(isSaving));
      print.disabled = !day?.loaded;
      reload.hidden = !["load", "conflict"].includes(day?.error);
      refresh.disabled = !day?.loaded || isRefreshing;
      refresh.classList?.toggle("is-loading", isRefreshing);
      refresh.setAttribute?.("aria-busy", String(isRefreshing));
      if (wasRefreshing && !isRefreshing && !day?.actualsError) flashButtonDone(refresh);
      actualsStatus.hidden = !day?.actualsError;
      actualsStatus.textContent = day?.actualsError ? "실제 입출고 내역을 불러오지 못했습니다. 실적 새로고침을 눌러 주세요." : "";
    }

    function updatePlanView() {
      tables.dataset.planView = planView;
      for (const button of viewButtons) {
        button.setAttribute("aria-pressed", String(button.dataset.movementView === planView));
      }
      tables.querySelectorAll("[data-movement-section]").forEach(section => {
        section.hidden = planView !== "all" && planView !== section.dataset.movementSection;
      });
    }

    function printPlan() {
      const day = current();
      if (!day?.loaded) return;

      const title = directions[planView] || "입출고 계획";
      const dateLabel = new Intl.DateTimeFormat("ko-KR", { dateStyle: "full" }).format(new Date(`${date}T12:00:00`));
      printSheet.innerHTML = `<header class="movement-plan-print-heading"><h1>${title}</h1><time datetime="${escape(date)}">${escape(dateLabel)}</time></header>` + Object.entries(directions)
        .filter(([direction]) => planView === "all" || direction === planView)
        .map(([direction, heading]) => {
          const isInbound = direction === "inbound";
          const headers = ["시간", "제품명", ...(isInbound ? ["입고처"] : []), "수량 (EA)", "박스", "확인", "특이사항"];
          const rows = displayedRows(day, direction).filter(hasRowContent).map(row => {
            const values = [row.time || "__:__", row.productName, ...(isInbound ? [inboundCompany(row)] : []),
              printQuantity(row.quantity, "EA"), printQuantity(row.boxes, "box"), row.confirmed ? row.confirmedBy || "완료" : "", row.note];
            return `<tr>${values.map(value => `<td>${escape(value)}</td>`).join("")}</tr>`;
          });
          return `<table class="movement-plan-print-table${isInbound ? " is-inbound" : ""}">
            ${planView === "all" ? `<caption>${heading}</caption>` : ""}
            <thead><tr>${headers.map(label => `<th scope="col">${label}</th>`).join("")}</tr></thead>
            <tbody>${rows.join("") || `<tr><td colspan="${headers.length}">등록된 내역이 없습니다.</td></tr>`}</tbody>
          </table>`;
        }).join("");
      document.body.classList.add("printing-movement-plan");
      window.print();
    }

    function render() {
      const day = current();
      const canEdit = day?.loaded && !day.saving;
      const scrollPositions = Array.from(tables.querySelectorAll(".movement-plan-table-wrap"),
        wrapper => [wrapper.scrollLeft, wrapper.scrollTop]);
      calendar.setDate(date);
      tables.innerHTML = Object.entries(directions).map(([direction, title]) => {
        const rows = displayedRows(day, direction);
        const isInbound = direction === "inbound";
        const columns = columnsFor(direction);
        const sort = sorting[direction];
        return `<section class="production-plan-panel movement-plan-section" data-movement-section="${direction}" aria-labelledby="movement-${direction}-title">
          <div class="production-plan-section-heading">
            <h2 id="movement-${direction}-title">${title}</h2>
            <button class="production-plan-button secondary" type="button" data-movement-add="${direction}" ${canEdit && day.rows[direction].length < maxRows ? "" : "disabled"}>
              <i class="ti ti-plus" aria-hidden="true"></i> ${direction === "inbound" ? "입고" : "출고"} 추가
            </button>
          </div>
          <div class="movement-plan-compact-sort">
            <select data-compact-sort aria-label="${title} 정렬 기준">
              <option value="">정렬 기준</option>
              ${columns.map(([key, label]) => `<option value="${key}"${sort?.key === key ? " selected" : ""}>${label}</option>`).join("")}
            </select>
            <button type="button" data-compact-sort-direction aria-label="${title} ${sort?.descending ? "오름차순" : "내림차순"} 정렬" ${sort?.key ? "" : "disabled"}>${sort?.descending ? "↓" : "↑"}</button>
          </div>
          <div class="production-plan-table-wrap movement-plan-table-wrap" tabindex="0" role="region" aria-label="${title} 표">
            <table class="production-plan-table movement-plan-table${isInbound ? " movement-plan-inbound-table" : ""}" role="table" aria-labelledby="movement-${direction}-title">
              <colgroup><col class="movement-plan-time"><col>${isInbound ? '<col class="movement-plan-company">' : ""}<col class="movement-plan-quantity"><col class="movement-plan-boxes"><col class="movement-plan-confirm"><col class="movement-plan-note"><col class="movement-plan-remove"></colgroup>
              <thead><tr>${columns.map(([key, label, align]) => sortHeading(key, label, headingClasses[align])).join("")}<th scope="col" aria-label="삭제"></th></tr></thead>
              <tbody role="rowgroup">${rows.map((row, index) => renderRow(row, title, index, canEdit, isInbound)).join("") || emptyRow(day, isInbound)}</tbody>
            </table>
          </div>
        </section>`;
      }).join("");
      updatePlanView();
      tables.querySelectorAll("[data-movement-section]").forEach(panel => updateSortHeadings(panel, sorting[panel.dataset.movementSection]));
      tables.querySelectorAll(".movement-plan-table-wrap").forEach((wrapper, index) => {
        const [left, top] = scrollPositions[index] || [0, 0];
        wrapper.scrollTo(left, top);
      });
      updateStatus();
    }

    function emptyRow(day, isInbound) {
      return `<tr role="row"><td role="cell" colspan="${isInbound ? 8 : 7}" class="movement-plan-empty">${day?.loaded ? "등록된 내역이 없습니다." : "—"}</td></tr>`;
    }

    // Reuse the manual inputs so a refresh cannot interrupt typing or discard an unfinished time.
    function refreshTableRows(day, panel) {
      const direction = panel.dataset.movementSection;
      const isInbound = direction === "inbound";
      const body = panel.querySelector("tbody");
      const rows = displayedRows(day, direction);
      body.querySelectorAll("tr:not([data-movement-row])").forEach(row => row.remove());
      if (!rows.length) {
        body.innerHTML = emptyRow(day, isInbound);
        return;
      }
      let next = body.firstElementChild;
      rows.forEach((row, index) => {
        if (row.actual) {
          const html = renderRow(row, directions[direction], index, false, isInbound);
          if (next) next.insertAdjacentHTML("beforebegin", html);
          else body.insertAdjacentHTML("beforeend", html);
          return;
        }
        const existing = body.querySelector(rowSelector(row.id));
        if (existing !== next) body.insertBefore(existing, next);
        existing.querySelectorAll("[aria-label]").forEach(field => {
          field.setAttribute("aria-label", field.getAttribute("aria-label").replace(/\d+행/, `${index + 1}행`));
        });
        next = existing.nextElementSibling;
      });
    }

    function applyActualRows(day, result) {
      const rows = result?.actualRows;
      day.actualsError = !Array.isArray(rows?.inbound) || !Array.isArray(rows?.outbound);
      if (!day.actualsError) day.actualRows = rows;
    }

    async function refreshActualRows(day) {
      if (!day?.loaded || day.actualsPending) return;
      day.actualsPending = true;
      updateStatus();
      try {
        const result = await request("getMovementPlan", { date: day.date, includeActuals: true });
        applyActualRows(day, result);
      } catch {
        day.actualsError = true;
      } finally {
        day.actualsPending = false;
        if (current() === day) {
          if (!day.actualsError) tables.querySelectorAll("[data-movement-section]").forEach(panel => refreshTableRows(day, panel));
          updateStatus();
        }
      }
    }

    function renderRow(row, title, index, canEdit, isInbound) {
      const label = `${title} ${index + 1}행`;
      const actual = row.actual;
      const disabled = canEdit && !actual ? "" : "disabled";
      const input = (field, type, fieldLabel, attributes = "", value = row[field]) => {
        const options = actual ? `readonly title="${escape(value)}"` : `${attributes} ${disabled}`;
        return `<input data-movement-field="${field}" type="${type}" aria-label="${label} ${fieldLabel}" value="${escape(value)}" ${options} />`;
      };
      const quantity = 'inputmode="numeric" pattern="[0-9]{1,3}(,[0-9]{3}){0,2}|[0-9]{1,9}" maxlength="11"';
      const inputWithUnit = (field, fieldLabel, unit) => `<span class="movement-plan-quantity-field">${input(field, "text", fieldLabel, quantity, formatQuantity(row[field]))}<span aria-hidden="true">${unit}</span></span>`;
      const company = isInbound ? inboundCompany(row) : "";
      const confirmedBy = row.confirmed ? row.confirmedBy || (actual ? "완료" : "") : "";
      const source = isInbound ? "입고 내역" : "출고 내역";
      const product = actual
        ? `<span class="movement-plan-picker"><span>${escape(row.productName)}</span></span>`
        : `<button class="movement-plan-picker" data-movement-choose type="button" aria-haspopup="dialog" aria-label="${label} 제품 선택" title="${escape(row.productName)}" ${disabled}><span>${escape(row.productName || "제품 선택")}</span><i class="ti ti-search" aria-hidden="true"></i></button>`;
      const action = actual
        ? `<i class="ti ti-clipboard-check" role="img" aria-label="${source} 자동 반영" title="${source}에서 자동 반영된 항목입니다."></i>`
        : `<button class="movement-plan-delete" data-movement-delete type="button" aria-label="${label} 삭제" ${disabled}><i class="ti ti-trash" aria-hidden="true"></i></button>`;
      return `<tr role="row" ${actual ? "data-movement-actual" : `data-movement-row="${escape(row.id)}"`}>
        <td role="cell" class="movement-plan-cell-time">${input("time", "time", "시간", 'title="시간"')}</td>
        <td role="cell" class="movement-plan-cell-product">${product}</td>
        ${isInbound ? `<td role="cell" class="movement-plan-cell-company">${input("inboundCompany", "text", "입고처", `maxlength="200" placeholder="입고처" ${row.productId ? `readonly title="${escape(company)}"` : ""}`, company)}</td>` : ""}
        <td role="cell" class="movement-plan-cell-quantity">${inputWithUnit("quantity", "수량 EA", "EA")}</td>
        <td role="cell" class="movement-plan-cell-boxes">${inputWithUnit("boxes", "박스", "box")}</td>
        <td role="cell" class="movement-plan-cell-confirm"><label title="확인"><input type="checkbox" data-movement-field="confirmed" aria-label="${label} 확인" ${row.confirmed ? "checked" : ""} ${disabled} /><span data-movement-confirmed-by ${confirmedBy ? "" : "hidden"}>${escape(confirmedBy)}</span></label></td>
        <td role="cell" class="movement-plan-cell-note">${input("note", "text", "특이사항", 'maxlength="300" placeholder="특이사항"')}</td>
        <td role="cell" class="movement-plan-cell-delete">${action}</td>
      </tr>`;
    }

    function activate() {
      if (active) return;
      active = true;
      showDate(date);
    }

    async function showDate(value, force = false) {
      if (value !== date) tables.querySelectorAll(".movement-plan-table-wrap").forEach(wrapper => wrapper.scrollTo(0, 0));
      date = value;
      writeStored(dateKey, date);
      const existing = days.get(value);
      if (existing && !force && ((existing.loaded && existing.dirty) || existing.pending)) {
        render();
        if (existing.loaded && !existing.pending) void refreshActualRows(existing);
        return;
      }
      const draft = force ? null : readStored(`${storageKey}:${value}`);
      const day = { date: value, rows: draft?.rows || { inbound: [], outbound: [] }, revision: draft?.revision ?? null,
        saveId: draft?.saveId ?? null, dirty: draft?.dirty ?? Boolean(draft), pending: true, message: "계획을 불러오는 중입니다." };
      days.set(value, day);
      render();
      try {
        const result = await request("getMovementPlan", { date: value, includeActuals: true });
        applyActualRows(day, result);
        day.savedRows = structuredClone(result.rows);
        day.loaded = true;
        day.message = "";
        if (!draft || (!day.dirty && day.revision !== result.revision)) {
          day.rows = result.rows;
          day.revision = result.revision;
          persistDraft(day);
        } else if (day.saveId && day.saveId === result.revision) {
          finishSave(day, result);
        } else if (day.revision === result.revision) {
          if (day.dirty) day.message = "작성 중이던 계획을 복원했습니다. 계획 저장을 눌러 주세요.";
        } else {
          markConflict(day);
        }
      } catch (error) {
        day.error = "load";
        day.message = draft ? "서버에 연결하지 못했습니다. 작성 중이던 내용은 이 탭에 보관했습니다." : error.message || "계획을 불러오지 못했습니다.";
      }
      day.pending = false;
      if (current() === day) render();
    }

    function update(day) {
      day.dirty = true;
      day.saveId = null;
      if (day.error !== "conflict") day.error = "";
      day.message = day.error ? day.message : "저장할 변경사항이 있습니다.";
      if (!persistDraft(day) && !day.error) day.message = "이 탭에 임시 보관할 수 없습니다. 화면을 닫기 전에 계획을 저장해 주세요.";
      updateStatus();
    }

    function markConflict(day) {
      day.error = "conflict";
      day.message = "다른 화면에서 이 날짜의 계획을 저장했습니다. 변경한 내용을 확인한 뒤 다시 불러와 주세요.";
    }

    function finishSave(day, result, automatic = false) {
      const rows = mergeSavedRows(day.rows, result.rows);
      day.rows = rows;
      day.revision = result.revision;
      day.savedRows = structuredClone(result.rows);
      day.dirty = Object.values(rows).some(items => items.some(isIncomplete));
      day.saveId = null;
      if (automatic) {
        day.message = day.dirty ? "완성된 계획을 자동 저장했습니다. 입력 중인 행은 이 탭에 보관했습니다." : "계획을 자동 저장했습니다.";
      } else {
        day.message = day.dirty ? "완성된 계획을 저장했습니다. 입력이 덜 된 행은 이 탭에 보관했습니다." : "계획을 저장했습니다.";
      }
      persistDraft(day);
    }

    async function saveDay({ automatic = false } = {}) {
      const day = current();
      if (!day?.dirty || day.saving || day.error === "conflict") return;
      const invalid = tables.querySelector(":invalid");
      if (invalid) {
        if (!automatic) invalid.reportValidity();
        return;
      }
      const rows = Object.fromEntries(Object.entries(day.rows).map(([direction, items]) => {
        const previous = new Map(day.savedRows[direction].map(row => [row.id, row]));
        return [direction, items.flatMap(row => {
          if (isReady(row)) {
            const company = direction === "inbound" ? inboundCompany(row) : "";
            return [row.inboundCompany === undefined && company ? { ...row, inboundCompany: company } : row];
          }
          return previous.has(row.id) ? [previous.get(row.id)] : [];
        })];
      }));
      if (automatic && !day.saveId && JSON.stringify(rows) === JSON.stringify(day.savedRows)) return;
      if (!hasRows(rows) && (!hasRows(day.savedRows) || Object.values(day.rows).some(items => items.some(isIncomplete)))) {
        day.message = "제품명과 EA 수량 또는 박스 수를 입력한 행만 저장할 수 있습니다.";
        updateStatus();
        return;
      }
      const selectedDate = date;
      day.saving = true;
      day.error = "";
      day.message = "계획을 저장하는 중입니다.";
      day.saveId ||= crypto.randomUUID();
      persistDraft(day);
      render();
      try {
        const result = await request("saveMovementPlan", { date: selectedDate, baseRevision: day.revision, revision: day.saveId, rows });
        if (result.date !== selectedDate || result.revision !== day.saveId) throw new Error("서버 저장을 확인하지 못했습니다. 다시 시도해 주세요.");
        finishSave(day, result, automatic);
        flashButtonDone(save);
      } catch (error) {
        if (error.status === 409) markConflict(day);
        else {
          day.error = "save";
          day.message = error.message || "저장에 실패했습니다. 다시 시도해 주세요.";
        }
      } finally {
        day.saving = false;
        if (current() === day) render();
      }
    }

    view.querySelectorAll("[data-movement-date-step]").forEach(button => button.addEventListener("click", () => {
      void showDate(shiftDate(date, Number(button.dataset.movementDateStep)));
    }));
    view.querySelector("[data-movement-today]").addEventListener("click", () => void showDate(today()));
    viewButtons.forEach(button => button.addEventListener("click", () => {
      planView = button.dataset.movementView;
      updatePlanView();
    }));
    save.addEventListener("click", () => void saveDay());
    print.addEventListener("click", printPlan);
    refresh.addEventListener("click", () => void refreshActualRows(current()));
    window.addEventListener("afterprint", () => {
      document.body.classList.remove("printing-movement-plan");
      printSheet.replaceChildren();
    });
    reload.addEventListener("click", () => {
      const day = current();
      if (day?.error === "load") void showDate(date);
      else if (!day?.dirty || window.confirm("이 날짜의 저장하지 않은 변경사항을 지우고 다시 불러올까요?")) void showDate(date, true);
    });

    function sortPanel(panel, sort, focusSelector) {
      const direction = panel.dataset.movementSection;
      sorting[direction] = sort;
      panel.querySelector(".movement-plan-table-wrap").scrollTop = 0;
      render();
      tables.querySelector(`[data-movement-section="${direction}"] ${focusSelector}`)?.focus({ preventScroll: true });
    }

    tables.addEventListener("change", event => {
      const control = event.target;
      if (!control.matches("[data-compact-sort]")) return;
      sortPanel(control.closest("[data-movement-section]"), { key: control.value, descending: false }, "[data-compact-sort]");
    });

    tables.addEventListener("input", event => {
      const input = event.target;
      const day = current();
      const row = findRow(day, input.closest("[data-movement-row]")?.dataset.movementRow);
      const field = input.dataset.movementField;
      if (!row || !field) return;
      if (quantityFields.has(field)) {
        const digits = input.value.replace(/[^0-9]/g, "").slice(0, 9);
        const digitsBeforeCaret = input.value.slice(0, input.selectionStart).replace(/[^0-9]/g, "").length;
        const formatted = formatQuantity(digits);
        if (input.value !== formatted) {
          input.value = formatted;
          let caret = 0;
          let digitsSeen = 0;
          while (caret < formatted.length && digitsSeen < digitsBeforeCaret) {
            if (formatted[caret] !== ",") digitsSeen++;
            caret++;
          }
          input.setSelectionRange(caret, caret);
        }
        row[field] = digits;
      } else if (field === "confirmed") {
        row.confirmed = input.checked;
        const stored = day.savedRows && findRow({ rows: day.savedRows }, row.id);
        if (row.confirmed) row.confirmedBy = stored?.confirmed ? stored.confirmedBy : confirmingUser;
        else delete row.confirmedBy;
        const name = input.parentElement.querySelector("[data-movement-confirmed-by]");
        name.textContent = row.confirmedBy || "";
        name.hidden = !name.textContent;
      } else {
        row[field] = input.value;
      }
      update(day);
    });

    tables.addEventListener("click", event => {
      const button = event.target.closest("button");
      if (!button) return;
      if (button.matches("[data-sort-column], [data-compact-sort-direction]")) {
        const panel = button.closest("[data-movement-section]");
        const previous = sorting[panel.dataset.movementSection];
        const field = button.dataset.sortColumn || previous?.key;
        if (!field) return;
        const selector = button.dataset.sortColumn ? `[data-sort-column="${field}"]` : "[data-compact-sort-direction]";
        sortPanel(panel, nextSort(previous, field), selector);
        return;
      }
      const day = current();
      if (!day?.loaded || day.saving) return;
      const direction = button.dataset.movementAdd;
      if (direction) {
        const rows = day.rows[direction];
        if (rows.length >= maxRows) return;
        const id = crypto.randomUUID();
        rows.push({ id, time: sortedRows(rows, sorting[direction], inboundCompany).at(-1)?.time || "", productId: "", productName: "", quantity: "", boxes: "", confirmed: false, note: "" });
        if (!persistDraft(day) && !day.error) day.message = "이 탭에 임시 보관할 수 없습니다.";
        render();
        void saveDay({ automatic: true }).finally(() => {
          if (active && current() === day && document.activeElement === document.body) {
            tables.querySelector(`${rowSelector(id)} [data-movement-field="time"]`)?.focus();
          }
        });
        return;
      }
      const id = button.closest("[data-movement-row]")?.dataset.movementRow;
      const row = findRow(day, id);
      if (!row) return;
      if (button.hasAttribute("data-movement-choose")) {
        chooseProduct(product => {
          if (current() !== day || day.saving || !findRow(day, id)) return;
          row.productId = product.productCode;
          row.productName = product.productName;
          if (day.rows.inbound.includes(row)) {
            if (row.productId && !product.clientName) delete row.inboundCompany;
            else row.inboundCompany = product.clientName || "";
          }
          update(day);
          render();
          tables.querySelector(`${rowSelector(id)} [data-movement-choose]`)?.focus();
        }, row.productId ? "" : row.productName);
      } else if (button.hasAttribute("data-movement-delete")) {
        const rows = Object.values(day.rows).find(rows => rows.includes(row));
        rows.splice(rows.indexOf(row), 1);
        update(day);
        render();
      }
    });

    window.addEventListener("beforeunload", event => {
      if (![...days.values()].some(day => day.dirty && !persistDraft(day))) return;
      event.preventDefault();
      event.returnValue = "";
    });
    return { activate, deactivate() { active = false; }, refreshInboundCompanies };
  }

  window.SeungjinMovementPlan = { create };
})();
