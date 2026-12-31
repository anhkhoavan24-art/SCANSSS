import * as T from "three";
import { PLYLoader } from "three/addons/loaders/PLYLoader.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";

export function parseScan(bytes, filename) {
  if (bytes.byteLength > 25 * 1024 * 1024)
    throw Error("Tệp quá lớn. Hãy xuất bản dưới 25 MB trên iPhone.");
  const ply = /\.ply$/i.test(filename);
  if (!ply && !/\.stl$/i.test(filename))
    throw Error("Hãy chọn tệp PLY hoặc STL.");
  if (ply) {
    const header = new TextDecoder()
      .decode(bytes.slice(0, 8192))
      .split("end_header")[0];
    const count = Number(header.match(/element vertex (\d+)/)?.[1]);
    if (!count || count > 900000 || count * 3 > bytes.byteLength)
      throw Error(
        "Không đọc được số điểm trong PLY. Hãy giảm mật độ và xuất lại.",
      );
  }
  const geometry = (ply ? new PLYLoader() : new STLLoader()).parse(bytes);
  const p = geometry.getAttribute("position");
  if (!p || p.count < 4 || p.count > 1600000 || !p.array.every(Number.isFinite))
    throw Error("Dữ liệu điểm 3D không hợp lệ hoặc quá lớn.");
  const pointsOnly = ply && !geometry.index;
  if (geometry.index && geometry.index.array.some((i) => i >= p.count))
    throw Error("Các mặt của mô hình bị lỗi.");
  geometry.computeBoundingBox();
  const extent = geometry.boundingBox.getSize(new T.Vector3());
  if (Math.min(...extent.toArray()) <= 0)
    throw Error("Tệp thiếu một chiều không gian.");
  geometry.center();
  if (!pointsOnly && !geometry.attributes.normal)
    geometry.computeVertexNormals();
  return {
    geometry,
    pointsOnly,
    filename,
    original: [extent.x, extent.z, extent.y],
  };
}
export function fileModel(scan, scale, zUp) {
  const g = scan.geometry.clone();
  if (zUp) g.rotateX(-Math.PI / 2);
  g.scale(scale, scale, scale);
  const [w, d, h] = scan.original;
  return {
    id: Date.now(),
    dims: (zUp ? [w, h, d] : [w, d, h]).map((v) => v * scale),
    imported: true,
    geometry: g,
    pointsOnly: scan.pointsOnly,
    filename: scan.filename,
  };
}
