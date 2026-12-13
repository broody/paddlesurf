import { outside } from './bay.js'
import * as T from 'three'
import { breaker, crest, nextWave, surface, smooth, sin, cos, mix, PI } from './surf.js'

const columns = 360,
  rows = 58
const stride = rows + 1
const beads = 42

function dynamic(geometry, name, size, count) {
  const attr = new T.BufferAttribute(new Float32Array(count * size), size)
  geometry.setAttribute(name, attr.setUsage(T.DynamicDrawUsage))
  return attr
}

// Separate the spray swept offshore from the denser cloud kicked up at impact.
// Give each particle its own phase so the spray stays continuous as the lip peels.
function spindrift(scene, uniforms, noise) {
  const count = columns * beads
  const geometry = new T.BufferGeometry()
  const position = dynamic(geometry, 'position', 3, count)
  const data = dynamic(geometry, 'spray', 3, count)
  const height = { value: 1 }
  const points = new T.Points(
    geometry,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { ...uniforms, viewportHeight: height },
      vertexShader: `
      attribute vec3 spray;
      uniform float viewportHeight;
      varying vec2 mist;
      void main(){
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
        gl_PointSize=clamp(spray.x*viewportHeight*.5*projectionMatrix[1][1]/max(.1,gl_Position.w),1.,200.);
        mist=spray.yz;
      }`,
      fragmentShader:
        noise +
        `
      varying vec2 mist;
      void main(){
        vec2 uv=gl_PointCoord-.5;
        float density=1.-smoothstep(.04,.5,length(uv));
        float cloud=fbm(uv*5.+mist.y);
        gl_FragColor=vec4(vec3(.81,.928,1.)+.21*(cloud-.45),mist.x*density*smoothstep(.15,.55,cloud));
      }`,
    }),
  )
  const size = new T.Vector2()
  points.onBeforeRender = (renderer) => {
    height.value = renderer.getDrawingBufferSize(size).y
  }
  points.frustumCulled = false
  points.renderOrder = 1
  scene.add(points)
  let used = 0
  const seed = Float32Array.from({ length: count * 3 }, () => Math.random())
  return {
    emit(col, x, z, t, roof, tip, level, reach, curl, crash, scale) {
      for (let k = 0; k < beads; k++) {
        const id = (col * beads + k) * 3
        const u = seed[id],
          v = seed[id + 1],
          w = seed[id + 2]
        const life = (t * (1.15 + 0.73 * w) + u) % 1
        const plume = k < 21,
          edge = !plume && k < 32,
          fine = k % 3 === 0
        if (plume && crash < 0.01) continue
        const height = 4 * life * (1 - life) * scale
        const y = plume
          ? level + height * (0.45 + 2.85 * v)
          : edge
            ? tip + 0.45 * height * v - life * life * 1.6
            : roof + height * (0.24 + v * 0.93)
        const d = plume
          ? reach + life * (w * 6.4 - 3.4)
          : edge
            ? reach + life * (w - 0.58)
            : reach * 0.56 - life * (1 + 3 * w)
        const strength = plume ? crash : edge ? curl * (1 - crash) : smooth(0.1, 0.8, curl)
        const r = fine
          ? 0.022 + 0.05 * w
          : (0.19 + life * 0.86) * (plume ? 2.45 : edge ? 0.87 : 1.37)
        const alpha =
          (fine ? 0.8 : plume ? 0.54 : edge ? 0.34 : 0.24) * strength * (1 - life * life)
        position.setXYZ(used, x + life * (w - (plume ? 2.8 : 0.77)), y, z + d)
        data.setXYZ(used++, r * scale, alpha, u * 230)
      }
    },
    finish(visible) {
      points.visible = visible && used > 0
      geometry.setDrawRange(0, used)
      position.needsUpdate = data.needsUpdate = points.visible
      used = 0
    },
  }
}

// Trace the underside up from the face and over the hollow, round the
// falling edge, then return over the back of the swell. Coordinates in
// each vertical section are (distance shoreward from the crest, height).
function sheet(scene, material, uniforms, noise) {
  const geometry = new T.PlaneGeometry(1, 1, rows, columns)
  const position = geometry.attributes.position.setUsage(T.DynamicDrawUsage)
  const offset = dynamic(geometry, 'distanceFromCrest', 1, position.count)
  const state = dynamic(geometry, 'section', 4, position.count)
  const lip = new T.Mesh(geometry, material)
  lip.frustumCulled = false
  lip.castShadow = true
  scene.add(lip)
  const spray = spindrift(scene, uniforms, noise)
  return ({ t, bigDay, x: boardX, z: boardZ }, i) => {
    const center = crest(outside.x, t, i) - outside.z
    const distance = Math.hypot(boardX - outside.x, boardZ - outside.z - center)
    lip.visible = center < 80 && center > -8 && distance < 245
    if (!lip.visible) return spray.finish(false)
    // Fade down into the lower resolution swell in the distance.
    const detail = 1 - smooth(112, 245, distance)
    let first = columns,
      last = 0
    for (let col = 0; col <= columns; col++) {
      const x = outside.x - 28 + col * 0.24
      const { z, age, curl, reach, drop, crash, scale } = breaker(x, t, i, bigDay)
      if (curl < 0.01) {
        const start = col * stride
        for (let j = start; j < start + stride; j++) {
          position.setXYZ(j, x, -1.6, z)
          state.setXYZW(j, 0, 0, 0, 0)
        }
        continue
      }
      first = Math.min(first, col)
      last = col
      const top = surface(x, z, t, bigDay)
      const level = surface(x, z + reach, t, bigDay)
      const collapse = smooth(13, 20, age)
      const growth = smooth(0.03, 0.46, curl)
      const feather =
        (0.065 * sin(3.1 * x + 4 * t) +
          0.046 * sin(8.7 * x - 6 * t) +
          0.028 * cos(13.6 * x + 7 * t)) *
        curl
      const roof = top + scale * (0.29 * curl - 1.6 * collapse)
      const tip = mix(top + 0.08 * curl, level - 0.46 * scale, drop ** 1.83) + feather
      const radius = scale * growth * (0.17 + 0.13 * drop + 0.42 * crash)
      const angle = 0.13 + 1.65 * smooth(0.05, 0.98, drop)
      const dy = -sin(angle),
        dz = cos(angle)
      const span = reach / 5.9
      const crown = 3.24 * span
      let index = col * stride
      function put(d, y, flow) {
        position.setXYZ(index, x, mix(-1.6, mix(top - 0.68, y, growth), detail), z + d)
        offset.setX(index, d)
        state.setXYZW(index++, flow, curl, crash, drop)
      }
      function curve(n, start, end, z0, y0, z1, y1, z2, y2, z3, y3) {
        for (let j = 0; j < n; j++) {
          const f = j / n,
            g = 1 - f,
            a = g * g * g,
            b = 3 * g * g * f,
            c = 3 * g * f * f,
            h = f * f * f
          put(
            a * z0 + b * z1 + c * z2 + h * z3,
            a * y0 + b * y1 + c * y2 + h * y3,
            mix(start, end, f),
          )
        }
      }
      // A steep, concave wall feeds into a horizontal roof. The free edge
      // follows the same reach and drop as the board's impact test.
      curve(
        16,
        0,
        0.46,
        3.35 * span,
        0.2 * top,
        1.08 * span,
        0.86 * top,
        1.86 * span,
        roof,
        crown,
        roof,
      )
      const pull = span * (0.88 + 0.84 * drop)
      const inner = reach + dy * radius,
        low = tip - dz * radius
      curve(
        14,
        0.46,
        0.95,
        crown,
        roof,
        crown + 1.15 * span,
        roof,
        inner - dz * pull,
        low - dy * pull,
        inner,
        low,
      )
      for (let j = 0; j < 8; j++) {
        const a = (PI * j) / 8
        put(
          reach + radius * (dy * cos(a) + dz * sin(a)),
          tip + radius * (dy * sin(a) - dz * cos(a)),
          0.95 + j * 0.0125,
        )
      }
      const outer = reach - dy * radius,
        high = tip + dz * radius
      const ridge = roof + 0.57 * span + 0.3 * crash
      curve(
        12,
        1.05,
        1.55,
        outer,
        high,
        outer - dz * pull,
        high - dy * pull * 1.5,
        crown + 1.63 * span,
        ridge,
        crown,
        ridge,
      )
      curve(8, 1.55, 2, crown, ridge, 0.65 * span, ridge, -0.91, top + 0.22, -1.85, top - 1.42)
      put(-1.85, top - 1.42, 2)
      if (curl > 0.1 && col < columns && distance < 112)
        spray.emit(
          col,
          x,
          z,
          t,
          ridge,
          tip,
          level,
          reach,
          curl,
          crash,
          scale * (1 - smooth(80, 112, distance)),
        )
    }
    lip.visible = last >= first
    if (lip.visible) geometry.setDrawRange((first - 1) * rows * 6, (last - first + 2) * rows * 6)
    spray.finish(lip.visible)
    position.needsUpdate = state.needsUpdate = offset.needsUpdate = true
  }
}

export function barrels(scene, uniforms, noise) {
  const material = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader:
      noise +
      `
      attribute vec4 section;
      attribute float distanceFromCrest;
      varying vec3 world;
      varying vec4 params;
      varying float offset;
      void main(){
        params=section;
        world=position;
        offset=distanceFromCrest;
        float rim=1.-smoothstep(.02,.4,abs(section.x-1.));
        vec2 uv=vec2(world.x*1.7,section.x*10.-time*2.7);
        float churning=section.z*smoothstep(.1,.8,section.x);
        vec2 rough=vec2(fbm(uv),fbm(uv+13.))-.5;
        world.yz+=rough*section.y*(.065+.36*rim+.96*churning);
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:
      noise +
      `
      varying vec3 world;
      varying vec4 params;
      varying float offset;
      void main(){
        float f=params.x, curl=params.y, crash=params.z, drop=params.w;
        vec3 view=normalize(cameraPosition-world);
        vec3 normal=normalize(cross(dFdx(world),dFdy(world)));
        float inner=1.-smoothstep(.95,1.05,f);
        float edge=1.-abs(f-1.);
        // Wind pulls spray back over the crest as water streams up the
        // inside and accelerates down the lip.
        vec2 uv=vec2(world.x,edge*8.-time*3.4);
        float swell=fbm(uv*vec2(.83,.48));
        uv.x+=.22*swell+.065*sin(uv.y+world.x);
        float lines=fbm(uv*vec2(5.,.66));
        float ripple=fbm(uv*vec2(17.,2.8));
        float froth=fbm(uv*vec2(3.4,3.1)+swell*3.);
        float bubbles=fbm(uv*vec2(13.,14.)+froth);
        float grazing=pow(1.-clamp(dot(view,normal),0.,1.),3.);
        float light=smoothstep(.09,.86,edge+.28*(swell-.5));
        vec3 deep=vec3(.008,.25,.435);
        vec3 jade=vec3(.023,.785,.75);
        vec3 wall=mix(deep,jade,light);
        wall*=.96+.34*(swell-.5)+.46*(lines-.5)+.32*(ripple-.5);
        wall*=1.-inner*curl*(.16+.15*drop)*(1.-smoothstep(.37,.84,f));
        wall+=vec3(.19,.39,.39)*(grazing*.59+.65*smoothstep(.60,.82,lines+.25*(ripple-.5)));
        wall+=vec3(.2,.35,.32)*smoothstep(.64,.83,ripple)*light;
        float churn=crash*smoothstep(.12,.59,f);
        float aeration=edge+.26*(froth-.5)+.15*(bubbles-.5)+.17*(lines-.5)+.66*churn;
        float foam=smoothstep(.80,.98,aeration);
        foam+=.65*smoothstep(.68,.86,froth+.27*(bubbles-.5))*smoothstep(.25,.78,edge);
        vec3 white=mix(vec3(.46,.725,.83),vec3(1.,1.,.98),clamp(.39+.19*normal.y+.69*(froth-.29)+.85*(bubbles-.46)+.17*(1.-inner),0.,1.));
        wall=mix(wall,white,min(foam,1.));
        float join=1.-smoothstep(.16,.42,f);
        if(join>0.) wall=mix(wall,tubeFace(world,offset,curl),join*(1.-crash*.9));
        wall=mix(wall,vec3(.66,.86,.93),smoothstep(80.,290.,length(cameraPosition-world))*.7);
        gl_FragColor=vec4(wall,1.);
      }`,
  })
  const bands = [sheet(scene, material, uniforms, noise), sheet(scene, material, uniforms, noise)]
  return (p) => {
    const i = nextWave(outside.x, outside.z + 80, p.t)
    bands[0](p, i)
    bands[1](p, i + 1)
  }
}
