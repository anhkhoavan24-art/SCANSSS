/**
 * SCANSSS Interactive 3D Bounding Box & LiDAR Point-Cloud Inspector
 * Smooth touch-rotatable 3D projection rendered on lightweight Canvas 2D
 * with zero heavy GPU dependency so it runs at 60fps on every iPhone & Android phone.
 */

import { formatDimension } from '../engine/homography.js';

export class Viewer3DController {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.yaw = -0.58;
    this.pitch = 0.42;
    this.dims = { widthMm: 71.5, heightMm: 149.6, depthMm: 12.0 };
    this.unit = 'mm';
    this.points = null; // Optional LiDAR 3D point cloud array [[x,y,z],...]
    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this._bindEvents();
  }

  update({ widthMm, heightMm, depthMm, unit = 'mm', points = null }) {
    this.dims = {
      widthMm: Math.max(1, Number(widthMm) || 50),
      heightMm: Math.max(1, Number(heightMm) || 50),
      depthMm: Math.max(2, Number(depthMm) || Math.min(Number(widthMm) || 50, Number(heightMm) || 50) * 0.18)
    };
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
      this.pitch = Math.max(-1.25, Math.min(1.25, this.pitch + dy * 0.01));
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
    const h = Math.max(140, Math.round(rect.height * dpr));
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
      const persp = 2.6 / (2.6 + rz);
      return {
        x: w * 0.5 + rx * scalePx * persp,
        y: h * 0.52 - ry * scalePx * persp,
        z: rz
      };
    };

    // Optional LiDAR point-cloud dots
    if (Array.isArray(this.points) && this.points.length > 0) {
      for (let i = 0; i < this.points.length; i++) {
        const [px, py, pz] = this.points[i];
        const p = project(px * 0.9, py * 0.9, pz * 0.9);
        const alpha = Math.max(0.25, Math.min(0.95, 0.72 - p.z * 0.35));
        ctx.fillStyle = `rgba(56, 189, 248, ${alpha.toFixed(2)})`;
        ctx.fillRect(p.x, p.y, 2.2 * dpr, 2.2 * dpr);
      }
    }

    // 8 bounding box corners
    const hx = sx / 2;
    const hy = sy / 2;
    const hz = sz / 2;
    const verts = [
      [-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz],
      [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]
    ].map(([x, y, z]) => project(x, y, z));

    const edges = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7]
    ];

    // Subtle shaded front face fill
    ctx.beginPath();
    ctx.moveTo(verts[4].x, verts[4].y);
    ctx.lineTo(verts[5].x, verts[5].y);
    ctx.lineTo(verts[6].x, verts[6].y);
    ctx.lineTo(verts[7].x, verts[7].y);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 107, 26, 0.08)';
    ctx.fill();

    // Draw wireframe edges
    ctx.lineWidth = 1.6 * dpr;
    edges.forEach(([a, b], idx) => {
      ctx.beginPath();
      ctx.moveTo(verts[a].x, verts[a].y);
      ctx.lineTo(verts[b].x, verts[b].y);
      if (idx === 4) ctx.strokeStyle = '#FF6B1A'; // Width axis
      else if (idx === 5) ctx.strokeStyle = '#22C55E'; // Height axis
      else if (idx === 9) ctx.strokeStyle = '#38BDF8'; // Depth axis
      else ctx.strokeStyle = 'rgba(243, 245, 248, 0.35)';
      ctx.stroke();
    });

    // Axis dimension labels
    const drawTag = (p1, p2, label, color) => {
      const mx = (p1.x + p2.x) / 2;
      const my = (p1.y + p2.y) / 2;
      ctx.font = `700 ${10.5 * dpr}px "JetBrains Mono", monospace`;
      const tw = ctx.measureText(label).width + 10 * dpr;
      ctx.fillStyle = 'rgba(10, 12, 16, 0.88)';
      ctx.beginPath();
      ctx.roundRect(mx - tw / 2, my - 9 * dpr, tw, 18 * dpr, 5 * dpr);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, mx, my);
    };

    drawTag(verts[4], verts[5], `W ${formatDimension(this.dims.widthMm, this.unit)}`, '#FF6B1A');
    drawTag(verts[5], verts[6], `H ${formatDimension(this.dims.heightMm, this.unit)}`, '#22C55E');
    drawTag(verts[1], verts[5], `D ${formatDimension(this.dims.depthMm, this.unit)}`, '#38BDF8');
  }
}
