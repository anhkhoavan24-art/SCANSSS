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
  CirclePlay,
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
import { Tutorial } from "./Tutorial.jsx";
import { Guide, LiDAR } from "./Guide";
import { alignModel } from "./align.js";
import { cm } from "./measure";
import { withMeasurements } from "./session.js";

const key = "scansss.history.v1";
function historyItems() {
  try {
    return JSON.parse(localStorage.getItem(key)) || [];
  } catch {
    return [];
  }
}
const native = window.webkit?.messageHandlers?.lidar;
function Verify({ model, onResult }) {
  const dims = model.originalDims || model.dims;
  const [values, set] = useState(() =>
    [0, 1, 2].map((i) => model.measured?.[i]?.toString() || ""),
  );
  const numbers = values.map((v) =>
    v.trim() ? Number(v.replace(",", ".")) : null,
  );
  const valid = (n) => Number.isFinite(n) && n >= 1 && n <= 100000;
  const invalid = numbers.some((n) => n != null && !valid(n));
  const delta = numbers.map((v, i) =>
    valid(v) ? ((dims[i] - v) * 100) / v : null,
  );
  const format = (n) =>
    Math.abs(n).toLocaleString("vi-VN", { maximumFractionDigits: 1 });
  return (
    <>
      <DialogHeader>
        <DialogTitle>Đối chiếu với thước</DialogTitle>
        <DialogDescription>
          Nhập số đo thật theo mm. Dài là bề ngang ảnh trước, rộng là bề ngang
          ảnh bên. Để trống chiều chưa đo.
        </DialogDescription>
      </DialogHeader>
      <div className="compare-head">
        <span>Ban đầu</span>
        <span>Thước (mm)</span>
        <span>Sai lệch</span>
      </div>
      {values.map((v, i) => (
        <label key={i} className="verify compare-axis">
          <span>
            {["Dài", "Rộng", "Cao"][i]}
            <small>{format(dims[i])} mm</small>
          </span>
          <input
            inputMode="decimal"
            aria-label={["Dài", "Rộng", "Cao"][i] + " (mm)"}
            value={v}
            placeholder="mm"
            onChange={(e) =>
              set(values.map((x, j) => (i === j ? e.target.value : x)))
            }
          />
          <strong className={Math.abs(delta[i]) > 2 ? "excess" : ""}>
            {delta[i] != null
              ? delta[i] === 0
                ? "Khớp"
                : (delta[i] > 0 ? "Dư " : "Thiếu ") + format(delta[i]) + "%"
              : "—"}
          </strong>
        </label>
      ))}
      {invalid ? (
        <p role="alert">Nhập số đo từ 1 đến 100.000 mm.</p>
      ) : delta.some((n) => Math.abs(n) > 2) ? (
        <p className="warning">
          Có chiều lệch hơn 2%. Hãy kiểm tra lại đường viền, góc chụp và vị trí
          mốc.
        </p>
      ) : (
        delta.every((n) => n != null) && (
          <p>Cả ba chiều đều lệch tối đa 2% trong lần đo này.</p>
        )
      )}
      {!model.imported && !model.lidar && (
        <>
          <p>
            Áp dụng sẽ co giãn mô hình theo từng chiều đã nhập. Chiều để trống
            giữ số ước tính gốc.
          </p>
          <Button
            disabled={invalid || !numbers.some(valid)}
            onClick={() => onResult(withMeasurements(model, numbers))}
          >
            Áp dụng số đo thật
          </Button>
          {model.originalDims && (
            <Button
              variant="outline"
              onClick={() => {
                const { originalDims, measured, ...rest } = model;
                onResult({ ...rest, id: Date.now(), dims: originalDims });
              }}
            >
              Khôi phục số đo gốc
            </Button>
          )}
        </>
      )}
    </>
  );
}
function App() {
  const [previousDialog, returnTo] = useState("");
  function watch() {
    returnTo(modal);
    show("video");
  }
  const [draft, retain] = useState(null);
  const [dropped, drop] = useState(null);
  const [modal, show] = useState(""),
    [mode, setMode] = useState("");
  const [result, setResult] = useState(null),
    [history, setHistory] = useState(historyItems),
    [error, warn] = useState("");
  function start(which = "") {
    retain(null);
    warn("");
    show("");
    drop(null);
    setMode(which);

    setResult(null);
    window.scrollTo(0, 0);
  }

  function accept(model, session) {
    retain(session);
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
          draft={draft}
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
                Chọn Hộp, Quả tròn dẹt hoặc Vật bất kỳ. Chụp 2 hoặc 3 góc với
                thẻ làm mốc hoặc nhập chiều cao thật.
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
                <button onClick={watch}>
                  <CirclePlay /> Xem video hướng dẫn <span>1:20</span>
                </button>
                <button onClick={() => start("practice")}>
                  Thử 3 bước với cốc mẫu
                </button>
              </div>
              <small className="secure">
                <LockKeyhole />
                Ảnh được xử lý ngay trên thiết bị
              </small>
            </article>
          ) : (
            <article key="results" className="results">
              <h1>
                {result.practice
                  ? "Kết quả mẫu"
                  : result.measured
                    ? "Kích thước đã chỉnh"
                    : "Kích thước ước tính"}
              </h1>
              <div className="stats">
                {["Dài", "Rộng", "Cao"].map((name, i) => (
                  <div key={name}>
                    {name}
                    <strong>{cm(result.dims[i])}</strong>
                    {(result.measured || result.calibration === "height") && (
                      <small>
                        {result.measured?.[i] != null
                          ? "Thước"
                          : result.calibration === "height" && i === 2
                            ? "Bạn nhập"
                            : "Ước tính"}
                      </small>
                    )}
                  </div>
                ))}
              </div>
              {result.boxMode && (
                <p>
                  <b>Đo theo mặt hộp.</b> Dài là bề ngang mặt trước, rộng là bề
                  ngang mặt phải. Kiểm tra khung xanh ôm đúng thẻ nếu cả ba
                  chiều cùng bị lệch.
                </p>
              )}
              {result.fruit && (
                <p>
                  <b>Đo theo viền quả.</b> Hai bề ngang được đo riêng. Chiều cao
                  theo trục ngắn của thân quả hoặc theo số bạn nhập.
                </p>
              )}
              {result.silhouettes &&
                result.profiles?.[0] &&
                result.profiles[1] && (
                  <>
                    <div
                      className="shape-options"
                      role="group"
                      aria-label="Cách dựng hình"
                    >
                      {[false, true].map((round) => (
                        <button
                          key={String(round)}
                          aria-pressed={!!result.rounded === round}
                          onClick={() => {
                            if (round !== !!result.rounded)
                              setResult({
                                ...result,
                                rounded: round,
                                id: Date.now(),
                              });
                          }}
                        >
                          {round ? "Vật tròn" : "Theo đường viền"}
                        </button>
                      ))}
                    </div>
                    {result.rounded && (
                      <p>
                        Công tắc này chỉ đổi hình 3D. Để đo lại thân quả, chọn
                        “Chỉnh lại ảnh và mốc đo” rồi “Quả tròn dẹt”.
                      </p>
                    )}
                  </>
                )}
              {draft && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setResult(null);
                    setMode(draft.mode);
                    window.scrollTo(0, 0);
                  }}
                >
                  Chỉnh lại ảnh và mốc đo
                </Button>
              )}
              {result.measured && (
                <p>
                  Số đo ban đầu là {result.originalDims.map(cm).join(" × ")}.
                  Các chiều ghi “Thước” dùng số bạn nhập.
                </p>
              )}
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
                  {result.qualityWarning && (
                    <p className="warning">{result.qualityWarning}</p>
                  )}
                  {result.calibration === "multi" ? (
                    <p>
                      Đo riêng bằng thẻ ở từng góc. Độ lệch giữa các lần đo{" "}
                      {result.checks
                        .map(
                          (c) =>
                            c.axis.toLowerCase() +
                            " " +
                            c.pct.toFixed(1).replace(".", ",") +
                            "%",
                        )
                        .join(" · ")}
                      .
                    </p>
                  ) : (
                    <p>
                      {result.calibration === "height"
                        ? "Tỉ lệ được tính từ chiều cao bạn nhập."
                        : "Tỉ lệ được tính từ mốc chuẩn ở ảnh đầu."}{" "}
                      Ảnh bên dùng chung chiều cao với ảnh trước.
                    </p>
                  )}
                  {!result.qualityWarning && result.crossCheck != null && (
                    <p className={result.crossCheck > 3 ? "warning" : ""}>
                      Tỉ lệ dài/rộng ở ảnh trên lệch{" "}
                      {result.crossCheck.toFixed(1).replace(".", ",")}% so với
                      hai ảnh đầu. Đây là kiểm tra giữa ảnh, không phải sai số
                      thực.
                    </p>
                  )}
                  <p>
                    {result.boxMode
                      ? "Mô hình hộp chữ nhật theo số đo từ " +
                        result.viewCount +
                        " góc."
                      : result.rounded
                        ? "Mô hình tròn chỉ ước tính hình dáng."
                        : result.silhouettes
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
                  result.boxMode ||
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
        <DialogContent
          key={modal}
          className={modal === "video" ? "tutorial" : undefined}
        >
          {modal === "video" ? (
            <Tutorial
              resume={!!mode}
              onReturn={() => show(mode ? "" : previousDialog)}
            />
          ) : modal === "help" || modal === "intro" ? (
            <Guide
              begin={start}
              watch={watch}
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
            <Verify
              model={result}
              onResult={(updated) => {
                show("");
                setResult(updated);
                window.scrollTo(0, 0);
              }}
            />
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
                      {item.measured
                        ? "Đã chỉnh · "
                        : item.practice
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
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
