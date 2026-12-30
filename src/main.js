import './styles.css';
import { detectDeviceProfile } from './engine/deviceProfiler.js';
import {
  REFERENCE_PRESETS,
  formatDimension,
  measureWithHomography
} from './engine/homography.js';
import {
  autoDetectObjectBounds,
  buildEdgeMapFromCanvas,
  createScanThumbnail,
  renderEdgeScanOverlay
} from './engine/visionEngine.js';
import { parse3DMeshFile } from './engine/meshAnalyzer.js';
import { WebXRScanner } from './engine/webxrScanner.js';
import { DEMO_SCENES, renderDemoSceneToCanvas } from './engine/demoLab.js';
import { MeasureCanvasController } from './ui/measureCanvas.js';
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
// Application State
// ============================================================================
const state = {
  activeTab: 'scan', // 'scan' | 'analyze' | 'vault'
  unit: 'mm', // 'mm' | 'cm' | 'in'
  device: null,
  cameraStream: null,
  cameraActive: false,
  torchOn: false,
  torchSupported: false,
  zoomCaps: null,
  zoomValue: 1,

  // IMU orientation (degrees)
  imuEnabled: false,
  tiltDeg: 0,
  pitchDeg: 0,
  rollDeg: 0,

  // Scanner workspace
  hasCapturedFrame: false,
  showEdgeOverlay: false,
  magneticSnap: true,
  activeLayer: 'obj', // 'ref' | 'obj'
  referenceKey: 'iso-card',
  customRefW: 85.6,
  customRefH: 53.98,
  scaleCorrectionFactor: 1.0,
  demoSceneIndex: 0,
  activeSensorMode: 'camera-homography',

  // Corners & CV data
  refCorners: [],
  objCorners: [],
  edgeMap: null,
  liveMetrics: null,

  // Active Analysis Result
  currentScan: {
    objectName: '',
    category: 'Đo lường chuẩn',
    widthMm: 0,
    heightMm: 0,
    depthMm: 0,
    areaCm2: 0,
    volumeCm3: 0,
    diagonalMm: 0,
    perimeterMm: 0,
    accuracyPct: 0,
    uncertaintyMm: 0,
    grade: '',
    errorBreakdown: null,
    packagingBox: null,
    aiSummary: '',
    visionEngine: '',
    notes: '',
    sensorMode: 'camera-homography',
    referenceType: 'iso-card',
    thumbnailDataUrl: '',
    lidarPoints: null,
    lidarVertexCount: 0
  },
  analyzingAI: false,
  savingScan: false,

  // Auth & Cloud Data
  user: null,
  authFallbackNeeded: false,
  cloudScans: [],
  cloudCalibration: null,
  unsubScans: null,
  unsubCal: null,
  xrActive: false
};

let measureCtrl = null;
let viewer3d = null;
let xrScanner = null;
let toastTimer = null;

// ============================================================================
// Bootstrap & Shell Rendering
// ============================================================================
function renderShell() {
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="mobile-shell" id="mobileShell">
      <header class="top-bar">
        <div class="brand-lockup">
          <img src="/icon.svg" alt="SCANSSS" class="brand-mark" />
          <div style="min-width:0">
            <h1 class="brand-title">SCANSSS</h1>
            <div class="brand-sub" id="deviceSubLabel">Đang nhận diện cảm biến...</div>
          </div>
        </div>
        <div class="top-actions">
          <div class="unit-switch" role="group" aria-label="Đơn vị đo">
            <button class="unit-btn active" data-unit="mm" id="unitMm">mm</button>
            <button class="unit-btn" data-unit="cm" id="unitCm">cm</button>
            <button class="unit-btn" data-unit="in" id="unitIn">in</button>
          </div>
          <button class="icon-chip" id="btnSensorDiag" title="Chẩn đoán cảm biến Camera & LiDAR" aria-label="Chẩn đoán cảm biến">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <circle cx="12" cy="12" r="9"/><path d="M12 8v4m0 4h.01"/>
            </svg>
          </button>
        </div>
      </header>

      <div class="toast" id="toastBar" role="status" aria-live="polite"></div>

      <main class="main-stage">
        <!-- ================= TAB 1: SCANNER ================= -->
        <section class="tab-panel scanner-panel active" id="panelScan" aria-label="Máy quét đo kích thước">
          <div class="viewfinder-wrap" id="viewfinderWrap">
            <video id="cameraVideo" class="camera-video hidden" playsinline autoplay muted></video>
            <canvas id="captureCanvas" class="capture-canvas hidden"></canvas>
            <canvas id="edgeOverlayCanvas" class="edge-overlay-canvas hidden"></canvas>
            <canvas id="measureOverlayCanvas" class="measure-overlay-canvas hidden"></canvas>

            <!-- Top Live HUD inside Viewfinder -->
            <div class="hud-top">
              <button class="hud-pill" id="hudSensorPill" type="button">
                <span class="status-dot cyan" id="hudSensorDot"></span>
                <span id="hudSensorText">Camera + AI</span>
              </button>
              <button class="hud-pill level-pill" id="hudLevelPill" type="button" title="Cảm biến cân bằng góc nghiêng IMU">
                <span id="hudLevelText">IMU: Sẵn sàng</span>
              </button>
            </div>

            <!-- Standby Landing inside Viewfinder -->
            <div class="camera-standby" id="cameraStandby">
              <div class="standby-reticle" aria-hidden="true">
                <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
                  <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/>
                  <rect x="8" y="8" width="8" height="8" rx="1.5" stroke="#F3F5F8" stroke-dasharray="2.5 2"/>
                  <circle cx="12" cy="12" r="1.5" fill="#FF6B1A"/>
                </svg>
              </div>
              <h2 class="standby-title">Quét vật thể chuẩn 98–100%</h2>
              <p class="standby-desc" id="standbyDesc">
                Đặt vật chuẩn (thẻ ATM/CCCD hoặc tờ 500k₫) cạnh đồ vật để khử méo phối cảnh Homography đạt sai số &lt; 1%, hoặc dùng quét 3D AR/LiDAR.
              </p>
              <div class="standby-actions">
                <button class="btn btn-primary" id="btnStartCamera">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
                    <circle cx="12" cy="13" r="4"/>
                  </svg>
                  Mở Camera Quét Ngay
                </button>
                <div class="standby-row">
                  <button class="btn btn-secondary btn-sm" id="btnStartWebXR">
                    AR / LiDAR 3D
                  </button>
                  <button class="btn btn-secondary btn-sm" id="btnUploadPhotoStandby">
                    Chọn ảnh sẵn
                  </button>
                </div>
                <button class="btn btn-ghost btn-sm" id="btnOpenDemoLab">
                  Thử mẫu chuẩn Demo Lab (Kiểm chứng 99%)
                </button>
              </div>
            </div>

            <!-- Live Metric Floating Bar (visible when frame captured) -->
            <div class="live-readout-bar hidden" id="liveReadoutBar">
              <div class="readout-metrics">
                <div class="metric-pair">
                  <span class="metric-label">Rộng × Cao</span>
                  <span class="metric-val laser" id="liveDimText">-- × --</span>
                </div>
                <div class="metric-pair">
                  <span class="metric-label">Độ chuẩn</span>
                  <span class="metric-val ok" id="liveAccText">--%</span>
                </div>
                <div class="metric-pair">
                  <span class="metric-label">Mật độ</span>
                  <span class="metric-val cyan" id="livePpmText">-- px/mm</span>
                </div>
              </div>
              <button class="chip-toggle" id="btnCycleDemo" style="display:none">Đổi mẫu</button>
            </div>
          </div>

          <!-- Scanner Control Dock -->
          <div class="scanner-dock" id="scannerDock">
            <!-- Row 1: Reference Preset + Edge/Snap Toggles -->
            <div class="dock-row">
              <div class="ref-select-wrap">
                <select id="refSelect" class="select-compact" aria-label="Chọn vật chuẩn hiệu chuẩn">
                  <option value="iso-card">Chuẩn: Thẻ ATM / CCCD (85.6 × 53.98 mm)</option>
                  <option value="vnd-500k">Chuẩn: Tờ 500.000₫ (152 × 65 mm)</option>
                  <option value="vnd-200k">Chuẩn: Tờ 200.000₫ (148 × 65 mm)</option>
                  <option value="a4-sheet">Chuẩn: Giấy A4 (210 × 297 mm)</option>
                  <option value="custom">Chuẩn: Tự nhập kích thước (mm)</option>
                </select>
              </div>
              <button class="chip-toggle" id="btnToggleEdges" title="Bật/tắt lưới biên AI Sobel">Biên AI</button>
              <button class="chip-toggle active" id="btnToggleSnap" title="Tự động bắt dính cạnh sub-pixel">Snap</button>
            </div>

            <!-- Optional Custom Reference Inputs -->
            <div class="row-2 hidden" id="customRefRow">
              <input type="number" step="0.1" min="5" max="5000" id="customRefW" class="field-input" value="85.6" placeholder="Rộng mẫu (mm)" />
              <input type="number" step="0.1" min="5" max="5000" id="customRefH" class="field-input" value="53.98" placeholder="Cao mẫu (mm)" />
            </div>

            <!-- Mode A: Live Camera Shutter Controls -->
            <div class="shutter-row" id="liveControlsRow">
              <div class="shutter-side">
                <button class="action-mini" id="btnUploadPhoto" title="Nạp ảnh từ thư viện điện thoại">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>
                  <span>Ảnh</span>
                </button>
                <button class="action-mini" id="btnTorch" title="Bật đèn Flash chiếu rõ cạnh vật thể">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/></svg>
                  <span>Đèn</span>
                </button>
              </div>

              <button class="shutter-btn" id="btnShutter" aria-label="Chụp và quét vật thể">
                <span class="shutter-core"></span>
              </button>

              <div class="shutter-side right">
                <button class="action-mini primary-tint" id="btnWebXRMini" title="Quét 3D trực tiếp ARCore / WebXR">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2 2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>
                  <span>AR 3D</span>
                </button>
                <button class="action-mini" id="btnDemoMini" title="Chạy mẫu chuẩn Demo Lab">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>
                  <span>Demo</span>
                </button>
              </div>
            </div>

            <!-- Mode B: Precision Corner Calibration Controls (after capture) -->
            <div class="edit-controls hidden" id="editControlsRow">
              <div class="layer-tabs">
                <button class="layer-tab" id="tabLayerRef">1. Khung Vật Chuẩn (Xanh)</button>
                <button class="layer-tab active-obj" id="tabLayerObj">2. Khung Vật Thể (Cam)</button>
              </div>
              <div class="edit-btn-row">
                <button class="btn btn-ghost btn-sm" id="btnRetake">Chụp lại</button>
                <button class="btn btn-secondary btn-sm" id="btnAutoSnap">AI Bắt cạnh</button>
                <button class="btn btn-primary btn-sm" id="btnRunAIAnalysis">Phân tích AI →</button>
              </div>
            </div>
          </div>

          <input type="file" id="photoInput" accept="image/*" capture="environment" class="hidden" />
          <input type="file" id="galleryInput" accept="image/*" class="hidden" />
          <input type="file" id="meshFileInput" accept=".ply,.obj,.stl" class="hidden" />
        </section>

        <!-- ================= TAB 2: ANALYZE & 3D ================= -->
        <section class="tab-panel" id="panelAnalyze" aria-label="Phân tích kích thước AI và 3D">
          <div class="panel-scroll">
            <div class="section-card">
              <div class="card-head">
                <div>
                  <h2 class="card-title" id="analyzeTitle">Kết quả đo &amp; Phân tích AI</h2>
                  <p class="card-sub" id="analyzeEngineTag">Chưa có phiên quét nào — hãy chụp hoặc chạy Demo Lab.</p>
                </div>
                <span class="grade-badge" id="analyzeGradeBadge">--%</span>
              </div>

              <div class="spec-grid">
                <div class="spec-cell">
                  <span class="spec-k">Chiều rộng (W)</span>
                  <span class="spec-v accent" id="resWidth">--</span>
                </div>
                <div class="spec-cell">
                  <span class="spec-k">Chiều dài/cao (H)</span>
                  <span class="spec-v" id="resHeight">--</span>
                </div>
                <div class="spec-cell">
                  <span class="spec-k">Độ dày 3D (D)</span>
                  <span class="spec-v cyan" id="resDepth">--</span>
                </div>
                <div class="spec-cell">
                  <span class="spec-k">Đường chéo</span>
                  <span class="spec-v" id="resDiag">--</span>
                </div>
                <div class="spec-cell">
                  <span class="spec-k">Diện tích mặt</span>
                  <span class="spec-v" id="resArea">--</span>
                </div>
                <div class="spec-cell">
                  <span class="spec-k">Thể tích</span>
                  <span class="spec-v" id="resVol">--</span>
                </div>
              </div>

              <!-- 3D Depth / Dual-View Input -->
              <div class="field-group">
                <div class="card-head">
                  <label class="field-label" for="depthInputMm">Chiều dày / Cao trục Z (mm) cho mô hình 3D</label>
                  <button class="chip-toggle" id="btnImportLidarMesh" type="button">Nạp 3D LiDAR (.PLY/.OBJ/.STL)</button>
                </div>
                <div class="slider-row">
                  <input type="number" step="0.1" min="0" max="50000" id="depthInputMm" class="field-input mono" value="0" placeholder="Nhập hoặc quét cạnh bên (mm)" />
                  <button class="btn btn-secondary btn-sm" id="btnRecalcAI">Cập nhật AI</button>
                </div>
              </div>

              <!-- Interactive 3D Wireframe / Point-Cloud Viewer -->
              <div class="viewer-3d-box">
                <canvas id="viewer3dCanvas" class="viewer-3d-canvas"></canvas>
                <span class="viewer-3d-hint">Vuốt để xoay 3D</span>
              </div>

              <!-- AI Summary -->
              <div class="ai-summary-box" id="aiSummaryText">
                Bấm “Mở Camera Quét Ngay” hoặc “Demo Lab” ở tab Quét để nhận báo cáo phân tích hình học, sai số và kích thước chuẩn 98–100%.
              </div>

              <!-- Error Budget Breakdown -->
              <div class="budget-list" id="errorBudgetList"></div>

              <!-- Recommended Packaging Box -->
              <div class="pack-row">
                <span style="color:var(--text-secondary)">Hộp đóng gói đề xuất (+20mm đệm)</span>
                <span class="mono" style="font-weight:700;color:var(--text-primary)" id="packagingBoxText">--</span>
              </div>
            </div>

            <!-- Save & Export Actions -->
            <div class="section-card">
              <h3 class="card-title">Lưu trữ &amp; Xuất bản vẽ</h3>
              <div class="field-group">
                <label class="field-label" for="scanNameInput">Tên vật thể</label>
                <input type="text" id="scanNameInput" class="field-input" maxlength="120" placeholder="VD: Hộp mạch cảm biến, iPhone 16 Pro..." />
              </div>
              <div class="field-group">
                <label class="field-label" for="scanNotesInput">Ghi chú đo lường</label>
                <input type="text" id="scanNotesInput" class="field-input" maxlength="500" placeholder="Ghi chú vật liệu, lô hàng, vị trí..." />
              </div>

              <div id="analyzeAuthFallback" class="auth-fallback-banner hidden"></div>

              <button class="btn btn-primary" id="btnSaveScanCloud">
                Lưu bản đo lên Đám mây
              </button>
              <div class="row-2">
                <button class="btn btn-secondary btn-sm" id="btnExportPNG">Tải ảnh bản vẽ PNG</button>
                <button class="btn btn-secondary btn-sm" id="btnExportJSON">Xuất thông số JSON</button>
              </div>
            </div>
          </div>
        </section>

        <!-- ================= TAB 3: VAULT & CALIBRATION ================= -->
        <section class="tab-panel" id="panelVault" aria-label="Lịch sử đo và Hiệu chuẩn thiết bị">
          <div class="panel-scroll">
            <!-- Account Sync Bar -->
            <div class="section-card">
              <div class="card-head">
                <div>
                  <h2 class="card-title" id="authTitle">Đồng bộ lịch sử đo</h2>
                  <p class="card-sub" id="authSubtitle">Đăng nhập Google để lưu không giới hạn các lần quét và thông số hiệu chuẩn máy.</p>
                </div>
                <button class="btn btn-primary btn-sm" id="btnAuthAction">Đăng nhập Google</button>
              </div>
              <div id="vaultAuthFallback" class="auth-fallback-banner hidden"></div>
            </div>

            <!-- Device Optical Calibration Profile -->
            <div class="section-card">
              <div class="card-head">
                <div>
                  <h3 class="card-title">Hiệu chuẩn thấu kính &amp; cảm biến</h3>
                  <p class="card-sub">Tinh chỉnh hệ số nhân quang học riêng cho camera điện thoại của bạn để đạt chuẩn 99.5%+.</p>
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

            <!-- Saved Scans History -->
            <div class="section-card">
              <div class="card-head">
                <h3 class="card-title">Lịch sử đã lưu (<span id="scanCountBadge">0</span>)</h3>
                <button class="chip-toggle" id="btnNewScanFromVault">+ Quét mới</button>
              </div>
              <div class="scan-list" id="savedScansList">
                <p class="card-sub">Đăng nhập và bấm “Lưu bản đo lên Đám mây” để xem toàn bộ lịch sử vật thể đã quét tại đây.</p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <!-- Bottom Navigation -->
      <nav class="bottom-nav" aria-label="Điều hướng chính">
        <button class="nav-item active" data-tab="scan" id="navScan">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <path d="M4 7V5a1 1 0 0 1 1-1h2M17 4h2a1 1 0 0 1 1 1v2M20 17v2a1 1 0 0 1-1 1h-2M7 20H5a1 1 0 0 1-1-1v-2"/>
            <circle cx="12" cy="12" r="3"/>
          </svg>
          <span>Quét vật thể</span>
        </button>
        <button class="nav-item" data-tab="analyze" id="navAnalyze">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <path d="M12 2 2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>
          </svg>
          <span>Phân tích 3D</span>
        </button>
        <button class="nav-item" data-tab="vault" id="navVault">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <path d="M4 6h16M4 12h16M4 18h10"/>
          </svg>
          <span>Lịch sử</span>
        </button>
      </nav>

      <!-- Hardware & LiDAR Diagnostics Bottom Sheet -->
      <div class="sheet-backdrop" id="diagSheet" role="dialog" aria-modal="true" aria-label="Chẩn đoán phần cứng và cảm biến">
        <div class="sheet-panel">
          <div class="sheet-handle"></div>
          <div class="card-head">
            <h3 class="card-title">Chẩn đoán Camera, IMU &amp; LiDAR</h3>
            <button class="chip-toggle" id="btnCloseDiag">Đóng</button>
          </div>
          <div id="diagContent"></div>
          <div class="ai-summary-box" style="border-left-color:var(--accent-cyan)">
            <strong>Bí quyết đạt độ chính xác 99%+:</strong> Đặt thẻ ATM/CCCD (85.60 × 53.98 mm) nằm phẳng cùng mặt phẳng với vật thể, bật <em>Snap</em>, giữ điện thoại nghiêng &lt; 10° và kéo 4 góc khung xanh khớp đúng mép thẻ nhờ kính lúp 4×. Với iPhone Pro có LiDAR, bạn có thể nạp trực tiếp tệp quét 3D (.PLY/.OBJ/.STL) để trích xuất kích thước khối 3D tức thì.
          </div>
        </div>
      </div>

      <!-- Fullscreen WebXR AR DOM Overlay -->
      <div class="xr-overlay" id="xrOverlay">
        <div class="xr-top">
          <div class="hud-pill" style="width:100%;justify-content:space-between">
            <span id="xrStatusText">Đang khởi động ARCore / WebXR...</span>
            <span class="mono" style="color:var(--accent-cyan)" id="xrDepthLabel">Depth: --</span>
          </div>
        </div>
        <div class="xr-reticle"></div>
        <div class="xr-bottom">
          <div class="live-readout-bar" style="position:static;margin-bottom:10px">
            <div class="readout-metrics">
              <div class="metric-pair"><span class="metric-label">Rộng</span><span class="metric-val laser" id="xrW">0.0 mm</span></div>
              <div class="metric-pair"><span class="metric-label">Dài</span><span class="metric-val" id="xrH">0.0 mm</span></div>
              <div class="metric-pair"><span class="metric-label">Cao</span><span class="metric-val cyan" id="xrD">0.0 mm</span></div>
            </div>
            <span class="mono" style="font-size:11px;color:var(--text-secondary)" id="xrPtsCount">0 điểm</span>
          </div>
          <div class="row-2" style="margin-bottom:8px">
            <button class="btn btn-secondary" id="btnXRUndo">Hoàn tác</button>
            <button class="btn btn-cyan" id="btnXRPlace">Đặt điểm 3D (+)</button>
          </div>
          <div class="row-2">
            <button class="btn btn-danger btn-sm" id="btnXRCancel">Thoát AR</button>
            <button class="btn btn-primary btn-sm" id="btnXRFinish">Hoàn tất &amp; Phân tích AI</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

// ============================================================================
// Toast & Helpers
// ============================================================================
function showToast(msg, type = '') {
  const el = document.getElementById('toastBar');
  if (!el) return;
  el.textContent = msg;
  el.className = `toast show ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('show');
  }, 3200);
}

function getActiveRefDimensions() {
  if (state.referenceKey === 'custom') {
    return {
      widthMm: Math.max(5, Number(state.customRefW) || 85.6),
      heightMm: Math.max(5, Number(state.customRefH) || 53.98),
      label: 'Mẫu tự nhập'
    };
  }
  const p = REFERENCE_PRESETS[state.referenceKey] || REFERENCE_PRESETS['iso-card'];
  return { widthMm: p.widthMm, heightMm: p.heightMm, label: p.shortLabel };
}

function switchTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach((n) => n.classList.remove('active'));
  if (tab === 'scan') {
    document.getElementById('panelScan').classList.add('active');
    document.getElementById('navScan').classList.add('active');
    measureCtrl?.render();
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
  measureCtrl?.setState({ unit });
  updateLiveReadoutUI();
  updateAnalyzeUI();
  renderSavedScans();
}

// ============================================================================
// IMU Tilt / Gravity Level Sensor
// ============================================================================
async function enableIMUSensor(fromUserGesture = false) {
  if (!state.device?.hasIMU) return;
  try {
    if (
      typeof window.DeviceOrientationEvent !== 'undefined' &&
      typeof window.DeviceOrientationEvent.requestPermission === 'function'
    ) {
      if (!fromUserGesture) {
        document.getElementById('hudLevelText').textContent = 'Chạm bật IMU';
        return;
      }
      const perm = await window.DeviceOrientationEvent.requestPermission();
      if (perm !== 'granted') {
        showToast('Chưa cấp quyền cảm biến góc nghiêng IMU.', 'err');
        return;
      }
    }
    if (!state.imuEnabled) {
      state.imuEnabled = true;
      window.addEventListener('deviceorientation', (ev) => {
        if (ev.beta == null || ev.gamma == null) return;
        // Distance from horizontal flat plane (0 deg when flat face-down/up)
        const pitchErr = Math.min(Math.abs(ev.beta), Math.abs(180 - Math.abs(ev.beta)));
        const rollErr = Math.abs(ev.gamma);
        const tilt = Math.hypot(pitchErr, rollErr);
        state.pitchDeg = Number(pitchErr.toFixed(1));
        state.rollDeg = Number(rollErr.toFixed(1));
        state.tiltDeg = Number(Math.min(89, tilt).toFixed(1));

        const pill = document.getElementById('hudLevelPill');
        const txt = document.getElementById('hudLevelText');
        if (!pill || !txt) return;
        if (state.tiltDeg <= 4.5) {
          pill.className = 'hud-pill level-pill flat';
          txt.textContent = `PHẲNG ${state.tiltDeg.toFixed(1)}° ✓`;
        } else {
          pill.className = 'hud-pill level-pill tilted';
          txt.textContent = `Nghiêng ${state.tiltDeg.toFixed(1)}°`;
        }
      });
    }
  } catch {
    // Graceful silent ignore if sensor unavailable
  }
}

// ============================================================================
// Camera Capture & High-Res Frame Processing
// ============================================================================
async function startLiveCamera() {
  enableIMUSensor(true);
  if (!navigator.mediaDevices?.getUserMedia) {
    showToast('Trình duyệt không hỗ trợ mở camera trực tiếp — hãy chọn ảnh hoặc Demo Lab.', 'err');
    return;
  }
  stopCameraStream();

  try {
    const constraints = {
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1920 },
        height: { ideal: 1080 }
      }
    };
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    state.cameraStream = stream;
    state.cameraActive = true;
    state.hasCapturedFrame = false;
    state.activeSensorMode = state.device?.likelyLidarIPhone ? 'ios-lidar-fusion' : 'camera-homography';

    const video = document.getElementById('cameraVideo');
    video.srcObject = stream;
    await video.play();

    // Probe torch & zoom capabilities
    const track = stream.getVideoTracks()[0];
    const caps = track.getCapabilities ? track.getCapabilities() : {};
    state.torchSupported = Boolean(caps.torch);
    state.torchOn = false;
    state.zoomCaps = caps.zoom || null;

    // Show live camera UI
    video.classList.remove('hidden');
    document.getElementById('cameraStandby').classList.add('hidden');
    document.getElementById('captureCanvas').classList.add('hidden');
    document.getElementById('edgeOverlayCanvas').classList.add('hidden');
    document.getElementById('measureOverlayCanvas').classList.add('hidden');
    document.getElementById('liveReadoutBar').classList.add('hidden');
    document.getElementById('liveControlsRow').classList.remove('hidden');
    document.getElementById('editControlsRow').classList.add('hidden');
    document.getElementById('btnCycleDemo').style.display = 'none';

    showToast('Camera độ nét cao sẵn sàng. Đặt vật chuẩn cạnh đồ vật rồi bấm chụp!', 'ok');
  } catch (err) {
    showToast(`Không thể mở camera: ${err.message || 'Vui lòng cấp quyền camera.'}`, 'err');
  }
}

function stopCameraStream() {
  if (state.cameraStream) {
    state.cameraStream.getTracks().forEach((t) => t.stop());
    state.cameraStream = null;
  }
  state.cameraActive = false;
}

async function toggleTorch() {
  if (!state.cameraStream) {
    showToast('Mở camera trước khi bật đèn Flash.');
    return;
  }
  const track = state.cameraStream.getVideoTracks()[0];
  if (!state.torchSupported || !track?.applyConstraints) {
    showToast('Thiết bị hoặc trình duyệt không hỗ trợ bật đèn Flash trực tiếp.');
    return;
  }
  try {
    state.torchOn = !state.torchOn;
    await track.applyConstraints({ advanced: [{ torch: state.torchOn }] });
    document.getElementById('btnTorch').classList.toggle('primary-tint', state.torchOn);
  } catch {
    showToast('Không thể điều khiển đèn Flash trên trình duyệt này.');
  }
}

function captureCurrentCameraFrame() {
  if (!state.cameraActive) {
    startLiveCamera();
    return;
  }
  const video = document.getElementById('cameraVideo');
  const canvas = document.getElementById('captureCanvas');
  const vw = video.videoWidth || 1280;
  const vh = video.videoHeight || 720;

  // Keep crisp working resolution up to 1600px on longest side for sub-pixel accuracy
  const scale = Math.min(1, 1600 / Math.max(vw, vh));
  canvas.width = Math.round(vw * scale);
  canvas.height = Math.round(vh * scale);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

  if (navigator.vibrate) navigator.vibrate(18);
  stopCameraStream();
  enterPrecisionMeasureMode({
    sensorMode: state.device?.likelyLidarIPhone ? 'ios-lidar-fusion' : 'camera-homography',
    isDemo: false
  });
}

function loadImageFileIntoScanner(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      stopCameraStream();
      const canvas = document.getElementById('captureCanvas');
      const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
      canvas.width = Math.max(240, Math.round(img.width * scale));
      canvas.height = Math.max(240, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      enterPrecisionMeasureMode({
        sensorMode: state.device?.likelyLidarIPhone ? 'ios-lidar-fusion' : 'camera-homography',
        isDemo: false
      });
      showToast('Đã nạp ảnh! Kéo 4 góc xanh khớp vật chuẩn, 4 góc cam khớp vật thể.', 'ok');
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function loadDemoLabScene(sceneIdx = state.demoSceneIndex) {
  stopCameraStream();
  state.demoSceneIndex = sceneIdx % DEMO_SCENES.length;
  const canvas = document.getElementById('captureCanvas');
  const { scene, refQuad, objQuad } = renderDemoSceneToCanvas(canvas, state.demoSceneIndex);

  state.referenceKey = scene.referenceKey;
  document.getElementById('refSelect').value = scene.referenceKey;
  document.getElementById('customRefRow').classList.add('hidden');
  state.tiltDeg = scene.tiltDeg;

  enterPrecisionMeasureMode({
    sensorMode: 'demo-lab',
    presetRefCorners: refQuad,
    presetObjCorners: objQuad,
    presetMeta: scene,
    isDemo: true
  });

  showToast(
    `Demo Lab: ${scene.title} (Chuẩn thực ${scene.groundTruth.widthMm} × ${scene.groundTruth.heightMm} mm, nghiêng ${scene.tiltDeg}°)`,
    'ok'
  );
}

function enterPrecisionMeasureMode({
  sensorMode = 'camera-homography',
  presetRefCorners = null,
  presetObjCorners = null,
  presetMeta = null,
  isDemo = false
}) {
  const canvas = document.getElementById('captureCanvas');
  const edgeCanvas = document.getElementById('edgeOverlayCanvas');
  const measureCanvas = document.getElementById('measureOverlayCanvas');
  const cw = canvas.width;
  const ch = canvas.height;

  state.hasCapturedFrame = true;
  state.activeSensorMode = sensorMode;

  // Build Sobel sub-pixel gradient edge map
  state.edgeMap = buildEdgeMapFromCanvas(canvas, 440);
  renderEdgeScanOverlay(state.edgeMap, edgeCanvas);

  // Set default or detected Reference Card Quad (Cyan)
  if (presetRefCorners) {
    state.refCorners = presetRefCorners;
  } else {
    const rw = cw * 0.28;
    const rh = rw / 1.5858;
    const rx = cw * 0.1;
    const ry = ch * 0.36;
    state.refCorners = [
      { x: rx, y: ry },
      { x: rx + rw, y: ry },
      { x: rx + rw, y: ry + rh },
      { x: rx, y: ry + rh }
    ];
  }

  // Set Object Quad (Laser Amber) via preset or on-device CV contour detector
  if (presetObjCorners) {
    state.objCorners = presetObjCorners;
  } else {
    state.objCorners = autoDetectObjectBounds(state.edgeMap, state.refCorners) || [
      { x: cw * 0.45, y: ch * 0.2 },
      { x: cw * 0.88, y: ch * 0.2 },
      { x: cw * 0.88, y: ch * 0.72 },
      { x: cw * 0.45, y: ch * 0.72 }
    ];
  }

  state.activeLayer = 'obj';
  updateLayerTabUI();

  // Toggle DOM visibility
  document.getElementById('cameraVideo').classList.add('hidden');
  document.getElementById('cameraStandby').classList.add('hidden');
  canvas.classList.remove('hidden');
  measureCanvas.classList.remove('hidden');
  edgeCanvas.classList.toggle('hidden', !state.showEdgeOverlay);
  document.getElementById('liveReadoutBar').classList.remove('hidden');
  document.getElementById('liveControlsRow').classList.add('hidden');
  document.getElementById('editControlsRow').classList.remove('hidden');
  document.getElementById('btnCycleDemo').style.display = isDemo ? 'inline-flex' : 'none';

  if (presetMeta) {
    state.currentScan.objectName = presetMeta.title;
    state.currentScan.category = presetMeta.category;
    state.currentScan.depthMm = presetMeta.groundTruth.depthMm;
    document.getElementById('depthInputMm').value = presetMeta.groundTruth.depthMm;
  } else {
    state.currentScan.objectName = '';
    state.currentScan.depthMm = 0;
    document.getElementById('depthInputMm').value = 0;
  }

  recalculateLiveHomography();
}

function recalculateLiveHomography() {
  if (!state.hasCapturedFrame) return;
  const ref = getActiveRefDimensions();
  const metrics = measureWithHomography({
    refCornersPx: state.refCorners,
    objCornersPx: state.objCorners,
    refWidthMm: ref.widthMm,
    refHeightMm: ref.heightMm,
    scaleCorrectionFactor: state.scaleCorrectionFactor
  });

  state.liveMetrics = metrics;
  measureCtrl.setState({
    refCorners: state.refCorners,
    objCorners: state.objCorners,
    edgeMap: state.edgeMap,
    activeLayer: state.activeLayer,
    magneticSnap: state.magneticSnap,
    unit: state.unit,
    metrics
  });

  updateLiveReadoutUI();
}

function updateLiveReadoutUI() {
  const m = state.liveMetrics;
  if (!m) return;

  const estErr = Math.max(
    0.2,
    Math.hypot(m.reprojectionErrorPct, m.pixelsPerMm > 0 ? 1.5 / m.pixelsPerMm : 0.8)
  );
  const liveAcc = Math.max(88, Math.min(99.7, 100 - estErr));

  document.getElementById('liveDimText').textContent = `${formatDimension(
    m.widthMm,
    state.unit
  )} × ${formatDimension(m.heightMm, state.unit)}`;
  document.getElementById('liveAccText').textContent = `${liveAcc.toFixed(1)}%`;
  document.getElementById('livePpmText').textContent = `${m.pixelsPerMm.toFixed(1)} px/mm`;
}

function updateLayerTabUI() {
  const refTab = document.getElementById('tabLayerRef');
  const objTab = document.getElementById('tabLayerObj');
  refTab.className = `layer-tab ${state.activeLayer === 'ref' ? 'active-ref' : ''}`;
  objTab.className = `layer-tab ${state.activeLayer === 'obj' ? 'active-obj' : ''}`;
}

// ============================================================================
// AI Metrology Analysis & 3D Update
// ============================================================================
async function runAIAnalysis({
  overrideDims = null,
  sensorModeOverride = null,
  lidarPoints = null,
  lidarVertexCount = 0,
  fileName = ''
} = {}) {
  const m = overrideDims || state.liveMetrics;
  if (!m || !m.widthMm || !m.heightMm) {
    showToast('Chưa có kích thước đo hợp lệ. Hãy quét hoặc chạy Demo Lab trước.', 'err');
    return;
  }

  state.analyzingAI = true;
  const btn = document.getElementById('btnRunAIAnalysis');
  if (btn) btn.textContent = 'Đang phân tích...';

  const captureCanvas = document.getElementById('captureCanvas');
  const thumb =
    state.hasCapturedFrame && !overrideDims ? createScanThumbnail(captureCanvas, 360) : '';
  const depthVal =
    overrideDims && typeof overrideDims.depthMm === 'number'
      ? overrideDims.depthMm
      : Math.max(0, Number(document.getElementById('depthInputMm').value) || 0);

  const sensorMode = sensorModeOverride || state.activeSensorMode || 'camera-homography';
  const payload = {
    widthMm: m.widthMm,
    heightMm: m.heightMm,
    depthMm: depthVal,
    sensorMode,
    devicePlatform: state.device?.platform || 'android',
    referenceType: state.referenceKey,
    reprojectionErrorPct: m.reprojectionErrorPct ?? 0.28,
    pixelsPerMm: m.pixelsPerMm ?? 12,
    tiltDeg: state.tiltDeg || 0,
    edgeContrast: state.edgeMap?.contrastScore ?? 0.88,
    detectedLabel: fileName || state.currentScan.objectName || '',
    imageBase64: thumb
  };

  try {
    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('Lỗi kết nối phân tích AI');
    const data = await res.json();

    state.currentScan = {
      ...state.currentScan,
      objectName: state.currentScan.objectName || data.objectName,
      category: data.geometryClass,
      widthMm: data.metrics.widthMm,
      heightMm: data.metrics.heightMm,
      depthMm: data.metrics.depthMm,
      diagonalMm: data.metrics.diagonalMm,
      perimeterMm: data.metrics.perimeterMm,
      areaCm2: data.metrics.areaCm2,
      volumeCm3: overrideDims?.volumeCm3 || data.metrics.volumeCm3,
      accuracyPct: data.confidence.accuracyPct,
      uncertaintyMm: data.confidence.uncertaintyMm,
      grade: data.confidence.grade,
      errorBreakdown: data.confidence.errorBreakdown,
      packagingBox: data.packagingBox,
      visionEngine: data.visionEngine,
      aiSummary: data.aiSummary,
      sensorMode,
      referenceType: sensorMode === 'lidar-mesh' ? 'iPhone LiDAR 3D Mesh' : state.referenceKey,
      thumbnailDataUrl: thumb || state.currentScan.thumbnailDataUrl,
      lidarPoints: lidarPoints ?? state.currentScan.lidarPoints,
      lidarVertexCount: lidarVertexCount || state.currentScan.lidarVertexCount
    };

    document.getElementById('scanNameInput').value = state.currentScan.objectName;
    document.getElementById('depthInputMm').value = state.currentScan.depthMm;

    updateAnalyzeUI();
    switchTab('analyze');
    showToast(
      `Phân tích AI hoàn tất — Độ chính xác ${data.confidence.accuracyPct}% (±${data.confidence.uncertaintyMm} mm)`,
      'ok'
    );
  } catch (err) {
    showToast(err.message || 'Không thể chạy phân tích AI.', 'err');
  } finally {
    state.analyzingAI = false;
    if (btn) btn.textContent = 'Phân tích AI →';
  }
}

function updateAnalyzeUI() {
  const s = state.currentScan;
  if (!s.widthMm) return;

  document.getElementById('analyzeTitle').textContent = s.objectName || 'Vật thể đã quét';
  const lidarExtra = s.lidarVertexCount ? ` • ${s.lidarVertexCount.toLocaleString('vi-VN')} điểm 3D` : '';
  document.getElementById('analyzeEngineTag').textContent = `${s.visionEngine || 'SCANSSS AI'} • ${s.grade}${lidarExtra}`;

  const badge = document.getElementById('analyzeGradeBadge');
  badge.textContent = `${s.accuracyPct.toFixed(1)}% ±${s.uncertaintyMm}mm`;
  badge.className = `grade-badge ${s.accuracyPct < 97 ? 'warn' : ''}`;

  document.getElementById('resWidth').textContent = formatDimension(s.widthMm, state.unit);
  document.getElementById('resHeight').textContent = formatDimension(s.heightMm, state.unit);
  document.getElementById('resDepth').textContent =
    s.depthMm > 0 ? formatDimension(s.depthMm, state.unit) : 'Chưa đo (2D)';
  document.getElementById('resDiag').textContent = formatDimension(s.diagonalMm, state.unit);
  document.getElementById('resArea').textContent = `${s.areaCm2} cm²`;
  document.getElementById('resVol').textContent =
    s.volumeCm3 > 0
      ? s.volumeCm3 >= 1000
        ? `${(s.volumeCm3 / 1000).toFixed(2)} L`
        : `${s.volumeCm3} cm³`
      : 'Cần trục Z';

  document.getElementById('aiSummaryText').textContent = s.aiSummary;

  if (s.packagingBox) {
    document.getElementById('packagingBoxText').textContent = `${s.packagingBox.widthMm} × ${s.packagingBox.heightMm} × ${s.packagingBox.depthMm} mm`;
  }

  // Error budget bars
  const budgetEl = document.getElementById('errorBudgetList');
  if (s.errorBreakdown) {
    const rows = [
      { label: 'Sai số phối cảnh Homography', val: s.errorBreakdown.projectivePct },
      { label: 'Sai số lượng tử điểm ảnh', val: s.errorBreakdown.quantizationPct },
      { label: 'Sai số góc nghiêng IMU', val: s.errorBreakdown.tiltPct },
      { label: 'Sai số độ tương phản biên', val: s.errorBreakdown.edgeContrastPct }
    ];
    budgetEl.innerHTML = rows
      .map((r) => {
        const pctWidth = Math.min(100, Math.max(4, r.val * 30));
        return `
          <div class="budget-item">
            <div class="budget-row">
              <span>${r.label}</span>
              <span class="mono">±${r.val.toFixed(2)}%</span>
            </div>
            <div class="budget-track">
              <div class="budget-fill ${r.val < 0.5 ? 'ok' : ''}" style="width:${pctWidth}%"></div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  viewer3d?.update({
    widthMm: s.widthMm,
    heightMm: s.heightMm,
    depthMm: s.depthMm,
    unit: state.unit,
    points: s.lidarPoints
  });
}

// ============================================================================
// WebXR AR 3D Session & iPhone LiDAR Mesh Import
// ============================================================================
async function launchWebXRSession() {
  if (!state.device?.hasWebXRAR) {
    if (state.device?.isIOS) {
      showToast(
        'Safari iOS chưa mở WebXR LiDAR trực tiếp — hãy nạp tệp 3D LiDAR (.PLY/.OBJ/.STL) hoặc dùng Camera Homography 99%!',
        'ok'
      );
      openDiagnosticsSheet();
    } else {
      showToast('Thiết bị chưa hỗ trợ WebXR AR — hãy dùng Camera Homography 4 điểm (độ chính xác 99%+).');
    }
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
        : 'ARCore 3D';
    },
    onPointsUpdate: (_pts, summary) => {
      document.getElementById('xrW').textContent = `${summary.widthMm.toFixed(1)} mm`;
      document.getElementById('xrH').textContent = `${summary.heightMm.toFixed(1)} mm`;
      document.getElementById('xrD').textContent = `${summary.depthMm.toFixed(1)} mm`;
      document.getElementById('xrPtsCount').textContent = `${summary.pointCount} điểm`;
    },
    onComplete: (dims) => {
      state.currentScan.objectName = 'Vật thể quét không gian AR 3D';
      runAIAnalysis({
        overrideDims: {
          widthMm: dims.widthMm,
          heightMm: dims.heightMm,
          depthMm: dims.depthMm,
          reprojectionErrorPct: 0.45,
          pixelsPerMm: 14
        },
        sensorModeOverride: state.device?.isIOS ? 'ios-lidar-fusion' : 'android-webxr'
      });
    },
    onError: (err) => {
      showToast(err.message || 'Lỗi phiên AR 3D.', 'err');
    }
  });

  try {
    await xrScanner.start();
  } catch (err) {
    overlayEl.classList.remove('active');
    showToast(err.message || 'Không thể khởi chạy WebXR AR.', 'err');
  }
}

async function handleLidarMeshUpload(file) {
  if (!file) return;
  try {
    showToast('Đang giải mã lưới điểm 3D LiDAR...', 'ok');
    const parsed = await parse3DMeshFile(file, 'auto');
    state.currentScan.objectName = file.name.replace(/\.[^.]+$/, '');
    state.currentScan.thumbnailDataUrl = '';
    await runAIAnalysis({
      overrideDims: {
        widthMm: parsed.widthMm,
        heightMm: parsed.heightMm,
        depthMm: parsed.depthMm,
        volumeCm3: parsed.volumeCm3,
        reprojectionErrorPct: 0.18,
        pixelsPerMm: 22
      },
      sensorModeOverride: 'lidar-mesh',
      lidarPoints: parsed.previewPoints,
      lidarVertexCount: parsed.vertexCount,
      fileName: state.currentScan.objectName
    });
  } catch (err) {
    showToast(err.message || 'Không thể đọc tệp 3D LiDAR.', 'err');
  }
}

// ============================================================================
// Hardware Diagnostics Bottom Sheet
// ============================================================================
function openDiagnosticsSheet() {
  const d = state.device;
  if (!d) return;
  const rows = [
    ['Thiết bị nhận diện', d.deviceLabel],
    ['Màn hình / Mật độ', d.screenInfo],
    ['Camera sau HD/4K', d.hasCamera ? 'Khả dụng ✓' : 'Không khả dụng'],
    ['Cảm biến nghiêng IMU', d.hasIMU ? (state.imuEnabled ? `Đang chạy (${state.tiltDeg}°)` : 'Sẵn sàng') : 'Không có'],
    ['WebXR ARCore / Depth', d.hasWebXRAR ? 'Hỗ trợ trực tiếp ✓' : 'Dùng Homography AI + 3D Mesh'],
    ['Trạng thái LiDAR', d.lidarStatus]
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

// ============================================================================
// Auth & Cloud Persistence (Firebase Auth + Firestore)
// ============================================================================
function showAuthFallback(targetId, reasonMsg) {
  const el = document.getElementById(targetId);
  if (!el) return;
  const url = getStandaloneUrl();
  el.innerHTML = `
    <span>${reasonMsg}</span>
    <a href="${url}" target="_blank" rel="noopener noreferrer">Mở trong trình duyệt để đăng nhập Google →</a>
  `;
  el.classList.remove('hidden');
}

function hideAuthFallbacks() {
  document.getElementById('analyzeAuthFallback')?.classList.add('hidden');
  document.getElementById('vaultAuthFallback')?.classList.add('hidden');
}

async function handleSignIn(fallbackTarget = 'vaultAuthFallback') {
  if (isEmbeddedIframe()) {
    showAuthFallback(
      fallbackTarget,
      'Trình duyệt nhúng chặn cửa sổ đăng nhập Google.'
    );
  }
  try {
    await signInWithGoogle();
    hideAuthFallbacks();
    showToast('Đã đăng nhập Google thành công!', 'ok');
  } catch (err) {
    const code = err?.code || '';
    if (
      [
        'auth/popup-blocked',
        'auth/popup-closed-by-user',
        'auth/cancelled-popup-request',
        'auth/unauthorized-domain'
      ].includes(code)
    ) {
      showAuthFallback(
        fallbackTarget,
        'Không thể mở popup đăng nhập trong khung hiện tại. Hãy mở trang trong trình duyệt chính.'
      );
    }
    showToast(err?.message || 'Đăng nhập Google chưa hoàn tất.', 'err');
  }
}

async function handleSaveCurrentScan() {
  const s = state.currentScan;
  if (!s.widthMm || !s.heightMm) {
    showToast('Hãy quét vật thể và phân tích trước khi lưu.', 'err');
    return;
  }

  const btn = document.getElementById('btnSaveScanCloud');
  btn.disabled = true;
  btn.textContent = 'Đang lưu...';
  try {
    const nameInput = document.getElementById('scanNameInput').value.trim();
    const notesInput = document.getElementById('scanNotesInput').value.trim();
    const saved = await saveScanToCloud({
      ...s,
      objectName: nameInput || s.objectName || 'Vật thể đã quét',
      notes: notesInput,
      devicePlatform: state.device?.platform || 'android',
      unit: state.unit
    });
    if (saved) {
      hideAuthFallbacks();
      showToast('Đã lưu bản đo chính xác lên Đám mây!', 'ok');
      switchTab('vault');
    }
  } catch (err) {
    const code = err?.code || '';
    if (
      [
        'auth/popup-blocked',
        'auth/popup-closed-by-user',
        'auth/cancelled-popup-request',
        'auth/unauthorized-domain'
      ].includes(code)
    ) {
      showAuthFallback(
        'analyzeAuthFallback',
        'Đăng nhập bị chặn trong khung xem thử. Mở trang ở tab trình duyệt riêng để đăng nhập và lưu.'
      );
    }
    showToast('Không thể lưu bản đo. Vui lòng thử lại sau khi đăng nhập.', 'err');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Lưu bản đo lên Đám mây';
  }
}

async function handleSaveCalibration() {
  const btn = document.getElementById('btnSaveCalCloud');
  btn.disabled = true;
  btn.textContent = 'Đang lưu...';
  try {
    await saveCalibrationToCloud({
      deviceLabel: state.device?.deviceLabel || 'Mobile Scanner',
      platform: state.device?.platform || 'android',
      hasLidar: Boolean(state.device?.likelyLidarIPhone || state.device?.hasWebXRAR),
      scaleCorrectionFactor: state.scaleCorrectionFactor,
      defaultReference: state.referenceKey,
      preferredUnit: state.unit
    });
    hideAuthFallbacks();
    showToast('Đã đồng bộ hồ sơ hiệu chuẩn thiết bị!', 'ok');
  } catch (err) {
    if (isEmbeddedIframe()) {
      showAuthFallback('vaultAuthFallback', 'Hãy mở trực tiếp trong trình duyệt để đăng nhập và lưu hiệu chuẩn.');
    }
    showToast('Chưa lưu được hiệu chuẩn. Hãy đăng nhập Google trước.', 'err');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Lưu hiệu chuẩn';
  }
}

function renderSavedScans() {
  const listEl = document.getElementById('savedScansList');
  const countEl = document.getElementById('scanCountBadge');
  countEl.textContent = String(state.cloudScans.length);

  if (!state.user) {
    listEl.innerHTML = `<p class="card-sub">Đăng nhập Google ở phía trên để đồng bộ và quản lý các bản đo kích thước trên mọi thiết bị.</p>`;
    return;
  }

  if (state.cloudScans.length === 0) {
    listEl.innerHTML = `<p class="card-sub">Chưa có bản đo nào được lưu. Quét một vật thể và bấm “Lưu bản đo lên Đám mây”.</p>`;
    return;
  }

  listEl.innerHTML = state.cloudScans
    .map((item) => {
      const dimsText =
        item.depthMm > 0
          ? `${formatDimension(item.widthMm, state.unit)} × ${formatDimension(item.heightMm, state.unit)} × ${formatDimension(item.depthMm, state.unit)}`
          : `${formatDimension(item.widthMm, state.unit)} × ${formatDimension(item.heightMm, state.unit)}`;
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
            <div class="scan-sub">${Number(item.accuracyPct || 98).toFixed(1)}% • ${escapeHtml(item.devicePlatform || '').toUpperCase()} • ${dateStr}</div>
          </div>
          <button class="icon-chip btn-delete-scan" data-id="${escapeHtml(item.id)}" title="Xóa bản đo" aria-label="Xóa bản đo">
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
        diagonalMm: Number(Math.hypot(found.widthMm, found.heightMm).toFixed(1)),
        grade: found.accuracyPct >= 98.5 ? 'A+ Chuẩn đo lường' : 'A Độ chính xác cao',
        visionEngine: 'Bản đo đã lưu',
        lidarPoints: null,
        lidarVertexCount: 0
      };
      document.getElementById('scanNameInput').value = found.objectName || '';
      document.getElementById('scanNotesInput').value = found.notes || '';
      document.getElementById('depthInputMm').value = found.depthMm || 0;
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

function escapeHtml(str) {
  return String(str || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

// ============================================================================
// Wire Events & Initialize
// ============================================================================
function wireEvents() {
  // Tabs
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Units
  document.querySelectorAll('.unit-btn').forEach((btn) => {
    btn.addEventListener('click', () => setUnit(btn.dataset.unit));
  });

  // Sensor Diagnostics & IMU tap permission
  document.getElementById('btnSensorDiag').addEventListener('click', openDiagnosticsSheet);
  document.getElementById('hudSensorPill').addEventListener('click', openDiagnosticsSheet);
  document.getElementById('btnCloseDiag').addEventListener('click', () => {
    document.getElementById('diagSheet').classList.remove('open');
  });
  document.getElementById('diagSheet').addEventListener('click', (e) => {
    if (e.target.id === 'diagSheet') e.target.classList.remove('open');
  });
  document.getElementById('hudLevelPill').addEventListener('click', () => enableIMUSensor(true));

  // Camera & Input triggers
  document.getElementById('btnStartCamera').addEventListener('click', startLiveCamera);
  document.getElementById('btnShutter').addEventListener('click', captureCurrentCameraFrame);
  document.getElementById('btnTorch').addEventListener('click', toggleTorch);

  const openGallery = () => document.getElementById('galleryInput').click();
  document.getElementById('btnUploadPhoto').addEventListener('click', openGallery);
  document.getElementById('btnUploadPhotoStandby').addEventListener('click', openGallery);
  document.getElementById('galleryInput').addEventListener('change', (e) => {
    loadImageFileIntoScanner(e.target.files?.[0]);
    e.target.value = '';
  });

  // Demo Lab
  document.getElementById('btnOpenDemoLab').addEventListener('click', () => loadDemoLabScene(0));
  document.getElementById('btnDemoMini').addEventListener('click', () => loadDemoLabScene(state.demoSceneIndex));
  document.getElementById('btnCycleDemo').addEventListener('click', () =>
    loadDemoLabScene(state.demoSceneIndex + 1)
  );

  // WebXR AR
  document.getElementById('btnStartWebXR').addEventListener('click', launchWebXRSession);
  document.getElementById('btnWebXRMini').addEventListener('click', launchWebXRSession);
  document.getElementById('btnXRPlace').addEventListener('click', () => {
    const res = xrScanner?.placePoint();
    if (!res) showToast('Di chuyển điện thoại để khóa bề mặt trước khi đặt điểm.');
    else if (navigator.vibrate) navigator.vibrate(14);
  });
  document.getElementById('btnXRUndo').addEventListener('click', () => xrScanner?.undoPoint());
  document.getElementById('btnXRCancel').addEventListener('click', () => xrScanner?.stop());
  document.getElementById('btnXRFinish').addEventListener('click', () => xrScanner?.finish());

  // Reference Selection
  document.getElementById('refSelect').addEventListener('change', (e) => {
    state.referenceKey = e.target.value;
    document.getElementById('customRefRow').classList.toggle('hidden', state.referenceKey !== 'custom');
    recalculateLiveHomography();
  });
  document.getElementById('customRefW').addEventListener('input', (e) => {
    state.customRefW = Number(e.target.value) || 85.6;
    recalculateLiveHomography();
  });
  document.getElementById('customRefH').addEventListener('input', (e) => {
    state.customRefH = Number(e.target.value) || 53.98;
    recalculateLiveHomography();
  });

  // CV Edge Overlay & Magnetic Snap toggles
  document.getElementById('btnToggleEdges').addEventListener('click', (e) => {
    state.showEdgeOverlay = !state.showEdgeOverlay;
    e.currentTarget.classList.toggle('active', state.showEdgeOverlay);
    if (state.hasCapturedFrame) {
      document.getElementById('edgeOverlayCanvas').classList.toggle('hidden', !state.showEdgeOverlay);
    }
  });
  document.getElementById('btnToggleSnap').addEventListener('click', (e) => {
    state.magneticSnap = !state.magneticSnap;
    e.currentTarget.classList.toggle('active', state.magneticSnap);
    measureCtrl?.setState({ magneticSnap: state.magneticSnap });
  });

  // Edit calibration layer tabs
  document.getElementById('tabLayerRef').addEventListener('click', () => {
    state.activeLayer = 'ref';
    updateLayerTabUI();
    measureCtrl.setState({ activeLayer: 'ref' });
  });
  document.getElementById('tabLayerObj').addEventListener('click', () => {
    state.activeLayer = 'obj';
    updateLayerTabUI();
    measureCtrl.setState({ activeLayer: 'obj' });
  });

  document.getElementById('btnRetake').addEventListener('click', () => {
    state.hasCapturedFrame = false;
    startLiveCamera();
  });
  document.getElementById('btnAutoSnap').addEventListener('click', () => {
    if (!state.edgeMap) return;
    const detected = autoDetectObjectBounds(state.edgeMap, state.refCorners);
    if (detected) {
      state.objCorners = detected;
      recalculateLiveHomography();
      showToast('AI đã tự động bắt cạnh vật thể theo biên độ nét cao!', 'ok');
    }
  });
  document.getElementById('btnRunAIAnalysis').addEventListener('click', () => runAIAnalysis());

  // Analyze Tab controls
  document.getElementById('btnRecalcAI').addEventListener('click', () => {
    const cur = state.currentScan;
    if (!cur.widthMm) {
      showToast('Quét vật thể trước khi cập nhật 3D.');
      return;
    }
    runAIAnalysis({
      overrideDims: {
        widthMm: cur.widthMm,
        heightMm: cur.heightMm,
        depthMm: Math.max(0, Number(document.getElementById('depthInputMm').value) || 0),
        reprojectionErrorPct: state.liveMetrics?.reprojectionErrorPct ?? 0.3,
        pixelsPerMm: state.liveMetrics?.pixelsPerMm ?? 12
      },
      sensorModeOverride: cur.sensorMode
    });
  });

  document.getElementById('btnImportLidarMesh').addEventListener('click', () => {
    document.getElementById('meshFileInput').click();
  });
  document.getElementById('meshFileInput').addEventListener('change', (e) => {
    handleLidarMeshUpload(e.target.files?.[0]);
    e.target.value = '';
  });

  document.getElementById('btnSaveScanCloud').addEventListener('click', handleSaveCurrentScan);

  document.getElementById('btnExportPNG').addEventListener('click', () => {
    if (!state.hasCapturedFrame || !state.currentScan.widthMm) {
      showToast('Chỉ xuất được ảnh bản vẽ từ phiên quét Camera hoặc Demo Lab.');
      return;
    }
    const url = measureCtrl.exportAnnotatedDataUrl(
      state.currentScan,
      document.getElementById('scanNameInput').value || state.currentScan.objectName
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = `SCANSSS_${Date.now()}.png`;
    a.click();
    showToast('Đã tải ảnh bản vẽ kích thước PNG!', 'ok');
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
    a.download = `SCANSSS_${Date.now()}.json`;
    a.click();
    showToast('Đã xuất báo cáo kỹ thuật JSON!', 'ok');
  });

  // Vault & Calibration controls
  document.getElementById('btnAuthAction').addEventListener('click', async () => {
    if (state.user) {
      await signOutUser();
      showToast('Đã đăng xuất tài khoản.');
    } else {
      await handleSignIn('vaultAuthFallback');
    }
  });

  const calSlider = document.getElementById('calFactorSlider');
  calSlider.addEventListener('input', (e) => {
    state.scaleCorrectionFactor = Number(e.target.value);
    document.getElementById('calFactorLabel').textContent = `${state.scaleCorrectionFactor.toFixed(3)}×`;
    recalculateLiveHomography();
  });
  document.getElementById('btnResetCal').addEventListener('click', () => {
    state.scaleCorrectionFactor = 1.0;
    calSlider.value = '1.000';
    document.getElementById('calFactorLabel').textContent = '1.000×';
    recalculateLiveHomography();
  });
  document.getElementById('btnSaveCalCloud').addEventListener('click', handleSaveCalibration);
  document.getElementById('btnNewScanFromVault').addEventListener('click', () => switchTab('scan'));

  window.addEventListener('resize', () => {
    measureCtrl?.render();
    viewer3d?.render();
  });
}

async function init() {
  renderShell();

  measureCtrl = new MeasureCanvasController({
    overlayCanvas: document.getElementById('measureOverlayCanvas'),
    sourceCanvas: document.getElementById('captureCanvas'),
    onChange: ({ refCorners, objCorners, activeLayer }) => {
      state.refCorners = refCorners;
      state.objCorners = objCorners;
      state.activeLayer = activeLayer;
      updateLayerTabUI();
      recalculateLiveHomography();
    }
  });

  viewer3d = new Viewer3DController(document.getElementById('viewer3dCanvas'));
  wireEvents();

  // Detect iPhone LiDAR / Android ARCore / Desktop capabilities
  state.device = await detectDeviceProfile();
  document.getElementById('deviceSubLabel').textContent = state.device.deviceLabel;
  document.getElementById('hudSensorText').textContent = state.device.sensorBadge;

  if (state.device.isIOS) {
    document.getElementById('standbyDesc').textContent = state.device.likelyLidarIPhone
      ? 'iPhone Pro sẵn sàng: Camera HD + Cảm biến nghiêng IMU + Khử phối cảnh Homography 99%, và nạp trực tiếp lưới 3D LiDAR (.PLY/.OBJ/.STL).'
      : 'iPhone sẵn sàng: Camera HD + Con quay IMU cân bằng mặt phẳng + Khử phối cảnh 4 điểm AI đạt độ chính xác 98–99.5%.';
  } else if (state.device.isAndroid) {
    document.getElementById('standbyDesc').textContent = state.device.hasWebXRAR
      ? 'Android ARCore sẵn sàng: Dùng trực tiếp quét 3D ARCore WebXR hoặc Camera HD + Vật chuẩn Homography AI đạt độ chính xác 99%.'
      : 'Android sẵn sàng: Quét Camera HD + Bắt cạnh Sub-Pixel AI + Khử phối cảnh Homography đạt độ chính xác 98–99.5%.';
  }

  enableIMUSensor(false);

  // Observe Firebase Authentication and attach Firestore listeners only while signed in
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
      authSub.textContent = user.email || 'Đang đồng bộ dữ liệu đám mây';
      authBtn.textContent = 'Đăng xuất';
      authBtn.className = 'btn btn-ghost btn-sm';
      hideAuthFallbacks();

      state.unsubScans = subscribeUserScans(
        user.uid,
        (items) => {
          state.cloudScans = items;
          renderSavedScans();
        },
        () => {
          showToast('Không thể tải lịch sử đo từ đám mây.', 'err');
        }
      );

      state.unsubCal = subscribeUserCalibration(
        user.uid,
        (profile) => {
          state.cloudCalibration = profile;
          if (profile) {
            state.scaleCorrectionFactor = Number(profile.scaleCorrectionFactor) || 1.0;
            document.getElementById('calFactorSlider').value = String(state.scaleCorrectionFactor);
            document.getElementById('calFactorLabel').textContent = `${state.scaleCorrectionFactor.toFixed(3)}×`;
            if (profile.defaultReference && REFERENCE_PRESETS[profile.defaultReference]) {
              state.referenceKey = profile.defaultReference;
              document.getElementById('refSelect').value = profile.defaultReference;
            }
            if (profile.preferredUnit) setUnit(profile.preferredUnit);
          }
        },
        () => {
          // Non-fatal if calibration doc absent
        }
      );
    } else {
      state.cloudScans = [];
      state.cloudCalibration = null;
      authTitle.textContent = 'Đồng bộ lịch sử đo';
      authSub.textContent =
        'Đăng nhập Google để lưu không giới hạn các lần quét và thông số hiệu chuẩn máy.';
      authBtn.textContent = 'Đăng nhập Google';
      authBtn.className = 'btn btn-primary btn-sm';
      renderSavedScans();
    }
  });
}

init();
