import * as T from './vendor/three.module.min.js';
import { ground, lounge, views, places, step, clamp, slabRadius, location as nearest } from './land.js';
import { lighting, skyDome, loadMaterials } from './light.js';
import { loadGeometry } from './terrain.js';
import { loadReefs } from './reefs.js';
import { makeBay, outcrops } from './bay.js';
import { dunes, pines } from './grass.js';
import { house } from './house.js';
import { footprints } from './prints.js';
import { bakeSun, tidalMirror, finishFrame } from './passes.js';
import { guide } from './guide.js?v=4';
const $ = (id) => document.getElementById(id);
const canvas = $('world'),
  small = matchMedia('(any-pointer:coarse)').matches;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const en = document.documentElement.lang === 'en';
const tr = (zh, eng) => (en ? eng : zh);
let stopped = false;
const requested = new URLSearchParams(location.search).get('quality');
const limited =
  navigator.connection?.saveData ||
  ['slow-2g', '2g'].includes(navigator.connection?.effectiveType) ||
  navigator.deviceMemory <= 4 ||
  navigator.hardwareConcurrency <= 4;
const lite = requested === 'lite' || (requested !== 'full' && limited);
function failure(error, reason = 'renderer') {
  if (stopped) return;
  stopped = true;
  console.error(error);
  $('chart').close();
  document.dispatchEvent(new CustomEvent('coast-failure', { detail: reason }));
}
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  failure('WebGL context lost', 'lost');
});
canvas.addEventListener('webglcontextrestored', () => location.reload());
const player = {};
const solids = [];
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(64, 1, 0.05, 1700);
const lights = lighting();
let renderer,
  mirror,
  draw,
  updateGuide,
  trace,
  prev = 0,
  seated = false,
  current = -1;
const keys = new Set();
const stick = { x: 0, y: 0 };
let eye = 1.63;
let scale = 1,
  frames = 0,
  elapsed = 0;
function watchFrame(dt) {
  // Ignore isolated hitches and background tabs. Only reduce resolution
  // after a sustained slow interval, at most twice during a visit.
  if (scale < 0.7 || dt <= 0 || dt > 0.35) return;
  elapsed += dt;
  frames++;
  if (elapsed < 2.4) return;
  if (frames / elapsed < 28) {
    scale *= 0.82;
    adjust();
  }
  frames = elapsed = 0;
}
function adjust() {
  const w = innerWidth,
    h = innerHeight;
  camera.aspect = w / h;
  camera.fov = w / h < 0.85 ? 78 : 55;
  camera.updateProjectionMatrix();
  const pixels = lite ? 910000 : 2200000;
  renderer.setPixelRatio(scale * Math.min(devicePixelRatio, lite ? 1.17 : 1.65, Math.sqrt(pixels / (w * h))));
  renderer.setSize(w, h, false);
  lights.focal.value = canvas.height * camera.projectionMatrix.elements[5] * 0.5;
}
// Keep the sun in frame even with the narrow field of view of a phone.
function sunsetBearing(heading) {
  return Math.min(heading, Math.atan(0.56 * camera.aspect) - 0.305);
}
function visit(i) {
  const [, , x, z, heading, pitch] = places[i];
  const bearing = i === 0 || i === 1 ? sunsetBearing(heading) : heading;
  Object.assign(player, { x: i === 0 && camera.aspect < 0.86 ? x + 0.56 : x, z, heading: bearing, pitch });
  trace?.reset();
  seated = false;
  eye = 1.63;
  current = -1;
}
function frame(now) {
  if (stopped) return;
  try {
    tick(now);
  } catch (error) {
    failure(error);
  }
}
function tick(now) {
  const interval = prev ? (now - prev) * 0.001 : 0;
  const dt = clamp(interval, 0, 0.08);
  prev = now;
  if (document.hidden || $('chart').open) {
    requestAnimationFrame(frame);
    return;
  }
  watchFrame(interval);
  const k = (a, b) => Number(keys.has(a)) - Number(keys.has(b));
  player.heading += k('ArrowRight', 'ArrowLeft') * dt * 1.49;
  player.pitch = clamp(player.pitch + k('KeyE', 'KeyQ') * dt, -1.15, 1.21);
  const f = k('KeyW', 'KeyS') + k('ArrowUp', 'ArrowDown') - stick.y;
  const side = k('KeyD', 'KeyA') + stick.x;
  if (f || side) {
    seated = false;
    const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 4.85 : 2.15;
    const v = (dt * speed) / Math.max(1, Math.hypot(f, side));
    const s = Math.sin(player.heading),
      c = Math.cos(player.heading);
    step(player, (s * f + c * side) * v, (-c * f + s * side) * v, solids);
  }
  const { x, z, heading, pitch } = player;
  const place = nearest(x, z);
  if (place !== current) {
    current = place;
    $('place').textContent = places[current][en ? 1 : 0];
  }
  updateGuide(seated, now * 0.001, slabRadius(x, z) < 0.8);
  const targetEye = seated ? 0.89 : 1.63;
  eye = reduce ? targetEye : eye + (targetEye - eye) * (1 - Math.exp(-dt * 7));
  camera.position.set(x, ground(x, z) + eye, z);
  camera.rotation.set(pitch, -heading, 0, 'YXZ');
  if (!reduce) lights.time.value += dt;
  trace(player, lights.time.value, dt);
  mirror();
  draw();
  requestAnimationFrame(frame);
}
async function start() {
  try {
    renderer = new T.WebGLRenderer({
      canvas,
      antialias: !lite,
      alpha: false,
      powerPreference: lite ? 'default' : 'high-performance',
    });
  } catch (error) {
    failure(error, 'webgl');
    return;
  }
  canvas.dataset.quality = lite ? 'lite' : 'full';
  const report = (stage, loaded = 0, total = 1) =>
    document.dispatchEvent(new CustomEvent('coast-progress', { detail: { stage, loaded, total, lite } }));
  report('assets');
  renderer.debug.onShaderError = (gl, p, v, f) => {
    throw Error(gl.getProgramInfoLog(p) + gl.getShaderInfoLog(v) + gl.getShaderInfoLog(f));
  };
  adjust();
  window.addEventListener('resize', adjust);
  let completed = 0;
  let grid, reefs;
  try {
    const loaded = () => report('assets', ++completed, textures.total + 1);
    const textures = loadMaterials(lights, renderer, lite, loaded);
    const model = loadGeometry(loadReefs).then((pair) => {
      loaded();
      return pair;
    });
    [[grid, reefs]] = await Promise.all([model, textures.ready]);
  } catch (error) {
    failure(error, 'assets');
    return;
  }
  if (stopped) return;
  const paint = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  report('build');
  await paint();
  skyDome(scene, lights);
  makeBay(scene, lights, grid, lite);

  dunes(scene, lights, lite);
  pines(scene, lights, solids, grid.capes);
  house(scene, lights, solids);
  trace = footprints(scene);
  const params = new URL(location.href).searchParams;
  visit(Math.trunc(clamp(Number(params.get('spot')) || 0, 0, places.length - 1)));
  const startView = views.get(params.get('view'));
  if (startView) Object.assign(player, startView);
  if (startView === lounge || startView === views.get('veranda') || startView === views.get('deck'))
    player.heading = sunsetBearing(startView.heading);
  if (startView === views.get('hearth') && camera.aspect < 0.86) player.heading = 2.74;
  updateGuide = guide({ player, keys, stick, visit, canvas, small, tr, en });
  $('sit').onclick = () => {
    seated = !seated;
    updateGuide(seated, performance.now() * 0.001, true);
    canvas.focus();
  };

  outcrops(scene, lights, solids, reefs);
  if (!renderer.capabilities.isWebGL2) lights.reefMap.value.format = T.LuminanceFormat;
  report('shaders');
  await paint();
  if (stopped) return;
  bakeSun(renderer, scene, lights, lite);
  mirror = tidalMirror(renderer, scene, camera, lights, lite);
  draw = finishFrame(renderer, scene, camera, lite);
  // At the shore the house is behind the viewer. Compile alone does not
  // upload the furniture buffers or the radiance atlas. Put them on the
  // GPU once, before revealing the scene, to avoid a hitch on turning.
  if (player.z < 26) {
    const warm = new T.WebGLRenderTarget(8, 8);
    camera.position.set(0, 10, 21);
    camera.lookAt(0, 6, 39);
    renderer.setRenderTarget(warm);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    warm.dispose();
  }
  tick(performance.now());
  if (!stopped) document.dispatchEvent(new Event('coast-ready'));
}
start().catch((error) => failure(error));
