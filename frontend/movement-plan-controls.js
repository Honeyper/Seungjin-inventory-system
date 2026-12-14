(function (root) {
  const dateFormat = new Intl.DateTimeFormat("ko-KR", { dateStyle: "full", timeZone: "UTC" });
  const weekdayFormat = new Intl.DateTimeFormat("ko-KR", { weekday: "short", timeZone: "UTC" });
  const todayFormat = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit"
  });
  const isoDate = date => date.toISOString().slice(0, 10);
  const parseDate = value => new Date(`${value}T12:00:00Z`);
  const weekdays = ["일", "월", "화", "수", "목", "금", "토"];

  function todayInSeoul() {
    const parts = Object.fromEntries(todayFormat.formatToParts().map(({ type, value }) => [type, value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
  }

  function shiftDate(value, offset) {
    const date = parseDate(value);
    date.setUTCDate(date.getUTCDate() + offset);
    return isoDate(date);
  }

  function formatDate(value) {
    const [year, month, day] = value.split("-");
    return `${year}. ${month}. ${day}. (${weekdayFormat.format(parseDate(value))})`;
  }

  function createCalendar(trigger, onSelect) {
    if (root.SeungjinDatePickerU431?.createDialogCalendar) {
      const u431Dialog = root.SeungjinDatePickerU431.createDialogCalendar(trigger, onSelect, {
        ariaLabel: "계획 날짜 선택"
      });
      return {
        setDate(date) {
          u431Dialog.setDate(date);
          const label = formatDate(date);
          trigger.querySelector("[data-date-label]").textContent = label;
          trigger.setAttribute("aria-label", `계획 날짜 ${label}`);
        }
      };
    }

    const dialog = document.createElement("dialog");
    dialog.id = `${trigger.id}Calendar`;
    dialog.className = "movement-calendar";
    dialog.setAttribute("aria-label", "계획 날짜 선택");
    trigger.setAttribute("aria-controls", dialog.id);
    dialog.innerHTML = `
      <div class="movement-calendar-heading">
        <button type="button" data-month-step="-1" aria-label="이전 달">‹</button>
        <strong data-calendar-month aria-live="polite"></strong>
        <button type="button" data-month-step="1" aria-label="다음 달">›</button>
      </div>
      <div class="movement-calendar-week" aria-hidden="true">${weekdays.map(day => `<span>${day}</span>`).join("")}</div>
      <div class="movement-calendar-days" role="group" aria-label="날짜"></div>
      <div class="movement-calendar-actions">
        <button type="button" data-calendar-today>오늘</button>
        <button type="button" data-calendar-close>닫기</button>
      </div>`;
    (trigger.closest("main") || document.body).append(dialog);
    const monthName = dialog.querySelector("[data-calendar-month]");
    const days = dialog.querySelector(".movement-calendar-days");
    let value = todayInSeoul();
    let focused = value;

    function render(focusDay = false) {
      const first = parseDate(focused);
      first.setUTCDate(1);
      const end = new Date(first);
      end.setUTCMonth(end.getUTCMonth() + 1, 0);
      monthName.textContent = `${first.getUTCFullYear()}년 ${first.getUTCMonth() + 1}월`;
      const today = todayInSeoul();
      const buttons = [];
      for (let index = 0; index < first.getUTCDay(); index++) buttons.push(document.createElement("span"));
      for (let day = 1; day <= end.getUTCDate(); day++) {
        const date = new Date(first);
        date.setUTCDate(day);
        const dateValue = isoDate(date);
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.calendarDate = dateValue;
        button.textContent = String(day);
        button.tabIndex = dateValue === focused ? 0 : -1;
        button.setAttribute("aria-label", dateFormat.format(date));
        button.setAttribute("aria-pressed", String(value === dateValue));
        if (dateValue === today) button.setAttribute("aria-current", "date");
        buttons.push(button);
      }
      days.replaceChildren(...buttons);
      if (focusDay) days.querySelector('[tabindex="0"]')?.focus();
    }

    function stepMonth(offset, focusDay = false) {
      const date = parseDate(focused);
      const day = date.getUTCDate();
      date.setUTCMonth(date.getUTCMonth() + offset, 1);
      const end = new Date(date);
      end.setUTCMonth(end.getUTCMonth() + 1, 0);
      date.setUTCDate(Math.min(day, end.getUTCDate()));
      focused = isoDate(date);
      render(focusDay);
    }

    function select(date) {
      dialog.close();
      onSelect(date);
    }

    trigger.addEventListener("click", () => {
      focused = value;
      render();
      trigger.setAttribute("aria-expanded", "true");
      dialog.showModal();
      days.querySelector('[tabindex="0"]')?.focus();
    });
    dialog.addEventListener("close", () => {
      trigger.setAttribute("aria-expanded", "false");
      trigger.focus({ preventScroll: true });
    });
    dialog.addEventListener("click", event => {
      const button = event.target.closest("button");
      if (!button) return;
      if (button.dataset.calendarDate) select(button.dataset.calendarDate);
      else if (button.dataset.monthStep) stepMonth(Number(button.dataset.monthStep));
      else if (button.hasAttribute("data-calendar-today")) select(todayInSeoul());
      else if (button.hasAttribute("data-calendar-close")) dialog.close();
    });
    const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    days.addEventListener("keydown", event => {
      const date = event.target.dataset.calendarDate;
      if (!date) return;
      if (Object.hasOwn(offsets, event.key)) {
        event.preventDefault();
        focused = shiftDate(date, offsets[event.key]);
        render(true);
      } else if (event.key === "PageUp" || event.key === "PageDown") {
        event.preventDefault();
        stepMonth((event.key === "PageUp" ? -1 : 1) * (event.shiftKey ? 12 : 1), true);
      }
    });

    return {
      setDate(date) {
        value = date;
        const label = formatDate(date);
        trigger.querySelector("[data-date-label]").textContent = label;
        trigger.setAttribute("aria-label", `계획 날짜 ${label}`);
      }
    };
  }

  const allColumns = [
    ["time", "시간", "time"], ["productName", "제품명", "text"], ["inboundCompany", "입고처", "text"],
    ["quantity", "수량 (EA)", "numeric"], ["boxes", "박스", "numeric"],
    ["confirmed", "확인", "center"], ["note", "특이사항", "text"]
  ];
  const columnsFor = direction => allColumns.filter(([key]) => direction === "inbound" || key !== "inboundCompany");
  const collator = new Intl.Collator("ko-KR", { numeric: true, sensitivity: "base" });
  const numericKeys = new Set(["quantity", "boxes"]);
  const sortText = value => String(value ?? "").trim();

  function sortedRows(rows, { key, descending } = {}, inboundCompany = row => row.inboundCompany) {
    if (!key) return rows;
    const value = key === "inboundCompany" ? inboundCompany : row => row[key];
    const direction = descending ? -1 : 1;
    const compare = (a, b) => {
      if (key === "confirmed") {
        return direction * (Number(Boolean(a.confirmed)) - Number(Boolean(b.confirmed)) ||
          collator.compare(sortText(a.confirmedBy), sortText(b.confirmedBy)));
      }
      const left = sortText(value(a));
      const right = sortText(value(b));
      if (!left || !right) return Number(!left) - Number(!right);
      const order = numericKeys.has(key) ? Number(left) - Number(right) : collator.compare(left, right);
      return direction * order;
    };
    return [...rows].sort(compare);
  }

  // Keep completed movements out of the editable draft and the save payload.
  function planTableRows(plans = [], actuals = [], sort, inboundCompany) {
    const completed = actuals.map(row => ({ ...row, actual: true, confirmed: true }));
    return sortedRows([...plans, ...completed], sort, inboundCompany);
  }

  function sortHeading(key, label, alignment = "") {
    return `<th scope="col" class="${alignment}">
      <button class="movement-column-sort" type="button" data-sort-column="${key}">${label}<span aria-hidden="true">↕</span></button>
    </th>`;
  }

  function updateSortHeadings(panel, { key, descending } = {}) {
    panel.querySelectorAll("[data-sort-column]").forEach(button => {
      const selected = button.dataset.sortColumn === key;
      const column = button.closest("th");
      const arrow = button.querySelector("span");
      const next = selected && !descending ? "내림차순" : "오름차순";
      button.setAttribute("aria-label", `${button.firstChild.textContent.trim()} ${next} 정렬`);
      arrow.textContent = selected ? descending ? "↓" : "↑" : "↕";
      if (selected) column.setAttribute("aria-sort", descending ? "descending" : "ascending");
      else column.removeAttribute("aria-sort");
    });
  }

  function nextSort(current, key) {
    return { key, descending: current?.key === key && !current.descending };
  }

  root.SeungjinMovementPlanControls = {
    createCalendar, shiftDate, todayInSeoul, formatDate, columnsFor, sortedRows, planTableRows,
    sortHeading, updateSortHeadings, nextSort
  };
})(globalThis);
