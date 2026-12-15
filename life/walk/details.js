import * as T from './vendor/three.module.min.js';
import { PI, randomStream } from './land.js';
const { sin, cos, exp, abs } = Math;

// Regular parametric surfaces keep their UVs as they bend. Matching the
// opposite winding also gives cloth and leaves a shaded reverse face.
function patch(u, v, point) {
  const g = new T.PlaneGeometry(1, 1, u, v);
  const { position: p, uv } = g.attributes;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...point(uv.getX(i), uv.getY(i)));
  g.computeVertexNormals();
  return g;
}

function reverse(g) {
  const back = g.clone(),
    index = back.index.array;
  for (let j = 0; j < index.length; j += 3) [index[j], index[j + 2]] = [index[j + 2], index[j]];
  back.computeVertexNormals();
  return back;
}

// Pinched corners, overstuffed lobes and short compression creases along
// the seam. A superellipsoid leaves the middle of the pillow plump.
export function pillow(seed) {
  const raise = (a, b) => Math.sign(a) * Math.pow(abs(a), b);
  const g = new T.SphereGeometry(0.5, 52, 34);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = raise(2 * p.getX(i), 0.48),
      y = raise(2 * p.getY(i), 0.48),
      z = raise(2 * p.getZ(i), 0.73);
    const a = abs(x * y),
      edge = Math.max(abs(x), abs(y));
    const fold = sin(29 * x + 7 * y + seed) * sin(15 * y - 4 * x + seed);
    const crease = exp(-4.6 * (1 - edge)) * fold;
    const corner = 1 + 0.118 * a * a - 0.092 * (1 - a) * exp(-z * z * 21);
    p.setXYZ(
      i,
      0.5 * (x * corner + 0.021 * crease),
      0.5 * (y * corner + 0.024 * crease + 0.024 * cos(4 * x + seed)),
      0.5 * z * (1 - 0.34 * a + 0.116 * crease) + 0.044 * x * y
    );
  }
  g.computeVertexNormals();
  return g;
}

export function handicrafts({ part, box, soft, bar, wheel, ball, block, mat }) {
  const { FABRIC, BRASS, WOOD, LEAF, PLASTER } = mat;
  const rng = randomStream(939);
  function sheet(g, xyz, c, k, rot) {
    for (const side of [g, reverse(g)]) part(side, ...xyz, 1, 1, 1, c, k, rot);
  }
  // A knitted throw fitted over the near arm of the sofa, ending in a
  // gathered edge on the seat and irregular cotton fringe on the aisle.
  const profile = new T.CatmullRomCurve3(
    [
      [-1.91, 0.641],
      [-1.65, 0.679],
      [-1.466, 0.76],
      [-1.397, 0.887],
      [-1.28, 0.915],
      [-1.131, 0.888],
      [-1.098, 0.626],
      [-1.092, 0.381],
      [-1.031, 0.233],
    ].map(([x, y]) => new T.Vector3(x, y, 0))
  );
  function fold(u, v) {
    const a = profile.getPointAt(u);
    const f = 0.027 * cos(v * 19 + u * 2.7) + 0.016 * sin(v * 40 - u * 4) + 0.007 * sin(v * 83 + u * 11);
    const lift = Math.min(1, u * 9);
    return [
      a.x + (f + 0.017) * sin(u * 2.2 - 0.42) * lift,
      a.y + (f * (1 - u) + 0.029) * lift + 0.026 * sin(13 * v) * u ** 6,
      35.165 + 0.75 * v + 0.044 * sin(7 * u + 4 * v) + 0.036 * cos(3 * u + v),
    ];
  }
  sheet(patch(46, 74, fold), [0, 0, 0], 0x655f43, FABRIC);
  for (let i = 0; i < 82; i++) {
    const [x, y, z] = fold(1, i / 81);
    bar([x, y, z], [x + 0.005 + rng() * 0.028, y - 0.05 - rng() * 0.047, z + 0.013 * rng()], 0.0034, 0x897859);
  }
  // A narrow runner and a linen edge beneath the stationery.
  const runner = patch(22, 36, (u, v) => [
    3.192 + 0.659 * u,
    0.932 + 0.002 * sin(45 * u + 2 * v) - 0.147 * Math.max(0, (v - 0.901) / 0.099) ** 2,
    33.514 + 0.943 * v,
  ]);
  sheet(runner, [0, 0, 0], 0xb9a487, FABRIC);
  for (let i = 0; i < 47; i++)
    bar([3.192 + i * 0.014, 0.788, 34.457], [3.192 + i * 0.014, 0.751 - rng() * 0.019, 34.458], 0.0024, 0xcebc9e);
  // The returned edge of the desk, a compact computer and a stitched folio.
  soft(2.75, 0.941, 33.651, 0.442, 0.019, 0.294, 0.008, 0x514a47, 0, [0, 0.133, 0]);
  soft(2.75, 0.956, 33.651, 0.442, 0.012, 0.294, 0.005, 0xbdb8ac, 0, [0, 0.133, 0]);
  soft(2.75, 0.964, 33.651, 0.042, 0.002, 0.042, 0.0009, 0x8b8481, 0, [0, 0.133, 0]);
  for (let i = 0; i < 2; i++) box(2.71 + i * 0.047, 0.941, 33.805 - i * 0.006, 0.027, 0.005, 0.004, 0x131419);
  // Bowed oak chair back and cane seat, clear of the central passage.
  const oak = 0x986440;
  const p = (u, y) => [2.77 + 0.338 * sin(u), y, 34.927 + 0.233 * cos(u)];
  for (let j = 0; j < 21; j++) {
    const a = (j / 20 - 0.5) * 2.63;
    bar(p(a, 0.571), p(a, 0.924 + 0.05 * cos(a)), 0.009, oak);
  }
  for (const y of [0.568, 0.941]) {
    const spine = new T.CatmullRomCurve3(
      Array.from({ length: 12 }, (_, i) => {
        const a = (i / 11 - 0.5) * 2.74;
        return new T.Vector3(...p(a, y + 0.042 * cos(a)));
      })
    );
    part(new T.TubeGeometry(spine, 32, 0.025, 10, false), 0, 0, 0, 1, 1, 1, oak, WOOD);
  }
  soft(2.77, 0.526, 34.823, 0.665, 0.057, 0.62, 0.026, oak, WOOD);
  soft(2.77, 0.572, 34.808, 0.588, 0.068, 0.561, 0.032, 0xae8d61, FABRIC);
  for (const side of [-1, 1]) {
    for (const end of [-1, 1])
      bar(
        [2.77 + side * 0.299, 0.073, 34.826 + end * 0.279],
        [2.77 + side * 0.239, 0.508, 34.826 + end * 0.221],
        0.024,
        oak
      );
    bar(p(side * 1.26, 0.955), p(side * 1.26, 0.511), 0.021, oak);
  }
  block(2.77, 34.854, 0.692, 0.688, 0.127);
  // Curled trail of leaves from the high shelf. A diagonal network of
  // stems and leaves casts irregular shadows on the bookcase and glass.
  soft(4.527, 2.84, 33.33, 0.652, 0.061, 1.39, 0.018, oak, WOOD);
  wheel(4.32, 3.016, 33.01, 0.19, 0.286, 0xb09f86);
  wheel(4.32, 3.16, 33.01, 0.183, 0.011, 0x27231b);
  for (let j = 0; j < 6; j++) {
    let point = [4.32, 3.161, 33.01];
    const n = 9 + Math.floor(rng() * 10);
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const end = [
        4.045 - 0.218 * sin(u * 4 + j) - u * 0.28,
        3.209 - u * (1.03 + 0.249 * (j % 4)),
        32.88 + 0.164 * j + 0.169 * cos(4 * u + j),
      ];
      bar(point, end, 0.0038, 0x4a5026);
      const len = 0.126 + rng() * 0.145;
      const leaf = patch(6, 9, (u, v) => {
        const a = (u - 0.5) * 2;
        const w = Math.sin(Math.pow(v, 0.74) * PI) ** 0.77;
        return [
          len * a * w * 0.354,
          len * (-v + 0.092 * a * a * w + 0.08 * sin(5 * v)),
          len * (0.28 * sin(3.42 * v) + 0.138 * abs(a) * w),
        ];
      });
      sheet(leaf, end, [0x56632c, 0x435326, 0x6c7336, 0x839048][(i + j) % 4], LEAF, [
        0.21 + rng() * 0.46,
        j * 1.34 + 2.37 * i,
        1.14 * (rng() - 0.5),
      ]);
      point = end;
    }
  }
  // Low gloss ceramic tray and a pair of water glasses on the coffee table.
  wheel(-3.129, 0.554, 33.798, 0.181, 0.028, 0x916644);
  for (const sign of [-1, 1]) {
    const ring = new T.LatheGeometry(
      [
        [0.001, 0],
        [0.048, 0.003],
        [0.054, 0.093],
        [0.053, 0.095],
        [0.05, 0.095],
        [0.048, 0.084],
        [0.001, 0.084],
      ].map(([a, b]) => new T.Vector2(a, b)),
      28
    );
    part(
      ring,
      -3.12 + sign * 0.069,
      0.568,
      33.8 + sign * 0.021,
      1,
      1,
      1,
      sign === 1 ? 0xe4d3bb : 0x657575,
      PLASTER
    );
  }
  // Small reveals under the cabinet slabs keep doors separate at grazing angles.
  for (const x of [-3.37, 7.23]) {
    for (const s of [-1, 0, 1]) {
      soft(x + s * 0.931, 0.437, 38.786, 0.922, 0.654, 0.032, 0.007, 0x946036, WOOD);
      box(x + s * 0.931, 0.675, 38.757, 0.203, 0.012, 0.032, 0xb99666, BRASS);
    }
  }
}
