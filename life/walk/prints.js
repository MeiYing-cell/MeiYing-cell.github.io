import * as T from './vendor/three.module.min.js';
import { ground, shore, smooth } from './land.js';

// A short, local trail. Its wash line follows the same phase as the water mesh.
export function footprints(scene) {
  const capacity = 36,
    trail = [];
  const g = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(0.19, 0.36, 2, 3));
  const origins = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  const tilt = new T.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  g.setAttribute('origin', origins);
  g.setAttribute('tilt', tilt);
  g.instanceCount = 0;
  const mesh = new T.Mesh(
    g,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute float strength;attribute vec4 origin;attribute vec3 tilt;varying vec2 offset;varying float opacity;
      void main(){
        vec2 dir=tilt.xy;
        vec2 p=position.x*vec2(-dir.y,dir.x)+position.y*dir;
        vec3 point=origin.xyz+vec3(p.x,tilt.z*position.y+origin.w*position.x,p.y);
        offset=uv*2.-1.;opacity=strength;
        gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
      }`,
      fragmentShader: `varying vec2 offset;varying float opacity;
      void main(){
        float heel=length((offset-vec2(0.,-.44))*vec2(1.76,2.34));
        float toe=length((offset-vec2(0.,.31))*vec2(1.46,1.77));
        float mask=1.-smoothstep(.49,1.17,min(heel,toe));
        gl_FragColor=vec4(.185,.112,.088,mask*opacity*.47);
      }`,
    })
  );
  const strength = new T.InstancedBufferAttribute(new Float32Array(capacity), 1);
  g.setAttribute('strength', strength);
  mesh.frustumCulled = false;
  scene.add(mesh);
  let last,
    side = 1;
  function update({ x, z }, time, dt) {
    last ??= { x, z };
    const len = Math.hypot(x - last.x, z - last.z);
    if (len > 0.63) {
      const fx = (x - last.x) / len,
        fz = (z - last.z) / len;
      const u = x - fz * side * 0.106,
        w = z + fx * side * 0.106;
      side *= -1;
      const d = w - shore(u);
      if (d > 0.1 && d < 7.6) {
        trail.push({
          x: u,
          z: w,
          y: ground(u, w) + 0.012,
          d,
          age: 0,
          fx,
          fz,
          right: (ground(u - 0.08 * fz, w + 0.08 * fx) - ground(u + 0.08 * fz, w - 0.08 * fx)) / 0.16,
          slope: (ground(u + 0.14 * fx, w + 0.14 * fz) - ground(u - 0.14 * fx, w - 0.14 * fz)) / 0.28,
        });
        if (trail.length > capacity) trail.shift();
      }
      last = { x, z };
    }
    for (let i = trail.length - 1; i >= 0; i--) {
      const a = trail[i];
      a.age += dt;
      const swash =
        1.04 * Math.sin(0.92 * time + 0.84 * Math.sin(a.x * 0.26)) + 0.32 * Math.sin(a.x * 0.87 + time * 0.72);
      if (a.age > 16 || swash > a.d - 0.09) trail.splice(i, 1);
    }
    g.instanceCount = trail.length;
    if (!trail.length) return;
    trail.forEach((a, i) => {
      origins.setXYZW(i, a.x, a.y, a.z, a.right);
      tilt.setXYZ(i, a.fx, a.fz, a.slope);
      strength.setX(i, 1 - smooth(9, 16, a.age));
    });
    origins.needsUpdate = tilt.needsUpdate = strength.needsUpdate = true;
  }
  update.reset = () => {
    last = null;
  };
  return update;
}
