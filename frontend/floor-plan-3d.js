/* Seungjin Architectural Isometric 3D Floor Plan Renderer (Zero-Dependency HiDPI Canvas) */
(function initSeungjinFloorPlan3D(global) {
  const GRID_MM = 455;
  const CELL_3D_PX = 18;
  const MM_SCALE = CELL_3D_PX / GRID_MM;
  const Z_SCALE = MM_SCALE * 0.86;
  const PERSP = 2800;

  // Directional studio sunlight vector (upper-front-left casting soft shadows to lower-right)
  const LIGHT = normalize3(-0.46, -0.34, 0.82);

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function normalize3(x, y, z) {
    const len = Math.hypot(x, y, z) || 1;
    return [x / len, y / len, z / len];
  }

  function parseHex(hex) {
    const clean = String(hex || "#64748b").replace("#", "").trim();
    const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.slice(0, 6);
    const n = parseInt(full, 16);
    if (!Number.isFinite(n)) return [100, 116, 139];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function mixRgb(a, b, t) {
    return [
      Math.round(a[0] + (b[0] - a[0]) * t),
      Math.round(a[1] + (b[1] - a[1]) * t),
      Math.round(a[2] + (b[2] - a[2]) * t)
    ];
  }

  function rgbStr(rgb, alpha = 1) {
    return alpha >= 0.999
      ? `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`
      : `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha.toFixed(3)})`;
  }

  // Reuse identical materials within a frame, never accumulate shades across camera angles.
  const shadeCache = new Map();
  function shadeColor(hex, factor, alpha = 1) {
    let shades = shadeCache.get(hex);
    if (!shades) {
      shades = new Map();
      shadeCache.set(hex, shades);
    }
    const cached = shades.get(factor);
    if (cached && cached.alpha === alpha) return cached.color;
    const base = parseHex(hex);
    let out;
    if (factor >= 0) {
      out = mixRgb(base, [255, 255, 255], clamp(factor, 0, 0.85));
    } else {
      // Cool architectural slate shadow tint
      out = mixRgb(base, [26, 38, 56], clamp(-factor, 0, 0.78));
    }
    const color = rgbStr(out, alpha);
    shades.set(factor, { alpha, color });
    return color;
  }

  // Deterministic pseudo-random helper [0, 1) for realistic box/pallet variety without flickering
  function seeded(n) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  function createCamera(layout, vpWidth, vpHeight, view3d, zoom) {
    const floorW = layout.cols * GRID_MM;
    const floorH = layout.rows * GRID_MM;
    const cxMm = floorW / 2;
    const cyMm = floorH / 2;
    const yawRad = ((Number(view3d?.yaw) || -40) * Math.PI) / 180;
    const tiltRad = (clamp(Number(view3d?.tilt) || 54, 5, 85) * Math.PI) / 180;
    const cosY = Math.cos(yawRad);
    const sinY = Math.sin(yawRad);
    const cosT = Math.cos(tiltRad);
    const sinT = Math.sin(tiltRad);
    const panX = Number(view3d?.x) || 0;
    const panY = Number(view3d?.y) || 0;
    const sc = clamp(Number(zoom) || 1, 0.2, 4);
    const ox = vpWidth / 2 + panX;
    const oy = vpHeight / 2 + panY;

    function toCam(wx, wy, wz) {
      const lx = (wx - cxMm) * MM_SCALE;
      const ly = (wy - cyMm) * MM_SCALE;
      const lz = wz * Z_SCALE;
      const rx = lx * cosY - ly * sinY;
      const ry = lx * sinY + ly * cosY;
      return { rx, ry, rz: lz };
    }

    function project(wx, wy, wz) {
      const { rx, ry, rz } = toCam(wx, wy, wz);
      const sx0 = rx;
      const sy0 = ry * cosT - rz * sinT;
      const depth = ry * sinT + rz * cosT;
      const p = PERSP / Math.max(480, PERSP - depth * sc);
      return {
        x: ox + sx0 * sc * p,
        y: oy + sy0 * sc * p,
        depth,
        ry,
        rz,
        p
      };
    }

    function rotateNormal(nx, ny, nz) {
      return [
        nx * cosY - ny * sinY,
        nx * sinY + ny * cosY,
        nz
      ];
    }

    return {
      floorW,
      floorH,
      cxMm,
      cyMm,
      yawRad,
      tiltRad,
      cosY,
      sinY,
      cosT,
      sinT,
      zoom: sc,
      ox,
      oy,
      toCam,
      project,
      rotateNormal
    };
  }

  function makeItemTransform(item) {
    const rad = ((Number(item.angle) || 0) * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const sx = item.flipX ? -1 : 1;
    const sy = item.flipY ? -1 : 1;
    const mirrored = sx * sy < 0;
    const boxW = Math.ceil(item.w * Math.abs(c) + item.h * Math.abs(s) - 1e-8);
    const boxH = Math.ceil(item.w * Math.abs(s) + item.h * Math.abs(c) - 1e-8);
    const centerX = item.x + boxW / 2;
    const centerY = item.y + boxH / 2;
    const halfW = item.w / 2;
    const halfH = item.h / 2;

    return {
      c,
      s,
      sx,
      sy,
      mirrored,
      centerX,
      centerY,
      toWorld(lx, ly, lz) {
        const dx = (lx - halfW) * sx;
        const dy = (ly - halfH) * sy;
        return [
          centerX + dx * c - dy * s,
          centerY + dx * s + dy * c,
          lz
        ];
      },
      dirWorld(nx, ny, nz) {
        const mx = nx * sx;
        const my = ny * sy;
        return [mx * c - my * s, mx * s + my * c, nz];
      }
    };
  }

  // Face index definitions for a box with 8 corners (all wound so front-facing => screenCross2D > 0):
  // 0:(x0,y0,z0) 1:(x1,y0,z0) 2:(x1,y1,z0) 3:(x0,y1,z0)
  // 4:(x0,y0,z1) 5:(x1,y0,z1) 6:(x1,y1,z1) 7:(x0,y1,z1)
  const BOX_FACES = [
    { idx: [4, 5, 6, 7], n: [0, 0, 1], kind: "top" },
    { idx: [7, 6, 2, 3], n: [0, 1, 0], kind: "front" },
    { idx: [5, 4, 0, 1], n: [0, -1, 0], kind: "back" },
    { idx: [6, 5, 1, 2], n: [1, 0, 0], kind: "right" },
    { idx: [4, 7, 3, 0], n: [-1, 0, 0], kind: "left" }
  ];

  const FILM_FACES = [...BOX_FACES, { idx: [0, 3, 2, 1], n: [0, 0, -1], kind: "bottom" }];

  function screenCross2D(a, b, c) {
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  }

  // Sweep the full footing to the narrower shaft tip on the floor plane.
  // A single convex outline avoids gaps and double-dark corners at any yaw.
  function pillarShadow(base, cast, camera) {
    const points = [...base, ...cast].map(([x, y]) => ({ x, y }))
      .sort((a, b) => a.x - b.x || a.y - b.y);
    function halfHull(sorted) {
      const edge = [];
      for (const p of sorted) {
        while (edge.length >= 2 && screenCross2D(edge[edge.length - 2], edge[edge.length - 1], p) <= 0) edge.pop();
        edge.push(p);
      }
      edge.pop();
      return edge;
    }
    let outline = halfHull(points).concat(halfHull(points.reverse()));
    for (const distance of [p => p.x, p => camera.floorW - p.x, p => p.y, p => camera.floorH - p.y]) {
      outline = clipDepthPolygon(outline, distance);
    }
    return outline.map(p => camera.project(p.x, p.y, 0));
  }

  // A primitive's average depth is useful within a detailed model, but
  // cannot determine visibility where two independent objects overlap.
  // Perspective scale is affine across a projected plane and increases
  // toward the camera, so compare it at the actual overlapping pixels.
  function depthFace(points) {
    const a = points[0];
    let b, c, area;
    for (let i = 1; i < points.length - 1; i++) {
      b = points[i];
      c = points[i + 1];
      area = screenCross2D(a, b, c);
      if (Math.abs(area) > 0.0001) break;
    }
    if (!area || Math.abs(area) <= 0.0001) return null;
    const dx = ((b.p - a.p) * (c.y - a.y) - (c.p - a.p) * (b.y - a.y)) / area;
    const dy = ((b.x - a.x) * (c.p - a.p) - (c.x - a.x) * (b.p - a.p)) / area;
    let minX = a.x, minY = a.y, maxX = a.x, maxY = a.y, minDepth = a.p, maxDepth = a.p;
    for (let i = 1; i < points.length; i++) {
      const p = points[i];
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
      minDepth = Math.min(minDepth, p.p);
      maxDepth = Math.max(maxDepth, p.p);
    }
    return {
      points, dx, dy, offset: a.p - dx * a.x - dy * a.y,
      minX, maxX, minY, maxY, minDepth, maxDepth
    };
  }

  function clipDepthPolygon(points, distance) {
    if (!points.length) return points;
    const result = [];
    let a = points[points.length - 1];
    let da = distance(a);
    for (const b of points) {
      const db = distance(b);
      if ((da >= 0) !== (db >= 0)) {
        const t = da / (da - db);
        result.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
      if (db >= 0) result.push(b);
      a = b;
      da = db;
    }
    return result;
  }

  function signedPolygonArea(points) {
    return points.reduce((sum, p, i) => {
      const next = points[(i + 1) % points.length];
      return sum + p.x * next.y - p.y * next.x;
    }, 0) / 2;
  }

  function faceOcclusion(subject, occluder) {
    const padding = 1.2; // include the SVG-like ink outline around each face
    if (occluder.maxDepth <= subject.minDepth + 0.00001
      || subject.maxX + padding <= occluder.minX || subject.minX - padding >= occluder.maxX
      || subject.maxY + padding <= occluder.minY || subject.minY - padding >= occluder.maxY) return [];

    // Widen the subject by its outline, then restrict the cutout to
    // the genuine foreground polygon. Otherwise hidden edges ghost through.
    let polygon = subject.paddedPoints;
    if (!polygon) {
      polygon = [
        { x: subject.minX - padding, y: subject.minY - padding },
        { x: subject.maxX + padding, y: subject.minY - padding },
        { x: subject.maxX + padding, y: subject.maxY + padding },
        { x: subject.minX - padding, y: subject.maxY + padding }
      ];
      const points = subject.points;
      const direction = Math.sign(signedPolygonArea(points));
      for (let i = 0; i < points.length && polygon.length; i++) {
        const a = points[i], b = points[(i + 1) % points.length];
        const margin = padding * Math.hypot(b.x - a.x, b.y - a.y);
        polygon = clipDepthPolygon(polygon, (p) => direction * screenCross2D(a, b, p) + margin);
      }
      subject.paddedPoints = polygon;
      subject.paddedArea = Math.abs(signedPolygonArea(polygon));
    }
    const points = occluder.points;
    const orientation = Math.sign(signedPolygonArea(points));
    for (let i = 0; i < points.length && polygon.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      polygon = clipDepthPolygon(polygon, (p) => orientation * screenCross2D(a, b, p));
    }
    return clipDepthPolygon(polygon, (p) =>
      (occluder.dx - subject.dx) * p.x + (occluder.dy - subject.dy) * p.y
      + occluder.offset - subject.offset - 0.00001);
  }

  function primitiveDepthFaces(prim, camera) {
    if (prim.kind === "box") {
      const faces = prim.textures?.bottom ? FILM_FACES : BOX_FACES;
      return faces.map((face) => face.idx.map((i) => prim.pts[i]))
        .filter((points) => screenCross2D(...points) * (prim.xf?.mirrored ? -1 : 1) > 0)
        .map(depthFace).filter(Boolean);
    }
    if (prim.kind === "cylinder") {
      const points = [...prim.pA, ...prim.pB];
      const center = {
        x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
        y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
        p: points.reduce((sum, p) => sum + p.p, 0) / points.length
      };
      const faces = [prim.pA, prim.pB];
      for (let i = 0; i < prim.pA.length; i++) {
        const j = (i + 1) % prim.pA.length;
        faces.push([prim.pA[i], prim.pA[j], prim.pB[j], prim.pB[i]]);
      }
      return faces.map(depthFace).filter((face) => face
        && face.dx * center.x + face.dy * center.y + face.offset > center.p);
    }
    // Approximate only the visible strokes of hoses and handwheels; their
    // empty interior must never hide a wall or a nearby machine.
    const faces = [];
    const radius = prim.kind === "tube"
      ? clamp(prim.radiusPx * 2 * camera.zoom, prim.fine ? 0.55 : 1.5, 22) / 2
      : clamp(prim.rimPx * camera.zoom, 1.4, 5) / 2;
    const segment = (a, b, r = radius) => {
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (!length) return;
      const nx = -(b.y - a.y) * r / length, ny = (b.x - a.x) * r / length;
      const face = depthFace([
        { x: a.x + nx, y: a.y + ny, p: a.p },
        { x: b.x + nx, y: b.y + ny, p: b.p },
        { x: b.x - nx, y: b.y - ny, p: b.p },
        { x: a.x - nx, y: a.y - ny, p: a.p }
      ]);
      if (face) faces.push(face);
    };
    if (prim.kind === "wheel" && prim.fill) {
      const face = depthFace(prim.pts);
      if (face) faces.push(face);
    }
    for (let i = 1; i < prim.pts.length; i++) segment(prim.pts[i - 1], prim.pts[i]);
    if (prim.kind === "wheel") {
      segment(prim.pts.at(-1), prim.pts[0]);
      for (let spoke = 0; spoke < prim.spokes; spoke++) {
        const index = Math.floor(spoke / prim.spokes * (prim.pts.length - 1));
        segment(prim.center, prim.pts[index], clamp(prim.rimPx * 0.65 * camera.zoom, 1, 3) / 2);
      }
    }
    return faces;
  }

  // Long walls can span the entire viewport diagonally. Test each visible
  // face against the smaller part's rectangle before expanding its detail.
  function touchesLargeBox(box, part, isSubject) {
    if (!box.large) return true;
    if (!box.faces) box.faces = primitiveDepthFaces(box.prim, null);
    for (const face of box.faces) {
      if (face.maxX + 1.2 < part.left || face.maxY + 1.2 < part.top
        || face.minX - 1.2 > part.right || face.minY - 1.2 > part.bottom) continue;
      if (isSubject) {
        // The subject's depth is affine. Even its farthest point in
        // this rectangle may be closer than the entire earlier part.
        const minP = face.offset + face.dx * (face.dx > 0 ? part.left : part.right)
          + face.dy * (face.dy > 0 ? part.top : part.bottom);
        if (part.near <= minP + 0.00001) continue;
      }
      const pts = face.points;
      const sign = box.prim.xf?.mirrored ? -1 : 1;
      let separated = false;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        const nx = (a.y - b.y) * sign, ny = (b.x - a.x) * sign;
        const x = nx > 0 ? part.right : part.left;
        const y = ny > 0 ? part.bottom : part.top;
        if (nx * (x - a.x) + ny * (y - a.y) < -1.2 * (Math.abs(nx) + Math.abs(ny))) {
          separated = true;
          break;
        }
      }
      if (!separated) return true;
    }
    return false;
  }

  // A later part only needs clipping if a different, earlier opaque part
  // can be closer in the same screen region. Keep both sides of every such
  // pair for the exact face pass. This skips e.g. a machine's internal parts
  // without assuming that its overall depth order is correct.
  function markDepthCandidates(primitives, camera, width, height) {
    const size = 32;
    const cols = Math.ceil(width / size) + 1;
    const rows = Math.ceil(height / size) + 1;
    const tiles = [];
    for (const prim of primitives) {
      let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
      let near = -Infinity, far = Infinity;
      const rings = prim.kind === "cylinder" ? [prim.pA, prim.pB] : [prim.pts];
      for (const points of rings) {
        for (const p of points) {
          left = Math.min(left, p.x);
          right = Math.max(right, p.x);
          top = Math.min(top, p.y);
          bottom = Math.max(bottom, p.y);
          near = Math.max(near, p.p);
          far = Math.min(far, p.p);
        }
      }
      // Include outlines, tube highlights and decals even at the viewport edge.
      const margin = prim.kind === "tube" ? 14 : 10;
      prim.offscreen = right < -margin || bottom < -margin || left > width + margin || top > height + margin;
      prim.needsDepth = false;
      if (prim.offscreen) continue;
      const pad = 1.2 + (prim.kind === "tube" ? clamp(prim.radiusPx * 2 * camera.zoom, prim.fine ? 0.55 : 1.5, 22) / 2
        : prim.kind === "wheel" ? 2.5 : 0);
      const box = {
        large: prim.kind === "box" && (right - left > 100 || bottom - top > 100),
        prim, near, left: left - pad, right: right + pad, top: top - pad, bottom: bottom + pad,
      };
      const x0 = Math.max(0, Math.floor((left - pad) / size));
      const y0 = Math.max(0, Math.floor((top - pad) / size));
      const x1 = Math.min(cols - 1, Math.floor((right + pad) / size));
      const y1 = Math.min(rows - 1, Math.floor((bottom + pad) / size));
      const opaque = (prim.alpha ?? 1) >= 0.99;
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const index = y * cols + x;
          const groups = tiles[index] || (tiles[index] = []);
          let own;
          for (const group of groups) {
            if (group.id === prim.itemId) own = group;
            else if (group.near > far + 0.00001) {
              for (const other of group.parts) {
                if (other.near <= far + 0.00001 || other.left > box.right || other.right < box.left
                  || other.top > box.bottom || other.bottom < box.top) continue;
                if (prim.needsDepth && other.prim.needsDepth) continue;
                if (!touchesLargeBox(box, other, true) || !touchesLargeBox(other, box, false)) continue;
                prim.needsDepth = other.prim.needsDepth = true;
              }
            }
          }
          if (!opaque) continue;
          if (!own) {
            own = { id: prim.itemId, near, parts: [] };
            groups.push(own);
          }
          own.near = Math.max(own.near, near);
          own.parts.push(box);
        }
      }
    }
  }

  // Screen tiles keep depth comparisons local even in a densely populated
  // factory. Existing per-model layer order is retained within each asset.
  function createOcclusionPass(camera, width, height, primitives) {
    if (primitives) markDepthCandidates(primitives, camera, width, height);
    const empty = Object.freeze([]);
    const tiles = new Map();
    let visit = 0;
    const tileSize = 24;
    const stride = Math.ceil(width / tileSize) + 1;
    function tileKeys(face) {
      const keys = [];
      const x0 = Math.max(0, Math.floor((face.minX - 1.2) / tileSize));
      const y0 = Math.max(0, Math.floor((face.minY - 1.2) / tileSize));
      const x1 = Math.min(Math.ceil(width / tileSize), Math.floor((face.maxX + 1.2) / tileSize));
      const y1 = Math.min(Math.ceil(height / tileSize), Math.floor((face.maxY + 1.2) / tileSize));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) keys.push(y * stride + x);
      }
      return keys;
    }
    function masksFor(prim) {
      if (primitives && !prim.needsDepth) return empty;
      const masks = [];
      const faces = primitiveDepthFaces(prim, camera);
      let hiddenFaces = 0;
      for (const face of faces) {
        const keys = tileKeys(face);
        const candidates = [];
        visit++;
        for (const key of keys) {
          for (const [itemId, surfaces] of tiles.get(key) || []) {
            if (itemId === prim.itemId) continue;
            for (const other of surfaces) {
              if (other.visit === visit || other.maxDepth <= face.minDepth + 0.00001) continue;
              other.visit = visit;
              if (face.maxX + 1.2 > other.minX && face.minX - 1.2 < other.maxX
                && face.maxY + 1.2 > other.minY && face.minY - 1.2 < other.maxY) candidates.push(other);
            }
          }
        }
        const faceMasks = [];
        for (const other of candidates) {
          const mask = faceOcclusion(face, other);
          const area = mask.length >= 3 ? Math.abs(signedPolygonArea(mask)) : 0;
          if (area < 0.005) continue;
          if (area >= face.paddedArea - 0.0001) {
            hiddenFaces++;
            faceMasks.length = 0;
            faceMasks.push(mask);
            break;
          }
          faceMasks.push(mask);
        }
        masks.push(...faceMasks);
        if ((prim.alpha ?? 1) >= 0.99) {
          for (const key of keys) {
            if (!tiles.has(key)) tiles.set(key, new Map());
            const tile = tiles.get(key);
            if (!tile.has(prim.itemId)) tile.set(prim.itemId, []);
            tile.get(prim.itemId).push(face);
          }
        }
      }
      masks.hidden = faces.length > 0 && hiddenFaces === faces.length;
      return masks;
    }
    return masksFor;
  }

  const TAPED_ZONE_TYPES = new Set(["work_waiting_zone", "work_done_zone", "hazard_zone"]);
  const ZONE_ALIGN_TAG_RE = /\s*\[\[align:(left|center|right)\]\]\s*/i;
  const ZONE_BG_TAG_RE = /\s*\[\[bg:(show|hide)\]\]\s*/i;

  function readZoneLabelAlign(item) {
    const explicit = String(item?.labelAlign || "").trim().toLowerCase();
    if (explicit === "left" || explicit === "center" || explicit === "right") return explicit;
    const m = ZONE_ALIGN_TAG_RE.exec(String(item?.note || ""));
    return m ? m[1].toLowerCase() : "center";
  }

  function readZoneShowBg(item) {
    if (typeof item?.showBg === "boolean") return item.showBg;
    const m = ZONE_BG_TAG_RE.exec(String(item?.note || ""));
    if (m) return m[1].toLowerCase() === "show";
    return !TAPED_ZONE_TYPES.has(item?.type);
  }

  function buildSceneGeometry(layout, camera, doorOpeningsFn) {
    shadeCache.clear();
    const primitives = [];
    const shadows = [];
    const floorPads = [];
    const labelAnchors = [];
    const doors = layout.items.filter((it) => it.type === "swing_door");
    const officeHostedDoors = new Map();
    const hostedDoorIds = new Set();
    if (typeof doorOpeningsFn === "function" && doors.length) {
      for (const candidateHost of layout.items) {
        if (candidateHost.type !== "office" && candidateHost.shape !== "room") continue;
        const matched = [];
        for (const door of doors) {
          if (hostedDoorIds.has(door.id)) continue;
          const cuts = doorOpeningsFn(candidateHost, [door]);
          if (cuts && cuts.length) {
            matched.push({ door, side: cuts[0].side });
            hostedDoorIds.add(door.id);
          }
        }
        if (matched.length) officeHostedDoors.set(candidateHost.id, matched);
      }
    }

    function emitSwingDoorPrimitives(door, opts = {}) {
      const doorXf = makeItemTransform(door);
      const dw = Math.max(80, Number(door.w) || 900);
      const dh = Math.max(80, Number(door.h) || 900);
      const doorH = clamp(Number(door.z) || 2100, 1800, 2400);
      const frameLayer = opts.frameLayer ?? 2;
      const leafLayer = opts.leafLayer ?? 2;
      const frameD = clamp(opts.wallT || 120, 100, 165);
      const jambW = clamp(dw * 0.06, 42, 58);
      const headerH = 62;
      const leafThick = 46;
      const leafH = Math.max(1200, doorH - headerH);
      const leafLen = Math.max(120, dh - frameD / 2);
      const frameY0 = dh - frameD / 2;
      const leafX0 = Math.max(jambW, dw - jambW - leafThick);

      const pushDoorBox = (x0, y0, z0, bw, bh, bz, boxOpts = {}) => {
        const x1 = x0 + Math.max(4, bw);
        const y1 = y0 + Math.max(4, bh);
        const z1 = z0 + Math.max(4, bz);
        const cornersWorld = [
          doorXf.toWorld(x0, y0, z0),
          doorXf.toWorld(x1, y0, z0),
          doorXf.toWorld(x1, y1, z0),
          doorXf.toWorld(x0, y1, z0),
          doorXf.toWorld(x0, y0, z1),
          doorXf.toWorld(x1, y0, z1),
          doorXf.toWorld(x1, y1, z1),
          doorXf.toWorld(x0, y1, z1)
        ];
        const pts = cornersWorld.map((p) => camera.project(p[0], p[1], p[2]));
        const midW = doorXf.toWorld((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
        const camMid = camera.toCam(midW[0], midW[1], midW[2]);
        primitives.push({
          kind: "box",
          itemId: door.id,
          pts,
          xf: doorXf,
          color: boxOpts.color || "#949ca6",
          topColor: boxOpts.topColor || null,
          alpha: 1,
          stroke: boxOpts.stroke ?? "rgba(42, 54, 72, 0.56)",
          strokeWidth: boxOpts.strokeWidth ?? 0.85,
          tape: false,
          wrap: false,
          window: false,
          glass: false,
          glow: null,
          waffle: false,
          vent: false,
          warning: false,
          layer: boxOpts.layer ?? frameLayer,
          sortKey: camMid.ry + camMid.rz * 0.24
        });
      };

      const quadPts = [
        doorXf.toWorld(0, 0, 2),
        doorXf.toWorld(dw, 0, 2),
        doorXf.toWorld(dw, dh, 2),
        doorXf.toWorld(0, dh, 2)
      ].map((p) => camera.project(p[0], p[1], p[2]));
      floorPads.push({
        pts: quadPts,
        fill: "rgba(37, 99, 235, 0.03)",
        stroke: "rgba(59, 130, 246, 0.34)",
        lineWidth: 1,
        dashed: true
      });

      const shiftX = doorH * 0.44;
      const shiftY = doorH * 0.30;
      const shBase = [
        doorXf.toWorld(leafX0, 0, 1),
        doorXf.toWorld(leafX0 + leafThick, 0, 1),
        doorXf.toWorld(leafX0 + leafThick, leafLen, 1),
        doorXf.toWorld(leafX0, leafLen, 1)
      ];
      const shCast = shBase.map((p) => [p[0] + shiftX, p[1] + shiftY, 1]);
      shadows.push({
        basePts: shBase.map((p) => camera.project(p[0], p[1], p[2])),
        castPts: shCast.map((p) => camera.project(p[0], p[1], p[2])),
        strength: 0.09
      });

      const first = primitives.length;
      // Door jambs, top header beam, and slim floor threshold
      pushDoorBox(0, frameY0, 0, jambW, frameD, doorH, { color: "#949ca6", topColor: "#b8c0ca", layer: frameLayer });
      pushDoorBox(dw - jambW, frameY0, 0, jambW, frameD, doorH, { color: "#949ca6", topColor: "#b8c0ca", layer: frameLayer });
      pushDoorBox(jambW, frameY0, leafH, Math.max(20, dw - jambW * 2), frameD, headerH, { color: "#949ca6", topColor: "#b8c0ca", layer: frameLayer });
      pushDoorBox(jambW, dh - frameD * 0.32, 0, Math.max(20, dw - jambW * 2), frameD * 0.64, 14, { color: "#cbd5e1", topColor: "#e2e8f0", layer: frameLayer });

      // Open wooden door leaf cleanly recessed inside the hinge jamb
      pushDoorBox(leafX0, 0, 12, leafThick, leafLen, leafH - 12, {
        color: "#d4b48c",
        topColor: "#e6caa4",
        stroke: "rgba(74, 58, 40, 0.56)",
        strokeWidth: 0.85,
        layer: leafLayer
      });
      // Metallic lever handle on both sides of the door leaf
      const handleY = clamp(leafLen * 0.14, 70, 130);
      pushDoorBox(leafX0 - 20, handleY, 940, leafThick + 40, 110, 34, {
        color: "#64748b",
        topColor: "#94a3b8",
        stroke: "rgba(30, 41, 59, 0.5)",
        strokeWidth: 0.65,
        layer: leafLayer
      });

      if (opts.useAssembly) {
        const center = camera.toCam(...doorXf.toWorld(dw / 2, dh / 2, 0));
        const key = center.ry + center.rz * 0.24;
        for (let i = first; i < primitives.length; i++) {
          const part = primitives[i];
          part.layer = part.layer + Math.atan(part.sortKey - key) / Math.PI;
          part.sortKey = key;
        }
      }
    }

    for (let itemIndex = 0; itemIndex < layout.items.length; itemIndex++) {
      const item = layout.items[itemIndex];
      // Keep a single long-axis model for conveyors saved with either footprint orientation.
      const verticalConveyor = (item.type === "uv_dryer" || item.type === "led_dryer" || item.type === "flame_treater") && item.h > item.w * 1.05;
      const model = verticalConveyor ? { ...item, w: item.h, h: item.w, angle: (Number(item.angle) || 0) + 90 } : item;
      if (verticalConveyor && item.type === "flame_treater") {
        model.flipX = item.flipY;
        model.flipY = item.flipX;
      }
      const xf = makeItemTransform(model);
      const minSize = item.type === "office_partition" || item.type === "partition" ? 20 : 80;
      const w = Math.max(minSize, Number(model.w) || 900);
      const h = Math.max(minSize, Number(model.h) || 900);
      const z = Math.max(80, Number(item.z) || 1200);
      const isVert = h > w * 1.05;
      const itemColor = item.color || "#2563EB";

      function pushBox(x0, y0, z0, bw, bh, bz, opts = {}) {
        const x1 = x0 + Math.max(4, bw);
        const y1 = y0 + Math.max(4, bh);
        const z1 = z0 + Math.max(4, bz);
        const topRise = opts.topRise ?? opts.rise ?? 0;
        const bottomRise = opts.bottomRise ?? opts.rise ?? 0;
        const frontZ = z1 - (opts.drop || 0);
        const frontBase = z0 - (opts.bottomDrop || 0);
        const inset = opts.topInset ?? 0;
        const cornersWorld = [
          xf.toWorld(x0, y0, z0),
          xf.toWorld(x1, y0, z0 + bottomRise),
          xf.toWorld(x1, y1, frontBase + bottomRise),
          xf.toWorld(x0, y1, frontBase),
          xf.toWorld(x0, y0 + inset, z1),
          xf.toWorld(x1, y0 + inset, z1 + topRise),
          xf.toWorld(x1, y1 - inset, frontZ + topRise),
          xf.toWorld(x0, y1 - inset, frontZ)
        ];
        const pts = cornersWorld.map((p) => camera.project(p[0], p[1], p[2]));
        const midW = xf.toWorld((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
        const camMid = camera.toCam(midW[0], midW[1], midW[2]);
        const sortKey = camMid.ry + camMid.rz * 0.24 + (opts.depthBias || 0);

        primitives.push({
          kind: "box",
          itemId: item.id,
          pts,
          xf,
          color: opts.color || "#cbd5e1",
          topColor: opts.topColor || null,
          alpha: opts.alpha ?? 1,
          stroke: opts.stroke ?? "rgba(42, 54, 72, 0.56)",
          strokeWidth: opts.strokeWidth ?? 0.9,
          tape: opts.tape || false,
          wrap: opts.wrap || false,
          window: opts.window || false,
          glass: opts.glass || false,
          glow: opts.glow || null,
          waffle: opts.waffle || false,
          textures: opts.textures,
          material: opts.material,
          molding: opts.molding,
          carton: opts.carton,
          vent: opts.vent || false,
          warning: opts.warning || false,
          layer: opts.layer ?? 1,
          sortKey
        });
      }

      function pushTube(localPts, radiusMm, color, opts = {}) {
        if (!Array.isArray(localPts) || localPts.length < 2) return;
        const pts = localPts.map(([lx, ly, lz]) => {
          const wp = xf.toWorld(lx, ly, lz);
          return camera.project(wp[0], wp[1], wp[2]);
        });
        let sumRy = 0;
        let sumRz = 0;
        for (const p of pts) {
          sumRy += p.ry;
          sumRz += p.rz;
        }
        const sortKey = sumRy / pts.length + (sumRz / pts.length) * 0.24 + (opts.depthBias || 0);
        primitives.push({
          kind: "tube",
          itemId: item.id,
          pts,
          fine: opts.fine,
          duct: opts.duct,
          radiusPx: Math.max(opts.fine ? 0.18 : 1.2, radiusMm * MM_SCALE),
          color: color || "#94a3b8",
          corrugated: !!opts.corrugated,
          outline: opts.outline !== false,
          layer: opts.layer ?? 1,
          sortKey
        });
      }

      function pushCoil(startLocal, endLocal, turns, coilRadiusMm, tubeRadiusMm, color, opts = {}) {
        const steps = Math.max(18, turns * (opts.segments || 8));
        const [x0, y0, z0] = startLocal;
        const [x1, y1, z1] = endLocal;
        const dx = x1 - x0;
        const dy = y1 - y0;
        const dz = z1 - z0;
        const len = Math.hypot(dx, dy, dz) || 1;
        const tx = dx / len, ty = dy / len, tz = dz / len;
        // Orthonormal basis perpendicular to coil axis
        const up = Math.abs(tz) < 0.85 ? [0, 0, 1] : [1, 0, 0];
        const ux = ty * up[2] - tz * up[1];
        const uy = tz * up[0] - tx * up[2];
        const uz = tx * up[1] - ty * up[0];
        const uLen = Math.hypot(ux, uy, uz) || 1;
        const nx = ux / uLen, ny = uy / uLen, nz = uz / uLen;
        const bx = ty * nz - tz * ny;
        const by = tz * nx - tx * nz;
        const bz = tx * ny - ty * nx;
        const pts = [];
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const ang = t * turns * Math.PI * 2;
          const sag = Math.sin(t * Math.PI) * (opts.sag || 0);
          const radius = opts.taper ? coilRadiusMm * Math.min(1, i / 4, (steps - i) / 4) : coilRadiusMm;
          const ca = Math.cos(ang) * radius;
          const sa = Math.sin(ang) * radius;
          pts.push([
            x0 + dx * t + nx * ca + bx * sa,
            y0 + dy * t + ny * ca + by * sa,
            z0 + dz * t + nz * ca + bz * sa + sag
          ]);
        }
        pushTube(pts, tubeRadiusMm, color, { ...opts, outline: true, depthBias: opts.depthBias || 1 });
      }

      function pushWheel(cx, cy, cz, radiusMm, axis = "z", color = "#334155", opts = {}) {
        const segs = opts.segments || 16;
        const pts = [];
        for (let i = 0; i <= segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          const ca = Math.cos(a) * radiusMm;
          const sa = Math.sin(a) * radiusMm;
          if (axis === "z") pts.push([cx + ca, cy + sa, cz]);
          else if (axis === "x") pts.push([cx, cy + ca, cz + sa]);
          else pts.push([cx + ca, cy, cz + sa]);
        }
        const screenPts = pts.map(([lx, ly, lz]) => {
          const wp = xf.toWorld(lx, ly, lz);
          return camera.project(wp[0], wp[1], wp[2]);
        });
        const centerW = xf.toWorld(cx, cy, cz);
        const centerP = camera.project(centerW[0], centerW[1], centerW[2]);
        const camMid = camera.toCam(centerW[0], centerW[1], centerW[2]);
        primitives.push({
          kind: "wheel",
          itemId: item.id,
          pts: screenPts,
          center: centerP,
          color,
          fill: opts.fill || null,
          spokes: opts.spokes || 0,
          rimPx: Math.max(opts.fine ? 0.28 : 1.5, (opts.rimMm || 28) * MM_SCALE),
          layer: opts.layer ?? 1,
          sortKey: camMid.ry + camMid.rz * 0.24 + (opts.depthBias || 0)
        });
      }

      // Keep parts of an assembly together. Sort by layer, then far-to-near
      // within a tier. An individual foot must never paint over the deck.
      function finishAssembly(first, px, py, pz, pw, pd) {
        const center = camera.toCam(...xf.toWorld(px + pw / 2, py + pd / 2, pz));
        const key = center.ry + center.rz * 0.24;
        for (let i = first; i < primitives.length; i++) {
          const part = primitives[i];
          part.layer = part.layer + Math.atan(part.sortKey - key) / Math.PI;
          part.sortKey = key;
        }
      }

      function pushPlasticPallet(px, py, pz, pw, pd, deckH) {
        const footW = pw * 0.15, footD = pd * 0.15;
        const skidH = deckH * 0.14, baseH = deckH * 0.79;
        const plastic = { color: "#373a40", topColor: "#474a50", stroke: "#1b1c20", strokeWidth: 0.32 };
        // Keep fork openings clear on all four sides. UV direction follows the runner axis.
        for (const y of [py, py + pd - footD]) {
          pushBox(px, y, pz, pw, footD, skidH, { ...plastic, molding: "runnerX", layer: 0 });
        }
        for (const x of [px, px + pw - footW]) {
          pushBox(x, py + footD, pz, footW, pd - 2 * footD, skidH, { ...plastic, molding: "runnerY", layer: 0 });
        }
        const xs = [px, px + (pw - footW) / 2, px + pw - footW];
        const ys = [py, py + (pd - footD) / 2, py + pd - footD];
        for (const x of xs) {
          for (const y of ys) {
            pushBox(x, y, pz + skidH, footW, footD, baseH - skidH, {
              ...plastic, molding: x !== xs[1] && y !== ys[1] ? "corner" : "foot", layer: 1
            });
          }
        }
        pushBox(px, py, pz + baseH, pw, pd, deckH - baseH, {
          ...plastic, waffle: true, molding: "deck", layer: 2
        });
      }

      function pushCylinder(cx, cy, z0, radius, length, axis = "z", opts = {}) {
        const segs = opts.segments || (opts.roll ? 24 : 10);
        const r = Math.max(opts.minRadius ?? 12, radius);
        const len = Math.max(12, length);
        const ringA = [];
        const ringB = [];
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          const ca = Math.cos(a) * r;
          const sa = Math.sin(a) * r;
          if (axis === "z") {
            ringA.push(xf.toWorld(cx + ca, cy + sa, z0));
            const taper = opts.topScale ?? 1;
            ringB.push(xf.toWorld(cx + ca * taper, cy + sa * taper, z0 + len));
          } else if (axis === "x") {
            ringA.push(xf.toWorld(cx - len / 2, cy + ca, z0 + sa));
            ringB.push(xf.toWorld(cx + len / 2, cy + ca, z0 + sa));
          } else {
            ringA.push(xf.toWorld(cx + ca, cy - len / 2, z0 + sa));
            ringB.push(xf.toWorld(cx + ca, cy + len / 2, z0 + sa));
          }
        }
        const pA = ringA.map((p) => camera.project(p[0], p[1], p[2]));
        const pB = ringB.map((p) => camera.project(p[0], p[1], p[2]));
        const midW = axis === "z"
          ? xf.toWorld(cx, cy, z0 + len / 2)
          : xf.toWorld(cx, cy, z0);
        const camMid = camera.toCam(midW[0], midW[1], midW[2]);
        primitives.push({
          kind: "cylinder",
          roll: opts.roll,
          itemId: item.id,
          pA,
          pB,
          axis,
          color: opts.color || "#94a3b8",
          stroke: opts.stroke ?? "rgba(42, 54, 72, 0.55)",
          layer: opts.layer ?? 1,
          sortKey: camMid.ry + camMid.rz * 0.24 + (opts.depthBias || 0)
        });
      }

      let layer = 0;
      function machineParts(baseHeight, material, baseWidth = 1350, baseDepth = 900) {
        const scale = Math.min(w / baseWidth, h / baseDepth, z / baseHeight);
        // Coordinates are fractions of the saved footprint and body height.
        const pt = (x, y, b) => [w * x, h * y, z * b];
        function box(x, y, b, dx, dy, dz, color, textures, drop = 0) {
          pushBox(...pt(x, y, b), w * dx, h * dy, z * dz, {
            color, textures, material, layer, drop: z * drop, strokeWidth: 0.26, stroke: "rgba(32,39,38,0.84)"
          });
        }
        function pipe(points, radius, color, corrugated = false) {
          pushTube(points, radius * scale, color, { layer, fine: true, corrugated });
        }
        function cap(x, y, b, radius, length, color, axis = "z") {
          pushCylinder(...pt(x, y, b), radius * scale, length * scale, axis, { color, layer });
        }
        return { pt, box, pipe, cap, scale };
      }

      function pushFloorQuad(x0, y0, bw, bh, opts = {}) {
        const pts = [
          xf.toWorld(x0, y0, opts.z ?? 4),
          xf.toWorld(x0 + bw, y0, opts.z ?? 4),
          xf.toWorld(x0 + bw, y0 + bh, opts.z ?? 4),
          xf.toWorld(x0, y0 + bh, opts.z ?? 4)
        ].map((p) => camera.project(p[0], p[1], p[2]));
        floorPads.push({
          itemId: item.id,
          pts,
          fill: opts.fill || "rgba(37,99,235,0.06)",
          stroke: opts.stroke || null,
          lineWidth: opts.lineWidth || 1.4,
          dashed: !!opts.dashed
        });
      }

      function pushShadowRect(x0, y0, bw, bh, heightMm, strength = 0.13, shaftScale = null) {
        // Directional shadow projection on floor z = 1mm
        const shiftX = heightMm * 0.44;
        const shiftY = heightMm * 0.30;
        const base = [
          xf.toWorld(x0, y0, 1),
          xf.toWorld(x0 + bw, y0, 1),
          xf.toWorld(x0 + bw, y0 + bh, 1),
          xf.toWorld(x0, y0 + bh, 1)
        ];
        if (shaftScale !== null) {
          const [cx, cy] = xf.toWorld(x0 + bw / 2, y0 + bh / 2, 0);
          const cast = base.map(([x, y]) => [
            cx + shiftX + (x - cx) * shaftScale,
            cy + shiftY + (y - cy) * shaftScale, 0
          ]);
          shadows.push({
            outline: pillarShadow(base, cast, camera),
            start: camera.project(cx, cy, 0),
            end: camera.project(cx + shiftX, cy + shiftY, 0),
            strength
          });
          return;
        }
        const cast = base.map((p) => [p[0] + shiftX, p[1] + shiftY, 1]);
        shadows.push({
          basePts: base.map((p) => camera.project(p[0], p[1], p[2])),
          castPts: cast.map((p) => camera.project(p[0], p[1], p[2])),
          strength
        });
      }

      function pushPalletStack(px, py, pz, pw, pd, stackH, seed) {
        const deckH = 120;
        // Seungjin dark charcoal molded plastic pallet base
        const first = primitives.length;
        pushPlasticPallet(px, py, pz, pw, pd, deckH);
        const wrapped = seeded(seed * 7.3) > 0.76;
        const boxW = pw * 0.46;
        const boxD = pd * 0.46;
        const gapX = pw * 0.04;
        const gapY = pd * 0.04;
        const layers = stackH > 720 ? 2 : 1;
        const boxH = (stackH - deckH) / layers;
        if (wrapped) {
          pushBox(px + pw * 0.04, py + pd * 0.04, pz + deckH, pw * 0.92, pd * 0.92, stackH - deckH, {
            color: "#e6ecf2",
            topColor: "#f6f8fb",
            wrap: true, layer: 3,
            strokeWidth: 0.7
          });
          finishAssembly(first, px, py, pz, pw, pd);
          return;
        }
        for (let lv = 0; lv < layers; lv++) {
          const zBase = pz + deckH + lv * boxH;
          for (let gx = 0; gx < 2; gx++) {
            for (let gy = 0; gy < 2; gy++) {
              const s = seeded(seed + lv * 13 + gx * 3 + gy * 5);
              if (lv === layers - 1 && s < 0.14) continue;
              const tone = s > 0.5 ? "#d2b086" : "#c8a477";
              pushBox(
                px + gapX + gx * (boxW + gapX * 0.6),
                py + gapY + gy * (boxD + gapY * 0.6),
                zBase,
                boxW,
                boxD,
                boxH * 0.96,
                { color: tone, topColor: "#dec09a", tape: true, strokeWidth: 0.68, layer: 3 + lv }
              );
            }
          }
        }
        finishAssembly(first, px, py, pz, pw, pd);
      }

      function pushPalletJack(jx, jy, scaleMm = 1) {
        const s = scaleMm;
        // Twin bright yellow forks
        pushBox(jx, jy, 35, 160 * s, 960 * s, 60, { color: "#f5b82e", topColor: "#fcd34d", strokeWidth: 0.7 });
        pushBox(jx + 330 * s, jy, 35, 160 * s, 960 * s, 60, { color: "#f5b82e", topColor: "#fcd34d", strokeWidth: 0.7 });
        // Rear hydraulic body
        pushBox(jx - 10 * s, jy + 920 * s, 40, 510 * s, 260 * s, 320, { color: "#eab308", topColor: "#facc15", strokeWidth: 0.75 });
        // Black hydraulic cylinder + steering handle
        pushCylinder(jx + 245 * s, jy + 1040 * s, 280, 55 * s, 260, "z", { color: "#334155" });
        pushBox(jx + 220 * s, jy + 1020 * s, 500, 50 * s, 50 * s, 680, { color: "#1e293b", strokeWidth: 0.7 });
        pushBox(jx + 110 * s, jy + 1005 * s, 1140, 270 * s, 75 * s, 55, { color: "#1e293b", strokeWidth: 0.7 });
      }

      // ---- Model builders by asset type ----
      let labelX = w / 2, labelY = h / 2, labelZ = z + 150;

      if (item.type === "swing_door") {
        if (!hostedDoorIds.has(item.id)) {
          emitSwingDoorPrimitives(item, { frameLayer: 2, leafLayer: 2, useAssembly: true });
        }
        // Hosted geometry belongs to the room. Keep a distinct label and hit area for the door.
        labelY = h;
      } else if (item.type === "office" || item.shape === "room") {
        const wallT = clamp(Math.min(w, h) * 0.042, 110, 170);
        const wallH = clamp(z, 2200, 3200);
        const openings = typeof doorOpeningsFn === "function" ? doorOpeningsFn(item, doors) : [];
        const wallCol = "#e3e1da";
        const wallTop = "#f3f2ee";

        pushShadowRect(0, 0, w, h, wallH * 0.9, 0.14);
        const roomFloorFill = item.type === "custom_zone" && !readZoneShowBg(item) ? null : "#eef1f5";
        pushFloorQuad(wallT * 0.5, wallT * 0.5, w - wallT, h - wallT, { fill: roomFloorFill, stroke: "#cbd5e1", lineWidth: 1 });

        const depthOf = (lx, ly, lz = 0) => {
          const c = camera.toCam(...xf.toWorld(lx, ly, lz));
          return c.ry + c.rz * 0.24;
        };
        const bottomIsNear = depthOf(w / 2, h - wallT / 2) >= depthOf(w / 2, wallT / 2);
        const rightIsNear = depthOf(w - wallT / 2, h / 2) >= depthOf(wallT / 2, h / 2);

        function addWallSegments(side, totalLen, minStart, maxEnd, makeSeg) {
          const cuts = openings.filter((o) => o.side === side).sort((a, b) => a.from - b.from);
          let cursor = 0;
          const spans = [];
          for (const cut of cuts) {
            if (cut.from > cursor + 0.01) spans.push([cursor, cut.from]);
            cursor = Math.max(cursor, cut.to);
          }
          if (cursor < 0.99) spans.push([cursor, 1]);
          if (!spans.length) spans.push([0, 1]);
          for (const [a, b] of spans) {
            const s0 = Math.max(minStart, a * totalLen);
            const s1 = Math.min(maxEnd, b * totalLen);
            if (s1 - s0 >= 20) makeSeg(s0, s1 - s0);
          }
        }

        const officeFirst = primitives.length;
        const topLayer = bottomIsNear ? 1 : 30;
        const bottomLayer = bottomIsNear ? 30 : 1;
        const leftLayer = rightIsNear ? 1 : 30;
        const rightLayer = rightIsNear ? 30 : 1;

        // 4 clean solid walls (no windows or glass facade); left/right inset by wallT to avoid corner overlap
        const doorHeaderZ = clamp(2100, 1800, wallH);
        const addDoorHeaders = (side, totalLen, minStart, maxEnd, makeHeader) => {
          if (wallH <= doorHeaderZ + 40) return;
          const cuts = openings.filter((o) => o.side === side);
          for (const cut of cuts) {
            const s0 = Math.max(minStart, cut.from * totalLen);
            const s1 = Math.min(maxEnd, cut.to * totalLen);
            if (s1 - s0 >= 20) makeHeader(s0, s1 - s0);
          }
        };
        addWallSegments("top", w, 0, w, (start, len) => {
          pushBox(start, 0, 0, len, wallT, wallH, { color: wallCol, topColor: wallTop, layer: topLayer });
        });
        addDoorHeaders("top", w, 0, w, (start, len) => {
          pushBox(start, 0, doorHeaderZ, len, wallT, wallH - doorHeaderZ, { color: wallCol, topColor: wallTop, layer: topLayer });
        });
        addWallSegments("bottom", w, 0, w, (start, len) => {
          pushBox(start, h - wallT, 0, len, wallT, wallH, { color: wallCol, topColor: wallTop, layer: bottomLayer });
        });
        addDoorHeaders("bottom", w, 0, w, (start, len) => {
          pushBox(start, h - wallT, doorHeaderZ, len, wallT, wallH - doorHeaderZ, { color: wallCol, topColor: wallTop, layer: bottomLayer });
        });
        addWallSegments("left", h, wallT, h - wallT, (start, len) => {
          pushBox(0, start, 0, wallT, len, wallH, { color: wallCol, topColor: wallTop, layer: leftLayer });
        });
        addDoorHeaders("left", h, wallT, h - wallT, (start, len) => {
          pushBox(0, start, doorHeaderZ, wallT, len, wallH - doorHeaderZ, { color: wallCol, topColor: wallTop, layer: leftLayer });
        });
        addWallSegments("right", h, wallT, h - wallT, (start, len) => {
          pushBox(w - wallT, start, 0, wallT, len, wallH, { color: wallCol, topColor: wallTop, layer: rightLayer });
        });
        addDoorHeaders("right", h, wallT, h - wallT, (start, len) => {
          pushBox(w - wallT, start, doorHeaderZ, wallT, len, wallH - doorHeaderZ, { color: wallCol, topColor: wallTop, layer: rightLayer });
        });

        // Hosted swing doors attached to this office: strictly layered with their host wall & interior
        const attachedDoors = officeHostedDoors.get(item.id) || [];
        if (attachedDoors.length) {
          const rad = ((Number(model.angle) || 0) * Math.PI) / 180;
          const cosA = Math.cos(rad);
          const sinA = Math.sin(rad);
          const offBox = {
            w: Math.ceil(w * Math.abs(cosA) + h * Math.abs(sinA) - 1e-8),
            h: Math.ceil(w * Math.abs(sinA) + h * Math.abs(cosA) - 1e-8)
          };
          const offCx = (Number(model.x) || 0) + offBox.w / 2;
          const offCy = (Number(model.y) || 0) + offBox.h / 2;

          for (const { door, side } of attachedDoors) {
            const dXf = makeItemTransform(door);
            const dW = Math.max(80, Number(door.w) || 900);
            const dH = Math.max(80, Number(door.h) || 900);
            const leafMidW = dXf.toWorld(dW - 40, dH * 0.45, 0);
            const relX = leafMidW[0] - offCx;
            const relY = leafMidW[1] - offCy;
            const locX = (relX * cosA + relY * sinA) * (model.flipX ? -1 : 1) + w / 2;
            const locY = (-relX * sinA + relY * cosA) * (model.flipY ? -1 : 1) + h / 2;
            const isInward = locX >= -10 && locX <= w + 10 && locY >= -10 && locY <= h + 10;
            const sideIsNear = (side === "bottom" && bottomIsNear)
              || (side === "top" && !bottomIsNear)
              || (side === "right" && rightIsNear)
              || (side === "left" && !rightIsNear);
            const frameLayer = sideIsNear ? 30 : 1;
            const leafLayer = sideIsNear ? (isInward ? 28 : 32) : (isInward ? 3 : -1);
            emitSwingDoorPrimitives(door, { wallT, frameLayer, leafLayer, useAssembly: false });
          }
        }

        // Interior Office Furniture (strictly layered back-to-front between far walls and near walls)
        const innerW = w - wallT * 2;
        const innerH = h - wallT * 2;
        if (innerW >= 1800 && innerH >= 1600) {
          // Whiteboard on right interior wall (only rendered when right wall is a far wall facing into the camera)
          if (!rightIsNear && innerH >= 1700) {
            const wbLen = Math.min(1300, innerH * 0.42);
            const wbY = wallT + (innerH - wbLen) / 2;
            pushBox(w - wallT - 38, wbY, 1100, 34, wbLen, 820, {
              color: "#ffffff",
              topColor: "#f8fafc",
              stroke: "#94a3b8",
              layer: 2
            });
          }

          const furnitureUnits = [];
          // Filing cabinet against back-right corner (with clear margin from walls)
          const cabW = 460;
          const cabD = Math.min(820, innerH * 0.32);
          const cabX = w - wallT - cabW - 80;
          const cabY = wallT + 140;
          furnitureUnits.push({
            depth: depthOf(cabX + cabW / 2, cabY + cabD / 2, 0),
            draw: (baseLayer) => {
              pushBox(cabX, cabY, 0, cabW, cabD, 1750, { color: "#cbd5e1", topColor: "#e2e8f0", layer: baseLayer });
            }
          });

          const availDeskW = innerW - cabW - 440;
          const deskCols = availDeskW >= 2400 ? 2 : 1;
          const deskGap = 180;
          const deskW = clamp(Math.floor((availDeskW - deskGap * (deskCols - 1)) / deskCols), 900, 1320);
          const deskD = clamp(Math.floor(innerH * 0.26), 560, 720);
          const chairD = 380;
          const chairGap = 90;
          const groupH = deskD + chairGap + chairD;
          const deskY = clamp(
            Math.round(wallT + (innerH - groupH) * 0.45),
            wallT + 160,
            Math.max(wallT + 160, h - wallT - groupH - 140)
          );

          for (let d = 0; d < deskCols; d++) {
            const dx = wallT + 200 + d * (deskW + deskGap);
            // Desk + monitor + keyboard as a single cleanly layered unit (legs < tabletop < monitor/keyboard)
            furnitureUnits.push({
              depth: depthOf(dx + deskW / 2, deskY + deskD / 2, 0),
              draw: (baseLayer) => {
                // Pedestals stop cleanly at z=700 (underside of tabletop) — zero overlap
                pushBox(dx, deskY + 20, 0, 80, deskD - 40, 700, { color: "#94a3b8", topColor: "#cbd5e1", layer: baseLayer });
                pushBox(dx + deskW - 80, deskY + 20, 0, 80, deskD - 40, 700, { color: "#94a3b8", topColor: "#cbd5e1", layer: baseLayer });
                // Tabletop z=700..755
                pushBox(dx, deskY, 700, deskW, deskD, 55, { color: "#e8ecf2", topColor: "#f8fafc", layer: baseLayer + 1 });
                // Monitor stand + slim monitor screen + keyboard sitting cleanly on z=755
                const monW = Math.min(540, deskW * 0.42);
                const monX = dx + (deskW - monW) / 2;
                const monY = deskY + deskD * 0.22;
                pushBox(dx + deskW / 2 - 48, monY - 12, 755, 96, 72, 65, { color: "#475569", topColor: "#64748b", layer: baseLayer + 2 });
                pushBox(monX, monY, 820, monW, 44, 310, { color: "#1e293b", topColor: "#334155", layer: baseLayer + 2 });
                pushBox(dx + deskW * 0.30, deskY + deskD * 0.60, 755, deskW * 0.40, 125, 22, { color: "#475569", topColor: "#64748b", layer: baseLayer + 2 });
              }
            });

            // Office chair as a separate cleanly layered unit (base < seat < backrest)
            const chW = 400;
            const chX = dx + (deskW - chW) / 2;
            const chY = deskY + deskD + chairGap;
            furnitureUnits.push({
              depth: depthOf(chX + chW / 2, chY + chairD / 2, 0),
              draw: (baseLayer) => {
                pushBox(chX + 120, chY + 110, 0, 160, 160, 420, { color: "#475569", topColor: "#64748b", layer: baseLayer });
                pushBox(chX, chY, 420, chW, chairD - 50, 60, { color: "#334155", topColor: "#475569", layer: baseLayer + 1 });
                pushBox(chX + 20, chY + chairD - 55, 480, chW - 40, 60, 410, { color: "#334155", topColor: "#475569", layer: baseLayer + 2 });
              }
            });
          }

          // Sort furniture units strictly back-to-front so nearer desks/chairs never clip behind farther ones
          furnitureUnits.sort((a, b) => a.depth - b.depth);
          furnitureUnits.forEach((unit, idx) => {
            unit.draw(4 + idx * 4);
          });
        }

        finishAssembly(officeFirst, 0, 0, 0, w, h);
        labelZ = wallH + 130;
      } else if (item.type === "silk_printer") {
        const first = primitives.length;
        const lime = "#9ac95f", green = "#71984d", teal = "#367885";
        const steel = "#c6cbd0", iron = "#636974", hose = "#ba4546";
        const uv = SILK_UV;
        const front = camera.rotateNormal(...xf.dirWorld(0, 1, 0))[1];
        const near = front >= 0;
        const { pt, box, pipe, cap, scale } = machineParts(1500, silk);
        pushShadowRect(0, 0, w, h, z * 1.12, 0.14);
        for (const x of [0.09, 0.90]) {
          for (const y of [0.1, 0.50]) cap(x, y, 0.031, 46, 48, "#a94446", "x");
        }
        for (const x of [0.4, 0.9]) {
          cap(x, 0.86, 0, 37, 13, iron);
          pipe([pt(x, 0.86, 0.01), pt(x, 0.86, 0.09)], 10, steel);
        }

        // At the rear the cabinet hides the lower front-mounted mechanisms.
        layer = near ? 1 : 8.5;
        box(0.025, 0.04, 0.06, 0.95, 0.53, 0.53, teal, {
          left: uv.side, right: uv.side, front: uv.front
        });
        if (!near) {
          layer++;
          for (const x of [0.055, 0.52]) box(x, 0.032, 0.09, 0.425, 0.012, 0.46, green, { back: uv.hatch });
        }
        layer = 2;
        box(0.36, 0.57, 0.065, 0.3, 0.32, 0.315, green, { front: uv.hatch });
        box(0.655, 0.57, 0.065, 0.296, 0.346, 0.263, green, { front: uv.door });
        layer++;
        box(0.655, 0.57, 0.328, 0.296, 0.346, 0.117, green, { top: uv.panel }, 0.1);
        box(0.348, 0.605, 0.072, 0.047, 0.307, 0.31, lime);
        box(0.326, 0.735, 0.205, 0.055, 0.085, 0.117, iron);
        pipe([pt(0.354, 0.816, 0.241), pt(0.303, 0.82, 0.236), pt(0.285, 0.82, 0.211),
          pt(0.29, 0.82, 0.191), pt(0.32, 0.82, 0.181), pt(0.356, 0.82, 0.184)], 6, "#393e42");
        pipe([pt(0.55, 0.81, 0.098), pt(0.55, 0.81, 0.375)], 14, steel);
        layer++;
        box(0.33, 0.63, 0.367, 0.265, 0.23, 0.05, steel);
        pipe([pt(0.44, 0.72, 0.385), pt(0.44, 0.983, 0.385)], 19, "#ceb375");
        cap(0.44, 0.908, 0.385, 43, 58, steel, "y");
        pipe([pt(0.55, 0.665, 0.388), pt(0.55, 0.97, 0.388)], 13, steel);

        // Linear slide, adjustable stops and enamelled end guards.
        layer = 10;
        box(0.035, 0.055, 0.59, 0.93, 0.48, 0.054, green);
        box(0.065, 0.124, 0.64, 0.875, 0.152, 0.08, "#b69c76");
        for (const y of [0.31, 0.47]) pipe([pt(0.04, y, 0.692), pt(0.96, y, 0.692)], 20, steel);
        for (const x of [0.025, 0.76]) {
          layer = 11;
          box(x, 0.15, 0.591, 0.215, 0.42, 0.138, lime);
          layer++;
          box(x, 0.279, 0.729, 0.215, 0.28, 0.019, teal, { top: uv.cover });
          layer++;
          for (const y of [0.31, 0.51]) cap(x + (x < 0.5 ? 0.028 : 0.187), y, 0.749, 13, 10, iron);
          if (near) {
            for (const offset of [0.028, 0.188]) cap(x + offset, 0.573, 0.642, 15, 16, "#beaa70", "y");
          }
        }
        layer = 11;
        box(0.245, 0.235, 0.709, 0.51, 0.124, 0.04, lime);
        box(0.245, 0.51, 0.618, 0.51, 0.06, 0.046, steel, { front: uv.rail });
        layer++;
        for (const x of [0.425, 0.575]) box(x, 0.219, 0.746, 0.023, 0.17, 0.072, lime);
        box(0.45, 0.234, 0.745, 0.125, 0.132, 0.075, steel);
        pipe([pt(0.345, 0.3, 0.788), pt(0.65, 0.3, 0.788)], 11, iron);
        pipe([pt(0.505, 0.3, 0.817), pt(0.505, 0.3, 0.851), pt(0.604, 0.3, 0.863)], 9, steel);

        // Screen, clamps and squeegee on the operator side.
        layer = near ? 14 : 5;
        box(0.271, 0.599, 0.478, 0.479, 0.387, 0.029, steel);
        layer++;
        box(0.292, 0.62, 0.507, 0.437, 0.343, 0.007, "#b18a56");
        layer++;
        box(0.307, 0.641, 0.514, 0.407, 0.301, 0.005, "#bf4e58", { top: uv.mesh });
        layer++;
        for (const x of [0.275, 0.746]) {
          box(x - 0.019, 0.53, 0.571, 0.038, 0.414, 0.052, steel, { left: uv.rail, right: uv.rail });
          for (const y of [0.68, 0.887]) {
            box(x - 0.023, y - 0.026, 0.503, 0.046, 0.052, 0.074, iron);
            pipe([pt(x, y, 0.586), pt(x, y, 0.656)], 9, iron);
            cap(x, y, 0.65, 19, 19, steel);
          }
          cap(x, 0.953, 0.595, 21, 30, iron, "y");
        }
        layer = near ? 18 : 13;
        pipe([pt(0.51, 0.364, 0.78), pt(0.51, 0.739, 0.78)], 19, steel);
        box(0.489, 0.696, 0.603, 0.042, 0.048, 0.278, iron);
        box(0.461, 0.739, 0.601, 0.098, 0.082, 0.091, steel);
        for (const x of [0.48, 0.54]) pipe([pt(x, 0.785, 0.688), pt(x, 0.785, 0.771)], 9, iron);
        cap(0.51, 0.785, 0.761, 34, 23, iron);
        cap(0.51, 0.785, 0.776, 25, 26, steel);
        pipe([pt(0.51, 0.78, 0.61), pt(0.51, 0.857, 0.548)], 19, iron);
        box(0.441, 0.804, 0.535, 0.14, 0.06, 0.047, steel, null, 0.029);
        box(0.445, 0.85, 0.519, 0.132, 0.029, 0.02, "#33558b");

        // The first and last points of the coil meet the inlet and curved hose.
        layer = 19;
        const start = pt(0.104, 0.153, 0.777), end = pt(0.285, 0.153, 1.119);
        const coilRadius = 31 * scale;
        pipe([pt(0.104, 0.153, 0.733), start], 7, hose);
        pushCoil(start, end, 9, coilRadius, 7 * scale, hose, { layer, fine: true, taper: true });
        const curve = [];
        for (let i = 0; i <= 28; i++) {
          const a = Math.PI * i / 56;
          curve.push(pt(0.285 + 0.249 * Math.sin(a), 0.153 + 0.57 * i / 28,
            0.836 + 0.283 * Math.cos(a) + 0.197 * Math.sin(2 * a)));
        }
        pipe(curve, 8, hose);

        // Bent green light frame, with the lamp suspended under the crossbar.
        layer = near ? 20 : 24;
        const bends = [];
        for (const x of [0.04, 0.96]) {
          const arm = [pt(x, 0.185, 0.73)];
          for (let i = 0; i <= 8; i++) {
            const a = i * Math.PI / 16;
            arm.push(pt(x, 0.255 - 0.07 * Math.cos(a), 1.345 + 0.045 * Math.sin(a)));
          }
          arm.push(pt(x, 0.58, 1.39));
          pipe(arm, 19, lime);
          const bend = [arm[arm.length - 1]];
          for (let i = 0; i <= 8; i++) {
            const a = i * Math.PI / 16;
            bend.push(pt(x + (x < 0.5 ? 1 : -1) * 0.05 * (1 - Math.cos(a)), 0.68 + 0.075 * Math.sin(a), 1.39));
          }
          bends.push(bend);
        }
        layer = 21;
        box(0.011, 0.683, 1.316, 0.978, 0.145, 0.054, "#e2e8ec", { front: uv.lamp, back: uv.lamp });
        layer++;
        pipe([...bends[0], ...bends[1].reverse()], 19, lime);
        layer++;
        for (const x of [0.19, 0.803]) box(x, 0.725, 1.369, 0.023, 0.064, 0.04, steel);
        finishAssembly(first, 0, 0, 0, w, h);
        labelZ = z * 1.44 + 120;
      } else if (item.type === "flame_treater") {
        const first = primitives.length;
        const { pt, box, pipe, cap, scale } = machineParts(1400, flame, 2730);
        const front = camera.rotateNormal(...xf.dirWorld(0, 1, 0))[1] >= 0;
        const left = camera.rotateNormal(...xf.dirWorld(-1, 0, 0))[1] >= 0;
        const uv = FLAME_UV, sage = "#5d816a", steel = "#bec3c6", ink = "#39393c";
        const brass = "#b39768", belt = 0.65, base = 0.478;
        const radius = Math.min(z * (belt - base) / 2, w * 0.047);
        const end = radius / w, axisZ = belt - radius / z;
        pushShadowRect(0.105 * w, 0.14 * h, 0.716 * w, 0.654 * h, base * z, 0.13);
        pushShadowRect(0, 0.162 * h, w, 0.585 * h, belt * z, 0.085);

        // Two pairs of recessed wheels and the projecting green plinth.
        layer = 4;
        for (const x of [0.125, 0.802]) {
          for (const y of [0.176, 0.752]) {
            cap(x, y, 0, 34, 15, ink);
            pipe([pt(x, y, 0.009), pt(x, y, 0.063)], 11, steel);
            const wheelX = x < 0.5 ? x + 0.051 : x - 0.051;
            cap(wheelX, y, 0.034, 48, 40, ink, "y");
            cap(wheelX, y, 0.034, 26, 47, steel, "y");
          }
        }
        layer++;
        box(0.105, 0.14, 0.059, 0.716, 0.654, 0.04, sage);
        layer++;
        box(0.121, 0.169, 0.099, 0.686, 0.59, base - 0.099, sage);
        layer = front ? 7 : 4;
        for (const [x, door] of [[0.249, uv.leftDoor], [0.454, uv.rightDoor]]) {
          box(x, 0.758, 0.104, 0.205, 0.009, 0.267, sage, {front:door});
        }
        layer = front ? 8 : 3;
        for (const x of [0.429, 0.464]) {
          box(x, 0.767, 0.193, 0.014, 0.008, 0.067, steel);
          box(x + 0.004, 0.775, 0.204, 0.006, 0.006, 0.045, ink);
        }
        for (const x of [0.242, 0.652]) {
          for (const b of [0.122, 0.327]) box(x, 0.766, b, 0.014, 0.014, 0.034, steel);
        }
        layer = left ? 9 : 3;
        box(0.118, 0.177, 0.105, 0.004, 0.567, 0.255, sage);
        layer = left ? 10 : 2;
        box(0.114, 0.21, 0.261, 0.005, 0.196, 0.092, sage);
        box(0.113, 0.281, 0.2, 0.006, 0.055, 0.056, brass, {left:uv.arrow});
        box(0.117, 0.251, 0.362, 0.006, 0.355, 0.114, ink);
        box(0.092, 0.501, 0.19, 0.026, 0.089, 0.072, steel);
        cap(0.105, 0.545, 0.112, 23, 115, brass);
        cap(0.105, 0.545, 0.263, 21, 42, ink);
        cap(0.105, 0.6, 0.227, 21, 32, "#e2e0d7", "y");
        pipe([pt(0.097, 0.54, 0.223), pt(0.073, 0.53, 0.208), pt(0.054, 0.491, 0.191),
          pt(0.046, 0.439, 0.176), pt(0.047, 0.364, 0.165), pt(0.057, 0.305, 0.161),
          pt(0.075, 0.276, 0.168), pt(0.121, 0.259, 0.182)], 8, brass);

        // The top of the wedge carries the entire sloping instrument panel.
        layer = front ? 10 : 2;
        box(0.253, 0.744, 0.318, 0.41, 0.206, 0.151, ink, {top:uv.console}, 0.124);

        // Rounded steel returns are tangent to the top of the perforated slats.
        layer = 12;
        box(end, 0.213, base, 1 - 2 * end, 0.481, belt - base - 0.009, ink);
        layer = 14;
        const slatCount = 32, pitch = (1 - 2 * end) / slatCount;
        for (let i = 0; i < slatCount; i++) {
          box(end + pitch * i, 0.213, belt - 0.009, pitch, 0.481, 0.009, "#bcb8ad", {top:uv.slat});
        }
        for (const x of [end, 1 - end]) {
          const near = (x < 0.5) === left;
          pushCylinder(...pt(x, 0.4535, axisZ), radius, 0.481 * h, "y", {
            color:"#bbb9b0", layer:near ? 15 : 13, segments:24, minRadius:1
          });
          // Continue the visible joints around the return drum.
          if (near) {
            layer = 16;
            const sign = x < 0.5 ? -1 : 1;
            const along = camera.rotateNormal(...xf.dirWorld(sign, 0, 0))[1];
            for (let i = 0; i < 5; i++) {
              const angle = i * Math.PI / 5;
              if (Math.sin(angle) * along * camera.sinT + Math.cos(angle) * camera.cosT <= 0) continue;
              const sx = x * w + sign * Math.sin(angle) * radius;
              const sz = axisZ * z + Math.cos(angle) * radius;
              pipe([[sx, 0.213 * h, sz], [sx, 0.694 * h, sz]], 2, "#54514b");
            }
          }
        }
        for (const y of [0.161, 0.694]) {
          const near = (y > 0.5) === front;
          const rail = near ? 17 : 11;
          layer = rail;
          box(end, y, base, 1 - 2 * end, 0.052, belt - base, steel);
          for (const x of [end, 1 - end]) {
            pushCylinder(...pt(x, y + 0.026, axisZ), radius, 0.052 * h, "y", {
              color:"#c6cdd0", layer:rail+((x < 0.5) === left ? 0.3 : -0.3), segments:24, minRadius:1
            });
          }
          layer = near ? rail + 1 : rail - 1;
          const outer = y < 0.5 ? y - 0.004 : y + 0.052;
          box(end, outer, base + 0.028, 1 - 2 * end, 0.005, belt - base - 0.056, "#a5a8aa");
          for (const x of [end, 1 - end]) {
            pushCylinder(...pt(x, outer, axisZ), radius * 0.67, 0.008 * h, "y", {
              color:"#9da4a6", layer, segments:20, minRadius:1
            });
          }
          for (const x of [0.068, 0.935]) {
            for (const b of [base + 0.051, belt - 0.051]) cap(x, outer, b, 7, 14, ink, "y");
          }
        }
        layer = front ? 19 : 9;
        for (const x of [0.372, 0.663]) {
          cap(x, 0.782, 0.553, 13, 75, ink, "y");
          cap(x, 0.817, 0.553, 31, 21, steel, "y");
        }
        for (let i = 0; i < 3; i++) box(0.685 + i * 0.01, 0.704, 0.622, 0.004, 0.051, 0.032, "#704a41");

        // Interleaved tapered holders and short locating pins on the centreline.
        const holders = 10;
        for (let i = 0; i < holders; i++) {
          const x = 0.081 + i * 0.093;
          const tier = 23 + (left ? holders - i : i) * 0.1;
          const spindle = (b, r, height, taper, color) => pushCylinder(...pt(x, 0.452, b),
            r * scale, height * z, "z", {color, layer:tier + b, topScale:taper, minRadius:1, segments:12});
          spindle(belt, 25, 0.012, 1, ink);
          spindle(belt + 0.012, 23, 0.074, 0.77, "#a7afb3");
          spindle(belt + 0.044, 21, 0.005, 1, "#898e92");
          if ([0, 2, 3, 5, 7, 8].includes(i)) {
            spindle(belt + 0.078, 24, 0.012, 1, "#725939");
            spindle(belt + 0.09, 23, 0.063, 0.74, brass);
            spindle(belt + 0.153, 9, 0.003, 1, ink);
          } else spindle(belt + 0.085, 8, 0.003, 1, ink);
          if (i < holders - 1) {
            layer = tier;
            cap(x + 0.0465, 0.452, belt, 13, 12, ink);
            cap(x + 0.0465, 0.452, belt + 0.006, 7, 34, steel);
          }
        }

        // The wire follows the common tangents of three equal grooved pulleys.
        // Work in millimetres so the bends stay circular on resized equipment.
        const guides = [[0.277, 0.342], [0.418, 0.202], [0.557, 0.342]];
        const groove = 46, wireRadius = 6;
        const wrapRadius = (groove + wireRadius) * scale;
        const wireZ = belt * z + 26 * scale;
        const centres = guides.map(([x, y]) => [x * w, y * h]);
        const normals = centres.map(([x, y], i) => {
          const [nx, ny] = centres[(i + 1) % centres.length];
          return Math.atan2(x - nx, ny - y);
        });
        const wirePoint = (i, angle) => [
          centres[i][0] + wrapRadius * Math.cos(angle),
          centres[i][1] + wrapRadius * Math.sin(angle), wireZ
        ];
        const guideLayer = front ? 20 : 30;
        const wire = (points, near) => {
          layer = guideLayer + (near ? 1 : -1);
          pipe(points, wireRadius, "#39785a");
        };
        guides.forEach(([x, y], i) => {
          const next = (i + 1) % guides.length;
          const a = normals[i];
          wire([wirePoint(i, a), wirePoint(next, a)], (i === 2) === front);
          const start = normals[(i + guides.length - 1) % guides.length];
          const sweep = (a - start + 2 * Math.PI) % (2 * Math.PI);
          const steps = Math.ceil(sweep / (Math.PI / 16));
          // Split the wrap where it passes behind the wheel, including mirrored views.
          let arc = [wirePoint(i, start)], near;
          for (let k = 1; k <= steps; k++) {
            const mid = start + sweep * (k - 0.5) / steps;
            const visible = camera.rotateNormal(...xf.dirWorld(Math.cos(mid), Math.sin(mid), 0))[1] >= 0;
            if (k > 1 && visible !== near) {
              wire(arc, near);
              arc = [arc[arc.length - 1]];
            }
            near = visible;
            arc.push(wirePoint(i, start + sweep * k / steps));
          }
          wire(arc, near);
          const rim = (offset, radius, height, color, level) => {
            pushCylinder(x * w, y * h, wireZ + offset * scale, radius * scale, height * scale, "z",
              { color, layer:guideLayer + level, minRadius:1, segments:20 });
          };
          rim(-22, 54, 14, "#354b74", -0.4);
          rim(-8, groove, 16, "#253c56", 0);
          rim(8, 54, 14, "#5476ad", 0.4);
          rim(22, 26, 19, steel, 1.2);
          layer = guideLayer + 1.6;
          if (i !== 1) {
            pipe([pt(x, 0.191, belt), pt(x, 0.191, 0.711)], 17, steel);
            pipe([[x * w, y * h, wireZ + 35 * scale], pt(x, y, 0.711)], 12, steel);
            box(x - 0.013, 0.157, 0.704, 0.026, 0.22, 0.015, steel);
            cap(x, 0.191, 0.719, 11, 12, ink);
          }
          cap(x, y, i === 1 ? belt + 67 * scale / z : 0.719, 10, 12, ink);
        });

        // A bronze outlet hangs from each crossbar. The narrow face points
        // towards the row of holders, with the wire passing under the lip.
        const stations = [0.337, 0.523];
        const barZ = 0.771, valveZ = barZ - 0.005;
        for (const x of stations) {
          layer = front ? 22 : 30;
          pushBox(...pt(x - 0.009, 0.295, 0.686), 0.018 * w, 0.081 * h, 0.227 * z, {
            color:"#886d4b", textures:{front:uv.tower}, material:flame, layer,
            topInset:0.021 * h, strokeWidth:0.26, stroke:"#433829"
          });
          box(x - 0.008, 0.313, 0.913, 0.016, 0.046, 0.018, brass);
          pipe([pt(x, 0.336, 0.924), pt(x, 0.336, 0.994), pt(x, 0.395, 0.994)], 6, ink);
          layer = front ? 23 : 29;
          box(x - 0.006, 0.373, 0.689, 0.012, 0.006, 0.029, "#30291f");
          cap(x, 0.372, barZ, 20, 31, brass, "y");
          pipe([pt(x, 0.377, barZ), pt(x, 0.452, barZ)], 12, steel);
          layer = front ? 29 : 21;
          pipe([pt(x, 0.452, barZ), pt(x, 0.729, barZ)], 12, steel);
          box(x - 0.013, 0.641, belt, 0.026, 0.144, 0.012, steel);
          pipe([pt(x, 0.732, belt + 0.012), pt(x, 0.732, 0.849)], 11, steel);
          box(x - 0.019, 0.681, barZ - 0.014, 0.04, 0.102, 0.028, steel);
          // Stepped brass fittings run continuously from the clamp to the hose.
          layer = front ? 30 : 20;
          pipe([pt(x + 0.011, 0.766, valveZ), pt(x + 0.011, 0.853, valveZ)], 12, "#827662");
          box(x + 0.004, 0.832, valveZ - 0.013, 0.016, 0.042, 0.026, "#c8a15e");
          pipe([pt(x + 0.02, 0.853, valveZ), pt(x + 0.052, 0.853, valveZ)], 15, "#c8a15e");
          pipe([pt(x + 0.052, 0.853, valveZ), pt(x + 0.071, 0.853, valveZ)], 7, "#dcbb80");
          for (const offset of [0.023, 0.041, 0.049]) {
            cap(x + offset, 0.853, valveZ, 19, 14, "#987342", "x");
          }
          for (const offset of [0.014, 0.033]) {
            pipe([pt(x + offset, 0.853, valveZ), pt(x + offset, 0.853, valveZ + 0.03)], 10, brass);
            cap(x + offset, 0.853, valveZ + 0.024, 17, 14, "#435a78");
          }
        }
        layer = front ? 31 : 1;
        for (const [offset, color] of [[0, "#b26651"], [0.007, "#526d92"]]) {
          pipe([pt(stations[0] + 0.071, 0.853, valveZ), pt(0.417 + offset, 0.889, 0.755),
            pt(0.426 + offset, 0.931, 0.699), pt(0.43 + offset, 0.96, 0.611),
            pt(0.426 + offset, 0.964, 0.527), pt(0.417 + offset, 0.945, 0.477),
            pt(0.412 + offset, 0.918, 0.47), pt(0.411 + offset, 0.848, 0.523),
            pt(0.411 + offset, 0.746, 0.546)], 6, color);
        }
        cap(0.415, 0.761, 0.546, 18, 41, ink, "y");
        finishAssembly(first, 0, 0, 0, w, h);
        labelX = w * 0.441;
        labelY = h * 0.33;
        labelZ = z;
      } else if (item.type === "led_dryer") {
        const first = primitives.length;
        const { pt, box, pipe, cap, scale } = machineParts(2000, ledDryer, 2730);
        const cream = "#eee8d7", blue = "#459ed2", iron = "#45464a", uv = LED_DRYER_UV;
        const fromFront = camera.rotateNormal(...xf.dirWorld(0, 1, 0))[1] >= 0;
        const fromInlet = camera.rotateNormal(...xf.dirWorld(-1, 0, 0))[1] >= 0;
        pushShadowRect(0.26 * w, 0.03 * h, 0.48 * w, 0.94 * h, z, 0.115);

        function wedge(x, y, b, dx, dy, dz, topRise, bottomRise, color, textures) {
          pushBox(...pt(x, y, b), w * dx, h * dy, z * dz, {
            color, textures, material: ledDryer, layer, topRise: z * topRise, bottomRise: z * bottomRise,
            strokeWidth: 0.24, stroke: "rgba(44,42,31,0.84)"
          });
        }

        // Short unsupported conveyors. Keep the far end behind the cabinet, and
        // each pair of guards on opposite sides of its own belt in paint order.
        const beltTop = 0.488, railTop = 0.507, end = 0.023;
        const radius = Math.min(z * 0.026, w * 0.018);
        for (const inlet of [true, false]) {
          const near = inlet === fromInlet;
          const base = near ? 13 : 1;
          pushShadowRect(inlet ? 0 : 0.74 * w, 0.11 * h, 0.26 * w, 0.78 * h, railTop * z, 0.09);
          for (const y of [0.11, 0.77]) {
            layer = base + ((y > 0.5) === fromFront ? 6 : 0);
            box(inlet ? 0.13 : 0.74, y, 0.34, 0.13, 0.12, railTop - 0.34, cream);
            const bottom = inlet ? 0.43 : 0.34;
            wedge(inlet ? 0 : 0.87, y, bottom, 0.13, 0.12, railTop - bottom, 0, inlet ? -0.09 : 0.09, cream);
          }
          layer = base + 2;
          const thickness = 2 * radius / z;
          box(inlet ? end : 0.74, 0.23, beltTop - thickness, 0.26 - end, 0.54, thickness, "#e1e5ec");
          const drumX = w * (inlet ? end : 1 - end);
          for (const y of [0.24, 0.76]) {
            pushCylinder(drumX, h * y, beltTop * z - radius, radius, h * 0.02, "y", {
              color: iron, segments: 20, minRadius: 1, layer: base + (near ? 3 : 1)
            });
          }
          pushCylinder(drumX, h * 0.5, beltTop * z - radius, radius, h * 0.50, "y", {
            color: "#d4d8e0", segments: 20, minRadius: 1, layer: base + (near ? 3 : 1)
          });
          layer = base + 5;
          for (const y of [0.405, 0.595]) {
            for (let i = 0; i < 5; i++) {
              const offset = 0.055 + i * 0.044;
              const x = inlet ? offset : 1 - offset;
              const foot = pt(x, y, beltTop);
              pushTube([foot, pt(x + 0.009, y + 0.017, beltTop)], 6 * scale, "#a2a6af",
                { layer: base + 4, fine: true, outline: false });
              pushTube([foot, pt(x, y, beltTop + 0.002)], 12 * scale, "#7f8185", { layer: base + 4, fine: true });
              pipe([foot, pt(x, y, beltTop + 0.032)], 7, "#c2c6cd");
            }
          }
        }

        layer = 8;
        for (const x of [0.283, 0.717]) {
          for (const y of [0.105, 0.895]) {
            cap(x, y, 0, 46, 20, iron);
            pipe([pt(x, y, 0.01), pt(x, y, 0.061)], 15, "#909298");
            cap(x < 0.5 ? 0.336 : 0.664, y, 0.027, 51, 45, iron, "y");
          }
        }
        layer = 9;
        box(0.26, 0.03, 0.055, 0.48, 0.94, 0.45, cream, { front: uv.base, back: uv.base });
        layer++;
        box(0.26, 0.03, 0.505, 0.48, 0.94, 0.405, cream, { front: uv.vents, back: uv.vents });

        // Sliding inlet shield and recessed exit above the two rows of pins.
        layer = 11;
        box(fromInlet ? 0.257 : 0.739, 0.31, beltTop, 0.004, 0.38, 0.094, "#34363b");
        if (fromInlet) {
          for (const y of [0.31, 0.65]) box(0.23, y, beltTop, 0.03, 0.04, 0.22, cream);
          layer++;
          box(0.226, 0.31, 0.565, 0.034, 0.38, 0.218, cream, { left: uv.shield, front: uv.knob, back: uv.knob });
        }

        // Sloped operator panel, flat vented roof and short bevel at the outlet.
        layer = 20;
        for (const [y, depth, trim] of [[0.03, 0.055, true], [0.085, 0.83, false], [0.915, 0.055, true]]) {
          wedge(0.26, y, 0.91, 0.06, depth, 0.016, 0.074, 0, trim ? cream : blue, trim ? null : { top: uv.controls });
          box(0.32, y, 0.91, 0.40, depth, 0.09, trim ? cream : blue, trim ? null : { top: uv.lid });
          wedge(0.72, y, 0.91, 0.02, depth, 0.09, -0.074, 0, cream);
        }
        finishAssembly(first, 0, 0, 0, w, h);
        labelZ = z + 80;
      } else if (item.type === "uv_dryer") {
        const first = primitives.length;
        const { pt, box, pipe, cap, scale } = machineParts(1400, dryer, 2700);
        const cream = "#e8e1ce", steel = "#bdc2ca", iron = "#55565a", ink = "#303037";
        const uv = DRYER_UV;
        const fromFront = camera.rotateNormal(...xf.dirWorld(0, 1, 0))[1] >= 0;
        const fromInlet = camera.rotateNormal(...xf.dirWorld(-1, 0, 0))[1] >= 0;
        pushShadowRect(0, 0.1 * h, w, 0.8 * h, z, 0.115);

        // Leveling feet and cross-braced conveyor legs. All use the saved footprint.
        for (const x of [0.062, 0.932]) {
          for (const y of [0.17, 0.83]) {
            cap(x, y, 0, 35, 13, iron);
            pipe([pt(x, y, 0.01), pt(x, y, 0.06)], 10, steel);
            box(x - 0.011, y - 0.033, 0.054, 0.022, 0.066, 0.376, cream);
          }
          box(x - 0.009, 0.203, 0.1, 0.018, 0.594, 0.033, cream);
        }
        for (const x of [0.307, 0.689]) {
          for (const y of [0.183, 0.817]) {
            cap(x, y, 0, 35, 13, iron);
            pipe([pt(x, y, 0.01), pt(x, y, 0.066)], 10, steel);
            cap(x < 0.5 ? x + 0.035 : x - 0.035, y, 0.031, 44, 32, ink, "x");
          }
        }
        layer = 1;
        pushBox(...pt(0.285, 0.118, 0.059), w * 0.425, h * 0.764, z * 0.335, {
          color: cream, layer, vent: true, material: dryer, strokeWidth: 0.29,
          textures: { front: uv.vents, back: uv.vents }
        });
        layer++;
        const slotX = fromInlet ? 0.284 : 0.711;
        for (const y of [0.218, 0.658]) {
          for (let i = 0; i < 5; i++) {
            const b = 0.126 + i * 0.017;
            pipe([pt(slotX, y, b), pt(slotX, y + 0.105, b)], 4, ink);
          }
        }
        box(0.295, 0.143, 0.394, 0.405, 0.714, 0.036, ink);

        // The full belt and the short rails have different depth centres.
        // Paint each side in its own band so the far rail never covers the belt.
        const beltTop = 0.51, railTop = 0.54, openingTop = 0.604;
        const rollerRadius = Math.min(z * 0.035, w * 0.019);
        const end = 0.024;
        for (const y of [0.102, 0.81]) {
          layer = (y > 0.5) === fromFront ? 9 : 3;
          for (const [x, length] of [[0, 0.264], [0.264, 0.205], [0.469, 0.235], [0.704, 0.296]]) {
            box(x, y, 0.43, length, 0.088, railTop - 0.43, cream, x ? { front: uv.rail, back: uv.rail } : null);
          }
        }

        // Wrap the belt around transverse drums tangent to its upper surface.
        layer = 5;
        box(end, 0.19, 0.44, 1 - 2 * end, 0.62, beltTop - 0.44, iron, { top: uv.belt });
        for (const x of [end, 1 - end]) {
          pushCylinder(w * x, h * 0.5, z * beltTop - rollerRadius, rollerRadius, h * 0.62, "y", {
            color: "#919092", segments: 20, minRadius: 1, layer: (x === end) === fromInlet ? 6 : 4
          });
        }

        // Leave clearances at the return drum and at the tunnel lip.
        layer = 8;
        for (const y of [0.385, 0.615]) {
          for (let i = 0; i < 12; i++) {
            const x = 0.047 + i * 0.017;
            const foot = pt(x, y, beltTop);
            pushTube([foot, pt(x + 0.008, y + 0.017, beltTop)], 6 * scale, "#767578",
              { layer: 7, fine: true, outline: false });
            pipe([foot, pt(x, y, beltTop + 0.045)], 7, steel);
          }
        }

        // Recess the dark interior behind the lintel and the two jambs.
        // Draw the opposite end first as the camera moves around the machine.
        function tunnel(x, length, roof, inlet) {
          const base = inlet === fromInlet ? 14 : 10;
          layer = base;
          const recess = 0.019;
          box(inlet ? x + recess : x, 0.19, beltTop, length - recess, 0.62, openingTop - beltTop, ink);
          layer++;
          for (const y of [0.105, 0.81]) {
            box(x, y, railTop, length, 0.085, openingTop - railTop, cream);
          }
          layer++;
          box(x, 0.105, openingTop, length, 0.79, roof - openingTop, cream, inlet ? null : { front: uv.cover });
        }
        tunnel(0.704, 0.109, 0.798, false);
        tunnel(0.267, 0.14, 0.786, true);
        layer = 13;
        pushBox(...pt(0.407, 0.105, railTop), w * 0.297, h * 0.79, z * (0.965 - railTop), {
          color: cream, topColor: "#f5efdd", layer, warning: true, material: dryer,
          textures: { front: uv.hood, back: uv.hood }, strokeWidth: 0.3
        });
        layer = fromInlet ? 17 : 12;
        box(0.336, 0.102, 0.786, 0.071, 0.796, 0.041, "#e4e4e4");
        box(0.264, 0.101, 0.786, 0.072, 0.798, 0.305, cream, { left: uv.panel, front: uv.switches });
        layer = fromFront ? 18 : 2;
        box(0.275, 0.899, 0.753, 0.051, 0.04, 0.117, "#b78d58", { front: uv.junction });
        box(0.809, 0.887, 0.352, 0.019, 0.058, 0.082, cream, { front: uv.buttons });
        const lead = [], returnLead = [];
        for (let i = 0; i <= 22; i++) {
          const t = i / 22, a = t * Math.PI;
          lead.push(pt(0.312 + 0.028 * Math.sin(a) - 0.021 * t * t, 0.928 + 0.025 * Math.sin(a) - 0.058 * Math.pow(t, 6),
            0.798 - 0.419 * t - 0.135 * Math.sin(a) * t));
          returnLead.push(pt(0.803 + 0.016 * t + 0.01 * Math.sin(a), 0.885 + 0.04 * t, 0.63 - 0.2 * t * t));
        }
        pipe([pt(0.29, 0.911, 0.791), pt(0.29, 0.933, 0.638), pt(0.317, 0.94, 0.53), lead[13]], 6, ink);
        pipe(lead, 8, ink);
        pipe(returnLead, 7, ink);
        // Gauge, arched leads and a small angled lamp above the exit.
        for (const y of [0.36, 0.451, 0.605]) {
          const arch = [];
          layer = 19;
          for (let i = 0; i <= 12; i++) {
            const a = Math.PI * i / 12;
            arch.push(pt(0.279 + 0.045 * (1 - Math.cos(a)) / 2, y, 1.094 + 0.048 * Math.sin(a)));
          }
          const cableColor = y === 0.451 ? "#9d6547" : iron;
          pipe(arch, 8, cableColor);
          layer = 20;
          for (const x of [0.279, 0.324]) cap(x, y, 1.091, 14, 12, steel);
        }
        pipe([pt(0.3, 0.797, 1.091), pt(0.3, 0.797, 1.14)], 9, iron);
        cap(0.3, 0.797, 1.147, 48, 32, steel, "x");
        if (fromInlet) {
          layer++;
          const face = 0.3 - 17 * scale / w;
          pushWheel(...pt(face, 0.797, 1.147), 43 * scale, "x", iron, { layer, fine: true, rimMm: 7 * scale, fill: "#fafafa" });
          layer++;
          pipe([pt(face, 0.797, 1.147), pt(face, 0.822, 1.177)], 4, "#bd433a");
        }
        cap(0.789, 0.722, 0.798, 24, 10, steel);
        pipe([pt(0.789, 0.722, 0.802), pt(0.789, 0.722, 0.899), pt(0.77, 0.722, 0.924)], 7, iron);
        pipe([pt(0.77, 0.722, 0.924), pt(0.761, 0.722, 0.899)], 17, steel);
        pipe([pt(0.757, 0.722, 0.894), pt(0.751, 0.722, 0.878)], 35, steel);

        // Twin collars, blower and ribbed S-bend with a vertical end.
        layer = 20;
        box(0.568, 0.378, 0.965, 0.078, 0.244, 0.027, cream);
        layer++;
        box(0.581, 0.408, 0.992, 0.052, 0.184, 0.178, "#959ea6");
        cap(0.607, 0.5, 1.104, 103, 142, "#8d979f", "x");
        layer = fromInlet ? 22 : 20;
        const elbow = [pt(0.513, 0.5, 0.984)];
        for (let i = 0; i <= 9; i++) {
          const a = i * Math.PI / 18;
          elbow.push(pt(0.557 - 0.044 * Math.cos(a), 0.5, 1.003 + 0.101 * Math.sin(a)));
        }
        elbow.push(pt(0.584, 0.5, 1.104));
        const flexDuct = points => pushTube(points, 72 * scale, steel,
          { layer, fine: true, duct: true, corrugated: true });
        flexDuct(elbow);
        layer = 23;
        cap(0.513, 0.5, 0.965, 86, 32, steel);
        box(0.572, 0.389, 1.192, 0.07, 0.222, 0.012, steel);
        layer++;
        cap(0.607, 0.5, 1.204, 73, 75, "#d3ad74");
        const duct = [];
        for (let i = 0; i <= 20; i++) {
          const t = i / 20;
          duct.push(pt(0.607 - 0.126 * t * t * (3 - 2 * t), 0.5, 1.269 + 0.293 * t + 0.025 * Math.sin(2 * Math.PI * t)));
        }
        layer++;
        flexDuct(duct);
        layer++;
        cap(0.607, 0.5, 1.248, 84, 34, steel);
        cap(0.481, 0.5, 1.55, 73, 16, iron);
        finishAssembly(first, 0, 0, 0, w, h);
        labelZ = z * 1.6;
      } else if (item.type === "labeler") {
        const first = primitives.length;
        const { pt, box, pipe, scale } = machineParts(1820, labeler, 1365);
        const cream = "#eee6cd", steel = "#bfc5ca", iron = "#626872", black = "#30343d";
        const blue = "#217abb", paper = "#faf7ed", uv = LABELER_UV;
        const front = camera.rotateNormal(...xf.dirWorld(0, 1, 0))[1] >= 0;
        const left = camera.rotateNormal(...xf.dirWorld(-1, 0, 0))[1] >= 0;
        // Axial lengths follow the housing. Radii stay circular when the footprint changes.
        function drum(x, y, b, radius, length, color, axis = "z", segments = 12) {
          const span = axis === "z" ? z : axis === "y" ? h : w;
          pushCylinder(...pt(x, y, b), radius * scale, length * span, axis,
            { color, layer, segments, minRadius: 2 });
        }
        pushShadowRect(w * 0.045, h * 0.06, w * 0.91, h * 0.86, z * 0.46, 0.12);

        // Leveling screws and swivel wheels under the stepped enclosure.
        for (const x of [0.08, 0.92]) {
          for (const y of [0.11, 0.87]) {
            drum(x, y, 0, 37, 0.008, iron);
            drum(x, y, 0.008, 10, 0.052, steel);
            const wheel = x < 0.5 ? x + 0.09 : x - 0.09;
            drum(wheel, y, 0.025, 44, 0.043, black, "y");
            box(wheel - 0.012, y - 0.03, 0.024, 0.024, 0.06, 0.032, iron);
          }
        }
        layer = 1;
        box(0.048, 0.074, 0.054, 0.904, 0.83, 0.022, iron);
        layer++;
        box(0.035, 0.055, 0.076, 0.93, 0.87, 0.306, cream,
          { front: uv.doors, left: uv.hatches, right: uv.vents, back: uv.doors });
        layer++;
        box(0.03, 0.05, 0.382, 0.94, 0.88, 0.014, steel);
        box(0.035, 0.056, 0.396, 0.57, 0.56, 0.104, cream);
        layer++;
        box(0.03, 0.05, 0.50, 0.58, 0.57, 0.013, cream);

        // Infeed fence, bottle guides and lavender-capped sample containers.
        layer = front ? 17 : 0;
        for (const x of [0.17, 0.344]) {
          pipe([pt(x, 0.95, 0.12), pt(x, 0.95, 0.467)], 14, steel);
          box(x - 0.024, 0.912, 0.316, 0.048, 0.072, 0.097, black);
        }
        box(0.135, 0.91, 0.108, 0.245, 0.08, 0.012, iron);
        layer = front ? 17 : 4;
        box(0.137, 0.832, 0.45, 0.24, 0.137, 0.013, steel);
        layer++;
        box(0.4, 0.68, 0.396, 0.50, 0.196, 0.056, iron);
        box(0.39, 0.675, 0.452, 0.52, 0.206, 0.012, steel);
        layer++;
        for (const x of [0.2, 0.257, 0.439, 0.56, 0.62]) {
          const y = x < 0.3 ? 0.886 : 0.785;
          drum(x, y, 0.464, 26, 0.043, "#eee5f2");
          drum(x, y, 0.507, 27, 0.013, "#a987c4");
        }
        pipe([pt(0.39, 0.864, 0.478), pt(0.90, 0.864, 0.478)], 6, steel);

        // Cantilevered applicator, feed rollers and motor.
        layer = 6;
        box(0.35, 0.16, 0.513, 0.26, 0.42, 0.112, cream);
        layer = front ? 6 : 10;
        box(0.61, 0.12, 0.396, 0.32, 0.12, 0.26, steel, { back: uv.vents });
        layer = 7;
        for (const x of [0.644, 0.906]) {
          box(x, 0.22, 0.396, 0.021, 0.48, 0.142, steel);
        }
        for (const y of [0.345, 0.57, 0.65]) {
          drum(0.786, y, 0.532, 32, 0.31, y === 0.345 ? black : steel, "x");
        }
        layer++;
        box(0.44, 0.285, 0.625, 0.495, 0.087, 0.026, steel);
        box(0.478, 0.455, 0.625, 0.036, 0.056, 0.118, steel);
        box(0.473, 0.442, 0.686, 0.054, 0.083, 0.026, iron);
        drum(0.495, 0.484, 0.743, 31, 0.014, black);
        box(0.463, 0.532, 0.54, 0.14, 0.213, 0.063, steel);
        drum(0.54, 0.716, 0.533, 49, 0.178, black, "x");
        drum(0.54, 0.716, 0.533, 24, 0.205, steel, "x");
        box(0.552, 0.494, 0.612, 0.056, 0.09, 0.087, black);
        box(0.87, 0.35, 0.525, 0.045, 0.145, 0.105, iron);
        box(0.842, 0.385, 0.563, 0.112, 0.127, 0.067, black);
        box(0.854, 0.513, 0.582, 0.061, 0.006, 0.025, steel);
        for (const x of [0.64, 0.823]) {
          drum(x, 0.605, 0.532, 40, 0.022, blue, "x");
        }
        pipe([pt(0.884, 0.448, 0.63), pt(0.834, 0.438, 0.679),
          pt(0.692, 0.421, 0.694), pt(0.575, 0.528, 0.68)], 7, black);
        pipe([pt(0.48, 0.49, 0.684), pt(0.48, 0.719, 0.684),
          pt(0.48, 0.719, 0.605)], 14, steel);
        drum(0.48, 0.719, 0.685, 29, 0.046, iron, "x");
        layer++;
        // Strips of stock continue from the reel to the peel plate.
        const reelR = 244 * scale;
        const spindle = 1 - reelR / z;
        const rollR = 132 * scale;
        const webX = 0.763 - rollR / w;
        box(0.744, 0.15, 0.65, 0.038, 0.076, spindle - 0.65, iron);
        // Slope both faces together so that the thin stock cannot fold through itself.
        pushBox(...pt(0.67, 0.616, 0.552), w * 0.23, h * 0.304, z * 0.006, {
          color: paper, textures: { top: uv.web, bottom: uv.web }, material: labeler,
          layer: front ? 20 : 5, drop: z * 0.078, bottomDrop: z * 0.078, strokeWidth: 0.25
        });
        for (const x of [0.68, 0.892]) {
          pipe([pt(x, 0.636, 0.52), pt(x, 0.91, 0.46), pt(x, 0.916, 0.49),
            pt(x, 0.65, 0.562), pt(x, 0.636, 0.52)], 8, iron);
        }

        // The back flange and transparent outer guide swap depth when orbiting.
        for (const sign of [-1, 1]) {
          const b = spindle + sign * reelR * 0.77 / z;
          layer = front ? 15 : 9;
          drum(0.763, 0.56, b, 14, 0.148, steel, "y");
          drum(0.763, 0.511, b, 22, 0.032, blue, "y");
        }
        layer = front ? 10 : 14;
        drum(0.763, 0.222, spindle, 244, 0.017, "#969a9d", "y", 36);
        layer = front ? 11 : 13;
        pushWheel(...pt(0.763, 0.235, spindle), reelR * 0.91, "y", "#606772",
          { layer, spokes: 4, rimMm: 9 * scale, segments: 32, fine: true });
        layer = front ? 12 : 9;
        box(webX, 0.273, 0.65, 0.006, 0.17, spindle - 0.65, paper);
        layer = 12;
        drum(0.763, 0.358, spindle, 132, 0.17, paper, "y", 32);
        layer = front ? 13 : 11;
        pushWheel(...pt(0.763, 0.494, spindle), reelR, "y", "#6d7b8b",
          { layer, segments: 40, fine: true, rimMm: 7 * scale, fill: "rgba(187,211,237,0.24)" });
        layer = 15;
        drum(0.763, front ? 0.491 : 0.192, spindle, 51, 0.094, steel, "y", 20);
        layer++;
        drum(0.763, front ? 0.572 : 0.111, spindle, 23, 0.09, iron, "y");

        // Air lines and the operator panel on the left side of the table.
        layer = left ? 20 : 5;
        pipe([pt(0.17, 0.22, 0.832), pt(0.204, 0.217, 0.88), pt(0.26, 0.218, 0.903),
          pt(0.337, 0.223, 0.895), pt(0.385, 0.227, 0.851)], 8, "#bc4149");
        pushCoil(pt(0.385, 0.227, 0.851), pt(0.441, 0.344, 0.647), 11,
          28 * scale, 6 * scale, "#e5a23e", { layer, taper: true, fine: true, segments: 10 });
        drum(0.457, 0.48, 0.625, 18, 0.02, steel);
        pipe([pt(0.264, 0.46, 0.625), pt(0.32, 0.444, 0.669), pt(0.39, 0.438, 0.684),
          pt(0.45, 0.451, 0.665), pt(0.457, 0.48, 0.645)], 10, blue);
        if (front) {
          pipe([pt(0.135, 0.486, 0.605), pt(0.129, 0.646, 0.56), pt(0.115, 0.724, 0.466),
            pt(0.115, 0.724, 0.397)], 12, black);
          drum(0.115, 0.724, 0.396, 19, 0.031, steel);
          drum(0.115, 0.724, 0.427, 15, 0.022, "#ea9d32");
        }
        layer++;
        box(0.116, 0.203, 0.513, 0.112, 0.224, 0.089, iron);
        layer++;
        box(0.046, 0.09, 0.602, 0.24, 0.477, 0.232, cream, { left: uv.brand, front: uv.panel });
        layer++;
        box(0.105, 0.315, 0.834, 0.136, 0.089, 0.029, steel);
        for (const x of [0.13, 0.172, 0.214]) drum(x, 0.36, 0.863, 20, 0.019, "#ad4649");
        if (front) {
          drum(0.149, 0.592, 0.78, 32, 0.055, "#ce343b", "y");
          drum(0.226, 0.58, 0.78, 19, 0.044, black, "y");
        }
        finishAssembly(first, 0, 0, 0, w, h);
        labelZ = z;
      } else if (item.type === "foil_printer") {
        const first = primitives.length;
        const cream = "#e8e1cd", steel = "#b7bbc1", iron = "#54575c", black = "#303035";
        const gold = "#d6aa51", copper = "#bc8057", uv = FOIL_UV;
        const { pt, box, pipe, cap, scale } = machineParts(1600, foil);
        const near = camera.rotateNormal(...xf.dirWorld(0, 1, 0))[1] >= 0;
        const right = camera.rotateNormal(...xf.dirWorld(1, 0, 0))[1] > 0;
        pushShadowRect(0.03, 0.05, w * 0.95, h * 0.9, z * 0.93, 0.12);

        // Open square-section trolley with adjustable feet and inset swivel casters.
        for (const x of [0.066, 0.934]) {
          for (const y of [0.096, 0.904]) {
            layer = 0;
            cap(x, y, 0, 34, 12, iron);
            pipe([pt(x, y, 0.008), pt(x, y, 0.063)], 10, steel);
            const axle = x < 0.5 ? x + 0.093 : x - 0.093;
            cap(axle, y, 0.027, 43, 34, black, "x");
            pipe([pt(axle, y, 0.03), pt(axle, y, 0.078)], 15, iron);
            layer = 1;
            box(x - 0.022, y - 0.033, 0.04, 0.044, 0.066, 0.354, cream);
          }
          box(x - 0.019, 0.129, 0.08, 0.038, 0.742, 0.036, cream);
        }
        for (const y of [0.066, 0.874]) {
          box(0.088, y, 0.062, 0.824, 0.06, 0.03, cream);
          box(0.088, y, 0.351, 0.824, 0.06, 0.038, cream);
        }
        layer = 2;
        box(0.02, 0.032, 0.394, 0.96, 0.936, 0.024, cream, { top: uv.table });

        // Sliding bed and stepped work holder below the copper die.
        layer = 3;
        box(0.1, 0.333, 0.418, 0.8, 0.415, 0.052, cream, { front: uv.base });
        for (const x of [0.1, 0.84]) {
          box(x, 0.745, 0.418, 0.06, 0.048, 0.009, cream);
          cap(x + 0.03, 0.77, 0.427, 11, 7, iron);
        }
        layer++;
        box(0.084, 0.322, 0.47, 0.832, 0.446, 0.02, steel, { top: uv.bed });
        layer++;
        for (const x of [0.084, 0.902]) box(x, 0.322, 0.489, 0.014, 0.446, 0.025, steel);
        box(0.403, 0.365, 0.49, 0.194, 0.431, 0.027, iron);
        layer++;
        box(0.417, 0.418, 0.517, 0.166, 0.309, 0.017, black);
        box(0.454, 0.49, 0.534, 0.092, 0.169, 0.024, "#b8ad91");
        for (const y of [0.45, 0.667]) box(0.444, y, 0.534, 0.112, 0.024, 0.038, iron);

        // The column occludes the head from behind. The feed frame sits on the same axis as the ribbon.
        layer = near ? 3 : 20;
        box(0.365, 0.09, 0.418, 0.27, 0.242, 0.038, cream);
        layer++;
        box(0.386, 0.106, 0.456, 0.228, 0.188, 0.591, cream, { back: uv.enamel });
        for (const x of [0.386, 0.592]) box(x, 0.294, 0.925, 0.022, 0.102, 0.122, cream);
        layer = near ? 7 : 16;
        box(0.041, 0.345, 0.751, 0.918, 0.044, 0.04, steel);
        for (const x of [0.064, 0.936]) {
          box(x - 0.024, 0.34, 0.756, 0.048, 0.052, 0.147, steel);
          pipe([pt(x, 0.31, 0.845), pt(x, 0.561, 0.845)], 15, iron);
          pipe([pt(x, 0.355, 0.762), pt(x, 0.72, 0.762)], 16, steel);
          const guide = x < 0.5 ? 0.17 : 0.83;
          box(Math.min(x, guide) - 0.018, 0.701, 0.747, 0.142, 0.026, 0.033, steel);
          pipe([pt(guide, 0.72, 0.764), pt(guide, 0.747, 0.764)], 15, iron);
          pipe([pt(x, 0.345, 0.762), pt(x < 0.5 ? 0.02 : 0.98, 0.345, 0.762)], 17, iron);
        }

        // Metallic film spans the rollers as four sloped, double-sided strips.
        layer = 8;
        const path = [[0.095, 0.858], [0.06, 0.753], [0.261, 0.583], [0.739, 0.583], [0.919, 0.849]];
        for (let i = 1; i < path.length; i++) {
          const [x, bottom] = path[i - 1], [end, top] = path[i];
          pushBox(...pt(Math.min(x, end), 0.524, x < end ? bottom : top), Math.abs(end - x) * w, h * 0.102, 4, {
            rise: (x < end ? top - bottom : bottom - top) * z,
            color: gold, textures: { top: uv.gold, bottom: uv.gold }, material: foil, strokeWidth: 0.2, layer
          });
        }
        layer++;
        for (const x of [0.261, 0.739]) {
          cap(x, 0.575, 0.593, 24, h * 0.175 / scale, gold, "y");
          pipe([pt(x, 0.593, 0.593), pt(x, 0.697, 0.593)], 12, iron);
          pipe([pt(x, 0.685, 0.593), pt(x < 0.5 ? 0.17 : 0.83, 0.71, 0.764)], 9, steel);
        }
        // Pay-off roll, take-up reel and through shafts.
        for (const x of [0.095, 0.919]) {
          layer = near ? 10 : 13;
          const supply = x > 0.5;
          const radius = supply ? 104 : 52;
          const center = supply ? 0.849 : 0.858;
          pipe([pt(x, 0.362, center), pt(x, 0.7, center)], 18, steel);
          if (!supply) cap(x, near ? 0.502 : 0.648, center, 74, 14, "#859892", "y");
          layer++;
          pushCylinder(...pt(x, 0.575, center), radius * scale, h * 0.143, "y", {
            layer, color: gold, roll: true, stroke: "#5c4325"
          });
          layer++;
          if (!supply) cap(x, near ? 0.648 : 0.502, center, 74, 14, "#9cafa6", "y");
          layer++;
          const outward = near ? 1 : -1;
          cap(x, 0.575 + outward * 0.088, center, 28, 22, iron, "y");
          pipe([pt(x, 0.575 + outward * 0.09, center), pt(x, 0.575 + outward * 0.19, center)], 16, steel);
        }

        // Copper platen, travelling ram and the front instrument box.
        layer = 10;
        box(0.389, 0.465, 0.613, 0.222, 0.22, 0.024, copper, { front: uv.die });
        layer++;
        for (const x of [0.414, 0.586]) {
          for (const y of [0.49, 0.66]) pipe([pt(x, y, 0.636), pt(x, y, 0.669)], 8, iron);
        }
        box(0.384, 0.451, 0.668, 0.232, 0.247, 0.025, steel);
        layer++;
        cap(0.5, 0.575, 0.693, 48, 125, iron);
        for (const x of [0.417, 0.583]) pipe([pt(x, 0.65, 0.691), pt(x, 0.65, 0.782)], 10, steel);
        layer = near ? 14 : 11;
        box(0.36, 0.263, 0.77, 0.28, 0.52, 0.188, cream, {
          top: uv.lid, left: uv.enamel, right: uv.enamel, front: uv.panel
        });
        for (const x of [0.342, 0.658]) {
          // Keep the far-side adjuster behind the control panel.
          layer = (x > 0.5) === right ? 16 : 8;
          pipe([pt(x, 0.482, 0.774), pt(x, 0.482, 0.991)], 14, "#897159");
          layer++;
          cap(x, 0.482, 0.771, 28, 129, steel);
          cap(x, 0.482, 0.899, 29, 49, cream);
          for (const b of [0.79, 0.838, 0.886, 0.934]) cap(x, 0.335, b, 12, 18, iron, "x");
        }
        layer = 18;
        for (const x of [0.379, 0.601]) box(x, 0.29, 0.958, 0.02, 0.32, 0.01, "#b2aa99");
        cap(0.5, 0.5, 0.958, 38, 54, "#286998");
        layer++;
        cap(0.5, 0.5, 0.99, 34, 88, steel);
        pipe([pt(0.523, 0.49, 1.035), pt(0.587, 0.5, 0.958)], 8, "#14769c");
        pipe([pt(0.5, 0.326, 0.957), pt(0.5, 0.326, 1.055)], 16, iron);
        layer = 22;
        box(0.376, 0.102, 1.047, 0.248, 0.298, 0.017, cream);
        for (const x of [0.399, 0.601]) {
          for (const y of [0.138, 0.36]) cap(x, y, 1.064, 12, 10, iron);
        }
        layer++;
        pipe([pt(0.5, 0.26, 1.064), pt(0.5, 0.26, 1.125)], 20, iron);
        layer++;
        const wheelR = 156 * scale;
        pushWheel(...pt(0.5, 0.26, 1.125), wheelR, "z", black, { spokes: 3, segments: 36, rimMm: 27 * scale, layer });
        layer++;
        cap(0.5, 0.26, 1.12, 34, 19, iron);
        pipe([pt(0.5 - wheelR / w, 0.26, 1.125), pt(0.5 - wheelR / w, 0.26, 1.205)], 16, black);

        // Service lines route out of the rear tower and the side of the bed.
        layer = near ? 6 : 23;
        pushCoil(pt(0.60, 0.13, 0.97), pt(0.95, 0.078, 1.345), 11, 37 * scale, 7 * scale,
          "#dda62e", { layer, fine: true, taper: true, segments: 14, sag: -z * 0.069 });
        layer++;
        pipe([pt(0.606, 0.19, 0.989), pt(0.67, 0.19, 0.968), pt(0.697, 0.19, 0.939),
          pt(0.735, 0.18, 0.941), pt(0.806, 0.168, 0.997), pt(0.837, 0.16, 1.073),
          pt(0.83, 0.15, 1.182), pt(0.8, 0.15, 1.275), pt(0.8, 0.15, 1.347)], 33, "#a8acb0", true);
        layer = right ? 6 : 3;
        box(0.595, 0.276, 0.55, 0.096, 0.108, 0.076, iron);
        const cable = [];
        for (let i = 0; i <= 24; i++) {
          const t = Math.PI * i / 24;
          cable.push(pt(0.69 + 0.275 * Math.sin(t), 0.33 + 0.2 * Math.sin(t), 0.548 + 0.046 * Math.cos(t)));
        }
        cable.push(pt(0.69, 0.36, 0.49));
        box(0.662, 0.341, 0.489, 0.056, 0.053, 0.035, iron);
        pipe(cable, 10, black);
        finishAssembly(first, 0, 0, 0, w, h);
        labelZ = z * 1.36;
      } else if (item.type === "auto_printer_1" || item.type === "auto_printer_3") {
        const third = item.type === "auto_printer_3";
        const first = primitives.length;
        const { pt, box, pipe, cap, scale } = machineParts(2730, third ? auto3 : auto1, 2730);
        const uv = OPEN_PRESS_UV, cream = "#f0ebd9", green = "#87bc54", steel = "#bdc3c9", dark = "#3c4048";
        const front = camera.rotateNormal(...xf.dirWorld(0, 1, 0))[1] >= 0;
        const right = camera.rotateNormal(...xf.dirWorld(1, 0, 0))[1] >= 0;
        const deck = 0.39, low = 0.124, high = 0.363, side = 0.55, face = 0.52;
        pushShadowRect(0.04 * w, 0.02 * h, 0.51 * w, 0.50 * h, z * 0.65, 0.13);
        pushShadowRect(side * w, 0.235 * h, 0.44 * w, 0.168 * h, z * high, 0.10);

        // The control pedestal leaves a recessed bay for the lower feed.
        layer = 6;
        for (const x of [0.063, 0.532]) {
          for (const y of [0.05, 0.496]) {
            cap(x, y, 0, 44, 19, dark);
            pipe([pt(x, y, 0.006), pt(x, y, 0.052)], 15, steel);
            cap(x < 0.1 ? 0.105 : 0.495, y, 0.024, 61, 43, dark, "y");
          }
        }
        layer++;
        box(0.04, 0.02, 0.044, 0.51, 0.5, 0.02, cream);
        box(0.04, 0.02, 0.064, 0.51, 0.255, deck - 0.064, cream, {back:uv.door});
        layer = front ? 8 : 6;
        box(0.04, 0.275, 0.064, 0.12, 0.245, deck - 0.064, cream, {front:uv.vent});
        box(0.16, 0.275, 0.064, 0.18, 0.245, deck - 0.064, cream, {front:uv.door});
        box(0.34, 0.275, 0.064, 0.19, 0.104, deck - 0.064, dark, {front:uv.drive});
        box(0.53, 0.275, 0.064, 0.02, 0.245, 0.157, cream);
        if (right) {
          layer = 9;
          box(0.546, 0.028, 0.065, 0.004, 0.49, 0.149, cream, {right:uv.side});
        }

        // Exposed indexing wheel and angled transfer rails above the opening.
        layer = front ? 10 : 5;
        const wheelZ = 0.35;
        for (const [y, radius, length, color] of [[0.394, 286, 85, dark], [0.414, 262, 42, "#a09f96"], [0.43, 80, 63, dark], [0.45, 54, 40, steel]]) {
          pushCylinder(...pt(0.391, y, wheelZ), radius * scale, length * scale, "y", {color, layer, segments:32});
        }
        const [hubX, hubY, hubZ] = pt(0.391, 0.446, wheelZ);
        for (let i = 0; i < 12; i++) {
          const a = i * Math.PI / 6;
          pushCylinder(hubX + Math.cos(a) * 214 * scale, hubY, hubZ + Math.sin(a) * 214 * scale,
            15 * scale, 14 * scale, "y", {color:dark, layer:layer + 1});
        }
        // Tray below the screen and the small pneumatic clamp.
        layer = front ? 15 : 5;
        box(0.308, 0.453, 0.365, 0.242, 0.063, 0.025, cream);
        box(0.485, 0.374, 0.365, 0.065, 0.084, 0.025, cream);
        box(0.502, 0.379, 0.389, 0.03, 0.041, 0.064, dark);
        box(0.475, 0.435, 0.39, 0.044, 0.066, 0.01, steel);
        cap(0.5, 0.489, 0.418, 33, 139, cream, "y");
        pipe([pt(0.5, 0.52, 0.42), pt(0.5, 0.557, 0.41), pt(0.48, 0.565, 0.365)], 12, steel);
        pipe([pt(0.515, 0.396, 0.451), pt(0.507, 0.374, 0.49), pt(0.47, 0.237, 0.566)], 10, "#ae3640");
        for (const [color, x] of [["#256197", 0.34], ["#b94037", 0.39], ["#245d8a", 0.49]]) {
          pipe([pt(x, 0.48, 0.38), pt(x - 0.015, 0.505, 0.22), pt(0.421, 0.46, 0.085),
            pt(0.478, 0.439, 0.118), pt(0.452, 0.426, 0.23)], 11, color);
        }
        layer = front ? 16 : 4;
        box(0.47, 0.379, 0.19, 0.09, 0.124, 0.022, "#8cb3b1");
        box(0.474, 0.451, 0.211, 0.024, 0.042, 0.038, dark);
        pushBox(...pt(0.462, 0.436, 0.224), 0.189 * w, 0.062 * h, 0.018 * z,
          {color:"#35383e", layer, rise:0.117 * z, strokeWidth:0.22});
        layer++;
        for (const y of [0.424, 0.498]) {
          pushBox(...pt(0.462, y, 0.222), 0.189 * w, 0.012 * h, 0.027 * z,
            {color:dark, layer, rise:0.117 * z, strokeWidth:0.25});
          pipe([pt(0.462, y, 0.25), pt(0.651, y, 0.367)], 9, steel);
        }
        for (const t of [0.20, 0.74]) {
          const x = 0.462 + 0.189 * t, b = 0.236 + 0.117 * t;
          box(x, 0.51, b - 0.01, 0.013, 0.014, 0.02, cream);
          pipe([pt(x, 0.515, b), pt(x + 0.012, 0.515, b - 0.05)], 6, steel);
        }
        for (const [x, b] of [[0.462, 0.236], [0.651, 0.353]]) {
          pushCylinder(...pt(x, 0.467, b), 31 * scale, 0.105 * h, "y", {color:steel, layer:layer + 1});
        }

        // Separate, perpendicular conveyors. Each drum is tangent to its belt.
        function conveyor(outlet) {
          const near = outlet ? right : front;
          const base = near ? (outlet ? 11 : 19) : 1;
          const top = outlet ? high : low;
          const start = outlet ? side : 0.425;
          const cross = outlet ? 0.319 : 0.429;
          const half = outlet ? 0.071 : 0.024;
          const end = 0.979, radius = (outlet ? 43 : 30) * scale;
          const point = (along, across, b) => outlet ? pt(along, across, b) : pt(across, along, b);
          function strip(a, c, length, width, b, height, color, texture) {
            if (outlet) box(a, c, b, length, width, height, color, texture);
            else box(c, a, b, width, length, height, color, texture);
          }
          const leg = outlet ? 0.918 : (third ? 0.884 : 0.82);
          const thickness = 2 * radius / z;
          const bottom = top - thickness;
          layer = base;
          for (const sign of [-1, 1]) {
            const c = cross + sign * (half + 0.006);
            pushCylinder(...point(leg, c, 0), 34 * scale, 16 * scale, "z", {color:dark, layer});
            pipe([point(leg, c, 0.005), point(leg, c, 0.031)], 12, steel);
            strip(leg - 0.008, c - 0.008, 0.016, 0.016, 0.022, bottom - 0.022, steel);
          }
          for (const b of [0.044, bottom - 0.012]) strip(leg - 0.008, cross - half, 0.016, half * 2, b, 0.012, steel);
          for (const sign of [-1, 1]) {
            layer = base + ((sign === 1) === (outlet ? front : right) ? 4 : 1);
            strip(start, cross + sign * (half + 0.006) - 0.006, end - start, 0.012, bottom, thickness + 0.006, steel);
          }
          if (outlet) {
            layer = base + 5;
            for (const sign of [-1, 1]) {
              layer = base + ((sign === 1) === front ? 5 : 1);
              const c = cross + sign * (half + 0.013);
              strip(start, c, end - start, 0.003, bottom + 0.011, 0.008, "#777e87");
              if (third) {
                // Raised guides along both edges of the narrow outfeed.
                const guide = cross + sign * (half - 0.014);
                strip(start + 0.009, guide - 0.005, end - start - 0.023, 0.01, top + 0.012, 0.011, steel);
                for (const a of [0.61, 0.864]) {
                  strip(a, Math.min(c, guide) - 0.004, 0.014, Math.abs(c - guide) + 0.008, top + 0.008, 0.007, steel);
                  pipe([point(a + 0.007, c, bottom - 0.012), point(a + 0.007, c, top + 0.021)], 7, dark);
                  strip(a, c - 0.005, 0.014, 0.01, bottom - 0.006, 0.007, steel);
                }
              }
              for (const a of [start, end - 0.047]) {
                strip(a, c - 0.004, 0.047, 0.009, bottom, thickness + 0.005, steel);
                cap(a + 0.032, c, top - 0.014, 18, 34, dark, "y");
              }
            }
          }
          layer = base + 2;
          strip(start, cross - half, end - start, 2 * half, bottom, thickness,
            outlet ? "#404145" : "#377451", outlet ? {top:uv.belt} : null);
          pushCylinder(...point(end, cross, top - radius / z), radius, (outlet ? h : w) * 2 * half, outlet ? "y" : "x",
            {color:outlet ? dark : "#38694a", layer:base + (near ? 3 : 1), minRadius:1, segments:20});
        }
        conveyor(true);
        conveyor(false);

        if (third) {
          layer = front ? 24 : 5;
          for (const sign of [-1, 1]) {
            layer = front ? ((sign === 1) === right ? 24 : 20) : 5;
            const x = 0.429 + sign * 0.032;
            const lamp = 0.429 + sign * 0.036;
            pipe([pt(x,0.884,0.123),pt(x,0.884,0.213),pt(x,0.881,0.236),
              pt(lamp,0.863,0.249),pt(lamp,0.832,0.251),pt(lamp,0.823,0.239)],8,steel);
            layer = front ? 24 : 5;
            cap(lamp,0.823,0.231,25,42,steel);
            cap(lamp,0.823,0.199,67,10,dark);
            pushCylinder(...pt(lamp,0.823,0.202),65*scale,0.03*z,"z",
              {color:steel,topScale:0.38,layer:layer+1,segments:20});
          }
        } else {
          // Twin task lights on the low infeed bridge.
          layer = front ? 24 : 5;
          for (const sign of [-1, 1]) {
            const x = 0.429 + sign * 0.037;
            box(x - 0.006, 0.809, 0.098, 0.012, 0.022, 0.103, cream);
            const lamp = 0.429 + sign * 0.105;
            const arm = [];
            for (let i = 0; i <= 8; i++) {
              const a = i * Math.PI / 16;
              arm.push(pt(0.429 + sign * (0.012 + 0.093 * (1 - Math.cos(a))), 0.82, 0.203 + 0.066 * Math.sin(a)));
            }
            pipe(arm, 9, steel);
            cap(lamp, 0.82, 0.225, 100, 12, dark);
            const radii = [96, 91, 81, 64, 35];
            for (let j = 0; j < radii.length - 1; j++) {
              pushCylinder(...pt(lamp, 0.82, 0.229 + j * 0.01), radii[j] * scale, z * 0.01,
                "z", {color:steel, layer:layer + 1 + j, segments:20, stroke:"transparent", topScale:radii[j+1]/radii[j]});
            }
          }
          box(0.386, 0.808, 0.19, 0.086, 0.024, 0.014, cream);
        }

        // Rear housing and open green gantry, with two polished slide rails.
        layer = front ? 9 : 22;
        box(0.084, 0.021, deck, 0.466, 0.235, 0.125, cream);
        box(0.105, 0.023, 0.515, 0.349, 0.155, third ? 0.245 : 0.192, cream, {back:uv.door});
        layer = front ? 14 : 16;
        for (const x of [0.115, 0.465]) {
          box(x, 0.17, 0.515, 0.023, 0.122, 0.104, green, null, 0.021);
          cap(x + 0.011, 0.253, 0.545, 25, 84, dark, "x");
        }
        box(0.115, 0.172, 0.615, 0.373, 0.055, 0.016, green);
        for (const b of [0.532, 0.578]) pipe([pt(0.127, 0.255, b), pt(0.48, 0.255, b)], 17, steel);
        box(0.229, 0.239, 0.522, 0.098, 0.088, 0.095, steel, {front:uv.head});
        box(0.263, 0.257, 0.613, 0.018, 0.022, 0.128, steel);
        pipe([pt(0.248, 0.239, 0.69), pt(0.345, 0.239, 0.69)], 9, steel);
        cap(0.346, 0.239, 0.69, 17, 29, dark, "x");
        cap(0.273, 0.267, 0.74, 23, 14, dark);
        box(0.307, 0.181, 0.63, 0.037, 0.044, 0.029, steel);
        pipe([pt(0.268, 0.215, 0.631), pt(0.268, 0.29, 0.631), pt(0.268, 0.333, 0.549)], 17, dark);
        layer = front ? 17 : 14;
        box(0.19, 0.319, 0.452, 0.175, 0.125, 0.012, steel, {top:uv.screen});
        for (const x of [0.19, 0.355]) {
          pipe([pt(x, 0.24, 0.517), pt(x, 0.41, 0.517)], 15, steel);
          box(x - 0.008, 0.383, 0.501, 0.019, 0.03, 0.037, steel);
          pipe([pt(x, 0.398, 0.456), pt(x, 0.398, 0.565)], 12, steel);
          cap(x, 0.398, 0.556, 21, 15, dark);
          cap(x, 0.415, 0.49, 19, 74, dark, "y");
        }
        pipe([pt(0.27, 0.319, 0.534), pt(0.27, 0.38, 0.472)], 11, dark);

        function thirdPress() {
          // Overhead control arm, anchored on the rear cabinet.
          layer = front ? 13 : 23;
          pipe([pt(0.466, 0.065, 0.518), pt(0.466, 0.065, 0.76), pt(0.462, 0.071, 0.776),
            pt(0.454, 0.083, 0.783), pt(0.409, 0.228, 0.783), pt(0.405, 0.239, 0.776),
            pt(0.404, 0.245, 0.765), pt(0.404, 0.245, 0.736)], 33, cream);
          layer = front ? 18 : 11;
          box(0.321, 0.191, 0.633, 0.177, 0.094, 0.11, cream, {front:uv.panel});
          cap(0.404, 0.245, 0.743, 57, 24, steel);
          cap(0.404, 0.245, 0.752, 50, 15, cream);

          // Ribbed drive motor with a coupling on the right end of the gantry.
          layer = right ? 18 : 10;
          box(0.489, 0.09, 0.515, 0.061, 0.106, 0.032, steel);
          layer = right ? 19 : 10;
          for (const [x, radius, length, color] of [
            [0.494, 75, 44, dark], [0.527, 100, 150, "#484b51"], [0.556, 92, 22, dark],
            [0.563, 74, 17, "#50535a"], [0.568, 34, 20, steel], [0.578, 18, 38, "#aa966a"]
          ]) pushCylinder(...pt(x, 0.143, 0.557), radius*scale, length*scale, "x", {color, layer, segments:24});
          for (let i = 0; i < 5; i++) cap(0.502+i*0.006, 0.143, 0.557, 104, 7, dark, "x");
          cap(0.54, 0.143, 0.584, 51, 62, dark);
          cap(0.54, 0.143, 0.606, 62, 28, "#36373d");
          layer = front ? 20 : 9;
          for (const x of [0.469, 0.489]) {
            cap(x, 0.307, 0.56, 20, 78, steel, "y");
            pipe([pt(x, 0.321, 0.56), pt(x+0.02, 0.35, 0.51), pt(x+0.029, 0.37, 0.446),
              pt(x+0.022, 0.405, 0.402), pt(0.455, 0.439, 0.391)], 8, x<0.48 ? dark : steel);
          }

          // The exhaust bends towards the left above the clamp on the green crossbeam.
          layer = right ? 12 : 24;
          const stack = [];
          for (let i = 0; i <= 24; i++) {
            const t = Math.min(1, i/15);
            stack.push(pt(0.145-0.062*t*t*(3-2*t), 0.205, 0.653+0.347*i/24));
          }
          const duct = points => pushTube(points, 72*scale, "#a6adb6", {layer, fine:true, duct:true, corrugated:true});
          duct([pt(0.145, 0.205, 0.636), pt(0.106, 0.21, 0.628), pt(0.085, 0.237, 0.605),
            pt(0.08, 0.27, 0.57), pt(0.08, 0.32, 0.526), pt(0.08, 0.35, deck)]);
          layer = front ? 16 : layer + 1;
          cap(0.145, 0.205, 0.628, 72, 92, steel);
          for (const b of [0.644, 0.671, 0.685]) cap(0.145, 0.205, b, 78, 15, "#929ba6");
          pipe([pt(0.145, 0.247, 0.671), pt(0.122, 0.27, 0.69), pt(0.111, 0.27, 0.718)], 9, steel);
          layer++;
          duct(stack);
          layer++;
          pushCylinder(...stack[24], 72*scale, 12, "z", {color:dark, layer, segments:24});

          // Independent left feed rollers and the vertical squeegee cylinder.
          layer = front ? 19 : 10;
          box(0.058, 0.339, 0.504, 0.102, 0.087, 0.056, dark, {front:uv.tray});
          for (const x of [0.058, 0.154]) {
            pipe([pt(x, 0.402, deck), pt(x, 0.402, 0.554)], 14, steel);
            box(x, 0.334, 0.495, 0.006, 0.1, 0.07, steel);
          }
          for (const y of [0.35, 0.385, 0.42]) cap(0.109, y, 0.558, 17, 242, steel, "x");
          box(0.226, 0.3, 0.62, 0.013, 0.025, 0.152, steel);
          box(0.223, 0.297, 0.661, 0.035, 0.054, 0.014, steel);
          cap(0.25, 0.344, 0.581, 34, 184, dark);
          for (const b of [0.585, 0.63, 0.652]) cap(0.25, 0.344, b, 40, 19, steel);
          pipe([pt(0.25, 0.344, 0.58), pt(0.25, 0.344, 0.505)], 14, steel);
          box(0.232, 0.33, 0.489, 0.039, 0.034, 0.022, "#485e86");
          const hose = [];
          for (let i = 0; i <= 20; i++) {
            const a = i*Math.PI/20;
            hose.push(pt(0.23+0.024*(1-Math.cos(a)), 0.334-0.124*i/20, 0.663+0.15*Math.sin(a)-0.031*i/20));
          }
          pipe(hose, 8, "#ad363c");
          layer = front ? 15 : 12;
          for (const x of [0.122, 0.315, 0.479]) cap(x, 0.199, 0.631, 13, 11, "#be9c61");

          // Squeegee carriage, mounting brackets and screen rim.
          layer = front ? 18 : 10;
          for (const x of [0.19, 0.355]) {
            box(x-0.011, 0.315, 0.504, 0.024, 0.047, 0.032, steel);
            cap(x, 0.364, 0.52, 15, 23, dark, "y");
            box(x-0.002, 0.355, 0.464, 0.014, 0.067, 0.012, "#9a9990");
          }
          for (const y of [0.319, 0.437]) box(0.19, y, 0.464, 0.175, 0.008, 0.009, steel);
          box(0.264, 0.18, 0.631, 0.049, 0.047, 0.025, steel);
          cap(0.296, 0.21, 0.655, 12, 46, dark);
          pipe([pt(0.296, 0.21, 0.671), pt(0.315, 0.21, 0.681), pt(0.334, 0.21, 0.681)], 7, steel);

          // Lower air manifold and the handwheel on the transfer table.
          layer = front ? 18 : 4;
          for (const x of [0.347, 0.377]) {
            box(x, 0.504, 0.277, 0.02, 0.033, 0.033, dark);
            cap(x+0.01, 0.539, 0.277, 18, 53, "#b5965c", "y");
            pipe([pt(x+0.01, 0.557, 0.277), pt(x, 0.612, 0.24), pt(x, 0.632, 0.174),
              pt(x+0.04, 0.613, 0.116), pt(x+0.083, 0.566, 0.081), pt(x+0.108, 0.484, 0.079),
              pt(x+0.116, 0.438, 0.175)], 7, x<0.36 ? "#a93c38" : "#22639e");
          }
          layer = front ? 21 : 4;
          box(0.31, 0.493, 0.374, 0.038, 0.157, 0.009, steel);
          for (const x of [0.314, 0.342]) pipe([pt(x, 0.499, 0.385), pt(x, 0.644, 0.385)], 9, dark);
          cap(0.329, 0.573, 0.393, 20, 212, steel, "y");
          pipe([pt(0.329, 0.627, 0.393), pt(0.333, 0.628, 0.359), pt(0.355, 0.628, 0.312),
            pt(0.41, 0.62, 0.202), pt(0.443, 0.609, 0.149), pt(0.469, 0.596, 0.125),
            pt(0.484, 0.555, 0.122), pt(0.484, 0.496, 0.17)], 7, "#26659a");
          cap(0.453, 0.521, 0.398, 62, 62, dark, "y");
          cap(0.453, 0.542, 0.398, 44, 22, "#4c4c53", "y");
          cap(0.453, 0.55, 0.398, 12, 20, steel, "y");
        }

        function firstPress() {
          // Suspended control box, return lead and overhead support.
          layer = right ? 19 : 13;
          pipe([pt(0.413, 0.10, 0.7), pt(0.413, 0.10, 0.78), pt(0.427, 0.10, 0.796),
            pt(0.49, 0.10, 0.796), pt(0.5, 0.10, 0.78), pt(0.5, 0.10, 0.738)], 28, cream);
          box(0.426, 0.052, 0.62, 0.142, 0.099, 0.121, cream, {front:uv.panel});
          layer = right ? 18 : 12;
          pipe([pt(0.51, 0.099, 0.62), pt(0.516, 0.145, 0.597), pt(0.514, 0.16, 0.515)], 13, dark);
          layer = front ? 16 : 13;
          box(0.081, 0.23, 0.397, 0.085, 0.09, 0.035, cream, {front:uv.tray});
          for (const [x, color] of [[0.093,"#ba353a"], [0.115, dark]]) cap(x, 0.374, deck, 25, 43, color);

          // Blower, ribbed exhaust stack and red pneumatic line.
          layer = right ? 11 : 21;
          pushCylinder(...pt(0.064, 0.18, 0.589), 130 * scale, 137 * scale, "y", {color:dark, segments:24, layer});
          box(0.048, 0.13, 0.585, 0.032, 0.044, 0.09, steel);
          box(0.064, 0.11, 0.551, 0.048, 0.044, 0.027, steel);
          box(0.031, 0.108, 0.657, 0.066, 0.089, 0.097, steel);
          const duct = points => pushTube(points, 67 * scale, "#949ca4", {layer, fine:true, duct:true, corrugated:true});
          duct([pt(0.064, 0.15, 0.747), pt(0.064, 0.15, 1)]);
          const elbow = [];
          for (let i = 0; i <= 10; i++) {
            const a = i * Math.PI / 20;
            elbow.push(pt(0.064, 0.209 + 0.112 * Math.sin(a), 0.589 - 0.133 * (1 - Math.cos(a))));
          }
          elbow.push(pt(0.064, 0.321, deck));
          duct(elbow);
          cap(0.064, 0.15, 0.748, 75, 27, dark);
          pushCylinder(...pt(0.064, 0.15, 0.987), 70 * scale, 0.013 * z, "z", {color:steel, layer:layer + 1, segments:20});
          layer = front ? 18 : 15;
          box(0.115, 0.199, 0.63, 0.015, 0.024, 0.219, steel);
          box(0.115, 0.199, 0.841, 0.088, 0.024, 0.013, steel);
          pushCoil(pt(0.177, 0.212, 0.843), pt(0.177, 0.212, 0.63), 10, 28 * scale, 7 * scale, "#ae3640",
            {layer, fine:true, taper:true});
          const hose = [];
          for (let i = 0; i <= 16; i++) {
            const a = Math.PI * i / 16;
            hose.push(pt(0.208 + 0.044 * (1 - Math.cos(a)), 0.228 + 0.103 * i / 16, 0.625 + 0.168 * Math.sin(a)));
          }
          pipe(hose, 9, "#ab363e");
        }
        if (third) thirdPress();
        else firstPress();
        finishAssembly(first, 0, 0, 0, w, h);
        labelX = w * 0.34;
        labelY = h * 0.255;
        labelZ = z;
      } else if (item.type === "auto_printer_2") {
        const first = primitives.length;
        const { pt, box, pipe, cap, scale } = machineParts(2275, auto2, 2730);
        const uv = AUTO2_UV, cream = "#eee8d6", steel = "#c4c7cc", dark = "#414348";
        const front = camera.rotateNormal(...xf.dirWorld(0, 1, 0))[1] >= 0;
        const right = camera.rotateNormal(...xf.dirWorld(1, 0, 0))[1] >= 0;
        const bodyW = 0.55, bodyD = 0.56, deck = 0.26, roof = 0.86;
        pushShadowRect(0, 0, w * bodyW, h * bodyD, z * roof, 0.14);

        // Levelling feet, caster wheels and ventilated control cabinet.
        layer = 5;
        for (const x of [0.024, 0.526]) {
          for (const y of [0.025, 0.535]) {
            cap(x, y, 0, 38, 18, dark);
            pipe([pt(x, y, 0.007), pt(x, y, 0.05)], 14, steel);
            cap(x < 0.25 ? 0.075 : 0.475, y, 0.023, 50, 38, dark, "y");
          }
        }
        layer++;
        for (const [x, width, face] of [[0, 0.18, uv.fan], [0.18, 0.215, uv.cabinet], [0.395, 0.155, uv.fan]]) {
          box(x, 0, 0.047, width, bodyD, 0.201, cream, { front: face, back: face });
        }
        layer++;
        for (const x of [0, bodyW - 0.004]) {
          if ((x > 0) !== right) continue;
          for (const y of [0, 0.28]) box(x, y, 0.047, 0.004, 0.28, 0.201, cream, { left: uv.door, right: uv.door });
        }
        box(0, 0, 0.248, bodyW, bodyD, 0.012, steel);

        // Each wall is a separate translucent pane. Paint the distant pair
        // before the press and the near pair after it, including their frames.
        function pane(x, y, dx, dy, bottom, top) {
          pushBox(...pt(x, y, bottom), dx * w, dy * h, (top - bottom) * z, {
            layer, color: "#692538", alpha: 0.52, strokeWidth: 0.18, glass: top < roof
          });
        }
        for (const isFront of [false, true]) {
          const y = isFront ? bodyD - 0.016 : 0;
          layer = isFront === front ? 18 : 8;
          if (isFront) {
            // Open operator station between two red doors. The right door
            // stops above the outgoing conveyor.
            for (const x of [0, 0.39]) {
              const sill = x ? 0.398 : deck;
              pane(x, y, 0.16, 0.01, sill, 0.744);
              for (const post of [x, x + 0.146]) box(post, y, sill, 0.014, 0.016, 0.744 - sill, steel);
              box(x, y, sill, 0.16, 0.016, 0.014, steel);
              layer++;
              const handle = x ? 0.416 : 0.124;
              box(handle - 0.003, y + 0.012, 0.48, 0.02, 0.008, 0.058, steel);
              box(handle, y + 0.02, 0.488, 0.012, 0.006, 0.042, dark);
              for (const b of [sill + 0.044, 0.678]) box(x ? 0.532 : 0, y + 0.016, b, 0.018, 0.007, 0.026, steel);
              layer--;
            }
            layer++;
            box(0, y, 0.744, bodyW, 0.021, 0.116, cream, { front: uv.panel });
          } else {
            pane(0, y, bodyW, 0.01, deck, roof);
            for (const x of [0, 0.268, 0.536]) box(x, y, deck, 0.014, 0.016, roof - deck, steel);
          }
        }
        for (const isRight of [false, true]) {
          const x = isRight ? bodyW - 0.014 : 0;
          layer = isRight === right ? 18 : 8;
          const split = isRight ? 0.405 : bodyD;
          pane(x, 0, 0.01, split, deck, roof);
          if (isRight) {
            pane(x, split, 0.01, bodyD - split, 0.398, roof);
            box(x, split, 0.398, 0.014, bodyD - split, 0.014, steel);
          }
          for (const y of [0, split / 2, split - 0.016]) box(x, y, deck, 0.014, 0.016, roof - deck, steel);
          layer++;
          for (const y of [split / 2 - 0.043, split / 2 + 0.03]) {
            box(x, y, 0.48, 0.018, 0.018, 0.058, dark);
          }
        }

        // Press carriage, screen frame, blue drive and feed spindle.
        layer = 10;
        box(0.08, 0.08, deck, 0.37, 0.28, 0.185, dark);
        for (const x of [0.08, 0.435]) box(x, 0.16, 0.445, 0.023, 0.042, 0.32, steel);
        box(0.082, 0.16, 0.67, 0.37, 0.09, 0.052, cream);
        for (const x of [0.08, 0.344]) {
          pipe([pt(x, 0.34, 0.43), pt(x, 0.34, roof)], 57, "#636771", true);
        }
        layer++;
        box(0.095, 0.30, 0.32, 0.234, 0.135, 0.16, "#4083b5", { front: uv.drive });
        box(0.23, 0.205, 0.58, 0.145, 0.19, 0.137, steel, { front: uv.head });
        layer = 12;
        box(0.18, 0.29, 0.523, 0.235, 0.16, 0.016, cream, { top: uv.screen });
        for (const x of [0.184, 0.407]) {
          pipe([pt(x, 0.23, 0.485), pt(x, 0.45, 0.485)], 16, steel);
          pipe([pt(x, 0.425, 0.48), pt(x, 0.425, 0.557)], 13, steel);
          cap(x, 0.425, 0.547, 24, 12, dark);
        }
        for (const x of [0.18, 0.391]) {
          box(x, 0.415, 0.496, 0.018, 0.026, 0.016, dark);
          box(x, 0.378, 0.562, 0.018, 0.044, 0.028, steel);
        }
        pipe([pt(0.18, 0.405, 0.576), pt(0.432, 0.405, 0.576)], 14, steel);
        cap(0.276, 0.432, 0.435, 28, 175, cream, "y");
        pipe([pt(0.27, 0.441, 0.462), pt(0.33, 0.477, 0.456), pt(0.353, 0.472, 0.336), pt(0.372, 0.329, deck)], 8, dark);

        // Two green belts meet inside the work area. Split at the enclosure
        // so that either external run can pass behind it when orbiting.
        const junctionX = 0.302, junctionY = 0.466, beltZ = 0.345;
        for (const x of [0.283, 0.466]) {
          box(x, 0.425, deck, 0.022, 0.082, 0.053, steel);
          box(x - 0.01, 0.414, deck, 0.042, 0.104, 0.007, steel);
        }
        function track(alongX, start, end, base) {
          const cross = alongX ? junctionY : junctionX;
          const half = alongX ? 0.047 : 0.039;
          const near = alongX ? front : right;
          function strip(offset, width, bottom, height, color, from = start) {
            const xywh = alongX ? [from, cross + offset, bottom, end - from, width]
              : [cross + offset, from, bottom, width, end - from];
            box(...xywh, height, color);
          }
          layer = base;
          strip(-half, 2 * half, beltZ - 0.032, 0.018, dark);
          for (const sign of [-1, 1]) {
            layer = base + ((sign === 1) === near ? 3 : 1);
            const railStart = alongX && sign === 1 ? Math.max(start, junctionX + 0.039) : start;
            strip(sign * (half - 0.005) - 0.005, 0.01, beltZ - 0.022, 0.032, steel, railStart);
          }
          layer = base + 2;
          strip(-half + 0.01, 2 * half - 0.02, beltZ - 0.014, 0.014, "#347453");
        }
        track(false, junctionY + 0.037, bodyD, 13);
        track(true, junctionX - 0.039, bodyW, 14);
        track(true, bodyW, 0.99, right ? 21 : 1);
        track(false, bodyD, 0.99, front ? 21 : 1);
        layer = front ? 25 : 4;
        pushCylinder(...pt(junctionX, 0.99, 0.333), 24 * scale, w * 0.078, "x", {color:dark, layer});
        box(junctionX + 0.039, 0.60, 0.318, 0.043, 0.258, 0.055, cream);
        layer = front ? 20 : 0;
        for (const y of [0.613, 0.835]) box(0.33, y, 0.307, 0.054, 0.016, 0.012, steel);
        layer = right ? 20 : 0;
        for (const y of [0.414, 0.498]) {
          box(0.919, y, 0.024, 0.018, 0.02, 0.29, steel);
          cap(0.928, y + 0.01, 0, 34, 15, dark);
          pipe([pt(0.928, y + 0.01, 0.005), pt(0.928, y + 0.01, 0.034)], 11, dark);
        }
        box(0.919, 0.434, 0.067, 0.018, 0.064, 0.016, steel);
        box(0.911, 0.407, 0.298, 0.034, 0.132, 0.016, dark);
        box(0.874, 0.43, 0.245, 0.045, 0.08, 0.068, dark);
        layer = right ? 25 : 4;
        pushCylinder(...pt(0.99, junctionY, 0.333), 24 * scale, h * 0.094, "y", {color:steel, layer});
        for (const x of [0.618, 0.83]) {
          layer = right ? 20 : 0;
          box(x, 0.412, 0.304, 0.018, 0.108, 0.01, steel);
          for (const y of [0.41, 0.51]) {
            if ((y > junctionY) === front) layer = right ? 25 : 4;
            else layer = right ? 21 : 1;
            box(x, y, 0.308, 0.018, 0.012, 0.052, steel);
          }
        }

        layer = 26;
        pane(0, 0, bodyW, bodyD, roof - 0.009, roof);
        layer++;
        for (const x of [0, 0.27, 0.536]) box(x, 0, roof, 0.014, bodyD, 0.012, steel);
        for (const y of [0, 0.26, 0.544]) box(0, y, roof, bodyW, 0.016, 0.012, steel);

        // Ribbed exhaust elbows and signal tower.
        layer++;
        for (const [x, reach] of [[0.08, 0.17], [0.344, 0.25]]) {
          box(x - 0.04, 0.298, 0.864, 0.08, 0.084, 0.012, steel);
          const points = [];
          for (let i = 0; i <= 8; i++) {
            const a = i * Math.PI / 16;
            points.push(pt(x, 0.34 - 0.07 * (1 - Math.cos(a)), 0.876 + 0.072 * Math.sin(a)));
          }
          points.push(pt(x, 0.34 - reach, 0.948));
          if (reach > 0.2) {
            for (let i = 1; i <= 8; i++) {
              const a = i * Math.PI / 16;
              points.push(pt(x, 0.09 - 0.04 * Math.sin(a), 0.876 + 0.072 * Math.cos(a)));
            }
            box(x - 0.04, 0.01, 0.864, 0.08, 0.084, 0.012, steel);
          } else {
            pushCylinder(...pt(x, 0.159, 0.948), 75 * scale, 29 * scale, "y", {color:steel, layer:front ? 28 : 30});
          }
          pushTube(points, 65 * scale, "#666b73", {layer: layer + 1, fine: true, duct: x > 0.2, corrugated: true});
        }
        layer += 2;
        for (const [b, len, color] of [[0.873, 0.035, steel], [0.908, 0.026, "#219457"], [0.934, 0.03, "#d63435"], [0.964, 0.005, cream]]) {
          pushCylinder(...pt(0.03, 0.524, b), 29 * scale, len * z, "z", {color, layer:layer++});
        }
        const gold = "#efb937";
        layer = front ? 34 : 28;
        box(0.147, 0.414, 0.872, 0.024, 0.105, 0.029, cream);
        pushCoil(pt(0.171, 0.466, 0.885), pt(0.568, 0.466, 0.885), 17, 36 * scale, 6 * scale, gold, {layer, fine:true, taper:true});
        layer = right ? 35 : 8;
        pushCoil(pt(0.568, 0.466, 0.885), pt(0.568, 0.233, 0.352), 15, 34 * scale, 6 * scale, gold, {layer, fine:true, taper:true});
        box(0.547, 0.219, 0.326, 0.028, 0.028, 0.031, steel);
        finishAssembly(first, 0, 0, 0, w, h);
        labelX = w * bodyW / 2;
        labelY = h * bodyD / 2;
        labelZ = z;
      } else if (item.type === "auto_printer_4") {
        const first = primitives.length;
        const { pt, box, pipe, cap, scale } = machineParts(2730, auto4, 2730);
        const uv = AUTO4_UV, cream = "#f0ebda", steel = "#c5c9ce", dark = "#363941";
        const front = camera.rotateNormal(...xf.dirWorld(0, 1, 0))[1] >= 0;
        const right = camera.rotateNormal(...xf.dirWorld(1, 0, 0))[1] >= 0;
        const left = 0.092, width = 0.47, depth = 0.54, deck = 0.264, roof = 0.786;
        const edge = left + width, mid = left + width / 2;
        const auxX = 0.576, auxY = 0.135, auxW = 0.228, auxD = 0.39;
        const green = "#336d53", blue = "#2b4766";
        pushShadowRect(w * left, 0, w * width, h * depth, z * roof, 0.14);
        pushShadowRect(w * auxX, h * auxY, w * auxW, h * auxD, z * 0.53, 0.12);

        function chassis(x, y, dx, dy, base) {
          layer = base;
          for (const a of [x + 0.017, x + dx - 0.017]) {
            for (const b of [y + 0.022, y + dy - 0.022]) {
              cap(a, b, 0, 36, 16, dark);
              pipe([pt(a, b, 0.005), pt(a, b, 0.049)], 13, steel);
              const wheel = a < x + dx / 2 ? a + 0.042 : a - 0.042;
              cap(wheel, b, 0.022, 50, 38, dark, "y");
              cap(wheel, b, 0.022, 23, 46, steel, "y");
            }
          }
          layer++;
          box(x, y, 0.043, dx, dy, 0.014, cream);
        }
        chassis(left, 0, width, depth, 13);
        layer = 15;
        for (const x of [left, mid]) box(x, 0, 0.057, width / 2, depth, deck - 0.057, cream,
          { front: uv.base, back: uv.base });
        layer++;
        box(left, 0, deck - 0.008, width, depth, 0.016, steel);

        // Smoke-tinted doors and side panes surround the carriage.
        // Sort the far walls before the internals and the near walls after them.
        function glass(x, y, b, dx, dy, dz, alpha = 0.70) {
          pushBox(...pt(x, y, b), w * dx, h * dy, z * dz, {
            layer, color: "#23242a", alpha, strokeWidth: 0.19, glass: dy < 0.01 && x < mid && dz > 0.02 ? "smoked" : false
          });
        }
        for (const isFront of [false, true]) {
          const y = isFront ? depth - 0.015 : 0;
          const wall = isFront === front ? 26 : 17;
          layer = wall;
          for (const x of [left, mid]) glass(x + 0.006, y, deck, width / 2 - 0.012, 0.009, roof - deck);
          layer++;
          for (const x of [left, mid - 0.007, edge - 0.014]) {
            const sill = isFront === front ? 0.054 : deck;
            box(x, y, sill, 0.014, 0.015, roof - sill, steel);
          }
          if (isFront) {
            layer = front ? 29 : 16;
            for (const sign of [-1, 1]) {
              const handle = mid + sign * 0.027;
              cap(handle, depth + 0.004, 0.512, 31, 43, dark, "y");
              cap(handle, depth + 0.018, 0.512, 30, 16, steel, "y");
              const hinge = sign < 0 ? left : edge - 0.018;
              for (const b of (front ? [0.085, 0.221, 0.313, 0.701] : [0.313, 0.701])) {
                box(hinge, depth, b, 0.018, 0.006, 0.022, dark);
                cap(hinge + 0.009, depth + 0.005, b, 8, 58, steel);
              }
            }
            box(left + 0.026, depth, 0.492, 0.029, 0.004, 0.032, dark, {front:uv.warning});
          }
        }
        for (const isRight of [false, true]) {
          const x = isRight ? edge - 0.013 : left;
          layer = isRight === right ? 25 : 17;
          glass(x, 0.015, deck, 0.009, depth - 0.03, roof - deck);
          layer++;
          box(x, 0.014, deck, 0.013, depth - 0.028, 0.013, steel);
          if (isRight === right) box(x, 0.014, 0.126, 0.013, depth - 0.028, 0.01, steel);
        }

        layer = 19;
        box(0.16, 0.063, deck, 0.345, 0.285, 0.121, dark);
        for (const [x, y, height] of [[0.179, 0.198, 0.331], [0.288, 0.09, 0.355], [0.403, 0.207, 0.312]]) {
          box(x, y, deck, 0.083, 0.135, height, blue);
          box(x, y, deck + height * 0.64, 0.083, 0.135, 0.012, dark);
        }
        box(0.316, 0.361, deck, 0.108, 0.092, 0.115, blue);
        box(0.15, 0.368, deck, 0.157, 0.094, 0.084, dark, {front:uv.press});
        layer = 20;
        for (const b of [0.401, 0.442]) pipe([pt(0.132, 0.377, b), pt(0.471, 0.377, b)], 14, steel);
        for (const x of [0.169, 0.303]) {
          box(x, 0.331, 0.345, 0.017, 0.119, 0.115, steel);
          cap(x + 0.008, 0.392, 0.46, 20, 41, dark);
        }
        box(0.154, 0.344, 0.366, 0.194, 0.125, 0.012, steel);
        box(0.164, 0.355, 0.378, 0.174, 0.103, 0.005, green);
        cap(0.387, 0.15, 0.576, 83, 207, dark, "x");
        pipe([pt(0.39, 0.15, 0.611), pt(0.39, 0.15, 0.658), pt(0.424, 0.15, 0.696),
          pt(0.542, 0.15, 0.743)], 58, "#6a7078", true);

        layer = 30;
        glass(left, 0, roof - 0.008, width, depth, 0.008, 0.44);
        layer++;
        for (const x of [left, edge - 0.014]) box(x, 0, roof, 0.014, depth, 0.014, steel);
        for (const y of [0, depth / 2, depth - 0.016]) box(left, y, roof, width, 0.016, 0.014, steel);
        layer = front ? 33 : 28;
        box(mid - 0.031, depth, 0.782, 0.062, 0.007, 0.068, "#ececef", {front:uv.number});
        layer = 34;
        const beaconX = edge - 0.019;
        cap(beaconX, 0.512, 0.799, 27, 14, cream);
        pipe([pt(beaconX, 0.512, 0.8), pt(beaconX, 0.512, 0.851)], 11, steel);
        for (const [b, color] of [[0.847, "#3cb371"],[0.867, "#d13e37"],[0.887, cream]]) {
          cap(beaconX, 0.512, b, 25, b === 0.887 ? 12 : 54, color);
        }

        // Green infeed turns into the left side of the enclosure.
        const infeed = right ? 2 : 36;
        const beltZ = 0.317, feedX = 0.048, end = 0.986;
        layer = infeed;
        box(0.016, 0.34, beltZ - 0.03, 0.064, end - 0.34, 0.021, steel);
        box(0.08, 0.34, beltZ - 0.03, 0.012, 0.078, 0.021, steel);
        layer++;
        box(0.023, 0.34, beltZ - 0.02, 0.05, end - 0.34, 0.02, green);
        box(0.073, 0.34, beltZ - 0.02, 0.019, 0.078, 0.02, green);
        // Cantilever bracket tying the external rail to the left wall.
        box(0.025, 0.349, 0.267, 0.067, 0.058, 0.022, dark);
        pipe([pt(0.043, 0.38, 0.278), pt(left, 0.38, 0.209)], 18, steel);
        layer = 22;
        box(left, 0.34, beltZ - 0.02, 0.086, 0.078, 0.02, green);
        layer = infeed + (front ? 3 : 0);
        pushCylinder(...pt(feedX, end, beltZ - 0.01), z * 0.01, w * 0.05, "x",{layer, color:green, segments:20});
        for (const sign of [-1, 1]) {
          const x = feedX + sign * 0.028;
          layer = infeed + ((sign === 1) === right ? 4 : 0);
          box(x - 0.003, 0.42, beltZ + 0.01, 0.006, 0.527, 0.012, green);
          cap(x, end, beltZ - 0.01, 29, 19, steel, "x");
          for (const y of [0.49, 0.688, 0.846]) {
            box(x - 0.007, y, beltZ - 0.016, 0.014, 0.014, 0.041, dark);
            cap(x, y + 0.007, beltZ + 0.025, 14, 18, dark);
          }
        }
        layer = infeed + 2;
        box(0.008, 0.68, 0.315, 0.012, 0.066, 0.021, dark);
        box(0.004, 0.678, 0.331, 0.049, 0.071, 0.042, cream, {front:uv.sensor});
        const loop = [];
        for (let i = 0; i <= 12; i++) {
          const a = i * Math.PI / 12;
          loop.push(pt(0.028, 0.713 - 0.05 * (1 - Math.cos(a)), 0.373 + 0.071 * Math.sin(a)));
        }
        pipe([...loop, pt(0.028, 0.613, 0.327)], 12, dark);

        // The shorter cream unit has its own base, fan, inspection hatch and outfeed.
        const aux = right ? 42 : 1;
        chassis(auxX, auxY, auxW + 0.021, auxD, aux);
        layer = aux + 2;
        box(auxX, auxY, 0.057, auxW, auxD, 0.176, cream, {front:uv.door, right:uv.fan, back:uv.door});
        box(auxX, auxY, 0.233, auxW, auxD, 0.013, steel);
        box(auxX, auxY, 0.246, auxW, auxD, 0.254, cream);
        // Bevel the two long shoulders of the lid.
        const bevel = 0.022;
        box(auxX + bevel, auxY, 0.5, auxW - bevel * 2, auxD, 0.025, cream);
        for (const sign of [-1, 1]) {
          const x = sign < 0 ? auxX : auxX + auxW - bevel;
          pushBox(...pt(x, auxY, 0.5), w * bevel, h * auxD, z * (sign < 0 ? 0.001 : 0.025),
            {color:cream, topRise:-sign * z * 0.024, layer, strokeWidth:0.26});
        }
        layer = aux + (front ? 3 : 0);
        box(0.603, 0.525, 0.277, 0.172, 0.009, 0.205, cream, {front:uv.hatch});
        cap(0.606, 0.538, 0.405, 16, 29, dark, "y");
        for (const b of [0.295, 0.439]) box(0.773, 0.531, b, 0.015, 0.007, 0.024, dark);
        layer = aux + (right ? 4 : 0);
        box(0.804, 0.225, 0.448, 0.002, 0.204, 0.043, cream, {right:uv.brand});
        box(0.804, 0.317, 0.26, 0.087, 0.111, 0.144, cream, {right:uv.tunnel});
        box(0.826, 0.351, 0.404, 0.035, 0.045, 0.015, "#dbab43");
        cap(0.843, 0.373, 0.419, 25, 24, "#c23e3a");
        layer = aux + (right ? 5 : 0);
        box(0.804, 0.338, 0.241, 0.179, 0.068, 0.021, steel);
        box(0.885, 0.347, 0.262, 0.098, 0.05, 0.01, "#dabd79");
        for (const y of [0.341, 0.395]) box(0.885, y, 0.261, 0.098, 0.008, 0.014, dark);
        pushCylinder(...pt(0.983, 0.372, 0.257), z * 0.015, h * 0.065, "y",
          {layer:layer + (right ? 1 : -1), color:"#b09d78", segments:20});

        // Blower, flexible exhaust and cable running down to the wheeled base.
        layer = aux + 7;
        box(0.646, 0.281, 0.525, 0.076, 0.141, 0.008, dark);
        box(0.658, 0.3, 0.533, 0.059, 0.089, 0.089, dark);
        cap(0.688, 0.325, 0.595, 103, 169, dark, "y");
        layer = aux + (front ? 8 : 6);
        for (let i = 0; i < 6; i++) cap(0.688, 0.389 + i * 0.009, 0.588, 74, 12, "#50525a", "y");
        cap(0.688, 0.445, 0.588, 62, 30, dark, "y");
        cap(0.688, 0.453, 0.588, 34, 21, "#636773", "y");
        layer = aux + 9;
        box(0.649, 0.28, 0.628, 0.079, 0.095, 0.008, steel);
        box(0.742, 0.381, 0.525, 0.025, 0.06, 0.035, steel,{right:uv.meter});
        const duct = points => pushTube(points, 73 * scale, "#a5adb6",
          {layer, fine:true, corrugated:true, duct:true});
        layer = aux + (front ? 6 : 9);
        duct([pt(0.688, 0.303, 0.592), pt(0.688, 0.24, 0.592), pt(0.688, 0.211, 0.581),
          pt(0.688, 0.192, 0.56), pt(0.688, 0.19, 0.525)]);
        layer = aux + (right ? 9 : 0);
        pipe([pt(0.767, 0.399, 0.54), pt(0.8, 0.407, 0.52), pt(0.822, 0.427, 0.478),
          pt(0.844, 0.422, 0.403), pt(0.831, 0.447, 0.386), pt(0.815, 0.494, 0.215),
          pt(0.811, 0.512, 0.103), pt(0.82, 0.507, 0.06)], 7, steel);
        // The upper end stays above the enclosure even from the far side.
        const stack = [];
        for (let i = 0; i <= 28; i++) {
          const t = i / 28;
          const bend = Math.min(1, Math.max(0, (t - 0.17) / 0.68));
          stack.push(pt(0.688 - 0.114 * bend * bend * (3 - 2 * bend), 0.325, 0.635 + 0.361 * t));
        }
        layer = aux + 10;
        duct(stack.slice(0, 14));
        layer = 53;
        duct(stack.slice(13));
        pushCylinder(...stack[28], 73 * scale, z * 0.004, "z", {layer:54, color:dark, segments:24});
        finishAssembly(first, 0, 0, 0, w, h);
        labelX = w * 0.42;
        labelY = h * 0.31;
        labelZ = z;
      } else if (item.type === "auto_printer") {
        // Seungjin Automatic Rotary Printer: cream cabinet, bright lime-green overhead gantry, rotary index dial wheel, swinging cream control box, tall silver exhaust duct, right infeed chute & front green outfeed belt + twin dome lamps
        const cream = "#e8e1cd";
        const creamTop = "#f5f0e2";
        const lime = "#84c05c";
        const limeTop = "#9dd677";
        const cabH = z * 0.62;
        pushShadowRect(0, 0, w, h, z * 1.1, 0.14);

        // Main cream boxy machine enclosure on leveling feet
        pushBox(w * 0.08, h * 0.12, 65, w * 0.66, h * 0.66, cabH, { color: cream, topColor: creamTop });
        // Rear taller cream enclosure housing
        pushBox(w * 0.18, h * 0.08, cabH + 65, w * 0.42, h * 0.22, z * 0.34, { color: cream, topColor: creamTop });
        // Central metallic circular rotary indexing dial wheel
        pushWheel(w * 0.44, h * 0.48, cabH * 0.78, Math.min(w, h) * 0.24, "y", "#94a3b8", { fill: "#cbd5e1", spokes: 6, rimMm: 30, depthBias: 2 });

        // Signature bright lime-green overhead print gantry + red coiled air hose!
        pushBox(w * 0.16, h * 0.22, cabH + 65, w * 0.50, h * 0.16, z * 0.16, { color: lime, topColor: limeTop });
        pushBox(w * 0.34, h * 0.24, cabH + z * 0.18, w * 0.14, h * 0.24, z * 0.24, { color: "#cbd5e1", topColor: "#eef2f6" });
        pushCoil([w * 0.24, h * 0.22, cabH + z * 0.16], [w * 0.28, h * 0.26, cabH + z * 0.46], 7, 28, 9, "#c94048", { depthBias: 3 });

        // Swinging top-right cream control box with colored pilot lamps
        pushTube([
          [w * 0.56, h * 0.20, cabH + z * 0.36],
          [w * 0.66, h * 0.26, cabH + z * 0.42],
          [w * 0.68, h * 0.36, cabH + z * 0.36]
        ], 26, cream, { depthBias: 3 });
        pushBox(w * 0.60, h * 0.32, cabH + z * 0.16, w * 0.18, h * 0.18, z * 0.22, { color: cream, topColor: creamTop, depthBias: 3 });
        pushBox(w * 0.63, h * 0.49, cabH + z * 0.28, 36, 18, 36, { color: "#22c55e", depthBias: 4 });
        pushBox(w * 0.68, h * 0.49, cabH + z * 0.28, 36, 18, 36, { color: "#ef4444", depthBias: 4 });
        pushBox(w * 0.73, h * 0.49, cabH + z * 0.28, 36, 18, 36, { color: "#eab308", depthBias: 4 });

        // Back-left tall corrugated silver exhaust blower & vertical flue pipe
        pushCylinder(w * 0.14, h * 0.24, cabH * 0.72, 95, 110, "y", { color: "#475569" });
        pushTube([
          [w * 0.14, h * 0.22, cabH * 0.78],
          [w * 0.14, h * 0.20, z * 1.44]
        ], 68, "#bfc8d4", { corrugated: true, depthBias: 2 });

        // Right-side angled silver gravity infeed chute
        pushTube([
          [w * 0.96, h * 0.32, cabH * 0.92],
          [w * 0.76, h * 0.54, cabH * 0.60],
          [w * 0.62, h * 0.58, cabH * 0.46]
        ], 52, "#c6cfd9", { depthBias: 2 });

        // Front-bottom protruding forest-green outfeed conveyor + twin domed silver inspection lamps
        pushBox(w * 0.34, h * 0.76, 120, w * 0.14, h * 0.24, 90, { color: "#3d7a57", topColor: "#50946d" });
        pushBox(w * 0.34, h * 0.94, 0, 42, 42, 140, { color: "#94a3b8" });
        pushBox(w * 0.44, h * 0.94, 0, 42, 42, 140, { color: "#94a3b8" });
        pushCylinder(w * 0.30, h * 0.80, 260, 68, 52, "z", { color: "#cbd5e1" });
        pushCylinder(w * 0.52, h * 0.82, 260, 68, 52, "z", { color: "#cbd5e1" });

        labelZ = z * 1.15 + 140;
      } else if (item.type === "cabinet_dryer") {
        const first = primitives.length;
        const { box, pt, pipe, scale } = machineParts(2275, cabinetDryer, 1365, 1365);
        const uv = CABINET_DRYER_UV;
        const cream = "#efe8d3", iron = "#51565a", steel = "#a1a6a7";
        const front = camera.rotateNormal(...xf.dirWorld(0, 1, 0))[1] > 0;
        const right = camera.rotateNormal(...xf.dirWorld(1, 0, 0))[1] > 0;
        const cylinder = (x, y, b, radius, length, color, axis = "z") =>
          pushCylinder(...pt(x, y, b), radius * scale, length, axis,
            { minRadius: 2, segments: 16, color, layer, stroke: "#464a4d" });
        pushShadowRect(0, h * 0.18, w * 0.805, h * 0.725, z * 0.73, 0.1, 1);

        // Levelling pads, casters and oven shell.
        for (const x of [0.043, 0.762]) {
          for (const y of [0.215, 0.87]) {
            cylinder(x, y, 0, 34, z * 0.009, iron);
            cylinder(x, y, 0.009, 14, z * 0.038, steel);
            const wheelX = x < 0.5 ? x + 0.065 : x - 0.065;
            cylinder(wheelX, y, 0.021, 45, w * 0.034, "#34383b", "x");
            box(wheelX - 0.023, y - 0.026, 0.029, 0.046, 0.052, 0.018, steel);
          }
        }
        layer = 4;
        box(0, 0.18, 0.046, 0.805, 0.725, 0.028, "#d7ceb8");
        layer = 5;
        box(0, 0.18, 0.074, 0.805, 0.725, 0.656, cream,
          { top: uv.top, left: uv.shell, right: uv.shell, back: uv.shell });

        // The door and side cabinet protrude even when viewed from the rear.
        layer = front ? 6 : 1;
        box(0.072, 0.905, 0.082, 0.658, 0.012, 0.598, "#454749");
        layer++;
        box(0.073, 0.917, 0.083, 0.654, 0.045, 0.596, cream, { front: uv.door });
        for (const b of [0.13, 0.563]) {
          cylinder(0.053, 0.933, b, 20, z * 0.075, steel);
          cylinder(0.053, 0.933, b + 0.016, 22, z * 0.04, "#c6c9c9");
        }
        if (front) {
          layer = 8;
          box(0.631, 0.962, 0.376, 0.071, 0.008, 0.041, steel);
          box(0.744, 0.905, 0.369, 0.043, 0.02, 0.054, steel);
          layer++;
          box(0.703, 0.914, 0.387, 0.071, 0.073, 0.021, "#82898e");
          box(0.535, 0.975, 0.39, 0.177, 0.025, 0.014, "#bfc4c6");
          cylinder(0.707, 0.983, 0.385, 18, z * 0.027, steel);
        }
        layer = right ? 10 : 2;
        box(0.805, 0.30, 0.355, 0.019, 0.48, 0.314, iron);
        layer++;
        box(0.824, 0.30, 0.355, 0.176, 0.48, 0.314, cream, { front: uv.controls, right: uv.access });

        // Motor and exhaust blower on the roof. The outlet terminates at the saved height.
        layer = 12;
        box(0.31, 0.474, 0.73, 0.19, 0.175, 0.008, cream);
        box(0.34, 0.326, 0.73, 0.13, 0.097, 0.027, steel);
        layer = front ? 13 : 18;
        const duct = [pt(0.405, 0.37, 0.792)];
        for (let i = 0; i <= 10; i++) {
          const a = i * Math.PI / 20;
          duct.push(pt(0.405, 0.238 - 0.168 * Math.sin(a), 0.869 - 0.077 * Math.cos(a)));
        }
        duct.push(pt(0.405, 0.07, 0.994));
        pushTube(duct, 70 * scale, "#767f87", { layer, fine: true, duct: true, corrugated: true });
        layer = front ? 14 : 17;
        cylinder(0.405, 0.392, 0.792, 118, h * 0.1, "#9da6a9", "y");
        cylinder(0.405, 0.475, 0.792, 62, h * 0.12, steel, "y");
        layer = front ? 15 : 13;
        cylinder(0.405, 0.56, 0.738, 99, z * 0.012, steel);
        layer++;
        cylinder(0.405, 0.56, 0.75, 76, z * 0.074, "#727b80");
        if (camera.zoom > 1) {
          for (let i = 0; i < 20; i++) {
            const a = i * Math.PI / 10, dx = Math.cos(a), dy = Math.sin(a);
            if (camera.rotateNormal(...xf.dirWorld(dx, dy, 0))[1] <= 0) continue;
            const x = w * 0.405 + 77 * scale * dx, y = h * 0.56 + 77 * scale * dy;
            pipe([[x, y, z * 0.751], [x, y, z * 0.82]], 6, "#c0c7c8");
          }
        }
        layer++;
        cylinder(0.405, 0.56, 0.82, 87, z * 0.025, "#a6aeaf");
        pushWheel(...pt(0.405, 0.56, 0.845), 62 * scale, "z", iron,
          { segments: 24, spokes: 12, rimMm: 6, fine: true, fill: "#92999c", layer: layer + 1 });
        layer = right ? 19 : 12;
        box(0.45, 0.52, 0.764, 0.062, 0.083, 0.044, steel);
        for (const [y, start] of [[0.39, 0.56], [0.325, 0.39]]) {
          const cable = Array.from({ length: 15 }, (_, i) => {
            const t = i / 14;
            return pt(0.492 + 0.311 * t, start + (y - start) * t * t * (3 - 2 * t),
              0.737 + 0.045 * (1 - t) ** 6);
          });
          pipe(cable, 9, "#424348");
          if (right) {
            const drop = Array.from({ length: 7 }, (_, i) => {
              const a = i * Math.PI / 12;
              return pt(0.803 + 0.057 * Math.sin(a), y, 0.703 + 0.034 * Math.cos(a));
            });
            pipe([...drop, pt(0.86, y, 0.672)], 9, "#424348");
            cylinder(0.86, y, 0.669, 19, z * 0.012, steel);
          }
        }
        layer = 20;
        cylinder(0.405, 0.07, 0.99, 72, z * 0.01, steel);
        pushWheel(...pt(0.405, 0.07, 1), 60 * scale, "z", "#939ba1",
          { segments: 16, fine: true, fill: "#424950", rimMm: 6, layer: 21 });
        finishAssembly(first, 0, 0, 0, w, h);
        labelZ = z;
      } else if (item.type === "hot_dryer" || item.type === "heat_dryer") {
        pushShadowRect(0, 0, w, h, z, 0.14);
        pushBox(w * 0.05, h * 0.05, 0, w * 0.90, h * 0.90, z * 0.82, { color: "#e5ddd1", topColor: "#f4efe8" });
        pushBox(w * 0.10, h * 0.91, z * 0.12, w * 0.38, 45, z * 0.60, { color: itemColor });
        pushBox(w * 0.52, h * 0.91, z * 0.12, w * 0.38, 45, z * 0.60, { color: itemColor });
        pushCylinder(w * 0.30, h * 0.48, z * 0.82, Math.min(w, h) * 0.11, z * 0.26, "z", { color: "#94a3b8" });
        pushCylinder(w * 0.70, h * 0.48, z * 0.82, Math.min(w, h) * 0.11, z * 0.26, "z", { color: "#94a3b8" });
        labelZ = z * 1.12 + 200;
      } else if (item.type === "packing_station") {
        const bench = global.SeungjinFloorPlan.buildBenchParts(item);
        const facing = camera.rotateNormal(...xf.dirWorld(0, 1, 0))[1];
        const fromRight = camera.rotateNormal(...xf.dirWorld(1, 0, 0))[1] > 0;
        const ink = "#161920", chrome = "#b9c3cb";
        // Extrude rounded cushions using the same paired rings as the cylinder renderer.
        function cushion(part, back, layer) {
          const { x, y, z0, w: width, h: depth, zh } = part;
          const height = back ? zh : depth;
          const radius = Math.min(width, height) * 0.23;
          const pA = [], pB = [];
          const project = (a, b, c) => camera.project(...xf.toWorld(a, b, c));
          for (let corner = 0; corner < 4; corner++) {
            const u = x + (corner === 0 || corner === 3 ? width - radius : radius);
            const v = corner < 2 ? height - radius : radius;
            for (let i = 0; i <= 4; i++) {
              const t = (corner + i / 4) * Math.PI / 2;
              const px = u + radius * Math.cos(t), py = v + radius * Math.sin(t);
              if (back) {
                const lean = py / height * depth * 0.67;
                pA.push(project(px, y + lean, z0 + py));
                pB.push(project(px, y + lean + depth, z0 + py));
              } else {
                pA.push(project(px, y + py, z0));
                pB.push(project(px, y + py, z0 + zh));
              }
            }
          }
          primitives.push({ kind: "cylinder", itemId: item.id, pA, pB, axis: back ? "y" : "z",
            color: back ? "#111216" : "#202024", stroke: ink, layer, sortKey: pA[0].ry });
        }
        pushShadowRect(0, 0, w, bench.deckDepth, z * 0.85, 0.10, 1);
        for (const station of bench.modules) {
          const deck = station.find(p => p.role === "deck");
          const seat = station.find(p => p.role === "seat");
          const back = station.find(p => p.role === "back");
          const size = seat.w, cx = seat.x + size / 2, cy = seat.y + seat.h / 2;
          const first = primitives.length;
          for (const part of station) {
            const { x, y, z0, w: dx, h: dy, zh, role, color } = part;
            if (role === "seat" || role === "back" || role === "support" || role === "column") continue;
            const nearX = (x + dx / 2 > cx) === fromRight;
            const nearY = (y + dy / 2 > bench.deckDepth / 2) === (facing > 0);
            const layer = role === "deck" ? 6 : role === "rail" ? (nearY ? 3 : 1)
              : role === "side" ? (nearX ? 3 : 1) : (nearX ? 2 : 0) + (nearY ? 2 : 0);
            pushBox(x, y, z0, dx, dy, zh, {
              color, topColor: role === "deck" ? "#faf6eb" : undefined, layer,
              stroke: "rgba(44,40,32,.9)", strokeWidth: 0.27, material: packingFrame, textures: PACKING_UV[role]
            });
          }
          finishAssembly(first, deck.x, deck.y, 0, deck.w, deck.h);

          const chair = primitives.length;
          pushShadowRect(seat.x, seat.y, size, seat.h, z * 0.56, 0.11, 0.9);
          const stem = (start, end, radius, color, layer) => pushCylinder(cx, cy, z * start,
            radius * size, z * (end - start), "z", { color, layer, minRadius: 1 });
          for (let i = 0; i < 5; i++) {
            const t = (i * 2 / 5 + 0.02) * Math.PI;
            const x = cx + size * 0.62 * Math.cos(t), y = cy + size * 0.62 * Math.sin(t);
            const r = Math.min(size * 0.055, z * 0.03);
            pushCylinder(x, y, r, r, size * 0.075, "x", { minRadius: 1, color: "#23252a", layer: 0 });
            pushTube([[cx, cy, z * 0.13], [x, y, z * 0.083], [x, y, 1.8 * r]],
              size * 0.033, chrome, { layer: 1, fine: true });
          }
          stem(0.067, 0.161, 0.10, chrome, 2);
          stem(0.161, 0.37, 0.066, chrome, 3);
          stem(0.37, 0.47, 0.044, "#d7dadd", 4);
          stem(0.445, 0.478, 0.17, ink, 5);
          // Split the footrest at the camera tangents so the post hides its rear half.
          const phase = Math.atan2(facing, camera.rotateNormal(...xf.dirWorld(1, 0, 0))[1]);
          for (let i = 0; i < 3; i++) {
            const t = i * 2 * Math.PI / 3;
            pushTube([[cx, cy, z * 0.197], [cx + size * 0.49 * Math.cos(t), cy + size * 0.49 * Math.sin(t), z * 0.197]],
              size * 0.015, chrome, { layer: Math.cos(t - phase) > 0 ? 3.6 : 2.4, fine: true });
          }
          for (const sign of [-1, 1]) {
            const ring = Array.from({ length: 17 }, (_, i) => {
              const t = phase + Math.PI * (i / 16 - 0.5);
              return [cx + sign * size * 0.49 * Math.cos(t), cy + sign * size * 0.49 * Math.sin(t), z * 0.197];
            });
            pushTube(ring, size * 0.021, chrome, { layer: sign > 0 ? 4.5 : 1.5, fine: true });
          }
          const rear = facing > 0;
          cushion(seat, false, 8);
          cushion(back, true, rear ? 9 : 7);
          const postY = cy + size * 0.585;
          const bend = [cx, postY - size * 0.085, z * 0.434];
          pushTube([[cx, cy, z * 0.434], bend], size * 0.042, "#27282d", { layer: 5.5 });
          pushTube([bend, [cx, postY - size * 0.025, z * 0.447], [cx, postY, z * 0.482],
            [cx, postY, z * 0.81]], size * 0.042, "#27282d", { layer: rear ? 10 : 6 });
          pushBox(cx - size * 0.135, postY - size * 0.04, z * 0.735, size * 0.27, size * 0.105, z * 0.137,
            { layer: rear ? 11 : 5.5, color: "#292a2f", stroke: ink, strokeWidth: 0.26 });
          finishAssembly(chair, seat.x, seat.y, 0, size, seat.h);
        }
        labelY = bench.deckDepth / 2;
        labelZ = bench.labelZ;
      } else if (item.type === "powder_bench" || item.type === "general_bench") {
        const plain = item.type === "general_bench";
        const bench = global.SeungjinFloorPlan.buildBenchParts(item);
        const { vertical } = bench;
        const front = camera.rotateNormal(...xf.dirWorld(vertical ? 1 : 0, vertical ? 0 : 1, 0))[1] > 0;
        pushShadowRect(0, 0, w, h, plain ? z : z * 0.52, 0.09, 1);
        for (const station of bench.modules) {
          const first = primitives.length;
          const deck = station.find(part => part.role === "deck");
          for (const part of station) {
            const { x, y, z0, w: dx, h: dy, zh, role } = part;
            const cx = x + dx / 2, cy = y + dy / 2;
            if (role === "foot" || role === "stud") {
              pushCylinder(cx, cy, z0, dx / 2, zh, "z", { color: part.color, minRadius: 2, layer: 0 });
              continue;
            }
            const opts = { ...part, strokeWidth: 0.32, stroke: "rgba(39,45,48,.82)" };
            if (plain && role === "deck") {
              opts.material = benchWood;
              opts.textures = vertical ? BENCH_WOOD_VERTICAL : BENCH_WOOD;
            }
            if (role === "leg") {
              const atFront = vertical ? cx > w / 2 : cy > h / 2;
              opts.layer = front === atFront ? 3 : 1;
            }
            if (role === "bracket") {
              if (vertical) opts.topRise = -zh * 0.87;
              else opts.drop = zh * 0.87;
            }
            pushBox(x, y, z0, dx, dy, zh, opts);
            if (role === "lamp") {
              const radius = Math.min(22, zh * 0.38, dx * 0.28, dy * 0.28);
              pushCylinder(cx, cy, z0 - radius, radius, vertical ? dy : dx, vertical ? "y" : "x",
                { minRadius: 2, color: "#e0eaf2", layer: 7.5 });
            }
            if (role === "post" && front) {
              // The slots face the operator. Keep them on the post when flipped.
              for (let i = 0; i < 9; i++) {
                const start = z0 + zh * (0.17 + 0.074 * i);
                const px = vertical ? x + dx : cx;
                const py = vertical ? cy : y + dy;
                pushTube([[px, py, start], [px, py, start + zh * 0.035]], dx * 0.095,
                  "#69665d", { layer: 6.5, fine: true, outline: false });
              }
            }
          }
          finishAssembly(first, deck.x, deck.y, 0, deck.w, deck.h);
        }
        labelZ = bench.labelZ;
      } else if (item.type === "workbench") {
        const bench = global.SeungjinFloorPlan.buildWorkbenchParts(item);
        pushShadowRect(0, 0, w, h, bench.gantryH * 0.72, 0.13);
        for (const module of bench.modules) {
          const first = primitives.length;
          for (const part of module) {
            pushBox(part.x, part.y, part.z0, part.w, part.h, part.zh, part);
          }
          const tabletop = module.find((part) => part.layer === 3);
          finishAssembly(first, tabletop.x, tabletop.y, 0, tabletop.w, tabletop.h);
        }
        labelZ = bench.labelZ;
      } else if (item.type === "storage_rack") {
        // Multi-bay industrial pallet racking automatically tiled along the longer axis!
        const rackH = clamp(z, 1600, 3200);
        pushShadowRect(0, 0, w, h, rackH * 0.82, 0.14);
        const longLen = isVert ? h : w;
        const shortLen = isVert ? w : h;
        const bayCount = clamp(Math.round(longLen / 1550), 1, 18);
        const bayLen = longLen / bayCount;
        const postT = clamp(shortLen * 0.09, 55, 110);
        const levels = [0.06, 0.37, 0.68];
        const beamH = 75;
        const uprightCol = "#4b6584";
        const beamCol = "#d9822b";

        for (let b = 0; b <= bayCount; b++) {
          const along = b * bayLen - (b === bayCount ? postT : 0);
          if (!isVert) {
            pushBox(along, 0, 0, postT, postT, rackH, { color: uprightCol, strokeWidth: 0.7 });
            pushBox(along, h - postT, 0, postT, postT, rackH, { color: uprightCol, strokeWidth: 0.7 });
          } else {
            pushBox(0, along, 0, postT, postT, rackH, { color: uprightCol, strokeWidth: 0.7 });
            pushBox(w - postT, along, 0, postT, postT, rackH, { color: uprightCol, strokeWidth: 0.7 });
          }
        }

        for (let b = 0; b < bayCount; b++) {
          const along = b * bayLen;
          const bayInner = bayLen - postT * 1.1;
          for (let lv = 0; lv < levels.length; lv++) {
            const lz = rackH * levels[lv];
            // Orange/amber horizontal load beams (front & back)
            if (!isVert) {
              pushBox(along, 0, lz, bayLen, postT * 0.75, beamH, { color: beamCol, topColor: "#f0a450", strokeWidth: 0.65 });
              pushBox(along, h - postT * 0.75, lz, bayLen, postT * 0.75, beamH, { color: beamCol, topColor: "#f0a450", strokeWidth: 0.65 });
              // Wooden pallet + cardboard boxes on this shelf bay
              const pCount = bayInner > 1300 ? 2 : 1;
              const pW = (bayInner - 80 * (pCount + 1)) / pCount;
              for (let p = 0; p < pCount; p++) {
                const seed = itemIndex * 97 + b * 17 + lv * 7 + p * 3;
                if (lv === 2 && seeded(seed * 1.9) < 0.12) continue;
                pushPalletStack(
                  along + postT * 0.55 + 80 + p * (pW + 80),
                  postT * 0.6,
                  lz + beamH,
                  Math.max(260, pW),
                  Math.max(220, h - postT * 1.2),
                  rackH * 0.25,
                  seed
                );
              }
            } else {
              pushBox(0, along, lz, postT * 0.75, bayLen, beamH, { color: beamCol, topColor: "#f0a450", strokeWidth: 0.65 });
              pushBox(w - postT * 0.75, along, lz, postT * 0.75, bayLen, beamH, { color: beamCol, topColor: "#f0a450", strokeWidth: 0.65 });
              const pCount = bayInner > 1300 ? 2 : 1;
              const pD = (bayInner - 80 * (pCount + 1)) / pCount;
              for (let p = 0; p < pCount; p++) {
                const seed = itemIndex * 97 + b * 17 + lv * 7 + p * 3;
                if (lv === 2 && seeded(seed * 1.9) < 0.12) continue;
                pushPalletStack(
                  postT * 0.6,
                  along + postT * 0.55 + 80 + p * (pD + 80),
                  lz + beamH,
                  Math.max(220, w - postT * 1.2),
                  Math.max(260, pD),
                  rackH * 0.25,
                  seed
                );
              }
            }
          }
        }
        labelZ = rackH + 150;
      } else if (item.type === "shipping_zone") {
        // Crisp blue floor zone pad + stacked wooden pallets + yellow hand pallet jack!
        pushFloorQuad(0, 0, w, h, { fill: readZoneShowBg(item) ? "rgba(59, 130, 246, 0.06)" : null, stroke: "#3b82f6", lineWidth: 2 });
        const pW = clamp(Math.min(w, h) * 0.34, 720, 1120);
        const pD = pW * 0.92;
        const pad = Math.max(180, Math.min(w, h) * 0.08);
        const palletSpots = [];
        if (w >= pW * 2 + pad * 3 && h >= pD * 2 + pad * 3) {
          palletSpots.push([pad, pad], [pad, h - pad - pD], [pad + pW + 180, pad]);
          if (w >= pW * 3 + pad * 3) palletSpots.push([pad + pW + 180, h - pad - pD]);
        } else {
          palletSpots.push([pad, pad]);
        }
        palletSpots.forEach(([px, py], idx) => {
          const stackH = idx === 2 ? 980 : 840;
          pushShadowRect(px, py, pW, pD, stackH, 0.12);
          pushPalletStack(px, py, 0, pW, pD, stackH, itemIndex * 31 + idx * 11 + (idx === 2 ? 4 : 0));
        });
        // Yellow hand pallet jack parked in the open corner of the shipping zone
        if (w >= 1600 && h >= 1400) {
          const jackScale = clamp(Math.min(w, h) / 2800, 0.72, 1.08);
          const jx = w - pad - 560 * jackScale;
          const jy = h - pad - 1180 * jackScale;
          pushShadowRect(jx, jy, 500 * jackScale, 1100 * jackScale, 520, 0.09);
          pushPalletJack(jx, jy, jackScale);
        }
        labelZ = 980;
      } else if (item.type === "conveyor") {
        const beltZ = clamp(z, 650, 1050);
        pushShadowRect(0, 0, w, h, beltZ, 0.11);
        const leg = 65;
        if (!isVert) {
          const legs = clamp(Math.round(w / 1200) + 1, 2, 8);
          for (let i = 0; i < legs; i++) {
            const lx = (w - leg) * (i / (legs - 1));
            pushBox(lx, h * 0.08, 0, leg, leg, beltZ, { color: "#64748b" });
            pushBox(lx, h * 0.92 - leg, 0, leg, leg, beltZ, { color: "#64748b" });
          }
          pushBox(0, 0, beltZ, w, h, 95, { color: "#94a3b8", topColor: "#cbd5e1" });
          pushBox(20, h * 0.14, beltZ + 80, w - 40, h * 0.72, 32, { color: "#334155", topColor: "#475569" });
        } else {
          const legs = clamp(Math.round(h / 1200) + 1, 2, 8);
          for (let i = 0; i < legs; i++) {
            const ly = (h - leg) * (i / (legs - 1));
            pushBox(w * 0.08, ly, 0, leg, leg, beltZ, { color: "#64748b" });
            pushBox(w * 0.92 - leg, ly, 0, leg, leg, beltZ, { color: "#64748b" });
          }
          pushBox(0, 0, beltZ, w, h, 95, { color: "#94a3b8", topColor: "#cbd5e1" });
          pushBox(w * 0.14, 20, beltZ + 80, w * 0.72, h - 40, 32, { color: "#334155", topColor: "#475569" });
        }
        labelZ = beltZ + 280;
      } else if (item.type === "pallet" || item.type === "stacked_pallet") {
        const isStacked = item.type === "stacked_pallet" || z >= 450;
        const deckH = isStacked ? Math.min(180, z * 0.5) : z;
        const stackH = z;
        const first = primitives.length;
        pushShadowRect(0, 0, w, h, stackH * 0.72, 0.16);
        pushPlasticPallet(0, 0, 0, w, h, deckH);
        if (isStacked) {
          const tiers = item.type === "stacked_pallet" ? 6 : clamp(Math.round((stackH - deckH) / 240), 2, 6);
          const tierH = (stackH - deckH) / tiers;
          const pitchX = w * 0.477, pitchY = h * 0.318;
          for (let lv = 0; lv < tiers; lv++) {
            for (let gx = 0; gx < 2; gx++) {
              for (let gy = 0; gy < 3; gy++) {
                const tone = ["#d6b186", "#d1ad82", "#d9b78b"][(lv + gx + gy) % 3];
                pushBox(
                  w * 0.028 + gx * pitchX, h * 0.028 + gy * pitchY, deckH + lv * tierH,
                  pitchX - w * 0.01, pitchY - h * 0.01, tierH,
                  { color: tone, topColor: "#eccb9f", stroke: "#634a34", strokeWidth: 0.34,
                    tape: true, layer: 3 + lv, carton: { gx, gy, top: lv === tiers - 1 } }
                );
              }
            }
          }
        }
        finishAssembly(first, 0, 0, 0, w, h);
        labelZ = stackH;
      } else if (item.type === "air_conditioner_1" || item.type === "air_conditioner_2") {
        const wide = item.type === "air_conditioner_1";
        // Keep the slats on the cabinet face to avoid dozens of tiny meshes at room scale.
        const first = primitives.length;
        const baseH = Math.max(4, z * 0.03);
        const edge = { stroke: "#454645", strokeWidth: 0.28 };
        pushShadowRect(0, 0, w, h, z, 0.11, 1);
        pushBox(w * 0.015, h * 0.025, 0, w * 0.97, h * 0.95, baseH,
          { ...edge, color: "#c5c4be", layer: 0 });
        pushBox(0, 0, baseH, w, h, z - baseH,
          { ...edge, color: "#f4f3ee", topColor: "#faf9f4", material: wide ? ac1 : ac2, textures: wide ? AC1_UV : AC2_UV });
        finishAssembly(first, 0, 0, 0, w, h);
        labelZ = z;
      } else if (item.type === "screw_compressor") {
        const first = primitives.length;
        const { box, pt, pipe, scale } = machineParts(1820, compressor, 1365);
        const steel = "#434850";
        const leftVisible = camera.rotateNormal(...xf.dirWorld(-1, 0, 0))[1] > 0;
        pushShadowRect(w * 0.08, h * 0.02, w * 0.91, h * 0.96, z * 0.72, 0.12, 1);
        layer = 1;
        for (const x of [0.065, 0.87]) {
          for (const y of [0.055, 0.82]) {
            box(x, y, 0, 0.13, 0.125, 0.009, steel);
            box(x + 0.026, y, 0.009, 0.079, 0.125, 0.029, steel);
          }
        }
        layer = 2;
        box(0.08, 0.02, 0.038, 0.91, 0.96, 0.053, steel);
        layer = 3;
        box(0.08, 0.02, 0.091, 0.91, 0.96, 0.60, "#2f78ae",
          xf.mirrored ? { ...COMPRESSOR_UV, front: [0, 490, 544, 480] } : COMPRESSOR_UV);
        layer = 4;
        box(0.08, 0.02, 0.691, 0.91, 0.96, 0.03, steel, { top: COMPRESSOR_UV.top });

        // Brass air tap and return elbow on the left panel.
        if (leftVisible) {
          layer = 5;
          pipe([pt(0.08, 0.24, 0.632), pt(0.022, 0.24, 0.632)], 17, "#bc975b");
          for (const x of [0.04, 0.073]) {
            pushCylinder(...pt(x, 0.24, 0.632), 26 * scale, 16 * scale, "x",
              { color: "#b49a72", minRadius: 2, layer });
          }
          pipe([pt(0.026, 0.24, 0.632), pt(0.014, 0.22, 0.632), pt(0.014, 0.075, 0.632)], 16, "#adb2b4");
          pipe([pt(0.051, 0.24, 0.632), pt(0.051, 0.24, 0.655)], 9, steel);
          box(0.005, 0.226, 0.655, 0.056, 0.028, 0.009, "#c84532");
        }

        // Project shared cross-sections around a quarter turn so the ribs meet at the bend.
        const cx = w * 0.32, cy = h * 0.57;
        const r = Math.min(w * 0.14, h * 0.205, z * 0.105);
        const bend = r * 1.25, elbowZ = z - r - bend;
        layer = 6;
        box(0.15, 0.315, 0.721, 0.34, 0.51, 0.007, "#c7c8c6");
        const detail = camera.zoom > 1.5;
        const segments = detail ? 20 : 12;
        pushCylinder(cx, cy, z * 0.728, r * 1.055, elbowZ - z * 0.728, "z",
          { color: "#616974", segments, layer: 7 });
        pushCylinder(cx, cy, z * 0.728 + (elbowZ - z * 0.728) * 0.43,
          r * 1.07, Math.min(20 * scale, (elbowZ - z * 0.728) * 0.25), "z",
          { color: "#c4c7c9", segments, layer: 7.5 });
        let previous;
        function rib(angle, extension, rim = false) {
          const sin = Math.sin(angle), cos = Math.cos(angle);
          const ring = Array.from({ length: segments }, (_, i) => {
            const a = i * Math.PI * 2 / segments;
            const sweep = bend + r * Math.sin(a);
            return camera.project(...xf.toWorld(cx + r * Math.cos(a),
              cy - bend + sweep * cos - extension, elbowZ + sweep * sin));
          });
          if (previous) {
            const depth = camera.project(...xf.toWorld(cx, cy - bend + bend * cos - extension,
              elbowZ + bend * sin)).depth;
            primitives.push({ kind: "cylinder", itemId: item.id, pA: previous, pB: ring,
              color: rim ? "#c4c6c9" : "#535c66", stroke: "rgba(24,30,39,.76)",
              layer: 8, sortKey: depth, axis: "duct" });
          }
          previous = ring;
        }
        const turns = detail ? 13 : 7, runs = detail ? 10 : 5;
        for (let i = 0; i <= turns; i++) rib(i * Math.PI / (2 * turns), 0);
        const straight = cy - bend - h * 0.045;
        for (let i = 1; i <= runs; i++) rib(Math.PI / 2, straight * i / runs, i === runs);
        const outletVisible = camera.rotateNormal(...xf.dirWorld(0, -1, 0))[1] > 0;
        pushCylinder(cx, h * 0.026, z - r, r, h * 0.038, "y",
          { color: "#313943", segments, layer: outletVisible ? 9 : 7 });
        if (outletVisible) {
          pushCylinder(cx, h * 0.01, z - r, r * 0.91, h * 0.019, "y",
            { color: "#090f17", segments, layer: 10, stroke: "#15191d" });
        }
        finishAssembly(first, 0, 0, 0, w, h);
        labelZ = z;
      } else if (item.type === "compressor") {
        pushShadowRect(0, 0, w, h, z, 0.13);
        pushBox(w * 0.08, h * 0.12, 0, w * 0.84, h * 0.76, z * 0.18, { color: "#475569" });
        pushCylinder(w * 0.50, h * 0.50, z * 0.48, Math.min(w, h) * 0.30, Math.max(w, h) * 0.76, isVert ? "y" : "x", { color: itemColor });
        pushBox(w * 0.32, h * 0.30, z * 0.72, w * 0.36, h * 0.36, z * 0.28, { color: "#334155", topColor: "#64748b" });
        labelZ = z + 220;
      } else if (item.type === "entrance" || item.shape === "entry") {
        pushFloorQuad(0, 0, w, h, { fill: "rgba(37, 99, 235, 0.10)", stroke: "#2563eb", lineWidth: 1.5 });
        const post = Math.max(120, Math.min(w, h) * 0.42);
        const portalH = clamp(z, 2000, 2600);
        if (!isVert) {
          pushBox(0, (h - post) / 2, 0, post, post, portalH, { color: "#3b82f6" });
          pushBox(w - post, (h - post) / 2, 0, post, post, portalH, { color: "#3b82f6" });
          pushBox(0, (h - post) / 2, portalH - 130, w, post, 130, { color: "#2563eb", topColor: "#60a5fa" });
        } else {
          pushBox((w - post) / 2, 0, 0, post, post, portalH, { color: "#3b82f6" });
          pushBox((w - post) / 2, h - post, 0, post, post, portalH, { color: "#3b82f6" });
          pushBox((w - post) / 2, 0, portalH - 130, post, h, 130, { color: "#2563eb", topColor: "#60a5fa" });
        }
        labelZ = portalH + 220;
      } else if (item.type === "office_partition") {
        // Modular office partition: gray anodized aluminum frame, warm cream fabric body,
        // upper clear glass transom window, bottom aluminum skirt, and bilateral stabilizer T-feet.
        const openings = typeof doorOpeningsFn === "function" ? doorOpeningsFn(item, doors) : [];
        const partH = clamp(z, 900, 3000);
        const totalLen = isVert ? h : w;
        const footThick = isVert ? w : h;
        const vCenter = footThick / 2;
        const panelT = clamp(footThick * 0.42, 20, 72);
        const vPanel0 = vCenter - panelT / 2;

        const baseH = Math.round(partH * 0.068);
        const topRailH = Math.round(partH * 0.032);
        const transomH = Math.round(partH * 0.030);
        const glassH = Math.round(partH * 0.175);
        const transomZ = Math.max(baseH + 180, partH - topRailH - glassH - transomH);
        const glassZ0 = transomZ + transomH;
        const actualGlassH = Math.max(80, partH - topRailH - glassZ0);

        const defaultFabric = String(itemColor || "").toUpperCase() === "#D6CEB8";
        const fabricCol = defaultFabric ? "#e5decb" : shadeColor(itemColor, 0.24);
        const fabricTop = defaultFabric ? "#efe9dc" : shadeColor(itemColor, 0.36);
        const frameCol = "#969ea7";
        const frameTop = "#b6bec7";
        const footCol = "#9fa7b0";
        const footTop = "#bec6ce";
        const bracketCol = "#8a929c";
        const seamCol = "#626a73";

        const boxUV = (u0, v0, z0, du, dv, dz, opts) => {
          if (isVert) pushBox(v0, u0, z0, dv, du, dz, opts);
          else pushBox(u0, v0, z0, du, dv, dz, opts);
        };
        const cylUV = (uC, vC, zC, radius, length, opts) => {
          if (isVert) pushCylinder(vC, uC, zC, radius, length, "z", opts);
          else pushCylinder(uC, vC, zC, radius, length, "z", opts);
        };
        const shadowUV = (u0, v0, du, dv, hMm, opacity) => {
          if (isVert) pushShadowRect(v0, u0, dv, du, hMm, opacity);
          else pushShadowRect(u0, v0, du, dv, hMm, opacity);
        };

        const cuts = openings.sort((a, b) => a.from - b.from);
        let cursor = 0;
        const spans = [];
        for (const cut of cuts) {
          if (cut.from > cursor + 0.01) spans.push([cursor, cut.from]);
          cursor = Math.max(cursor, cut.to);
        }
        if (cursor < 0.99) spans.push([cursor, 1]);
        if (!spans.length) spans.push([0, 1]);

        for (const [a, b] of spans) {
          const spanU0 = a * totalLen;
          const spanLen = (b - a) * totalLen;
          if (spanLen < 120) continue;
          const panelCount = Math.max(1, Math.round(spanLen / 910));
          const bayW = spanLen / panelCount;
          const stileW = clamp(bayW * 0.042, 24, 36);
          const fabricT = panelT * 0.78;
          const glassT = Math.max(12, panelT * 0.28);
          const footHalf = clamp(footThick * 1.45, 190, 235);
          const footW = clamp(bayW * 0.055, 38, 52);
          const footH = 22;
          const glideR = Math.min(20, footW * 0.44);

          shadowUV(spanU0, vPanel0, spanLen, panelT, partH * 0.65, 0.11);

          for (let i = 0; i < panelCount; i++) {
            const bayU0 = spanU0 + i * bayW;
            const bayU1 = bayU0 + bayW;
            const bayMid = (bayU0 + bayU1) / 2;
            const innerU0 = bayU0 + stileW;
            const innerW = Math.max(40, bayW - stileW * 2);

            // Determine which side (+v vs -v) faces the camera so near feet always paint in front of the skirt
            const camPlus = camera.toCam(...xf.toWorld(isVert ? vCenter + footHalf : bayMid, isVert ? bayMid : vCenter + footHalf, 24));
            const camMinus = camera.toCam(...xf.toWorld(isVert ? vCenter - footHalf : bayMid, isVert ? bayMid : vCenter - footHalf, 24));
            const plusIsNear = (camPlus.ry + camPlus.rz * 0.24) >= (camMinus.ry + camMinus.rz * 0.24);

            const bayFirst = primitives.length;

            // Stabilizer T-feet (2 per bay near left & right corners like real modular office partitions)
            const footPositions = bayW >= 520
              ? [bayU0 + Math.min(115, bayW * 0.13), bayU1 - Math.min(115, bayW * 0.13)]
              : [bayMid];
            for (const fu of footPositions) {
              for (const sign of [-1, 1]) {
                const isNear = (sign > 0) === plusIsNear;
                const flayer = isNear ? 3 : 1;
                const barV0 = sign > 0 ? vCenter + panelT * 0.35 : vCenter - footHalf;
                const barLen = footHalf - panelT * 0.35;
                // Flat gray metal stabilizer arm
                boxUV(fu - footW / 2, barV0, 12, footW, barLen, footH, {
                  color: footCol,
                  topColor: footTop,
                  stroke: "rgba(55, 65, 81, 0.50)",
                  strokeWidth: 0.7,
                  layer: flayer
                });
                // Circular leveling glide pad at outer tip
                const glideV = vCenter + sign * (footHalf - glideR * 1.05);
                cylUV(fu, glideV, 7, glideR, 14, {
                  color: "#6b7280",
                  topColor: "#b8c0c9",
                  stroke: "rgba(51, 65, 85, 0.55)",
                  layer: flayer
                });
                // Vertical mounting bracket clamping the bottom aluminum skirt
                const brV0 = sign > 0 ? vCenter + panelT / 2 - 2 : vCenter - panelT / 2 - 11;
                boxUV(fu - footW * 0.52, brV0, 20, footW * 1.04, 13, baseH + 34, {
                  color: bracketCol,
                  topColor: "#aab2bc",
                  stroke: "rgba(55, 65, 81, 0.52)",
                  strokeWidth: 0.65,
                  layer: flayer
                });
              }
            }

            // Bottom aluminum raceway skirt
            boxUV(bayU0 + 2, vPanel0, 0, bayW - 4, panelT, baseH, {
              color: "#9aa2ab",
              topColor: frameTop,
              stroke: "rgba(60, 70, 84, 0.50)",
              strokeWidth: 0.75,
              layer: 2
            });

            // Left & right vertical aluminum stiles (cleanly bounded between skirt and top rail)
            const stileH = Math.max(80, partH - topRailH - baseH);
            boxUV(bayU0 + 2, vPanel0, baseH, stileW - 2, panelT, stileH, {
              color: frameCol,
              topColor: frameTop,
              stroke: "rgba(60, 70, 84, 0.50)",
              strokeWidth: 0.7,
              layer: 2
            });
            boxUV(bayU1 - stileW, vPanel0, baseH, stileW - 2, panelT, stileH, {
              color: frameCol,
              topColor: frameTop,
              stroke: "rgba(60, 70, 84, 0.50)",
              strokeWidth: 0.7,
              layer: 2
            });

            // Vertical inter-panel reveal joint channel between adjacent bays
            if (i < panelCount - 1) {
              boxUV(bayU1 - 3, vPanel0 + 3, 0, 6, panelT - 6, partH, {
                color: seamCol,
                topColor: "#78818c",
                stroke: "rgba(38, 46, 58, 0.55)",
                strokeWidth: 0.5,
                layer: 2
              });
            }

            // Lower warm cream-beige fabric panel (slightly recessed inside aluminum stiles)
            boxUV(innerU0, vCenter - fabricT / 2, baseH, innerW, fabricT, transomZ - baseH, {
              color: fabricCol,
              topColor: fabricTop,
              stroke: "rgba(128, 120, 104, 0.34)",
              strokeWidth: 0.6,
              layer: 2
            });

            // Horizontal transom bar between fabric body and upper glass window
            boxUV(innerU0, vPanel0, transomZ, innerW, panelT, transomH, {
              color: frameCol,
              topColor: frameTop,
              stroke: "rgba(60, 70, 84, 0.50)",
              strokeWidth: 0.7,
              layer: 2
            });

            // Upper clear translucent glass window with diagonal sheen
            boxUV(innerU0, vCenter - glassT / 2, glassZ0, innerW, glassT, actualGlassH, {
              color: "#d8eaf6",
              topColor: "#eef6fc",
              alpha: 0.38,
              glass: true,
              stroke: "rgba(100, 116, 139, 0.42)",
              strokeWidth: 0.6,
              layer: 2
            });

            // Top aluminum cap rail
            boxUV(bayU0 + 2, vPanel0, partH - topRailH, bayW - 4, panelT, topRailH, {
              color: frameCol,
              topColor: "#c2cad2",
              stroke: "rgba(60, 70, 84, 0.52)",
              strokeWidth: 0.75,
              layer: 2
            });

            if (isVert) finishAssembly(bayFirst, vPanel0, bayU0, 0, panelT, bayW);
            else finishAssembly(bayFirst, bayU0, vPanel0, 0, bayW, panelT);
          }
        }
        labelZ = partH + 180;
      } else if (item.shape === "wall") {
        const openings = typeof doorOpeningsFn === "function" ? doorOpeningsFn(item, doors) : [];
        const wallH = clamp(z, 1800, 3000);
        const cuts = openings.sort((a, b) => a.from - b.from);
        let cursor = 0;
        const spans = [];
        for (const cut of cuts) {
          if (cut.from > cursor + 0.01) spans.push([cursor, cut.from]);
          cursor = Math.max(cursor, cut.to);
        }
        if (cursor < 0.99) spans.push([cursor, 1]);
        if (!spans.length) spans.push([0, 1]);
        for (const [a, b] of spans) {
          if (isVert) {
            pushBox(0, a * h, 0, w, (b - a) * h, wallH, { color: "#dfe3e8", topColor: "#f1f3f6" });
            pushShadowRect(0, a * h, w, (b - a) * h, wallH * 0.75, 0.11);
          } else {
            pushBox(a * w, 0, 0, (b - a) * w, h, wallH, { color: "#dfe3e8", topColor: "#f1f3f6" });
            pushShadowRect(a * w, 0, (b - a) * w, h, wallH * 0.75, 0.11);
          }
        }
        labelZ = wallH + 200;
      } else if (item.shape === "pillar") {
        const pilH = clamp(z, 2200, 3400);
        const shaftScale = 0.84;
        pushShadowRect(0, 0, w, h, pilH * 0.8, 0.15, shaftScale);
        pushBox(0, 0, 0, w, h, 140, { color: "#94a3b8" });
        pushBox(w * 0.08, h * 0.08, 140, w * shaftScale, h * shaftScale, pilH - 140, { color: "#cbd5e1", topColor: "#e2e8f0" });
        labelZ = pilH + 220;
      } else if ((item.type === "cart_line" || item.shape === "line") && Array.isArray(item.points) && item.points.length >= 2) {
        const tapeW = clamp(Number(item.tapeWidthMm) || 50, 10, 300);
        const halfW = tapeW * 0.5;
        const isHazard = item.lineStyle === "hazard";
        const isDashed = item.lineStyle === "dashed";
        const worldPts = item.points.map((pt) => [
          item.x + (Number(pt?.x) || 0),
          item.y + (Number(pt?.y) || 0)
        ]);
        const strips = [];
        let bestLen = -1;
        let bestSeg = null;

        for (let i = 1; i < worldPts.length; i++) {
          const [ax, ay] = worldPts[i - 1];
          const [bx, by] = worldPts[i];
          const dx = bx - ax;
          const dy = by - ay;
          const len = Math.hypot(dx, dy);
          if (len < 1) continue;
          const ux = dx / len;
          const uy = dy / len;
          const nx = -uy;
          const ny = ux;
          if (len > bestLen) {
            bestLen = len;
            bestSeg = { ax, ay, bx, by, ux, uy, nx, ny, len };
          }

          const emitStrip = (u0, u1) => {
            const sx = ax + ux * u0;
            const sy = ay + uy * u0;
            const ex = ax + ux * u1;
            const ey = ay + uy * u1;
            const pts = [
              camera.project(sx - nx * halfW, sy - ny * halfW, 3),
              camera.project(ex - nx * halfW, ey - ny * halfW, 3),
              camera.project(ex + nx * halfW, ey + ny * halfW, 3),
              camera.project(sx + nx * halfW, sy + ny * halfW, 3)
            ];
            const hazardStripes = [];
            if (isHazard) {
              const pitch = Math.max(150, tapeW * 3.6);
              const stripeW = pitch * 0.5;
              const slant = tapeW * 0.95;
              for (let u = u0 - slant; u < u1 + slant; u += pitch) {
                const poly = [
                  [ax + ux * u - nx * halfW, ay + uy * u - ny * halfW],
                  [ax + ux * (u + stripeW) - nx * halfW, ay + uy * (u + stripeW) - ny * halfW],
                  [ax + ux * (u + stripeW - slant) + nx * halfW, ay + uy * (u + stripeW - slant) + ny * halfW],
                  [ax + ux * (u - slant) + nx * halfW, ay + uy * (u - slant) + ny * halfW]
                ].map(([px, py]) => camera.project(px, py, 3.5));
                hazardStripes.push(poly);
              }
            }
            strips.push({ pts, hazardStripes });
          };

          if (isDashed) {
            const dashLen = Math.max(160, tapeW * 3);
            const gapLen = Math.max(100, tapeW * 1.8);
            const period = dashLen + gapLen;
            for (let u = 0; u < len; u += period) {
              emitStrip(u, Math.min(len, u + dashLen));
            }
          } else {
            emitStrip(-halfW, len + halfW);
          }
        }

        const labelText = item.showName === true ? String(item.name || "").trim() : "";
        let label = null;
        if (labelText && bestSeg) {
          const mx = (bestSeg.ax + bestSeg.bx) / 2;
          const my = (bestSeg.ay + bestSeg.by) / 2;
          const sizeScale = 0.72;
          const badgeH = clamp(tapeW * 3.1, 200, 280) * sizeScale;
          const estTextW = Math.max(480, labelText.length * 190 + 210);
          const badgeW = Math.min(estTextW, Math.max(300, bestSeg.len - tapeW)) * sizeScale;
          const oPt = camera.project(mx, my, 4.5);
          const forward = camera.project(mx + bestSeg.ux * 100, my + bestSeg.uy * 100, 4.5);
          const dirSign = forward.x < oPt.x ? -1 : 1;
          const uPt = camera.project(mx + bestSeg.ux * 100 * dirSign, my + bestSeg.uy * 100 * dirSign, 4.5);
          const vPt = camera.project(mx + bestSeg.nx * 100 * dirSign, my + bestSeg.ny * 100 * dirSign, 4.5);
          label = {
            text: labelText,
            align: "center",
            position: "center",
            sizeScale,
            badgeW,
            badgeH,
            ox: oPt.x,
            oy: oPt.y,
            ux: (uPt.x - oPt.x) / 100,
            uy: (uPt.y - oPt.y) / 100,
            vx: (vPt.x - oPt.x) / 100,
            vy: (vPt.y - oPt.y) / 100
          };
        }

        floorPads.push({
          kind: "taped-zone",
          itemId: item.id,
          zoneType: "cart_line",
          isHazard,
          tapeColor: isHazard ? "#facc15" : itemColor,
          fill: null,
          pts: [
            camera.project(item.x, item.y, 2),
            camera.project(item.x + w, item.y, 2),
            camera.project(item.x + w, item.y + h, 2),
            camera.project(item.x, item.y + h, 2)
          ],
          strips,
          label
        });

        const anchorPt = camera.project(item.x + w / 2, item.y + h / 2, 120);
        labelAnchors.push({
          item,
          x: anchorPt.x,
          y: anchorPt.y,
          depth: anchorPt.depth,
          floorCorners: [
            camera.project(item.x, item.y, 4),
            camera.project(item.x + w, item.y, 4),
            camera.project(item.x + w, item.y + h, 4),
            camera.project(item.x, item.y + h, 4)
          ],
          stripPolys: strips.map((s) => s.pts)
        });
        continue;
      } else if (TAPED_ZONE_TYPES.has(item.type)) {
        // Industrial floor-taping zone: solid colored tape (작업대기/작업완료) or black-yellow hazard tape (구획)
        // with a perspective-projected floor label on the selected edge or center.
        const isHazard = item.type === "hazard_zone";
        const fp = global.SeungjinFloorPlan;
        const defaultTapeW = clamp(Math.min(w, h) * 0.085, 70, 110);
        const tapeMm = fp.getTapeWidth(item);
        const tapeW = tapeMm ?? defaultTapeW;
        const align = readZoneLabelAlign(item);
        const position = fp.explicitZoneLabelPosition(item);
        const sizeScale = fp.getZoneLabelSize(item) / 100;
        const projQuad = (x0, y0, qw, qh, zMm = 3) => [
          xf.toWorld(x0, y0, zMm),
          xf.toWorld(x0 + qw, y0, zMm),
          xf.toWorld(x0 + qw, y0 + qh, zMm),
          xf.toWorld(x0, y0 + qh, zMm)
        ].map((p) => camera.project(p[0], p[1], p[2]));

        const showBg = readZoneShowBg(item);
        const innerFill = !showBg
          ? null
          : (isHazard ? "rgba(250, 204, 21, 0.14)" : shadeColor(itemColor, 0.78, 0.18));

        const strips = [
          { x0: 0, y0: 0, sw: w, sh: tapeW, horiz: true },
          { x0: 0, y0: h - tapeW, sw: w, sh: tapeW, horiz: true },
          { x0: 0, y0: tapeW, sw: tapeW, sh: Math.max(0, h - tapeW * 2), horiz: false },
          { x0: w - tapeW, y0: tapeW, sw: tapeW, sh: Math.max(0, h - tapeW * 2), horiz: false }
        ].filter((s) => s.sw > 0 && s.sh > 0).map((s) => {
          const pts = projQuad(s.x0, s.y0, s.sw, s.sh, 3);
          const hazardStripes = [];
          if (isHazard) {
            const pitch = 210;
            const stripeW = 105;
            const slant = tapeW * 0.95;
            if (s.horiz) {
              for (let u = -slant; u < s.sw + slant; u += pitch) {
                const poly = [
                  [s.x0 + u, s.y0],
                  [s.x0 + u + stripeW, s.y0],
                  [s.x0 + u + stripeW - slant, s.y0 + s.sh],
                  [s.x0 + u - slant, s.y0 + s.sh]
                ].map(([px, py]) => camera.project(...xf.toWorld(px, py, 3.5)));
                hazardStripes.push(poly);
              }
            } else {
              for (let v = -slant; v < s.sh + slant; v += pitch) {
                const poly = [
                  [s.x0, s.y0 + v],
                  [s.x0 + s.sw, s.y0 + v - slant],
                  [s.x0 + s.sw, s.y0 + v + stripeW - slant],
                  [s.x0, s.y0 + v + stripeW]
                ].map(([px, py]) => camera.project(...xf.toWorld(px, py, 3.5)));
                hazardStripes.push(poly);
              }
            }
          }
          return { pts, hazardStripes };
        });

        // Follow the chosen edge and turn the lettering toward the camera.
        const labelText = item.showName === false ? "" : String(item.name || "").trim();
        const badgeH = clamp(defaultTapeW * 2.85, 240, 320) * sizeScale;
        const placement = position && fp.zoneLabelAnchor(position, w, h, tapeW / 2);
        const vertical = placement?.vertical === true;
        const span = vertical ? h : w;
        const estTextW = Math.max(540, labelText.length * 200 + 230);
        const maxBadgeW = Math.max(320, span - defaultTapeW * 1.4);
        const badgeW = Math.min(estTextW, maxBadgeW) * sizeScale;
        const minX = tapeW + badgeW / 2 + 16;
        const maxX = Math.max(minX, w - tapeW - badgeW / 2 - 16);
        const legacyX = align === "left"
          ? minX
          : align === "right"
            ? maxX
            : w / 2;
        const anchorX = placement?.x ?? legacyX;
        const labelY = placement?.y ?? h - tapeW * (tapeMm ? 0.5 : 0.15);
        const u = vertical ? [0, -100] : [100, 0];
        const v = vertical ? [100, 0] : [0, 100];
        // The five edge choices refer to the displayed rectangle as in 2D
        // and print, even if a symmetric taped zone has been reflected.
        const labelXf = position ? makeItemTransform({ ...item, flipX: false, flipY: false }) : xf;
        const oPt = camera.project(...labelXf.toWorld(anchorX, labelY, 4.5));
        const forward = camera.project(...labelXf.toWorld(anchorX + u[0], labelY + u[1], 4.5));
        const dirSign = forward.x < oPt.x ? -1 : 1;
        const vSign = labelXf.mirrored ? -dirSign : dirSign;
        const uPt = camera.project(...labelXf.toWorld(anchorX + u[0] * dirSign, labelY + u[1] * dirSign, 4.5));
        const vPt = camera.project(...labelXf.toWorld(anchorX + v[0] * vSign, labelY + v[1] * vSign, 4.5));

        floorPads.push({
          kind: "taped-zone",
          itemId: item.id,
          zoneType: item.type,
          isHazard,
          tapeColor: isHazard ? "#facc15" : itemColor,
          fill: innerFill,
          pts: projQuad(0, 0, w, h, 2),
          strips,
          label: labelText ? {
            text: labelText,
            align,
            position: fp.getZoneLabelPosition(item),
            sizeScale,
            badgeW,
            badgeH,
            ox: oPt.x,
            oy: oPt.y,
            ux: (uPt.x - oPt.x) / 100,
            uy: (uPt.y - oPt.y) / 100,
            vx: (vPt.x - oPt.x) / 100,
            vy: (vPt.y - oPt.y) / 100
          } : null
        });
        labelZ = 140;
      } else if (item.shape === "zone") {
        pushFloorQuad(0, 0, w, h, {
          fill: readZoneShowBg(item) ? shadeColor(itemColor, 0.82, 0.35) : null,
          stroke: itemColor,
          lineWidth: 1.8,
          dashed: true
        });
        labelZ = 240;
      } else {
        // Generic industrial machine fallback
        pushShadowRect(0, 0, w, h, z, 0.13);
        pushBox(0, 0, 0, w, h, z, { color: itemColor });
        labelZ = z + 220;
      }

      const anchorWorld = xf.toWorld(labelX, labelY, labelZ);
      const anchorPt = camera.project(anchorWorld[0], anchorWorld[1], anchorWorld[2]);
      const floorCorners = [
        xf.toWorld(0, 0, 4),
        xf.toWorld(w, 0, 4),
        xf.toWorld(w, h, 4),
        xf.toWorld(0, h, 4)
      ].map((p) => camera.project(p[0], p[1], p[2]));

      labelAnchors.push({
        item,
        x: anchorPt.x,
        y: anchorPt.y,
        depth: anchorPt.depth,
        floorCorners
      });
    }

    // Back-to-front painter's sort (layer first only for front glass walls relative to same depth,
    // actually sorting primarily by depth keeps glass walls behind foreground objects cleanly!)
    primitives.sort((a, b) => (a.sortKey - b.sortKey) || (a.layer - b.layer));

    return { primitives, shadows, floorPads, labelAnchors };
  }

  function drawFloorSlab(ctx, layout, camera) {
    const fw = camera.floorW;
    const fh = camera.floorH;
    const slabH = 190;
    const topPts = [
      camera.project(0, 0, 0),
      camera.project(fw, 0, 0),
      camera.project(fw, fh, 0),
      camera.project(0, fh, 0)
    ];
    const botPts = [
      camera.project(0, 0, -slabH),
      camera.project(fw, 0, -slabH),
      camera.project(fw, fh, -slabH),
      camera.project(0, fh, -slabH)
    ];

    // Soft studio drop shadow underneath raised floor slab
    ctx.save();
    ctx.shadowColor = "rgba(30, 50, 82, 0.18)";
    ctx.shadowBlur = 28 * clamp(camera.zoom, 0.5, 1.5);
    ctx.shadowOffsetX = 6;
    ctx.shadowOffsetY = 14;
    ctx.beginPath();
    ctx.moveTo(botPts[0].x, botPts[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(botPts[i].x, botPts[i].y);
    ctx.closePath();
    ctx.fillStyle = "#e2e8f0";
    ctx.fill();
    ctx.restore();

    // Raised slab bevel side edges (only visible front-facing edges via signed screen cross product)
    const edges = [
      { a: 1, b: 0, n: [0, -1, 0] },
      { a: 2, b: 1, n: [1, 0, 0] },
      { a: 3, b: 2, n: [0, 1, 0] },
      { a: 0, b: 3, n: [-1, 0, 0] }
    ];
    for (const e of edges) {
      const p0 = topPts[e.a];
      const p1 = topPts[e.b];
      const p2 = botPts[e.b];
      const p3 = botPts[e.a];
      if (screenCross2D(p0, p1, p2) <= 0) continue;
      const rn = camera.rotateNormal(e.n[0], e.n[1], 0);
      const lit = rn[0] * LIGHT[0] + rn[1] * LIGHT[1];
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p3.x, p3.y);
      ctx.closePath();
      ctx.fillStyle = lit > 0 ? "#dde4ee" : "#cbd5e1";
      ctx.fill();
      ctx.strokeStyle = "rgba(71, 85, 105, 0.52)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Main bright warm-white studio floor surface
    ctx.beginPath();
    ctx.moveTo(topPts[0].x, topPts[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(topPts[i].x, topPts[i].y);
    ctx.closePath();
    const grad = ctx.createLinearGradient(topPts[0].x, topPts[0].y, topPts[2].x, topPts[2].y);
    grad.addColorStop(0, "#fafbfc");
    grad.addColorStop(1, "#f1f4f8");
    ctx.fillStyle = grad;
    ctx.fill();

    // Architectural floor grid lines (uniform 1-cell 455mm grid matching 2D, with 5-cell major lines)
    ctx.save();
    ctx.clip();
    ctx.beginPath();
    for (let c = 1; c < layout.cols; c += 1) {
      if (c % 5 === 0) continue;
      const xMm = c * GRID_MM;
      const a = camera.project(xMm, 0, 0);
      const b = camera.project(xMm, fh, 0);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    for (let r = 1; r < layout.rows; r += 1) {
      if (r % 5 === 0) continue;
      const yMm = r * GRID_MM;
      const a = camera.project(0, yMm, 0);
      const b = camera.project(fw, yMm, 0);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.strokeStyle = "rgba(148, 163, 184, 0.24)";
    ctx.lineWidth = clamp(0.75 * camera.zoom, 0.5, 1);
    ctx.stroke();

    // Crisp 5-cell major grid lines (aligned cleanly to 1-cell grid)
    ctx.beginPath();
    for (let c = 5; c < layout.cols; c += 5) {
      const xMm = c * GRID_MM;
      const a = camera.project(xMm, 0, 0);
      const b = camera.project(xMm, fh, 0);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    for (let r = 5; r < layout.rows; r += 5) {
      const yMm = r * GRID_MM;
      const a = camera.project(0, yMm, 0);
      const b = camera.project(fw, yMm, 0);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.strokeStyle = "rgba(100, 116, 139, 0.28)";
    ctx.lineWidth = clamp(0.95 * camera.zoom, 0.6, 1.2);
    ctx.stroke();
    ctx.restore();

    // Crisp architectural outer perimeter border
    ctx.beginPath();
    ctx.moveTo(topPts[0].x, topPts[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(topPts[i].x, topPts[i].y);
    ctx.closePath();
    ctx.strokeStyle = "#526075";
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  // UV rectangles in the reference-derived WebP atlas (pixel units).
  const UV = {
    deck: [1, 1, 510, 510], lip: [518, 501, 252, 10], runner: [517, 414, 162, 80],
    corner: [691, 289, 78, 82], foot: [691, 377, 78, 82],
    lid: [517, 1, 254, 166], handling: [517, 176, 254, 107], seam: [517, 289, 166, 110]
  };
  const scriptUrl = global.document?.currentScript?.src;
  const SILK_UV = {
    side: [2, 2, 200, 356], front: [209, 2, 134, 347], hatch: [535, 2, 94, 114],
    door: [354, 54, 172, 114], panel: [355, 178, 246, 124], cover: [354, 310, 188, 111],
    lamp: [2, 366, 332, 42], rail: [2, 418, 103, 38], mesh: [368, 431, 171, 70]
  };

  const FOIL_UV = {
    panel: [2, 2, 192, 238], enamel: [202, 2, 112, 159], lid: [322, 2, 184, 100],
    gold: [322, 110, 70, 98], spool: [400, 108, 106, 112], bed: [3, 257, 197, 90],
    base: [248, 268, 247, 25], table: [248, 323, 247, 50], die: [4, 358, 228, 21]
  };

  const FLAME_UV = {
    console: [2, 2, 636, 122], leftDoor: [2, 132, 226, 198], rightDoor: [236, 132, 226, 198],
    arrow: [27, 482, 23, 64], slat: [224, 338, 44, 204],
    tower: [276, 434, 107, 129]
  };

  const DRYER_UV = {
    panel: [2, 2, 312, 240], hood: [322, 2, 440, 240], vents: [2, 250, 636, 200],
    switches: [646, 250, 116, 200], rail: [2, 458, 436, 60], cover: [446, 458, 184, 71],
    junction: [638, 458, 122, 71], belt: [439, 539, 174, 93], buttons: [691, 541, 66, 95]
  };

  const OPEN_PRESS_UV = {
    panel: [2, 2, 252, 170], door: [262, 12, 190, 254], vent: [460, 2, 174, 452],
    drive: [2, 180, 252, 168], head: [262, 274, 190, 150], screen: [5, 361, 246, 70],
    belt: [263, 447, 184, 51], side: [2, 445, 250, 121], tray: [462, 462, 169, 52]
  };

  const AUTO4_UV = {
    number: [2,2,96,96], hatch: [106,2,252,252], door: [366,2,252,196],
    fan: [2,262,252,172], base: [262,262,220,200], warning: [2,106,92,104],
    tunnel: [490,262,136,176], sensor: [2,442,108,88], brand: [118,470,252,72],
    meter: [378,470,124,88], press: [510,470,116,88]
  };

  const AUTO2_UV = {
    panel: [2, 2, 596, 112], fan: [2, 122, 176, 196], cabinet: [186, 122, 212, 194],
    door: [406, 122, 184, 186], drive: [2, 326, 242, 174], head: [252, 326, 222, 148],
    screen: [482, 326, 112, 110]
  };

  const LED_DRYER_UV = {
    vents: [2, 2, 436, 240], base: [2, 250, 436, 264], lid: [446, 2, 316, 300],
    controls: [446, 310, 132, 324], knob: [586, 310, 88, 218], shield: [682, 310, 80, 218]
  };

  function createAtlas(file, types) {
    const url = scriptUrl && new URL("./assets/" + file, scriptUrl).href;
    return { url, types, image: null, ready: null, failed: false };
  }
  const pallets = createAtlas("pallet-uv-v1.webp", ["pallet", "stacked_pallet", "shipping_zone", "storage_rack"]);
  const silk = createAtlas("silk-uv-v1.webp", ["silk_printer"]);
  const CABINET_DRYER_UV = {
    controls: [0, 0, 216, 630], access: [222, 0, 394, 470], top: [630, 0, 388, 354],
    shell: [630, 364, 388, 396], door: [222, 480, 215, 280]
  };
  const cabinetDryer = createAtlas("cabinet-dryer-uv-v1.svg", ["cabinet_dryer"]);
  const COMPRESSOR_UV = {
    front: [0, 0, 544, 480], left: [554, 0, 396, 480], back: [554, 490, 258, 226],
    right: [820, 490, 192, 226], top: [554, 728, 440, 290]
  };
  const compressor = createAtlas("compressor-uv-v1.svg", ["screw_compressor"]);
  const packingFrame = createAtlas("packing-frame-uv-v1.svg", ["packing_station"]);
  const upright = [0, 0, 46, 800], rail = [54, 0, 800, 46], crossbar = [134, 0, 520, 46];
  const PACKING_UV = {
    leg: { front: upright, back: upright, left: upright, right: upright },
    rail: { front: rail, back: rail, top: rail },
    side: { left: crossbar, right: crossbar, top: [54, 136, 46, 520] }
  };
  const benchWood = createAtlas("general-bench-uv-v1.svg", ["general_bench"]);
  const woodEdge = [0, 516, 768, 26];
  const BENCH_WOOD = { top: [0, 0, 768, 512], front: woodEdge, back: woodEdge, left: woodEdge, right: woodEdge };
  const BENCH_WOOD_VERTICAL = { ...BENCH_WOOD, top: [...BENCH_WOOD.top] };
  const AC1_UV = {
    front: [0, 0, 640, 960], right: [648, 0, 208, 960], left: [648, 0, 208, 960],
    top: [864, 0, 156, 52], back: [864, 60, 156, 240]
  };
  const ac1 = createAtlas("ac-1-uv-v1.svg", ["air_conditioner_1"]);
  const AC2_UV = {
    front: [0, 0, 448, 960], right: [452, 0, 224, 960], left: [680, 0, 224, 960],
    top: [908, 0, 112, 56], back: [908, 60, 112, 240]
  };
  const ac2 = createAtlas("ac-2-uv-v1.svg", ["air_conditioner_2"]);
  const LABELER_UV = {
    brand: [2, 2, 252, 252], panel: [262, 2, 192, 252], web: [464, 2, 552, 128],
    doors: [2, 262, 508, 246], hatches: [518, 262, 252, 246], vents: [778, 262, 242, 246]
  };
  const labeler = createAtlas("labeler-uv-v1.svg", ["labeler"]);
  const foil = createAtlas("foil-uv-v1.webp", ["foil_printer"]);
  const flame = createAtlas("flame-uv-v1.webp", ["flame_treater"]);
  const dryer = createAtlas("dryer-uv-v1.webp", ["uv_dryer"]);
  const auto1 = createAtlas("auto-1-uv-v1.webp", ["auto_printer_1"]);
  const auto2 = createAtlas("auto-2-uv-v1.webp", ["auto_printer_2"]);
  const auto3 = createAtlas("auto-3-uv-v1.webp", ["auto_printer_3"]);
  const auto4 = createAtlas("auto-4-uv-v1.webp", ["auto_printer_4"]);
  const ledDryer = createAtlas("led-dryer-uv-v1.webp", ["led_dryer"]);

  const labelAboveModel = new Set(["pallet", "stacked_pallet", "silk_printer", "foil_printer", "labeler", "powder_bench", "general_bench", "packing_station", "air_conditioner_1", "air_conditioner_2", "screw_compressor", "cabinet_dryer", "uv_dryer", "led_dryer", "auto_printer_1", "auto_printer_2", "auto_printer_3", "auto_printer_4", "flame_treater"]);

  function loadAtlas(material) {
    if (!material.ready) {
      material.ready = new Promise((resolve) => {
        const image = new global.Image();
        image.onload = () => { material.image = image; resolve(true); };
        image.onerror = () => { material.failed = true; resolve(false); }; // Keep flat shading if offline.
        image.src = material.url;
      });
    }
    return material.ready;
  }

  function faceTexture(prim, side) {
    if (prim.carton) {
      const { gx, gy, top } = prim.carton;
      if (side === "top") return top && UV.lid;
      if (side === "front" || side === "back") return gy === (side === "front" ? 2 : 0) && UV.handling;
      return gx === (side === "right" ? 1 : 0) && UV.seam;
    }
    if (prim.waffle) return side === "top" ? UV.deck : UV.lip;
    if (prim.molding === "runnerX" || prim.molding === "runnerY") return side === "top" && UV.runner;
    if (prim.molding && side !== "top") return prim.molding === "corner" ? UV.corner : UV.foot;
    return null;
  }

  // A flat image on the screen would not follow orbit or perspective. Map
  // the two UV triangles to the projected corners of the actual visible face.
  function paintTexture(ctx, atlas, uv, a, b, c, d) {
    const [x, y, w, h] = uv;
    function triangle(origin, u, v, reverse) {
      ctx.save();
      ctx.transform(u.x - origin.x, u.y - origin.y, v.x - origin.x, v.y - origin.y, origin.x, origin.y);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(1, 0);
      ctx.lineTo(0, 1);
      ctx.closePath();
      ctx.clip();
      if (reverse) ctx.transform(-1, 0, 0, -1, 1, 1);
      ctx.drawImage(atlas, x, y, w, h, 0, 0, 1, 1);
      ctx.restore();
    }
    // Most small faces project to within half a pixel of a parallelogram.
    if (Math.abs(a.x + c.x - b.x - d.x) + Math.abs(a.y + c.y - b.y - d.y) < 0.5) {
      ctx.save();
      ctx.transform(b.x - a.x, b.y - a.y, d.x - a.x, d.y - a.y, a.x, a.y);
      ctx.drawImage(atlas, x, y, w, h, 0, 0, 1, 1);
      ctx.restore();
    } else {
      triangle(a, b, d, false);
      triangle(c, d, b, true);
    }
  }

  function drawBoxPrimitive(ctx, prim, camera) {
    const atlas = (prim.material || pallets).image;
    const pts = prim.pts;
    const lw = clamp(prim.strokeWidth * camera.zoom, prim.carton || prim.molding ? 0.32 : 0.55, 1.35);

    for (const face of prim.textures?.bottom ? FILM_FACES : BOX_FACES) {
      const p0 = pts[face.idx[0]];
      const p1 = pts[face.idx[1]];
      const p2 = pts[face.idx[2]];
      const p3 = pts[face.idx[3]];
      // Screen-space back-face culling (negate signed area when reflected once)
      const rawArea = screenCross2D(p0, p1, p2);
      const area = prim.xf?.mirrored ? -rawArea : rawArea;
      if (area <= 0) continue;

      const worldN = prim.xf.dirWorld(face.n[0], face.n[1], face.n[2]);
      const camN = camera.rotateNormal(worldN[0], worldN[1], worldN[2]);
      const dot = camN[0] * LIGHT[0] + camN[1] * LIGHT[1] + camN[2] * LIGHT[2];

      let fill;
      if (face.kind === "top" && prim.topColor) {
        fill = shadeColor(prim.topColor, 0.04, prim.alpha);
      } else {
        const shade = face.kind === "top" ? 0.14 : (dot * 0.22 - 0.04);
        fill = shadeColor(prim.color, shade, prim.alpha);
      }

      const uv = atlas && area > 1 && (prim.textures
        ? prim.textures[face.kind]
        : (prim.carton || prim.molding) && faceTexture(prim, face.kind));
      if (!atlas && (prim.carton || prim.molding)) {
        const top = face.kind === "top";
        const tint = top ? prim.topColor : prim.color;
        const light = top ? 0 : -camN[0] * 0.20 - 0.07;
        const grad = ctx.createLinearGradient(p0.x, p0.y, p2.x, p2.y);
        grad.addColorStop(0, shadeColor(tint, light + 0.055));
        grad.addColorStop(1, shadeColor(tint, light - 0.06));
        fill = grad;
      }
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p3.x, p3.y);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();

      if (prim.glow) {
        ctx.fillStyle = prim.glow;
        ctx.globalAlpha = 0.55;
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      if (uv) {
        if (uv === BENCH_WOOD_VERTICAL.top) {
          // Keep the grain parallel to the long edge of the work surface.
          paintTexture(ctx, atlas, uv, p1, p2, p3, p0);
        } else if (uv === UV.runner) {
          const [a, b, c, d] = prim.molding === "runnerY" ? [p1, p2, p3, p0] : [p0, p1, p2, p3];
          const tiles = prim.molding === "runnerY" ? 3 : 4;
          const lerp = (v, w, t) => ({x: v.x + (w.x - v.x) * t, y: v.y + (w.y - v.y) * t});
          let left = a, bottom = d;
          for (let i = 1; i <= tiles; i++) {
            const right = lerp(a, b, i / tiles), end = lerp(d, c, i / tiles);
            paintTexture(ctx, atlas, uv, left, right, end, bottom);
            left = right;
            bottom = end;
          }
        } else if (prim.xf.mirrored && (uv === CABINET_DRYER_UV.controls || uv === AC1_UV.front || uv === AC2_UV.front || uv === LABELER_UV.brand || uv === FLAME_UV.console || uv === AUTO4_UV.number || uv === AUTO4_UV.hatch || uv === AUTO4_UV.brand)) {
          // The station number and lettering stay readable on reflected equipment.
          paintTexture(ctx, atlas, uv, p1, p0, p3, p2);
        } else paintTexture(ctx, atlas, uv, p0, p1, p2, p3);
        if (face.kind !== "top") {
          // Relight the reference sides as their normals rotate towards the lamp.
          const light = -camN[0] * 0.12 + (uv === UV.seam ? 0.08 : uv === UV.handling ? -0.08 : 0);
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.lineTo(p3.x, p3.y);
          ctx.closePath();
          ctx.fillStyle = light > 0 ? `rgba(255,237,209,${light})` : `rgba(36,25,18,${-light})`;
          ctx.fill();
        }
      } else if (prim.tape && face.kind === "top" && (!prim.carton || !atlas)) {
        const mx0 = (p0.x + p3.x) / 2;
        const my0 = (p0.y + p3.y) / 2;
        const mx1 = (p1.x + p2.x) / 2;
        const my1 = (p1.y + p2.y) / 2;
        ctx.beginPath();
        ctx.moveTo(mx0, my0);
        ctx.lineTo(mx1, my1);
        ctx.strokeStyle = "rgba(246, 232, 206, 0.85)";
        ctx.lineWidth = clamp(2.1 * camera.zoom, 1, 3.2);
        ctx.stroke();
      }

      // UV dryer cabinet circular perforated ventilation grilles on front face
      if (!uv && prim.vent && (face.kind === "front" || face.kind === "back")) {
        const cx = (p0.x + p1.x + p2.x + p3.x) / 4;
        const cy = (p0.y + p1.y + p2.y + p3.y) / 4;
        const spanX = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        const spanY = Math.hypot(p3.x - p0.x, p3.y - p0.y);
        const rad = Math.min(spanX * 0.14, spanY * 0.28);
        if (rad > 3) {
          ctx.save();
          ctx.fillStyle = "rgba(42, 52, 66, 0.55)";
          [-0.22, 0.22].forEach((off) => {
            const gx = cx + (p1.x - p0.x) * off;
            const gy = cy + (p1.y - p0.y) * off;
            ctx.beginPath();
            ctx.arc(gx, gy, rad, 0, Math.PI * 2);
            ctx.fill();
          });
          ctx.restore();
        }
      }

      // Yellow warning triangle decal on UV curing chamber
      if (!uv && prim.warning && (face.kind === "front" || face.kind === "back")) {
        const wx = p0.x + (p1.x - p0.x) * 0.80 + (p3.x - p0.x) * 0.28;
        const wy = p0.y + (p1.y - p0.y) * 0.80 + (p3.y - p0.y) * 0.28;
        const s = clamp(5.5 * camera.zoom, 3, 8);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(wx, wy - s);
        ctx.lineTo(wx + s * 0.9, wy + s * 0.7);
        ctx.lineTo(wx - s * 0.9, wy + s * 0.7);
        ctx.closePath();
        ctx.fillStyle = "#facc15";
        ctx.fill();
        ctx.strokeStyle = "#1e293b";
        ctx.lineWidth = 0.8;
        ctx.stroke();
        ctx.restore();
      }

      // Frosted glass diagonal specular sheen
      if (prim.glass === "smoked" && face.kind === "front") {
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y + (p3.y - p0.y) * 0.41);
        ctx.lineTo(p0.x + (p1.x - p0.x) * 0.48, p0.y + (p1.y - p0.y) * 0.48);
        ctx.lineTo(p0.x + (p1.x - p0.x) * 0.73, p0.y + (p1.y - p0.y) * 0.73);
        ctx.lineTo(p0.x, p0.y + (p3.y - p0.y) * 0.64);
        ctx.fillStyle = "rgba(255,255,255,0.09)";
        ctx.fill();
      } else if ((prim.glass === true || prim.window) && face.kind !== "top") {
        ctx.beginPath();
        ctx.moveTo(p0.x + (p1.x - p0.x) * 0.25, p0.y + (p1.y - p0.y) * 0.25);
        ctx.lineTo(p3.x + (p2.x - p3.x) * 0.55, p3.y + (p2.y - p3.y) * 0.55);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
        ctx.lineWidth = clamp(2 * camera.zoom, 1, 3);
        ctx.stroke();
      }

      // Crisp architectural ink outline
      if (prim.stroke) {
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.lineTo(p3.x, p3.y);
        ctx.closePath();
        ctx.strokeStyle = prim.stroke;
        ctx.lineWidth = lw;
        ctx.lineJoin = "round";
        ctx.stroke();
      }
    }
  }

  function drawCylinderPrimitive(ctx, prim, camera) {
    const { pA, pB } = prim;
    const n = pA.length;
    const lw = prim.axis === "duct" ? clamp(0.2 * camera.zoom, 0.35, 0.85) : clamp(0.8 * camera.zoom, 0.5, 1.2);
    // Draw side quads sorted back-to-front
    const quads = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const d = (pA[i].depth + pA[j].depth + pB[i].depth + pB[j].depth) * 0.25;
      quads.push({ i, j, d });
    }
    quads.sort((a, b) => a.d - b.d);
    for (const q of quads) {
      const shade = Math.cos((q.i / n) * Math.PI * 2) * 0.20;
      ctx.beginPath();
      ctx.moveTo(pA[q.i].x, pA[q.i].y);
      ctx.lineTo(pA[q.j].x, pA[q.j].y);
      ctx.lineTo(pB[q.j].x, pB[q.j].y);
      ctx.lineTo(pB[q.i].x, pB[q.i].y);
      ctx.closePath();
      ctx.fillStyle = shadeColor(prim.color, shade, 1);
      ctx.fill();
    }
    if (prim.roll && foil.image) {
      // Locate the two projected tangents of the roll. The gold highlights
      // follow its axis even when the camera sees the other end.
      let edge = 0;
      for (let i = 1; i < n; i++) {
        if (screenCross2D(pA[0], pB[0], pA[i]) > screenCross2D(pA[0], pB[0], pA[edge])) edge = i;
      }
      const other = (edge + n / 2) % n;
      const a = pA[edge], b = pB[edge], c = pB[other], d = pA[other];
      if (Math.abs(screenCross2D(a, b, c)) > 1) {
        // Extend the sheen across the rounded far edge and clip to the drum.
        const far = a.depth < b.depth ? pA : pB;
        ctx.beginPath();
        ctx.moveTo(far[0].x, far[0].y);
        for (let i = 1; i < n; i++) ctx.lineTo(far[i].x, far[i].y);
        ctx.closePath();
        ctx.moveTo(a.x, a.y);
        for (const p of (screenCross2D(a,b,c) * screenCross2D(far[0],far[1],far[2]) > 0 ? [b,c,d] : [d,c,b])) {
          ctx.lineTo(p.x, p.y);
        }
        ctx.closePath();
        ctx.save();
        ctx.clip();
        const extend = (p, q) => ({ x: p.x + (p.x - q.x) * 2, y: p.y + (p.y - q.y) * 2 });
        paintTexture(ctx, foil.image, FOIL_UV.gold, extend(a, b), extend(b, a), extend(c, d), extend(d, c));
        ctx.restore();
      }
    }
    // End cap closest to camera
    const avgA = pA.reduce((s, p) => s + p.depth, 0) / n;
    const avgB = pB.reduce((s, p) => s + p.depth, 0) / n;
    const cap = avgB >= avgA ? pB : pA;
    ctx.beginPath();
    ctx.moveTo(cap[0].x, cap[0].y);
    for (let i = 1; i < n; i++) ctx.lineTo(cap[i].x, cap[i].y);
    ctx.closePath();
    ctx.fillStyle = shadeColor(prim.color, 0.16, 1);
    ctx.fill();
    if (prim.roll && foil.image && Math.abs(screenCross2D(cap[0], cap[n / 4], cap[n / 2])) > 1) {
      ctx.save();
      ctx.clip();
      const corner = (i, sign) => ({
        x: cap[i].x + sign * (cap[n / 4].x - cap[3 * n / 4].x) / 2,
        y: cap[i].y + sign * (cap[n / 4].y - cap[3 * n / 4].y) / 2
      });
      paintTexture(ctx, foil.image, FOIL_UV.spool, corner(n / 2, 1), corner(0, 1), corner(0, -1), corner(n / 2, -1));
      ctx.restore();
    }
    ctx.strokeStyle = prim.stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }

  function drawTubePrimitive(ctx, prim, camera) {
    const pts = prim.pts;
    if (pts.length < 2) return;
    const width = clamp(prim.radiusPx * 2 * camera.zoom, prim.fine ? 0.55 : 1.5, 22);
    ctx.save();
    ctx.lineCap = prim.duct ? "butt" : "round";
    ctx.lineJoin = "round";

    // Outer architectural ink outline
    if (prim.outline) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.strokeStyle = "rgba(38, 48, 64, 0.72)";
      ctx.lineWidth = width + (prim.fine ? clamp(0.4 * camera.zoom, 0.4, 1.2) : clamp(1.6 * camera.zoom, 1, 2.2));
      ctx.stroke();
    }

    // Core shaded tube body
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.strokeStyle = prim.color;
    ctx.lineWidth = width;
    ctx.stroke();

    if (prim.duct && width > 3) {
      // Layer highlights across the curved hose and bow the ribs around its surface.
      for (const [offset, thickness, color] of [
        [0, 0.88, "#949ba4"], [-0.085, 0.67, "#c0c6ce"],
        [-0.145, 0.43, "#d9dde3"], [-0.175, 0.16, "#f6f7f9"]
      ]) {
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          const x = pts[i].x + width * offset, y = pts[i].y + width * offset;
          if (i) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        }
        ctx.lineWidth = width * thickness;
        ctx.strokeStyle = color;
        ctx.stroke();
      }
    }

    // Subtle specular highlight along top edge of tube
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y - width * 0.14);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y - width * 0.14);
    ctx.strokeStyle = shadeColor(prim.color, 0.34, 0.75);
    ctx.lineWidth = Math.max(prim.fine ? 0.2 : 0.8, width * 0.32);
    ctx.stroke();

    // Corrugated silver duct rings
    if (prim.corrugated && width >= 4) {
      ctx.strokeStyle = "rgba(42, 54, 72, 0.45)";
      ctx.lineWidth = clamp(1 * camera.zoom, 0.65, 1.4);
      for (let i = 1; i < pts.length; i++) {
        const ax = pts[i - 1].x, ay = pts[i - 1].y;
        const bx = pts[i].x, by = pts[i].y;
        const segLen = Math.hypot(bx - ax, by - ay);
        const rings = Math.max(1, Math.floor(segLen / Math.max(3.5, width * 0.42)));
        const nx = -(by - ay) / (segLen || 1);
        const ny = (bx - ax) / (segLen || 1);
        for (let r = 1; r <= rings; r++) {
          const t = r / (rings + 1);
          const rx = ax + (bx - ax) * t;
          const ry = ay + (by - ay) * t;
          ctx.beginPath();
          ctx.moveTo(rx - nx * width * 0.46, ry - ny * width * 0.46);
          if (prim.duct) {
            ctx.quadraticCurveTo(rx + ny * width * 0.17, ry - nx * width * 0.17,
              rx + nx * width * 0.46, ry + ny * width * 0.46);
          } else ctx.lineTo(rx + nx * width * 0.46, ry + ny * width * 0.46);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  function drawWheelPrimitive(ctx, prim, camera) {
    const pts = prim.pts;
    if (pts.length < 3) return;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    if (prim.fill) {
      ctx.fillStyle = prim.fill;
      ctx.fill();
    }
    ctx.strokeStyle = prim.color;
    ctx.lineWidth = clamp(prim.rimPx * camera.zoom, 1.4, 5);
    ctx.stroke();
    if (prim.spokes > 0) {
      ctx.lineWidth = clamp(prim.rimPx * 0.65 * camera.zoom, 1, 3);
      for (let s = 0; s < prim.spokes; s++) {
        const idx = Math.floor((s / prim.spokes) * (pts.length - 1));
        ctx.beginPath();
        ctx.moveTo(prim.center.x, prim.center.y);
        ctx.lineTo(pts[idx].x, pts[idx].y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawPillLabel(ctx, anchor, isSelected, stemToY = null) {
    const text = (anchor.item.locked ? "🔒 " : "") + anchor.item.name;
    ctx.save();
    ctx.font = '700 10.5px "Pretendard Variable", Pretendard, "Noto Sans KR", -apple-system, sans-serif';
    const textW = ctx.measureText(text).width;
    const padX = 7;
    const pillW = textW + padX * 2;
    const pillH = 19;
    const x = Math.round(anchor.x - pillW / 2);
    const y = Math.round(anchor.y - pillH / 2);
    const r = 9.5;

    if (stemToY !== null && Math.abs(stemToY - anchor.y) > 8) {
      const startY = anchor.y + (stemToY > anchor.y ? pillH / 2 : -pillH / 2);
      ctx.beginPath();
      ctx.moveTo(anchor.x, startY);
      ctx.lineTo(anchor.x, stemToY);
      ctx.strokeStyle = isSelected ? "rgba(37, 99, 235, 0.55)" : "rgba(100, 116, 139, 0.55)";
      ctx.lineWidth = 1.1;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(anchor.x, stemToY, 2.6, 0, Math.PI * 2);
      ctx.fillStyle = isSelected ? "#2563eb" : "#64748b";
      ctx.fill();
    }

    ctx.shadowColor = isSelected ? "rgba(37, 99, 235, 0.26)" : "rgba(15, 34, 64, 0.16)";
    ctx.shadowBlur = 7;
    ctx.shadowOffsetY = 2;

    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + pillW - r, y);
    ctx.quadraticCurveTo(x + pillW, y, x + pillW, y + r);
    ctx.lineTo(x + pillW, y + pillH - r);
    ctx.quadraticCurveTo(x + pillW, y + pillH, x + pillW - r, y + pillH);
    ctx.lineTo(x + r, y + pillH);
    ctx.quadraticCurveTo(x, y + pillH, x, y + pillH - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();

    ctx.fillStyle = isSelected ? "#eff6ff" : "rgba(255, 255, 255, 0.96)";
    ctx.fill();

    ctx.shadowColor = "transparent";
    ctx.strokeStyle = isSelected ? "#2563eb" : "rgba(15, 34, 64, 0.16)";
    ctx.lineWidth = isSelected ? 1.5 : 1;
    ctx.stroke();

    ctx.fillStyle = isSelected ? "#1d4ed8" : "#0f172a";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, anchor.x, anchor.y + 0.5);
    ctx.restore();

    return { x, y, w: pillW, h: pillH };
  }

  function pointInQuad(px, py, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].x, yi = pts[i].y;
      const xj = pts[j].x, yj = pts[j].y;
      const intersect = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function createRenderer(canvasEl) {
    let lastHitBoxes = [];
    let lastScreenMap = new Map();
    const waiting = new Set();
    let latest;

    let pendingFrame = null;
    let pendingPan = false;
    let panCache = null;
    let settleTimer;
    function cancelSettle() {
      if (settleTimer != null) global.clearTimeout(settleTimer);
      settleTimer = null;
    }

    function schedule(state, panOnly = false) {
      pendingPan = panOnly;
      cancelSettle();
      latest = state;
      if (!global.requestAnimationFrame) return render(state);
      if (pendingFrame !== null) return;
      pendingFrame = global.requestAnimationFrame(() => {
        pendingFrame = null;
        if (canvasEl.isConnected) render(latest, pendingPan);
      });
    }

    function render({ layout, view3d, zoom, selectedIds, doorOpenings }, panOnly = false) {
      if (pendingFrame !== null) {
        global.cancelAnimationFrame(pendingFrame);
        pendingFrame = null;
      }
      if (!canvasEl) return;
      latest = { layout, view3d, zoom, selectedIds, doorOpenings };
      for (const material of [pallets, silk, foil, labeler, packingFrame, benchWood, ac1, ac2, compressor, cabinetDryer, dryer, ledDryer, auto1, auto2, auto3, auto4, flame]) {
        if (!material.url || material.image || material.failed || waiting.has(material)) continue;
        if (!layout.items.some(it => material.types.includes(it.type))) continue;
        waiting.add(material);
        loadAtlas(material).then(ok => {
          waiting.delete(material);
          if (ok && canvasEl.isConnected) {
            panCache = null;
            schedule(latest);
          }
        });
      }
      const dpr = Math.min(global.devicePixelRatio || 1, 2);
      const cssW = Math.max(320, Math.round(canvasEl.clientWidth || canvasEl.parentElement?.clientWidth || 900));
      const cssH = Math.max(320, Math.round(canvasEl.clientHeight || canvasEl.parentElement?.clientHeight || 580));
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (canvasEl.width !== targetW || canvasEl.height !== targetH) {
        canvasEl.width = targetW;
        canvasEl.height = targetH;
      }

      const ctx = canvasEl.getContext("2d");
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);

      // Clean bright architectural studio backdrop
      const bg = ctx.createRadialGradient(cssW * 0.5, cssH * 0.42, 40, cssW * 0.5, cssH * 0.5, Math.max(cssW, cssH) * 0.72);
      bg.addColorStop(0, "#ffffff");
      bg.addColorStop(0.68, "#f5f8fc");
      bg.addColorStop(1, "#eaeff6");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, cssW, cssH);

      canvasEl.dataset.viewYaw = `${Number(view3d?.yaw || 0).toFixed(1)}`;
      canvasEl.dataset.viewTilt = `${Number(view3d?.tilt || 54).toFixed(1)}`;
      canvasEl.dataset.zoom = `${Number(zoom || 1).toFixed(3)}`;

      // A pure pan is a translation even in perspective. Keep one padded
      // layer at device resolution, then copy pixels without resampling.
      // Background and text stay relative to the visible viewport.
      cancelSettle();
      let scene, dx = 0, dy = 0;
      const pad = 160;
      // Limit the temporary backing store to 32 MB.
      if (panOnly && canvasEl.ownerDocument && (cssW + pad * 2) * (cssH + pad * 2) * dpr * dpr <= 8000000) {
        const x = view3d.x || 0, y = view3d.y || 0;
        if (!panCache || panCache.layout !== layout || panCache.zoom !== zoom
          || panCache.yaw !== view3d.yaw || panCache.tilt !== view3d.tilt
          || panCache.selection !== [...(selectedIds || [])].join("\0")
          || panCache.w !== cssW || panCache.h !== cssH || panCache.dpr !== dpr
          || Math.abs(x - panCache.x) >= pad || Math.abs(y - panCache.y) >= pad) {
          const layer = panCache?.layer || canvasEl.ownerDocument.createElement("canvas");
          layer.width = Math.ceil((cssW + pad * 2) * dpr);
          layer.height = Math.ceil((cssH + pad * 2) * dpr);
          const surface = layer.getContext("2d");
          if (surface) {
            surface.scale(dpr, dpr);
            scene = drawModels(surface, latest, cssW + pad * 2, cssH + pad * 2);
            panCache = {
              layer, scene, layout, zoom, yaw: view3d.yaw, tilt: view3d.tilt, x, y, w: cssW, h: cssH, dpr,
              selection: [...(selectedIds || [])].join("\0")
            };
          } else panCache = null;
        }
        if (panCache) {
          scene = panCache.scene;
          const sx = Math.round((pad + panCache.x - x) * dpr);
          const sy = Math.round((pad + panCache.y - y) * dpr);
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.drawImage(panCache.layer, sx, sy, targetW, targetH, 0, 0, targetW, targetH);
          ctx.restore();
          dx = -sx / dpr;
          dy = -sy / dpr;
          settleTimer = global.setTimeout(() => {
            settleTimer = null;
            panCache = null;
            if (canvasEl.isConnected) render(latest);
          }, 150);
        }
      }
      if (!scene) {
        panCache = null;
        scene = drawModels(ctx, latest, cssW, cssH);
      }
      const { labelAnchors, boundsById } = scene;
      drawLabels(ctx, labelAnchors, boundsById, selectedIds, dx, dy);
      ctx.restore();
    }

    function drawModels(ctx, { layout, view3d, zoom, selectedIds, doorOpenings }, cssW, cssH) {
      const camera = createCamera(layout, cssW, cssH, view3d, zoom);
      // 1. Raised architectural floor slab + grid
      drawFloorSlab(ctx, layout, camera);

      // 2. Build all 3D models
      const { primitives, shadows, floorPads, labelAnchors } = buildSceneGeometry(layout, camera, doorOpenings);

      // 3. Soft directional ground shadows
      for (const sh of shadows) {
        if (sh.outline) {
          if (sh.outline.length < 3) continue;
          const fade = ctx.createLinearGradient(sh.start.x, sh.start.y, sh.end.x, sh.end.y);
          fade.addColorStop(0, `rgba(25, 42, 70, ${sh.strength})`);
          fade.addColorStop(1, `rgba(30, 50, 82, ${sh.strength * 0.24})`);
          ctx.beginPath();
          ctx.moveTo(sh.outline[0].x, sh.outline[0].y);
          for (let i = 1; i < sh.outline.length; i++) ctx.lineTo(sh.outline[i].x, sh.outline[i].y);
          ctx.closePath();
          ctx.fillStyle = fade;
          ctx.fill();
          continue;
        }
        ctx.beginPath();
        ctx.moveTo(sh.castPts[0].x, sh.castPts[0].y);
        for (let i = 1; i < 4; i++) ctx.lineTo(sh.castPts[i].x, sh.castPts[i].y);
        ctx.closePath();
        ctx.fillStyle = `rgba(30, 50, 82, ${(sh.strength * 0.72).toFixed(3)})`;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo((sh.basePts[0].x + sh.castPts[0].x) * 0.5, (sh.basePts[0].y + sh.castPts[0].y) * 0.5);
        for (let i = 1; i < 4; i++) {
          ctx.lineTo((sh.basePts[i].x + sh.castPts[i].x) * 0.5, (sh.basePts[i].y + sh.castPts[i].y) * 0.5);
        }
        ctx.closePath();
        ctx.fillStyle = `rgba(25, 42, 70, ${(sh.strength * 0.55).toFixed(3)})`;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(sh.basePts[0].x, sh.basePts[0].y);
        for (let i = 1; i < 4; i++) ctx.lineTo(sh.basePts[i].x, sh.basePts[i].y);
        ctx.closePath();
        ctx.fillStyle = "rgba(25, 42, 70, 0.12)";
        ctx.fill();
      }

      // 4. Floor pads & selection halos
      for (const pad of floorPads) {
        if (pad.kind === "taped-zone") {
          // Interior soft floor tint (omitted for hazard_zone so only perimeter tape lines appear)
          if (pad.fill) {
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(pad.pts[0].x, pad.pts[0].y);
            for (let i = 1; i < 4; i++) ctx.lineTo(pad.pts[i].x, pad.pts[i].y);
            ctx.closePath();
            ctx.fillStyle = pad.fill;
            ctx.fill();
            ctx.restore();
          }

          // 4 perimeter floor-taping strips (colored or black-yellow hazard striping)
          for (const strip of pad.strips) {
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(strip.pts[0].x, strip.pts[0].y);
            for (let i = 1; i < 4; i++) ctx.lineTo(strip.pts[i].x, strip.pts[i].y);
            ctx.closePath();
            ctx.fillStyle = pad.tapeColor;
            ctx.fill();

            if (pad.isHazard && strip.hazardStripes.length) {
              ctx.clip();
              ctx.fillStyle = "#18181b";
              for (const poly of strip.hazardStripes) {
                ctx.beginPath();
                ctx.moveTo(poly[0].x, poly[0].y);
                for (let i = 1; i < 4; i++) ctx.lineTo(poly[i].x, poly[i].y);
                ctx.closePath();
                ctx.fill();
              }
            }

            ctx.strokeStyle = pad.isHazard ? "rgba(24, 24, 27, 0.55)" : "rgba(15, 23, 42, 0.28)";
            ctx.lineWidth = 0.8;
            ctx.stroke();
            ctx.restore();
          }

          // Perspective floor-mounted tape name plate
          if (pad.label) {
            const lb = pad.label;
            const scaleLen = Math.hypot(lb.ux, lb.uy);
            if (scaleLen > 0.002) {
              ctx.save();
              ctx.transform(lb.ux, lb.uy, lb.vx, lb.vy, lb.ox, lb.oy);
              const bw = lb.badgeW;
              const bh = lb.badgeH;
              const rx = Math.min(34, bh * 0.22);
              const x0 = -bw / 2;
              const y0 = -bh / 2;
              ctx.beginPath();
              ctx.moveTo(x0 + rx, y0);
              ctx.lineTo(x0 + bw - rx, y0);
              ctx.quadraticCurveTo(x0 + bw, y0, x0 + bw, y0 + rx);
              ctx.lineTo(x0 + bw, y0 + bh - rx);
              ctx.quadraticCurveTo(x0 + bw, y0 + bh, x0 + bw - rx, y0 + bh);
              ctx.lineTo(x0 + rx, y0 + bh);
              ctx.quadraticCurveTo(x0, y0 + bh, x0, y0 + bh - rx);
              ctx.lineTo(x0, y0 + rx);
              ctx.quadraticCurveTo(x0, y0, x0 + rx, y0);
              ctx.closePath();
              ctx.fillStyle = pad.isHazard ? "#18181b" : shadeColor(pad.tapeColor, -0.1);
              ctx.fill();
              ctx.strokeStyle = pad.isHazard ? "#facc15" : "rgba(255, 255, 255, 0.88)";
              ctx.lineWidth = Math.max(12 * lb.sizeScale, bh * 0.075);
              ctx.stroke();

              ctx.fillStyle = pad.isHazard ? "#facc15" : "#ffffff";
              const fontSize = Math.round(bh * 0.58);
              ctx.font = `800 ${fontSize}px "Pretendard Variable", Pretendard, -apple-system, sans-serif`;
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillText(lb.text, 0, bh * 0.03, Math.max(1, bw - 56 * lb.sizeScale));
              ctx.restore();
            }
          }
          continue;
        }
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(pad.pts[0].x, pad.pts[0].y);
        for (let i = 1; i < 4; i++) ctx.lineTo(pad.pts[i].x, pad.pts[i].y);
        ctx.closePath();
        if (pad.fill) {
          ctx.fillStyle = pad.fill;
          ctx.fill();
        }
        if (pad.stroke) {
          if (pad.dashed) ctx.setLineDash([5, 3]);
          ctx.strokeStyle = pad.stroke;
          ctx.lineWidth = pad.lineWidth;
          ctx.stroke();
        }
        ctx.restore();
      }

      for (const anchor of labelAnchors) {
        if (!selectedIds?.has(anchor.item.id)) continue;
        ctx.save();
        if (anchor.stripPolys?.length) {
          ctx.strokeStyle = "#2563eb";
          ctx.lineWidth = 2.6;
          for (const poly of anchor.stripPolys) {
            ctx.beginPath();
            ctx.moveTo(poly[0].x, poly[0].y);
            for (let i = 1; i < 4; i++) ctx.lineTo(poly[i].x, poly[i].y);
            ctx.closePath();
            ctx.stroke();
          }
        } else {
          ctx.beginPath();
          ctx.moveTo(anchor.floorCorners[0].x, anchor.floorCorners[0].y);
          for (let i = 1; i < 4; i++) ctx.lineTo(anchor.floorCorners[i].x, anchor.floorCorners[i].y);
          ctx.closePath();
          ctx.fillStyle = "rgba(37, 99, 235, 0.12)";
          ctx.fill();
          ctx.strokeStyle = "#2563eb";
          ctx.lineWidth = 2.2;
          ctx.stroke();
        }
        ctx.restore();
      }

      // 5. All 3D primitives back-to-front + track screen bounding boxes per item for hit-testing
      const boundsById = new Map();
      const occlusionMasks = createOcclusionPass(camera, cssW, cssH, primitives);
      function expandBounds(id, pts, depth) {
        let b = boundsById.get(id);
        if (!b) {
          b = { id, minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity, maxDepth: -Infinity };
          boundsById.set(id, b);
        }
        for (const p of pts) {
          if (p.x < b.minX) b.minX = p.x;
          if (p.y < b.minY) b.minY = p.y;
          if (p.x > b.maxX) b.maxX = p.x;
          if (p.y > b.maxY) b.maxY = p.y;
        }
        if (depth > b.maxDepth) b.maxDepth = depth;
      }

      for (const prim of primitives) {
        if (prim.kind === "cylinder") {
          expandBounds(prim.itemId, prim.pA, prim.sortKey);
          expandBounds(prim.itemId, prim.pB, prim.sortKey);
        } else {
          expandBounds(prim.itemId, prim.pts, prim.sortKey);
        }
        if (prim.offscreen) continue;
        const masks = occlusionMasks(prim);
        if (masks.hidden) continue;
        const clipped = masks.length;
        if (clipped) {
          ctx.save();
          // Each hole is clipped independently so overlapping occluders
          // cannot accidentally reveal a previously hidden surface.
          for (const polygon of masks) {
            ctx.beginPath();
            ctx.rect(-2, -2, cssW + 4, cssH + 4);
            ctx.moveTo(polygon[0].x, polygon[0].y);
            for (let i = 1; i < polygon.length; i++) ctx.lineTo(polygon[i].x, polygon[i].y);
            ctx.closePath();
            ctx.clip("evenodd");
          }
        }
        if (prim.kind === "box") drawBoxPrimitive(ctx, prim, camera);
        else if (prim.kind === "cylinder") drawCylinderPrimitive(ctx, prim, camera);
        else if (prim.kind === "tube") drawTubePrimitive(ctx, prim, camera);
        else if (prim.kind === "wheel") drawWheelPrimitive(ctx, prim, camera);
        if (clipped) ctx.restore();
      }

      return { labelAnchors, boundsById };
    }

    function drawLabels(ctx, anchors, boundsById, selectedIds, dx, dy) {
      const labelAnchors = anchors.map(a => ({
        ...a, x: a.x + dx, y: a.y + dy,
        floorCorners: a.floorCorners.map(p => ({ x: p.x + dx, y: p.y + dy })),
        ...(a.stripPolys ? { stripPolys: a.stripPolys.map(poly => poly.map(p => ({ x: p.x + dx, y: p.y + dy }))) } : {})
      }));
      // 6. Crisp floating white pill labels with signature pin-dot stems (matching reference illustrations)
      const visibleLabels = labelAnchors
        .filter(({ item }) => !TAPED_ZONE_TYPES.has(item.type)
          && item.type !== "cart_line"
          && item.shape !== "line"
          && (item.showName ?? (item.type !== "swing_door" && (item.shape !== "wall" || selectedIds?.has(item.id)))))
        .sort((a, b) => a.depth - b.depth);

      const placedPills = [];
      const offsets = [-22, -40, 18, -56];
      for (const anchor of visibleLabels) {
        const isSel = !!selectedIds?.has(anchor.item.id);
        if (labelAboveModel.has(anchor.item.type)) {
          const bounds = boundsById.get(anchor.item.id);
          if (bounds && bounds.minY + dy > 0) anchor.y = Math.max(34, bounds.minY + dy - 6);
        }
        let drawY = anchor.y - 22;
        for (const dy of offsets) {
          const candY = anchor.y + dy;
          const hit = placedPills.find((p) => Math.abs(p.cx - anchor.x) < 56 && Math.abs(p.cy - candY) < 20);
          if (!hit) {
            drawY = candY;
            break;
          }
          drawY = candY;
        }
        const rect = drawPillLabel(ctx, { ...anchor, y: drawY }, isSel, anchor.y);
        placedPills.push({ cx: anchor.x, cy: drawY, rect, id: anchor.item.id });
      }

      // Save hit boxes (front-to-back) and screen rects for click selection & verification
      lastHitBoxes = labelAnchors
        .map((a) => {
          const b = boundsById.get(a.item.id);
          const box = b && { ...b, minX: b.minX + dx, minY: b.minY + dy, maxX: b.maxX + dx, maxY: b.maxY + dy };
          return {
            id: a.item.id,
            type: a.item.type,
            floorCorners: a.floorCorners,
            stripPolys: a.stripPolys || null,
            box,
            depth: box ? box.maxDepth : a.depth
          };
        })
        .sort((a, b) => b.depth - a.depth);

      lastScreenMap = new Map();
      for (const h of lastHitBoxes) {
        if (h.box) {
          lastScreenMap.set(h.id, {
            id: h.id,
            type: h.type,
            x: Number(h.box.minX.toFixed(1)),
            y: Number(h.box.minY.toFixed(1)),
            width: Number((h.box.maxX - h.box.minX).toFixed(1)),
            height: Number((h.box.maxY - h.box.minY).toFixed(1))
          });
        }
      }
    }

    function hitTest(localX, localY) {
      for (const h of lastHitBoxes) {
        if (h.stripPolys?.length) {
          if (h.stripPolys.some((poly) => pointInQuad(localX, localY, poly))) return h.id;
          continue;
        }
        if (pointInQuad(localX, localY, h.floorCorners)) return h.id;
        if (h.box && localX >= h.box.minX - 4 && localX <= h.box.maxX + 4 && localY >= h.box.minY - 4 && localY <= h.box.maxY + 4) {
          return h.id;
        }
      }
      return null;
    }

    return {
      render,
      schedule,
      hitTest,
      getScreenBounds: (id) => lastScreenMap.get(id) || null,
      getAllScreenBounds: () => [...lastScreenMap.values()]
    };
  }

  global.SeungjinFloorPlan3D = {
    createCamera,
    buildSceneGeometry,
    createOcclusionPass,
    createRenderer
  };
})(typeof window !== "undefined" ? window : globalThis);
