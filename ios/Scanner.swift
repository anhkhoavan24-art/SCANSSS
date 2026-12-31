import UIKit
import WebKit
import ARKit
import AVFoundation
import SceneKit

@main
class App: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let appWindow = UIWindow(frame: UIScreen.main.bounds)
        appWindow.rootViewController = ScannerWebView()
        appWindow.makeKeyAndVisible()
        window = appWindow
        return true
    }
}

final class ScannerWebView: UIViewController, WKScriptMessageHandler, WKNavigationDelegate {
    private var web: WKWebView!
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .white
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        if ARWorldTrackingConfiguration.supportsFrameSemantics(.sceneDepth) {
            config.userContentController.add(self, name: "lidar")
        }
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        view.addSubview(web)
        web.translatesAutoresizingMaskIntoConstraints = false
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([web.topAnchor.constraint(equalTo: safe.topAnchor),
            web.bottomAnchor.constraint(equalTo: safe.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: safe.trailingAnchor)])
        guard let url = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "Web") else { return }
        web.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
    }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url?.isFileURL == true ? .allow : .cancel)
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.isFileURL == true,
              message.name == "lidar", message.body as? String == "start", presentedViewController == nil else { return }
        AVCaptureDevice.requestAccess(for: .video) { [weak self] allowed in
            DispatchQueue.main.async {
                guard let self = self else { return }
                guard allowed else {
                    self.web.evaluateJavaScript("window.receiveDepth(null)")
                    return
                }
                let capture = DepthController()
                capture.modalPresentationStyle = .fullScreen
                capture.finished = { [weak self] dimensions in
                    guard let bytes = try? JSONEncoder().encode(dimensions),
                          let json = String(data: bytes, encoding: .utf8) else { return }
                    self?.web.evaluateJavaScript("window.receiveDepth(\(json))")
                }
                self.present(capture, animated: true)
            }
        }
    }
}

// Measure three adjacent edges of a box. All taps refer to one frozen camera frame.
final class DepthController: UIViewController {
    var finished: (([Float]) -> Void)?
    private let scene = ARSCNView()
    private let text = UILabel()
    private let capture = UIButton(type: .system)
    private var frame: ARFrame?
    private var points: [SIMD3<Float>] = []
    private var markers: [UIView] = []
    private let hints = ["Chạm góc chung của ba cạnh.", "Chạm đầu kia của cạnh dài.", "Chạm đầu kia của cạnh rộng.", "Chạm đầu kia của cạnh cao."]
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        scene.frame = view.bounds
        scene.autoresizingMask = [.flexibleWidth,.flexibleHeight]
        view.addSubview(scene)
        scene.addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(selectPoint(_:))))
        text.numberOfLines = 0
        text.textAlignment = .center
        text.textColor = .white
        text.backgroundColor = UIColor.black.withAlphaComponent(0.65)
        let cancel = UIButton(type: .system)
        cancel.setTitle("Hủy", for: .normal)
        cancel.addTarget(self, action: #selector(close), for: .touchUpInside)
        let retry = UIButton(type: .system)
        retry.setTitle("Chụp lại", for: .normal)
        retry.addTarget(self, action: #selector(start), for: .touchUpInside)
        capture.setTitle("Chụp", for: .normal)
        capture.addTarget(self, action: #selector(freeze), for: .touchUpInside)
        let bar = UIStackView(arrangedSubviews: [cancel,capture,retry])
        bar.distribution = .fillEqually
        bar.backgroundColor = .black
        bar.tintColor = .white
        for item in [text as UIView,bar as UIView] {
            view.addSubview(item)
            item.translatesAutoresizingMaskIntoConstraints = false
            item.leadingAnchor.constraint(equalTo: view.leadingAnchor).isActive = true
            item.trailingAnchor.constraint(equalTo: view.trailingAnchor).isActive = true
        }
        text.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor).isActive = true
        text.heightAnchor.constraint(greaterThanOrEqualToConstant: 70).isActive = true
        bar.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor).isActive = true
        bar.heightAnchor.constraint(equalToConstant: 60).isActive = true
    }
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        start()
    }
    override func viewWillDisappear(_ animated: Bool) {
        scene.session.pause()
        super.viewWillDisappear(animated)
    }
    @objc private func close() { dismiss(animated: true) }
    @objc private func start() {
        frame = nil
        points.removeAll()
        markers.forEach { $0.removeFromSuperview() }
        markers.removeAll()
        text.text = "Giữ máy dọc, thấy rõ ba cạnh kề của hộp. Giữ yên rồi chụp."
        capture.isEnabled = true
        let config = ARWorldTrackingConfiguration()
        config.frameSemantics.insert(.sceneDepth)
        scene.session.run(config, options: [.resetTracking])
    }
    @objc private func freeze() {
        guard let current = scene.session.currentFrame, current.sceneDepth != nil,
              case .normal = current.camera.trackingState else {
            text.text = "Chờ LiDAR ổn định. Di chuyển máy nhẹ rồi thử lại."
            return
        }
        frame = current
        scene.session.pause()
        let image = UIImageView(frame: scene.bounds)
        image.contentMode = .scaleAspectFill
        image.clipsToBounds = true
        image.image = UIImage(ciImage: CIImage(cvPixelBuffer: current.capturedImage), scale: 1, orientation: .right)
        scene.addSubview(image)
        markers.append(image)
        capture.isEnabled = false
        text.text = hints[0]
    }
    private func unproject(_ p: CGPoint, _ frame: ARFrame) -> SIMD3<Float>? {
        let s = scene.bounds.size
        let inverse = frame.displayTransform(for: .portrait, viewportSize: s).inverted()
        let uv = CGPoint(x: p.x/s.width, y: p.y/s.height).applying(inverse)
        guard let depth = frame.sceneDepth, let confidence = depth.confidenceMap else { return nil }
        let buffer = depth.depthMap
        let w = CVPixelBufferGetWidth(buffer), h = CVPixelBufferGetHeight(buffer)
        let x = Int(uv.x*CGFloat(w)), y = Int(uv.y*CGFloat(h))
        guard x > 0, x < w-1, y > 0, y < h-1,
              CVPixelBufferGetWidth(confidence) == w, CVPixelBufferGetHeight(confidence) == h else { return nil }
        CVPixelBufferLockBaseAddress(buffer, .readOnly)
        CVPixelBufferLockBaseAddress(confidence, .readOnly)
        defer {
            CVPixelBufferUnlockBaseAddress(buffer, .readOnly)
            CVPixelBufferUnlockBaseAddress(confidence, .readOnly)
        }
        guard let zBase = CVPixelBufferGetBaseAddress(buffer),
              let cBase = CVPixelBufferGetBaseAddress(confidence) else { return nil }
        var samples: [Float] = []
        for j in y-1...y+1 {
            for i in x-1...x+1 {
                let value = zBase.load(fromByteOffset: j*CVPixelBufferGetBytesPerRow(buffer)+4*i, as: Float.self)
                let level = cBase.load(fromByteOffset: j*CVPixelBufferGetBytesPerRow(confidence)+i, as: UInt8.self)
                if level >= 1 && value.isFinite && value > 0.1 && value < 5 { samples.append(value) }
            }
        }
        guard samples.count >= 4 else { return nil }
        samples.sort()
        let z = samples[samples.count/2]
        guard samples.filter({ abs($0-z) < 0.025 }).count >= 4 else { return nil }
        let k = frame.camera.intrinsics, r = frame.camera.imageResolution
        return SIMD3<Float>((Float(uv.x*r.width)-k[2].x)*z/k[0].x,
                            (Float(uv.y*r.height)-k[2].y)*z/k[1].y, z)
    }
    @objc private func selectPoint(_ tap: UITapGestureRecognizer) {
        guard let frame = frame, points.count < 4 else { return }
        let p = tap.location(in: scene)
        guard let world = unproject(p, frame) else {
            text.text = "Độ sâu chưa ổn định. " + hints[points.count]
            return
        }
        if let origin = points.first {
            let delta = world-origin
            guard simd_length(delta) > 0.015, points.dropFirst().allSatisfy({
                abs(simd_dot(simd_normalize($0-origin), simd_normalize(delta))) < 0.35
            }) else {
                text.text = "Cạnh quá ngắn hoặc không vuông góc. " + hints[points.count]
                return
            }
        }
        points.append(world)
        let dot = UIView(frame: CGRect(x:p.x-6,y:p.y-6,width:12,height:12))
        dot.backgroundColor = .systemOrange
        dot.layer.cornerRadius = 6
        scene.addSubview(dot)
        markers.append(dot)
        if points.count < 4 { text.text = hints[points.count]; return }
        let dimensions = points.dropFirst().map { simd_distance($0,points[0])*1000 }
        dismiss(animated: true) { [finished] in finished?(dimensions) }
    }
}
