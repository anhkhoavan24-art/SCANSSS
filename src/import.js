import * as T from "three";
import { PLYLoader } from "three/addons/loaders/PLYLoader.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";

export function parseScan(bytes, filename) {
  if (bytes.byteLength > 25 * 1024 * 1024)
    throw Error("Tệp quá lớn. Hãy xuất bản dưới 25 MB trên iPhone.");
  const ply = /\.ply$/i.test(filename);
  if (!ply && !/\.stl$/i.test(filename))
    throw Error("Hãy chọn tệp GLB, PLY hoặc STL.");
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
  return prepare(geometry, filename, ply && !geometry.index);
}
function prepare(geometry, filename, pointsOnly) {
  const p = geometry.getAttribute("position");
  if (!p || p.count < 4 || p.count > 1600000 || !p.array.every(Number.isFinite))
    throw Error("Dữ liệu điểm 3D không hợp lệ hoặc quá lớn.");

  if (geometry.index && geometry.index.array.some((i) => i >= p.count))
    throw Error("Các mặt của mô hình bị lỗi.");
  geometry.computeBoundingBox();
  const extent = geometry.boundingBox.getSize(new T.Vector3());
  if (!extent.toArray().every((n) => Number.isFinite(n) && n > 0))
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
  if (!Number.isFinite(scale) || scale <= 0)
    throw Error("Hãy chọn đơn vị của tệp.");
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

const invalidGLB =
  "Không đọc được lưới GLB. Hãy xuất GLB 2.0 không nén hoặc STL.";
export async function parseGLB(bytes, filename) {
  if (bytes.byteLength > 25 * 1024 * 1024)
    throw Error("Tệp quá lớn. Hãy xuất bản dưới 25 MB trên iPhone.");
  const header = new DataView(bytes);
  if (
    bytes.byteLength < 28 ||
    header.getUint32(0, true) !== 0x46546c67 ||
    header.getUint32(4, true) !== 2 ||
    header.getUint32(8, true) !== bytes.byteLength ||
    header.getUint32(16, true) !== 0x4e4f534a
  )
    throw Error(invalidGLB);
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  const manager = new T.LoadingManager();
  manager.setURLModifier(() => {
    throw Error("Hãy xuất GLB có dữ liệu nhúng trong tệp.");
  });
  const loader = new GLTFLoader(manager);
  // Keep scan geometry local. Skip textures and animation to limit memory on iOS.
  loader.register(({ json }) => ({
    name: "ScanGeometry",
    beforeRoot() {
      if (json.buffers?.length !== 1 || json.buffers[0].uri != null)
        throw Error("Hãy xuất GLB có dữ liệu nhúng trong tệp.");
      if (
        !json.meshes?.length ||
        json.skins?.length ||
        json.nodes?.length > 4000 ||
        json.accessors?.some(
          (a) => a.bufferView == null || a.sparse || a.count > 4800000,
        )
      )
        throw Error(invalidGLB);
      json.animations = [];
      for (const m of json.meshes)
        for (const p of m.primitives) {
          if (
            p.targets ||
            (p.mode != null && p.mode !== 4) ||
            json.accessors[p.attributes.POSITION]?.count > 1600000
          )
            throw Error(invalidGLB);
          delete p.material;
          p.attributes = { POSITION: p.attributes.POSITION };
        }
    },
  }));
  let scene;
  try {
    const loaded = await loader.parseAsync(bytes, "");
    scene = loaded.scene;
    scene.updateMatrixWorld(true);
    const parts = [];
    let vertices = 0,
      indices = 0;
    scene.traverse((obj) => {
      if (!obj.isMesh) return;
      const {
        index,
        attributes: { position: p },
      } = obj.geometry;
      if (
        obj.isInstancedMesh ||
        p?.itemSize !== 3 ||
        (index && index.itemSize !== 1)
      )
        throw Error(invalidGLB);
      const n = index?.count ?? p.count;
      vertices += p.count;
      indices += n;
      if (n % 3 || vertices > 1600000 || indices > 4800000)
        throw Error(invalidGLB);
      parts.push(obj);
    });
    if (!vertices || !indices) throw Error(invalidGLB);
    const xyz = new Float32Array(3 * vertices),
      tri = new Uint32Array(indices),
      point = new T.Vector3();
    let offset = 0,
      face = 0;
    for (const mesh of parts) {
      const {
        index,
        attributes: { position: p },
      } = mesh.geometry;
      const flip = mesh.matrixWorld.determinant() < 0;
      // Edited scans can retain unreferenced vertices from the original floor.
      // Only points used by triangles should contribute to the measurement.
      const remap = new Int32Array(p.count).fill(-1);
      for (let i = 0; i < (index?.count ?? p.count); i++) {
        const j = flip && i % 3 !== 0 ? (i % 3 === 1 ? i + 1 : i - 1) : i;
        const k = index ? index.getX(j) : j;
        if (!Number.isInteger(k) || k < 0 || k >= p.count)
          throw Error(invalidGLB);
        if (remap[k] === -1) {
          point
            .fromBufferAttribute(p, k)
            .applyMatrix4(mesh.matrixWorld)
            .toArray(xyz, 3 * offset);
          remap[k] = offset++;
        }
        tri[face++] = remap[k];
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute(
      "position",
      new T.BufferAttribute(xyz.subarray(0, 3 * offset), 3),
    );
    geo.setIndex(new T.BufferAttribute(tri, 1));
    return prepare(geo, filename, false);
  } catch (e) {
    throw Error(e.message?.startsWith("Hãy xuất") ? e.message : invalidGLB);
  } finally {
    scene?.traverse((obj) => {
      obj.geometry?.dispose();
      obj.material?.dispose();
    });
  }
}

export async function readModel(file, scale, zUp) {
  if (file.size > 25 * 1024 * 1024)
    throw Error("Hãy giảm tệp xuống dưới 25 MB.");
  const glb = /\.glb$/i.test(file.name);
  const bytes = await file.arrayBuffer();
  const scan = glb
    ? await parseGLB(bytes, file.name)
    : parseScan(bytes, file.name);
  try {
    // glTF 2.0 uses metres and Y-up regardless of the source app's display units.
    return fileModel(scan, glb ? 1000 : scale, glb ? false : zUp);
  } finally {
    scan.geometry.dispose();
  }
}
