import * as T from './vendor/three.module.min.js';
import { randomStream } from './land.js';

// Tileable film between air cells. Store cell-wall distance and distance
// to the centre separately. Mipmaps tame white shimmer during a walk.
export function bubbleFilm() {
  const side = 256,
    n = 12,
    rand = randomStream(539);
  const seeds = Float32Array.from({ length: n * n * 2 }, () => 0.08 + rand() * 0.84);
  const pixels = new Uint8Array(side * side * 4);
  for (let i = 0; i < side * side; i++) {
    const x = (((i % side) + 0.5) * n) / side,
      y = ((Math.floor(i / side) + 0.5) * n) / side;
    let a = 10,
      b = 10;
    for (let v = Math.floor(y) - 1; v <= Math.floor(y) + 1; v++) {
      for (let u = Math.floor(x) - 1; u <= Math.floor(x) + 1; u++) {
        const j = 2 * (((v + n) % n) * n + ((u + n) % n));
        const r = (x - u - seeds[j]) ** 2 + (y - v - seeds[j + 1]) ** 2;
        if (r < a) {
          b = a;
          a = r;
        } else b = Math.min(b, r);
      }
    }
    const gap = Math.sqrt(b) - Math.sqrt(a);
    pixels[4 * i] = 255 * Math.exp(-gap * gap * 54);
    pixels[4 * i + 1] = 255 * Math.min(1, Math.sqrt(a) * 1.58);
    pixels[4 * i + 2] = 255 * Math.exp(-gap * gap * 11);
    pixels[4 * i + 3] = 134;
  }
  // Fit large bubbles first, then smaller bubbles between them. Wrap
  // the relief across all four edges before downsampling the texture.
  const occupied = new Uint8Array(side * side);
  const address = (x, y) => ((x + side) % side) + side * ((y + side) % side);
  for (let j = 0; j < 3900; j++) {
    const x = Math.floor(side * rand()),
      y = Math.floor(side * rand());
    if (occupied[address(x, y)]) continue;
    const r = 1.22 + (1.18 + 10.1 * Math.exp(-j / 432)) * (0.36 + 0.64 * rand());
    const k = Math.ceil(r);
    let free = true;
    for (let v = -k; v <= k && free; v++)
      for (let u = -k; u <= k; u++) {
        if (u * u + v * v < r * r && occupied[address(x + u, y + v)]) {
          free = false;
          break;
        }
      }
    if (!free) continue;
    const shade = 0.45 + 0.55 * rand();
    for (let v = -k; v <= k; v++)
      for (let u = -k; u <= k; u++) {
        const l = Math.sqrt(u * u + v * v) / r;
        if (l > 1) continue;
        const a = address(x + u, y + v);
        occupied[a] = 1;
        const facing = (0.54 * u + 0.84 * v) / r;
        const rim = Math.exp(-((l - 0.82) ** 2) * 48);
        const glint = Math.exp(-(((u / r + 0.31) ** 2 + (v / r - 0.48) ** 2) * 28));
        const light = 134 + shade * (rim * (114 + 73 * facing) + 98 * glint - 99 * (1 - l * l) - 57 * facing);
        pixels[4 * a + 3] = Math.max(0, Math.min(255, light));
      }
  }
  const tex = new T.DataTexture(pixels, side, side);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.magFilter = T.LinearFilter;
  tex.generateMipmaps = true;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// Slice each transformed rock through the intertidal band once at load.
// A chamfer distance transform carries that contour out into the water.
// The map covers 128 metres and is independent of the camera position.
export function reefDistance(library, batches) {
  const size = 1024,
    field = new Uint8Array(size * size).fill(255);
  const p = new T.Vector3();
  for (const [name, instances] of batches) {
    const geo = library.get(name);
    const a = geo.attributes.position;
    for (const m of instances) {
      const t = m.elements;
      if (t[13] > 2.2 || t[14] < -105 || t[14] > 25) continue;
      for (let j = 0; j < a.count; j++) {
        p.fromBufferAttribute(a, j).applyMatrix4(m);
        if (p.y < -0.185 || p.y > 0.47) continue;
        const u = Math.floor((p.x + 46) * 8),
          v = Math.floor((p.z + 102) * 8);
        if (u > 1 && u < size - 2 && v > 1 && v < size - 2) field[u + v * size] = 0;
      }
    }
  }
  for (const step of [1, -1]) {
    // Keep an empty border so the last pixel of a row cannot seed the next row.
    const start = step > 0 ? 1 : size - 2;
    const end = step > 0 ? size - 1 : 0;
    for (let y = start; y !== end; y += step) {
      for (let x = start; x !== end; x += step) {
        const i = y * size + x;
        const off = i - step * size;
        field[i] = Math.min(
          field[i],
          field[i - step] + 12,
          field[off] + 12,
          field[off - 1] + 17,
          field[off + 1] + 17
        );
      }
    }
  }
  const tex = new T.DataTexture(field, size, size, T.RedFormat);
  tex.magFilter = tex.minFilter = T.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
