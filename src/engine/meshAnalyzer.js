/**
 * SCANSSS 3D LiDAR Point-Cloud & Mesh Analyzer
 * Parses real iPhone LiDAR exports (.PLY ASCII/Binary, .OBJ, .STL ASCII/Binary)
 * directly in the mobile browser to extract exact 3D bounding dimensions & volume.
 */

export async function parse3DMeshFile(file, sourceUnit = 'auto') {
  const name = (file.name || '').toLowerCase();
  const buffer = await file.arrayBuffer();

  let vertices = [];
  let signedVolumeRaw = 0;
  let faceCount = 0;

  if (name.endsWith('.obj')) {
    const text = new TextDecoder().decode(buffer);
    const parsed = parseOBJ(text);
    vertices = parsed.vertices;
    faceCount = parsed.faceCount;
    signedVolumeRaw = parsed.signedVolume;
  } else if (name.endsWith('.stl')) {
    const parsed = parseSTL(buffer);
    vertices = parsed.vertices;
    faceCount = parsed.faceCount;
    signedVolumeRaw = parsed.signedVolume;
  } else if (name.endsWith('.ply')) {
    const parsed = parsePLY(buffer);
    vertices = parsed.vertices;
    faceCount = parsed.faceCount;
  } else {
    throw new Error('Định dạng chưa hỗ trợ. Vui lòng chọn tệp 3D LiDAR chuẩn .PLY, .OBJ hoặc .STL.');
  }

  if (vertices.length < 3) {
    throw new Error('Không tìm thấy dữ liệu tọa độ điểm 3D hợp lệ trong tệp.');
  }

  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;

  for (let i = 0; i < vertices.length; i += 3) {
    const x = vertices[i];
    const y = vertices[i + 1];
    const z = vertices[i + 2];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  const rawDx = maxX - minX;
  const rawDy = maxY - minY;
  const rawDz = maxZ - minZ;
  const rawMax = Math.max(rawDx, rawDy, rawDz);

  // Auto-detect unit: ARKit / iPhone LiDAR (.ply/.obj) typically exports in meters (0.01 - 5.0)
  // CAD .stl files typically export in millimeters (10 - 2000)
  let multiplierToMm = 1000;
  let detectedUnit = 'm (LiDAR ARKit)';
  if (sourceUnit === 'mm') {
    multiplierToMm = 1;
    detectedUnit = 'mm';
  } else if (sourceUnit === 'cm') {
    multiplierToMm = 10;
    detectedUnit = 'cm';
  } else if (sourceUnit === 'm') {
    multiplierToMm = 1000;
    detectedUnit = 'm';
  } else {
    if (rawMax > 12) {
      multiplierToMm = 1;
      detectedUnit = 'mm (CAD/STL)';
    } else if (rawMax > 3.5 && name.endsWith('.stl')) {
      multiplierToMm = 10;
      detectedUnit = 'cm';
    }
  }

  const dims = [rawDx * multiplierToMm, rawDy * multiplierToMm, rawDz * multiplierToMm].sort(
    (a, b) => b - a
  );
  const heightMm = Number(dims[0].toFixed(1));
  const widthMm = Number(dims[1].toFixed(1));
  const depthMm = Number(dims[2].toFixed(1));

  // Sample normalized cloud points for fast mobile 3D canvas preview
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const cz = (minZ + maxZ) / 2;
  const normScale = rawMax > 0 ? 1 / rawMax : 1;
  const totalPoints = Math.floor(vertices.length / 3);
  const step = Math.max(1, Math.floor(totalPoints / 1600));
  const previewPoints = [];
  for (let p = 0; p < totalPoints; p += step) {
    const idx = p * 3;
    previewPoints.push([
      (vertices[idx] - cx) * normScale,
      (vertices[idx + 1] - cy) * normScale,
      (vertices[idx + 2] - cz) * normScale
    ]);
  }

  const bboxVolumeCm3 = Number(((widthMm * heightMm * depthMm) / 1000).toFixed(2));
  const meshVolumeCm3 =
    signedVolumeRaw > 0
      ? Number(((signedVolumeRaw * Math.pow(multiplierToMm, 3)) / 1000).toFixed(2))
      : bboxVolumeCm3;

  return {
    fileName: file.name,
    vertexCount: totalPoints,
    faceCount,
    detectedUnit,
    widthMm,
    heightMm,
    depthMm,
    areaCm2: Number(((widthMm * heightMm) / 100).toFixed(2)),
    volumeCm3: meshVolumeCm3 > 0 && meshVolumeCm3 <= bboxVolumeCm3 * 1.1 ? meshVolumeCm3 : bboxVolumeCm3,
    previewPoints
  };
}

function parseOBJ(text) {
  const vertices = [];
  let faceCount = 0;
  let signedVolume = 0;
  const lines = text.split(/\r?\n/);

  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith('v ')) {
      const parts = line.split(/\s+/);
      if (parts.length >= 4) {
        vertices.push(parseFloat(parts[1]), parseFloat(parts[2]), parseFloat(parts[3]));
      }
    } else if (line.startsWith('f ')) {
      faceCount++;
      const parts = line.split(/\s+/).slice(1);
      if (parts.length >= 3) {
        const idx0 = (parseInt(parts[0].split('/')[0], 10) - 1) * 3;
        for (let k = 1; k < parts.length - 1; k++) {
          const idx1 = (parseInt(parts[k].split('/')[0], 10) - 1) * 3;
          const idx2 = (parseInt(parts[k + 1].split('/')[0], 10) - 1) * 3;
          if (idx0 >= 0 && idx1 >= 0 && idx2 >= 0 && idx2 + 2 < vertices.length) {
            signedVolume += signedTetraVolume(
              vertices[idx0], vertices[idx0 + 1], vertices[idx0 + 2],
              vertices[idx1], vertices[idx1 + 1], vertices[idx1 + 2],
              vertices[idx2], vertices[idx2 + 1], vertices[idx2 + 2]
            );
          }
        }
      }
    }
  }
  return { vertices, faceCount, signedVolume: Math.abs(signedVolume) };
}

function parseSTL(buffer) {
  const view = new DataView(buffer);
  let isBinary = false;
  if (buffer.byteLength > 84) {
    const triCount = view.getUint32(80, true);
    if (84 + triCount * 50 === buffer.byteLength) {
      isBinary = true;
    }
  }

  const vertices = [];
  let signedVolume = 0;
  let faceCount = 0;

  if (isBinary) {
    const triCount = view.getUint32(80, true);
    faceCount = triCount;
    let offset = 84;
    for (let i = 0; i < triCount; i++) {
      offset += 12; // skip normal
      const x0 = view.getFloat32(offset, true);
      const y0 = view.getFloat32(offset + 4, true);
      const z0 = view.getFloat32(offset + 8, true);
      const x1 = view.getFloat32(offset + 12, true);
      const y1 = view.getFloat32(offset + 16, true);
      const z1 = view.getFloat32(offset + 20, true);
      const x2 = view.getFloat32(offset + 24, true);
      const y2 = view.getFloat32(offset + 28, true);
      const z2 = view.getFloat32(offset + 32, true);
      offset += 38; // 36 bytes vertices + 2 bytes attr
      vertices.push(x0, y0, z0, x1, y1, z1, x2, y2, z2);
      signedVolume += signedTetraVolume(x0, y0, z0, x1, y1, z1, x2, y2, z2);
    }
  } else {
    const text = new TextDecoder().decode(buffer);
    const regex = /vertex\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)/g;
    let match;
    while ((match = regex.exec(text)) !== null) {
      vertices.push(parseFloat(match[1]), parseFloat(match[2]), parseFloat(match[3]));
    }
    faceCount = Math.floor(vertices.length / 9);
    for (let i = 0; i + 8 < vertices.length; i += 9) {
      signedVolume += signedTetraVolume(
        vertices[i], vertices[i + 1], vertices[i + 2],
        vertices[i + 3], vertices[i + 4], vertices[i + 5],
        vertices[i + 6], vertices[i + 7], vertices[i + 8]
      );
    }
  }

  return { vertices, faceCount, signedVolume: Math.abs(signedVolume) };
}

function parsePLY(buffer) {
  const bytes = new Uint8Array(buffer);
  const headerSlice = new TextDecoder().decode(bytes.slice(0, Math.min(4096, bytes.length)));
  const endHeaderMatch = headerSlice.match(/end_header\r?\n/);
  if (!endHeaderMatch) {
    throw new Error('Tệp PLY không có phần đầu end_header hợp lệ.');
  }

  const headerEndByte = endHeaderMatch.index + endHeaderMatch[0].length;
  const headerLines = headerSlice.slice(0, headerEndByte).split(/\r?\n/);

  let isAscii = true;
  let isLittleEndian = true;
  let vertexCount = 0;
  let inVertexElem = false;
  const props = [];

  for (const line of headerLines) {
    const t = line.trim();
    if (t.startsWith('format ')) {
      if (t.includes('binary_little_endian')) {
        isAscii = false;
        isLittleEndian = true;
      } else if (t.includes('binary_big_endian')) {
        isAscii = false;
        isLittleEndian = false;
      }
    } else if (t.startsWith('element ')) {
      const parts = t.split(/\s+/);
      if (parts[1] === 'vertex') {
        vertexCount = parseInt(parts[2], 10) || 0;
        inVertexElem = true;
      } else {
        inVertexElem = false;
      }
    } else if (inVertexElem && t.startsWith('property ') && !t.includes('list')) {
      const parts = t.split(/\s+/);
      props.push({ type: parts[1], name: parts[2] });
    }
  }

  const vertices = [];
  if (isAscii) {
    const bodyText = new TextDecoder().decode(bytes.slice(headerEndByte));
    const lines = bodyText.split(/\r?\n/);
    const ix = Math.max(0, props.findIndex((p) => p.name === 'x'));
    const iy = Math.max(1, props.findIndex((p) => p.name === 'y'));
    const iz = Math.max(2, props.findIndex((p) => p.name === 'z'));
    for (let i = 0; i < Math.min(vertexCount, lines.length); i++) {
      const parts = lines[i].trim().split(/\s+/);
      if (parts.length > Math.max(ix, iy, iz)) {
        vertices.push(parseFloat(parts[ix]), parseFloat(parts[iy]), parseFloat(parts[iz]));
      }
    }
  } else {
    const typeSizes = {
      char: 1, uchar: 1, int8: 1, uint8: 1,
      short: 2, ushort: 2, int16: 2, uint16: 2,
      int: 4, uint: 4, int32: 4, uint32: 4, float: 4, float32: 4,
      double: 8, float64: 8
    };
    let stride = 0;
    let offX = -1, offY = -1, offZ = -1;
    let typeX = 'float';
    for (const p of props) {
      if (p.name === 'x') { offX = stride; typeX = p.type; }
      if (p.name === 'y') offY = stride;
      if (p.name === 'z') offZ = stride;
      stride += typeSizes[p.type] || 4;
    }
    const view = new DataView(buffer, headerEndByte);
    const readCoord = (base, off) =>
      typeX === 'double' || typeX === 'float64'
        ? view.getFloat64(base + off, isLittleEndian)
        : view.getFloat32(base + off, isLittleEndian);

    if (offX >= 0 && offY >= 0 && offZ >= 0 && stride > 0) {
      const maxVerts = Math.min(vertexCount, Math.floor(view.byteLength / stride));
      for (let i = 0; i < maxVerts; i++) {
        const base = i * stride;
        vertices.push(readCoord(base, offX), readCoord(base, offY), readCoord(base, offZ));
      }
    }
  }

  return { vertices, faceCount: 0 };
}

function signedTetraVolume(x0, y0, z0, x1, y1, z1, x2, y2, z2) {
  return (
    (x0 * (y1 * z2 - y2 * z1) -
      y0 * (x1 * z2 - x2 * z1) +
      z0 * (x1 * y2 - x2 * y1)) /
    6.0
  );
}
