import * as T from './vendor/three.module.min.js';
import { furnish, roundedBlock } from './interior.js';
import { workshop, fitOut, ENAMEL, TIRE, CHROME, TINTED } from './workshop.js';
import { roomAtlas } from './atlas.js';
import { common } from './light.js';
import { PI, floorY, randomStream } from './land.js';

// All room coordinates share a single floor datum. Merge static geometry to
// draw the whole house in two calls, independent of the number of furnishings.
const wall = 0xbba68b,
  oak = 0xc58958,
  walnut = 0x815337,
  dark = 0x242932;
const steel = 0xb7c2c0,
  cream = 0xffebc7,
  glow = 0xffce80,
  leather = 0x634634;
const WOOD = 1,
  LAMP = 2,
  FLOOR = 3,
  GLASS = 4,
  TV = 5,
  POOL = 6,
  FABRIC = 7,
  ROCK = 8,
  BRASS = 9,
  RUG = 10,
  LEAF = 11,
  PLASTER = 12,
  SHADE = 13;
function batch(scene, uniforms, glass) {
  const pos = [],
    norm = [],
    data = [],
    shade = [],
    indices = [];
  const m = new T.Matrix4(),
    v = new T.Vector3(),
    q = new T.Quaternion(),
    s = new T.Vector3(),
    n = new T.Matrix3();
  const attrs = {};
  const atlas = glass ? null : roomAtlas();
  let pivot = null;
  function around(x, z, angle, build) {
    const shift = new T.Matrix4().makeTranslation(x, 0, z);
    pivot = shift
      .multiply(new T.Matrix4().makeRotationY(angle))
      .multiply(new T.Matrix4().makeTranslation(-x, 0, -z));
    build();
    pivot = null;
  }
  function part(geo, x, y, z, w, h, d, color, type = 0, rot = [0, 0, 0]) {
    const [r, g, b] = [(color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255];
    const a = geo.attributes.position,
      start = pos.length / 3;
    atlas?.add(geo, start, w, h, d, y);
    if (rot.isQuaternion) q.copy(rot);
    else q.setFromEuler(new T.Euler(...rot));
    m.compose(v.set(x, floorY + y, z), q, s.set(w, h, d));
    if (pivot) m.premultiply(pivot);
    n.getNormalMatrix(m);
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i).applyMatrix4(m);
      pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(geo.attributes.normal, i).applyNormalMatrix(n);
      norm.push(v.x, v.y, v.z);
      data.push(r, g, b);
      shade.push(type);
    }
    if (geo.index) for (const i of geo.index.array) indices.push(start + i);
    else for (let i = 0; i < a.count; i++) indices.push(start + i);
  }
  function finish() {
    const g = new T.BufferGeometry();
    for (const [key, array] of Object.entries({ position: pos, normal: norm, tint: data, surface: shade })) {
      attrs[key] = new T.Float32BufferAttribute(array, key === 'surface' ? 1 : 3);
      g.setAttribute(key, attrs[key]);
    }
    g.setIndex(indices);
    if (atlas) g.setAttribute('radianceUV', atlas.pack(pos.length / 3));
    const mesh = new T.Mesh(
      g,
      new T.ShaderMaterial({
        uniforms,
        transparent: glass,
        depthWrite: !glass,
        vertexShader: `
        attribute vec2 radianceUV;
        varying vec2 lightUV;
        attribute float surface; attribute vec3 tint;
        varying vec3 pos,norm,albedo; varying float kind;
        void main(){
          lightUV=radianceUV;
          pos=position;norm=normal;albedo=tint;kind=surface;
          gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
        }`,
        fragmentShader:
          common +
          `
        uniform sampler2D roomLight,woodMap,woodBump,rockMap;
        varying vec2 lightUV;
        // Analytic highlights remain view-dependent over the baked diffuse pass.
        float highlight(vec3 ref,vec3 delta,float power){
          return pow(max(0.,dot(ref,normalize(delta))),power)/(1.+.25*dot(delta,delta));
        }
        varying vec3 pos,norm,albedo;varying float kind;
        // Project the three ceiling emitters and the illuminated bench onto
        // the reflected ray. Broader lobes conserve less peak intensity.
        vec3 studioReflection(vec3 origin, vec3 ray, float blur){
          vec2 lamp=origin.xz+ray.xz*(3.30-origin.y)/max(.05,ray.y);
          float delta=min(abs(lamp.y-44.2),min(abs(lamp.y-41.2),abs(lamp.y-47.6)));
          float ceiling=smoothstep(.0,.12,ray.y)*smoothstep(.31,1.35,abs(lamp.x))*(1.-smoothstep(14.1,15.2,abs(lamp.x)));
          float spread=blur+.081+min(.114,.27*fwidth(delta));
          float strip=ceiling*exp(-pow(delta/spread,2.));
          float bloom=ceiling*exp(-delta/(.47+blur));
          vec2 wall=origin.xy+ray.xy*(48.25-origin.z)/max(.06,ray.z);
          float rear=smoothstep(.08,.27,ray.z)*smoothstep(2.2,2.89,wall.x)*(1.-smoothstep(14.9,15.8,wall.x));
          float cabinet=exp(-abs(wall.y-2.16)/(.06+blur));
          float bench=exp(-abs(wall.y-1.56)/(.56+blur));
          float cold=pow(max(0.,-ray.z),4.)*(1.-smoothstep(.15,.57,abs(ray.y)));
          vec3 env=mix(vec3(.129,.117,.121),vec3(.034,.037,.042),smoothstep(-.41,-.04,ray.y));
          env+=vec3(.168,.174,.206)*smoothstep(.16,.81,ray.y);
          env+=vec3(.37,.399,.464)*cold+vec3(.172,.156,.121)*pow(abs(ray.x),11.);
          env+=vec3(1.,.915,.807)*(.19*bloom+1.24*strip/(1.+5.*blur));
          env+=rear*vec3(.929,.587,.269)*(.89*cabinet+.23*bench);
          return env;
        }
        void main(){
          vec3 v=normalize(pos-cameraPosition),nor=normalize(norm);
          vec3 ref=reflect(v,nor);
          float y=pos.y-${floorY.toFixed(2)};
          float d=length(pos-cameraPosition);
          float sunlit=visibility(pos,nor);
          float outdoor=1.-smoothstep(30.,39.,pos.z);
          vec3 m=vec3(pos.x,y,pos.z);
          vec3 irradiance=texture2D(roomLight,lightUV).rgb*2.;
          // A small skylight floor keeps turned edges and thin fabric legible.
          vec3 fill=vec3(.122,.125,.152)+outdoor*vec3(.068,.071,.083);
          vec3 diffuse=fill+vec3(1.111,1.146,1.218)*irradiance/(1.+.202*irradiance);
          // Blue fill from the open facade and varying warm reflected light.
          diffuse+=vec3(.011,.025,.051)*max(0.,-nor.z)*smoothstep(32.,35.,pos.z)*(1.-smoothstep(39.,41.,pos.z));
          vec3 desk=vec3(2.065,1.24,33.91)-m;
          vec3 pendant=vec3(-2.81,2.31,34.)-m;
          vec3 hearth=vec3(3.29,.56,39.02)-m;
          float fire=.87+.073*sin(time*5.37)+.049*sin(time*11.71);
          diffuse+=vec3(.42,.134,.039)*fire*exp(-2.3*length(hearth*vec3(.49,1.,1.)));
          vec3 base=albedo;
          vec2 p=vec2(pos.x+pos.z*.14,pos.z+pos.y);
          bool wood=abs(kind-1.)<.25||abs(kind-3.)<.25;
          float varnish=0.;
          if(wood){
            vec2 grainUV=abs(nor.x)>.9?pos.zy:abs(nor.z)>.9?pos.xy:pos.xz;
            bool upright=abs(nor.y)<.5&&y>.12&&y<3.38;
            if(upright) grainUV=grainUV.yx;
            // Each board has a continuous, independent cut. The end joints
            // use the same address as the albedo, grain and varnish.
            float course=floor(pos.z*4.92);
            float end=pos.x*.315+.61*course;
            vec2 board=vec2(course,floor(end+.5));
            float lot=n(board);
            vec2 offset=abs(kind-3.)<.25?vec2(lot,n(board+vec2(7.,83.))):vec2(0.);
            vec2 st=grainUV*vec2(.274,.396)+offset;
            vec3 sampleWood=texture2D(woodMap,st).rgb;
            vec2 tilt=texture2D(woodBump,st).rg*2.-1.;
            // Keep the tangent frame aligned with the grain, even where
            // the boards run vertically on the bookcase returns.
            if(upright) tilt=tilt.yx;
            vec3 slope=abs(nor.x)>.9?vec3(0.,tilt.y,tilt.x):abs(nor.z)>.9?vec3(tilt,0.):vec3(tilt.x,0.,tilt.y);
            varnish=smoothstep(.17,.64,sampleWood.r);
            ref=reflect(v,normalize(nor+slope*.19));
            float cut=fb(grainUV*vec2(1.23,19.42)+offset*11.);
            base=mix(albedo,vec3(.161,.146,.128)+sampleWood*vec3(.774,.913,.932),.69);
            base*=.866+.266*cut;
            base=mix(base,vec3(dot(base,vec3(.293,.514,.193))),.129);
            base*=.89+.147*varnish;
            if(abs(kind-3.)<.25){
              float planks=pos.z*4.92;
              float joint=min(fract(planks),1.-fract(planks));
              float seam=abs(fract(end)-.5);
              float border=(1.-smoothstep(.001,.005,joint*.21))*.53+(1.-smoothstep(.0003,.0024,seam))*.74;
              border*=1.-smoothstep(.035,.175,fwidth(pos.z));
              base+=vec3(.042,.033,.025)*exp(-113.*joint)*varnish;
              base*=.794+.216*lot-.31*border;
              varnish*=.31+.53*lot;
              base*=vec3(.936,1.003,1.112);
            }
          }
          vec2 uv=abs(nor.x)>.7?pos.zy:abs(nor.z)>.7?pos.xy:pos.xz;
          if(abs(kind-7.)<.25||abs(kind-10.)<.25||abs(kind-13.)<.25){
            float nap=(grain(uv*146.)*.128+.12*(fb(uv*43.)-.5))*(1.-smoothstep(1.,6.,d))+.071*fb(uv*13.)+.066;
            vec2 threads=sin(uv*321.);
            base*=.824+nap+.023*threads.x*threads.y*(1.-smoothstep(1.,5.,d));
            // Oblique threads fade to the average colour once below a pixel.
            float grazing=clamp(1.-abs(dot(nor,v)),0.,1.);
            float lint=1.-smoothstep(.002,.009,max(fwidth(uv.x),fwidth(uv.y)));
            float warp=sin(649.*uv.x+sin(372.*uv.y)+.41*threads.y);
            float weft=cos(uv.y*521.+.66*warp);
            float yarn=fb(uv*vec2(83.,52.)+.31*threads);
            base*=.824+.328*yarn+lint*(.062*weft+.084*warp);
            base+=vec3(.083,.082,.074)*grazing*grazing*(.58+yarn);
            if(abs(kind-7.)<.25 && m.z<30. && m.x>3.47 && m.x<4.31 && albedo.b<.59){
              float hem=y+.099*(m.x-3.82)+.007*sin(m.x*52.);
              float stripe=min(abs(hem-1.006),abs(hem-1.039)*1.82);
              base*=mix(vec3(.354,.438,.439),vec3(1.),smoothstep(.006,.013,stripe));
            }
            if(abs(kind-7.)<.25 && m.z>43.4 && m.z<44.5 && m.x>2.){
              // Oiled saddle leather. The ridges are actual stitched tubes.
              base=albedo*(.82+.28*fb(uv*114.));
              base+=vec3(.092,.059,.039)*grazing;
            }
            if(abs(kind-7.)<.25 && pos.x<0. && pos.x>-1.98 && pos.z>34.92 && albedo.b<.34){
              float ribs=sin(270.*uv.x+.62*sin(332.*uv.y));
              base*=.827+.213*yarn+lint*(.146*ribs+.087*weft);
            }
            if(abs(kind-10.)<.25){
              vec2 rug=abs(pos.xz-vec2(-2.64,34.69));
              float hem=min(1.94-rug.x,1.66-rug.y);
              base*=.826+.071*sin(uv.y*541.)*(1.-smoothstep(.7,4.5,d))+.104*fb(uv*30.);
              float seam=min(abs(hem-.092),abs(hem-.157)*2.6);
              base*=.57+.43*smoothstep(.009,.019,seam);
              float twill=sin(121.*(uv.x+.44*abs(fract(uv.y*5.)-.5)));
              base*=1.+.095*twill*(1.-smoothstep(.6,4.,d));
            }
          }
          if(abs(kind-8.)<.25){
            vec3 t=texture2D(rockMap,uv*.289).rgb;
            float tile=min(fract(uv.y*2.78),1.-fract(uv.y*2.78));
            float joint=abs(fract(uv.x*.87+.45*floor(uv.y*2.78))-.5);
            base*= (.56+.93*t)*(.66+.34*smoothstep(.004,.017,min(tile,joint)));
            base*=.85+.21*fb(uv*vec2(1.7,9.5));
          }
          if(abs(kind-12.)<.25){
            float lime=fb(uv*2.08+.36*fb(uv*12.3));
            float pits=smoothstep(.71,.9,n(uv*139.))*smoothstep(.34,.57,lime);
            base*=.831+.322*lime+.076*grain(uv*157.)-.183*pits*(1.-smoothstep(2.,6.,d));
          }
          if(abs(kind-11.)<.25){
            float veins=fb(uv*vec2(32.,48.));
            base*=.65+.54*veins+.094*sin((uv.x+uv.y)*127.+veins*7.);
            base+=vec3(.054,.076,.018)*smoothstep(.3,.8,veins);
          }
          // A pair of printed studies of the bay, on uncoated stock.
          if(abs(kind-12.)<.25 && pos.z>39.07 && pos.z<39.14 && abs(pos.x-3.283)<.81 && y>1.66 && y<2.78){
            vec2 paper=vec2(pos.x-(pos.x>3.283?3.72:2.846),y-2.225);
            if(abs(paper.x)<.291 && abs(paper.y)<.475){
              float dust=grain(paper*269.);
              float sunDisc=1.-smoothstep(.117,.127,length(vec2(pos.x-3.815,paper.y-.218))+.004*dust);
              base=mix(base,vec3(.725,.293,.131),sunDisc);
              for(int j=0;j<5;j++){
                float k=float(j);
                float ridge=.132-k*.119+(.37-.04*k)*(fb(vec2(pos.x*2.94+k*4.,paper.y*.63+k*19.))-.57);
                ridge-=(pos.x-3.283)*.157;
                vec3 ink=mix(vec3(.657,.632,.543),vec3(.088,.173,.175),.25*k);
                base=mix(base,ink,.87*(1.-smoothstep(ridge,ridge+.012,paper.y+.009*dust)));
              }
              base+=dust*.081;
            }
          }
          // Soft rim inside the reading shade, plus the warm spot on its page.
          float pool=exp(-dot(desk.xz,desk.xz)*8.)*smoothstep(.78,.98,nor.y)*step(.85,y)*step(y,1.04);
          diffuse+=vec3(.386,.201,.062)*pool;
          vec3 c=base*diffuse;
          if(abs(kind-11.)<.25){
            float backlit=.5+.5*dot(nor,sun);
            float fiber=fb(uv*39.+vec2(y,0.));
            // Light penetrates the broad leaves from both sides.
            c+=base*(.14+.27*abs(nor.y)+.29*backlit)*(.51+.76*fiber);
            c+=vec3(.13,.071,.026)*smoothstep(.51,.94,backlit)*(.34+.72*fiber);
          }
          if(abs(kind-7.)<.25){
            // Retain the weave in sunlit linen at the toe of the window.
            c*=1.-.106*smoothstep(.58,1.2,c.r);
          }
          float specular=highlight(ref,desk,26.)+.76*highlight(ref,pendant,39.)+.62*highlight(ref,hearth,20.)*fire;
          c+=vec3(1.,.687,.319)*specular*(wood?.095:kind>6.5?.034:.089);
          // Grazing reflections catch the edges of steel and lacquer.
          if(kind<.25 && pos.z>31.9){
            float sideLight=pow(max(0.,dot(ref,normalize(sun+vec3(0.,.115,0.)))),19.);
            float window=smoothstep(.31,1.,-ref.z)*(1.-smoothstep(.016,.31,abs(ref.y)));
            float metal=smoothstep(.72,.88,albedo.b)+(1.-smoothstep(.13,.29,albedo.g));
            c+=metal*(vec3(.42,.232,.094)*sideLight+vec3(.13,.103,.097)*window)*(.25+.75*sunlit);
            float edge=clamp(1.-abs(dot(nor,v)),0.,1.);
            // Reflect long ceiling strips in the wheel rims and paint.
            if(pos.z>41. && y<2.6){
              float satin=smoothstep(.09,.52,albedo.b);
              vec3 studio=studioReflection(m,ref,.161);
              c+=studio*(.096+.22*satin+.17*pow(edge,3.))*smoothstep(.14,.91,y);
              c+=vec3(.049,.045,.042)*fb(uv*49.)*(1.-satin);
            }else{
              float glaze=smoothstep(.49,.76,albedo.r)*step(.08,y);
              c+=glaze*(vec3(.19,.153,.109)*window+vec3(.78,.51,.268)*highlight(ref,desk,84.));
              c+=glaze*vec3(.081,.087,.112)*pow(edge,3.);
            }
          }
          if(abs(kind-12.)<.25 && y<1.34 && nor.y<.84){
            // Satin glaze over speckled clay, picking up window and lamp.
            float sheen=pow(max(0.,-ref.z),16.)*(1.-smoothstep(.04,.21,abs(ref.y)));
            c+=vec3(.213,.16,.119)*sheen+vec3(.43,.247,.122)*highlight(ref,desk,97.);
            c+=vec3(.017,.023,.039)*smoothstep(.08,.77,ref.y);
          }
          if(abs(kind-13.)<.25)c+=base*(vec3(.284,.169,.088)*(.5+.5*sunlit));
          if(abs(kind-9.)<.25){
            c=mix(c,base*sky(ref),.29)+vec3(.48,.284,.091)*pow(max(dot(ref,sun),0.),24.);
            if(length(desk)<.26 && y>1.26){
              c+=vec3(.744,.413,.128)*exp(-abs(y-1.266)*36.);
              c+=vec3(.337,.208,.097)*pow(max(0.,dot(ref,normalize(vec3(-.73,.14,-.66)))),8.);
            }
          }
          if(wood) {
            // Darken the contact under the lamp, ceramic base and mug.
            if(y>.913&&y<.934&&nor.y>.8){
              vec2 u=pos.xz;
              float gap=min(min(length(u-vec2(2.213,33.84))-.13,length(u-vec2(2.355,34.184))-.065),length(u-vec2(3.21,33.605))-.115);
              c*=.42+.58*smoothstep(-.018,.047,gap);
            }
            float gleam=pow(max(dot(ref,normalize(sun+vec3(0.,.11,0.))),0.),17.);
            c+=vec3(.347,.226,.134)*gleam*sunlit*(.3+.7*varnish);
            c+=base*vec3(.147,.088,.039)*max(0.,-nor.y)*outdoor;
          }
          float rim=pow(max(0.,1.-abs(dot(v,nor))),3.);
          if(pos.x< -5. && pos.z>31.58 && pos.z<39.41 && kind<.25){
            // Matte flecked rubber, cooler steel highlights on the rack.
            if(y<.125 && nor.y>.9) {
              float grit=grain(uv*223.)*(1.-smoothstep(2.,5.,d));
              c*=.89+.21*fb(uv*23.)+.19*grit;
              c+=vec3(.09,.076,.069)*pow(max(0.,-ref.z),5.);
            }else if(y>.127){
              c+=vec3(.071,.053,.041)*(.28+rim+.86*abs(nor.y));
              c+=vec3(.427,.371,.299)*pow(max(0.,dot(ref,sun)),21.)*smoothstep(.26,.49,base.r);
            }
          }
          if(!wood)c+=sky(ref)*(.016+.079*rim)*(.48+.75*outdoor);
          if(y<.15 && nor.y>.9){
            // The floor picks up a stretched reflection of the open front
            // and of the overhead fixtures as a viewer crosses the room.
            float entry=smoothstep(.33,.95,-ref.z)*(1.-smoothstep(.12,.76,ref.y));
            float floorShine=.46+.41*n(vec2(pos.x*13.,pos.z*61.))+.24*varnish;
            c+=vec3(.109,.102,.116)*entry*floorShine*(.21+rim)*smoothstep(.11,.72,diffuse.r);
            vec2 hit=pos.xz+(3.28-y)*ref.xz/max(ref.y,.056);
            float lights=abs(abs(hit.x)-2.6);
            lights=min(lights,min(abs(abs(hit.x)-7.8),abs(abs(hit.x)-12.4)));
            vec2 footprint=vec2(lights,min(abs(hit.y-33.),abs(hit.y-36.9)));
            c+=vec3(.134,.068,.031)*exp(-dot(footprint,footprint)*1.37)*floorShine;
            float contact=smoothstep(.12,.82,diffuse.r);
            c+=vec3(.18,.112,.071)*pow(rim,1.15)*sunlit*contact;
            c+=vec3(.66,.451,.276)*sunlit*exp(-7.*abs(sun.x-v.x))*pow(max(-v.z,0.),4.)*(.17+.56*rim)*(.62+grain(p*48.)*.25)*contact;
            if(wood)c+=vec3(.146,.154,.174)*entry*varnish*contact*(.43+rim);
            if(!wood)c*=.89+.145*fb(pos.xz*4.)+.047*grain(pos.xz*148.);
          }
          c*=.69+.31*smoothstep(0.,.49,abs(y-.06)+.5*abs(nor.y));
          if(kind<.25 && abs(pos.z-39.17)<.006 && abs(pos.x-3.29)<1.154 && y<1.065 && y>.326){
            // Curling hot filaments inside the firebox. The logs and
            // glowing coals in front cast real shadows on the surround.
            float h=max(0.,y-.398);
            vec2 q=vec2(8.*pos.x,5.1*h);
            float l=fb(q*vec2(.76,.88)-time*vec2(.12,1.71));
            float rising=fb(q*vec2(1.68,1.2)+vec2(2.61*l,-3.5*time));
            float hot=1.-smoothstep(.63,1.22,h*2.04+.8*(1.-rising)+.46*(.54-l));
            hot*=1.-smoothstep(.86,1.158,abs(pos.x-3.29));
            c*=.38+.33*l;
            c+=vec3(1.,.223,.037)*hot+vec3(1.,.688,.227)*hot*hot*hot;
          }
          if(kind>13.5){
            // Split the clear coat from flake colour and the darker base.
            if(abs(kind-${ENAMEL}.)<.25){
              vec3 lamp=studioReflection(m,ref,.078);
              float flake=grain(p*457.)*(1.-smoothstep(.9,3.1,d));
              vec3 undercoat=base*base*(.52+.57*diffuse)+base*.19;
              c=mix(undercoat,base*diffuse,.36);
              c*=.84+.21*smoothstep(-.69,.81,nor.y)+.054*flake;
              // Roll off the light coloured body panels before adding the
              // reflected fittings to preserve the hood's curved silhouette.
              c*=1.-.19*smoothstep(.54,.87,albedo.b);
              c+=lamp*(.397+.347*rim)*(.94+.055*flake);
              c+=base*lamp*.139+vec3(.053,.074,.111)*rim;
              // Follow the recesses around the wheel openings and doors.
              if(m.x<0.&&y<1.02){
                vec2 flank=vec2(abs(m.z-45.3)-1.42,y-.47);
                float radius=length(flank);
                c*=.47+.53*smoothstep(.383,.439,radius);
                float seam=min(abs(m.z-44.45+.11*(y-.32)),abs(m.z-45.98-.23*(y-.31)));
                seam=min(seam,abs(y-.32)+max(0.,abs(m.z-45.25)-.8));
                float door=(1.-smoothstep(.001,.007+min(.013,fwidth(seam)),seam))*smoothstep(.31,.39,y);
                c*=1.-.42*door*smoothstep(.57,.83,abs(nor.x));
              }
            }else if(abs(kind-${TIRE}.)<.25){
              bool bike=m.x>0.;
              float station=bike?(m.x<6.88?4.6:m.x<11.26?9.1:13.4):(m.x>-6.7?-4.2:m.x>-11.35?-9.1:-13.6);
              vec2 wheel=bike?vec2(abs(m.x-station)-.914,y-.546):vec2(abs(m.z-45.3)-1.42,y-.47);
              float side=bike?abs(m.z-44.):abs(abs(m.x-station)-1.028);
              float u=atan(wheel.y,wheel.x)*8.594+side*5.7;
              float cut=abs(fract(u)-.5);
              float tread=(1.-smoothstep(.044,.117,cut))*(1.-smoothstep(.061,.097,side));
              float radius=length(wheel);
              float bead=exp(-abs(radius-.342)*376.)+exp(-abs(radius-.285)*436.);
              vec3 soft=studioReflection(m,ref,.47);
              c=base*(.39+.42*diffuse+.174*grain(uv*228.))+soft*.119+vec3(.023)*bead;
              c*=1.-.66*tread*(1.-smoothstep(.15,.5,fwidth(u)));
              c*=.56+.44*smoothstep(.113,.39,y);
            }else if(abs(kind-${CHROME}.)<.25){
              c=base*(.16+.18*diffuse)+(.54+.72*base)*studioReflection(m,ref,.089);
              c+=vec3(.127,.119,.111)*rim;
            }else if(abs(kind-${TINTED}.)<.25){
              c=vec3(.028,.052,.068)+base*diffuse*.18+studioReflection(m,ref,.044)*(.32+.57*rim);
            }
          }
          if(m.z>43.1 && m.z<44.87 && m.x>2. && y>.16 && y<1.74){
            float floorBounce=smoothstep(.21,1.34,y);
            c*=.81+.21*floorBounce;
            if(kind<.5)c+=studioReflection(m,ref,.27)*(.12+.26*smoothstep(.32,.76,albedo.g));
          }
          if(m.z>40.35 && y<.143 && nor.y>.81 && kind<1.5){
            // Polished concrete beneath the cars, rubber pads under the bikes.
            vec2 seam=abs(fract((pos.xz-vec2(.42,.52))/3.1)-.5)*3.1;
            float joint=1.-smoothstep(.001,.006+min(.017,fwidth(seam.x)),min(seam.x,seam.y));
            float noise=fb(pos.xz*4.2)+.36*grain(pos.xz*184.);
            float lane=min(abs(m.x+4.2),min(abs(m.x+9.1),abs(m.x+13.6)));
            float shadow=1.-smoothstep(.6,1.18,length(vec2(lane, m.z-45.3)*vec2(.79,.36)));
            if(y<.09){
              c*=.623+.14*noise-.18*joint;
              c+=studioReflection(m,ref,.53)*.154;
              c*=1.-.74*shadow;
            }else{
              float dx=min(abs(m.x-4.6),min(abs(m.x-9.1),abs(m.x-13.4)));
              float contact=length(vec2(abs(dx-.914),m.z-44.));
              c*=.68+.18*noise-.43*exp(-contact*6.);
            }
          }
          if(abs(kind-2.)<.25){
            c=albedo*(1.19+.17*abs(nor.y));
            if(y<.72 && abs(pos.z-39.146)<.143)c*=.29+.61*fire+.26*sin(19.*pos.x+time*4.);
          }
          if(abs(kind-4.)<.25){
            vec3 glassSky=sky(ref);
            vec3 ocean=vec3(.225,.349,.404)+vec3(.47,.256,.129)*exp(-abs(ref.x-sun.x)*17.);
            float reflectsSea=smoothstep(.0,.35,-ref.z);
            c=mix(glassSky,ocean,reflectsSea*(1.-smoothstep(-.019,.005,ref.y)));
            c=mix(c,vec3(.172,.267,.285),.18);
            gl_FragColor=vec4(c,.045+.148*reflectsSea+.32*rim);return;
          }
          if(abs(kind-5.)<.25){
            vec2 uv=(abs(nor.x)>.7?pos.zy:pos.xy);
            float height=y-1.25;
            vec3 panel=mix(vec3(.935,.384,.206),vec3(.107,.211,.401),smoothstep(-.23,.5,height));
            for(int k=0;k<4;k++){
              float elevation=.204-.117*float(k)+.241*(fb(uv*vec2(3.4,1.)+float(k)*4.)-.55);
              panel=mix(panel,vec3(.245,.251,.387)-float(k)*vec3(.066,.063,.079),1.-smoothstep(elevation,elevation+.011,height));
            }
            c=panel+.06*sky(ref)+.16*albedo;
            if(pos.x<0. && pos.z<36.){
              vec2 screen=vec2(pos.x+(pos.x< -7.?7.83:6.25),y);
              float segments=step(.33,fract(screen.x*59.))*step(.62,fract(screen.y*29.));
              vec3 lcd=vec3(.046,.083,.105);
              lcd+=segments*vec3(.048,.117,.15);
              lcd+=vec3(.25,.54,.54)*step(.81,fract(screen.x*53.))*smoothstep(.34,.81,fb(vec2(floor(screen.x*53.),1.)));
              c=lcd+.08*sky(ref);
            }
          }
          if(abs(kind-6.)<.25){
            vec2 wave=vec2(fb(pos.xz*2.34+time*.25),fb(pos.xz*5.1-time*.29))-.5;
            vec3 reflection=sky(reflect(v,normalize(vec3(wave.x*.088,1.,wave.y*.118))));
            c=mix(vec3(.042,.262,.276)+.13*fb(pos.xz*4.+time*.23),reflection,.29+.55*pow(max(0.,1.-abs(v.y)),2.));
            c+=vec3(.566,.327,.162)*exp(-abs(ref.x-sun.x)*18.)*(.56+.38*wave.y)*max(0.,-ref.z);
          }
          gl_FragColor=vec4(haze(c,d),1.);
        }`,
      })
    );
    mesh.name = glass ? 'Sliding glass' : 'House';
    if (!glass) mesh.layers.enable(1);
    scene.add(mesh);
  }
  return { part, finish, around };
}
export function house(scene, uniforms, solids) {
  const room = uniforms;
  const opaque = batch(scene, room, false),
    glass = batch(scene, room, true);
  const cube = new T.BoxGeometry(),
    stemTube = new T.CylinderGeometry(1, 1, 1, 5),
    tube = new T.CylinderGeometry(1, 1, 1, 24),
    oval = new T.SphereGeometry(1, 16, 10);
  const ring = new T.TorusGeometry(0.815, 0.185, 8, 28),
    random = randomStream(71);
  const box = (...args) => opaque.part(cube, ...args);
  const bevels = new Map();
  function soft(x, y, z, w, h, d, r, c, type = 0, rot) {
    const key = [w, h, d, r].join();
    if (!bevels.has(key)) bevels.set(key, roundedBlock(w, h, d, r));
    opaque.part(bevels.get(key), x, y, z, w, h, d, c, type, rot);
  }
  const pane = (x, y, z, w, h, d) => glass.part(cube, x, y, z, w, h, d, steel, GLASS);
  const ball = (...args) => opaque.part(oval, ...args);
  const wheel = (x, y, z, r, h, color, rot = [0, 0, 0], kind = 0) =>
    opaque.part(r < 0.012 ? stemTube : tube, x, y, z, r, h, r, color, kind, rot);
  const bar = (a, b, r, c, kind = 0) => {
    const diff = new T.Vector3(...b).sub(new T.Vector3(...a)),
      len = diff.length();
    const rot = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), diff.normalize());
    wheel((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, r, len, c, rot, kind);
  };
  const block = (x, z, w, d, pad = 0.25) => {
    solids.push({ x0: x - w / 2 - pad, x1: x + w / 2 + pad, z0: z - d / 2 - pad, z1: z + d / 2 + pad });
  };
  function partition(x, z, w, d, c = wall) {
    box(x, 1.73, z, w, 3.48, d, c, c === walnut ? WOOD : PLASTER);
    block(x, z, w, d);
  }
  function frame(x, z, w) {
    pane(x, 1.7, z, w, 3.3, 0.035);
    block(x, z, w, 0.06);
    for (const dx of [-w / 2, w / 2]) box(x + dx, 1.74, z, 0.078, 3.43, 0.12, dark);
    for (const y of [0.1, 3.38]) box(x, y, z, w, 0.068, 0.11, dark);
  }
  // One continuous roof, an open terrace, three rooms and a rear garage.
  box(0, -0.27, 38, 32, 0.65, 22, walnut, WOOD);
  box(0, 0.046, 33.4, 31.9, 0.05, 12.8, 0xaa8363, FLOOR);
  box(0, 0.049, 44.4, 31.9, 0.05, 9.1, 0x737679);
  box(0, 3.59, 39.7, 33.4, 0.36, 20.3, walnut, WOOD);
  box(0, 3.78, 39.7, 33.8, 0.12, 20.6, dark);
  box(0, 3.324, 29.83, 33, 0.017, 0.036, glow, LAMP);
  for (let i = -55; i <= 55; i++) box(0.292 * i, 3.38, 34.65, 0.021, 0.053, 9.9, 0x4a3021, WOOD);
  partition(0, 49, 32, 0.25, walnut);
  for (const side of [-1, 1]) {
    partition(side * 15.9, 40.5, 0.24, 17.2);
    partition(side * 5, 34.64, 0.19, 5.44, walnut);
    partition(side * 8.78, 39.8, 14.45, 0.2, walnut);
    for (const x of [5, 15.8]) {
      box(x * side, 1.74, 30.3, 0.22, 3.4, 0.26, dark);
      block(x * side, 30.3, 0.22, 0.26);
    }
    // The right slider is parked beside the curtain. Keep the sunset
    // sight line open between the reading table and both deck chairs.
    const inlet = side > 0 ? 3.206 : 2.152;
    frame((side * (4.95 + inlet)) / 2, 32, 4.95 - inlet);
    frame(side * 6.49, 32, 2.89);
    frame(side * 13, 32, 5.7);
    for (const z of [33, 36.9]) {
      for (const x of [2.6, 7.8, 12.4]) {
        wheel(x * side, 3.327, z, 0.118, 0.038, dark);
        wheel(x * side, 3.303, z, 0.087, 0.018, glow);
        ball(x * side, 3.291, z, 0.066, 0.022, 0.066, glow, LAMP);
      }
    }
    for (const z of [41.2, 44.2, 47.6]) box(7.8 * side, 3.345, z, 13.76, 0.09, 0.19, cream, LAMP);
  }
  box(0, 3.077, 39.8, 3.2, 0.73, 0.21, walnut, WOOD);
  // Pool and twin seats face the same sunset.
  box(-8.36, 0.106, 28.86, 12.28, 0.07, 3.47, cream);
  box(-8.36, 0.149, 28.86, 11.98, 0.029, 3.2, steel, POOL);
  block(-8.36, 28.86, 12.28, 3.47);
  box(-8.36, 0.163, 30.524, 12.33, 0.055, 0.129, 0x93846b, ROCK);
  box(-2.287, 0.147, 28.84, 0.14, 0.101, 3.342, 0x988672, ROCK);
  function chair(x, z) {
    soft(x, 0.471, z, 0.832, 0.191, 0.799, 0.082, 0xe7d4ba, FABRIC);
    soft(x, 0.889, z + 0.301, 0.875, 0.834, 0.188, 0.091, 0xe1c29c, FABRIC, [0.224, 0, 0]);
    // Welt seams follow the backrest rake. A folded linen throw hangs
    // over the chair nearest the window, visible from the desk.
    for (const side of [-1, 1]) {
      bar([x + side * 0.414, 0.562, z + 0.358], [x + side * 0.414, 1.257, z + 0.518], 0.006, 0x966f54);
    }
    if (x > 3 && x < 4) {
      const lap = new T.CatmullRomCurve3(
        [
          [0.004, 1.058],
          [0.041, 1.213],
          [0.089, 1.28],
          [0.162, 1.303],
          [0.245, 1.302],
          [0.361, 1.24],
          [0.371, 1.132],
          [0.303, 0.893],
        ].map(([u, v]) => new T.Vector3(u, v, 0))
      );
      // Map height to depth along a section of the reclined cushion.
      const wool = new T.PlaneGeometry(1, 1, 28, 42);
      const { position: p, uv } = wool.attributes;
      for (let i = 0; i < p.count; i++) {
        const a = uv.getX(i),
          f = 1 - uv.getY(i),
          k = lap.getPointAt(f);
        p.setXYZ(
          i,
          0.018 + a * 0.314 + 0.013 * Math.sin(f * 6 + a),
          k.y + 0.033 + 0.009 * Math.sin(22 * a + f) - 0.037 * a * f ** 4,
          0.22 + k.x + 0.008 * Math.sin(a * 24 + f * 2) + 0.007 * Math.sin(a * 14)
        );
      }
      wool.computeVertexNormals();
      opaque.part(wool, x, 0, z, 1, 1, 1, 0xb6ab8c, FABRIC);
      const reverse = wool.clone(),
        idx = reverse.index.array;
      for (let j = 0; j < idx.length; j += 3) [idx[j], idx[j + 1]] = [idx[j + 1], idx[j]];
      reverse.computeVertexNormals();
      opaque.part(reverse, x, 0, z, 1, 1, 1, 0xb6ab8c, FABRIC);
      for (let i = p.count - 29; i < p.count; i++) {
        const v = new T.Vector3().fromBufferAttribute(p, i).add(new T.Vector3(x, 0, z));
        bar(
          v.toArray(),
          [v.x + 0.004 * Math.sin(i), v.y - 0.042 - 0.007 * Math.cos(13 * i), v.z - 0.009],
          0.0037,
          0xd1bd92
        );
      }
    }
    for (let j = 0; j < 9; j++)
      soft(x - 0.375 + j * 0.09375, 0.805, z + 0.439, 0.069, 0.859, 0.043, 0.007, walnut, WOOD, [0.225, 0, 0]);
    for (const y of [0.363, 1.184])
      soft(x, y, z + 0.433 + (y - 0.805) * 0.215, 1.006, 0.068, 0.081, 0.02, oak, WOOD);
    for (const side of [-0.471, 0.471]) {
      soft(x + side, 0.704, z, 0.078, 0.067, 0.917, 0.02, oak, WOOD);
      box(x + side, 0.372, z, 0.078, 0.094, 0.884, walnut, WOOD);
      bar([x + side, 0.081, z - 0.407], [x + side, 0.682, z - 0.28], 0.042, walnut);
      bar([x + side, 0.081, z + 0.426], [x + side, 0.682, z + 0.27], 0.042, walnut);
    }
    block(x, z, 1.13, 1.15);
  }
  opaque.around(1.525, 29.17, -0.316, () => chair(1.525, 29.17));
  opaque.around(3.62, 29.17, 0.332, () => chair(3.62, 29.17));
  wheel(2.572, 0.32, 29.14, 0.235, 0.5, walnut);
  for (let i = 0; i < 28; i++) {
    const a = (i * PI) / 14;
    box(2.572 + 0.236 * Math.cos(a), 0.322, 29.14 + 0.236 * Math.sin(a), 0.031, 0.487, 0.043, 0x93623f, WOOD, [
      0,
      -a,
      0,
    ]);
  }
  wheel(2.572, 0.59, 29.14, 0.45, 0.07, oak);
  for (const [dx, dz] of [
    [0.25, 0.09],
    [-0.196, -0.185],
  ]) {
    wheel(2.572 + dx, 0.631, 29.14 + dz, 0.092, 0.012, 0x856043);
    const cup = new T.LatheGeometry(
      [
        [0.001, 0],
        [0.054, 0.002],
        [0.058, 0.093],
        [0.05, 0.093],
        [0.049, 0.081],
        [0.001, 0.081],
      ].map(([u, v]) => new T.Vector2(u, v)),
      28
    );
    opaque.part(cup, 2.572 + dx, 0.637, 29.14 + dz, 1, 1, 1, dx > 0 ? 0xd9c09f : 0x545959, PLASTER);
    wheel(2.572 + dx, 0.719, 29.14 + dz, 0.048, 0.003, 0x3d271a);
  }

  block(2.572, 29.14, 0.79, 0.8);
  soft(-2.82, 0.247, 35.63, 3.19, 0.38, 1.17, 0.094, leather, FABRIC);
  soft(-2.82, 0.74, 36.17, 3.22, 0.86, 0.27, 0.131, 0xe3b996, FABRIC, [-0.14, 0, 0]);
  for (const x of [-4.376, -1.264]) soft(x, 0.555, 35.64, 0.185, 0.603, 1.132, 0.089, cream, FABRIC);
  for (let j = 0; j < 3; j++) soft(-3.79 + 0.969 * j, 0.52, 35.56, 0.964, 0.23, 0.95, 0.091, cream, FABRIC);
  block(-2.82, 35.69, 3.25, 1.43);
  wheel(-2.76, 0.292, 33.99, 0.459, 0.407, walnut);
  wheel(-2.76, 0.498, 33.99, 0.68, 0.081, 0x89705b);
  block(-2.76, 33.99, 1.36, 1.36);
  for (const x of [-3.94, -2.81, -1.68]) {
    wheel(x, 2.89, 34, 0.014, 0.97, dark);
    ball(x, 2.4, 34, 0.123, 0.146, 0.123, glow, LAMP);
    ball(x, 2.495, 34, 0.217, 0.104, 0.217, 0x96683a, BRASS);
  }
  // A folded leaf blade with a raised midrib, tapered apex and a
  // rippled margin. The petiole begins on the stem and droops outwards.
  const blade = new T.SphereGeometry(1, 16, 14);
  const bladePos = blade.attributes.position;
  for (let i = 0; i < bladePos.count; i++) {
    const u = bladePos.getX(i),
      t = 0.5 + 0.5 * bladePos.getY(i);
    const x = u * (1.33 - 0.67 * t) * (0.96 + 0.059 * Math.sin(24 * t + u));
    const y = 1.12 * t - 1.19 * t * t + 0.247 * Math.abs(x) + 0.048 * Math.sin(8 * t + 3 * u);
    bladePos.setXYZ(i, x, y + 0.026 * bladePos.getZ(i), t * 1.96 + 0.089 * x * x);
  }
  blade.computeVertexNormals();
  function planter(x, z) {
    const pot = new T.CylinderGeometry(0.361, 0.226, 0.599, 32);
    opaque.part(pot, x, 0.378, z, 1, 1, 1, 0xa39076, PLASTER);
    wheel(x, 0.68, z, 0.329, 0.021, 0x2c2319);
    for (let j = 0; j < 37; j++) {
      const az = j * 2.399;
      const radius = 0.088 + 0.354 * random();
      const height = 0.31 + 0.83 * random() - 0.32 * radius;
      const dx = Math.sin(az),
        dz = Math.cos(az);
      const stem = [x + radius * dx, 0.64 + height, z + radius * dz];
      bar([x, 0.633, z], stem, 0.009, 0x514c28);
      const q = new T.Quaternion().setFromEuler(
        new T.Euler(0.81 * radius - 0.32, az, 0.4 * Math.sin(az * 5), 'YXZ')
      );
      opaque.part(
        blade,
        ...stem,
        0.071 + 0.063 * random(),
        0.294,
        0.148 + 0.072 * Math.sin(j * 3.19),
        j % 3 ? 0x506438 : 0x798945,
        LEAF,
        q
      );
    }
    block(x, z, 0.8, 0.8);
  }
  planter(-4.52, 30.7);
  planter(14.6, 31.19);
  furnish({
    part: opaque.part,
    box,
    soft,
    bar,
    wheel,
    ball,
    block,
    planter,
    mat: { WOOD, LAMP, FABRIC, ROCK, BRASS, RUG, LEAF, PLASTER, SHADE },
  });
  // Workstation, cooled tower, game console and separate display.
  box(10.35, 0.84, 34.19, 3.32, 0.092, 1.04, oak, WOOD);
  for (const x of [8.93, 11.77]) box(x, 0.44, 34.19, 0.095, 0.78, 0.89, dark);
  block(10.35, 34.19, 3.34, 1.1);
  box(10, 1.14, 33.99, 0.09, 0.5, 0.1, dark);
  box(10, 1.42, 33.98, 1.88, 0.775, 0.09, dark);
  box(10, 1.42, 34.032, 1.816, 0.705, 0.02, 0x426ba2, TV);
  box(10.09, 0.912, 34.43, 0.65, 0.048, 0.213, dark);
  ball(10.64, 0.935, 34.45, 0.067, 0.05, 0.093, dark);
  box(11.45, 1.24, 34.12, 0.41, 0.704, 0.69, dark);
  for (let j = 0; j < 3; j++) {
    wheel(11.45, 1.03 + j * 0.209, 34.471, 0.093, 0.024, 0x52a8ba, [PI / 2, 0, 0]);
    wheel(11.45, 1.03 + j * 0.209, 34.49, 0.071, 0.025, dark, [PI / 2, 0, 0]);
  }
  wheel(10, 0.32, 35.37, 0.049, 0.49, dark);
  wheel(10, 0.167, 35.37, 0.099, 0.09, dark);
  soft(10, 0.56, 35.37, 0.63, 0.132, 0.65, 0.06, dark, FABRIC);
  for (const x of [9.72, 10.28]) {
    soft(x, 0.837, 35.37, 0.089, 0.052, 0.41, 0.024, 0x433c34, FABRIC);
    bar([x, 0.52, 35.37], [x, 0.81, 35.37], 0.025, steel);
  }
  for (let i = 0; i < 5; i++) {
    const a = i * 1.25664;
    const x = 10 + Math.cos(a) * 0.309,
      z = 35.37 + Math.sin(a) * 0.309;
    bar([10, 0.218, 35.37], [x, 0.148, z], 0.025, steel);
    wheel(x, 0.13, z, 0.057, 0.055, 0x19181a, [PI / 2, 0, a]);
  }
  soft(10, 0.99, 35.63, 0.61, 0.94, 0.11, 0.052, dark, FABRIC, [0.14, 0, 0]);
  block(10, 35.36, 0.62, 0.68);
  box(15.67, 1.52, 36, 0.11, 1.39, 2.4, dark);
  box(15.6, 1.52, 36, 0.044, 1.33, 2.33, 0x73448c, TV);
  box(15.24, 0.33, 36, 0.9, 0.54, 3.66, walnut, WOOD);
  box(15.18, 0.94, 37.2, 0.37, 0.71, 0.202, dark);
  for (const z of [37.08, 37.32]) box(15.18, 0.94, z, 0.41, 0.8, 0.047, cream, 0, [0.084, 0, 0]);
  block(15.24, 36, 0.89, 3.72);
  chair(13.24, 36.02);
  // Strength area and one of each cardio machine.
  box(-10.4, 0.086, 35.47, 10.52, 0.068, 6.66, 0x34383c);
  for (const x of [-12.5, -10.92]) {
    for (const z of [33.74, 35.36]) box(x, 1.45, z, 0.114, 2.64, 0.114, dark);
    for (const y of [0.19, 2.75]) box(x, y, 34.55, 0.135, 0.13, 1.79, dark);
  }
  box(-11.71, 2.76, 33.74, 1.77, 0.13, 0.14, dark);
  bar([-12.51, 2.7, 35.36], [-10.91, 2.7, 35.36], 0.035, steel);
  bar([-13.15, 1.62, 35.44], [-10.27, 1.62, 35.44], 0.032, steel);
  for (let i = 0; i < 3; i++)
    for (const side of [-1, 1]) {
      const x = -11.71 + side * (0.942 + i * 0.114);
      wheel(x, 1.62, 35.44, 0.31 - i * 0.021, 0.094, i === 2 ? 0x9d4726 : dark, [0, 0, PI / 2]);
    }
  soft(-11.71, 0.54, 35.82, 0.53, 0.17, 1.66, 0.057, 0x231f1d, FABRIC, [0.09, 0, 0]);
  for (const x of [-12.5, -10.92]) {
    for (let i = 0; i < 17; i++) wheel(x, 0.487 + i * 0.123, 35.421, 0.019, 0.009, 0x101216, [PI / 2, 0, 0]);
    for (const z of [33.74, 35.36]) {
      soft(x, 0.181, z, 0.312, 0.113, 0.282, 0.012, 0x1d2125);
      for (const k of [-1, 1]) wheel(x + k * 0.11, 0.249, z, 0.018, 0.029, steel);
    }
    box(x, 1.54, 35.495, 0.139, 0.108, 0.214, 0x222322);
    wheel(x, 1.59, 35.582, 0.02, 0.128, steel);
  }
  for (const side of [-1, 1]) {
    const x = -11.71 + 1.277 * side;
    wheel(x, 1.62, 35.44, 0.055, 0.262, 0x888780, [0, 0, PI / 2]);
    for (let i = 0; i < 3; i++)
      opaque.part(ring, x + side * i * 0.039, 1.62, 35.44, 0.031, 0.066, 0.066, dark, 0, [0, PI / 2, 0]);
  }
  for (const z of [35.2, 36.47]) box(-11.71, 0.295, z, 0.54, 0.32, 0.105, steel);
  block(-11.71, 34.99, 2.94, 3.58);
  for (let i = 0; i < 6; i++) {
    const z = 33 + i * 0.68;
    for (const y of [0.66, 1.14]) {
      bar([-15.36, y, z], [-14.78, y, z], 0.037, steel);
      for (const x of [-15.31, -14.83]) wheel(x, y, z, 0.115 + i * 0.009, 0.143, dark, [0, 0, PI / 2]);
    }
  }
  for (const y of [0.36, 0.91]) box(-15.08, y, 34.65, 0.72, 0.13, 4.29, steel);
  for (const z of [32.8, 36.5]) box(-15.08, 0.61, z, 0.46, 1.05, 0.12, dark);
  block(-15.08, 34.65, 0.76, 4.3);
  for (const x of [-6.25, -7.83]) {
    const stairs = x < -7;
    box(x, 0.22, 34.62, 1.08, 0.22, 2.35, dark);
    if (stairs) {
      for (let j = 0; j < 6; j++)
        box(x, 0.39 + j * 0.106, 35.46 - j * 0.275, 0.89, 0.16 + j * 0.21, 0.279, j % 2 ? 0x464a4a : 0x292e32);
    } else box(x, 0.334, 34.68, 0.83, 0.021, 2.13, 0x13191e);
    const h = stairs ? 2.14 : 1.5;
    for (const dx of [-0.49, 0.49]) {
      bar([x + dx, 0.24, 33.7], [x + dx, h, 34.14], 0.061, steel);
      bar([x + dx, h - 0.13, 34.14], [x + dx, h - 0.32, 35.04], 0.044, dark);
    }
    soft(x, h, 34.14, 1.11, 0.32, 0.152, 0.054, dark, 0, [-0.32, 0, 0]);
    for (const side of [-1, 1]) {
      bar([x + side * 0.375, h - 0.28, 35.046], [x + side * 0.49, h - 0.32, 35.04], 0.046, 0x0e1014);
      for (let j = 0; j < 6; j++)
        wheel(
          x + side * (0.23 + j * 0.044),
          h + 0.038,
          34.224,
          0.012,
          0.018,
          j === 0 ? 0x9e4127 : 0x87918b,
          [1.25, 0, 0]
        );
    }
    if (!stairs) for (let i = 0; i < 25; i++) box(x, 0.35, 33.68 + i * 0.084, 0.788, 0.005, 0.004, 0x41433f);
    box(x, h + 0.034, 34.22, 0.37, 0.164, 0.012, 0x568da1, TV, [-0.32, 0, 0]);
    block(x, 34.62, 1.08, 2.35);
  }
  const fittings = {
    part: opaque.part,
    wheel,
    bar,
    box,
    soft,
    ball,
    block,
    WOOD,
    LAMP,
    FABRIC,
    BRASS,
    ROCK,
    planter,
  };
  fitOut(fittings);
  garage();
  opaque.finish();
  glass.finish();

  function garage() {
    const { coach, coupe } = workshop(fittings);
    const axle = [PI / 2, 0, 0];
    const tire = new T.TorusGeometry(0.316, 0.092, 20, 76);
    const rim = new T.TorusGeometry(0.239, 0.016, 10, 76);
    const rotor = new T.TorusGeometry(0.144, 0.027, 10, 68);
    function bike(x, z, paint) {
      box(x, 0.101, z, 3.53, 0.07, 1.35, 0x464548);
      box(x, 0.135, z - 0.659, 3.46, 0.027, 0.025, glow, LAMP);
      for (const dx of [-0.914, 0.914]) {
        opaque.part(tire, x + dx, 0.546, z, 1, 1, dx < 0 ? 1.36 : 1, 0x141619, TIRE);
        for (const side of [-1, 1]) {
          opaque.part(rim, x + dx, 0.546, z + 0.041 * side, 1, 1, 1.91, x < 6 ? 0x736450 : 0x66686b, CHROME);
          opaque.part(rotor, x + dx, 0.546, z + 0.119 * side, 1, 1, 0.211, 0x8f9292, CHROME);
          wheel(x + dx, 0.546, z + 0.144 * side, 0.05, 0.029, 0x575a59, axle);
          for (let j = 0; j < 13; j++) {
            const a = (j * 2 * PI) / 13;
            wheel(
              x + dx + 0.161 * Math.cos(a),
              0.546 + 0.161 * Math.sin(a),
              z + 0.124 * side,
              0.008,
              0.004,
              0x252728,
              axle
            );
          }
          soft(x + dx + 0.145, 0.626, z + 0.138 * side, 0.075, 0.134, 0.042, 0.016, 0x8b5731);
        }
        const mudguard = new T.TorusGeometry(0.437, 0.021, 16, 56, 1.78);
        opaque.part(
          mudguard,
          x + dx,
          0.546,
          z,
          1,
          1,
          dx < 0 ? 7.08 : 5.45,
          dx < 0 ? 0x201e1c : paint,
          ENAMEL,
          [0, 0, 0.68]
        );

        wheel(x + dx, 0.546, z, 0.12, 0.265, 0x454749, axle);
        wheel(x + dx, 0.546, z, 0.084, 0.296, dark, axle);
        for (const side of [-1, 1]) {
          for (let k = 0; k < 19; k++) {
            const a = (k * PI * 2) / 19;
            wheel(
              x + dx + 0.145 * Math.cos(a),
              0.546 + 0.145 * Math.sin(a),
              z + side * 0.124,
              0.0062,
              0.006,
              0x292a2d,
              axle
            );
          }
          wheel(x + dx, 0.546, z + side * 0.157, 0.031, 0.017, steel, axle, CHROME);
        }
        const spokes = x < 6 ? 21 : 10;
        for (let j = 0; j < spokes; j++) {
          const a = (j * PI * 2) / spokes;
          for (const sign of [-1, 1]) {
            bar(
              [x + dx + 0.12 * Math.cos(a), 0.546 + 0.12 * Math.sin(a), z + 0.089 * sign],
              [
                x + dx + 0.236 * Math.cos(a + 0.21 * sign),
                0.546 + 0.236 * Math.sin(a + 0.21 * sign),
                z + 0.041 * sign,
              ],
              x < 6 ? 0.006 : 0.013,
              0x9d978b,
              CHROME
            );
          }
        }
      }
      for (const side of [-1, 1]) {
        const dz = z + side * 0.148;
        bar([x + 0.914, 0.55, dz], [x + 0.54, 1.39, dz], 0.044, 0xe6b263);
        bar([x - 0.914, 0.55, dz], [x, 0.61, dz], 0.049, steel);
        bar([x - 0.82, 1.05, dz], [x + 0.1, 0.54, dz], 0.048, paint);
        bar([x + 0.1, 0.54, dz], [x + 0.53, 1.23, dz], 0.048, paint);
        bar([x + 0.27, 0.69, dz], [x - 0.82, 0.64, dz + side * 0.131], 0.056, steel);
        bar([x + 0.53, 1.31, dz], [x + 0.48, 1.39, z + side * 0.46], 0.036, dark);
      }
      ball(x, 0.815, z, 0.39, 0.346, 0.263, dark);
      for (let k = 0; k < 8; k++)
        soft(x + 0.065, 0.754 + 0.033 * k, z, 0.382, 0.015, 0.498, 0.006, 0x787778, 0, [0, 0, -0.132]);
      for (const side of [-1, 1]) {
        bar([x + 0.44, 1.365, z + side * 0.34], [x + 0.467, 1.568, z + side * 0.475], 0.012, steel);
        ball(x + 0.465, 1.57, z + side * 0.474, 0.036, 0.064, 0.113, 0x252329);
        bar([x + 0.534, 1.292, z + side * 0.297], [x + 0.453, 1.31, z + side * 0.526], 0.029, 0x191b1c);
        bar([x - 0.075, 0.864, z + side * 0.218], [x + 0.23, 0.53, z + side * 0.213], 0.043, steel);
        bar([x + 0.23, 0.53, z + side * 0.213], [x - 0.741, 0.642, z + side * 0.296], 0.048, 0x716957);
        for (const [dx, y, r] of [
          [-0.113, 0.746, 0.156],
          [0.143, 0.675, 0.102],
        ]) {
          wheel(x + dx, y, z + side * 0.23, r, 0.093, 0x45423e, axle);
          wheel(x + dx, y, z + side * 0.28, r * 0.73, 0.019, 0x282728, axle);
          wheel(x + dx, y, z + side * 0.297, r * 0.29, 0.019, 0x967357, axle);
          for (let j = 0; j < 6; j++) {
            const a = (j * PI) / 3;
            wheel(
              x + dx + r * 0.87 * Math.cos(a),
              y + r * 0.87 * Math.sin(a),
              z + side * 0.279,
              0.012,
              0.011,
              0xa7a59b,
              axle
            );
          }
        }
        bar([x - 0.251, 0.646, z + side * 0.191], [x - 0.334, 0.63, z + side * 0.417], 0.022, steel);
        bar([x - 0.334, 0.63, z + side * 0.312], [x - 0.334, 0.63, z + side * 0.443], 0.033, 0x27262a);
        const pipe = new T.CatmullRomCurve3([
          new T.Vector3(0.235, 0.911, 0.19 * side),
          new T.Vector3(0.359, 0.733, 0.29 * side),
          new T.Vector3(0.304, 0.504, 0.31 * side),
          new T.Vector3(-0.244, 0.47, 0.3 * side),
          new T.Vector3(-0.681, 0.63, 0.29 * side),
        ]);
        opaque.part(new T.TubeGeometry(pipe, 38, 0.033, 20), x, 0, z, 1, 1, 1, 0x938477, CHROME);
        const cable = new T.CatmullRomCurve3([
          new T.Vector3(0.48, 1.38, 0.39 * side),
          new T.Vector3(0.616, 1.32, 0.31 * side),
          new T.Vector3(0.736, 1.19, 0.211 * side),
          new T.Vector3(0.916, 0.541, 0.161 * side),
        ]);
        opaque.part(new T.TubeGeometry(cable, 19, 0.009, 6), x, 0, z, 1, 1, 1, 0x17181c);
      }
      coach(x, z, paint);
      block(x, z, 2.77, 1.03);
    }
    bike(4.6, 44, 0x9d231b);
    bike(9.1, 44, 0x458282);
    bike(13.4, 44, 0xe9a24f);
    for (const x of [-4.2, -9.1, -13.6]) {
      const paint = x < -11 ? 0x214744 : x < -7 ? 0xb25432 : 0xc7c8c3;
      coupe(x, paint);
    }
  }
}
