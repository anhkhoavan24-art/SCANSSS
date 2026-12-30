/**
 * SCANSSS Interactive 3D Object Measurement Simulator
 * Renders real shaded 3D physical objects (boxes & cylinders) with cast shadows,
 * interactive 1-finger 360° orbit rotation, animated LiDAR/AI laser sweep,
 * 3D point-cloud reconstruction, and live 3D bounding caliper readouts.
 */

import { formatDimension } from './homography.js';

export const OBJECTS_3D = [
  {
    id: 'thermos-3d',
    name: 'Bình giữ nhiệt 500ml',
    category: 'Hình trụ 3D',
    shape: 'cylinder',
    widthMm: 74.0,
    heightMm: 215.0,
    depthMm: 74.0,
    bodyColor: [44, 78, 108],
    capColor: [24, 30, 38],
    accentColor: [186, 204, 222]
  },
  {
    id: 'tech-box-3d',
    name: 'Hộp linh kiện cảm biến',
    category: 'Khối hộp 3D',
    shape: 'box',
    widthMm: 142.0,
    heightMm: 96.0,
    depthMm: 58.0,
    bodyColor: [186, 152, 112],
    capColor: [130, 102, 70],
    accentColor: [242, 232, 214]
  },
  {
    id: 'coffee-mug-3d',
    name: 'Ly gốm văn phòng',
    category: 'Hình trụ 3D',
    shape: 'cylinder',
    widthMm: 82.0,
    heightMm: 98.0,
    depthMm: 82.0,
    bodyColor: [216, 219, 226],
    capColor: [52, 42, 36],
    accentColor: [255, 107, 26]
  },
  {
    id: 'speaker-3d',
    name: 'Loa Bluetooth di động',
    category: 'Khối hộp 3D',
    shape: 'box',
    widthMm: 180.0,
    heightMm: 74.0,
    depthMm: 68.0,
    bodyColor: [36, 42, 52],
    capColor: [62, 70, 84],
    accentColor: [56, 189, 248]
  },
  {
    id: 'parcel-3d',
    name: 'Thùng hàng vận chuyển',
    category: 'Kiện hàng 3D',
    shape: 'box',
    widthMm: 320.0,
    heightMm: 220.0,
    depthMm: 180.0,
    bodyColor: [174, 134, 92],
    capColor: [144, 106, 68],
    accentColor: [228, 214, 192]
  }
];

export class Scene3DSimulator {
  constructor({ canvas, onScanComplete, onDimsChange }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onScanComplete = onScanComplete;
    this.onDimsChange = onDimsChange;

    this.objectIndex = 0;
    this.unit = 'mm';
    this.yaw = -0.62;
    this.pitch = 0.36;
    this.scaleMultiplier = 1.0;

    // Animated LiDAR laser sweep state
    this.scanning = false;
    this.scanProgress = 1; // 0..1
    this.lidarCloud = [];
    this.rafId = null;

    // Pointer orbit dragging
    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;

    this._generatePointCloud();
    this._bindEvents();
  }

  getCurrentObject() {
    const base = OBJECTS_3D[this.objectIndex % OBJECTS_3D.length];
    const m = this.scaleMultiplier;
    return {
      ...base,
      widthMm: Number((base.widthMm * m).toFixed(1)),
      heightMm: Number((base.heightMm * m).toFixed(1)),
      depthMm: Number((base.depthMm * m).toFixed(1))
    };
  }

  setObject(index) {
    this.objectIndex = ((index % OBJECTS_3D.length) + OBJECTS_3D.length) % OBJECTS_3D.length;
    this.scaleMultiplier = 1.0;
    this._generatePointCloud();
    this.triggerScanSweep();
  }

  setScaleMultiplier(factor) {
    this.scaleMultiplier = Math.max(0.5, Math.min(2.0, Number(factor) || 1.0));
    this.onDimsChange?.(this.getCurrentObject());
    this.render();
  }

  setUnit(unit) {
    this.unit = unit;
    this.render();
  }

  triggerScanSweep() {
    this.scanning = true;
    this.scanProgress = 0;
    this.onDimsChange?.(this.getCurrentObject());
    this._startLoop();
  }

  stop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.scanning = false;
  }

  _startLoop() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    const step = () => {
      if (this.scanning) {
        this.scanProgress = Math.min(1, this.scanProgress + 0.024);
        this.yaw += 0.012;
        this.render();
        if (this.scanProgress >= 1) {
          this.scanning = false;
          this.onScanComplete?.(this.getCurrentObject(), this.lidarCloud);
        } else {
          this.rafId = requestAnimationFrame(step);
        }
      } else {
        this.render();
      }
    };
    this.rafId = requestAnimationFrame(step);
  }

  _generatePointCloud() {
    const obj = this.getCurrentObject();
    const maxD = Math.max(obj.widthMm, obj.heightMm, obj.depthMm, 1);
    const sx = obj.widthMm / maxD;
    const sy = obj.heightMm / maxD;
    const sz = obj.depthMm / maxD;
    const pts = [];

    if (obj.shape === 'cylinder') {
      const r = sx * 0.5;
      const rings = 12;
      const segs = 24;
      for (let i = 0; i <= rings; i++) {
        const y = -sy * 0.5 + (sy * i) / rings;
        for (let j = 0; j < segs; j++) {
          const a = (Math.PI * 2 * j) / segs;
          pts.push([Math.cos(a) * r, y, Math.sin(a) * r]);
        }
      }
      // Top cap points
      for (let ring = 1; ring <= 3; ring++) {
        const rr = (r * ring) / 3.2;
        for (let j = 0; j < 14; j++) {
          const a = (Math.PI * 2 * j) / 14;
          pts.push([Math.cos(a) * rr, sy * 0.5, Math.sin(a) * rr]);
        }
      }
    } else {
      const hx = sx * 0.5;
      const hy = sy * 0.5;
      const hz = sz * 0.5;
      const steps = 8;
      for (let u = 0; u <= steps; u++) {
        const tu = -1 + (2 * u) / steps;
        for (let v = 0; v <= steps; v++) {
          const tv = -1 + (2 * v) / steps;
          pts.push([tu * hx, tv * hy, hz]);
          pts.push([tu * hx, tv * hy, -hz]);
          pts.push([hx, tv * hy, tu * hz]);
          pts.push([-hx, tv * hy, tu * hz]);
          pts.push([tu * hx, hy, tv * hz]);
        }
      }
    }
    this.lidarCloud = pts;
  }

  _bindEvents() {
    this.canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.scanning = false;
      this.scanProgress = 1;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.canvas.setPointerCapture?.(e.pointerId);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.yaw += dx * 0.011;
      this.pitch = Math.max(-0.35, Math.min(1.15, this.pitch + dy * 0.009));
      this.render();
    });

    const stopDrag = () => {
      this.dragging = false;
    };
    this.canvas.addEventListener('pointerup', stopDrag);
    this.canvas.addEventListener('pointercancel', stopDrag);
  }

  render() {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    const ctx = this.ctx;
    const obj = this.getCurrentObject();
    const maxD = Math.max(obj.widthMm, obj.heightMm, obj.depthMm, 1);
    const sx = (obj.widthMm / maxD) * 0.92;
    const sy = (obj.heightMm / maxD) * 0.92;
    const sz = (obj.depthMm / maxD) * 0.92;

    // Clean studio gradient background
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.42, 20 * dpr, w * 0.5, h * 0.52, Math.max(w, h) * 0.72);
    bg.addColorStop(0, '#1B222E');
    bg.addColorStop(1, '#080A0F');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const cosY = Math.cos(this.yaw);
    const sinY = Math.sin(this.yaw);
    const cosP = Math.cos(this.pitch);
    const sinP = Math.sin(this.pitch);
    const scalePx = Math.min(w, h) * 0.58;

    const project = (x, y, z) => {
      const rx = x * cosY - z * sinY;
      const rz1 = x * sinY + z * cosY;
      const ry = y * cosP - rz1 * sinP;
      const rz = y * sinP + rz1 * cosP;
      const persp = 2.8 / (2.8 + rz);
      return {
        x: w * 0.5 + rx * scalePx * persp,
        y: h * 0.51 - ry * scalePx * persp,
        z: rz
      };
    };

    const floorY = -sy * 0.5;

    // Draw subtle circular studio turntable & calibration floor shadow
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i <= 48; i++) {
      const a = (Math.PI * 2 * i) / 48;
      const p = project(Math.cos(a) * 0.78, floorY, Math.sin(a) * 0.78);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.18)';
    ctx.lineWidth = 1.2 * dpr;
    ctx.stroke();

    // Inner ground ring
    ctx.beginPath();
    for (let i = 0; i <= 36; i++) {
      const a = (Math.PI * 2 * i) / 36;
      const p = project(Math.cos(a) * 0.52, floorY, Math.sin(a) * 0.52);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.stroke();
    ctx.restore();

    // Render Shaded Solid 3D Object
    if (obj.shape === 'cylinder') {
      this._drawShadedCylinder(ctx, project, sx * 0.5, sy, obj, dpr);
    } else {
      this._drawShadedBox(ctx, project, sx, sy, sz, obj, dpr);
    }

    // Render LiDAR Scan Plane & Point Cloud Overlay
    const scanY = -sy * 0.52 + this.scanProgress * (sy * 1.04);
    if (this.lidarCloud.length > 0) {
      for (let i = 0; i < this.lidarCloud.length; i++) {
        const [px, py, pz] = this.lidarCloud[i];
        const scaledY = py * 0.92;
        if (this.scanning && scaledY > scanY) continue;
        const p = project(px * 0.92, scaledY, pz * 0.92);
        const nearBeam = this.scanning && Math.abs(scaledY - scanY) < 0.06;
        ctx.fillStyle = nearBeam
          ? '#FF6B1A'
          : `rgba(56, 189, 248, ${this.scanning ? 0.85 : 0.42})`;
        const szDot = (nearBeam ? 3.2 : 1.9) * dpr;
        ctx.fillRect(p.x - szDot * 0.5, p.y - szDot * 0.5, szDot, szDot);
      }
    }

    // Active Laser Sweep Ring during scan animation
    if (this.scanning) {
      ctx.save();
      ctx.beginPath();
      const sweepR = Math.max(sx, sz) * 0.65;
      for (let i = 0; i <= 36; i++) {
        const a = (Math.PI * 2 * i) / 36;
        const p = project(Math.cos(a) * sweepR, scanY, Math.sin(a) * sweepR);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
      ctx.strokeStyle = '#FF6B1A';
      ctx.lineWidth = 2.5 * dpr;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 107, 26, 0.12)';
      ctx.fill();
      ctx.restore();
    }

    // Render Crisp 3D Bounding Caliper Wireframe & Floating Metric Callouts
    this._draw3DCaliperBox(ctx, project, sx, sy, sz, obj, dpr);
  }

  _drawShadedBox(ctx, project, sx, sy, sz, obj, dpr) {
    const hx = sx * 0.5;
    const hy = sy * 0.5;
    const hz = sz * 0.5;
    const v = [
      [-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz],
      [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]
    ].map(([x, y, z]) => project(x, y, z));

    const [r, g, b] = obj.bodyColor;
    const faces = [
      { idx: [4, 5, 6, 7], shade: 1.0 },   // Front
      { idx: [1, 0, 3, 2], shade: 0.72 },  // Back
      { idx: [5, 1, 2, 6], shade: 0.84 },  // Right
      { idx: [0, 4, 7, 3], shade: 0.68 },  // Left
      { idx: [7, 6, 2, 3], shade: 1.15 },  // Top
      { idx: [0, 1, 5, 4], shade: 0.52 }   // Bottom
    ];

    faces
      .map((f) => ({
        ...f,
        depth: f.idx.reduce((sum, i) => sum + v[i].z, 0) / 4
      }))
      .sort((a, bFace) => bFace.depth - a.depth)
      .forEach((f) => {
        ctx.beginPath();
        f.idx.forEach((vi, k) => {
          if (k === 0) ctx.moveTo(v[vi].x, v[vi].y);
          else ctx.lineTo(v[vi].x, v[vi].y);
        });
        ctx.closePath();
        const cr = Math.min(255, Math.round(r * f.shade));
        const cg = Math.min(255, Math.round(g * f.shade));
        const cb = Math.min(255, Math.round(b * f.shade));
        ctx.fillStyle = `rgb(${cr}, ${cg}, ${cb})`;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 1 * dpr;
        ctx.stroke();
      });
  }

  _drawShadedCylinder(ctx, project, radius, height, obj, dpr) {
    const segs = 28;
    const hy = height * 0.5;
    const capH = height * 0.16;
    const [r, g, b] = obj.bodyColor;
    const [cr, cg, cb] = obj.capColor;

    const quads = [];
    for (let i = 0; i < segs; i++) {
      const a0 = (Math.PI * 2 * i) / segs;
      const a1 = (Math.PI * 2 * (i + 1)) / segs;
      const x0 = Math.cos(a0) * radius;
      const z0 = Math.sin(a0) * radius;
      const x1 = Math.cos(a1) * radius;
      const z1 = Math.sin(a1) * radius;

      const midA = (a0 + a1) * 0.5 + this.yaw;
      const shade = 0.62 + 0.5 * Math.max(0, Math.cos(midA + 0.6));

      // Main body strip
      const p0 = project(x0, -hy, z0);
      const p1 = project(x1, -hy, z1);
      const p2 = project(x1, hy - capH, z1);
      const p3 = project(x0, hy - capH, z0);
      quads.push({
        pts: [p0, p1, p2, p3],
        z: (p0.z + p1.z + p2.z + p3.z) / 4,
        color: `rgb(${Math.min(255, Math.round(r * shade))},${Math.min(255, Math.round(g * shade))},${Math.min(255, Math.round(b * shade))})`
      });

      // Top lid/cap strip
      const c0 = p3;
      const c1 = p2;
      const c2 = project(x1 * 0.96, hy, z1 * 0.96);
      const c3 = project(x0 * 0.96, hy, z0 * 0.96);
      quads.push({
        pts: [c0, c1, c2, c3],
        z: (c0.z + c1.z + c2.z + c3.z) / 4,
        color: `rgb(${Math.min(255, Math.round(cr * (shade + 0.1)))},${Math.min(255, Math.round(cg * (shade + 0.1)))},${Math.min(255, Math.round(cb * (shade + 0.1)))})`
      });
    }

    quads.sort((a, bQ) => bQ.z - a.z);
    for (const q of quads) {
      ctx.beginPath();
      ctx.moveTo(q.pts[0].x, q.pts[0].y);
      ctx.lineTo(q.pts[1].x, q.pts[1].y);
      ctx.lineTo(q.pts[2].x, q.pts[2].y);
      ctx.lineTo(q.pts[3].x, q.pts[3].y);
      ctx.closePath();
      ctx.fillStyle = q.color;
      ctx.fill();
    }

    // Top circular cap face
    ctx.beginPath();
    for (let i = 0; i <= segs; i++) {
      const a = (Math.PI * 2 * i) / segs;
      const p = project(Math.cos(a) * radius * 0.96, hy, Math.sin(a) * radius * 0.96);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fillStyle = `rgb(${Math.min(255, cr + 26)},${Math.min(255, cg + 26)},${Math.min(255, cb + 26)})`;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1 * dpr;
    ctx.stroke();
  }

  _draw3DCaliperBox(ctx, project, sx, sy, sz, obj, dpr) {
    const pad = 1.04;
    const hx = (sx * 0.5) * pad;
    const hy = (sy * 0.5) * pad;
    const hz = (sz * 0.5) * pad;

    const v = [
      [-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz],
      [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]
    ].map(([x, y, z]) => project(x, y, z));

    const edges = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7]
    ];

    ctx.save();
    edges.forEach(([a, b], idx) => {
      ctx.beginPath();
      ctx.moveTo(v[a].x, v[a].y);
      ctx.lineTo(v[b].x, v[b].y);
      if (idx === 4) {
        ctx.strokeStyle = '#FF6B1A';
        ctx.lineWidth = 2.4 * dpr;
        ctx.setLineDash([]);
      } else if (idx === 5) {
        ctx.strokeStyle = '#22C55E';
        ctx.lineWidth = 2.4 * dpr;
        ctx.setLineDash([]);
      } else if (idx === 9) {
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 2.4 * dpr;
        ctx.setLineDash([]);
      } else {
        ctx.strokeStyle = 'rgba(243, 245, 248, 0.28)';
        ctx.lineWidth = 1.1 * dpr;
        ctx.setLineDash([5 * dpr, 4 * dpr]);
      }
      ctx.stroke();
    });
    ctx.setLineDash([]);

    const drawTag = (p1, p2, label, color) => {
      const mx = (p1.x + p2.x) * 0.5;
      const my = (p1.y + p2.y) * 0.5;
      ctx.font = `700 ${11 * dpr}px "JetBrains Mono", monospace`;
      const tw = ctx.measureText(label).width + 12 * dpr;
      const th = 21 * dpr;
      const cx = Math.max(tw * 0.5 + 8 * dpr, Math.min(ctx.canvas.width - tw * 0.5 - 8 * dpr, mx));
      const cy = Math.max(th * 0.5 + 48 * dpr, Math.min(ctx.canvas.height - th * 0.5 - 78 * dpr, my));
      ctx.fillStyle = 'rgba(9, 11, 15, 0.9)';
      ctx.beginPath();
      ctx.roundRect(cx - tw * 0.5, cy - th * 0.5, tw, th, 6 * dpr);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.3 * dpr;
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, cx, cy);
    };

    const wPrefix = obj.shape === 'cylinder' ? 'Ø ' : 'R ';
    drawTag(v[4], v[5], `${wPrefix}${formatDimension(obj.widthMm, this.unit)}`, '#FF6B1A');
    drawTag(v[5], v[6], `C ${formatDimension(obj.heightMm, this.unit)}`, '#22C55E');
    if (obj.shape !== 'cylinder') {
      drawTag(v[1], v[5], `S ${formatDimension(obj.depthMm, this.unit)}`, '#38BDF8');
    }

    ctx.restore();
  }
}
