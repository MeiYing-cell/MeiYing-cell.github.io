// Right-handed coordinates in metres. The bay opens towards -Z.
export const PI = Math.PI;
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a, b, f) => a + (b - a) * f;
export function smooth(a, b, x) {
  const f = clamp((x - a) / (b - a));
  return f * f * (3 - 2 * f);
}
export function randomStream(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
const { sin, cos, abs, hypot } = Math;
export const shore = (x) =>
  -0.0078 * Math.max(0, x - 10) ** 2 -
  0.0057 * x * x -
  0.36 * x -
  2.6 * Math.tanh(x * 0.095) +
  0.35 * sin(x * 0.24);
// The dashed route on the map must stay passable on foot, including the
// passage between the tide pool and the inland rocks.
export const beachRoute = (x) =>
  shore(x) + 2.55 + 9.74 * Math.exp(-(((x - 34.5) / 8.1) ** 2)) + 0.29 * Math.sin(x * 0.48);
export const track = (z) => {
  const t = 19.5 - z;
  return (
    0.048 * t +
    0.949 * Math.exp(-(((t - 10.12) / 1.31) ** 2)) -
    0.23 * sin(t * 0.68) -
    0.172 * Math.exp(-(((t - 3.05) / 1.37) ** 2))
  );
};
export const lagoon = [12.76, 1.49];
export const lagoonRadius = (x, z) =>
  hypot((x - lagoon[0] + (z - lagoon[1]) * 0.095) / 3.43, (z - lagoon[1]) / 2.44);
export const pool = [31, shore(31) + 3.95];
export const slab = [61, shore(61) + 1.45];
export const floorY = 5.8;
export const poolRadius = (x, z) => hypot((x - pool[0]) / 3.52, (z - pool[1]) / 2.32);
export const slabRadius = (x, z) => hypot((x - slab[0]) / 4.3, (z - slab[1]) / 3.2);
export const footpath = (x, z) =>
  smooth(
    0.37,
    1.42,
    abs(x - track(z)) +
      0.092 * sin(z * 1.8) +
      0.109 * cos(x * 3 + z) +
      0.052 * sin(x * 11 - z * 5) -
      0.75 * smooth(11.3, 17.1, z)
  );
export function meadow(x, z, d = z - shore(x)) {
  const edge =
    8.57 +
    0.82 * sin(0.52 * x) +
    1.18 * sin(0.17 * x) +
    0.54 * sin(0.61 * x + z) +
    3.44 * smooth(5, 12, x) +
    3.46 * smooth(4, 7, x) * (1 - smooth(10, 16, x));
  return (
    smooth(edge - 1.4, edge + 2, d) *
    footpath(x, z) *
    smooth(1.12, 1.9, lagoonRadius(x, z)) *
    (1 - smooth(25.4, 27, z) * (1 - smooth(18, 21, abs(x))))
  );
}
// The Blender build samples this layout. Runtime height queries use the
// sculpted vertices, including the same diagonal as the rendered mesh.
export function baseRelief(x, z, d = z - shore(x)) {
  if (d < -5) return -0.4;
  let h = mix(0.078 * d, floorY, smooth(16.4, 30.5, d));
  const turf = meadow(x, z, d);
  const undulation =
    0.41 * sin(x * 0.55 + z * 0.4) +
    0.36 * cos(x * 0.95 - z * 0.29) +
    0.2 * sin(x * 0.9 + z * 0.95) +
    0.08 * cos(z * 2 + x);
  h +=
    turf * (0.215 + 0.3 * undulation) * smooth(0.15, 1, abs(x - track(z))) +
    0.035 * smooth(2, 8, d) * (sin(1.5 * x + z) + cos(x - 0.71 * z));
  h += smooth(13, 46, d) * smooth(16, 60, abs(x)) * (9 + 1.3 * sin(0.32 * x + z * 0.14) + 2.65 * cos(x * 0.17));
  h += smooth(49, 67, z) * (8 + 3 * cos(0.35 * x) + sin(z * 0.5));
  if (abs(x) < 24 && z > 15 && z < 56) {
    // End the climb tangent to the terrace. Soften the join even where the
    // coast curves away from the house and the natural dune is lower.
    const rise = smooth(16.6, 27, z);
    const slope = mix(0.078 * z, floorY, rise);
    const blend = (1 - smooth(17, 24, abs(x))) * (1 - smooth(49, 56, z));
    h = mix(h, slope, smooth(15, 23, z) * blend);
  }
  // A rounded crest opens the view of the beach before the trail drops.
  h += 0.36 * smooth(9, 18.1, z) * (1 - smooth(18.1, 26.8, z)) * (1 - smooth(3, 13, abs(x)));
  // A low swale drains the dunes into the shallow basin.
  const hollow = smooth(2, 6, x) * (1 - smooth(10, 15, x)) * (1 - smooth(10, 14, z)) * smooth(2, 6, d);
  h = mix(h, 0.057 * d + 0.08 + 0.113 * undulation, hollow * 0.94);
  if (abs(x - lagoon[0]) < 6) {
    const r = lagoonRadius(x, z) + 0.046 * sin(4 * x + z * 2.32) + 0.073 * cos(4.41 * z - x * 1.92);
    h = mix(h, 0.49 + 0.023 * sin(3 * x - z), 1 - smooth(1, 1.55, r));
    h -= 0.322 * (1 - smooth(0.59, 1.08, r));
  }
  if (abs(x - pool[0]) < 6) {
    const r = poolRadius(x, z) + 0.025 * sin(x * 4 + z * 1.67) + 0.023 * cos(z * 5.4 - x * 2);
    h = mix(h, 0.278 + 0.027 * sin(x - 1.75 * z), 1 - smooth(1, 1.45, r));
    h -= 0.298 * (1 - smooth(0.64, 1.18, r));
  }
  if (abs(x - slab[0]) < 6) h = mix(h, 0.71 + 0.017 * sin(x * 2 + z), 1 - smooth(0.64, 1.14, slabRadius(x, z)));
  return h;
}
let relief;
export function useTerrain(grid) {
  relief = grid;
}
function interval(axis, t) {
  let lo = 0,
    hi = axis.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >>> 1;
    if (axis[m] > t) hi = m;
    else lo = m;
  }
  return lo;
}
export function ground(x, z, d = z - shore(x)) {
  if (!relief) return baseRelief(x, z, d);
  const { across, inland, heights } = relief;
  const i = interval(across, x);
  const u = clamp((x - across[i]) / (across[i + 1] - across[i]));
  const depth = z - mix(shore(across[i]), shore(across[i + 1]), u);
  const j = interval(inland, depth);
  const w = clamp((depth - inland[j]) / (inland[j + 1] - inland[j]));
  const n = across.length,
    k = j * n + i;
  const a = heights[k],
    b = heights[k + 1],
    c = heights[k + n],
    e = heights[k + n + 1];
  return 0.001 * (u + w <= 1 ? a + (b - a) * u + (c - a) * w : e + (b - e) * (1 - w) + (c - e) * (1 - u));
}
// Reading desk looks through the open sliders, with both chairs in view.
export const lounge = { x: 1.029, z: 35.86, heading: 0.111, pitch: -0.094 };
// Optional starting views share the regular terrain, route and controls.
export const views = new Map([
  ['lounge', lounge],
  ['deck', { x: 0.43, z: 33.68, heading: 0.141, pitch: -0.129 }],
  ['desk', { x: 1.6, z: 35.2, heading: 0.59, pitch: -0.274 }],
  ['veranda', { x: 0.64, z: 36.8, heading: 0.024, pitch: -0.15 }],
  ['pines', { x: 13.5, z: 18.9, heading: 0.67, pitch: 0.31 }],
  ['needles', { x: 15.06, z: 16.5, heading: 0.7, pitch: 0.61 }],
  ['hearth', { x: 0.2, z: 31.52, heading: 3.04, pitch: -0.12 }],
  ['sofa', { x: -0.29, z: 34.54, heading: -2.01, pitch: -0.102 }],
  ['breakers', { x: 1, z: -0.95, heading: -0.16, pitch: -0.28 }],
  ['moto', { x: 4.53, z: 41.72, heading: 3.1216, pitch: -0.3 }],
  ['coupe', { x: 0.34, z: 41.45, heading: -2.19, pitch: -0.14 }],
  ['console', { x: 8.77, z: 36.12, heading: 0.555, pitch: -0.28 }],
  ['swash', { x: 0.59, z: 0.11, heading: 0.22, pitch: -0.553 }],
]);
export const places = [
  // name, x, z, heading measured from the sea, pitch
  ['草坡小径', 'Dune trail', track(19.5), 19.5, 0.081, -0.063],
  ['浪边', 'Waterline', 1, shore(1) + 3.7, 0.27, -0.074],
  ['潮池', 'Tide pool', pool[0] + 0.28, pool[1] + 3.17, -0.167, -0.254],
  ['平岩', 'Sunset rock', slab[0], slab[1] + 0.74, -0.31, -0.112],
  ['海边的家', 'House by the sea', 1.23, 24.56, Math.PI + 0.12, 0.008],
  ['工作房', 'Studio', 11.87, 38.53, -0.48, -0.155],
  ['健身房', 'Gym', -9.25, 38.64, -0.12, -0.15],
  ['车库', 'Garage', 2.64, 40.98, Math.PI - 0.26, -0.105],
];
export function location(x, z) {
  if (z >= 39.7 && abs(x) < 17) return 7;
  if (z >= 31.9 && abs(x) < 15) return x > 5 ? 5 : x < -5 ? 6 : 4;
  if (z >= 24.4 && abs(x) < 18) return 4;
  if (hypot(x - slab[0], z - slab[1]) < 6) return 3;
  if (hypot(x - pool[0], z - pool[1]) < 6.5) return 2;
  return z - shore(x) < 8.6 ? 1 : 0;
}
export function canStand(x, z, solids) {
  if (
    x < -52 ||
    x > 83 ||
    z > 50.2 ||
    z - shore(x) < -1.65 ||
    z - shore(x) > 52 ||
    poolRadius(x, z) < 0.83 ||
    lagoonRadius(x, z) < 0.85
  )
    return false;
  return solids.every((o) =>
    o.r !== undefined ? (x - o.x) ** 2 + (z - o.z) ** 2 > o.r ** 2 : x < o.x0 || x > o.x1 || z < o.z0 || z > o.z1
  );
}
export function step(player, dx, dz, solids) {
  // Resolve each axis in short steps so a long frame cannot skip a thin wall.
  const count = Math.max(1, Math.ceil(hypot(dx, dz) / 0.12));
  for (let i = 0; i < count; i++) {
    const { x, z } = player;
    if (canStand(x + dx / count, z, solids)) player.x += dx / count;
    if (canStand(player.x, z + dz / count, solids)) player.z += dz / count;
  }
}
