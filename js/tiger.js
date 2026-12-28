// Cursor-following white tiger: a portrait on a sculpted relief mesh, with live eyes.
//   const tiger = await createTiger(canvas, { assets: 'assets/' });
//   tiger.setEyes('ice' | 'amber' | 'violet');  tiger.blink();  tiger.dispose();
//   tiger.setFrame({ x, y, zoom, focus });  puts the head's `focus` point at x, y (-1..1 of the canvas)
import * as THREE from 'three';

const LOOKS = {
  ice:    { iris: '#4f9fd0', glow: '#1f9dff', fill: '#3f74c8' },
  amber:  { iris: '#d98a1f', glow: '#ff7a14', fill: '#3f74c8' },
  violet: { iris: '#8a70d8', glow: '#7a4dff', fill: '#c0486a' },
};
const MAX_YAW = 0.27, MAX_PITCH = 0.16;

const tigerVert = /* glsl */`
attribute float aHead;
uniform vec3 uTurn; uniform vec3 uPivot; uniform float uBreath;
varying vec2 vUv; varying vec3 vN; varying vec3 vP;
mat3 turn(vec3 a){
  float cx=cos(a.x),sx=sin(a.x),cy=cos(a.y),sy=sin(a.y),cz=cos(a.z),sz=sin(a.z);
  mat3 X=mat3(1.,0.,0., 0.,cx,sx, 0.,-sx,cx);
  mat3 Y=mat3(cy,0.,-sy, 0.,1.,0., sy,0.,cy);
  mat3 Z=mat3(cz,sz,0., -sz,cz,0., 0.,0.,1.);
  return Y*X*Z;
}
void main(){
  vUv=uv;
  mat3 R=turn(uTurn*mix(.12,1.,aHead));
  vec3 p=R*(position-uPivot)+uPivot;
  p.y+=uBreath*.006;
  p.xy*=1.+uBreath*.004*(1.-aHead);
  vN=R*normal; vP=p;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;

const tigerFrag = /* glsl */`
precision highp float;
uniform sampler2D uMap, uMask;
uniform vec4 uEyeL, uEyeR;            // centre.xy, iris radius, unused (uv space)
uniform vec2 uGaze, uTexel; uniform float uLid, uPupil;
uniform vec3 uIris, uGlow, uLight, uFill;    // uLight: the glow's position in world space
varying vec2 vUv; varying vec3 vN; varying vec3 vP;
float hash(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float lum(vec3 c){return dot(c,vec3(.3,.59,.11));}

// Height of the brow over the eye: heavy, and lower towards the nose (in = 1 at the inner corner).
float brow(vec2 q,float inner){return .36-.40*inner-.14*q.x*q.x;}

vec3 eyeball(vec2 uv, vec4 e, float inner){
  vec2 q=(uv-e.xy)/e.z;                     // 1 = iris edge at rest
  vec2 g=uGaze*vec2(.42,.26);
  vec2 d=q-g; d/=1.-.10*dot(g,g);           // slight foreshortening off-axis
  float r=length(d);
  // periodic noise in the angle, so there is no seam at +-pi
  vec2 dir=d/max(r,1e-4);
  float fib=noise(dir*13.+r*1.3)*.6+noise(dir*31.+r*2.)*.4;
  float fine=noise(dir*64.+r*3.);
  vec3 c=uIris*(.05+.30*smoothstep(1.,.40,r))*(.25+1.25*fib)*(.55+.9*fine);
  c+=(uIris*.16+vec3(.035,.03,.02))*smoothstep(.66,.34,r)*(.3+fib);
  c*=.75+.95*smoothstep(.45,-.8,d.y);          // light pools in the lower iris
  c*=mix(1.,.03,smoothstep(.62,.98,r));     // limbal ring
  vec3 white=mix(vec3(.12,.10,.10),vec3(.02,.016,.018),smoothstep(.95,1.7,length(q)));
  c=mix(c,white,smoothstep(.97,1.07,r));
  c*=smoothstep(uPupil-.035,uPupil+.035,r); // pupil
  c*=1.-.93*smoothstep(-.55,.05,q.y-brow(q,inner));       // shade from the upper lid
  vec2 h=q-vec2(-.20,.12)-g*.25;            // catchlights sit on the cornea
  c+=vec3(.95,.98,1.)*smoothstep(.13,.06,length(h*vec2(1.,1.35)))*.8;
  c+=mix(vec3(1.),uGlow,.6)*.18*smoothstep(.10,.03,length(q-vec2(.34,-.30)-g*.25));
  return c;
}

void main(){
  vec4 tex=texture2D(uMap,vUv);
  vec4 mask=texture2D(uMask,vUv);           // r: eye opening, g: edge proximity
  vec3 col=tex.rgb;
  bool left=vUv.x<.5; vec4 e=left?uEyeL:uEyeR;
  float open=mask.r;
  if(tex.a<.02) discard;
  if(open>.003){
    vec2 q=(vUv-e.xy)/e.z;
    float inner=clamp(left?q.x:-q.x,-1.3,1.3);
    vec3 ball=eyeball(vUv,e,inner);
    // The upper lid comes down as a slightly bowed line, carrying brow fur with it.
    float edge=mix(brow(q,inner),-1.25-.18*q.x*q.x,uLid);
    float shut=smoothstep(edge-.06,edge+.06,q.y);
    vec3 fur=texture2D(uMap,vec2(vUv.x,e.y+e.z*(1.5+(q.y-edge)*.42))).rgb;
    vec3 lid=mix(vec3(.05,.043,.043),fur*.55,.10+.75*smoothstep(edge+.12,edge+1.1,q.y));
    lid*=.12+.88*smoothstep(edge,edge+.28,q.y);   // lash line
    col=mix(col,mix(ball,lid,shut),open);
  }
  // Fine relief from the fur itself on top of the sculpted normal.
  float l0=lum(tex.rgb);
  vec2 dl=vec2(lum(texture2D(uMap,vUv+vec2(uTexel.x,0.)).rgb)-l0,lum(texture2D(uMap,vUv+vec2(0.,uTexel.y)).rgb)-l0);
  vec3 N=normalize(vN);
  vec3 F=normalize(N-vec3(dl*1.6*(1.-open),0.));
  vec3 V=normalize(cameraPosition-vP);
  // Neutral studio key, high and frontal.
  float key=max(dot(F,normalize(vec3(-.25,.55,1.))),0.);
  vec3 lit=col*(.13+1.0*pow(key,1.9));
  float lowlight=smoothstep(.10,.34,vUv.y);  // the light stays on the face
  lit*=.10+.90*lowlight;
  // Coloured light spilling round from the glow behind the head.
  vec3 L=uLight-vP; float dist=length(L); L/=dist;
  float rim=pow(1.-max(dot(N,V),0.),1.6);
  float side=smoothstep(-.35,.75,dot(F,L));
  float fall=1.7/(1.+dist*dist*1.5);
  float strand=.10+1.35*l0;
  rim*=smoothstep(.24,.46,vUv.y);           // the ruff shades the neck
  lit+=uGlow*side*(rim*2.6+mask.g*1.5+.06)*fall*strand*(1.-open);
  // A second, dimmer colour from the other side, so both edges are drawn.
  vec3 K=normalize(vec3(uLight.x>0.?-1.:1.,.1,-.25));
  lit+=uFill*smoothstep(-.1,.8,dot(F,K))*(rim*1.5+mask.g*.9)*strand*(1.-open)*smoothstep(.0,.35,abs(uLight.x));
  lit=mix(lit,col*1.05,open);               // eyes stay luminous
  lit=max(lit,0.);
  float a=tex.a*smoothstep(.015,.20,vUv.y);
  lit*=smoothstep(.0,.36,vUv.y);
  gl_FragColor=vec4(pow(max(lit,0.),vec3(1./2.2)),a);
}`;

const backFrag = /* glsl */`
precision highp float;
uniform vec2 uRes, uOrb; uniform float uZoom; uniform vec3 uGlow; varying vec2 vUv;
float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){
  vec2 p=(vUv-.5)*vec2(uRes.x/uRes.y,1.)*2.;
  float d=length(p-uOrb)/uZoom;
  vec3 c=vec3(.0012,.0022,.0038);
  c+=uGlow*(.60*exp(-d*d*9.)+.11*exp(-d*d*2.6)+.012*exp(-d*.9));
  c+=mix(uGlow,vec3(1.),.3)*.22*exp(-d*d*28.);
  c*=(1.-.6*smoothstep(.5,2.1,length(p)))*(.25+.75*smoothstep(-1.,-.25,p.y));
  c=pow(c,vec3(1./2.2));
  gl_FragColor=vec4(c+(hash(gl_FragCoord.xy)-.5)/170.,1.);
}`;

const snowVert = /* glsl */`
attribute float aSeed; uniform float uTime,uScale; uniform vec3 uLight; varying float vA;
void main(){
  vec3 p=position;
  p.y=mod(p.y-uTime*(.025+.03*aSeed)+1.6,3.2)-1.6;
  p.x+=sin(uTime*(.2+aSeed*.3)+aSeed*40.)*.10;
  vec4 mv=viewMatrix*vec4(p,1.);
  gl_PointSize=uScale*(.006+.012*aSeed*aSeed)/-mv.z;
  vA=(.12+1.1*exp(-2.2*distance(p.xy,uLight.xy)))*(.35+.65*aSeed);
  gl_Position=projectionMatrix*mv;
}`;
const snowFrag = /* glsl */`
precision highp float; uniform vec3 uGlow; varying float vA;
void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(mix(uGlow,vec3(1.),.55),smoothstep(1.,.1,d)*vA*.55);}`;

const linear = hex => new THREE.Color(hex);   // three stores colours in linear space

export async function createTiger(canvas, { assets = 'assets/', eyes = 'ice', frame = {} } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const loader = new THREE.TextureLoader();
  const [map, mask, meta] = await Promise.all([
    loader.loadAsync(assets + 'tiger.webp'),
    loader.loadAsync(assets + 'tiger-mask.png'),
    fetch(assets + 'tiger.json').then(ok).then(r => r.json()),
  ]);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(20, 1, 0.1, 30);
  const look = LOOKS[eyes] ?? LOOKS.ice;
  const glow = { value: linear(look.glow) }, iris = { value: linear(look.iris) }, fill = { value: linear(look.fill) };
  const glowTo = glow.value.clone(), irisTo = iris.value.clone(), fillTo = fill.value.clone();
  const light = { value: new THREE.Vector3(0.7, 0.2, -0.35) };

  const back = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, fragmentShader: backFrag,
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,1.,1.);}',
    uniforms: { uRes: { value: new THREE.Vector2(1, 1) }, uOrb: { value: new THREE.Vector2() }, uZoom: { value: 1 }, uGlow: glow },
  }));
  back.frustumCulled = false; back.renderOrder = -2;
  scene.add(back);

  const tigerMat = new THREE.ShaderMaterial({
    vertexShader: tigerVert, fragmentShader: tigerFrag, transparent: true,
    uniforms: {
      uMap: { value: map }, uMask: { value: mask },
      uTexel: { value: new THREE.Vector2(1.5 / map.image.width, 1.5 / map.image.height) },
      uEyeL: { value: new THREE.Vector4(...meta.eyes[0]) }, uEyeR: { value: new THREE.Vector4(...meta.eyes[1]) },
      uPivot: { value: new THREE.Vector3(...meta.pivot) }, uTurn: { value: new THREE.Vector3() },
      uGaze: { value: new THREE.Vector2() }, uLid: { value: 0 }, uPupil: { value: 0.34 }, uBreath: { value: 0 },
      uGlow: glow, uIris: iris, uLight: light, uFill: fill,
    },
  });
  const mesh = new THREE.Mesh(reliefGeometry(meta), tigerMat);
  mesh.frustumCulled = false;
  scene.add(mesh);

  const snow = makeSnow(glow, light);
  scene.add(snow);

  // --- input: a target in head space, -1..1 on both axes ---
  const target = new THREE.Vector2(), gaze = new THREE.Vector2(), head = new THREE.Vector2(), vel = new THREE.Vector2();
  const pointer = new THREE.Vector2();       // -1..1 across the canvas
  const REST = { x: 0, y: 0, zoom: 1, focus: [0, 0] };
  let want = { ...REST, ...frame };
  const at = { x: want.x, y: want.y, zoom: want.zoom, fx: want.focus[0], fy: want.focus[1] };
  const off = new THREE.Vector2();
  const orb = new THREE.Vector2(0.55, 0.1);
  let lastInput = -Infinity, half = { w: 1, h: 1 }, blinkAt = 2.5, blinkT = -1, breathT = 0;
  const onMove = e => {
    const r = canvas.getBoundingClientRect();
    pointer.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2);
    lastInput = performance.now();
  };
  const onLeave = () => { lastInput = -Infinity; };
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerdown', onMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeave);

  function resize() {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Frame the head: fill the height on wide screens, the width on phones.
    const hh = Math.max(1.02, 0.86 / camera.aspect);
    half = { w: hh * camera.aspect, h: hh };
    camera.position.set(0, 0, hh / Math.tan(THREE.MathUtils.degToRad(10)));
    camera.updateProjectionMatrix();
    back.material.uniforms.uRes.value.set(w, h);
    snow.material.uniforms.uScale.value = renderer.domElement.height / 2 / Math.tan(THREE.MathUtils.degToRad(10));
  }
  const ro = new ResizeObserver(resize); ro.observe(canvas); resize();

  function step(dt, now) {
    const t = now / 1000, calm = reduced.matches;

    // Glide to the requested framing by shifting the lens, so the head is never seen from an odd angle.
    const ease = calm ? 1 : 1 - Math.exp(-3.4 * dt);
    at.x += (want.x - at.x) * ease; at.y += (want.y - at.y) * ease; at.zoom += (want.zoom - at.zoom) * ease;
    at.fx += (want.focus[0] - at.fx) * ease; at.fy += (want.focus[1] - at.fy) * ease;
    off.set(at.x * half.w - at.fx * at.zoom, at.y * half.h - at.fy * at.zoom);
    const px = (pointer.x * half.w - off.x) / Math.sqrt(at.zoom);
    const py = (pointer.y * half.h - off.y - meta.focus[1] * at.zoom) / Math.sqrt(at.zoom);
    target.set(THREE.MathUtils.clamp(px / Math.min(1.1, half.w * 0.9), -1, 1), THREE.MathUtils.clamp(py / 0.95, -1, 1));
    let tx = target.x, ty = target.y;
    if (now - lastInput > 4000) {            // nobody there: look around slowly
      tx = calm ? 0 : Math.sin(t * 0.43) * 0.5 + Math.sin(t * 0.91) * 0.16;
      ty = calm ? 0 : Math.sin(t * 0.31 + 1) * 0.28;
    }
    // Eyes snap to the target, the heavy head follows on a damped spring.
    gaze.x = THREE.MathUtils.damp(gaze.x, tx, 11, dt); gaze.y = THREE.MathUtils.damp(gaze.y, ty, 11, dt);
    const k = 26, c = 9.2;
    vel.x += ((tx - head.x) * k - vel.x * c) * dt; vel.y += ((ty - head.y) * k - vel.y * c) * dt;
    head.addScaledVector(vel, dt);

    const u = tigerMat.uniforms;
    u.uTurn.value.set(-head.y * MAX_PITCH, head.x * MAX_YAW, -head.x * 0.045 - vel.x * 0.01);
    // The part of the look the head has not covered yet is left to the eyes.
    u.uGaze.value.set(
      THREE.MathUtils.clamp(gaze.x * 0.55 + (gaze.x - head.x) * 0.9, -1, 1),
      THREE.MathUtils.clamp(gaze.y * 0.55 + (gaze.y - head.y) * 0.9, -1, 1));
    breathT += dt; u.uBreath.value = calm ? 0 : Math.sin(breathT * 1.5);
    u.uPupil.value = 0.34 + (calm ? 0 : Math.sin(t * 0.7) * 0.015) - Math.min(0.05, vel.length() * 0.03);

    if (!calm && blinkT < 0 && t > blinkAt) blinkT = 0;
    if (blinkT >= 0) {
      blinkT += dt;
      const p = blinkT / 0.34;
      u.uLid.value = p < 1 ? Math.sin(Math.PI * Math.pow(p, 0.75)) : 0;
      if (p >= 1) { blinkT = -1; blinkAt = t + (Math.random() < 0.18 ? 0.25 : 3 + Math.random() * 5); }
    }

    // The glow drifts behind the head towards the cursor.
    const ox = THREE.MathUtils.clamp(tx * 1.1, -half.w, half.w), oy = meta.focus[1] + ty * 0.7;
    orb.x = THREE.MathUtils.damp(orb.x, ox, 3.2, dt); orb.y = THREE.MathUtils.damp(orb.y, oy, 3.2, dt);
    light.value.set(orb.x * 1.15, orb.y, -0.3);
    back.material.uniforms.uOrb.value.set((orb.x * at.zoom + off.x) / half.h, (orb.y * at.zoom + off.y) / half.h);
    back.material.uniforms.uZoom.value = at.zoom;
    glow.value.lerp(glowTo, 1 - Math.exp(-5 * dt)); iris.value.lerp(irisTo, 1 - Math.exp(-5 * dt)); fill.value.lerp(fillTo, 1 - Math.exp(-5 * dt));
    if (!calm) snow.material.uniforms.uTime.value += dt;
  }

  let last = performance.now(), paused = false;
  const draw = () => {
    const now = performance.now(); let dt = Math.min(0.1, (now - last) / 1000); last = now;
    for (; dt > 0; dt -= 1 / 60) step(Math.min(dt, 1 / 60), now);
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    camera.zoom = at.zoom;
    camera.setViewOffset(w, h, -off.x / half.w * w / 2, off.y / half.h * h / 2, w, h);
    renderer.render(scene, camera);
  };
  renderer.setAnimationLoop(draw);

  return {
    setEyes(name) { const l = LOOKS[name]; if (l) { glowTo.set(l.glow); irisTo.set(l.iris); fillTo.set(l.fill); } },
    setFrame(f) { want = { ...REST, ...f }; },
    pause(on) { if (on === paused) return; paused = on; last = performance.now(); renderer.setAnimationLoop(on ? null : draw); },
    blink() { if (blinkT < 0) blinkT = 0; },
    dispose() {
      renderer.setAnimationLoop(null); ro.disconnect();
      window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerdown', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      for (const o of [back, mesh, snow]) { o.geometry.dispose(); o.material.dispose(); }
      map.dispose(); mask.dispose(); renderer.dispose();
    },
  };
}

function ok(r) { if (!r.ok) throw new Error(`${r.status} loading ${r.url}`); return r; }

// relief (base64): n*n uint16 heights, then n*n uint8 head weights, top row first.
function reliefGeometry({ relief, grid: n, height }) {
  const buf = Uint8Array.from(atob(relief), c => c.charCodeAt(0)).buffer;
  const z = new Uint16Array(buf, 0, n * n), w = new Uint8Array(buf, n * n * 2, n * n);
  const g = new THREE.PlaneGeometry(2, 2, n - 1, n - 1), pos = g.attributes.position, hw = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) { pos.setZ(i, z[i] / 65535 * height); hw[i] = w[i] / 255; }
  g.setAttribute('aHead', new THREE.BufferAttribute(hw, 1));
  g.computeVertexNormals();
  return g;
}

function makeSnow(glow, light) {
  const n = 170, p = new Float32Array(n * 3), s = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    p.set([(Math.random() - 0.5) * 4.6, (Math.random() - 0.5) * 3.2, Math.random() < 0.72 ? -0.6 - Math.random() : 1 + Math.random() * 0.8], i * 3);
    s[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(s, 1));
  const pts = new THREE.Points(g, new THREE.ShaderMaterial({
    vertexShader: snowVert, fragmentShader: snowFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uScale: { value: 1 }, uGlow: glow, uLight: light },
  }));
  pts.frustumCulled = false; pts.renderOrder = -1;
  return pts;
}
