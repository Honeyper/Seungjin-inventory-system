(function () {
  const directions = { inbound: "입고 계획", outbound: "출고 계획" };
  const maxRows = 100;
  const quantityFields = new Set(["quantity", "boxes"]);
  const formatQuantity = value => value.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

  function create({ view, today, request, chooseProduct, escape }) {
    const dateInput = view.querySelector("#movementPlanDate");
    const weekday = view.querySelector("#movementPlanWeekday");
    const tables = view.querySelector("#movementPlanTables");
    const status = view.querySelector("#movementPlanStatus");
    const save = view.querySelector("[data-movement-save]");
    const reload = view.querySelector("[data-movement-reload]");
    const days = new Map();
    let date = today();
    let active = false;

    const current = () => days.get(date);
    const rowSelector = (id) => `[data-movement-row="${CSS.escape(id)}"]`;
    const findRow = (day, id) => day && [...day.rows.inbound, ...day.rows.outbound].find(row => row.id === id);

    function updateStatus() {
      const day = current();
      status.textContent = day?.message || "";
      status.dataset.error = String(Boolean(day?.error));
      save.disabled = !day?.dirty || day.saving || day.error === "conflict";
      reload.hidden = !["load", "conflict"].includes(day?.error);
    }

    function render() {
      const day = current();
      const canEdit = day?.loaded && !day.saving;
      const scrollPositions = Array.from(tables.querySelectorAll(".movement-plan-table-wrap"), wrapper => wrapper.scrollTop);
      dateInput.value = date;
      weekday.textContent = new Intl.DateTimeFormat("ko-KR", { weekday: "short" }).format(new Date(`${date}T12:00:00`));
      tables.innerHTML = Object.entries(directions).map(([direction, title]) => {
        const rows = day?.rows[direction] || [];
        return `<section class="production-plan-panel movement-plan-section" aria-labelledby="movement-${direction}-title">
          <div class="production-plan-section-heading">
            <h2 id="movement-${direction}-title">${title}</h2>
            <button class="production-plan-button secondary" type="button" data-movement-add="${direction}" ${canEdit && rows.length < maxRows ? "" : "disabled"}>
              <i class="ti ti-plus" aria-hidden="true"></i> ${direction === "inbound" ? "입고" : "출고"} 추가
            </button>
          </div>
          <div class="production-plan-table-wrap movement-plan-table-wrap" tabindex="0" role="region" aria-label="${title} 표">
            <table class="production-plan-table movement-plan-table" aria-labelledby="movement-${direction}-title">
              <colgroup><col class="movement-plan-time"><col class="movement-plan-product"><col class="movement-plan-quantity"><col class="movement-plan-quantity"><col class="movement-plan-confirm"><col><col class="movement-plan-remove"></colgroup>
              <thead><tr><th scope="col">시간</th><th scope="col">제품명</th><th scope="col">수량 (EA)</th><th scope="col">박스</th><th scope="col">확인</th><th scope="col">특이사항</th><th scope="col" aria-label="삭제"></th></tr></thead>
              <tbody>${rows.map((row, index) => renderRow(row, title, index, canEdit)).join("") || `<tr><td colspan="7" class="movement-plan-empty">${day?.loaded ? "등록된 계획이 없습니다." : "—"}</td></tr>`}</tbody>
            </table>
          </div>
        </section>`;
      }).join("");
      tables.querySelectorAll(".movement-plan-table-wrap").forEach((wrapper, index) => {
        wrapper.scrollTop = scrollPositions[index] || 0;
      });
      updateStatus();
    }

    function renderRow(row, title, index, canEdit) {
      const label = `${title} ${index + 1}행`;
      const disabled = canEdit ? "" : "disabled";
      const input = (field, type, fieldLabel, attributes = "", value = row[field]) => `<input data-movement-field="${field}" type="${type}" aria-label="${label} ${fieldLabel}" value="${escape(value)}" ${attributes} ${disabled} />`;
      const quantity = 'inputmode="numeric" pattern="[0-9]{1,3}(,[0-9]{3}){0,2}|[0-9]{1,9}" maxlength="11"';
      const inputWithUnit = (field, fieldLabel, unit) => `<span class="movement-plan-quantity-field">${input(field, "text", fieldLabel, quantity, formatQuantity(row[field]))}<span aria-hidden="true">${unit}</span></span>`;
      return `<tr data-movement-row="${escape(row.id)}">
        <td>${input("time", "time", "시간")}</td>
        <td><button class="movement-plan-picker" data-movement-choose type="button" aria-haspopup="dialog" aria-label="${label} 제품 선택" title="${escape(row.productName)}" ${disabled}><span>${escape(row.productName || "제품 선택")}</span><i class="ti ti-search" aria-hidden="true"></i></button></td>
        <td>${inputWithUnit("quantity", "수량 EA", "EA")}</td>
        <td>${inputWithUnit("boxes", "박스", "box")}</td>
        <td><input type="checkbox" data-movement-field="confirmed" aria-label="${label} 확인" ${row.confirmed ? "checked" : ""} ${disabled} /></td>
        <td>${input("note", "text", "특이사항", 'maxlength="300"')}</td>
        <td><button class="movement-plan-delete" data-movement-delete type="button" aria-label="${label} 삭제" ${disabled}><i class="ti ti-trash" aria-hidden="true"></i></button></td>
      </tr>`;
    }

    function activate() {
      if (active) return;
      active = true;
      showDate(date);
    }

    async function showDate(value, force = false) {
      date = value;
      const existing = days.get(value);
      if (existing && !force && (existing.dirty || existing.pending)) {
        render();
        return;
      }
      const day = { rows: { inbound: [], outbound: [] }, revision: null, pending: true, message: "계획을 불러오는 중입니다." };
      days.set(value, day);
      render();
      try {
        const result = await request("getMovementPlan", { date: value });
        day.rows = result.rows;
        day.revision = result.revision;
        day.loaded = true;
        day.message = "";
      } catch (error) {
        day.error = "load";
        day.message = error.message || "계획을 불러오지 못했습니다.";
      }
      day.pending = false;
      if (current() === day) render();
    }

    function update(day) {
      day.dirty = true;
      day.saveId = null;
      if (day.error !== "conflict") day.error = "";
      day.message = day.error ? day.message : "저장할 변경사항이 있습니다.";
      updateStatus();
    }

    async function saveDay() {
      const day = current();
      if (!day?.dirty || day.saving || day.error === "conflict") return;
      const invalid = tables.querySelector(":invalid");
      if (invalid) {
        invalid.reportValidity();
        return;
      }
      for (const row of [...day.rows.inbound, ...day.rows.outbound]) {
        if (!row.productName || (row.quantity === "" && row.boxes === "")) {
          day.message = !row.productName ? "제품을 선택하거나 이름을 직접 입력해 주세요." : "EA 수량 또는 박스 수를 입력해 주세요.";
          updateStatus();
          tables.querySelector(`${rowSelector(row.id)} ${!row.productName ? "[data-movement-choose]" : '[data-movement-field="quantity"]'}`)?.focus();
          return;
        }
      }
      const selectedDate = date;
      day.saving = true;
      day.error = "";
      day.message = "계획을 저장하는 중입니다.";
      day.saveId ||= crypto.randomUUID();
      render();
      try {
        const result = await request("saveMovementPlan", { date: selectedDate, baseRevision: day.revision, revision: day.saveId, rows: day.rows });
        day.rows = result.rows;
        day.revision = result.revision;
        day.dirty = false;
        day.saveId = null;
        day.message = "계획을 저장했습니다.";
      } catch (error) {
        day.error = error.status === 409 ? "conflict" : "save";
        day.message = day.error === "conflict"
          ? "다른 화면에서 이 날짜의 계획을 저장했습니다. 변경한 내용을 확인한 뒤 다시 불러와 주세요."
          : error.message || "저장에 실패했습니다. 다시 시도해 주세요.";
      } finally {
        day.saving = false;
        if (current() === day) render();
      }
    }

    dateInput.addEventListener("change", () => {
      if (dateInput.value && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.value)) void showDate(dateInput.value);
      else dateInput.value = date;
    });
    view.querySelectorAll("[data-movement-date-step]").forEach(button => button.addEventListener("click", () => {
      const next = new Date(`${date}T12:00:00Z`);
      next.setUTCDate(next.getUTCDate() + Number(button.dataset.movementDateStep));
      void showDate(next.toISOString().slice(0, 10));
    }));
    view.querySelector("[data-movement-today]").addEventListener("click", () => void showDate(today()));
    save.addEventListener("click", () => void saveDay());
    reload.addEventListener("click", () => {
      if (!current()?.dirty || window.confirm("이 날짜의 저장하지 않은 변경사항을 지우고 다시 불러올까요?")) void showDate(date, true);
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
      } else {
        row[field] = field === "confirmed" ? input.checked : input.value;
      }
      update(day);
    });

    tables.addEventListener("click", event => {
      const button = event.target.closest("button");
      const day = current();
      if (!button || !day?.loaded || day.saving) return;
      const direction = button.dataset.movementAdd;
      if (direction) {
        const rows = day.rows[direction];
        if (rows.length >= maxRows) return;
        const id = crypto.randomUUID();
        rows.push({ id, time: rows.at(-1)?.time || "", productId: "", productName: "", quantity: "", boxes: "", confirmed: false, note: "" });
        update(day);
        render();
        tables.querySelector(`${rowSelector(id)} [data-movement-field="time"]`)?.focus();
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
      if (![...days.values()].some(day => day.dirty)) return;
      event.preventDefault();
      event.returnValue = "";
    });
    return { activate, deactivate() { active = false; } };
  }

  window.SeungjinMovementPlan = { create };
})();
