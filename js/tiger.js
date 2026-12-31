// Cursor-following white tiger: a 3D head painted from two photos, with fur strands and live eyes.
//   const tiger = await createTiger(canvas, { assets: 'assets/' });
//   tiger.setEyes('ice' | 'amber' | 'violet');  tiger.blink();  tiger.dispose();
//   tiger.setFrame({ x, y, zoom, focus });  puts the head's `focus` point at x, y (-1..1 of the canvas)
//     also: eye 1 aims at the right-hand eye instead of `focus`, hold 0..1 stills the head, open 0..1 widens the pupil
//   moon: true draws no backdrop of its own (the canvas is see-through) and lights the outline from straight behind
import * as THREE from 'three';

const LOOKS = {
  ice:    { iris: '#4f9fd0', glow: '#1f9dff', fill: '#3f74c8' },
  amber:  { iris: '#d98a1f', glow: '#ff7a14', fill: '#3f74c8' },
  violet: { iris: '#8a70d8', glow: '#7a4dff', fill: '#c0486a' },
  // for the moon page: pale blue eyes, light from the moon behind
  harvest: { iris: '#5aa3cc', glow: '#ff8a1e', fill: '#ff8a1e' },
  frost:   { iris: '#4f9fd0', glow: '#8fc4ff', fill: '#8fc4ff' },
  eclipse: { iris: '#b9a06a', glow: '#ff3a1c', fill: '#ff3a1c' },
};
// Quality steps: canvas pixels per CSS pixel, and the share of fur strands. The tiger steps down by itself when frames run late.
const STRANDS = 20000;
const LEVELS = [{ ratio: 1.5, fur: 1 }, { ratio: 1.1, fur: 0.7 }, { ratio: 0.85, fur: 0.45 }, { ratio: 0.65, fur: 0.25 }, { ratio: 0.45, fur: 0.12 }];
const MAX_YAW = 0.52, MAX_PITCH = 0.24;

const turnGLSL = /* glsl */`
uniform vec3 uTurn, uPivot; uniform float uBreath;
mat3 turn(vec3 a){
  float cx=cos(a.x),sx=sin(a.x),cy=cos(a.y),sy=sin(a.y),cz=cos(a.z),sz=sin(a.z);
  mat3 X=mat3(1.,0.,0., 0.,cx,sx, 0.,-sx,cx);
  mat3 Y=mat3(cy,0.,-sy, 0.,1.,0., sy,0.,cy);
  mat3 Z=mat3(cz,sz,0., -sz,cz,0., 0.,0.,1.);
  return Y*X*Z;
}
vec3 pose(vec3 p,mat3 R,float head){
  p=R*(p-uPivot)+uPivot;
  p.y+=uBreath*.006; p.xy*=1.+uBreath*.004*(1.-head);
  return p;
}`;

// Shared by skin and strands: a neutral key, and the two coloured lights behind the head.
const lightGLSL = /* glsl */`
uniform float uMoon; uniform vec3 uGlow, uLight, uFill;           // uLight: the glow's position in world space
vec3 shade(vec3 col,vec3 F,vec3 N,vec3 V,vec3 P,float l0,float restY,vec2 open){
  float key=max(dot(F,normalize(vec3(-.25,.55,1.))),0.);
  vec3 lit=col*(.10+1.02*pow(key,1.7));
  lit*=.25+.75*smoothstep(.15,.75,open.x);
  lit*=.08+.92*smoothstep(.10,.36,restY);    // the light stays on the face
  float rim=pow(1.-max(dot(N,V),0.),2.2)*smoothstep(.20,.44,restY)*smoothstep(.15,.75,open.y);
  vec3 L=uLight-P; float dist=length(L); L/=dist;
  float strand=.10+1.35*l0;
  lit+=uGlow*smoothstep(-.25,.85,dot(F,L))*(rim*2.6+.05)*1.7/(1.+dist*dist*.9)*strand;
  vec3 K=normalize(vec3(uLight.x>0.?-1.:1.,.1,-.25));
  lit+=uFill*smoothstep(-.1,.85,dot(F,K))*rim*1.5*strand*smoothstep(0.,.35,abs(uLight.x));
  lit+=uGlow*rim*uMoon*strand*smoothstep(-.75,.25,N.y);
  return lit*smoothstep(0.,.34,restY);
}`;

const tigerVert = /* glsl */`
attribute vec2 aSide, aOpen; attribute vec3 aMix;   // aMix: portrait weight, fur length, follows the head
varying vec2 vUv, vSide, vOpen; varying float vFront; varying vec3 vN, vP;
${turnGLSL}
void main(){
  vUv=position.xy*.5+.5; vSide=aSide; vFront=aMix.x; vOpen=aOpen;
  mat3 R=turn(uTurn*aMix.z);
  vP=pose(position,R,aMix.z); vN=R*normal;
  gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
}`;

// One tapered, bent ribbon per hair. Its colour is baked from the photo at load and it is lit per vertex, to stay cheap.
const furVert = /* glsl */`
attribute vec3 iPos, iDir, iNormal, iCol; attribute vec2 iOpen; attribute vec4 iMix;  // portrait weight (-1: whisker), length, head, seed
uniform float uWidth;
varying vec4 vCol;
${turnGLSL}
${lightGLSL}
void main(){
  float t=position.y, len=iMix.y; bool whisker=iMix.x<0.;
  mat3 R=turn(uTurn*iMix.z);
  vec3 bend=whisker?vec3(0.,-.32,-.25):vec3(0.,-.30,0.);
  vec3 p=iPos+iDir*len*t+bend*len*t*t, tan=normalize(iDir+2.*bend*t);
  p=pose(p,R,iMix.z); tan=R*tan; vec3 N=R*iNormal;
  vec3 V=normalize(cameraPosition-p);
  float facing=dot(N,V);
  // Seen square on, the photo already shows every hair; strands matter towards the outline.
  float show=whisker?1.:mix(1.,.0,smoothstep(.30,.72,facing));
  vec3 across=normalize(cross(tan,V));
  p+=across*position.x*uWidth*(whisker?.8:.7+.6*iMix.w)*(1.-t*.92)*show;
  vec3 c=whisker?vec3(.62,.60,.57):iCol*(.72+.5*iMix.w)*(.62+.55*t);
  float rest=iPos.y*.5+.5;
  vec3 lit=shade(c,N,N,V,p,dot(c,vec3(.3,.59,.11)),rest,iOpen);
  vCol=vec4(pow(max(lit,0.),vec3(1./2.2)),(1.-.75*t)*smoothstep(.015,.20,rest));
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;
const furFrag = 'precision mediump float; varying vec4 vCol; void main(){ gl_FragColor=vCol; }';

const tigerFrag = /* glsl */`
precision highp float;
uniform sampler2D uMap, uMask, uSide;
uniform vec4 uEyeL, uEyeR;            // centre.xy, iris radius, unused (uv space)
uniform vec2 uGaze, uTexel; uniform float uLid, uPupil;
uniform vec3 uIris;
varying vec2 vUv, vSide, vOpen; varying float vFront; varying vec3 vN, vP;
${lightGLSL}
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
  c+=vec3(.95,.98,1.)*smoothstep(.13,.06,length(h*vec2(1.,1.35)))*.8*(1.-smoothstep(.4,.6,uPupil));
  c+=mix(vec3(1.),uGlow,.6)*.18*smoothstep(.10,.03,length(q-vec2(.34,-.30)-g*.25))*(1.-smoothstep(.36,.5,uPupil));
  return c;
}

void main(){
  // The two photos meet along a ragged, fur-like line rather than a crossfade.
  vec3 ca=texture2D(uMap,vUv).rgb, cb=texture2D(uSide,vSide).rgb;
  float k=vFront;
#ifndef LITE
  k+=(noise(vUv*vec2(90.,60.))-.5)*.45*step(.02,vFront)*step(vFront,.98);
#endif
  k=smoothstep(.30,.70,k);
  vec3 col=mix(cb,ca,k); float l0=lum(col);
  bool left=vUv.x<.5; vec4 e=left?uEyeL:uEyeR;
  float open=texture2D(uMask,vUv).r*step(0.,vP.z)*smoothstep(.5,.9,vFront);
  if(open>.003){
    vec2 q=(vUv-e.xy)/e.z;
    float inner=clamp(left?q.x:-q.x,-1.3,1.3);
    vec3 ball=eyeball(vUv,e,inner);
    // The upper lid comes down as a slightly bowed line, carrying brow fur with it.
    float edge=mix(brow(q,inner),-1.25-.18*q.x*q.x,uLid);
    float shut=smoothstep(edge-.06,edge+.06,q.y);
    vec3 fur=texture2D(uMap,vec2(vUv.x,e.y+e.z*(1.5+(q.y-edge)*.42))).rgb;
    vec3 lid=mix(vec3(.05,.043,.043)*(1.-.8*uLid),fur*mix(.55,.05,uLid),.10+.75*smoothstep(edge+.12,edge+1.1,q.y));
    lid*=.12+.88*smoothstep(edge,edge+.28,q.y);   // lash line
    col=mix(col,mix(ball,lid,shut),open);
  }
  // Fine relief from the fur itself on top of the sculpted normal.
  vec3 N=normalize(vN), V=normalize(cameraPosition-vP), F=N;
#ifndef LITE
  vec2 da=vec2(lum(texture2D(uMap,vUv+vec2(uTexel.x,0.)).rgb),lum(texture2D(uMap,vUv+vec2(0.,uTexel.y)).rgb))-lum(ca);
  F=normalize(N-vec3(da*1.6*k*(1.-open),0.));
#endif
  vec3 lit=mix(shade(col,F,N,V,vP,l0,vUv.y,vOpen),col*1.05,open);   // eyes stay luminous
  gl_FragColor=vec4(pow(max(lit,0.),vec3(1./2.2)),smoothstep(.015,.20,vUv.y));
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

export async function createTiger(canvas, { assets = 'assets/', eyes = 'ice', frame = {}, moon = false } = {}) {
  // Browsers without a usable graphics card draw on the processor: start those at the lightest settings.
  const probe = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
  const fast = !!probe; probe?.getExtension('WEBGL_lose_context')?.loseContext();
  const small = matchMedia('(max-width: 800px)').matches;
  let level = fast ? (small ? 1 : 0) : LEVELS.length - 1;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: fast, alpha: moon, powerPreference: 'high-performance' });
  const loader = new THREE.TextureLoader();
  const [map, side, mask, meta] = await Promise.all([
    loader.loadAsync(assets + 'tiger.webp'),
    loader.loadAsync(assets + 'tiger-side.webp'),
    loader.loadAsync(assets + 'tiger-mask.png'),
    fetch(assets + 'tiger.json').then(ok).then(r => r.json()),
  ]);
  for (const m of [map, side]) { m.colorSpace = THREE.SRGBColorSpace; m.anisotropy = fast ? Math.min(4, renderer.capabilities.getMaxAnisotropy()) : 1; }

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
  if (!moon) scene.add(back);

  const shared = {
    uMap: { value: map }, uSide: { value: side }, uPivot: { value: new THREE.Vector3(...meta.pivot) }, uTurn: { value: new THREE.Vector3() },
    uBreath: { value: 0 }, uGlow: glow, uLight: light, uFill: fill, uMoon: { value: moon ? 2.4 : 0 },
  };
  const tigerMat = new THREE.ShaderMaterial({
    vertexShader: tigerVert, fragmentShader: tigerFrag, transparent: true, defines: level === LEVELS.length - 1 ? { LITE: 1 } : {},
    uniforms: {
      ...shared, uMask: { value: mask },
      uTexel: { value: new THREE.Vector2(1.5 / map.image.width, 1.5 / map.image.height) },
      uEyeL: { value: new THREE.Vector4(...meta.eyes[0]) }, uEyeR: { value: new THREE.Vector4(...meta.eyes[1]) },
      uGaze: { value: new THREE.Vector2() }, uLid: { value: 0 }, uPupil: { value: 0.34 }, uIris: iris,
    },
  });
  const skin = headGeometry(meta);
  const furMat = new THREE.ShaderMaterial({
    vertexShader: furVert, fragmentShader: furFrag, transparent: true, side: THREE.DoubleSide,
    uniforms: { ...shared, uWidth: { value: 0.0024 } },
  });
  const mesh = new THREE.Mesh(skin, tigerMat);
  const fur = new THREE.Mesh(furGeometry(skin, fast ? STRANDS : STRANDS / 4, pixels(map.image), pixels(side.image)), furMat);
  const whiskers = new THREE.Mesh(whiskerGeometry(skin), furMat);
  [mesh, fur, whiskers].forEach((o, i) => { o.frustumCulled = false; o.renderOrder = i; scene.add(o); });

  const snow = makeSnow(glow, light);
  if (!moon) scene.add(snow);

  const born = performance.now();
  const moving = () => Math.abs(want.x - at.x) + Math.abs(want.y - at.y) + Math.abs(want.zoom - at.zoom) > 0.01;

  // --- input: a target in head space, -1..1 on both axes ---
  const target = new THREE.Vector2(), gaze = new THREE.Vector2(), head = new THREE.Vector2(), vel = new THREE.Vector2();
  const pointer = new THREE.Vector2();       // -1..1 across the canvas
  const REST = { x: 0, y: 0, zoom: 1, focus: [0, 0], eye: 0, hold: 0, open: 0, speed: 3.4 };
  let want = { ...REST, ...frame };
  const at = { x: want.x, y: want.y, zoom: want.zoom, fx: want.focus[0], fy: want.focus[1], hold: want.hold, open: want.open };
  const eyeSpot = surfacePoint(skin, meta.eyes[1][0] * 2 - 1, meta.eyes[1][1] * 2 - 1);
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

  let stale = true;                          // the canvas was wiped: draw even when holding still
  const redraw = () => { stale = true; };
  canvas.addEventListener('webglcontextrestored', redraw);
  function resize() {
    stale = true;
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    const { ratio, fur: share } = LEVELS[level];
    renderer.setPixelRatio(Math.min(devicePixelRatio, ratio));
    fur.geometry.instanceCount = Math.min(fur.geometry.attributes.iPos.count, Math.round(STRANDS * share));
    furMat.uniforms.uWidth.value = 0.0030 / Math.sqrt(Math.max(share, 0.3));   // fewer hairs, slightly thicker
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
    const ease = calm ? 1 : 1 - Math.exp(-want.speed * dt);
    at.x += (want.x - at.x) * ease; at.y += (want.y - at.y) * ease; at.zoom *= (want.zoom / at.zoom) ** ease;
    at.hold += (want.hold - at.hold) * ease; at.open += (want.open - at.open) * ease;
    const near = camera.position.z / (camera.position.z - eyeSpot.z);      // the eye is closer than the middle of the head
    const fx = THREE.MathUtils.lerp(want.focus[0], eyeSpot.x * near, want.eye), fy = THREE.MathUtils.lerp(want.focus[1], eyeSpot.y * near, want.eye);
    at.fx += (fx - at.fx) * ease; at.fy += (fy - at.fy) * ease;
    off.set(at.x * half.w - at.fx * at.zoom, at.y * half.h - at.fy * at.zoom);
    const px = (pointer.x * half.w - off.x) / Math.sqrt(at.zoom);
    const py = (pointer.y * half.h - off.y - meta.focus[1] * at.zoom) / Math.sqrt(at.zoom);
    target.set(THREE.MathUtils.clamp(px / Math.min(1.1, half.w * 0.9), -1, 1), THREE.MathUtils.clamp(py / 0.95, -1, 1));
    let tx = target.x, ty = target.y;
    if (now - lastInput > 4000) {            // nobody there: look around slowly
      tx = calm ? 0 : Math.sin(t * 0.43) * 0.5 + Math.sin(t * 0.91) * 0.16;
      ty = calm ? 0 : Math.sin(t * 0.31 + 1) * 0.28;
    }
    tx *= 1 - at.hold; ty *= 1 - at.hold;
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
    u.uMoon.value = moon ? 2.4 * (1 - 0.75 * at.hold) : 0;
    breathT += dt; u.uBreath.value = calm ? 0 : Math.sin(breathT * 1.5) * (1 - at.hold);
    u.uPupil.value = 0.34 + (calm ? 0 : Math.sin(t * 0.7) * 0.015) - Math.min(0.05, vel.length() * 0.03) + at.open * 0.55;

    if (!calm && blinkT < 0 && t > blinkAt && at.hold < 0.2) blinkT = 0;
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

  let last = performance.now(), paused = false, tick = 0, slow = 0, seen = 0;
  // Compare the time between screen refreshes with what smooth motion needs, and step down if it stays late.
  const watch = now => {
    const gap = now - tick; tick = now;
    if (gap > 1500 || level === LEVELS.length - 1) return;      // a hidden tab or a pause, not slowness
    seen++; slow += gap;
    if (seen < 10 || (slow < 500 && seen < 40)) return;
    const mean = slow / seen; seen = slow = 0;
    if (mean > 22) { level = Math.min(LEVELS.length - 1, level + (mean > 60 ? 3 : mean > 34 ? 2 : 1)); resize();
      if (level === LEVELS.length - 1) { tigerMat.defines.LITE = 1; tigerMat.needsUpdate = true; } }
  };
  const draw = () => {
    const now = performance.now(); watch(now);
    const quiet = now - lastInput > 4000 && blinkT < 0;
    if (!stale && now - last < (quiet ? 30 : 14)) return;                // 30 a second when nobody is moving, never above ~60
    if (!stale && level === LEVELS.length - 1 && now - lastInput > 2500 && now - born > 4000 && !moving()) return;   // slow machine: hold still
    let dt = Math.min(0.1, (now - last) / 1000); last = now;
    for (; dt > 0; dt -= 1 / 60) step(Math.min(dt, 1 / 60), now);
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    camera.zoom = at.zoom;
    camera.setViewOffset(w, h, -off.x / half.w * w / 2, off.y / half.h * h / 2, w, h);
    renderer.render(scene, camera); stale = false;
  };
  renderer.setAnimationLoop(draw);

  return {
    setEyes(name) { const l = LOOKS[name]; if (l) { glowTo.set(l.glow); irisTo.set(l.iris); fillTo.set(l.fill); } },
    setFrame(f) { want = { ...REST, ...f }; },
    pause(on) { if (on === paused) return; paused = on; last = tick = performance.now(); seen = slow = 0; renderer.setAnimationLoop(on ? null : draw); },
    blink() { if (blinkT < 0) blinkT = 0; },
    dispose() {
      renderer.setAnimationLoop(null); ro.disconnect(); canvas.removeEventListener('webglcontextrestored', redraw);
      window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerdown', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      for (const o of [back, mesh, fur, whiskers, snow]) { o.geometry.dispose(); o.material.dispose(); }
      map.dispose(); side.dispose(); mask.dispose(); renderer.dispose();
    },
  };
}

function ok(r) { if (!r.ok) throw new Error(`${r.status} loading ${r.url}`); return r; }

// mesh (base64), little-endian: positions 3xu16, side uv 2xu16, indices 3xu16, normals 3xi8, then portrait weight, fur, head, openness, back-light reach as u8.
function headGeometry({ mesh, vertices: n, triangles, min, max, furScale }) {
  const buf = Uint8Array.from(atob(mesh), c => c.charCodeAt(0)).buffer;
  let at = 0;
  const take = (Type, count) => { const a = new Type(buf, at, count); at += a.byteLength; return a; };
  const pos = Float32Array.from(take(Uint16Array, n * 3), (v, i) => min[i % 3] + v / 65535 * (max[i % 3] - min[i % 3]));
  const side = Float32Array.from(take(Uint16Array, n * 2), v => v / 65535);
  const index = take(Uint16Array, triangles * 3);
  const nor = Float32Array.from(take(Int8Array, n * 3), v => v / 127);
  const mix = Float32Array.from(take(Uint8Array, n * 5), v => v / 255);
  for (let i = 1; i < mix.length; i += 5) mix[i] *= furScale;
  const packed = new THREE.InterleavedBuffer(mix, 5);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aSide', new THREE.BufferAttribute(side, 2)); g.setAttribute('aMix', new THREE.InterleavedBufferAttribute(packed, 3, 0));
  g.setAttribute('aOpen', new THREE.InterleavedBufferAttribute(packed, 2, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

// A small copy of a photo in linear light, for picking hair colours.
function pixels(image) {
  const n = 192, c = document.createElement('canvas'); c.width = c.height = n;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(image, 0, 0, n, n);
  const d = x.getImageData(0, 0, n, n).data;
  return (u, v, o) => (d[(Math.min(n - 1, Math.max(0, Math.floor((1 - v) * n))) * n + Math.min(n - 1, Math.max(0, Math.floor(u * n)))) * 4 + o] / 255) ** 2.2;
}

function surfacePoint(skin, x, y) {
  const P = skin.attributes.position.array; let best = 0, far = 1e9;
  for (let i = 0; i < P.length; i += 3) { if (P[i + 2] < 0.2) continue; const q = (P[i] - x) ** 2 + (P[i + 1] - y) ** 2; if (q < far) { far = q; best = P[i + 2]; } }
  return new THREE.Vector3(x, y, best);
}

function random(seed) { return () => { seed = seed * 16807 % 2147483647; return seed / 2147483647; }; }

function ribbons(count, segments) {
  const g = new THREE.InstancedBufferGeometry(), v = [], ix = [];
  for (let i = 0; i < segments; i++) { v.push(-1, i / segments, 0, 1, i / segments, 0); if (i) ix.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); }
  v.push(0, 1, 0); ix.push(segments * 2 - 2, segments * 2 - 1, segments * 2);
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); g.instanceCount = count;
  const add = (name, size) => { const a = new Float32Array(count * size); g.setAttribute(name, new THREE.InstancedBufferAttribute(a, size)); return a; };
  return { g, pos: add('iPos', 3), dir: add('iDir', 3), nor: add('iNormal', 3), open: add('iOpen', 2), col: add('iCol', 3), mix: add('iMix', 4) };
}

// Scatter hairs over the head, denser where the coat is long, combed back from the nose.
// Only where they can ever show: not on parts that always face the viewer or always face away.
function furGeometry(skin, count, front, flank) {
  const P = skin.attributes.position.array, N = skin.attributes.normal.array, S = skin.attributes.aSide.array, M = skin.attributes.aMix.data.array, I = skin.index.array;
  const tris = I.length / 3, sum = new Float32Array(tris), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let total = 0;
  for (let t = 0; t < tris; t++) {
    const [i, j, k] = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]];
    a.fromArray(P, i * 3); b.fromArray(P, j * 3).sub(a); c.fromArray(P, k * 3).sub(a);
    const f = M[i * 5 + 1];
    total += f < 0.004 || a.z < -0.7 || a.y < -0.85 || N[i * 3 + 2] > 0.9 || N[i * 3 + 2] < -0.5 ? 0 : b.cross(c).length() * (0.05 + f); sum[t] = total;
  }
  const r = random(7), out = ribbons(count, 2), n = new THREE.Vector3(), p = new THREE.Vector3(), d = new THREE.Vector3();
  for (let h = 0; h < count; h++) {
    const goal = r() * total; let lo = 0, hi = tris - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (sum[m] < goal) lo = m + 1; else hi = m; }
    let u = r(), v = r(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const w = [1 - u - v, u, v], ids = [I[lo * 3], I[lo * 3 + 1], I[lo * 3 + 2]];
    const mixAt = (A, size, o) => w[0] * A[ids[0] * size + o] + w[1] * A[ids[1] * size + o] + w[2] * A[ids[2] * size + o];
    p.set(mixAt(P, 3, 0), mixAt(P, 3, 1), mixAt(P, 3, 2)); n.set(mixAt(N, 3, 0), mixAt(N, 3, 1), mixAt(N, 3, 2)).normalize();
    const ear = p.y > 0.46 && Math.abs(p.x) > 0.38;
    if (ear) d.set(Math.sign(p.x) * 0.4, 1, 0); else d.set(p.x * 0.8, (p.y + 0.1) * 0.7 - 0.45, p.z - 1.25);
    d.addScaledVector(n, -d.dot(n)).normalize().addScaledVector(n, 0.30 + 0.35 * r());
    d.x += (r() - 0.5) * 0.5; d.y += (r() - 0.5) * 0.5; d.z += (r() - 0.5) * 0.5; d.normalize();
    out.pos.set([p.x - n.x * 0.004, p.y - n.y * 0.004, p.z - n.z * 0.004], h * 3); d.toArray(out.dir, h * 3); n.toArray(out.nor, h * 3);
    out.open.set([mixAt(M, 5, 3), mixAt(M, 5, 4)], h * 2);
    const k = mixAt(M, 5, 0), u1 = p.x * 0.5 + 0.5, v1 = p.y * 0.5 + 0.5, u2 = mixAt(S, 2, 0), v2 = mixAt(S, 2, 1);
    for (let o = 0; o < 3; o++) out.col[h * 3 + o] = front(u1, v1, o) * k + flank(u2, v2, o) * (1 - k);
    out.mix.set([mixAt(M, 5, 0), mixAt(M, 5, 1) * (0.55 + 0.75 * r()), mixAt(M, 5, 2), r()], h * 4);
  }
  return out.g;
}

function whiskerGeometry(skin) {
  const P = skin.attributes.position.array, N = skin.attributes.normal.array, r = random(11), out = ribbons(30, 12);
  for (let h = 0; h < 30; h++) {
    const s = h % 2 ? 1 : -1, row = (h >> 1) % 3, col = Math.floor((h >> 1) / 3);
    const x = s * (0.13 + col * 0.032 + r() * 0.012), y = -0.185 - row * 0.042 - r() * 0.01;
    let best = 0, far = 1e9;                   // nearest point of the muzzle to the wanted spot
    for (let i = 0; i < P.length; i += 3) { if (P[i + 2] < 0.4) continue; const q = (P[i] - x) ** 2 + (P[i + 1] - y) ** 2; if (q < far) { far = q; best = i; } }
    const d = new THREE.Vector3(s * (0.95 + col * 0.05), 0.20 - row * 0.20 + (r() - 0.5) * 0.12, 0.32 - col * 0.12).normalize();
    out.pos.set([P[best], P[best + 1], P[best + 2]], h * 3); d.toArray(out.dir, h * 3); out.nor.set([N[best], N[best + 1], N[best + 2]], h * 3);
    out.open.set([1, 1], h * 2);
    out.mix.set([-1, 0.34 + 0.05 * col + r() * 0.14, 1, r()], h * 4);
  }
  return out.g;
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
