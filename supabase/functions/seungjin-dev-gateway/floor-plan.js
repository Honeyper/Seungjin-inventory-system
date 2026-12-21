import { ValidationError } from "./request-errors.js";

const GRID_MM = 455;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLAN_KEY_PATTERN = /^[a-z0-9_-]{1,40}$/;
const HEX_COLOR_PATTERN = /^#[0-9a-f]{3,8}$/i;
const ALLOWED_SHAPES = new Set(["machine", "room", "wall", "pillar", "zone", "entry"]);
const TAPED_ZONE_TYPES = new Set(["work_waiting_zone", "work_done_zone", "hazard_zone"]);
const ZONE_LABEL_POSITIONS = new Set(["top", "bottom", "left", "right", "center"]);

function normalizePlanKey(value) {
  const key = typeof value === "string" && value.trim() ? value.trim() : "main";
  if (!PLAN_KEY_PATTERN.test(key)) {
    throw new ValidationError("도면 식별자가 올바르지 않습니다.");
  }
  return key;
}

function clampNumber(value, min, max, label) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    throw new ValidationError(`${label} 값을 숫자로 입력해 주세요.`);
  }
  return Math.max(min, Math.min(max, Math.round(num)));
}

function defaultPlanName(planKey) {
  if (planKey === "base") return "기본 레이아웃";
  if (planKey === "main") return "레이아웃 1";
  const m = /^layout-(\d+)$/.exec(planKey);
  if (m) return `레이아웃 ${m[1]}`;
  return planKey;
}

function planSortRank(planKey) {
  if (planKey === "base") return [0, 0, ""];
  if (planKey === "main") return [1, 1, ""];
  const m = /^layout-(\d+)$/.exec(planKey);
  if (m) return [1, Number(m[1]), ""];
  return [2, 0, planKey];
}

export function normalizeFloorPlanLayout(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ValidationError("현장 도면 데이터가 올바르지 않습니다.");
  }
  const cols = clampNumber(value.cols, 8, 80, "가로 칸 수");
  const rows = clampNumber(value.rows, 8, 80, "세로 칸 수");
  const name = typeof value.name === "string" ? value.name.trim().slice(0, 60) : "";
  if (!Array.isArray(value.items) || value.items.length > 300) {
    throw new ValidationError("도면 항목은 최대 300개까지 저장할 수 있습니다.");
  }
  const floorW = cols * GRID_MM;
  const floorH = rows * GRID_MM;
  const seenIds = new Set();

  const items = value.items.map((raw, index) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new ValidationError(`도면 항목(${index + 1}) 형식이 올바르지 않습니다.`);
    }
    const id = typeof raw.id === "string" ? raw.id.trim() : "";
    if (!id || id.length > 80 || seenIds.has(id)) {
      throw new ValidationError("도면 항목 ID를 다시 확인해 주세요.");
    }
    seenIds.add(id);

    const type = typeof raw.type === "string" ? raw.type.trim() : "";
    if (!type || type.length > 50 || !/^[a-z0-9_-]+$/i.test(type)) {
      throw new ValidationError("도면 항목 종류를 다시 확인해 주세요.");
    }
    const name = typeof raw.name === "string" ? raw.name.trim() : "";
    if (!name || name.length > 80) {
      throw new ValidationError("도면 항목 이름은 1~80자로 입력해 주세요.");
    }
    const shape = typeof raw.shape === "string" && ALLOWED_SHAPES.has(raw.shape.trim())
      ? raw.shape.trim()
      : "machine";
    const color = typeof raw.color === "string" && HEX_COLOR_PATTERN.test(raw.color.trim())
      ? raw.color.trim()
      : "#2563EB";
    const note = typeof raw.note === "string" ? raw.note.trim().slice(0, 300) : "";
    const tapedZone = TAPED_ZONE_TYPES.has(type);
    const labelSize = Number(raw.labelSize);
    const tapeWidthMm = Number(raw.tapeWidthMm);

    const angle = (clampNumber(raw.angle ?? 0, -360, 360, "회전 각도") + 360) % 360;
    // Only the short side of a partition can be thinner than 150 mm.
    const wall = type === "partition" || type === "office_partition";
    const vertical = Number(raw.w) < Number(raw.h);
    const w = clampNumber(raw.w, wall && vertical ? 20 : 150, angle ? 80000 : floorW, "가로 길이");
    const h = clampNumber(raw.h, wall && !vertical ? 20 : 150, angle ? 80000 : floorH, "세로 길이");
    const z = clampNumber(raw.z ?? 1500, 100, 6000, "높이");
    const rad = angle * Math.PI / 180;
    const c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad));
    const width = Math.ceil(w * c + h * s - 1e-8);
    const height = Math.ceil(w * s + h * c - 1e-8);
    if (width > floorW || height > floorH) {
      throw new ValidationError("회전한 애셋이 도면 크기를 초과합니다.");
    }
    const x = clampNumber(raw.x, 0, floorW - width, "X 위치");
    const y = clampNumber(raw.y, 0, floorH - height, "Y 위치");

    return {
      id,
      type,
      name,
      x,
      y,
      w,
      h,
      z,
      angle,
      color,
      shape,
      note,
      ...(tapedZone && Number.isFinite(tapeWidthMm) && tapeWidthMm > 0
        ? { tapeWidthMm: Math.max(1, Math.min(Math.floor((Math.min(w, h) - 1) / 2), Math.round(tapeWidthMm))) } : {}),
      ...(tapedZone && ZONE_LABEL_POSITIONS.has(raw.labelPosition) ? { labelPosition: raw.labelPosition } : {}),
      ...(tapedZone && Number.isFinite(labelSize) && labelSize > 0
        ? { labelSize: Math.max(25, Math.min(200, Math.round(labelSize))) } : {}),
      ...(typeof raw.showName === "boolean" ? { showName: raw.showName } : {}),
      locked: raw.locked === true,
      flipX: raw.flipX === true,
      flipY: raw.flipY === true
    };
  });

  const layout = name ? { name, cols, rows, items } : { cols, rows, items };
  if (items.length && Array.isArray(value.layerOrder) && value.layerOrder.length) {
    const order = [];
    for (const id of value.layerOrder) {
      if (seenIds.delete(id)) order.push(id);
    }
    // Ignore deleted/duplicate IDs and place new items above existing ones.
    layout.layerOrder = order.concat([...seenIds]);
  }
  return layout;
}

export async function listFloorPlans(databaseRequest) {
  const rows = await databaseRequest(
    "factory_floor_plans?select=plan_key,revision,payload,updated_by,updated_at&order=updated_at.desc"
  );
  const plans = (Array.isArray(rows) ? rows : []).map((row) => ({
    planKey: row.plan_key,
    name: (typeof row.payload?.name === "string" && row.payload.name.trim())
      ? row.payload.name.trim()
      : defaultPlanName(row.plan_key),
    isBase: row.plan_key === "base",
    revision: row.revision,
    cols: Number(row.payload?.cols) || 32,
    rows: Number(row.payload?.rows) || 22,
    itemCount: Array.isArray(row.payload?.items) ? row.payload.items.length : 0,
    updatedBy: row.updated_by || "",
    updatedAt: row.updated_at || null
  }));
  plans.sort((a, b) => {
    const ra = planSortRank(a.planKey);
    const rb = planSortRank(b.planKey);
    if (ra[0] !== rb[0]) return ra[0] - rb[0];
    if (ra[1] !== rb[1]) return ra[1] - rb[1];
    return ra[2].localeCompare(rb[2], "ko");
  });
  return { plans };
}

export async function readFloorPlan(databaseRequest, rawKey = "main") {
  const planKey = normalizePlanKey(rawKey);
  const rows = await databaseRequest(
    `factory_floor_plans?plan_key=eq.${encodeURIComponent(planKey)}&select=revision,payload,updated_by,updated_at&limit=1`
  );
  const record = rows?.[0];
  if (!record) {
    return {
      planKey,
      name: defaultPlanName(planKey),
      isBase: planKey === "base",
      revision: null,
      layout: null,
      updatedBy: "",
      updatedAt: null
    };
  }
  const name = (typeof record.payload?.name === "string" && record.payload.name.trim())
    ? record.payload.name.trim()
    : defaultPlanName(planKey);
  return {
    planKey,
    name,
    isBase: planKey === "base",
    revision: record.revision,
    layout: record.payload,
    updatedBy: record.updated_by || "",
    updatedAt: record.updated_at || null
  };
}

export async function saveFloorPlan(databaseRequest, input, actorName = "") {
  const planKey = normalizePlanKey(input?.planKey);
  const { baseRevision = null, revision, overwrite = false } = input || {};
  if (
    typeof revision !== "string"
    || !UUID_PATTERN.test(revision)
    || baseRevision === revision
    || (baseRevision !== null && (typeof baseRevision !== "string" || !UUID_PATTERN.test(baseRevision)))
  ) {
    throw new ValidationError("도면 저장 정보가 올바르지 않습니다. 다시 불러온 뒤 저장해 주세요.");
  }
  const rawName = typeof input?.name === "string" && input.name.trim()
    ? input.name.trim().slice(0, 60)
    : (typeof input?.layout?.name === "string" && input.layout.name.trim()
      ? input.layout.name.trim().slice(0, 60)
      : defaultPlanName(planKey));
  const layout = normalizeFloorPlanLayout({ ...input?.layout, name: rawName });
  const updatedBy = String(actorName || "").trim().slice(0, 80);
  const updatedAt = new Date().toISOString();

  const saved = overwrite === true
    ? await databaseRequest("factory_floor_plans?on_conflict=plan_key&select=revision,updated_by,updated_at", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify({
        plan_key: planKey,
        revision,
        payload: layout,
        updated_by: updatedBy,
        updated_at: updatedAt
      })
    })
    : baseRevision === null
      ? await databaseRequest("factory_floor_plans?on_conflict=plan_key&select=revision,updated_by,updated_at", {
        method: "POST",
        headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
        body: JSON.stringify({
          plan_key: planKey,
          revision,
          payload: layout,
          updated_by: updatedBy,
          updated_at: updatedAt
        })
      })
      : await databaseRequest(
        `factory_floor_plans?plan_key=eq.${encodeURIComponent(planKey)}&revision=eq.${encodeURIComponent(baseRevision)}&select=revision,updated_by,updated_at`,
        {
          method: "PATCH",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify({
            revision,
            payload: layout,
            updated_by: updatedBy,
            updated_at: updatedAt
          })
        }
      );

  if (saved?.length) {
    return {
      planKey,
      name: rawName,
      isBase: planKey === "base",
      revision: saved[0].revision || revision,
      layout,
      updatedBy: saved[0].updated_by ?? updatedBy,
      updatedAt: saved[0].updated_at || updatedAt
    };
  }
  const current = await readFloorPlan(databaseRequest, planKey);
  return current.revision === revision ? current : null;
}

export async function deleteFloorPlan(databaseRequest, rawKey) {
  const planKey = normalizePlanKey(rawKey);
  await databaseRequest(`factory_floor_plans?plan_key=eq.${encodeURIComponent(planKey)}`, {
    method: "DELETE"
  });
  return { deleted: true, planKey };
}
