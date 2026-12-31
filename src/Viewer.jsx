import React, { useEffect, useRef, useState } from "react";
import * as T from "three";
import { Box, Maximize, Minimize, Rotate3D, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cm, clamp } from "./measure";
import { speaker, hull } from "./geometry";

export default function Viewer({ model }) {
  const host = useRef(),
    reset = useRef(),
    [full, setFull] = useState(false),
    [error, setError] = useState(false);
  useEffect(() => {
    const esc = (e) => {
      if (e.key === "Escape") setFull(false);
    };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, []);
  useEffect(() => {
    setError(false);
    const area = host.current,
      canvas = area.querySelector("canvas"),
      overlay = area.querySelector("svg");
    let renderer;
    try {
      renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
    } catch {
      setError("Bật WebGL để xoay mô hình 3D.");
      return;
    }
    const scene = new T.Scene();
    let object;
    try {
      object = model.sample ? speaker() : hull(model);
    } catch (e) {
      renderer.dispose();
      setError(e.message || "Mô hình quá phức tạp. Thử lại với nền trơn.");
      return;
    }
    const [w, d, h] = model.dims,
      span = Math.max(w, d, h);
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, span * 15);
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    scene.add(object, new T.HemisphereLight(0xfffaf5, 0xc5ccd6, 1.35));
    function light(x, y, z, power, color) {
      const source = new T.DirectionalLight(color, power);
      source.position.set(x, y, z);
      scene.add(source);
    }
    light(-4, 6, 3, 2.35, 0xfffaf5);
    light(1, 4, -4, 3, 0xffffff);
    light(4, 1, 2, 0.5, 0xeaf0ff);
    let az = 0.615,
      el = 0.41,
      drag = null;
    const shadow = area.querySelector("div");
    function render() {
      const W = area.clientWidth,
        H = area.clientHeight;
      if (!W || !H) return;
      const margin = W < 500 ? 42 : 78;
      const s = Math.min(
        (W - margin * 2) / Math.hypot(w, d),
        (H - (W < 500 ? 120 : 168)) / (h + 0.54 * Math.hypot(w, d)),
      );
      const scale = Math.max(0.000001, s);
      camera.left = -W / (2 * scale);
      camera.right = -camera.left;
      camera.top = (H / 2 - 6) / scale;
      camera.bottom = -(H / 2 + 6) / scale;
      camera.position.setFromSphericalCoords(span * 4, Math.PI / 2 - el, az);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      function project(x, y, z) {
        const p = new T.Vector3(x, y, z).project(camera);
        return [((p.x + 1) * W) / 2, ((1 - p.y) * H) / 2];
      }
      const x = (w / 2) * (Math.sin(az) >= 0 ? 1 : -1),
        z = (d / 2) * (Math.cos(az) >= 0 ? 1 : -1),
        y = h / 2;
      const bottom = project(x, -y, z),
        left = project(-x, -y, z),
        right = project(x, -y, -z),
        top = project(-x, y, z);
      const offset = W < 500 ? 19 : 32;
      function measure(a, b, dx, dy, value, index) {
        const group = overlay.children[index],
          A = [a[0] + dx, a[1] + dy],
          B = [b[0] + dx, b[1] + dy];
        group.children[0].setAttribute(
          "d",
          "M" + a + "L" + A + " M" + b + "L" + B,
        );
        group.children[1].setAttribute("d", "M" + A + "L" + B);
        group.children[2].setAttribute("transform", "translate(" + A + ")");
        group.children[3].setAttribute("transform", "translate(" + B + ")");
        const label = area.querySelectorAll("span")[index];
        label.textContent = cm(value);
        const half = label.offsetWidth / 2 + 4;
        label.style.left = clamp((A[0] + B[0]) / 2, half, W - half) + "px";
        label.style.top = (A[1] + B[1]) / 2 + "px";
        const visible =
          Math.hypot(A[0] - B[0], A[1] - B[1]) > 30 &&
          Math.abs(Math.sin(az)) > 0.1 &&
          Math.abs(Math.cos(az)) > 0.1;
        group.style.visibility = label.style.visibility = visible
          ? "visible"
          : "hidden";
      }
      measure(left, bottom, 0, offset, w, 0);
      measure(bottom, right, 0, offset, d, 1);
      measure(left, top, Math.sign(left[0] - bottom[0]) * offset, 0, h, 2);
      shadow.style.width = w * scale + "px";
      shadow.style.height = d * scale + "px";
      shadow.style.transform =
        "translate(-50%,-50%) translateY(" +
        (project(0, -y, 0)[1] - H / 2) +
        "px) scaleY(" +
        Math.sin(el) +
        ") rotate(" +
        az +
        "rad)";
    }
    function resize() {
      renderer.setSize(area.clientWidth, area.clientHeight, false);
      render();
    }
    const observer = new ResizeObserver(resize);
    observer.observe(area);
    area.onpointerdown = (e) => {
      area.setPointerCapture(e.pointerId);
      drag = [e.clientX, e.clientY, az, el];
    };
    area.onpointermove = (e) => {
      if (drag) {
        az = drag[2] - (e.clientX - drag[0]) * 0.011;
        el = clamp(drag[3] + (e.clientY - drag[1]) * 0.007, 0.09, 1.28);
        render();
      }
    };
    area.onpointercancel =
      area.onpointerup =
      area.onlostpointercapture =
        () => {
          drag = null;
        };
    area.onkeydown = (e) => {
      if (!e.key.startsWith("Arrow")) return;
      e.preventDefault();
      az += e.key === "ArrowRight" ? 0.2 : e.key === "ArrowLeft" ? -0.2 : 0;
      el = clamp(
        el + (e.key === "ArrowUp" ? 0.1 : e.key === "ArrowDown" ? -0.1 : 0),
        0.09,
        1.28,
      );
      render();
    };
    reset.current = () => {
      az = 0.615;
      el = 0.41;
      render();
    };
    resize();
    return () => {
      observer.disconnect();
      scene.traverse((m) => {
        m.geometry?.dispose();
        m.material?.map?.dispose();
        m.material?.dispose();
      });
      renderer.dispose();
    };
  }, [model]);
  return (
    <section className={"viewer" + (full ? " expanded" : "")}>
      <div
        ref={host}
        tabIndex={0}
        role="img"
        aria-label={
          "Mô hình 3D. Kéo hoặc dùng phím mũi tên để xoay. " +
          model.dims.map(cm).join(" × ")
        }
        className="stage"
      >
        <div className="shadow3d" />
        <canvas />
        <svg width="100%" height="100%" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <g key={i}>
              <path strokeDasharray="3 3" opacity=".75" />
              <path />
              <circle r="4" />
              <circle r="4" />
            </g>
          ))}
        </svg>
        <span />
        <span />
        <span />
      </div>
      {error && (
        <div className="fallback">
          <Box />
          {model.dims.map(cm).join(" × ")}
          <p>{error}</p>
        </div>
      )}
      <div className="tag">
        <Box />
        {model.sample
          ? "Vật mẫu"
          : model.imported
            ? model.pointsOnly
              ? "Đám mây điểm"
              : "Lưới 3D"
            : model.boxMode
              ? "Mặt hộp"
              : model.fruit
                ? "Quả tròn dẹt"
                : model.rounded
                  ? "Lát cắt elip"
                  : model.silhouettes
                    ? model.silhouettes.length + " góc chụp"
                    : model.profiles?.every(Boolean)
                      ? "Dựng từ ảnh"
                      : "Khung bao"}
      </div>
      <Button
        variant="ghost"
        className="expand"
        onClick={() => setFull(!full)}
        aria-label={full ? "Thu nhỏ" : "Phóng to"}
      >
        {full ? <Minimize /> : <Maximize />}
      </Button>
      <div className="rotate">
        <Rotate3D /> Kéo để xoay
      </div>
      <Button
        variant="ghost"
        className="reset"
        onClick={() => reset.current?.()}
        aria-label="Đặt lại góc nhìn"
      >
        <RotateCcw />
      </Button>
    </section>
  );
}
