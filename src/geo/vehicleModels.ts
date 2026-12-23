import type { PaintFinishId, TrackedVehicle, UnitSystem, VehicleType } from './types';
import { getPaintFinishSpec } from './vehicleVariants';

interface MaterialDef {
  name: string;
  baseColorFactor: [number, number, number, number];
  metallicFactor: number;
  roughnessFactor: number;
  emissiveFactor?: [number, number, number];
}

interface PrimitiveBatch {
  materialIndex: number;
  positions: number[];
  normals: number[];
  indices: number[];
}

class MeshBuilder {
  private readonly batches = new Map<number, PrimitiveBatch>();

  private getBatch(materialIndex: number): PrimitiveBatch {
    let b = this.batches.get(materialIndex);
    if (!b) {
      b = { materialIndex, positions: [], normals: [], indices: [] };
      this.batches.set(materialIndex, b);
    }
    return b;
  }

  public addTri(
    mat: number,
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number,
  ): void {
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    const batch = this.getBatch(mat);
    const base = batch.positions.length / 3;
    batch.positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    batch.normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    batch.indices.push(base, base + 1, base + 2);
  }

  public addQuad(
    mat: number,
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
  ): void {
    this.addTri(mat, p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
    this.addTri(mat, p0[0], p0[1], p0[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2]);
  }

  /**
   * Adds an axis-aligned or sheared hexahedron from 8 corners:
   * bottom (y-): b0..b3 CCW looking from +Y (or top) -> let's specify back-left, back-right, front-right, front-left.
   */
  public addTaperedBox(
    mat: number,
    xBack: number,
    yBackBottom: number,
    yBackTop: number,
    zBack: number,
    xFront: number,
    yFrontBottom: number,
    yFrontTop: number,
    zFront: number,
    xShift = 0,
  ): void {
    const blb: [number, number, number] = [xShift + xBack, yBackBottom, zBack];
    const brb: [number, number, number] = [xShift - xBack, yBackBottom, zBack];
    const blt: [number, number, number] = [xShift + xBack, yBackTop, zBack];
    const brt: [number, number, number] = [xShift - xBack, yBackTop, zBack];

    const flb: [number, number, number] = [xShift + xFront, yFrontBottom, zFront];
    const frb: [number, number, number] = [xShift - xFront, yFrontBottom, zFront];
    const flt: [number, number, number] = [xShift + xFront, yFrontTop, zFront];
    const frt: [number, number, number] = [xShift - xFront, yFrontTop, zFront];

    // Outward CCW winding: Top (+Y), Bottom (-Y), Left (+X), Right (-X), Front (+Z), Back (-Z)
    this.addQuad(mat, blt, brt, frt, flt);
    this.addQuad(mat, blb, flb, frb, brb);
    this.addQuad(mat, blb, blt, flt, flb);
    this.addQuad(mat, brb, frb, frt, brt);
    this.addQuad(mat, flb, flt, frt, frb);
    this.addQuad(mat, brb, brt, blt, blb);
  }

  public addBox(
    mat: number,
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
  ): void {
    const hx = sx * 0.5;
    const hy = sy * 0.5;
    const hz = sz * 0.5;
    this.addTaperedBox(
      mat,
      hx,
      cy - hy,
      cy + hy,
      cz - hz,
      hx,
      cy - hy,
      cy + hy,
      cz + hz,
      cx,
    );
  }

  /**
   * Adds a cylinder along axis 'x' | 'y' | 'z'.
   */
  public addCylinder(
    mat: number,
    axis: 'x' | 'y' | 'z',
    cx: number,
    cy: number,
    cz: number,
    r1: number,
    r2: number,
    length: number,
    segments = 12,
  ): void {
    const half = length * 0.5;
    const ring = (radius: number, offset: number): Array<[number, number, number]> => {
      const pts: Array<[number, number, number]> = [];
      for (let i = 0; i < segments; i++) {
        const a = (i / segments) * Math.PI * 2;
        const c = Math.cos(a) * radius;
        const s = Math.sin(a) * radius;
        if (axis === 'z') pts.push([cx + c, cy + s, cz + offset]);
        else if (axis === 'x') pts.push([cx + offset, cy + s, cz + c]);
        else pts.push([cx + c, cy + offset, cz + s]);
      }
      return pts;
    };

    const aRing = ring(r1, -half);
    const bRing = ring(r2, half);

    const flip = axis === 'x' || axis === 'y';
    for (let i = 0; i < segments; i++) {
      const next = (i + 1) % segments;
      if (flip) {
        this.addQuad(mat, bRing[i], bRing[next], aRing[next], aRing[i]);
      } else {
        this.addQuad(mat, aRing[i], aRing[next], bRing[next], bRing[i]);
      }
    }

    // End caps
    const cA: [number, number, number] =
      axis === 'z' ? [cx, cy, cz - half] : axis === 'x' ? [cx - half, cy, cz] : [cx, cy - half, cz];
    const cB: [number, number, number] =
      axis === 'z' ? [cx, cy, cz + half] : axis === 'x' ? [cx + half, cy, cz] : [cx, cy + half, cz];

    for (let i = 0; i < segments; i++) {
      const next = (i + 1) % segments;
      if (r1 > 0.001) {
        if (flip) {
          this.addTri(mat, cA[0], cA[1], cA[2], aRing[i][0], aRing[i][1], aRing[i][2], aRing[next][0], aRing[next][1], aRing[next][2]);
        } else {
          this.addTri(mat, cA[0], cA[1], cA[2], aRing[next][0], aRing[next][1], aRing[next][2], aRing[i][0], aRing[i][1], aRing[i][2]);
        }
      }
      if (r2 > 0.001) {
        if (flip) {
          this.addTri(mat, cB[0], cB[1], cB[2], bRing[next][0], bRing[next][1], bRing[next][2], bRing[i][0], bRing[i][1], bRing[i][2]);
        } else {
          this.addTri(mat, cB[0], cB[1], cB[2], bRing[i][0], bRing[i][1], bRing[i][2], bRing[next][0], bRing[next][1], bRing[next][2]);
        }
      }
    }
  }

  /**
   * Adds a symmetric swept wing pair (+X port & -X starboard)
   */
  public addSweptWingPair(
    mat: number,
    rootX: number,
    tipX: number,
    yRoot: number,
    yTip: number,
    zRootFront: number,
    zRootBack: number,
    zTipFront: number,
    zTipBack: number,
    thicknessRoot: number,
    thicknessTip: number,
  ): void {
    for (const sign of [1, -1]) {
      const rx = rootX * sign;
      const tx = tipX * sign;
      const rtf: [number, number, number] = [rx, yRoot + thicknessRoot * 0.5, zRootFront];
      const rtb: [number, number, number] = [rx, yRoot + thicknessRoot * 0.5, zRootBack];
      const rbf: [number, number, number] = [rx, yRoot - thicknessRoot * 0.5, zRootFront];
      const rbb: [number, number, number] = [rx, yRoot - thicknessRoot * 0.5, zRootBack];

      const ttf: [number, number, number] = [tx, yTip + thicknessTip * 0.5, zTipFront];
      const ttb: [number, number, number] = [tx, yTip + thicknessTip * 0.5, zTipBack];
      const tbf: [number, number, number] = [tx, yTip - thicknessTip * 0.5, zTipFront];
      const tbb: [number, number, number] = [tx, yTip - thicknessTip * 0.5, zTipBack];

      if (sign > 0) {
        this.addQuad(mat, rtb, rtf, ttf, ttb); // top (+Y)
        this.addQuad(mat, rbf, rbb, tbb, tbf); // bottom (-Y)
        this.addQuad(mat, rtf, rbf, tbf, ttf); // leading edge (+Z)
        this.addQuad(mat, ttb, tbb, rbb, rtb); // trailing edge (-Z)
        this.addQuad(mat, ttf, tbf, tbb, ttb); // tip (+X)
      } else {
        this.addQuad(mat, rtf, rtb, ttb, ttf); // top (+Y)
        this.addQuad(mat, rbb, rbf, tbf, tbb); // bottom (-Y)
        this.addQuad(mat, rbf, rtf, ttf, tbf); // leading edge (+Z)
        this.addQuad(mat, tbb, ttb, rtb, rbb); // trailing edge (-Z)
        this.addQuad(mat, tbf, ttf, ttb, tbb); // tip (-X)
      }
    }
  }

  public getBatches(): PrimitiveBatch[] {
    return Array.from(this.batches.values()).filter((b) => b.indices.length > 0);
  }
}

function hexToRgba(hex: string, alpha = 1): [number, number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0');
  const num = Number.parseInt(full, 16);
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  return [Number(r.toFixed(3)), Number(g.toFixed(3)), Number(b.toFixed(3)), alpha];
}

function buildAeroplaneMesh(b: MeshBuilder): void {
  // Material indices:
  // 0=BodyPrimary, 1=AccentLivery, 2=DarkTrim, 3=AlloyMetal, 4=Glass, 5=XenonLight, 6=PortRed, 7=StarboardGreen, 8=FlameGlow, 9=WarmBronze
  // Fuselage main tube (+Z forward, +Y up) + lower wing-root belly fairing
  b.addCylinder(0, 'z', 0, 0, 0.2, 0.94, 0.94, 7.7, 10);
  b.addBox(2, 0, -0.82, 0.35, 1.05, 0.28, 3.8);
  // Tapered nose cone & dark weather radome
  b.addCylinder(0, 'z', 0, -0.05, 5.25, 0.94, 0.18, 2.45, 10);
  b.addCylinder(2, 'z', 0, -0.08, 6.68, 0.18, 0.04, 0.52, 8);
  // Tapered tail cone + dorsal VHF fin
  b.addCylinder(0, 'z', 0, 0.14, -5.35, 0.94, 0.24, 3.45, 10);
  b.addTaperedBox(1, 0.04, 0.88, 1.28, -2.2, 0.03, 0.88, 1.18, -1.2, 0);
  // Livery fuselage cheatline + dark cabin window strip
  b.addBox(1, 0, 0.04, 0.15, 1.92, 0.22, 7.3);
  b.addBox(4, 0, 0.26, 0.25, 1.9, 0.16, 5.4);

  // Cockpit windshield glass + mullion frame
  b.addTaperedBox(4, 0.64, 0.36, 0.94, 3.25, 0.34, 0.16, 0.56, 5.15, 0);
  b.addBox(2, 0, 0.55, 4.35, 0.06, 0.32, 0.95);

  // Main swept wings + dark flap/aileron trailing surfaces
  b.addSweptWingPair(0, 0.72, 7.65, -0.18, 0.18, 1.65, -0.82, -1.2, -2.42, 0.38, 0.14);
  b.addSweptWingPair(2, 1.45, 6.9, -0.2, 0.14, -0.78, -1.04, -2.18, -2.48, 0.16, 0.08);
  // Wingtip winglets + livery accent
  b.addSweptWingPair(1, 7.45, 7.9, 0.18, 1.1, -1.2, -2.35, -1.65, -2.5, 0.12, 0.08);

  // Twin high-bypass turbofan nacelles, chrome intake lip, dark fan throat & exhaust cone
  for (const sx of [-2.85, 2.85]) {
    b.addCylinder(0, 'z', sx, -0.44, 0.58, 0.44, 0.4, 2.65, 9);
    b.addCylinder(1, 'z', sx, -0.44, 0.35, 0.45, 0.45, 1.1, 9);
    b.addCylinder(3, 'z', sx, -0.44, 1.88, 0.42, 0.38, 0.26, 9);
    b.addCylinder(2, 'z', sx, -0.44, 1.75, 0.32, 0.14, 0.25, 8);
    b.addCylinder(2, 'z', sx, -0.44, -0.82, 0.3, 0.14, 0.45, 8);
  }

  // Tricycle oleo landing gear struts & rubber tires (subtle low belly silhouette)
  b.addCylinder(3, 'y', 0, -1.06, 4.15, 0.07, 0.06, 0.55, 6);
  b.addCylinder(2, 'x', 0, -1.32, 4.15, 0.24, 0.24, 0.18, 8);
  for (const gx of [-1.45, 1.45]) {
    b.addCylinder(3, 'y', gx, -1.02, -0.35, 0.08, 0.07, 0.65, 6);
    b.addCylinder(2, 'x', gx, -1.34, -0.35, 0.32, 0.32, 0.24, 8);
  }

  // Horizontal stabilizers + Vertical tail fin
  b.addSweptWingPair(0, 0.2, 3.15, 0.22, 0.34, -5.0, -6.25, -5.9, -6.75, 0.18, 0.09);
  b.addTaperedBox(1, 0.12, 0.45, 2.95, -4.6, 0.08, 0.45, 2.95, -6.6, 0);
  b.addBox(2, 0, 1.65, -6.48, 0.09, 2.1, 0.24); // Rudder trim tab

  // Wingtip navigation lights & landing light
  b.addBox(6, 7.7, 0.22, -1.35, 0.22, 0.18, 0.32); // Port (+X) Red
  b.addBox(7, -7.7, 0.22, -1.35, 0.22, 0.18, 0.32); // Starboard (-X) Green
  b.addBox(5, 0, -0.58, 4.95, 0.28, 0.18, 0.24); // Nose landing beam
}

function buildFighterMesh(b: MeshBuilder): void {
  // Twin-tail supersonic jet fighter (+Z forward, +Y up)
  // Long area-ruled fuselage + forward chine strakes
  b.addCylinder(0, 'z', 0, 0.02, -0.2, 0.78, 0.72, 8.6, 14);
  b.addCylinder(0, 'z', 0, -0.02, 5.4, 0.7, 0.18, 2.9, 14);
  b.addCylinder(2, 'z', 0, -0.05, 7.25, 0.18, 0.03, 0.85, 10); // Radome
  b.addCylinder(3, 'z', 0, -0.05, 7.88, 0.025, 0.015, 0.45, 6); // Pitot probe

  // Livery spine & side tactical stripes
  b.addBox(1, 0, 0.72, -0.65, 0.56, 0.14, 5.8);
  b.addBox(1, 0, 0.04, 0.6, 1.62, 0.14, 6.2);

  // Bubble polycarbonate cockpit canopy
  b.addTaperedBox(4, 0.48, 0.42, 1.02, 1.8, 0.32, 0.28, 0.76, 4.75, 0);
  b.addTaperedBox(2, 0.5, 0.42, 0.65, 1.5, 0.46, 0.38, 0.55, 2.2, 0);

  // Twin cheek supersonic splitter intakes
  for (const sx of [-0.92, 0.92]) {
    b.addTaperedBox(0, 0.32, -0.34, 0.32, -3.9, 0.28, -0.32, 0.28, 2.65, sx);
    b.addBox(2, sx, -0.02, 2.68, 0.48, 0.5, 0.12); // Dark intake mouth
  }

  // Swept delta / blended main wings + wingtip missile launch rails
  b.addSweptWingPair(0, 0.78, 5.55, -0.08, -0.14, 2.25, -2.95, -1.65, -3.55, 0.24, 0.09);
  b.addSweptWingPair(1, 1.35, 5.35, -0.04, -0.12, 2.1, 1.68, -1.55, -1.85, 0.18, 0.08);
  for (const wx of [-5.62, 5.62]) {
    b.addCylinder(3, 'z', wx, -0.14, -2.55, 0.08, 0.08, 2.35, 8);
    b.addCylinder(0, 'z', wx, -0.14, -2.35, 0.06, 0.02, 2.55, 8); // Wingtip dummy AIM
  }

  // Swept horizontal stabilators + twin canted vertical tails
  b.addSweptWingPair(0, 0.65, 2.75, -0.04, -0.08, -3.55, -4.95, -4.55, -5.45, 0.14, 0.07);
  for (const tx of [-0.92, 0.92]) {
    b.addTaperedBox(1, 0.08, 0.18, 2.15, -3.25, 0.06, 0.18, 2.05, -5.05, tx * 1.15);
    b.addBox(2, tx * 1.15, 1.98, -4.45, 0.09, 0.28, 1.15);
  }

  // Twin variable-geometry engine nozzles & glowing afterburner embers
  for (const ex of [-0.46, 0.46]) {
    b.addCylinder(2, 'z', ex, -0.04, -4.85, 0.36, 0.28, 1.05, 12);
    b.addCylinder(3, 'z', ex, -0.04, -4.6, 0.38, 0.36, 0.42, 12);
    b.addCylinder(8, 'z', ex, -0.04, -5.45, 0.25, 0.12, 0.42, 10);
  }

  // Nav & taxi lights
  b.addBox(6, 5.58, -0.1, -2.2, 0.18, 0.12, 0.24);
  b.addBox(7, -5.58, -0.1, -2.2, 0.18, 0.12, 0.24);
  b.addBox(5, 0, -0.45, 4.9, 0.22, 0.14, 0.2);
}

function buildBalloonMesh(b: MeshBuilder): void {
  // Multi-gore Hot Air Balloon (+Y up, basket at y = -3.4..-2.1, envelope y = -0.7..6.5)
  const tiers: Array<[number, number, number]> = [
    [-0.75, 0.72, 1.15],
    [0.25, 1.15, 2.15],
    [1.45, 2.15, 2.85],
    [2.75, 2.85, 2.75],
    [4.05, 2.75, 2.05],
    [5.25, 2.05, 0.95],
    [6.1, 0.95, 0.18],
  ];
  const segments = 12;
  for (let t = 0; t < tiers.length - 1; t++) {
    const [y0, r0] = tiers[t];
    const [y1, r1] = tiers[t + 1];
    for (let s = 0; s < segments; s++) {
      const a0 = (s / segments) * Math.PI * 2;
      const a1 = ((s + 1) / segments) * Math.PI * 2;
      const p0: [number, number, number] = [Math.cos(a0) * r0, y0, Math.sin(a0) * r0];
      const p1: [number, number, number] = [Math.cos(a1) * r0, y0, Math.sin(a1) * r0];
      const p2: [number, number, number] = [Math.cos(a1) * r1, y1, Math.sin(a1) * r1];
      const p3: [number, number, number] = [Math.cos(a0) * r1, y1, Math.sin(a0) * r1];
      // Multi-gore striped livery pattern alternating Primary, Accent, Gold & Trim
      const mat =
        t === 2
          ? s % 2 === 0
            ? 1
            : 9
          : s % 3 === 0
            ? 1
            : s % 3 === 1
              ? 0
              : 9;
      b.addQuad(mat, p0, p1, p2, p3);
    }
  }
  // Crown cap & throat skirt
  b.addCylinder(2, 'y', 0, 6.22, 0, 0.42, 0.12, 0.25, 10);
  b.addCylinder(1, 'y', 0, -0.95, 0, 0.72, 0.58, 0.42, 12);

  // 4 suspension steel cables
  for (const [cx, cz] of [
    [0.52, 0.52],
    [-0.52, 0.52],
    [-0.52, -0.52],
    [0.52, -0.52],
  ]) {
    b.addCylinder(3, 'y', cx, -1.65, cz, 0.03, 0.03, 1.45, 6);
  }

  // Twin propane burner frame + glowing burner flame cone inside envelope mouth
  b.addBox(3, 0, -1.45, 0, 0.54, 0.12, 0.54);
  b.addCylinder(8, 'y', 0, -1.08, 0, 0.16, 0.06, 0.62, 10);

  // Woven wicker gondola basket + dark leather padded rim + fuel tanks
  b.addBox(9, 0, -2.72, 0, 1.38, 1.08, 1.38);
  b.addBox(2, 0, -2.14, 0, 1.46, 0.12, 1.46);
  b.addCylinder(3, 'y', 0.42, -2.5, 0.42, 0.12, 0.12, 0.75, 8);
  b.addCylinder(3, 'y', -0.42, -2.5, -0.42, 0.12, 0.12, 0.75, 8);
  b.addBox(5, 0, -2.95, 0.72, 0.22, 0.14, 0.08);
}

function buildHelicopterMesh(b: MeshBuilder): void {
  // Streamlined helicopter cabin pod + side sponson fuel pods
  b.addTaperedBox(0, 0.94, -0.68, 0.8, -1.65, 0.86, -0.55, 0.66, 1.5, 0);
  b.addTaperedBox(1, 0.96, -0.48, -0.05, -1.55, 0.88, -0.42, -0.02, 1.35, 0);
  b.addTaperedBox(0, 0.86, -0.55, 0.66, 1.5, 0.5, -0.42, 0.18, 3.15, 0);
  for (const sx of [-0.98, 0.98]) {
    b.addTaperedBox(1, 0.24, -0.66, -0.22, -1.1, 0.2, -0.62, -0.26, 0.85, sx);
  }
  // Panoramic cockpit glass canopy + center post + side cabin glass
  b.addTaperedBox(4, 0.89, 0.08, 0.78, 0.45, 0.56, -0.18, 0.36, 2.78, 0);
  b.addBox(4, 0, 0.25, -0.35, 1.88, 0.42, 1.5);
  b.addBox(2, 0, 0.24, 2.05, 0.06, 0.45, 1.1);

  // Chin FLIR / rescue sensor ball turret
  b.addCylinder(2, 'y', 0, -0.58, 2.55, 0.22, 0.18, 0.3, 10);
  b.addBox(4, 0, -0.6, 2.7, 0.18, 0.16, 0.12);

  // Top twin-turbine housing & titanium exhausts
  b.addBox(1, 0, 0.96, -0.45, 0.98, 0.46, 2.35);
  b.addCylinder(3, 'z', 0.28, 0.98, -1.78, 0.18, 0.16, 0.55, 10);
  b.addCylinder(3, 'z', -0.28, 0.98, -1.78, 0.18, 0.16, 0.55, 10);

  // Tail boom + horizontal stab with endplates + swept vertical fin
  b.addTaperedBox(0, 0.34, 0.12, 0.54, -1.6, 0.15, 0.22, 0.46, -6.25, 0);
  b.addBox(1, 0, 0.34, -5.2, 2.0, 0.1, 0.46);
  b.addBox(2, 1.0, 0.36, -5.2, 0.06, 0.44, 0.48);
  b.addBox(2, -1.0, 0.36, -5.2, 0.06, 0.44, 0.48);
  b.addTaperedBox(1, 0.09, 0.25, 1.72, -5.5, 0.07, 0.25, 1.72, -6.5, 0);

  // Landing skids + crosstubes
  for (const sx of [-0.94, 0.94]) {
    b.addCylinder(3, 'z', sx, -1.18, 0.2, 0.07, 0.07, 4.5, 8);
    b.addBox(3, sx * 0.85, -0.92, 1.1, 0.08, 0.52, 0.1);
    b.addBox(3, sx * 0.85, -0.92, -0.95, 0.08, 0.52, 0.1);
  }

  // Main rotor mast + swashplate collar + 4 composite blades
  b.addCylinder(3, 'y', 0, 1.38, -0.1, 0.17, 0.15, 0.52, 10);
  b.addCylinder(2, 'y', 0, 1.56, -0.1, 0.36, 0.36, 0.14, 12);
  b.addBox(2, 0, 1.6, -0.1, 9.6, 0.05, 0.34);
  b.addBox(2, 0, 1.6, -0.1, 0.34, 0.05, 9.6);
  b.addBox(5, 4.5, 1.61, -0.1, 0.65, 0.06, 0.35);
  b.addBox(5, -4.5, 1.61, -0.1, 0.65, 0.06, 0.35);

  // Tail rotor + nose searchlight + nav beacons
  b.addCylinder(3, 'x', 0.18, 1.25, -6.15, 0.07, 0.07, 0.22, 8);
  b.addBox(2, 0.26, 1.25, -6.15, 0.04, 1.44, 0.16);
  b.addBox(5, 0, -0.32, 3.1, 0.28, 0.18, 0.18);
  b.addBox(6, 0.98, -0.25, 0.2, 0.12, 0.1, 0.16);
  b.addBox(7, -0.98, -0.25, 0.2, 0.12, 0.1, 0.16);
}

function buildCarMesh(b: MeshBuilder): void {
  // Sculpted GT sports/rally coupe (+Z forward, +Y up)
  b.addBox(1, 0, 0.52, 0, 1.98, 0.46, 4.58);
  b.addBox(2, 0, 0.28, 0.02, 2.02, 0.1, 4.66); // Lower carbon splitter/skirts
  // Sloped front hood with dark intake vent
  b.addTaperedBox(1, 0.96, 0.62, 0.94, 0.75, 0.88, 0.45, 0.72, 2.28, 0);
  b.addBox(2, 0, 0.86, 1.35, 0.62, 0.06, 0.38);
  // Racing roof/hood twin stripe + shark-fin antenna
  b.addBox(0, 0, 0.95, 1.32, 0.38, 0.03, 1.45);
  b.addBox(2, 0, 1.5, -0.82, 0.06, 0.14, 0.24);
  // Rear deck, carbon rear wing & rear diffuser + dual exhaust tips
  b.addTaperedBox(1, 0.94, 0.65, 0.98, -2.25, 0.96, 0.68, 1.0, -1.05, 0);
  b.addBox(2, 0, 1.12, -2.06, 1.82, 0.08, 0.28);
  b.addBox(2, 0, 0.32, -2.28, 1.56, 0.18, 0.16);
  b.addCylinder(3, 'z', 0.52, 0.32, -2.3, 0.07, 0.07, 0.18, 8);
  b.addCylinder(3, 'z', -0.52, 0.32, -2.3, 0.07, 0.07, 0.18, 8);

  // Aerodynamic cabin greenhouse + side mirrors
  b.addTaperedBox(2, 0.84, 0.96, 1.46, -1.15, 0.8, 0.96, 1.44, 0.72, 0);
  b.addTaperedBox(4, 0.78, 0.98, 1.42, 0.1, 0.74, 0.94, 1.38, 0.88, 0);
  b.addTaperedBox(4, 0.86, 1.0, 1.38, -1.0, 0.82, 1.0, 1.38, 0.35, 0);
  b.addBox(1, 1.06, 0.98, 0.62, 0.22, 0.11, 0.16);
  b.addBox(1, -1.06, 0.98, 0.62, 0.22, 0.11, 0.16);

  // 4 Tires + Alloy Rims + Red Brake Calipers
  const wheelCoords: Array<[number, number]> = [
    [0.98, 1.42],
    [-0.98, 1.42],
    [0.98, -1.42],
    [-0.98, -1.42],
  ];
  for (const [wx, wz] of wheelCoords) {
    b.addCylinder(2, 'x', wx, 0.38, wz, 0.38, 0.38, 0.29, 14);
    b.addCylinder(3, 'x', wx + (wx > 0 ? 0.03 : -0.03), 0.38, wz, 0.24, 0.24, 0.27, 10);
    b.addBox(6, wx + (wx > 0 ? 0.02 : -0.02), 0.38, wz - 0.12, 0.08, 0.18, 0.14);
  }

  // Front grille, xenon headlights & full LED tailbar
  b.addBox(2, 0, 0.5, 2.3, 0.94, 0.24, 0.08);
  b.addBox(5, 0.68, 0.66, 2.27, 0.36, 0.14, 0.12);
  b.addBox(5, -0.68, 0.66, 2.27, 0.36, 0.14, 0.12);
  b.addBox(6, 0, 0.78, -2.27, 1.72, 0.1, 0.1);
}

function buildBikeMesh(b: MeshBuilder): void {
  // Racing tires + alloy rims + steel brake discs
  b.addCylinder(2, 'x', 0, 0.35, 0.88, 0.35, 0.35, 0.16, 14);
  b.addCylinder(3, 'x', 0, 0.35, 0.88, 0.22, 0.22, 0.18, 10);
  b.addCylinder(3, 'x', 0.09, 0.35, 0.88, 0.28, 0.28, 0.03, 10);
  b.addCylinder(2, 'x', 0, 0.35, -0.86, 0.35, 0.35, 0.23, 14);
  b.addCylinder(3, 'x', 0, 0.35, -0.86, 0.22, 0.22, 0.25, 10);

  // Twin-spar frame, swingarm, inverted front forks & twin exhausts
  b.addBox(2, 0, 0.56, -0.05, 0.36, 0.38, 1.18);
  b.addBox(3, 0, 0.38, -0.52, 0.26, 0.08, 0.72); // Swingarm
  b.addCylinder(9, 'y', 0.12, 0.68, 0.68, 0.035, 0.035, 0.65, 8);
  b.addCylinder(9, 'y', -0.12, 0.68, 0.68, 0.035, 0.035, 0.65, 8);
  b.addCylinder(3, 'z', 0.22, 0.38, -0.68, 0.07, 0.095, 0.78, 8);
  b.addCylinder(3, 'z', -0.22, 0.38, -0.68, 0.07, 0.095, 0.78, 8);

  // Sculpted sport fairing, tank & rear tail cowl
  b.addTaperedBox(1, 0.27, 0.54, 1.02, 0.15, 0.17, 0.58, 0.94, 0.94, 0);
  b.addBox(0, 0, 0.9, -0.05, 0.4, 0.26, 0.58);
  b.addTaperedBox(1, 0.16, 0.72, 0.96, -1.08, 0.22, 0.7, 0.88, -0.35, 0);

  // Rider silhouette + aero helmet & tinted visor
  b.addTaperedBox(2, 0.22, 0.94, 1.42, -0.35, 0.24, 1.05, 1.46, 0.12, 0);
  b.addCylinder(0, 'y', 0, 1.56, 0.08, 0.17, 0.15, 0.28, 10);
  b.addBox(4, 0, 1.56, 0.22, 0.22, 0.12, 0.14); // Visor
  b.addBox(4, 0, 1.06, 0.68, 0.3, 0.24, 0.36); // Windscreen

  // Handlebars, LED projector headlight & tail LED
  b.addBox(3, 0, 1.02, 0.55, 0.74, 0.06, 0.08);
  b.addBox(5, 0, 0.78, 0.95, 0.24, 0.14, 0.1);
  b.addBox(6, 0, 0.86, -1.1, 0.22, 0.1, 0.08);
}

function buildBoatMesh(b: MeshBuilder): void {
  // Tapered hydro-cruiser V-hull (+Z bow forward, +Y up) + dark chine lower hull
  b.addTaperedBox(2, 1.42, -0.26, 0.12, -3.25, 1.42, -0.26, 0.16, 0.8, 0);
  b.addTaperedBox(0, 1.46, 0.12, 0.68, -3.2, 1.46, 0.14, 0.72, 0.8, 0);
  b.addTaperedBox(0, 1.46, 0.06, 0.72, 0.8, 0.18, 0.12, 0.84, 4.45, 0);
  // Livery hull sheer stripe
  b.addTaperedBox(1, 1.49, 0.32, 0.54, -3.2, 1.49, 0.34, 0.56, 0.8, 0);
  b.addTaperedBox(1, 1.49, 0.34, 0.56, 0.8, 0.21, 0.44, 0.64, 4.4, 0);

  // Teak deck & stainless bow rail
  b.addBox(9, 0, 0.74, -0.8, 2.45, 0.08, 4.4);
  b.addCylinder(3, 'z', 0.68, 1.0, 2.45, 0.035, 0.035, 2.4, 6);
  b.addCylinder(3, 'z', -0.68, 1.0, 2.45, 0.035, 0.035, 2.4, 6);
  b.addTaperedBox(0, 1.06, 0.75, 1.58, -1.2, 0.92, 0.75, 1.48, 1.15, 0);
  // Wrap-around glass windshield
  b.addTaperedBox(4, 0.98, 0.98, 1.5, 0.2, 0.86, 0.95, 1.44, 1.28, 0);

  // Radar arch + Satcom radome + twin outboard motors with props
  b.addBox(3, 0, 1.82, -0.95, 2.05, 0.14, 0.22);
  b.addCylinder(0, 'y', 0, 2.04, -0.95, 0.32, 0.28, 0.24, 10);
  for (const ox of [-0.58, 0.58]) {
    b.addBox(2, ox, 0.44, -3.48, 0.42, 0.88, 0.56);
    b.addBox(1, ox, 0.72, -3.48, 0.44, 0.18, 0.58);
    b.addCylinder(9, 'z', ox, -0.05, -3.65, 0.18, 0.08, 0.24, 8);
  }

  // Port/Starboard maritime navigation lights & stern spotlight
  b.addBox(6, 0.98, 1.54, 0.6, 0.14, 0.12, 0.2);
  b.addBox(7, -0.98, 1.54, 0.6, 0.14, 0.12, 0.2);
  b.addBox(5, 0, 1.94, -0.95, 0.24, 0.14, 0.2);
}

function buildInterceptorMissileMesh(b: MeshBuilder): void {
  // Sleek SAM/AIM tactical interceptor missile (+Z forward)
  b.addCylinder(0, 'z', 0, 0, 0, 0.22, 0.22, 3.6, 12);
  b.addCylinder(4, 'z', 0, 0, 2.25, 0.22, 0.03, 0.95, 12); // Optical seeker nose cone
  b.addCylinder(6, 'z', 0, 0, 1.25, 0.23, 0.23, 0.26, 12); // Red warhead collar
  b.addCylinder(8, 'z', 0, 0, -0.65, 0.23, 0.23, 0.22, 12); // Motor warning band
  // Forward cruciform canards
  b.addBox(2, 0, 0, 0.95, 1.05, 0.04, 0.42);
  b.addBox(2, 0, 0, 0.95, 0.04, 1.05, 0.42);
  // Aft cruciform delta tail fins
  b.addBox(6, 0, 0, -1.45, 1.38, 0.045, 0.62);
  b.addBox(6, 0, 0, -1.45, 0.045, 1.38, 0.62);
  // Rocket nozzle & bright exhaust plume cone
  b.addCylinder(2, 'z', 0, 0, -1.92, 0.18, 0.14, 0.28, 10);
  b.addCylinder(8, 'z', 0, 0, -2.55, 0.05, 0.22, 1.05, 10);
}

/**
 * Packs a valid glTF 2.0 binary (.glb) Uint8Array in memory for the requested vehicle type
 * with multi-material PBR shading, normals, glass canopy, and emissive navigation lights.
 */
export function createVehicleGlbBytes(
  type: VehicleType,
  accentHex = '#38bdf8',
  paintFinish: PaintFinishId = 'gloss',
): Uint8Array {
  const builder = new MeshBuilder();
  switch (type) {
    case 'aeroplane':
      buildAeroplaneMesh(builder);
      break;
    case 'fighter':
      buildFighterMesh(builder);
      break;
    case 'balloon':
      buildBalloonMesh(builder);
      break;
    case 'helicopter':
      buildHelicopterMesh(builder);
      break;
    case 'car':
      buildCarMesh(builder);
      break;
    case 'bike':
      buildBikeMesh(builder);
      break;
    case 'boat':
      buildBoatMesh(builder);
      break;
  }

  return packBuilderToGlbBytes(`vehicle_${type}`, builder, accentHex, paintFinish);
}

/**
 * Packs a valid glTF 2.0 binary (.glb) Uint8Array for a restricted-zone SAM interceptor missile.
 */
export function createMissileGlbBytes(): Uint8Array {
  const builder = new MeshBuilder();
  buildInterceptorMissileMesh(builder);
  return packBuilderToGlbBytes('sam_interceptor', builder, '#ef4444', 'matte');
}

function packBuilderToGlbBytes(
  modelName: string,
  builder: MeshBuilder,
  accentHex: string,
  paintFinish: PaintFinishId,
): Uint8Array {
  const finishSpec = getPaintFinishSpec(paintFinish);
  const materials: MaterialDef[] = [
    {
      name: 'HullWhite',
      baseColorFactor: finishSpec.bodyRgba,
      metallicFactor: finishSpec.bodyMetallic,
      roughnessFactor: finishSpec.bodyRoughness,
    },
    {
      name: 'AccentLivery',
      baseColorFactor: hexToRgba(accentHex, 1),
      metallicFactor: finishSpec.accentMetallic,
      roughnessFactor: finishSpec.accentRoughness,
    },
    { name: 'DarkTrim', baseColorFactor: [0.1, 0.12, 0.16, 1], metallicFactor: 0.08, roughnessFactor: 0.86 },
    { name: 'AlloyMetal', baseColorFactor: [0.72, 0.78, 0.86, 1], metallicFactor: 0.88, roughnessFactor: 0.22 },
    { name: 'CockpitGlass', baseColorFactor: [0.04, 0.12, 0.22, 1], metallicFactor: 0.35, roughnessFactor: 0.06 },
    { name: 'Headlight', baseColorFactor: [1.0, 0.96, 0.84, 1], metallicFactor: 0.0, roughnessFactor: 0.2, emissiveFactor: [0.95, 0.88, 0.65] },
    { name: 'PortRed', baseColorFactor: [0.96, 0.18, 0.2, 1], metallicFactor: 0.0, roughnessFactor: 0.3, emissiveFactor: [0.92, 0.14, 0.15] },
    { name: 'StarboardGreen', baseColorFactor: [0.15, 0.92, 0.45, 1], metallicFactor: 0.0, roughnessFactor: 0.3, emissiveFactor: [0.12, 0.85, 0.35] },
    { name: 'FlameGlow', baseColorFactor: [1.0, 0.56, 0.12, 1], metallicFactor: 0.0, roughnessFactor: 0.25, emissiveFactor: [1.0, 0.48, 0.08] },
    { name: 'WarmBronze', baseColorFactor: [0.76, 0.55, 0.3, 1], metallicFactor: 0.18, roughnessFactor: 0.74 },
  ];

  const batches = builder.getBatches();
  const bufferChunks: Uint8Array[] = [];
  let binOffset = 0;

  const bufferViews: Array<{ buffer: number; byteOffset: number; byteLength: number; target: number }> = [];
  const accessors: Array<Record<string, unknown>> = [];
  const primitives: Array<Record<string, unknown>> = [];

  const pushChunk = (bytes: Uint8Array, target: number): number => {
    const viewIndex = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset: binOffset,
      byteLength: bytes.byteLength,
      target,
    });
    bufferChunks.push(bytes);
    binOffset += bytes.byteLength;
    const pad = (4 - (binOffset % 4)) % 4;
    if (pad > 0) {
      bufferChunks.push(new Uint8Array(pad));
      binOffset += pad;
    }
    return viewIndex;
  };

  for (const batch of batches) {
    const posArr = new Float32Array(batch.positions);
    const normArr = new Float32Array(batch.normals);
    const idxArr = new Uint16Array(batch.indices);

    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < posArr.length; i += 3) {
      const x = posArr[i];
      const y = posArr[i + 1];
      const z = posArr[i + 2];
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
    }

    const posView = pushChunk(new Uint8Array(posArr.buffer), 34962); // ARRAY_BUFFER
    const normView = pushChunk(new Uint8Array(normArr.buffer), 34962);
    const idxView = pushChunk(new Uint8Array(idxArr.buffer), 34963); // ELEMENT_ARRAY_BUFFER

    const posAccessor = accessors.length;
    accessors.push({
      bufferView: posView,
      componentType: 5126, // FLOAT
      count: posArr.length / 3,
      type: 'VEC3',
      min: [minX, minY, minZ],
      max: [maxX, maxY, maxZ],
    });

    const normAccessor = accessors.length;
    accessors.push({
      bufferView: normView,
      componentType: 5126,
      count: normArr.length / 3,
      type: 'VEC3',
    });

    const idxAccessor = accessors.length;
    accessors.push({
      bufferView: idxView,
      componentType: 5123, // UNSIGNED_SHORT
      count: idxArr.length,
      type: 'SCALAR',
    });

    primitives.push({
      attributes: {
        POSITION: posAccessor,
        NORMAL: normAccessor,
      },
      indices: idxAccessor,
      material: batch.materialIndex,
    });
  }

  const gltfJson = {
    asset: { version: '2.0', generator: 'TerraScope3D-ProceduralVehicles' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: modelName }],
    meshes: [{ name: `mesh_${modelName}`, primitives }],
    materials: materials.map((m) => ({
      name: m.name,
      doubleSided: true,
      pbrMetallicRoughness: {
        baseColorFactor: m.baseColorFactor,
        metallicFactor: m.metallicFactor,
        roughnessFactor: m.roughnessFactor,
      },
      ...(m.emissiveFactor ? { emissiveFactor: m.emissiveFactor } : {}),
    })),
    buffers: [{ byteLength: binOffset }],
    bufferViews,
    accessors,
  };

  const jsonEncoder = new TextEncoder();
  const rawJson = jsonEncoder.encode(JSON.stringify(gltfJson));
  const jsonPad = (4 - (rawJson.byteLength % 4)) % 4;
  const jsonChunkLen = rawJson.byteLength + jsonPad;
  const binChunkLen = binOffset;
  const totalLen = 12 + 8 + jsonChunkLen + 8 + binChunkLen;

  const glb = new Uint8Array(totalLen);
  const view = new DataView(glb.buffer);

  // Header
  view.setUint32(0, 0x46546c67, true); // 'glTF'
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLen, true);

  // JSON Chunk
  let offset = 12;
  view.setUint32(offset, jsonChunkLen, true);
  view.setUint32(offset + 4, 0x4e4f534a, true); // 'JSON'
  offset += 8;
  glb.set(rawJson, offset);
  for (let i = 0; i < jsonPad; i++) {
    glb[offset + rawJson.byteLength + i] = 0x20;
  }
  offset += jsonChunkLen;

  // BIN Chunk
  view.setUint32(offset, binChunkLen, true);
  view.setUint32(offset + 4, 0x004e4942, true); // 'BIN\0'
  offset += 8;
  for (const chunk of bufferChunks) {
    glb.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return glb;
}

const modelUriCache = new Map<string, string>();
let missileModelUriCache: string | null = null;

/**
 * Returns a cached Blob object URI for a 3D PBR vehicle GLB model matching the given type & accent color.
 */
export function getVehicleModelUri(
  type: VehicleType,
  accentHex: string,
  paintFinish: PaintFinishId = 'gloss',
): string {
  const key = `${type}:${accentHex.toLowerCase()}:${paintFinish}`;
  const cached = modelUriCache.get(key);
  if (cached) return cached;

  const glbBytes = createVehicleGlbBytes(type, accentHex, paintFinish);
  const copy = new Uint8Array(glbBytes.byteLength);
  copy.set(glbBytes);
  const blob = new Blob([copy.buffer], { type: 'model/gltf-binary' });
  const uri = URL.createObjectURL(blob);
  modelUriCache.set(key, uri);
  return uri;
}

/**
 * Returns a cached Blob object URI for the 3D SAM Interceptor Missile GLB model.
 */
export function getMissileModelUri(): string {
  if (missileModelUriCache) return missileModelUriCache;
  const glbBytes = createMissileGlbBytes();
  const copy = new Uint8Array(glbBytes.byteLength);
  copy.set(glbBytes);
  const blob = new Blob([copy.buffer], { type: 'model/gltf-binary' });
  missileModelUriCache = URL.createObjectURL(blob);
  return missileModelUriCache;
}

/**
 * Formats a tracked vehicle's floating 3D label showing its ID/callsign and live altitude.
 */
export function formatVehicleFloatingLabel(
  vehicle: Pick<TrackedVehicle, 'callsign' | 'altitudeM' | 'type'>,
  unitSystem: UnitSystem,
): string {
  const altStr =
    unitSystem === 'imperial'
      ? `${Math.round(vehicle.altitudeM * 3.28084).toLocaleString('en-US')} ft`
      : `${Math.round(vehicle.altitudeM).toLocaleString('en-US')} m`;
  return `${vehicle.callsign} · ${altStr}`;
}
