import * as T from 'three'
import { hmh, outside, rock, coastGrid, coastDistances, shelfWidth } from './bay.js'
import { bigFaces, speed, spacing, waveOrigin } from './surf.js'
import { barrels } from './barrels.js'
import { wakeWidth } from './wakes.js'

function noiseMap() {
  const data = new Uint8Array(256 * 256)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 256
  const m = new T.DataTexture(data, 256, 256, T.RedFormat)
  m.wrapS = m.wrapT = T.RepeatWrapping
  m.magFilter = T.LinearFilter
  m.minFilter = T.LinearMipMapLinearFilter
  m.generateMipmaps = true
  m.needsUpdate = true
  return m
}

// A seamless bank of short wind waves. Store their slopes in RG, then
// advect rotated copies at different speeds without moving the deck.
function windMap() {
  const size = 256
  const slopes = new Float32Array(size * size * 2)
  const data = new Uint8Array(slopes.length)
  const phase = Float32Array.from({ length: size }, (_, i) => Math.sin((2 * Math.PI * i) / size))
  for (let i = 1; i <= 48; i++) {
    const angle = 1.38 + 1.12 * Math.sin(i * 31.31)
    const freq = 3 + ((i * 17) % 47) * 0.44
    const a = Math.round(freq * Math.cos(angle)),
      b = Math.round(freq * Math.sin(angle))
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const f = phase[(x * a + y * b + i * i * 41) & 255] / freq
        const k = 2 * (x + y * size)
        slopes[k] += a * f
        slopes[k + 1] += b * f
      }
    }
  }
  for (let j = 0; j < data.length; j++) data[j] = Math.max(0, Math.min(255, 128 + slopes[j] * 11))
  const map = new T.DataTexture(data, size, size, T.RGFormat)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

const noise = `
uniform sampler2D grain;
uniform float time;
float n(vec2 p){return texture2D(grain,p/256.).r;}
float fbm(vec2 p){
  return .5*n(p)+.275*n(p*2.15)+.15*n(p*4.4)+.075*n(p*9.);
}
// Use the same lighting and moving streaks on both sides of the join
// between the swell and the folded lip.
vec3 tubeFace(vec3 p,float d,float curl) {
  float cover=smoothstep(.15,.95,curl);
  vec2 flow=vec2(p.x,p.y-.54*d-time*2.8);
  float refraction=fbm(flow*vec2(1.6,.68));
  flow.x+=.22*refraction+.06*sin(flow.y+p.x);
  float ribbon=fbm(flow*vec2(5.,.66));
  float ripple=fbm(flow*vec2(17.,2.8));
  vec3 water=mix(vec3(.016,.315,.575),vec3(.02,.76,.815),smoothstep(-.4,2.4,p.y));
  vec3 shadow=mix(vec3(.008,.135,.29),vec3(.01,.37,.49),smoothstep(-.1,3.8,p.y));
  water=mix(water,shadow,cover);
  water*=.96+.38*(refraction-.5)+.46*(ribbon-.5)+.37*(ripple-.5);
  return water+vec3(.13,.25,.27)*smoothstep(.59,.82,ribbon+.25*(ripple-.5));
}
`
export function ocean(scene, wakes) {
  const { width, height } = coastGrid
  const profile = new Uint16Array(2 * coastDistances.length)
  coastDistances.forEach((d, i) => {
    profile[2 * i] = T.DataUtils.toHalfFloat(d)
    profile[2 * i + 1] = T.DataUtils.toHalfFloat(
      shelfWidth(coastGrid.x + (i % width), coastGrid.z + Math.floor(i / width)),
    )
  })
  const coast = new T.DataTexture(profile, width, height, T.RGFormat, T.HalfFloatType)
  coast.magFilter = coast.minFilter = T.LinearFilter
  coast.needsUpdate = true
  const uniforms = {
    coast: { value: coast },
    bigDay: { value: 0 },
    point: { value: new T.Vector2(hmh.x, hmh.z) },
    reefCenter: { value: new T.Vector2(outside.x, outside.z) },
    rock: { value: new T.Vector2(rock.x, rock.z) },
    time: { value: 0 },
    grain: { value: noiseMap() },
    wind: { value: windMap() },
    blade: { value: new T.Vector3() },
    entry: { value: new T.Vector3(0, 0, -10) },
    board: { value: new T.Vector3() },
    motion: { value: new T.Vector3() },
    wakeMap: { value: wakes.texture },
    wakeOrigin: { value: wakes.origin },
  }
  const sky = new T.Mesh(
    new T.SphereGeometry(1800, 48, 32),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms,
      vertexShader: `
    varying vec3 dir;
    void main(){
      dir=position;
      gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);
    }`,
      fragmentShader:
        noise +
        `
    varying vec3 dir;
    void main(){
      vec3 d=normalize(dir);
      float y=max(.001,d.y);
      vec3 sun=normalize(vec3(-.69,.55,-.84));
      float a=max(0.,dot(d,sun));
      vec3 sky=mix(vec3(.83,.945,.98),vec3(.17,.665,.915),smoothstep(.0,.37,pow(y,.77)));
      sky=mix(sky,vec3(.025,.35,.74),min(1.,y*.98));
      sky+=vec3(.65,.38,.16)*pow(a,9.)+vec3(1.,.9,.6)*pow(a,90.);
      vec2 uv= d.xz/(y+.045)*3.2;
      uv.x+=time*.018;
      float c=fbm(uv+.62*fbm(uv*2.));
      float density=smoothstep(.525,.66,c)*smoothstep(.014,.092,y)*(1.-smoothstep(.29,.57,y));
      vec3 clouds=mix(vec3(.81,.897,.945),vec3(1.,.995,.971),smoothstep(.46,.61,fbm(uv+vec2(.18,.4)))+.16);
      sky=mix(sky,clouds,density);
      sky=mix(sky,vec3(.99,1.,1.),smoothstep(.9994,.9997,a));
      gl_FragColor=vec4(sky,1.);
    }`,
    }),
  )
  sky.frustumCulled = false
  sky.renderOrder = -20
  scene.add(sky)

  const geom = new T.PlaneGeometry(1, 1, 440, 440)
  geom.rotateX(-Math.PI / 2)
  const pos = geom.attributes.position
  // Keep the dense part of the grid around the board throughout the bay.
  function spread(u) {
    return (
      u * 188 +
      Math.sign(u) * (Math.pow(Math.abs(u) * 2, 4) * 145 + Math.pow(Math.abs(u) * 2, 16) * 1060)
    )
  }
  for (let i = 0; i < pos.count; i++) {
    const x = spread(pos.getX(i)),
      z = spread(pos.getZ(i))
    pos.setXYZ(i, x, 0, z)
  }
  const sea = new T.Mesh(
    geom,
    new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms,
      transparent: true,
      vertexShader: `
    uniform float time;
    varying vec3 world;
    varying vec4 wave;
    varying vec4 outerBreak;
    varying vec2 gradient;
    uniform vec3 board;
    uniform sampler2D coast;
    uniform float bigDay;
    uniform vec2 point,reefCenter;
    varying float lipScale;
    varying float ledge;
    void main(){
      vec2 p=position.xz+floor(board.xy*2.)*.5;
      vec2 uv=(p-vec2(${coastGrid.x}.0,${coastGrid.z}.0)+.5)/vec2(textureSize(coast,0));
      vec2 profile=texture(coast,uv).rg;
      ledge=profile.y;
      float x=p.x,z=p.y,dist=profile.x,t=time;
      float b=.103*x+1.35*sin(.095*x);
      float swellPhase=${speed.toFixed(3)}*t+b+(${waveOrigin.toFixed(3)})-z;
      float i=floor(swellPhase/${spacing.toFixed(3)}+.5);
      float d=${spacing.toFixed(3)}*i-swellPhase;
      vec2 crest=vec2(x,z-d);
      vec2 offset=crest-reefCenter;
      float outer=(1.-smoothstep(49.,102.,abs(offset.x)))*smoothstep(11.,60.,118.-offset.y)*(1.-smoothstep(0.,65.,-offset.y-14.));
      float size=sin(i*2.35);
      float giant=bigDay*(1.-step(.5,mod(i-11.,6.)));
      float inside=1.-smoothstep(28.,114.,length((crest-point-vec2(0.,21.))*vec2(1.,.77)));
      float pointFace=mix(1.72+.12*size,${bigFaces.inside}+.075*size,bigDay);
      float outerFace=mix(1.94+.2*size,${bigFaces.outside}+mix(.08*size-.02,.1,giant),bigDay);
      float h=mix(.53+.075*size+.045*cos(.072*x+i),pointFace,inside);
      float gain=mix(.855,mix(mix(.855,.832,inside),.824,outer),bigDay);
      h=mix(h,outerFace,outer)*gain*smoothstep(0.,30.,dist);
      float w=mix(4.2,3.65+1.5*(1.-smoothstep(-5.,0.,d)),outer);
      float peak=exp(-d*d/(w*w));
      float age=offset.y-28.+18.*tanh(offset.x/19.)+3.*size;
      float reef=smoothstep(-26.,-13.,offset.x)*(1.-smoothstep(40.,56.,offset.x));
      float curl=reef*smoothstep(0.,10.,age)*(1.-smoothstep(16.,25.,age));
      float crash=reef*smoothstep(11.,14.,age)*(1.-smoothstep(17.,24.,age));
      lipScale=mix(.75,1.,bigDay)+.04*giant;
      float wash=reef*smoothstep(12.,17.,age)*(1.-smoothstep(20.,40.,age));
      outerBreak=vec4(outer,curl,crash,wash);
      float chop=.07*sin(z*1.4-t*2.+.36*x)*sin(.7*x+t)+.055*sin(z*.56-t*1.6+x*.43)+.055*sin(z*.88-t*1.8-x*.24);
      float y=h*(peak-.2*cos(.2*d-1.6)*(1.-smoothstep(8.,24.,abs(d))))+chop*(.49+.51*outer);
      // Smooth normals from the profile and cross chop, independent of mesh triangles.
      float slopeD=h*(-2.*d*peak/(w*w)+.04*sin(.2*d-1.6)*(1.-smoothstep(8.,24.,abs(d))));
      float phase=z*1.4-t*2.+.36*x;
      vec2 chopSlope=.07*(cos(phase)*sin(.7*x+t)*vec2(.36,1.4)+vec2(.7*sin(phase)*cos(.7*x+t),0.))
        +.055*cos(z*.56-t*1.6+x*.43)*vec2(.43,.56)+.055*cos(z*.88-t*1.8-x*.24)*vec2(-.24,.88);
      gradient=(vec2(-.103-.12825*cos(.095*x),1.)*slopeD+chopSlope*(.49+.51*outer))
        *(1.-smoothstep(90.,345.,length(position.xz)));
      float br=max(inside*(1.-smoothstep(126.,155.,dist)),(1.-smoothstep(42.,66.,dist+4.*sin(.23*x+i))))*smoothstep(2.,11.,dist);
      world=vec3(x,y*(1.-smoothstep(90.,345.,length(position.xz))),z);
      wave=vec4(dist,-swellPhase,br,h);
      gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
    }`,
      fragmentShader:
        noise +
        `
    varying vec3 world;
    varying vec4 wave;
    varying vec4 outerBreak;
    varying vec2 gradient;
    uniform vec3 board,motion,blade,entry;
    uniform sampler2D wind,wakeMap;
    uniform vec2 wakeOrigin;
    vec2 waves(vec2 uv) {return texture2D(wind,uv).rg-.502;}
    vec3 reflectedSky(vec3 ray, float deep) {
      float y=max(.001,ray.y);
      vec3 sky=mix(vec3(.82,.93,.97),vec3(.11,.58,.87),smoothstep(.0,.56,y));
      vec2 p=ray.xz/(y+.07)*3.2;
      p.x+=.018*time;
      float cloud=smoothstep(.43,.69,fbm(p))*smoothstep(.015,.1,y)*(1.-smoothstep(.29,.57,y));
      sky=mix(sky,vec3(.98,.985,.99),cloud*.78);
      // A low ray on the shoreward side sees a darker headland.
      float land=smoothstep(.04,.65,ray.z)*(1.-smoothstep(.0,.24,y));
      sky=mix(sky,vec3(.18,.37,.38),land);
      return mix(mix(vec3(.03,.45,.46),vec3(.01,.17,.29),deep),sky,smoothstep(-.11,.095,ray.y));
    }
    uniform vec2 rock;
    varying float ledge;
    varying float lipScale;
    void main(){
      vec3 eye=cameraPosition-world;
      float far=length(eye);
      vec3 v=normalize(eye);
      vec2 p=world.xz,t=vec2(time*.31,time*.17);
      // Keep swash on the beach. A passing trough shouldn't expose a strip
      // of sand out in the navigable water.
      float depth=wave.x+clamp(world.y*13.5,-.85,.85);
      const float spacing=${spacing.toFixed(3)};
      float d=mod(wave.y+spacing*.5,spacing)-spacing*.5,br=wave.z;
      float shelf=fbm(p*.14);
      float deep=smoothstep(1.,92.,wave.x+(shelf-.5)*16.);
      mat2 turn=mat2(.8,.6,-.6,.8);
      vec2 longRip=waves(p*.073-vec2(.016,.09)*time);
      vec2 shortRip=waves(turn*p*.225+vec2(.028,-.136)*time+.026*longRip)*turn;
      vec2 capillary=waves(p*.68-vec2(-.077,.21)*time+.045*shortRip);
      vec2 chop=(.39*longRip+.27*shortRip+.17*capillary)*mix(.64,1.,smoothstep(0.,15.,depth));
      // The planted blade leaves a spreading ring. The rails produce
      // divergent ripples that bend the reflection beyond the foam.
      vec2 offset=p-board.xy;
      float behind=-dot(offset,motion.xy);
      vec2 across=vec2(-motion.y,motion.x);
      float side=abs(dot(offset,across));
      float wakeDist=side-.31-.165*behind-.13*shortRip.y;
      if(dot(offset,offset)<64.){
        float rippleAge=time-entry.z;
        vec2 radial=p-entry.xy;
        float r=length(radial);
        float front=r-.14-.86*rippleAge+.038*shortRip.x;
        float pulse=(1.-smoothstep(.0,.24,abs(front)))*(1.-smoothstep(.04,1.,rippleAge));
        chop+=radial/max(.08,r)*.24*sin(front*34.)*pulse;
        float rail=smoothstep(-1.3,-.25,behind)*(1.-smoothstep(.45,6.,behind));
        chop+=across*sign(dot(offset,across))*.14*sin(23.*wakeDist)*motion.z*rail
          *(1.-smoothstep(.04,.65,abs(wakeDist)));
      }
      vec3 norm=normalize(vec3(-gradient.x+chop.x,1.,-gradient.y+chop.y));
      float ripple=chop.y;
      float facing=clamp(dot(v,norm),0.,1.);
      vec3 ref=reflect(-v,norm);
      vec3 sun=normalize(vec3(-.69,.55,-.84));
      float glint=max(0.,dot(ref,sun));
      float outer=outerBreak.x,curl=outerBreak.y,crash=outerBreak.z;
      // The bottom shows through clear shallow water. Moving light patterns
      // break up as the path through the water lengthens.
      vec2 floorUV=p+chop*min(1.5,max(0.,depth*.12));
      vec2 rays=waves(floorUV*.069+t*.08)+waves(turn*floorUV*.091-t*.06);
      float caustic=pow(max(0.,1.-abs(rays.x+rays.y)*2.8),6.);
      vec3 bottom=mix(vec3(.24,.76,.69),vec3(.025,.565,.6),smoothstep(1.,24.,depth));
      bottom*=.72+.48*shelf+.17*fbm(floorUV*.95)+caustic*.23;
      // The sand channel in the cove runs out between darker, patchy
      // reef flats. This is purely optical and never grounds the board.
      float cove=1.-smoothstep(8.,30.,abs(p.x-96.+.12*depth));
      float sandLane=max(cove,1.-smoothstep(4.,14.,abs(p.x-198.)));
      float reefFlat=smoothstep(.33,.64,shelf+.13*chop.y+.08*ledge-.18*sandLane);
      reefFlat*=smoothstep(.5,6.,depth)*(1.-smoothstep(32.,94.,depth));
      bottom=mix(bottom,vec3(.09,.34,.30)*(.86+.4*shelf+caustic*.24),reefFlat*.86);
      bottom+=vec3(.028,.15,.062)*sandLane*(1.-smoothstep(6.,65.,depth));
      vec3 sea=mix(bottom,vec3(.008,.225,.36),deep);
      sea=mix(sea,vec3(.006,.16,.315),smoothstep(94.,250.,wave.x));
      // Light transmitted through thin, steep crests.
      float crestLight=smoothstep(.04,1.65,world.y)*(.58+.42*norm.z);
      float through=smoothstep(.04,.8,norm.z)*(.48+.52*deep);
      sea*=.95+.19*chop.y+.11*chop.x-.2*smoothstep(.12,.75,-norm.z);
      sea+=vec3(.006,.32,.24)*(crestLight+.72*through)*(.8+.36*shelf);
      sea+=vec3(.035,.12,.1)*pow(max(0.,dot(-v,sun)),4.)*crestLight;
      sea*=1.-.31*curl*smoothstep(0.,2.,d)*(1.-smoothstep(4.,6.,d));
      float fresnel=.035+.83*pow(1.-facing,4.);
      vec3 sky=reflectedSky(ref,deep);
      sea=sqrt(mix(sea*sea,sky*sky,fresnel));
      float detail=fbm(p*15.-t*3.);
      float pocket=smoothstep(.08,.38,curl)*smoothstep(-2.,0.,d)*(1.-smoothstep(2.95,6.6,d));
      if(pocket>0.) sea=mix(sea,tubeFace(world,d,curl),pocket);
      float shadow=length(vec2(behind*.72,side*1.9));
      sea*=1.-.45*board.z*(1.-smoothstep(.22,1.3,shadow));
      float sunDisk=2.3*pow(glint,1300.)+.36*pow(glint,115.)+.042*pow(glint,12.);
      sea+=vec3(1.,.945,.77)*sunDisk*(1.-pocket)*smoothstep(-.1,.12,ref.y);
      float lace=fbm(p*vec2(3.2,5.6)-t*1.4+longRip*1.65);
      float windward=fbm(vec2(p.x*.22-time*.19,d*.43-time*.25));
      float broken=abs(d-.65+(windward-.5)*4.+ripple*2.);
      float cap=1.-smoothstep(.1,1.4+br*3.1,broken);
      float foam=smoothstep(.76,1.02,cap*(.22+.46*br)+lace*.72+.28*(detail-.5)+.37*(windward-.5))*smoothstep(.26,.65,wave.w);
      foam+=smoothstep(.65,.86,lace+.19*cap+.31*(windward-.5))*br*(1.-smoothstep(.2,8.,abs(d+1.4)));
      float impact=abs(d-(5.9*curl-crash*.9)*lipScale+ripple*2.+shelf-.5);
      foam+=crash*(1.-smoothstep(.72,4.2,impact))*smoothstep(.19,.62,lace)*1.45;
      foam+=outer*smoothstep(.6,.81,lace)*(1.-smoothstep(.1,1.45,abs(d)))*(1.-pocket);
      // Leave patches of broken foam on the back of a spent section.
      float boil=outerBreak.w*(1.-smoothstep(1.2,6.6,abs(d-.3+2.6*(shelf-.5))));
      foam+=boil*smoothstep(.35,.68,lace+.28*ripple);
      // A low wash spreads from the seaward edge of the exposed rock.
      float rockDist=length((p-rock)*vec2(.65,1.))+.38*ripple;
      float washPulse=1.-smoothstep(.5,5.,abs(d-.8));
      foam+=(1.-smoothstep(1.25,2.1+washPulse*1.65,rockDist))*smoothstep(.29,.64,lace+.18*washPulse);
      float edge=depth+(lace-.5)*1.1;
      float rim=smoothstep(.1,1.8,ledge)*(1.-smoothstep(.4,2.4+ledge,edge));
      foam+=rim*smoothstep(.24,.74,lace+.28*washPulse+.1*ripple);
      foam+=1.-smoothstep(.25,1.4,edge);
      foam+=smoothstep(.55,.7,lace+.2*(1.-smoothstep(0.,3.4,depth)))*(1.-smoothstep(1.,4.7,depth));
      float wash=(1.-smoothstep(.015,.21+.023*max(behind,0.),abs(wakeDist)))+.46*(1.-smoothstep(.01,.48,side))*smoothstep(.8,1.5,behind);
      float ring=abs(length(p-blade.xy)-.14+ripple*.13);
      foam+=blade.z*(1.-smoothstep(.025,.135,ring))*(.5+lace);
      float trail=motion.z*smoothstep(-1.06,.16,behind)*(1.-smoothstep(.93,6.,behind));
      float wake=smoothstep(.3,.96,wash*trail+lace*.74+detail*.29-.32)*trail;
      foam+=wake*(1.-smoothstep(.6,3.2,behind)*curl)*(1.-.55*pocket);
      // Both rails shed whitewater that fans out and breaks into bubbles.
      vec2 wakeUV=(p-wakeOrigin+.28*chop+.14*longRip)/${wakeWidth.toFixed(1)};
      float churn=texture2D(wakeMap,wakeUV).r;
      float froth=churn+1.02*(lace-.5)+.67*(detail-.5);
      float streak=smoothstep(.04,.76,froth)*smoothstep(.01,.21,churn)*(.54+.72*detail);
      foam=max(foam,streak);
      vec3 white=mix(vec3(.57,.786,.84),vec3(1.,.997,.96),smoothstep(.14,.81,.56*lace+.64*detail+.12*norm.y));
      white-=vec3(.32,.17,.09)*pocket;
      foam*=.86+.25*detail;
      sea=mix(sea,white,clamp(foam,0.,1.));
      sea=mix(sea,vec3(.73,.88,.95),smoothstep(120.,470.,far)*.81);
      gl_FragColor=vec4(sea,smoothstep(-.24,.15,edge));
    }`,
    }),
  )
  scene.add(sea)
  const roll = barrels(scene, uniforms, noise)
  return (p) => {
    roll(p)
    uniforms.bigDay.value = Number(p.bigDay)
    uniforms.time.value = p.t
    const { blade, contact } = p.paddle
    const entry = uniforms.entry.value
    if (entry.z > p.t) entry.z = -10
    if (blade && p.mode === 'paddle' && contact > 0.1 && uniforms.blade.value.z <= 0.1)
      entry.set(blade.x, blade.z, p.t)
    uniforms.blade.value.set(blade?.x ?? 0, blade?.z ?? 0, p.mode === 'paddle' ? contact : 0)
    uniforms.board.value.set(p.x, p.z, p.wet)
    uniforms.motion.value.set(
      Math.sin(p.yaw),
      -Math.cos(p.yaw),
      p.wet * Math.min(1.4, Math.abs(p.v) / 4.3),
    )
  }
}
