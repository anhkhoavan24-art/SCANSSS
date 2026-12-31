import React, { useEffect, useState } from "react";
import { Axis3D, Check } from "lucide-react";
import { cameraTilt } from "./level.js";

export function Level({ overhead, reading }) {
  const [status, change] = useState("off");
  const [angle, setAngle] = useState(null);
  useEffect(() => {
    if (status !== "on") return;
    let timeout;
    function stale() {
      setAngle(null);
      change("unavailable");
    }
    function listen({ beta, gamma }) {
      const next = cameraTilt(beta, gamma, overhead);
      if (next == null) return;
      reading.current = { angle: next, time: performance.now() };
      setAngle(next);
      clearTimeout(timeout);
      timeout = setTimeout(stale, 4000);
    }
    setAngle(null);
    timeout = setTimeout(stale, 4000);
    window.addEventListener("deviceorientation", listen);
    return () => {
      reading.current = null;
      window.removeEventListener("deviceorientation", listen);
      clearTimeout(timeout);
    };
  }, [status, overhead, reading]);
  if (!window.DeviceOrientationEvent) return null;
  async function toggle() {
    if (status === "on") {
      change("off");
      setAngle(null);
      return;
    }
    change("asking");
    try {
      const D = window.DeviceOrientationEvent;
      if (
        typeof D.requestPermission === "function" &&
        (await D.requestPermission()) !== "granted"
      ) {
        change("unavailable");
        return;
      }
      change("on");
    } catch {
      change("unavailable");
    }
  }
  const on = status === "on",
    good = on && angle !== null && angle <= 5;
  return (
    <button
      className={
        "level" + (good ? " aligned" : on && angle != null ? " tilted" : "")
      }
      type="button"
      aria-pressed={on}
      disabled={status === "asking"}
      onClick={toggle}
    >
      {good ? <Check size={18} /> : <Axis3D size={18} />}
      {status === "unavailable"
        ? "Chưa đọc được góc · Thử lại"
        : status === "asking"
          ? "Đang bật…"
          : !on
            ? "Cân góc máy"
            : angle === null
              ? "Đang đo góc…"
              : good
                ? "Lệch " + angle + "° · Tắt"
                : (overhead ? "Hướng xuống bàn" : "Giữ máy thẳng") +
                  " · Lệch " +
                  angle +
                  "°"}
    </button>
  );
}
