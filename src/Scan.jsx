import React, { useRef, useState, useEffect } from "react";
import {
  Camera,
  ImagePlus,
  RefreshCcw,
  Check,
  ChevronLeft,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { angles, directions, Steps } from "./Guide";
import {
  analyse,
  measure,
  profile,
  clamp,
  cm,
  checkView,
  sampleMask,
  assessMask,
  compare,
  N,
} from "./measure";

function decode(source) {
  const w = source.videoWidth || source.naturalWidth || source.width,
    h = source.videoHeight || source.naturalHeight || source.height;
  if (!w || !h) throw Error();
  const c = document.createElement("canvas"),
    ctx = c.getContext("2d", { willReadFrequently: true }),
    ratio = Math.min(1, 1600 / Math.max(w, h));
  c.width = Math.round(w * ratio);
  c.height = Math.round(h * ratio);
  ctx.drawImage(source, 0, 0, c.width, c.height);
  const pixels = ctx.getImageData(0, 0, c.width, c.height);
  return { pixels, url: c.toDataURL("image/jpeg", 0.94), ...analyse(pixels) };
}

function practice(index) {
  const c = document.createElement("canvas"),
    ctx = c.getContext("2d");
  c.width = 900;
  c.height = 1000;
  ctx.fillStyle = "#eeeae4";
  ctx.fillRect(0, 0, 900, 1000);

  const left = index === 1 ? 240 : 150;
  if (index === 0) {
    ctx.beginPath();
    ctx.ellipse(566, 328, 156, 135, 0, 0, Math.PI * 2);
    ctx.lineWidth = 56;
    ctx.strokeStyle = "#ec561a";
    ctx.stroke();
  }
  if (index === 2) {
    ctx.fillStyle = "#ec561a";
    ctx.beginPath();
    ctx.roundRect(500, 284, 250, 64, 30);
    ctx.fill();
    ctx.fillStyle = "#394247";
    ctx.beginPath();
    ctx.arc(360, 316, 210, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#596872";
    ctx.beginPath();
    ctx.arc(360, 316, 180, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = "#394247";
    ctx.beginPath();
    ctx.roundRect(left, 106, 420, 460, 32);
    ctx.fill();
    ctx.fillStyle = "#ff6019";
    if (index === 1) {
      ctx.beginPath();
      ctx.roundRect(418, 165, 64, 326, 20);
      ctx.fill();
    } else
      for (let j = 0; j < 3; j++)
        ctx.fillRect(
          314 + j * 36,
          300 - Math.min(j, 2 - j) * 25,
          18,
          70 + Math.min(j, 2 - j) * 50,
        );
  }
  ctx.fillStyle = "#406aa9";
  ctx.beginPath();
  ctx.roundRect(279, 668, 342, 216, 14);
  ctx.fill();
  ctx.fillStyle = "white";
  ctx.font = "bold 36px sans-serif";
  ctx.fillText("85,6 mm", 371, 745);
  return decode(c);
}
export default function Scan({
  file,
  mode,
  setMode,
  views,
  accept,
  back,
  skip,
}) {
  const index = views.length,
    front = views[0];
  const video = useRef(),
    picker = useRef(),
    native = useRef(),
    frame = useRef(),
    drag = useRef();
  const [photo, setPhoto] = useState(() =>
    mode === "practice" ? practice(index) : null,
  );
  const [err, error] = useState(""),
    [live, ready] = useState(false),
    [busy, loading] = useState(false);
  const [refSize, setRefSize] = useState(front?.refSize || "85.6"),
    [custom, setCustom] = useState(front?.custom || "100");
  const [edited, edit] = useState({}),
    [target, aim] = useState(null),
    [threshold, adjust] = useState(44);
  const [aspect, aspectRatio] = useState(3 / 4);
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
        if (!closed) {
          aspectRatio(video.current.videoWidth / video.current.videoHeight);
          ready(true);
        }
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
    edit((old) => {
      const moved = (old.moved || 0) | (1 << index);
      return {
        ...old,
        moved,
        box: old.box || (moved & 5) === 5 || (moved & 10) === 10,
        line: old.line || (moved & 48) === 48,
      };
    });
    setPhoto(next);
    error("");
  }

  function changeLimit(value) {
    const a = analyse(photo.pixels, value);
    adjust(value);
    error("");
    setPhoto({
      ...photo,
      ...a,
      ...(edited.box ? { box: photo.box } : {}),
      ...(edited.line ? { line: photo.line } : {}),
    });
  }
  function tap(e) {
    if (!target || e.target.closest("button")) return;
    const f = frame.current.getBoundingClientRect();
    const x = clamp(((e.clientX - f.left) * w) / f.width, 0, w),
      y = clamp(((e.clientY - f.top) * h) / f.height, 0, h);
    if (!target.first) {
      aim({ ...target, first: [x, y] });
      return;
    }
    const [a, b] = target.first;
    if (target.type === "box") {
      if (Math.abs(x - a) < 16 || Math.abs(y - b) < 16) {
        error("Chọn góc đối diện, cách xa điểm thứ nhất.");
        return;
      }
      setPhoto({
        ...photo,
        box: [Math.min(x, a), Math.min(y, b), Math.max(x, a), Math.max(y, b)],
      });
    } else setPhoto({ ...photo, line: [a, b, x, y] });
    edit({ ...edited, [target.type]: true });
    aim(null);
    error("");
  }
  function finish() {
    try {
      if (issue) throw Error(issue);
      accept({
        size,
        refSize,
        custom,
        rows: profile(photo.pixels, photo.mask, photo.box),
        silhouette,
      });
    } catch (e) {
      error(e.message);
    }
  }
  const title = angles[index];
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
  let size,
    issue = "",
    silhouette,
    delta;
  if (photo)
    try {
      silhouette = sampleMask(photo.mask, w, h, photo.box);
      issue = checkView(photo, mm, edited, views) || assessMask(silhouette);
      size = measure(photo, mm);
      delta = compare(views, size);
    } catch (e) {
      issue = e.message;
    }
  const overlayPath = React.useMemo(() => {
    let path = "";
    if (silhouette)
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; ) {
          if (silhouette[j * N + i] === "0") {
            i++;
            continue;
          }
          const a = i;
          while (i < N && silhouette[j * N + i] === "1") i++;
          path += "M" + a + " " + j + "h" + (i - a) + "v1H" + a + "Z";
        }
    return path;
  }, [silhouette]);
  const clear = () => {
    edit({});
    aim(null);
    adjust(44);
    setPhoto(mode === "practice" ? practice(index) : null);
    error("");
  };
  const widthLabel = index === 1 ? "Rộng" : "Dài",
    heightLabel = index === 2 ? "Rộng" : "Cao";
  return (
    <main className="workspace scan">
      <div className="scan-status">
        <strong>
          {index + 1}/3 · {title}
        </strong>
        <span>
          {mode === "practice"
            ? "Bài tập mẫu"
            : photo
              ? "Kiểm tra ảnh"
              : "Camera và ảnh"}
        </span>
      </div>
      <div
        className={"capture" + (mode === "camera" && !photo ? " live" : "")}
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
                  <div
                    className="guide-area"
                    style={{
                      aspectRatio: aspect,
                      width: "min(100%, calc(var(--live) * " + aspect + "))",
                    }}
                  >
                    <div className="guides">
                      <div>{title}</div>
                      <div>Thẻ ngang</div>
                    </div>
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
            onClick={tap}
            className={"photo" + (target ? " picking" : "")}
            style={{
              aspectRatio: w + "/" + h,
              width: "min(100%, calc(var(--frame) * " + w / h + "))",
            }}
          >
            <img src={photo.url} draggable="false" alt={title} />
            <svg viewBox={"0 0 " + w + " " + h}>
              <path
                d={overlayPath}
                transform={
                  "translate(" +
                  l +
                  " " +
                  t +
                  ") scale(" +
                  (r - l) / N +
                  " " +
                  (b - t) / N +
                  ")"
                }
                fill="#ff561b"
                opacity=".35"
              />
              <rect x={l} y={t} width={r - l} height={b - t} />
              <line {...{ x1, y1, x2, y2 }} />
            </svg>
            {target?.first && (
              <i
                className="chosen"
                style={{
                  left: (target.first[0] / w) * 100 + "%",
                  top: (target.first[1] / h) * 100 + "%",
                }}
              />
            )}
            {!target &&
              marks.map(([x, y], i) => (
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
                  style={{
                    left: (x / w) * 100 + "%",
                    top: (y / h) * 100 + "%",
                  }}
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
      <article aria-label={index + 1 + "/3 · " + title}>
        <Button variant="ghost" className="back" onClick={back}>
          <ChevronLeft />
          Quay lại
        </Button>

        {photo ? (
          <>
            {target ? (
              <>
                <p role="status">
                  {target.type === "box"
                    ? target.first
                      ? "Chạm góc dưới phải của khung bao vật."
                      : "Chạm góc trên trái của khung bao vật."
                    : target.first
                      ? "Chạm đầu còn lại của cạnh chuẩn."
                      : "Chạm một đầu cạnh dài của thẻ hoặc thước."}
                </p>
                <Button
                  variant="outline"
                  onClick={() => {
                    aim(null);
                    error("");
                  }}
                >
                  Hủy chọn điểm
                </Button>
              </>
            ) : (
              <>
                <p className="hint">
                  Kiểm tra <b className="orange">vùng cam</b> phủ vừa vật,{" "}
                  <b className="blue">đường xanh</b> nối hai mép thẻ. Kéo chấm
                  để chỉnh.
                </p>
                {issue ? (
                  <p className="issue" role="alert">
                    {issue}
                  </p>
                ) : (
                  size && (
                    <div className="reading">
                      <strong>
                        {widthLabel} {cm(size[0])} · {heightLabel} {cm(size[1])}
                      </strong>
                      {delta && (
                        <small>
                          {delta.label} lệch{" "}
                          {delta.pct.toFixed(1).replace(".", ",")}% giữa hai ảnh
                        </small>
                      )}
                    </div>
                  )
                )}
                {!issue && (
                  <Button onClick={finish}>
                    <Check />
                    {
                      [
                        "Tiếp tục chụp bên phải",
                        "Thêm góc từ trên",
                        "Xem mô hình 3D",
                      ][index]
                    }
                  </Button>
                )}
                <div className="pair">
                  <Button
                    variant="outline"
                    onClick={() => aim({ type: "box" })}
                  >
                    Khoanh lại vật
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => aim({ type: "line" })}
                  >
                    Đặt lại thước
                  </Button>
                </div>
                <details open={(!!issue && !photo.found) || undefined}>
                  <summary>
                    Chỉnh nền và thước ·{" "}
                    {Number.isFinite(mm) ? mm.toLocaleString("vi-VN") : "?"} mm
                  </summary>
                  <label className="limit">
                    Tách nền
                    <input
                      type="range"
                      min="12"
                      max="125"
                      value={threshold}
                      onChange={(e) => changeLimit(+e.target.value)}
                    />
                  </label>
                  <p className="hint">
                    Kéo sang phải để bớt nền thừa, sang trái để lấy lại phần bị
                    mất.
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
                </details>
                <Button variant="ghost" onClick={clear}>
                  <RefreshCcw />
                  {mode === "practice"
                    ? "Đặt lại"
                    : mode === "camera"
                      ? "Chụp lại"
                      : "Chọn lại ảnh"}
                </Button>
              </>
            )}
          </>
        ) : (
          <>
            <Steps index={index} />
            <p>
              <b>{directions[index]}</b>
            </p>
            <p className="hint">
              {index === 2
                ? "Kê thẻ bên cạnh vật ở nửa chiều cao của vật, mặt thẻ hướng lên trên."
                : "Dựng thẻ ngang cạnh vật, mặt thẻ hướng về camera. Giữ thẻ và tâm vật cách máy như nhau, chừa khoảng trống giữa hai bên."}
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
              Chọn ảnh {title.toLowerCase()}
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
        {index === 2 && !target && (
          <Button variant="ghost" onClick={skip}>
            Dùng 2 ảnh đã có
          </Button>
        )}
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
