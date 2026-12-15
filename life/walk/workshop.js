import * as T from './vendor/three.module.min.js';
const { PI, sin, cos, abs } = Math;
export const ENAMEL = 14,
  TIRE = 15,
  CHROME = 16,
  TINTED = 17;
const graphite = 0x242528,
  steel = 0xb7b7ad,
  black = 0x111215,
  saddle = 0x492a1c;
const signed = (x, e) => Math.sign(x) * abs(x) ** e;

// Interpolate longitudinal sections of the coachwork, sharing the same
// silhouette and unwrap in Blender and the WebGL scene. Each section gives
// station, lower and upper bounds and half-width.
function shell(sections, e = 0.75, car = false) {
  const n = car ? 144 : 44,
    rings = car ? 64 : 32;
  const g = new T.PlaneGeometry(1, 1, n, rings);
  const { uv, position: p } = g.attributes;
  const curve = new T.CatmullRomCurve3(sections.map(([x, b, t]) => new T.Vector3(x, b, t)));
  const widths = new T.CatmullRomCurve3(sections.map(([x, , , w]) => new T.Vector3(x, w, 0)));
  for (let i = 0; i < p.count; i++) {
    const u = uv.getX(i),
      a = (uv.getY(i) * 2 + 1) * PI;
    const { x, y: b, z: t } = curve.getPoint(u);
    const height = signed(cos(a), e),
      side = -signed(sin(a), e);
    let w = Math.max(0.0001, widths.getPoint(u).y);
    const h = (t + b + (t - b) * height) * 0.5;
    if (car) {
      // Tuck the flanks in above the wheel well and below the sill.
      const r = Math.hypot(abs(x) - 1.42, h - 0.47);
      w -= 0.245 * (1 - T.MathUtils.smoothstep(r, 0.387, 0.445));
      w += 0.027 * Math.exp(-((r - 0.45) ** 2) / 0.0013);
    }
    p.setXYZ(i, x, h, side * w * (1 - 0.098 * height));
  }
  g.computeVertexNormals();
  // The seam runs under the chassis. Average its normals to keep highlight lines intact.
  const normal = g.attributes.normal;
  for (let i = 0; i <= n; i++) {
    const end = i + rings * (n + 1);
    const k = new T.Vector3()
      .fromBufferAttribute(normal, i)
      .add(new T.Vector3().fromBufferAttribute(normal, end))
      .normalize();
    for (const j of [i, end]) normal.setXYZ(j, k.x, k.y, k.z);
  }
  g.userData.loft = true;
  return g;
}

export function workshop({ part, wheel, bar, box, soft, ball, block, WOOD, LAMP, FABRIC, BRASS, ROCK }) {
  const axle = [PI / 2, 0, 0],
    lateral = [0, 0, PI / 2];
  function wire(x, z, points, r, color, kind = 0) {
    const path = new T.CatmullRomCurve3(points.map((a) => new T.Vector3(...a)));
    part(new T.TubeGeometry(path, Math.max(16, points.length * 2), r, 6), x, 0, z, 1, 1, 1, color, kind);
  }
  function body(x, z, points, color, style = 0.71, kind = ENAMEL, along = false, car = false) {
    part(shell(points, style, car), x, 0, z, 1, 1, 1, color, kind, along ? [0, -PI / 2, 0] : [0, 0, 0]);
  }
  function coach(x, z, paint) {
    const cafe = x < 6,
      high = x > 11;
    const gold = cafe ? 0xc99e63 : steel;
    const lift = high ? 0.095 : cafe ? 0 : 0.042;
    body(
      x,
      z,
      [
        [-0.242, 1.064, 1.068, 0.001],
        [-0.197, 1.022, 1.137, 0.118],
        [-0.114, 0.994, 1.191, 0.172],
        [0.066, 0.98, 1.316 + lift, 0.238],
        [0.288, 0.948, 1.358 + lift, 0.278],
        [0.47, 1.006, 1.327 + lift, 0.228],
        [0.561, 1.068, 1.217, 0.146],
        [0.576, 1.134, 1.138, 0.002],
      ],
      paint,
      high ? 0.53 : 0.76
    );
    wheel(x + 0.267, 1.369 + lift, z, 0.073, 0.026, 0x3b3834);
    wheel(x + 0.267, 1.388 + lift, z, 0.059, 0.012, gold);
    const leather = cafe ? saddle : 0x222325;
    body(
      x,
      z,
      [
        [-1.115, 1.15 + lift, 1.152 + lift, 0.005],
        [-1.012, 1.065, 1.192 + lift, 0.157],
        [-0.742, 1.024, 1.168 + lift, 0.199],
        [-0.476, 1.004, 1.109, 0.196],
        [-0.22, 1.01, 1.097, 0.173],
        [-0.108, 1.043, 1.045, 0.004],
      ],
      leather,
      0.62,
      FABRIC
    );
    body(
      x,
      z,
      [
        [-1.128, 1.077, 1.078, 0.002],
        [-0.929, 1.018, 1.087, 0.177],
        [-0.483, 0.952, 1.032, 0.19],
        [-0.244, 0.946, 1.026, 0.143],
        [-0.167, 0.99, 0.993, 0.001],
      ],
      graphite,
      0.61
    );
    if (cafe)
      body(
        x,
        z,
        [
          [-1.15, 1.081, 1.083, 0.001],
          [-1.062, 1.052, 1.167, 0.163],
          [-0.898, 1.05, 1.221, 0.207],
          [-0.789, 1.051, 1.216, 0.211],
          [-0.775, 1.118, 1.12, 0.005],
        ],
        paint
      );
    if (high) {
      body(
        x,
        z,
        [
          [0.493, 1.196, 1.199, 0.003],
          [0.691, 1.04, 1.41, 0.221],
          [0.843, 1.133, 1.539, 0.195],
          [0.923, 1.191, 1.217, 0.004],
        ],
        paint,
        0.55
      );
      soft(x + 0.738, 1.593, z, 0.038, 0.393, 0.31, 0.017, 0x202e35, TINTED, [0, 0, 0.35]);
    }
    soft(x - 1.12, 1.074, z, 0.039, 0.049, 0.226, 0.017, 0xb42c1b, LAMP);
    for (let i = 0; i < (cafe ? 10 : 7); i++) {
      const dx = -0.729 + i * 0.048;
      const top = 1.168 + lift - (0.059 + lift) * T.MathUtils.smoothstep(dx, -0.74, -0.476);
      wire(
        x,
        z,
        [
          [dx, top - 0.059, -0.184],
          [dx, top - 0.002, -0.118],
          [dx, top + 0.004, 0],
          [dx, top - 0.002, 0.118],
          [dx, top - 0.059, 0.184],
        ],
        0.0048,
        cafe ? 0x97634b : 0x41404a
      );
    }
    // Chromed bezel, inset lamp, instruments and their stalks.
    wheel(x + 0.799, 1.162, z, 0.162, 0.189, graphite, lateral);
    for (const [dx, r, d, col, k] of [
      [0.891, 0.166, 0.029, gold, CHROME],
      [0.913, 0.148, 0.025, black, 0],
      [0.932, 0.132, 0.019, 0xc2b392, 0],
      [0.946, 0.092, 0.011, 0xecd8b2, LAMP],
    ]) {
      part(new T.CylinderGeometry(r, r, d, 36), x + dx, 1.162, z, 1, 1, 1, col, k, lateral);
    }
    for (const side of [-1, 1]) {
      const sz = (v) => z + side * v;
      bar([x + 0.573, 1.256, sz(0.096)], [x + 0.664, 1.351, sz(0.087)], 0.026, 0x585659);
      wheel(x + 0.664, 1.366, sz(0.087), 0.078, 0.12, graphite, [0, 0, 0.41]);
      wheel(x + 0.638, 1.421, sz(0.087), 0.073, 0.013, gold, [0, 0, 0.41]);
      wheel(x + 0.632, 1.432, sz(0.087), 0.063, 0.012, 0x101821, [0, 0, 0.41]);
      function dial(angle, r) {
        const u = r * cos(angle);
        return [x + 0.628 + 0.917 * u, 1.441 + 0.399 * u, sz(0.087) + r * sin(angle)];
      }
      for (let j = 0; j < 12; j++) {
        const angle = j * 0.413 - 2.35;
        bar(dial(angle, j % 3 ? 0.045 : 0.039), dial(angle, 0.055), 0.0018, j < 10 ? 0xf7e9cb : 0xcb5416);
      }
      bar(dial(0, 0), dial(-2.19, 0.048), 0.0029, 0xe46332);
      bar([x + 0.53, 1.29, sz(0.16)], [x + 0.812, 1.21, sz(0.226)], 0.018, graphite);
      ball(x + 0.816, 1.21, sz(0.228), 0.041, 0.028, 0.035, 0xc87322, LAMP);
      bar([x + 0.893, 0.603, sz(0.148)], [x + 0.733, 0.963, sz(0.148)], 0.052, 0x25272b);
      bar([x + 0.68, 1.078, sz(0.148)], [x + 0.547, 1.36, sz(0.148)], 0.06, 0x747372);
      bar([x - 0.724, 0.682, sz(0.192)], [x - 0.476, 0.992, sz(0.192)], 0.033, steel);
      const points = Array.from({ length: 82 }, (_, i) => {
        const f = i / 81,
          a = PI * 16 * f;
        return [
          -0.724 + 0.248 * f + 0.044 * cos(a),
          0.682 + 0.31 * f - 0.035 * cos(a),
          side * (0.192 + 0.058 * sin(a)),
        ];
      });
      wire(x, z, points, 0.0113, gold, CHROME);
      for (const [dx, y] of [
        [-0.724, 0.682],
        [-0.476, 0.992],
      ])
        wheel(x + dx, y, sz(0.208), 0.055, 0.068, 0x544e47, axle);
      const lid = [0x18211d, 0x1d3939, 0xe4d7bf][cafe ? 0 : high ? 2 : 1];
      soft(x - 0.329, 0.912, sz(0.176), 0.335, 0.179, 0.072, 0.035, lid, ENAMEL, [0, 0, 0.145]);
      for (const dx of [-0.461, -0.215]) wheel(x + dx, 0.93, sz(0.216), 0.013, 0.012, steel, axle);
      for (let i = 0; i < 3; i++)
        bar([x - 0.381 + i * 0.042, 0.949, sz(0.219)], [x - 0.419 + i * 0.042, 0.883, sz(0.219)], 0.009, gold);
      const pipe = [
        [-0.432, 0.57, side * 0.288],
        [-0.608, 0.63, side * 0.314],
        [-1.073, 0.747, side * 0.327],
      ];
      wire(x, z, pipe, 0.083, 0x6b6662, CHROME);
      bar([x - 1.052, 0.742, sz(0.327)], [x - 1.097, 0.754, sz(0.327)], 0.068, 0x121313);
      for (const a of [-0.66, -0.983])
        wheel(x + a, 0.63 - 0.25 * (a + 0.608), sz(0.321), 0.088, 0.028, graphite, [0, 0, 1.32]);
      // Badge and knee pad give each tank a distinct side profile.
      ball(x + 0.277, 1.133 + lift * 0.5, sz(0.271), 0.094, 0.043, 0.012, gold, CHROME);
      ball(x + 0.277, 1.133 + lift * 0.5, sz(0.281), 0.074, 0.031, 0.007, 0x222328);
      ball(x + 0.279, 1.133 + lift * 0.5, sz(0.288), 0.033, 0.017, 0.004, gold);
      if (cafe) ball(x + 0.048, 1.113, sz(0.225), 0.116, 0.082, 0.017, graphite, 0, [0, -side * 0.29, 0.137]);
      if (high) soft(x - 0.87, 1.022, sz(0.367), 0.657, 0.44, 0.264, 0.087, 0x383837);
      if (!cafe) bar([x - 0.867, 1.186 + lift, sz(0.22)], [x - 1.112, 1.218 + lift, sz(0.19)], 0.018, gold);
      // The static bike rests on a centre stand instead of balancing on one tyre.
      bar([x - 0.225, 0.544, sz(0.097)], [x - 0.352, 0.157, sz(0.212)], 0.019, graphite);
      bar([x - 0.4, 0.151, sz(0.212)], [x - 0.313, 0.151, sz(0.212)], 0.019, graphite);
    }
  }
  function coupe(x, paint) {
    const z = 45.3;
    const lift = x < -11 ? 0.125 : x < -7 ? 0 : 0.062;
    const shape = (s, c, e = 0.65, k = ENAMEL, car = false) => body(x, z, s, c, e, k, true, car);
    shape(
      [
        [-2.408, 0.48, 0.482, 0.015],
        [-2.365, 0.338, 0.633, 0.783],
        [-2.259, 0.265, 0.726, 0.989],
        [-1.886, 0.226, 0.834, 1.095],
        [-1.417, 0.219, 0.94, 1.135],
        [-1.047, 0.22, 0.929, 1.103],
        [-0.347, 0.214, 0.916, 1.045],
        [0.764, 0.207, 0.987, 1.076],
        [1.429, 0.226, 1.015, 1.147],
        [1.97, 0.286, 0.946, 1.113],
        [2.254, 0.338, 0.879, 1.05],
        [2.292, 0.679, 0.682, 0.041],
      ],
      paint,
      0.48,
      ENAMEL,
      true
    );
    shape(
      [
        [-1.213, 0.824, 0.832, 0.054],
        [-1.03, 0.811, 0.968, 0.788],
        [-0.375, 0.85, 1.337 + lift, 0.887],
        [0.156, 0.85, 1.409 + lift, 0.925],
        [0.836, 0.882, 1.394 + lift, 0.911],
        [1.687, 0.901, 1.036, 0.874],
        [1.835, 0.93, 0.938, 0.009],
      ],
      0x243039,
      0.63,
      TINTED
    );
    shape(
      [
        [-0.459, 1.31 + lift, 1.311 + lift, 0.002],
        [-0.281, 1.311 + lift, 1.401 + lift, 0.681],
        [0.261, 1.367 + lift, 1.46 + lift, 0.806],
        [0.859, 1.32 + lift, 1.434 + lift, 0.74],
        [1.174, 1.264 + lift, 1.267 + lift, 0.017],
      ],
      paint,
      0.61
    );
    soft(x, 0.432, z - 2.366, 1.37, 0.217, 0.087, 0.043, 0x101114);
    for (let j = 0; j < 4; j++) box(x, 0.36 + 0.047 * j, z - 2.412, 1.209, 0.009, 0.017, 0x535251);
    soft(x, 0.289, z - 2.309, 1.873, 0.054, 0.199, 0.025, 0x191a1b);
    soft(x, 0.582, z - 2.364, 0.178, 0.024, 0.035, 0.009, steel, CHROME);
    for (const s of [-1, 1]) {
      // Sills, windshield seals, a beltline strip and a shallow air intake.
      soft(x + s * 1.046, 0.262, z, 0.06, 0.057, 2.086, 0.023, graphite);
      soft(x + s * 0.846, 0.431, z - 2.299, 0.296, 0.143, 0.099, 0.046, 0x16181a, 0, [0, -s * 0.37, 0]);
      wire(
        x,
        z,
        [
          [s * 0.821, 0.955, -0.936],
          [s * 0.892, 0.958, -0.412],
          [s * 0.934, 0.982, 0.286],
          [s * 0.927, 1.02, 0.9],
          [s * 0.837, 1.037, 1.481],
        ],
        0.012,
        graphite
      );
      wire(
        x,
        z,
        [
          [s * 0.835, 0.931, -0.961],
          [s * 0.947, 0.928, -0.581],
          [s * 0.983, 0.93, 0.342],
          [s * 0.981, 0.97, 0.84],
          [s * 0.863, 1.011, 1.473],
        ],
        0.009,
        steel,
        CHROME
      );
      soft(x + s * 1.087, 0.762, z + 0.251, 0.031, 0.056, 0.217, 0.015, graphite);
      soft(x + s * 1.107, 0.767, z + 0.25, 0.032, 0.022, 0.198, 0.009, steel, CHROME);
      ball(x + s * 1.019, 1.069, z - 0.655, 0.151, 0.057, 0.103, paint, ENAMEL);
      bar([x + s * 0.887, 0.94, z - 0.663], [x + s * 1.022, 1.081, z - 0.655], 0.028, graphite);
      for (const [a, b] of [
        [
          [-0.977, 0.882, 0.812],
          [-0.214, 1.353 + lift, 0.727],
        ],
        [
          [0.871, 1.341 + lift, 0.744],
          [1.68, 0.977, 0.89],
        ],
      ]) {
        bar([x + s * a[2], a[1], z + a[0]], [x + s * b[2], b[1], z + b[0]], 0.043, paint);
      }
      bar([x + s * 0.904, 0.893, z + 0.374], [x + s * 0.767, 1.398 + lift, z + 0.343], 0.046, 0x171819);

      soft(x + s * 0.795, 0.68, z - 2.202, 0.43, 0.116, 0.158, 0.047, 0x1a1e23, 0, [0, -s * 0.49, 0]);
      soft(x + s * 0.796, 0.693, z - 2.262, 0.379, 0.039, 0.077, 0.018, 0xf9eacb, LAMP, [0, -s * 0.49, 0]);
      soft(x + s * 0.811, 0.77, z + 2.237, 0.437, 0.088, 0.075, 0.03, 0xb72421, LAMP);
      soft(x + s * 0.719, 0.381, z + 2.183, 0.134, 0.123, 0.171, 0.043, 0x212121);
      for (const dz of [-1.42, 1.42]) {
        const hub = z + dz;
        const arch = [];
        for (let k = 0; k <= 16; k++) {
          const a = -0.34 + (k * (PI + 0.68)) / 16;
          arch.push([
            s * (1.14 - 0.137 * sin(a) ** 2 - 0.028 * sin(a)),
            0.47 + 0.432 * sin(a),
            dz + 0.433 * cos(a),
          ]);
        }
        wire(x, z, arch, 0.026, graphite);
        wheel(x + s * 1.093, 0.47, hub, 0.194, 0.038, steel, lateral, CHROME);
        soft(x + s * 1.111, 0.476, hub - 0.166, 0.059, 0.214, 0.081, 0.021, 0x8a351b);
        part(new T.TorusGeometry(0.314, 0.082, 12, 50), x + s * 1.028, 0.47, hub, 1, 1, 1.6, 0x121318, TIRE, [
          0,
          PI / 2,
          0,
        ]);
        wheel(x + s * 1.078, 0.47, hub, 0.242, 0.074, graphite, lateral);
        part(new T.TorusGeometry(0.249, 0.022, 7, 44), x + s * 1.132, 0.47, hub, 1, 1, 1.2, steel, CHROME, [
          0,
          PI / 2,
          0,
        ]);
        for (let j = 0; j < 9; j++) {
          const a = (j * PI * 2) / 9;
          bar(
            [x + s * 1.159, 0.47, hub],
            [x + s * 1.134, 0.47 + 0.24 * cos(a), hub + 0.24 * sin(a)],
            0.017,
            0x999da1
          );
          const b = a + 0.19;
          bar(
            [x + s * 1.156, 0.47 + 0.085 * cos(a), hub + 0.085 * sin(a)],
            [x + s * 1.137, 0.47 + 0.234 * cos(b), hub + 0.234 * sin(b)],
            0.009,
            0x696963
          );
        }
        wheel(x + s * 1.165, 0.47, hub, 0.062, 0.028, 0x353639, lateral);
        wheel(x + s * 1.183, 0.47, hub, 0.033, 0.012, 0x868584, lateral);
      }
    }
    block(x, z, 2.62, 4.98);
  }
  return { coach, coupe };
}

export function fitOut({ part, wheel, bar, box, soft, ball, block, WOOD, LAMP, FABRIC, BRASS, ROCK, planter }) {
  const oak = 0x9a6646,
    gold = 0xf7bb76,
    axial = [PI / 2, 0, 0];
  // One continuous illuminated oak bench. Leave clear access to both
  // ends of each plinth and to the passage separating bikes and cars.
  for (const cx of [4.6, 9.1, 13.4]) {
    const w = cx > 12 ? 3.89 : 4.25;
    box(cx, 1.536, 48.779, w, 2.793, 0.124, 0x27292a);
    box(cx, 0.528, 48.364, w, 0.823, 0.716, 0x1e2123);
    box(cx, 0.967, 48.28, w + 0.038, 0.091, 0.894, oak, WOOD);
    box(cx, 2.495, 48.48, w, 0.648, 0.505, 0x25262a);
    box(cx, 2.159, 48.252, w - 0.078, 0.032, 0.045, gold, LAMP);
    box(cx, 0.129, 48.072, w - 0.091, 0.036, 0.054, 0xf29045, LAMP);
    box(cx, 1.602, 48.683, w - 0.044, 1.14, 0.068, 0x504d49, ROCK);
    for (let i = -2; i <= 2; i++) {
      const x = cx + (i * w) / 5;
      box(x, 2.5, 48.211, w / 5 - 0.021, 0.584, 0.052, i % 2 ? 0x484748 : 0x434344);
      box(x, 2.259, 48.173, w / 5 - 0.128, 0.021, 0.032, 0x171717);
      for (let j = 0; j < (i % 2 ? 1 : 4); j++) {
        const y = i % 2 ? 0.53 : 0.243 + j * 0.191,
          height = i % 2 ? 0.744 : 0.174;
        box(x, y, 47.988, w / 5 - 0.031, height, 0.051, i % 2 ? 0x404144 : 0x343639);
        box(x, y + height * 0.31, 47.947, 0.424, 0.019, 0.044, 0x898782);
      }
    }
    for (const s of [-1, 1]) {
      const x = cx + s * (w * 0.5 - 0.044);
      box(x, 1.511, 48.376, 0.067, 2.74, 0.64, oak, WOOD);
      box(x, 1.561, 48.038, 0.026, 1.034, 0.028, gold, LAMP);
    }
    box(cx - 0.773, 1.905, 48.569, 1.776, 0.061, 0.062, graphite);
    for (let j = 0; j < 9; j++) {
      if (cx > 6 && cx < 12 && j % 2 === 1) continue;
      const x = cx - 1.48 + 0.164 * j;
      const y = 1.396 + 0.034 * j;
      bar([x, 1.893, 48.572], [x, 1.893, 48.498], 0.012, 0x696563);
      if (cx > 6) {
        const length = cx > 12 ? 0.226 : 0.365;
        bar([x, 1.877, 48.524], [x, 1.877 - length, 48.524], 0.01, steel, CHROME);
        wheel(x, 1.838, 48.524, 0.031, 0.13, j % 3 === 0 ? 0x9c4832 : 0x27282a);
        wheel(x, 1.763, 48.524, 0.021, 0.03, steel);
        if (cx < 12) wheel(x, 1.522, 48.524, 0.038, 0.078, graphite);
        continue;
      }
      bar([x, y, 48.524], [x, 1.861, 48.524], 0.019, steel);
      for (const h of [y, 1.861])
        part(new T.TorusGeometry(0.04, 0.011, 6, 16), x, h, 48.524, 1, 1, 1, 0x98998e, CHROME);
    }
    for (let j = 0; j < 6; j++) {
      const x = cx + 0.4 + 0.118 * j;
      wheel(x, 1.182, 48.244, 0.047, 0.325, j % 2 ? 0x463e38 : 0x835237);
      wheel(x, 1.361, 48.244, 0.034, 0.036, 0x1e1f1f);
    }
    // Helmet shell with a recessed smoked visor on a low stand.
    const x = cx + 1.372;
    wheel(x, 1.063, 48.216, 0.186, 0.091, black);
    ball(x, 1.301, 48.216, 0.222, 0.242, 0.264, cx < 6 ? 0xd2c39f : cx > 12 ? 0xa3512c : graphite, ENAMEL);
    ball(x, 1.338, 48.085, 0.219, 0.118, 0.187, 0x202629, TINTED);
    soft(x, 1.181, 48.053, 0.337, 0.089, 0.167, 0.042, 0x3a3b3a);
    soft(cx - 0.83, 1.119, 48.119, 0.714, 0.214, 0.32, 0.021, cx > 6 ? 0x28292b : 0x723a27);
    box(cx - 0.83, 1.203, 48.119, 0.742, 0.023, 0.333, black);
    for (const s of [-1, 1]) box(cx - 0.83 + 0.219 * s, 1.189, 47.947, 0.047, 0.084, 0.029, steel);
  }
  block(9, 48.341, 13.14, 0.956);
  for (const side of [-1, 1]) {
    for (const z of [41.2, 44.2, 47.6]) {
      box(7.8 * side, 3.399, z, 13.81, 0.084, 0.332, graphite);
      for (const i of [-1, 1]) box(7.8 * side, 3.347, z + i * 0.129, 13.817, 0.08, 0.047, black);
    }
  }

  // Studio. Add recessed shelves to the blank wall, keycaps, near-field
  // monitors and individually modelled fan rims. Keep the desk sightline.
  for (let i = 0; i < 3; i++) {
    const y = 0.736 + 0.713 * i;
    box(5.333, y, 34.87, 0.47, 0.064, 3.92, oak, WOOD);
    box(5.492, y - 0.04, 34.87, 0.024, 0.014, 3.84, gold, LAMP);
    for (let j = 0; j < 17; j++) {
      const z = 33.127 + 0.098 * j + (i === 1 ? 1.68 : 0);
      const h = 0.207 + 0.125 * cos(j * 12.37 + i) ** 2;
      box(
        5.346,
        y + 0.032 + h * 0.5,
        z,
        0.246,
        h,
        0.081,
        [0x665944, 0x292c31, 0xb39a72, 0x495446, 0x623523][(j + i) % 5]
      );
      box(5.472, y + h * 0.82, z, 0.008, 0.014, 0.062, 0xc1a47b);
    }
    const cx = 5.326,
      cz = i === 1 ? 33.581 : 36.182;
    wheel(cx, y + 0.171, cz, 0.153, 0.277, 0x5e594d);
    wheel(cx, y + 0.311, cz, 0.143, 0.019, 0x202221);
    for (let k = 0; k < 11; k++) {
      const a = k * 2.4;
      ball(
        cx + 0.097 * cos(a),
        y + 0.385 + 0.046 * sin(a),
        cz + 0.135 * sin(a),
        0.034,
        0.143,
        0.023,
        0x52603c,
        11,
        [sin(a), 0, -cos(a)]
      );
    }
  }
  block(5.337, 34.87, 0.466, 3.963);
  soft(10, 1.451, 35.719, 0.458, 0.241, 0.159, 0.064, 0x232527, FABRIC, [0.23, 0, 0]);
  for (const a of [-1, 1]) {
    soft(10 + a * 1.091, 1.079, 34.141, 0.218, 0.383, 0.25, 0.025, graphite);
    for (const y of [1.014, 1.18]) {
      const r = y < 1.1 ? 0.078 : 0.037;
      wheel(10 + a * 1.091, y, 34.269, r, 0.02, black, axial);
      wheel(10 + a * 1.091, y, 34.281, r * 0.69, 0.015, 0x76624a, axial);
      wheel(10 + a * 1.091, y, 34.29, r * 0.42, 0.017, black, axial);
    }
  }
  for (let j = 0; j < 3; j++) {
    const y = 1.03 + j * 0.209;
    part(new T.TorusGeometry(0.085, 0.007, 6, 30), 11.45, y, 34.496, 1, 1, 1, 0x518692, LAMP);
    wheel(11.45, y, 34.517, 0.022, 0.037, 0x313337, axial);
    for (let i = 0; i < 8; i++) {
      const a = (i * PI) / 4;
      box(11.45 + 0.048 * cos(a), y + 0.048 * sin(a), 34.506, 0.053, 0.022, 0.011, 0x48484a, 0, [0, 0, a + 0.38]);
    }
  }
  box(10.252, 0.891, 34.406, 1.13, 0.008, 0.461, 0x50392c, FABRIC);
  // Workstation and task shelf supports.
  for (const z of [35.51, 36.84]) {
    bar([-5.113, 0.381, z], [-5.557, 0.606, z], 0.024, graphite);
    box(-5.132, 0.49, z, 0.041, 0.236, 0.051, graphite);
  }
  for (const x of [9.88, 10.12]) bar([x, 1.214, 35.698], [x, 1.486, 35.736], 0.021, 0x17191b);

  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 14; j++) {
      if (i === 4 && j >= 3 && j <= 9) continue;
      box(
        9.794 + j * 0.045,
        0.947,
        34.348 + i * 0.041,
        0.04,
        0.019,
        0.034,
        i === 0 && j === 0 ? 0xa83f1e : j % 5 === 0 ? 0x666565 : 0xbab7a8
      );
    }
  box(10.064, 0.947, 34.512, 0.307, 0.019, 0.034, 0xbbb5a6);
  // Paired bolsters, rolled towels and a stainless bottle at the gym.
  for (const x of [-12.5, -10.92]) {
    box(x, 0.417, 34.55, 0.093, 0.077, 1.599, graphite);
    for (let i = 0; i < 3; i++) {
      const z = 34.175 + i * 0.344;
      bar([x, 0.417, z], [x + (x < -11 ? -0.34 : 0.34), 0.417, z], 0.031, steel);
      for (let j = 0; j < 3; j++)
        wheel(x + (x < -11 ? -1 : 1) * (0.114 + 0.076 * j), 0.417, z, 0.15 - i * 0.013, 0.063, graphite, [
          0,
          0,
          PI / 2,
        ]);
    }
  }
  for (const x of [-6.25, -7.83]) {
    for (const side of [-1, 1]) {
      bar([x + 0.49 * side, 0.241, 35.55], [x + 0.49 * side, x < -7 ? 1.974 : 1.201, 34.88], 0.044, 0x565250);
      bar([x + 0.49 * side, 0.223, 35.55], [x + 0.49 * side, 0.3, 35.55], 0.064, black);
      if (x < -7)
        for (let j = 0; j < 6; j++)
          box(x + 0.466 * side, 0.367 + j * 0.106, 35.46 - j * 0.275, 0.064, 0.236 + j * 0.21, 0.281, 0x242323);
    }
  }
  box(-5.346, 0.639, 36.166, 0.457, 0.077, 1.766, oak, WOOD);
  block(-5.346, 36.166, 0.46, 1.775);
  for (let i = 0; i < 3; i++)
    soft(-5.337, 0.731 + i * 0.102, 36.353, 0.406, 0.108, 0.517, 0.046, i === 1 ? 0xc5ab8f : 0xd6c7ac, FABRIC);
  wheel(-5.377, 0.837, 35.847, 0.079, 0.317, 0x91816e);
  wheel(-5.377, 1.013, 35.847, 0.058, 0.043, black);
}
