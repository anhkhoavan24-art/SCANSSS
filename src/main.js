import './styles.css';
import { detectDeviceProfile } from './engine/deviceProfiler.js';
import { formatDimension } from './engine/homography.js';
import {
  autoDetectObjectBounds,
  buildEdgeMapFromCanvas,
  createScanThumbnail,
  renderEdgeScanOverlay
} from './engine/visionEngine.js';
import { parse3DMeshFile } from './engine/meshAnalyzer.js';
import { WebXRScanner } from './engine/webxrScanner.js';
import { OBJECTS_3D, Scene3DSimulator } from './engine/scene3dSimulator.js';
import { Scanner3DOverlayController } from './ui/scanner3dOverlay.js';
import { Viewer3DController } from './ui/viewer3d.js';
import {
  deleteScanFromCloud,
  getStandaloneUrl,
  isEmbeddedIframe,
  observeAuth,
  saveCalibrationToCloud,
  saveScanToCloud,
  signInWithGoogle,
  signOutUser,
  subscribeUserCalibration,
  subscribeUserScans
} from './firebase.js';

// ============================================================================
// Simplified, Effortless 3D Scanner State
// ============================================================================
const state = {
  activeTab: 'scan',     // 'scan' | 'analyze' | 'vault'
  scanMode: 'sim3d',     // 'sim3d' | 'camera3d' | 'ar3d'
  unit: 'cm',            // Default cm — super natural for everyday 3D objects!
  shape: 'box',          // 'box' | 'cylinder'
  device: null,

  // Camera & Sensors
  cameraStream: null,
  cameraActive: false,
  capturedFreeze: false,
  torchOn: false,
  torchSupported: false,
  showEdgeOverlay: false,
  imuEnabled: false,
  tiltDeg: 0,

  // Scale Calibration (effortless distance slider OR optional 2-point 99% ruler)
  distanceCm: 45,
  refBarActive: false,
  refBarMm: 85.6,
  scaleCorrectionFactor: 1.0,
  edgeMap: null,

  // Latest Live 3D Measurement
  live3D: {
    objectName: OBJECTS_3D[0].name,
    shape: OBJECTS_3D[0].shape,
    widthMm: OBJECTS_3D[0].widthMm,
    heightMm: OBJECTS_3D[0].heightMm,
    depthMm: OBJECTS_3D[0].depthMm,
    areaCm2: 585.8,
    volumeCm3: 924.7,
    accuracyPct: 99.4,
    reprojectionErrorPct: 0.22,
    pixelsPerMm: 14,
    sensorMode: 'demo-lab',
    lidarPoints: null
  },

  // Active Analyzed Scan
  currentScan: {
    objectName: '',
    category: 'Khối 3D',
    shape: 'box',
    widthMm: 0,
    heightMm: 0,
    depthMm: 0,
    areaCm2: 0,
    volumeCm3: 0,
    diagonalMm: 0,
    accuracyPct: 0,
    uncertaintyMm: 0,
    grade: '',
    errorBreakdown: null,
    packagingBox: null,
    aiSummary: '',
    visionEngine: '',
    notes: '',
    sensorMode: 'demo-lab',
    referenceType: 'optical-3d',
    thumbnailDataUrl: '',
    lidarPoints: null,
    lidarVertexCount: 0
  },

  // Auth & Cloud Sync
  user: null,
  cloudScans: [],
  unsubScans: null,
  unsubCal: null,
  xrActive: false
};

let sim3d = null;
let overlay3d = null;
let viewer3d = null;
let xrScanner = null;
let toastTimer = null;

// ============================================================================
// Render Clean, Zero-Clutter Mobile 3D Shell
// ============================================================================
function renderShell() {
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="mobile-shell" id="mobileShell">
      <header class="top-bar">
        <div class="brand-lockup">
          <img src="/icon.svg" alt="SCANSSS" class="brand-mark" />
          <div style="min-width:0">
            <h1 class="brand-title">SCANSSS 3D</h1>
            <div class="brand-sub" id="deviceSubLabel">Đang kiểm tra cảm biến...</div>
          </div>
        </div>
        <div class="top-actions">
          <div class="unit-switch" role="group" aria-label="Đơn vị đo">
            <button class="unit-btn" data-unit="mm" id="unitMm">mm</button>
            <button class="unit-btn active" data-unit="cm" id="unitCm">cm</button>
            <button class="unit-btn" data-unit="in" id="unitIn">in</button>
          </div>
          <button class="icon-chip" id="btnSensorDiag" title="Thông tin Camera & LiDAR" aria-label="Chẩn đoán cảm biến">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <circle cx="12" cy="12" r="9"/><path d="M12 8v4m0 4h.01"/>
            </svg>
          </button>
        </div>
      </header>

      <div class="toast" id="toastBar" role="status" aria-live="polite"></div>

      <main class="main-stage">
        <!-- ================= TAB 1: EFFORTLESS 3D SCANNER ================= -->
        <section class="tab-panel scanner-panel active" id="panelScan" aria-label="Máy quét đo vật thể 3D">
          <div class="viewfinder-wrap" id="viewfinderWrap">
            <!-- Mode 1: Interactive 3D Object Simulator Canvas -->
            <canvas id="sim3dCanvas" class="sim3d-canvas"></canvas>

            <!-- Mode 2: Live Camera + Frozen Photo + Live 3D Bounding Box Overlay -->
            <video id="cameraVideo" class="camera-video hidden" playsinline autoplay muted></video>
            <canvas id="captureCanvas" class="capture-canvas hidden"></canvas>
            <canvas id="edgeOverlayCanvas" class="edge-overlay-canvas hidden"></canvas>
            <canvas id="overlay3dCanvas" class="measure-overlay-canvas hidden"></canvas>

            <!-- Mode 3: AR / LiDAR Hub Overlay -->
            <div class="camera-standby hidden" id="arHubView">
              <div class="standby-reticle" style="color:var(--accent-cyan)">
                <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
                  <path d="M12 2 2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>
                </svg>
              </div>
              <h2 class="standby-title">Quét không gian 3D &amp; LiDAR</h2>
              <p class="standby-desc" id="arHubDesc">
                Trên Android (ARCore): chạm trực tiếp các góc vật thể ngoài đời thực để đo 3D. Trên iPhone Pro: nạp file quét LiDAR (.PLY/.OBJ/.STL) để đo kích thước khối 3D chuẩn 99.5%.
              </p>
              <div class="standby-actions">
                <button class="btn btn-cyan" id="btnLaunchWebXR">Bắt đầu quét AR 3D trực tiếp</button>
                <button class="btn btn-secondary" id="btnImportLidarFromAR">Nhập file 3D LiDAR (.PLY / .OBJ / .STL)</button>
                <button class="btn btn-ghost btn-sm" id="btnFallbackToCam3D">Dùng Camera 3D ngay</button>
              </div>
            </div>

            <!-- Compact Top HUD -->
            <div class="hud-top">
              <button class="hud-pill" id="hudModeBadge" type="button">
                <span class="status-dot cyan" id="hudDot"></span>
                <span id="hudModeText">Mô phỏng LiDAR 3D • Xoay 360°</span>
              </button>
              <button class="hud-pill level-pill hidden" id="hudLevelPill" type="button">
                <span id="hudLevelText">IMU: Bật</span>
              </button>
            </div>

            <!-- Floating Live 3D Dimension Bar -->
            <div class="live-readout-bar" id="liveReadoutBar">
              <div class="readout-metrics">
                <div class="metric-pair">
                  <span class="metric-label" id="liveAxis1Label">Đường kính</span>
                  <span class="metric-val laser" id="liveWVal">--</span>
                </div>
                <div class="metric-pair">
                  <span class="metric-label">Cao</span>
                  <span class="metric-val ok" id="liveHVal">--</span>
                </div>
                <div class="metric-pair" id="liveDepthPair">
                  <span class="metric-label">Sâu 3D</span>
                  <span class="metric-val cyan" id="liveDVal">--</span>
                </div>
                <div class="metric-pair">
                  <span class="metric-label">Thể tích</span>
                  <span class="metric-val" id="liveVolVal">--</span>
                </div>
              </div>
              <button class="btn btn-primary btn-sm" id="btnQuickAnalyze" style="padding:8px 11px;font-size:11.5px">
                AI 3D →
              </button>
            </div>
          </div>

          <!-- Clean, Thumb-Friendly Control Dock -->
          <div class="scanner-dock">
            <!-- 3 Simple Mode Switcher Pills -->
            <div class="mode-pills" role="tablist" aria-label="Chế độ quét 3D">
              <button class="mode-pill active" data-mode="sim3d" id="modeSim3d">Mô phỏng 3D</button>
              <button class="mode-pill" data-mode="camera3d" id="modeCamera3d">Camera 3D</button>
              <button class="mode-pill" data-mode="ar3d" id="modeAr3d">AR / LiDAR</button>
            </div>

            <!-- Controls for Mode 1: 3D Simulator -->
            <div class="dock-subpanel" id="dockSim3d">
              <div class="obj-chips" id="simObjectChips">
                ${OBJECTS_3D.map(
                  (o, idx) =>
                    `<button class="obj-chip ${idx === 0 ? 'active' : ''}" data-obj-idx="${idx}">${o.name.split(' ').slice(0, 2).join(' ')}</button>`
                ).join('')}
              </div>
              <div class="dock-row">
                <div class="slider-row" style="flex:1">
                  <span class="mono" style="font-size:11px;color:var(--text-secondary);white-space:nowrap">Cỡ vật</span>
                  <input type="range" id="simScaleSlider" min="0.5" max="1.8" step="0.05" value="1.0" />
                  <span class="mono" style="font-size:11px;color:var(--accent-cyan);width:36px;text-align:right" id="simScaleText">1.0×</span>
                </div>
                <button class="btn btn-secondary btn-sm" id="btnRescanLaser">Quét tia 3D</button>
              </div>
            </div>

            <!-- Controls for Mode 2: Live Camera 3D -->
            <div class="dock-subpanel hidden" id="dockCamera3d">
              <!-- Shape + Quick 99% Ruler Toggle -->
              <div class="dock-row">
                <div class="shape-toggle">
                  <button class="chip-toggle laser-active" id="btnShapeBox">Khối hộp 3D</button>
                  <button class="chip-toggle" id="btnShapeCyl">Hình trụ 3D</button>
                </div>
                <button class="chip-toggle" id="btnToggleRefBar" title="Bật thước 2 điểm để khóa chuẩn 99%">Chuẩn 99%</button>
              </div>

              <!-- Distance Slider (Default — Zero Card Needed) OR 2-Point Ruler Preset -->
              <div class="slider-row" id="distanceControlRow">
                <span class="mono" style="font-size:11px;color:var(--text-secondary);white-space:nowrap">Cách vật</span>
                <input type="range" id="distanceSlider" min="15" max="180" step="1" value="45" />
                <span class="mono" style="font-size:12px;font-weight:700;color:var(--accent-laser);width:48px;text-align:right" id="distanceLabel">45 cm</span>
              </div>

              <div class="dock-row hidden" id="refBarControlRow">
                <select id="refBarPreset" class="select-compact" style="flex:1">
                  <option value="85.6">Thước xanh = Cạnh thẻ ATM (8.56 cm)</option>
                  <option value="152">Thước xanh = Tờ 500.000₫ (15.2 cm)</option>
                  <option value="210">Thước xanh = Ngang giấy A4 (21.0 cm)</option>
                  <option value="115">Thước xanh = Lon nước 330ml (11.5 cm)</option>
                  <option value="100">Thước xanh = Mẫu 10.0 cm</option>
                </select>
                <input type="number" id="refBarCustomCm" class="field-input mono" style="width:74px;padding:7px 8px;font-size:12px" step="0.1" min="1" max="500" value="8.56" aria-label="Độ dài thước chuẩn (cm)" />
              </div>

              <!-- Big Thumb Shutter Row -->
              <div class="shutter-row">
                <div class="shutter-side">
                  <button class="action-mini" id="btnUploadPhoto">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>
                    <span>Ảnh</span>
                  </button>
                  <button class="action-mini" id="btnTorch">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/></svg>
                    <span>Đèn</span>
                  </button>
                </div>

                <button class="shutter-btn" id="btnShutter3D" aria-label="Chụp khóa khung 3D">
                  <span class="shutter-core"></span>
                </button>

                <div class="shutter-side right">
                  <button class="action-mini" id="btnToggleEdges">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/></svg>
                    <span>Biên AI</span>
                  </button>
                  <button class="action-mini primary-tint" id="btnAutoFit3D">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/></svg>
                    <span>Tự khớp</span>
                  </button>
                </div>
              </div>
            </div>

            <!-- Controls for Mode 3: AR / LiDAR -->
            <div class="dock-subpanel hidden" id="dockAr3d">
              <div class="card-sub" style="text-align:center;font-size:11.5px">
                Chọn <strong>Quét AR 3D</strong> (Android ARCore) hoặc <strong>Nhập file 3D LiDAR</strong> (iPhone Pro) ở khung phía trên.
              </div>
            </div>
          </div>

          <input type="file" id="galleryInput" accept="image/*" class="hidden" />
          <input type="file" id="meshFileInput" accept=".ply,.obj,.stl" class="hidden" />
        </section>

        <!-- ================= TAB 2: 3D MODEL & AI REPORT ================= -->
        <section class="tab-panel" id="panelAnalyze" aria-label="Mô hình 3D và Phân tích AI">
          <div class="panel-scroll">
            <div class="section-card">
              <div class="card-head">
                <div>
                  <h2 class="card-title" id="analyzeTitle">Mô hình 3D &amp; Phân tích AI</h2>
                  <p class="card-sub" id="analyzeEngineTag">Bấm “AI 3D →” ở màn hình quét để tạo báo cáo chi tiết.</p>
                </div>
                <span class="grade-badge" id="analyzeGradeBadge">--%</span>
              </div>

              <!-- Interactive Rotatable Shaded 3D Solid Model -->
              <div class="viewer-3d-box" style="height:230px">
                <canvas id="viewer3dCanvas" class="viewer-3d-canvas"></canvas>
                <span class="viewer-3d-hint">Vuốt để xoay 360°</span>
              </div>

              <div class="spec-grid">
                <div class="spec-cell">
                  <span class="spec-k" id="specWLabel">Rộng (W)</span>
                  <span class="spec-v accent" id="resWidth">--</span>
                </div>
                <div class="spec-cell">
                  <span class="spec-k">Cao (H)</span>
                  <span class="spec-v" id="resHeight">--</span>
                </div>
                <div class="spec-cell">
                  <span class="spec-k">Sâu 3D (D)</span>
                  <span class="spec-v cyan" id="resDepth">--</span>
                </div>
                <div class="spec-cell">
                  <span class="spec-k">Đường chéo 3D</span>
                  <span class="spec-v" id="resDiag">--</span>
                </div>
                <div class="spec-cell">
                  <span class="spec-k">Diện tích mặt</span>
                  <span class="spec-v" id="resArea">--</span>
                </div>
                <div class="spec-cell">
                  <span class="spec-k">Thể tích 3D</span>
                  <span class="spec-v" id="resVol">--</span>
                </div>
              </div>

              <div class="ai-summary-box" id="aiSummaryText">
                Bấm “AI 3D →” từ tab Quét 3D để xem đánh giá sai số, thể tích thực và hộp đóng gói đề xuất.
              </div>

              <div class="budget-list" id="errorBudgetList"></div>

              <div class="pack-row">
                <span style="color:var(--text-secondary)">Hộp đóng gói (+2 cm đệm)</span>
                <span class="mono" style="font-weight:700;color:var(--text-primary)" id="packagingBoxText">--</span>
              </div>
            </div>

            <div class="section-card">
              <div class="card-head">
                <h3 class="card-title">Lưu kết quả &amp; Xuất bản vẽ</h3>
                <button class="chip-toggle" id="btnImportLidarMesh" type="button">+ Nhập LiDAR 3D</button>
              </div>
              <div class="field-group">
                <label class="field-label" for="scanNameInput">Tên vật thể</label>
                <input type="text" id="scanNameInput" class="field-input" maxlength="120" placeholder="VD: Bình giữ nhiệt, Hộp loa, Thùng hàng..." />
              </div>
              <div class="field-group">
                <label class="field-label" for="scanNotesInput">Ghi chú</label>
                <input type="text" id="scanNotesInput" class="field-input" maxlength="500" placeholder="Ghi chú vật liệu, trọng lượng, lô hàng..." />
              </div>

              <div id="analyzeAuthFallback" class="auth-fallback-banner hidden"></div>

              <button class="btn btn-primary" id="btnSaveScanCloud">Lưu bản đo 3D lên Đám mây</button>
              <div class="row-2">
                <button class="btn btn-secondary btn-sm" id="btnExportPNG">Tải ảnh 3D PNG</button>
                <button class="btn btn-secondary btn-sm" id="btnExportJSON">Xuất file JSON</button>
              </div>
            </div>
          </div>
        </section>

        <!-- ================= TAB 3: CLOUD VAULT & CALIBRATION ================= -->
        <section class="tab-panel" id="panelVault" aria-label="Lịch sử đo và Hiệu chuẩn máy">
          <div class="panel-scroll">
            <div class="section-card">
              <div class="card-head">
                <div>
                  <h2 class="card-title" id="authTitle">Đồng bộ lịch sử 3D</h2>
                  <p class="card-sub" id="authSubtitle">Đăng nhập Google để lưu không giới hạn các lần quét 3D và thông số hiệu chuẩn máy.</p>
                </div>
                <button class="btn btn-primary btn-sm" id="btnAuthAction">Đăng nhập Google</button>
              </div>
              <div id="vaultAuthFallback" class="auth-fallback-banner hidden"></div>
            </div>

            <div class="section-card">
              <div class="card-head">
                <div>
                  <h3 class="card-title">Tinh chỉnh ống kính điện thoại</h3>
                  <p class="card-sub">Bù sai số tiêu cự riêng cho camera máy của bạn để tăng độ chính xác 3D.</p>
                </div>
                <span class="mono" style="font-size:13px;font-weight:700;color:var(--accent-cyan)" id="calFactorLabel">1.000×</span>
              </div>
              <div class="slider-row">
                <span class="mono" style="font-size:11px;color:var(--text-muted)">0.95×</span>
                <input type="range" id="calFactorSlider" min="0.95" max="1.05" step="0.001" value="1.000" />
                <span class="mono" style="font-size:11px;color:var(--text-muted)">1.05×</span>
              </div>
              <div class="row-2">
                <button class="btn btn-ghost btn-sm" id="btnResetCal">Đặt lại 1.000×</button>
                <button class="btn btn-cyan btn-sm" id="btnSaveCalCloud">Lưu hiệu chuẩn</button>
              </div>
            </div>

            <div class="section-card">
              <div class="card-head">
                <h3 class="card-title">Lịch sử đã lưu (<span id="scanCountBadge">0</span>)</h3>
                <button class="chip-toggle" id="btnNewScanFromVault">+ Quét mới</button>
              </div>
              <div class="scan-list" id="savedScansList">
                <p class="card-sub">Đăng nhập và bấm “Lưu bản đo 3D lên Đám mây” để xem lịch sử tại đây.</p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <!-- Bottom Navigation -->
      <nav class="bottom-nav" aria-label="Điều hướng chính">
        <button class="nav-item active" data-tab="scan" id="navScan">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <path d="M12 2 2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>
          </svg>
          <span>Quét 3D</span>
        </button>
        <button class="nav-item" data-tab="analyze" id="navAnalyze">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 16v-5m4 5V8m4 8v-3"/>
          </svg>
          <span>Kết quả AI</span>
        </button>
        <button class="nav-item" data-tab="vault" id="navVault">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <path d="M4 6h16M4 12h16M4 18h10"/>
          </svg>
          <span>Lịch sử</span>
        </button>
      </nav>

      <!-- Diagnostics Sheet -->
      <div class="sheet-backdrop" id="diagSheet" role="dialog" aria-modal="true" aria-label="Thông tin phần cứng cảm biến">
        <div class="sheet-panel">
          <div class="sheet-handle"></div>
          <div class="card-head">
            <h3 class="card-title">Trạng thái Camera, IMU &amp; LiDAR</h3>
            <button class="chip-toggle" id="btnCloseDiag">Đóng</button>
          </div>
          <div id="diagContent"></div>
          <div class="ai-summary-box" style="border-left-color:var(--accent-cyan)">
            <strong>Mẹo đo vật thể 3D siêu nhanh:</strong> Mở tab <em>Camera 3D</em> → chọn <em>Khối hộp</em> hoặc <em>Hình trụ</em> → kéo đúng 3 nút tròn <strong>R (Rộng), C (Cao), S (Sâu)</strong> ôm khít vật thể. Nếu cần chuẩn 99%, bấm <strong>Chuẩn 99%</strong> rồi kéo 2 đầu thước xanh ngang 1 cạnh đã biết (như thẻ ATM 8.56 cm).
          </div>
        </div>
      </div>

      <!-- Fullscreen WebXR AR Overlay -->
      <div class="xr-overlay" id="xrOverlay">
        <div class="xr-top">
          <div class="hud-pill" style="width:100%;justify-content:space-between">
            <span id="xrStatusText">Đang khởi động AR 3D...</span>
            <span class="mono" style="color:var(--accent-cyan)" id="xrDepthLabel">Depth: --</span>
          </div>
        </div>
        <div class="xr-reticle"></div>
        <div class="xr-bottom">
          <div class="live-readout-bar" style="position:static;margin-bottom:10px">
            <div class="readout-metrics">
              <div class="metric-pair"><span class="metric-label">Rộng</span><span class="metric-val laser" id="xrW">0 cm</span></div>
              <div class="metric-pair"><span class="metric-label">Sâu</span><span class="metric-val cyan" id="xrH">0 cm</span></div>
              <div class="metric-pair"><span class="metric-label">Cao</span><span class="metric-val ok" id="xrD">0 cm</span></div>
            </div>
            <span class="mono" style="font-size:11px;color:var(--text-secondary)" id="xrPtsCount">0/4 góc</span>
          </div>
          <div class="row-2" style="margin-bottom:8px">
            <button class="btn btn-secondary" id="btnXRUndo">Hoàn tác</button>
            <button class="btn btn-cyan" id="btnXRPlace">Chấm góc 3D (+)</button>
          </div>
          <div class="row-2">
            <button class="btn btn-danger btn-sm" id="btnXRCancel">Thoát AR</button>
            <button class="btn btn-primary btn-sm" id="btnXRFinish">Xem khối 3D &amp; AI</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

// ============================================================================
// Helpers & UI Updates
// ============================================================================
function showToast(msg, type = '') {
  const el = document.getElementById('toastBar');
  if (!el) return;
  el.textContent = msg;
  el.className = `toast show ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3000);
}

function escapeHtml(str) {
  return String(str || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function updateLiveBarUI() {
  const d = state.live3D;
  if (!d) return;
  const isCyl = d.shape === 'cylinder';
  document.getElementById('liveAxis1Label').textContent = isCyl ? 'Đường kính Ø' : 'Rộng';
  document.getElementById('liveWVal').textContent = formatDimension(d.widthMm, state.unit);
  document.getElementById('liveHVal').textContent = formatDimension(d.heightMm, state.unit);
  document.getElementById('liveDepthPair').classList.toggle('hidden', isCyl);
  document.getElementById('liveDVal').textContent = formatDimension(d.depthMm, state.unit);

  const volStr =
    d.volumeCm3 >= 1000
      ? `${(d.volumeCm3 / 1000).toFixed(2)} L`
      : `${Math.round(d.volumeCm3)} cm³`;
  document.getElementById('liveVolVal').textContent = volStr;
}

function switchTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach((n) => n.classList.remove('active'));
  if (tab === 'scan') {
    document.getElementById('panelScan').classList.add('active');
    document.getElementById('navScan').classList.add('active');
    if (state.scanMode === 'sim3d') sim3d?.render();
    if (state.scanMode === 'camera3d') overlay3d?.render();
  } else if (tab === 'analyze') {
    document.getElementById('panelAnalyze').classList.add('active');
    document.getElementById('navAnalyze').classList.add('active');
    setTimeout(() => viewer3d?.render(), 30);
  } else {
    document.getElementById('panelVault').classList.add('active');
    document.getElementById('navVault').classList.add('active');
  }
}

function setUnit(unit) {
  state.unit = unit;
  document.querySelectorAll('.unit-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.unit === unit);
  });
  sim3d?.setUnit(unit);
  overlay3d?.setConfig({ unit });
  updateLiveBarUI();
  updateAnalyzeUI();
  renderSavedScans();
}

// ============================================================================
// Mode Switching: Mô phỏng 3D | Camera 3D | AR / LiDAR
// ============================================================================
async function switchScanMode(mode) {
  state.scanMode = mode;
  document.querySelectorAll('.mode-pill').forEach((p) => {
    p.classList.toggle('active', p.dataset.mode === mode);
  });

  document.getElementById('dockSim3d').classList.toggle('hidden', mode !== 'sim3d');
  document.getElementById('dockCamera3d').classList.toggle('hidden', mode !== 'camera3d');
  document.getElementById('dockAr3d').classList.toggle('hidden', mode !== 'ar3d');

  const simCanvas = document.getElementById('sim3dCanvas');
  const video = document.getElementById('cameraVideo');
  const capCanvas = document.getElementById('captureCanvas');
  const edgeCanvas = document.getElementById('edgeOverlayCanvas');
  const ovCanvas = document.getElementById('overlay3dCanvas');
  const arHub = document.getElementById('arHubView');
  const liveBar = document.getElementById('liveReadoutBar');
  const levelPill = document.getElementById('hudLevelPill');

  if (mode === 'sim3d') {
    stopCameraStream();
    simCanvas.classList.remove('hidden');
    video.classList.add('hidden');
    capCanvas.classList.add('hidden');
    edgeCanvas.classList.add('hidden');
    ovCanvas.classList.add('hidden');
    arHub.classList.add('hidden');
    liveBar.classList.remove('hidden');
    levelPill.classList.add('hidden');

    document.getElementById('hudModeText').textContent = 'Mô phỏng LiDAR 3D • Vuốt xoay 360°';
    const obj = sim3d.getCurrentObject();
    syncSimObjectToLive(obj);
    sim3d.render();
  } else if (mode === 'camera3d') {
    sim3d?.stop();
    simCanvas.classList.add('hidden');
    arHub.classList.add('hidden');
    ovCanvas.classList.remove('hidden');
    liveBar.classList.remove('hidden');
    levelPill.classList.remove('hidden');

    document.getElementById('hudModeText').textContent = state.capturedFreeze
      ? 'Ảnh đã khóa • Kéo R / C / S ôm vật 3D'
      : 'Camera 3D trực tiếp • Kéo R / C / S';

    if (!state.capturedFreeze && !state.cameraActive) {
      await startLiveCamera();
    } else if (state.capturedFreeze) {
      capCanvas.classList.remove('hidden');
      video.classList.add('hidden');
    }
    overlay3d.render();
    overlay3d.setConfig({
      shape: state.shape,
      unit: state.unit,
      distanceCm: state.distanceCm,
      refBarActive: state.refBarActive,
      refBarMm: state.refBarMm,
      scaleCorrectionFactor: state.scaleCorrectionFactor
    });
  } else {
    sim3d?.stop();
    stopCameraStream();
    simCanvas.classList.add('hidden');
    video.classList.add('hidden');
    capCanvas.classList.add('hidden');
    edgeCanvas.classList.add('hidden');
    ovCanvas.classList.add('hidden');
    arHub.classList.remove('hidden');
    liveBar.classList.add('hidden');
    levelPill.classList.add('hidden');
    document.getElementById('hudModeText').textContent = state.device?.hasWebXRAR
      ? 'ARCore WebXR 3D Sẵn sàng'
      : 'LiDAR 3D Mesh / AR';
  }
}

function syncSimObjectToLive(obj, cloud = null) {
  const isCyl = obj.shape === 'cylinder';
  const r = obj.widthMm * 0.5;
  const vol = isCyl
    ? (Math.PI * r * r * obj.heightMm) / 1000
    : (obj.widthMm * obj.heightMm * obj.depthMm) / 1000;
  const area = isCyl
    ? (2 * Math.PI * r * obj.heightMm + 2 * Math.PI * r * r) / 100
    : (2 * (obj.widthMm * obj.heightMm + obj.widthMm * obj.depthMm + obj.heightMm * obj.depthMm)) / 100;

  state.live3D = {
    objectName: obj.name,
    shape: obj.shape,
    widthMm: obj.widthMm,
    heightMm: obj.heightMm,
    depthMm: obj.depthMm,
    areaCm2: Number(area.toFixed(1)),
    volumeCm3: Number(vol.toFixed(1)),
    accuracyPct: 99.4,
    reprojectionErrorPct: 0.22,
    pixelsPerMm: 16,
    sensorMode: 'demo-lab',
    lidarPoints: cloud || sim3d?.lidarCloud || null
  };
  updateLiveBarUI();
}

// ============================================================================
// Camera 3D Live Stream, Freeze, Photo & Auto-Fit
// ============================================================================
async function enableIMUSensor(fromTap = false) {
  if (!state.device?.hasIMU) return;
  try {
    if (typeof window.DeviceOrientationEvent?.requestPermission === 'function') {
      if (!fromTap) {
        document.getElementById('hudLevelText').textContent = 'Chạm bật IMU';
        return;
      }
      const perm = await window.DeviceOrientationEvent.requestPermission();
      if (perm !== 'granted') return;
    }
    if (!state.imuEnabled) {
      state.imuEnabled = true;
      window.addEventListener('deviceorientation', (ev) => {
        if (ev.beta == null || ev.gamma == null) return;
        const pitch = Math.min(Math.abs(ev.beta), Math.abs(180 - Math.abs(ev.beta)));
        const roll = Math.abs(ev.gamma);
        state.tiltDeg = Number(Math.min(89, Math.hypot(pitch, roll)).toFixed(1));
        const pill = document.getElementById('hudLevelPill');
        const txt = document.getElementById('hudLevelText');
        if (!pill || !txt) return;
        pill.className = `hud-pill level-pill ${state.tiltDeg <= 8 ? 'flat' : 'tilted'}`;
        txt.textContent = `Góc ${state.tiltDeg.toFixed(0)}°`;
      });
    }
  } catch {
    // Silent fallback
  }
}

async function startLiveCamera() {
  enableIMUSensor(true);
  if (!navigator.mediaDevices?.getUserMedia) {
    showToast('Không thể mở camera trên thiết bị này — hãy chọn ảnh hoặc dùng Mô phỏng 3D.', 'err');
    return;
  }
  stopCameraStream();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1920 },
        height: { ideal: 1080 }
      }
    });
    state.cameraStream = stream;
    state.cameraActive = true;
    state.capturedFreeze = false;

    const video = document.getElementById('cameraVideo');
    video.srcObject = stream;
    await video.play();

    const track = stream.getVideoTracks()[0];
    const caps = track.getCapabilities ? track.getCapabilities() : {};
    state.torchSupported = Boolean(caps.torch);
    state.torchOn = false;

    video.classList.remove('hidden');
    document.getElementById('captureCanvas').classList.add('hidden');
    document.getElementById('edgeOverlayCanvas').classList.add('hidden');
    document.getElementById('btnShutter3D').classList.remove('captured');
    document.getElementById('hudModeText').textContent = 'Camera 3D trực tiếp • Kéo R / C / S';
  } catch {
    showToast('Chưa mở được camera (cấp quyền camera hoặc chọn nút Ảnh ở góc trái).', 'err');
  }
}

function stopCameraStream() {
  if (state.cameraStream) {
    state.cameraStream.getTracks().forEach((t) => t.stop());
    state.cameraStream = null;
  }
  state.cameraActive = false;
}

function toggleCameraShutter() {
  if (state.capturedFreeze) {
    // Unfreeze back to live camera
    state.capturedFreeze = false;
    state.edgeMap = null;
    startLiveCamera();
    return;
  }

  if (!state.cameraActive) {
    startLiveCamera();
    return;
  }

  // Freeze frame & auto-fit 3D bounding box to object edges!
  const video = document.getElementById('cameraVideo');
  const cap = document.getElementById('captureCanvas');
  const edgeCanvas = document.getElementById('edgeOverlayCanvas');
  const vw = video.videoWidth || 1280;
  const vh = video.videoHeight || 720;
  const scale = Math.min(1, 1400 / Math.max(vw, vh));
  cap.width = Math.round(vw * scale);
  cap.height = Math.round(vh * scale);
  cap.getContext('2d').drawImage(video, 0, 0, cap.width, cap.height);

  stopCameraStream();
  state.capturedFreeze = true;
  video.classList.add('hidden');
  cap.classList.remove('hidden');
  document.getElementById('btnShutter3D').classList.add('captured');
  document.getElementById('hudModeText').textContent = 'Đã chụp • Kéo R / C / S rồi bấm AI 3D →';

  state.edgeMap = buildEdgeMapFromCanvas(cap, 400);
  renderEdgeScanOverlay(state.edgeMap, edgeCanvas);
  edgeCanvas.classList.toggle('hidden', !state.showEdgeOverlay);

  const detected = autoDetectObjectBounds(state.edgeMap, null);
  overlay3d.setConfig({ edgeMap: state.edgeMap });
  if (detected) overlay3d.fitToDetectedQuad(detected);
  if (navigator.vibrate) navigator.vibrate(18);
  showToast('Đã khóa khung 3D lên vật thể! Tinh chỉnh R/C/S nếu cần rồi bấm AI 3D →', 'ok');
}

function loadPhotoIntoCamera3D(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      stopCameraStream();
      state.capturedFreeze = true;
      const cap = document.getElementById('captureCanvas');
      const edgeCanvas = document.getElementById('edgeOverlayCanvas');
      const scale = Math.min(1, 1400 / Math.max(img.width, img.height));
      cap.width = Math.max(240, Math.round(img.width * scale));
      cap.height = Math.max(240, Math.round(img.height * scale));
      cap.getContext('2d').drawImage(img, 0, 0, cap.width, cap.height);

      document.getElementById('cameraVideo').classList.add('hidden');
      cap.classList.remove('hidden');
      document.getElementById('btnShutter3D').classList.add('captured');
      document.getElementById('hudModeText').textContent = 'Ảnh đã nạp • Kéo R / C / S ôm vật 3D';

      state.edgeMap = buildEdgeMapFromCanvas(cap, 400);
      renderEdgeScanOverlay(state.edgeMap, edgeCanvas);
      edgeCanvas.classList.toggle('hidden', !state.showEdgeOverlay);

      const detected = autoDetectObjectBounds(state.edgeMap, null);
      overlay3d.setConfig({ edgeMap: state.edgeMap });
      if (detected) overlay3d.fitToDetectedQuad(detected);
      showToast('Đã nạp ảnh 3D! Kéo R / C / S khớp vật thể.', 'ok');
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

async function toggleTorch() {
  if (!state.cameraStream || !state.torchSupported) {
    showToast('Mở camera sau trên điện thoại để dùng đèn Flash.');
    return;
  }
  try {
    state.torchOn = !state.torchOn;
    await state.cameraStream.getVideoTracks()[0].applyConstraints({
      advanced: [{ torch: state.torchOn }]
    });
    document.getElementById('btnTorch').classList.toggle('primary-tint', state.torchOn);
  } catch {
    showToast('Trình duyệt không hỗ trợ bật đèn Flash.');
  }
}

// ============================================================================
// AI 3D Metrology Analysis
// ============================================================================
async function runAIAnalysis({ override = null, lidarPoints = null, lidarVertexCount = 0 } = {}) {
  const src = override || state.live3D;
  if (!src || !src.widthMm || !src.heightMm) {
    showToast('Chưa có kích thước 3D để phân tích.', 'err');
    return;
  }

  const btn = document.getElementById('btnQuickAnalyze');
  if (btn) btn.textContent = '...';

  // Capture crisp preview thumbnail
  let thumb = '';
  if (!override) {
    if (state.scanMode === 'sim3d') {
      thumb = createScanThumbnail(document.getElementById('sim3dCanvas'), 320);
    } else if (state.capturedFreeze) {
      thumb = createScanThumbnail(document.getElementById('captureCanvas'), 320);
    } else if (state.cameraActive) {
      const video = document.getElementById('cameraVideo');
      const tmp = document.createElement('canvas');
      tmp.width = 480;
      tmp.height = 640;
      tmp.getContext('2d').drawImage(video, 0, 0, tmp.width, tmp.height);
      thumb = createScanThumbnail(tmp, 320);
    }
  }

  const sensorMode =
    src.sensorMode ||
    (state.scanMode === 'sim3d'
      ? 'demo-lab'
      : state.device?.likelyLidarIPhone
      ? 'ios-lidar-fusion'
      : 'camera-homography');

  try {
    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        widthMm: src.widthMm,
        heightMm: src.heightMm,
        depthMm: src.depthMm,
        shape: src.shape || state.shape,
        sensorMode,
        devicePlatform: state.device?.platform || 'android',
        referenceType: state.refBarActive ? 'ruler-99' : sensorMode === 'lidar-mesh' ? 'lidar-3d' : 'optical-3d',
        reprojectionErrorPct: src.reprojectionErrorPct ?? 0.3,
        pixelsPerMm: src.pixelsPerMm ?? 12,
        tiltDeg: state.tiltDeg || 0,
        edgeContrast: state.edgeMap?.contrastScore ?? 0.88,
        detectedLabel: src.objectName || '',
        imageBase64: thumb
      })
    });
    if (!res.ok) throw new Error('Không thể kết nối máy chủ phân tích AI.');
    const data = await res.json();

    state.currentScan = {
      objectName: src.objectName || data.objectName,
      category: data.geometryClass,
      shape: data.shape || src.shape || 'box',
      widthMm: data.metrics.widthMm,
      heightMm: data.metrics.heightMm,
      depthMm: data.metrics.depthMm,
      diagonalMm: data.metrics.diagonalMm,
      areaCm2: data.metrics.areaCm2,
      volumeCm3: src.volumeCm3 && sensorMode === 'lidar-mesh' ? src.volumeCm3 : data.metrics.volumeCm3,
      accuracyPct: data.confidence.accuracyPct,
      uncertaintyMm: data.confidence.uncertaintyMm,
      grade: data.confidence.grade,
      errorBreakdown: data.confidence.errorBreakdown,
      packagingBox: data.packagingBox,
      visionEngine: data.visionEngine,
      aiSummary: data.aiSummary,
      notes: '',
      sensorMode,
      referenceType: state.refBarActive ? 'Thước chuẩn 99%' : sensorMode === 'lidar-mesh' ? 'LiDAR 3D Mesh' : 'Quang học 3D',
      thumbnailDataUrl: thumb,
      lidarPoints: lidarPoints || src.lidarPoints || null,
      lidarVertexCount: lidarVertexCount || (src.lidarPoints ? src.lidarPoints.length : 0)
    };

    document.getElementById('scanNameInput').value = state.currentScan.objectName;
    updateAnalyzeUI();
    switchTab('analyze');
    showToast(`Phân tích AI 3D hoàn tất (${data.confidence.accuracyPct}%)`, 'ok');
  } catch (err) {
    showToast(err.message || 'Lỗi phân tích AI 3D.', 'err');
  } finally {
    if (btn) btn.textContent = 'AI 3D →';
  }
}

function updateAnalyzeUI() {
  const s = state.currentScan;
  if (!s.widthMm) return;

  const isCyl = s.shape === 'cylinder';
  document.getElementById('analyzeTitle').textContent = s.objectName || 'Vật thể 3D';
  const ptsTxt = s.lidarVertexCount ? ` • ${s.lidarVertexCount.toLocaleString('vi-VN')} điểm 3D` : '';
  document.getElementById('analyzeEngineTag').textContent = `${s.visionEngine || 'SCANSSS 3D AI'} • ${s.grade}${ptsTxt}`;

  const badge = document.getElementById('analyzeGradeBadge');
  badge.textContent = `${s.accuracyPct.toFixed(1)}% ±${s.uncertaintyMm}mm`;
  badge.className = `grade-badge ${s.accuracyPct < 97 ? 'warn' : ''}`;

  document.getElementById('specWLabel').textContent = isCyl ? 'Đường kính (Ø)' : 'Rộng (W)';
  document.getElementById('resWidth').textContent = formatDimension(s.widthMm, state.unit);
  document.getElementById('resHeight').textContent = formatDimension(s.heightMm, state.unit);
  document.getElementById('resDepth').textContent = formatDimension(s.depthMm, state.unit);
  document.getElementById('resDiag').textContent = formatDimension(s.diagonalMm, state.unit);
  document.getElementById('resArea').textContent = `${s.areaCm2} cm²`;
  document.getElementById('resVol').textContent =
    s.volumeCm3 >= 1000 ? `${(s.volumeCm3 / 1000).toFixed(2)} L` : `${s.volumeCm3} cm³`;

  document.getElementById('aiSummaryText').textContent = s.aiSummary;

  if (s.packagingBox) {
    document.getElementById('packagingBoxText').textContent = `${(s.packagingBox.widthMm / 10).toFixed(1)} × ${(s.packagingBox.heightMm / 10).toFixed(1)} × ${(s.packagingBox.depthMm / 10).toFixed(1)} cm`;
  }

  const budgetEl = document.getElementById('errorBudgetList');
  if (s.errorBreakdown) {
    const rows = [
      { label: 'Sai số phối cảnh 3D', val: s.errorBreakdown.projectivePct },
      { label: 'Sai số điểm ảnh', val: s.errorBreakdown.quantizationPct },
      { label: 'Sai số góc nghiêng IMU', val: s.errorBreakdown.tiltPct },
      { label: 'Độ nét biên vật thể', val: s.errorBreakdown.edgeContrastPct }
    ];
    budgetEl.innerHTML = rows
      .map(
        (r) => `
          <div class="budget-item">
            <div class="budget-row">
              <span>${r.label}</span>
              <span class="mono">±${r.val.toFixed(2)}%</span>
            </div>
            <div class="budget-track">
              <div class="budget-fill ${r.val < 0.6 ? 'ok' : ''}" style="width:${Math.min(100, Math.max(5, r.val * 28))}%"></div>
            </div>
          </div>
        `
      )
      .join('');
  }

  viewer3d?.update({
    widthMm: s.widthMm,
    heightMm: s.heightMm,
    depthMm: s.depthMm,
    shape: s.shape,
    unit: state.unit,
    points: s.lidarPoints
  });
}

// ============================================================================
// WebXR AR 3D & LiDAR 3D Mesh Import
// ============================================================================
async function launchWebXRSession() {
  if (!state.device?.hasWebXRAR) {
    showToast(
      state.device?.isIOS
        ? 'Safari iOS không mở WebXR trực tiếp — hãy dùng Camera 3D hoặc Nhập file 3D LiDAR (.PLY/.OBJ/.STL).'
        : 'Trình duyệt chưa hỗ trợ WebXR AR — hãy chuyển sang Camera 3D!',
      'ok'
    );
    return;
  }

  stopCameraStream();
  const overlayEl = document.getElementById('xrOverlay');
  xrScanner = new WebXRScanner({
    overlayRoot: overlayEl,
    onStatus: (st) => {
      state.xrActive = st.active;
      overlayEl.classList.toggle('active', st.active);
      if (st.message) document.getElementById('xrStatusText').textContent = st.message;
      document.getElementById('xrDepthLabel').textContent = st.depthMeters
        ? `Depth: ${st.depthMeters.toFixed(2)}m`
        : 'AR 3D';
    },
    onPointsUpdate: (_pts, summary) => {
      document.getElementById('xrW').textContent = formatDimension(summary.widthMm, state.unit);
      document.getElementById('xrH').textContent = formatDimension(summary.heightMm, state.unit);
      document.getElementById('xrD').textContent = formatDimension(summary.depthMm, state.unit);
      document.getElementById('xrPtsCount').textContent = `${summary.pointCount}/4 góc`;
    },
    onComplete: (dims) => {
      runAIAnalysis({
        override: {
          objectName: 'Vật thể quét không gian AR 3D',
          shape: 'box',
          widthMm: dims.widthMm,
          heightMm: dims.depthMm || dims.heightMm,
          depthMm: dims.heightMm || dims.widthMm,
          reprojectionErrorPct: 0.42,
          pixelsPerMm: 14,
          sensorMode: state.device?.isIOS ? 'ios-lidar-fusion' : 'android-webxr'
        }
      });
    },
    onError: (err) => showToast(err.message || 'Lỗi AR 3D.', 'err')
  });

  try {
    await xrScanner.start();
  } catch (err) {
    overlayEl.classList.remove('active');
    showToast(err.message || 'Không thể bật WebXR AR.', 'err');
  }
}

async function handleLidarMeshUpload(file) {
  if (!file) return;
  try {
    showToast('Đang phân tích đám mây điểm 3D LiDAR...', 'ok');
    const parsed = await parse3DMeshFile(file, 'auto');
    await runAIAnalysis({
      override: {
        objectName: file.name.replace(/\.[^.]+$/, ''),
        shape: 'box',
        widthMm: parsed.widthMm,
        heightMm: parsed.heightMm,
        depthMm: parsed.depthMm,
        volumeCm3: parsed.volumeCm3,
        reprojectionErrorPct: 0.18,
        pixelsPerMm: 22,
        sensorMode: 'lidar-mesh'
      },
      lidarPoints: parsed.previewPoints,
      lidarVertexCount: parsed.vertexCount
    });
  } catch (err) {
    showToast(err.message || 'Không đọc được tệp 3D LiDAR.', 'err');
  }
}

// ============================================================================
// Diagnostics & Cloud Sync (Firebase Auth + Firestore)
// ============================================================================
function openDiagnosticsSheet() {
  const d = state.device;
  if (!d) return;
  const rows = [
    ['Thiết bị', d.deviceLabel],
    ['Camera HD/4K', d.hasCamera ? 'Sẵn sàng ✓' : 'Không hỗ trợ'],
    ['Cảm biến nghiêng IMU', d.hasIMU ? (state.imuEnabled ? `Đang bật (${state.tiltDeg}°)` : 'Sẵn sàng') : 'Không có'],
    ['WebXR ARCore 3D', d.hasWebXRAR ? 'Hỗ trợ trực tiếp ✓' : 'Dùng Camera 3D + File LiDAR'],
    ['LiDAR iPhone', d.lidarStatus]
  ];
  document.getElementById('diagContent').innerHTML = rows
    .map(
      ([k, v]) => `
        <div class="diag-row">
          <span style="color:var(--text-secondary);flex-shrink:0">${k}</span>
          <span style="text-align:right;font-weight:600;color:var(--text-primary)">${v}</span>
        </div>
      `
    )
    .join('');
  document.getElementById('diagSheet').classList.add('open');
}

function showAuthFallback(targetId, reasonMsg) {
  const el = document.getElementById(targetId);
  if (!el) return;
  el.innerHTML = `
    <span>${reasonMsg}</span>
    <a href="${getStandaloneUrl()}" target="_blank" rel="noopener noreferrer">Mở trình duyệt chính để đăng nhập Google →</a>
  `;
  el.classList.remove('hidden');
}

function hideAuthFallbacks() {
  document.getElementById('analyzeAuthFallback')?.classList.add('hidden');
  document.getElementById('vaultAuthFallback')?.classList.add('hidden');
}

async function handleSignIn(target = 'vaultAuthFallback') {
  if (isEmbeddedIframe()) {
    showAuthFallback(target, 'Trình duyệt nhúng chặn cửa sổ đăng nhập Google.');
  }
  try {
    await signInWithGoogle();
    hideAuthFallbacks();
    showToast('Đăng nhập Google thành công!', 'ok');
  } catch (err) {
    if (
      [
        'auth/popup-blocked',
        'auth/popup-closed-by-user',
        'auth/cancelled-popup-request',
        'auth/unauthorized-domain'
      ].includes(err?.code || '')
    ) {
      showAuthFallback(target, 'Hãy mở trang trực tiếp trong trình duyệt để đăng nhập.');
    }
    showToast(err?.message || 'Chưa hoàn tất đăng nhập Google.', 'err');
  }
}

async function handleSaveCurrentScan() {
  const s = state.currentScan;
  if (!s.widthMm || !s.heightMm) {
    showToast('Hãy bấm AI 3D trước khi lưu.', 'err');
    return;
  }
  const btn = document.getElementById('btnSaveScanCloud');
  btn.disabled = true;
  btn.textContent = 'Đang lưu...';
  try {
    const saved = await saveScanToCloud({
      ...s,
      objectName: document.getElementById('scanNameInput').value.trim() || s.objectName || 'Vật thể 3D',
      notes: document.getElementById('scanNotesInput').value.trim(),
      devicePlatform: state.device?.platform || 'android',
      unit: state.unit
    });
    if (saved) {
      hideAuthFallbacks();
      showToast('Đã lưu bản đo 3D lên Đám mây!', 'ok');
      switchTab('vault');
    }
  } catch (err) {
    if (isEmbeddedIframe() || (err?.code || '').startsWith('auth/')) {
      showAuthFallback('analyzeAuthFallback', 'Hãy mở trực tiếp trong trình duyệt để đăng nhập và lưu.');
    }
    showToast('Chưa lưu được — vui lòng đăng nhập Google trước.', 'err');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Lưu bản đo 3D lên Đám mây';
  }
}

async function handleSaveCalibration() {
  const btn = document.getElementById('btnSaveCalCloud');
  btn.disabled = true;
  btn.textContent = 'Đang lưu...';
  try {
    await saveCalibrationToCloud({
      deviceLabel: state.device?.deviceLabel || 'Mobile 3D Scanner',
      platform: state.device?.platform || 'android',
      hasLidar: Boolean(state.device?.likelyLidarIPhone || state.device?.hasWebXRAR),
      scaleCorrectionFactor: state.scaleCorrectionFactor,
      defaultReference: state.refBarActive ? 'ruler-99' : 'optical-3d',
      preferredUnit: state.unit
    });
    hideAuthFallbacks();
    showToast('Đã lưu hồ sơ hiệu chuẩn ống kính!', 'ok');
  } catch {
    if (isEmbeddedIframe()) {
      showAuthFallback('vaultAuthFallback', 'Mở trong trình duyệt chính để đăng nhập và lưu hiệu chuẩn.');
    }
    showToast('Cần đăng nhập Google để lưu hiệu chuẩn.', 'err');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Lưu hiệu chuẩn';
  }
}

function renderSavedScans() {
  const listEl = document.getElementById('savedScansList');
  document.getElementById('scanCountBadge').textContent = String(state.cloudScans.length);

  if (!state.user) {
    listEl.innerHTML = `<p class="card-sub">Đăng nhập Google phía trên để đồng bộ lịch sử các lần đo 3D.</p>`;
    return;
  }
  if (!state.cloudScans.length) {
    listEl.innerHTML = `<p class="card-sub">Chưa có bản đo nào. Quét vật thể 3D và bấm lưu để xem tại đây.</p>`;
    return;
  }

  listEl.innerHTML = state.cloudScans
    .map((item) => {
      const dimsText = `${formatDimension(item.widthMm, state.unit)} × ${formatDimension(item.heightMm, state.unit)} × ${formatDimension(item.depthMm || 0, state.unit)}`;
      const dateStr = item.createdAt
        ? new Date(item.createdAt).toLocaleString('vi-VN', {
            hour: '2-digit',
            minute: '2-digit',
            day: '2-digit',
            month: '2-digit'
          })
        : '';
      const safeThumb =
        typeof item.thumbnailDataUrl === 'string' &&
        /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(item.thumbnailDataUrl)
          ? item.thumbnailDataUrl
          : '';
      const thumbHtml = safeThumb
        ? `<img class="scan-thumb" src="${safeThumb}" alt="${escapeHtml(item.objectName)}" />`
        : `<div class="scan-thumb-placeholder">3D</div>`;

      return `
        <div class="scan-item" data-scan-id="${escapeHtml(item.id)}">
          ${thumbHtml}
          <div class="scan-meta">
            <div class="scan-name">${escapeHtml(item.objectName)}</div>
            <div class="scan-dims">${dimsText}</div>
            <div class="scan-sub">${Number(item.accuracyPct || 98).toFixed(1)}% • ${item.volumeCm3 ? `${Math.round(item.volumeCm3)} cm³ • ` : ''}${dateStr}</div>
          </div>
          <button class="icon-chip btn-delete-scan" data-id="${escapeHtml(item.id)}" aria-label="Xóa bản đo">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14"/></svg>
          </button>
        </div>
      `;
    })
    .join('');

  listEl.querySelectorAll('.scan-item').forEach((row) => {
    row.addEventListener('click', (e) => {
      if (e.target.closest('.btn-delete-scan')) return;
      const found = state.cloudScans.find((s) => s.id === row.dataset.scanId);
      if (!found) return;
      state.currentScan = {
        ...state.currentScan,
        ...found,
        shape: (found.category || '').toLowerCase().includes('trụ') ? 'cylinder' : 'box',
        diagonalMm: Number(Math.hypot(found.widthMm, found.heightMm, found.depthMm || 0).toFixed(1)),
        grade: found.accuracyPct >= 98.5 ? 'A+ Chuẩn 3D' : 'A Chính xác cao',
        visionEngine: 'Bản đo 3D đã lưu',
        lidarPoints: null,
        lidarVertexCount: 0
      };
      document.getElementById('scanNameInput').value = found.objectName || '';
      document.getElementById('scanNotesInput').value = found.notes || '';
      updateAnalyzeUI();
      switchTab('analyze');
    });
  });

  listEl.querySelectorAll('.btn-delete-scan').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      try {
        await deleteScanFromCloud(btn.dataset.id);
        showToast('Đã xóa bản đo.', 'ok');
      } catch {
        showToast('Không thể xóa bản đo.', 'err');
      }
    });
  });
}

// ============================================================================
// Wire All Controls & Boot Immediately into Interactive 3D Scanner
// ============================================================================
function wireEvents() {
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  document.querySelectorAll('.unit-btn').forEach((btn) => {
    btn.addEventListener('click', () => setUnit(btn.dataset.unit));
  });
  document.querySelectorAll('.mode-pill').forEach((btn) => {
    btn.addEventListener('click', () => switchScanMode(btn.dataset.mode));
  });

  // Diagnostics & IMU
  document.getElementById('btnSensorDiag').addEventListener('click', openDiagnosticsSheet);
  document.getElementById('hudModeBadge').addEventListener('click', openDiagnosticsSheet);
  document.getElementById('btnCloseDiag').addEventListener('click', () =>
    document.getElementById('diagSheet').classList.remove('open')
  );
  document.getElementById('diagSheet').addEventListener('click', (e) => {
    if (e.target.id === 'diagSheet') e.target.classList.remove('open');
  });
  document.getElementById('hudLevelPill').addEventListener('click', () => enableIMUSensor(true));

  // Mode 1: 3D Object Simulator controls
  document.querySelectorAll('.obj-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.obj-chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      document.getElementById('simScaleSlider').value = '1.0';
      document.getElementById('simScaleText').textContent = '1.0×';
      sim3d.setObject(Number(chip.dataset.objIdx));
    });
  });
  document.getElementById('simScaleSlider').addEventListener('input', (e) => {
    const val = Number(e.target.value);
    document.getElementById('simScaleText').textContent = `${val.toFixed(1)}×`;
    sim3d.setScaleMultiplier(val);
  });
  document.getElementById('btnRescanLaser').addEventListener('click', () => {
    if (navigator.vibrate) navigator.vibrate(15);
    sim3d.triggerScanSweep();
  });

  // Mode 2: Camera 3D controls
  document.getElementById('btnShapeBox').addEventListener('click', () => {
    state.shape = 'box';
    document.getElementById('btnShapeBox').classList.add('laser-active');
    document.getElementById('btnShapeCyl').classList.remove('laser-active');
    overlay3d.setConfig({ shape: 'box' });
  });
  document.getElementById('btnShapeCyl').addEventListener('click', () => {
    state.shape = 'cylinder';
    document.getElementById('btnShapeCyl').classList.add('laser-active');
    document.getElementById('btnShapeBox').classList.remove('laser-active');
    overlay3d.setConfig({ shape: 'cylinder' });
  });

  document.getElementById('btnToggleRefBar').addEventListener('click', (e) => {
    state.refBarActive = !state.refBarActive;
    e.currentTarget.classList.toggle('active', state.refBarActive);
    document.getElementById('distanceControlRow').classList.toggle('hidden', state.refBarActive);
    document.getElementById('refBarControlRow').classList.toggle('hidden', !state.refBarActive);
    overlay3d.setConfig({ refBarActive: state.refBarActive, refBarMm: state.refBarMm });
    if (state.refBarActive) {
      showToast('Kéo 2 đầu thước xanh khớp với cạnh vật chuẩn để đạt độ chính xác 99%!', 'ok');
    }
  });

  document.getElementById('distanceSlider').addEventListener('input', (e) => {
    state.distanceCm = Number(e.target.value);
    document.getElementById('distanceLabel').textContent = `${state.distanceCm} cm`;
    overlay3d.setConfig({ distanceCm: state.distanceCm });
  });

  document.getElementById('refBarPreset').addEventListener('change', (e) => {
    const mm = Number(e.target.value) || 85.6;
    state.refBarMm = mm;
    document.getElementById('refBarCustomCm').value = (mm / 10).toFixed(2);
    overlay3d.setConfig({ refBarMm: mm });
  });
  document.getElementById('refBarCustomCm').addEventListener('input', (e) => {
    const cm = Math.max(0.5, Number(e.target.value) || 8.56);
    state.refBarMm = cm * 10;
    overlay3d.setConfig({ refBarMm: state.refBarMm });
  });

  document.getElementById('btnShutter3D').addEventListener('click', toggleCameraShutter);
  document.getElementById('btnTorch').addEventListener('click', toggleTorch);
  document.getElementById('btnUploadPhoto').addEventListener('click', () =>
    document.getElementById('galleryInput').click()
  );
  document.getElementById('galleryInput').addEventListener('change', (e) => {
    loadPhotoIntoCamera3D(e.target.files?.[0]);
    e.target.value = '';
  });

  document.getElementById('btnToggleEdges').addEventListener('click', (e) => {
    state.showEdgeOverlay = !state.showEdgeOverlay;
    e.currentTarget.classList.toggle('primary-tint', state.showEdgeOverlay);
    if (state.capturedFreeze) {
      document.getElementById('edgeOverlayCanvas').classList.toggle('hidden', !state.showEdgeOverlay);
    } else {
      showToast('Chụp ảnh trước để bật lớp lưới biên AI.');
    }
  });

  document.getElementById('btnAutoFit3D').addEventListener('click', () => {
    if (state.edgeMap) {
      const quad = autoDetectObjectBounds(state.edgeMap, null);
      if (quad) {
        overlay3d.fitToDetectedQuad(quad);
        showToast('AI đã tự động khớp khung 3D ôm lấy vật thể!', 'ok');
      }
    } else {
      // Reset box neatly to center
      overlay3d.box = { cx: 0.5, cy: 0.52, w: 0.44, h: 0.34, dx: 0.12, dy: -0.09 };
      overlay3d.render();
      overlay3d._emitMetrics();
      showToast('Đã căn giữa khung 3D.');
    }
  });

  // Mode 3: AR / LiDAR controls
  document.getElementById('btnLaunchWebXR').addEventListener('click', launchWebXRSession);
  document.getElementById('btnImportLidarFromAR').addEventListener('click', () =>
    document.getElementById('meshFileInput').click()
  );
  document.getElementById('btnFallbackToCam3D').addEventListener('click', () => switchScanMode('camera3d'));
  document.getElementById('btnImportLidarMesh').addEventListener('click', () =>
    document.getElementById('meshFileInput').click()
  );
  document.getElementById('meshFileInput').addEventListener('change', (e) => {
    handleLidarMeshUpload(e.target.files?.[0]);
    e.target.value = '';
  });

  // WebXR overlay buttons
  document.getElementById('btnXRPlace').addEventListener('click', () => {
    const res = xrScanner?.placePoint();
    if (!res) showToast('Di chuyển điện thoại để khóa mặt phẳng trước.');
    else if (navigator.vibrate) navigator.vibrate(14);
  });
  document.getElementById('btnXRUndo').addEventListener('click', () => xrScanner?.undoPoint());
  document.getElementById('btnXRCancel').addEventListener('click', () => xrScanner?.stop());
  document.getElementById('btnXRFinish').addEventListener('click', () => xrScanner?.finish());

  // Analyze & Save
  document.getElementById('btnQuickAnalyze').addEventListener('click', () => runAIAnalysis());
  document.getElementById('btnSaveScanCloud').addEventListener('click', handleSaveCurrentScan);

  document.getElementById('btnExportPNG').addEventListener('click', () => {
    if (!state.currentScan.widthMm) {
      showToast('Chưa có bản đo để xuất ảnh.');
      return;
    }
    const url =
      state.scanMode === 'sim3d'
        ? document.getElementById('sim3dCanvas').toDataURL('image/png')
        : overlay3d.exportAnnotatedDataUrl(
            state.currentScan,
            document.getElementById('scanNameInput').value || state.currentScan.objectName
          );
    const a = document.createElement('a');
    a.href = url;
    a.download = `SCANSSS_3D_${Date.now()}.png`;
    a.click();
    showToast('Đã tải ảnh mô hình 3D PNG!', 'ok');
  });

  document.getElementById('btnExportJSON').addEventListener('click', () => {
    if (!state.currentScan.widthMm) {
      showToast('Chưa có dữ liệu để xuất JSON.');
      return;
    }
    const clean = { ...state.currentScan };
    delete clean.lidarPoints;
    delete clean.thumbnailDataUrl;
    const blob = new Blob([JSON.stringify(clean, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `SCANSSS_3D_${Date.now()}.json`;
    a.click();
    showToast('Đã xuất báo cáo thông số 3D JSON!', 'ok');
  });

  // Vault & Auth
  document.getElementById('btnAuthAction').addEventListener('click', async () => {
    if (state.user) {
      await signOutUser();
      showToast('Đã đăng xuất.');
    } else {
      await handleSignIn('vaultAuthFallback');
    }
  });

  const calSlider = document.getElementById('calFactorSlider');
  calSlider.addEventListener('input', (e) => {
    state.scaleCorrectionFactor = Number(e.target.value);
    document.getElementById('calFactorLabel').textContent = `${state.scaleCorrectionFactor.toFixed(3)}×`;
    overlay3d?.setConfig({ scaleCorrectionFactor: state.scaleCorrectionFactor });
  });
  document.getElementById('btnResetCal').addEventListener('click', () => {
    state.scaleCorrectionFactor = 1.0;
    calSlider.value = '1.000';
    document.getElementById('calFactorLabel').textContent = '1.000×';
    overlay3d?.setConfig({ scaleCorrectionFactor: 1.0 });
  });
  document.getElementById('btnSaveCalCloud').addEventListener('click', handleSaveCalibration);
  document.getElementById('btnNewScanFromVault').addEventListener('click', () => switchTab('scan'));

  window.addEventListener('resize', () => {
    if (state.scanMode === 'sim3d') sim3d?.render();
    if (state.scanMode === 'camera3d') overlay3d?.render();
    viewer3d?.render();
  });
}

async function init() {
  renderShell();

  sim3d = new Scene3DSimulator({
    canvas: document.getElementById('sim3dCanvas'),
    onDimsChange: (obj) => syncSimObjectToLive(obj),
    onScanComplete: (obj, cloud) => {
      syncSimObjectToLive(obj, cloud);
    }
  });

  overlay3d = new Scanner3DOverlayController({
    overlayCanvas: document.getElementById('overlay3dCanvas'),
    sourceCanvas: document.getElementById('captureCanvas'),
    onChange: (m) => {
      if (state.scanMode !== 'camera3d') return;
      state.live3D = {
        objectName: m.shape === 'cylinder' ? 'Vật thể hình trụ 3D' : 'Vật thể khối hộp 3D',
        shape: m.shape,
        widthMm: m.widthMm,
        heightMm: m.heightMm,
        depthMm: m.depthMm,
        areaCm2: m.areaCm2,
        volumeCm3: m.volumeCm3,
        accuracyPct: m.accuracyPct,
        reprojectionErrorPct: m.reprojectionErrorPct,
        pixelsPerMm: m.pixelsPerMm,
        sensorMode: state.device?.likelyLidarIPhone ? 'ios-lidar-fusion' : 'camera-homography',
        lidarPoints: null
      };
      updateLiveBarUI();
    }
  });

  viewer3d = new Viewer3DController(document.getElementById('viewer3dCanvas'));
  wireEvents();

  // Start immediately with live animated 3D LiDAR sweep!
  sim3d.setUnit(state.unit);
  sim3d.triggerScanSweep();

  state.device = await detectDeviceProfile();
  document.getElementById('deviceSubLabel').textContent = state.device.deviceLabel;
  enableIMUSensor(false);

  observeAuth((user) => {
    state.user = user;
    state.unsubScans?.();
    state.unsubCal?.();
    state.unsubScans = null;
    state.unsubCal = null;

    const authTitle = document.getElementById('authTitle');
    const authSub = document.getElementById('authSubtitle');
    const authBtn = document.getElementById('btnAuthAction');

    if (user) {
      authTitle.textContent = user.displayName || 'Tài khoản đã đồng bộ';
      authSub.textContent = user.email || 'Đang đồng bộ đám mây';
      authBtn.textContent = 'Đăng xuất';
      authBtn.className = 'btn btn-ghost btn-sm';
      hideAuthFallbacks();

      state.unsubScans = subscribeUserScans(
        user.uid,
        (items) => {
          state.cloudScans = items;
          renderSavedScans();
        },
        () => showToast('Không thể tải lịch sử đo.', 'err')
      );

      state.unsubCal = subscribeUserCalibration(
        user.uid,
        (profile) => {
          if (profile) {
            state.scaleCorrectionFactor = Number(profile.scaleCorrectionFactor) || 1.0;
            document.getElementById('calFactorSlider').value = String(state.scaleCorrectionFactor);
            document.getElementById('calFactorLabel').textContent = `${state.scaleCorrectionFactor.toFixed(3)}×`;
            if (profile.preferredUnit) setUnit(profile.preferredUnit);
          }
        },
        () => {}
      );
    } else {
      state.cloudScans = [];
      authTitle.textContent = 'Đồng bộ lịch sử 3D';
      authSub.textContent = 'Đăng nhập Google để lưu không giới hạn các lần quét 3D và thông số hiệu chuẩn máy.';
      authBtn.textContent = 'Đăng nhập Google';
      authBtn.className = 'btn btn-primary btn-sm';
      renderSavedScans();
    }
  });
}

init();
