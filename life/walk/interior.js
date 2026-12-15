import * as T from './vendor/three.module.min.js';
import { pillow, handicrafts } from './details.js';
import { PI, randomStream } from './land.js';

// One curved patch per edge and corner, with a flat centre. Store coordinates
// in unit space because the batch applies the physical dimensions afterwards.
export function roundedBlock(w, h, d, radius) {
  const g = new T.BoxGeometry(1, 1, 1, 7, 7, 7);
  const { position, normal } = g.attributes;
  const r = Math.min(radius, 0.486 * Math.min(w, h, d));
  const p = new T.Vector3(),
    n = new T.Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    n.set(...p.toArray().map((x) => Math.sign(x) * Math.max(0, Math.abs(x) - 1 / 14 - 1e-6))).normalize();
    for (const [j, scale] of [w, h, d].entries()) {
      const v = p.getComponent(j),
        axis = n.getComponent(j);
      p.setComponent(j, Math.sign(v) * (0.5 - r / scale) + (axis * r) / scale);
      n.setComponent(j, axis * scale);
    }
    n.normalize();
    position.setXYZ(i, p.x, p.y, p.z);
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return g;
}

// All pieces below use the house's batched draw calls and floor datum.
export function furnish({ part, box, soft, bar, wheel, ball, block, planter, mat }) {
  const { WOOD, LAMP, FABRIC, ROCK, BRASS, RUG, LEAF, PLASTER, SHADE } = mat;
  const bronze = 0x886746,
    walnut = 0x67402b,
    dark = 0x24232a,
    glow = 0xffbe76,
    linen = 0xedd7b8;
  handicrafts({ part, box, soft, bar, wheel, ball, block, mat });
  const rnd = randomStream(1707);
  const porcelain = 0xb7afa0;
  const blossom = new T.SphereGeometry(1, 20, 6);
  const xyz = blossom.attributes.position;
  for (let i = 0; i < xyz.count; i++) {
    const x = xyz.getX(i),
      y = xyz.getY(i),
      z = xyz.getZ(i);
    const lobe = 0.77 + 0.23 * Math.cos(5 * Math.atan2(z, x));
    xyz.setXYZ(i, x * lobe, y * 0.21 + 0.43 * lobe * (x * x + z * z), z * lobe);
  }
  blossom.computeVertexNormals();
  function turn(x, y, z, profile, color, kind = 0) {
    const path = profile.map(([r, v]) => new T.Vector2(r, v));
    // Smooth the ceramic shoulder while retaining the lip and foot.
    const lathe = color === porcelain || kind === PLASTER;
    const contour = lathe
      ? new T.SplineCurve(path)
          .getPoints(path.length * 4)
          .map((p) => new T.Vector2(Math.max(0.0005, p.x), Math.max(0, p.y)))
      : path;
    const shape = new T.LatheGeometry(contour, lathe ? 44 : 56);
    part(shape, x, y, z, 1, 1, 1, color, kind);
  }
  function bouquet(x, y, z, k) {
    turn(
      x,
      y,
      z,
      [
        [0.001, 0],
        [0.093, 0.005],
        [0.123, 0.067],
        [0.126, 0.128],
        [0.07, 0.19],
        [0.055, 0.244],
        [0.042, 0.245],
        [0.043, 0.212],
      ],
      porcelain,
      PLASTER
    );
    for (let i = 0; i < 31; i++) {
      const a = i * 2.399,
        r = (0.042 + rnd() * 0.222) * k;
      const end = [x + r * Math.cos(a), y + 0.235 + (0.069 + 0.16 * rnd()) * k, z + r * Math.sin(a)];
      bar([x, y + 0.201, z], end, 0.0032, 0x586034);
      const col = [0xb37567, 0xf8d6be, 0xe1a26f, 0xf9dcac][i % 4];
      for (let j = 0; j < 5; j++) {
        const angle = a + 2.4 * j;
        const size = 0.009 + (0.01 * (j % 3)) / 2;
        const tip = [
          end[0] + 0.029 * Math.cos(angle),
          end[1] + 0.024 + j * 0.007,
          end[2] + 0.029 * Math.sin(angle),
        ];
        bar(end, tip, 0.0014, 0x615835);
        part(blossom, ...tip, size, size, size, col, FABRIC, [0.66, angle, 0.75 * Math.sin(angle)]);
      }
      ball(end[0] - 0.013, y + 0.254, end[2], 0.012, 0.052, 0.018, 0x60754b, LEAF, [a, 0.02, -0.47]);
    }
  }
  // Sliding door tracks, narrow bronze trim and fluted entry piers.
  for (const z of [31.921, 32.015, 32.09]) {
    box(0, 0.075, z, 10, 0.011, 0.019, bronze, BRASS);
  }
  for (const sign of [-1, 1]) {
    const x = sign * 5;
    box(x, 1.734, 31.85, 0.53, 3.39, 0.304, 0x887a67, ROCK);
    block(x, 31.85, 0.54, 0.32);
    for (let k = 0; k < 6; k++)
      box(x + sign * (k * 0.082 - 0.202), 1.745, 31.678, 0.039, 3.29, 0.076, walnut, WOOD);
    box(x, 0.984, 31.618, 0.088, 1.58, 0.062, bronze, BRASS);
    box(x, 1.384, 31.577, 0.042, 0.628, 0.028, glow, LAMP);
    box(15.72 * sign, 1.756, 31.1, 0.63, 3.49, 1.82, 0xa8927c, ROCK);
    block(15.72 * sign, 31.1, 0.63, 1.82);
    // Stack of linen folds pulled back from the central aperture.
    for (let i = 0; i < 8; i++) {
      const width = 0.108 + 0.016 * rnd();
      const xx = sign * (4.05 + i * 0.086);
      soft(
        xx,
        1.71,
        32.21 + 0.072 * Math.cos(i * 2.62),
        width,
        3.19 + 0.042 * rnd(),
        0.138,
        0.05,
        i % 2 ? 0xb09a82 : 0xe0c6a5,
        SHADE,
        [0, 0, sign * 0.017]
      );
    }
    for (const xx of [sign > 0 ? 3.222 : 2.168, 8.03, 10.13]) {
      box(sign * xx, 1.24, 31.915, 0.027, 0.62, 0.026, bronze, BRASS);
      for (const y of [0.969, 1.515]) box(sign * xx, y, 31.96, 0.024, 0.025, 0.09, bronze, BRASS);
    }
    // Timber screens outside each end of the pavilion.
    for (let i = 0; i < 11; i++)
      box(sign * (13.97 + 0.149 * i), 1.743, 31.71, 0.066, 3.37, 0.218, walnut, WOOD, [0, sign * 0.39, 0]);
  }
  // A slender roof edge, a recessed lip and a concealed wash over the deck.
  box(0, 3.615, 29.515, 33.56, 0.261, 0.127, 0xa19886, ROCK);
  box(0, 3.471, 29.461, 33.6, 0.031, 0.044, bronze, BRASS);
  box(0, 0.006, 26.969, 31.95, 0.101, 0.065, 0x524337, WOOD);
  box(0, -0.057, 26.97, 31.98, 0.018, 0.041, glow, LAMP);
  for (let j = 0; j < 3; j++) {
    box(0, -0.186 - 0.129 * j, 26.83 - 0.265 * j, 3.32 + j * 0.39, 0.131, 0.331, 0xb7a789, ROCK);
  }
  // A built-in book wall and a small firebox flank the central passage.
  function books(a, y, z, w) {
    const bindings = [0x8d6041, 0x3e4c50, 0xb4a185, 0x995435, 0xe4cf9e, 0x404339, 0x906949, 0x6b6d5a];
    for (let x = a; x < a + w; ) {
      const width = 0.032 + 0.071 * rnd(),
        height = 0.19 + rnd() * 0.151;
      const c = bindings[Math.floor(rnd() * bindings.length)];
      box(x + width / 2, y + height / 2, z, width - 0.005, height, 0.184, c);
      if (rnd() < 0.62)
        box(x + width / 2, y + height * 0.78, z - 0.094, width * 0.72, 0.014, 0.006, 0xd2b685, BRASS);
      x += width;
    }
  }
  const ex = 3.29;
  box(ex, 1.737, 39.46, 2.89, 3.37, 0.418, 0x62584d, ROCK);
  box(ex, 0.673, 39.217, 2.33, 0.801, 0.094, 0x151417);
  for (const side of [-1, 1]) {
    box(ex + 1.169 * side, 0.696, 39.122, 0.063, 0.791, 0.132, 0x393639);
    box(ex, 0.698 + 0.392 * side, 39.122, 2.376, 0.049, 0.132, 0x393639);
  }
  soft(ex, 0.251, 39.18, 2.76, 0.162, 0.65, 0.034, 0x7c6e5c, ROCK);
  for (let i = 0; i < 21; i++) {
    const x = 2.254 + i * 0.103;
    ball(x, 0.41, 39.146, 0.067, 0.054 + 0.109 * rnd(), 0.049, 0xff862c, LAMP, [0, 0, rnd() * 0.75]);
    ball(x, 0.39, 39.088, 0.096, 0.077, 0.07, 0x352422);
  }
  box(ex, 1.19, 39.16, 2.72, 0.107, 0.391, walnut, WOOD);
  // Two framed studies, coloured glassware and book spines.
  for (const x of [2.846, 3.72]) {
    box(x, 2.225, 39.158, 0.774, 1.138, 0.076, bronze, BRASS);
    box(x, 2.225, 39.109, 0.714, 1.097, 0.037, 0xe4d7bc, PLASTER);
  }
  block(ex, 39.36, 2.87, 1.05, 0.147);
  for (const x of [-3.37, 7.23]) {
    box(x, 1.708, 39.536, 2.92, 3.253, 0.206, 0x37261c);
    for (const off of [-1.408, -0.468, 0.468, 1.408]) box(x + off, 1.719, 39.272, 0.052, 3.32, 0.441, walnut, WOOD);
    box(x, 0.429, 39.128, 2.87, 0.73, 0.671, walnut, WOOD);
    for (let i = 0; i < 6; i++) {
      const y = 0.816 + 0.457 * i;
      box(x, y, 39.211, 2.882, 0.055, 0.48, walnut, WOOD);
      box(x, y - 0.034, 39.051, 2.818, 0.012, 0.029, glow, LAMP);
      if (i < 5)
        for (let j = -1; j <= 1; j++) {
          const cx = x + j * 0.938;
          if ((i + 2 * j) % 3 === 0) {
            turn(
              cx,
              y + 0.025,
              39.233,
              [
                [0.01, 0],
                [0.092, 0.016],
                [0.139, 0.132],
                [0.123, 0.22],
                [0.055, 0.279],
                [0.054, 0.33],
                [0.04, 0.331],
              ],
              i % 2 ? 0x557573 : 0xa77a58,
              PLASTER
            );
          } else books(cx - 0.437, y + 0.029, 39.166, 0.39 + rnd() * 0.34);
        }
    }
    block(x, 39.275, 2.92, 0.86, 0.143);
  }
  // The chair and reading table are behind the right glass panel, leaving
  // a clear walk through the centre of the house.
  soft(2.967, 0.881, 33.912, 2.19, 0.088, 0.923, 0.026, 0x985c31, WOOD);
  for (const x of [2.052, 3.87]) {
    box(x, 0.441, 33.91, 0.078, 0.81, 0.72, walnut, WOOD);
    box(x, 0.129, 33.91, 0.084, 0.073, 0.731, bronze, BRASS);
  }
  block(2.965, 33.91, 2.19, 0.923, 0.179);
  wheel(2.213, 0.958, 33.84, 0.132, 0.055, bronze);
  bar([2.21, 0.966, 33.84], [2.17, 1.503, 33.88], 0.013, bronze);
  bar([2.17, 1.503, 33.88], [2.065, 1.42, 33.91], 0.017, bronze);
  turn(
    2.065,
    1.268,
    33.91,
    [
      [0.184, 0],
      [0.105, 0.145],
      [0.05, 0.163],
      [0.001, 0.164],
    ],
    0xba8448,
    BRASS
  );
  ball(2.065, 1.271, 33.91, 0.149, 0.032, 0.149, glow, LAMP);
  bouquet(3.21, 0.93, 33.605, 0.784);
  for (let i = 0; i < 3; i++)
    box(3.44, 0.96 + i * 0.054, 34.137, 0.352, 0.049, 0.211, [0x6f824c, 0xad6340, linen][i], 0, [
      0,
      0.04 - 0.15 * i,
      0,
    ]);
  box(2.827, 0.938, 34.075, 0.53, 0.018, 0.265, linen, 0, [0, -0.12, 0]);
  turn(
    2.355,
    0.93,
    34.184,
    [
      [0.001, 0],
      [0.056, 0.001],
      [0.072, 0.025],
      [0.082, 0.142],
      [0.081, 0.15],
      [0.072, 0.149],
      [0.068, 0.113],
      [0.001, 0.111],
    ],
    0xd9bd94,
    PLASTER
  );
  part(new T.TorusGeometry(0.051, 0.01, 8, 24), 2.433, 1.003, 34.184, 1, 1, 1, 0xd9bd94, PLASTER);
  wheel(2.355, 1.061, 34.184, 0.071, 0.003, 0x452718);
  part(new T.TorusGeometry(0.077, 0.0033, 8, 56), 2.355, 1.08, 34.184, 1, 1, 1, 0xa07659, PLASTER, [PI / 2, 0, 0]);
  box(2.827, 0.949, 34.075, 0.49, 0.009, 0.248, 0xe5d6b7, 0, [0, 0.033, 0]);
  box(2.826, 0.955, 34.076, 0.007, 0.004, 0.249, 0x91735b);
  for (let i = 0; i < 7; i++) {
    box(2.725, 0.954, 34.009 + i * 0.022, 0.11 + 0.046 * rnd(), 0.002, 0.003, 0xad8c66);
  }
  for (const x of [2.783, 2.909]) {
    part(new T.TorusGeometry(0.051, 0.0034, 7, 32), x, 0.933, 34.322, 1, 0.848, 1, 0x403932, BRASS, [PI / 2, 0, 0]);
    bar(
      [x + (x < 2.8 ? -0.05 : 0.05), 0.933, 34.322],
      [x + (x < 2.8 ? 0.038 : -0.038), 0.958, 34.202],
      0.0034,
      0x61554b
    );
  }
  bar([2.833, 0.934, 34.321], [2.86, 0.934, 34.321], 0.0034, bronze);
  bar([2.9, 0.968, 34.041], [3.007, 0.967, 34.14], 0.009, bronze);
  // Floor textiles, down cushions and a turned cedar side table.
  // Hand-knotted border at the edge of the flat-weave rug.
  for (let i = 0; i < 142; i++) {
    const z = 33.061 + i * 0.023;
    bar(
      [-0.726, 0.081, z],
      [-0.634 + 0.017 * Math.sin(i * 1.07), 0.076, z + 0.007 * Math.cos(i * 7.6)],
      0.0058,
      i % 4 === 0 ? 0x8e7052 : 0xc3ad88
    );
  }
  soft(-2.64, 0.079, 34.69, 3.88, 0.015, 3.32, 0.006, 0xc0a98c, RUG);
  for (const [x, angle, color] of [
    [-4.012, 0.18, 0x75806c],
    [-3.64, -0.35, 0xa55631],
    [-1.67, -0.19, 0x63716a],
  ]) {
    part(pillow(x * 4), x, 0.882, 35.814, 0.529, 0.549, 0.242, color, FABRIC, [0.204, angle * 0.73, angle]);
  }
  for (let i = 0; i < 3; i++)
    box(-2.78, 0.574 + i * 0.036, 33.978, 0.375, 0.035, 0.267, [linen, 0x3e4743, 0xb68858][i], 0, [0, i * 0.17, 0]);
  bouquet(-2.492, 0.54, 34.264, 0.77);
  bouquet(2.572, 0.624, 29.14, 0.94);
  planter(-14.73, 30.99);
  planter(13.9, 38.72);
  planter(-2.075, 37.318);
}
