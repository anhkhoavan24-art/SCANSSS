import express from 'express';
import compression from 'compression';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.use(compression());
app.use(express.json({ limit: '6mb' }));

// Security & mobile sensor permission headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'camera=(self), gyroscope=(self), accelerometer=(self), magnetometer=(self), xr-spatial-tracking=(self)'
  );
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'SCANSSS',
    version: '1.0.0',
    aiVisionMode: process.env.GEMINI_API_KEY ? 'hybrid-cloud-vision' : 'on-device-metrology-ai',
    timestamp: new Date().toISOString()
  });
});

/**
 * AI Metrology & Dimensional Analysis endpoint.
 * Combines rigorous projective error-budget math, packaging/ergonomic geometry,
 * and optional Gemini Vision semantic verification when GEMINI_API_KEY is configured.
 */
app.post('/api/analyze', async (req, res) => {
  try {
    const {
      widthMm = 0,
      heightMm = 0,
      depthMm = 0,
      shape = 'box',
      sensorMode = 'camera-homography',
      devicePlatform = 'android',
      referenceType = 'optical-3d',
      reprojectionErrorPct = 0.4,
      pixelsPerMm = 10,
      tiltDeg = 0,
      edgeContrast = 0.85,
      detectedLabel = '',
      imageBase64 = ''
    } = req.body || {};

    const w = Math.max(0.1, Math.min(50000, Number(widthMm) || 0));
    const h = Math.max(0.1, Math.min(50000, Number(heightMm) || 0));
    const isCylinder = shape === 'cylinder';
    const d = isCylinder ? w : Math.max(0, Math.min(50000, Number(depthMm) || 0));

    let areaCm2 = 0;
    let volumeCm3 = 0;
    if (isCylinder) {
      const r = w * 0.5;
      areaCm2 = Number(((2 * Math.PI * r * h + 2 * Math.PI * r * r) / 100).toFixed(2));
      volumeCm3 = Number(((Math.PI * r * r * h) / 1000).toFixed(2));
    } else if (d > 0) {
      areaCm2 = Number(((2 * (w * h + w * d + h * d)) / 100).toFixed(2));
      volumeCm3 = Number(((w * h * d) / 1000).toFixed(2));
    } else {
      areaCm2 = Number(((w * h) / 100).toFixed(2));
      volumeCm3 = 0;
    }

    const diagonalMm = Number(Math.hypot(w, h, d).toFixed(1));
    const perimeterMm = isCylinder
      ? Number((Math.PI * w).toFixed(1))
      : Number((2 * (w + h)).toFixed(1));

    // Compute scientific uncertainty budget
    const quantErrPct = pixelsPerMm > 0 ? Math.min(2.2, (0.5 / (pixelsPerMm * Math.min(w, h))) * 100 * 3.5) : 0.7;
    const projErrPct = Math.max(0.08, Math.min(3.8, Number(reprojectionErrorPct) || 0.35));
    const tiltFactor = sensorMode === 'camera-homography' ? 0.015 : 0.04;
    const tiltErrPct = Math.min(2.5, Math.abs(Number(tiltDeg) || 0) * tiltFactor);
    const edgeErrPct = Math.max(0.05, (1 - Math.max(0.2, Math.min(1, Number(edgeContrast) || 0.85))) * 1.1);

    let sensorBonus = 0;
    if (sensorMode === 'lidar-mesh' || sensorMode === 'demo-lab') sensorBonus = 0.25;
    else if (sensorMode === 'ios-lidar-fusion' || sensorMode === 'android-webxr') sensorBonus = 0.15;

    const totalErrPct = Math.max(
      0.15,
      Math.hypot(quantErrPct, projErrPct, tiltErrPct, edgeErrPct) - sensorBonus
    );
    const accuracyPct = Number(Math.max(88, Math.min(99.7, 100 - totalErrPct)).toFixed(2));
    const uncertaintyMm = Number(((Math.max(w, h, d) * totalErrPct) / 100).toFixed(2));

    let geometryClass = isCylinder ? 'Khối trụ tròn 3D' : 'Khối hộp chữ nhật 3D';
    if (!isCylinder && d > 0) {
      const ratio = Math.max(w, h, d) / Math.max(1, Math.min(w, h, d));
      if (ratio < 1.25) geometryClass = 'Khối lập phương cân đối 3D';
      else if (ratio > 3.2) geometryClass = 'Khối hộp dạng dài 3D';
    }

    let suggestedObject = detectedLabel || inferObjectByDimensions(w, h, d, isCylinder);
    let aiInsight = buildMetrologyReport({
      w,
      h,
      d,
      isCylinder,
      volumeCm3,
      accuracyPct,
      uncertaintyMm,
      sensorMode,
      devicePlatform,
      referenceType,
      geometryClass,
      suggestedObject,
      tiltDeg,
      pixelsPerMm
    });

    // Optional Gemini Vision enhancement when API key is configured
    let visionEngine = 'SCANSSS 3D Metrology AI';
    if (process.env.GEMINI_API_KEY && typeof imageBase64 === 'string' && imageBase64.startsWith('data:image/')) {
      try {
        const mimeMatch = imageBase64.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
        if (mimeMatch) {
          const gemRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [
                  {
                    parts: [
                      {
                        text: `Bạn là chuyên gia đo lường 3D SCANSSS. Vật thể (${isCylinder ? 'hình trụ' : 'khối hộp 3D'}) có kích thước: ${isCylinder ? `Đường kính ${w.toFixed(1)}mm × Cao ${h.toFixed(1)}mm` : `Rộng ${w.toFixed(1)}mm × Cao ${h.toFixed(1)}mm × Sâu ${d.toFixed(1)}mm`}, thể tích ${volumeCm3} cm³. Trả về JSON thuần {"objectName": "tên tiếng Việt", "note": "nhận xét 1-2 câu tiếng Việt"}.`
                      },
                      { inlineData: { mimeType: mimeMatch[1], data: mimeMatch[2] } }
                    ]
                  }
                ]
              })
            }
          );
          if (gemRes.ok) {
            const gemData = await gemRes.json();
            const rawText = gemData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
            const jsonMatch = rawText.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
              const parsed = JSON.parse(jsonMatch[0]);
              if (parsed.objectName) suggestedObject = String(parsed.objectName).slice(0, 100);
              if (parsed.note) {
                aiInsight = `${String(parsed.note).slice(0, 260)} • ${aiInsight}`;
                visionEngine = 'SCANSSS Hybrid 3D AI + Vision';
              }
            }
          }
        }
      } catch {
        // Keep deterministic 3D AI metrology output
      }
    }

    const boxPadding = 20;
    const packagingBox = {
      widthMm: Math.ceil((w + boxPadding) / 10) * 10,
      heightMm: Math.ceil((h + boxPadding) / 10) * 10,
      depthMm: Math.ceil(((d || w * 0.5) + boxPadding) / 10) * 10
    };

    res.json({
      objectName: suggestedObject,
      geometryClass,
      shape: isCylinder ? 'cylinder' : 'box',
      metrics: {
        widthMm: Number(w.toFixed(1)),
        heightMm: Number(h.toFixed(1)),
        depthMm: Number(d.toFixed(1)),
        diagonalMm,
        perimeterMm,
        areaCm2,
        volumeCm3,
        liters: volumeCm3 > 0 ? Number((volumeCm3 / 1000).toFixed(3)) : 0
      },
      confidence: {
        accuracyPct,
        uncertaintyMm,
        grade: accuracyPct >= 98.5 ? 'A+ Chuẩn 3D' : accuracyPct >= 96 ? 'A Chính xác cao' : 'B Nên khóa chuẩn 99%',
        errorBreakdown: {
          projectivePct: Number(projErrPct.toFixed(2)),
          quantizationPct: Number(quantErrPct.toFixed(2)),
          tiltPct: Number(tiltErrPct.toFixed(2)),
          edgeContrastPct: Number(edgeErrPct.toFixed(2))
        }
      },
      packagingBox,
      visionEngine,
      aiSummary: aiInsight.slice(0, 580)
    });
  } catch (err) {
    res.status(400).json({ error: 'Không thể phân tích dữ liệu đo 3D.', detail: err instanceof Error ? err.message : 'Unknown error' });
  }
});

function inferObjectByDimensions(w, h, d, isCylinder) {
  if (isCylinder) {
    if (h >= 160 && w <= 95) return 'Bình giữ nhiệt / Chai nước 3D';
    if (h >= 75 && h <= 135 && w >= 65 && w <= 105) return 'Ly / Cốc hình trụ 3D';
    return 'Vật thể hình trụ 3D';
  }
  const maxDim = Math.max(w, h, d);
  if (maxDim >= 280) return 'Kiện hàng / Thùng vật thể 3D';
  if (maxDim >= 120 && maxDim <= 220 && d >= 35) return 'Hộp thiết bị / Loa 3D';
  if (d > 0 && d <= 15 && maxDim >= 130 && maxDim <= 180) return 'Điện thoại / Thiết bị mỏng 3D';
  return 'Vật thể khối 3D đã quét';
}

function buildMetrologyReport({
  w,
  h,
  d,
  isCylinder,
  volumeCm3,
  accuracyPct,
  uncertaintyMm,
  sensorMode,
  devicePlatform,
  geometryClass,
  suggestedObject
}) {
  const sensorDesc =
    sensorMode === 'lidar-mesh'
      ? 'Lưới điểm 3D LiDAR độ phân giải cao'
      : sensorMode === 'demo-lab'
      ? 'Mô phỏng quét laser 3D & đám mây điểm'
      : sensorMode === 'ios-lidar-fusion'
      ? 'Camera iPhone + IMU & Khung khối 3D'
      : sensorMode === 'android-webxr'
      ? 'Android ARCore WebXR không gian 3D'
      : 'Camera quang học + Khung đo thể tích 3D';

  const dimText = isCylinder
    ? `Ø ${w.toFixed(1)} × Cao ${h.toFixed(1)} mm`
    : `${w.toFixed(1)} × ${h.toFixed(1)} × ${d.toFixed(1)} mm`;

  const volText = volumeCm3 >= 1000 ? `${(volumeCm3 / 1000).toFixed(2)} L` : `${volumeCm3} cm³`;

  return `${suggestedObject} (${geometryClass}) — ${dimText}, thể tích ${volText}. Nguồn: ${sensorDesc} (${devicePlatform.toUpperCase()}). Độ tin cậy ${accuracyPct}% (±${uncertaintyMm} mm).`;
}

// Serve production Vite build
const distDir = path.join(__dirname, 'dist');
app.use(express.static(distDir, { maxAge: '1d', index: false }));

app.get('*', (_req, res) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`SCANSSS server running at http://localhost:${PORT}`);
});
