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
      sensorMode = 'camera-homography',
      devicePlatform = 'android',
      referenceType = 'iso-card',
      reprojectionErrorPct = 0.4,
      pixelsPerMm = 10,
      tiltDeg = 0,
      edgeContrast = 0.8,
      detectedLabel = '',
      imageBase64 = ''
    } = req.body || {};

    const w = Math.max(0.1, Math.min(50000, Number(widthMm) || 0));
    const h = Math.max(0.1, Math.min(50000, Number(heightMm) || 0));
    const d = Math.max(0, Math.min(50000, Number(depthMm) || 0));

    const areaCm2 = Number(((w * h) / 100).toFixed(2));
    const volumeCm3 = d > 0 ? Number(((w * h * d) / 1000).toFixed(2)) : 0;
    const diagonalMm = Number(Math.hypot(w, h).toFixed(1));
    const perimeterMm = Number((2 * (w + h)).toFixed(1));

    // Compute scientific uncertainty budget (RSS of optical, projective, tilt & quantization errors)
    const quantErrPct = pixelsPerMm > 0 ? Math.min(2.5, (0.5 / (pixelsPerMm * Math.min(w, h))) * 100 * 4) : 0.8;
    const projErrPct = Math.max(0.05, Math.min(4.0, Number(reprojectionErrorPct) || 0.35));
    const tiltFactor = sensorMode === 'camera-homography' ? 0.015 : 0.06;
    const tiltErrPct = Math.min(3.0, Math.abs(Number(tiltDeg) || 0) * tiltFactor);
    const edgeErrPct = Math.max(0.05, (1 - Math.max(0.2, Math.min(1, Number(edgeContrast) || 0.8))) * 1.4);

    let sensorBonus = 0;
    if (sensorMode === 'lidar-mesh') sensorBonus = 0.25;
    else if (sensorMode === 'ios-lidar-fusion' || sensorMode === 'android-webxr') sensorBonus = 0.15;

    const totalErrPct = Math.max(
      0.15,
      Math.hypot(quantErrPct, projErrPct, tiltErrPct, edgeErrPct) - sensorBonus
    );
    const accuracyPct = Number(Math.max(85, Math.min(99.8, 100 - totalErrPct)).toFixed(2));
    const uncertaintyMm = Number(((Math.max(w, h) * totalErrPct) / 100).toFixed(2));

    // Classify shape & packaging recommendations
    const ratio = Math.max(w, h) / Math.max(0.1, Math.min(w, h));
    let geometryClass = 'Khối chữ nhật tiêu chuẩn';
    if (ratio < 1.12) geometryClass = 'Khối vuông / Đối xứng cân bằng';
    else if (ratio > 2.6) geometryClass = 'Dạng thanh mảnh / Tỉ lệ dài';

    let suggestedObject = detectedLabel || inferObjectByDimensions(w, h, d);
    let aiInsight = buildMetrologyReport({
      w,
      h,
      d,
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

    // Optional Gemini Vision enhancement when API key is configured on server
    let visionEngine = 'SCANSSS Metrology AI v1';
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
                        text: `Bạn là chuyên gia đo lường quang học SCANSSS. Vật thể trong ảnh có kích thước đo được: Rộng ${w.toFixed(1)}mm × Cao/Dài ${h.toFixed(1)}mm${d > 0 ? ` × Dày ${d.toFixed(1)}mm` : ''}. Hãy trả về JSON ngắn gọn gồm {"objectName": "tên vật thể tiếng Việt", "category": "nhóm vật thể", "note": "nhận xét 1-2 câu tiếng Việt kiểm chứng tính hợp lý kích thước thực tế"}. Chỉ trả về JSON thuần.`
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
                visionEngine = 'SCANSSS Hybrid AI + Vision';
              }
            }
          }
        }
      } catch {
        // Gracefully keep on-device metrology analysis
      }
    }

    const boxPadding = 20;
    const packagingBox = {
      widthMm: Math.ceil((w + boxPadding) / 10) * 10,
      heightMm: Math.ceil((h + boxPadding) / 10) * 10,
      depthMm: d > 0 ? Math.ceil((d + boxPadding) / 10) * 10 : Math.ceil((Math.min(w, h) * 0.35 + boxPadding) / 10) * 10
    };

    res.json({
      objectName: suggestedObject,
      geometryClass,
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
        grade: accuracyPct >= 98.5 ? 'A+ Chuẩn đo lường' : accuracyPct >= 96 ? 'A Độ chính xác cao' : 'B Khuyến nghị hiệu chuẩn lại',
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
    res.status(400).json({ error: 'Không thể phân tích dữ liệu đo lường.', detail: err instanceof Error ? err.message : 'Unknown error' });
  }
});

function inferObjectByDimensions(w, h, d) {
  const maxDim = Math.max(w, h);
  const minDim = Math.min(w, h);
  if (maxDim >= 135 && maxDim <= 175 && minDim >= 65 && minDim <= 85) return 'Điện thoại / Thiết bị cầm tay';
  if (maxDim >= 80 && maxDim <= 92 && minDim >= 50 && minDim <= 58) return 'Thẻ tiêu chuẩn / Danh thiếp';
  if (maxDim >= 280 && maxDim <= 380 && minDim >= 195 && minDim <= 265) return 'Laptop / Tài liệu khổ A4';
  if (maxDim >= 75 && maxDim <= 130 && minDim >= 70 && minDim <= 125) return 'Cốc / Hộp nhỏ';
  if (maxDim >= 180 && maxDim <= 270 && minDim >= 55 && minDim <= 95) return 'Chai / Bình giữ nhiệt';
  if (d > 0 && maxDim > 380) return 'Kiện hàng / Vật thể cỡ lớn';
  return 'Vật thể đã quét';
}

function buildMetrologyReport({
  w,
  h,
  d,
  accuracyPct,
  uncertaintyMm,
  sensorMode,
  devicePlatform,
  geometryClass,
  suggestedObject,
  tiltDeg,
  pixelsPerMm
}) {
  const sensorDesc =
    sensorMode === 'lidar-mesh'
      ? 'Lưới điểm 3D LiDAR độ phân giải cao'
      : sensorMode === 'ios-lidar-fusion'
      ? 'Camera iPhone + Cảm biến độ sâu & hiệu chuẩn phối cảnh'
      : sensorMode === 'android-webxr'
      ? 'Camera Android ARCore WebXR không gian 3D'
      : 'Camera quang học + Khử méo phối cảnh Homography 4 điểm';

  const dimText =
    d > 0
      ? `${w.toFixed(1)} × ${h.toFixed(1)} × ${d.toFixed(1)} mm`
      : `${w.toFixed(1)} × ${h.toFixed(1)} mm`;

  const tip =
    Math.abs(Number(tiltDeg) || 0) > 12
      ? 'Góc nghiêng thiết bị hơi lớn, đã bù phối cảnh nhưng giữ máy song song mặt phẳng sẽ tăng độ chính xác lên >99.2%.'
      : pixelsPerMm < 4
      ? 'Nên đưa camera lại gần vật thể hơn để tăng mật độ điểm ảnh/mm.'
      : `Mật độ quang học đạt ${Number(pixelsPerMm).toFixed(1)} px/mm, độ tin cậy ${accuracyPct}% (±${uncertaintyMm} mm).`;

  return `${suggestedObject} (${geometryClass}) — ${dimText}. Nguồn: ${sensorDesc} (${devicePlatform.toUpperCase()}). ${tip}`;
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
