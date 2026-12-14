import { ValidationError } from "./request-errors.js";

const revisionPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const directions = ["inbound", "outbound"];

function getDate(value) {
  const day = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00Z`)
    : new Date(NaN);
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== value) {
    throw new ValidationError("계획 날짜를 확인해 주세요.");
  }
  return value;
}

function normalizeQuantity(value) {
  if (value === "") return "";
  if (typeof value !== "string" || !/^\d{1,9}$/.test(value)) throw new ValidationError("EA 수량과 박스 수는 0 이상의 정수로 입력해 주세요.");
  return String(Number(value));
}

function normalizeRows(value) {
  const ids = new Set();
  return Object.fromEntries(directions.map(direction => {
    const rows = value?.[direction];
    if (!Array.isArray(rows) || rows.length > 100) throw new ValidationError("입고와 출고 계획은 각각 최대 100행까지 저장할 수 있습니다.");
    return [direction, rows.map(row => {
      if (!row || typeof row.id !== "string" || !revisionPattern.test(row.id) || ids.has(row.id)) throw new ValidationError("계획 행을 다시 확인해 주세요.");
      ids.add(row.id);

      if (typeof row.time !== "string" || (row.time !== "" && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(row.time))) {
        throw new ValidationError("계획 시간을 확인해 주세요.");
      }
      if (typeof row.productId !== "string" || row.productId.length > 150
          || typeof row.productName !== "string" || !row.productName.trim() || row.productName.length > 500) {
        throw new ValidationError("제품을 선택하거나 이름을 직접 입력해 주세요.");
      }
      const quantity = normalizeQuantity(row.quantity);
      const boxes = normalizeQuantity(row.boxes);
      if (quantity === "" && boxes === "") throw new ValidationError("EA 수량 또는 박스 수를 입력해 주세요.");
      if (typeof row.confirmed !== "boolean" || typeof row.note !== "string" || row.note.length > 300) {
        throw new ValidationError("확인과 특이사항을 다시 확인해 주세요.");
      }
      const item = { id: row.id, time: row.time, productId: row.productId.trim(), productName: row.productName.trim(), quantity, boxes, confirmed: row.confirmed, note: row.note.trim() };
      if (direction === "inbound" && row.inboundCompany !== undefined) {
        if (typeof row.inboundCompany !== "string" || row.inboundCompany.length > 200) {
          throw new ValidationError("입고처는 200자 이내로 입력해 주세요.");
        }
        item.inboundCompany = row.inboundCompany.trim();
      }
      return item;
    })];
  }));
}

export async function readMovementPlan(databaseRequest, value) {
  const date = getDate(value);
  const rows = await databaseRequest(`movement_plans?plan_date=eq.${date}&select=revision,payload&limit=1`);
  const record = rows[0];
  return record
    ? { date, revision: record.revision, rows: record.payload }
    : { date, revision: null, rows: { inbound: [], outbound: [] } };
}

export async function readMovementPlanWithActuals(databaseRequest, value) {
  const date = getDate(value);
  const [plan, actualRows] = await Promise.all([
    readMovementPlan(databaseRequest, date),
    databaseRequest("rpc/read_movement_plan_actuals", {
      method: "POST",
      body: JSON.stringify({ p_date: date })
    }).catch(() => {
      console.warn("Movement plan actuals unavailable");
      return null;
    })
  ]);
  return { ...plan, actualRows };
}

export async function saveMovementPlan(databaseRequest, input, actorName) {
  const date = getDate(input.date);
  const { baseRevision, revision } = input;
  if (typeof revision !== "string" || !revisionPattern.test(revision) || baseRevision === revision
      || (baseRevision !== null && (typeof baseRevision !== "string" || !revisionPattern.test(baseRevision)))) {
    throw new ValidationError("계획 저장 정보가 올바르지 않습니다. 다시 열어 주세요.");
  }
  const rows = normalizeRows(input.rows);
  const needsPrevious = rows.inbound.some(row => row.inboundCompany === undefined)
    || directions.some(direction => rows[direction].some(row => row.confirmed));
  const previous = baseRevision !== null && needsPrevious ? await readMovementPlan(databaseRequest, date) : null;
  if (previous?.revision === revision) return previous;
  if (previous && previous.revision !== baseRevision) return null;

  for (const direction of directions) {
    const previousById = new Map((previous?.rows[direction] || []).map(row => [row.id, row]));
    for (const row of rows[direction]) {
      const saved = previousById.get(row.id);
      if (direction === "inbound" && row.inboundCompany === undefined && saved?.inboundCompany !== undefined
          && row.productId === saved.productId && (row.productId || row.productName === saved.productName)) {
        row.inboundCompany = saved.inboundCompany;
      }
      if (row.confirmed) {
        // Only an unchecked-to-checked transition uses the current session's name.
        const confirmedBy = saved?.confirmed ? saved.confirmedBy : actorName;
        if (typeof confirmedBy === "string" && confirmedBy.trim()) row.confirmedBy = confirmedBy.trim();
      }
    }
  }
  const saved = baseRevision === null
    ? await databaseRequest("movement_plans?on_conflict=plan_date&select=revision", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
      body: JSON.stringify({ plan_date: date, revision, payload: rows })
    })
    : await databaseRequest(`movement_plans?plan_date=eq.${date}&revision=eq.${baseRevision}&select=revision`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ revision, payload: rows, updated_at: new Date().toISOString() })
    });
  if (saved?.length) return { date, revision, rows };
  const current = await readMovementPlan(databaseRequest, date);
  return current.revision === revision ? current : null;
}
