// Lucian UX/UI Prompt #299 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#299
(() => {
  const hour = 60 * 60 * 1000;
  const day = 24 * hour;
  const koreaOffset = 9 * hour;
  const precision = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 1 });
  const detailedPrecision = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 2 });
  const dateFormat = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul", month: "long", day: "numeric"
  });
  const cards = new WeakMap();

  function calendarDay(at, offset = 0) {
    return Math.floor((at + offset) / day);
  }

  function periodEnd(at, kind) {
    if (kind === "daily") return (calendarDay(at) + 1) * day;
    const date = new Date(at + koreaOffset);
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1) - koreaOffset;
  }

  function measureHistory(card, metric) {
    const { used, measuredAt: at } = metric.reading;
    if (!Number.isFinite(at)) return [];
    const storageKey = `seungjinUsageHistory:v1:${window.SEUNGJIN_CONFIG?.ENV || "prod"}:${card.id}:${metric.row.dataset.usageMetric}`;
    if (!metric.history) {
      try {
        const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
        metric.history = Array.isArray(saved) ? saved.filter(point => Number.isFinite(point?.at) && Number.isFinite(point?.used) && point.used >= 0) : [];
      } catch {
        metric.history = [];
      }
    }

    const isDaily = metric.kind === "daily";
    const history = metric.history.filter(point => point.at <= at && (isDaily
      ? calendarDay(point.at) === calendarDay(at)
      : at - point.at <= 14 * day && calendarDay(point.at, koreaOffset) !== calendarDay(at, koreaOffset)));
    // One sample per calendar day for storage; keep the first counter reading of the UTC day.
    const earlier = isDaily ? history.filter(point => point.at < at).slice(0, 1) : history.slice(-13);
    const next = [...earlier, { at, used }];
    if (JSON.stringify(next) !== JSON.stringify(metric.history)) {
      metric.history = next;
      try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* In-memory measurements still work. */ }
    }
    return earlier;
  }

  function forecast(card, metric) {
    const { used, limit, measuredAt: at } = metric.reading;
    const baseline = measureHistory(card, metric)[0];
    if (!baseline || at - baseline.at < (metric.kind === "daily" ? hour / 4 : 2 * day)) return null;
    const rate = Math.max(0, (used - baseline.used) / (at - baseline.at));
    const end = periodEnd(at, metric.kind);
    const expected = used + rate * (end - at);
    const crossing = rate > 0 && used < limit && expected >= limit ? at + (limit - used) / rate : null;
    return { expected, crossing };
  }

  function amount(metric, raw, detail = false) {
    const value = metric.kind === "daily" ? Math.round(raw) : raw / (1024 * 1024);
    return (detail ? detailedPrecision : precision).format(value);
  }

  function renderMetric(metric, showForecast) {
    const { reading, row, meter, fill, projection, percent, value, caption, tooltip } = metric;
    const unit = metric.kind === "daily" ? "행" : " MB";
    const { used, limit } = reading;
    const known = Number.isFinite(used) && used >= 0 && Number.isFinite(limit) && limit > 0;
    const ratio = known ? used / limit : 0;
    const width = Math.min(100, ratio * 100);
    const limitText = Number.isFinite(limit) && limit > 0 ? amount(metric, limit) + unit : "";
    const details = known ? `${amount(metric, used, true)}${unit} 사용 · 한도 ${amount(metric, limit, true)}${unit} · 잔여 ${amount(metric, Math.max(0, limit - used), true)}${unit}` : "";
    value.textContent = known
      ? `${amount(metric, used)} / ${limitText} · 잔여 ${amount(metric, Math.max(0, limit - used))}${unit}`
      : limitText ? `— / ${limitText}` : reading.pending ? "확인 중" : "확인 불가";
    percent.textContent = known ? `${precision.format(ratio * 100)}%` : "";
    fill.style.width = width + "%";
    row.dataset.usageTone = ratio >= 1 ? "limit" : ratio >= .8 ? "warning" : "normal";
    tooltip.textContent = details;
    tooltip.hidden = !known;
    meter.tabIndex = known ? 0 : -1;
    if (known) {
      meter.setAttribute("aria-valuenow", String(Math.round(width)));
      meter.setAttribute("aria-valuetext", details);
    } else {
      meter.removeAttribute("aria-valuenow");
      meter.removeAttribute("aria-valuetext");
    }

    const prediction = showForecast ? metric.prediction : null;
    const extra = prediction ? Math.max(0, Math.min(100, (prediction.expected / limit) * 100) - width) : 0;
    projection.style.left = width + "%";
    projection.style.width = extra + "%";
    projection.hidden = !extra;
    caption.hidden = !showForecast || !known;
    caption.textContent = prediction
      ? `${metric.kind === "daily" ? "초기화 전" : "월말"} 예상 ${amount(metric, prediction.expected)}${unit}${prediction.crossing ? " · " + dateFormat.format(prediction.crossing) + " 한도 도달 예상" : ""}`
      : "측정 이력이 쌓이면 예상 사용량을 표시합니다.";
  }

  function render(card, view) {
    let closest = 0;
    for (const metric of view.metrics.values()) {
      renderMetric(metric, view.showForecast);
      const { used, limit } = metric.reading;
      if (Number.isFinite(used) && limit > 0) closest = Math.max(closest, used / limit);
    }

    const warning = closest >= .8;
    card.dataset.usageTone = closest >= 1 ? "limit" : warning ? "warning" : "normal";
    const notice = view.notice.querySelector("[data-usage-warning-text]");
    const message = closest >= 1 ? "서버 사용량이 한도에 도달했습니다." : warning ? "곧 한도에 도달해요." : "";
    view.notice.inert = !warning;
    view.notice.classList.toggle("is-visible", warning);
    if (notice.textContent !== message) notice.textContent = message;
  }

  function initialize(card) {
    const toggle = card.querySelector("[data-usage-forecast-toggle]");
    const view = { showForecast: false, notice: card.querySelector("[data-usage-warning]"), metrics: new Map() };
    card.querySelectorAll("[data-usage-metric]").forEach(row => {
      const field = selector => row.querySelector(selector);
      view.metrics.set(row.dataset.usageMetric, {
        row, kind: row.dataset.usageKind,
        value: field("[data-usage-value]"), percent: field("[data-usage-percent]"),
        meter: field("[data-usage-meter]"), fill: field("[data-usage-fill]"),
        projection: field("[data-usage-projection]"), caption: field("[data-usage-caption]"), tooltip: field("[data-usage-tooltip]"),
        reading: {}
      });
    });
    toggle.addEventListener("click", () => {
      view.showForecast = !view.showForecast;
      toggle.setAttribute("aria-checked", String(view.showForecast));
      render(card, view);
    });
    return view;
  }

  window.SeungjinUsagePanel = {
    update(card, readings) {
      if (!cards.has(card)) cards.set(card, initialize(card));
      const view = cards.get(card);
      for (const [name, reading] of Object.entries(readings)) {
        const metric = view.metrics.get(name);
        if (!metric) continue;
        metric.reading = { ...reading, measuredAt: reading.measuredAt ? new Date(reading.measuredAt).getTime() : NaN };
        metric.prediction = Number.isFinite(reading.used) && reading.used >= 0 && Number.isFinite(reading.limit) && reading.limit > 0
          ? forecast(card, metric) : null;
      }
      render(card, view);
    }
  };
})();
