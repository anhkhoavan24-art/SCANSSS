import React, { useRef, useState, useEffect } from "react";
import { Camera, ImagePlus, Ruler, Check, ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { angles, directions } from "./Guide";
import { clamp, N, sampleMask } from "./measure";
import { recordShot, estimate, reviewPhoto } from "./session";

import { selectObject } from "./select";
import { Refine, Background, detect } from "./Refine";
import { Level } from "./Level.jsx";
import { BoxEditor, BoxPreview, BoxTools, pointHint } from "./BoxEditor.jsx";
function decode(source, index, multi = false, noCard = false) {
  const w = source.videoWidth || source.naturalWidth || source.width,
    h = source.videoHeight || source.naturalHeight || source.height;
  if (!w || !h) throw Error();
  const c = document.createElement("canvas"),
    ctx = c.getContext("2d", { willReadFrequently: true }),
    ratio = Math.min(1, 1440 / Math.max(w, h));
  c.width = Math.round(w * ratio);
  c.height = Math.round(h * ratio);
  ctx.drawImage(source, 0, 0, c.width, c.height);
  const pixels = ctx.getImageData(0, 0, c.width, c.height);
  const url = c.toDataURL("image/jpeg", 0.9);
  c.width = c.height = 1;
  return {
    pixels,
    url,
    ...detect(pixels, (index === 0 && !noCard) || multi),
    threshold: 44,
    edited: {},
  };
}

function practice(index) {
  const c = document.createElement("canvas"),
    ctx = c.getContext("2d");
  c.width = index === 0 ? 1200 : 900;
  c.height = 720;
  ctx.fillStyle = "#eeeae4";
  ctx.fillRect(0, 0, c.width, c.height);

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
  if (!index) {
    ctx.fillStyle = "#406aa9";
    ctx.beginPath();
    ctx.roundRect(790, 350, 342, 216, 14);
    ctx.fill();
    ctx.fillStyle = "white";
    ctx.font = "bold 36px sans-serif";
    ctx.fillText("85,6 mm", 884, 433);
  }
  return decode(c, index);
}

export default function Scan({
  file,
  mode,
  setMode,
  accept: finish,
  back,
  draft,
}) {
  const video = useRef(),
    tilt = useRef(null),
    picker = useRef(),
    native = useRef(),
    heightField = useRef();
  const [shots, setShots] = useState(draft?.shots || []);
  const [index, choose] = useState(0),
    [review, showReview] = useState(!!draft);
  const [live, ready] = useState(false),
    [restart, retry] = useState(0),
    [cameraError, fail] = useState("");
  const [aspect, aspectRatio] = useState(0.75),
    [busy, load] = useState(false);
  const [err, error] = useState(""),
    [fallback, offer] = useState(null);
  const [shape, setShape] = useState(draft?.shape || "general");
  const fruit = shape === "fruit",
    boxMode = shape === "box";
  const [kind, setKind] = useState(draft?.kind || "85.6"),
    [knownLength, setLength] = useState(draft?.knownLength || ""),
    [knownHeight, setHeight] = useState(draft?.knownHeight || "");
  function accept(model) {
    finish(model, { mode, shots, kind, knownLength, knownHeight, shape });
  }
  const locking = useRef(false);
  const multi = kind === "multi";
  const needsMarker = (index === 0 || multi) && kind !== "height";
  function switchKind(newKind) {
    if (
      multi !== (newKind === "multi") ||
      (kind === "height") !== (newKind === "height")
    ) {
      setShots(
        shots.map((shot, i) => {
          const before = i === 0 ? kind !== "height" : multi;
          const after = i === 0 ? newKind !== "height" : newKind === "multi";
          if (
            before === after ||
            shot.edited.box ||
            shot.seed ||
            (!after && shot.refFound && shot.objectFound)
          )
            return shot;
          const found = detect(shot.pixels, after, shot.threshold);
          return {
            ...shot,
            ...found,
            ...(shot.edited.line ? { line: shot.line } : {}),
          };
        }),
      );
    }
    setKind(newKind);
    resetMessages();
  }
  const scale = {
    kind,
    fruit,
    box: boxMode,
    mm: multi
      ? 85.6
      : kind === "height"
        ? Number(knownHeight.replace(",", ".")) * 10
        : kind === "custom"
          ? Number(knownLength.replace(",", "."))
          : Number(kind),
  };
  const title = angles[index],
    photo = review ? shots[index] : null;
  const camera = mode === "camera" && !review;
  const resetMessages = () => {
    error("");
    offer(null);
  };
  function go(to, inspect) {
    choose(to);
    showReview(inspect);
    resetMessages();
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    if (!camera) return;
    const player = video.current;
    let stream,
      closed = false;
    ready(false);
    fail("");
    const stop = () => stream?.getTracks().forEach((track) => track.stop());
    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1920 },
            height: { ideal: 1440 },
          },
          audio: false,
        });
        if (closed) {
          stop();
          return;
        }
        player.srcObject = stream;
        await player.play();
        if (closed) return;
        if (player.videoHeight)
          aspectRatio(player.videoWidth / player.videoHeight);
        const track = stream.getVideoTracks()[0];
        track.onmute = () => {
          if (!closed) {
            ready(false);
            fail(
              "Camera tạm ngừng. Bạn có thể mở lại hoặc chọn ảnh trong thư viện.",
            );
          }
        };
        track.onunmute = () => {
          if (!closed) {
            ready(true);
            fail("");
          }
        };
        track.onended = () => {
          if (!closed) {
            ready(false);
            fail("Camera đã tạm dừng. Hãy mở lại hoặc chọn ảnh có sẵn.");
          }
        };
        ready(true);
      } catch {
        stop();
        if (!closed)
          fail(
            "Chưa mở được camera. Cho phép truy cập camera hoặc bấm “Chụp bằng máy”.",
          );
      }
    }
    function resume() {
      if (!document.hidden && !closed && stream) {
        if (!stream.active || stream.getVideoTracks()[0]?.muted)
          retry((v) => v + 1);
        else
          player.play().catch(() => {
            if (!closed) retry((v) => v + 1);
          });
      }
    }
    start();
    document.addEventListener("visibilitychange", resume);
    return () => {
      closed = true;
      document.removeEventListener("visibilitychange", resume);
      stop();
      player.srcObject = null;
    };
  }, [camera, restart]);

  async function collect(source) {
    if (locking.current) return;
    locking.current = true;
    load(true);
    resetMessages();
    let url;
    try {
      let data;
      if (source instanceof File) {
        const img = new Image();
        url = URL.createObjectURL(source);
        img.src = url;
        await img.decode();
        data = decode(img, index, multi, kind === "height");
      } else if (source === "demo") data = practice(index);
      else {
        if (!source?.videoWidth || source.readyState < 2) throw Error();
        data = decode(source, index, multi, kind === "height");
        const reading = tilt.current;
        if (reading && performance.now() - reading.time < 1500)
          data.tilt = reading.angle;
      }
      const next = recordShot(shots, index, data);
      setShots(next.shots);
      if (index < shots.length) go(index, true);
      else go(next.index, next.review);
    } catch {
      error("Không đọc được ảnh. Hãy chụp lại hoặc chọn ảnh JPEG hay PNG.");
    } finally {
      if (url) URL.revokeObjectURL(url);
      load(false);
      locking.current = false;
    }
  }
  useEffect(() => {
    if (file) collect(file);
  }, [file]);
  function change(data) {
    const copy = shots.slice();
    copy[index] = data;
    setShots(copy);
    resetMessages();
  }
  function check(count) {
    try {
      const result = estimate(shots.slice(0, count), scale);
      if (result.action || result.warning) {
        choose(result.index);
        showReview(true);
        if (result.action === "conflict") {
          offer({ ...result, count });
          error("");
        } else if (result.warning) {
          offer({ ...result, count });
          error("");
        } else {
          offer(null);
          error(result.message);
        }
        window.scrollTo(0, 0);
        return;
      }
      accept(result.model);
    } catch (e) {
      error(e.message);
    }
  }

  const strip = (
    <div className="thumb-strip" aria-label="Góc chụp">
      {angles.map((name, i) => (
        <button
          key={i}
          disabled={busy || i > shots.length}
          aria-current={i === index ? "step" : undefined}
          onClick={() => go(i, !!shots[i])}
        >
          {shots[i] ? <img src={shots[i].url} alt="" /> : <span>{i + 1}</span>}
          <b>{name}</b>
        </button>
      ))}
    </div>
  );
  const captureInput = (e) => {
    const selected = e.target.files?.[0];
    e.target.value = "";
    if (selected) collect(selected);
  };
  const shutter =
    mode === "practice"
      ? () => collect("demo")
      : mode === "camera" && live
        ? () => collect(video.current)
        : () => picker.current.click();
  const stepAction =
    mode === "practice"
      ? "Dùng ảnh mẫu"
      : mode === "camera" && live
        ? "Chụp"
        : "Chọn ảnh";
  const correction = React.useMemo(
    () => (photo ? reviewPhoto(photo, index, scale) : null),
    [photo, index, kind, scale.mm, shape],
  );
  const [target, aim] = useState(null);
  useEffect(() => {
    aim(null);
  }, [index, review]);
  function beginCorners(type) {
    aim({ type, points: [] });
    resetMessages();
    window.scrollTo(0, 0);
  }
  function next() {
    if (correction.action === "face" || correction.action === "card") {
      beginCorners(correction.action);
      return;
    }
    if (correction.action === "retake") {
      go(index, false);
      return;
    }
    if (["box", "line", "select"].includes(correction.action)) {
      aim({ type: correction.action });
      resetMessages();
      window.scrollTo(0, 0);
      return;
    }
    if (correction.action) {
      heightField.current?.focus();
      return;
    }
    if (index + 1 < shots.length) {
      go(index + 1, true);
      return;
    }
    if (shots.length < 2) {
      go(shots.length, false);
      return;
    }
    check(shots.length);
  }
  function previous() {
    if (target) {
      if (target.points?.length)
        aim({ ...target, points: target.points.slice(0, -1) });
      else aim(null);
      resetMessages();
    } else if (!review && shots[index]) go(index, true);
    else if (index > 0) go(index - 1, true);
    else if (
      !shots.length ||
      window.confirm("Thoát lần quét này? Các ảnh vừa chụp sẽ bị xóa.")
    )
      back();
  }
  return (
    <main className="workspace scan guided">
      <div className="scan-status">
        <strong>
          {review ? "Kiểm tra" : index + 1 + "/3"} · {title}
        </strong>
        <span>
          {mode === "practice"
            ? "Ảnh mẫu"
            : review
              ? "Căn vật"
              : shots.length
                ? "Đã có " + shots.length + " ảnh"
                : "Ảnh đầu"}
        </span>
      </div>
      <div
        className={"capture" + (camera ? " live" : "")}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (!review && e.dataTransfer.files[0])
            collect(e.dataTransfer.files[0]);
        }}
      >
        {review && boxMode ? (
          <BoxEditor
            key={index}
            title={title}
            photo={photo}
            setPhoto={change}
            target={target}
            aim={aim}
            review={correction}
          />
        ) : review ? (
          <Editor
            title={title}
            body={correction.body}
            key={index}
            photo={photo}
            setPhoto={change}
            showLine={
              needsMarker &&
              (photo.edited.line || photo.refFound) &&
              target?.type !== "select"
            }
            target={target}
            aim={aim}
            error={error}
          />
        ) : camera ? (
          <>
            <video
              autoPlay
              muted
              playsInline
              ref={video}
              onResize={(e) => {
                const v = e.target;
                if (v.videoHeight) aspectRatio(v.videoWidth / v.videoHeight);
              }}
            />
            {live ? (
              <div
                className="guide-area"
                style={{
                  aspectRatio: aspect,
                  width: "min(100%, calc(var(--live) * " + aspect + "))",
                }}
              >
                <div
                  className={
                    "guides" +
                    (!needsMarker ? " single" : boxMode ? " with-box" : "")
                  }
                >
                  <div>{title}</div>
                  {needsMarker && (
                    <div>
                      {multi || kind === "85.6" ? "Thẻ 85,6 mm" : "Mốc đo"}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <span>
                {cameraError ? "Camera chưa sẵn sàng" : "Đang mở camera…"}
              </span>
            )}
            {live && <Level overhead={index === 2} reading={tilt} />}
          </>
        ) : mode === "practice" ? (
          <DemoShot index={index} />
        ) : (
          <button className="drop" disabled={busy} onClick={shutter}>
            <ImagePlus />
            {busy ? "Đang xử lý…" : "Chạm để chọn ảnh " + title.toLowerCase()}
          </button>
        )}
      </div>
      <article
        aria-label={(review ? "Kiểm tra" : index + 1 + "/3") + " · " + title}
      >
        <Button
          variant="ghost"
          className="back"
          disabled={busy}
          onClick={previous}
        >
          <ChevronLeft />
          {!target && review && index === 0 ? "Thoát quét" : "Quay lại"}
        </Button>
        {!target && strip}
        {!target &&
          mode !== "practice" &&
          (review || (!index && !shots.length)) && (
            <div
              className="shape-options measure-shape"
              role="group"
              aria-label="Hình dạng cần đo"
            >
              {Object.entries({
                general: "Vật bất kỳ",
                box: "Hộp",
                fruit: "Quả tròn dẹt",
              }).map(([value, label]) => (
                <button
                  key={value}
                  disabled={busy}
                  aria-pressed={shape === value}
                  onClick={() => {
                    setShape(value);
                    if (
                      value === "box" &&
                      !["85.6", "height", "multi"].includes(kind)
                    )
                      switchKind("85.6");
                    resetMessages();
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        {!target && boxMode && needsMarker && index !== 2 && (
          <details
            className={review ? "card-guide after-review" : "card-guide"}
            key={review ? "review-guide" : "capture-guide"}
          >
            <summary>Cách đặt thẻ và chọn 4 góc</summary>
            <img
              src="./dat-the-hop.svg"
              alt="Dựng thẻ cạnh hộp, mặt thẻ và mặt trước hộp thẳng hàng. Chọn góc trên trái trước rồi đi theo chiều kim đồng hồ."
            />
            <p className="hint">
              Đặt một chiếc thước thẳng sát mặt hộp. Dựng thẻ dọc theo thước rồi
              lấy thước ra. Chừa khoảng trống giữa hộp và thẻ.
            </p>
          </details>
        )}
        {!review ? (
          <>
            {shots.length > 0 && index >= shots.length && (
              <p className="kept" role="status">
                <Check />
                Đã giữ ảnh {angles[shots.length - 1].toLowerCase()}.
              </p>
            )}
            <p className="hint">
              <b>
                {boxMode
                  ? [
                      "Chụp thẳng vào mặt trước, chỉ thấy một mặt hộp.",
                      "Sang phải 90°, chụp thẳng vào mặt bên.",
                      "Nhìn thẳng từ trên, để mặt trước ở đáy ảnh.",
                    ][index]
                  : fruit && index === 0
                    ? "Đặt quả đứng, cuống ở trên. Giữ ống kính ngang tâm quả."
                    : directions[index]}
              </b>{" "}
              {needsMarker && boxMode
                ? index === 2
                  ? "Kê thẻ ngang bằng nắp hộp."
                  : "Dựng thẻ ngang cạnh hộp, mặt thẻ ngang bằng mặt hộp đang chụp."
                : needsMarker
                  ? index === 2
                    ? "Kê thẻ nằm ngang ở nửa chiều cao vật, cùng mặt phẳng với tâm vật."
                    : "Dựng thẻ ngang cạnh vật, mặt thẻ hướng về máy, cùng độ sâu với tâm vật."
                  : index === 0
                    ? "Không cần thẻ. Nhập chiều cao thật theo cm khi kiểm tra ảnh."
                    : "Cất thẻ nếu có, tránh che vật."}
            </p>
            {mode !== "practice" && index === 0 && !shots.length && (
              <label className="ref">
                Cách đo
                <select
                  value={kind}
                  onChange={(e) => switchKind(e.target.value)}
                >
                  <option value="85.6">Thẻ ở ảnh đầu</option>
                  <option value="height">Biết chiều cao</option>
                  <option value="multi">Thẻ ở mỗi ảnh</option>
                </select>
              </label>
            )}
            {cameraError && camera && <p role="alert">{cameraError}</p>}
            {(!camera || live) && (
              <Button disabled={busy} onClick={shutter}>
                <Camera />
                {busy ? "Đang xử lý…" : stepAction + " " + title.toLowerCase()}
              </Button>
            )}
            {shots.length >= 2 && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => go(0, true)}
              >
                Kiểm tra {shots.length} ảnh đã chụp
              </Button>
            )}
            {camera && (
              <div className="pair">
                <Button
                  disabled={busy}
                  variant="outline"
                  onClick={() => native.current.click()}
                >
                  Chụp bằng máy
                </Button>
                <Button
                  disabled={busy}
                  variant="outline"
                  onClick={() => picker.current.click()}
                >
                  Chọn từ thư viện
                </Button>
              </div>
            )}
            {mode !== "practice" && (!camera || cameraError) && (
              <Button
                variant="ghost"
                onClick={() => {
                  setMode("camera");
                  retry((v) => v + 1);
                }}
              >
                Mở lại camera
              </Button>
            )}
          </>
        ) : target ? (
          <>
            <p role="status" className="tap-note">
              {target.points
                ? pointHint(target)
                : target.type === "select"
                  ? "Chạm giữa thân vật, tránh vùng bị lóa, cuống và nền."
                  : target.type === "box"
                    ? target.first
                      ? "Chạm góc dưới bên phải của khung ôm sát vật."
                      : "Chạm góc trên bên trái của khung ôm sát vật."
                    : target.first
                      ? "Chạm đầu kia của cạnh chuẩn."
                      : "Chạm một đầu cạnh dài của thẻ hoặc thước."}
            </p>
            <Button
              variant="outline"
              onClick={() => {
                aim(null);
                resetMessages();
              }}
            >
              Hủy chọn điểm
            </Button>
          </>
        ) : (
          <>
            {index === 0 && (
              <>
                <label className="ref">
                  Cách đo
                  <select
                    value={kind}
                    onChange={(e) => {
                      switchKind(e.target.value);
                    }}
                  >
                    <option value="85.6">Thẻ ở ảnh đầu</option>
                    <option value="multi">Thẻ ở mỗi ảnh</option>
                    <option value="height">Biết chiều cao</option>
                    {!boxMode && (
                      <>
                        <option value="210">A4 · 210 mm</option>
                        <option value="297">A4 · 297 mm</option>
                        <option value="custom">Thước riêng</option>
                      </>
                    )}
                  </select>
                </label>
                {kind === "height" ? (
                  <label className="ref">
                    Chiều cao (cm)
                    <input
                      ref={heightField}
                      inputMode="decimal"
                      value={knownHeight}
                      placeholder="Ví dụ 12,5"
                      onChange={(e) => {
                        setHeight(e.target.value);
                        resetMessages();
                      }}
                    />
                  </label>
                ) : kind === "custom" ? (
                  <label className="ref">
                    Cạnh chuẩn (mm)
                    <input
                      ref={heightField}
                      inputMode="decimal"
                      value={knownLength}
                      onChange={(e) => {
                        setLength(e.target.value);
                        resetMessages();
                      }}
                    />
                  </label>
                ) : null}
              </>
            )}
            {boxMode ? (
              <BoxPreview
                review={correction}
                index={index}
                scale={scale}
                needsMarker={needsMarker}
              />
            ) : (
              <>
                <Refine
                  photo={photo}
                  change={change}
                  aim={aim}
                  reset={resetMessages}
                  detectCard={needsMarker}
                />
                <p
                  role="status"
                  className={correction.action ? "issue warning" : "hint"}
                >
                  {correction.message ||
                    (fruit
                      ? "Kiểm tra viền xanh ngọc ôm thân quả, bỏ cuống và bóng. Nét đứt là hai trục đo."
                      : needsMarker
                        ? "Căn khung cam sát vật. Đường xanh nối hai đầu cạnh chuẩn."
                        : "Căn khung cam sát vật, kể cả phần nhô ra.")}
                </p>
                {correction.warning && !fallback && (
                  <p className="hint">
                    Viền chưa rõ. Bạn vẫn có thể xem khung bao.
                  </p>
                )}
              </>
            )}
            {fallback ? (
              <>
                <p role="alert" className="warning">
                  {fallback.warning || fallback.message}
                </p>
                {fallback.count === 3 && fallback.index === 2 && (
                  <Button onClick={() => check(2)}>Dùng 2 ảnh đầu</Button>
                )}
                {fallback.model && (
                  <Button
                    variant="outline"
                    onClick={() => accept(fallback.model)}
                  >
                    Chỉ xem kích thước và khung bao
                  </Button>
                )}
              </>
            ) : (
              <Button onClick={next}>
                {{
                  box: "Khoanh vật bằng 2 chạm",
                  select: "Chọn lại thân quả",
                  retake: "Chụp lại cho thẳng",
                  face: "Chọn 4 góc mặt hộp",
                  card: "Chọn 4 góc thẻ",
                  line: "Đặt lại thước",
                  height: "Nhập chiều cao",
                  length: "Nhập chiều dài",
                }[correction.action] ||
                  (index + 1 < shots.length
                    ? "Tiếp tục · " + angles[index + 1]
                    : shots.length < 2
                      ? "Chụp mặt bên phải"
                      : "Xem kết quả 3D")}
              </Button>
            )}
            {boxMode && (
              <BoxTools
                review={correction}
                needsMarker={needsMarker}
                begin={beginCorners}
                retake={() => go(index, false)}
              />
            )}
            {shots.length === 1 && correction.action && (
              <Button variant="outline" onClick={() => go(1, false)}>
                Chụp mặt bên trước, chỉnh sau
              </Button>
            )}
            {shots.length === 3 && index === 2 && correction.action && (
              <Button variant="outline" onClick={() => check(2)}>
                Dùng 2 ảnh đầu
              </Button>
            )}
            {!index && kind !== "height" && (
              <Button
                variant="outline"
                onClick={() => {
                  switchKind("height");
                }}
              >
                <Ruler />
                Không có thẻ · Nhập chiều cao
              </Button>
            )}
            {!boxMode && (
              <>
                <div className="pair">
                  {correction.action !== "box" && (
                    <Button
                      variant="outline"
                      onClick={() => {
                        aim({ type: "box" });
                        window.scrollTo(0, 0);
                        resetMessages();
                      }}
                    >
                      Khoanh lại vật
                    </Button>
                  )}
                  {needsMarker && correction.action !== "line" && (
                    <Button
                      variant="outline"
                      onClick={() => {
                        aim({ type: "line" });
                        window.scrollTo(0, 0);
                        resetMessages();
                      }}
                    >
                      Đặt lại thước
                    </Button>
                  )}
                  <Button variant="outline" onClick={() => go(index, false)}>
                    Chụp lại
                  </Button>
                </div>
                <details key={index}>
                  <summary>Chỉnh phần nền thừa</summary>
                  <Background
                    detectCard={needsMarker}
                    photo={photo}
                    change={change}
                  />
                </details>
              </>
            )}
          </>
        )}
        {err && err !== correction?.message && <p role="alert">{err}</p>}
        <input
          hidden
          type="file"
          accept="image/*"
          ref={picker}
          onChange={captureInput}
        />
        <input
          hidden
          type="file"
          accept="image/*"
          capture="environment"
          ref={native}
          onChange={captureInput}
        />
      </article>
    </main>
  );
}
function DemoShot({ index }) {
  const image = React.useMemo(() => practice(index).url, [index]);
  return (
    <img className="example" alt={"Cốc mẫu · " + angles[index]} src={image} />
  );
}
function Editor({
  title,
  photo,
  setPhoto,
  showLine,
  target,
  aim,
  error,
  body,
}) {
  const drag = useRef(),
    frame = useRef(),
    [active, setActive] = useState(null);
  const edited = photo.edited;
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
    const moved = (edited.moved || 0) | (1 << index);
    setPhoto({
      ...next,
      edited: {
        ...edited,
        moved,
        box: edited.box || (moved & 5) === 5 || (moved & 10) === 10,
        line: edited.line || (moved & 48) === 48,
      },
    });
    error("");
  }

  function tap(e) {
    if (!target || e.target.closest("button")) return;
    const f = frame.current.getBoundingClientRect();
    const x = clamp(((e.clientX - f.left) * w) / f.width, 0, w),
      y = clamp(((e.clientY - f.top) * h) / f.height, 0, h);
    if (target.type === "select") {
      const selected = selectObject(photo.pixels, x, y);
      if (!selected) {
        error(
          "Không tách được vùng này. Chạm sâu vào thân vật, hoặc hủy và khoanh vật thủ công.",
        );
        return;
      }
      setPhoto({
        ...photo,
        ...selected,
        threshold: 44,
        edited: { line: photo.edited.line },
      });
      aim(null);
      error("");
      return;
    }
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
        edited: { ...edited, box: true },
        box: [Math.min(x, a), Math.min(y, b), Math.max(x, a), Math.max(y, b)],
      });
    } else
      setPhoto({
        ...photo,
        edited: { ...edited, line: true },
        line: [a, b, x, y],
      });

    aim(null);
    error("");
  }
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
  const silhouette = React.useMemo(
    () => sampleMask(photo.mask, w, h, photo.box),
    [photo.mask, photo.box, w, h],
  );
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
  return (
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
          fill={photo.seed ? "#00dccc" : "#ff561b"}
          opacity={
            target?.type === "select"
              ? 0
              : body
                ? 0.08
                : photo.seed
                  ? 0.5
                  : 0.35
          }
        />
        <rect
          x={l}
          y={t}
          width={r - l}
          height={b - t}
          opacity={body && target?.type !== "box" ? 0.35 : 1}
        />
        {body && !target && (
          <g
            className="fruit-fit"
            transform={
              "translate(" +
              body.cx +
              " " +
              body.cy +
              ") rotate(" +
              (body.angle * 180) / Math.PI +
              ")"
            }
          >
            <ellipse rx={body.rx} ry={body.ry} />
            <path
              d={
                "M" +
                -body.rx +
                " 0H" +
                body.rx +
                "M0 " +
                -body.ry +
                "V" +
                body.ry
              }
            />
          </g>
        )}
        {showLine && <line {...{ x1, y1, x2, y2 }} />}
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
        marks.slice(0, showLine ? 6 : 4).map(([x, y], i) => (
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
                    (e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0),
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
  );
}
