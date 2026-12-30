/**
 * SCANSSS Precision Demo Calibration Lab
 * Renders perspective-projected physical ground-truth targets alongside
 * standard reference cards (ISO 7810 ID-1 ATM card / 500k VND bill)
 * so users on any phone or desktop can test and verify 99%+ homography accuracy immediately.
 */

export const DEMO_SCENES = [
  {
    id: 'smartphone-pro',
    title: 'iPhone 16 Pro Titanium',
    category: 'Thiết bị di động',
    referenceKey: 'iso-card',
    groundTruth: { widthMm: 71.5, heightMm: 149.6, depthMm: 8.3 },
    tiltDeg: 14,
    surfaceColor: '#232830',
    objectColor: '#14171D',
    objectAccent: '#94A3B8',
    refPos: { xMm: 22, yMm: 45, wMm: 85.6, hMm: 53.98 },
    objPos: { xMm: 126, yMm: 16, wMm: 71.5, hMm: 149.6 }
  },
  {
    id: 'electronics-box',
    title: 'Hộp linh kiện cảm biến',
    category: 'Hộp / Đóng gói',
    referenceKey: 'iso-card',
    groundTruth: { widthMm: 136.0, heightMm: 94.0, depthMm: 46.0 },
    tiltDeg: 18,
    surfaceColor: '#1F242B',
    objectColor: '#D6B78D',
    objectAccent: '#8E6D46',
    refPos: { xMm: 18, yMm: 52, wMm: 85.6, hMm: 53.98 },
    objPos: { xMm: 118, yMm: 28, wMm: 136.0, hMm: 94.0 }
  },
  {
    id: 'thermos-flask',
    title: 'Bình giữ nhiệt 500ml',
    category: 'Đồ gia dụng',
    referenceKey: 'vnd-500k',
    groundTruth: { widthMm: 72.0, heightMm: 214.0, depthMm: 72.0 },
    tiltDeg: 11,
    surfaceColor: '#22262E',
    objectColor: '#2B4154',
    objectAccent: '#CBD5E1',
    refPos: { xMm: 24, yMm: 72, wMm: 65.0, hMm: 152.0 },
    objPos: { xMm: 114, yMm: 24, wMm: 72.0, hMm: 214.0 }
  }
];

/**
 * Project 2D world millimeter point on table plane through a tilted pinhole camera
 * so perspective distortion is genuinely present and solved by our DLT Homography!
 */
function projectTableMmToCanvas(xMm, yMm, canvasW, canvasH, scene) {
  const worldW = 285;
  const worldH = 260;
  // Normalize around scene center
  const nx = (xMm - worldW * 0.5) / worldW;
  const ny = (yMm - worldH * 0.5) / worldH;

  // Apply realistic perspective pitch tilt
  const tiltRad = (scene.tiltDeg * Math.PI) / 180;
  const focal = 1.65;
  const yTilt = ny * Math.cos(tiltRad);
  const zDepth = focal + ny * Math.sin(tiltRad);

  const px = canvasW * 0.5 + (nx * focal / zDepth) * canvasW * 0.88;
  const py = canvasH * 0.5 + (yTilt * focal / zDepth) * canvasH * 0.78;
  return { x: px, y: py };
}

function fillQuad(ctx, pts, fillStyle, strokeStyle = null, lineWidth = 2) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  if (fillStyle) {
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

export function renderDemoSceneToCanvas(canvas, sceneIndex = 0) {
  const scene = DEMO_SCENES[sceneIndex % DEMO_SCENES.length];
  const w = 900;
  const h = 1120;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Matte tabletop background with realistic soft lighting gradient
  const bgGrad = ctx.createRadialGradient(w * 0.45, h * 0.35, 60, w * 0.5, h * 0.5, w * 0.9);
  bgGrad.addColorStop(0, '#363D48');
  bgGrad.addColorStop(1, scene.surfaceColor);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle wood/matte grain texture
  ctx.strokeStyle = 'rgba(255,255,255,0.025)';
  ctx.lineWidth = 1;
  for (let y = 0; y < h; y += 14) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y + 6);
    ctx.stroke();
  }

  const makeQuad = (box) => [
    projectTableMmToCanvas(box.xMm, box.yMm, w, h, scene),
    projectTableMmToCanvas(box.xMm + box.wMm, box.yMm, w, h, scene),
    projectTableMmToCanvas(box.xMm + box.wMm, box.yMm + box.hMm, w, h, scene),
    projectTableMmToCanvas(box.xMm, box.yMm + box.hMm, w, h, scene)
  ];

  const refQuad = makeQuad(scene.refPos);
  const objQuad = makeQuad(scene.objPos);

  // Draw soft ambient shadows
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.48)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetX = 8;
  ctx.shadowOffsetY = 14;

  // Draw Reference Card / Banknote
  const refColor = scene.referenceKey === 'vnd-500k' ? '#3B82A6' : '#1E3A5F';
  fillQuad(ctx, refQuad, refColor, '#E2E8F0', 2.5);
  ctx.restore();

  // Reference card inner chip & details
  const chipQuad = makeQuad({
    xMm: scene.refPos.xMm + scene.refPos.wMm * 0.14,
    yMm: scene.refPos.yMm + scene.refPos.hMm * 0.34,
    wMm: scene.refPos.wMm * 0.18,
    hMm: scene.refPos.hMm * 0.24
  });
  fillQuad(ctx, chipQuad, '#EAB308', '#FEF08A', 1.5);

  // Reference label
  const refCenter = {
    x: (refQuad[0].x + refQuad[2].x) / 2,
    y: (refQuad[0].y + refQuad[2].y) / 2 + 12
  };
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(scene.referenceKey === 'vnd-500k' ? '500.000₫' : 'ISO ID-1', refCenter.x, refCenter.y);

  // Draw Target Physical Object with high-contrast machined edges
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.58)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetX = 12;
  ctx.shadowOffsetY = 18;
  fillQuad(ctx, objQuad, scene.objectColor, scene.objectAccent, 3);
  ctx.restore();

  // Object details depending on scene
  if (scene.id === 'smartphone-pro') {
    // Camera island & screen bezel
    const inner = makeQuad({
      xMm: scene.objPos.xMm + 4.2,
      yMm: scene.objPos.yMm + 4.2,
      wMm: scene.objPos.wMm - 8.4,
      hMm: scene.objPos.hMm - 8.4
    });
    fillQuad(ctx, inner, '#0B0E14', '#334155', 1.5);
    const pill = makeQuad({
      xMm: scene.objPos.xMm + 23,
      yMm: scene.objPos.yMm + 9,
      wMm: 25,
      hMm: 6.5
    });
    fillQuad(ctx, pill, '#020408');
  } else if (scene.id === 'electronics-box') {
    const labelBox = makeQuad({
      xMm: scene.objPos.xMm + 16,
      yMm: scene.objPos.yMm + 18,
      wMm: 62,
      hMm: 34
    });
    fillQuad(ctx, labelBox, '#F8FAFC', '#CBD5E1', 1);
  } else {
    const cap = makeQuad({
      xMm: scene.objPos.xMm + 5,
      yMm: scene.objPos.yMm + 2,
      wMm: scene.objPos.wMm - 10,
      hMm: 36
    });
    fillQuad(ctx, cap, '#0F172A', '#94A3B8', 1.5);
  }

  return {
    scene,
    refQuad,
    objQuad
  };
}
