import { ValidationError } from "./request-errors.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function normalizeDate(value, label = "계획 날짜") {
  const text = String(value || "").trim();
  if (!DATE_RE.test(text)) throw new ValidationError(`${label} 형식을 확인해주세요.`);
  const parsed = new Date(`${text}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== text) {
    throw new ValidationError(`${label}가 올바르지 않습니다.`);
  }
  return text;
}

function normalizeFactory(value) {
  const text = String(value || "1공장").trim();
  if (!text || text.length > 30) throw new ValidationError("공장 정보를 확인해주세요.");
  return text;
}

function shiftDate(dateStr, days) {
  const ms = Date.parse(`${dateStr}T00:00:00Z`) + days * 86400000;
  return new Date(ms).toISOString().slice(0, 10);
}

export async function readProductionPlan({ databaseRows, payload }) {
  const date = normalizeDate(payload?.date);
  const factory = normalizeFactory(payload?.factory);
  const startDate = payload?.startDate ? normalizeDate(payload.startDate, "시작 날짜") : shiftDate(date, -45);
  const endDate = payload?.endDate ? normalizeDate(payload.endDate, "종료 날짜") : shiftDate(date, 14);
  const planKey = `${factory}:${date}`;
  const encodedFactory = encodeURIComponent(factory);
  const [planRows, baselineRows] = await Promise.all([
    databaseRows(
      `seungjin_production_plans?factory=eq.${encodedFactory}&plan_date=gte.${encodeURIComponent(startDate)}&plan_date=lte.${encodeURIComponent(endDate)}&select=plan_key,plan_date,factory,payload,updated_by,updated_at&order=plan_date.asc`
    ),
    databaseRows("seungjin_production_baselines?select=baseline_key,payload,updated_by,updated_at")
  ]);
  const currentRow = planRows.find((row) => row.plan_key === planKey) || null;
  const recentPlans = planRows.map((row) => ({
    planKey: row.plan_key,
    date: row.plan_date,
    factory: row.factory,
    jobs: Array.isArray(row.payload?.jobs) ? row.payload.jobs : [],
    rowSelectionVersion: row.payload?.rowSelectionVersion ?? 1,
    deletedRowKeys: Array.isArray(row.payload?.deletedRowKeys) ? row.payload.deletedRowKeys : [],
    updatedBy: row.updated_by || "",
    updatedAt: row.updated_at || ""
  }));
  const baselines = {};
  for (const row of baselineRows) {
    if (row?.baseline_key && row.payload && typeof row.payload === "object") {
      baselines[row.baseline_key] = row.payload;
    }
  }
  return {
    date,
    factory,
    plan: currentRow
      ? {
        planKey: currentRow.plan_key,
        date: currentRow.plan_date,
        factory: currentRow.factory,
        jobs: Array.isArray(currentRow.payload?.jobs) ? currentRow.payload.jobs : [],
        rowSelectionVersion: currentRow.payload?.rowSelectionVersion ?? 1,
        deletedRowKeys: Array.isArray(currentRow.payload?.deletedRowKeys) ? currentRow.payload.deletedRowKeys : [],
        updatedBy: currentRow.updated_by || "",
        updatedAt: currentRow.updated_at || ""
      }
      : null,
    recentPlans,
    baselines
  };
}

export async function saveProductionPlan({ databaseRequest, payload, userName }) {
  const rawPlans = Array.isArray(payload?.plans) && payload.plans.length
    ? payload.plans
    : [payload];
  if (rawPlans.length > 60) {
    throw new ValidationError("한 번에 저장할 수 있는 생산계획 일수를 초과했습니다.");
  }
  const updatedBy = String(userName || payload?.userName || "Admin").trim().slice(0, 60);
  const updatedAt = new Date().toISOString();
  const rows = [];
  const saved = [];
  for (const entry of rawPlans) {
    const date = normalizeDate(entry?.date);
    const factory = normalizeFactory(entry?.factory);
    const jobs = Array.isArray(entry?.jobs) ? entry.jobs : null;
    if (!jobs || jobs.length > 200) {
      throw new ValidationError("생산계획 작업 목록을 확인해주세요.");
    }
    const planKey = `${factory}:${date}`;
    const dataPayload = {
      date,
      factory,
      rowSelectionVersion: Number(entry?.rowSelectionVersion) || 1,
      deletedRowKeys: Array.isArray(entry?.deletedRowKeys) ? entry.deletedRowKeys.slice(0, 200) : [],
      jobs,
      savedAt: updatedAt
    };
    rows.push({
      plan_key: planKey,
      plan_date: date,
      factory,
      payload: dataPayload,
      updated_by: updatedBy,
      updated_at: updatedAt
    });
    saved.push({ planKey, date, factory, updatedBy, updatedAt, savedCount: jobs.length });
  }
  await databaseRequest("seungjin_production_plans?on_conflict=plan_key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(rows)
  });
  const first = saved[0];
  return {
    ...first,
    saved
  };
}

export async function saveProductionBaseline({ databaseRequest, payload, userName }) {
  const baselineKey = String(payload?.baselineKey || "").trim();
  if (!baselineKey || baselineKey.length > 240) {
    throw new ValidationError("기존 생산량 키가 올바르지 않습니다.");
  }
  const entries = Array.isArray(payload?.entries) ? payload.entries : [];
  const purchaseOrderId = String(payload?.purchaseOrderId || "").trim().slice(0, 80);
  const productId = String(payload?.productId || "").trim().slice(0, 80);
  const updatedBy = String(userName || payload?.userName || "Admin").trim().slice(0, 60);
  const updatedAt = new Date().toISOString();
  await databaseRequest("seungjin_production_baselines?on_conflict=baseline_key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify([{
      baseline_key: baselineKey,
      purchase_order_id: purchaseOrderId,
      product_id: productId,
      payload: { version: 1, entries },
      updated_by: updatedBy,
      updated_at: updatedAt
    }])
  });
  return { baselineKey, updatedBy, updatedAt };
}
