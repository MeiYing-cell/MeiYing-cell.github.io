import * as T from './vendor/three.module.min.js';
import {
  shore,
  ground,
  pool,
  slab,
  slabRadius,
  poolRadius,
  lagoon,
  lagoonRadius,
  meadow,
  beachRoute,
  smooth,
  randomStream,
  PI,
} from './land.js';
import { reefInstances } from './reefs.js';
import { common, landVertex, landFragment, seaVertex, seaFragment } from './light.js';

function surface(nx, nz, point, attribute, size) {
  // Allocate each grid once, using its final GPU types. Building the
  // beach and ocean as growing JS number arrays also held full-size
  // copies of both index buffers during the initial upload.
  const g = new T.BufferGeometry();
  const count = (nx + 1) * (nz + 1);
  const positions = new Float32Array(count * 3),
    values = new Float32Array(count * size);
  const Index = count > 65535 ? Uint32Array : Uint16Array;
  const tri = new Index(nx * nz * 6);
  let k = 0,
    o = 0;
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++, k++) {
      const row = point(i, j);
      positions[k * 3] = row[0];
      positions[k * 3 + 1] = row[1];
      positions[k * 3 + 2] = row[2];
      for (let channel = 0; channel < size; channel++) values[k * size + channel] = row[channel + 3];
      if (i && j) {
        tri[o++] = k - nx - 2;
        tri[o++] = k - 1;
        tri[o++] = k - nx - 1;
        tri[o++] = k - 1;
        tri[o++] = k;
        tri[o++] = k - nx - 1;
      }
    }
  }
  g.setAttribute('position', new T.BufferAttribute(positions, 3));
  g.setAttribute(attribute, new T.BufferAttribute(values, size));
  g.setIndex(new T.BufferAttribute(tri, 1));
  if (attribute !== 'depth') g.computeVertexNormals();
  return g;
}

export function makeBay(scene, uniforms, grid, lite = false) {
  const { across, inland, heights } = grid;
  const land = surface(
    across.length - 1,
    inland.length - 1,
    (i, j) => {
      const x = across[i],
        d = inland[j],
        z = shore(x) + d;
      return [
        x,
        0.001 * heights[j * across.length + i],
        z,
        d,
        meadow(x, z, d),
        1 - smooth(0.68, 1.26, slabRadius(x, z)),
      ];
    },
    'coast',
    3
  );
  const beach = new T.Mesh(
    land,
    new T.ShaderMaterial({ uniforms, vertexShader: landVertex, fragmentShader: landFragment })
  );
  beach.layers.enable(1);
  scene.add(beach);
  function water(g, tide) {
    const material = new T.ShaderMaterial({
      uniforms: { ...uniforms, tide: { value: tide } },
      side: T.DoubleSide,
      transparent: tide,
      depthWrite: !tide,
      extensions: { derivatives: true },
      vertexShader: seaVertex,
      fragmentShader: seaFragment,
    });
    const mesh = new T.Mesh(g, material);
    if (tide) mesh.renderOrder = 3;
    scene.add(mesh);
  }
  const rows = 338;
  const span = lite ? 220 : 358;
  const sea = surface(
    span * 2,
    rows,
    (i, j) => {
      const u = (i - span) / span,
        k = rows - j;
      const x = u * 69 + 49 * u ** 3 + 1100 * u ** 21;
      const depth = k * 0.112 + 0.00355 * Math.max(0, k - 151) ** 2 + 0.00018 * Math.max(0, k - 290) ** 4 - 2;
      return [x, 0, shore(Math.min(180, Math.max(-180, x))) - depth, depth];
    },
    'depth',
    1
  );
  sea.userData.grid = [span * 2 + 1, rows + 1];
  water(sea, false);
  const random = randomStream(3882);
  const spray = new T.BufferGeometry();
  const seeds = [],
    points = [];
  for (let i = 0; i < (lite ? 14200 : 32600); i++) {
    const x = i < (lite ? 7600 : 14500) ? random() * 45 - 14 : random() * 148 - 57;
    points.push(x, random() * 0.047, shore(x));
    seeds.push(random(), random(), random());
  }
  spray.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  spray.setAttribute('seed', new T.Float32BufferAttribute(seeds, 3));
  scene.add(
    new T.Points(
      spray,
      new T.ShaderMaterial({
        uniforms,
        defines: { SPRAY: 1 },
        vertexShader: seaVertex,
        fragmentShader: `varying float strength;
    void main(){
      float drop=1.-smoothstep(.08,.51,length(gl_PointCoord-.5));
      gl_FragColor=vec4(1.,.91,.76,drop*strength*.71);
    }`,
        transparent: true,
        depthWrite: false,
      })
    )
  );
  const puddle = surface(
    84,
    8,
    (i, j) => [
      pool[0] + ((3.99 * j) / 8) * Math.cos((i * PI) / 42),
      0.132,
      pool[1] + ((2.57 * j) / 8) * Math.sin((i * PI) / 42),
      0,
    ],
    'depth',
    1
  );
  water(puddle, true);
  const shallows = surface(
    112,
    10,
    (i, j) => {
      const a = (i * PI) / 56;
      const z = ((3.13 * j) / 10) * Math.sin(a);
      return [lagoon[0] + ((4.35 * j) / 10) * Math.cos(a) - 0.095 * z, 0.361, lagoon[1] + z, 0];
    },
    'depth',
    1
  );
  water(shallows, true);
  ridges(scene, uniforms, grid.capes);
}

// Progressive headlands. Each promontory starts behind the next one.
// Horizontal run, cliff height and haze vary independently between layers.
function ridges(scene, uniforms, capes) {
  const material = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader: landVertex,
    fragmentShader:
      common +
      `
    uniform sampler2D rockMap,scrubMap;
    varying vec3 pos,norm,info;
    void main(){
      float d=length(cameraPosition-pos);
      vec3 nor=normalize(norm)*info.y;
      vec2 p=pos.xz+pos.y*vec2(.28,-.51);
      float band=fb(p*.054+vec2(11.,5.));
      vec3 cliff=texture2D(rockMap,(pos.zy+pos.x*vec2(.39,.08))*.039).rgb;
      vec3 scrub=texture2D(scrubMap,p*.068).rgb;
      float cliffMask=1.-smoothstep(.37,.82,nor.y+(band-.46)*.76);
      float side=dot(nor,normalize(vec3(-.9,.25,-.35)));
      float sunlit=smoothstep(.08,.87,side+band*.62-.33);
      vec3 base=mix(scrub*vec3(.41,.526,.571),cliff*vec3(.443,.422,.464),cliffMask);
      vec3 face=base+cliff*sunlit*vec3(.45,.224,.078)*(.39+.61*cliffMask);
      float woods=smoothstep(3.8,12.,pos.y+band*4.)*(1.-.62*cliffMask);
      face=mix(face,vec3(.153,.207,.198)*(.59+.52*band+.32*fb(pos.xz*.42+pos.y)),woods);
      // Broken sun on spurs and a long shadow down the back of each fold.
      float spur=fb(vec2(.086*pos.x+.134*pos.z-.11*pos.y,.046*pos.y+.64*band));
      float shale=fb(p*.32+2.*band);
      float fold=smoothstep(.39,.76,spur+.19*(shale-.47)+.25*side);
      face*=.68+.58*fold+.45*(shale-.48);
      float forest=smoothstep(4.,15.,pos.y+shale*3.);
      face*=1.-.284*forest;
      face+=vec3(.272,.171,.068)*fold*(.34+.66*cliffMask)*(.28+.8*band)*(1.-.53*forest);
      gl_FragColor=vec4(marineAir(pos,d,face),1.);
    }`,
  });
  for (const { cols, rows, level, side, xyz } of capes) {
    const g = surface(
      cols - 1,
      rows - 1,
      (i, j) => {
        const k = 3 * (j * cols + i);
        return [xyz[k] / 64, xyz[k + 1] / 64, xyz[k + 2] / 64, level, side, 0];
      },
      'coast',
      3
    );
    const mesh = new T.Mesh(g, material);
    mesh.layers.enable(2);
    scene.add(mesh);
  }
}

const stoneFragment =
  common +
  `
uniform sampler2D rockMap,rockBump,scrubMap;
varying vec3 pos,norm,info;
void main(){
  float d=length(pos-cameraPosition);
  if(cameraPosition.y<.12 && pos.y<mirrorHeight)discard;
  vec3 v=normalize(pos-cameraPosition), axis=normalize(norm);
  vec3 w=pow(abs(axis),vec3(4.));w/=dot(w,vec3(1.));
  vec3 p=pos*.43;
  vec3 pat=texture2D(rockMap,p.zy).rgb*w.x+texture2D(rockMap,p.xz).rgb*w.y+texture2D(rockMap,p.xy).rgb*w.z;
  vec3 nX=texture2D(rockBump,p.zy).rgb*2.-1.;
  vec3 nY=texture2D(rockBump,p.xz).rgb*2.-1.;
  vec3 nZ=texture2D(rockBump,p.xy).rgb*2.-1.;
  vec3 detail=vec3(0.,nX.y,nX.x)*w.x+vec3(nY.x,0.,nY.y)*w.y+vec3(nZ.x,nZ.y,0.)*w.z;
  vec3 nor=normalize(axis+detail*.88);
  float m=fb(p.xz*2.7+p.y);
  float shade=visibility(pos,axis);
  float key=max(0.,dot(nor,normalize(sun+vec3(-.18,.16,0.))))*shade;
  float ao=.54+.46*smoothstep(-.31,.53,info.x);
  vec3 stone=pat*vec3(.472,.458,.477)*info.y*ao;
  stone*=.7+.5*m;
  float salt=smoothstep(.1,.73,pos.y);
  vec3 moss=texture2D(scrubMap,p.xz+p.y).rgb;
  float kelp=smoothstep(.6,.92,axis.y*.28+.54*m+.26*info.z+.19*(1.-salt)+.27*(pat.g-.58));
  vec3 c=mix(stone,moss*vec3(.45,.46,.203)*ao,kelp);
  c*=.67+.33*salt;
  c+=pat*vec3(.71,.392,.153)*key;
  c+=vec3(.59,.337,.17)*pow(max(dot(reflect(v,nor),sun),0.),16.)*(1.14-.7*salt)*shade;
  if(pos.y<.15){
    float caustic=poolLight(pos.xz+nor.xz*.008);
    vec3 quartz=mix(vec3(.175,.244,.196),vec3(.576,.391,.213),info.z);
    float gleam=.19+.9*caustic;
    quartz=mix(quartz,vec3(.119,.196,.092),smoothstep(.43,.64,m+.21*(pat.r-.5)));
    c=c*vec3(.59,.65,.49)+quartz*(.24+.59*info.z)*ao*max(0.,nor.y+.13)*(.53+.58*gleam);
    c+=vec3(.36,.276,.11)*caustic*(.32+.68*ao)*smoothstep(-.19,.53,nor.y);
  }
  gl_FragColor=vec4(haze(c,d),1.);
}`;
export function outcrops(scene, uniforms, solids, library) {
  const reefs = reefInstances(scene, uniforms, library);
  const rnd = randomStream(1269),
    vertices = [],
    data = [],
    indices = [];
  const templates = [0, 1].map((level) => new T.IcosahedronGeometry(1, level).attributes.position);
  const shadows = [];
  function rock(x, z, r, h, options = {}) {
    const {
      block = true,
      sea = false,
      base = sea ? -0.21 : ground(x, z) - h * 0.14,
      stretch = 0.72 + rnd() * 0.4,
    } = options;
    if (block && !sea && x > 0 && x < 65 && h > 0.37) {
      // Leave a shoulder around the curve, measured in the plane, not along Z.
      for (let dx = -r * 1.2 - 1; dx <= r * 1.2 + 1; dx += 0.23) {
        if (Math.hypot(dx, z - beachRoute(x + dx)) < r * Math.max(1, stretch) + 1.07) return;
      }
    }
    const seed = rnd() * 20,
      shade = 0.76 + rnd() * 0.5,
      moss = sea ? 0.12 : rnd();
    if (!sea && r > 0.18) shadows.push([x, z, r * 1.64, stretch]);
    if (block && !sea && h > 0.39) solids.push({ x, z, r: r * Math.max(1, stretch) + 0.12 });
    if (r > 0.26) {
      reefs.rock(x, z, r, h, base, stretch, sea);
      return;
    }
    const shape = templates[r < 0.067 ? 0 : 1];
    // Weld duplicate icosahedron corners for natural normals.
    const index = new Map();
    for (let i = 0; i < shape.count; i++) {
      const a = shape.getX(i),
        b = shape.getY(i),
        c = shape.getZ(i);
      const key = Math.round(a * 100) * 1e6 + Math.round(b * 100) * 1e3 + Math.round(c * 100);
      if (!index.has(key)) {
        const irregular =
          1 +
          0.152 * Math.sin(5 * a + seed) * Math.sin(b * 4 + 3 * c) +
          0.11 * Math.sin(6 * c + 2 * b - seed) +
          0.046 * Math.cos(8 * a - 7 * c + 4 * b + seed) * Math.sin(9 * b + seed);
        const px = x + r * (a * irregular + b * 0.17),
          py = base + h * (b * irregular + 0.09 * a),
          pz = z + c * irregular * r * stretch;
        index.set(key, vertices.length / 3);
        vertices.push(px, py, pz);
        data.push(b, shade, moss);
      }
      indices.push(index.get(key));
    }
  }
  for (const [x, z, r, h, count] of [
    [-44, -13, 4, 4.2, 20],
    [-21, 1, 1.55, 1.05, 12],
    [-16, 11, 2.7, 3.1, 16],
    [19.5, 12.72, 3.46, 3.65, 22],
    [23.7, 14.64, 4.14, 5.23, 25],
    [39, 12.3, 2.15, 2.87, 20],
    [44, 16, 4.94, 7.6, 28],
    [52, 8.25, 2.37, 3.26, 18],
    [68, 2.6, 3.9, 4.6, 21],
    [78, 11, 4.7, 5.3, 20],
  ]) {
    for (let i = 0; i < count; i++) {
      const a = rnd() * 6.28,
        rho = i ? rnd() ** 0.57 * 2.1 : 0,
        f = i ? (0.19 + rnd() * 0.56) * (1.25 - 0.32 * rho) : 1;
      const px = x + r * Math.cos(a) * rho,
        pz = shore(x) + z + r * Math.sin(a) * rho;
      if (lagoonRadius(px, pz) < 1.24 + r * f * 0.263 || poolRadius(px, pz) < 1.19 || slabRadius(px, pz) < 1.1)
        continue;
      const exposed = Math.max(0, pz - shore(px));
      const height = x > 30 ? h * f * (0.25 + 0.75 * smooth(1, 7, exposed)) : h * f;
      rock(px, pz, r * f, height);
    }
  }
  // An offset pair of weathered outcrops frames the pool without closing the trail.
  for (let i = 0; i < 14; i++) {
    const f = i % 2 ? 1 : -1;
    const size = 0.54 + rnd() * 1.43;
    rock(pool[0] + f * (3.88 + rnd() * 1.9), pool[1] - 1.53 + rnd() * 2.74, size, size * (0.84 + rnd() * 0.72));
  }
  for (let i = 0; i < 35; i++) {
    const a = (i * 2 * PI) / 35;
    if (Math.sin(a) > 0.65 || (Math.cos(a) > 0.68 && Math.sin(a) > 0.05)) continue;
    const r = 0.23 + rnd() ** 2 * 0.91;
    rock(pool[0] + Math.cos(a) * 3.63, pool[1] + Math.sin(a) * 2.44, r, r * (0.38 + rnd() * 0.53));
  }
  // Low intertidal shelves and larger bookends, with a clear way in from the trail.
  for (const [dx, dz, r, h] of [
    [-3.43, -0.69, 1.71, 3.22],
    [3.37, -0.42, 1.21, 2.36],
    [-3.18, 1.04, 1.11, 1.55],
    [3.28, 1.28, 0.93, 1.21],
    [-1.92, -1.71, 1.1, 0.44],
    [2.18, -1.75, 0.94, 0.4],
  ]) {
    rock(pool[0] + dx, pool[1] + dz, r, h, { stretch: 0.96 });
  }
  // Staggered shelves frame the view from the inner lip.
  for (const [dx, dz, r, h] of [
    [-2.38, 1.16, 0.92, 0.82],
    [-2.87, -0.62, 1.31, 2.56],
    [-2.36, -1.44, 1.03, 1.47],
    [2.84, 0.58, 1.18, 1.63],
    [3.47, -2.12, 1.74, 2.73],
    [2.39, -1.83, 1.26, 0.64],
    [2.11, 1.02, 0.64, 0.47],
    [1.95, 1.57, 0.44, 0.39],
  ]) {
    rock(pool[0] + dx, pool[1] + dz, r, h, { stretch: 0.83 });
  }
  for (let i = 0; i < 107; i++) {
    const a = rnd() * 2 * PI,
      s = 0.09 + rnd() * 0.2;
    rock(
      pool[0] + Math.cos(a) * (2.89 + rnd() * 0.78),
      pool[1] + Math.sin(a) * (1.82 + rnd() * 0.53),
      s,
      s * (0.46 + rnd() * 0.57),
      { block: false }
    );
  }
  for (let i = 0; i < 1190; i++) {
    const a = rnd() * 2 * PI,
      f = Math.sqrt(rnd()),
      s = (0.014 + 0.118 * rnd() ** 2) * (0.53 + 0.55 * smooth(0.33, 0.79, f));
    const x = pool[0] + Math.cos(a) * 3.13 * f,
      z = pool[1] + Math.sin(a) * 1.92 * f;
    rock(x, z, s, s * (0.41 + 0.31 * rnd()), { block: false, base: ground(x, z) + s * 0.15 });
  }
  for (const [x, z, r] of [
    [-89, -135, 3.17],
    [-1, -137, 3.41],
    [73, -164, 2.1],
    [-62, -36, 3.6],
    [77, -65, 1.6],
  ]) {
    for (let i = 0; i < 12; i++) {
      const s = r * (0.17 + rnd() * 0.88);
      const dx = rnd() - 0.5;
      // Partly submerged ledges step away from a taller central crag.
      rock(
        x + dx * r * 5.4,
        z + (rnd() - 0.5) * r * 2.6,
        s,
        s * (0.36 + rnd() * 0.48) * (1 - 1.53 * Math.abs(dx)),
        { sea: true }
      );
    }
  }
  for (let i = 0; i < 1160; i++) {
    const x = rnd() * 144 - 56,
      z = shore(x) + 2.2 + rnd() * 8.8;
    const s = (0.018 + Math.pow(rnd(), 5) * 0.16) * (0.38 + 0.62 * smooth(5, 18, Math.abs(x)));
    rock(x, z, s, s * (0.31 + rnd() * 0.66), { block: false });
  }
  const gravel = randomStream(178);
  for (let j = 0; j < 56; j++) {
    const alpha = PI * (0.79 + 1.46 * gravel());
    const x = lagoon[0] + (3.52 + gravel() * 0.93) * Math.cos(alpha);
    const z = lagoon[1] + (2.57 + gravel() * 0.66) * Math.sin(alpha);
    const r = 0.09 + gravel() ** 3 * 0.749;
    rock(x, z, r, 0.39 * r, { stretch: 0.77 });
  }
  for (const [x, z, r, h] of [
    [9.91, 2.49, 0.86, 0.31],
    [11.08, -0.83, 1.25, 0.43],
    [13.3, -1.69, 1.49, 0.69],
    [15.89, -0.7, 1.83, 1.27],
    [16.83, 1.19, 1.46, 0.79],
    [16.53, 2.82, 1.33, 0.56],
    [18.4, 3.73, 1.76, 1.31],
  ]) {
    rock(x, z, r, h, { stretch: 0.75 });
  }
  // A low lip of partly submerged rocks splits the reflected sky.
  for (const [dx, dz, r, h] of [
    [-1.16, -1.34, 0.784, 0.372],
    [-1.68, -0.91, 0.436, 0.234],
    [-1.72, 0.064, 0.294, 0.242],
    [-1.94, 0.88, 0.663, 0.412],
    [-1.39, 0.98, 0.348, 0.241],
    [1.669, -0.46, 0.552, 0.358],
    [1.52, -0.98, 0.379, 0.232],
    [1.04, 1.59, 0.498, 0.283],
    [0.72, 1.67, 0.263, 0.212],
    [-0.69, 1.61, 0.371, 0.244],
  ])
    rock(pool[0] + dx, pool[1] + dz, r, h, { base: -0.135, block: false, stretch: 0.78 });
  reefs.build();
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  g.setAttribute('coast', new T.Float32BufferAttribute(data, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  const rocks = new T.Mesh(
    g,
    new T.ShaderMaterial({ uniforms, vertexShader: landVertex, fragmentShader: stoneFragment })
  );
  rocks.layers.enable(1);
  rocks.layers.enable(2);
  scene.add(rocks);
  const contact = surface(
    6,
    shadows.length * 7 - 1,
    (i, j) => {
      const [x, z, r, stretch] = shadows[Math.floor(j / 7)],
        u = (i - 3) / 3,
        w = ((j % 7) - 3) / 3;
      const px = x + u * r,
        pz = z + (w + 0.12) * r * stretch;
      return [px, ground(px, pz) + 0.022, pz, u, w, 0];
    },
    'coast',
    3
  );
  const trim = [];
  for (let i = 0; i < contact.index.count; i += 252) trim.push(...contact.index.array.slice(i, i + 216));
  contact.setIndex(trim);
  scene.add(
    new T.Mesh(
      contact,
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        vertexShader: landVertex,
        fragmentShader: `varying vec3 info; void main(){gl_FragColor=vec4(.08,.038,.068,.64*(1.-smoothstep(.16,1.,length(info.xy))));}`,
      })
    )
  );
}
