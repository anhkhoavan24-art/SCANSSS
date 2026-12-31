import React, { useState, useRef } from "react";
import { Camera, FileBox, ImagePlus, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

export const angles = ["Mặt trước", "Bên phải", "Từ trên"];
export const directions = [
  "Đặt quai hoặc phần nhô ra sang phải. Giữ máy ngang tâm vật, chụp thẳng vào mặt trước.",
  "Đi sang bên phải vật 90°. Giữ máy ngang tâm vật. Phần bên phải lúc nãy phải hướng về bạn.",
  "Đưa máy lên trên, nhìn thẳng xuống. Quay ảnh sao cho mặt trước của vật ở phía dưới, quai ở bên phải.",
];
export function Steps({ index = -1 }) {
  return (
    <div className="angle-steps" aria-label="Ba góc chụp">
      {angles.map((name, i) => (
        <div key={name} aria-current={i === index ? "step" : undefined}>
          <svg viewBox="0 0 108 90" role="img" aria-label={directions[i]}>
            <ellipse
              cx="52"
              cy="63"
              rx="34"
              ry="4"
              fill="#252323"
              opacity=".1"
            />
            {i === 2 ? (
              <>
                <path
                  d="M70 29h10q14 4 0 10H70"
                  fill="none"
                  stroke="#e0501c"
                  strokeWidth="6"
                />
                <circle cx="49" cy="34" r="26" fill="#334046" />
                <circle cx="49" cy="34" r="21" fill="#849399" />
                <path d="M46 55h7v5h-7z" fill="#ff5819" />
              </>
            ) : (
              <>
                {!i && (
                  <path
                    d="M64 23h10c21 0 16 26-9 28"
                    fill="none"
                    stroke="#ee5a23"
                    strokeWidth="7"
                  />
                )}
                <rect
                  x={i ? 28 : 18}
                  y="12"
                  width="52"
                  height="51"
                  rx="7"
                  fill="#334046"
                />
                <path
                  d={i ? "M32 16h44" : "M22 16h44"}
                  stroke="#7f898a"
                  strokeWidth="3"
                />
                {i ? (
                  <rect
                    x="49"
                    y="23"
                    width="10"
                    height="28"
                    rx="4"
                    fill="#f05b22"
                  />
                ) : (
                  <path
                    d="M40 33v10m5-14v18m5-13v8"
                    stroke="#ff6025"
                    strokeWidth="3"
                  />
                )}
              </>
            )}
            <rect x="40" y="70" width="28" height="17" rx="2" fill="#215bbc" />
            <path d="M40 77h28" stroke="#97c1ff" strokeWidth="2" />
          </svg>
          <span>
            {i + 1}. {name}
          </span>
        </div>
      ))}
    </div>
  );
}

export function Guide({ begin, help }) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>Chụp 3 góc của vật</DialogTitle>
        <DialogDescription>
          Chụp mặt trước, bên phải rồi từ trên xuống. Ảnh thứ ba giúp tách các
          phần nhô ra.
        </DialogDescription>
      </DialogHeader>
      <Steps />
      <div className="howto">
        <p>
          <b>Chọn nền trơn, khác màu vật.</b> Chừa khoảng trống quanh vật và
          tránh bóng đổ. Giữ máy ở 1×, không chụp chéo.
        </p>
        <p>
          <b>Đặt một thẻ trống 85,6 × 54 mm</b> cạnh vật hoặc bên dưới như hình.
          Giữ mặt thẻ hướng về máy, ngang với tâm vật. Để hở một khoảng giữa vật
          và thẻ.
        </p>
        <p>
          <b>Kiểm tra phần tô cam.</b> Phần cam chỉ phủ vật. Lỗ ở quai phải để
          trống. Đường xanh phải nối đúng hai mép thẻ.
        </p>
      </div>
      <Button onClick={() => begin("camera")}>
        <Camera />
        Mở camera
      </Button>
      <Button variant="outline" onClick={() => begin("practice")}>
        <ScanLine />
        Thử với cốc mẫu
      </Button>
      {help && (
        <Button variant="ghost" onClick={() => begin("upload")}>
          <ImagePlus />
          Chọn ảnh có sẵn
        </Button>
      )}
    </>
  );
}

export function LiDAR({ onResult }) {
  const [file, setFile] = useState(null),
    [units, unit] = useState(""),
    [axis, up] = useState("y"),
    [error, warn] = useState(""),
    [busy, load] = useState(false);
  const ref = useRef();
  async function read() {
    warn("");
    load(true);
    try {
      if (file.size > 25 * 1024 * 1024)
        throw Error("Hãy giảm tệp xuống dưới 25 MB.");
      const { parseScan, fileModel } = await import("./import.js");
      const scan = parseScan(await file.arrayBuffer(), file.name);
      onResult(fileModel(scan, Number(units), axis === "z"));
      scan.geometry.dispose();
    } catch (e) {
      warn(
        e.message?.match(/^(Tệp|Hãy|Không|Dữ|Các)/)
          ? e.message
          : "Không mở được mô hình. Hãy xuất lại dưới dạng PLY hoặc STL.",
      );
    } finally {
      load(false);
    }
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>Nhập bản quét LiDAR</DialogTitle>
        <DialogDescription>
          Safari không cung cấp dữ liệu LiDAR trực tiếp cho trang này. Nút
          camera chỉ dùng ảnh.
        </DialogDescription>
      </DialogHeader>
      <ol>
        <li>
          <strong>Quét bằng ứng dụng LiDAR trên iPhone</strong>
          <p>
            Đi quanh vật, quét cả các mặt khuất rồi cắt bỏ nền, bàn và các điểm
            rời.
          </p>
        </li>
        <li>
          <strong>Xuất PLY hoặc STL vào Tệp</strong>
          <p>Ghi lại đơn vị và trục đứng khi xuất. Giới hạn 25 MB.</p>
        </li>
      </ol>
      <input
        ref={ref}
        type="file"
        hidden
        accept=".ply,.stl"
        onChange={(e) => {
          setFile(e.target.files?.[0]);
          warn("");
        }}
      />
      <Button
        variant={file ? "outline" : "default"}
        onClick={() => ref.current.click()}
      >
        <FileBox />
        {file ? "Chọn tệp khác" : "Chọn tệp 3D"}
      </Button>
      {file && (
        <>
          <strong className="truncate">{file.name}</strong>
          <label className="ref">
            Đơn vị tệp
            <select value={units} onChange={(e) => unit(e.target.value)}>
              <option value="">Chọn đơn vị</option>
              <option value="1000">Mét</option>
              <option value="10">Centimét</option>
              <option value="1">Milimét</option>
            </select>
          </label>
          <label className="ref">
            Trục đứng
            <select value={axis} onChange={(e) => up(e.target.value)}>
              <option value="y">Y</option>
              <option value="z">Z</option>
            </select>
          </label>
          <Button disabled={!units || busy} onClick={read}>
            {busy ? "Đang đọc…" : "Xem mô hình và số đo"}
          </Button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
