import React, { useRef, useState, useEffect } from "react";
import {
  Camera,
  ImagePlus,
  RefreshCcw,
  Check,
  ChevronLeft,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { analyse, measure, profile, clamp, cm } from "./measure";

function decode(source) {
  const w = source.videoWidth || source.naturalWidth || source.width,
    h = source.videoHeight || source.naturalHeight || source.height;
  if (!w || !h) throw Error();
  const c = document.createElement("canvas"),
    ctx = c.getContext("2d", { willReadFrequently: true }),
    ratio = Math.min(1, 1800 / Math.max(w, h));
  c.width = Math.round(w * ratio);
  c.height = Math.round(h * ratio);
  ctx.drawImage(source, 0, 0, c.width, c.height);
  const pixels = ctx.getImageData(0, 0, c.width, c.height);
  return { pixels, url: c.toDataURL("image/jpeg", 0.94), ...analyse(pixels) };
}

function practice(side) {
  const c = document.createElement("canvas"),
    ctx = c.getContext("2d");
  c.width = 900;
  c.height = 1000;
  ctx.fillStyle = "#eeeae4";
  ctx.fillRect(0, 0, 900, 1000);
  const w = side ? 300 : 600;
  ctx.fillStyle = "#394247";
  ctx.beginPath();
  ctx.roundRect(450 - w / 2, 106, w, 460, 48);
  ctx.fill();
  ctx.fillStyle = "#ff561c";
  ctx.fillRect(450 - w / 2, 310, w, 40);
  ctx.fillStyle = "#406aa9";
  ctx.beginPath();
  ctx.roundRect(279, 668, 342, 216, 14);
  ctx.fill();
  ctx.fillStyle = "white";
  ctx.font = "bold 36px sans-serif";
  ctx.fillText("85,6 mm", 371, 745);
  return decode(c);
}
export default function Scan({ file, mode, setMode, front, accept, back }) {
  const video = useRef(),
    picker = useRef(),
    native = useRef(),
    frame = useRef(),
    drag = useRef();
  const [photo, setPhoto] = useState(() =>
    mode === "practice" ? practice(front) : null,
  );
  const [err, error] = useState(""),
    [live, ready] = useState(false),
    [busy, loading] = useState(false);
  const [refSize, setRefSize] = useState(front?.refSize || "85.6"),
    [custom, setCustom] = useState(front?.custom || "100");
  const [edited, edit] = useState(false);
  const [active, setActive] = useState(null);
  const mm = Number(refSize === "custom" ? custom.replace(",", ".") : refSize);
  useEffect(() => {
    if (mode !== "camera" || photo) return;
    let stream,
      closed = false;
    ready(false);
    error("");
    async function open() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 2560 },
            height: { ideal: 1920 },
          },
          audio: false,
        });
        if (closed) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        video.current.srcObject = stream;
        await video.current.play();
        if (!closed) ready(true);
      } catch {
        if (!closed)
          error(
            "Không mở được camera. Hãy cấp quyền camera hoặc chọn ảnh có sẵn.",
          );
      }
    }
    open();
    return () => {
      closed = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [mode, photo !== null]);
  useEffect(() => {
    if (file) read(file);
  }, [file]);
  async function read(file) {
    if (!file || busy) return;
    loading(true);
    error("");
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      setPhoto(decode(img));
    } catch {
      error("Không đọc được ảnh. Hãy thử tệp JPEG hoặc PNG.");
    } finally {
      URL.revokeObjectURL(url);
      loading(false);
    }
  }
  function capture() {
    try {
      setPhoto(decode(video.current));
      error("");
    } catch {
      error("Chưa nhận được ảnh. Vui lòng chụp lại.");
    }
  }
  function place(index, x, y) {
    const {
      box: [l, t, r, b],
      line,
      pixels: { width: w, height: h },
    } = photo;
    const next = { ...photo };
    if (index < 4) {
      const left = index === 0 || index === 3,
        top = index < 2;
      next.box = [
        left ? clamp(x, 0, r - 16) : l,
        top ? clamp(y, 0, b - 16) : t,
        left ? r : clamp(x, l + 16, w),
        top ? b : clamp(y, t + 16, h),
      ];
    } else {
      next.line = line.slice();
      next.line.splice((index - 4) * 2, 2, clamp(x, 0, w), clamp(y, 0, h));
    }
    edit(true);
    setPhoto(next);
    error("");
  }
  function finish() {
    try {
      if (!photo.found && !edited)
        throw Error(
          "Chưa nhận diện được cả vật và thẻ. Hãy kéo mốc để căn ảnh trước khi xác nhận.",
        );
      const size = measure(photo, mm);
      accept({
        size,
        refSize,
        custom,
        rows: profile(photo.pixels, photo.mask, photo.box),
      });
    } catch (e) {
      error(e.message);
    }
  }
  const title = front ? "Mặt bên phải" : "Mặt trước";
  const { width: w, height: h } = photo?.pixels || {};
  const [l, t, r, b] = photo?.box || [],
    [x1, y1, x2, y2] = photo?.line || [];
  const marks = [
    [l, t],
    [r, t],
    [r, b],
    [l, b],
    [x1, y1],
    [x2, y2],
  ];
  let size;
  if (photo)
    try {
      size = measure(photo, mm);
    } catch {}
  return (
    <main className="workspace scan">
      <div
        className="capture"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (!photo) read(e.dataTransfer.files[0]);
        }}
      >
        {!photo ? (
          mode === "camera" ? (
            <>
              <video autoPlay muted playsInline ref={video} />
              {live ? (
                <>
                  <div className="guides">
                    <div>Vật thể</div>
                    <div>Thẻ chuẩn</div>
                  </div>
                  <Button
                    className="shutter"
                    onClick={capture}
                    aria-label="Chụp ảnh"
                  >
                    <Camera />
                  </Button>
                </>
              ) : (
                <span>{err ? "Camera chưa sẵn sàng" : "Đang mở camera…"}</span>
              )}
            </>
          ) : (
            <button className="drop" onClick={() => picker.current.click()}>
              <ImagePlus />
              {busy ? "Đang xử lý…" : "Chạm hoặc thả ảnh vào đây"}
            </button>
          )
        ) : (
          <div
            ref={frame}
            className="photo"
            style={{
              aspectRatio: w + "/" + h,
              width: "min(100%, calc(var(--frame) * " + w / h + "))",
            }}
          >
            <img src={photo.url} draggable="false" alt={title} />
            <svg viewBox={"0 0 " + w + " " + h}>
              <rect x={l} y={t} width={r - l} height={b - t} />
              <line {...{ x1, y1, x2, y2 }} />
            </svg>
            {marks.map(([x, y], i) => (
              <button
                key={i}
                aria-label={
                  [
                    "Góc trên trái",
                    "Góc trên phải",
                    "Góc dưới phải",
                    "Góc dưới trái",
                    "Đầu thước",
                    "Cuối thước",
                  ][i]
                }
                className={"handle " + (i >= 4 ? "blue" : "")}
                style={{ left: (x / w) * 100 + "%", top: (y / h) * 100 + "%" }}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drag.current = [e.clientX, e.clientY, x, y, i];
                  setActive(i);
                }}
                onPointerMove={(e) => {
                  if (drag.current?.[4] !== i) return;
                  const [a, b, c, d] = drag.current,
                    f = frame.current.getBoundingClientRect();
                  place(
                    i,
                    c + ((e.clientX - a) * w) / f.width,
                    d + ((e.clientY - b) * h) / f.height,
                  );
                }}
                onLostPointerCapture={() => {
                  drag.current = null;
                  setActive(null);
                }}
                onKeyDown={(e) => {
                  if (e.key.startsWith("Arrow")) {
                    e.preventDefault();
                    place(
                      i,
                      x +
                        (e.key === "ArrowLeft"
                          ? -1
                          : e.key === "ArrowRight"
                            ? 1
                            : 0),
                      y +
                        (e.key === "ArrowUp"
                          ? -1
                          : e.key === "ArrowDown"
                            ? 1
                            : 0),
                    );
                  }
                }}
              />
            ))}
            {active != null && (
              <div
                className="loupe"
                style={{
                  left: clamp((marks[active][0] / w) * 100, 15, 85) + "%",
                  top: (marks[active][1] / h) * 100 + "%",
                  transform:
                    "translate(-50%," +
                    (marks[active][1] / h < 0.3 ? "32px" : "-125px") +
                    ")",
                  backgroundImage: "url(" + photo.url + ")",
                  backgroundSize: w * 1.5 + "px " + h * 1.5 + "px",
                  backgroundPosition:
                    44 -
                    marks[active][0] * 1.5 +
                    "px " +
                    (44 - marks[active][1] * 1.5) +
                    "px",
                }}
              />
            )}
          </div>
        )}
      </div>
      <article>
        <Button variant="ghost" className="back" onClick={back}>
          <ChevronLeft />
          Quay lại
        </Button>
        <h1>
          {title} <small>{front ? "2" : "1"}/2</small>
        </h1>
        {photo ? (
          <>
            <p>
              {photo.found ? "Kiểm tra các mốc. " : "Kéo các mốc để căn ảnh. "}
              Đặt <b className="orange">khung cam</b> sát vật và{" "}
              <b className="blue">hai chấm xanh</b> ở hai đầu cạnh chuẩn.
            </p>
            <label className="ref">
              Cạnh chuẩn
              <select
                value={refSize}
                onChange={(e) => setRefSize(e.target.value)}
              >
                <option value="85.6">Thẻ nhựa · 85,6 mm</option>
                <option value="210">A4 · 210 mm</option>
                <option value="297">A4 · 297 mm</option>
                <option value="custom">Tự nhập (mm)</option>
              </select>
            </label>
            {refSize === "custom" && (
              <label className="ref">
                Độ dài (mm)
                <input
                  inputMode="decimal"
                  value={custom}
                  onChange={(e) => setCustom(e.target.value)}
                />
              </label>
            )}
            {size && (
              <strong>
                {front ? "Rộng" : "Dài"} {cm(size[0])} · Cao {cm(size[1])}
              </strong>
            )}
            <Button onClick={finish}>
              <Check />
              {front ? "Xem kết quả" : "Xác nhận mặt trước"}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                edit(false);
                setPhoto(mode === "practice" ? practice(front) : null);
                error("");
              }}
            >
              <RefreshCcw />
              {mode === "practice" ? "Đặt lại" : "Chọn lại ảnh"}
            </Button>
          </>
        ) : (
          <>
            <p>
              {front
                ? "Xoay vật 90° để thấy mặt bên phải. Giữ nguyên chiều đứng. "
                : "Đặt vật trên nền trơn, tương phản. "}
              Để thẻ nhựa nằm ngang bên dưới, cùng khoảng cách tới camera với
              mặt cần đo.
            </p>
            <p>
              Chụp vuông góc, thấy đủ vật và thẻ. Dùng thẻ trống để bảo mật.
            </p>
            {mode === "camera" && err && (
              <Button onClick={() => native.current.click()}>
                <Camera />
                Dùng camera của máy
              </Button>
            )}
            <Button
              disabled={busy}
              variant={mode === "camera" ? "outline" : "default"}
              onClick={() => picker.current.click()}
            >
              <ImagePlus />
              Chọn ảnh {front ? "mặt bên" : "mặt trước"}
            </Button>
            {mode !== "camera" && (
              <Button variant="outline" onClick={() => setMode("camera")}>
                <Camera />
                Mở camera
              </Button>
            )}
          </>
        )}
        {err && <p role="alert">{err}</p>}
        <input
          hidden
          type="file"
          accept="image/*"
          ref={picker}
          onChange={(e) => {
            read(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <input
          hidden
          type="file"
          accept="image/*"
          capture="environment"
          ref={native}
          onChange={(e) => {
            read(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </article>
    </main>
  );
}
