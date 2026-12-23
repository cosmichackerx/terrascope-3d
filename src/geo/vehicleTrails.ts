import { clamp, proceduralElevationAt } from './geodesy';
import type { VehicleType } from './types';

export interface VehicleTrailPoint {
  lng: number;
  lat: number;
  altM: number;
}

export interface VehicleTrailRenderInput {
  id: string;
  type: VehicleType;
  colorHex: string;
  isSelected: boolean;
  trail: Array<[number, number, number]>;
  headLng: number;
  headLat: number;
  headAltM: number;
  headHeadingDeg?: number;
  tailOffsetM?: number;
  suppressCurtain?: boolean;
}

export function defaultTrailTailOffsetMeters(type: VehicleType): number {
  switch (type) {
    case 'fighter':
      return 24;
    case 'aeroplane':
      return 26;
    case 'helicopter':
      return 22;
    case 'boat':
      return 13;
    case 'car':
      return 7;
    case 'bike':
      return 5;
    case 'balloon':
      return 2;
    default:
      return 12;
  }
}

export interface VehicleTrailBasis {
  centerLat: number;
  centerLng: number;
  centerAltM: number;
  eastEcef: readonly [number, number, number];
  northEcef: readonly [number, number, number];
  upEcef: readonly [number, number, number];
  camRightEcef: readonly [number, number, number];
  camUpEcef: readonly [number, number, number];
  simTimeSec: number;
  exaggeration: number;
  groundSampler?: (lat: number, lng: number) => number;
}

export interface PackedTrailCounts {
  ribbonTriangles: number;
  ribbonVertices: number;
  ribbonIndices: number;
  breadcrumbQuads: number;
}

// 8 floats per ribbon vertex: x, y, z, edge (-1..1 across strip), r, g, b, a
export const TRAIL_RIBBON_FLOATS_PER_VERTEX = 8;
// 9 floats per breadcrumb vertex: x, y, z, u, v, r, g, b, a
export const TRAIL_BREADCRUMB_FLOATS_PER_VERTEX = 9;

export const MAX_TRAIL_RIBBON_VERTICES = 6144;
export const MAX_TRAIL_RIBBON_INDICES = 18432;
export const MAX_TRAIL_BREADCRUMB_QUADS = 360;

const hexColorCache = new Map<string, readonly [number, number, number]>();

export function parseHexColorRgb(hex: string): readonly [number, number, number] {
  const cached = hexColorCache.get(hex);
  if (cached) return cached;

  let result: readonly [number, number, number] = [0.22, 0.82, 0.96];
  const clean = hex.trim().replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      result = [r / 255, g / 255, b / 255];
    }
  } else if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      result = [r / 255, g / 255, b / 255];
    }
  }
  if (hexColorCache.size < 128) {
    hexColorCache.set(hex, result);
  }
  return result;
}

// Reusable module-level typed scratch arrays so packVehicleTrailBuffers runs with 0 heap allocations/frame
let scratchCapacity = 1024;
let scratchBaseLng = new Float64Array(scratchCapacity);
let scratchBaseLat = new Float64Array(scratchCapacity);
let scratchBaseAlt = new Float64Array(scratchCapacity);
let scratchNodeLng = new Float64Array(scratchCapacity);
let scratchNodeLat = new Float64Array(scratchCapacity);
let scratchNodeAlt = new Float64Array(scratchCapacity);
let scratchLocalPtsX = new Float64Array(scratchCapacity);
let scratchLocalPtsY = new Float64Array(scratchCapacity);
let scratchLocalPtsZ = new Float64Array(scratchCapacity);
let scratchGroundPtsZ = new Float64Array(scratchCapacity);

function ensureTrailScratchCapacity(needed: number): void {
  if (needed <= scratchCapacity) return;
  while (scratchCapacity < needed) {
    scratchCapacity *= 2;
  }
  scratchBaseLng = new Float64Array(scratchCapacity);
  scratchBaseLat = new Float64Array(scratchCapacity);
  scratchBaseAlt = new Float64Array(scratchCapacity);
  scratchNodeLng = new Float64Array(scratchCapacity);
  scratchNodeLat = new Float64Array(scratchCapacity);
  scratchNodeAlt = new Float64Array(scratchCapacity);
  scratchLocalPtsX = new Float64Array(scratchCapacity);
  scratchLocalPtsY = new Float64Array(scratchCapacity);
  scratchLocalPtsZ = new Float64Array(scratchCapacity);
  scratchGroundPtsZ = new Float64Array(scratchCapacity);
}

function catmullRomScalar(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/**
 * Zero-allocation Catmull-Rom trail builder writing directly into scratchNodeLng/Lat/Alt.
 * Returns total node count written.
 */
function fillSmoothedTrailScratch(
  rawTrail: Array<[number, number, number]>,
  rawCount: number,
  headLng: number,
  headLat: number,
  headAltM: number,
  subdivisionsPerSegment: number,
): number {
  ensureTrailScratchCapacity(Math.max(16, rawCount * 4 + 16));

  let baseCount = 0;
  for (let i = 0; i < rawCount; i++) {
    const pt = rawTrail[i];
    if (!Number.isFinite(pt[0]) || !Number.isFinite(pt[1]) || !Number.isFinite(pt[2])) {
      continue;
    }
    scratchBaseLng[baseCount] = pt[0];
    scratchBaseLat[baseCount] = pt[1];
    scratchBaseAlt[baseCount] = pt[2];
    baseCount += 1;
  }

  if (Number.isFinite(headLng) && Number.isFinite(headLat) && Number.isFinite(headAltM)) {
    const hasLast = baseCount > 0;
    if (
      !hasLast ||
      Math.abs(scratchBaseLng[baseCount - 1] - headLng) > 1e-6 ||
      Math.abs(scratchBaseLat[baseCount - 1] - headLat) > 1e-6 ||
      Math.abs(scratchBaseAlt[baseCount - 1] - headAltM) > 0.3
    ) {
      scratchBaseLng[baseCount] = headLng;
      scratchBaseLat[baseCount] = headLat;
      scratchBaseAlt[baseCount] = headAltM;
      baseCount += 1;
    }
  }

  if (baseCount < 2) {
    for (let i = 0; i < baseCount; i++) {
      scratchNodeLng[i] = scratchBaseLng[i];
      scratchNodeLat[i] = scratchBaseLat[i];
      scratchNodeAlt[i] = scratchBaseAlt[i];
    }
    return baseCount;
  }

  const sub = clamp(Math.round(subdivisionsPerSegment), 1, 4);
  if (baseCount === 2 || sub <= 1) {
    for (let i = 0; i < baseCount; i++) {
      scratchNodeLng[i] = scratchBaseLng[i];
      scratchNodeLat[i] = scratchBaseLat[i];
      scratchNodeAlt[i] = scratchBaseAlt[i];
    }
    return baseCount;
  }

  ensureTrailScratchCapacity((baseCount - 1) * sub + 4);

  let outCount = 0;
  for (let i = 0; i < baseCount - 1; i++) {
    const i0 = Math.max(0, i - 1);
    const i1 = i;
    const i2 = i + 1;
    const i3 = Math.min(baseCount - 1, i + 2);
    for (let s = 0; s < sub; s++) {
      const t = s / sub;
      scratchNodeLng[outCount] = catmullRomScalar(
        scratchBaseLng[i0],
        scratchBaseLng[i1],
        scratchBaseLng[i2],
        scratchBaseLng[i3],
        t,
      );
      scratchNodeLat[outCount] = catmullRomScalar(
        scratchBaseLat[i0],
        scratchBaseLat[i1],
        scratchBaseLat[i2],
        scratchBaseLat[i3],
        t,
      );
      scratchNodeAlt[outCount] = catmullRomScalar(
        scratchBaseAlt[i0],
        scratchBaseAlt[i1],
        scratchBaseAlt[i2],
        scratchBaseAlt[i3],
        t,
      );
      outCount += 1;
    }
  }
  scratchNodeLng[outCount] = scratchBaseLng[baseCount - 1];
  scratchNodeLat[outCount] = scratchBaseLat[baseCount - 1];
  scratchNodeAlt[outCount] = scratchBaseAlt[baseCount - 1];
  return outCount + 1;
}

/**
 * Evaluates a smooth Catmull-Rom subdivided polyline from sparse trail nodes.
 * Appends live head position cleanly so the trail never detaches from the aircraft tail.
 */
export function buildSmoothedTrailNodes(
  rawTrail: Array<[number, number, number]>,
  headLng: number,
  headLat: number,
  headAltM: number,
  subdivisionsPerSegment = 2,
): VehicleTrailPoint[] {
  const count = fillSmoothedTrailScratch(
    rawTrail,
    rawTrail.length,
    headLng,
    headLat,
    headAltM,
    subdivisionsPerSegment,
  );
  const out: VehicleTrailPoint[] = new Array(count);
  for (let i = 0; i < count; i++) {
    out[i] = {
      lng: scratchNodeLng[i],
      lat: scratchNodeLat[i],
      altM: scratchNodeAlt[i],
    };
  }
  return out;
}

/**
 * Packs fading 3D flight ribbons, translucent altitude drop curtains, and
 * camera-facing glowing particle breadcrumbs into pre-allocated typed arrays (zero GC).
 */
export function packVehicleTrailBuffers(
  vehicles: readonly VehicleTrailRenderInput[],
  basis: VehicleTrailBasis,
  ribbonVertexOut: Float32Array,
  ribbonIndexOut: Uint16Array,
  breadcrumbVertexOut: Float32Array,
): PackedTrailCounts {
  const cosLat = Math.max(0.2, Math.cos((basis.centerLat * Math.PI) / 180));
  const metersPerDegLat = 111_320;
  const metersPerDegLng = 111_320 * cosLat;
  const exag = Math.max(0.01, basis.exaggeration || 1);
  const sampler = basis.groundSampler ?? ((la: number, ln: number) => proceduralElevationAt(la, ln) * exag);

  const [ex, ey, ez] = basis.eastEcef;
  const [nx, ny, nz] = basis.northEcef;
  const [ux, uy, uz] = basis.upEcef;
  const [crx, cry, crz] = basis.camRightEcef;
  const [cux, cuy, cuz] = basis.camUpEcef;

  let vCursor = 0;
  let iCursor = 0;
  let bQuadCursor = 0;

  const maxVerts = Math.min(
    MAX_TRAIL_RIBBON_VERTICES,
    Math.floor(ribbonVertexOut.length / TRAIL_RIBBON_FLOATS_PER_VERTEX),
  );
  const maxIndices = Math.min(MAX_TRAIL_RIBBON_INDICES, ribbonIndexOut.length);
  const maxBreadcrumbs = Math.min(
    MAX_TRAIL_BREADCRUMB_QUADS,
    Math.floor(breadcrumbVertexOut.length / (4 * TRAIL_BREADCRUMB_FLOATS_PER_VERTEX)),
  );

  const pushRibbonVert = (
    x: number,
    y: number,
    z: number,
    edge: number,
    r: number,
    g: number,
    b: number,
    a: number,
  ): number => {
    const off = vCursor * TRAIL_RIBBON_FLOATS_PER_VERTEX;
    ribbonVertexOut[off] = x;
    ribbonVertexOut[off + 1] = y;
    ribbonVertexOut[off + 2] = z;
    ribbonVertexOut[off + 3] = edge;
    ribbonVertexOut[off + 4] = r;
    ribbonVertexOut[off + 5] = g;
    ribbonVertexOut[off + 6] = b;
    ribbonVertexOut[off + 7] = a;
    return vCursor++;
  };

  for (let vi = 0; vi < vehicles.length; vi++) {
    const veh = vehicles[vi];
    if (veh.trail.length < 2) continue;

    const isAir =
      veh.type === 'aeroplane' ||
      veh.type === 'fighter' ||
      veh.type === 'helicopter' ||
      veh.type === 'balloon';
    const isBoat = veh.type === 'boat';
    const subdiv = veh.isSelected ? 3 : 2;

    // Anchor live head at the tailcone/stern behind vehicle center & trim any recent nodes ahead of the tail
    let rawCount = veh.trail.length;
    let anchorLng = veh.headLng;
    let anchorLat = veh.headLat;
    const anchorAltM = veh.headAltM;

    if (veh.headHeadingDeg !== undefined && Number.isFinite(veh.headHeadingDeg)) {
      const tailOffset = Math.max(0, veh.tailOffsetM ?? defaultTrailTailOffsetMeters(veh.type));
      const hdgRad = (veh.headHeadingDeg * Math.PI) / 180;
      const fwdN = Math.cos(hdgRad);
      const fwdE = Math.sin(hdgRad);
      const vehCos = Math.max(0.2, Math.cos((veh.headLat * Math.PI) / 180));
      const vehMetersLng = 111_320 * vehCos;

      anchorLat = veh.headLat - (fwdN * tailOffset) / metersPerDegLat;
      anchorLng = veh.headLng - (fwdE * tailOffset) / vehMetersLng;

      // Trim recent points from the end of trail that lie inside the fuselage or forward of the aircraft (zero slice)
      let endIdx = rawCount;
      const minAftDist = tailOffset + 2.5;
      while (endIdx > 0) {
        const pt = veh.trail[endIdx - 1];
        const dE = (pt[0] - veh.headLng) * vehMetersLng;
        const dN = (pt[1] - veh.headLat) * metersPerDegLat;
        const distSq = dE * dE + dN * dN;
        if (distSq > 950 * 950) break;
        const alongFwd = dE * fwdE + dN * fwdN;
        if (alongFwd > -minAftDist || distSq < minAftDist * minAftDist) {
          endIdx--;
        } else {
          break;
        }
      }
      if (endIdx < 1) continue;
      rawCount = endIdx;
    }

    const nCount = fillSmoothedTrailScratch(
      veh.trail,
      rawCount,
      anchorLng,
      anchorLat,
      anchorAltM,
      subdiv,
    );
    if (nCount < 2) continue;

    // Reserve worst-case vertices needed for this vehicle's strips
    const neededVerts = nCount * (isAir ? 6 : 2);
    if (vCursor + neededVerts > maxVerts || iCursor + nCount * 18 > maxIndices) {
      break;
    }

    const [baseR, baseG, baseB] = parseHexColorRgb(
      isBoat ? '#7dd3fc' : veh.colorHex,
    );

    const localPtsX = scratchLocalPtsX;
    const localPtsY = scratchLocalPtsY;
    const localPtsZ = scratchLocalPtsZ;
    const groundPtsZ = scratchGroundPtsZ;

    const minAirClear =
      veh.type === 'helicopter' ? 1.5 : veh.type === 'balloon' ? 3.5 : 2.2;

    for (let k = 0; k < nCount; k++) {
      const nodeLng = scratchNodeLng[k];
      const nodeLat = scratchNodeLat[k];
      const nodeAltM = scratchNodeAlt[k];
      const gVis = sampler(nodeLat, nodeLng);
      let visAlt: number;
      if (isAir) {
        const gReal = gVis / exag;
        const aglM = Math.max(minAirClear, nodeAltM - gReal);
        visAlt = Math.max(nodeAltM, gVis + aglM);
      } else if (isBoat) {
        visAlt = Math.max(nodeAltM * exag, gVis) + 0.6;
      } else {
        visAlt = gVis + (veh.type === 'bike' ? 0.5 : 0.6);
      }
      localPtsX[k] = (nodeLng - basis.centerLng) * metersPerDegLng;
      localPtsY[k] = (nodeLat - basis.centerLat) * metersPerDegLat;
      localPtsZ[k] = visAlt - basis.centerAltM;
      groundPtsZ[k] = gVis - basis.centerAltM;
    }

    // 1. Sleek anti-aliased horizontal + orthogonal vertical glowing flight ribbon
    const halfWidthBase = veh.isSelected
      ? (isAir ? (veh.suppressCurtain ? 1.15 : 1.75) : isBoat ? 2.4 : 1.35)
      : (isAir ? 1.25 : 0.9);
    const baseHeadAlpha = veh.isSelected ? (veh.suppressCurtain ? 0.56 : 0.82) : 0.44;

    let prevL = -1;
    let prevR = -1;
    let prevTop = -1;
    let prevBot = -1;
    let prevCurtainTop = -1;
    let prevCurtainBot = -1;

    for (let k = 0; k < nCount; k++) {
      const t = k / Math.max(1, nCount - 1); // 0 = oldest tail, 1 = live head
      const px = localPtsX[k];
      const py = localPtsY[k];
      const pz = localPtsZ[k];

      const kPrev = Math.max(0, k - 1);
      const kNext = Math.min(nCount - 1, k + 1);
      let dx = localPtsX[kNext] - localPtsX[kPrev];
      let dy = localPtsY[kNext] - localPtsY[kPrev];
      const horizLen = Math.hypot(dx, dy);
      if (horizLen > 1e-4) {
        dx /= horizLen;
        dy /= horizLen;
      } else {
        dx = 0;
        dy = 1;
      }
      // Lateral perpendicular in EN plane
      const rx = -dy;
      const ry = dx;

      const fade = Math.pow(t, 1.55);
      // Taper gently right at the live tailcone so the ribbon streams cleanly out of the empennage
      const nozzleTaper = t > 0.92 ? 1.0 - ((t - 0.92) / 0.08) * 0.68 : 1.0;
      const w = halfWidthBase * (0.28 + 0.72 * t) * nozzleTaper;
      const alpha = fade * baseHeadAlpha;

      // Subtle hot core shift near live vehicle tailcone
      const coreMix = t > 0.65 ? clamp((t - 0.65) / 0.35, 0, 1) * 0.45 : 0;
      const cr = baseR + (1 - baseR) * coreMix;
      const cg = baseG + (1 - baseG) * coreMix;
      const cb = baseB + (1 - baseB) * coreMix;

      const eX = px * ex + py * nx + pz * ux;
      const eY = px * ey + py * ny + pz * uy;
      const eZ = px * ez + py * nz + pz * uz;

      const sideDx = (rx * ex + ry * nx) * w;
      const sideDy = (rx * ey + ry * ny) * w;
      const sideDz = (rx * ez + ry * nz) * w;

      const idxL = pushRibbonVert(eX - sideDx, eY - sideDy, eZ - sideDz, -1, cr, cg, cb, alpha);
      const idxR = pushRibbonVert(eX + sideDx, eY + sideDy, eZ + sideDz, 1, cr, cg, cb, alpha);

      if (k > 0 && iCursor + 6 <= maxIndices) {
        ribbonIndexOut[iCursor++] = prevL;
        ribbonIndexOut[iCursor++] = prevR;
        ribbonIndexOut[iCursor++] = idxR;
        ribbonIndexOut[iCursor++] = prevL;
        ribbonIndexOut[iCursor++] = idxR;
        ribbonIndexOut[iCursor++] = idxL;
      }
      prevL = idxL;
      prevR = idxR;

      if (isAir) {
        const vw = veh.suppressCurtain ? w * 0.42 : w * 0.72;
        const upDx = ux * vw;
        const upDy = uy * vw;
        const upDz = uz * vw;
        const vertAlpha = veh.suppressCurtain ? alpha * 0.35 : alpha * 0.85;
        const idxBot = pushRibbonVert(eX - upDx, eY - upDy, eZ - upDz, -1, cr, cg, cb, vertAlpha);
        const idxTop = pushRibbonVert(eX + upDx, eY + upDy, eZ + upDz, 1, cr, cg, cb, vertAlpha);

        if (k > 0 && iCursor + 6 <= maxIndices) {
          ribbonIndexOut[iCursor++] = prevBot;
          ribbonIndexOut[iCursor++] = prevTop;
          ribbonIndexOut[iCursor++] = idxTop;
          ribbonIndexOut[iCursor++] = prevBot;
          ribbonIndexOut[iCursor++] = idxTop;
          ribbonIndexOut[iCursor++] = idxBot;
        }
        prevBot = idxBot;
        prevTop = idxTop;

        // Soft feathered vertical Altitude Drop Curtain beneath flight path (suppressed for ownship in Pilot 3D Chase to prevent blinding vertical veil across reticle)
        if (!veh.suppressCurtain) {
          const aglDrop = Math.max(0, pz - groundPtsZ[k]);
          const curtainSpan = veh.isSelected ? Math.min(260, aglDrop) : Math.min(140, aglDrop);
          const curtainBottomZ = pz - curtainSpan;
          const headVeilTaper = t > 0.88 ? clamp((1.0 - t) / 0.12, 0.14, 1.0) : 1.0;
          const cTopAlpha = Math.pow(t, 1.85) * (veh.isSelected ? 0.14 : 0.06) * headVeilTaper;
          const bX = px * ex + py * nx + curtainBottomZ * ux;
          const bY = px * ey + py * ny + curtainBottomZ * uy;
          const bZ = px * ez + py * nz + curtainBottomZ * uz;

          const cTopIdx = pushRibbonVert(eX, eY, eZ, 0.25, baseR, baseG, baseB, cTopAlpha);
          const cBotIdx = pushRibbonVert(bX, bY, bZ, 0.95, baseR, baseG, baseB, 0);

          if (k > 0 && iCursor + 6 <= maxIndices) {
            ribbonIndexOut[iCursor++] = prevCurtainTop;
            ribbonIndexOut[iCursor++] = prevCurtainBot;
            ribbonIndexOut[iCursor++] = cBotIdx;
            ribbonIndexOut[iCursor++] = prevCurtainTop;
            ribbonIndexOut[iCursor++] = cBotIdx;
            ribbonIndexOut[iCursor++] = cTopIdx;
          }
          prevCurtainTop = cTopIdx;
          prevCurtainBot = cBotIdx;
        }
      }

      // 2. Luminous Glowing Particle Breadcrumbs spaced cleanly behind the vehicle tailcone
      const stride = veh.isSelected ? 2 : 5;
      const keepBeforeHead = veh.headHeadingDeg !== undefined ? t < 0.88 : k < nCount - 1;
      const isTrailingMilestone = k > 0 && keepBeforeHead && k % stride === 0;
      if (isTrailingMilestone && bQuadCursor < maxBreadcrumbs) {
        const pulse = 0.85 + 0.15 * Math.sin(basis.simTimeSec * 4.4 - k * 0.65);
        const tailAtten = t > 0.82 ? 1.0 - ((t - 0.82) / 0.18) * 0.35 : 1.0;
        const sizeM =
          (veh.isSelected ? (isAir ? 3.8 : 2.6) : 2.8) *
          (0.48 + 0.56 * t) *
          pulse *
          tailAtten;
        const glowAlpha = clamp(Math.pow(t, 1.25) * (veh.isSelected ? 0.78 : 0.48) * tailAtten, 0.08, 0.82);

        const bOff = bQuadCursor * 4 * TRAIL_BREADCRUMB_FLOATS_PER_VERTEX;
        const rxS = crx * sizeM;
        const ryS = cry * sizeM;
        const rzS = crz * sizeM;
        const uxS = cux * sizeM;
        const uyS = cuy * sizeM;
        const uzS = cuz * sizeM;

        const writeCorner = (
          cornerIdx: number,
          su: number,
          sv: number,
        ) => {
          const o = bOff + cornerIdx * TRAIL_BREADCRUMB_FLOATS_PER_VERTEX;
          breadcrumbVertexOut[o] = eX + su * rxS + sv * uxS;
          breadcrumbVertexOut[o + 1] = eY + su * ryS + sv * uyS;
          breadcrumbVertexOut[o + 2] = eZ + su * rzS + sv * uzS;
          breadcrumbVertexOut[o + 3] = su;
          breadcrumbVertexOut[o + 4] = sv;
          breadcrumbVertexOut[o + 5] = cr;
          breadcrumbVertexOut[o + 6] = cg;
          breadcrumbVertexOut[o + 7] = cb;
          breadcrumbVertexOut[o + 8] = glowAlpha;
        };

        writeCorner(0, -1, -1);
        writeCorner(1, 1, -1);
        writeCorner(2, 1, 1);
        writeCorner(3, -1, 1);
        bQuadCursor += 1;
      }
    }
  }

  return {
    ribbonTriangles: Math.floor(iCursor / 3),
    ribbonVertices: vCursor,
    ribbonIndices: iCursor,
    breadcrumbQuads: bQuadCursor,
  };
}
