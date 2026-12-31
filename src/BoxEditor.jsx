import React, { useRef, useState } from "react";
import { clamp, cm } from "./measure";
import { Button } from "@/components/ui/button";

const corners = ["trên trái", "trên phải", "dưới phải", "dưới trái"];
export function pointHint({ type, points }) {
  return (
    "Chạm góc " +
    corners[points.length] +
    " của " +
    (type === "face" ? "mặt hộp" : "thẻ") +
    " (" +
    (points.length + 1) +
    "/4)."
  );
}

export function BoxEditor({ title, photo, setPhoto, target, aim, review }) {
  const frame = useRef(),
    drag = useRef();
  const [active, focus] = useState(null);
  const {
    pixels: { width: w, height: h },
  } = photo;
  const coord = (e) => {
    const bounds = frame.current.getBoundingClientRect();
    return [
      clamp(((e.clientX - bounds.left) * w) / bounds.width, 0, w),
      clamp(((e.clientY - bounds.top) * h) / bounds.height, 0, h),
    ];
  };
  const pos = ([x, y]) => ({
    left: (x * 100) / w + "%",
    top: (y * 100) / h + "%",
  });
  const commit = (type, points) =>
    setPhoto({ ...photo, [type + "Points"]: points });
  function tap(e) {
    if (!target) return;
    const points = [...target.points, coord(e)];
    if (points.length !== 4) {
      aim({ ...target, points });
      return;
    }
    commit(target.type, points);
    aim(null);
  }
  const regions = [
    ["face", review.face],
    ["card", review.marker],
  ].map(([type, quad]) => [type, target?.type === type ? target.points : quad]);
  return (
    <div
      ref={frame}
      className={"photo box-editor" + (target ? " picking" : "")}
      onClick={tap}
      style={{
        aspectRatio: w + "/" + h,
        width: "min(100%, calc(var(--frame) * " + w / h + "))",
      }}
    >
      <img alt={title} src={photo.url} draggable={false} />
      <svg viewBox={"0 0 " + w + " " + h}>
        {regions.map(([type, points]) =>
          points?.length > 1 ? (
            <polyline
              key={type}
              className={type}
              points={(points.length === 4 ? [...points, points[0]] : points)
                .map((p) => p.join(","))
                .join(" ")}
            />
          ) : null,
        )}
      </svg>
      {regions.map(([type, points]) =>
        points?.map(([x, y], i) =>
          target ? (
            <i key={type + i} className={"chosen " + type} style={pos([x, y])}>
              {i + 1}
            </i>
          ) : (
            <button
              key={type + i}
              aria-label={
                (type === "card" ? "Thẻ" : "Mặt hộp") + " · " + corners[i]
              }
              className={"handle" + (type === "card" ? " blue" : "")}
              style={pos([x, y])}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                drag.current = { id: e.pointerId, start: coord(e), x, y };
                focus([x, y]);
              }}
              onPointerMove={(e) => {
                const d = drag.current;
                if (!d || d.id !== e.pointerId) return;
                const [a, b] = coord(e),
                  next = [
                    clamp(d.x + a - d.start[0], 0, w),
                    clamp(d.y + b - d.start[1], 0, h),
                  ];
                focus(next);
                commit(
                  type,
                  points.map((p, k) => (k === i ? next : p)),
                );
              }}
              onLostPointerCapture={() => {
                drag.current = null;
                focus(null);
              }}
              onKeyDown={(e) => {
                if (!e.key.startsWith("Arrow")) return;
                e.preventDefault();
                const next = [
                  clamp(
                    x +
                      Number(e.key === "ArrowRight") -
                      Number(e.key === "ArrowLeft"),
                    0,
                    w,
                  ),
                  clamp(
                    y +
                      Number(e.key === "ArrowDown") -
                      Number(e.key === "ArrowUp"),
                    0,
                    h,
                  ),
                ];
                commit(
                  type,
                  points.map((p, k) => (k === i ? next : p)),
                );
              }}
            />
          ),
        ),
      )}
      {active && (
        <div
          className="loupe"
          style={{
            ...pos(active),
            left: clamp((active[0] * 100) / w, 15, 85) + "%",
            transform:
              "translate(-50%," +
              (active[1] < h * 0.3 ? "32px" : "-125px") +
              ")",
            backgroundImage: "url(" + photo.url + ")",
            backgroundSize: w * 1.5 + "px " + h * 1.5 + "px",
            backgroundPosition:
              44 - active[0] * 1.5 + "px " + (44 - active[1] * 1.5) + "px",
          }}
        />
      )}
    </div>
  );
}

export function BoxPreview({ review, index, scale, needsMarker }) {
  let size = null;
  if (review.size) {
    if (scale.kind === "multi" || (!index && needsMarker)) size = review.size;
    else if (!index && scale.kind === "height")
      size = [(scale.mm * review.size[0]) / review.size[1], scale.mm];
  }
  return (
    <>
      {size && (
        <p className="box-size">
          {["Mặt trước", "Mặt phải", "Mặt trên"][index]} ·{" "}
          <b>{size.map(cm).join(" × ")}</b>
        </p>
      )}
      {review.message ? (
        <p className="issue warning" role="status">
          {review.message}
        </p>
      ) : (
        <p className="hint">
          Khung cam ôm một mặt hộp.
          {needsMarker ? " Khung xanh ôm trọn thẻ." : ""} Kéo chấm nếu lệch.
        </p>
      )}
    </>
  );
}
export function BoxTools({ review, needsMarker, begin, retake }) {
  return (
    <div className="pair">
      {review.action !== "face" && (
        <Button variant="outline" onClick={() => begin("face")}>
          4 góc hộp
        </Button>
      )}
      {needsMarker && review.action !== "card" && (
        <Button variant="outline" onClick={() => begin("card")}>
          4 góc thẻ
        </Button>
      )}
      {review.action !== "retake" && (
        <Button variant="outline" onClick={retake}>
          Chụp lại
        </Button>
      )}
    </div>
  );
}
