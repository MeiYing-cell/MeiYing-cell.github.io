// Static materials, procedural surf and the sky share the same sun direction.
// Sample values are kept in display space throughout the custom shader pipeline.
import { bubbleFilm } from './surf.js';
import * as T from './vendor/three.module.min.js';
import { randomStream, pool, lagoon } from './land.js';

const assets = {
  skyLight: '../shot0.webp',
  sandMap: 'materials/sand.webp',
  sandBump: 'materials/sand-relief.webp',
  rockMap: 'materials/stone.webp',
  rockBump: 'materials/stone-relief.webp',
  scrubMap: 'materials/scrub.webp',
  reefColor: 'materials/rock_moss_set_01-Diffuse.webp',
  reefNormal: 'materials/rock_moss_set_01-nor_gl.webp',
  cliffColor: 'materials/rock_face_01-Diffuse.webp',
  cliffNormal: 'materials/rock_face_01-nor_gl.webp',
  roomLight: 'materials/room-light.webp',
  woodMap: 'materials/cedar.webp',
  woodBump: 'materials/cedar-normal.webp',
};
export function lighting() {
  const rnd = randomStream(197);
  const data = new Uint8Array(256 * 256 * 4);
  for (let i = 0; i < data.length; i++) data[i] = rnd() * 256;
  const field = new T.DataTexture(data, 256, 256);
  field.wrapS = field.wrapT = T.RepeatWrapping;
  field.magFilter = field.minFilter = T.LinearFilter;
  field.needsUpdate = true;
  const result = {
    field: { value: field },
    cellsMap: { value: bubbleFilm() },
    reefMap: { value: null },
    lagoonCenter: { value: new T.Vector2(...lagoon) },
    poolCenter: { value: new T.Vector2(...pool) },
    time: { value: 0 },
    focal: { value: 800 },
    sun: { value: new T.Vector3(-0.301, 0.029, -0.953).normalize() },
    sunMap: { value: null },
    sunTexel: { value: 1 / 3072 },
    sunVP: { value: new T.Matrix4() },
    mirrorMap: { value: null },
    mirrorVP: { value: new T.Matrix4() },
    mirrorActive: { value: false },
    mirrorHeight: { value: 0.132 },
  };
  for (const key in assets) result[key] = { value: null };
  return result;
}

export function loadMaterials(uniforms, renderer, lite, onLoad) {
  const loader = new T.TextureLoader();
  const anisotropy = Math.min(lite ? 2 : 6, renderer.capabilities.getMaxAnisotropy());
  const optional = new Set(['reefNormal', 'cliffNormal', 'woodBump']);
  if (lite) {
    // A neutral tangent normal retains the mesh shading without allocating
    // the high-frequency detail atlases. Keep the baked light UVs intact.
    const normal = new T.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
    normal.needsUpdate = true;
    for (const key of optional) uniforms[key].value = normal;
  }
  const maps = Object.entries(assets).filter(([key]) => !lite || !optional.has(key));
  const ready = Promise.all(
    maps.map(async ([key, url]) => {
      const tex = await loader.loadAsync(url);
      onLoad();
      if (key === 'roomLight') {
        // No cross-island mipmap bleeding at oblique angles.
        tex.generateMipmaps = false;
        tex.minFilter = T.LinearFilter;
        uniforms[key].value = tex;
        return;
      }
      if (key !== 'skyLight') tex.wrapS = tex.wrapT = T.RepeatWrapping;
      if (/^(reef|cliff)/.test(key)) tex.flipY = false;
      tex.anisotropy = anisotropy;
      uniforms[key].value = tex;
    })
  );
  return { ready, total: maps.length };
}

export const common = `
uniform float time;
uniform vec3 sun;
uniform sampler2D field,skyLight,sunMap;
uniform mat4 sunVP;
uniform float sunTexel,mirrorHeight;
float n(vec2 p){
  vec2 f=fract(p);
  vec2 u=f*f*(3.-2.*f);
  return texture2D(field,(floor(p)+u+.5)/256.).r;
}
const mat2 turn=mat2(.8,.6,-.6,.8);
float fb(vec2 p){
  float v=.5*n(p);p=turn*p*2.11;
  v+=.25*n(p);p=turn*p*2.04;
  v+=.125*n(p);p=turn*p*2.08;
  v+=.0625*n(p);return v+.03125*n(turn*p*2.15);
}
float grain(vec2 p){return texture2D(field,p/256.).g-.5;}
float visibility(vec3 p,vec3 normal) {
  vec3 s=(sunVP*vec4(p+.043*normal,1.)).xyz*.5+.5;
  vec2 edge=abs(s.xy-.5);
  if(max(edge.x,edge.y)>.496 || s.z<0. || s.z>1.) return 1.;
  // Blend adjacent comparisons in texel space to avoid stepped penumbrae.
  float z=s.z-.00034;
  vec2 pixel=s.xy/sunTexel-.5;
  vec2 center=(floor(pixel)+.5)*sunTexel;
  vec2 fraction=fract(pixel);
  float occlusion=0.;
  for(int i=-1;i<=2;i++){
    for(int j=-1;j<=2;j++){
      vec2 offset=vec2(float(i),float(j));
      vec2 weight=max(vec2(0.),2.-abs(offset-fraction));
      occlusion+=weight.x*weight.y*smoothstep(-.00027,.00027,texture2D(sunMap,center+offset*sunTexel).r-z);
    }
  }
  return occlusion*.0625;
}
vec3 haze(vec3 c,float d){
  return mix(c,vec3(.686,.589,.557),1.-exp(-.005*max(d-12.,0.)));
}
// Distance haze brightens the feet of the headlands. Use identical
// scattering on the trunks, exposed slopes and canopy so they blend.
vec3 marineAir(vec3 pos,float d,vec3 c){
  float top=max(0.,pos.y);
  float veil=fb(pos.xz*.041+pos.y*vec2(.028,.082));
  // Warm suspended spray settles into gullies. Keep the uplands cool
  // and reveal a little of the rock face through each successive layer.
  float fogTop=2.84+3.65*veil+.011*d;
  float bank=exp(-top/fogTop)*smoothstep(14.,106.,d);
  vec3 skyTint=mix(vec3(.337,.424,.516),vec3(.562,.563,.637),smoothstep(118.,529.,d));
  float mist=1.-exp(-max(d-11.,0.)*.00523-.51*bank);
  vec3 layer=mix(c,skyTint,mist);
  float drift=smoothstep(21.,113.,d)*(.26+.54*veil)*exp(-max(0.,top-.6)/fogTop);
  // Salt droplets catch forward-scattered amber light along the waterline.
  float amber=smoothstep(41.,268.,d)*exp(-top/(3.+.042*d));
  return mix(layer,vec3(.994,.688,.508),.8*drift+.33*amber);
}
// Two counter-propagating ripple trains focus light on the seabed.
// Sample the same wave field on the sand bed, cobbles and submerged reef.
float poolLight(vec2 p){
  vec2 q=p*vec2(11.1,14.7);
  q+=1.34*sin(q.yx*.69+time*vec2(.61,-.72))+.82*sin(q*.48-time*.86);
  float a=sin(q.x+.76*time)+.64*sin(q.y-.84*time)+.49*cos(q.x*.76+q.y);
  float b=cos(q.y*.87+time*.43)+.82*cos(q.x+q.y*.33+time*.91);
  float focus=min(abs(a-.32),abs(b+.53));
  return (1.-smoothstep(.0,.176,focus))*(.57+.43*sin(q.y*.21+q.x*.28+time*.27));
}
vec3 atmosphere(vec3 v){
  float y=max(v.y,0.),l=length(v-sun);
  vec3 horizon=mix(vec3(.806,.467,.371),vec3(.682,.554,.606),smoothstep(.02,1.11,l));
  vec3 c=mix(horizon,vec3(.388,.575,.776),smoothstep(.028,.362,y));
  c=mix(c,vec3(.119,.313,.586),smoothstep(.27,1.,y));
  c+=vec3(.29,.099,.043)*exp(-4.2*l)+vec3(.56,.355,.105)*exp(-25.*l);
  // Warm air close to the horizon, cooler blue above the inversion.
  c+=vec3(.03,.052,.044)*exp(-y*57.);
  return c;
}
// Project the original cloud band on the sky dome as a distant light source.
// Stop above the mountains. The horizon, ocean and land are entirely geometry.
vec3 sky(vec3 v){
  float h=dot(v,vec3(.08091,0.,-.99672));
  vec2 uv=vec2(.5,.558)+vec2(dot(v,vec3(.99672,0.,.08091))*.55,v.y*.978)/max(h,.01);
  float lo=.558+max(.003,(uv.x-.436)*.361+.009);
  float angular=smoothstep(.0,.19,min(uv.x,1.-uv.x))*smoothstep(.0,.13,1.-uv.y)*smoothstep(.1,.44,h);
  float valid=angular*smoothstep(lo,lo+mix(.022,.101,smoothstep(.41,.83,uv.x)),uv.y);
  vec3 source=texture2D(skyLight,uv).rgb;
  vec3 solar=vec3(.2,.18,.06)*exp(-length(v-sun)*92.);
  if(valid>.999)return source+solar;
  vec3 lit=atmosphere(v);
  vec2 q=v.xz/max(.075,.092+v.y);
  float veil=fb(q*vec2(.9,2.13)+.62*fb(q*1.4));
  lit=mix(lit,mix(vec3(1.,.68,.51),vec3(.57,.561,.661),smoothstep(.15,.74,v.y)),
    smoothstep(.435,.746,veil)*.67*smoothstep(.03,.16,v.y));
  lit+=vec3(.111,.056,.016)*n(q*vec2(.076,1.86))*smoothstep(.0,.036,v.y)*(1.-smoothstep(.04,.16,v.y));
  lit=mix(lit,vec3(.275,.487,.717),smoothstep(.25,.55,v.y)*(1.-smoothstep(.55,.82,v.y))*.66);
  return mix(lit,source,valid)+solar;
}
`;

export function skyDome(scene, uniforms) {
  const dome = new T.Mesh(
    new T.SphereGeometry(1200, 48, 24),
    new T.ShaderMaterial({
      uniforms,
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 ray;void main(){ray=position;
      gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);
      gl_Position.z=gl_Position.w;}`,
      fragmentShader:
        common +
        `varying vec3 ray;
    void main(){gl_FragColor=vec4(sky(normalize(ray))+.004*grain(gl_FragCoord.xy),1.);}`,
    })
  );
  dome.frustumCulled = false;
  dome.renderOrder = 9;
  scene.add(dome);
}

export const landVertex = `
attribute vec3 coast;
varying vec3 pos, norm, info;
void main(){
  pos=position; norm=normal;info=coast;
  gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
}`;

export const landFragment =
  common +
  `
uniform vec2 poolCenter,lagoonCenter;
uniform sampler2D sandMap,sandBump,rockMap,scrubMap,mirrorMap;
uniform mat4 mirrorVP;
uniform bool mirrorActive;
varying vec3 pos,norm,info;
void main(){
  vec2 p=pos.xz;
  float d=length(pos-cameraPosition);
  vec3 v=normalize(pos-cameraPosition);
  float cloud=fb(p*.76+17.), fleck=fb(p*5.4);
  vec2 uv=p*.32+vec2(cloud-.5,fleck-.5)*.027;
  vec3 albedo=texture2D(sandMap,uv).rgb;
  vec3 small=texture2D(sandBump,turn*uv*1.75).rgb*2.-1.;
  vec3 base=texture2D(sandBump,uv).rgb*2.-1.;
  vec3 macro=normalize(norm);
  float grainScale=mix(.049,1.16,smoothstep(2.4,9.7,info.x));
  grainScale*=.46+.54*smoothstep(8.,12.,info.x);
  vec3 N=normalize(macro+vec3(base.x,0.,-base.y)*grainScale*.96+vec3(small.x,0.,-small.y)*.26);
  float shadow=visibility(pos,macro);
  float sunlit=max(0.,dot(N,normalize(sun+vec3(0.,.18,0.))));
  vec3 ambient=vec3(.426,.379,.387)+vec3(.095,.073,.058)*cloud;
  vec3 s=(albedo*1.46+.263)*(ambient+vec3(.83,.503,.234)*shadow*sunlit);
  s+=vec3(.092,.067,.044)*shadow;
  s+=vec3(.042,.018,.012)*fleck*shadow;
  s*=.927+.145*fleck;
  vec3 bed=texture2D(scrubMap,p*.164).rgb;
  float grass=smoothstep(.08,.86,info.y+.67*(cloud-.55)+.62*(fleck-.5)+.92*(bed.g-.46));
  vec3 green=bed*vec3(.49,.63,.46)+vec3(.043,.061,.025);
  green*=.51+sunlit*.62*shadow+.49*cloud;
  vec3 cliff=texture2D(rockMap,(p+vec2(.45,.63)*pos.y)*.137).rgb;
  green=mix(green,cliff*(vec3(.34,.26,.193)+sunlit*vec3(.58,.348,.122)),smoothstep(.22,.79,1.-macro.y+.61*(fleck-.28))*smoothstep(4.,12.,pos.y));
  float coastalSlope=smoothstep(10.,35.,abs(p.x))*smoothstep(6.,17.,info.x);
  vec3 slopeRock=texture2D(rockMap,vec2(p.x*.31+p.y*.29,pos.y*.14-p.y*.083)).rgb;
  float strata=fb(vec2(p.x*.72+p.y*.22,p.y*.08+pos.y*.056))+dot(slopeRock,vec3(.32));
  float erosion=smoothstep(.96,1.34,strata+.22*(1.-macro.y)-.41*smoothstep(5.,10.,pos.y)*smoothstep(.08,.62,macro.y));
  vec3 headland=mix(bed*vec3(.31,.392,.292),slopeRock*vec3(.44,.411,.41),erosion);
  float cut=fb(vec2(p.x*.24+p.y*.31-pos.y*.42,pos.y*.07+.51*cloud));
  headland+=vec3(.35,.192,.052)*smoothstep(.48,.81,cut+.22*(fleck-.5))*sunlit;
  headland+=vec3(.379,.217,.109)*erosion*shadow*sunlit*strata;
  green=mix(green,headland,coastalSlope*.94);
  grass=max(grass,coastalSlope*smoothstep(2.,4.9,pos.y));
  s=mix(s,green,grass);
  // Contact and downwind shadows taper into the sandy trail.
  float contact=smoothstep(.01,.85,info.y+(.74*fleck+.26*cloud-.51)*.53);
  float lee=smoothstep(.06,.67,info.y-.45*macro.x+.31*(fleck-.61));
  s*=1.-.25*contact-.132*lee;
  vec3 coastFog=mix(vec3(.94,.681,.515),vec3(.487,.538,.642),smoothstep(.0,.146,pos.y/d));
  s=mix(s,coastFog,smoothstep(21.,124.,d)*(.33+.47*exp(-max(pos.y,0.)*.221)));
  float timber=smoothstep(4.5,10.9,pos.y+3.8*(cloud-.52))*smoothstep(.24,.79,macro.y);
  s=mix(s,marineAir(pos,d,mix(headland,vec3(.108,.193,.155)*(.62+fleck),timber)),smoothstep(1.8,6.4,pos.y)*smoothstep(19.,38.,abs(p.x)));
  // Wet sand stays reflective as the front withdraws. Break the sheen
  // along a delayed edge where the last wash soaked into the slope.
  float lastSwash=sin(.92*time+.84*sin(p.x*.26)-1.13);
  float wet=1.-smoothstep(2.98,6.44,info.x+cloud*1.18-.64-lastSwash*.39);
  float draining=(1.-smoothstep(.17,2.98,info.x))*(.55+.45*lastSwash);
  float inPool=(1.-smoothstep(2.2,4.4,length(p-poolCenter)))*(1.-smoothstep(.12,.23,pos.y));
  float inlet=1.-smoothstep(2.85,4.69,length((p-lagoonCenter)*vec2(1.,1.27)));
  inPool=max(inPool,inlet*(1.-smoothstep(.31,.46,pos.y)));
  wet=max(wet,inlet*.7);
  if(wet>.001){
    // Water drains down the face of the beach in shallow channels.
    // The faint high-water mark persists when the current wave retreats.
    float near=1.-smoothstep(3.,19.,d);
    vec2 runoff=vec2((p.x-.37*info.x)*19.+1.61*cloud+.38*fleck,info.x*3.71);
    float striae=fb(runoff);
    float flow=near*(striae-.5);
    vec2 relief=near*(small.xy*.019+base.xy*.027);
    vec3 rv=reflect(v,normalize(vec3((fleck-.5)*.009+.014*flow+relief.x,1.,(cloud-.5)*.011-relief.y)));
    vec3 refl=sky(normalize(vec3(rv.x,rv.y*.492,rv.z)));
    if(mirrorActive){
      vec4 proj=mirrorVP*vec4(pos,1.);
      vec2 tc=proj.xy/proj.w*.5+.5+vec2(.003,.006)*(vec2(cloud,fleck)-.48)+.038*relief+.002*flow;
      vec2 edge=min(tc,1.-tc);
      // The wet film blurs the reflected cliff more strongly along the
      // drainage channels. Filter premultiplied colour with the coverage.
      float streak=n(vec2(93.*p.y,11.*p.x)+.56*cloud+flow)-.5;
      tc+=vec2(.0021,.0033)*streak;
      vec2 spread=vec2(.0014,.0036)*(.78+.65*striae+.34*draining);
      vec4 mirror=.34*texture2D(mirrorMap,tc);
      mirror+=.165*(texture2D(mirrorMap,tc+spread)+texture2D(mirrorMap,tc-spread));
      spread*=vec2(-1.2,1.68);
      mirror+=.165*(texture2D(mirrorMap,tc+spread)+texture2D(mirrorMap,tc-spread));
      refl+=.83*(mirror.rgb-refl*mirror.a)*smoothstep(0.,.05,min(edge.x,edge.y));
    }
    float beam=exp(-abs(rv.x-sun.x)*18.)*smoothstep(.46,.93,-v.z);
    vec3 film=mix(s*vec3(.71,.654,.61),refl,.29+.65*pow(max(0.,1.-rv.y),1.36));
    film+=vec3(.892,.494,.138)*beam*(.55+fleck)*shadow;
    film=mix(film,vec3(.935,.457,.221),.237*shadow);
    float rivulet=fb(p*vec2(3.2,1.15)+vec2(1.2*fleck,1.37*cloud));
    film*=.948+.043*fleck+.051*rivulet;
    film+=vec3(.033,.018,.012)*draining*(.69+.48*striae);
    film+=vec3(.085,.05,.022)*smoothstep(.59,.91,rivulet)*draining;
    film+=vec3(.055,.028,.019)*smoothstep(.24,.76,fleck)*shadow;
    s=mix(s,film,wet);
    s+=vec3(.079,.048,.019)*draining*shadow*(.42+fleck);
    float receding=1.04*sin(.92*time+.84*sin(p.x*.26))+.32*sin(p.x*.87+time*.72);
    receding+=.112*sin(p.x*1.81-.42*time+receding)+.064*sin(p.x*3.9-.52*time)+.031*sin(8.61*p.x+1.22*time);
    float boundary=info.x-receding;
    float margin=info.x-1.38-.29*sin(p.x*.87+1.26)-.137*sin(p.x*1.82+cloud)+.136*fleck;
    float stain=exp(-abs(margin)*10.)+.52*exp(-abs(margin-.19-.11*cloud)*19.);
    s*=1.-.183*exp(-abs(boundary)*9.)-.151*stain*near*wet+.125*flow*wet;
    float glints=smoothstep(.58,.91,striae+.24*small.g+.14*base.r);
    s+=vec3(.187,.119,.068)*glints*near*shadow*wet*draining;
    s+=vec3(.089,.084,.078)*(small.x+.63*base.y)*near*wet;
    s+=.031*grain(p*238.)*(1.-smoothstep(1.,6.,d));
  }
  if(inPool>0.){
    vec3 gravel=bed*vec3(.293,.304,.174);
    gravel+=vec3(.141,.165,.073)*poolLight(pos.xz)*(.46+.61*fleck);
    s=mix(s,gravel,inPool);
  }
  s=mix(s,texture2D(rockMap,p*.27).rgb*vec3(.59,.52,.52)*(.77+.61*sunlit),info.z);
  gl_FragColor=vec4(haze(s,d),1.);
}`;
// All displacements are in metres. Near the beach the onshore side of the
// crest steepens. Two oblique swells give each breaker its own short life.
export const seaVertex = `
uniform float time;
#ifdef SPRAY
  attribute vec3 seed;
  varying float strength;
  uniform float focal;
#else
  uniform bool tide;
  attribute float depth;
#endif
varying vec3 pos,surf;
varying float swellPhase;
varying vec3 rollers;
float phaseAt(float x,float k,float t){
  return 1.82+k*.765+t*1.09+.55*sin(k*.256+x*.224-t*.26)+.16*cos(x*.58+.47*t)+.62*sin(x*.108+k*.264-t*.217)+.109*sin(x*.763-t*.65+.27*k);
}
void main(){
  vec2 p=position.xz;
  float t=time;
  float x=p.x;
  #ifdef SPRAY
    float life=fract(time*1.94+seed.x);
    float cycle=fract(.25+(position.y-.0235)*2.17-(1.82+1.09*t)/6.283185+(seed.y-.5)*.046);
    cycle+=step(.61,seed.z);
    float target=cycle*6.283185+1.82+t*1.09;
    float k=cycle*8.2133;
    for(int i=0;i<4;i++)k+=(target-phaseAt(x,k,t))*1.29;
    p.y-=k;
  #else
    float k=depth;
  #endif
  float phase=phaseAt(x,k,t);
  float runup=1.04*sin(.92*t+.84*sin(x*.26))+.32*sin(x*.87+t*.72);
  float scallop=.112*sin(x*1.81-.42*t+runup)+.064*sin(x*3.9-.52*t)+.031*sin(8.61*x+1.22*t);
  float swash=k+runup+scallop;
  float zone=smoothstep(1.2,5.7,k)*(1.-smoothstep(9.,24.,k));
  float peak=.5+.5*sin(phase);
  float group=.824+.19*sin(x*.439+k*.501+.33*t+2.63)+.105*sin(x*.974+k*.856+.71*t);
  // Each set has a different shoulder. A steep crest spills into a
  // thinner trailing wave as the bottom rises in the shallows.
  float set=.5+.5*sin(x*.215-k*.317-t*.753+.41*sin(x*.533+t*.421));
  float crest=pow(peak,3.67+1.23*set)*zone*group*(.89+.28*set);
  float wakePhase=phase-2.48+.18*cos(x*1.04+t*.719)-.21*sin(x*.47-k*.662);
  float wake=pow(.5+.5*sin(wakePhase),7.7)*smoothstep(.44,2.51,k)*(1.-smoothstep(5.,14.,k));
  wake*=.69+.44*sin(x*.47+t*.51+k*.58)+.17*sin(x*2.586-t*.82);
  float chopZone=.41+.33*sin(x*.515-t*.24+k*.66)+.16*sin(x*1.44+k*1.28+t*.41);
  float drift=.17*sin(x*2.57+t*1.87+k*1.43)+.11*cos(x*5.62+k*3.92+t*3.13);
  float breakZone=smoothstep(.195,.913,chopZone+drift+.133*sin(x*.743-k*.34+t*.485));
  float spill=smoothstep(.29,.91,peak+.29*cos(phase))*zone*breakZone;
  float whitecap=spill*(.5+.5*cos(phase-1.02))*(.72+.31*group)*(1.-.84*smoothstep(9.,17.,k));
  float chop=sin(p.y*1.34-.46*x-t*.96)*.024+sin(x*.7+p.y*.89-t*.87)*.033;
  float deep=smoothstep(10.,23.,k)*(1.-smoothstep(76.,174.,k));
  float h=chop*smoothstep(.1,4.,k)+.531*crest+.067*sin(phase)*zone;
  h+=deep*(.131*sin(phase*.69+.5*sin(.24*x+.32*t))+.081*sin(x*.15-p.y*.74+1.42*t)+.041*sin(1.61*p.y+x*.33+2.14*t));
  float fractal=sin(x*8.2+t*4.+k*3.76)*sin(x*17.-p.y*7.64+t*3.9)+sin(x*3.78+p.y*5.28-t*4.5)*.64;
  // A thick leading bead trails off into a much thinner sheet.
  float wash=1.-smoothstep(.012,.266,abs(swash-.092));
  float bore=pow(.5+.5*sin(phase*1.08+.19*sin(x*1.37+t)),4.)*(1.-smoothstep(2.,6.9,k))*smoothstep(.25,1.23,k);
  h=mix(-.078*k+.019+.017*max(0.,swash),h,smoothstep(.14,2.68,k));
  h+=bore*.129+wash*.05+wake*(.138+.036*fractal)+(.016*wash+.071*whitecap+.025*bore+.012*crest)*fractal;
  // Crest advances ahead of its base. Let the toe collapse first.
  float curl=crest*(.535-.182*breakZone+.168*cos(phase))*smoothstep(1.,4.,k);
  h+=.06*whitecap+.062*crest*max(0.,cos(phase));
  h+=whitecap*.051*sin(11.43*x-.47*t+2.17*k)*sin(5.9*k+1.61*t);
  #ifdef SPRAY
    // Invert the phase to launch droplets along a moving crest. Their
    // vertical travel follows gravity over a short 0.515 s lifetime.
    float flight=life*(1.-life)*1.302*seed.y*seed.y*(.51+1.04*whitecap);
    float mist=step(.814,seed.z);
    float gust=.55+.22*sin(x*1.16-t*1.7)+.23*sin(x*2.24+k*.97+t*.77);
    float lift=mist*gust*life;
    pos=vec3(x+life*(seed.x-.32)*.37+lift*.57,
       h+flight*(.71+.81*gust)-.106*life+.211*lift,
       p.y+curl+life*.41-.66*lift);
    strength=smoothstep(.08,.52,whitecap+.14*crest)*sin(life*3.14159)*smoothstep(1.,4.,k)*(1.-smoothstep(12.,16.4,k));
    strength*=mix(.89+.27*gust,.115+.162*gust,mist);
    float size=mix(.008+.026*seed.x,.101+.168*life,mist);
    gl_PointSize=clamp(focal*size/distance(pos,cameraPosition),.71,22.);
  #else
  pos=vec3(x,tide?position.y:h,p.y);
  if(!tide)pos.z+=curl;
  surf=vec3(swash,crest,k);
  rollers=vec3(whitecap,bore+.821*wake,deep);
  swellPhase=phase;
  #endif
  gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
}`;
export const seaFragment =
  common +
  `
varying vec3 pos,surf;
varying float swellPhase;
varying vec3 rollers;
uniform bool tide,mirrorActive;
uniform vec2 poolCenter;
// A short, fading packet of ripples spreading from a rock edge.
vec2 ringlet(vec2 p,float period,float start){
  float age=mod(time+start,period);
  float d=length(p);
  float w=d-.67*age;
  float envelope=smoothstep(0.,.2,age)*(1.-smoothstep(1.15,2.74,age));
  return p/max(.03,d)*cos(38.*w)*exp(-22.*w*w)*envelope;
}
uniform sampler2D cellsMap,reefMap;
uniform sampler2D mirrorMap;
uniform mat4 mirrorVP;
void main(){
  float d=length(pos-cameraPosition);
  vec3 v=normalize(pos-cameraPosition);
  vec2 p=pos.xz;float t=time;
  float depth=surf.z;
  vec2 q=p*vec2(.67,1.7);
  vec2 move=vec2(.075,-.5)*t;
  float a=fb(q+move);
  float b=fb(q*2.47+move*.89+a*2.);
  float c=n(q*7.1-move*.69+b);
  float detail=1.-smoothstep(10.,84.,d);
  float s=surf.x+.138*(b-.5)+.071*(c-.5)+.18*(a-.5);
  if(!tide && s<0.)discard;
  float breaking=surf.y;
  vec2 mapUV=(p+vec2(46.,102.))/128.;
  vec2 border=min(mapUV,1.-mapUV);
  float shoreDist=mix(3.,texture2D(reefMap,mapUV).r*2.657,smoothstep(0.,.014,min(border.x,border.y)));
  float eddy=(1.-smoothstep(.05,1.6,shoreDist))*(1.-smoothstep(29.,73.,d));
  float wind=(.63+.31*detail)*(1.-.42*smoothstep(.23,.84,breaking));
  float slope=cos(swellPhase)*(.085+1.37*breaking)*smoothstep(1.6,5.,depth)*(1.-smoothstep(19.,37.,depth));
  vec2 ripple=vec2((a-.49)*.153+(b-.49)*.114,(b-.5)*.31+(c-.5)*.109+(a-.49)*.19);
  slope+=rollers.z*(.069*cos(.69*swellPhase+.5*sin(.24*p.x+.32*t))+.061*cos(p.x*.15-p.y*.74+1.42*t)-.066*cos(1.61*p.y+p.x*.33+2.14*t));
  ripple+=vec2(.041,.146)*rollers.z*(n(p*vec2(.64,1.86)+.5*vec2(b,a)+.47*t)-.48);
  vec2 tilt=vec2(.38+.0114*p.x+.0156*max(0.,p.x-10.)+.192*exp(-abs(p.x)*.12),1.)*slope+ripple*wind;
  vec3 N=normalize(vec3(tilt.x,1.,tilt.y));
  if(tide){
    vec2 capillary=ripple*vec2(.252,.138);
    if(pos.y<.26){
      vec2 pool=p-poolCenter;
      capillary+=.012*(ringlet(pool-vec2(1.46,.31),4.57,.6)
              +ringlet(pool-vec2(-1.69,-.73),3.27,2.04)
              +ringlet(pool-vec2(.73,-1.48),5.61,.79));
      capillary+=vec2(.007,.009)*sin(p.yx*vec2(18.,24.)+b*5.+t*vec2(1.6,-1.3))*(.22+.71*eddy);
    }
    N=normalize(vec3(capillary.x,1.,capillary.y));
  }
  // The reef distance gradient points away from each rock, including
  // its sheltered side. Approach and rebound travel in opposite directions.
  float rebound=0.;
  vec2 offshoreNormal=vec2(0.);
  if(eddy>.001){
    vec2 e=vec2(1.5/1024.,0.);
    vec2 gradient=vec2(texture2D(reefMap,mapUV+e).r-texture2D(reefMap,mapUV-e).r,
                       texture2D(reefMap,mapUV+e.yx).r-texture2D(reefMap,mapUV-e.yx).r);
    offshoreNormal=gradient/max(.034,length(gradient));
    rebound=sin(shoreDist*14.7-t*3.51+2.1*a)*(.68+.32*sin(7.4*shoreDist+3.23*t+b));
    vec2 chop=offshoreNormal*rebound*.113+vec2(.034*(b-.42),.022*(c-.49));
    N=normalize(N+vec3(chop.x,0.,chop.y)*eddy*(tide?.076:1.));
  }
  vec3 r=reflect(v,N);
  float f=clamp(1.-dot(-v,N),0.,1.);
  float fresnel=.09+.49*pow(f,4.);
  float offshore=smoothstep(4.,51.,depth);
  vec3 body=mix(vec3(.132,.234,.267),vec3(.107,.161,.206),offshore);
  body+=vec3(.027,.108,.055)*breaking+vec3(.034,.018,.002)*sin(swellPhase)*(.56-.49*offshore);
  // Cross-sea patches scatter the distant swell into short runs.
  float shoal=n(vec2(.142*p.x+.044*p.y,.43*p.y)+3.*b+.095*t);
  body+=vec3(.11,.139,.141)*offshore*(shoal-.47);
  vec3 skyRefl=sky(normalize(vec3(r.x,max(r.y,.004)*(tide?(pos.y>.26?1.53:.296):1.),r.z)));
  if(!tide) skyRefl=mix(skyRefl, vec3(.657,.662,.721),.33+.27*offshore);
  if(tide && pos.y>.26) skyRefl=mix(skyRefl, vec3(.6,.747,.776),.4);
  if(tide && pos.y<.26){
    float glow=exp(-abs(r.x-sun.x)*3.81);
    skyRefl=mix(skyRefl,vec3(.978,.575,.326),.05+glow*.093);
    skyRefl+=vec3(.25,.158,.082)*glow*(.39+.72*a);
  }
  if (mirrorActive && tide){
    vec4 proj=mirrorVP*vec4(pos,1.);
    vec2 tex=proj.xy/proj.w*.5+.5;
    tex+=N.xz*(tide?vec2(.32,.63):vec2(.042,.114));
    vec2 edge=min(tex,1.-tex);
    vec4 cliff=texture2D(mirrorMap,tex);
    skyRefl=mix(skyRefl,cliff.rgb,cliff.a*smoothstep(.0,.035,min(edge.x,edge.y)));
    body=mix(vec3(.089,.123,.133),body,.06);
  }
  vec3 water=mix(body,skyRefl,tide?.91:fresnel*.87);
  water+=vec3(.108,.121,.134)*(a*1.2+b*.83-.96)*(tide?.25:1.);
  float patchiness=.63*b+.37*c;
  float stripe=exp(-abs(v.x-sun.x)*31.)*smoothstep(.2,.87,-v.z);
  float glint=length((r-sun)*vec3(1.,.65,1.));
  float spark=.47*exp(-23.*glint)+1.59*exp(-137.*glint);
  float spec=(spark+stripe*(.17+.57*patchiness+.51*smoothstep(.54,.79,patchiness)))*(1.-smoothstep(.3,.83,-v.y));
  if(!tide){
    // Beyond the surf zone neither the foam field nor the run-up can reach
    // this fragment. Keep just the offshore glitter and atmospheric fade.
    if(depth>24. && eddy<.001){
      water+=vec3(1.,.547,.205)*spec*(.74+.62*b);
      water+=vec3(.276,.104,.037)*exp(-abs(v.x-sun.x)*10.)*max(0.,-v.z)*(.44+.57*b);
      water=mix(water,vec3(.482,.417,.449),smoothstep(30.,241.,d)*.76);
      water=mix(water,vec3(.84,.572,.481),.46*smoothstep(143.,710.,d));
      water+=stripe*vec3(.23,.088,.026)*smoothstep(29.,84.,d)*(.58+.65*c);
      gl_FragColor=vec4(water,1.);
      return;
    }
    // Wind-stretched strings surround larger trapped pockets of water.
    // Carry the lather with the wave, then let it spread across the sand.
    vec2 washUV=vec2(p.x*1.91+.19*p.y,depth*3.66+sin(.92*t+.84*sin(p.x*.26))*1.8);
    vec2 frothUV=vec2(p.x*2.03,swellPhase*4.32);
    float bowl=mix(fb(washUV+vec2(b,a)),fb(frothUV+vec2(b*1.63+t*.154,a*2.44)),smoothstep(.41,4.92,depth));
    vec2 drift=frothUV+vec2(a,b)*1.8+vec2(c,bowl)*.66;
    float lace=n(drift*3.46+vec2(.21,-.73)*t);
    float bubbles=n(drift*11.9+lace*2.+t*.57);
    // At walking distance, preserve round air pockets instead of
    // stretching the entire foam texture along the direction of travel.
    vec2 fizzUV=vec2(p.x,depth+pos.y*.69)*vec2(17.,13.)+vec2(-.41,4.34)*t;
    vec2 cells=fizzUV+vec2(.43*b,.27*a)+bowl;
    float spume=n(cells*2.47+vec2(.09,1.1)*t);
    float bead=n(cells+.51*lace);
    float cloud=.47*bowl+.19*lace+.12*bubbles+.09*spume+.13*bead;
    float strand=1.-smoothstep(.009,.069,abs(cloud-.522));
    float pocket=smoothstep(.338,.56,cloud+.21*(b-.5));
    float edge=1.-smoothstep(.058,.219+.169*(b-.42),s);
    float broken=rollers.x;
    float bore=rollers.y;
    float tail=1.-smoothstep(.085,2.93,s+.74*(a-.5));
    float trails=tail*(.45*pocket+.48*strand)*(1.-.41*b);
    float crest=smoothstep(.27,.96,broken+1.36*(cloud-.477)+.51*(a-.5)+.24*(c-.5))*smoothstep(.003,.224,broken);
    float inner=smoothstep(.23,.58,bore*.65+tail*.12+1.32*(cloud-.46)+.1*c)*smoothstep(.0,.29,bore+tail);
    float veil=pow(max(0.,breaking),3.1)*smoothstep(.51,.72,cloud+.14*c)*.32;
    float streaks=smoothstep(.41,.71,cloud+.29*(b-.44)+.17*lace)*.32*(1.-smoothstep(4.,10.,depth));
    float foam=max(max(edge,trails),max(crest,inner))+veil+streaks;
    foam+=.34*strand*smoothstep(.17,.56,breaking)*(.22+.89*broken);
    // Cells are carried in both the swash and the breaking crest frames.
    // Blend the two fields, never interpolate texture coordinates over time.
    vec2 surge=vec2(p.x+.136*a,surf.x*.86+.18*b);
    vec2 roller=vec2(p.x+.11*b,swellPhase*1.22+.125*a);
    vec2 distortion=(vec2(bowl,bead)-.5)*.096+vec2(.012,-.023)*t;
    vec3 fronts=texture2D(cellsMap,surge*vec2(.47,.58)+distortion).rgb;
    vec3 plumes=texture2D(cellsMap,roller*vec2(.45,.68)-distortion).rgb;
    vec3 film=mix(fronts,plumes,smoothstep(.32,2.5,depth));
    vec3 small=texture2D(cellsMap,turn*(surge*2.15)+distortion*1.4).rgb;
    float patches=smoothstep(.31,.76,.47*bowl+.24*a+.29*b);
    float lacework=(.48*film.r+.24*small.r+.26*film.b+.27*small.g)*(.38+patches);
    float retreat=.5-.5*cos(.92*t+.84*sin(p.x*.26));
    float spent=(1.-smoothstep(.1,3.24,s))*(.24+.57*retreat);
    float bubblesLeft=spent*lacework;
    // A continuous, bright front breaks open into patches of thin film.
    float intact=smoothstep(.02,.33,s)*detail;
    float holes=(1.-smoothstep(.36,.84,film.g))*smoothstep(.17,.56,patches+.3*bead);
    float window=smoothstep(.07,.43,1.-pocket+.32*holes);
    foam*=1.-intact*(.37*holes+.33*window);
    foam+=.22*film.r*intact*(tail+inner);
    float impact=smoothstep(-.51,.77,sin(swellPhase-1.7*shoreDist-.71+b));
    float exposed=.54+.46*max(0.,-offshoreNormal.y);
    float boil=eddy*exposed*(.29+.56*patches+.32*rebound)*(.29+.62*breaking+.49*bore+.34*impact);
    foam=max(foam*.85,bubblesLeft)+boil*(.56+.51*lacework);
    foam+=smoothstep(.08,.65,broken)*(.14+.27*film.b)+.41*lacework*inner;
    foam=mix(foam,foam*(.32+.76*film.g+.34*small.b),detail*.87);
    // Sliding islands of pale foam float over a sheer film. Their dark
    // lower edges stay attached as the front runs up and retreats.
    vec3 islands=texture2D(cellsMap,surge*vec2(.118,.142)+.54*distortion).rgb;
    float laceAge=smoothstep(.17,.83,retreat+.23*(bowl-.5));
    float web=smoothstep(.365,.77,.52*islands.b+.33*film.b+.36*cloud+.24*small.r);
    float patchesOpen=smoothstep(.39,.63,.39*bowl+.28*a+.21*islands.g+.17*film.b);
    foam*=1.-spent*(.77-.57*patchesOpen);
    foam+=.91*web*tail*(.8+.36*laceAge);
    float membrane=smoothstep(.34,.71,.46*islands.g+.29*film.g+.27*cloud);
    foam*=1.-.69*(1.-membrane)*tail;
    float lip=sin(swellPhase)+.24*cos(swellPhase);
    float head=smoothstep(.16,.51,broken+.21*(cloud-.45)+.13*(b-.5));
    float froth=head*smoothstep(.11,.7,lip+.37*(cloud-.45));
    foam=max(foam,froth*(.791+.45*cloud));
    foam=max(foam,edge*(.73+.29*small.b));
    float air=1.-smoothstep(.082,.24,bead+.36*(spume-.5));
    foam*=1.-.58*air*(1.-smoothstep(3.,13.,d));
    // Long ropes of spent wash overlap the new front. The first
    // catches the sun along its raised edge. The second decays into cells.
    float strandDist=s-.81-.49*sin(p.x*1.19+t*.55)-.33*sin(p.x*2.71-t*.91)-.29*a-.226*b;
    float ropes=exp(-abs(strandDist)*6.4)+.68*exp(-abs(strandDist-1.08-.48*bowl)*4.5);
    float wisps=ropes*smoothstep(.22,.62,cloud+.21*film.r)*(.45+.66*membrane);
    foam=max(foam,.98*wisps+.29*web*tail);
    // A broken second white line trails each passing crest. Fingers from
    // the wake spread in a fan, letting water show through between them.
    float trace=smoothstep(.17,.8,bore+.39*(bowl-.46)+.16*(film.g-.48));
    float fans=smoothstep(.26,.69,a-.09*sin(15.*p.x+1.2*bowl+3.4*depth)+.135*film.r);
    float remnant=trace*(.54+.47*fans)*(.24+.96*film.g+.77*film.r);
    foam=max(foam,remnant);
    float effervesce=exp(-abs(s-.29-.187*b-.224*a)*6.)*pocket;
    foam=max(foam,effervesce*(.7+.69*lacework));
    float sheets=1.-smoothstep(.62,5.67,s+.87*(b-.42));
    vec3 wet=skyRefl;
    if(sheets>0.)wet=mix(vec3(.446,.288,.25),sky(normalize(vec3(r.x,max(r.y,.02)*.64,r.z))),.69);
    wet=mix(wet,vec3(.948,.455,.207),.21+.12*b);
    water=mix(water,wet,(.84+.078*b)*sheets);
    water+=vec3(.138,.074,.032)*(a-.48)*sheets;
    // Green transmission under the lip, dark blue where the crest blocks
    // direct light. Breakers stand out against a shaded trough.
    float transmit=pow(clamp(dot(v,sun)*.82+.18,0.,1.),3.5);
    float rim=smoothstep(.13,.89,breaking+.24*(a-.46))*transmit;
    // Backlit striations refract the gold light through a thinning lip.
    float arch=pow(max(0.,sin(swellPhase)),2.);
    vec2 stream=vec2(4.3*p.x-.86*cos(swellPhase)+.33*b,swellPhase*1.48+.34*a);
    float caustic=fb(stream+vec2(.08,-.41)*t);
    float edgeLight=smoothstep(.77,1.04,arch+.146*(b-.53)+.21*(caustic-.5));
    float windowLight=transmit*smoothstep(.13,.69,breaking)*(.52+.76*caustic);
    vec3 glass=mix(vec3(.101,.243,.217),vec3(.273,.505,.382),edgeLight*.51+caustic*.34);
    glass+=vec3(.196,.147,.067)*pow(edgeLight,2.)*smoothstep(.34,.79,caustic+.17*cloud);
    glass+=vec3(.092,.178,.126)*smoothstep(.38,.75,caustic)*cos(swellPhase);
    float hollow=max(0.,cos(swellPhase))*smoothstep(.096,.39,breaking);
    glass*=vec3(.76,.93,.88)*(1.-hollow*.31);
    glass+=vec3(.082,.079,.045)*edgeLight*(.43+.71*caustic);
    water=mix(water,glass,clamp(windowLight*1.45,0.,.956));
    // Fine golden seam from forward scattering near the crest.
    float crestEdge=exp(-abs(cos(swellPhase)-.06+.114*(a-.53)+.17*(c-.51))*16.);
    water+=vec3(.502,.343,.129)*crestEdge*transmit*smoothstep(.31,.63,breaking)*(.39+.76*lacework);
    float tracer=smoothstep(.77,.99,arch+.18*(c-.48))*smoothstep(.36,.76,breaking);
    water+=vec3(.212,.115,.056)*tracer*transmit*smoothstep(.32,.76,b);
    float shaft=smoothstep(.15,.57,breaking)*transmit*(1.-smoothstep(.14,.52,broken));
    float curl=fb(stream*vec2(1.6,.87)+vec2(1.91*arch+.6*a,1.2*b-.63*t));
    water+=vec3(.134,.157,.103)*shaft*smoothstep(.46,.82,curl+.27*(caustic-.4));
    foam*=1.-.82*shaft;
    water+=vec3(.057,.084,.093)*(a+b+c-1.39)*smoothstep(.0,.35,breaking);
    water*=1.-.26*smoothstep(.06,.7,cos(swellPhase))*(1.-foam)*smoothstep(.0,.41,broken+bore);
    float sparkle=smoothstep(.55,.88,cloud+.36*bubbles);
    float farWater=smoothstep(16.,24.,depth);
    vec3 sunlight=vec3(1.,.547,.205)*spec*mix(.43+.53*b+.77*sparkle,.74+.62*b,farWater);
    sunlight+=vec3(.276,.104,.037)*exp(-abs(v.x-sun.x)*10.)*max(0.,-v.z)*(.44+.57*mix(cloud,b,farWater));
    sunlight*=1.-windowLight*.52;
    water+=sunlight;
    float frothLight=clamp(.18+1.15*(cloud-.43)+.19*lace+.065*bubbles+.056*rim+.19*b+.32*(a-.48),0.,1.);
    float sunEdge=smoothstep(.61,1.,lip+.24*(lace-.49))*smoothstep(.23,.83,breaking);
    float beadLight=smoothstep(.02,.114,s)*(1.-smoothstep(.11,.29,s));
    vec3 foamTint=mix(vec3(.339,.331,.392),vec3(.838,.706,.672),frothLight);
    foamTint+=vec3(.42,.23,.108)*(beadLight*.86+sunEdge*.86+web*.27)*(.31+.69*transmit);
    foamTint+=vec3(.059,.063,.092)*froth;
    float lee=1.-smoothstep(.43,.93,lip+.31*(cloud-.5));
    foamTint*=1.-.214*lee*froth;
    foamTint+=vec3(.187,.089,.021)*smoothstep(.54,.78,cloud+.29*islands.b)*tail;
    foamTint+=vec3(.148,.104,.074)*smoothstep(.58,.91,cloud+.24*bubbles);
    foamTint+=vec3(.099,.081,.053)*smoothstep(.4,1.,broken)*rim;
    float frothRelief=detail*(.133*(film.r-.26)+.084*(small.g-.61)+.103*(spume-.5));
    foamTint+=vec3(.11,.083,.069)*smoothstep(.28,.56,inner)*film.b;
    water*=1.-.144*eddy-.186*smoothstep(.18,.68,foam)*detail;
    water*=1.-.27*froth-.17*edge-.18*wisps;
    foamTint*=.77+.23*smoothstep(.003,.056,s);
    water+=vec3(.088,.12,.095)*smoothstep(.06,.33,breaking)*(1.-smoothstep(.22,.55,foam))*film.b;
    // The offshore filaments break into strings. A thin illuminated
    // lip stays bright above the denser, cool side of the breaker.
    float lipLight=smoothstep(.51,.91,breaking+.24*(cloud-.45))*transmit;
    float curling=smoothstep(.07,.5,broken)*smoothstep(.08,.74,foam);
    foamTint*=1.-.19*curling*(1.-lipLight);
    foamTint+=vec3(.164,.089,.018)*lipLight*cloud;
    foamTint+=vec3(.23,.155,.114)*wisps;
    float whiteWater=smoothstep(.1,.35,breaking)*smoothstep(.29,.61,broken)*(.37+.62*cloud);
    foamTint+=vec3(.122,.096,.089)*whiteWater;
    float spindrift=smoothstep(.69,.983,arch+.086*(c-.44)+.091*(caustic-.43))
      *smoothstep(.24,.711,breaking)*smoothstep(.016,.38,broken);
    foamTint+=vec3(.277,.205,.143)*spindrift*(.33+film.r);
    foamTint+=vec3(.103,.095,.094)*remnant*(.33+.86*film.b);
    water*=1.-.23*hollow*(1.-spindrift);
    water+=vec3(.48,.286,.136)*spindrift*smoothstep(.37,.76,a+.32*lace);
    foam=max(foam,spindrift*(.36+.61*film.r+.49*cloud));
    water+=vec3(.172,.106,.041)*lipLight*edgeLight*smoothstep(.4,.69,curl);
    float opacity=clamp(foam*(1.-.12*smoothstep(2.,6.,depth)),0.,1.);
    // Carry the finest bubbles with the swash, in metres. Only the
    // broader eddies distort them. Small cells drift over the larger film.
    // Offset two bands of bubbles by a slowly advected current. Larger
    // openings merge as the film thins and the spent wash drains seaward.
    vec2 tideUV=vec2(p.x+.091*bowl,surf.x*.9+.12*bowl);
    vec2 flow=vec2(a-.45,bowl-.48)*.17+vec2(.022,-.041)*t;
    vec2 pores=tideUV+flow;
    vec2 fan=turn*(tideUV*.93+vec2(.027,-.052)*t)+.16*vec2(cloud,a);
    vec4 skein=texture2D(cellsMap,fan*.428);
    float slits=smoothstep(.43,.77,.51*skein.g+.25*film.r+.56*patchesOpen);
    float thinning=intact*tail*(.14+.74*retreat);
    opacity*=1.-thinning*(.66-.6*slits);
    opacity+=thinning*.32*skein.r;
    // A broken collar of fresh froth spreads briefly after a wave strikes.
    float collar=abs(shoreDist-.08-.42*impact*exposed-.15*(a-.4)-.095*rebound);
    float surgeFoam=eddy*(1.-smoothstep(.021,.209,collar))*(.33+.57*impact);
    opacity=max(opacity,surgeFoam*(.19+1.08*skein.r+.63*film.g));
    foamTint+=vec3(.165,.115,.061)*surgeFoam;
    water*=1.-.186*surgeFoam;
    vec2 slopeUV=vec2(p.x+.13*a,surf.x+.062*b);
    float pits=texture2D(cellsMap,slopeUV*1.34+vec2(.02,.031)*t).a-.525;
    float pearl=texture2D(cellsMap,turn*pores*2.36).a-.525;
    float close=1.-smoothstep(3.6,11.,d);
    float capillary=close*smoothstep(.06,.49,opacity)*(.21+.79*sheets);
    float porosity=clamp(.73*pits+1.03*pearl+.48*(skein.a-.525),-.48,.49);
    float fringe=exp(-abs(s-.123)*7.9);
    opacity=clamp(opacity+porosity*capillary*.94+.53*close*fringe*pearl,0.,1.);
    foamTint+=vec3(.64,.58,.52)*capillary*porosity;
    foamTint+=vec3(.33,.27,.19)*capillary*max(0.,pearl);
    vec3 frothColor=foamTint+sunlight*.20+frothRelief*.81;
    // Retain the subtle blue shadow inside the foam below a sunlit rim.
    frothColor-=vec3(.107,.069,.019)*capillary*(1.-slits)*(.48+.52*retreat);
    frothColor-=.48*max(vec3(0.),frothColor-.903);
    water=mix(water,frothColor,opacity);
    water+=vec3(.155,.055,.011)*sheets*max(0.,.4+v.y)*.7;
    water=mix(water,vec3(.482,.417,.449),smoothstep(30.,241.,d)*.76);
    water=mix(water,vec3(.84,.572,.481),.46*smoothstep(143.,710.,d));
    water=mix(water,vec3(.804,.615,.581),smoothstep(30.,122.,d)*.46*(1.-smoothstep(1.,23.,depth)));
    water+=stripe*vec3(.23,.088,.026)*smoothstep(29.,84.,d)*(.58+.65*c);
  }else {
    water+=vec3(.78,.41,.147)*spec;
    water*=1.-eddy*.22;
    if(pos.y<.26){
      vec2 scum=p+vec2(b,c)*.045+.027*vec2(cos(t*.51),sin(t*.78));
      float foamLine=1.-smoothstep(.012,.113,abs(shoreDist-.079-.109*(b-.41)-.042*rebound));
      float pockets=smoothstep(.48,.83,fb(scum*7.4)+.32*(a-.34));
      float flecks=texture2D(cellsMap,scum*.88).b;
      water+=vec3(.54,.515,.394)*foamLine*pockets*smoothstep(.42,.87,flecks);
    }
    water+=vec3(.28,.29,.265)*eddy*smoothstep(.58,.85,b+.2*rebound)*exp(-shoreDist*6.);
  }
  float transparency=tide?mix(.182,.86,smoothstep(.124,.604,f))+.047*b:1.;
  gl_FragColor=vec4(water,transparency);
}`;
