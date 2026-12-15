import * as T from './vendor/three.module.min.js';
import { PI, ground, randomStream } from './land.js';
import { common } from './light.js';

const up = new T.Vector3(0, 1, 0);
const dir = (a, r, y) => new T.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);

// Each bud grows three shoots with needles spiralling up the stem. The
// prototype is shared, but roll, length, inclination and pigment vary.
function bud() {
  const random = randomStream(3412);
  const points = [],
    colors = [];
  for (let s = 0; s < 3; s++) {
    const axis = dir(2.38 * s, s === 0 ? 0.115 : s === 1 ? 0.56 : 1.03, 1).normalize();
    const side = new T.Vector3().crossVectors(up, axis).normalize();
    const rise = side.clone().cross(axis);
    const h = s === 0 ? 0.189 : s === 1 ? 0.15 : 0.092;
    for (let j = 0; j < 76; j++) {
      const f = (j + 0.53) / 76;
      const t = 2.4 * j + s + 0.92 * random();
      const p = axis.clone().multiplyScalar(h * f);
      const radial = side.clone().multiplyScalar(Math.cos(t)).addScaledVector(rise, Math.sin(t));
      const len = (0.063 + 0.095 * random()) * (1 - 0.237 * f);
      const tangent = axis
        .clone()
        .cross(radial)
        .multiplyScalar(0.0017 + 0.0039 * random());
      const tip = p
        .clone()
        .addScaledVector(radial, len * (1.06 - 0.51 * f))
        .addScaledVector(axis, len * (0.41 + 0.59 * f));
      tip.y += 0.033 * random() - 0.029 * (1 - f);
      tip.addScaledVector(side, 0.021 * Math.sin(t * 3 + f));
      points.push(...p.clone().sub(tangent).toArray(), ...p.add(tangent).toArray(), ...tip.toArray());
      const shade = 0.53 + 0.31 * random() + 0.29 * f,
        straw = random() < 0.075;
      const pigment = straw ? [0.41, 0.294, 0.132] : [0.232, 0.311, 0.15];
      for (const k of [0.38, 0.38, 1.38 + random() * 0.62]) colors.push(...pigment.map((v) => v * shade * k));
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  g.setAttribute('tint', new T.Float32BufferAttribute(colors, 3));
  return g;
}

const motion = `
uniform float time;
vec3 breeze(vec3 p, float flex){
  float gust=sin(p.z*.43+p.x*.84-time*1.55)+.42*sin(p.x*1.4+p.z*.74-time*2.31);
  return p+flex*vec3(.017*gust,.005*sin(3.1*p.x+time*2.),.006*gust);
}`;

export function shorePines(scene, uniforms, solids) {
  const prototype = bud();
  const bark = new T.ShaderMaterial({
    uniforms,
    vertexShader:
      motion +
      `
      attribute vec3 tint;
      attribute float flex;
      varying vec3 col, pos, nor;
      varying vec2 grainUV;
      void main(){
        grainUV=uv;
        pos=breeze(position,flex);nor=normal;col=tint;
        gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
      }`,
    fragmentShader:
      common +
      `
      varying vec3 col, pos, nor;
      varying vec2 grainUV;
      void main(){
        vec2 p=grainUV*vec2(31.,8.);
        float ridges=fb(p+fb(p*.33)*2.);
        float fissure=smoothstep(.056,.19,abs(.54-ridges));
        float scale=fb(vec2(3.2,1.87)*p+.82*ridges);
        float plates=.41+.47*fissure+.34*scale+.145*grain(p*4.);
        float crack=smoothstep(.36,.56,scale)*smoothstep(.25,.47,ridges);
        plates*=.82+.21*crack;
        vec3 normal=normalize(nor);
        float sunward=max(0.,dot(normal,sun));
        vec3 c=col*plates*(.44+.26*normal.y+vec3(1.35,.84,.48)*sunward);
        vec3 moss=vec3(.23,.246,.154)*(.26+.7*scale+.42*sunward);
        c=mix(c,moss,.71*smoothstep(.53,.75,ridges+.197*normal.y+.31*(scale-.51)));
        c+=vec3(.117,.059,.017)*smoothstep(.5,.71,ridges)*sunward;
        gl_FragColor=vec4(haze(c,length(cameraPosition-pos)),1.);
      }`,
  });
  const needles = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader:
      motion +
      `
      attribute vec3 tint;
      uniform vec3 sun;
      varying vec3 col;
      void main(){
        vec3 origin=instanceMatrix[3].xyz;
        vec3 p=breeze((instanceMatrix*vec4(position,1.)).xyz,1.+position.y*2.);
        vec3 v=normalize(p-cameraPosition);
        float roll=sin(origin.x*3.4+origin.z*1.74+origin.y*2.89);
        float transmit=pow(max(0.,dot(v,sun)),4.);
        float young=smoothstep(.06,.27,position.y);
        float warm=smoothstep(.23,.87,instanceColor.g+.22*roll-.46);
        col=tint*instanceColor*(.748+.14*roll);
        col+=vec3(.266,.154,.036)*young*(.18+warm+.85*transmit);
        col+=vec3(.62,.371,.103)*max(0.,tint.g-.268)*(.58+warm+transmit);
        col+=vec3(.039,.04,.034)*(.73+.24*roll);
        col=mix(col,vec3(.52,.492,.528),1.-exp(-.006*max(length(cameraPosition-p)-7.,0.)));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `varying vec3 col;void main(){gl_FragColor=vec4(col,1.);}`,
  });
  function tree(x, z, h, lean, seed) {
    const rnd = randomStream(seed);
    const points = [],
      normals = [],
      colors = [],
      uv = [],
      flex = [],
      indices = [],
      shoots = [];
    const base = new T.Vector3(x, ground(x, z) - 0.185, z);
    solids.push({ x, z, r: 0.39 });
    // Parallel transport of the cross-section keeps the outer bark joined
    // through every bend. Radius noise persists along each lengthwise ridge.
    function limb(path, radii, n, stiffness = 0) {
      let tangent = new T.Vector3(0, 0, 1);
      const start = points.length / 3;
      const phase = rnd() * 6.28;
      let length = 0;
      for (let i = 0; i < path.length; i++) {
        if (i) length += path[i].distanceTo(path[i - 1]);
        const axis = path[Math.min(i + 1, path.length - 1)]
          .clone()
          .sub(path[Math.max(0, i - 1)])
          .normalize();
        const across = axis.clone().cross(tangent).normalize();
        tangent = across.clone().cross(axis);
        for (let k = 0; k <= n; k++) {
          const a = (2 * PI * k) / n;
          const nor = tangent.clone().multiplyScalar(Math.cos(a)).addScaledVector(across, Math.sin(a));
          const r = radii[i] * (1 + 0.089 * Math.cos(5 * a + phase) + 0.061 * Math.sin(9 * a + phase + i * 0.49));
          points.push(...path[i].clone().addScaledVector(nor, r).toArray());
          normals.push(...nor.toArray());
          uv.push((k / n) * radii[0] * 4, length);
          colors.push(0.363, 0.246, 0.167);
          flex.push((stiffness * i) / (path.length - 1));
          if (i > 0 && k < n) {
            const a0 = start + (i - 1) * (n + 1) + k,
              b = a0 + n + 1;
            indices.push(a0, a0 + 1, b, b, a0 + 1, b + 1);
          }
        }
      }
    }
    const phase = 6.28 * rnd();
    const axis = (t) =>
      base
        .clone()
        .add(
          new T.Vector3(
            h * (lean * t + 0.045 * Math.sin(8 * t) * Math.sin(PI * t) + 0.012 * Math.sin(t * 15)),
            h * t,
            h * (0.053 * Math.sin(t * 5 + phase) * t + 0.057 * t)
          )
        );
    const stem = [],
      r = [];
    for (let i = 0; i <= 27; i++) {
      const t = i / 27;
      stem.push(axis(t));
      r.push(h * (0.005 + 0.026 * (1 - t) ** 0.87 + 0.018 * Math.exp(-t * 19)));
    }
    limb(stem, r, 18);
    for (let j = 0; j < 7; j++) {
      const a = j * 2.4 + phase;
      limb(
        [axis(0.122), axis(0.064).add(dir(a, 0.21, 0)), base.clone().add(dir(a, 0.68, -0.063))],
        [0.069, 0.089, 0.009],
        7
      );
    }
    for (let j = 0; j < 16; j++) {
      const t = 0.33 + (0.65 * (j + rnd() * 0.41)) / 16;
      const a = phase + j * 2.394 + 0.38 * rnd();
      const span = h * (0.459 - 0.247 * t) * (0.73 + 0.6 * rnd());
      const rise = h * (0.025 + 0.137 * rnd());
      const root = axis(t);
      const branches = [root];
      for (let b = 1; b <= 5; b++) {
        const f = b / 5;
        branches.push(
          root
            .clone()
            .add(
              dir(a + 0.119 * Math.sin(5 * f + j), span * f, rise * f + 0.062 * h * Math.sin(f * PI) * Math.cos(j))
            )
            .add(dir(0.42, 0.075 * h * f, 0))
        );
      }
      limb(
        branches,
        [0.014, 0.011, 0.008, 0.006, 0.0038, 0.0015].map((v) => v * h * (1.24 - 0.58 * t)),
        8
      );
      for (let b = 0; b < 8; b++) {
        const parent = branches[2 + Math.floor(b * 0.49)];
        const side = b % 2 === 0 ? 1 : -1;
        const yaw = a + side * (1.18 - 0.114 * b + 0.37 * rnd());
        const run = (0.075 + 0.099 * rnd()) * h;
        const joint = parent.clone().add(dir(yaw, run * 0.46, 0.13 * rnd()));
        const end = joint.clone().add(dir(yaw - 0.38 * side, run * 0.57, run * (0.05 + 0.33 * rnd())));
        limb([parent, joint, end], [0.016, 0.009, 0.003], 5, 0.56);
        for (let k = 0; k < 7; k++) {
          const angle = yaw + 2.394 * k + 0.382 * Math.sin(b * 41 + j * 17 + k);
          const p = k < 3 ? joint : end;
          const tip = p.clone().add(dir(angle, ((0.064 + 0.187 * rnd()) * h) / 4.7, 0.02 + 0.174 * rnd()));
          limb([p, tip], [0.005, 0.002], 3, 1);
          const q = new T.Quaternion().setFromUnitVectors(
            up,
            dir(angle, 0.23 + 0.85 * rnd(), 0.57 + rnd() * 0.46).normalize()
          );
          q.multiply(new T.Quaternion().setFromAxisAngle(up, 6.28 * rnd()));
          const diameter = (0.58 + 0.76 * rnd()) * (0.62 + h * 0.092);
          const light = 0.55 + 0.24 * t + 0.35 * rnd() + 0.19 * (k > 2 ? 1 : 0) - 0.193 * Math.sin(a);
          shoots.push([
            new T.Matrix4().compose(
              tip,
              q,
              new T.Vector3(
                diameter,
                diameter * (0.82 + 0.28 * Math.sin(k + j * 9 + b) + 0.19 * t),
                diameter * (1 + 0.19 * Math.cos(k + b))
              )
            ),
            new T.Color(light, light, light),
          ]);
        }
      }
    }
    const g = new T.BufferGeometry();
    for (const [key, data, n] of [
      ['position', points, 3],
      ['normal', normals, 3],
      ['tint', colors, 3],
      ['uv', uv, 2],
      ['flex', flex, 1],
    ])
      g.setAttribute(key, new T.Float32BufferAttribute(data, n));
    g.setIndex(indices);
    const wood = new T.Mesh(g, bark);
    const crown = new T.InstancedMesh(prototype, needles, shoots.length);
    shoots.forEach(([m, c], i) => {
      crown.setMatrixAt(i, m);
      crown.setColorAt(i, c);
    });
    for (const mesh of [wood, crown]) {
      mesh.name = mesh === wood ? 'Pine boughs' : 'Pine needles';
      mesh.layers.enable(1);
      // The tide pools reflect the silhouette of nearby rocks. Leave these
      // high-detail trees out of the secondary water pass.
      scene.add(mesh);
    }
  }
  tree(16.5, 14.3, 4.87, 0.165, 237);
  tree(19.2, 13, 3.18, 0.18, 329);
  tree(-14.9, 16.3, 4.52, -0.13, 921);
  tree(-18, 24.3, 5.31, 0.14, 127);
  tree(17.9, 23, 5.24, 0.16, 343);
}
