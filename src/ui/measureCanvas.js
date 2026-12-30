/**
 * SCANSSS Interactive Sub-Pixel Measurement Overlay Canvas
 * Features:
 * - 4-point Reference Calibration Quad (Cyan) & 4-point Target Object Quad (Laser Amber)
 * - Automatic 4x Optical Loupe Magnifier floating opposite the user's thumb while dragging
 * - Real-time Magnetic Sub-Pixel Sobel Edge Snapping
 * - Annotated CAD-style technical blueprint export (PNG)
 */

import { formatDimension } from '../engine/homography.js';
import { snapPointToSubpixelEdge } from '../engine/visionEngine.js';

export class MeasureCanvasController {
  constructor({ overlayCanvas, sourceCanvas, onChange }) {
    this.overlay = overlayCanvas;
    this.ctx = overlayCanvas.getContext('2d');
    this.source = sourceCanvas;
    this.onChange = onChange;

    this.refCorners = []; // 4 points in source canvas pixels
    this.objCorners = []; // 4 points in source canvas pixels
    this.edgeMap = null;
    this.activeLayer = 'obj'; // 'ref' | 'obj'
    this.magneticSnap = true;
    this.unit = 'mm';
    this.latestMetrics = null;

    this.dragging = null; // { group: 'ref'|'obj', index: 0..3, snapped: bool }
    this.pointerCanvasPos = null;

    this._bindEvents();
  }

  setState({ refCorners, objCorners, edgeMap, activeLayer, magneticSnap, unit, metrics }) {
    if (refCorners) this.refCorners = refCorners.map((p) => ({ ...p }));
    if (objCorners) this.objCorners = objCorners.map((p) => ({ ...p }));
    if (edgeMap !== undefined) this.edgeMap = edgeMap;
    if (activeLayer) this.activeLayer = activeLayer;
    if (typeof magneticSnap === 'boolean') this.magneticSnap = magneticSnap;
    if (unit) this.unit = unit;
    if (metrics !== undefined) this.latestMetrics = metrics;
    this.render();
  }

  /**
   * Compute display transform matching CSS object-fit: contain for sourceCanvas inside overlayCanvas.
   */
  _getViewportTransform() {
    const rect = this.overlay.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const cw = Math.max(1, Math.round(rect.width * dpr));
    const ch = Math.max(1, Math.round(rect.height * dpr));
    if (this.overlay.width !== cw || this.overlay.height !== ch) {
      this.overlay.width = cw;
      this.overlay.height = ch;
    }

    const sw = this.source.width || 1;
    const sh = this.source.height || 1;
    const scale = Math.min(cw / sw, ch / sh);
    const drawW = sw * scale;
    const drawH = sh * scale;
    const offsetX = (cw - drawW) / 2;
    const offsetY = (ch - drawH) / 2;

    return { cw, ch, sw, sh, scale, offsetX, offsetY, dpr };
  }

  _srcToOverlay(pt, tf) {
    return {
      x: tf.offsetX + pt.x * tf.scale,
      y: tf.offsetY + pt.y * tf.scale
    };
  }

  _overlayToSrc(ox, oy, tf) {
    return {
      x: Math.max(2, Math.min(tf.sw - 2, (ox - tf.offsetX) / tf.scale)),
      y: Math.max(2, Math.min(tf.sh - 2, (oy - tf.offsetY) / tf.scale))
    };
  }

  _eventToOverlayXY(e, tf) {
    const rect = this.overlay.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * tf.dpr,
      y: (e.clientY - rect.top) * tf.dpr
    };
  }

  _bindEvents() {
    const onDown = (e) => {
      if (!this.refCorners.length || !this.objCorners.length) return;
      const tf = this._getViewportTransform();
      const pos = this._eventToOverlayXY(e, tf);
      const hitRadius = 36 * tf.dpr;

      // Prioritize active layer first, then allow grabbing the other layer too
      const searchOrder = this.activeLayer === 'ref' ? ['ref', 'obj'] : ['obj', 'ref'];
      let best = null;

      for (const group of searchOrder) {
        const pts = group === 'ref' ? this.refCorners : this.objCorners;
        pts.forEach((p, idx) => {
          const op = this._srcToOverlay(p, tf);
          const d = Math.hypot(op.x - pos.x, op.y - pos.y);
          if (d <= hitRadius && (!best || d < best.dist)) {
            best = { group, index: idx, dist: d, snapped: false };
          }
        });
        if (best) break;
      }

      if (best) {
        e.preventDefault();
        this.overlay.setPointerCapture?.(e.pointerId);
        this.dragging = best;
        this.activeLayer = best.group;
        this.pointerCanvasPos = pos;
        if (navigator.vibrate) navigator.vibrate(10);
        this.render();
      }
    };

    const onMove = (e) => {
      if (!this.dragging) return;
      e.preventDefault();
      const tf = this._getViewportTransform();
      const pos = this._eventToOverlayXY(e, tf);
      this.pointerCanvasPos = pos;

      let srcPt = this._overlayToSrc(pos.x, pos.y, tf);
      let snapped = false;
      if (this.magneticSnap && this.edgeMap) {
        const snap = snapPointToSubpixelEdge(this.edgeMap, srcPt.x, srcPt.y, 12);
        if (snap.snapped) {
          srcPt = { x: snap.x, y: snap.y };
          snapped = true;
        }
      }

      this.dragging.snapped = snapped;
      const pts = this.dragging.group === 'ref' ? this.refCorners : this.objCorners;
      pts[this.dragging.index] = srcPt;

      this.onChange?.({
        refCorners: this.refCorners,
        objCorners: this.objCorners,
        activeLayer: this.activeLayer
      });
      this.render();
    };

    const onUp = () => {
      if (!this.dragging) return;
      if (navigator.vibrate && this.dragging.snapped) navigator.vibrate(12);
      this.dragging = null;
      this.pointerCanvasPos = null;
      this.render();
    };

    this.overlay.addEventListener('pointerdown', onDown);
    this.overlay.addEventListener('pointermove', onMove);
    this.overlay.addEventListener('pointerup', onUp);
    this.overlay.addEventListener('pointercancel', onUp);
  }

  render() {
    const tf = this._getViewportTransform();
    const { ctx } = this;
    ctx.clearRect(0, 0, tf.cw, tf.ch);

    if (!this.refCorners.length || !this.objCorners.length) return;

    this._drawQuad(ctx, this.refCorners, tf, {
      color: '#38BDF8',
      fill: 'rgba(56, 189, 248, 0.14)',
      prefix: 'R',
      isActive: this.activeLayer === 'ref',
      label: 'VẬT CHUẨN'
    });

    this._drawQuad(ctx, this.objCorners, tf, {
      color: '#FF6B1A',
      fill: 'rgba(255, 107, 26, 0.14)',
      prefix: '',
      isActive: this.activeLayer === 'obj',
      label: 'VẬT THỂ',
      showDimensions: true
    });

    if (this.dragging) {
      this._drawOpticalLoupe(ctx, tf);
    }
  }

  _drawQuad(ctx, srcPts, tf, opts) {
    const pts = srcPts.map((p) => this._srcToOverlay(p, tf));
    const dpr = tf.dpr;

    // Filled translucent polygon
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.fillStyle = opts.fill;
    ctx.fill();

    ctx.lineWidth = (opts.isActive ? 2.5 : 1.75) * dpr;
    ctx.strokeStyle = opts.color;
    ctx.setLineDash(opts.isActive ? [] : [6 * dpr, 4 * dpr]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw center badge
    const cx = pts.reduce((s, p) => s + p.x, 0) / 4;
    const cy = pts.reduce((s, p) => s + p.y, 0) / 4;
    ctx.font = `700 ${10 * dpr}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const badgeW = ctx.measureText(opts.label).width + 14 * dpr;
    const badgeH = 19 * dpr;
    ctx.fillStyle = 'rgba(10, 12, 16, 0.84)';
    ctx.beginPath();
    ctx.roundRect(cx - badgeW / 2, cy - badgeH / 2, badgeW, badgeH, 6 * dpr);
    ctx.fill();
    ctx.strokeStyle = opts.color;
    ctx.lineWidth = 1 * dpr;
    ctx.stroke();
    ctx.fillStyle = opts.color;
    ctx.fillText(opts.label, cx, cy);

    // Draw live metric labels on top & right edges of target object
    if (opts.showDimensions && this.latestMetrics) {
      const topMid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 - 15 * dpr };
      const rightMid = { x: (pts[1].x + pts[2].x) / 2 + 4 * dpr, y: (pts[1].y + pts[2].y) / 2 };
      this._drawDimensionTag(ctx, topMid.x, topMid.y, formatDimension(this.latestMetrics.widthMm, this.unit), dpr);
      this._drawDimensionTag(ctx, rightMid.x, rightMid.y, formatDimension(this.latestMetrics.heightMm, this.unit), dpr);
    }

    // Draw corner caliper handles
    pts.forEach((p, idx) => {
      const isDragged =
        this.dragging &&
        this.dragging.group === (opts.prefix === 'R' ? 'ref' : 'obj') &&
        this.dragging.index === idx;

      const r = (isDragged ? 15 : opts.isActive ? 11.5 : 8.5) * dpr;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = isDragged ? opts.color : 'rgba(9, 11, 14, 0.88)';
      ctx.fill();
      ctx.lineWidth = 2.2 * dpr;
      ctx.strokeStyle = isDragged ? '#FFFFFF' : opts.color;
      ctx.stroke();

      // Inner precision crosshair dot
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.4 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = isDragged ? '#090B0E' : '#FFFFFF';
      ctx.fill();
    });

    ctx.restore();
  }

  _drawDimensionTag(ctx, x, y, text, dpr) {
    ctx.save();
    ctx.font = `700 ${11.5 * dpr}px "JetBrains Mono", monospace`;
    const padX = 8 * dpr;
    const w = ctx.measureText(text).width + padX * 2;
    const h = 22 * dpr;
    const clampedX = Math.max(w / 2 + 8 * dpr, Math.min(ctx.canvas.width - w / 2 - 8 * dpr, x));
    const clampedY = Math.max(h / 2 + 46 * dpr, Math.min(ctx.canvas.height - h / 2 - 74 * dpr, y));

    ctx.fillStyle = 'rgba(10, 12, 16, 0.92)';
    ctx.beginPath();
    ctx.roundRect(clampedX - w / 2, clampedY - h / 2, w, h, 6 * dpr);
    ctx.fill();
    ctx.strokeStyle = '#FF6B1A';
    ctx.lineWidth = 1.2 * dpr;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, clampedX, clampedY);
    ctx.restore();
  }

  /**
   * 4x Optical Zoom Loupe placed in the corner opposite the user's thumb
   * so sub-pixel anchor placement is effortless on mobile touchscreens.
   */
  _drawOpticalLoupe(ctx, tf) {
    const pts = this.dragging.group === 'ref' ? this.refCorners : this.objCorners;
    const activePt = pts[this.dragging.index];
    if (!activePt) return;

    const dpr = tf.dpr;
    const radius = 56 * dpr;
    const margin = 16 * dpr;
    const topOffset = 54 * dpr;

    // Flip horizontally away from user's finger
    const fingerOnLeft = (this.pointerCanvasPos?.x || 0) < tf.cw * 0.5;
    const lx = fingerOnLeft ? tf.cw - radius - margin : radius + margin;
    const ly = topOffset + radius;

    const zoom = 3.6;
    const sampleHalfW = (radius / zoom) / tf.scale;
    const sampleHalfH = (radius / zoom) / tf.scale;

    ctx.save();
    ctx.beginPath();
    ctx.arc(lx, ly, radius, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = '#090B0E';
    ctx.fillRect(lx - radius, ly - radius, radius * 2, radius * 2);

    ctx.drawImage(
      this.source,
      activePt.x - sampleHalfW,
      activePt.y - sampleHalfH,
      sampleHalfW * 2,
      sampleHalfH * 2,
      lx - radius,
      ly - radius,
      radius * 2,
      radius * 2
    );

    // Fine reticle crosshairs inside loupe
    const accent = this.dragging.snapped
      ? '#22C55E'
      : this.dragging.group === 'ref'
      ? '#38BDF8'
      : '#FF6B1A';

    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.4 * dpr;
    ctx.beginPath();
    ctx.moveTo(lx - radius, ly);
    ctx.lineTo(lx - 8 * dpr, ly);
    ctx.moveTo(lx + 8 * dpr, ly);
    ctx.lineTo(lx + radius, ly);
    ctx.moveTo(lx, ly - radius);
    ctx.lineTo(lx, ly - 8 * dpr);
    ctx.moveTo(lx, ly + 8 * dpr);
    ctx.lineTo(lx, ly + radius);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(lx, ly, 4 * dpr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Outer metallic ring & status pill
    ctx.save();
    ctx.beginPath();
    ctx.arc(lx, ly, radius, 0, Math.PI * 2);
    ctx.lineWidth = 3 * dpr;
    ctx.strokeStyle = this.dragging.snapped ? '#22C55E' : '#F3F5F8';
    ctx.stroke();

    const tag = this.dragging.snapped ? '4× SNAP ✓' : '4× ZOOM';
    ctx.font = `700 ${10 * dpr}px "JetBrains Mono", monospace`;
    const tw = ctx.measureText(tag).width + 12 * dpr;
    ctx.fillStyle = this.dragging.snapped ? '#22C55E' : '#12151C';
    ctx.beginPath();
    ctx.roundRect(lx - tw / 2, ly + radius - 10 * dpr, tw, 18 * dpr, 9 * dpr);
    ctx.fill();
    ctx.fillStyle = this.dragging.snapped ? '#06120A' : '#F3F5F8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tag, lx, ly + radius - 1 * dpr);
    ctx.restore();
  }

  /**
   * Export high-resolution annotated blueprint PNG with overlaid measurements.
   */
  exportAnnotatedDataUrl(metrics, title = 'SCANSSS') {
    const out = document.createElement('canvas');
    out.width = this.source.width || 900;
    out.height = this.source.height || 1120;
    const ctx = out.getContext('2d');
    ctx.drawImage(this.source, 0, 0);

    // Draw reference & object quads directly in source coordinates
    const drawRaw = (pts, stroke, fill) => {
      if (!pts || pts.length !== 4) return;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = Math.max(3, out.width * 0.004);
      ctx.strokeStyle = stroke;
      ctx.stroke();
    };

    drawRaw(this.refCorners, '#38BDF8', 'rgba(56, 189, 248, 0.14)');
    drawRaw(this.objCorners, '#FF6B1A', 'rgba(255, 107, 26, 0.14)');

    // Footer technical blueprint strip
    const barH = Math.max(68, Math.round(out.height * 0.08));
    ctx.fillStyle = 'rgba(10, 12, 16, 0.92)';
    ctx.fillRect(0, out.height - barH, out.width, barH);
    ctx.fillStyle = '#FF6B1A';
    ctx.fillRect(0, out.height - barH, out.width, 3);

    const fontSize = Math.max(18, Math.round(out.width * 0.025));
    ctx.fillStyle = '#F3F5F8';
    ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
    ctx.textBaseline = 'middle';
    const dimLabel = metrics.depthMm > 0
      ? `${metrics.widthMm} × ${metrics.heightMm} × ${metrics.depthMm} mm`
      : `${metrics.widthMm} × ${metrics.heightMm} mm`;
    ctx.fillText(`SCANSSS • ${title} • ${dimLabel}`, 20, out.height - barH * 0.5);

    return out.toDataURL('image/png');
  }
}
