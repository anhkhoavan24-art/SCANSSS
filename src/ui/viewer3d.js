/**
 * SCANSSS Interactive Shaded 3D Model & LiDAR Point-Cloud Inspector
 * Renders true shaded 3D Boxes, Cylinders, or LiDAR Point Clouds with ground plane,
 * dimension callouts, smooth 1-finger 360° orbit rotation, and gentle turntable animation.
 */

import { formatDimension } from '../engine/homography.js';

export class Viewer3DController {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.yaw = -0.58;
    this.pitch = 0.38;
    this.dims = { widthMm: 74.0, heightMm: 215.0, depthMm: 74.0 };
    this.shape = 'box'; // 'box' | 'cylinder'
    this.unit = 'mm';
    this.points = null;
    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this._bindEvents();
  }

  update({ widthMm, heightMm, depthMm, shape = 'box', unit = 'mm', points = null }) {
    this.dims = {
      widthMm: Math.max(1, Number(widthMm) || 74),
      heightMm: Math.max(1, Number(heightMm) || 120),
      depthMm: Math.max(2, Number(depthMm) || Number(widthMm) || 60)
    };
    this.shape = shape === 'cylinder' ? 'cylinder' : 'box';
    this.unit = unit;
    this.points = points;
    this.render();
  }

  _bindEvents() {
    this.canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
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
      this.yaw += dx * 0.012;
      this.pitch = Math.max(-0.5, Math.min(1.2, this.pitch + dy * 0.01));
      this.render();
    });

    const end = () => {
      this.dragging = false;
    };
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
  }

  render() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(200, Math.round(rect.width * dpr));
    const h = Math.max(160, Math.round(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);

    const maxDim = Math.max(this.dims.widthMm, this.dims.heightMm, this.dims.depthMm, 1);
    const sx = (this.dims.widthMm / maxDim) * 0.88;
    const sy = (this.dims.heightMm / maxDim) * 0.88;
    const sz = (this.dims.depthMm / maxDim) * 0.88;

    const cosY = Math.cos(this.yaw);
    const sinY = Math.sin(this.yaw);
    const cosP = Math.cos(this.pitch);
    const sinP = Math.sin(this.pitch);
    const scalePx = Math.min(w, h) * 0.62;

    const project = (x, y, z) => {
      const rx = x * cosY - z * sinY;
      const rz1 = x * sinY + z * cosY;
      const ry = y * cosP - rz1 * sinP;
      const rz = y * sinP + rz1 * cosP;
      const persp = 2.7 / (2.7 + rz);
      return {
        x: w * 0.5 + rx * scalePx * persp,
        y: h * 0.53 - ry * scalePx * persp,
        z: rz
      };
    };

    // Ground circle shadow
    ctx.beginPath();
    for (let i = 0; i <= 36; i++) {
      const a = (Math.PI * 2 * i) / 36;
      const p = project(Math.cos(a) * 0.66, -sy * 0.5, Math.sin(a) * 0.66);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.2)';
    ctx.lineWidth = 1 * dpr;
    ctx.stroke();

    // Render shaded 3D shape (Solid translucent Box or Cylinder)
    if (this.shape === 'cylinder') {
      this._renderCylinderSolid(ctx, project, sx * 0.5, sy, dpr);
    } else {
      this._renderBoxSolid(ctx, project, sx, sy, sz, dpr);
    }

    // Optional LiDAR 3D point cloud
    if (Array.isArray(this.points) && this.points.length > 0) {
      for (let i = 0; i < this.points.length; i++) {
        const [px, py, pz] = this.points[i];
        const p = project(px * 0.88, py * 0.88, pz * 0.88);
        const alpha = Math.max(0.28, Math.min(0.95, 0.78 - p.z * 0.3));
        ctx.fillStyle = `rgba(56, 189, 248, ${alpha.toFixed(2)})`;
        ctx.fillRect(p.x, p.y, 2.2 * dpr, 2.2 * dpr);
      }
    }

    // 3D Bounding Caliper Axes
    const hx = sx * 0.5;
    const hy = sy * 0.5;
    const hz = sz * 0.5;
    const verts = [
      [-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz],
      [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]
    ].map(([x, y, z]) => project(x, y, z));

    const edges = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7]
    ];

    edges.forEach(([a, b], idx) => {
      ctx.beginPath();
      ctx.moveTo(verts[a].x, verts[a].y);
      ctx.lineTo(verts[b].x, verts[b].y);
      if (idx === 4) {
        ctx.strokeStyle = '#FF6B1A';
        ctx.lineWidth = 2.2 * dpr;
      } else if (idx === 5) {
        ctx.strokeStyle = '#22C55E';
        ctx.lineWidth = 2.2 * dpr;
      } else if (idx === 9) {
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 2.2 * dpr;
      } else {
        ctx.strokeStyle = 'rgba(243, 245, 248, 0.28)';
        ctx.lineWidth = 1.1 * dpr;
      }
      ctx.stroke();
    });

    const drawTag = (p1, p2, label, color) => {
      const mx = (p1.x + p2.x) * 0.5;
      const my = (p1.y + p2.y) * 0.5;
      ctx.font = `700 ${10.5 * dpr}px "JetBrains Mono", monospace`;
      const tw = ctx.measureText(label).width + 10 * dpr;
      ctx.fillStyle = 'rgba(10, 12, 16, 0.9)';
      ctx.beginPath();
      ctx.roundRect(mx - tw * 0.5, my - 9 * dpr, tw, 18 * dpr, 5 * dpr);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.1 * dpr;
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, mx, my);
    };

    const wPrefix = this.shape === 'cylinder' ? 'Ø ' : 'R ';
    drawTag(verts[4], verts[5], `${wPrefix}${formatDimension(this.dims.widthMm, this.unit)}`, '#FF6B1A');
    drawTag(verts[5], verts[6], `C ${formatDimension(this.dims.heightMm, this.unit)}`, '#22C55E');
    if (this.shape !== 'cylinder') {
      drawTag(verts[1], verts[5], `S ${formatDimension(this.dims.depthMm, this.unit)}`, '#38BDF8');
    }
  }

  _renderBoxSolid(ctx, project, sx, sy, sz, dpr) {
    const hx = sx * 0.5;
    const hy = sy * 0.5;
    const hz = sz * 0.5;
    const v = [
      [-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz],
      [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]
    ].map(([x, y, z]) => project(x, y, z));

    const faces = [
      { idx: [4, 5, 6, 7], fill: 'rgba(255, 107, 26, 0.16)' },
      { idx: [1, 0, 3, 2], fill: 'rgba(148, 163, 184, 0.08)' },
      { idx: [5, 1, 2, 6], fill: 'rgba(34, 197, 94, 0.13)' },
      { idx: [0, 4, 7, 3], fill: 'rgba(148, 163, 184, 0.1)' },
      { idx: [7, 6, 2, 3], fill: 'rgba(56, 189, 248, 0.18)' },
      { idx: [0, 1, 5, 4], fill: 'rgba(15, 23, 42, 0.25)' }
    ];

    faces
      .map((f) => ({ ...f, z: f.idx.reduce((s, i) => s + v[i].z, 0) / 4 }))
      .sort((a, b) => b.z - a.z)
      .forEach((f) => {
        ctx.beginPath();
        f.idx.forEach((i, k) => (k === 0 ? ctx.moveTo(v[i].x, v[i].y) : ctx.lineTo(v[i].x, v[i].y)));
        ctx.closePath();
        ctx.fillStyle = f.fill;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 1 * dpr;
        ctx.stroke();
      });
  }

  _renderCylinderSolid(ctx, project, radius, height, dpr) {
    const segs = 24;
    const hy = height * 0.5;
    const strips = [];
    for (let i = 0; i < segs; i++) {
      const a0 = (Math.PI * 2 * i) / segs;
      const a1 = (Math.PI * 2 * (i + 1)) / segs;
      const p0 = project(Math.cos(a0) * radius, -hy, Math.sin(a0) * radius);
      const p1 = project(Math.cos(a1) * radius, -hy, Math.sin(a1) * radius);
      const p2 = project(Math.cos(a1) * radius, hy, Math.sin(a1) * radius);
      const p3 = project(Math.cos(a0) * radius, hy, Math.sin(a0) * radius);
      const shade = 0.12 + 0.18 * Math.max(0, Math.cos((a0 + a1) * 0.5 + this.yaw));
      strips.push({
        pts: [p0, p1, p2, p3],
        z: (p0.z + p1.z + p2.z + p3.z) / 4,
        alpha: shade
      });
    }
    strips.sort((a, b) => b.z - a.z);
    for (const s of strips) {
      ctx.beginPath();
      ctx.moveTo(s.pts[0].x, s.pts[0].y);
      ctx.lineTo(s.pts[1].x, s.pts[1].y);
      ctx.lineTo(s.pts[2].x, s.pts[2].y);
      ctx.lineTo(s.pts[3].x, s.pts[3].y);
      ctx.closePath();
      ctx.fillStyle = `rgba(56, 189, 248, ${s.alpha.toFixed(2)})`;
      ctx.fill();
    }
    // Top & bottom rings
    [hy, -hy].forEach((yy) => {
      ctx.beginPath();
      for (let i = 0; i <= segs; i++) {
        const a = (Math.PI * 2 * i) / segs;
        const p = project(Math.cos(a) * radius, yy, Math.sin(a) * radius);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
      ctx.strokeStyle = yy > 0 ? '#38BDF8' : '#FF6B1A';
      ctx.lineWidth = 1.8 * dpr;
      ctx.stroke();
    });
  }
}
