import * as T from './vendor/three.module.min.js';

// The exporter and the walk use the same deterministic island layout.
// Each box side, cylinder cap or continuous turned surface has its own
// rectangle. The bake dilates each island into the two spare texels.
export const atlasSize = 2560;
export function roomAtlas() {
  const charts = [];
  function add(g, start, w, h, d, y) {
    const { position: pos, uv } = g.attributes;
    const box = g.type === 'BoxGeometry';
    if (!g.boundingBox) g.computeBoundingBox();
    const extent = g.boundingBox.getSize(new T.Vector3()).multiply(new T.Vector3(w, h, d));
    const { x: X, y: Y, z: Z } = extent;
    function island(i, count, u, v, density, face = -1) {
      const measure = (length) => Math.max(3, Math.ceil(length * density) + 1);
      charts.push({ start, i, count, pos, uv, face, width: measure(u), height: measure(v) });
    }
    if (g.userData.loft) island(0, pos.count, X, Math.PI * Math.max(Y, Z), X > 2.1 ? 12 : 30);
    else if (g.type === 'PlaneGeometry') {
      island(0, pos.count, Math.max(X, Y), Math.max(Z, Y), 44);
    } else if (box) {
      const count = pos.count / 6;
      for (let j = 0; j < 6; j++) {
        const u = j < 2 ? Z : X,
          v = j === 2 || j === 3 ? Z : Y;
        let density = Math.min(u, v) < 0.06 ? 6 : 19;
        if (X > 30 && (j === 2 || j === 3)) {
          // Reserve the most detail for the deck and the cabin floor.
          density = 2;
          if (j === 2 && y > 0 && y < 0.1) density = Z < 10 ? 25 : 48;
          if (j === 3 && y > 3.4 && y < 3.7) density = 18;
        } else if (Math.max(X, Y, Z) < 3 && Math.min(u, v) > 0.1) density = 37;
        island(count * j, count, u, v, density, j);
      }
    } else if (g.type === 'CylinderGeometry') {
      const n = g.parameters.radialSegments;
      island(0, 2 * (n + 1), Math.PI * X, Y, 17);
      for (let j = 0; j < 2; j++) island(2 * (n + 1) + j * (2 * n + 1), 2 * n + 1, X, Z, 20);
    } else if (g.type === 'TubeGeometry') island(0, pos.count, Math.max(X, Y, Z), 0.21, 20);
    else island(0, pos.count, Math.PI * X, 1.5 * Y, 26);
  }
  function pack(n) {
    const coords = new Float32Array(2 * n);
    const padding = 2;
    const rows = [];
    charts.sort((a, b) => b.height - a.height || b.width - a.width);
    let used = 0;
    for (const c of charts) {
      const { i, count, start, width, height, face, pos, uv } = c;
      if (width + 2 * padding > atlasSize) throw Error('House chart exceeds the atlas width');
      let row = rows.find((r) => r.x + width + 2 * padding <= atlasSize);
      if (!row) {
        row = { x: 0, y: used };
        rows.push(row);
        used += height + padding * 2;
      }
      for (let j = i; j < i + count; j++) {
        const u = face < 0 ? uv.getX(j) : 0.5 + (face < 2 ? pos.getZ(j) : pos.getX(j));
        const v = face < 0 ? uv.getY(j) : 0.5 + (face === 2 || face === 3 ? pos.getZ(j) : pos.getY(j));
        coords[2 * (start + j)] = (row.x + padding + 0.5 + u * (width - 1)) / atlasSize;
        coords[2 * (start + j) + 1] = (row.y + padding + 0.5 + v * (height - 1)) / atlasSize;
      }
      row.x += width + padding * 2;
    }
    if (used > atlasSize) throw Error('House lightmap overflow: ' + used);
    return new T.BufferAttribute(coords, 2);
  }
  return { add, pack };
}
