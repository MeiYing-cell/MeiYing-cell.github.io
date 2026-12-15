// The high and low meshes share their UVs. The per-vertex colour contains
// hemispherical visibility baked in Blender, independent of the time of day.
import * as T from './vendor/three.module.min.js';
import { reefDistance } from './surf.js';
import { GLTFLoader } from './vendor/GLTFLoader.min.js';
import { common } from './light.js';
import { shore, ground, randomStream } from './land.js';

export async function loadReefs(buffer) {
  const loader = new GLTFLoader();
  const { scene } = buffer ? await loader.parseAsync(buffer, '') : await loader.loadAsync('materials/reefs.glb');
  const library = new Map();
  for (const mesh of scene.children) {
    library.set(mesh.name, mesh.geometry);
    mesh.material.dispose();
  }
  return library;
}

const vertexShader = `
  attribute vec4 color;
  varying vec3 pos,axis;
  varying vec2 tex;
  varying float occlusion;
  void main(){
    mat3 basis=mat3(instanceMatrix);
    vec3 scaleSq=vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
    axis=normalize(basis*(normal/scaleSq));
    pos=(instanceMatrix*vec4(position,1.)).xyz;
    occlusion=color.r;
    tex=uv;
    gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
  }`;

const fragmentShader =
  common +
  `
  uniform sampler2D atlas,relief,rockMap,rockBump,scrubMap;
  varying vec3 pos,axis;
  varying vec2 tex;
  varying float occlusion;
  // Reconstruct the tangent frame after nonuniform scaling and rotation.
  vec3 mapped(vec3 N,vec3 detail){
    vec3 dx=dFdx(pos),dy=dFdy(pos);
    vec2 u=dFdx(tex),v=dFdy(tex);
    vec3 a=cross(dy,N),b=cross(N,dx);
    vec3 T=a*u.x+b*v.x,B=a*u.y+b*v.y;
    float scale=inversesqrt(max(1.e-13,max(dot(T,T),dot(B,B))));
    return normalize(N*max(.38,detail.z)+scale*(T*detail.x+B*detail.y));
  }
  void main(){
    if(cameraPosition.y<.12 && pos.y<mirrorHeight)discard;
    float d=length(cameraPosition-pos);
    vec3 v=normalize(pos-cameraPosition), macro=normalize(axis);
    vec3 base=texture2D(atlas,tex).rgb;
    vec3 perturb=texture2D(relief,tex).rgb*2.-1.;
    // Use three projections for the fine stone grain. Vertical faces
    // retain the same texel density as the rounded tops of the rocks.
    vec3 blend=pow(abs(macro),vec3(5.));
    blend/=dot(blend,vec3(1.));
    vec3 local=pos*.83;
    vec3 tx=texture2D(rockBump,local.zy).rgb*2.-1.;
    vec3 ty=texture2D(rockBump,local.xz).rgb*2.-1.;
    vec3 tz=texture2D(rockBump,local.xy).rgb*2.-1.;
    vec3 fine=blend.x*vec3(0.,tx.y,tx.x)+blend.y*vec3(ty.x,0.,ty.y)+blend.z*vec3(tz.xy,0.);
    vec3 stone=blend.x*texture2D(rockMap,local.zy).rgb+blend.y*texture2D(rockMap,local.xz).rgb+blend.z*texture2D(rockMap,local.xy).rgb;
    vec2 p=pos.xz+pos.y*vec2(.53,-.47);
    float broken=fb(p*1.86);
    float dust=dot(blend,vec3(fb(local.zy*15.),fb(local.xz*15.),fb(local.xy*15.)));
    // Erosion follows tilted shelves, with darker mineral seams and a
    // narrow wet band that responds to the same run-up as the surf.
    float level=pos.y+.43*pos.x-.26*pos.z+.171*(broken-.5)+.052*(dust-.52);
    float fault=7.45*level+1.71*fb(p*.78)+.36*sin(level*5.83);
    float joint=abs(sin(fault));
    float crack=(1.-smoothstep(.011,.11+fwidth(level)*1.73,joint))*(1.-smoothstep(.01,.079,fwidth(level)));
    crack*=smoothstep(.375,.654,.69*fb(p*2.47+floor(fault/3.14+.5))+.31*dust);
    float bands=.5+.5*sin(level*3.89+3.22*broken);
    float wash=.055*sin(time*.92+.84*sin(pos.x*.26));
    float damp=1.-smoothstep(.19,.86,pos.y-wash+.19*(dust-.51)+.46*(broken-.49));
    float rim=smoothstep(.21,.69,macro.y*.42+.64*(broken-.31)+.54*(dust-.36)+.27*damp-.18);
    vec3 seaweed=texture2D(scrubMap,p*.77).rgb;
    float lichen=smoothstep(.51,.761,dust*.96+stone.r*.67+broken*.23-.38);
    vec3 N=normalize(mapped(macro,perturb)+.71*fine);
    N=normalize(N+vec3(.052,.146,-.068)*(crack-.22)*sign(sin(2.*fault)));
    float shadow=visibility(pos,macro);
    vec3 light=normalize(sun+vec3(-.19,.15,0.));
    float key=max(dot(N,light),0.)*shadow;
    float bounce=clamp(.51+.5*N.y,0.,1.);
    float cavity=mix(.26,1.,pow(occlusion,1.74));
    vec3 albedo=mix(base,vec3(dot(base,vec3(.29,.55,.16))),.39);
    albedo=mix(albedo,stone*.84,.28);
    albedo*=.31+stone*1.16;
    albedo=mix(albedo,vec3(.66,.633,.548),.46*lichen);
    albedo*=vec3(.84,.874,.907)+vec3(.24,.19,.116)*bands;
    float growth=clamp(.86*rim+.53*damp*smoothstep(.37,.72,.69*broken+.42*dust)*smoothstep(-.24,.63,macro.y),0.,.94);
    albedo=mix(albedo,seaweed*vec3(.978,1.11,.49),growth);
    albedo*=1.-.33*crack*(1.-growth*.65);
    vec3 ambient=mix(vec3(.325,.26,.255),vec3(.503,.531,.635),bounce);
    vec3 c=albedo*ambient*cavity*(1.-damp*.32)*(.91+.25*broken);
    c+=albedo*vec3(1.17,.635,.287)*key*(.49+.51*cavity);
    float speckle=dot(blend,vec3(fb(local.zy*54.),fb(local.xz*54.),fb(local.xy*54.)));
    float crust=smoothstep(.63,.847,speckle+(dust-.42)*.47+.45*(stone.r-.55));
    c+=vec3(.127,.127,.117)*crust*cavity*(1.-smoothstep(4.,26.,d));
    c+=vec3(.083,.057,.036)*max(0.,dot(N,normalize(vec3(-.64,.12,.56))))*(.42+.85*speckle);
    float facing=max(0.,dot(-v,N));
    float fresnel=pow(1.-facing,3.);
    float spec=clamp(dot(reflect(v,N),sun),0.,1.);
    c+=vec3(1.,.58,.245)*shadow*(.29+.46*damp+.36*fresnel)*(pow(spec,28.)*.65+pow(spec,172.)*.83);
    c+=vec3(.121,.142,.162)*damp*(.16+.84*fresnel)*bounce*cavity;
    c+=vec3(.341,.227,.091)*pow(max(dot(reflect(v,N),normalize(sun+vec3(0.,.28,0.))),0.),11.)*damp*cavity;
    float tideMark=abs(pos.y-.24-.083*broken-.07*dust-wash);
    // Salt collects in small pockets in the stone. Fine runoff glistens
    // down the steep faces as the tide withdraws.
    float pocket=smoothstep(.31,.67,broken+.36*(speckle-.5));
    float runoff=fb(vec2((pos.x+.47*pos.z)*17.4+.62*dust,pos.y*3.7-tideMark*.23));
    float trickle=smoothstep(.49,.81,runoff+.21*speckle)*damp*(1.-abs(macro.y));
    c*=1.-.23*trickle;
    c+=vec3(.37,.321,.227)*exp(-tideMark*17.)*smoothstep(.41,.69,speckle)*pocket;
    c+=vec3(.43,.274,.138)*trickle*(.16+.84*fresnel)*shadow;
    c+=vec3(.124,.136,.049)*growth*key*smoothstep(.32,.67,dust+.12*broken);
    c+=vec3(.12,.156,.172)*damp*fresnel*shadow;
    c*=.56+.44*smoothstep(.061,.41,pos.y);
    // A moving wet glint at the boundary between moss and rock.
    float saltLine=exp(-tideMark*8.1)*cavity;
    c+=vec3(.262,.165,.063)*smoothstep(.41,.91,speckle+.17*rim)*saltLine*(.41+.68*fresnel);
    c+=vec3(.206,.113,.047)*rim*pow(max(0.,dot(N,normalize(sun+vec3(0.,.173,0.)))),2.)*shadow;
    if(pos.y<.135)c+=vec3(.14,.147,.071)*poolLight(pos.xz)*damp;
    c=mix(c,vec3(.353,.409,.501),.48*smoothstep(42.,154.,d));
    vec3 mist=mix(vec3(.923,.679,.55),vec3(.542,.546,.618),smoothstep(.0,.132,pos.y/d));
    float fog=1.-exp(-.0026*max(0.,d-13.)-.42*smoothstep(40.,104.,d)*exp(-max(pos.y,0.)*.31)*smoothstep(3.,63.,pos.x));
    mist*=mix(.68,1.,smoothstep(0.,65.,pos.x));
    gl_FragColor=vec4(mix(c,mist,fog),1.);
  }`;

// Batch repetitions of each mesh. The same transforms are used by the sunset
// shadow pass and by the reflected view in the wet sand and tide pool.
export function reefInstances(scene, uniforms, library) {
  const batches = new Map(),
    rand = randomStream(3715);
  const transform = new T.Object3D();
  function place(name, x, y, z, sx, sy, sz, yaw, roll = 0) {
    transform.rotation.set(0, yaw, roll, 'YXZ');
    transform.scale.set(sx, sy, sz);
    transform.position.set(x, y, z);
    transform.updateMatrix();
    if (!batches.has(name)) batches.set(name, []);
    batches.get(name).push(transform.matrix.clone());
  }
  function rock(x, z, r, h, base, stretch, sea) {
    const low = sea || r < 0.62 || x > 66 || x < -25;
    const pick = Math.floor(rand() * 6);
    const variant = h > r * 1.34 ? [0, 3, 5, 3, 0, 3][pick] : pick;
    const shape = 'Reef' + variant + (low ? 'Low' : '');
    place(
      shape,
      x,
      base + 0.041 * h,
      z,
      r * 0.99,
      h * (x > 15 && x < 25 ? 0.81 : 0.97),
      r * stretch,
      rand() * 6.283,
      (rand() - 0.5) * 0.37
    );
  }
  function build() {
    // Buttresses lean towards the cove. The rise behind each shelf seals
    // the open back of the scanned cliff and lets the ridge grow out of it.
    place('Shelf', 22.85, 1.25, -0.78, 5.7, 4.1, 3.93, -2.37, 0.26);
    place('Shelf', 19.13, 1.04, -0.92, 3.95, 2.91, 2.76, -2.15, 0.33);
    for (let j = 0; j < 28; j++) {
      const x = 29 + j * 2.86;
      const z = shore(x) + 17.8 + rand() * 6.4;
      const h = 3.0 + rand() * 3.4;
      place(
        'ShelfLow',
        x,
        ground(x, z) - 0.38 * h,
        z,
        4.2 + rand() * 3.7,
        h,
        2.5 + rand() * 2.1,
        -Math.PI + Math.atan(0.36 + 0.0114 * x + 0.0156 * (x - 10)) + (rand() - 0.5) * 0.34,
        rand() * 0.35 - 0.15
      );
    }
    // Broken talus anchors the scanned overhangs along the foot of the cliffs.
    for (let j = 0; j < 23; j++) {
      const x = 32 + 2.67 * j;
      const z = shore(x) + 18.1 + 1.2 * Math.cos(x);
      const r = 1.84 + 0.63 * Math.cos(0.817 * x);
      place('Reef' + (j % 6) + 'Low', x, ground(x, z) - 0.71, z, r, 1.45 * r, r * 0.91, 0.61 * x, 0.13);
    }
    for (let j = 0; j < 36; j++) {
      const z = -148 + rand() * 113;
      const x = 88 + (z + 149) * 0.47 + rand() * 11;
      place(
        'ShelfLow',
        x,
        1.6 + rand() * 1.8,
        z,
        7 + rand() * 5,
        4 + rand() * 3.7,
        5,
        -1.85 + rand() * 0.65,
        rand() * 0.36 - 0.17
      );
    }
    if (uniforms.reefMap) uniforms.reefMap.value = reefDistance(library, batches);
    const materials = [false, true].map(
      (shelf) =>
        new T.ShaderMaterial({
          uniforms: {
            ...uniforms,
            atlas: shelf ? uniforms.cliffColor : uniforms.reefColor,
            relief: shelf ? uniforms.cliffNormal : uniforms.reefNormal,
          },
          vertexShader,
          fragmentShader,
        })
    );
    for (const [key, items] of batches) {
      const mesh = new T.InstancedMesh(library.get(key), materials[Number(key.startsWith('Shelf'))], items.length);
      mesh.name = key;
      items.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.layers.enable(1);
      mesh.layers.enable(2);
      scene.add(mesh);
    }
  }
  return { rock, build };
}
