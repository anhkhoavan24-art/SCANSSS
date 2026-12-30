/**
 * SCANSSS WebXR ARCore / ARKit Depth & Hit-Test 3D Scanner
 * Uses real WebXR immersive-ar + hit-test + depth-sensing APIs on supported Android & WebXR devices.
 */

export class WebXRScanner {
  constructor({ overlayRoot, onStatus, onPointsUpdate, onComplete, onError }) {
    this.overlayRoot = overlayRoot;
    this.onStatus = onStatus;
    this.onPointsUpdate = onPointsUpdate;
    this.onComplete = onComplete;
    this.onError = onError;

    this.session = null;
    this.gl = null;
    this.canvas = null;
    this.refSpace = null;
    this.viewerSpace = null;
    this.hitTestSource = null;
    this.latestHitPos = null;
    this.latestDepthMeters = null;
    this.points = []; // Array of {x, y, z} in meters
  }

  async start() {
    if (!navigator.xr) {
      throw new Error('Trình duyệt hiện tại không hỗ trợ WebXR AR.');
    }

    const supported = await navigator.xr.isSessionSupported('immersive-ar');
    if (!supported) {
      throw new Error('Thiết bị chưa hỗ trợ phiên WebXR immersive-ar trực tiếp.');
    }

    const sessionInit = {
      requiredFeatures: ['hit-test'],
      optionalFeatures: ['dom-overlay', 'depth-sensing'],
      depthSensing: {
        usagePreference: ['cpu-optimized'],
        dataFormatPreference: ['luminance-alpha']
      }
    };
    if (this.overlayRoot) {
      sessionInit.domOverlay = { root: this.overlayRoot };
    }

    this.session = await navigator.xr.requestSession('immersive-ar', sessionInit);
    this.points = [];
    this.latestHitPos = null;

    this.canvas = document.createElement('canvas');
    this.gl = this.canvas.getContext('webgl', { xrCompatible: true, alpha: true });
    await this.gl.makeXRCompatible();

    this.session.updateRenderState({
      baseLayer: new window.XRWebGLLayer(this.session, this.gl)
    });

    this.refSpace = await this.session.requestReferenceSpace('local');
    this.viewerSpace = await this.session.requestReferenceSpace('viewer');
    this.hitTestSource = await this.session.requestHitTestSource({ space: this.viewerSpace });

    this.session.addEventListener('end', () => {
      this.cleanup();
    });

    this.onStatus?.({
      active: true,
      hasSurface: false,
      depthMeters: null,
      message: 'Di chuyển chậm điện thoại để ARCore / LiDAR nhận diện bề mặt phẳng...'
    });

    this.session.requestAnimationFrame(this.onXRFrame.bind(this));
  }

  onXRFrame(_time, frame) {
    if (!this.session) return;
    this.session.requestAnimationFrame(this.onXRFrame.bind(this));

    const glLayer = this.session.renderState.baseLayer;
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, glLayer.framebuffer);
    this.gl.clearColor(0, 0, 0, 0);
    this.gl.clear(this.gl.COLOR_BUFFER_BIT | this.gl.DEPTH_BUFFER_BIT);

    // Probe real WebXR Depth Sensing buffer if supported by hardware
    const pose = frame.getViewerPose(this.refSpace);
    if (pose && typeof frame.getDepthInformation === 'function') {
      try {
        const view = pose.views[0];
        const depthInfo = frame.getDepthInformation(view);
        if (depthInfo) {
          const centerDepth = depthInfo.getDepthInMeters(0.5, 0.5);
          if (Number.isFinite(centerDepth) && centerDepth > 0.05 && centerDepth < 10) {
            this.latestDepthMeters = Number(centerDepth.toFixed(3));
          }
        }
      } catch {
        // Depth sensing optional on devices without depth API
      }
    }

    if (this.hitTestSource) {
      const results = frame.getHitTestResults(this.hitTestSource);
      if (results.length > 0) {
        const hitPose = results[0].getPose(this.refSpace);
        if (hitPose) {
          const p = hitPose.transform.position;
          this.latestHitPos = { x: p.x, y: p.y, z: p.z };
          this.onStatus?.({
            active: true,
            hasSurface: true,
            depthMeters: this.latestDepthMeters,
            message:
              this.points.length === 0
                ? 'Đã khóa bề mặt 3D! Chạm "Đặt điểm" để đo cạnh đầu tiên.'
                : this.points.length === 1
                ? 'Di chuyển tâm tới góc tiếp theo để đo Chiều rộng.'
                : this.points.length === 2
                ? 'Đặt điểm thứ 3 để đo Chiều dài (hoặc Hoàn tất).'
                : 'Đặt điểm thứ 4 (Chiều cao) hoặc bấm Hoàn tất để phân tích AI.'
          });
        }
      } else {
        this.latestHitPos = null;
        this.onStatus?.({
          active: true,
          hasSurface: false,
          depthMeters: this.latestDepthMeters,
          message: 'Hướng camera vào bề mặt đủ sáng để khóa lưới đo 3D...'
        });
      }
    }
  }

  placePoint() {
    if (!this.latestHitPos) return null;
    const pt = { ...this.latestHitPos };
    this.points.push(pt);

    const summary = this.computeCurrentMeasurements();
    this.onPointsUpdate?.(this.points, summary);
    return summary;
  }

  undoPoint() {
    this.points.pop();
    const summary = this.computeCurrentMeasurements();
    this.onPointsUpdate?.(this.points, summary);
  }

  computeCurrentMeasurements() {
    const distMm = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * 1000;
    const widthMm = this.points.length >= 2 ? Number(distMm(this.points[0], this.points[1]).toFixed(1)) : 0;
    const heightMm = this.points.length >= 3 ? Number(distMm(this.points[1], this.points[2]).toFixed(1)) : 0;
    const depthMm = this.points.length >= 4 ? Number(distMm(this.points[2], this.points[3]).toFixed(1)) : 0;
    return {
      pointCount: this.points.length,
      widthMm,
      heightMm,
      depthMm,
      depthMeters: this.latestDepthMeters
    };
  }

  async finish() {
    const summary = this.computeCurrentMeasurements();
    await this.stop();
    if (summary.widthMm > 0) {
      this.onComplete?.({
        widthMm: summary.widthMm,
        heightMm: summary.heightMm || summary.widthMm,
        depthMm: summary.depthMm,
        depthMeters: summary.depthMeters
      });
    }
  }

  async stop() {
    if (this.session) {
      try {
        await this.session.end();
      } catch {
        // Ignore already ended
      }
    }
    this.cleanup();
  }

  cleanup() {
    this.hitTestSource = null;
    this.session = null;
    this.latestHitPos = null;
    this.onStatus?.({ active: false, hasSurface: false, depthMeters: null, message: '' });
  }
}
