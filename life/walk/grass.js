import * as T from './vendor/three.module.min.js';
import { shorePines } from './pine.js';
import { common } from './light.js';
import { shore, ground, meadow, track, randomStream, PI } from './land.js';

// Bent marram leaves and plumes. The tips move in the direction of wind,
// not in lockstep with the roots. Sparse pink thrift follows the path edges.
export function dunes(scene, uniforms, lite = false) {
  const rand = randomStream(846),
    patches = new Map();
  const material = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader: `
      uniform float time;
      attribute vec4 root; attribute vec2 variant; attribute vec3 tint;
      varying vec3 color;
      void main(){
        float c=cos(variant.x),s=sin(variant.x);
        vec3 v=position*root.w;
        v.xz=mat2(c,s,-s,c)*v.xz;
        float h=max(0.,position.y);
        float wave=sin(root.z*.43+root.x*.84-time*1.55)*.097+sin(root.x*1.4+root.z*.74-time*2.31)*.041;
        v.x+=root.w*h*h*(.256+wave+.362*variant.y);
        v.y-=.136*root.w*h*h;
        v.z+=wave*h*h*.39;
        vec3 p=root.xyz+v;
        vec3 dir=normalize(p-cameraPosition);
        float glow=pow(max(0.,dot(dir,normalize(vec3(-.31,.03,-.95)))),5.);
        float clump=.52+.26*sin(root.x*2.4+root.z)+.21*cos(root.x*3.9-root.z*2.7);
        float tips=smoothstep(.22,.82,h);
        float tuft=smoothstep(.23,.8,.5+.31*sin(1.473*root.x+root.z*.62)+.25*cos(root.x*.87-root.z*.79));
        float shine=tips*(.26+.49*clump+.35*tuft)*(.19+.81*glow);
        color=tint*(.525+variant.y*.297+.224*clump+.275*tuft)+vec3(.416,.212,.072)*shine;
        color+=vec3(.104,.073,.018)*tips*tuft;
        // Bright, dry tips on exposed hummocks, cool dense blades below.
        color+=vec3(.24,.144,.051)*glow*tips*tips*(.3+.7*variant.y);
        color+=vec3(.032,.026,.019)*glow;
        color=mix(color,vec3(.68,.575,.537),1.-exp(-.005*max(length(p-cameraPosition)-6.,0.)));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `varying vec3 color;void main(){gl_FragColor=vec4(color,1.);}`,
  });
  function tuft(kind) {
    const g = new T.InstancedBufferGeometry();
    const points = [],
      colors = [],
      idx = [];
    function row(x, y, z, dx, dz, color, join = true) {
      const j = points.length / 3;
      points.push(x - dx, y, z - dz, x + dx, y, z + dz);
      colors.push(...color, ...color);
      if (join) idx.push(j - 2, j, j - 1, j, j + 1, j - 1);
    }
    const near = kind === 0,
      oat = kind === 1,
      flower = kind === 2;
    for (let i = 0; i < (near ? 21 : oat ? 3 : flower ? 6 : 9); i++) {
      const a = i * 2.4 + rand() * 0.52,
        x = Math.sin(a),
        z = Math.cos(a);
      const height = oat ? 0.83 + rand() * 0.46 : flower ? 0.67 + rand() * 0.28 : 0.39 + rand() * 0.61;
      const spread = oat ? 0.14 * rand() : flower ? 0.29 * rand() : 0.13 + rand() * 0.71;
      const start = rand() * 0.22;
      const width = oat ? 0.0058 : flower ? 0.0055 : near ? 0.007 + rand() * 0.0075 : 0.025;
      const dry = rand() ** 2;
      const shade = 0.68 + 0.51 * rand();
      const segments = near || oat ? 4 : 2;
      for (let j = 0; j <= segments; j++) {
        const k = j / segments,
          curve = k * k;
        const radius = start + spread * (0.25 * k + 0.75 * curve);
        const y = j === 0 ? -0.15 : height * (1.4 * k - 0.4 * curve) - spread * 0.33 * curve * curve;
        const w = width * (1 - (oat || flower ? 0.47 : 0.95) * k * k);
        const value = shade * (0.5 * k + 0.5 * k * k);
        const tint = [
          0.114 + value * (0.277 + 0.14 * dry),
          0.134 + value * (0.333 + 0.041 * dry),
          0.096 + value * (0.108 + 0.065 * dry),
        ];
        row(radius * x, y, radius * z, w * z, -w * x, tint, j !== 0);
      }
      const tipX = (start + spread) * x,
        tipY = height - spread * 0.33,
        tipZ = (start + spread) * z;
      if (oat) {
        // Fine bent rachis between overlapping spikelets, plus awns.
        const point = (k) => [tipX + 0.073 * k * k, tipY + 0.234 * k - 0.017 * k * k, tipZ + k * 0.051];
        for (let j = 0; j <= 11; j++) row(...point(j / 11), 0.0028, 0.0022, [0.72, 0.514, 0.244], j > 0);
        for (let j = 0; j < 11; j++) {
          const k = j / 11,
            tone = 0.51 + 0.27 * rand(),
            a = j * 2.4;
          const dx = 0.018 * Math.cos(a) * (1 - 0.53 * k),
            dz = 0.018 * Math.sin(a) * (1 - 0.53 * k);
          const [xx, yy, zz] = point(k + 0.17);
          row(...point(k), 0.003, 0.002, [tone, tone * 0.64, tone * 0.34], false);
          row(xx + dx, yy, zz + dz, 0.006, -0.004, [tone + 0.08, tone * 0.86, tone * 0.54]);
          row(xx + 1.7 * dx + 0.011, yy + 0.048, zz + 1.7 * dz, 0, 0, [0.95, 0.788, 0.514]);
        }
      }
      if (flower) {
        for (let j = 0; j < 11; j++) {
          const xx = tipX + (rand() - 0.5) * 0.089,
            yy = tipY + (rand() - 0.5) * 0.071,
            zz = tipZ + (rand() - 0.5) * 0.082;
          const tint = [0.87, 0.42 + 0.31 * rand(), 0.549 + 0.19 * rand()];
          row(xx, yy, zz, 0.012, 0.008, tint, false);
          row(xx, yy + 0.033, zz, 0.006, 0.011, tint);
        }
      }
    }
    g.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    g.setAttribute('tint', new T.Float32BufferAttribute(colors, 3));
    g.setIndex(idx);
    return g;
  }
  const shapes = [tuft(0), tuft(1), tuft(2), tuft(3)];
  function plant(x, z, h, kind) {
    if (Math.abs(x) < 19 && z > 26.5 && z < 51) return;
    const g = meadow(x, z);
    const density = 0.56 + 0.22 * Math.sin(1.4 * x + z * 0.83) + 0.21 * Math.cos(x * 0.85 - z * 1.7);
    if (g < 0.035 || Math.sqrt(g) * density < rand() * 0.54) return;
    const key = Math.floor(x / 11) + ',' + Math.floor(z / 10) + ',' + kind;
    if (!patches.has(key)) patches.set(key, { kind, roots: [], styles: [] });
    const patch = patches.get(key);
    const clump = 0.45 + 0.67 * density + 0.166 * Math.sin(x * 3.5 - z * 2.4);
    h *= clump;
    patch.roots.push(x, ground(x, z) - 0.023, z, h * (0.68 + rand() * 0.56) * (0.184 + g * 0.816));
    patch.styles.push(rand() * 2 * PI, density * 0.37 + rand() * 0.63);
  }
  for (let i = 0; i < 9700; i++) {
    const z = 10 + rand() * 16,
      x = track(z) + (rand() - 0.5) * 13;
    const oat = rand() < 0.024;
    const windward = Math.max(0, Math.min(1, (x + 1) / 3));
    const h = (oat ? 0.69 : 0.633) * (1 - 0.29 * windward);
    plant(x, z, h, oat ? 1 : 0);
  }
  for (let i = 0; i < 39; i++) {
    const z = 10 + rand() * 15,
      x = track(z) + (rand() < 0.5 ? -1 : 1) * (1.32 + rand() * 2.35);
    for (let j = 0; j < 5; j++) plant(x + (rand() - 0.5) * 0.31, z + rand() * 0.29, 0.408, 2);
  }
  for (let i = 0; i < 12800; i++) {
    const x = rand() * 158 - 67;
    if (Math.abs(x) < 5.5) continue;
    plant(x, shore(x) + 7 + rand() * 22, 0.67, rand() < 0.035 ? 1 : 3);
  }
  // A few mature seed heads catch the last light on the windward lip.
  for (let i = 0; i < 90; i++) {
    const x = -3.95 + rand() * 1.63;
    const z = 14.37 + rand() * 1.82;
    plant(x, z, 1.01 + rand() * 0.31, i % 4 === 0 ? 1 : 0);
  }
  // A second line of tawny plumes bends over the track at the crest.
  const plumes = randomStream(118);
  for (let j = 0; j < 78; j++) {
    const x = j < 33 ? -2.94 + 1.05 * plumes() : 1.71 + 2.03 * plumes();
    plant(x, 12.62 + plumes() * 4.87, 0.48 + 0.32 * plumes(), 1);
  }
  // Fine grass catches light through the open lower branches.
  for (const [cx, cz] of [
    [16.5, 14.3],
    [17.9, 23],
    [-14.9, 16.3],
    [-18, 24.3],
  ]) {
    for (let i = 0; i < 465; i++) {
      const a = 2.4 * i,
        r = 4.5 * Math.sqrt(rand());
      plant(cx + Math.sin(a) * r, cz + Math.cos(a) * r, 0.36 + 0.32 * rand(), i % 32 === 0 ? 1 : 0);
    }
  }
  for (const { kind, roots, styles } of patches.values()) {
    const g = shapes[kind].clone();
    g.setAttribute('root', new T.InstancedBufferAttribute(new Float32Array(roots), 4));
    g.setAttribute('variant', new T.InstancedBufferAttribute(new Float32Array(styles), 2));
    g.instanceCount = Math.ceil((roots.length / 4) * (lite && kind !== 2 ? 0.68 : 1));
    g.boundingSphere = new T.Sphere().setFromPoints(
      Array.from({ length: g.instanceCount }, (_, i) => new T.Vector3().fromArray(roots, i * 4))
    );
    g.boundingSphere.radius += 2;
    const tuftMesh = new T.Mesh(g, material);
    tuftMesh.name = ['Marram', 'Oats', 'Thrift', 'Tussocks'][kind];
    if (kind === 0) tuftMesh.layers.enable(3);
    scene.add(tuftMesh);
  }
}
// Model the silhouette as continuous stands on the exported surfaces. The
// distant canopy uses only a skirt and a crown, with separate whorls and a
// leaning, branched trunk on the pines that can be approached on foot.
export function pines(scene, uniforms, solids, capes = []) {
  const rnd = randomStream(441),
    stands = new Map();
  let points, colors;
  function stand(key) {
    if (!stands.has(key)) stands.set(key, { points: [], colors: [] });
    ({ points, colors } = stands.get(key));
  }
  function triangle(a, b, c, tint) {
    for (const p of [a, b, c]) {
      points.push(p[0], p[1], p[2]);
      colors.push(tint[0] * p[3], tint[1] * p[3], tint[2] * p[3]);
    }
  }
  const leafRand = randomStream(3211);
  // Small outer shoots break up the skyline of the lower bank. The coarse
  // inner canopy remains visible between them as the shaded understorey.
  function outerLeaves(x, y, z, w, h) {
    const size = Math.min(1, w);
    const count = Math.ceil(42 * size);
    for (let l = 0; l < count; l++) {
      const a = l * 2.399;
      const r = Math.sqrt((l + 0.5) / count);
      const px = x + Math.cos(a) * r * w,
        pz = z + Math.sin(a) * r * w;
      const py = y + h * (0.86 * Math.sqrt(1 - r * r) + 0.21 * leafRand() - 0.12);
      const shade = 0.47 + 0.27 * leafRand() + 0.4 * (1 - r) - 0.26 * Math.sin(a);
      const pigment = [0.248 * shade, 0.312 * shade, 0.177 * shade];
      const origin = [px, py - 0.12, pz, 0.49];
      for (let k = 0; k < 7; k++) {
        const b = k * 2.4 + a;
        const u = Math.cos(b),
          v = Math.sin(b);
        const run = (0.085 + 0.231 * leafRand()) * size;
        const height = (0.13 + leafRand() * 0.25) * size;
        const mid = [px + 0.54 * run * u, py + 0.49 * height, pz + 0.54 * run * v];
        const tip = [px + run * u, py + height, pz + run * v, 1 + 0.61 * leafRand()];
        for (const side of [-0.043, 0.043])
          triangle(origin, [mid[0] - side * v, mid[1], mid[2] + side * u, 0.85], tip, pigment);
      }
    }
  }
  function crown(x, y, z, r, h, depth, detail = 5, bright = 1) {
    const green = 0.17 + 0.061 * rnd(),
      tint = [green * 0.84 * bright, green * 1.19 * bright, green * 0.779 * bright];
    const ring = [],
      rot = rnd() * 2 * PI;
    const tip = [x + r * (rnd() - 0.31) * 0.55, y + h * 0.91, z, 0.96 + 0.39 * rnd()];
    const base = [x, y - 0.95 * h, z, 0.28];
    for (let j = 0; j < detail; j++) {
      const a = rot + (j * PI * 2) / detail;
      const width = 0.63 + 0.54 * rnd();
      ring.push([
        x + Math.cos(a) * r * width,
        y + (rnd() - 0.53) * h,
        z + Math.sin(a) * depth * width,
        0.55 + 0.37 * rnd() - 0.19 * Math.cos(a),
      ]);
    }
    for (let j = 0; j < detail; j++) {
      const a = ring[j],
        b = ring[(j + 1) % detail];
      // Round out the crown on the visible slopes, and recess the gaps
      // between lobes. Silhouettes stay stable when the camera turns.
      if (detail > 5 || (y > 7 && Math.abs(z) < 148 && h > 0.47)) {
        const knot = (p, i) => {
          const f = 0.48 + 0.23 * Math.sin(i * 8.92 + x * 3.46 + z);
          return [
            p[0] * f + tip[0] * (1 - f),
            y + h * (0.55 + 0.28 * Math.cos(x + z * 2.41 + i * 2.3)),
            p[2] * f + tip[2] * (1 - f),
            0.67 + p[3] * 0.39,
          ];
        };
        const u = knot(a, j),
          v = knot(b, (j + 1) % detail);
        triangle(a, u, b, tint);
        triangle(u, v, b, tint);
        triangle(u, tip, v, tint);
      } else triangle(a, tip, b, tint);
      triangle(a, b, base, tint);
    }
  }
  function branch(a, b, r, taper = 0.66) {
    const dir = new T.Vector3().subVectors(b, a).normalize();
    const right = new T.Vector3().crossVectors(dir, new T.Vector3(0, 0, 1)).normalize();
    const up = new T.Vector3().crossVectors(dir, right);
    function edge(c, rad, i) {
      const angle = (i * PI) / 3;
      const v = c
        .clone()
        .addScaledVector(right, rad * Math.cos(angle))
        .addScaledVector(up, rad * Math.sin(angle));
      return [v.x, v.y, v.z, 0.53 + 0.32 * Math.sin(angle - 0.82)];
    }
    const bark = [0.348, 0.237, 0.159];
    for (let j = 0; j < 6; j++) {
      const p = edge(a, r, j),
        q = edge(a, r, j + 1),
        s = edge(b, r * taper, j),
        t = edge(b, r * taper, j + 1);
      triangle(p, q, s, bark);
      triangle(q, t, s, bark);
    }
  }
  function pine(x, z, h, lean) {
    const y = ground(x, z) - 0.2;
    solids.push({ x, z, r: 0.39 });
    let p = new T.Vector3(x, y, z);
    const phase = rnd() * 6.28;
    for (let segment = 1; segment <= 7; segment++) {
      const f = segment / 7;
      const q = new T.Vector3(
        x + h * (lean * f + 0.027 * Math.sin(segment * 1.96)),
        y + h * f,
        z + h * 0.04 * Math.sin(segment * 1.45)
      );
      branch(p, q, h * 0.027 * (1.15 - f), 0.8);
      p = q;
      if (segment < 3) continue;
      for (let j = 0; j < 3; j++) {
        const a = phase + segment * 2.36 + j * 2.094;
        const spread = h * (0.35 - 0.21 * f) * (0.54 + rnd());
        const elbow = q
          .clone()
          .add(new T.Vector3(0.48 * spread * Math.cos(a), h * 0.048, 0.48 * spread * Math.sin(a)));
        const end = q
          .clone()
          .add(new T.Vector3(spread * Math.cos(a) + h * 0.05, h * (0.074 + 0.037 * rnd()), spread * Math.sin(a)));
        branch(q, elbow, h * 0.013 * (1.4 - f));
        branch(elbow, end, h * 0.007 * (1.4 - f), 0.19);
        for (let l = 0; l < 12; l++) {
          const b = l * 2.399,
            w = h * (0.043 + 0.06 * rnd());
          const dist = h * 0.158 * Math.sqrt(l / 12);
          const cx = end.x + dist * Math.cos(b),
            cy = end.y + h * (0.071 * rnd() - (0.055 * l) / 12),
            cz = end.z + dist * 0.79 * Math.sin(b);
          crown(cx, cy, cz, w, w * 0.57, w * 0.81, 7, 0.86 + f * 0.36);
        }
      }
    }
  }
  // Tapered lateral shoots on leaning trunks. The two faces of each
  // branch have different silhouettes when viewed from the beach and hill.
  const groveRand = randomStream(79238);
  const twigRand = randomStream(28894);
  function skylinePine(x, y, z, height) {
    const near = Math.abs(x) < 42 && z > 2 && z < 46;
    const angle = groveRand() * 6.28;
    const lean = 0.06 + groveRand() * 0.19;
    const r = 0.015 * height;
    const b = [x - r, y - 0.43, z, 0.64];
    const tip = [x + lean * height, y + height, z + height * 0.05, 0.94];
    triangle(b, [x + r, y - 0.43, z, 0.42], tip, [0.18, 0.124, 0.086]);
    triangle([x, y - 0.43, z - r, 0.63], [x, y - 0.43, z + r, 0.5], tip, [0.134, 0.09, 0.071]);
    const tint = [0.093 + 0.039 * groveRand(), 0.166 + 0.052 * groveRand(), 0.108 + 0.029 * groveRand()];
    const count = near ? 29 : height < 2.7 ? 12 : 21;
    const breadth = 0.19 + groveRand() * 0.14;
    for (let i = 0; i < count; i++) {
      const f = 0.23 + (0.75 * (i + 0.6 * groveRand())) / count;
      const a = angle + i * 2.399 + 0.53 * groveRand(),
        dx = Math.cos(a),
        dz = Math.sin(a);
      const width = height * breadth * (0.91 + 0.34 * groveRand()) * Math.pow(1.06 - f, 0.55);
      const u = x + lean * height * f,
        v = z + height * 0.05 * f,
        h = y + height * f;
      const ex = u + width * (dx + 0.21),
        ez = v + width * dz;
      const shade = 0.48 + 0.36 * f + 0.49 * groveRand() - 0.33 * dz;
      const start = [u, h - height * 0.055, v, 0.39];
      const high = [
        u + width * dx * 0.37,
        h + height * (0.028 + 0.037 * groveRand()),
        v + width * dz * 0.37,
        shade * 1.23,
      ];
      const edge = [ex, h + height * (groveRand() * 0.084 - 0.035), ez, shade];
      triangle(start, high, edge, tint);
      for (const sign of [-1, 1]) {
        const flank = [
          u + (dx * 0.55 + sign * dz * 0.43) * width,
          h - height * 0.049,
          v + (dz * 0.55 - sign * dx * 0.43) * width,
          shade * 0.65,
        ];
        triangle(high, edge, flank, tint);
        triangle(high, flank, start, tint);
        if (!near) continue;
        // Individual tips extend beyond the silhouette of the supporting bough.
        for (let j = 0; j < 6; j++) {
          const along = twigRand(),
            scale = width * (0.067 + 0.23 * twigRand()),
            drift = twigRand() - 0.46;
          const q = flank.map((c, k) => c + (edge[k] - c) * along);
          const top = [
            q[0] + (dx * 0.62 + sign * dz) * scale,
            q[1] + scale * (0.64 + drift),
            q[2] + (dz * 0.62 - sign * dx) * scale,
            shade * 1.32,
          ];
          triangle(q, top, [high[0], high[1], high[2], shade * 0.92], tint);
          triangle(
            q,
            top,
            [q[0] + 0.45 * dx * scale, q[1] + scale * (0.41 + drift), q[2] + 0.45 * dz * scale, shade],
            tint
          );
        }
      }
    }
  }
  // Keep distant stands independent of changes to the foreground pines.
  // Group trees by elevation and drainage instead of scattering an even
  // green layer over exposed cliffs. Sink lower lobes into the bank.
  for (let i = 0; i < 4230; i++) {
    const x = rnd() * 178 - 80,
      z = shore(x) + 17 + rnd() * 39;
    if (Math.abs(x) < 19.5 || z > 61) continue;
    const y = ground(x, z);
    const grove =
      0.54 * Math.sin(0.43 * x + 0.18 * z) + 0.31 * Math.cos(0.53 * z - 0.23 * x) + 0.21 * Math.sin(x + z);
    if (y < 3.8 || grove + 0.12 * y < 0.57 + rnd() * 0.36) continue;
    stand(Math.floor(x / 18) + ',' + Math.floor(z / 18));
    if (i % 26 === 0 && y < 10 && z < 43) {
      pine(x, z, 2.31 + rnd() * 2.6, 0.064 + rnd() * 0.16);
      continue;
    }
    if (y > 5.6 && groveRand() < 0.17 + 0.085 * grove) skylinePine(x, y, z, 1.33 + 2.18 * groveRand());
    const r = (0.69 + 0.89 * rnd()) * (0.86 + grove * 0.24);
    for (let j = 0; j < 4; j++) {
      const u = x + (rnd() - 0.5) * r * 1.44,
        v = z + (rnd() - 0.5) * r * 1.36;
      const w = r * (0.46 + rnd() * 0.44);
      const y0 = ground(u, v) + w * 0.21,
        h = w * (0.53 + 0.43 * rnd());
      if (Math.abs(u) < 35 && v < 33) {
        outerLeaves(u, y0, v, w, h);
        crown(u, y0, v, w * 0.84, h * 0.77, 0.79 * w, 6, 0.73 + grove * 0.16);
      } else crown(u, y0, v, w, h, 0.94 * w, 6, 0.94 + grove * 0.16);
    }
  }
  for (const { xyz, cols, rows, level } of capes) {
    stand(stands.size);
    for (let i = 0; i < 2070; i++) {
      const row = Math.floor(rnd() * (rows - 1)),
        col = Math.floor(4 + rnd() * (cols - 7));
      const k = (row * cols + col) * 3;
      const x = xyz[k] / 64,
        y = xyz[k + 1] / 64,
        z = xyz[k + 2] / 64;
      if (
        y < 6.8 ||
        0.43 * Math.sin(x * 0.35 - z * 0.28) + 0.43 * Math.sin(x * 0.17 + z * 0.15) + 0.24 * rnd() < -0.23
      )
        continue;
      const w = 0.44 + 0.76 * rnd() + level * 0.18;
      if (groveRand() < 0.16 / (1 + level * 0.95)) skylinePine(x, y, z, 1.29 + groveRand() * 2.27);
      crown(x, y, z, w * 0.87, w * (0.32 + rnd() * 0.48), w * 0.84, 5);
    }
  }
  const material = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader: `attribute vec3 tint;varying vec3 pos,color;
      void main(){pos=position;color=tint;gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);}`,
    fragmentShader:
      common +
      `varying vec3 pos,color;
      void main(){
        float d=length(cameraPosition-pos);
        vec3 p=pos*vec3(2.8,4.1,2.8);
        float leaf=fb(p.xz+p.y*vec2(.43,.86));
        leaf+=.154*(n(p.xz*7.1+p.y*4.6)-.55)*(1.-smoothstep(11.,41.,d));
        float needles=mix(n(4.5*p.xz+p.y*.83),.51,smoothstep(35.,129.,d));
        leaf=mix(leaf,.51,.51*smoothstep(36.,171.,d));
        // Break the outline with small gaps between the whorls.
        if(leaf+.25*needles<.538+.021*(1.-smoothstep(18.,42.,d)) && color.g>color.r)discard;
        vec3 c=color*(.29+.91*leaf+.4*needles);
        float drift=fb(pos.xz*.251+pos.y*.081);
        c+=vec3(.212,.128,.039)*smoothstep(.51,.82,drift+.23*(leaf-.5))*smoothstep(.05,.24,color.g);
        c+=vec3(.308,.177,.068)*smoothstep(.6,.85,.68*leaf+.32*needles)*smoothstep(.08,.38,color.g);
        float fog=1.-exp(-.0056*max(d-9.,0.));
        vec3 air=mix(vec3(.394,.464,.546),vec3(.633,.577,.601),smoothstep(122.,397.,d));
        // Clumps along a sunlit ridge share one band of light, broken up
        // by the smaller tips instead of giving every tree the same colour.
        float ledge=fb(pos.xz*vec2(.106,.082)+pos.y*vec2(-.13,.028));
        float cover=smoothstep(.17,.69,ledge+.23*drift);
        float highlights=smoothstep(.037,.191,color.g)*smoothstep(.45,.82,leaf+.19*needles);
        c*=.79+.31*cover;
        c+=vec3(.175,.129,.05)*cover*highlights;
        vec3 crown=mix(c,air,fog);
        gl_FragColor=vec4(mix(crown,marineAir(pos,d,c*.87+vec3(.047,.059,.064)),smoothstep(24.,67.,d)),1.);
      }`,
  });
  // Leave offscreen slopes out of the forward pass.
  for (const { points, colors } of stands.values()) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    g.setAttribute('tint', new T.Float32BufferAttribute(colors, 3));
    const forest = new T.Mesh(g, material);
    forest.layers.enable(1);
    forest.name = 'Coastal canopy';
    scene.add(forest);
  }
  shorePines(scene, uniforms, solids);
}
