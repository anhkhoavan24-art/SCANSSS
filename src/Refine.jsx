import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { ScanLine, Undo2 } from "lucide-react";
import { analyse } from "./measure";
import { selectObject, busyScene } from "./select";

export function detect(pixels, card, level = 44) {
  return busyScene(pixels, analyse(pixels, level, card));
}

export function Refine({ photo, change, aim, reset, detectCard }) {
  function restore() {
    const a = analyse(photo.pixels, 44, detectCard);
    change({
      ...photo,
      ...a,
      threshold: 44,
      clutter: false,
      seed: null,
      ...(photo.edited.line ? { line: photo.line } : {}),
      edited: { line: photo.edited.line },
    });
  }
  return (
    <>
      <div className="pair refine">
        <Button
          variant="outline"
          onClick={() => {
            aim({ type: "select" });
            reset();
            window.scrollTo(0, 0);
          }}
        >
          <ScanLine />
          Chạm để tách vật
        </Button>
        {photo.seed && (
          <Button variant="outline" onClick={restore}>
            <Undo2 />
            Dùng nền
          </Button>
        )}
      </div>
      {photo.seed && (
        <p className="hint">
          Vùng xanh là phần sẽ dựng. Kiểm tra xem có dính nền hoặc mất chi tiết
          khác màu không.
        </p>
      )}
    </>
  );
}
export function Background({ photo, change, detectCard }) {
  const [level, adjust] = useState(photo.threshold);
  const [err, warn] = useState("");
  useEffect(() => {
    if (level === photo.threshold) {
      warn("");
      return;
    }
    const id = setTimeout(() => {
      const a = photo.seed
        ? selectObject(photo.pixels, ...photo.seed, level)
        : analyse(photo.pixels, level, detectCard);
      if (!a) {
        warn("Vùng màu chưa rõ. Thử giảm hoặc tăng mức tách.");
        return;
      }
      warn("");
      change({
        ...photo,
        ...a,
        threshold: level,
        ...(photo.edited.box ? { box: photo.box } : {}),
        ...(photo.edited.line ? { line: photo.line } : {}),
      });
    }, 180);
    return () => clearTimeout(id);
  }, [level, photo, detectCard]);
  return (
    <>
      <label className="limit">
        {photo.seed ? "Độ rộng dải màu" : "Tách nền"}
        <input
          type="range"
          min="12"
          max="125"
          value={level}
          onChange={(e) => adjust(+e.target.value)}
        />
      </label>
      {err && <p role="alert">{err}</p>}
    </>
  );
}
