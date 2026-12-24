/* Lucian UX/UI Prompt #105 & #125 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#105 */
(function initSeungjinFloorPlan(global) {
  const GRID_MM = 455;
  const PACKING_MODULE_MM = 2 * GRID_MM;
  const BENCH_MODULE_MM = 3 * GRID_MM;
  const QUARTER_GRID_MM = GRID_MM / 4;
  const FINE_STEP_MM = 150;
  const MIN_WALL_MM = 20;

  // Dimensions are local to the asset even when it is rotated.
  function thicknessAxis(item) {
    if (item?.type !== "partition" && item?.type !== "office_partition") return null;
    return Number(item.w) < Number(item.h) ? "w" : "h";
  }

  function minimumSize(item, axis) {
    return thicknessAxis(item) === axis ? MIN_WALL_MM : FINE_STEP_MM;
  }

  function displaySize(item, axis, px, fallback) {
    return thicknessAxis(item) === axis ? px : Math.max(fallback, px);
  }
  const BASE_CELL_PX = 20;
  const MIN_ZOOM = 0.25;
  const MAX_ZOOM = 3;
  const BASE_PLAN_KEY = "base";
  const DEFAULT_PLAN_KEY = "layout-1";
  const DEFAULT_REF_KEY = "fp_default_ref";
  const BASE_BACKUP_KEY = "fp_base_backup";
  const INTERNAL_PLAN_KEYS = new Set([DEFAULT_REF_KEY, BASE_BACKUP_KEY]);
  const TAPED_ZONE_TYPES = new Set(["work_waiting_zone", "work_done_zone", "hazard_zone"]);
  const CART_LINE_STYLES = { solid: "실선 테이프", hazard: "위험 줄무늬", dashed: "점선 테이프" };
  const DEFAULT_CART_LINE_TAPE_MM = 50;
  const BG_TOGGLE_ZONE_TYPES = new Set(["work_waiting_zone", "work_done_zone", "hazard_zone", "shipping_zone", "custom_zone"]);
  const ZONE_ALIGN_TAG_RE = /\s*\[\[align:(left|center|right)\]\]\s*/i;
  const ZONE_BG_TAG_RE = /\s*\[\[bg:(show|hide)\]\]\s*/i;
  const ZONE_LABEL_POSITIONS = { top: "상단", bottom: "하단", left: "좌측", right: "우측", center: "센터" };
  const ZONE_LABEL_MIN_SIZE = 25;
  const ZONE_LABEL_MAX_SIZE = 200;

  function isTapedZone(itemOrType) {
    const type = typeof itemOrType === "string" ? itemOrType : itemOrType?.type;
    return TAPED_ZONE_TYPES.has(type);
  }

  function isCartLine(itemOrType) {
    if (!itemOrType) return false;
    if (typeof itemOrType === "string") return itemOrType === "cart_line";
    return itemOrType.type === "cart_line" || itemOrType.shape === "line";
  }

  function getCartLineStyle(item) {
    const style = String(item?.lineStyle || "").trim().toLowerCase();
    return Object.hasOwn(CART_LINE_STYLES, style) ? style : "solid";
  }

  function getCartLineTapeWidth(item) {
    const mm = Number(item?.tapeWidthMm);
    return Number.isFinite(mm) && mm > 0 ? clamp(Math.round(mm), 10, 300) : DEFAULT_CART_LINE_TAPE_MM;
  }

  function getCartLineWorldPoints(item) {
    if (!isCartLine(item) || !Array.isArray(item.points)) return [];
    const ox = Number(item.x) || 0;
    const oy = Number(item.y) || 0;
    return item.points.map((pt) => ({
      x: Math.round(ox + (Number(pt?.x) || 0)),
      y: Math.round(oy + (Number(pt?.y) || 0))
    }));
  }

  function normalizeCartLinePoints(worldPoints, floorW, floorH) {
    const maxW = Math.max(20, Number(floorW) || 32 * GRID_MM);
    const maxH = Math.max(20, Number(floorH) || 22 * GRID_MM);
    const clamped = (Array.isArray(worldPoints) ? worldPoints : [])
      .filter((pt) => pt && Number.isFinite(Number(pt.x)) && Number.isFinite(Number(pt.y)))
      .slice(0, 100)
      .map((pt) => ({
        x: clamp(Math.round(Number(pt.x)), 0, maxW),
        y: clamp(Math.round(Number(pt.y)), 0, maxH)
      }));
    if (clamped.length < 2) return null;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of clamped) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const w = Math.max(20, Math.min(maxW, maxX - minX));
    const h = Math.max(20, Math.min(maxH, maxY - minY));
    const x = clamp(minX, 0, Math.max(0, maxW - w));
    const y = clamp(minY, 0, Math.max(0, maxH - h));
    const points = clamped.map((p) => ({ x: p.x - x, y: p.y - y }));
    return { x, y, w, h, points };
  }

  function computeCartLineLength(points) {
    if (!Array.isArray(points) || points.length < 2) return 0;
    let total = 0;
    for (let i = 1; i < points.length; i++) {
      total += Math.hypot((points[i].x || 0) - (points[i - 1].x || 0), (points[i].y || 0) - (points[i - 1].y || 0));
    }
    return Math.round(total);
  }

  function getCartLineLabelAnchor(item) {
    const pts = Array.isArray(item?.points) ? item.points : [];
    if (pts.length < 2) return { x: (item?.w || 0) / 2, y: (item?.h || 0) / 2, angle: 0 };
    let bestLen = -1;
    let bestA = pts[0];
    let bestB = pts[1];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len > bestLen) {
        bestLen = len;
        bestA = a;
        bestB = b;
      }
    }
    let angle = Math.atan2(bestB.y - bestA.y, bestB.x - bestA.x) * 180 / Math.PI;
    if (angle > 90) angle -= 180;
    if (angle <= -90) angle += 180;
    return {
      x: (bestA.x + bestB.x) / 2,
      y: (bestA.y + bestB.y) / 2,
      angle
    };
  }

  function getAssetCornersWorld(item) {
    if (!item) return [];
    if (isCartLine(item)) return getCartLineWorldPoints(item);
    const box = footprint(item);
    const cx = item.x + box.w / 2;
    const cy = item.y + box.h / 2;
    const rad = ((item.angle || 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const hw = item.w / 2;
    const hh = item.h / 2;
    const local = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
    return local.map(([lx, ly]) => ({
      x: Math.round(cx + lx * cos - ly * sin),
      y: Math.round(cy + lx * sin + ly * cos)
    }));
  }

  function getAssetSnapPoints(items, options = {}) {
    const excludeId = options.excludeId || null;
    const floorW = Number(options.floorW) || 0;
    const floorH = Number(options.floorH) || 0;
    const corners = [];
    const quarters = [];

    if (floorW > 0 && floorH > 0) {
      corners.push(
        { x: 0, y: 0, kind: "corner", label: "도면 꼭짓점", sourceId: "__floor__" },
        { x: floorW, y: 0, kind: "corner", label: "도면 꼭짓점", sourceId: "__floor__" },
        { x: floorW, y: floorH, kind: "corner", label: "도면 꼭짓점", sourceId: "__floor__" },
        { x: 0, y: floorH, kind: "corner", label: "도면 꼭짓점", sourceId: "__floor__" }
      );
    }

    for (const pt of options.extraCorners || []) {
      if (!pt || !Number.isFinite(Number(pt.x)) || !Number.isFinite(Number(pt.y))) continue;
      corners.push({
        x: Math.round(Number(pt.x)),
        y: Math.round(Number(pt.y)),
        kind: "corner",
        label: pt.label || "라인 꼭짓점",
        sourceId: "__draft__"
      });
    }

    for (const item of items || []) {
      if (!item || item.id === excludeId) continue;
      if (isCartLine(item)) {
        const pts = getCartLineWorldPoints(item);
        for (const p of pts) {
          corners.push({ x: p.x, y: p.y, kind: "corner", label: "라인 꼭짓점", sourceId: item.id });
        }
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1];
          const b = pts[i];
          for (const t of [0.25, 0.5, 0.75]) {
            quarters.push({
              x: Math.round(a.x + (b.x - a.x) * t),
              y: Math.round(a.y + (b.y - a.y) * t),
              kind: "box-quarter",
              label: t === 0.5 ? "라인 중앙" : "라인 1/4",
              sourceId: item.id
            });
          }
        }
        continue;
      }

      const cs = getAssetCornersWorld(item);
      for (const c of cs) {
        corners.push({ x: c.x, y: c.y, kind: "corner", label: "꼭짓점", sourceId: item.id });
      }
      for (let i = 0; i < cs.length; i++) {
        const a = cs[i];
        const b = cs[(i + 1) % cs.length];
        for (const t of [0.25, 0.5, 0.75]) {
          quarters.push({
            x: Math.round(a.x + (b.x - a.x) * t),
            y: Math.round(a.y + (b.y - a.y) * t),
            kind: "box-quarter",
            label: t === 0.5 ? "박스 중앙" : "박스 1/4",
            sourceId: item.id
          });
        }
      }
    }

    return { corners, quarters };
  }

  function snapCartLinePoint(rawX, rawY, options = {}) {
    const floorW = Number(options.floorW) || 32 * GRID_MM;
    const floorH = Number(options.floorH) || 22 * GRID_MM;
    const cx = clamp(Number(rawX) || 0, 0, floorW);
    const cy = clamp(Number(rawY) || 0, 0, floorH);
    const prev = options.prevPoint && Number.isFinite(Number(options.prevPoint.x)) && Number.isFinite(Number(options.prevPoint.y))
      ? { x: clamp(Math.round(Number(options.prevPoint.x)), 0, floorW), y: clamp(Math.round(Number(options.prevPoint.y)), 0, floorH) }
      : null;
    const shiftKey = options.shiftKey === true;
    const altKey = options.altKey === true;
    const cornerRadius = clamp(Number(options.cornerRadiusMm) || 140, 30, 260);
    const quarterRadius = clamp(Number(options.quarterRadiusMm) || 115, 25, 220);

    const { corners, quarters } = getAssetSnapPoints(options.items || [], {
      excludeId: options.excludeId,
      extraCorners: options.extraCorners,
      floorW,
      floorH
    });

    if (shiftKey && prev) {
      const horiz = Math.abs(cx - prev.x) >= Math.abs(cy - prev.y);
      const axis = horiz ? "h" : "v";
      const lockedCoord = horiz ? prev.y : prev.x;
      const freeRaw = horiz ? cx : cy;
      const freeMax = horiz ? floorW : floorH;

      if (altKey) {
        const freeVal = clamp(Math.round(freeRaw), 0, freeMax);
        return {
          x: horiz ? freeVal : lockedCoord,
          y: horiz ? lockedCoord : freeVal,
          kind: "shift-free",
          label: horiz ? "직선 (가로)" : "직선 (세로)",
          axis,
          guidePoint: null
        };
      }

      const pickAxisTarget = (list, radius, onLineOnly) => {
        let best = null;
        let bestScore = Infinity;
        for (const pt of list) {
          const freeDist = Math.abs((horiz ? pt.x : pt.y) - freeRaw);
          const perpDist = Math.abs((horiz ? pt.y : pt.x) - lockedCoord);
          if (freeDist > radius) continue;
          if (onLineOnly && perpDist > radius) continue;
          const score = onLineOnly ? freeDist + perpDist * 0.25 : freeDist + Math.min(perpDist, 4000) * 0.008;
          if (score < bestScore) {
            bestScore = score;
            best = pt;
          }
        }
        return best;
      };

      const onCorner = pickAxisTarget(corners, cornerRadius, true);
      if (onCorner) {
        const freeVal = clamp(Math.round(horiz ? onCorner.x : onCorner.y), 0, freeMax);
        return {
          x: horiz ? freeVal : lockedCoord,
          y: horiz ? lockedCoord : freeVal,
          kind: "corner",
          label: `직선 · ${onCorner.label}`,
          axis,
          guidePoint: onCorner
        };
      }
      const onQuarter = pickAxisTarget(quarters, quarterRadius, true);
      if (onQuarter) {
        const freeVal = clamp(Math.round(horiz ? onQuarter.x : onQuarter.y), 0, freeMax);
        return {
          x: horiz ? freeVal : lockedCoord,
          y: horiz ? lockedCoord : freeVal,
          kind: "box-quarter",
          label: `직선 · ${onQuarter.label}`,
          axis,
          guidePoint: onQuarter
        };
      }
      const projRadius = Math.min(quarterRadius, 95);
      const projCorner = pickAxisTarget(corners, projRadius, false);
      if (projCorner) {
        const freeVal = clamp(Math.round(horiz ? projCorner.x : projCorner.y), 0, freeMax);
        return {
          x: horiz ? freeVal : lockedCoord,
          y: horiz ? lockedCoord : freeVal,
          kind: "corner",
          label: `직선 · ${projCorner.label} 정렬`,
          axis,
          guidePoint: projCorner
        };
      }
      const projQuarter = pickAxisTarget(quarters, projRadius, false);
      if (projQuarter) {
        const freeVal = clamp(Math.round(horiz ? projQuarter.x : projQuarter.y), 0, freeMax);
        return {
          x: horiz ? freeVal : lockedCoord,
          y: horiz ? lockedCoord : freeVal,
          kind: "box-quarter",
          label: `직선 · ${projQuarter.label} 정렬`,
          axis,
          guidePoint: projQuarter
        };
      }
      const snappedFree = clamp(snapValue(freeRaw, QUARTER_GRID_MM), 0, freeMax);
      return {
        x: horiz ? snappedFree : lockedCoord,
        y: horiz ? lockedCoord : snappedFree,
        kind: "grid-quarter",
        label: horiz ? "직선 · 격자 1/4" : "직선 · 격자 1/4",
        axis,
        guidePoint: null
      };
    }

    if (altKey) {
      return {
        x: Math.round(cx),
        y: Math.round(cy),
        kind: "free",
        label: "자유",
        axis: null,
        guidePoint: null
      };
    }

    let bestCorner = null;
    let bestCornerDist = cornerRadius + 0.001;
    for (const pt of corners) {
      const dist = Math.hypot(pt.x - cx, pt.y - cy);
      if (dist < bestCornerDist) {
        bestCornerDist = dist;
        bestCorner = pt;
      }
    }
    if (bestCorner) {
      return {
        x: clamp(bestCorner.x, 0, floorW),
        y: clamp(bestCorner.y, 0, floorH),
        kind: "corner",
        label: bestCorner.label || "꼭짓점",
        axis: null,
        guidePoint: null
      };
    }

    let bestQuarter = null;
    let bestQuarterDist = quarterRadius + 0.001;
    for (const pt of quarters) {
      const dist = Math.hypot(pt.x - cx, pt.y - cy);
      if (dist < bestQuarterDist) {
        bestQuarterDist = dist;
        bestQuarter = pt;
      }
    }
    if (bestQuarter) {
      return {
        x: clamp(bestQuarter.x, 0, floorW),
        y: clamp(bestQuarter.y, 0, floorH),
        kind: "box-quarter",
        label: bestQuarter.label || "박스 1/4",
        axis: null,
        guidePoint: null
      };
    }

    return {
      x: clamp(snapValue(cx, QUARTER_GRID_MM), 0, floorW),
      y: clamp(snapValue(cy, QUARTER_GRID_MM), 0, floorH),
      kind: "grid-quarter",
      label: "격자 1/4",
      axis: null,
      guidePoint: null
    };
  }

  function hasBgToggle(itemOrType) {
    const type = typeof itemOrType === "string" ? itemOrType : itemOrType?.type;
    if (BG_TOGGLE_ZONE_TYPES.has(type)) return true;
    const shape = typeof itemOrType === "object" ? itemOrType?.shape : "";
    return shape === "zone" && !["pallet", "stacked_pallet", "storage_rack"].includes(type);
  }

  function defaultZoneShowBg(itemOrType) {
    return !isTapedZone(itemOrType);
  }

  function getZoneShowBg(item) {
    if (typeof item?.showBg === "boolean") return item.showBg;
    const match = ZONE_BG_TAG_RE.exec(String(item?.note || ""));
    if (match) return match[1].toLowerCase() === "show";
    return defaultZoneShowBg(item);
  }

  function getZoneLabelAlign(item) {
    const explicit = String(item?.labelAlign || "").trim().toLowerCase();
    if (explicit === "left" || explicit === "center" || explicit === "right") return explicit;
    const match = ZONE_ALIGN_TAG_RE.exec(String(item?.note || ""));
    if (match) return match[1].toLowerCase();
    return "center";
  }

  function explicitZoneLabelPosition(item) {
    const position = item?.labelPosition;
    return Object.hasOwn(ZONE_LABEL_POSITIONS, position) ? position : undefined;
  }

  function getZoneLabelPosition(item) {
    const explicit = explicitZoneLabelPosition(item);
    if (explicit) return explicit;
    const legacy = getZoneLabelAlign(item);
    return legacy === "left" ? "bottom-left" : legacy === "right" ? "bottom-right" : "bottom";
  }

  function getZoneLabelSize(item) {
    const size = Number(item?.labelSize);
    return clamp(Number.isFinite(size) && size > 0 ? Math.round(size) : 100, ZONE_LABEL_MIN_SIZE, ZONE_LABEL_MAX_SIZE);
  }

  // Leave at least 1 mm between opposite strips. Missing width keeps the
  // original view-specific defaults on plans created before this control.
  function maxTapeWidth(item) {
    return Math.max(1, Math.floor((Math.min(item.w, item.h) - 1) / 2));
  }

  function getTapeWidth(item) {
    const mm = Number(item?.tapeWidthMm);
    return isTapedZone(item) && Number.isFinite(mm) && mm > 0
      ? clamp(Math.round(mm), 1, maxTapeWidth(item)) : undefined;
  }

  function zoneLabelAnchor(position, w, h, inset) {
    return {
      x: position === "left" ? inset : position === "right" ? w - inset : w / 2,
      y: position === "top" ? inset : position === "bottom" ? h - inset : h / 2,
      vertical: position === "left" || position === "right"
    };
  }

  function cleanZoneNote(note) {
    return String(note || "")
      .replace(ZONE_ALIGN_TAG_RE, " ")
      .replace(ZONE_BG_TAG_RE, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function encodeZoneNote(note, align, showBg = undefined, itemOrType = null) {
    const base = cleanZoneNote(note);
    const tags = [];
    const normAlign = align === "left" || align === "right" ? align : "center";
    if (normAlign !== "center") tags.push(`[[align:${normAlign}]]`);
    if (typeof showBg === "boolean") {
      const def = itemOrType ? defaultZoneShowBg(itemOrType) : false;
      if (showBg !== def) tags.push(`[[bg:${showBg ? "show" : "hide"}]]`);
    } else {
      const existingBg = ZONE_BG_TAG_RE.exec(String(note || ""));
      if (existingBg) tags.push(`[[bg:${existingBg[1].toLowerCase()}]]`);
    }
    return [base, ...tags].filter(Boolean).join(" ");
  }

  function resolveInitialPlanKey(plans = [], designatedKey = "") {
    const visible = (Array.isArray(plans) ? plans : []).filter((p) => p && !INTERNAL_PLAN_KEYS.has(p.planKey));
    const trimmedRef = String(designatedKey || "").trim();
    if (trimmedRef && visible.some((p) => p.planKey === trimmedRef)) {
      return trimmedRef;
    }
    const basePlan = visible.find((p) => p.planKey === BASE_PLAN_KEY || p.isBase);
    if (basePlan) return basePlan.planKey;
    const firstNamed = visible.find((p) => !p.isBase);
    if (firstNamed) return firstNamed.planKey;
    return BASE_PLAN_KEY;
  }

  function defaultPlanName(planKey) {
    if (planKey === BASE_PLAN_KEY) return "기본 레이아웃";
    if (planKey === "main") return "레이아웃 1";
    const m = /^layout-(\d+)$/.exec(String(planKey || ""));
    if (m) return `레이아웃 ${m[1]}`;
    return String(planKey || "레이아웃 1");
  }

  function nextLayoutSlot(plans = []) {
    const usedNums = new Set();
    for (const p of plans) {
      if (p.planKey === "main") usedNums.add(1);
      const m = /^layout-(\d+)$/.exec(String(p.planKey || ""));
      if (m) usedNums.add(Number(m[1]));
    }
    let n = 1;
    while (usedNums.has(n)) n += 1;
    return { planKey: `layout-${n}`, name: `레이아웃 ${n}` };
  }

  function computeFitZoom(cols, rows, viewportWidth, viewportHeight, mode = "2d", view3d = { yaw: -40, tilt: 54 }) {
    const vpW = Number(viewportWidth) || 0;
    const vpH = Number(viewportHeight) || 0;
    if (vpW <= 0 || vpH <= 0) return 1;
    const availW = Math.max(160, vpW - 110);
    const availH = Math.max(160, vpH - 104);

    if (mode === "3d") {
      const availW3d = Math.max(180, vpW - 56);
      const availH3d = Math.max(180, vpH - 56);
      const cell3d = 18;
      const w3d = Math.max(1, cols) * cell3d;
      const h3d = Math.max(1, rows) * cell3d;
      const yawRad = ((Number(view3d?.yaw) || -40) * Math.PI) / 180;
      const tiltRad = ((Number(view3d?.tilt) || 54) * Math.PI) / 180;
      const cosY = Math.abs(Math.cos(yawRad));
      const sinY = Math.abs(Math.sin(yawRad));
      const projW = w3d * cosY + h3d * sinY + 24;
      const projH = (w3d * sinY + h3d * cosY) * Math.max(0.25, Math.cos(tiltRad)) + 84;
      const raw = Math.min(availW3d / projW, availH3d / projH, 1.15);
      return clamp(Math.floor(raw * 100) / 100, 0.25, 1.15);
    }

    const boardW = Math.max(1, cols) * BASE_CELL_PX;
    const boardH = Math.max(1, rows) * BASE_CELL_PX;
    const raw = Math.min(availW / boardW, availH / boardH, 1.15);
    return clamp(Math.floor(raw * 100) / 100, 0.25, 1.15);
  }

  function apply3dOrbitDrag(start, dx, dy) {
    return {
      yaw: (Number(start?.yaw) || 0) - dx * 0.45,
      tilt: clamp((Number(start?.tilt) || 54) - dy * 0.3, 5, 85)
    };
  }

  function computeWheelZoom(currentZoom, deltaY, options = {}) {
    const cur = clamp(Number(currentZoom) || 1, MIN_ZOOM, MAX_ZOOM);
    const dy = Number(deltaY) || 0;
    if (!dy) return cur;
    const isPinch = options.ctrlKey === true || options.metaKey === true;
    const clampedDy = clamp(dy, -160, 160);
    const sensitivity = isPinch ? 0.0085 : 0.0018;
    const factor = Math.exp(-clampedDy * sensitivity);
    return clamp(Number((cur * factor).toFixed(4)), MIN_ZOOM, MAX_ZOOM);
  }

  function computeZoomPan(view, prevZoom, nextZoom, offsetX, offsetY) {
    const x = Number(view?.x) || 0;
    const y = Number(view?.y) || 0;
    if (!prevZoom || prevZoom === nextZoom) return { x, y };
    const ratio = nextZoom / prevZoom;
    return {
      x: x + offsetX * (1 - ratio),
      y: y + offsetY * (1 - ratio)
    };
  }

  function computeEdgeResize(original, edge, dxMm, dyMm, floorW, floorH, step = GRID_MM) {
    const dir = String(edge || "se");
    const hasE = dir.includes("e");
    const hasW = dir.includes("w");
    const hasS = dir.includes("s");
    const hasN = dir.includes("n");
    if (!hasE && !hasW && !hasS && !hasN) return null;

    const minW = minimumSize(original, "w");
    const minH = minimumSize(original, "h");
    // Keep the length on the selected grid. Thickness needs millimetre precision.
    const stepW = minW === MIN_WALL_MM ? 1 : step;
    const stepH = minH === MIN_WALL_MM ? 1 : step;
    const normAngle = degrees(original.angle);
    if (normAngle % 90 === 0) {
      const swapped = normAngle === 90 || normAngle === 270;
      const [minX, minY] = swapped ? [minH, minW] : [minW, minH];
      const [stepX, stepY] = swapped ? [stepH, stepW] : [stepW, stepH];
      const origBox = footprint(original);
      const left = origBox.x;
      const right = origBox.x + origBox.w;
      const top = origBox.y;
      const bottom = origBox.y + origBox.h;

      let worldE = false;
      let worldW = false;
      let worldS = false;
      let worldN = false;
      if (normAngle === 0) {
        worldE = hasE; worldW = hasW; worldS = hasS; worldN = hasN;
      } else if (normAngle === 90) {
        worldS = hasE; worldN = hasW; worldW = hasS; worldE = hasN;
      } else if (normAngle === 180) {
        worldW = hasE; worldE = hasW; worldN = hasS; worldS = hasN;
      } else {
        worldN = hasE; worldS = hasW; worldE = hasS; worldW = hasN;
      }

      let nextLeft = left;
      let nextRight = right;
      let nextTop = top;
      let nextBottom = bottom;

      if (worldE) {
        const minRight = stepX > minX
          ? Math.min(floorW, Math.ceil((left + minX) / stepX) * stepX)
          : left + minX;
        nextRight = clamp(snapValue(right + dxMm, stepX), Math.max(left + minX, minRight), floorW);
      } else if (worldW) {
        const maxLeft = stepX > minX
          ? Math.max(0, Math.floor((right - minX) / stepX) * stepX)
          : right - minX;
        nextLeft = clamp(snapValue(left + dxMm, stepX), 0, Math.min(right - minX, maxLeft));
      }

      if (worldS) {
        const minBottom = stepY > minY
          ? Math.min(floorH, Math.ceil((top + minY) / stepY) * stepY)
          : top + minY;
        nextBottom = clamp(snapValue(bottom + dyMm, stepY), Math.max(top + minY, minBottom), floorH);
      } else if (worldN) {
        const maxTop = stepY > minY
          ? Math.max(0, Math.floor((bottom - minY) / stepY) * stepY)
          : bottom - minY;
        nextTop = clamp(snapValue(top + dyMm, stepY), 0, Math.min(bottom - minY, maxTop));
      }

      const boxW = nextRight - nextLeft;
      const boxH = nextBottom - nextTop;
      if (boxW < minX || boxH < minY) return null;
      const next = {
        ...original,
        x: nextLeft,
        y: nextTop,
        w: swapped ? boxH : boxW,
        h: swapped ? boxW : boxH
      };
      return place(next, floorW, floorH) ? next : null;
    }

    const rad = (normAngle * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const localDx = c * dxMm + s * dyMm;
    const localDy = -s * dxMm + c * dyMm;

    let w = original.w;
    let h = original.h;
    if (hasE) w = Math.max(minW, snapValue(original.w + localDx, stepW));
    else if (hasW) w = Math.max(minW, snapValue(original.w - localDx, stepW));
    if (hasS) h = Math.max(minH, snapValue(original.h + localDy, stepH));
    else if (hasN) h = Math.max(minH, snapValue(original.h - localDy, stepH));

    const next = { ...original, w, h };
    const before = footprint(original);
    const after = footprint(next);
    const dw = w - original.w;
    const dh = h - original.h;
    const scx = hasE ? dw / 2 : hasW ? -dw / 2 : 0;
    const scy = hasS ? dh / 2 : hasN ? -dh / 2 : 0;
    const wcx = c * scx - s * scy;
    const wcy = s * scx + c * scy;
    const rawX = original.x + (before.w - after.w) / 2 + wcx;
    const rawY = original.y + (before.h - after.h) / 2 + wcy;

    if (
      Math.round(rawX) < 0
      || Math.round(rawY) < 0
      || Math.round(rawX) + after.w > floorW
      || Math.round(rawY) + after.h > floorH
    ) {
      return null;
    }
    next.x = Math.round(rawX);
    next.y = Math.round(rawY);
    return place(next, floorW, floorH) ? next : null;
  }

  function computeDragMove(original, dxMm, dyMm, others, floorW, floorH, options = {}) {
    const useGridSnap = options.gridSnap !== false;
    const useAlignGuides = options.alignGuides !== false;
    const box = footprint(original);
    const maxX = Math.max(0, floorW - box.w);
    const maxY = Math.max(0, floorH - box.h);
    const rawX = clamp(original.x + dxMm, 0, maxX);
    const rawY = clamp(original.y + dyMm, 0, maxY);

    if (useGridSnap) {
      let nextX = clamp(snapValue(rawX, GRID_MM), 0, maxX);
      let nextY = clamp(snapValue(rawY, GRID_MM), 0, maxY);
      let snapX = null;
      let snapY = null;
      let snapXKind = null;
      let snapYKind = null;
      if (useAlignGuides) {
        const centerSnap = findCenterSnap({ ...box, x: rawX, y: rawY }, others, floorW, floorH, 80);
        const gridAligned = findSmartSnap({ ...box, x: nextX, y: nextY }, others, floorW, floorH, 2);
        if (centerSnap.snapX !== null && (centerSnap.x !== nextX || gridAligned.snapX === null)) {
          nextX = clamp(centerSnap.x, 0, maxX);
          snapX = centerSnap.snapX;
          snapXKind = "center";
        } else if (gridAligned.snapX !== null) {
          snapX = gridAligned.snapX;
          snapXKind = gridAligned.snapXKind;
        }
        if (centerSnap.snapY !== null && (centerSnap.y !== nextY || gridAligned.snapY === null)) {
          nextY = clamp(centerSnap.y, 0, maxY);
          snapY = centerSnap.snapY;
          snapYKind = "center";
        } else if (gridAligned.snapY !== null) {
          snapY = gridAligned.snapY;
          snapYKind = gridAligned.snapYKind;
        }
      }
      return { x: nextX, y: nextY, snapX, snapY, snapXKind, snapYKind };
    }

    let nextX = rawX;
    let nextY = rawY;
    let snapX = null;
    let snapY = null;
    let snapXKind = null;
    let snapYKind = null;
    if (useAlignGuides) {
      const snapped = findSmartSnap({ ...box, x: nextX, y: nextY }, others, floorW, floorH, 90);
      if (snapped.snapX !== null) {
        nextX = clamp(Math.round(snapped.x), 0, maxX);
        snapX = snapped.snapX;
        snapXKind = snapped.snapXKind;
      }
      if (snapped.snapY !== null) {
        nextY = clamp(Math.round(snapped.y), 0, maxY);
        snapY = snapped.snapY;
        snapYKind = snapped.snapYKind;
      }
    }
    nextX = snapX === null ? clamp(snapValue(rawX, QUARTER_GRID_MM), 0, maxX) : nextX;
    nextY = snapY === null ? clamp(snapValue(rawY, QUARTER_GRID_MM), 0, maxY) : nextY;
    return { x: nextX, y: nextY, snapX, snapY, snapXKind, snapYKind };
  }

  function computeMoveDeltaMm(rawDx, rawDy, unit = "cell") {
    const xVal = Number(rawDx) || 0;
    const yVal = Number(rawDy) || 0;
    const scale = unit === "cell" ? GRID_MM : 1;
    return {
      dxMm: Math.round(xVal * scale),
      dyMm: Math.round(yVal * scale)
    };
  }

  function moveItemsByDelta(items, selectedSet, dxMm, dyMm, floorW, floorH) {
    const dx = Math.round(Number(dxMm) || 0);
    const dy = Math.round(Number(dyMm) || 0);
    if (!dx && !dy) return { movedCount: 0, items };
    let movedCount = 0;
    const nextItems = items.map((item) => {
      if (!selectedSet.has(item.id) || item.locked) return item;
      const next = { ...item, x: item.x + dx, y: item.y + dy };
      place(next, floorW, floorH);
      if (next.x !== item.x || next.y !== item.y) {
        movedCount += 1;
        return next;
      }
      return item;
    });
    return { movedCount, items: nextItems };
  }

  function findItemsInSelectionBox(items, boxMm) {
    if (!Array.isArray(items) || !boxMm) return [];
    const minX = Math.min(boxMm.x1, boxMm.x2);
    const maxX = Math.max(boxMm.x1, boxMm.x2);
    const minY = Math.min(boxMm.y1, boxMm.y2);
    const maxY = Math.max(boxMm.y1, boxMm.y2);
    if (maxX - minX < 1 && maxY - minY < 1) return [];
    const hits = [];
    for (const item of items) {
      const box = footprint(item);
      if (box.x <= maxX && box.x + box.w >= minX && box.y <= maxY && box.y + box.h >= minY) {
        hits.push(item.id);
      }
    }
    return hits;
  }

  function computeItemLabelLayout(item, cellPx = BASE_CELL_PX) {
    const wPx = Math.max(8, (item.w / GRID_MM) * cellPx);
    const hPx = Math.max(8, (item.h / GRID_MM) * cellPx);
    const rad = ((item.angle || 0) * Math.PI) / 180;
    const c = Math.abs(Math.cos(rad));
    const s = Math.abs(Math.sin(rad));
    const fpW = wPx * c + hPx * s;
    const fpH = wPx * s + hPx * c;
    const availW = Math.min(fpW, c > 1e-4 ? wPx / c : fpW, s > 1e-4 ? hPx / s : fpW);
    const availH = Math.min(fpH, c > 1e-4 ? hPx / c : fpH, s > 1e-4 ? wPx / s : fpH);
    const hideDimByShape = item.shape === "entry" || item.shape === "wall";

    if (item.shape === "wall") {
      return {
        mode: "wall",
        showDim: false,
        wrap: false,
        availW,
        availH,
        widthPx: null,
        nameSize: 9.5,
        dimSize: 8
      };
    }

    // 1. Standard 2-line stacked layout when box has comfortable height & width
    if (availH >= 34 && availW >= 50) {
      const compactTwoLine = availW < 76 || availH < 44;
      const nameSize = compactTwoLine
        ? clamp(Number(Math.min(availW * 0.165, availH * 0.25).toFixed(1)), 8.5, 10)
        : 11;
      const dimSize = compactTwoLine
        ? clamp(Number((nameSize * 0.82).toFixed(1)), 7.2, 8.5)
        : 9.5;
      return {
        mode: "stacked",
        showDim: !hideDimByShape,
        wrap: false,
        compact: compactTwoLine,
        availW,
        availH,
        widthPx: Math.max(24, Math.round(availW - (compactTwoLine ? 6 : 10))),
        nameSize,
        dimSize
      };
    }

    // 2. Wide & short strip (e.g., 29,250×450 storage strip or 2,700×450 conveyor)
    if (availH >= 15 && availW >= 104) {
      const innerH = Math.max(10, availH - 4);
      const nameSize = clamp(Number((innerH * 0.6).toFixed(1)), 8.5, 11);
      const dimSize = clamp(Number((nameSize * 0.85).toFixed(1)), 7.5, 9.5);
      return {
        mode: "inline",
        showDim: !hideDimByShape,
        wrap: false,
        availW,
        availH,
        widthPx: Math.max(40, Math.round(availW - 8)),
        nameSize,
        dimSize
      };
    }

    // 3. Tall & narrow vertical strip (e.g., 450×2,700 rotated conveyor)
    if (availW >= 15 && availW < 34 && availH >= 56) {
      const innerW = Math.max(10, availW - 4);
      const nameSize = clamp(Number((innerW * 0.58).toFixed(1)), 8, 10.5);
      const dimSize = clamp(Number((nameSize * 0.85).toFixed(1)), 7.5, 9);
      return {
        mode: "vertical",
        showDim: !hideDimByShape && availH >= 112,
        wrap: false,
        availW,
        availH,
        widthPx: Math.max(40, Math.round(availH - 8)),
        nameSize,
        dimSize
      };
    }

    // 4. Compact name-only (e.g., 1,800×450 entrance, 900×900 small machine, 900×450)
    if (availH >= 15 && availW >= 26) {
      const innerH = Math.max(10, availH - 4);
      const nameSize = clamp(Number(Math.min(innerH * 0.6, (availW - 4) * 0.24).toFixed(1)), 7.5, 10.5);
      return {
        mode: "compact",
        showDim: false,
        wrap: availH >= 28 && availW >= 32,
        availW,
        availH,
        widthPx: Math.max(20, Math.round(availW - 4)),
        nameSize,
        dimSize: 8
      };
    }

    // 5. Micro / ultra-thin asset: float a crisp pill badge on hover/selection instead of squishing text
    return {
      mode: "pill",
      showDim: !hideDimByShape,
      wrap: false,
      availW,
      availH,
      widthPx: null,
      nameSize: 10,
      dimSize: 8.5
    };
  }

  function hexToRgba(hex, alpha) {
    const clean = String(hex || "#2563EB").replace("#", "");
    const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.slice(0, 6);
    const num = parseInt(full, 16);
    if (!Number.isFinite(num)) return `rgba(37, 99, 235, ${alpha})`;
    return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
  }

  // Back to front. Keep the model array unchanged: it is also used for
  // door hosting, snapping and the 3D renderer's physical depth ordering.
  const LAYER_ACTIONS = { back: "맨 뒤로", lower: "뒤로", raise: "앞으로", front: "맨 앞으로" };

  function layerItems(layout) {
    if (!layout.layerOrder?.length) {
      const rank = item => (isTapedZone(item) || isCartLine(item)) ? 0 : item.type === "swing_door" ? 2 : 1;
      return [...layout.items].sort((a, b) => rank(a) - rank(b));
    }
    const remaining = new Map(layout.items.map(it => [it.id, it]));
    const ordered = [];
    for (const id of layout.layerOrder) {
      if (!remaining.has(id)) continue;
      ordered.push(remaining.get(id));
      remaining.delete(id);
    }
    return ordered.concat([...remaining.values()]);
  }

  function moveLayers(ordered, selectedIds, action) {
    const moving = it => selectedIds.has(it.id) && !it.locked;
    const result = [...ordered];
    if (action === "front" || action === "back") {
      const picked = result.filter(moving);
      const rest = result.filter(it => !moving(it));
      return action === "front" ? rest.concat(picked) : picked.concat(rest);
    }
    if (action !== "raise" && action !== "lower") return result;
    const step = action === "raise" ? 1 : -1;
    for (let i = step > 0 ? result.length - 2 : 1; i >= 0 && i < result.length; i -= step) {
      if (moving(result[i]) && !moving(result[i + step])) {
        [result[i], result[i + step]] = [result[i + step], result[i]];
      }
    }
    return result;
  }

  function buildPrintDocumentHtml(layoutData, meta = {}) {
    const safe = sanitizeLayout(layoutData);
    const metrics = computeFloorMetrics(safe.cols, safe.rows);
    const cellPx = 28;
    const padLeft = 46;
    const padTop = 34;
    const padRight = 18;
    const padBottom = 18;
    const boardW = safe.cols * cellPx;
    const boardH = safe.rows * cellPx;
    const svgW = padLeft + boardW + padRight;
    const svgH = padTop + boardH + padBottom;
    const planName = String(meta.planName || safe.name || "현장 도면").trim() || "현장 도면";
    const now = new Date();
    const pad2 = (n) => String(n).padStart(2, "0");
    const todayStr = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;

    const toPx = (mm) => (mm / GRID_MM) * cellPx;
    // Legacy plans print doors last. Explicit stacking overrides that default.
    const printItems = safe.layerOrder ? layerItems(safe) : [
      ...safe.items.filter((item) => item.type !== "swing_door"),
      ...safe.items.filter((item) => item.type === "swing_door")
    ];
    const svgItems = printItems.map((item) => {
      const pos = canvasPosition(item, cellPx);
      const x = padLeft + pos.left;
      const y = padTop + pos.top;
      const w = displaySize(item, "w", toPx(item.w), 6);
      const h = displaySize(item, "h", toPx(item.h), 6);
      const cx = x + w / 2;
      const cy = y + h / 2;
      const angle = item.angle || 0;
      const rotAttr = angle ? ` transform="rotate(${angle} ${cx.toFixed(1)} ${cy.toFixed(1)})"` : "";
      const c = item.color || "#2563EB";
      const dimLabel = `${item.w.toLocaleString()}×${item.h.toLocaleString()}`;

      // Structural symbols and tiny assets have no printed name by default.
      // Keep explicit labels outside the symbol transform so flips never mirror text.
      const symbolName = item.showName === true
        ? `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" dominant-baseline="central" text-anchor="middle" font-size="9.5" font-weight="700" fill="#0f172a" stroke="white" stroke-width="2" paint-order="stroke">${escapeHtml(item.name)}</text>`
        : "";

      if (item.type === "swing_door") {
        const s = w / 100;
        const sy = h / 100;
        const fx = item.flipX ? -1 : 1;
        const fy = item.flipY ? -1 : 1;
        const threshold = doorThresholdWidth(item, safe.items, toPx);
        const doorTransform = (angle || fx < 0 || fy < 0)
          ? ` transform="translate(${cx.toFixed(1)} ${cy.toFixed(1)})${angle ? ` rotate(${angle})` : ""}${fx < 0 || fy < 0 ? ` scale(${fx} ${fy})` : ""} translate(${(-cx).toFixed(1)} ${(-cy).toFixed(1)})"`
          : "";
        return `<g${doorTransform}>
          <line x1="${x.toFixed(1)}" y1="${(y + h).toFixed(1)}" x2="${(x + w).toFixed(1)}" y2="${(y + h).toFixed(1)}" stroke="#ffffff" stroke-width="${threshold}" />
          <path d="M ${x.toFixed(1)} ${(y + h).toFixed(1)} A ${(100 * s).toFixed(1)} ${(100 * sy).toFixed(1)} 0 0 1 ${(x + w).toFixed(1)} ${y.toFixed(1)}" fill="none" stroke="${escapeHtml(c)}" stroke-width="1.4" stroke-dasharray="3 2" />
          <line x1="${(x + w).toFixed(1)}" y1="${y.toFixed(1)}" x2="${(x + w).toFixed(1)}" y2="${(y + h).toFixed(1)}" stroke="${escapeHtml(c)}" stroke-width="2.2" />
        </g>${symbolName}`;
      }

      if (item.type === "office_partition") {
        const isVertPart = h > w * 1.05;
        const lenPx = isVertPart ? h : w;
        const spanMm = isVertPart ? item.h : item.w;
        const bays = Math.max(1, Math.round(spanMm / (2 * GRID_MM)));
        let joints = "";
        for (let i = 1; i < bays; i++) {
          const offset = (lenPx * i) / bays;
          joints += isVertPart
            ? `<line x1="${x.toFixed(1)}" y1="${(y + offset).toFixed(1)}" x2="${(x + w).toFixed(1)}" y2="${(y + offset).toFixed(1)}" stroke="#64748b" stroke-width="1" />`
            : `<line x1="${(x + offset).toFixed(1)}" y1="${y.toFixed(1)}" x2="${(x + offset).toFixed(1)}" y2="${(y + h).toFixed(1)}" stroke="#64748b" stroke-width="1" />`;
        }
        const midLine = isVertPart
          ? `<line x1="${cx.toFixed(1)}" y1="${y.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${(y + h).toFixed(1)}" stroke="#94a3b8" stroke-width="0.9" />`
          : `<line x1="${x.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${(x + w).toFixed(1)}" y2="${cy.toFixed(1)}" stroke="#94a3b8" stroke-width="0.9" />`;
        return `<g${rotAttr}>
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${escapeHtml(c || "#E6DFD0")}" stroke="#64748b" stroke-width="${Math.min(1.3, w / 3, h / 3)}" rx="1" />
          ${midLine}
          ${joints}
        </g>${symbolName}`;
      }

      if (item.shape === "wall") {
        return `<g${rotAttr}><rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${escapeHtml(c)}" rx="1" /></g>${symbolName}`;
      }

      if (item.shape === "pillar") {
        return `<g${rotAttr}>
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${hexToRgba(c, 0.22)}" stroke="${escapeHtml(c)}" stroke-width="1.8" />
          <line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${(x + w).toFixed(1)}" y2="${(y + h).toFixed(1)}" stroke="${escapeHtml(c)}" stroke-width="1.1" />
          <line x1="${(x + w).toFixed(1)}" y1="${y.toFixed(1)}" x2="${x.toFixed(1)}" y2="${(y + h).toFixed(1)}" stroke="${escapeHtml(c)}" stroke-width="1.1" />
        </g>${symbolName}`;
      }

      if (isCartLine(item) && Array.isArray(item.points) && item.points.length >= 2) {
        const lineStyle = getCartLineStyle(item);
        const isHazard = lineStyle === "hazard";
        const isDashed = lineStyle === "dashed";
        const tapeMm = getCartLineTapeWidth(item);
        const tapeStrokeW = Math.max(1.8, toPx(tapeMm));
        const ptsAttr = item.points
          .map((pt) => `${(padLeft + toPx(item.x + pt.x)).toFixed(1)},${(padTop + toPx(item.y + pt.y)).toFixed(1)}`)
          .join(" ");
        const strokeAttr = isHazard ? "url(#fpHazardTape)" : escapeHtml(c);
        const dashAttr = isDashed ? ` stroke-dasharray="${(tapeStrokeW * 2.4).toFixed(1)} ${(tapeStrokeW * 1.5).toFixed(1)}"` : "";
        let nameTag = "";
        if (item.showName === true) {
          const anchor = getCartLineLabelAnchor(item);
          const lx = padLeft + toPx(item.x + anchor.x);
          const ly = padTop + toPx(item.y + anchor.y);
          const textLen = Math.max(26, item.name.length * 8.5 + 12);
          const pillFill = isHazard ? "#18181b" : escapeHtml(c);
          const pillStroke = isHazard ? "#facc15" : "#ffffff";
          const pillText = isHazard ? "#facc15" : "#ffffff";
          nameTag = `<g transform="translate(${lx.toFixed(1)} ${ly.toFixed(1)})${Math.abs(anchor.angle) > 1 ? ` rotate(${anchor.angle.toFixed(1)})` : ""}">
            <rect x="${(-textLen / 2).toFixed(1)}" y="-8" width="${textLen.toFixed(1)}" height="16" rx="3" fill="${pillFill}" stroke="${pillStroke}" stroke-width="1" />
            <text x="0" y="0" dominant-baseline="central" text-anchor="middle" font-size="9.5" font-weight="700" fill="${pillText}">${escapeHtml(item.name)}</text>
          </g>`;
        }
        return `<g>
          <polyline points="${ptsAttr}" fill="none" stroke="rgba(15,23,42,0.28)" stroke-width="${(tapeStrokeW + 1).toFixed(2)}" stroke-linecap="square" stroke-linejoin="miter"${dashAttr} />
          <polyline points="${ptsAttr}" fill="none" stroke="${strokeAttr}" stroke-width="${tapeStrokeW.toFixed(2)}" stroke-linecap="square" stroke-linejoin="miter"${dashAttr} />
          ${nameTag}
        </g>`;
      }

      if (isTapedZone(item)) {
        const isHazard = item.type === "hazard_zone";
        const align = getZoneLabelAlign(item);
        const position = explicitZoneLabelPosition(item);
        const scale = getZoneLabelSize(item) / 100;
        const showBg = getZoneShowBg(item);
        const tapeMm = getTapeWidth(item);
        const tapeStrokeW = tapeMm ? toPx(tapeMm) : clamp(Math.min(w, h) * 0.08, 4.5, 7);
        const fill = !showBg ? "none" : (isHazard ? "rgba(250, 204, 21, 0.14)" : hexToRgba(c, 0.10));
        const strokeAttr = isHazard ? 'url(#fpHazardTape)' : escapeHtml(c);
        const anchorMap = { left: "start", center: "middle", right: "end" };
        const textX = align === "left" ? x + tapeStrokeW + 6 : align === "right" ? x + w - tapeStrokeW - 6 : cx;
        const labelY = y + h - tapeStrokeW / 2;
        const textLen = Math.max(26, item.name.length * 8.5 + 12) * scale;
        const pillX = align === "left" ? textX - 4 : align === "right" ? textX - textLen + 4 : textX - textLen / 2;
        const pillFill = isHazard ? "#18181b" : escapeHtml(c);
        const pillStroke = isHazard ? "#facc15" : "#ffffff";
        const pillText = isHazard ? "#facc15" : "#ffffff";
        const badgeH = 16 * scale;
        const anchor = position && zoneLabelAnchor(position, w, h, tapeStrokeW / 2);
        const nameTag = anchor ? `<g transform="translate(${(x + anchor.x).toFixed(1)} ${(y + anchor.y).toFixed(1)})${anchor.vertical ? " rotate(-90)" : ""}">
          <rect x="${(-textLen / 2).toFixed(1)}" y="${(-badgeH / 2).toFixed(1)}" width="${textLen.toFixed(1)}" height="${badgeH.toFixed(1)}" rx="${3 * scale}" fill="${pillFill}" stroke="${pillStroke}" stroke-width="${scale}" />
          <text x="0" y="0" dominant-baseline="central" text-anchor="middle" font-size="${9.5 * scale}" font-weight="700" fill="${pillText}">${escapeHtml(item.name)}</text>
        </g>` : `<rect x="${pillX.toFixed(1)}" y="${(labelY - badgeH / 2).toFixed(1)}" width="${textLen.toFixed(1)}" height="${badgeH.toFixed(1)}" rx="${3 * scale}" fill="${pillFill}" stroke="${pillStroke}" stroke-width="${scale}" />
          <text x="${textX.toFixed(1)}" y="${labelY.toFixed(1)}" dominant-baseline="central" text-anchor="${anchorMap[align]}" font-size="${9.5 * scale}" font-weight="700" fill="${pillText}">${escapeHtml(item.name)}</text>`;
        return `<g${rotAttr}>
          <rect x="${(x + tapeStrokeW / 2).toFixed(1)}" y="${(y + tapeStrokeW / 2).toFixed(1)}" width="${Math.max(4, w - tapeStrokeW).toFixed(1)}" height="${Math.max(4, h - tapeStrokeW).toFixed(1)}" rx="2" fill="${fill}" stroke="${strokeAttr}" stroke-width="${tapeStrokeW.toFixed(tapeMm ? 3 : 1)}" />
          ${item.showName === false ? "" : nameTag}
        </g>`;
      }

      const isRoom = item.shape === "room";
      const isZone = item.shape === "zone";
      const isEntry = item.shape === "entry";
      const fill = (hasBgToggle(item) && !getZoneShowBg(item))
        ? "none"
        : (isRoom ? "#ffffff" : hexToRgba(c, isZone ? 0.08 : isEntry ? 0.14 : 0.12));
      const stroke = isRoom ? "#334155" : c;
      const strokeWidth = isRoom ? 2.2 : 1.6;
      const dash = isZone ? ' stroke-dasharray="5 3"' : "";
      const rx = isRoom ? 0 : 4;
      const lbl = computeItemLabelLayout(item, cellPx);
      const titleSize = clamp(Number((lbl.nameSize * 1.08).toFixed(1)), 7.5, 13);
      const subSize = clamp(Number((lbl.dimSize * 1.05).toFixed(1)), 7, 10);
      const baseRot = lbl.mode === "vertical" ? -angle - 90 : -angle;
      const labelRot = baseRot ? ` transform="rotate(${baseRot} ${cx.toFixed(1)} ${cy.toFixed(1)})"` : "";

      let labelSvg = "";
      if (lbl.mode === "stacked") {
        const showSub = lbl.showDim && !isEntry;
        labelSvg = `<g${labelRot}>
          <text x="${cx.toFixed(1)}" y="${(showSub ? cy - subSize * 0.45 : cy + titleSize * 0.35).toFixed(1)}" text-anchor="middle" font-size="${titleSize}" font-weight="700" fill="#0f172a">${escapeHtml(item.name)}</text>
          ${showSub ? `<text x="${cx.toFixed(1)}" y="${(cy + subSize * 1.15).toFixed(1)}" text-anchor="middle" font-size="${subSize}" font-weight="500" fill="#475569">${escapeHtml(dimLabel)}</text>` : ""}
        </g>`;
      } else if (lbl.mode === "inline" || lbl.mode === "vertical") {
        const showSub = lbl.showDim && !isEntry;
        labelSvg = `<g${labelRot}>
          <text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" dominant-baseline="central" text-anchor="middle" font-size="${titleSize}" font-weight="700" fill="#0f172a">${escapeHtml(item.name)}${showSub ? `<tspan dx="6" font-size="${subSize}" font-weight="500" fill="#475569">${escapeHtml(dimLabel)}</tspan>` : ""}</text>
        </g>`;
      } else if (lbl.mode === "compact") {
        labelSvg = `<g${labelRot}>
          <text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" dominant-baseline="central" text-anchor="middle" font-size="${titleSize}" font-weight="700" fill="#0f172a">${escapeHtml(item.name)}</text>
        </g>`;
      }

      return `<g${rotAttr}>
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx}" fill="${fill}" stroke="${escapeHtml(stroke)}" stroke-width="${strokeWidth}"${dash} />
        ${isModularBench(item) ? benchPlan(item, x, y, w, h) : ""}
        ${isAirConditioner(item) ? acPlan(item, x, y, w, h) : ""}
        ${item.type === "screw_compressor" ? compressorPlan(item, x, y, w, h) : ""}
        ${item.type === "cabinet_dryer" ? cabinetDryerPlan(item, x, y, w, h) : ""}
        ${item.showName === false ? "" : labelSvg}
      </g>${lbl.mode === "pill" ? symbolName : ""}`;
    }).join("");

    return `<!doctype html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <title>(주)승진 현장 도면 - ${escapeHtml(planName)}</title>
  <style>
    @page { size: A4 landscape; margin: 5mm; }
    * { box-sizing: border-box; }
    html, body {
      width: 100%;
      height: 100%;
      margin: 0;
      padding: 0;
      overflow: hidden;
      background: #ffffff;
      color: #0f172a;
      font-family: "Pretendard Variable", Pretendard, "Noto Sans KR", -apple-system, BlinkMacSystemFont, sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .fp-print-page {
      width: 100vw;
      height: 100vh;
      display: flex;
      flex-direction: column;
      gap: 2.5mm;
      padding: 1mm;
    }
    .fp-print-header {
      flex: none;
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 2mm;
      border-bottom: 1.5px solid #082a62;
    }
    .fp-print-title {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      font-weight: 800;
      color: #082a62;
    }
    .fp-print-badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      color: #1d4ed8;
      font-size: 11px;
      font-weight: 700;
    }
    .fp-print-meta {
      font-size: 11px;
      font-weight: 600;
      color: #475569;
      font-variant-numeric: tabular-nums;
    }
    .fp-print-stage {
      flex: 1;
      min-height: 0;
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .fp-print-svg {
      width: 100%;
      height: 100%;
      display: block;
    }
  </style>
</head>
<body>
  <div class="fp-print-page">
    <header class="fp-print-header">
      <div class="fp-print-title">
        <span>(주)승진 현장 도면</span>
        <span class="fp-print-badge">${escapeHtml(planName)}</span>
      </div>
      <div class="fp-print-meta">
        ${formatMeters(metrics.widthMm)}m × ${formatMeters(metrics.heightMm)}m (${metrics.cols}×${metrics.rows}칸 · ${metrics.areaSqm} m² / ${metrics.pyeong}평) · 격자 1칸 ${GRID_MM}×${GRID_MM}mm · 항목 ${safe.items.length}개 · 출력일 ${todayStr}
      </div>
    </header>
    <main class="fp-print-stage">
      <svg class="fp-print-svg" viewBox="0 0 ${svgW} ${svgH}" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <pattern id="fpGrid" width="${cellPx}" height="${cellPx}" patternUnits="userSpaceOnUse" x="${padLeft}" y="${padTop}">
            <path d="M ${cellPx} 0 L 0 0 0 ${cellPx}" fill="none" stroke="#e2e8f0" stroke-width="0.8" />
          </pattern>
          <pattern id="fpHazardTape" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="12" height="12" fill="#facc15" />
            <rect width="6" height="12" fill="#18181b" />
          </pattern>
        </defs>
        <text x="${(padLeft + boardW / 2).toFixed(1)}" y="21" text-anchor="middle" font-size="12" font-weight="700" fill="#334155">${metrics.widthMm.toLocaleString()} mm (${metrics.cols}칸)</text>
        <text x="18" y="${(padTop + boardH / 2).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="700" fill="#334155" transform="rotate(-90 18 ${(padTop + boardH / 2).toFixed(1)})">${metrics.heightMm.toLocaleString()} mm (${metrics.rows}칸)</text>
        <rect x="${padLeft}" y="${padTop}" width="${boardW}" height="${boardH}" fill="#ffffff" />
        <rect x="${padLeft}" y="${padTop}" width="${boardW}" height="${boardH}" fill="url(#fpGrid)" />
        <rect x="${padLeft - 3}" y="${padTop - 3}" width="${boardW + 6}" height="${boardH + 6}" fill="none" stroke="#334155" stroke-width="1.6" />
        <rect x="${padLeft}" y="${padTop}" width="${boardW}" height="${boardH}" fill="none" stroke="#334155" stroke-width="1.2" />
        ${svgItems}
      </svg>
    </main>
  </div>
</body>
</html>`;
  }

  const COLOR_PALETTE = [
    "#2563EB",
    "#7C3AED",
    "#0D9488",
    "#D97706",
    "#EA580C",
    "#475569",
    "#DC2626"
  ];

  const ASSET_CATALOG = [
    // 인쇄 · 생산 기계 (455mm 격자 배수 기준)
    { type: "silk_printer", category: "machine", name: "실크 인쇄기", w: 3 * GRID_MM, h: 2 * GRID_MM, z: 1500, color: "#78B852", shape: "machine", icon: "ti-printer" },
    { type: "foil_printer", category: "machine", name: "박 인쇄기", w: 3 * GRID_MM, h: 2 * GRID_MM, z: 1600, color: "#D4A646", shape: "machine", icon: "ti-sparkles" },
    { type: "labeler", category: "machine", name: "라벨작업기", w: 3 * GRID_MM, h: 2 * GRID_MM, z: 1820, color: "#198477", shape: "machine", icon: "ti-tag" },
    { type: "auto_printer_1", category: "machine", name: "자동 1호기", w: 6 * GRID_MM, h: 4 * GRID_MM, z: 2730, color: "#659D39", shape: "machine", icon: "ti-cpu" },
    { type: "auto_printer_2", category: "machine", name: "자동 2호기", w: 6 * GRID_MM, h: 5 * GRID_MM, z: 2275, color: "#8D4759", shape: "machine", icon: "ti-cpu" },
    { type: "auto_printer_3", category: "machine", name: "자동 3호기", w: 6 * GRID_MM, h: 4 * GRID_MM, z: 2730, color: "#4D852E", shape: "machine", icon: "ti-cpu" },
    { type: "auto_printer_4", category: "machine", name: "자동 4호기", w: 6 * GRID_MM, h: 5 * GRID_MM, z: 2730, color: "#526073", shape: "machine", icon: "ti-cpu" },
    { type: "flame_treater", category: "machine", name: "화염 처리기", w: 6 * GRID_MM, h: 2 * GRID_MM, z: 1400, color: "#5C8A6E", shape: "machine", icon: "ti-flame" },
    { type: "uv_dryer", category: "machine", name: "UV 건조기", w: 6 * GRID_MM, h: 2 * GRID_MM, z: 1400, color: "#D97706", shape: "machine", icon: "ti-sun" },
    { type: "led_dryer", category: "machine", name: "신형 LED 건조기", w: 6 * GRID_MM, h: 2 * GRID_MM, z: 2000, color: "#399BD3", shape: "machine", icon: "ti-sun" },
    { type: "cabinet_dryer", category: "machine", name: "열풍 건조기 1", w: 3 * GRID_MM, h: 3 * GRID_MM, z: 5 * GRID_MM, color: "#AB793E", shape: "machine", icon: "ti-flame" },
    { type: "hot_dryer", category: "machine", name: "열풍 건조기", w: 5 * GRID_MM, h: 3 * GRID_MM, z: 1900, color: "#EA580C", shape: "machine", icon: "ti-flame" },
    { type: "packing_station", category: "machine", name: "포장대", w: PACKING_MODULE_MM, h: 3 * GRID_MM, z: 1000, color: "#99734C", shape: "machine", icon: "ti-table" },
    { type: "general_bench", category: "machine", name: "일반 작업대", w: BENCH_MODULE_MM, h: 2 * GRID_MM, z: 850, color: "#B28048", shape: "machine", icon: "ti-table" },
    { type: "workbench", category: "machine", name: "작업대 / 포장대", w: 4 * GRID_MM, h: 2 * GRID_MM, z: 850, color: "#0D9488", shape: "machine", icon: "ti-table" },
    { type: "powder_bench", category: "machine", name: "박가루 작업대", w: BENCH_MODULE_MM, h: 2 * GRID_MM, z: 1600, color: "#478A70", shape: "machine", icon: "ti-table" },
    // 공간 · 구조 (#105 도면 스타일)
    { type: "office", category: "structure", name: "사무실", w: 10 * GRID_MM, h: 8 * GRID_MM, z: 2600, color: "#475569", shape: "room", icon: "ti-door" },
    { type: "swing_door", category: "structure", name: "문", w: 900, h: 900, z: 2100, color: "#475569", shape: "entry" },
    { type: "partition", category: "structure", name: "가벽", w: 6 * GRID_MM, h: 150, z: 2400, color: "#475569", shape: "wall", icon: "ti-wall" },
    { type: "office_partition", category: "structure", name: "파티션", w: 6 * GRID_MM, h: 150, z: 1800, color: "#D6CEB8", shape: "wall", icon: "ti-layout-columns" },
    { type: "storage_rack", category: "structure", name: "보관 구역 / 랙", w: 6 * GRID_MM, h: 3 * GRID_MM, z: 2200, color: "#0D9488", shape: "zone", icon: "ti-packages" },
    { type: "work_waiting_zone", category: "structure", name: "작업대기", w: 6 * GRID_MM, h: 4 * GRID_MM, z: 100, color: "#EA580C", shape: "zone", icon: "ti-clock" },
    { type: "work_done_zone", category: "structure", name: "작업완료", w: 6 * GRID_MM, h: 4 * GRID_MM, z: 100, color: "#059669", shape: "zone", icon: "ti-check" },
    { type: "hazard_zone", category: "structure", name: "구획", w: 6 * GRID_MM, h: 4 * GRID_MM, z: 100, color: "#EAB308", shape: "zone", icon: "ti-alert-triangle" },
    { type: "cart_line", category: "structure", name: "카트 라인", w: 4 * GRID_MM, h: 1 * GRID_MM, z: 100, color: "#2563EB", shape: "line", tapeWidthMm: DEFAULT_CART_LINE_TAPE_MM, lineStyle: "solid", points: [{ x: 0, y: 0 }, { x: 4 * GRID_MM, y: 0 }], subtitle: "점 찍어 그리기 · Shift 직선" },
    { type: "shipping_zone", category: "structure", name: "출고 대기 구역", w: 8 * GRID_MM, h: 6 * GRID_MM, z: 120, color: "#2563EB", shape: "zone", icon: "ti-truck" },
    { type: "pillar", category: "structure", name: "기둥", w: GRID_MM, h: GRID_MM, z: 3000, color: "#475569", shape: "pillar", icon: "ti-square" },
    // 설비 · 기타
    { type: "pallet", category: "utility", name: "파레트", w: 3 * GRID_MM, h: 3 * GRID_MM, z: 180, color: "#475569", shape: "zone", icon: "ti-box" },
    { type: "stacked_pallet", category: "utility", name: "적재 파레트 (6층)", w: 3 * GRID_MM, h: 3 * GRID_MM, z: 1650, color: "#D97706", shape: "zone", icon: "ti-box" },
    { type: "air_conditioner_1", category: "utility", name: "에어컨 1호기", w: 3 * GRID_MM, h: GRID_MM, z: 2100, color: "#315B91", shape: "machine", icon: "ti-air-conditioning" },
    { type: "air_conditioner_2", category: "utility", name: "에어컨 2호기", w: 2 * GRID_MM, h: GRID_MM, z: 2100, color: "#4185A7", shape: "machine", icon: "ti-air-conditioning" },
    { type: "screw_compressor", category: "utility", name: "컴프레셔", w: 3 * GRID_MM, h: 2 * GRID_MM, z: 4 * GRID_MM, color: "#236AA9", shape: "machine", icon: "ti-wind" },
    { type: "compressor", category: "utility", name: "컴프레셔 / 집진기", w: 2 * GRID_MM, h: 2 * GRID_MM, z: 1300, color: "#DC2626", shape: "machine", icon: "ti-wind" },
    { type: "custom_zone", category: "utility", name: "자유 구역", w: 5 * GRID_MM, h: 4 * GRID_MM, z: 1200, color: "#7C3AED", shape: "room", icon: "ti-layout" }
  ];

  const ASSET_ICONS = {
    cabinet_dryer: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h14v15H3zM17 8h4v9h-4M6 9h8v10H6zM11 14h3M8 6V3h5V1M6 21v2m8-2v2"/></svg>',
    screw_compressor: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8h18v12H3zM12 8v12M5 11h5v3H5zm0 6h4m6-6h3M6 8V6H3V3h3a4 4 0 014 4v1M5 20v2m14-2v2"/></svg>',
    air_conditioner_1: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="2" width="16" height="20" rx="1"/><path d="M6 5h12M6 7h12M10 10h4M4 13h16M12 13v9M7 16h2m6 0h2M7 19h2m6 0h2"/></svg>',
    air_conditioner_2: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="1"/><path d="M8 5h8M8 8h8M11 11h2m-5 5h8m-8 3h8"/></svg>',
    packing_station: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 4h20v3H2zM4 7v11M20 7v11M7 15h10m-5 0v5m-4 1 4-1 4 1"/><rect x="8" y="9" width="8" height="5" rx="2"/></svg>',
    general_bench: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 5h20v3H2zM4 8v12M20 8v12M4 15h16v2H4zM3 20h2m14 0h2"/></svg>',
    powder_bench: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18v3H3zM5 7v14m14-14v14M2 13h20v2H2zM5 19h14M8 9h8"/></svg>',
    labeler: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="15" cy="7" r="5"/><circle cx="15" cy="7" r="1.5"/><path d="M10 7v8h10v5H4V9h4m6 6v-3"/></svg>',
    machine: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="6" width="16" height="12" rx="2"/><path d="M8 6V4h8v2M8 14h8"/></svg>',
    room: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16"/></svg>',
    swing_door: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1 20h3A16 16 0 0 1 20 4v16h3"/></svg>',
    wall: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="9" width="18" height="6" rx="1"/><path d="M9 9v6M15 9v6"/></svg>',
    office_partition: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="14" rx="1"/><path d="M3 8.5h18M12 4v14M6 18v2M18 18v2M4 20h4M16 20h4"/></svg>',
    zone: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="2" stroke-dasharray="3 2"/></svg>',
    work_waiting_zone: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2" stroke-width="2.4"/><path d="M8 15.5h8" stroke-width="2"/></svg>',
    work_done_zone: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2" stroke-width="2.4"/><path d="m8.5 12 2.4 2.4 4.6-4.8" stroke-width="2"/></svg>',
    hazard_zone: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2" stroke-width="2.4" stroke-dasharray="4 2"/><path d="M7 15.5h10" stroke-width="2"/></svg>',
    cart_line: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18V8h8v8h8V6" stroke-width="2.2"/><circle cx="4" cy="18" r="2" fill="currentColor"/><circle cx="12" cy="8" r="2" fill="currentColor"/><circle cx="12" cy="16" r="2" fill="currentColor"/><circle cx="20" cy="6" r="2" fill="currentColor"/></svg>',
    entry: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19V5h10v14M12 12h7m-3-3 3 3-3 3"/></svg>',
    pillar: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12"/><path d="m6 6 12 12M18 6 6 18"/></svg>'
  };

  function render3dPart({ x, y, w, h, z0 = 0, zh = 10, color, tone = "" }) {
    const rw = Math.max(2, Number(w.toFixed(1)));
    const rh = Math.max(2, Number(h.toFixed(1)));
    const rz = Math.max(2, Number(zh.toFixed(1)));
    const r0 = Number(z0.toFixed(1));
    const toneAttr = tone ? ` data-tone="${tone}"` : "";
    return `<div class="fp-3d-part"${toneAttr} style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${rw}px;height:${rh}px;--z0:${r0}px;--h:${rz}px;--c:${escapeHtml(color)};">`
      + `<div class="fp-3d-face fp-3d-front"></div>`
      + `<div class="fp-3d-face fp-3d-back"></div>`
      + `<div class="fp-3d-face fp-3d-right"></div>`
      + `<div class="fp-3d-face fp-3d-left"></div>`
      + `<div class="fp-3d-face fp-3d-top"></div>`
      + `</div>`;
  }

  function isModularBench(item) {
    return item.type === "powder_bench" || item.type === "general_bench" || item.type === "packing_station";
  }

  // Keep one editable footprint. The same station boundaries drive plan, print and 3D.
  function benchLayout(item) {
    // Packing stations include the aisle-side chair. Repeat across the desk, never into the aisle.
    const packing = item.type === "packing_station";
    const vertical = !packing && item.h > item.w;
    const length = vertical ? item.h : item.w;
    const depth = vertical ? item.w : item.h;
    const count = Math.max(1, Math.floor(length / (packing ? PACKING_MODULE_MM : BENCH_MODULE_MM)));
    return { vertical, count, span: length / count, depth };
  }

  function benchHint(item) {
    const { count } = benchLayout(item);
    if (item.type === "packing_station") {
      const width = (count + 1) * PACKING_MODULE_MM;
      return `포장대 ${count}세트 · 가로 ${width.toLocaleString("ko-KR")}mm부터 ${count + 1}세트`;
    }
    const next = (count + 1) * BENCH_MODULE_MM;
    return '작업대 ' + count + '대 · ' + next.toLocaleString("ko-KR") + 'mm부터 ' + (count + 1) + '대';
  }

  function cabinetDryerPlan(item, x = 0, y = 0, width = "100%", height = "100%") {
    return `<svg class="fp-cabinet-plan" x="${x}" y="${y}" width="${width}" height="${height}" viewBox="0 0 120 100" preserveAspectRatio="none" aria-hidden="true">
      <g transform="translate(${item.flipX ? 120 : 0} ${item.flipY ? 100 : 0}) scale(${item.flipX ? -1 : 1} ${item.flipY ? -1 : 1})" fill="${escapeHtml(item.color)}">
        <rect x="99" y="30" width="18" height="48" rx="2" opacity=".32"/>
        <path d="M99 73H117V78H99ZM9 90H87V95H9ZM64 96H85V99H64Z"/>
        <circle cx="49" cy="10" r="6" fill="none" stroke="${escapeHtml(item.color)}" stroke-width="2"/>
      </g>
    </svg>`;
  }

  function compressorPlan(item, x = 0, y = 0, width = "100%", height = "100%") {
    return `<svg class="fp-compressor-plan" x="${x}" y="${y}" width="${width}" height="${height}" viewBox="0 0 150 100" preserveAspectRatio="none" aria-hidden="true">
      <g transform="translate(${item.flipX ? 150 : 0} ${item.flipY ? 100 : 0}) scale(${item.flipX ? -1 : 1} ${item.flipY ? -1 : 1})" fill="${escapeHtml(item.color)}">
        <path d="M29 3H67V57H29Z" opacity=".13"/>
        <path d="M29 6H67M29 12H67M29 18H67M29 24H67" stroke="currentColor" opacity=".42" stroke-width="2"/>
        <path d="M14 89H70V96H14ZM73 92H140V96H73Z"/>
      </g>
    </svg>`;
  }

  function isAirConditioner(item) {
    return item.type === "air_conditioner_1" || item.type === "air_conditioner_2";
  }

  // A narrow grille marks the discharge edge in both the editor and the printout.
  function acPlan(item, x = 0, y = 0, width = "100%", height = "100%") {
    const grille = item.type === "air_conditioner_1" ? "M5 40H95 M5 43H95 M5 46H95" : "M9 43H91 M9 46H91";
    return `<svg class="fp-ac-plan" x="${x}" y="${y}" width="${width}" height="${height}" viewBox="0 0 100 50" preserveAspectRatio="none" aria-hidden="true">
      <path d="${grille}" fill="none" stroke="${escapeHtml(item.color)}" stroke-width="1.6" ${item.flipY ? 'transform="translate(0 50) scale(1 -1)"' : ""}/>
    </svg>`;
  }

  function benchPlan(item, x = 0, y = 0, width = "100%", height = "100%") {
    const { vertical, count } = benchLayout(item);
    const viewW = vertical ? 100 : 100 * count, viewH = vertical ? 100 * count : 100;
    const plain = item.type === "general_bench";
    const packing = item.type === "packing_station";
    const planClass = packing ? "fp-packing-plan" : plain ? "fp-general-plan" : "fp-powder-plan";
    const surface = packing
      ? `<rect x="2" y="1" width="96" height="44" rx="2" fill="#faf6ea" stroke="#b69a78"/>
         <path d="M3 42H97" stroke="#c6a37b"/>
         <g opacity=".78">
           <ellipse cx="50" cy="73" rx="29" ry="19" fill="none" stroke="#7c858a" stroke-width="2"/>
           <rect x="23" y="57" width="54" height="32" rx="9" fill="#45454a"/>
           <rect x="26" y="89" width="48" height="6" rx="3" fill="#22242b"/>
         </g>`
      : plain
        ? `<rect x="1" y="2" width="98" height="96" rx="3" fill="#f2d5a8" opacity=".65"/>
         <path d="M5 10Q25 8 47 11T95 10M5 90Q32 92 57 89T95 90" stroke="currentColor" opacity=".46" fill="none"/>`
        : `<rect x="3" y="4" width="94" height="16" rx="2" fill="#faf6e8" stroke="#b9b4a4" stroke-width="1"/>
        <rect x="25" y="34" width="50" height="53" rx="2" fill="#3b8ac7" opacity="0.24"/>`;
    const stations = Array.from({ length: count }, (_, i) => `
      <g data-fp-station="${i + 1}" transform="translate(${100 * i} 0)">
        ${surface}
        ${i ? '<path d="M0 0V100" stroke="currentColor" stroke-opacity=".52" stroke-width="1" vector-effect="non-scaling-stroke"/>' : ""}
      </g>`).join("");
    return `<svg class="${planClass}" data-count="${count}" data-vertical="${vertical}" aria-hidden="true" x="${x}" y="${y}" width="${width}" height="${height}"
      viewBox="0 0 ${viewW} ${viewH}" preserveAspectRatio="none"
      color="${escapeHtml(item.color)}">
      <g transform="translate(${item.flipX ? viewW : 0} ${item.flipY ? viewH : 0}) scale(${item.flipX ? -1 : 1} ${item.flipY ? -1 : 1})">
        <g${vertical ? ' transform="matrix(0 1 1 0 0 0)"' : ""}>${stations}</g>
      </g>
    </svg>`;
  }

  function buildPackingParts(item) {
    const { count, span, depth } = benchLayout(item);
    const deckDepth = depth * 0.45;
    const steel = "#dad4c2";
    const modules = Array.from({ length: count }, (_, index) => {
      const start = index * span, cx = start + span / 2, cy = depth * 0.725;
      const parts = [];
      function add(role, x, y, z0, w, h, zh, color = steel) {
        parts.push({ role, x, y, z0: z0 * item.z, w, h, zh: zh * item.z, color });
      }
      const frame = Math.min(46, span * 0.09, deckDepth * 0.12);
      const gap = Math.min(5, span * 0.02), pad = Math.min(16, span * 0.05, depth * 0.03);
      const left = start + pad, right = start + span - pad - frame, rear = pad, front = deckDepth - pad - frame;
      for (const x of [left, right]) {
        for (const y of [rear, front]) {
          add("foot", x - pad / 2, y - pad / 2, 0, frame + pad, frame + pad, 0.01);
          add("leg", x, y, 0.01, frame, frame, 0.806);
        }
        for (const level of [0.253, 0.762]) {
          add("side", x, rear + frame, level, frame, front - rear - frame, 0.054);
        }
      }
      // Leave the lower front open for the operator's knees.
      for (const y of [rear, front]) {
        add("rail", left + frame, y, 0.762, right - left - frame, frame, 0.054);
      }
      add("rail", left + frame, rear, 0.253, right - left - frame, frame, 0.054);
      add("deck", start + gap, 0, 0.816, span - 2 * gap, deckDepth, 0.034, "#c59e78");
      const size = Math.min(500, span * 0.67, depth * 0.37);
      add("support", cx - size * 0.045, cy + size * 0.43, 0.43, size * 0.09, size * 0.09, 0.37, "#27282d");
      add("column", cx - size * 0.065, cy - size * 0.065, 0.08, size * 0.13, size * 0.13, 0.39, "#b9c3cb");
      add("seat", cx - size / 2, cy - size * 0.44, 0.47, size, size * 0.88, 0.09, "#2c2c30");
      add("back", cx - size * 0.44, cy + size * 0.4, 0.61, size * 0.88, size * 0.12, 0.39, "#202126");
      return parts;
    });
    return { modules, parts: modules.flat(), labelZ: item.z, deckDepth };
  }

  function buildBenchParts(item) {
    if (item.type === "packing_station") return buildPackingParts(item);
    const { vertical, count, span, depth } = benchLayout(item);
    const height = item.z;
    const leg = Math.min(54, span * 0.12, depth * 0.12);
    const inset = Math.min(32, span * 0.04, depth * 0.04);
    const gap = Math.min(6, span * 0.01);
    // A plain bench ends at the work surface. The powder bench includes its light.
    const plain = item.type === "general_bench";
    const deck = plain ? height : height * 0.52;
    const frameScale = plain ? deck / 0.52 : height;
    const shelf = frameScale * 0.15;
    const cream = "#eae3cf";
    const modules = Array.from({ length: count }, (_, index) => {
      const parts = [];
      // u follows the long edge, v runs from the light supports towards the operator.
      function part(role, layer, u, v, z0, du, dv, zh, color, topColor) {
        u += index * span;
        parts.push({
          role, layer, x: vertical ? v : u, y: vertical ? u : v, z0,
          w: vertical ? dv : du, h: vertical ? du : dv, zh, color, topColor
        });
      }
      const hoodDepth = Math.min(340, depth * 0.4);
      const lampLength = Math.min(1050, span * 0.77);
      for (const u of [inset, span - inset - leg]) {
        for (const v of [inset, depth - inset - leg]) {
          part("foot", 0, u, v, 0, leg, leg, frameScale * 0.016, "#4a5056");
          part("stud", 0, u + leg * 0.33, v + leg * 0.33, frameScale * 0.016,
            leg * 0.34, leg * 0.34, frameScale * 0.029, "#96999c");
          part("leg", 1, u, v, frameScale * 0.045, leg, leg, deck - frameScale * 0.068, cream);
        }
        part("rail", 1, u, inset + leg, shelf - frameScale * 0.03, leg, depth - 2 * (inset + leg), frameScale * 0.03, cream);
        if (plain) {
          part("apron", 3, u, inset + leg, deck - frameScale * 0.056,
            leg, depth - 2 * (inset + leg), frameScale * 0.033, cream);
        } else {
          part("post", 6, u, inset, deck, leg, leg, height - deck, cream, "#777974");
          part("bracket", 7, u, inset + leg, deck, leg, depth * 0.12, height * 0.068, cream);
        }
      }
      part("shelf", 2, inset, inset + leg, shelf, span - 2 * inset, depth * 0.51, frameScale * 0.018, cream);
      part("apron", 3, inset + leg, depth - inset - leg, deck - frameScale * 0.056,
        span - 2 * (inset + leg), leg, frameScale * 0.033, cream);
      if (plain) {
        part("apron", 3, inset + leg, inset, deck - frameScale * 0.056,
          span - 2 * (inset + leg), leg, frameScale * 0.033, cream);
      }
      part("deck", 4, gap, 0, deck - frameScale * 0.023, span - gap * 2, depth, frameScale * 0.023,
        plain ? "#c49565" : cream, plain ? "#f6dfbc" : item.color || "#488c72");
      if (plain) return parts;
      const matW = Math.min(680, span * 0.58), matD = Math.min(455, depth * 0.54);
      part("mat", 5, (span - matW) / 2, depth * 0.61 - matD / 2, deck, matW, matD, 5, "#478fc5", "#468bc1");
      part("lamp", 8, (span - lampLength) / 2, inset + leg + hoodDepth * 0.74, height * 0.893,
        lampLength, hoodDepth * 0.23, height * 0.042, "#bfc7ce");
      part("hood", 9, gap, inset + leg, height * 0.935, span - gap * 2, hoodDepth, height * 0.031, cream, "#f5efdf");
      return parts;
    });
    return { vertical, modules, parts: modules.flat(), labelZ: height };
  }

  // Workbench components use physical dimensions in millimetres. Long benches
  // gain supports and additional cartons while the cartons keep their size.
  function buildWorkbenchParts(item) {
    const w = Math.max(80, Number(item.w) || 1820);
    const h = Math.max(80, Number(item.h) || 910);
    const vertical = h > w * 1.05;
    const length = vertical ? h : w;
    const depth = vertical ? w : h;
    const tableH = clamp(Number(item.z) || 850, 760, 1050);
    const gantryH = tableH + 680;
    const leg = Math.min(65, length / 4, depth / 4);
    const inset = Math.min(70, (length - leg) / 4);
    const rear = Math.min(65, (depth - leg) / 4);
    const front = depth - rear - leg;
    const supportSpan = length - 2 * inset - leg;
    const bays = Math.max(1, Math.ceil(supportSpan / 1750));
    const bayLen = supportSpan / bays;
    const modules = Array.from({ length: bays }, () => []);
    const add = (bay, layer, u, v, z, du, dv, dz, color, topColor, tape = false) => {
      modules[bay].push({
        x: vertical ? v : u, y: vertical ? u : v, z0: z,
        w: vertical ? dv : du, h: vertical ? du : dv, zh: dz,
        color, topColor, tape, layer
      });
    };

    const lowerZ = tableH * 0.24;
    const lowerDepth = depth - rear * 2;
    const upperZ = gantryH - 35;
    const upperDepth = Math.min(330, lowerDepth);
    for (let bay = 0; bay < bays; bay++) {
      const start = bay === 0 ? inset : inset + leg / 2 + bay * bayLen;
      const end = bay === bays - 1 ? length - inset : inset + leg / 2 + (bay + 1) * bayLen;
      const topStart = bay === 0 ? 0 : start;
      const topEnd = bay === bays - 1 ? length : end;
      add(bay, 1, start, rear, lowerZ, end - start, lowerDepth, 38, "#94a3b8");
      add(bay, 3, topStart, 0, tableH, topEnd - topStart, depth, 65, "#cfb089", "#dfc39f");
      add(bay, 5, start, rear, upperZ, end - start, upperDepth, 45, "#cbd5e1", "#e2e8f0");
    }

    for (let bay = 0; bay <= bays; bay++) {
      const u = inset + bay * bayLen;
      const module = Math.min(bay, bays - 1);
      add(module, 0, u, rear, 0, leg, leg, tableH, "#475569");
      add(module, 0, u, front, 0, leg, leg, tableH, "#475569");
      const upright = leg * 0.85;
      add(module, 4, u + (leg - upright) / 2, rear, tableH + 65, upright, upright, 620, "#475569");
    }

    const lowerCartons = [
      { w: 470, d: 490, h: 355, color: "#caa579", top: "#d9b990" },
      { w: 435, d: 435, h: 305, color: "#d4b48c", top: "#e2c6a2" }
    ];
    const upperCartons = [
      { w: 440, d: 270, h: 260, color: "#d4b48c", top: "#e2c6a2" },
      { w: 400, d: 250, h: 220, color: "#c9a478", top: "#d9b990" }
    ];
    function fillShelf(layer, z, shelfDepth, cartons) {
      const cartonW = Math.max(...cartons.map((carton) => carton.w));
      const cartonD = Math.max(...cartons.map((carton) => carton.d));
      const gapU = 150, gapV = 65, marginU = 30, marginV = 12;
      const usableW = bayLen - leg - marginU * 2;
      const usableD = shelfDepth - marginV * 2;
      const columns = Math.max(0, Math.floor((usableW + gapU) / (cartonW + gapU)));
      const rows = Math.max(0, Math.floor((usableD + gapV) / (cartonD + gapV)));
      if (!columns || !rows) return;
      const rowWidth = columns * cartonW + (columns - 1) * gapU;
      const rowDepth = rows * cartonD + (rows - 1) * gapV;
      for (let bay = 0; bay < bays; bay++) {
        for (let row = 0; row < rows; row++) {
          for (let col = 0; col < columns; col++) {
            const carton = cartons[(bay * columns + row + col) % cartons.length];
            const u = inset + bay * bayLen + leg + (bayLen - leg - rowWidth) / 2 + col * (cartonW + gapU);
            const v = rear + (shelfDepth - rowDepth) / 2 + row * (cartonD + gapV);
            add(bay, layer, u, v, z, carton.w, carton.d, carton.h, carton.color, carton.top, true);
          }
        }
      }
    }
    fillShelf(2, lowerZ + 38, lowerDepth, lowerCartons);
    fillShelf(6, upperZ + 45, upperDepth, upperCartons);
    return { parts: modules.flat(), modules, gantryH, labelZ: gantryH + 360 };
  }

  function build3dModelParts(item, bw, bh, bz, doors = []) {
    const c = item.color || "#2563EB";
    const isVert = bh > bw;
    const parts = [];
    const add = (cfg) => parts.push(render3dPart({ color: c, ...cfg }));

    if (item.type === "silk_printer") {
      // Base stand + work platen + back upright gantry + overhanging screen frame & squeegee head + side console
      add({ x: bw * 0.06, y: bh * 0.12, w: bw * 0.78, h: bh * 0.76, z0: 0, zh: bz * 0.44, tone: "steel" });
      add({ x: bw * 0.04, y: bh * 0.14, w: bw * 0.82, h: bh * 0.74, z0: bz * 0.44, zh: bz * 0.1, color: c });
      // Rear column & cantilever screen print head
      if (!isVert) {
        add({ x: bw * 0.14, y: bh * 0.06, w: bw * 0.62, h: bh * 0.24, z0: bz * 0.44, zh: bz * 0.56, color: c });
        add({ x: bw * 0.18, y: bh * 0.24, w: bw * 0.54, h: bh * 0.46, z0: bz * 0.68, zh: bz * 0.14, tone: "steel" });
        add({ x: bw * 0.34, y: bh * 0.32, w: bw * 0.22, h: bh * 0.26, z0: bz * 0.82, zh: bz * 0.18, color: c });
        // Side control box
        add({ x: bw * 0.84, y: bh * 0.22, w: bw * 0.14, h: bh * 0.46, z0: bz * 0.2, zh: bz * 0.48, tone: "steel" });
      } else {
        add({ x: bw * 0.06, y: bh * 0.14, w: bw * 0.26, h: bh * 0.62, z0: bz * 0.44, zh: bz * 0.56, color: c });
        add({ x: bw * 0.26, y: bh * 0.18, w: bw * 0.48, h: bh * 0.54, z0: bz * 0.68, zh: bz * 0.14, tone: "steel" });
        add({ x: bw * 0.36, y: bh * 0.34, w: bw * 0.26, h: bh * 0.22, z0: bz * 0.82, zh: bz * 0.18, color: c });
        add({ x: bw * 0.24, y: bh * 0.84, w: bw * 0.46, h: bh * 0.14, z0: bz * 0.2, zh: bz * 0.48, tone: "steel" });
      }
      return parts;
    }

    if (item.type === "labeler") {
      // Simplified cabinet, feed, control panel and reel for the CSS 3D fallback.
      const part = (x, y, z, w, h, height, color) => add({
        x: x * bw, y: y * bh, z0: z * bz, w: w * bw, h: h * bh, zh: height * bz, color
      });
      part(0.03, 0.05, 0, 0.94, 0.88, 0.39, "#eee6cd");
      part(0.03, 0.05, 0.39, 0.58, 0.57, 0.13, "#ddd5bb");
      part(0.04, 0.09, 0.52, 0.24, 0.48, 0.31, "#eee6cd");
      part(0.06, 0.57, 0.62, 0.2, 0.02, 0.12, "#475569");
      part(0.4, 0.67, 0.39, 0.5, 0.2, 0.07, c);
      part(0.61, 0.12, 0.39, 0.32, 0.12, 0.46, "#7d8997");
      part(0.59, 0.22, 0.73, 0.35, 0.27, 0.27, "#bdc6d2");
      return parts;
    }

    if (item.type === "foil_printer") {
      // Heavy pedestal + platen + C-frame upright press + overhanging stamping head + gold foil roll bar
      add({ x: bw * 0.1, y: bh * 0.1, w: bw * 0.8, h: bh * 0.8, z0: 0, zh: bz * 0.42, tone: "steel" });
      add({ x: bw * 0.16, y: bh * 0.26, w: bw * 0.68, h: bh * 0.56, z0: bz * 0.42, zh: bz * 0.09, color: "#475569" });
      if (!isVert) {
        add({ x: bw * 0.22, y: bh * 0.06, w: bw * 0.56, h: bh * 0.28, z0: bz * 0.42, zh: bz * 0.58, color: c });
        add({ x: bw * 0.22, y: bh * 0.24, w: bw * 0.56, h: bh * 0.48, z0: bz * 0.72, zh: bz * 0.26, color: c });
        // Foil supply / rewind golden spool bar
        add({ x: bw * 0.1, y: bh * 0.34, w: bw * 0.8, h: bh * 0.16, z0: bz * 0.86, zh: bz * 0.16, tone: "foil" });
      } else {
        add({ x: bw * 0.06, y: bh * 0.22, w: bw * 0.28, h: bh * 0.56, z0: bz * 0.42, zh: bz * 0.58, color: c });
        add({ x: bw * 0.24, y: bh * 0.22, w: bw * 0.48, h: bh * 0.56, z0: bz * 0.72, zh: bz * 0.26, color: c });
        add({ x: bw * 0.34, y: bh * 0.1, w: bw * 0.16, h: bh * 0.8, z0: bz * 0.86, zh: bz * 0.16, tone: "foil" });
      }
      return parts;
    }

    if (["auto_printer_1", "auto_printer_2", "auto_printer_3", "auto_printer_4"].includes(item.type)) {
      const part = (x, y, w, h, z0, zh, color) => add({
        x: bw * x, y: bh * y, w: bw * w, h: bh * h, z0: bz * z0, zh: bz * zh, color
      });
      if (item.type === "auto_printer_4") {
        part(0.092, 0, 0.47, 0.54, 0.043, 0.221, "#f0ebda");
        part(0.092, 0, 0.47, 0.54, 0.264, 0.522, c);
        for (const x of [0.092, 0.32, 0.548]) part(x, 0.525, 0.014, 0.015, 0.054, 0.746, "#c5c9ce");
        part(0.576, 0.135, 0.228, 0.39, 0.043, 0.482, "#f0ebda");
        part(0.646, 0.281, 0.076, 0.14, 0.525, 0.11, "#363941");
        part(0.655, 0.29, 0.055, 0.07, 0.635, 0.365, "#c5c9ce");
        part(0.016, 0.34, 0.064, 0.646, 0.287, 0.03, "#336d53");
        part(0.804, 0.338, 0.18, 0.068, 0.241, 0.031, "#dabd79");
        return parts;
      }
      if (item.type !== "auto_printer_2") {
        part(0.04, 0.02, 0.51, 0.50, 0.044, 0.346, "#f0ebd9");
        part(0.084, 0.02, 0.46, 0.23, 0.39, 0.125, "#f0ebd9");
        const third = item.type === "auto_printer_3";
        part(0.105, 0.023, 0.349, 0.155, 0.515, third ? 0.245 : 0.192, "#f0ebd9");
        part(0.115, 0.178, 0.373, 0.11, 0.515, 0.116, c);
        if (third) {
          part(0.321, 0.191, 0.177, 0.094, 0.633, 0.11, "#f0ebd9");
          part(0.058, 0.17, 0.05, 0.08, 0.715, 0.285, "#bdc3c9");
          part(0.084, 0.17, 0.05, 0.08, 0.7, 0.075, "#bdc3c9");
          part(0.114, 0.17, 0.05, 0.08, 0.63, 0.105, "#bdc3c9");
          part(0.488, 0.09, 0.08, 0.11, 0.52, 0.08, "#484b51");
        } else {
          part(0.426, 0.052, 0.142, 0.099, 0.62, 0.121, "#f0ebd9");
          part(0.04, 0.108, 0.05, 0.08, 0.39, 0.61, "#bdc3c9");
        }
        part(0.55, 0.236, 0.45, 0.166, 0.33, 0.033, "#404145");
        part(0.393, 0.52, 0.072, 0.46, 0.10, 0.024, "#377451");
        for (const y of [0.234, 0.388]) part(0.91, y, 0.016, 0.016, 0, 0.33, "#bdc3c9");
        if (third) {
          for (const x of [0.395, 0.455]) part(x, 0.876, 0.012, 0.016, 0, 0.10, "#bdc3c9");
        }
        return parts;
      }
      part(0, 0, 0.55, 0.56, 0.047, 0.213, "#eee8d6");
      part(0, 0, 0.55, 0.405, 0.26, 0.6, c);
      part(0, 0.405, 0.16, 0.155, 0.26, 0.484, c);
      part(0.39, 0.405, 0.16, 0.155, 0.398, 0.346, c);
      part(0, 0.405, 0.55, 0.155, 0.744, 0.116, "#eee8d6");
      part(0.263, 0.419, 0.737, 0.094, 0.313, 0.032, "#347453");
      part(0.263, 0.513, 0.078, 0.487, 0.313, 0.032, "#347453");
      for (const y of [0.416, 0.516]) part(0.919, y, 0.02, 0.02, 0, 0.313, "#c4c7cc");
      return parts;
    }

    if (item.type === "auto_printer") {
      // Multi-station automatic printer: long chassis + belt rail + 3 overhead print stations + HMI tower & lamp
      add({ x: 0, y: 0, w: bw, h: bh, z0: 0, zh: bz * 0.38, tone: "steel" });
      if (!isVert) {
        add({ x: bw * 0.03, y: bh * 0.24, w: bw * 0.94, h: bh * 0.52, z0: bz * 0.38, zh: bz * 0.1, tone: "belt" });
        [0.14, 0.42, 0.7].forEach((pos) => {
          add({ x: bw * pos, y: bh * 0.1, w: bw * 0.18, h: bh * 0.8, z0: bz * 0.48, zh: bz * 0.46, color: c });
        });
        // Control cabinet + green status tower light
        add({ x: bw * 0.02, y: bh * 0.76, w: bw * 0.16, h: bh * 0.22, z0: bz * 0.38, zh: bz * 0.5, tone: "steel" });
        add({ x: bw * 0.07, y: bh * 0.82, w: 5, h: 5, z0: bz * 0.88, zh: bz * 0.22, tone: "lamp" });
      } else {
        add({ x: bw * 0.24, y: bh * 0.03, w: bw * 0.52, h: bh * 0.94, z0: bz * 0.38, zh: bz * 0.1, tone: "belt-v" });
        [0.14, 0.42, 0.7].forEach((pos) => {
          add({ x: bw * 0.1, y: bh * pos, w: bw * 0.8, h: bh * 0.18, z0: bz * 0.48, zh: bz * 0.46, color: c });
        });
        add({ x: bw * 0.76, y: bh * 0.02, w: bw * 0.22, h: bh * 0.16, z0: bz * 0.38, zh: bz * 0.5, tone: "steel" });
        add({ x: bw * 0.82, y: bh * 0.07, w: 5, h: 5, z0: bz * 0.88, zh: bz * 0.22, tone: "lamp" });
      }
      return parts;
    }

    if (item.type === "flame_treater") {
      const part = (x, y, w, h, z0, zh, color) => add({
        x: bw * (isVert ? 1 - y - h : x), y: bh * (isVert ? x : y),
        w: bw * (isVert ? h : w), h: bh * (isVert ? w : h), z0: bz * z0, zh: bz * zh, color
      });
      part(0.12, 0.16, 0.69, 0.6, 0.06, 0.418, c);
      part(0.253, 0.744, 0.41, 0.206, 0.318, 0.151, "#39393c");
      part(0, 0.16, 1, 0.586, 0.478, 0.172, "#bec3c6");
      for (let i = 0; i < 10; i++) part(0.073 + i * 0.093, 0.428, 0.016, 0.05, 0.65, 0.1, "#b39768");
      for (const x of [0.337, 0.523]) {
        part(x - 0.009, 0.295, 0.018, 0.081, 0.686, 0.245, "#886d4b");
        part(x - 0.006, 0.336, 0.012, 0.412, 0.762, 0.018, "#bec3c6");
      }
      return parts;
    }

    if (item.type === "led_dryer") {
      const part = (x, y, w, h, z0, zh, color) => add({
        x: bw * (isVert ? y : x), y: bh * (isVert ? x : y),
        w: bw * (isVert ? h : w), h: bh * (isVert ? w : h), z0: bz * z0, zh: bz * zh, color
      });
      part(0.26, 0.03, 0.48, 0.94, 0.055, 0.855, "#eee8d7");
      part(0.26, 0.085, 0.46, 0.83, 0.91, 0.09, c);
      for (const x of [0, 0.74]) {
        part(x, 0.23, 0.26, 0.54, 0.436, 0.052, "#e1e5ec");
        for (const y of [0.11, 0.77]) part(x, y, 0.26, 0.12, 0.39, 0.117, "#eee8d7");
      }
      return parts;
    }

    if (item.type === "uv_dryer") {
      // UV curing conveyor tunnel: support legs + long conveyor belt + central UV hood + UV violet glow + exhaust duct
      const leg = Math.max(4, Math.min(bw, bh) * 0.18);
      add({ x: 2, y: 2, w: leg, h: leg, z0: 0, zh: bz * 0.44, tone: "steel" });
      add({ x: bw - leg - 2, y: 2, w: leg, h: leg, z0: 0, zh: bz * 0.44, tone: "steel" });
      add({ x: 2, y: bh - leg - 2, w: leg, h: leg, z0: 0, zh: bz * 0.44, tone: "steel" });
      add({ x: bw - leg - 2, y: bh - leg - 2, w: leg, h: leg, z0: 0, zh: bz * 0.44, tone: "steel" });
      if (!isVert) {
        add({ x: 0, y: bh * 0.12, w: bw, h: bh * 0.76, z0: bz * 0.44, zh: bz * 0.12, tone: "belt" });
        // UV glow strips at tunnel entrance/exit
        add({ x: bw * 0.2, y: bh * 0.14, w: bw * 0.6, h: bh * 0.72, z0: bz * 0.56, zh: bz * 0.1, tone: "uv-glow" });
        // Main UV curing chamber hood
        add({ x: bw * 0.23, y: bh * 0.06, w: bw * 0.54, h: bh * 0.88, z0: bz * 0.6, zh: bz * 0.34, color: c });
        // Top exhaust vent stub
        add({ x: bw * 0.44, y: bh * 0.36, w: bw * 0.12, h: bh * 0.28, z0: bz * 0.94, zh: bz * 0.18, tone: "steel" });
      } else {
        add({ x: bw * 0.12, y: 0, w: bw * 0.76, h: bh, z0: bz * 0.44, zh: bz * 0.12, tone: "belt-v" });
        add({ x: bw * 0.14, y: bh * 0.2, w: bw * 0.72, h: bh * 0.6, z0: bz * 0.56, zh: bz * 0.1, tone: "uv-glow" });
        add({ x: bw * 0.06, y: bh * 0.23, w: bw * 0.88, h: bh * 0.54, z0: bz * 0.6, zh: bz * 0.34, color: c });
        add({ x: bw * 0.36, y: bh * 0.44, w: bw * 0.28, h: bh * 0.12, z0: bz * 0.94, zh: bz * 0.18, tone: "steel" });
      }
      return parts;
    }

    if (item.type === "cabinet_dryer") {
      const cream = "#efe8d3";
      add({ x: 0, y: bh * 0.18, w: bw * 0.805, h: bh * 0.725, zh: bz * 0.73, color: cream });
      add({ x: bw * 0.073, y: bh * 0.905, w: bw * 0.654, h: bh * 0.057, z0: bz * 0.083, zh: bz * 0.596, color: cream });
      add({ x: bw * 0.805, y: bh * 0.30, w: bw * 0.195, h: bh * 0.48, z0: bz * 0.355, zh: bz * 0.314, color: cream, tone: "dryer-controls" });
      add({ x: bw * 0.34, y: bh * 0.07, w: bw * 0.13, h: bh * 0.5, z0: bz * 0.73, zh: bz * 0.115, tone: "steel" });
      add({ x: bw * 0.35, y: 0, w: bw * 0.11, h: bh * 0.14, z0: bz * 0.79, zh: bz * 0.21, tone: "steel" });
      return parts;
    }

    if (item.type === "hot_dryer") {
      // Hot-air tunnel oven: long conveyor deck + tall thermal oven chamber + twin exhaust stacks
      add({ x: 0, y: 0, w: bw, h: bh, z0: 0, zh: bz * 0.34, tone: "steel" });
      if (!isVert) {
        add({ x: 0, y: bh * 0.14, w: bw, h: bh * 0.72, z0: bz * 0.34, zh: bz * 0.1, tone: "belt" });
        add({ x: bw * 0.16, y: bh * 0.05, w: bw * 0.68, h: bh * 0.9, z0: bz * 0.44, zh: bz * 0.46, color: c });
        add({ x: bw * 0.3, y: bh * 0.38, w: bw * 0.1, h: bh * 0.24, z0: bz * 0.9, zh: bz * 0.2, tone: "steel" });
        add({ x: bw * 0.6, y: bh * 0.38, w: bw * 0.1, h: bh * 0.24, z0: bz * 0.9, zh: bz * 0.2, tone: "steel" });
      } else {
        add({ x: bw * 0.14, y: 0, w: bw * 0.72, h: bh, z0: bz * 0.34, zh: bz * 0.1, tone: "belt-v" });
        add({ x: bw * 0.05, y: bh * 0.16, w: bw * 0.9, h: bh * 0.68, z0: bz * 0.44, zh: bz * 0.46, color: c });
        add({ x: bw * 0.38, y: bh * 0.3, w: bw * 0.24, h: bh * 0.1, z0: bz * 0.9, zh: bz * 0.2, tone: "steel" });
        add({ x: bw * 0.38, y: bh * 0.6, w: bw * 0.24, h: bh * 0.1, z0: bz * 0.9, zh: bz * 0.2, tone: "steel" });
      }
      return parts;
    }

    if (item.type === "conveyor") {
      const leg = Math.max(3, Math.min(bw, bh) * 0.24);
      add({ x: 2, y: 2, w: leg, h: leg, z0: 0, zh: bz * 0.76, tone: "steel" });
      add({ x: bw - leg - 2, y: 2, w: leg, h: leg, z0: 0, zh: bz * 0.76, tone: "steel" });
      add({ x: 2, y: bh - leg - 2, w: leg, h: leg, z0: 0, zh: bz * 0.76, tone: "steel" });
      add({ x: bw - leg - 2, y: bh - leg - 2, w: leg, h: leg, z0: 0, zh: bz * 0.76, tone: "steel" });
      add({ x: 0, y: 0, w: bw, h: bh, z0: bz * 0.76, zh: bz * 0.24, tone: isVert ? "belt-v" : "belt" });
      return parts;
    }

    if (item.type === "workbench" || isModularBench(item)) {
      const model = isModularBench(item) ? buildBenchParts(item) : buildWorkbenchParts(item);
      const sx = bw / item.w, sy = bh / item.h, sz = bz / item.z;
      for (const part of model.parts) {
        const deck = part.role === "deck";
        const tone = item.type === "general_bench" && deck ? "maple" : part.tape ? "box" : "";
        const color = item.type === "packing_station" && deck ? "#faf6eb" : part.color;
        add({ x: part.x * sx, y: part.y * sy, w: part.w * sx, h: part.h * sy,
          z0: part.z0 * sz, zh: part.zh * sz, color, tone });
      }
      return parts;
    }

    if (item.type === "storage_rack") {
      // 4 tall rack uprights + 3 shelf tiers + stacked stock boxes
      const post = 4;
      add({ x: 0, y: 0, w: post, h: post, z0: 0, zh: bz, color: c });
      add({ x: bw - post, y: 0, w: post, h: post, z0: 0, zh: bz, color: c });
      add({ x: 0, y: bh - post, w: post, h: post, z0: 0, zh: bz, color: c });
      add({ x: bw - post, y: bh - post, w: post, h: post, z0: 0, zh: bz, color: c });
      [0.06, 0.44, 0.82].forEach((tier) => {
        add({ x: 1, y: 1, w: bw - 2, h: bh - 2, z0: bz * tier, zh: 3, tone: "steel" });
      });
      // Stacked boxes on shelves
      add({ x: bw * 0.1, y: bh * 0.15, w: bw * 0.34, h: bh * 0.7, z0: bz * 0.1, zh: bz * 0.28, tone: "box" });
      add({ x: bw * 0.54, y: bh * 0.15, w: bw * 0.34, h: bh * 0.7, z0: bz * 0.1, zh: bz * 0.28, tone: "box" });
      add({ x: bw * 0.14, y: bh * 0.18, w: bw * 0.3, h: bh * 0.64, z0: bz * 0.48, zh: bz * 0.28, tone: "box" });
      return parts;
    }

    if (item.type === "swing_door") {
      add({ x: 0, y: bh - 2, w: bw, h: 3, zh: 2, tone: "floor-zone" });
      add({ x: bw - 2, y: 0, w: 2, h: bh, zh: bz, tone: "door-leaf" });
      add({ x: 0, y: bh - 2, w: 2, h: 3, zh: bz });
      add({ x: 0, y: bh - 2, w: bw, h: 3, z0: bz, zh: 2 });
      return parts;
    }

    if (item.type === "office_partition") {
      const baseH = bz * 0.07;
      const glassStart = bz * 0.78;
      const topRail = bz * 0.04;
      add({ x: 0, y: 0, w: bw, h: bh, z0: 0, zh: baseH, tone: "steel" });
      add({ x: 0, y: 0, w: bw, h: bh, z0: baseH, zh: glassStart - baseH, color: c });
      add({ x: 0, y: 0, w: bw, h: bh, z0: glassStart, zh: topRail, tone: "steel" });
      add({ x: 0, y: 0, w: bw, h: bh, z0: bz - topRail, zh: topRail, tone: "steel" });
      return parts;
    }

    if (item.type === "office" || item.shape === "room" || item.shape === "wall") {
      const partition = item.shape === "wall";
      if (!partition) add({ x: 0, y: 0, w: bw, h: bh, zh: 2, tone: "steel" });
      const walls = partition ? [isVert ? "right" : "bottom"] : ["bottom", "top", "left", "right"];
      const cuts = doorOpenings(item, doors);
      walls.forEach((side) => {
        const vertical = side === "left" || side === "right";
        const length = vertical ? bh : bw;
        const thickness = partition ? (vertical ? bw : bh) : Math.min(5, bw / 2, bh / 2);
        const strip = (start, end) => {
          if (end <= start) return;
          const segment = { x: side === "right" ? bw - thickness : 0, y: side === "bottom" ? bh - thickness : 0 };
          if (vertical) add({ ...segment, y: start, w: thickness, h: end - start, zh: bz });
          else add({ ...segment, x: start, w: end - start, h: thickness, zh: bz });
        };
        let cursor = 0;
        for (const gap of cuts.filter((gap) => gap.side === side).sort((a, b) => a.from - b.from)) {
          strip(cursor, gap.from * length);
          cursor = Math.max(cursor, gap.to * length);
        }
        strip(cursor, length);
      });
      return parts;
    }

    if (item.type === "pallet") {
      add({ x: 0, y: 0, w: bw, h: bh, z0: 0, zh: bz * 0.22, tone: "foil" });
      add({ x: bw * 0.12, y: bh * 0.12, w: bw * 0.76, h: bh * 0.76, z0: bz * 0.22, zh: bz * 0.72, tone: "box" });
      return parts;
    }

    if (isAirConditioner(item)) {
      add({ x: bw * 0.015, y: bh * 0.025, w: bw * 0.97, h: bh * 0.95, zh: bz * 0.03, color: "#bcbab4" });
      add({ x: 0, y: 0, w: bw, h: bh, z0: bz * 0.03, zh: bz * 0.97, color: "#f4f3ee", tone: item.type === "air_conditioner_1" ? "ac-wide" : "ac-cabinet" });
      return parts;
    }

    if (item.type === "screw_compressor") {
      add({ x: bw * 0.08, y: bh * 0.02, w: bw * 0.91, h: bh * 0.96, zh: bz * 0.09, color: "#434850" });
      add({ x: bw * 0.08, y: bh * 0.02, w: bw * 0.91, h: bh * 0.96, z0: bz * 0.09, zh: bz * 0.60, tone: "compressor" });
      add({ x: bw * 0.08, y: bh * 0.02, w: bw * 0.91, h: bh * 0.96, z0: bz * 0.69, zh: bz * 0.03, color: "#434850" });
      add({ x: bw * 0.18, y: bh * 0.04, w: bw * 0.28, h: bh * 0.73, z0: bz * 0.72, zh: bz * 0.28, color: "#535c66" });
      return parts;
    }

    if (item.type === "compressor") {
      add({ x: bw * 0.08, y: bh * 0.18, w: bw * 0.84, h: bh * 0.64, z0: 0, zh: bz * 0.5, color: c });
      add({ x: bw * 0.26, y: bh * 0.24, w: bw * 0.48, h: bh * 0.52, z0: bz * 0.5, zh: bz * 0.5, tone: "steel" });
      return parts;
    }

    if (item.type === "entrance" || item.shape === "entry") {
      // Open doorway portal frame: floor threshold + 2 side posts + slim top lintel
      add({ x: 0, y: 0, w: bw, h: bh, z0: 0, zh: 3, color: c, tone: "floor-zone" });
      const post = Math.max(4, Math.min(bw, bh) * 0.45);
      if (!isVert) {
        add({ x: 0, y: (bh - post) / 2, w: post, h: post, z0: 0, zh: bz * 0.88, color: c });
        add({ x: bw - post, y: (bh - post) / 2, w: post, h: post, z0: 0, zh: bz * 0.88, color: c });
        add({ x: 0, y: (bh - post) / 2, w: bw, h: post, z0: bz * 0.88, zh: 5, color: c });
      } else {
        add({ x: (bw - post) / 2, y: 0, w: post, h: post, z0: 0, zh: bz * 0.88, color: c });
        add({ x: (bw - post) / 2, y: bh - post, w: post, h: post, z0: 0, zh: bz * 0.88, color: c });
        add({ x: (bw - post) / 2, y: 0, w: post, h: bh, z0: bz * 0.88, zh: 5, color: c });
      }
      return parts;
    }

    if (item.type === "shipping_zone" || item.shape === "zone") {
      add({ x: 0, y: 0, w: bw, h: bh, z0: 0, zh: Math.min(4, bz), color: c, tone: "floor-zone" });
      return parts;
    }

    // Default solid block (partition wall, pillar, entrance)
    add({ x: 0, y: 0, w: bw, h: bh, z0: 0, zh: bz, color: c });
    return parts;
  }

  function escapeHtml(text) {
    return String(text ?? "").replace(/[&<>"]/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;"
    }[ch]));
  }

  function snapValue(mm, stepMm) {
    return Math.round(Math.round(mm / stepMm) * stepMm);
  }

  function nudgeAxisByStep(currentMm, dir, stepMm) {
    const idx = currentMm / stepMm;
    const nearest = Math.round(idx);
    const nextIdx = Math.abs(idx - nearest) < 0.015
      ? nearest + (dir > 0 ? 1 : -1)
      : (dir > 0 ? Math.ceil(idx) : Math.floor(idx));
    return Math.round(nextIdx * stepMm);
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function formatMeters(mm) {
    return (mm / 1000).toFixed(mm % 10 ? 3 : 2);
  }

  function computeFloorMetrics(cols, rows) {
    const widthMm = cols * GRID_MM;
    const heightMm = rows * GRID_MM;
    const areaSqm = (widthMm / 1000) * (heightMm / 1000);
    const pyeong = areaSqm / 3.305785;
    return {
      cols,
      rows,
      widthMm,
      heightMm,
      areaSqm: Number(areaSqm.toFixed(1)),
      pyeong: Number(pyeong.toFixed(1))
    };
  }

  function createUuid() {
    if (global.crypto?.randomUUID) return global.crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = Math.floor(Math.random() * 16);
      const v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function formatSavedAt(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function degrees(value) {
    return ((Math.round(Number(value) || 0) % 360) + 360) % 360 || 0;
  }

  // x and y locate the rotated footprint. w and h remain the physical dimensions.
  function footprint({ x, y, w, h, angle = 0 }) {
    const rad = angle * Math.PI / 180;
    const c = Math.abs(Math.cos(rad));
    const s = Math.abs(Math.sin(rad));
    return { x, y, w: Math.ceil(w * c + h * s - 1e-8), h: Math.ceil(w * s + h * c - 1e-8) };
  }

  function place(item, floorW, floorH) {
    const box = footprint(item);
    if (box.w > floorW || box.h > floorH) return false;
    item.x = clamp(Math.round(item.x), 0, floorW - box.w);
    item.y = clamp(Math.round(item.y), 0, floorH - box.h);
    return true;
  }

  function rotated(item, angle, floorW, floorH) {
    if (isCartLine(item) && Array.isArray(item.points) && item.points.length >= 2) {
      const delta = degrees(angle) - degrees(item.angle);
      if (!delta) return { ...item, angle: 0 };
      const rad = (delta * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const cx = item.x + item.w / 2;
      const cy = item.y + item.h / 2;
      const rawWorld = getCartLineWorldPoints(item).map((p) => {
        const dx = p.x - cx;
        const dy = p.y - cy;
        return { x: Math.round(cx + dx * cos - dy * sin), y: Math.round(cy + dx * sin + dy * cos) };
      });
      let minX = Math.min(...rawWorld.map((p) => p.x));
      let maxX = Math.max(...rawWorld.map((p) => p.x));
      let minY = Math.min(...rawWorld.map((p) => p.y));
      let maxY = Math.max(...rawWorld.map((p) => p.y));
      if (maxX - minX > floorW || maxY - minY > floorH) return null;
      const shiftX = minX < 0 ? -minX : maxX > floorW ? floorW - maxX : 0;
      const shiftY = minY < 0 ? -minY : maxY > floorH ? floorH - maxY : 0;
      const shifted = rawWorld.map((p) => ({ x: p.x + shiftX, y: p.y + shiftY }));
      const norm = normalizeCartLinePoints(shifted, floorW, floorH);
      return norm ? { ...item, ...norm, angle: 0 } : null;
    }
    const before = footprint(item);
    const result = { ...item, angle: degrees(angle) };
    const after = footprint(result);
    result.x += Math.floor(before.w / 2) - Math.floor(after.w / 2);
    result.y += Math.floor(before.h / 2) - Math.floor(after.h / 2);
    return place(result, floorW, floorH) ? result : null;
  }

  function flipped(item, axis = "x", hosts = [], floorW = Infinity, floorH = Infinity) {
    if (!item) return null;
    if (isCartLine(item) && Array.isArray(item.points) && item.points.length >= 2) {
      const worldPts = getCartLineWorldPoints(item);
      const minX = Math.min(...worldPts.map((p) => p.x));
      const maxX = Math.max(...worldPts.map((p) => p.x));
      const minY = Math.min(...worldPts.map((p) => p.y));
      const maxY = Math.max(...worldPts.map((p) => p.y));
      const mirrored = worldPts.map((p) => (
        axis === "y"
          ? { x: p.x, y: minY + (maxY - p.y) }
          : { x: minX + (maxX - p.x), y: p.y }
      ));
      const norm = normalizeCartLinePoints(
        mirrored,
        Number.isFinite(floorW) ? floorW : maxX + 1000,
        Number.isFinite(floorH) ? floorH : maxY + 1000
      );
      return norm ? { ...item, ...norm, angle: 0, flipX: false, flipY: false } : item;
    }
    if (item.type === "swing_door") {
      let door = item;
      const isAttached = (candidate) => hosts.some((host) => doorOpenings(host, [candidate]).length);
      // A previously mirrored door may have its threshold on the opposite
      // edge of the footprint. Repair it when the user flips it again.
      if (door.flipX && !isAttached(door)) {
        const repaired = { ...door, angle: degrees(door.angle + 180) };
        if (isAttached(repaired)) door = repaired;
      }
      // The door's local X axis follows its wall. Flipping it changes
      // the hinge end of the opening without moving the threshold.
      if (axis !== "y") return { ...door, flipX: !door.flipX };
      const next = { ...door, flipY: !door.flipY };
      if (!isAttached(door)) return next;
      // Reverse the swing around the threshold, keeping that edge in place.
      const rad = door.angle * Math.PI / 180;
      const direction = door.flipY ? -1 : 1;
      next.x = Math.round(door.x - Math.sin(rad) * door.h * direction);
      next.y = Math.round(door.y + Math.cos(rad) * door.h * direction);
      const box = footprint(next);
      if (box.x < 0 || box.y < 0 || box.x + box.w > floorW || box.y + box.h > floorH) return null;
      return next;
    }
    const nextAngle = degrees(-(Number(item.angle) || 0));
    if (axis === "y") {
      return { ...item, angle: nextAngle, flipX: item.flipX === true, flipY: item.flipY !== true };
    }
    return { ...item, angle: nextAngle, flipX: item.flipX !== true, flipY: item.flipY === true };
  }

  function canvasPosition(item, cell) {
    const box = footprint(item);
    const scale = cell / GRID_MM;
    return {
      left: (item.x + (box.w - item.w) / 2) * scale,
      top: (item.y + (box.h - item.h) / 2) * scale
    };
  }

  // Each wall has a midpoint, a unit vector along it and a normal toward the door swing.
  function wallLines(item) {
    if (item.shape !== "wall" && item.shape !== "room") return [];
    const box = footprint(item);
    const cx = item.x + box.w / 2, cy = item.y + box.h / 2;
    const partition = item.shape === "wall";
    const lines = [];
    function line(side, turn, length, distance) {
      const angle = degrees((item.angle || 0) + turn);
      const rad = angle * Math.PI / 180;
      const tx = Math.cos(rad), ty = Math.sin(rad);
      lines.push({ side, length, angle, tx, ty, x: cx - ty * distance, y: cy + tx * distance });
    }
    if (partition) {
      if (item.h > item.w) line("right", 90, item.h, 0);
      else line("bottom", 0, item.w, 0);
    } else if (item.shape === "room") {
      line(item.flipY ? "top" : "bottom", 0, item.w, item.h / 2);
      line(item.flipY ? "bottom" : "top", 180, item.w, item.h / 2);
      line(item.flipX ? "right" : "left", 90, item.h, item.w / 2);
      line(item.flipX ? "left" : "right", 270, item.h, item.w / 2);
    }
    return lines;
  }

  function snapDoor(door, hosts, cx, cy, floorW, floorH) {
    let best = null, score = Infinity;
    for (const host of hosts) {
      for (const line of wallLines(host)) {
        const { x, y, tx, ty, length } = line;
        const limit = (length - door.w) / 2;
        if (limit < 0) continue;
        const along = (cx - x) * tx + (cy - y) * ty;
        const inward = (cx - x) * ty - (cy - y) * tx;
        const offset = clamp(along, -limit, limit);
        const distance = Math.hypot(along - offset, inward);
        if (distance > door.h / 2 + 240 || distance >= score) continue;
        const flip = host.shape === "wall" && inward < 0;
        const depth = (flip ? -1 : 1) * door.h / 2;
        const angle = degrees(line.angle + (flip !== (door.flipY === true) ? 180 : 0));
        const box = footprint({ ...door, angle });
        const left = Math.round(x + tx * offset + ty * depth - box.w / 2);
        const top = Math.round(y + ty * offset - tx * depth - box.h / 2);
        if (left < 0 || top < 0 || left + box.w > floorW || top + box.h > floorH) continue;
        best = { x: left, y: top, angle };
        score = distance;
      }
    }
    return best;
  }

  // Derive openings from the current thresholds, including after a reload or undo.
  function doorOpenings(host, doors) {
    const cuts = [];
    for (const line of wallLines(host)) {
      for (const door of doors) {
        if ((door.angle - line.angle) % 180 !== 0) continue;
        const box = footprint(door);
        const rad = door.angle * Math.PI / 180;
        const doorSy = door.flipY ? -1 : 1;
        const dx = door.x + box.w / 2 - Math.sin(rad) * (door.h / 2) * doorSy - line.x;
        const dy = door.y + box.h / 2 + Math.cos(rad) * (door.h / 2) * doorSy - line.y;
        if (Math.abs(dx * line.ty - dy * line.tx) > 2) continue;
        const sign = line.side === "top" || (line.side === "right" && host.shape !== "wall") ? -1 : 1;
        const center = line.length / 2 + sign * (dx * line.tx + dy * line.ty);
        if (center < door.w / 2 - 2 || center > line.length - door.w / 2 + 2) continue;
        cuts.push({ side: line.side, from: Math.max(0, (center - door.w / 2) / line.length),
          to: Math.min(1, (center + door.w / 2) / line.length) });
      }
    }
    return cuts;
  }

  function doorThresholdWidth(door, hosts, toPx) {
    let width = 0;
    for (const host of hosts) {
      if (!doorOpenings(host, [door]).length) continue;
      const thickness = host.shape === "room" ? 5 : toPx(Math.min(host.w, host.h)) + 1;
      width = Math.max(width, thickness);
    }
    return width;
  }

  function sanitizeLayout(parsed) {
    const cols = clamp(Math.round(Number(parsed?.cols) || 32), 8, 80);
    const rows = clamp(Math.round(Number(parsed?.rows) || 22), 8, 80);
    const floorW = cols * GRID_MM;
    const floorH = rows * GRID_MM;
    const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];
    const plan = {
      cols,
      rows,
      items: rawItems.map((item, index) => {
        if (isCartLine(item)) {
          const baseX = Number(item?.x) || 0;
          const baseY = Number(item?.y) || 0;
          const rawPts = Array.isArray(item?.points) && item.points.length >= 2
            ? item.points.map((pt) => ({ x: baseX + (Number(pt?.x) || 0), y: baseY + (Number(pt?.y) || 0) }))
            : [{ x: baseX, y: baseY }, { x: baseX + (Number(item?.w) || 4 * GRID_MM), y: baseY }];
          const norm = normalizeCartLinePoints(rawPts, floorW, floorH);
          if (!norm) throw new Error("카트 라인은 2개 이상의 점이 필요합니다.");
          return {
            id: String(item?.id || `fp-item-${index + 1}`),
            type: String(item?.type || "cart_line"),
            name: String(item?.name || "카트 라인"),
            ...norm,
            z: clamp(Math.round(Number(item?.z) || 100), 100, 6000),
            angle: 0,
            color: String(item?.color || "#2563EB"),
            shape: "line",
            note: String(item?.note || ""),
            tapeWidthMm: getCartLineTapeWidth(item),
            lineStyle: getCartLineStyle(item),
            ...(typeof item?.showName === "boolean" ? { showName: item.showName } : {}),
            locked: item?.locked === true,
            flipX: false,
            flipY: false
          };
        }
        const next = {
          id: String(item?.id || `fp-item-${index + 1}`),
          type: String(item?.type || "silk_printer"),
          name: String(item?.name || "설비"),
          x: Number(item?.x) || 0,
          y: Number(item?.y) || 0,
          angle: degrees(item?.angle),
          w: clamp(Math.round(Number(item?.w) || 2 * GRID_MM), minimumSize(item, "w"), 80000),
          h: clamp(Math.round(Number(item?.h) || 2 * GRID_MM), minimumSize(item, "h"), 80000),
          z: clamp(Math.round(Number(item?.z) || 1500), 100, 6000),
          color: String(item?.color || "#2563EB"),
          shape: String(item?.shape || "machine"),
          note: String(item?.note || ""),
          ...(typeof item?.showName === "boolean" ? { showName: item.showName } : {}),
          locked: item?.locked === true,
          flipX: item?.flipX === true,
          flipY: item?.flipY === true,
          labelAlign: isTapedZone(item?.type) ? getZoneLabelAlign(item) : undefined,
          labelPosition: isTapedZone(item?.type) ? explicitZoneLabelPosition(item) : undefined,
          labelSize: isTapedZone(item?.type) ? getZoneLabelSize(item) : undefined,
          showBg: hasBgToggle(item) ? getZoneShowBg(item) : undefined
        };
        const tapeMm = getTapeWidth({ ...next, tapeWidthMm: item?.tapeWidthMm });
        if (tapeMm) next.tapeWidthMm = tapeMm;
        if (!place(next, floorW, floorH)) throw new Error("도면 크기를 초과하는 애셋이 있습니다.");
        return next;
      })
    };
    if (plan.items.length && Array.isArray(parsed?.layerOrder) && parsed.layerOrder.length) {
      plan.layerOrder = layerItems({ ...plan, layerOrder: parsed.layerOrder }).map(it => it.id);
    }
    return plan;
  }

  function createStarterLayout() {
    return {
      cols: 32,
      rows: 22,
      items: [
        { id: "fp-1-1", type: "office", name: "사무실", x: 0, y: 0, w: 10 * GRID_MM, h: 8 * GRID_MM, z: 2600, color: "#475569", shape: "room", note: "관리 사무실" },
        { id: "fp-1-2", type: "partition", name: "가벽", x: 10 * GRID_MM, y: 0, w: 150, h: 10 * GRID_MM, z: 2400, color: "#475569", shape: "wall", note: "" },
        { id: "fp-1-3", type: "silk_printer", name: "실크 1호기", x: 13 * GRID_MM, y: 2 * GRID_MM, w: 3 * GRID_MM, h: 2 * GRID_MM, z: 1500, color: "#2563EB", shape: "machine", note: "" },
        { id: "fp-1-4", type: "uv_dryer", name: "UV 건조기 1", x: 17 * GRID_MM, y: 2 * GRID_MM, w: 6 * GRID_MM, h: 2 * GRID_MM, z: 1400, color: "#D97706", shape: "machine", note: "" },
        { id: "fp-1-5", type: "silk_printer", name: "실크 2호기", x: 13 * GRID_MM, y: 6 * GRID_MM, w: 3 * GRID_MM, h: 2 * GRID_MM, z: 1500, color: "#2563EB", shape: "machine", note: "" },
        { id: "fp-1-6", type: "uv_dryer", name: "UV 건조기 2", x: 17 * GRID_MM, y: 6 * GRID_MM, w: 6 * GRID_MM, h: 2 * GRID_MM, z: 1400, color: "#D97706", shape: "machine", note: "" },
        { id: "fp-1-7", type: "workbench", name: "포장 작업대", x: 25 * GRID_MM, y: 3 * GRID_MM, w: 4 * GRID_MM, h: 2 * GRID_MM, z: 850, color: "#0D9488", shape: "machine", note: "" },
        { id: "fp-1-8", type: "storage_rack", name: "보관 구역 A", x: GRID_MM, y: 12 * GRID_MM, w: 8 * GRID_MM, h: 4 * GRID_MM, z: 2200, color: "#0D9488", shape: "zone", note: "" },
        { id: "fp-1-9", type: "shipping_zone", name: "출고 대기 구역", x: 21 * GRID_MM, y: 13 * GRID_MM, w: 9 * GRID_MM, h: 6 * GRID_MM, z: 120, color: "#2563EB", shape: "zone", note: "" }
      ]
    };
  }

  function findCenterSnap(candidate, others, floorW, floorH, thresholdMm = 80) {
    let x = candidate.x;
    let y = candidate.y;
    let snapX = null;
    let snapY = null;

    const xCenters = [floorW / 2];
    const yCenters = [floorH / 2];
    others.forEach((other) => {
      xCenters.push(other.x + other.w / 2);
      yCenters.push(other.y + other.h / 2);
    });

    const candCx = candidate.x + candidate.w / 2;
    let bestDx = thresholdMm + 1;
    for (const target of xCenters) {
      const diff = Math.abs(candCx - target);
      if (diff <= thresholdMm && diff < bestDx) {
        bestDx = diff;
        x = Math.round(target - candidate.w / 2);
        snapX = target;
      }
    }

    const candCy = candidate.y + candidate.h / 2;
    let bestDy = thresholdMm + 1;
    for (const target of yCenters) {
      const diff = Math.abs(candCy - target);
      if (diff <= thresholdMm && diff < bestDy) {
        bestDy = diff;
        y = Math.round(target - candidate.h / 2);
        snapY = target;
      }
    }

    return {
      x: clamp(Math.round(x), 0, Math.max(0, floorW - candidate.w)),
      y: clamp(Math.round(y), 0, Math.max(0, floorH - candidate.h)),
      snapX,
      snapY
    };
  }

  function findSmartSnap(candidate, others, floorW, floorH, thresholdMm = 180) {
    let x = candidate.x;
    let y = candidate.y;
    let snapX = null;
    let snapY = null;
    let snapXKind = null;
    let snapYKind = null;

    const xTargets = [{ pos: floorW / 2, isCenter: true }];
    const yTargets = [{ pos: floorH / 2, isCenter: true }];
    others.forEach((other) => {
      xTargets.push(
        { pos: other.x, isCenter: false },
        { pos: other.x + other.w, isCenter: false },
        { pos: other.x + other.w / 2, isCenter: true }
      );
      yTargets.push(
        { pos: other.y, isCenter: false },
        { pos: other.y + other.h, isCenter: false },
        { pos: other.y + other.h / 2, isCenter: true }
      );
    });

    const xEdges = [
      { offset: 0, pos: candidate.x, isCenter: false },
      { offset: candidate.w / 2, pos: candidate.x + candidate.w / 2, isCenter: true },
      { offset: candidate.w, pos: candidate.x + candidate.w, isCenter: false }
    ];
    let bestDx = thresholdMm + 1;
    for (const edge of xEdges) {
      for (const target of xTargets) {
        const diff = Math.abs(edge.pos - target.pos);
        if (diff <= thresholdMm && diff < bestDx) {
          bestDx = diff;
          x = target.pos - edge.offset;
          snapX = target.pos;
          snapXKind = edge.isCenter || target.isCenter ? "center" : "edge";
        }
      }
    }

    const yEdges = [
      { offset: 0, pos: candidate.y, isCenter: false },
      { offset: candidate.h / 2, pos: candidate.y + candidate.h / 2, isCenter: true },
      { offset: candidate.h, pos: candidate.y + candidate.h, isCenter: false }
    ];
    let bestDy = thresholdMm + 1;
    for (const edge of yEdges) {
      for (const target of yTargets) {
        const diff = Math.abs(edge.pos - target.pos);
        if (diff <= thresholdMm && diff < bestDy) {
          bestDy = diff;
          y = target.pos - edge.offset;
          snapY = target.pos;
          snapYKind = edge.isCenter || target.isCenter ? "center" : "edge";
        }
      }
    }

    return {
      x: clamp(Math.round(x), 0, Math.max(0, floorW - candidate.w)),
      y: clamp(Math.round(y), 0, Math.max(0, floorH - candidate.h)),
      snapX,
      snapY,
      snapXKind,
      snapYKind
    };
  }

  function lockIcon(locked) {
    return `<svg class="fp-lock-icon" aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
      <rect x="4" y="10" width="16" height="12" rx="3"/>
      <path d="M7 10V7a5 5 0 0 1 10 0${locked ? "v3" : ""}M12 15v2"/>
    </svg>`;
  }

  function lockButton(item, position = "") {
    const action = item.locked ? "잠금 해제" : "잠금";
    return `<button type="button" class="fp-lock" data-fp-lock="${escapeHtml(item.id)}" style="${position}"
      aria-pressed="${!!item.locked}" aria-label="${escapeHtml(item.name)} 잠금" title="${action}">${lockIcon(item.locked)}</button>`;
  }

  function mount(rootEl) {
    if (!rootEl || rootEl.__fpMounted) return rootEl?.__fpApi || null;
    rootEl.__fpMounted = true;

    let mode = "2d"; // "2d" | "3d"
    let zoom = 1;
    let userAdjustedZoom = false;
    let gridSnap = true;
    let alignGuides = true;
    let moveUnit = "cell"; // "cell" | "mm"
    // Camera state belongs to the view, never to the saved plan or its undo history.
    const views = { "2d": { x: 0, y: 0 }, "3d": { x: 0, y: 0, yaw: -40, tilt: 54 } };
    const view3d = views["3d"];
    let selectedId = null;
    let selectedIds = new Set();
    let history = [];
    let currentPlanKey = BASE_PLAN_KEY;
    let currentPlanName = defaultPlanName(BASE_PLAN_KEY);
    let savedPlans = [];
    let designatedDefaultKey = "";
    let baseBackupPlan = null;
    let serverRevision = null;
    let lastSavedBy = "";
    let lastSavedAt = null;
    const hasServerRead = Boolean(global.SeungjinDataGateway?.enabled && global.SeungjinDataGateway?.canRead?.("getFloorPlan"));
    let hasLoadedFromServer = false;
    let isAwaitingInitialLoad = hasServerRead;
    let initialLoadError = "";
    let isLoadingServer = false;
    let isSavingServer = false;
    let hasUnsavedChanges = false;
    let layout = hasServerRead
      ? sanitizeLayout({ cols: 32, rows: 22, items: [] })
      : sanitizeLayout(createStarterLayout());
    let editCount = 0;
    let renderer3d = null;
    let cartDrawState = null;
    let cartDrawPrefs = {
      color: "#2563EB",
      tapeWidthMm: DEFAULT_CART_LINE_TAPE_MM,
      lineStyle: "solid"
    };

    function markDirty() {
      editCount++;
      hasUnsavedChanges = true;
    }

    function applyFitZoom(options = {}) {
      if (isAwaitingInitialLoad || initialLoadError) return false;
      const vp = rootEl.querySelector("[data-fp-viewport]");
      if (!vp || vp.clientWidth <= 0 || vp.clientHeight <= 0) return false;
      const next = computeFitZoom(layout.cols, layout.rows, vp.clientWidth, vp.clientHeight, mode, view3d);
      zoom = next;
      if (options.resetPan !== false) {
        views[mode].x = 0;
        views[mode].y = 0;
      }
      if (options.clearManual !== false) {
        userAdjustedZoom = false;
      }
      updateView();
      updateToolbarState();
      return true;
    }

    function scheduleFitZoom(options = {}) {
      if (applyFitZoom(options)) return;
      global.requestAnimationFrame?.(() => {
        applyFitZoom(options);
      });
    }

    function findSavedPlan(key) {
      return savedPlans.find((p) => p.planKey === key) || null;
    }

    function effectiveDefaultPlanKey() {
      if (designatedDefaultKey && findSavedPlan(designatedDefaultKey)) {
        return designatedDefaultKey;
      }
      if (findSavedPlan(BASE_PLAN_KEY)) {
        return BASE_PLAN_KEY;
      }
      return resolveInitialPlanKey(savedPlans, designatedDefaultKey);
    }

    async function refreshPlanList() {
      const gw = global.SeungjinDataGateway;
      if (!gw?.enabled || !gw.canRead?.("listFloorPlans")) return savedPlans;
      try {
        const res = await gw.requestRead("listFloorPlans", {});
        if (Array.isArray(res?.plans)) {
          const defaultRef = res.plans.find((p) => p.planKey === DEFAULT_REF_KEY);
          designatedDefaultKey = String(defaultRef?.name || "").trim();
          baseBackupPlan = res.plans.find((p) => p.planKey === BASE_BACKUP_KEY) || null;
          savedPlans = res.plans.filter((p) => !INTERNAL_PLAN_KEYS.has(p.planKey));
        }
      } catch (_) {
        // Keep last known plan list if listing fails transiently
      }
      return savedPlans;
    }

    async function loadFromServer(options = {}) {
      const force = options.force === true;
      const requestedKey = options.planKey || "";
      const asNewFromBase = options.asNewFromBase === true;
      const gw = global.SeungjinDataGateway;
      if (!gw?.enabled || !gw.canRead?.("getFloorPlan")) {
        return false;
      }
      if (isLoadingServer) return false;
      if (!force && !requestedKey && !asNewFromBase && hasLoadedFromServer && hasUnsavedChanges) return false;

      const initialEdit = editCount;
      isLoadingServer = true;
      if (!hasLoadedFromServer) {
        isAwaitingInitialLoad = true;
        initialLoadError = "";
        renderViewport();
        renderInspector();
      }
      updateToolbarState();
      setStatus("서버에서 현장 도면을 불러오는 중입니다...");
      try {
        await refreshPlanList();
        let targetKey = requestedKey || currentPlanKey;
        if (asNewFromBase) {
          targetKey = BASE_PLAN_KEY;
        } else if (!requestedKey && !hasLoadedFromServer) {
          targetKey = resolveInitialPlanKey(savedPlans, designatedDefaultKey);
        }
        const data = await gw.requestRead("getFloorPlan", { planKey: targetKey });
        const wasInitialLoad = !hasLoadedFromServer;
        hasLoadedFromServer = true;
        isAwaitingInitialLoad = false;
        initialLoadError = "";
        if (initialEdit !== editCount && !requestedKey && !asNewFromBase) {
          setStatus("불러오는 동안 도면이 변경되어 편집 내용을 유지했습니다.");
          return false;
        }
        if (data?.layout && Array.isArray(data.layout.items)) {
          layout = sanitizeLayout(data.layout);
          if (asNewFromBase) {
            const nextSlot = nextLayoutSlot(savedPlans);
            currentPlanKey = nextSlot.planKey;
            currentPlanName = nextSlot.name;
            serverRevision = null;
            lastSavedBy = "";
            lastSavedAt = null;
            hasUnsavedChanges = true;
            clearSelection();
            history = [];
            renderAll();
            scheduleFitZoom();
            setStatus(`기본 레이아웃을 불러와 새 배치(${currentPlanName})를 시작했습니다. 배치 후 저장하세요.`);
          } else {
            currentPlanKey = data.planKey || targetKey;
            currentPlanName = data.name || data.layout.name || defaultPlanName(currentPlanKey);
            serverRevision = data.revision || null;
            lastSavedBy = data.updatedBy || "";
            lastSavedAt = data.updatedAt || null;
            hasUnsavedChanges = false;
            clearSelection();
            history = [];
            renderAll();
            scheduleFitZoom();
            setStatus(`'${currentPlanName}' 도면을 서버에서 불러왔습니다.`);
          }
        } else {
          if (asNewFromBase) {
            setStatus("아직 저장된 기본 레이아웃이 없습니다. 건물 구조를 그린 뒤 '기본 레이아웃 저장'을 눌러주세요.");
            global.showToast?.("저장된 기본 레이아웃이 없습니다.", { type: "warning" });
            return false;
          }
          currentPlanKey = targetKey;
          currentPlanName = defaultPlanName(targetKey);
          serverRevision = null;
          lastSavedBy = "";
          lastSavedAt = null;
          if (force || requestedKey || wasInitialLoad) {
            layout = sanitizeLayout(createStarterLayout());
            hasUnsavedChanges = false;
            clearSelection();
            history = [];
          }
          renderAll();
          scheduleFitZoom();
          setStatus(`'${currentPlanName}'이(가) 아직 서버에 저장되지 않았습니다. 배치 후 저장하세요.`);
        }
        return true;
      } catch (error) {
        const msg = error?.message || "서버에서 현장 도면을 불러오지 못했습니다.";
        if (!hasLoadedFromServer) {
          isAwaitingInitialLoad = false;
          initialLoadError = msg;
          renderAll();
        }
        setStatus(msg);
        return false;
      } finally {
        isLoadingServer = false;
        updateToolbarState();
      }
    }

    async function saveToServer(options = {}) {
      const gw = global.SeungjinDataGateway;
      if (!gw?.enabled || !gw.canMutate?.("saveFloorPlan")) {
        const msg = "서버 저장 기능이 설정되지 않았습니다.";
        setStatus(msg);
        global.showToast?.(msg, { type: "warning" });
        return false;
      }
      if (isSavingServer) return false;

      const targetKey = options.planKey || currentPlanKey || BASE_PLAN_KEY;
      const targetName = String(options.name || (targetKey === currentPlanKey ? currentPlanName : defaultPlanName(targetKey))).trim().slice(0, 60) || defaultPlanName(targetKey);
      const isSameActiveSlot = targetKey === currentPlanKey;
      const overwrite = options.overwrite === true || !isSameActiveSlot;
      const baseRevision = overwrite ? null : serverRevision;

      // Guard against accidentally wiping a populated base layout with an empty canvas
      const existingBase = targetKey === BASE_PLAN_KEY ? findSavedPlan(BASE_PLAN_KEY) : null;
      if (
        targetKey === BASE_PLAN_KEY
        && existingBase
        && existingBase.itemCount > 0
        && layout.items.length === 0
        && global.confirm
        && !global.confirm(`현재 도면이 비어 있습니다. 기존 기본 레이아웃(항목 ${existingBase.itemCount}개)을 빈 도면으로 덮어쓸까요?`)
      ) {
        return false;
      }

      isSavingServer = true;
      updateToolbarState();
      setStatus(`'${targetName}'을(를) 서버에 저장하는 중입니다...`);
      try {
        // Auto-backup previous non-empty base layout before overwriting
        if (targetKey === BASE_PLAN_KEY && existingBase && existingBase.itemCount > 0 && gw.canRead?.("getFloorPlan")) {
          try {
            const prevBase = await gw.requestRead("getFloorPlan", { planKey: BASE_PLAN_KEY });
            if (prevBase?.layout && Array.isArray(prevBase.layout.items) && prevBase.layout.items.length > 0) {
              await gw.requestMutation("saveFloorPlan", {
                planKey: BASE_BACKUP_KEY,
                name: "직전 기본 레이아웃 백업",
                overwrite: true,
                baseRevision: null,
                revision: createUuid(),
                layout: sanitizeLayout(prevBase.layout)
              });
            }
          } catch (_) {
            // Backup failure must never block the main save
          }
        }

        const submittedEdit = editCount;
        const nextRevision = createUuid();
        const sanitized = sanitizeLayout(layout);
        const data = await gw.requestMutation("saveFloorPlan", {
          planKey: targetKey,
          name: targetName,
          overwrite,
          baseRevision,
          revision: nextRevision,
          layout: { ...sanitized, name: targetName }
        });
        if (targetKey === BASE_PLAN_KEY && designatedDefaultKey && designatedDefaultKey !== BASE_PLAN_KEY) {
          try {
            await gw.requestMutation("saveFloorPlan", {
              planKey: DEFAULT_REF_KEY,
              name: BASE_PLAN_KEY,
              overwrite: true,
              baseRevision: null,
              revision: createUuid(),
              layout: { cols: 8, rows: 8, items: [], name: BASE_PLAN_KEY }
            });
          } catch (_) {
            // Non-fatal
          }
        }
        currentPlanKey = data?.planKey || targetKey;
        currentPlanName = data?.name || targetName;
        serverRevision = data?.revision || nextRevision;
        lastSavedBy = data?.updatedBy || lastSavedBy;
        lastSavedAt = data?.updatedAt || new Date().toISOString();
        hasLoadedFromServer = true;
        hasUnsavedChanges = editCount !== submittedEdit;
        await refreshPlanList();
        renderAll();
        const message = hasUnsavedChanges
          ? "저장 중 변경한 내용은 한 번 더 저장하세요."
          : `'${currentPlanName}'을(를) 서버에 저장했습니다.`;
        setStatus(message);
        global.showToast?.(message, { type: hasUnsavedChanges ? "warning" : "success" });
        return true;
      } catch (error) {
        const msg = error?.message || "현장 도면 서버 저장에 실패했습니다.";
        setStatus(msg);
        global.showToast?.(msg, { type: error?.status === 409 ? "warning" : "error" });
        return false;
      } finally {
        isSavingServer = false;
        updateToolbarState();
      }
    }

    async function setDefaultPlanOnServer(targetKey) {
      const gw = global.SeungjinDataGateway;
      if (!gw?.enabled || !gw.canMutate?.("saveFloorPlan")) {
        global.showToast?.("서버 저장 기능이 설정되지 않았습니다.", { type: "warning" });
        return false;
      }
      const plan = findSavedPlan(targetKey);
      if (!plan) {
        global.showToast?.("저장된 레이아웃만 기본으로 지정할 수 있습니다.", { type: "warning" });
        return false;
      }
      isSavingServer = true;
      updateToolbarState();
      try {
        await gw.requestMutation("saveFloorPlan", {
          planKey: DEFAULT_REF_KEY,
          name: targetKey,
          overwrite: true,
          baseRevision: null,
          revision: createUuid(),
          layout: { cols: 8, rows: 8, items: [], name: targetKey }
        });
        designatedDefaultKey = targetKey;
        await refreshPlanList();
        updateToolbarState();
        const label = plan.name || defaultPlanName(targetKey);
        const msg = `'${label}'을(를) 기본 레이아웃으로 지정했습니다. 다음 접속 시 바로 열립니다.`;
        setStatus(msg);
        global.showToast?.(msg, { type: "success" });
        return true;
      } catch (error) {
        const msg = error?.message || "기본 레이아웃 지정에 실패했습니다.";
        setStatus(msg);
        global.showToast?.(msg, { type: "error" });
        return false;
      } finally {
        isSavingServer = false;
        updateToolbarState();
      }
    }

    async function restoreBaseBackupOnServer() {
      const gw = global.SeungjinDataGateway;
      if (!gw?.enabled || !gw.canRead?.("getFloorPlan") || !gw.canMutate?.("saveFloorPlan")) {
        return false;
      }
      if (!baseBackupPlan || !baseBackupPlan.itemCount) {
        global.showToast?.("복구할 직전 기본 레이아웃 백업이 없습니다.", { type: "warning" });
        return false;
      }
      if (global.confirm && !global.confirm(`직전 기본 레이아웃 백업(항목 ${baseBackupPlan.itemCount}개)으로 복구할까요?`)) {
        return false;
      }
      isSavingServer = true;
      updateToolbarState();
      try {
        const backup = await gw.requestRead("getFloorPlan", { planKey: BASE_BACKUP_KEY });
        if (!backup?.layout || !Array.isArray(backup.layout.items)) {
          global.showToast?.("백업 데이터를 불러오지 못했습니다.", { type: "error" });
          return false;
        }
        const restored = sanitizeLayout(backup.layout);
        await gw.requestMutation("saveFloorPlan", {
          planKey: BASE_PLAN_KEY,
          name: "기본 레이아웃",
          overwrite: true,
          baseRevision: null,
          revision: createUuid(),
          layout: { ...restored, name: "기본 레이아웃" }
        });
        isSavingServer = false;
        await loadFromServer({ planKey: BASE_PLAN_KEY, force: true });
        global.showToast?.("직전 기본 레이아웃 백업을 복구했습니다.", { type: "success" });
        return true;
      } catch (error) {
        const msg = error?.message || "기본 레이아웃 백업 복구에 실패했습니다.";
        setStatus(msg);
        global.showToast?.(msg, { type: "error" });
        return false;
      } finally {
        isSavingServer = false;
        updateToolbarState();
      }
    }

    async function deletePlanOnServer(targetKey) {
      const gw = global.SeungjinDataGateway;
      if (!gw?.enabled || !gw.canMutate?.("deleteFloorPlan")) {
        global.showToast?.("서버 삭제 기능이 설정되지 않았습니다.", { type: "warning" });
        return false;
      }
      const plan = findSavedPlan(targetKey);
      const label = plan?.name || defaultPlanName(targetKey);
      if (global.confirm && !global.confirm(`'${label}' 레이아웃을 서버에서 삭제할까요?`)) {
        return false;
      }
      isSavingServer = true;
      updateToolbarState();
      try {
        await gw.requestMutation("deleteFloorPlan", { planKey: targetKey });
        if (designatedDefaultKey === targetKey) {
          try {
            await gw.requestMutation("deleteFloorPlan", { planKey: DEFAULT_REF_KEY });
          } catch (_) {
            // Non-fatal
          }
          designatedDefaultKey = "";
        }
        await refreshPlanList();
        if (currentPlanKey === targetKey) {
          const fallbackKey = resolveInitialPlanKey(savedPlans, designatedDefaultKey);
          const fallback = findSavedPlan(fallbackKey);
          if (fallback) {
            isSavingServer = false;
            await loadFromServer({ planKey: fallback.planKey, force: true });
          } else {
            currentPlanKey = BASE_PLAN_KEY;
            currentPlanName = defaultPlanName(BASE_PLAN_KEY);
            serverRevision = null;
            lastSavedBy = "";
            lastSavedAt = null;
            hasUnsavedChanges = false;
            layout = sanitizeLayout(createStarterLayout());
            renderAll();
          }
        } else {
          renderAll();
        }
        setStatus(`'${label}' 레이아웃을 삭제했습니다.`);
        global.showToast?.(`'${label}' 레이아웃을 삭제했습니다.`, { type: "success" });
        return true;
      } catch (error) {
        const msg = error?.message || "레이아웃 삭제에 실패했습니다.";
        setStatus(msg);
        global.showToast?.(msg, { type: "error" });
        return false;
      } finally {
        isSavingServer = false;
        updateToolbarState();
      }
    }

    function printFloorPlan() {
      const doc = global.document;
      if (!doc?.body) return;
      const html = buildPrintDocumentHtml(layout, { planName: currentPlanName });
      const iframe = doc.createElement("iframe");
      iframe.setAttribute("aria-hidden", "true");
      iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;pointer-events:none;";
      doc.body.appendChild(iframe);

      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        global.setTimeout(() => iframe.remove(), 500);
      };

      const win = iframe.contentWindow;
      const frameDoc = win?.document;
      if (!win || !frameDoc) {
        cleanup();
        setStatus("인쇄 창을 준비하지 못했습니다.");
        return;
      }
      frameDoc.open();
      frameDoc.write(html);
      frameDoc.close();

      win.addEventListener?.("afterprint", cleanup, { once: true });
      global.setTimeout(() => {
        try {
          win.focus();
          win.print();
          setStatus(`'${currentPlanName}' 가로 전체 인쇄를 실행했습니다.`);
        } catch (_) {
          setStatus("브라우저 인쇄 실행 중 오류가 발생했습니다.");
        }
        global.setTimeout(cleanup, 60000);
      }, 120);
    }

    function closeDialog() {
      const dlg = rootEl.querySelector("[data-fp-dialog]");
      if (dlg?.open) dlg.close();
    }

    function openSaveDialog() {
      const dlg = rootEl.querySelector("[data-fp-dialog]");
      if (!dlg) return;
      const basePlan = findSavedPlan(BASE_PLAN_KEY);
      const namedPlans = savedPlans.filter((p) => !p.isBase);
      const nextSlot = nextLayoutSlot(savedPlans);
      const isActiveBase = currentPlanKey === BASE_PLAN_KEY;
      const quickSlots = namedPlans.slice();
      if (!quickSlots.some((p) => p.planKey === nextSlot.planKey)) {
        quickSlots.push({ planKey: nextSlot.planKey, name: nextSlot.name, isNew: true });
      }
      if (quickSlots.length < 2) {
        const second = nextLayoutSlot([...savedPlans, ...quickSlots]);
        quickSlots.push({ planKey: second.planKey, name: second.name, isNew: true });
      }

      dlg.innerHTML = `
        <div class="fp-dialog-inner">
          <div class="fp-dialog-head">
            <h3>레이아웃 저장</h3>
            <button type="button" class="fp-dialog-close" data-fp-dialog-close aria-label="닫기">×</button>
          </div>
          <div class="fp-dialog-body">
            <div class="fp-dialog-section">
              <p class="fp-dialog-label">현재 작업 중인 레이아웃</p>
              <div class="fp-slot-card is-active">
                <div class="fp-slot-meta">
                  <strong>${escapeHtml(currentPlanName)}${isActiveBase ? " (건물)" : ""}</strong>
                  <small>${layout.cols}×${layout.rows}칸 · 항목 ${layout.items.length}개</small>
                </div>
                <div class="fp-slot-actions">
                  <button type="button" class="fp-btn primary" data-fp-save-slot="${escapeHtml(currentPlanKey)}" data-fp-save-name="${escapeHtml(currentPlanName)}">${escapeHtml(currentPlanName)} 저장</button>
                </div>
              </div>
            </div>

            <div class="fp-dialog-section">
              <p class="fp-dialog-label">건물 기본 레이아웃</p>
              <div class="fp-slot-card is-base">
                <div class="fp-slot-meta">
                  <strong>기본 레이아웃 (건물)</strong>
                  <small>${basePlan ? `${basePlan.cols}×${basePlan.rows}칸 · ${basePlan.itemCount}개 · ${formatSavedAt(basePlan.updatedAt) || "저장됨"}` : "아직 저장되지 않음 · 벽·사무실·문 등 건물 형태 저장"}</small>
                </div>
                <div class="fp-slot-actions">
                  <button type="button" class="fp-btn" data-fp-save-slot="${BASE_PLAN_KEY}" data-fp-save-name="기본 레이아웃" data-fp-save-overwrite="true">기본 레이아웃 저장</button>
                </div>
              </div>
            </div>

            <div class="fp-dialog-section">
              <p class="fp-dialog-label">레이아웃 슬롯에 저장</p>
              ${quickSlots.map((slot) => `
                <div class="fp-slot-card${slot.planKey === currentPlanKey ? " is-active" : ""}">
                  <div class="fp-slot-meta">
                    <strong>${escapeHtml(slot.name)}</strong>
                    <small>${slot.isNew ? "새 슬롯으로 저장" : `${slot.cols}×${slot.rows}칸 · ${slot.itemCount}개 · ${formatSavedAt(slot.updatedAt) || "저장됨"}`}</small>
                  </div>
                  <div class="fp-slot-actions">
                    <button type="button" class="fp-btn" data-fp-save-slot="${escapeHtml(slot.planKey)}" data-fp-save-name="${escapeHtml(slot.name)}" data-fp-save-overwrite="true">${escapeHtml(slot.name)} 저장</button>
                  </div>
                </div>
              `).join("")}
            </div>

            <div class="fp-dialog-section">
              <p class="fp-dialog-label">새 이름으로 저장</p>
              <form class="fp-slot-new-row" data-fp-save-new-form>
                <input type="text" class="fp-input" data-fp-new-name maxlength="60" value="${escapeHtml(nextSlot.name)}" placeholder="예: 레이아웃 3, 여름 라인 배치" aria-label="새 레이아웃 이름" />
                <button type="submit" class="fp-btn primary">새로 저장</button>
              </form>
            </div>
          </div>
        </div>
      `;
      if (typeof dlg.showModal === "function") dlg.showModal();
      else dlg.setAttribute("open", "");
    }

    async function openLoadDialog() {
      const dlg = rootEl.querySelector("[data-fp-dialog]");
      if (!dlg) return;
      await refreshPlanList();
      const basePlan = findSavedPlan(BASE_PLAN_KEY);
      const namedPlans = savedPlans.filter((p) => !p.isBase);
      const activeDefaultKey = effectiveDefaultPlanKey();
      const isBaseDefault = Boolean(basePlan) && activeDefaultKey === BASE_PLAN_KEY;

      dlg.innerHTML = `
        <div class="fp-dialog-inner">
          <div class="fp-dialog-head">
            <h3>레이아웃 불러오기</h3>
            <button type="button" class="fp-dialog-close" data-fp-dialog-close aria-label="닫기">×</button>
          </div>
          <div class="fp-dialog-body">
            <div class="fp-dialog-section">
              <p class="fp-dialog-label">건물 기본 레이아웃</p>
              <div class="fp-slot-card is-base${currentPlanKey === BASE_PLAN_KEY ? " is-active" : ""}">
                <div class="fp-slot-meta">
                  <strong>기본 레이아웃 (건물)${isBaseDefault ? ' <span class="fp-default-badge">기본</span>' : ""}</strong>
                  <small>${basePlan ? `${basePlan.cols}×${basePlan.rows}칸 · 항목 ${basePlan.itemCount}개 · ${formatSavedAt(basePlan.updatedAt) || "저장됨"}${basePlan.updatedBy ? ` · ${basePlan.updatedBy}` : ""}` : "아직 저장된 건물 기본 레이아웃이 없습니다."}</small>
                </div>
                <div class="fp-slot-actions">
                  ${basePlan ? `
                    ${isBaseDefault
                      ? '<button type="button" class="fp-btn is-default-active" disabled>기본 지정됨</button>'
                      : `<button type="button" class="fp-btn" data-fp-set-default-slot="${BASE_PLAN_KEY}">기본으로 지정</button>`}
                    <button type="button" class="fp-btn" data-fp-load-slot="${BASE_PLAN_KEY}">불러오기</button>
                    <button type="button" class="fp-btn primary" data-fp-load-base-new>새 배치 시작</button>
                  ` : ""}
                  ${baseBackupPlan && baseBackupPlan.itemCount > 0 ? `<button type="button" class="fp-btn" data-fp-restore-base-backup title="직전에 덮어쓴 기본 레이아웃(${baseBackupPlan.itemCount}개 항목)을 복구합니다">이전 백업 복구</button>` : ""}
                </div>
              </div>
            </div>

            <div class="fp-dialog-section">
              <p class="fp-dialog-label">저장된 레이아웃 (${namedPlans.length}개)</p>
              ${namedPlans.length ? namedPlans.map((plan) => {
                const isDefault = plan.planKey === activeDefaultKey;
                return `
                <div class="fp-slot-card${plan.planKey === currentPlanKey ? " is-active" : ""}${isDefault ? " is-default" : ""}">
                  <div class="fp-slot-meta">
                    <strong>${escapeHtml(plan.name)}${isDefault ? ' <span class="fp-default-badge">기본</span>' : ""}</strong>
                    <small>${plan.cols}×${plan.rows}칸 · 항목 ${plan.itemCount}개 · ${formatSavedAt(plan.updatedAt) || "저장됨"}${plan.updatedBy ? ` · ${plan.updatedBy}` : ""}</small>
                  </div>
                  <div class="fp-slot-actions">
                    ${isDefault
                      ? '<button type="button" class="fp-btn is-default-active" disabled>기본 지정됨</button>'
                      : `<button type="button" class="fp-btn" data-fp-set-default-slot="${escapeHtml(plan.planKey)}">기본으로 지정</button>`}
                    <button type="button" class="fp-btn primary" data-fp-load-slot="${escapeHtml(plan.planKey)}">불러오기</button>
                    <button type="button" class="fp-btn danger" data-fp-delete-slot="${escapeHtml(plan.planKey)}">삭제</button>
                  </div>
                </div>
              `;
              }).join("") : '<p class="fp-slot-empty">저장된 레이아웃이 없습니다. 배치 후 저장 버튼으로 레이아웃 1, 2를 저장해 보세요.</p>'}
            </div>
          </div>
          <div class="fp-dialog-foot">
            <button type="button" class="fp-btn" data-fp-action="export">JSON 내보내기</button>
            <button type="button" class="fp-btn" data-fp-action="import">JSON 파일 가져오기</button>
          </div>
        </div>
      `;
      if (typeof dlg.showModal === "function") dlg.showModal();
      else dlg.setAttribute("open", "");
    }

    function pushHistory() {
      history.push(JSON.stringify(layout));
      if (history.length > 40) history.shift();
      updateToolbarState();
    }

    function mmToPx(mm) {
      return (mm / GRID_MM) * BASE_CELL_PX;
    }

    function pxToMm(px) {
      return (px / BASE_CELL_PX) * GRID_MM;
    }

    function selectedItem() {
      return layout.items.find((item) => item.id === selectedId) || null;
    }

    function selectedItems() {
      return layout.items.filter((item) => selectedIds.has(item.id));
    }

    function setSelection(ids) {
      const valid = new Set(layout.items.map((item) => item.id));
      const next = [];
      for (const id of ids || []) {
        if (valid.has(id) && !next.includes(id)) next.push(id);
      }
      selectedIds = new Set(next);
      selectedId = next.length ? next[next.length - 1] : null;
    }

    function clearSelection() {
      selectedIds.clear();
      selectedId = null;
    }

    function toggleSelection(id) {
      if (!layout.items.some((item) => item.id === id)) return;
      if (selectedIds.has(id)) {
        selectedIds.delete(id);
        selectedId = selectedIds.size ? [...selectedIds][selectedIds.size - 1] : null;
      } else {
        selectedIds.add(id);
        selectedId = id;
      }
    }

    function syncSelectionHighlight() {
      rootEl.querySelectorAll(".fp-item, .fp-3d-box").forEach((el) => {
        const on = selectedIds.has(el.dataset.fpId);
        el.classList.toggle("is-sel", on);
        if (el.classList.contains("fp-item")) el.setAttribute("aria-pressed", String(on));
      });
    }

    function buildShell() {
      const catGroups = [
        { key: "machine", label: "인쇄 · 생산 기계" },
        { key: "structure", label: "공간 · 구조 (#105)" },
        { key: "utility", label: "설비 · 기타" }
      ];
      const paletteHtml = catGroups.map((group) => `
        <p class="fp-cat-label">${group.label}</p>
        <div class="fp-asset-grid">
          ${ASSET_CATALOG.filter((a) => a.category === group.key).map((asset) => `
            <button type="button" class="fp-asset-btn" data-fp-add="${asset.type}">
              <span class="fp-asset-swatch" style="--sw:${asset.color}">${ASSET_ICONS[asset.type] || ASSET_ICONS[asset.shape] || ASSET_ICONS.machine}</span>
              <span class="fp-asset-meta">
                <strong>${escapeHtml(asset.name)}</strong>
                <small>${escapeHtml(asset.subtitle || `${asset.w.toLocaleString()} × ${asset.h.toLocaleString()} mm`)}</small>
              </span>
            </button>
          `).join("")}
        </div>
      `).join("");

      rootEl.innerHTML = `
        <div class="fp-studio">
          <div class="fp-toolbar">
            <div class="fp-toolbar-group">
              <div class="fp-segmented" role="group" aria-label="보기 모드">
                <button type="button" data-fp-mode="2d" aria-pressed="true">2D 평면</button>
                <button type="button" data-fp-mode="3d" aria-pressed="false">3D</button>
              </div>
              <select class="fp-layout-select" data-fp-plan-select aria-label="저장된 레이아웃 선택"></select>
              <span class="fp-scale-pill">격자 1칸 = <strong>${GRID_MM} × ${GRID_MM} mm</strong></span>
            </div>
            <div class="fp-toolbar-group">
              <button type="button" class="fp-btn" data-fp-toggle="gridSnap" aria-pressed="true" title="켜면 1칸(455mm), 끄면 1/4칸(약 114mm) 단위로 이동·크기 조절">격자 스냅</button>
              <button type="button" class="fp-btn" data-fp-toggle="alignGuides" aria-pressed="true" title="다른 애셋의 테두리 및 센터(중앙선)에 자동 스냅">정렬 가이드</button>
              <button type="button" class="fp-btn fp-cart-draw-btn" data-fp-action="draw-cart-line" aria-pressed="false" title="도면에 점을 찍어 카트 라인 테이프를 그립니다 (꼭짓점·박스 1/4 스냅 · Shift 직선)">카트 라인</button>
              <button type="button" class="fp-btn" data-fp-action="undo" disabled>실행 취소</button>
              <span class="fp-3d-controls">
                <button type="button" class="fp-btn" data-fp-action="rot3d-l" aria-label="3D 왼쪽 회전">↺ 회전</button>
                <button type="button" class="fp-btn" data-fp-action="rot3d-r" aria-label="3D 오른쪽 회전">↻ 회전</button>
              </span>
              <button type="button" class="fp-btn" data-fp-action="zoom-out" aria-label="축소">−</button>
              <span class="fp-zoom-badge" data-fp-zoom>100%</span>
              <button type="button" class="fp-btn" data-fp-action="zoom-in" aria-label="확대">+</button>
              <button type="button" class="fp-btn" data-fp-action="reset-view" title="현재 보기의 위치와 배율, 회전 각도를 처음으로 되돌립니다">시점 초기화</button>
              <button type="button" class="fp-btn" data-fp-action="reload">새로고침</button>
              <button type="button" class="fp-btn" data-fp-action="print">인쇄</button>
              <button type="button" class="fp-btn" data-fp-action="open-load">불러오기</button>
              <input type="file" accept="application/json" data-fp-import-file hidden />
              <button type="button" class="fp-btn danger" data-fp-action="clear">비우기</button>
              <button type="button" class="fp-btn" data-fp-action="save-base">기본 레이아웃 저장</button>
              <button type="button" class="fp-btn primary" data-fp-action="open-save">저장</button>
            </div>
          </div>

          <div class="fp-workspace">
            <aside class="fp-palette" aria-label="도면 애셋 팔레트">
              <h2 class="fp-panel-title">애셋 추가 <small>클릭해 배치</small></h2>
              <div class="fp-asset-list" role="region" aria-label="애셋 목록" tabindex="0">
                ${paletteHtml}
              </div>
            </aside>

            <section class="fp-stage-card" aria-label="현장 도면 캔버스">
              <div class="fp-stage-bar">
                <span data-fp-floor-info></span>
                <output data-fp-status aria-live="polite">항목을 클릭하거나 왼쪽에서 기계·구조물을 추가하세요.</output>
              </div>
              <div class="fp-cart-hud-slot" data-fp-cart-hud-slot hidden></div>
              <div class="fp-viewport" data-fp-viewport tabindex="-1"></div>
              <div class="fp-help-strip fp-help-3d">
                <span><kbd>스크롤</kbd> 확대/축소</span>
                <span><kbd>드래그</kbd> 도면 이동</span>
                <span><kbd>Alt / Option</kbd> + 드래그 시점 회전 · 좌우 회전 / 상하 기울기</span>
                <span><kbd>클릭</kbd> 애셋 선택</span>
              </div>
              <div class="fp-help-strip fp-help-2d">
                <span><kbd>스크롤</kbd> 확대/축소</span>
                <span><kbd>빈 곳 드래그</kbd> 도면 이동</span>
                <span><kbd>Shift+드래그</kbd> 다중 선택</span>
                <span><kbd>Shift+클릭</kbd> 선택 추가</span>
                <span><kbd>애셋 드래그</kbd> 이동</span>
                <span><kbd>왼쪽 위 ↻</kbd> 회전 (<kbd>Shift</kbd> 15°씩)</span>
                <span><kbd>테두리 드래그</kbd> 크기 조절</span>
                <span><kbd>방향키</kbd> ${GRID_MM}mm 이동 (<kbd>Shift</kbd> ${FINE_STEP_MM}mm)</span>
                <span><kbd>R</kbd> 90° 회전</span>
                <span><kbd>H</kbd>/<kbd>V</kbd> 좌우·상하 반전</span>
                <span><kbd>카트 라인</kbd> 클릭 점 추가 · <kbd>Shift</kbd> 직선 · 더블클릭 완료</span>
                <span><kbd>Delete</kbd> 삭제</span>
              </div>
            </section>

            <aside class="fp-inspector" aria-label="선택 속성 패널" data-fp-inspector></aside>
          </div>
          <dialog class="fp-dialog" data-fp-dialog aria-label="레이아웃 저장 및 불러오기"></dialog>
        </div>
      `;
    }

    function updatePlanSelect() {
      const select = rootEl.querySelector("[data-fp-plan-select]");
      if (!select) return;
      const options = [];
      const baseSaved = findSavedPlan(BASE_PLAN_KEY);
      const activeDefaultKey = effectiveDefaultPlanKey();
      options.push({
        value: BASE_PLAN_KEY,
        label: baseSaved
          ? (activeDefaultKey === BASE_PLAN_KEY ? "기본 레이아웃 (건물 · 기본)" : "기본 레이아웃 (건물)")
          : "기본 레이아웃 (건물 · 미저장)"
      });
      const named = savedPlans.filter((p) => !p.isBase);
      for (const p of named) {
        options.push({
          value: p.planKey,
          label: p.planKey === activeDefaultKey ? `${p.name} (기본)` : p.name
        });
      }
      if (!options.some((o) => o.value === currentPlanKey)) {
        options.push({ value: currentPlanKey, label: `${currentPlanName} (미저장)` });
      }
      select.innerHTML = options
        .map((o) => `<option value="${escapeHtml(o.value)}">${escapeHtml(o.label)}</option>`)
        .join("");
      select.value = currentPlanKey;
      select.disabled = isLoadingServer || isSavingServer;
    }

    function updateToolbarState() {
      const studio = rootEl.querySelector(".fp-studio");
      if (!studio) return;
      studio.classList.toggle("is-3d-mode", mode === "3d");
      studio.classList.toggle("is-drawing-cart", Boolean(cartDrawState));
      studio.querySelectorAll("[data-fp-mode]").forEach((b) => {
        b.setAttribute("aria-pressed", String(b.dataset.fpMode === mode));
      });
      studio.querySelector('[data-fp-toggle="gridSnap"]')?.setAttribute("aria-pressed", String(gridSnap));
      studio.querySelector('[data-fp-toggle="alignGuides"]')?.setAttribute("aria-pressed", String(alignGuides));
      studio.querySelector('[data-fp-action="draw-cart-line"]')?.setAttribute("aria-pressed", String(Boolean(cartDrawState)));
      studio.querySelector('[data-fp-add="cart_line"]')?.setAttribute("aria-pressed", String(Boolean(cartDrawState)));
      const undoBtn = studio.querySelector('[data-fp-action="undo"]');
      if (undoBtn) undoBtn.disabled = history.length === 0;
      const reloadBtn = studio.querySelector('[data-fp-action="reload"]');
      if (reloadBtn) reloadBtn.disabled = isLoadingServer || isSavingServer;
      const blockedByInitial = isAwaitingInitialLoad || Boolean(initialLoadError);
      const baseSaveBtn = studio.querySelector('[data-fp-action="save-base"]');
      if (baseSaveBtn) baseSaveBtn.disabled = isSavingServer || isLoadingServer || blockedByInitial;
      const saveBtn = studio.querySelector('[data-fp-action="open-save"]');
      if (saveBtn) {
        saveBtn.disabled = isSavingServer || isLoadingServer || blockedByInitial;
        saveBtn.textContent = isSavingServer ? "저장 중..." : hasUnsavedChanges ? "저장 · 변경됨" : "저장";
      }
      const clearBtn = studio.querySelector('[data-fp-action="clear"]');
      if (clearBtn) clearBtn.disabled = isSavingServer || isLoadingServer || blockedByInitial;
      const printBtn = studio.querySelector('[data-fp-action="print"]');
      if (printBtn) printBtn.disabled = isLoadingServer || blockedByInitial;
      updatePlanSelect();
      const zoomEl = studio.querySelector("[data-fp-zoom]");
      if (zoomEl) zoomEl.textContent = `${Math.round(zoom * 100)}%`;

      const metrics = computeFloorMetrics(layout.cols, layout.rows);
      const infoEl = studio.querySelector("[data-fp-floor-info]");
      if (infoEl) {
        if (isAwaitingInitialLoad) {
          infoEl.innerHTML = "<strong>저장된 현장 도면 불러오는 중...</strong>";
        } else if (initialLoadError) {
          infoEl.innerHTML = "<strong>현장 도면 불러오기 실패</strong>";
        } else {
          infoEl.innerHTML = `<strong>${escapeHtml(currentPlanName)}</strong> · ${formatMeters(metrics.widthMm)}m × ${formatMeters(metrics.heightMm)}m (${metrics.cols}×${metrics.rows}칸 · <strong>${metrics.areaSqm} m²</strong> / ${metrics.pyeong}평)`;
        }
      }
    }

    function setStatus(text) {
      const out = rootEl.querySelector("[data-fp-status]");
      if (out) out.textContent = text;
    }

    function thresholdWidth(door) {
      return doorThresholdWidth(door, layout.items, mmToPx);
    }

    function viewTransform() {
      const { x, y } = views[mode];
      const move = `translate(${x}px, ${y}px)`;
      if (mode === "2d") return `${move} scale(${zoom})`;
      return `${move} perspective(1400px) scale(${zoom}) rotateX(${view3d.tilt}deg) rotateZ(${view3d.yaw}deg)`;
    }

    function render3dCanvas(defer = false, panOnly = false) {
      if (!renderer3d) return;
      const draw = defer ? renderer3d.schedule : renderer3d.render;
      draw({
        layout,
        view3d,
        zoom,
        selectedIds,
        doorOpenings
      }, panOnly);
    }

    function updateView(panOnly = false) {
      if (mode === "3d" && renderer3d) {
        render3dCanvas(true, panOnly);
        return;
      }
      const scene = rootEl.querySelector(".fp-board-wrap, .fp-3d-scene");
      if (!scene) return;
      scene.style.transform = viewTransform();
      if (mode === "3d") {
        scene.style.setProperty("--view-yaw", `${view3d.yaw}deg`);
        scene.style.setProperty("--view-tilt", `${view3d.tilt}deg`);
      }
    }

    function applyItemLabelLayout(el, item) {
      if (!el || item.type === "swing_door" || isTapedZone(item) || isCartLine(item)) return;
      const lbl = computeItemLabelLayout(item, BASE_CELL_PX);
      el.dataset.labelMode = lbl.mode;
      el.classList.toggle("is-label-compact", !!lbl.compact);
      el.classList.toggle("is-label-wrap", !!lbl.wrap);
      el.style.setProperty("--fp-avail-h", `${Math.round(lbl.availH)}px`);
      el.style.setProperty("--lbl-name-size", `${lbl.nameSize}px`);
      el.style.setProperty("--lbl-dim-size", `${lbl.dimSize}px`);
      const label = el.querySelector(".fp-item-label");
      if (label) {
        label.style.width = lbl.widthPx ? `${lbl.widthPx}px` : "";
      }
      const dim = el.querySelector(".fp-item-dim");
      if (dim) dim.hidden = !lbl.showDim;
    }

    function renderViewport() {
      const vp = rootEl.querySelector("[data-fp-viewport]");
      if (!vp) return;
      if (isAwaitingInitialLoad) {
        renderer3d = null;
        vp.classList.remove("is-3d");
        vp.innerHTML = `
          <div class="fp-empty-state" data-fp-loading-state role="status" aria-live="polite">
            <span class="fp-loading-spinner" aria-hidden="true"></span>
            <strong>저장된 현장 도면을 불러오는 중...</strong>
            <small>서버에 저장된 최신 배치를 가져오고 있습니다.</small>
          </div>
        `;
        return;
      }
      if (initialLoadError) {
        renderer3d = null;
        vp.classList.remove("is-3d");
        vp.innerHTML = `
          <div class="fp-empty-state is-error" data-fp-error-state role="alert">
            <strong>저장된 현장 도면을 불러오지 못했습니다.</strong>
            <small>${escapeHtml(initialLoadError)}</small>
            <button type="button" class="fp-btn primary" data-fp-action="reload">다시 불러오기</button>
          </div>
        `;
        return;
      }
      vp.classList.toggle("is-3d", mode === "3d");
      const metrics = computeFloorMetrics(layout.cols, layout.rows);
      const widthPx = layout.cols * BASE_CELL_PX;
      const heightPx = layout.rows * BASE_CELL_PX;

      if (mode === "3d") {
        syncCartDrawHudSlot();
        if (global.SeungjinFloorPlan3D?.createRenderer) {
          let canvas = vp.querySelector("[data-fp-3d-canvas]");
          if (!canvas) {
            vp.innerHTML = '<canvas class="fp-3d-canvas" data-fp-3d-canvas aria-label="3D 현장 도면"></canvas>';
            canvas = vp.querySelector("[data-fp-3d-canvas]");
            renderer3d = canvas ? global.SeungjinFloorPlan3D.createRenderer(canvas) : null;
          }
          render3dCanvas();
          return;
        }
        renderer3d = null;
        const cell3d = 18;
        const w3d = layout.cols * cell3d;
        const h3d = layout.rows * cell3d;
        const doors = layout.items.filter((item) => item.type === "swing_door");
        const boxesHtml = layout.items.map((item) => {
          const { left, top } = canvasPosition(item, cell3d);
          const bw = displaySize(item, "w", (item.w / GRID_MM) * cell3d, 4);
          const bh = displaySize(item, "h", (item.h / GRID_MM) * cell3d, 4);
          const bz = Math.max(4, Math.round((item.z / GRID_MM) * cell3d * 0.76));
          const isSel = selectedIds.has(item.id);
          const partsHtml = build3dModelParts(item, bw, bh, bz, doors).join("");
          const showLabel = item.showName ?? ((item.shape !== "wall" && item.type !== "swing_door") || isSel);
          const labelZ = bz + 8;
          return `
            <div class="fp-3d-box${isSel ? " is-sel" : ""}" data-fp-id="${escapeHtml(item.id)}" data-fp-3d-type="${escapeHtml(item.type)}" style="left:${left}px;top:${top}px;width:${bw}px;height:${bh}px;--c:${escapeHtml(item.color)};--lbl-z:${labelZ}px;--angle:${item.angle || 0}deg;transform:rotateZ(var(--angle));">
              <div class="fp-3d-sel-ring"></div>
              <div class="fp-3d-parts-wrap" style="position:absolute;inset:0;transform-style:preserve-3d;transform:scaleX(${item.flipX ? -1 : 1}) scaleY(${item.flipY ? -1 : 1});">${partsHtml}</div>
              ${showLabel ? `<span class="fp-3d-label">${escapeHtml(item.name)}</span>` : ""}
            </div>
          `;
        }).join("");
        vp.innerHTML = `
          <div class="fp-3d-scene">
            <div class="fp-3d-floor" style="width:${w3d}px;height:${h3d}px;--cell:${cell3d}px;">
              ${boxesHtml}
            </div>
          </div>
        `;
        updateView();
        return;
      }

      renderer3d = null;
      // Equal z-index makes DOM paint order authoritative even while an
      // item is selected. Keep locks, guides and other controls above it.
      const manual = !!layout.layerOrder?.length;
      const itemsHtml = (manual ? layerItems(layout) : layout.items).map((item, index) => {
        if (isCartLine(item) && Array.isArray(item.points) && item.points.length >= 2) {
          const { left, top } = canvasPosition(item, BASE_CELL_PX);
          const w = Math.max(8, mmToPx(item.w));
          const h = Math.max(8, mmToPx(item.h));
          const isSel = selectedIds.has(item.id);
          const tapeMm = getCartLineTapeWidth(item);
          const strokePx = Math.max(2, mmToPx(tapeMm));
          const lineStyle = getCartLineStyle(item);
          const isHazard = lineStyle === "hazard";
          const isDashed = lineStyle === "dashed";
          const ptsAttr = item.points
            .map((pt) => `${mmToPx(pt.x).toFixed(2)},${mmToPx(pt.y).toFixed(2)}`)
            .join(" ");
          const lenMm = computeCartLineLength(item.points);
          const dashAttr = isDashed ? ` stroke-dasharray="${(strokePx * 2.2).toFixed(1)} ${(strokePx * 1.4).toFixed(1)}"` : "";
          const strokeAttr = isHazard ? `url(#fp-cart-hazard-${index})` : "var(--c)";
          const hitW = Math.max(16, strokePx + 10);
          let labelHtml = "";
          if (item.showName === true) {
            const anchor = getCartLineLabelAnchor(item);
            labelHtml = `<span class="fp-cart-label${isHazard ? " is-hazard" : ""}" style="left:${mmToPx(anchor.x).toFixed(1)}px;top:${mmToPx(anchor.y).toFixed(1)}px;--cart-angle:${anchor.angle.toFixed(1)}deg;"><span>${escapeHtml(item.name)}</span></span>`;
          }
          const vertexHandles = isSel && !item.locked ? item.points.map((pt, vi) => `
            <span class="fp-cart-vertex" data-fp-vertex="${vi}" style="left:${mmToPx(pt.x).toFixed(1)}px;top:${mmToPx(pt.y).toFixed(1)}px" title="드래그해 꼭짓점 이동 · Shift 직선 · 더블클릭 삭제"></span>
          `).join("") : "";
          const midHandles = isSel && !item.locked ? item.points.slice(1).map((pt, si) => {
            const prev = item.points[si];
            const distPx = Math.hypot(mmToPx(pt.x - prev.x), mmToPx(pt.y - prev.y));
            if (distPx < 28) return "";
            const mx = mmToPx((prev.x + pt.x) / 2);
            const my = mmToPx((prev.y + pt.y) / 2);
            return `<button type="button" class="fp-cart-mid" data-fp-mid="${si}" style="left:${mx.toFixed(1)}px;top:${my.toFixed(1)}px" title="클릭해 중간 점 추가" aria-label="중간 점 추가">+</button>`;
          }).join("") : "";
          const firstPt = item.points[0];
          const lockX = left + mmToPx(firstPt.x) + 10;
          const lockY = top + mmToPx(firstPt.y) - 10;
          return `
            <div
              class="fp-item fp-cart-line${isSel ? " is-sel" : ""}${item.locked ? " is-locked" : ""}"
              role="button"
              tabindex="0"
              data-fp-id="${escapeHtml(item.id)}"
              data-type="cart_line"
              data-shape="line"
              data-line-style="${lineStyle}"
              ${item.showName === undefined ? "" : `data-show-name="${item.showName}"`}
              ${item.showName === false ? "" : `title="${escapeHtml(item.name)} (점 ${item.points.length}개 · ${(lenMm / 1000).toFixed(2)}m)"`}
              aria-pressed="${isSel}"
              aria-label="${escapeHtml(item.name)}, 카트 라인, 점 ${item.points.length}개, 길이 ${(lenMm / 1000).toFixed(2)}m${item.locked ? ", 잠김" : ""}"
              style="${manual ? "z-index:3;" : ""}left:${left}px;top:${top}px;width:${w}px;height:${h}px;--c:${escapeHtml(item.color)};--fp-tape-width:${strokePx}px;"
            >
              <svg class="fp-cart-svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" overflow="visible" aria-hidden="true">
                ${isHazard ? `<defs><pattern id="fp-cart-hazard-${index}" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="12" height="12" fill="#facc15"/><rect width="6" height="12" fill="#18181b"/></pattern></defs>` : ""}
                <polyline class="fp-cart-hit" points="${ptsAttr}" fill="none" stroke="transparent" stroke-width="${hitW.toFixed(1)}" stroke-linecap="round" stroke-linejoin="round" />
                ${isSel ? `<polyline class="fp-cart-sel-halo" points="${ptsAttr}" fill="none" stroke-width="${(strokePx + 7).toFixed(2)}" stroke-linecap="square" stroke-linejoin="miter" />` : ""}
                <polyline class="fp-cart-outline" points="${ptsAttr}" fill="none" stroke-width="${(strokePx + 1.2).toFixed(2)}" stroke-linecap="square" stroke-linejoin="miter"${dashAttr} />
                <polyline class="fp-cart-stroke" points="${ptsAttr}" fill="none" stroke="${strokeAttr}" stroke-width="${strokePx.toFixed(2)}" stroke-linecap="square" stroke-linejoin="miter"${dashAttr} />
              </svg>
              ${labelHtml}
              ${midHandles}
              ${vertexHandles}
            </div>
            ${item.locked ? "" : lockButton(item, `left:${lockX}px;top:${lockY}px`)}
          `;
        }
        const { left, top } = canvasPosition(item, BASE_CELL_PX);
        const w = displaySize(item, "w", mmToPx(item.w), 8);
        const h = displaySize(item, "h", mmToPx(item.h), 8);
        const rad = (item.angle || 0) * Math.PI / 180;
        // Leave the centre of small door symbols clear of touch hit targets.
        const margin = item.type === "swing_door" ? 12 : 0;
        const lockX = left + w / 2 + (w / 2 + margin) * Math.cos(rad) + (h / 2 + margin) * Math.sin(rad);
        const lockY = top + h / 2 + (w / 2 + margin) * Math.sin(rad) - (h / 2 + margin) * Math.cos(rad);
        const isSel = selectedIds.has(item.id);
        const dimLabel = `${item.w.toLocaleString()}×${item.h.toLocaleString()}`;
        const tapedZone = isTapedZone(item);
        const lbl = item.type === "swing_door" || tapedZone ? null : computeItemLabelLayout(item, BASE_CELL_PX);
        const labelClasses = lbl
          ? `${lbl.compact ? " is-label-compact" : ""}${lbl.wrap ? " is-label-wrap" : ""}`
          : "";
        const labelVars = tapedZone ? `--fp-zone-label-scale:${getZoneLabelSize(item) / 100};` : lbl
          ? `--fp-avail-h:${Math.round(lbl.availH)}px;--lbl-name-size:${lbl.nameSize}px;--lbl-dim-size:${lbl.dimSize}px;`
          : "";
        const flipBadge = item.type !== "swing_door" && (item.flipX || item.flipY)
          ? `<span class="fp-flip-badge" aria-hidden="true" title="${item.flipX && item.flipY ? "좌우·상하 반전" : item.flipX ? "좌우 반전" : "상하 반전"}">${item.flipX ? "↔" : ""}${item.flipY ? "↕" : ""}</span>`
          : "";
        const zoneAlign = tapedZone ? getZoneLabelAlign(item) : "";
        const tapeMm = getTapeWidth(item);
        const zonePosition = tapedZone ? explicitZoneLabelPosition(item)
          ?? (tapeMm && zoneAlign === "center" ? "bottom" : undefined) : undefined;
        const hazard = item.type === "hazard_zone";
        const bgToggle = hasBgToggle(item);
        const showBg = bgToggle ? getZoneShowBg(item) : true;
        return `
          <div
            class="fp-item${isSel ? " is-sel" : ""}${item.locked ? " is-locked" : ""}${item.flipX ? " is-flip-x" : ""}${item.flipY ? " is-flip-y" : ""}${labelClasses}"
            role="button"
            tabindex="0"
            data-fp-id="${escapeHtml(item.id)}"
            data-type="${escapeHtml(item.type || "")}"
            ${thicknessAxis(item) ? `data-thickness="${thicknessAxis(item)}"` : ""}
            data-shape="${item.type === "swing_door" ? "door" : escapeHtml(item.shape || "machine")}"
            ${tapedZone ? `data-taped-zone="true" data-label-align="${zoneAlign}"` : ""}
            ${zonePosition ? `data-label-position="${zonePosition}"` : ""}
            ${tapeMm ? 'data-custom-tape' : ""}
            ${bgToggle ? `data-show-bg="${showBg ? "true" : "false"}"` : ""}
            ${item.flipX ? 'data-flip-x="true"' : ""}
            ${item.flipY ? 'data-flip-y="true"' : ""}
            ${lbl ? `data-label-mode="${lbl.mode}"` : ""}
            ${item.showName === undefined ? "" : `data-show-name="${item.showName}"`}
            ${item.showName === false ? "" : `title="${escapeHtml(item.name)} (${dimLabel}mm)"`}
            aria-pressed="${isSel}"
            aria-label="${escapeHtml(item.name)}, ${dimLabel}mm, X ${item.x}mm Y ${item.y}mm, ${item.angle || 0}°${item.flipX ? ", 좌우 반전" : ""}${item.flipY ? ", 상하 반전" : ""}${item.locked ? ", 잠김" : ""}"
            style="${manual ? "z-index:3;" : ""}left:${left}px;top:${top}px;width:${w}px;height:${h}px;--c:${escapeHtml(item.color)};--angle:${item.angle || 0}deg;--fx:${item.flipX ? -1 : 1};--fy:${item.flipY ? -1 : 1};${labelVars}${tapeMm ? `--fp-tape-width:${mmToPx(tapeMm)}px;` : ""}"
          >
            ${item.type === "swing_door" ? `
              <svg class="fp-door" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <path d="M0 100H100" stroke="white" stroke-width="${thresholdWidth(item)}" vector-effect="non-scaling-stroke"/>
                <path d="M0 100A100 100 0 0 1 100 0" fill="none" stroke="currentColor" stroke-width="1.5" vector-effect="non-scaling-stroke"/>
                <path d="M100 0V100" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/>
              </svg>
              ${item.showName === true ? `<span class="fp-item-label"><span class="fp-item-name">${escapeHtml(item.name)}</span></span>` : ""}` : `
              ${isModularBench(item) ? benchPlan(item) : ""}
              ${isAirConditioner(item) ? acPlan(item) : ""}
              ${item.type === "screw_compressor" ? compressorPlan(item) : ""}
              ${item.type === "cabinet_dryer" ? cabinetDryerPlan(item) : ""}
              ${tapeMm ? `<svg class="fp-tape" aria-hidden="true">
                ${hazard ? `<defs><pattern id="fp-tape-${index}" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <rect width="12" height="12" fill="#18181b"/><rect width="6" height="12" fill="#facc15"/>
                </pattern></defs>` : ""}
                <rect width="100%" height="100%" fill="none" stroke="${hazard ? `url(#fp-tape-${index})` : "var(--c)"}" />
              </svg>` : ""}
              ${item.showName === false ? "" : `<span class="fp-item-label"${!tapedZone && lbl.widthPx ? ` style="width:${lbl.widthPx}px"` : ""}>
                <span class="fp-item-name">${escapeHtml(item.name)}</span>
                <span class="fp-item-dim"${!tapedZone && lbl.showDim ? "" : " hidden"}>${dimLabel}</span>
              </span>`}
              ${flipBadge}`}
            ${item.locked ? "" : `
              <span class="fp-rotate-handle" data-fp-rotate title="드래그로 회전 · Shift로 15°씩 회전" style="--offset:${Math.max(0, 25 - w)}px">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M20 10a8 8 0 1 0-2 8M20 4v6h-6"/>
                </svg>
              </span>
              <span class="fp-resize-edge is-n" data-fp-resize="n" title="위쪽 테두리 크기 조절"></span>
              <span class="fp-resize-edge is-s" data-fp-resize="s" title="아래쪽 테두리 크기 조절"></span>
              <span class="fp-resize-edge is-e" data-fp-resize="e" title="오른쪽 테두리 크기 조절"></span>
              <span class="fp-resize-edge is-w" data-fp-resize="w" title="왼쪽 테두리 크기 조절"></span>
              <span class="fp-resize-corner is-nw" data-fp-resize="nw" title="왼쪽 위 모서리 크기 조절"></span>
              <span class="fp-resize-corner is-ne" data-fp-resize="ne" title="오른쪽 위 모서리 크기 조절"></span>
              <span class="fp-resize-corner is-sw" data-fp-resize="sw" title="왼쪽 아래 모서리 크기 조절"></span>
              <span class="fp-resize-corner is-se" data-fp-resize="se" title="오른쪽 아래 모서리 크기 조절"></span>`}
          </div>
          ${item.locked ? "" : lockButton(item, `left:${lockX}px;top:${lockY}px`)}
        `;
      }).join("");

      vp.innerHTML = `
        <div class="fp-board-wrap" style="transform:${viewTransform()};">
          <div class="fp-ruler-x">${metrics.widthMm.toLocaleString()} mm (${metrics.cols}칸)</div>
          <div class="fp-ruler-y">${metrics.heightMm.toLocaleString()} mm (${metrics.rows}칸)</div>
          <div class="fp-canvas" data-fp-canvas style="width:${widthPx}px;height:${heightPx}px;--cell:${BASE_CELL_PX}px;">
            <span class="fp-vline" aria-hidden="true"></span>
            <span class="fp-hline" aria-hidden="true"></span>
            ${itemsHtml}
            <svg class="fp-cart-draw-overlay" data-fp-cart-overlay viewBox="0 0 ${widthPx} ${heightPx}" width="${widthPx}" height="${heightPx}" overflow="visible" aria-hidden="true"></svg>
          </div>
        </div>
      `;
      syncCartDrawHudSlot();
      if (cartDrawState) renderCartOverlay();
    }

    function syncCartDrawHudSlot() {
      const slot = rootEl.querySelector("[data-fp-cart-hud-slot]");
      if (!slot) return;
      if (cartDrawState && mode === "2d") {
        slot.hidden = false;
        slot.innerHTML = renderCartDrawHudHtml();
      } else {
        slot.hidden = true;
        slot.innerHTML = "";
      }
    }

    function renderCartDrawHudHtml() {
      const st = cartDrawState;
      if (!st) return "";
      const ptCount = st.points.length;
      const lenMm = computeCartLineLength(st.points);
      return `
        <div class="fp-cart-hud" data-fp-cart-hud role="region" aria-label="카트 라인 그리기 도구">
          <div class="fp-cart-hud-main">
            <span class="fp-cart-hud-badge">카트 라인 그리기</span>
            <span class="fp-cart-hud-meta" data-fp-cart-hud-meta>점 <strong>${ptCount}</strong>개${lenMm ? ` · <strong>${(lenMm / 1000).toFixed(2)}m</strong>` : ""}</span>
            <div class="fp-cart-hud-styles" role="group" aria-label="라인 스타일">
              ${Object.entries(CART_LINE_STYLES).map(([k, lbl]) => `
                <button type="button" class="fp-cart-hud-chip" data-fp-draw-style="${k}" aria-pressed="${st.lineStyle === k}">${lbl.replace(" 테이프", "")}</button>
              `).join("")}
            </div>
            <div class="fp-cart-hud-colors" role="group" aria-label="라인 색상">
              ${COLOR_PALETTE.map((hex) => `
                <button type="button" class="fp-cart-hud-swatch" style="--sw:${hex}" data-fp-draw-color="${hex}" aria-label="색상 ${hex}" aria-pressed="${st.color === hex}"></button>
              `).join("")}
            </div>
            <div class="fp-cart-hud-actions">
              <button type="button" class="fp-btn" data-fp-cart-cmd="undo" ${ptCount ? "" : "disabled"}>점 취소</button>
              <button type="button" class="fp-btn primary" data-fp-cart-cmd="finish" ${ptCount >= 2 ? "" : "disabled"}>완료</button>
              <button type="button" class="fp-btn" data-fp-cart-cmd="cancel">취소</button>
            </div>
          </div>
          <div class="fp-cart-hud-hint">클릭: 점 찍기 (꼭짓점·박스 1/4 스냅) · <kbd>Shift</kbd>: 일직선 고정 · 더블클릭 / <kbd>Enter</kbd>: 완료 · <kbd>Esc</kbd>: 취소</div>
        </div>
      `;
    }

    function updateCartDrawHud() {
      const hud = rootEl.querySelector("[data-fp-cart-hud]");
      if (!hud || !cartDrawState) return;
      const ptCount = cartDrawState.points.length;
      const lenMm = computeCartLineLength(cartDrawState.points);
      const meta = hud.querySelector("[data-fp-cart-hud-meta]");
      if (meta) {
        meta.innerHTML = `점 <strong>${ptCount}</strong>개${lenMm ? ` · <strong>${(lenMm / 1000).toFixed(2)}m</strong>` : ""}`;
      }
      const undoBtn = hud.querySelector('[data-fp-cart-cmd="undo"]');
      if (undoBtn) undoBtn.disabled = ptCount === 0;
      const finishBtn = hud.querySelector('[data-fp-cart-cmd="finish"]');
      if (finishBtn) finishBtn.disabled = ptCount < 2;
      hud.querySelectorAll("[data-fp-draw-style]").forEach((b) => {
        b.setAttribute("aria-pressed", String(b.dataset.fpDrawStyle === cartDrawState.lineStyle));
      });
      hud.querySelectorAll("[data-fp-draw-color]").forEach((b) => {
        b.setAttribute("aria-pressed", String(b.dataset.fpDrawColor === cartDrawState.color));
      });
    }

    function renderCartOverlay(snapTarget = null, guideFrom = null) {
      const overlay = rootEl.querySelector("[data-fp-cart-overlay]");
      if (!overlay) return;
      const parts = [];
      const st = cartDrawState;
      const activeSnap = snapTarget || st?.preview || null;

      if (st) {
        const strokePx = Math.max(2, mmToPx(st.tapeWidthMm));
        const isHazard = st.lineStyle === "hazard";
        const isDashed = st.lineStyle === "dashed";
        const dashAttr = isDashed ? ` stroke-dasharray="${(strokePx * 2.2).toFixed(1)} ${(strokePx * 1.4).toFixed(1)}"` : "";
        if (isHazard) {
          parts.push('<defs><pattern id="fp-cart-draw-hazard" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="12" height="12" fill="#facc15"/><rect width="6" height="12" fill="#18181b"/></pattern></defs>');
        }
        const strokeAttr = isHazard ? "url(#fp-cart-draw-hazard)" : escapeHtml(st.color);
        if (st.points.length >= 2) {
          const ptsAttr = st.points.map((p) => `${mmToPx(p.x).toFixed(2)},${mmToPx(p.y).toFixed(2)}`).join(" ");
          parts.push(`<polyline points="${ptsAttr}" fill="none" stroke="rgba(15,23,42,0.28)" stroke-width="${(strokePx + 1.2).toFixed(2)}" stroke-linecap="square" stroke-linejoin="miter"${dashAttr} />`);
          parts.push(`<polyline points="${ptsAttr}" fill="none" stroke="${strokeAttr}" stroke-width="${strokePx.toFixed(2)}" stroke-linecap="square" stroke-linejoin="miter"${dashAttr} />`);
        }
        if (st.points.length >= 1 && activeSnap) {
          const last = st.points[st.points.length - 1];
          const x1 = mmToPx(last.x);
          const y1 = mmToPx(last.y);
          const x2 = mmToPx(activeSnap.x);
          const y2 = mmToPx(activeSnap.y);
          parts.push(`<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="${strokeAttr}" stroke-width="${strokePx.toFixed(2)}" stroke-opacity="0.58" stroke-linecap="square"${dashAttr} />`);
          parts.push(`<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="#1d4ed8" stroke-width="1" stroke-dasharray="4 3" />`);
        }
        for (let i = 0; i < st.points.length; i++) {
          const p = st.points[i];
          const px = mmToPx(p.x);
          const py = mmToPx(p.y);
          parts.push(`<circle cx="${px.toFixed(2)}" cy="${py.toFixed(2)}" r="${i === 0 ? 4.5 : 3.5}" fill="#ffffff" stroke="${i === 0 ? "#2563eb" : "#0f172a"}" stroke-width="2" />`);
        }
      }

      if (activeSnap) {
        const sx = mmToPx(activeSnap.x);
        const sy = mmToPx(activeSnap.y);
        const fromPt = guideFrom || (st?.points?.length ? st.points[st.points.length - 1] : null);
        if (activeSnap.axis && fromPt) {
          const fx = mmToPx(fromPt.x);
          const fy = mmToPx(fromPt.y);
          if (activeSnap.axis === "h") {
            parts.push(`<line x1="0" y1="${fy.toFixed(2)}" x2="${(layout.cols * BASE_CELL_PX).toFixed(2)}" y2="${fy.toFixed(2)}" stroke="#2563eb" stroke-width="1" stroke-dasharray="5 4" stroke-opacity="0.55" />`);
          } else {
            parts.push(`<line x1="${fx.toFixed(2)}" y1="0" x2="${fx.toFixed(2)}" y2="${(layout.rows * BASE_CELL_PX).toFixed(2)}" stroke="#2563eb" stroke-width="1" stroke-dasharray="5 4" stroke-opacity="0.55" />`);
          }
        }
        if (activeSnap.guidePoint) {
          const gx = mmToPx(activeSnap.guidePoint.x);
          const gy = mmToPx(activeSnap.guidePoint.y);
          parts.push(`<line x1="${gx.toFixed(2)}" y1="${gy.toFixed(2)}" x2="${sx.toFixed(2)}" y2="${sy.toFixed(2)}" stroke="#059669" stroke-width="1" stroke-dasharray="3 3" stroke-opacity="0.7" />`);
          parts.push(`<circle cx="${gx.toFixed(2)}" cy="${gy.toFixed(2)}" r="3.2" fill="#059669" />`);
        }
        const ringColor = activeSnap.kind === "corner"
          ? "#2563eb"
          : activeSnap.kind === "box-quarter"
            ? "#059669"
            : "#475569";
        const ringR = activeSnap.kind === "corner" ? 6.5 : activeSnap.kind === "box-quarter" ? 5.5 : 4;
        parts.push(`<circle cx="${sx.toFixed(2)}" cy="${sy.toFixed(2)}" r="${ringR}" fill="none" stroke="${ringColor}" stroke-width="1.8" />`);
        parts.push(`<circle cx="${sx.toFixed(2)}" cy="${sy.toFixed(2)}" r="2.2" fill="${ringColor}" />`);

        const segLen = fromPt ? Math.round(Math.hypot(activeSnap.x - fromPt.x, activeSnap.y - fromPt.y)) : 0;
        const badgeText = `${activeSnap.label}${segLen > 0 ? ` · ${segLen.toLocaleString()}mm` : ""}`;
        const tagW = Math.max(52, badgeText.length * 6.4 + 14);
        const tagX = clamp(sx + 10, 4, Math.max(4, layout.cols * BASE_CELL_PX - tagW - 4));
        const tagY = clamp(sy - 24, 4, Math.max(4, layout.rows * BASE_CELL_PX - 20));
        parts.push(`<g transform="translate(${tagX.toFixed(1)} ${tagY.toFixed(1)})">
          <rect x="0" y="0" width="${tagW.toFixed(1)}" height="18" rx="5" fill="#0f172a" fill-opacity="0.88" />
          <text x="${(tagW / 2).toFixed(1)}" y="9.5" dominant-baseline="central" text-anchor="middle" font-size="9.5" font-weight="700" fill="#ffffff">${escapeHtml(badgeText)}</text>
        </g>`);
      }

      overlay.innerHTML = parts.join("");
    }

    function startCartLineDrawing() {
      if (isAwaitingInitialLoad || initialLoadError) return;
      if (cartDrawState) {
        cancelCartLineDrawing();
        return;
      }
      if (mode === "3d") {
        mode = "2d";
        scheduleFitZoom();
      }
      clearSelection();
      cartDrawState = {
        points: [],
        preview: null,
        lastClient: null,
        color: cartDrawPrefs.color,
        tapeWidthMm: cartDrawPrefs.tapeWidthMm,
        lineStyle: cartDrawPrefs.lineStyle
      };
      renderAll();
      rootEl.querySelector("[data-fp-viewport]")?.focus({ preventScroll: true });
      setStatus("카트 라인 그리기 · 클릭해 점을 찍으세요 (꼭짓점·박스 1/4 스냅 · Shift 직선 · 더블클릭/Enter 완료)");
    }

    function cancelCartLineDrawing(silent = false) {
      if (!cartDrawState) return;
      cartDrawState = null;
      renderAll();
      if (!silent) setStatus("카트 라인 그리기를 취소했습니다.");
    }

    function undoCartLinePoint() {
      if (!cartDrawState || !cartDrawState.points.length) return;
      cartDrawState.points.pop();
      renderCartOverlay();
      updateCartDrawHud();
      setStatus(`마지막 점을 취소했습니다 (현재 ${cartDrawState.points.length}개).`);
    }

    function finishCartLineDrawing() {
      if (!cartDrawState) return;
      if (cartDrawState.points.length < 2) {
        setStatus("카트 라인은 최소 2개 이상의 점을 찍어야 완료할 수 있습니다.");
        return;
      }
      const floorW = layout.cols * GRID_MM;
      const floorH = layout.rows * GRID_MM;
      const norm = normalizeCartLinePoints(cartDrawState.points, floorW, floorH);
      if (!norm) {
        cancelCartLineDrawing();
        return;
      }
      const existingCount = layout.items.filter((i) => isCartLine(i)).length;
      const item = {
        id: `fp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: "cart_line",
        name: existingCount ? `카트 라인 ${existingCount + 1}` : "카트 라인",
        ...norm,
        z: 100,
        angle: 0,
        color: cartDrawState.color,
        shape: "line",
        note: "",
        tapeWidthMm: cartDrawState.tapeWidthMm,
        lineStyle: cartDrawState.lineStyle,
        locked: false,
        flipX: false,
        flipY: false
      };
      pushHistory();
      layout.items.push(item);
      cartDrawState = null;
      setSelection([item.id]);
      markDirty();
      renderAll();
      const lenM = (computeCartLineLength(item.points) / 1000).toFixed(2);
      setStatus(`${item.name} 추가됨 (점 ${item.points.length}개 · 총 ${lenM}m)`);
    }

    function nameControls(picked) {
      const editable = picked.filter(it => !it.locked);
      const targets = editable.length ? editable : picked;
      const modes = [["auto", "기본", undefined], ["show", "보이기", true], ["hide", "숨기기", false]];
      return `<div class="fp-form-group fp-move-head fp-name-visibility">
        <label>이름 표시</label>
        <div class="fp-move-mode" role="group" aria-label="이름 표시">
          ${modes.map(([mode, text, value]) => `<button type="button" data-fp-name-mode="${mode}"
            aria-pressed="${targets.every(it => it.showName === value)}" ${editable.length ? "" : "disabled"}
            ${mode === "auto" ? 'title="애셋 종류와 크기에 따른 기본 표시로 복원"' : ""}>${text}</button>`).join("")}
        </div>
      </div>`;
    }

    function layerControls(picked) {
      if (mode !== "2d" || !picked.length) return "";
      const ordered = layerItems(layout);
      const single = picked.length === 1 ? picked[0] : null;
      const box = single && footprint(single);
      const overlaps = single ? ordered.filter(it => {
        const b = footprint(it);
        return box.x < b.x + b.w && box.x + box.w > b.x && box.y < b.y + b.h && box.y + box.h > b.y;
      }).reverse() : [];
      const buttons = Object.entries(LAYER_ACTIONS).map(([action, label]) => {
        const changed = moveLayers(ordered, selectedIds, action).some((it, i) => it !== ordered[i]);
        return `<button type="button" class="fp-btn" data-fp-layer="${action}" ${changed ? "" : "disabled"}>${label}</button>`;
      }).join("");
      return `<div class="fp-form-group fp-layers">
        <div class="fp-move-head">
          <label>겹침 순서</label>
          ${overlaps.length > 1 ? `<select data-fp-overlap aria-label="겹친 애셋 선택">
            <option value="">겹친 항목 ${overlaps.length}개</option>
            ${overlaps.map((it, i) => `<option value="${escapeHtml(it.id)}">${i + 1}. ${escapeHtml(it.name)}${it === single ? " (선택됨)" : ""}</option>`).join("")}
          </select>` : ""}
        </div>
        <div class="fp-layer-buttons" role="group" aria-label="겹침 순서">${buttons}</div>
      </div>`;
    }

    function changeLayer(action) {
      if (mode !== "2d" || !Object.hasOwn(LAYER_ACTIONS, action)) return;
      const ordered = layerItems(layout);
      const next = moveLayers(ordered, selectedIds, action);
      if (next.every((it, i) => it === ordered[i])) return;
      pushHistory();
      layout.layerOrder = next.map(it => it.id);
      markDirty();
      renderAll();
      const moved = selectedItems().filter(it => !it.locked);
      setStatus(`${moved.length === 1 ? moved[0].name : moved.length + "개 항목"} · ${LAYER_ACTIONS[action]} 이동`);
    }

    function renderInspector() {
      const panel = rootEl.querySelector("[data-fp-inspector]");
      if (!panel) return;
      if (isAwaitingInitialLoad) {
        panel.innerHTML = `
          <h2 class="fp-panel-title">도면 설정</h2>
          <div class="fp-summary-box">
            <div>서버에서 저장된 도면을 불러오고 있습니다...</div>
          </div>
        `;
        return;
      }
      if (initialLoadError) {
        panel.innerHTML = `
          <h2 class="fp-panel-title">도면 설정</h2>
          <div class="fp-summary-box">
            <div>도면을 불러오지 못했습니다.</div>
            <div>다시 불러오기를 눌러 재시도해 주세요.</div>
          </div>
        `;
        return;
      }
      const picked = selectedItems();
      if (picked.length > 1) {
        const unlockedCount = picked.filter((it) => !it.locked).length;
        const lockedCount = picked.length - unlockedCount;
        const totalArea = picked.reduce((sum, it) => sum + (it.w / 1000) * (it.h / 1000), 0).toFixed(2);
        panel.innerHTML = `
          <h2 class="fp-panel-title">다중 선택 <small>${picked.length}개 · ${totalArea}m²</small></h2>
          <div class="fp-summary-box">
            <div>선택된 항목: <strong>${picked.length}개</strong>${lockedCount ? ` (잠금 ${lockedCount}개)` : ""}</div>
            <div>이동 가능: <strong>${unlockedCount}개</strong> · 드래그/방향키로 함께 이동</div>
          </div>
          ${nameControls(picked)}
          ${layerControls(picked)}
          <form class="fp-form-group fp-move-group" data-fp-move-form>
            <div class="fp-move-head">
              <label for="fpMoveDx">위치 이동</label>
              <div class="fp-move-mode" role="group" aria-label="이동 방식">
                <button type="button" data-fp-move-mode="cell" aria-pressed="${moveUnit === "cell"}">칸 이동</button>
                <button type="button" data-fp-move-mode="mm" aria-pressed="${moveUnit === "mm"}">거리 이동</button>
              </div>
            </div>
            <div class="fp-move-row">
              <input id="fpMoveDx" class="fp-input" type="number" step="${moveUnit === "cell" ? "any" : "1"}" placeholder="${moveUnit === "cell" ? "X 칸" : "X mm"}" aria-label="${moveUnit === "cell" ? "X 칸 이동" : "X 거리 이동 (mm)"}" data-fp-move-dx />
              <input id="fpMoveDy" class="fp-input" type="number" step="${moveUnit === "cell" ? "any" : "1"}" placeholder="${moveUnit === "cell" ? "Y 칸" : "Y mm"}" aria-label="${moveUnit === "cell" ? "Y 칸 이동" : "Y 거리 이동 (mm)"}" data-fp-move-dy />
              <button type="submit" class="fp-btn primary" ${unlockedCount ? "" : "disabled"}>이동</button>
            </div>
            <span class="fp-move-hint">${moveUnit === "cell" ? `1칸 = ${GRID_MM}mm · 소수 가능 (예: 0.5, -1) · +우/하` : "mm 단위 이동 (예: 500, -200) · +우/하"}</span>
          </form>
          <div class="fp-form-group">
            <label>일괄 색상 변경</label>
            <div class="fp-swatches">
              ${COLOR_PALETTE.map((hex) => `
                <button type="button" style="--sw:${hex}" data-fp-color="${hex}" aria-label="일괄 색상 ${hex}"></button>
              `).join("")}
            </div>
          </div>
          <div class="fp-inspector-actions">
            <button type="button" class="fp-btn" data-fp-item-action="flip-x">좌우 반전 (H)</button>
            <button type="button" class="fp-btn" data-fp-item-action="flip-y">상하 반전 (V)</button>
            <button type="button" class="fp-btn" data-fp-item-action="lock-all">모두 잠금</button>
            <button type="button" class="fp-btn" data-fp-item-action="unlock-all">잠금 해제</button>
            <button type="button" class="fp-btn" data-fp-item-action="duplicate">일괄 복제</button>
            <button type="button" class="fp-btn danger" data-fp-item-action="delete">일괄 삭제</button>
          </div>
          <p class="fp-cat-label">선택 목록</p>
          <ul class="fp-item-list">
            ${picked.map((it) => `
              <li>
                <button type="button" data-fp-select-list="${escapeHtml(it.id)}">
                  <span>${it.locked ? lockIcon(true) : ""}${escapeHtml(it.name)}</span>
                  <small>${it.w}×${it.h}</small>
                </button>
              </li>
            `).join("")}
          </ul>
        `;
        return;
      }
      const item = picked[0] || null;
      if (!item) {
        const metrics = computeFloorMetrics(layout.cols, layout.rows);
        const savedStamp = formatSavedAt(lastSavedAt);
        const syncLabel = hasUnsavedChanges
          ? "변경 사항 있음 (미저장)"
          : savedStamp
            ? `${savedStamp}${lastSavedBy ? ` · ${lastSavedBy}` : ""}`
            : "서버 미저장";
        panel.innerHTML = `
          <h2 class="fp-panel-title">도면 설정</h2>
          <div class="fp-grid-2">
            <div class="fp-form-group">
              <label for="fpColsInput">가로 (칸 · ${GRID_MM}mm)</label>
              <input id="fpColsInput" class="fp-input" type="number" min="8" max="80" step="1" value="${layout.cols}" data-fp-floor="cols" />
            </div>
            <div class="fp-form-group">
              <label for="fpRowsInput">세로 (칸 · ${GRID_MM}mm)</label>
              <input id="fpRowsInput" class="fp-input" type="number" min="8" max="80" step="1" value="${layout.rows}" data-fp-floor="rows" />
            </div>
          </div>
          <div class="fp-summary-box">
            <div>현재 레이아웃: <strong>${escapeHtml(currentPlanName)}${currentPlanKey === BASE_PLAN_KEY ? " (건물)" : ""}</strong></div>
            <div>전체 크기: <strong>${metrics.widthMm.toLocaleString()} × ${metrics.heightMm.toLocaleString()} mm</strong></div>
            <div>바닥 면적: <strong>${metrics.areaSqm} m²</strong> (${metrics.pyeong}평)</div>
            <div>배치된 항목: <strong>${layout.items.length}개</strong></div>
            <div>서버 저장: <strong>${escapeHtml(syncLabel)}</strong></div>
          </div>
          <p class="fp-cat-label">배치 목록${layout.layerOrder?.length ? " · 맨 앞부터" : ""}</p>
          <ul class="fp-item-list">
            ${(layout.layerOrder?.length ? layerItems(layout).reverse() : layout.items).map((it) => `
              <li>
                <button type="button" data-fp-select-list="${escapeHtml(it.id)}">
                  <span>${it.locked ? lockIcon(true) : ""}${escapeHtml(it.name)}</span>
                  <small>${isCartLine(it) ? `점 ${it.points?.length || 0}개 · ${(computeCartLineLength(it.points) / 1000).toFixed(1)}m` : `${it.w}×${it.h}`}</small>
                </button>
              </li>
            `).join("") || '<li style="font-size:12px;color:#8391a5;padding:8px 4px;">배치된 항목이 없습니다.</li>'}
          </ul>
        `;
        return;
      }

      const cartLine = isCartLine(item);
      const cartLenMm = cartLine ? computeCartLineLength(item.points) : 0;
      const cellsW = (item.w / GRID_MM).toFixed(1).replace(/\.0$/, "");
      const cellsH = (item.h / GRID_MM).toFixed(1).replace(/\.0$/, "");
      const areaSqm = ((item.w / 1000) * (item.h / 1000)).toFixed(2);
      panel.innerHTML = `
        <h2 class="fp-panel-title">선택 항목 속성 <small>${cartLine ? `점 ${item.points?.length || 0}개 · ${(cartLenMm / 1000).toFixed(2)}m` : `${cellsW}×${cellsH}칸 · ${areaSqm}m²`}</small>${lockButton(item)}</h2>
        <div class="fp-form-group">
          <label for="fpItemName">이름 / 호기</label>
          <input id="fpItemName" class="fp-input" type="text" value="${escapeHtml(item.name)}" data-fp-prop="name" />
        </div>
        ${nameControls(picked)}
        ${layerControls(picked)}
        ${cartLine ? `
        <div class="fp-summary-box">
          <div>총 라인 길이: <strong>${cartLenMm.toLocaleString()} mm</strong> (${(cartLenMm / 1000).toFixed(2)} m)</div>
          <div>꼭짓점: <strong>${item.points?.length || 0}개</strong> · 드래그로 이동 / <kbd>Shift</kbd> 직선 / 더블클릭 삭제</div>
        </div>
        <div class="fp-form-group">
          <label>테이프 형태</label>
          <div class="fp-move-mode fp-cart-style-group" role="group" aria-label="카트 라인 테이프 형태">
            ${Object.entries(CART_LINE_STYLES).map(([styleKey, label]) => `
              <button type="button" data-fp-line-style="${styleKey}" aria-pressed="${getCartLineStyle(item) === styleKey}">${label.replace(" 테이프", "")}</button>
            `).join("")}
          </div>
          <label for="fpTapeWidth">테이프 두께 (mm)</label>
          <div class="fp-zone-size">
            <input id="fpTapeWidth" class="fp-input" type="number" min="10" max="300" step="5" value="${getCartLineTapeWidth(item)}" data-fp-prop="tapeWidthMm" />
            <button type="button" class="fp-btn" data-fp-tape-reset>50mm</button>
          </div>
        </div>
        <div class="fp-grid-2">
          <div class="fp-form-group">
            <label for="fpItemX">X 위치 (mm)</label>
            <input id="fpItemX" class="fp-input" type="number" min="0" step="1" value="${item.x}" data-fp-prop="x" />
          </div>
          <div class="fp-form-group">
            <label for="fpItemY">Y 위치 (mm)</label>
            <input id="fpItemY" class="fp-input" type="number" min="0" step="1" value="${item.y}" data-fp-prop="y" />
          </div>
        </div>
        ` : `
        ${isModularBench(item) ? `<small class="fp-move-hint" data-fp-bench-count>${benchHint(item)}</small>` : ""}
        <div class="fp-grid-3">
          <div class="fp-form-group">
            <label for="fpItemW">가로 (mm)</label>
            <input id="fpItemW" class="fp-input" type="number" min="${minimumSize(item, 'w')}" max="${80 * GRID_MM}" step="1" value="${item.w}" data-fp-prop="w" />
            <div class="fp-step-row">
              <button type="button" data-fp-step="w:-${GRID_MM}">-1칸</button>
              <button type="button" data-fp-step="w:${GRID_MM}">+1칸</button>
            </div>
          </div>
          <div class="fp-form-group">
            <label for="fpItemH">세로 (mm)</label>
            <input id="fpItemH" class="fp-input" type="number" min="${minimumSize(item, 'h')}" max="${80 * GRID_MM}" step="1" value="${item.h}" data-fp-prop="h" />
            <div class="fp-step-row">
              <button type="button" data-fp-step="h:-${GRID_MM}">-1칸</button>
              <button type="button" data-fp-step="h:${GRID_MM}">+1칸</button>
            </div>
          </div>
          <div class="fp-form-group">
            <label for="fpItemZ">높이 (mm)</label>
            <input id="fpItemZ" class="fp-input" type="number" min="100" max="6000" step="100" value="${item.z}" data-fp-prop="z" />
          </div>
        </div>
        <div class="fp-grid-3">
          <div class="fp-form-group">
            <label for="fpItemX">X 위치 (mm)</label>
            <input id="fpItemX" class="fp-input" type="number" min="0" step="1" value="${item.x}" data-fp-prop="x" />
          </div>
          <div class="fp-form-group">
            <label for="fpItemY">Y 위치 (mm)</label>
            <input id="fpItemY" class="fp-input" type="number" min="0" step="1" value="${item.y}" data-fp-prop="y" />
          </div>
          <div class="fp-form-group">
            <label for="fpItemAngle">회전 (°)</label>
            <input id="fpItemAngle" class="fp-input" type="number" step="1" value="${item.angle || 0}" data-fp-prop="angle" />
          </div>
        </div>`}
        <form class="fp-form-group fp-move-group" data-fp-move-form>
          <div class="fp-move-head">
            <label for="fpMoveDx">위치 이동</label>
            <div class="fp-move-mode" role="group" aria-label="이동 방식">
              <button type="button" data-fp-move-mode="cell" aria-pressed="${moveUnit === "cell"}">칸 이동</button>
              <button type="button" data-fp-move-mode="mm" aria-pressed="${moveUnit === "mm"}">거리 이동</button>
            </div>
          </div>
          <div class="fp-move-row">
            <input id="fpMoveDx" class="fp-input" type="number" step="${moveUnit === "cell" ? "any" : "1"}" placeholder="${moveUnit === "cell" ? "X 칸" : "X mm"}" aria-label="${moveUnit === "cell" ? "X 칸 이동" : "X 거리 이동 (mm)"}" data-fp-move-dx />
            <input id="fpMoveDy" class="fp-input" type="number" step="${moveUnit === "cell" ? "any" : "1"}" placeholder="${moveUnit === "cell" ? "Y 칸" : "Y mm"}" aria-label="${moveUnit === "cell" ? "Y 칸 이동" : "Y 거리 이동 (mm)"}" data-fp-move-dy />
            <button type="submit" class="fp-btn primary">이동</button>
          </div>
          <span class="fp-move-hint">${moveUnit === "cell" ? `1칸 = ${GRID_MM}mm · 소수 가능 (예: 0.5, -1) · +우/하` : "mm 단위 이동 (예: 500, -200) · +우/하"}</span>
        </form>
        ${isTapedZone(item) ? `
        <div class="fp-form-group">
          <label>네임택 위치</label>
          <div class="fp-move-mode fp-zone-position" role="group" aria-label="네임택 위치">
            ${Object.entries(ZONE_LABEL_POSITIONS).map(([position, label]) => `
              <button type="button" data-fp-zone-position="${position}" aria-pressed="${getZoneLabelPosition(item) === position || (position === "bottom" && getZoneLabelPosition(item).startsWith("bottom-"))}">${label}</button>`).join("")}
          </div>
          <label for="fpZoneLabelSize">네임택 크기 (%)</label>
          <div class="fp-zone-size">
            <input id="fpZoneLabelSize" class="fp-input" type="number" min="${ZONE_LABEL_MIN_SIZE}" max="${ZONE_LABEL_MAX_SIZE}" step="5" value="${getZoneLabelSize(item)}" data-fp-prop="labelSize" />
            <button type="button" class="fp-btn" data-fp-zone-size-reset>100%</button>
          </div>
          <label for="fpTapeWidth">테이프 두께 (mm)</label>
          <div class="fp-zone-size">
            <input id="fpTapeWidth" class="fp-input" type="number" min="1" max="${maxTapeWidth(item)}" step="1" placeholder="자동" value="${getTapeWidth(item) ?? ""}" data-fp-prop="tapeWidthMm" />
            <button type="button" class="fp-btn" data-fp-tape-reset>자동</button>
          </div>
        </div>` : ""}
        ${hasBgToggle(item) ? `
        <div class="fp-form-group">
          <div class="fp-move-head">
            <label>배경색</label>
            <div class="fp-move-mode" role="group" aria-label="배경색 표시">
              <button type="button" data-fp-zone-bg="hide" aria-pressed="${!getZoneShowBg(item)}">숨기기</button>
              <button type="button" data-fp-zone-bg="show" aria-pressed="${getZoneShowBg(item)}">보이기</button>
            </div>
          </div>
        </div>` : ""}
        <div class="fp-form-group">
          <label>색상</label>
          <div class="fp-swatches">
            ${COLOR_PALETTE.map((hex) => `
              <button type="button" style="--sw:${hex}" data-fp-color="${hex}" aria-label="색상 ${hex}" aria-pressed="${item.color === hex}"></button>
            `).join("")}
          </div>
        </div>
        <div class="fp-form-group">
          <label for="fpItemNote">메모</label>
          <input id="fpItemNote" class="fp-input" type="text" placeholder="예: 3상 전원, 배기 덕트" value="${escapeHtml(hasBgToggle(item) ? cleanZoneNote(item.note) : (item.note || ""))}" data-fp-prop="note" />
        </div>
        <div class="fp-inspector-actions">
          <button type="button" class="fp-btn" data-fp-item-action="flip-x" aria-pressed="${!!item.flipX}">좌우 반전 (H)</button>
          <button type="button" class="fp-btn" data-fp-item-action="flip-y" aria-pressed="${!!item.flipY}">상하 반전 (V)</button>
          <button type="button" class="fp-btn" data-fp-item-action="rotate">90° 회전 (R)</button>
          <button type="button" class="fp-btn" data-fp-item-action="duplicate">복제</button>
          <button type="button" class="fp-btn" data-fp-item-action="center">중앙 정렬</button>
          <button type="button" class="fp-btn danger" data-fp-item-action="delete">삭제</button>
        </div>
      `;
      if (item.locked) {
        panel.querySelectorAll("input, button:not([data-fp-lock])").forEach((control) => { control.disabled = true; });
      }
    }

    function renderAll() {
      updateToolbarState();
      renderViewport();
      renderInspector();
    }

    function addAsset(type) {
      if (isAwaitingInitialLoad || initialLoadError) return;
      if (type === "cart_line") {
        startCartLineDrawing();
        return;
      }
      if (cartDrawState) cancelCartLineDrawing(true);
      const def = ASSET_CATALOG.find((a) => a.type === type);
      if (!def) return;
      pushHistory();
      const existingCount = layout.items.filter((i) => i.type === type).length;
      const floorW = layout.cols * GRID_MM;
      const floorH = layout.rows * GRID_MM;
      const cx = snapValue(Math.max(0, (floorW - def.w) / 2 + (existingCount % 4) * GRID_MM), GRID_MM);
      const cy = snapValue(Math.max(0, (floorH - def.h) / 2 + (existingCount % 4) * GRID_MM), GRID_MM);
      const item = {
        id: `fp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: def.type,
        name: existingCount ? `${def.name} ${existingCount + 1}` : def.name,
        x: clamp(cx, 0, Math.max(0, floorW - def.w)),
        y: clamp(cy, 0, Math.max(0, floorH - def.h)),
        w: Math.min(def.w, floorW),
        h: Math.min(def.h, floorH),
        angle: 0,
        flipX: false,
        flipY: false,
        z: def.z,
        color: def.color,
        shape: def.shape,
        note: ""
      };
      const host = selectedItem();
      if (type === "swing_door" && host) {
        const line = wallLines(host)[0];
        if (line) {
          const occupied = doorOpenings(host, layout.items.filter((it) => it.type === "swing_door"));
          const limit = (line.length - item.w) / 2;
          for (let along = Math.max(0, limit - GRID_MM); along >= -limit; along -= GRID_MM) {
            const center = line.length / 2 + along;
            if (occupied.some((gap) => gap.side === line.side &&
                center + item.w / 2 > gap.from * line.length && center - item.w / 2 < gap.to * line.length)) continue;
            const door = snapDoor(item, [host], line.x + line.tx * along, line.y + line.ty * along, floorW, floorH);
            if (door) Object.assign(item, door);
            break;
          }
        }
      }
      layout.items.push(item);
      setSelection([item.id]);
      markDirty();
      renderAll();
      setStatus(type === "swing_door" ? "문을 벽 가까이 끌면 벽선에 맞춰집니다. Alt를 누르면 자유롭게 이동합니다." :
        `${item.name} (${item.w.toLocaleString()}×${item.h.toLocaleString()}mm) 추가됨`);
    }

    function rotateSelected(angle) {
      const item = selectedItem();
      if (!item || item.locked) return;
      const next = rotated(item, angle ?? (item.angle || 0) + 90, layout.cols * GRID_MM, layout.rows * GRID_MM);
      if (next && next.angle !== (item.angle || 0)) {
        pushHistory();
        Object.assign(item, next);
        markDirty();
      }
      renderAll();
      setStatus(next ? `${item.name} · ${next.angle}°` : "해당 각도에서는 애셋이 도면보다 큽니다.");
    }

    function flipSelected(axis = "x") {
      const targets = selectedItems().filter((it) => !it.locked);
      if (!targets.length) {
        if (selectedIds.size) setStatus("선택한 항목이 잠겨 있습니다. 잠금을 해제한 뒤 반전하세요.");
        return;
      }
      const changes = targets.map((item) => ({
        item,
        next: flipped(item, axis, layout.items, layout.cols * GRID_MM, layout.rows * GRID_MM)
      }));
      if (changes.some(({ next }) => !next)) {
        setStatus("문이 도면 밖으로 열립니다. 도면 안에서 반전할 수 있는 위치로 옮겨주세요.");
        return;
      }
      pushHistory();
      changes.forEach(({ item, next }) => Object.assign(item, next));
      markDirty();
      renderAll();
      const label = axis === "y" ? "상하 반전" : "좌우 반전";
      setStatus(targets.length === 1 ? `${targets[0].name} · ${label}` : `선택 항목 ${targets.length}개 ${label}`);
    }

    function setTapeWidth(item, value) {
      if (!item || item.locked || (!isTapedZone(item) && !isCartLine(item))) return;
      if (isCartLine(item)) {
        const width = value === "" ? DEFAULT_CART_LINE_TAPE_MM : clamp(Math.round(Number(value) || DEFAULT_CART_LINE_TAPE_MM), 10, 300);
        if (width !== getCartLineTapeWidth(item)) {
          pushHistory();
          item.tapeWidthMm = width;
          cartDrawPrefs.tapeWidthMm = width;
          markDirty();
        }
        renderAll();
        setStatus(`${item.name} 테이프 두께 · ${width} mm`);
        return;
      }
      const width = value === "" ? undefined : clamp(Math.round(Number(value) || 0), 1, maxTapeWidth(item));
      if (width !== getTapeWidth(item)) {
        pushHistory();
        if (width === undefined) delete item.tapeWidthMm;
        else item.tapeWidthMm = width;
        markDirty();
      }
      renderAll();
      setStatus(`${item.name} 테이프 두께 · ${width ? width + " mm" : "자동"}`);
    }

    function changeSize(item, key, value) {
      const next = { ...item, [key]: Math.max(minimumSize(item, key), value) };
      if (place(next, layout.cols * GRID_MM, layout.rows * GRID_MM)) {
        pushHistory();
        Object.assign(item, next);
        if (item.tapeWidthMm) item.tapeWidthMm = getTapeWidth(item);
        markDirty();
      } else {
        setStatus("애셋이 도면보다 큽니다. 치수나 회전 각도를 조정하세요.");
      }
      renderAll();
    }

    function duplicateSelected() {
      const targets = selectedItems().filter((it) => !it.locked);
      if (!targets.length) return;
      pushHistory();
      const floorW = layout.cols * GRID_MM;
      const floorH = layout.rows * GRID_MM;
      const newIds = [];
      targets.forEach((item, idx) => {
        const copy = {
          ...item,
          ...(Array.isArray(item.points) ? { points: item.points.map((pt) => ({ x: pt.x, y: pt.y })) } : {}),
          id: `fp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          name: `${item.name} 복사`,
          x: item.x + GRID_MM,
          y: item.y + GRID_MM
        };
        place(copy, floorW, floorH);
        layout.items.push(copy);
        newIds.push(copy.id);
      });
      setSelection(newIds);
      markDirty();
      renderAll();
      setStatus(newIds.length === 1 ? `${targets[0].name} 복사 복제됨` : `선택 항목 ${newIds.length}개 복제됨`);
    }

    function deleteSelected() {
      const targets = selectedItems().filter((it) => !it.locked);
      if (!targets.length) {
        if (selectedIds.size) setStatus("선택한 항목이 잠겨 있습니다. 잠금을 해제한 뒤 삭제하세요.");
        return;
      }
      pushHistory();
      const removeIds = new Set(targets.map((it) => it.id));
      layout.items = layout.items.filter((it) => !removeIds.has(it.id));
      const remaining = [...selectedIds].filter((id) => !removeIds.has(id));
      setSelection(remaining);
      markDirty();
      renderAll();
      setStatus(targets.length === 1 ? `${targets[0].name} 삭제됨` : `선택 항목 ${targets.length}개 삭제됨`);
    }

    function centerSelected() {
      const item = selectedItem();
      if (!item || item.locked) return;
      pushHistory();
      const floorW = layout.cols * GRID_MM;
      const floorH = layout.rows * GRID_MM;
      const box = footprint(item);
      item.x = snapValue((floorW - box.w) / 2, gridSnap ? GRID_MM : FINE_STEP_MM);
      item.y = snapValue((floorH - box.h) / 2, gridSnap ? GRID_MM : FINE_STEP_MM);
      place(item, floorW, floorH);
      markDirty();
      renderAll();
      setStatus(`${item.name} 중앙 정렬 (${item.x}mm, ${item.y}mm)`);
    }

    function exportJson() {
      const blob = new Blob([JSON.stringify(layout, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = global.document.createElement("a");
      a.href = url;
      a.download = "seungjin-floor-plan.json";
      a.click();
      global.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus("도면 JSON을 내보냈습니다.");
    }

    // Drag & Resize pointer interaction (#125 snap alignment)
    let dragState = null;

    function bindEvents() {
      const viewport = rootEl.querySelector("[data-fp-viewport]");
      let cameraDrag = null;
      let marqueeState = null;
      let skipViewClick = false;

      function clientToFloorMm(clientX, clientY, canvasEl) {
        const rect = canvasEl.getBoundingClientRect();
        const cssScale = rect.width / (canvasEl.offsetWidth || (layout.cols * BASE_CELL_PX)) || 1;
        const innerLeft = rect.left + (canvasEl.clientLeft || 0) * cssScale;
        const innerTop = rect.top + (canvasEl.clientTop || 0) * cssScale;
        const innerW = (canvasEl.clientWidth || (layout.cols * BASE_CELL_PX)) * cssScale;
        const innerH = (canvasEl.clientHeight || (layout.rows * BASE_CELL_PX)) * cssScale;
        return {
          x: ((clientX - innerLeft) / (innerW || 1)) * (layout.cols * GRID_MM),
          y: ((clientY - innerTop) / (innerH || 1)) * (layout.rows * GRID_MM)
        };
      }

      function beginMarquee(event) {
        const canvasEl = rootEl.querySelector("[data-fp-canvas]");
        if (!canvasEl) return;
        const vpRect = viewport.getBoundingClientRect();
        const boxEl = global.document.createElement("div");
        boxEl.className = "fp-marquee";
        boxEl.hidden = true;
        viewport.appendChild(boxEl);
        const startMm = clientToFloorMm(event.clientX, event.clientY, canvasEl);
        marqueeState = {
          pointerId: event.pointerId,
          target: event.target,
          canvasEl,
          boxEl,
          vpRect,
          startClientX: event.clientX,
          startClientY: event.clientY,
          startMm,
          additive: false,
          baseSelection: new Set(selectedIds),
          moved: false
        };
        event.target.setPointerCapture?.(event.pointerId);
      }

      function moveMarquee(event) {
        const st = marqueeState;
        if (!st || event.pointerId !== st.pointerId) return;
        const dx = event.clientX - st.startClientX;
        const dy = event.clientY - st.startClientY;
        if (!st.moved) {
          if (Math.hypot(dx, dy) < 4) return;
          st.moved = true;
          st.boxEl.hidden = false;
          viewport.classList.add("is-selecting");
          viewport.focus({ preventScroll: true });
        }
        const vpRect = viewport.getBoundingClientRect();
        const left = Math.min(st.startClientX, event.clientX) - vpRect.left;
        const top = Math.min(st.startClientY, event.clientY) - vpRect.top;
        const width = Math.abs(event.clientX - st.startClientX);
        const height = Math.abs(event.clientY - st.startClientY);
        st.boxEl.style.left = `${left}px`;
        st.boxEl.style.top = `${top}px`;
        st.boxEl.style.width = `${width}px`;
        st.boxEl.style.height = `${height}px`;

        const curMm = clientToFloorMm(event.clientX, event.clientY, st.canvasEl);
        const hits = findItemsInSelectionBox(layout.items, {
          x1: st.startMm.x,
          y1: st.startMm.y,
          x2: curMm.x,
          y2: curMm.y
        });
        const nextIds = st.additive ? [...st.baseSelection, ...hits] : hits;
        setSelection(nextIds);
        syncSelectionHighlight();
        setStatus(selectedIds.size ? `${selectedIds.size}개 항목 선택 중...` : "드래그 영역을 조절해 애셋을 선택하세요.");
      }

      function endMarquee(event) {
        const st = marqueeState;
        if (!st || (event.pointerId != null && event.pointerId !== st.pointerId)) return;
        marqueeState = null;
        st.boxEl.remove();
        viewport.classList.remove("is-selecting");
        if (st.target.hasPointerCapture?.(st.pointerId)) {
          st.target.releasePointerCapture(st.pointerId);
        }
        if (event.type === "pointercancel" || event.key === "Escape") {
          setSelection([...st.baseSelection]);
          renderAll();
          return;
        }
        if (st.moved) {
          skipViewClick = true;
          renderAll();
          setStatus(selectedIds.size ? `${selectedIds.size}개 항목이 선택되었습니다.` : "선택된 항목이 없습니다.");
        } else if (!st.additive && selectedIds.size) {
          clearSelection();
          renderAll();
        }
      }

      function beginViewDrag(event) {
        const rect = viewport.getBoundingClientRect();
        cameraDrag = {
          pointerId: event.pointerId, target: event.target,
          startX: event.clientX, startY: event.clientY,
          scale: rect.width / viewport.offsetWidth || 1,
          start: { ...views[mode] }, orbit: mode === "3d" && event.altKey,
          moved: false
        };
        // Capture on the pressed element so a stationary click still selects a 3D asset.
        event.target.setPointerCapture(event.pointerId);
        if (event.button === 1) event.preventDefault();
      }

      function moveView(event) {
        const drag = cameraDrag;
        if (event.pointerId !== drag.pointerId) return;
        const dx = event.clientX - drag.startX;
        const dy = event.clientY - drag.startY;
        if (!drag.moved) {
          if (Math.hypot(dx, dy) < 4) return;
          drag.moved = true;
          viewport.focus({ preventScroll: true });
          viewport.classList.add("is-panning");
        }
        if (drag.orbit) {
          const next = apply3dOrbitDrag(drag.start, dx, dy);
          view3d.yaw = next.yaw;
          view3d.tilt = next.tilt;
        } else {
          views[mode].x = drag.start.x + dx / drag.scale;
          views[mode].y = drag.start.y + dy / drag.scale;
        }
        updateView(!drag.orbit);
      }

      function endViewDrag(event) {
        const drag = cameraDrag;
        if (!drag || (event.pointerId != null && event.pointerId !== drag.pointerId)) return;
        cameraDrag = null;
        skipViewClick = drag.moved;
        viewport.classList.remove("is-panning");
        if (event.type === "pointercancel" || event.key === "Escape") {
          Object.assign(views[mode], drag.start);
          updateView();
        }
        if (drag.target.hasPointerCapture(drag.pointerId)) drag.target.releasePointerCapture(drag.pointerId);
      }

      // Mouse wheel & trackpad scroll zooms the 2D/3D viewport around the pointer.
      viewport.addEventListener("wheel", (event) => {
        if (isAwaitingInitialLoad || initialLoadError) return;
        event.preventDefault();
        if (dragState || cameraDrag) return;
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1;
        const dx = event.deltaX * unit;
        const dy = event.deltaY * unit;
        const scene = viewport.firstElementChild;
        if (!scene) return;
        const view = views[mode];
        const frame = viewport.getBoundingClientRect();
        const cssScale = frame.width / viewport.offsetWidth || 1;
        if (dy) {
          const prevZoom = zoom;
          const nextZoom = computeWheelZoom(prevZoom, dy, { ctrlKey: event.ctrlKey, metaKey: event.metaKey });
          if (nextZoom !== prevZoom) {
            let offsetX;
            let offsetY;
            if (mode === "3d" && renderer3d) {
              offsetX = (event.clientX - (frame.left + frame.width / 2)) / cssScale - view.x;
              offsetY = (event.clientY - (frame.top + frame.height / 2)) / cssScale - view.y;
            } else {
              const rect = scene.getBoundingClientRect();
              const centerX = rect.left + rect.width / 2;
              const centerY = rect.top + rect.height / 2;
              offsetX = (event.clientX - centerX) / cssScale;
              offsetY = (event.clientY - centerY) / cssScale;
            }
            const nextPan = computeZoomPan(view, prevZoom, nextZoom, offsetX, offsetY);
            view.x = nextPan.x;
            view.y = nextPan.y;
            zoom = nextZoom;
            userAdjustedZoom = true;
            updateView();
            const zoomEl = rootEl.querySelector("[data-fp-zoom]");
            if (zoomEl) zoomEl.textContent = `${Math.round(zoom * 100)}%`;
          }
          return;
        }
        if (dx) {
          view.x -= dx / cssScale;
          updateView(true);
        }
      }, { passive: false });

      rootEl.addEventListener("submit", (event) => {
        const moveForm = event.target.closest("[data-fp-move-form]");
        if (moveForm) {
          event.preventDefault();
          const picked = selectedItems();
          if (!picked.length) return;
          const dxInput = moveForm.querySelector("[data-fp-move-dx]");
          const dyInput = moveForm.querySelector("[data-fp-move-dy]");
          const rawDx = Number(dxInput?.value) || 0;
          const rawDy = Number(dyInput?.value) || 0;
          const { dxMm, dyMm } = computeMoveDeltaMm(rawDx, rawDy, moveUnit);
          if (!dxMm && !dyMm) {
            setStatus(moveUnit === "cell" ? "이동할 X 또는 Y 칸 수를 입력해 주세요." : "이동할 X 또는 Y 거리(mm)를 입력해 주세요.");
            return;
          }
          const result = moveItemsByDelta(layout.items, selectedIds, dxMm, dyMm, layout.cols * GRID_MM, layout.rows * GRID_MM);
          if (!result.movedCount) {
            setStatus("도면 경계에 닿았거나 잠겨 있어 이동할 수 없습니다.");
            return;
          }
          pushHistory();
          layout.items = result.items;
          markDirty();
          renderAll();
          const fmtAxis = (axis, raw, mm) => {
            if (!mm) return "";
            const mmStr = `${mm > 0 ? `+${mm}` : mm}mm`;
            if (moveUnit === "cell") {
              const cellStr = `${raw > 0 ? `+${raw}` : raw}칸`;
              return `${axis} ${cellStr}(${mmStr})`;
            }
            return `${axis} ${mmStr}`;
          };
          const deltaText = [fmtAxis("X", rawDx, dxMm), fmtAxis("Y", rawDy, dyMm)].filter(Boolean).join(", ");
          setStatus(
            result.movedCount > 1
              ? `선택한 ${result.movedCount}개 항목을 ${deltaText} 이동했습니다.`
              : `${picked[0].name}을(를) ${deltaText} 이동했습니다.`
          );
          return;
        }
        const newForm = event.target.closest("[data-fp-save-new-form]");
        if (!newForm) return;
        event.preventDefault();
        const input = newForm.querySelector("[data-fp-new-name]");
        const slot = nextLayoutSlot(savedPlans);
        const name = String(input?.value || "").trim() || slot.name;
        closeDialog();
        void saveToServer({ planKey: slot.planKey, name, overwrite: true });
      });

      rootEl.addEventListener("click", (event) => {
        const dlg = rootEl.querySelector("[data-fp-dialog]");
        if (dlg?.open && event.target === dlg) {
          closeDialog();
          return;
        }
        if (event.target.closest("[data-fp-dialog-close]")) {
          closeDialog();
          return;
        }
        const saveSlotBtn = event.target.closest("[data-fp-save-slot]");
        if (saveSlotBtn) {
          const planKey = saveSlotBtn.dataset.fpSaveSlot;
          const name = saveSlotBtn.dataset.fpSaveName || defaultPlanName(planKey);
          const overwrite = saveSlotBtn.dataset.fpSaveOverwrite === "true";
          closeDialog();
          void saveToServer({ planKey, name, overwrite });
          return;
        }
        const loadSlotBtn = event.target.closest("[data-fp-load-slot]");
        if (loadSlotBtn) {
          const planKey = loadSlotBtn.dataset.fpLoadSlot;
          if (hasUnsavedChanges && global.confirm && !global.confirm("저장되지 않은 변경 사항이 있습니다. 선택한 레이아웃을 불러올까요?")) {
            return;
          }
          closeDialog();
          void loadFromServer({ planKey, force: true });
          return;
        }
        if (event.target.closest("[data-fp-load-base-new]")) {
          if (hasUnsavedChanges && global.confirm && !global.confirm("저장되지 않은 변경 사항이 있습니다. 기본 레이아웃으로 새 배치를 시작할까요?")) {
            return;
          }
          closeDialog();
          void loadFromServer({ asNewFromBase: true, force: true });
          return;
        }
        const setDefaultSlotBtn = event.target.closest("[data-fp-set-default-slot]");
        if (setDefaultSlotBtn) {
          const planKey = setDefaultSlotBtn.dataset.fpSetDefaultSlot;
          void setDefaultPlanOnServer(planKey).then((ok) => {
            if (ok && dlg?.open) void openLoadDialog();
          });
          return;
        }
        if (event.target.closest("[data-fp-restore-base-backup]")) {
          closeDialog();
          void restoreBaseBackupOnServer();
          return;
        }
        const deleteSlotBtn = event.target.closest("[data-fp-delete-slot]");
        if (deleteSlotBtn) {
          const planKey = deleteSlotBtn.dataset.fpDeleteSlot;
          void deletePlanOnServer(planKey).then((ok) => {
            if (ok && dlg?.open) void openLoadDialog();
          });
          return;
        }

        if (dragState || cameraDrag || marqueeState) return;
        if (skipViewClick && viewport.contains(event.target) && event.detail > 0) {
          skipViewClick = false;
          return;
        }
        const lock = event.target.closest("[data-fp-lock]");
        if (lock) {
          const item = layout.items.find((it) => it.id === lock.dataset.fpLock);
          if (!item) return;
          const scope = lock.closest("[data-fp-inspector]") ? ".fp-inspector" : ".fp-canvas";
          pushHistory();
          setSelection([item.id]);
          item.locked = !item.locked;
          markDirty();
          renderAll();
          if (event.detail === 0) {
            const focusScope = scope === ".fp-canvas" && item.locked ? ".fp-inspector" : scope;
            rootEl.querySelector(`${focusScope} [data-fp-lock="${CSS.escape(item.id)}"]`)?.focus({ preventScroll: true });
          }
          setStatus(`${item.name} · ${item.locked ? "잠금" : "잠금 해제"} · 저장을 누르면 반영됩니다.`);
          return;
        }

        const cartCmdBtn = event.target.closest("[data-fp-cart-cmd]");
        if (cartCmdBtn) {
          const cmd = cartCmdBtn.dataset.fpCartCmd;
          if (cmd === "undo") undoCartLinePoint();
          else if (cmd === "finish") finishCartLineDrawing();
          else if (cmd === "cancel") cancelCartLineDrawing();
          return;
        }

        const drawStyleBtn = event.target.closest("[data-fp-draw-style]");
        if (drawStyleBtn && cartDrawState) {
          const nextStyle = drawStyleBtn.dataset.fpDrawStyle;
          if (Object.hasOwn(CART_LINE_STYLES, nextStyle)) {
            cartDrawState.lineStyle = nextStyle;
            cartDrawPrefs.lineStyle = nextStyle;
            updateCartDrawHud();
            renderCartOverlay();
          }
          return;
        }

        const drawColorBtn = event.target.closest("[data-fp-draw-color]");
        if (drawColorBtn && cartDrawState) {
          cartDrawState.color = drawColorBtn.dataset.fpDrawColor;
          cartDrawPrefs.color = drawColorBtn.dataset.fpDrawColor;
          updateCartDrawHud();
          renderCartOverlay();
          return;
        }

        const lineStyleBtn = event.target.closest("[data-fp-line-style]");
        if (lineStyleBtn) {
          const item = selectedItem();
          if (!item || item.locked || !isCartLine(item)) return;
          const nextStyle = lineStyleBtn.dataset.fpLineStyle;
          if (!Object.hasOwn(CART_LINE_STYLES, nextStyle) || getCartLineStyle(item) === nextStyle) return;
          pushHistory();
          item.lineStyle = nextStyle;
          cartDrawPrefs.lineStyle = nextStyle;
          markDirty();
          renderAll();
          setStatus(`${item.name} 테이프 형태 · ${CART_LINE_STYLES[nextStyle]}`);
          return;
        }

        const midBtn = event.target.closest("[data-fp-mid]");
        if (midBtn) {
          const itemEl = midBtn.closest(".fp-item");
          const item = layout.items.find((it) => it.id === itemEl?.dataset.fpId);
          if (!item || item.locked || !isCartLine(item) || !Array.isArray(item.points)) return;
          const segIdx = Number(midBtn.dataset.fpMid);
          if (!Number.isInteger(segIdx) || segIdx < 0 || segIdx >= item.points.length - 1) return;
          if (item.points.length >= 100) {
            setStatus("카트 라인은 최대 100개의 점까지 추가할 수 있습니다.");
            return;
          }
          const worldPts = getCartLineWorldPoints(item);
          const a = worldPts[segIdx];
          const b = worldPts[segIdx + 1];
          const midPt = { x: Math.round((a.x + b.x) / 2), y: Math.round((a.y + b.y) / 2) };
          worldPts.splice(segIdx + 1, 0, midPt);
          const norm = normalizeCartLinePoints(worldPts, layout.cols * GRID_MM, layout.rows * GRID_MM);
          if (!norm) return;
          pushHistory();
          Object.assign(item, norm);
          markDirty();
          renderAll();
          setStatus(`${item.name} · 중간 점을 추가했습니다 (총 ${item.points.length}개).`);
          return;
        }

        const addBtn = event.target.closest("[data-fp-add]");
        if (addBtn) { addAsset(addBtn.dataset.fpAdd); return; }

        const nameButton = event.target.closest("[data-fp-name-mode]");
        if (nameButton) {
          const mode = nameButton.dataset.fpNameMode;
          const value = mode === "auto" ? undefined : mode === "show";
          const targets = selectedItems().filter(it => !it.locked && it.showName !== value);
          if (!targets.length) return;
          pushHistory();
          for (const it of targets) {
            if (value === undefined) delete it.showName;
            else it.showName = value;
          }
          markDirty();
          renderAll();
          setStatus(`${targets.length}개 항목 · 이름 표시 ${nameButton.textContent.trim()} · 저장을 누르면 반영됩니다.`);
          return;
        }

        const zonePositionBtn = event.target.closest("[data-fp-zone-position]");
        if (zonePositionBtn) {
          const item = selectedItem();
          if (!item || item.locked || !isTapedZone(item)) return;
          const position = zonePositionBtn.dataset.fpZonePosition;
          if (!Object.hasOwn(ZONE_LABEL_POSITIONS, position) || explicitZoneLabelPosition(item) === position) return;
          pushHistory();
          item.labelPosition = position;
          markDirty();
          renderAll();
          setStatus(`${item.name} 네임택 위치 · ${ZONE_LABEL_POSITIONS[position]}`);
          return;
        }

        if (event.target.closest("[data-fp-tape-reset]")) {
          setTapeWidth(selectedItem(), "");
          return;
        }

        if (event.target.closest("[data-fp-zone-size-reset]")) {
          const item = selectedItem();
          if (!item || item.locked || !isTapedZone(item) || getZoneLabelSize(item) === 100) return;
          pushHistory();
          item.labelSize = 100;
          markDirty();
          renderAll();
          setStatus(`${item.name} 네임택 크기 · 100%`);
          return;
        }

        const zoneBgBtn = event.target.closest("[data-fp-zone-bg]");
        if (zoneBgBtn) {
          const item = selectedItem();
          if (!item || item.locked || !hasBgToggle(item)) return;
          const nextShow = zoneBgBtn.dataset.fpZoneBg === "show";
          if (getZoneShowBg(item) === nextShow) return;
          pushHistory();
          item.showBg = nextShow;
          item.note = encodeZoneNote(item.note, isTapedZone(item) ? getZoneLabelAlign(item) : "center", nextShow, item);
          markDirty();
          renderAll();
          setStatus(`${item.name} 배경색을 ${nextShow ? "보이도록" : "숨기도록"} 변경했습니다.`);
          return;
        }

        const moveModeBtn = event.target.closest("[data-fp-move-mode]");
        if (moveModeBtn) {
          const nextMode = moveModeBtn.dataset.fpMoveMode === "mm" ? "mm" : "cell";
          if (moveUnit !== nextMode) {
            moveUnit = nextMode;
            renderInspector();
          }
          return;
        }

        const modeBtn = event.target.closest("[data-fp-mode]");
        if (modeBtn) {
          if (cartDrawState && modeBtn.dataset.fpMode === "3d") cancelCartLineDrawing(true);
          mode = modeBtn.dataset.fpMode;
          renderAll();
          scheduleFitZoom();
          setStatus(mode === "3d" ? "3D · 드래그로 이동 · Alt / Option + 드래그로 회전" : "2D 평면 편집 모드");
          return;
        }

        const toggleBtn = event.target.closest("[data-fp-toggle]");
        if (toggleBtn) {
          if (toggleBtn.dataset.fpToggle === "gridSnap") {
            gridSnap = !gridSnap;
            setStatus(gridSnap ? `격자 스냅 켜짐 (1칸 · ${GRID_MM}mm 단위)` : `격자 스냅 꺼짐 (1/4칸 · 약 ${Math.round(QUARTER_GRID_MM)}mm 단위)`);
          } else if (toggleBtn.dataset.fpToggle === "alignGuides") {
            alignGuides = !alignGuides;
            setStatus(alignGuides ? "정렬 가이드 켜짐 (테두리·센터 스냅)" : "정렬 가이드 꺼짐");
          }
          updateToolbarState();
          return;
        }

        const actBtn = event.target.closest("[data-fp-action]");
        if (actBtn) {
          const act = actBtn.dataset.fpAction;
          if (act === "draw-cart-line") {
            startCartLineDrawing();
            return;
          }
          if (act === "undo" && history.length) {
            layout = JSON.parse(history.pop());
            setSelection([...selectedIds]);
            markDirty();
            renderAll();
            setStatus("이전 상태로 되돌렸습니다.");
          } else if (act === "zoom-in") {
            userAdjustedZoom = true;
            zoom = clamp(Number((zoom + 0.1).toFixed(2)), MIN_ZOOM, MAX_ZOOM);
            updateView();
            updateToolbarState();
          } else if (act === "zoom-out") {
            userAdjustedZoom = true;
            zoom = clamp(Number((zoom - 0.1).toFixed(2)), MIN_ZOOM, MAX_ZOOM);
            updateView();
            updateToolbarState();
          } else if (act === "reset-view") {
            views[mode].x = views[mode].y = 0;
            if (mode === "3d") Object.assign(view3d, { yaw: -40, tilt: 54 });
            if (!applyFitZoom({ resetPan: true, clearManual: true })) {
              zoom = 1;
              updateView();
              updateToolbarState();
            }
          } else if (act === "rot3d-l" || act === "rot3d-r") {
            view3d.yaw += act === "rot3d-l" ? -45 : 45;
            updateView();
          } else if (act === "reload") {
            if (cartDrawState) cancelCartLineDrawing(true);
            void loadFromServer({ planKey: currentPlanKey, force: true });
          } else if (act === "print") {
            printFloorPlan();
          } else if (act === "open-load") {
            if (cartDrawState) cancelCartLineDrawing(true);
            void openLoadDialog();
          } else if (act === "save-base") {
            void saveToServer({ planKey: BASE_PLAN_KEY, name: "기본 레이아웃", overwrite: true });
          } else if (act === "open-save") {
            openSaveDialog();
          } else if (act === "export") {
            closeDialog();
            exportJson();
          } else if (act === "import") {
            closeDialog();
            rootEl.querySelector("[data-fp-import-file]")?.click();
          } else if (act === "clear") {
            if (!layout.items.length) return;
            const locked = layout.items.filter((item) => item.locked);
            if (locked.length === layout.items.length) {
              setStatus("모든 애셋이 잠겨 있습니다. 잠금을 해제한 뒤 비워주세요.");
              return;
            }
            pushHistory();
            layout.items = locked;
            clearSelection();
            markDirty();
            renderAll();
            setStatus(locked.length ? `잠긴 애셋 ${locked.length}개를 남기고 비웠습니다. 저장을 누르면 반영됩니다.` : "도면을 비웠습니다. 저장 버튼을 눌러야 서버에 반영되며 실행 취소로 되돌릴 수 있습니다.");
          } else if (act === "save") {
            void saveToServer();
          }
          return;
        }

        const listSel = event.target.closest("[data-fp-select-list]");
        if (listSel) {
          if (event.shiftKey) toggleSelection(listSel.dataset.fpSelectList);
          else setSelection([listSel.dataset.fpSelectList]);
          renderAll();
          return;
        }

        const stepBtn = event.target.closest("[data-fp-step]");
        if (stepBtn) {
          const item = selectedItem();
          if (!item || item.locked) return;
          const [prop, deltaStr] = stepBtn.dataset.fpStep.split(":");
          const delta = Number(deltaStr);
          changeSize(item, prop, item[prop] + delta);
          return;
        }

        const colorBtn = event.target.closest("[data-fp-color]");
        if (colorBtn) {
          const targets = selectedItems().filter((it) => !it.locked);
          if (!targets.length) return;
          pushHistory();
          targets.forEach((it) => { it.color = colorBtn.dataset.fpColor; });
          markDirty();
          renderAll();
          return;
        }

        const layerButton = event.target.closest("[data-fp-layer]");
        if (layerButton) {
          changeLayer(layerButton.dataset.fpLayer);
          return;
        }

        const itemAct = event.target.closest("[data-fp-item-action]");
        if (itemAct) {
          const act = itemAct.dataset.fpItemAction;
          if (act === "rotate") rotateSelected();
          else if (act === "flip-x") flipSelected("x");
          else if (act === "flip-y") flipSelected("y");
          else if (act === "duplicate") duplicateSelected();
          else if (act === "center") centerSelected();
          else if (act === "delete") deleteSelected();
          else if (act === "lock-all" || act === "unlock-all") {
            const picked = selectedItems();
            if (!picked.length) return;
            const nextLock = act === "lock-all";
            pushHistory();
            picked.forEach((it) => { it.locked = nextLock; });
            markDirty();
            renderAll();
            setStatus(`선택 항목 ${picked.length}개를 ${nextLock ? "모두 잠갔습니다" : "잠금 해제했습니다"}.`);
          }
          return;
        }

        const canvas3d = event.target.closest("[data-fp-3d-canvas]");
        if (canvas3d && renderer3d) {
          const rect = canvas3d.getBoundingClientRect();
          const hitId = renderer3d.hitTest(event.clientX - rect.left, event.clientY - rect.top);
          if (hitId) {
            if (event.shiftKey) toggleSelection(hitId);
            else setSelection([hitId]);
            renderAll();
          } else if (selectedIds.size) {
            clearSelection();
            renderAll();
          }
          return;
        }

        const box3d = event.target.closest(".fp-3d-box");
        if (box3d) {
          if (event.shiftKey) toggleSelection(box3d.dataset.fpId);
          else setSelection([box3d.dataset.fpId]);
          renderAll();
          return;
        }

        if (event.target.closest("[data-fp-viewport]") && !event.target.closest(".fp-item, .fp-3d-box, [data-fp-cart-hud]")) {
          if (cartDrawState) return;
          if (selectedIds.size) {
            clearSelection();
            renderAll();
          }
        }
      });

      rootEl.addEventListener("dblclick", (event) => {
        const vertexHandle = event.target.closest("[data-fp-vertex]");
        if (!vertexHandle) return;
        const itemEl = vertexHandle.closest(".fp-item");
        const item = layout.items.find((it) => it.id === itemEl?.dataset.fpId);
        if (!item || item.locked || !isCartLine(item) || !Array.isArray(item.points)) return;
        if (item.points.length <= 2) {
          setStatus("카트 라인은 최소 2개의 점이 필요합니다.");
          return;
        }
        const vi = Number(vertexHandle.dataset.fpVertex);
        if (!Number.isInteger(vi) || vi < 0 || vi >= item.points.length) return;
        const worldPts = getCartLineWorldPoints(item);
        worldPts.splice(vi, 1);
        const norm = normalizeCartLinePoints(worldPts, layout.cols * GRID_MM, layout.rows * GRID_MM);
        if (!norm) return;
        pushHistory();
        Object.assign(item, norm);
        markDirty();
        renderAll();
        setStatus(`${item.name} · 꼭짓점을 삭제했습니다 (총 ${item.points.length}개).`);
      });

      rootEl.addEventListener("change", (event) => {
        const overlap = event.target.closest("[data-fp-overlap]");
        if (overlap && overlap.value) {
          setSelection([overlap.value]);
          renderAll();
          return;
        }
        const planSelect = event.target.closest("[data-fp-plan-select]");
        if (planSelect) {
          const nextKey = planSelect.value;
          if (!nextKey || nextKey === currentPlanKey) return;
          if (hasUnsavedChanges && global.confirm && !global.confirm("저장되지 않은 변경 사항이 있습니다. 선택한 레이아웃을 불러올까요?")) {
            planSelect.value = currentPlanKey;
            return;
          }
          void loadFromServer({ planKey: nextKey, force: true });
          return;
        }

        const importInput = event.target.closest("[data-fp-import-file]");
        if (importInput && importInput.files?.[0]) {
          const reader = new FileReader();
          reader.onload = () => {
            try {
              const parsed = JSON.parse(String(reader.result || ""));
              if (!Array.isArray(parsed.items)) throw new Error("형식 오류");
              pushHistory();
              layout = sanitizeLayout(parsed);
              clearSelection();
              markDirty();
              renderAll();
              scheduleFitZoom();
              setStatus("도면 JSON을 불러왔습니다. 저장 버튼을 눌러 서버에 반영하세요.");
            } catch (_) {
              setStatus("도면 JSON 파일 형식을 확인해주세요.");
            }
          };
          reader.readAsText(importInput.files[0]);
          importInput.value = "";
          return;
        }

        const floorInput = event.target.closest("[data-fp-floor]");
        if (floorInput) {
          const key = floorInput.dataset.fpFloor;
          const size = clamp(Math.round(Number(floorInput.value) || 20), 8, 80);
          const floorW = (key === "cols" ? size : layout.cols) * GRID_MM;
          const floorH = (key === "rows" ? size : layout.rows) * GRID_MM;
          const items = layout.items.map((it) => ({ ...it }));
          for (const it of items) {
            const { x, y } = it;
            if (!place(it, floorW, floorH) || (it.locked && (it.x !== x || it.y !== y))) {
              floorInput.value = layout[key];
              setStatus("애셋 크기나 잠긴 위치를 유지할 수 없습니다. 도면 크기를 확인하세요.");
              return;
            }
          }
          pushHistory();
          layout[key] = size;
          layout.items = items;
          markDirty();
          renderAll();
          scheduleFitZoom();
          return;
        }

        const propInput = event.target.closest("[data-fp-prop]");
        if (propInput) {
          const item = selectedItem();
          if (!item || item.locked) return;
          const key = propInput.dataset.fpProp;
          const num = Math.round(Number(propInput.value) || 0);
          if (key === "angle") return rotateSelected(num);
          if (key === "w" || key === "h") return changeSize(item, key, num);
          if (key === "tapeWidthMm") return setTapeWidth(item, propInput.value);
          if (key === "labelSize") {
            if (!isTapedZone(item)) return;
            const size = clamp(num, ZONE_LABEL_MIN_SIZE, ZONE_LABEL_MAX_SIZE);
            if (size !== getZoneLabelSize(item)) {
              pushHistory();
              item.labelSize = size;
              markDirty();
            }
            renderAll();
            setStatus(`${item.name} 네임택 크기 · ${size}%`);
            return;
          }
          pushHistory();
          if (key === "name") item.name = propInput.value.trim();
          else if (key === "note") item.note = hasBgToggle(item) ? encodeZoneNote(propInput.value.trim(), isTapedZone(item) ? getZoneLabelAlign(item) : "center", getZoneShowBg(item), item) : propInput.value.trim();
          else if (key === "z") item.z = clamp(num, 100, 6000);
          else if (key === "x" || key === "y") {
            item[key] = num;
            place(item, layout.cols * GRID_MM, layout.rows * GRID_MM);
          }
          markDirty();
          renderAll();
        }
      });

      function snapFromClientEvent(clientX, clientY, options = {}) {
        const canvasEl = rootEl.querySelector("[data-fp-canvas]");
        if (!canvasEl) return null;
        const raw = clientToFloorMm(clientX, clientY, canvasEl);
        const cssScale = canvasEl.getBoundingClientRect().width / (canvasEl.offsetWidth || (layout.cols * BASE_CELL_PX)) || 1;
        const cornerRadiusMm = clamp(pxToMm(14 / cssScale), 55, 220);
        const quarterRadiusMm = clamp(pxToMm(11 / cssScale), 45, 180);
        return snapCartLinePoint(raw.x, raw.y, {
          items: layout.items,
          floorW: layout.cols * GRID_MM,
          floorH: layout.rows * GRID_MM,
          cornerRadiusMm,
          quarterRadiusMm,
          ...options
        });
      }

      rootEl.addEventListener("pointerdown", (event) => {
        if (isAwaitingInitialLoad || initialLoadError) return;
        if (dragState || cameraDrag || marqueeState || (event.button !== 0 && event.button !== 1)) return;
        skipViewClick = false;
        if (!viewport.contains(event.target)) return;
        if (event.target.closest("[data-fp-cart-hud]")) return;
        if (mode === "3d" || event.button === 1) {
          beginViewDrag(event);
          return;
        }
        if (cartDrawState && mode === "2d") {
          event.preventDefault();
          viewport.focus({ preventScroll: true });
          const prevPoint = cartDrawState.points.length ? cartDrawState.points[cartDrawState.points.length - 1] : null;
          const snapped = snapFromClientEvent(event.clientX, event.clientY, {
            prevPoint,
            shiftKey: event.shiftKey,
            altKey: event.altKey,
            extraCorners: cartDrawState.points
          });
          if (!snapped) return;
          cartDrawState.lastClient = { x: event.clientX, y: event.clientY };
          cartDrawState.preview = snapped;
          if (event.detail >= 2 && cartDrawState.points.length >= 2) {
            finishCartLineDrawing();
            return;
          }
          const pts = cartDrawState.points;
          if (pts.length >= 3 && Math.hypot(snapped.x - pts[0].x, snapped.y - pts[0].y) <= 2) {
            pts.push({ x: pts[0].x, y: pts[0].y });
            finishCartLineDrawing();
            return;
          }
          const last = pts.length ? pts[pts.length - 1] : null;
          if (!last || Math.hypot(snapped.x - last.x, snapped.y - last.y) >= 2) {
            if (pts.length >= 100) {
              setStatus("카트 라인은 최대 100개의 점까지 찍을 수 있습니다. 완료를 눌러주세요.");
              return;
            }
            pts.push({ x: snapped.x, y: snapped.y });
            updateCartDrawHud();
            renderCartOverlay();
            const lenM = (computeCartLineLength(pts) / 1000).toFixed(2);
            setStatus(`카트 라인 점 ${pts.length}개 (${snapped.label}) · 길이 ${lenM}m · Shift 직선 · 더블클릭/Enter 완료`);
          }
          return;
        }
        if (event.target.closest("[data-fp-mid]")) return;
        if (mode === "2d" && !event.target.closest(".fp-item, [data-fp-lock]")) {
          if (event.shiftKey) beginMarquee(event);
          else beginViewDrag(event);
          return;
        }
        const vertexHandle = event.target.closest("[data-fp-vertex]");
        const rotateHandle = event.target.closest("[data-fp-rotate]");
        const resizeHandle = event.target.closest("[data-fp-resize]");
        const itemEl = event.target.closest(".fp-item");
        if (!itemEl) return;

        const id = itemEl.dataset.fpId;
        const item = layout.items.find((i) => i.id === id);
        if (!item) return;

        if (event.shiftKey && !rotateHandle && !resizeHandle && !vertexHandle) {
          toggleSelection(id);
          syncSelectionHighlight();
          renderInspector();
          skipViewClick = true;
          return;
        }

        if (!selectedIds.has(id) || rotateHandle || resizeHandle || vertexHandle) {
          setSelection([id]);
          syncSelectionHighlight();
          renderInspector();
        } else {
          selectedId = id;
        }

        const movingGroup = !rotateHandle && !resizeHandle && !vertexHandle && selectedIds.size > 1
          ? selectedItems().filter((it) => !it.locked)
          : [];
        if (movingGroup.length === 0 && item.locked) return;
        itemEl.focus({ preventScroll: true });
        const rect = itemEl.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        itemEl.setPointerCapture?.(event.pointerId);
        if (rotateHandle) itemEl.classList.add("is-rotating");
        itemEl.classList.add("is-drag");
        const canvasEl = rootEl.querySelector("[data-fp-canvas]");
        const groupEntries = movingGroup.length > 1
          ? movingGroup.map((it) => ({
            item: it,
            el: rootEl.querySelector(`.fp-item[data-fp-id="${CSS.escape(it.id)}"]`),
            origX: it.x,
            origY: it.y,
            box: footprint(it)
          }))
          : null;
        if (groupEntries) {
          groupEntries.forEach((g) => g.el?.classList.add("is-drag"));
        }
        dragState = {
          mode: vertexHandle ? "cart-vertex" : rotateHandle ? "rotate" : resizeHandle ? "resize" : "move",
          vertexIndex: vertexHandle ? Number(vertexHandle.dataset.fpVertex) : -1,
          origWorldPoints: isCartLine(item) ? getCartLineWorldPoints(item) : null,
          resizeEdge: resizeHandle?.dataset.fpResize || "se",
          pointerId: event.pointerId,
          original: { ...item, ...(Array.isArray(item.points) ? { points: item.points.map((pt) => ({ x: pt.x, y: pt.y })) } : {}) },
          cx, cy,
          startAngle: Math.atan2(event.clientY - cy, event.clientX - cx),
          scale: canvasEl.getBoundingClientRect().width / (canvasEl.offsetWidth || (layout.cols * BASE_CELL_PX)) || 1,
          id,
          itemEl,
          canvasEl,
          groupEntries,
          startClientX: event.clientX,
          startClientY: event.clientY,
          origX: item.x,
          origY: item.y,
          moved: false,
          snapshot: JSON.stringify(layout)
        };
      });

      rootEl.addEventListener("pointermove", (event) => {
        if (marqueeState) return moveMarquee(event);
        if (cameraDrag) return moveView(event);
        if (cartDrawState && mode === "2d" && !dragState) {
          if (viewport.contains(event.target) && !event.target.closest("[data-fp-cart-hud]")) {
            const prevPoint = cartDrawState.points.length ? cartDrawState.points[cartDrawState.points.length - 1] : null;
            const snapped = snapFromClientEvent(event.clientX, event.clientY, {
              prevPoint,
              shiftKey: event.shiftKey,
              altKey: event.altKey,
              extraCorners: cartDrawState.points
            });
            cartDrawState.lastClient = { x: event.clientX, y: event.clientY };
            cartDrawState.preview = snapped;
            renderCartOverlay();
          }
          return;
        }
        if (!dragState || event.pointerId !== dragState.pointerId) return;
        const item = layout.items.find((i) => i.id === dragState.id);
        if (!item || (!dragState.groupEntries && item.locked) || !dragState.canvasEl) return;

        const dxPx = (event.clientX - dragState.startClientX) / dragState.scale;
        const dyPx = (event.clientY - dragState.startClientY) / dragState.scale;
        if (!dragState.moved && (Math.abs(dxPx) > 2 || Math.abs(dyPx) > 2)) {
          dragState.moved = true;
        }
        if (!dragState.moved) return;

        const floorW = layout.cols * GRID_MM;
        const floorH = layout.rows * GRID_MM;
        const step = gridSnap ? GRID_MM : QUARTER_GRID_MM;

        if (dragState.mode === "cart-vertex" && Array.isArray(dragState.origWorldPoints)) {
          const vi = dragState.vertexIndex;
          const worldPts = dragState.origWorldPoints.map((p) => ({ x: p.x, y: p.y }));
          const neighbor = vi > 0 ? worldPts[vi - 1] : worldPts[1] || null;
          const otherOwn = worldPts.filter((_, idx) => idx !== vi);
          const snapped = snapFromClientEvent(event.clientX, event.clientY, {
            excludeId: item.id,
            prevPoint: neighbor,
            shiftKey: event.shiftKey,
            altKey: event.altKey,
            extraCorners: otherOwn
          });
          if (!snapped) return;
          worldPts[vi] = { x: snapped.x, y: snapped.y };
          const norm = normalizeCartLinePoints(worldPts, floorW, floorH);
          if (!norm) return;
          Object.assign(item, norm);
          const el = dragState.itemEl;
          const pos = canvasPosition(item, BASE_CELL_PX);
          const wPx = Math.max(8, mmToPx(item.w));
          const hPx = Math.max(8, mmToPx(item.h));
          el.style.left = `${pos.left}px`;
          el.style.top = `${pos.top}px`;
          el.style.width = `${wPx}px`;
          el.style.height = `${hPx}px`;
          const svg = el.querySelector(".fp-cart-svg");
          if (svg) {
            svg.setAttribute("viewBox", `0 0 ${wPx} ${hPx}`);
            svg.setAttribute("width", String(wPx));
            svg.setAttribute("height", String(hPx));
            const ptsAttr = item.points.map((pt) => `${mmToPx(pt.x).toFixed(2)},${mmToPx(pt.y).toFixed(2)}`).join(" ");
            svg.querySelectorAll("polyline").forEach((pl) => pl.setAttribute("points", ptsAttr));
          }
          el.querySelectorAll("[data-fp-vertex]").forEach((vh) => {
            const idx = Number(vh.dataset.fpVertex);
            const pt = item.points[idx];
            if (pt) {
              vh.style.left = `${mmToPx(pt.x).toFixed(1)}px`;
              vh.style.top = `${mmToPx(pt.y).toFixed(1)}px`;
            }
          });
          renderCartOverlay(snapped, neighbor);
          const lenM = (computeCartLineLength(item.points) / 1000).toFixed(2);
          setStatus(`${item.name} 꼭짓점 ${vi + 1} 이동 (${snapped.label}) · 총 ${lenM}m`);
          return;
        }

        if (dragState.groupEntries) {
          let rawDx = pxToMm(dxPx);
          let rawDy = pxToMm(dyPx);
          const minDx = Math.max(...dragState.groupEntries.map((g) => -g.origX));
          const maxDx = Math.min(...dragState.groupEntries.map((g) => floorW - g.box.w - g.origX));
          const minDy = Math.max(...dragState.groupEntries.map((g) => -g.origY));
          const maxDy = Math.min(...dragState.groupEntries.map((g) => floorH - g.box.h - g.origY));
          let dxMm = clamp(
            snapValue(dragState.origX + rawDx, step) - dragState.origX,
            minDx,
            maxDx
          );
          let dyMm = clamp(
            snapValue(dragState.origY + rawDy, step) - dragState.origY,
            minDy,
            maxDy
          );
          dragState.groupEntries.forEach((g) => {
            g.item.x = g.origX + dxMm;
            g.item.y = g.origY + dyMm;
            place(g.item, floorW, floorH);
            const pos = canvasPosition(g.item, BASE_CELL_PX);
            if (g.el) {
              g.el.style.left = `${pos.left}px`;
              g.el.style.top = `${pos.top}px`;
            }
          });
          setStatus(`선택 항목 ${dragState.groupEntries.length}개 함께 이동 (${dxMm >= 0 ? "+" : ""}${dxMm}mm, ${dyMm >= 0 ? "+" : ""}${dyMm}mm)`);
          return;
        }

        const el = dragState.itemEl;
        if (dragState.mode === "rotate" || dragState.mode === "resize") {
          const original = dragState.original;
          if (dragState.mode === "rotate") {
            const dx = event.clientX - dragState.cx;
            const dy = event.clientY - dragState.cy;
            if (Math.hypot(dx, dy) < 3) return;
            const delta = (Math.atan2(dy, dx) - dragState.startAngle) * 180 / Math.PI;
            let angle = (original.angle || 0) + delta;
            if (event.shiftKey) angle = snapValue(angle, 15);
            else if (Math.abs(angle - snapValue(angle, 90)) <= 3) angle = snapValue(angle, 90);
            const next = rotated(original, angle, floorW, floorH);
            if (!next) {
              setStatus("해당 각도에서는 애셋이 도면보다 큽니다.");
              return;
            }
            Object.assign(item, next);
            el.style.setProperty("--angle", `${item.angle}deg`);
            const angleInput = rootEl.querySelector("#fpItemAngle");
            if (angleInput) angleInput.value = item.angle;
            setStatus(`${item.name} · ${item.angle}° · Shift로 15°씩 회전`);
          } else {
            const next = computeEdgeResize(
              original,
              dragState.resizeEdge,
              pxToMm(dxPx),
              pxToMm(dyPx),
              floorW,
              floorH,
              step
            );
            if (!next) return;
            Object.assign(item, next);
            el.style.width = `${displaySize(item, "w", mmToPx(item.w), 8)}px`;
            el.style.height = `${displaySize(item, "h", mmToPx(item.h), 8)}px`;
            if (isModularBench(item)) {
              const current = benchLayout(item);
              const plan = el.querySelector(".fp-packing-plan, .fp-general-plan, .fp-powder-plan");
              if (plan && (current.count !== Number(plan.dataset.count) || current.vertical !== (plan.dataset.vertical === "true"))) {
                plan.outerHTML = benchPlan(item);
              }
              const hint = rootEl.querySelector("[data-fp-bench-count]");
              if (hint) hint.textContent = benchHint(item);
            }
            if (original.tapeWidthMm) {
              item.tapeWidthMm = Math.min(original.tapeWidthMm, maxTapeWidth(item));
              el.style.setProperty("--fp-tape-width", `${mmToPx(item.tapeWidthMm)}px`);
            }
            const dim = el.querySelector(".fp-item-dim");
            if (dim) dim.textContent = `${item.w.toLocaleString()}×${item.h.toLocaleString()}`;
            if (item.showName !== false) el.title = `${item.name} (${item.w.toLocaleString()}×${item.h.toLocaleString()}mm)`;
            const wIn = rootEl.querySelector("#fpItemW");
            const hIn = rootEl.querySelector("#fpItemH");
            const xIn = rootEl.querySelector("#fpItemX");
            const yIn = rootEl.querySelector("#fpItemY");
            if (wIn) wIn.value = item.w;
            if (hIn) hIn.value = item.h;
            if (xIn) xIn.value = item.x;
            if (yIn) yIn.value = item.y;
            setStatus(`${item.name} 크기: ${item.w.toLocaleString()} × ${item.h.toLocaleString()} mm`);
          }
          applyItemLabelLayout(el, item);
          const pos = canvasPosition(item, BASE_CELL_PX);
          el.style.left = `${pos.left}px`;
          el.style.top = `${pos.top}px`;
          return;
        }

        if (item.type === "swing_door") {
          const original = dragState.original;
          const box = footprint(original);
          const x = original.x + pxToMm(dxPx), y = original.y + pxToMm(dyPx);
          const snap = !event.altKey && snapDoor(item, layout.items, x + box.w / 2, y + box.h / 2, floorW, floorH);
          const stepPosition = (v) => event.altKey ? v : snapValue(v, step);
          Object.assign(item, snap || { x: stepPosition(x), y: stepPosition(y), angle: original.angle });
          place(item, floorW, floorH);
          const pos = canvasPosition(item, BASE_CELL_PX);
          el.style.left = `${pos.left}px`;
          el.style.top = `${pos.top}px`;
          el.style.setProperty("--angle", `${item.angle}deg`);
          el.querySelector(".fp-door path").setAttribute("stroke-width", thresholdWidth(item));
          setStatus(`${item.name} · ${item.angle}° · ${snap ? "벽선에 맞춤" : "이동 중"}`);
          return;
        }

        const others = alignGuides ? layout.items.filter((o) => o.id !== item.id).map(footprint) : [];
        const movedPos = computeDragMove(
          dragState.original,
          pxToMm(dxPx),
          pxToMm(dyPx),
          others,
          floorW,
          floorH,
          { gridSnap, alignGuides }
        );
        item.x = movedPos.x;
        item.y = movedPos.y;
        const snapX = movedPos.snapX;
        const snapY = movedPos.snapY;
        place(item, floorW, floorH);
        const pos = canvasPosition(item, BASE_CELL_PX);
        el.style.left = `${pos.left}px`;
        el.style.top = `${pos.top}px`;

        dragState.canvasEl.classList.toggle("snapx", snapX !== null);
        dragState.canvasEl.classList.toggle("snapy", snapY !== null);
        dragState.canvasEl.classList.toggle("snapx-center", movedPos.snapXKind === "center");
        dragState.canvasEl.classList.toggle("snapy-center", movedPos.snapYKind === "center");
        if (snapX !== null) dragState.canvasEl.style.setProperty("--gx", `${mmToPx(snapX)}px`);
        if (snapY !== null) dragState.canvasEl.style.setProperty("--gy", `${mmToPx(snapY)}px`);
        const snapNote = movedPos.snapXKind === "center" || movedPos.snapYKind === "center"
          ? " · 센터 맞춤"
          : (snapX !== null || snapY !== null ? " · 스냅 정렬" : "");
        setStatus(`${item.name} 위치: X ${item.x.toLocaleString()}mm, Y ${item.y.toLocaleString()}mm${snapNote}`);
      });

      function finishDrag(event) {
        if (marqueeState) return endMarquee(event);
        if (cameraDrag) return endViewDrag(event);
        if (!dragState || (event.pointerId != null && event.pointerId !== dragState.pointerId)) return;
        const st = dragState;
        dragState = null;
        st.itemEl.classList.remove("is-drag", "is-rotating");
        st.groupEntries?.forEach((g) => g.el?.classList.remove("is-drag"));
        st.canvasEl.classList.remove("snapx", "snapy", "snapx-center", "snapy-center");
        if (st.mode === "cart-vertex") renderCartOverlay();
        if (!st.moved) return;
        if (event.type === "pointercancel" || event.key === "Escape") {
          layout = JSON.parse(st.snapshot);
          setStatus("편집을 취소했습니다.");
        } else if (JSON.stringify(layout) !== st.snapshot) {
          history.push(st.snapshot);
          if (history.length > 40) history.shift();
          markDirty();
          if (st.mode === "rotate") setStatus(`${st.original.name} · ${selectedItem()?.angle || 0}° 회전`);
        }
        renderAll();
        rootEl.querySelector(`.fp-item[data-fp-id="${CSS.escape(st.id)}"]`)?.focus({ preventScroll: true });
      }

      rootEl.addEventListener("pointerup", finishDrag);
      rootEl.addEventListener("pointercancel", finishDrag);
      rootEl.addEventListener("lostpointercapture", finishDrag);

      function refreshCartPreviewForModifiers(event) {
        if (!cartDrawState || !cartDrawState.lastClient) return;
        const prevPoint = cartDrawState.points.length ? cartDrawState.points[cartDrawState.points.length - 1] : null;
        cartDrawState.preview = snapFromClientEvent(cartDrawState.lastClient.x, cartDrawState.lastClient.y, {
          prevPoint,
          shiftKey: event.shiftKey,
          altKey: event.altKey,
          extraCorners: cartDrawState.points
        });
        renderCartOverlay();
      }

      rootEl.addEventListener("keyup", (event) => {
        if (cartDrawState && (event.key === "Shift" || event.key === "Alt")) {
          refreshCartPreviewForModifiers(event);
        }
      });

      rootEl.addEventListener("keydown", (event) => {
        if (cartDrawState) {
          if (event.key === "Shift" || event.key === "Alt") {
            refreshCartPreviewForModifiers(event);
            return;
          }
          if (event.key === "Escape") {
            event.preventDefault();
            cancelCartLineDrawing();
            return;
          }
          if (event.key === "Enter") {
            event.preventDefault();
            finishCartLineDrawing();
            return;
          }
          if (event.key === "Backspace" || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z")) {
            event.preventDefault();
            undoCartLinePoint();
            return;
          }
          return;
        }
        if (marqueeState) {
          if (event.key === "Escape") endMarquee(event);
          return;
        }
        if (cameraDrag) {
          if (event.key === "Escape") endViewDrag(event);
          return;
        }
        if (dragState) {
          if (event.key === "Escape") finishDrag(event);
          return;
        }
        if (event.target.matches("input, textarea, select, .fp-asset-list")) return;
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
          if (history.length) {
            event.preventDefault();
            layout = JSON.parse(history.pop());
            setSelection([...selectedIds]);
            markDirty();
            renderAll();
          }
          return;
        }
        if (event.target.closest("button") && event.key === "Enter") return;
        const picked = selectedItems();
        if (!picked.length) return;
        if (event.key === "Escape") {
          clearSelection();
          renderAll();
          return;
        }
        const unlocked = picked.filter((it) => !it.locked);
        if (!unlocked.length) {
          if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Backspace", "Delete"].includes(event.key)
            || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "d")) event.preventDefault();
          return;
        }

        const arrowStep = (!gridSnap || event.shiftKey) ? QUARTER_GRID_MM : GRID_MM;
        const dirs = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        if (dirs[event.key]) {
          event.preventDefault();
          pushHistory();
          const [dirX, dirY] = dirs[event.key];
          const floorW = layout.cols * GRID_MM;
          const floorH = layout.rows * GRID_MM;
          unlocked.forEach((it) => {
            if (dirX) it.x = nudgeAxisByStep(it.x, dirX, arrowStep);
            if (dirY) it.y = nudgeAxisByStep(it.y, dirY, arrowStep);
            place(it, floorW, floorH);
          });
          markDirty();
          renderAll();
          if (unlocked.length === 1) {
            rootEl.querySelector(`.fp-item[data-fp-id="${unlocked[0].id}"]`)?.focus({ preventScroll: true });
            setStatus(`${unlocked[0].name} 위치: X ${unlocked[0].x.toLocaleString()}mm, Y ${unlocked[0].y.toLocaleString()}mm`);
          } else {
            setStatus(`선택 항목 ${unlocked.length}개 함께 이동`);
          }
        } else if (event.key.toLowerCase() === "r" && unlocked.length === 1) {
          event.preventDefault();
          rotateSelected();
        } else if (!event.metaKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === "h") {
          event.preventDefault();
          flipSelected("x");
        } else if (!event.metaKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === "v") {
          event.preventDefault();
          flipSelected("y");
        } else if (event.key === "Enter" && unlocked.length === 1) {
          event.preventDefault();
          centerSelected();
        } else if (event.key === "Delete" || event.key === "Backspace") {
          event.preventDefault();
          deleteSelected();
        } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "d") {
          event.preventDefault();
          duplicateSelected();
        }
      });
    }

    buildShell();
    bindEvents();
    renderAll();
    if (!isAwaitingInitialLoad) scheduleFitZoom();

    if (typeof global.ResizeObserver === "function") {
      const vp = rootEl.querySelector("[data-fp-viewport]");
      if (vp) {
        let lastVpW = 0;
        let lastVpH = 0;
        const ro = new global.ResizeObserver(() => {
          const w = vp.clientWidth;
          const h = vp.clientHeight;
          if (w <= 0 || h <= 0 || (w === lastVpW && h === lastVpH)) return;
          lastVpW = w;
          lastVpH = h;
          if (!userAdjustedZoom) applyFitZoom({ resetPan: false, clearManual: false });
          else if (mode === "3d" && renderer3d) render3dCanvas();
        });
        ro.observe(vp);
      }
    }

    void loadFromServer();

    const api = {
      activate() {
        renderAll();
        if (!userAdjustedZoom) scheduleFitZoom();
        void loadFromServer();
      },
      fitView: () => applyFitZoom(),
      reload: () => loadFromServer({ planKey: currentPlanKey, force: true }),
      save: (opts) => saveToServer(opts),
      print: () => printFloorPlan(),
      getLayout: () => layout,
      get3dBounds: (id) => (id ? renderer3d?.getScreenBounds?.(id) || null : renderer3d?.getAllScreenBounds?.() || [])
    };
    rootEl.__fpApi = api;
    return api;
  }

  let studioApi = null;
  function activate() {
    const host = global.document?.querySelector("#floorPlanStudioRoot");
    if (!host) return null;
    if (!studioApi) studioApi = mount(host);
    else studioApi.activate();
    return studioApi;
  }

  global.SeungjinFloorPlan = {
    GRID_MM,
    QUARTER_GRID_MM,
    FINE_STEP_MM,
    nudgeAxisByStep,
    findCenterSnap,
    ASSET_CATALOG,
    TAPED_ZONE_TYPES,
    CART_LINE_STYLES,
    isTapedZone,
    isCartLine,
    getCartLineStyle,
    getCartLineTapeWidth,
    getCartLineWorldPoints,
    normalizeCartLinePoints,
    computeCartLineLength,
    getCartLineLabelAnchor,
    getAssetCornersWorld,
    getAssetSnapPoints,
    snapCartLinePoint,
    hasBgToggle,
    getZoneLabelAlign,
    explicitZoneLabelPosition,
    getZoneLabelPosition,
    getZoneLabelSize,
    getTapeWidth,
    zoneLabelAnchor,
    getZoneShowBg,
    cleanZoneNote,
    encodeZoneNote,
    defaultPlanName,
    nextLayoutSlot,
    resolveInitialPlanKey,
    BASE_PLAN_KEY,
    DEFAULT_REF_KEY,
    BASE_BACKUP_KEY,
    computeFitZoom,
    apply3dOrbitDrag,
    computeWheelZoom,
    computeZoomPan,
    computeEdgeResize,
    sanitizeLayout,
    layerItems,
    moveLayers,
    computeDragMove,
    computeMoveDeltaMm,
    moveItemsByDelta,
    findItemsInSelectionBox,
    computeItemLabelLayout,
    buildPrintDocumentHtml,
    computeFloorMetrics,
    createStarterLayout,
    findSmartSnap,
    rotated,
    flipped,
    footprint,
    snapDoor,
    doorOpenings,
    buildWorkbenchParts,
    benchLayout,
    buildBenchParts,
    powderBenchLayout: benchLayout,
    buildPowderBenchParts: buildBenchParts,
    build3dModelParts,
    mount,
    activate
  };
})(typeof window !== "undefined" ? window : globalThis);
