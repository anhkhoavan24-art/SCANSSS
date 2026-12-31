import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Ruler,
  History,
  CircleHelp,
  Camera,
  ImagePlus,
  LockKeyhole,
  CreditCard,
  ScanLine,
  Trash2,
  Download,
  Bookmark,
  Box,
  Check,
  RefreshCw,
  Scan,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import "@fontsource-variable/hanken-grotesk";
import "./style.css";
import Viewer from "./Viewer";
import ScanPhoto from "./Scan";
import { demo, hull } from "./geometry";
import { combine, cm } from "./measure";

const key = "scansss.history.v1";
function historyItems() {
  try {
    return JSON.parse(localStorage.getItem(key)) || [];
  } catch {
    return [];
  }
}
const native = window.webkit?.messageHandlers?.lidar;
function Verify({ dims }) {
  const [values, set] = useState(["", "", ""]);
  const delta = values.map((s, i) => {
    const actual = Number(s.replace(",", "."));
    return Number.isFinite(actual) && actual > 0
      ? (Math.abs(dims[i] - actual) / actual) * 100
      : null;
  });
  return (
    <>
      <DialogHeader>
        <DialogTitle>Đối chiếu với thước</DialogTitle>
        <DialogDescription>
          Nhập kích thước thực bạn đo bằng thước, tính theo mm. Sai số được tính
          riêng cho từng cạnh.
        </DialogDescription>
      </DialogHeader>
      {values.map((v, i) => (
        <label key={i} className="verify">
          {["Dài", "Rộng", "Cao"][i]}
          <input
            inputMode="decimal"
            value={v}
            placeholder="mm"
            onChange={(e) =>
              set(values.map((x, j) => (j === i ? e.target.value : x)))
            }
          />
          <strong>
            {delta[i] != null
              ? "Lệch " +
                delta[i].toLocaleString("vi-VN", { maximumFractionDigits: 2 }) +
                "%"
              : "—"}
          </strong>
        </label>
      ))}
      {delta.every((v) => v != null) && (
        <p role="status">
          {Math.max(...delta) <= 2
            ? "Cả ba cạnh đều lệch tối đa 2% trong lần đo này."
            : "Ít nhất một cạnh lệch hơn 2%. Hãy kiểm tra lại góc chụp và mốc chuẩn."}
        </p>
      )}
    </>
  );
}
function App() {
  const [dropped, drop] = useState(null);
  const [modal, show] = useState(""),
    [mode, setMode] = useState(""),
    [front, setFront] = useState(null);
  const [result, setResult] = useState(null),
    [history, setHistory] = useState(historyItems),
    [error, warn] = useState("");
  function start(which = "") {
    warn("");
    show("");
    drop(null);
    setMode(which);
    setFront(null);
    setResult(null);
    window.scrollTo(0, 0);
  }
  function accept(view) {
    if (!front) setFront(view);
    else {
      setResult({ ...combine(front, view), practice: mode === "practice" });
      setMode("");
    }
    window.scrollTo(0, 0);
  }
  function update(items) {
    try {
      localStorage.setItem(key, JSON.stringify(items));
      setHistory(items);
      warn("");
    } catch {
      warn(
        "Không lưu được. Hãy kiểm tra dung lượng và quyền lưu của trình duyệt.",
      );
    }
  }
  useEffect(() => {
    if (!native) return;
    window.receiveDepth = (dims) => {
      if (
        Array.isArray(dims) &&
        dims.length === 3 &&
        dims.every((v) => Number.isFinite(v) && v > 0)
      ) {
        start();
        setResult({ dims, lidar: true, id: Date.now() });
      } else warn("Chưa có dữ liệu LiDAR phù hợp. Thử lại ở nơi đủ sáng.");
    };
    return () => {
      delete window.receiveDepth;
    };
  }, []);
  async function saveMesh() {
    try {
      const { STLExporter } = await import(
        "three/addons/exporters/STLExporter.js"
      );
      const mesh = hull(result);
      const data = new STLExporter().parse(mesh, { binary: true });
      mesh.material.dispose();
      mesh.geometry.dispose();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([data], { type: "model/stl" }));
      a.download = "SCANSSS-" + result.id + "-mm.stl";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch {
      warn("Không thể xuất STL trên thiết bị này.");
    }
  }
  const saved = history.some((x) => x.id === result?.id);
  return (
    <>
      <header>
        <nav>
          <button
            className="brand"
            onClick={() => start()}
            aria-label="Trang chủ SCANSSS"
          >
            <img src="./logo.svg" alt="" />
            SCANSSS
          </button>
          <Button variant="ghost" onClick={() => show("history")}>
            <History />
            Lịch sử
          </Button>
          <Button
            variant="outline"
            aria-label="Hướng dẫn"
            onClick={() => show("help")}
          >
            <CircleHelp />
            <span>Hướng dẫn</span>
          </Button>
        </nav>
      </header>
      {mode ? (
        <ScanPhoto
          key={!!front ? "side" : "front"}
          file={!front ? dropped : null}
          mode={mode}
          setMode={setMode}
          front={front}
          accept={accept}
          back={() => (front ? setFront(null) : start())}
        />
      ) : (
        <main className="workspace">
          <Viewer model={result || demo} />
          {!result ? (
            <article className="home">
              <h1>Quét vật thể 3D</h1>
              <p>
                Đo chiều dài, rộng và cao của vật thể từ hai góc chụp bằng điện
                thoại.
              </p>
              <div className="tip">
                <CreditCard />
                <div>
                  <strong>Chuẩn bị một chiếc thẻ</strong>
                  <p>
                    Dùng thẻ nhựa cỡ thẻ ATM làm mốc đo. Bạn cũng có thể dùng
                    giấy A4 hoặc thước.
                  </p>
                </div>
              </div>
              {native && (
                <Button onClick={() => native.postMessage("start")}>
                  <Scan />
                  Quét với LiDAR
                </Button>
              )}
              <Button onClick={() => start("camera")}>
                <Camera data-icon="inline-start" />
                Bắt đầu quét
              </Button>
              <Button
                variant="outline"
                onClick={() => start("upload")}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files[0];
                  if (file) {
                    start("upload");
                    drop(file);
                  }
                }}
              >
                <ImagePlus data-icon="inline-start" />
                Chọn ảnh có sẵn
              </Button>
              <small className="secure">
                <LockKeyhole />
                Ảnh được xử lý ngay trên thiết bị
              </small>
            </article>
          ) : (
            <article className="results">
              <h1>{result.practice ? "Kết quả mẫu" : "Kích thước ước tính"}</h1>
              <div className="stats">
                {["Dài", "Rộng", "Cao"].map((name, i) => (
                  <div key={name}>
                    {name}
                    <strong>{cm(result.dims[i])}</strong>
                  </div>
                ))}
              </div>
              {result.lidar ? (
                <p>Khung bao theo 4 điểm đo bằng camera và LiDAR.</p>
              ) : (
                <>
                  <p className={result.mismatch > 3 ? "warning" : ""}>
                    Hai lần đo chiều cao lệch{" "}
                    {result.mismatch.toFixed(1).replace(".", ",")}%.{" "}
                    {result.mismatch > 3
                      ? "Nên chụp lại và kiểm tra vị trí thẻ."
                      : "Đây là độ lệch giữa hai ảnh, không phải sai số so với kích thước thật."}
                  </p>
                  <p>
                    {result.profiles.every(Boolean)
                      ? "Hình dựng gần đúng từ hai đường viền. Các mặt khuất và phần lõm có thể khác vật thật."
                      : "Chưa tách được đường viền. Mô hình chỉ thể hiện khung bao theo kích thước đã đo."}
                  </p>
                </>
              )}
              <Button variant="outline" onClick={() => show("verify")}>
                <Ruler />
                Đối chiếu với thước
              </Button>
              <Button
                disabled={saved}
                onClick={() => update([result, ...history])}
              >
                {saved ? <Check /> : <Bookmark />}
                {saved ? "Đã lưu trên máy" : "Lưu kết quả"}
              </Button>
              <Button variant="outline" onClick={saveMesh}>
                <Download />
                Tải {result.profiles?.every(Boolean)
                  ? "mô hình"
                  : "khung bao"}{" "}
                STL (mm)
              </Button>
              <Button variant="ghost" onClick={() => start()}>
                <RefreshCw />
                Quét vật khác
              </Button>
            </article>
          )}
        </main>
      )}
      {error && !modal && <p role="alert">{error}</p>}
      <Dialog
        open={!!modal}
        onOpenChange={(open) => {
          if (!open) show("");
        }}
      >
        <DialogContent>
          {modal === "verify" && result ? (
            <Verify dims={result.dims} />
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>
                  {modal === "help" ? "Hướng dẫn quét" : "Lịch sử quét"}
                </DialogTitle>
                <DialogDescription>
                  {modal === "help"
                    ? "Dùng hai ảnh chụp vuông góc để đo vật thể."
                    : "Các kết quả bạn lưu trên trình duyệt này."}
                </DialogDescription>
              </DialogHeader>
              {modal === "help" ? (
                <>
                  <ol>
                    <li>
                      <strong>Đặt thẻ chuẩn</strong>
                      <p>
                        Chọn thẻ trống 85,6 × 54 mm, đặt ngang ngay dưới vật.
                        Mặt thẻ và mặt cần đo phải cách camera như nhau.
                      </p>
                    </li>
                    <li>
                      <strong>Chụp mặt trước</strong>
                      <p>
                        Giữ máy thẳng, tránh bóng đổ và ống kính góc siêu rộng.
                        Căn khung cam sát bốn mép vật. Kéo hai chấm xanh theo
                        cạnh dài của thẻ.
                      </p>
                    </li>
                    <li>
                      <strong>Chụp mặt bên</strong>
                      <p>
                        Xoay vật 90° và lặp lại. Nếu hai chiều cao lệch nhiều,
                        hãy kiểm tra thẻ rồi chụp lại.
                      </p>
                    </li>
                  </ol>
                  <p>
                    Web dùng camera hoặc ảnh có sẵn. LiDAR cần bản iOS cài riêng
                    trên máy hỗ trợ. Hãy kiểm tra lại bằng thước khi cần độ
                    chính xác cao.
                  </p>
                  <Button onClick={() => start("practice")}>
                    <ScanLine />
                    Thử với ảnh mẫu
                  </Button>
                </>
              ) : (
                <>
                  {!history.length && (
                    <div className="empty">
                      <Box />
                      Chưa có kết quả nào
                    </div>
                  )}
                  {history.map((item) => (
                    <div key={item.id} className="row">
                      <button
                        onClick={() => {
                          start();
                          setResult(item);
                        }}
                      >
                        <strong>{item.dims.map(cm).join(" × ")}</strong>
                        <small>
                          {item.practice
                            ? "Mẫu · "
                            : item.lidar
                              ? "LiDAR · "
                              : ""}
                          {new Date(item.id).toLocaleString("vi-VN")}
                        </small>
                      </button>
                      <Button
                        variant="ghost"
                        aria-label="Xóa kết quả"
                        onClick={() => {
                          if (confirm("Xóa kết quả này khỏi thiết bị?"))
                            update(history.filter((h) => h.id !== item.id));
                        }}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  ))}
                  {error && <p role="alert">{error}</p>}
                </>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
