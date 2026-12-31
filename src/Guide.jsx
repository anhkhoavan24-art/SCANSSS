import React, { useState, useRef } from "react";
import {
  Camera,
  FileBox,
  ImagePlus,
  ScanLine,
  ExternalLink,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

export const angles = ["Mặt trước", "Bên phải", "Từ trên"];
export const directions = [
  "Hướng phần nhô ra sang phải nếu có. Giữ máy ngang tâm vật, chụp thẳng vào mặt trước.",
  "Đi sang bên phải vật 90°. Giữ máy ngang tâm vật. Giữ nguyên vị trí vật.",
  "Đưa máy lên trên, nhìn thẳng xuống. Quay ảnh sao cho mặt trước của vật ở phía dưới ảnh.",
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
            {i === 0 && (
              <>
                <rect
                  x="40"
                  y="70"
                  width="28"
                  height="17"
                  rx="2"
                  fill="#215bbc"
                />
                <path d="M40 77h28" stroke="#97c1ff" strokeWidth="2" />
              </>
            )}
          </svg>
          <span>
            {i + 1}. {name}
          </span>
        </div>
      ))}
    </div>
  );
}

export function Guide({ begin, help, resume }) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>Chụp 3 góc của vật</DialogTitle>
        <DialogDescription>
          Chụp xong, màn hình tự hiện góc tiếp theo. Bạn có thể dừng ở 2 ảnh
          hoặc thêm góc trên để thấy phần nhô ra.
        </DialogDescription>
      </DialogHeader>
      <Steps />
      <div className="howto">
        <p>
          <b>Chọn nền trơn, khác màu vật.</b> Chừa khoảng trống quanh vật và
          tránh bóng đổ. Giữ máy 1×, lùi xa để bớt méo. Chụp ngang tâm vật,
          tránh nhìn từ trên xuống ở hai ảnh đầu.
        </p>
        <p>
          <b>Dựng thẻ trống 85,6 mm</b> nằm ngang cạnh vật, cách máy bằng khoảng
          cách từ máy đến tâm vật. Để kiểm tra chéo, chọn dùng thẻ ở mỗi góc.
          Không có thẻ, nhập chiều cao thật theo cm.
        </p>
        <p>
          <b>Kiểm tra từng góc.</b> Nếu viền dính nền hoặc cuống, chọn “Chạm để
          tách vật” rồi chạm giữa thân vật. Khung cam phải sát vật ở cả bốn
          cạnh.
        </p>
      </div>
      {resume ? (
        <Button onClick={resume}>Tiếp tục lần quét</Button>
      ) : (
        <>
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
  const glb = /\.glb$/i.test(file?.name);
  async function read() {
    warn("");
    load(true);
    try {
      const { readModel } = await import("./import.js");
      const model = await readModel(file, Number(units), axis === "z");
      if (ref.current) onResult(model);
    } catch (e) {
      warn(
        e.message?.match(/^(Tệp|Hãy|Không|Dữ|Các)/)
          ? e.message
          : "Không mở được mô hình. Hãy xuất lại dưới dạng GLB hoặc STL.",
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
          LiDAR hoạt động trong ứng dụng iPhone. Safari chỉ mở bản quét đã lưu.
          Bạn có thể làm cả ba bước trên điện thoại.
        </DialogDescription>
      </DialogHeader>
      {!file && (
        <ol className="lidar-steps">
          <li>
            <strong>Quét bằng LiDAR trên iPhone</strong>
            <p>
              Chọn chế độ LiDAR trong ứng dụng, đi chậm quanh vật rồi cắt bỏ mặt
              bàn và nền.
            </p>
            <a
              href="https://apps.apple.com/vn/app/3d-scanner-app/id1419913995"
              target="_blank"
              rel="noopener noreferrer"
            >
              3D Scanner App trên App Store <ExternalLink size={16} />
            </a>
          </li>
          <li>
            <strong>Xuất GLB và lưu vào Tệp</strong>
            <p>
              Chọn Chia sẻ → Lưu vào Tệp. Một số tuỳ chọn xuất có thể mất phí.
            </p>
          </li>
          <li>
            <strong>Quay lại đây và chọn tệp</strong>
            <p>
              GLB tự nhận đơn vị. Với PLY hoặc STL, chọn đúng đơn vị và trục
              đứng. Tối đa 25 MB.
            </p>
          </li>
        </ol>
      )}
      <input
        ref={ref}
        type="file"
        hidden
        disabled={busy}
        onChange={(e) => {
          const selected = e.target.files?.[0];
          e.target.value = "";
          if (!selected) return;
          if (!/\.(ply|stl|glb)$/i.test(selected.name)) {
            warn("Hãy chọn tệp .glb, .ply hoặc .stl.");
            return;
          }
          if (selected.size > 25 * 1024 * 1024) {
            warn("Tệp quá lớn. Hãy giảm mật độ và xuất lại dưới 25 MB.");
            return;
          }
          unit("");
          up("y");
          setFile(selected);
          warn("");
        }}
      />
      <Button
        disabled={busy}
        variant={file ? "outline" : "default"}
        onClick={() => ref.current.click()}
      >
        <FileBox />
        {file ? "Chọn tệp khác" : "Chọn tệp 3D"}
      </Button>
      {file && (
        <>
          <strong className="truncate">{file.name}</strong>
          {glb ? (
            <p>GLB · Đã chọn đơn vị mét và trục đứng Y theo chuẩn glTF.</p>
          ) : (
            <>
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
            </>
          )}
          <Button disabled={(!glb && !units) || busy} onClick={read}>
            {busy ? "Đang đọc…" : "Xem mô hình và số đo"}
          </Button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
