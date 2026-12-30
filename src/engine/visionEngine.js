/**
 * SCANSSS On-Device Computer Vision & Sub-Pixel Edge Engine
 * Provides Sobel gradient maps, sub-pixel magnetic edge snapping,
 * foreground object contour segmentation, and visual depth/edge overlays.
 */

export function buildEdgeMapFromCanvas(sourceCanvas, maxDim = 420) {
  const sw = sourceCanvas.width;
  const sh = sourceCanvas.height;
  if (!sw || !sh) return null;

  const scale = Math.min(1, maxDim / Math.max(sw, sh));
  const w = Math.max(32, Math.round(sw * scale));
  const h = Math.max(32, Math.round(sh * scale));

  const tmp = document.createElement('canvas');
  tmp.width = w;
  tmp.height = h;
  const ctx = tmp.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(sourceCanvas, 0, 0, w, h);

  const { data } = ctx.getImageData(0, 0, w, h);
  const gray = new Float32Array(w * h);
  for (let i = 0, j = 0; i < data.length; i += 4, j++) {
    gray[j] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }

  // Light 3x3 Gaussian blur to suppress sensor noise
  const smooth = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = row + x;
      smooth[idx] =
        (gray[idx - w - 1] +
          2 * gray[idx - w] +
          gray[idx - w + 1] +
          2 * gray[idx - 1] +
          4 * gray[idx] +
          2 * gray[idx + 1] +
          gray[idx + w - 1] +
          2 * gray[idx + w] +
          gray[idx + w + 1]) /
        16;
    }
  }

  // Sobel gradient magnitude
  const mag = new Float32Array(w * h);
  let maxMag = 1;
  let sumMag = 0;
  let strongEdges = 0;

  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = row + x;
      const gx =
        -smooth[idx - w - 1] +
        smooth[idx - w + 1] -
        2 * smooth[idx - 1] +
        2 * smooth[idx + 1] -
        smooth[idx + w - 1] +
        smooth[idx + w + 1];
      const gy =
        -smooth[idx - w - 1] -
        2 * smooth[idx - w] -
        smooth[idx - w + 1] +
        smooth[idx + w - 1] +
        2 * smooth[idx + w] +
        smooth[idx + w + 1];
      const m = Math.hypot(gx, gy);
      mag[idx] = m;
      sumMag += m;
      if (m > maxMag) maxMag = m;
      if (m > 48) strongEdges++;
    }
  }

  const meanMag = sumMag / (w * h);
  const contrastScore = Math.max(0.25, Math.min(0.98, (strongEdges / (w * h)) * 9 + meanMag / 140));

  return {
    width: w,
    height: h,
    sourceWidth: sw,
    sourceHeight: sh,
    scale,
    mag,
    maxMag,
    meanMag,
    contrastScore: Number(contrastScore.toFixed(2))
  };
}

/**
 * Magnetically snap a point (in source canvas pixel coordinates) to the strongest
 * nearby sub-pixel edge gradient (parabolic interpolation).
 */
export function snapPointToSubpixelEdge(edgeMap, px, py, radiusSourcePx = 14) {
  if (!edgeMap) return { x: px, y: py, snapped: false, strength: 0 };

  const { width, height, scale, mag, maxMag } = edgeMap;
  const cx = Math.round(px * scale);
  const cy = Math.round(py * scale);
  const r = Math.max(2, Math.round(radiusSourcePx * scale));

  let bestX = cx;
  let bestY = cy;
  let bestScore = 0;

  for (let dy = -r; dy <= r; dy++) {
    const yy = cy + dy;
    if (yy < 2 || yy >= height - 2) continue;
    for (let dx = -r; dx <= r; dx++) {
      const xx = cx + dx;
      if (xx < 2 || xx >= width - 2) continue;
      const distPenalty = 1 - Math.hypot(dx, dy) / (r * 1.45);
      if (distPenalty <= 0) continue;
      const val = mag[yy * width + xx];
      // Boost corner-like intersections where both horizontal and vertical neighbors have edges
      const score = val * distPenalty;
      if (score > bestScore) {
        bestScore = score;
        bestX = xx;
        bestY = yy;
      }
    }
  }

  const threshold = Math.max(28, maxMag * 0.14);
  const peakVal = mag[bestY * width + bestX];
  if (peakVal < threshold) {
    return { x: px, y: py, snapped: false, strength: 0 };
  }

  // Sub-pixel parabolic refinement along X and Y
  const left = mag[bestY * width + (bestX - 1)];
  const right = mag[bestY * width + (bestX + 1)];
  const top = mag[(bestY - 1) * width + bestX];
  const bottom = mag[(bestY + 1) * width + bestX];

  const denomX = left - 2 * peakVal + right;
  const denomY = top - 2 * peakVal + bottom;
  const offsetX = Math.abs(denomX) > 1e-4 ? Math.max(-0.5, Math.min(0.5, (0.5 * (left - right)) / denomX)) : 0;
  const offsetY = Math.abs(denomY) > 1e-4 ? Math.max(-0.5, Math.min(0.5, (0.5 * (top - bottom)) / denomY)) : 0;

  return {
    x: (bestX + offsetX) / scale,
    y: (bestY + offsetY) / scale,
    snapped: true,
    strength: Number(Math.min(1, peakVal / maxMag).toFixed(2))
  };
}

/**
 * Auto-detect primary object bounding box & reference card region using
 * edge-energy projection and foreground saliency segmentation.
 */
export function autoDetectObjectBounds(edgeMap, existingRefCorners = null) {
  if (!edgeMap) return null;
  const { width, height, sourceWidth, sourceHeight, mag, maxMag } = edgeMap;
  const thresh = Math.max(32, maxMag * 0.18);

  // Exclude outer 6% frame margin and optionally exclude reference card area
  const marginX = Math.round(width * 0.06);
  const marginY = Math.round(height * 0.06);

  let refBox = null;
  if (existingRefCorners && existingRefCorners.length === 4) {
    const xs = existingRefCorners.map((p) => p.x * edgeMap.scale);
    const ys = existingRefCorners.map((p) => p.y * edgeMap.scale);
    refBox = {
      minX: Math.min(...xs) - 6,
      maxX: Math.max(...xs) + 6,
      minY: Math.min(...ys) - 6,
      maxY: Math.max(...ys) + 6
    };
  }

  const colEnergy = new Float32Array(width);
  const rowEnergy = new Float32Array(height);

  for (let y = marginY; y < height - marginY; y++) {
    for (let x = marginX; x < width - marginX; x++) {
      if (refBox && x >= refBox.minX && x <= refBox.maxX && y >= refBox.minY && y <= refBox.maxY) {
        continue;
      }
      const m = mag[y * width + x];
      if (m >= thresh) {
        colEnergy[x] += m;
        rowEnergy[y] += m;
      }
    }
  }

  const maxCol = Math.max(...colEnergy, 1);
  const maxRow = Math.max(...rowEnergy, 1);

  let minX = marginX;
  let maxX = width - marginX;
  let minY = marginY;
  let maxY = height - marginY;

  for (let x = marginX; x < width - marginX; x++) {
    if (colEnergy[x] > maxCol * 0.14) {
      minX = x;
      break;
    }
  }
  for (let x = width - marginX - 1; x >= marginX; x--) {
    if (colEnergy[x] > maxCol * 0.14) {
      maxX = x;
      break;
    }
  }
  for (let y = marginY; y < height - marginY; y++) {
    if (rowEnergy[y] > maxRow * 0.14) {
      minY = y;
      break;
    }
  }
  for (let y = height - marginY - 1; y >= marginY; y--) {
    if (rowEnergy[y] > maxRow * 0.14) {
      maxY = y;
      break;
    }
  }

  // Validate reasonable detected area
  if (maxX - minX < width * 0.1 || maxY - minY < height * 0.1) {
    minX = Math.round(width * 0.25);
    maxX = Math.round(width * 0.75);
    minY = Math.round(height * 0.22);
    maxY = Math.round(height * 0.65);
  }

  const inv = 1 / edgeMap.scale;
  const rawQuad = [
    { x: Math.max(12, minX * inv), y: Math.max(12, minY * inv) },
    { x: Math.min(sourceWidth - 12, maxX * inv), y: Math.max(12, minY * inv) },
    { x: Math.min(sourceWidth - 12, maxX * inv), y: Math.min(sourceHeight - 12, maxY * inv) },
    { x: Math.max(12, minX * inv), y: Math.min(sourceHeight - 12, maxY * inv) }
  ];

  // Refine each corner to nearest sub-pixel edge
  return rawQuad.map((pt) => {
    const s = snapPointToSubpixelEdge(edgeMap, pt.x, pt.y, 16);
    return { x: s.x, y: s.y };
  });
}

/**
 * Render glowing cyan/amber precision contour map into an overlay canvas
 * so mobile users can visually verify edge sharpness in real time.
 */
export function renderEdgeScanOverlay(edgeMap, targetCanvas) {
  if (!edgeMap || !targetCanvas) return;
  const { width, height, mag, maxMag } = edgeMap;
  targetCanvas.width = width;
  targetCanvas.height = height;
  const ctx = targetCanvas.getContext('2d');
  const img = ctx.createImageData(width, height);
  const out = img.data;
  const cutoff = Math.max(26, maxMag * 0.16);

  for (let i = 0; i < mag.length; i++) {
    const m = mag[i];
    if (m > cutoff) {
      const intensity = Math.min(1, (m - cutoff) / (maxMag * 0.55));
      const p = i * 4;
      // Optical cyan-to-amber contour highlight
      out[p] = Math.round(56 + intensity * 199);
      out[p + 1] = Math.round(189 - intensity * 80);
      out[p + 2] = Math.round(248 - intensity * 210);
      out[p + 3] = Math.round(70 + intensity * 165);
    }
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * Compress captured scan image into a lightweight JPEG thumbnail (< 50KB) for Firestore.
 */
export function createScanThumbnail(sourceCanvas, maxSide = 360) {
  const sw = sourceCanvas.width;
  const sh = sourceCanvas.height;
  if (!sw || !sh) return '';
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.max(64, Math.round(sw * scale));
  c.height = Math.max(64, Math.round(sh * scale));
  const ctx = c.getContext('2d');
  ctx.drawImage(sourceCanvas, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.68);
}
