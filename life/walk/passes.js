import * as T from './vendor/three.module.min.js';
import { pool, shore, lagoon, smooth } from './land.js';

// The sun and architecture are stationary. One orthographic depth pass is
// sufficient for every viewpoint. Grass casts a soft resting shadow.
export function bakeSun(renderer, scene, lights, lite = false) {
  const size = Math.min(renderer.capabilities.maxTextureSize, lite ? 1536 : 3072);
  const depth = new T.WebGLRenderTarget(size, size);
  depth.depthTexture = new T.DepthTexture(size, size);
  const target = new T.Vector3(16, 4, 6);
  const camera = new T.OrthographicCamera(-83, 83, 27, -27, 1, 270);
  camera.position.copy(target).addScaledVector(lights.sun.value, 126);
  camera.position.y += 19;
  camera.lookAt(target);
  camera.layers.set(1);
  camera.updateMatrixWorld();
  const depthPass = new T.MeshDepthMaterial({ side: T.DoubleSide });
  scene.overrideMaterial = depthPass;
  renderer.setRenderTarget(depth);
  renderer.render(scene, camera);
  scene.overrideMaterial = null;
  // Use the actual displacement of the instanced grass in the depth pass.
  const autoClear = renderer.autoClear;
  renderer.autoClear = false;
  camera.layers.set(3);
  renderer.render(scene, camera);
  renderer.autoClear = autoClear;
  renderer.setRenderTarget(null);
  lights.sunVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  lights.sunMap.value = depth.depthTexture;
  lights.sunTexel.value = 1 / size;
  depthPass.dispose();
}

// A reflected camera captures the real crags opposite the viewer. The
// reflection target is never sampled while it is being drawn.
export function tidalMirror(renderer, scene, camera, lights, lite = false) {
  const reflection = new T.PerspectiveCamera();
  reflection.layers.set(2);
  const target = new T.WebGLRenderTarget(lite ? 512 : 1024, lite ? 320 : 640);
  const bg = new T.Color();
  let last = new T.Matrix4();
  return () => {
    const { x, y, z } = camera.position;
    const near = Math.hypot(x - pool[0], z - pool[1]) < 18 || z - shore(x) < 24;
    lights.mirrorActive.value = near;
    if (!near) return;
    reflection.projectionMatrix.copy(camera.projectionMatrix);
    // The sand lagoon sits 229 mm higher than the outer pool. Shift the
    // common plane smoothly through the strip between the two inlets.
    const outer = Math.hypot(x - pool[0], z - pool[1]);
    const inner = Math.hypot(x - lagoon[0], z - lagoon[1]);
    const plane = 0.132 + 0.229 * smooth(-6, 6, outer - inner);
    lights.mirrorHeight.value = plane;
    reflection.position.set(x, 2 * plane - y, z);
    reflection.rotation.set(-camera.rotation.x, camera.rotation.y, 0, 'YXZ');
    reflection.updateMatrixWorld();
    lights.mirrorVP.value.multiplyMatrices(reflection.projectionMatrix, reflection.matrixWorldInverse);
    if (last.equals(lights.mirrorVP.value)) return;
    last.copy(lights.mirrorVP.value);
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(bg);
    renderer.setClearColor(0, 0);
    renderer.setRenderTarget(target);
    renderer.render(scene, reflection);
    renderer.setRenderTarget(null);
    renderer.setClearColor(bg, alpha);
    lights.mirrorMap.value = target.texture;
  };
}

// Isolate glare from bright spots in a downsampled linear-light buffer.
// Blur in two directions. Keep the controls out of the optical pass.
export function finishFrame(renderer, scene, camera, lite = false) {
  if (!renderer.capabilities.isWebGL2) return () => renderer.render(scene, camera);
  const base = new T.WebGLRenderTarget(1, 1, { samples: lite ? 0 : Math.min(4, renderer.capabilities.maxSamples) });
  // Resolve depth with the colour buffer. One small screen-space pass
  // catches contacts that are narrower than a baked lightmap texel.
  base.depthTexture = new T.DepthTexture(1, 1, T.UnsignedIntType);
  const small = () => new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const highlights = small(),
    horizontal = small(),
    bloom = small();
  const size = new T.Vector2(),
    pixel = new T.Vector2();
  const quadCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  function pass(source, fragmentShader) {
    return new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        inputMap: { value: source.texture },
        halo: { value: bloom.texture },
        depthMap: { value: base.depthTexture },
        clipRange: { value: new T.Vector2(camera.near, camera.far) },
        pixel: { value: pixel },
      },
      vertexShader: `varying vec2 p;void main(){p=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `varying vec2 p;uniform sampler2D inputMap,halo;uniform vec2 pixel;` + fragmentShader,
    });
  }
  const filter = pass(
    base,
    `
    void main(){
      vec3 c=vec3(0.);
      for(int i=0;i<4;i++){
        vec2 dir=vec2(mod(float(i),2.)-.5,floor(float(i)*.5)-.5);
        vec3 s=texture2D(inputMap,p+dir*pixel*.5).rgb;
        c+=s*s*smoothstep(.58,1.,dot(s,vec3(.35,.53,.12)));
      }
      gl_FragColor=vec4(c*.25,1.);
    }`
  );
  function blur(input, direction) {
    return pass(
      input,
      `
      void main(){
        vec2 d=pixel*${direction};
        vec3 c=texture2D(inputMap,p).rgb*.204;
        for(int i=1;i<=4;i++){
          float r=1.33*float(i);
          float weight=exp(-.5*float(i*i)*.25)*.204;
          c+=(texture2D(inputMap,p+d*r).rgb+texture2D(inputMap,p-d*r).rgb)*weight;
        }
        gl_FragColor=vec4(c,1.);
      }`
    );
  }
  const blurX = blur(highlights, 'vec2(1.,0.)'),
    blurY = blur(horizontal, 'vec2(0.,1.)');
  const finish = pass(
    base,
    `
    uniform sampler2D depthMap;
    uniform vec2 clipRange;
    float depthAt(vec2 uv){
      float z=texture2D(depthMap,uv).x;
      return clipRange.x*clipRange.y/mix(clipRange.y,clipRange.x,z);
    }
    float angleSample(vec2 stepUV,float z,float reach){
      // Subtract opposite slopes. A flat wall or receding floor has no
      // obscurance. Suppress silhouettes and unrelated background objects.
      vec2 dz=z-vec2(depthAt(p+stepUV),depthAt(p-stepUV));
      float limit=1.-smoothstep(.085,.29,max(abs(dz.x),abs(dz.y)));
      vec2 slopes=dz*inversesqrt(dz*dz+reach*reach);
      return limit*max(0.,slopes.x+slopes.y-.105);
    }
    void main(){
      vec3 c=texture2D(inputMap,p).rgb;
      float z=depthAt(p);
      if(z<14.){
        vec2 ratio=vec2(pixel.x/pixel.y,1.);
        float span=clamp(.034/z,.86*pixel.y,.015);
        vec2 du=span*ratio;
        float ao=angleSample(vec2(du.x,0.),z,span*z)+angleSample(vec2(0.,du.y),z,span*z);
        ao+=angleSample(du*vec2(.42,.42),z,.59*span*z)+angleSample(du*vec2(.42,-.42),z,.59*span*z);
        c*=1.-.081*min(ao,2.9)*(1.-smoothstep(6.,14.,z));
      }
      vec3 glow=texture2D(halo,p).rgb;
      c=sqrt(c*c+glow*vec3(.126,.097,.079));
      c=mix(c,c*c*(3.-2.*c),.109);
      c+=vec3(.014,.018,.028)*pow(1.-min(1.,c.g),2.);
      // Very fine, stationary dither avoids banding across still skies.
      float dither=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      c*=1.-.15*dot(p-.5,p-.5);
      c+=.0078*(dither-.5);
      gl_FragColor=vec4(c,1.);
    }`
  );
  function draw(material, target) {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(quad, quadCamera);
  }
  return () => {
    renderer.getDrawingBufferSize(size);
    if (base.width !== size.x || base.height !== size.y) {
      base.setSize(size.x, size.y);
      const w = Math.ceil(size.x / 4),
        h = Math.ceil(size.y / 4);
      for (const rt of [highlights, horizontal, bloom]) rt.setSize(w, h);
      pixel.set(1 / w, 1 / h);
    }
    renderer.setRenderTarget(base);
    renderer.render(scene, camera);
    draw(filter, highlights);
    draw(blurX, horizontal);
    draw(blurY, bloom);
    draw(finish, null);
  };
}
