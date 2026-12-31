import { roundSurface } from "./round.js";
import { surface } from "./surface.js";
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
export const demo = { dims: [184, 76, 82], sample: true };
const mat = (color, roughness = 0.7, metalness = 0) =>
  new T.MeshStandardMaterial({ color, roughness, metalness });
function weave() {
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 896;
  const c = canvas.getContext("2d");
  c.fillStyle = "#0d0f11";
  c.fillRect(0, 0, 2048, 896);
  const tile = document.createElement("canvas");
  tile.width = 24;
  tile.height = 24;
  const t = tile.getContext("2d");
  for (let i = -1; i < 3; i++)
    for (let j = -1; j < 3; j++) {
      t.save();
      t.translate(6 + 12 * i, 6 + 12 * j);
      t.rotate((i + j) % 2 ? 0.75 : -0.75);
      const g = t.createLinearGradient(-5, 0, 5, 0);
      [
        "#16171a",
        "#464649",
        "#757576",
        "#505053",
        "#292a2a",
        "#08090a",
      ].forEach((color, i) => g.addColorStop(i / 5, color));
      t.fillStyle = g;
      t.beginPath();
      t.ellipse(0, 0, 4.8, 8, 0, 0, 7);
      t.fill();
      t.restore();
    }
  c.fillStyle = c.createPattern(tile, "repeat");
  c.fillRect(0, 0, 2048, 896);
  for (const x of [574, 1474]) {
    const g = c.createRadialGradient(x, 448, 160, x, 448, 421);
    g.addColorStop(0, "#0002");
    g.addColorStop(0.78, "#0005");
    g.addColorStop(1, "#0000");
    c.fillStyle = g;
    c.fillRect(x - 425, 0, 850, 896);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return new T.MeshStandardMaterial({
    map,
    bumpMap: map,
    bumpScale: 0.6,
    roughness: 0.86,
  });
}
export function speaker() {
  const group = new T.Group();
  function put(geometry, material, x, y, z) {
    const m = new T.Mesh(geometry, material);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  }
  const box = (w, h, d, r, m, ...p) =>
    put(new RoundedBoxGeometry(w, h, d, 7, r), m, ...p);
  const shell = mat(0x323337, 0.57),
    edge = mat(0x151619),
    graphite = mat(0x26272a),
    ink = mat(0x101012),
    label = mat(0xbcbfc0),
    accent = mat(0xff591b, 0.5);
  box(183, 81, 72, 14, shell, 0, 0, 0);
  const fabric = weave();
  for (const sign of [-1, 1]) {
    box(177, 75, 16, 8, edge, 0, 0, sign * 29);
    box(174, 72, 18, 9, fabric, 0, 0, sign * 29.05);
    const disc = (r, h, x, m) => {
      put(new T.CylinderGeometry(r, r, h, 96), m, x * sign, 0, 0).rotation.z =
        Math.PI / 2;
    };
    disc(24.8, 2, 90.85, edge);
    disc(23, 1.1, 91.5, shell);
    disc(20, 1, 91.65, ink);
    disc(17.8, 1, 92, graphite);
    put(
      new T.TorusGeometry(20, 1.6, 12, 90),
      graphite,
      sign * 91.7,
      0,
      0,
    ).rotation.y = Math.PI / 2;
    for (let i = 1; i < 17; i++)
      put(
        new T.TorusGeometry(i, 0.16, 5, 80),
        shell,
        sign * 92.47,
        0,
        0,
      ).rotation.y = Math.PI / 2;
  }
  // Soft-touch control strip.
  box(129, 6, 26, 3, edge, 0, 37.8, 0);
  box(127, 6, 24, 3, shell, 0, 38.1, 0);
  for (const x of [-47, -22, 0, 22, 47]) {
    put(new T.CylinderGeometry(8.8, 9.4, 1.5, 48), edge, x, 41.25, 0);
    put(new T.CylinderGeometry(8, 8.4, 1.4, 48), graphite, x, 41.85, 0);
  }
  const dash = (x, z, w, d, m = label) => box(w, 0.55, d, 0.24, m, x, 42.69, z);
  dash(-22, 0, 8, 1.3);
  dash(22, 0, 8, 1.3);
  dash(22, 0, 1.3, 8);
  const triangle = new T.ConeGeometry(4.6, 0.65, 3);
  const play = put(triangle, label, 0, 42.64, 0);
  play.rotation.y = Math.PI / 2;
  const power = put(
    new T.TorusGeometry(3.65, 0.65, 8, 32, Math.PI * 1.64),
    accent,
    -47,
    42.7,
    0,
  );
  power.rotation.order = "YXZ";
  power.rotation.x = -Math.PI / 2;
  power.rotation.y = 2.14;
  dash(-47, -2, 1.2, 5, accent);
  dash(47, 0, 1, 10);
  for (const sign of [-1, 1]) {
    dash(47, sign * 1, 9, 1).rotation.y = sign * 0.7;
    dash(48.7, sign * 3.6, 4.7, 1).rotation.y = -sign * 0.7;
  }
  for (let i = 0; i < 4; i++)
    dash(-72 + i * 2.5, 0, 1.3, 1.3, i < 3 ? label : ink);
  box(24, 18, 3, 1.5, edge, 0, 0, 38);
  box(22, 16, 3, 1.5, accent, 0, 0, 38.6);
  for (let i = 0; i < 5; i++)
    box(1.45, [4, 8, 11, 7, 4][i], 1, 0.48, mat(0xfff5e7), -6 + 3 * i, 0, 40.1);
  // Woven orange carrying loop anchored on the rear edge.
  const path = new T.CatmullRomCurve3(
    [
      [77, 16, -29],
      [88, 22, -35],
      [103, 25, -44],
      [110, 19, -45],
      [107, 11, -44],
      [86, 10, -34],
      [78, 9, -29],
    ].map((p) => new T.Vector3(...p)),
  );
  put(new T.TubeGeometry(path, 80, 2.6, 12), accent, 0, 0, 0);
  box(10, 16, 8, 3, graphite, 83, 14, -31);
  return group;
}
export function hull(model) {
  const {
    dims: [w, d, h],
    profiles,
  } = model;
  if (model.imported && model.geometry) {
    const geometry = model.geometry.clone();
    const vertexColors = !!geometry.attributes.color;
    const props = { vertexColors, color: vertexColors ? 0xffffff : 0x738c98 };
    return model.pointsOnly
      ? new T.Points(
          geometry,
          new T.PointsMaterial({ ...props, size: 2.4, sizeAttenuation: false }),
        )
      : new T.Mesh(
          geometry,
          new T.MeshStandardMaterial({ ...props, side: T.DoubleSide }),
        );
  }
  if (
    model.rounded &&
    (model.fruit || model.silhouettes) &&
    profiles?.[0] &&
    profiles[1]
  )
    return roundSurface(model);
  if (model.silhouettes) return surface(model);

  if (!profiles?.every(Boolean))
    return new T.Mesh(new T.BoxGeometry(w, h, d), mat(0x88969f));
  const [front, side] = profiles,
    points = [],
    colors = [];
  const color = new T.Color();
  function point(i, j, y) {
    const k = Math.min(y, 95),
      a = front[k],
      b = side[k];
    return [
      w * (a[0] + (a[1] - a[0]) * i - 0.5),
      h * (0.5 - y / 96),
      d * (0.5 - b[0] - (b[1] - b[0]) * j),
    ];
  }
  function quad(a, b, c, d, tint, flip = false) {
    color.setHex(tint);
    for (const p of flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d]) {
      points.push(...p);
      colors.push(color.r, color.g, color.b);
    }
  }
  for (let y = 0; y < 96; y++)
    for (const s of [0, 1]) {
      for (let j = 0; j < 24; j++) {
        const a = j / 24,
          b = (j + 1) / 24;
        const tint = (row) =>
          row[
            2 + Math.min(23, Math.floor(24 * (row[0] + (row[1] - row[0]) * a)))
          ];
        quad(
          point(a, s, y),
          point(a, s, y + 1),
          point(b, s, y + 1),
          point(b, s, y),
          tint(front[y]),
          s === 1,
        );
        quad(
          point(s, a, y),
          point(s, a, y + 1),
          point(s, b, y + 1),
          point(s, b, y),
          tint(side[y]),
          s === 0,
        );
      }
    }
  for (const y of [0, 96])
    for (let i = 0; i < 24; i++)
      for (let j = 0; j < 24; j++) {
        const p = (a, b) => point(a / 24, b / 24, y);
        quad(
          p(i, j),
          p(i + 1, j),
          p(i + 1, j + 1),
          p(i, j + 1),
          front[Math.min(y, 95)][14],
          y === 96,
        );
      }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({
      side: T.DoubleSide,
      vertexColors: true,
      roughness: 0.8,
    }),
  );
}
