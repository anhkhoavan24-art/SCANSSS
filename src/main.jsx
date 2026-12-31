import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Ruler,
  History,
  CircleHelp,
  Camera,
  ImagePlus,
  LockKeyhole,
  FileBox,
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
import { Guide, LiDAR } from "./Guide";
import { alignModel } from "./align.js";
import { cm } from "./measure";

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
    [mode, setMode] = useState("");
  const [result, setResult] = useState(null),
    [history, setHistory] = useState(historyItems),
    [error, warn] = useState("");
  function start(which = "") {
    warn("");
    show("");
    drop(null);
    setMode(which);

    setResult(null);
    window.scrollTo(0, 0);
  }

  function accept(model) {
    setResult({ ...model, practice: mode === "practice" });
    setMode("");
    drop(null);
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
          mode={mode}
          file={dropped}
          setMode={setMode}
          accept={accept}
          back={() => start()}
        />
      ) : (
        <main className="workspace">
          <Viewer model={result || demo} />
          {!result ? (
            <article key="home" className="home">
              <h1>Quét vật thể 3D</h1>

              <p>
                Chụp 2 hoặc 3 góc liên tiếp. Để lấy kích thước, dùng thẻ ở ảnh
                đầu hoặc nhập chiều cao thật của vật.
              </p>
              {native && (
                <Button onClick={() => native.postMessage("start")}>
                  <Scan />
                  Đo hộp với LiDAR
                </Button>
              )}
              <Button onClick={() => show("intro")}>
                <Camera data-icon="inline-start" />
                Quét bằng camera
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
              <Button variant="outline" onClick={() => show("import")}>
                <FileBox />
                LiDAR trên iPhone · Nhập tệp
              </Button>
              <div className="learn">
                <ScanLine />
                <div>
                  <strong>
                    {native
                      ? "LiDAR sẵn sàng để đo hộp"
                      : "Chụp trước, căn khung sau"}
                  </strong>
                  <button onClick={() => start("practice")}>
                    Thử 3 bước với cốc mẫu
                  </button>
                </div>
              </div>
              <small className="secure">
                <LockKeyhole />
                Ảnh được xử lý ngay trên thiết bị
              </small>
            </article>
          ) : (
            <article key="results" className="results">
              <h1>{result.practice ? "Kết quả mẫu" : "Kích thước ước tính"}</h1>
              <div className="stats">
                {["Dài", "Rộng", "Cao"].map((name, i) => (
                  <div key={name}>
                    {name}
                    <strong>{cm(result.dims[i])}</strong>
                  </div>
                ))}
              </div>
              {result.imported ? (
                <>
                  <p>
                    <b>{result.pointsOnly ? "Đám mây điểm" : "Lưới 3D"}</b> ·{" "}
                    {result.filename}
                  </p>
                  <p>
                    {result.originalPose
                      ? result.angle
                        ? "Đã xoay " +
                          Math.abs(result.angle).toLocaleString("vi-VN", {
                            maximumFractionDigits: 2,
                          }) +
                          "° để thu gọn khung bao."
                        : "Khung bao đã thẳng theo trục ngang."
                      : "Vật đặt chéo? Căn thẳng để đo khung bao sát hơn."}{" "}
                    Cắt bỏ nền và điểm thừa trong ứng dụng quét trước khi đo.
                  </p>
                  <Button onClick={() => setResult(alignModel)}>
                    {result.originalPose ? "Trả về góc gốc" : "Căn thẳng vật"}
                  </Button>
                  <p className="local-file">
                    Bản quét chỉ được mở trên thiết bị.
                  </p>
                  <Button variant="outline" onClick={() => show("import")}>
                    Chọn lại tệp hoặc đơn vị
                  </Button>
                </>
              ) : result.calibration ? (
                <>
                  <p>
                    {result.calibration === "height"
                      ? "Tỉ lệ được tính từ chiều cao bạn nhập."
                      : "Tỉ lệ được tính từ mốc chuẩn ở ảnh đầu."}{" "}
                    Ảnh bên dùng chung chiều cao với ảnh trước.
                  </p>
                  {result.crossCheck != null && (
                    <p className={result.crossCheck > 5 ? "warning" : ""}>
                      Tỉ lệ dài/rộng ở ảnh trên lệch{" "}
                      {result.crossCheck.toFixed(1).replace(".", ",")}% so với
                      hai ảnh đầu. Đây là kiểm tra giữa ảnh, không phải sai số
                      thực.
                    </p>
                  )}
                  <p>
                    {result.silhouettes
                      ? "Dựng từ " +
                        result.silhouettes.length +
                        " góc. Phần lõm và bề mặt bị che có thể thiếu."
                      : "Chỉ hiển thị khung bao theo kích thước. Chưa dựng được bề mặt từ đường viền."}
                  </p>
                </>
              ) : result.lidar ? (
                <p>Khung bao theo 4 điểm đo bằng camera và LiDAR.</p>
              ) : (
                <>
                  <p className={result.mismatch > 3 ? "warning" : ""}>
                    {result.silhouettes
                      ? "Độ lệch lớn nhất giữa các góc là "
                      : "Hai lần đo chiều cao lệch "}
                    {result.mismatch.toFixed(1).replace(".", ",")}%.{" "}
                    {result.mismatch > 3
                      ? "Nên chụp lại và kiểm tra vị trí thẻ."
                      : "Đây là độ lệch giữa hai ảnh, không phải sai số so với kích thước thật."}
                  </p>
                  <p>
                    {result.silhouettes
                      ? "Mô hình ghép từ " +
                        result.silhouettes.length +
                        " đường viền. Các hõm và chi tiết bị che ở mọi góc có thể không hiện ra."
                      : result.profiles.every(Boolean)
                        ? "Hình dựng gần đúng từ hai đường viền. Các mặt khuất và phần lõm có thể khác vật thật."
                        : "Chưa tách được đường viền. Mô hình chỉ thể hiện khung bao theo kích thước đã đo."}
                  </p>
                </>
              )}
              <Button variant="outline" onClick={() => show("verify")}>
                <Ruler />
                Đối chiếu với thước
              </Button>
              {!result.imported && (
                <Button
                  disabled={saved}
                  onClick={() => update([result, ...history])}
                >
                  {saved ? <Check /> : <Bookmark />}
                  {saved ? "Đã lưu trên máy" : "Lưu kết quả"}
                </Button>
              )}
              {!result.pointsOnly && (
                <Button variant="outline" onClick={saveMesh}>
                  <Download />
                  Tải{" "}
                  {result.imported ||
                  result.silhouettes ||
                  result.profiles?.every(Boolean)
                    ? "mô hình"
                    : "khung bao"}{" "}
                  STL (mm)
                </Button>
              )}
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
          {modal === "help" || modal === "intro" ? (
            <Guide
              begin={start}
              help={modal === "help"}
              resume={mode ? () => show("") : null}
            />
          ) : modal === "import" ? (
            <LiDAR
              onResult={(model) => {
                start();
                setResult(model);
              }}
            />
          ) : modal === "verify" && result ? (
            <Verify dims={result.dims} />
          ) : modal === "history" ? (
            <>
              <DialogHeader>
                <DialogTitle>Lịch sử quét</DialogTitle>
                <DialogDescription>
                  Các kết quả bạn lưu trên trình duyệt này.
                </DialogDescription>
              </DialogHeader>{" "}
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
                      {item.practice ? "Mẫu · " : item.lidar ? "LiDAR · " : ""}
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
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
