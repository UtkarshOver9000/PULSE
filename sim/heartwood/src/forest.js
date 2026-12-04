// Heartwood 3D: a glass forest at night. One tree per timing rule.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './engine.js';

export const VERDICT_COLOR = { pass: new THREE.Color('#4ff0d2'), risk: new THREE.Color('#ffb627'), fail: new THREE.Color('#ff4a2a') };
const HOME = { pos: new THREE.Vector3(3.4, 9.5, 24.5), target: new THREE.Vector3(3.4, 2.6, -2.5) };

// ---------------------------------------------------------------- geometry helpers
function taperTube(curve, segs, radial, r0, r1) {
  const frames = curve.computeFrenetFrames(segs, false);
  const pos = [], nor = [], uv = [], idx = [];
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs; curve.getPointAt(t, p);
    const r = r0 + (r1 - r0) * t;
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      n.copy(frames.normals[i]).multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a)).normalize();
      pos.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r); nor.push(n.x, n.y, n.z); uv.push(t, j / radial);
    }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) {
    const a = i * (radial + 1) + j, b = a + radial + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); return g;
}

function growTree(seed, height) {
  const R = rng(seed); const parts = []; const tips = [];
  const up = new THREE.Vector3(0, 1, 0);
  let trunk = null;
  function branch(start, dir, len, r0, depth) {
    const pts = [start.clone()];
    const d = dir.clone();
    for (let k = 1; k <= 3; k++) {
      d.x += (R() - 0.5) * 0.25; d.z += (R() - 0.5) * 0.25; d.y += 0.05; d.normalize();
      pts.push(pts[k - 1].clone().addScaledVector(d, len / 3));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    if (depth === 0) trunk = curve;
    const r1 = depth === 0 ? r0 * 0.45 : r0 * 0.35;
    parts.push(taperTube(curve, depth === 0 ? 18 : 8, depth === 0 ? 10 : 6, r0, Math.max(0.012, r1)));
    if (depth >= 3) { tips.push(pts[3]); return; }
    const kids = depth === 0 ? 4 : 2 + (R() < 0.5 ? 1 : 0);
    for (let c = 0; c < kids; c++) {
      const t = depth === 0 ? 0.42 + (c / kids) * 0.5 : 0.55 + R() * 0.4;
      const at = curve.getPointAt(t);
      const ang = (c / kids) * Math.PI * 2 + R() * 1.2;
      const tilt = 0.55 + R() * 0.45 - depth * 0.05;
      const side = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang));
      const nd = curve.getTangentAt(t).multiplyScalar(1 - tilt).addScaledVector(side, tilt).addScaledVector(up, 0.25).normalize();
      branch(at, nd, len * (0.58 + R() * 0.12), (r0 + (r1 - r0) * t) * 0.62, depth + 1);
    }
    if (depth > 0) tips.push(pts[3]);
  }
  branch(new THREE.Vector3(0, 0, 0), up.clone(), height * 0.55, height * 0.06, 0);
  return { geo: mergeGeometries(parts), tips, trunk };
}

// ---------------------------------------------------------------- shaders
const glassVert = /* glsl */`
  uniform float uTime; uniform float uWind; uniform float uH;
  varying vec3 vN; varying vec3 vV; varying float vY;
  void main(){
    vec3 p = position;
    float k = clamp(p.y / uH, 0.0, 1.0);
    p.x += sin(uTime*1.3 + p.y*0.7) * uWind * k * k * 0.35;
    p.z += cos(uTime*1.1 + p.y*0.5) * uWind * k * k * 0.2;
    vec4 wp = modelMatrix * vec4(p,1.0);
    vN = normalize(mat3(modelMatrix) * normal);
    vV = normalize(cameraPosition - wp.xyz);
    vY = p.y / uH;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;
const glassFrag = /* glsl */`
  uniform vec3 uColor; uniform float uTime; uniform float uGlow; uniform float uFlash;
  varying vec3 vN; varying vec3 vV; varying float vY;
  void main(){
    float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.4);
    float sap = smoothstep(0.85, 1.0, sin(vY*18.0 - uTime*2.2)) * 0.35;
    vec3 c = uColor * (0.07 + f * 1.25 + sap * (1.0 - vY*0.5)) * uGlow;
    c += vec3(1.0, 0.95, 0.9) * uFlash * f;
    gl_FragColor = vec4(c, 0.18 + f * 0.75);
  }`;
const leafVert = /* glsl */`
  attribute float aRand; uniform float uTime; uniform float uWind; uniform float uSize; uniform float uBurn; uniform float uH;
  varying float vR; varying float vB;
  void main(){
    vec3 p = position;
    float k = clamp(p.y / uH, 0.0, 1.0);
    p.x += sin(uTime*1.3 + p.y*0.7 + aRand*0.6) * uWind * k * k * 0.45;
    p.z += cos(uTime*1.1 + aRand*6.0) * uWind * k * 0.12;
    p.y += sin(uTime*0.8 + aRand*20.0) * 0.04;
    float fall = uBurn * step(0.55, aRand) * fract(uTime*0.12 + aRand*3.0);
    p.y -= fall * uH * 0.8; p.x += fall * sin(aRand*40.0);
    vec4 mv = modelViewMatrix * vec4(p,1.0);
    gl_PointSize = min(14.0, uSize * (0.5 + aRand) * (260.0 / -mv.z));
    vR = aRand; vB = fall;
    gl_Position = projectionMatrix * mv;
  }`;
const leafFrag = /* glsl */`
  uniform vec3 uColor; uniform float uBurn; uniform float uTime; uniform float uGlow;
  varying float vR; varying float vB;
  void main(){
    vec2 d = gl_PointCoord - 0.5; float r = length(d);
    if (r > 0.5) discard;
    float a = smoothstep(0.5, 0.0, r);
    vec3 ember = mix(vec3(1.0,0.2,0.05), vec3(1.0,0.55,0.15), vR);
    vec3 c = mix(uColor, ember, uBurn * (0.6 + 0.4*sin(uTime*8.0 + vR*30.0)));
    float tw = 0.75 + 0.25 * sin(uTime*2.0 + vR*50.0);
    gl_FragColor = vec4(c * (0.35 + 0.8*a) * tw * uGlow, a * 0.85 * (1.0 - vB));
  }`;
const emberVert = /* glsl */`
  attribute float aRand; uniform float uTime; uniform float uH; uniform float uOn;
  varying float vA;
  void main(){
    float life = fract(uTime*(0.25 + aRand*0.3) + aRand*7.0);
    vec3 p = position;
    p.y += life * uH * 0.9;
    p.x += sin(life*6.0 + aRand*20.0) * 0.6 * life;
    p.z += cos(life*5.0 + aRand*13.0) * 0.6 * life;
    vec4 mv = modelViewMatrix * vec4(p,1.0);
    gl_PointSize = min(9.0, (1.5 + aRand*2.5) * (1.0 - 0.6*life) * (110.0 / -mv.z)) * uOn;
    vA = (1.0 - life) * uOn;
    gl_Position = projectionMatrix * mv;
  }`;
const emberFrag = /* glsl */`
  varying float vA;
  void main(){ vec2 d = gl_PointCoord-0.5; float r=length(d); if(r>0.5) discard;
    gl_FragColor = vec4(mix(vec3(1.0,0.22,0.04), vec3(1.0,0.62,0.2), 1.0-r*2.0) * 1.25, smoothstep(0.5,0.0,r)*vA*0.9); }`;


// live run pulses: each glowing bead that climbs the trunk is one measured run, coloured by how close it came to the deadline
const pulseVert = /* glsl */`
  attribute float aT; uniform float uTime; uniform float uOn; uniform float uAmber; uniform float uRed; uniform vec3 uCol; uniform float uSeed; uniform float uWind; uniform float uH;
  varying vec3 vC; varying float vA;
  float h(float n){ return fract(sin(n*12.9898 + uSeed*78.233)*43758.5453); }
  void main(){
    vec3 p = position; float k = clamp(p.y / uH, 0.0, 1.0);
    p.x += sin(uTime*1.3 + p.y*0.7) * uWind * k * k * 0.35;
    vec3 c = vec3(0.0); float g = 0.0;
    for (int j = 0; j < 4; j++) {
      float s = uTime*0.34 + float(j)*0.25; float ph = fract(s); float id = floor(s) * 4.0 + float(j);
      float d = aT - ph; float w = exp(-d*d*2600.0);
      float r = h(id);
      vec3 col = r < uRed ? vec3(1.0,0.28,0.12) : (r < uRed + uAmber ? vec3(1.0,0.7,0.18) : mix(uCol, vec3(1.0), 0.35));
      c += col * w; g += w;
    }
    vC = c / max(g, 1e-3); vA = min(1.0, g) * uOn;
    vec4 mv = modelViewMatrix * vec4(p,1.0);
    gl_PointSize = min(8.0, (0.6 + 2.2*min(1.0,g)) * (85.0 / -mv.z));
    gl_Position = projectionMatrix * mv;
  }`;
const pulseFrag = /* glsl */`
  varying vec3 vC; varying float vA;
  void main(){ float r = length(gl_PointCoord-0.5); if (r>0.5) discard; gl_FragColor = vec4(vC*1.25, smoothstep(0.5,0.0,r)*vA); }`;

// ---------------------------------------------------------------- the forest
export class Forest {
  constructor(canvas, reqs) {
    this.canvas = canvas; this.reqs = reqs; this.trees = []; this.time = 0;
    this.focus = null; this.wind = 0.15; this.flash = 0; this.listeners = {};
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
    const scene = (this.scene = new THREE.Scene());
    scene.fog = new THREE.FogExp2('#050b16', 0.022);
    const cam = (this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 400));
    cam.position.copy(HOME.pos);
    const c = (this.controls = new OrbitControls(cam, canvas));
    c.target.copy(HOME.target); c.enableDamping = true; c.dampingFactor = 0.06;
    c.minDistance = 4; c.maxDistance = 40; c.maxPolarAngle = Math.PI * 0.49; c.enablePan = false;
    c.autoRotate = false; c.autoRotateSpeed = 0.25;
    this.camGoal = null;
    c.addEventListener('start', () => (this.camGoal = null));

    this.sky(); this.ground(); this.fireflies(); this.weatherFx();
    const n = reqs.length;
    reqs.forEach((req, i) => this.addTree(req, i, n));
    this.ranger(); this.rootsGroup = new THREE.Group(); scene.add(this.rootsGroup);

    const comp = (this.composer = new EffectComposer(r));
    comp.addPass(new RenderPass(scene, cam));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.62, 0.42, 0.32);
    comp.addPass(this.bloom); comp.addPass(new OutputPass());

    this.ray = new THREE.Raycaster(); this.mouse = new THREE.Vector2(); this.hover = null;
    canvas.addEventListener('pointermove', (e) => this.pick(e, false));
    canvas.addEventListener('click', (e) => this.pick(e, true));
    addEventListener('resize', () => this.resize()); this.resize();
    this.clock = new THREE.Clock();
    // setAnimationLoop keeps running at a slower rate when the tab is in the background
    r.setAnimationLoop(() => this.frame());
  }
  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); }
  emit(ev, x) { (this.listeners[ev] || []).forEach((f) => f(x)); }

  sky() {
    const g = new THREE.SphereGeometry(200, 32, 16);
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `varying vec3 vP; uniform float uTime;
        void main(){ float h = vP.y; vec3 top = vec3(0.01,0.02,0.06); vec3 mid = vec3(0.02,0.07,0.13); vec3 hor = vec3(0.03,0.09,0.13);
          vec3 c = mix(hor, mid, smoothstep(-0.05, 0.25, h)); c = mix(c, top, smoothstep(0.25, 0.9, h));
          float aur = smoothstep(0.08,0.35,h) * smoothstep(0.6,0.3,h) * (0.5+0.5*sin(vP.x*3.0 + uTime*0.05 + sin(vP.z*4.0)));
          c += vec3(0.05,0.25,0.2) * aur * 0.25;
          gl_FragColor = vec4(c,1.0); }` });
    this.skyMat = m; this.scene.add(new THREE.Mesh(g, m));
    const R = rng('stars'); const pts = [];
    for (let i = 0; i < 1800; i++) { const t = R() * Math.PI * 2, u = 0.08 + R() * 0.92; const s = Math.sqrt(1 - u * u); pts.push(Math.cos(t) * s * 180, u * 180, Math.sin(t) * s * 180); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: '#cfe8ff', size: 0.7, sizeAttenuation: true, fog: false, transparent: true, opacity: 0.8 })));
  }

  ground() {
    const m = new THREE.ShaderMaterial({ transparent: false, fog: false,
      uniforms: { uTime: { value: 0 }, uTrees: { value: Array.from({ length: 6 }, () => new THREE.Vector3()) }, uCols: { value: Array.from({ length: 6 }, () => new THREE.Color()) } },
      vertexShader: 'varying vec2 vXZ; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vXZ = w.xz; gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader: `varying vec2 vXZ; uniform float uTime; uniform vec3 uTrees[6]; uniform vec3 uCols[6];
        void main(){
          vec2 q = vXZ - vec2(0.0,-2.0); float d = length(q);
          float rings = smoothstep(0.035, 0.0, abs(fract(d*0.42 + 0.02*sin(atan(q.y,q.x)*5.0)) - 0.5) - 0.46) * 0.05 * smoothstep(34.0, 6.0, d);
          vec3 c = vec3(0.012,0.03,0.05) + vec3(0.1,0.5,0.45) * rings;
          for (int i=0;i<6;i++){ float t = length(vXZ - uTrees[i].xz); c += uCols[i] * 0.22 * exp(-t*t*0.35) * uTrees[i].y; }
          c = mix(c, vec3(0.02,0.06,0.1), smoothstep(14.0, 40.0, d));
          gl_FragColor = vec4(c,1.0); }` });
    this.groundMat = m;
    const g = new THREE.Mesh(new THREE.CircleGeometry(160, 96), m); g.rotation.x = -Math.PI / 2; this.scene.add(g);
  }

  fireflies() {
    const R = rng('flies'); const n = 220; const p = new Float32Array(n * 3), a = new Float32Array(n);
    for (let i = 0; i < n; i++) { p[i * 3] = (R() - 0.5) * 34; p[i * 3 + 1] = 0.3 + R() * 6; p[i * 3 + 2] = -16 + R() * 26; a[i] = R(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aRand', new THREE.BufferAttribute(a, 1));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 } },
      vertexShader: `attribute float aRand; uniform float uTime; varying float vA;
        void main(){ vec3 p = position; p.x += sin(uTime*0.3 + aRand*40.0)*1.2; p.y += sin(uTime*0.5 + aRand*20.0)*0.6; p.z += cos(uTime*0.25+aRand*30.0)*1.2;
          vec4 mv = modelViewMatrix*vec4(p,1.0); gl_PointSize = min(5.0, (1.5 + aRand*2.0) * (60.0/-mv.z));
          vA = pow(0.5+0.5*sin(uTime*(1.0+aRand) + aRand*90.0), 3.0); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: 'varying float vA; void main(){ float r = length(gl_PointCoord-0.5); if(r>0.5) discard; gl_FragColor = vec4(vec3(0.75,1.0,0.6)*1.6, smoothstep(0.5,0.0,r)*vA); }' });
    this.flyMat = m; this.scene.add(new THREE.Points(g, m));
  }

  weatherFx() {
    // rain: line segments that fall forever (positions wrap in the shader)
    const R = rng('rain'); const n = 2600; const p = new Float32Array(n * 6), e = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const x = (R() - 0.5) * 40, y = R() * 22, z = -18 + R() * 30;
      p.set([x, y, z, x, y, z], i * 6); e[i * 2] = 0; e[i * 2 + 1] = 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aEnd', new THREE.BufferAttribute(e, 1));
    const mk = (len, speed, col) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uOn: { value: 0 }, uWind: { value: 0 } },
      vertexShader: `attribute float aEnd; uniform float uTime; uniform float uWind; varying float vE;
        void main(){ vec3 p = position; p.y = mod(p.y - uTime*${speed.toFixed(1)}, 22.0) - aEnd*${len.toFixed(2)}; p.x += aEnd*uWind*0.3 + uWind*(22.0-p.y)*0.08; vE = aEnd;
          gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.0); }`,
      fragmentShader: `uniform float uOn; varying float vE; void main(){ gl_FragColor = vec4(${col}, (1.0-vE)*0.45*uOn); }` });
    this.rainMat = mk(0.6, 14, 'vec3(0.6,0.8,1.0)');
    this.rain = new THREE.LineSegments(g, this.rainMat); this.rain.frustumCulled = false; this.scene.add(this.rain);
    // hail: bright points falling fast
    const hp = new Float32Array(900 * 3), ha = new Float32Array(900);
    for (let i = 0; i < 900; i++) { hp.set([(R() - 0.5) * 36, R() * 22, -16 + R() * 28], i * 3); ha[i] = R(); }
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.BufferAttribute(hp, 3)); hg.setAttribute('aRand', new THREE.BufferAttribute(ha, 1));
    this.hailMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uOn: { value: 0 } },
      vertexShader: `attribute float aRand; uniform float uTime; void main(){ vec3 p = position; p.y = mod(p.y - uTime*(18.0+aRand*6.0), 22.0);
        vec4 mv = modelViewMatrix*vec4(p,1.0); gl_PointSize = (2.0+aRand*2.5)*(80.0/-mv.z); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: 'uniform float uOn; void main(){ float r=length(gl_PointCoord-0.5); if(r>0.5) discard; gl_FragColor = vec4(vec3(0.9,0.97,1.0)*1.5, smoothstep(0.5,0.1,r)*uOn); }' });
    const hail = new THREE.Points(hg, this.hailMat); hail.frustumCulled = false; this.scene.add(hail);
    // lightning bolt (rebuilt for each strike)
    this.boltMat = new THREE.LineBasicMaterial({ color: new THREE.Color(2.2, 2.0, 3.0), transparent: true, opacity: 0, fog: false });
    this.bolt = new THREE.Line(new THREE.BufferGeometry(), this.boltMat); this.bolt.frustumCulled = false; this.scene.add(this.bolt);
    this.weather = 'calm';
  }

  addTree(req, i, n) {
    const ang = (-68 + (136 * i) / (n - 1)) * (Math.PI / 180);
    const pos = new THREE.Vector3(Math.sin(ang) * 10.5, 0, -Math.cos(ang) * 10.5 + 3.5);
    const H = 5.6 + (i % 3) * 0.55 + (req.pattern === 'drift' ? 0.6 : 0);
    const { geo, tips, trunk: trunkCurve } = growTree(req.id, H);
    const group = new THREE.Group(); group.position.copy(pos);
    group.rotation.y = -ang * 0.6;
    const glass = new THREE.ShaderMaterial({ vertexShader: glassVert, fragmentShader: glassFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: VERDICT_COLOR.pass.clone() }, uTime: { value: 0 }, uWind: { value: 0.15 }, uH: { value: H }, uGlow: { value: 1 }, uFlash: { value: 0 } } });
    const trunk = new THREE.Mesh(geo, glass); group.add(trunk);
    // leaves
    const R = rng(req.id + 'leaf'); const per = 26; const lp = new Float32Array(tips.length * per * 3), la = new Float32Array(tips.length * per);
    tips.forEach((t, k) => { for (let j = 0; j < per; j++) { const u = R() * 2 - 1, th = R() * 6.283, s = Math.cbrt(R()) * 0.75; const q = Math.sqrt(1 - u * u);
      lp.set([t.x + q * Math.cos(th) * s, t.y + u * s * 0.7, t.z + q * Math.sin(th) * s], (k * per + j) * 3); la[k * per + j] = R(); } });
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3)); lg.setAttribute('aRand', new THREE.BufferAttribute(la, 1));
    const leafMat = new THREE.ShaderMaterial({ vertexShader: leafVert, fragmentShader: leafFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: VERDICT_COLOR.pass.clone() }, uTime: { value: 0 }, uWind: { value: 0.15 }, uSize: { value: 0.3 }, uBurn: { value: 0 }, uH: { value: H }, uGlow: { value: 1 } } });
    const leaves = new THREE.Points(lg, leafMat); group.add(leaves);
    // embers rise from the canopy when the rule fails
    const ep = new Float32Array(400 * 3), ea = new Float32Array(400);
    for (let j = 0; j < 400; j++) { const t = tips[Math.floor(R() * tips.length)]; ep.set([t.x + (R() - 0.5), t.y * 0.6 + R() * 1.5, t.z + (R() - 0.5)], j * 3); ea[j] = R(); }
    const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(ep, 3)); eg.setAttribute('aRand', new THREE.BufferAttribute(ea, 1));
    const emberMat = new THREE.ShaderMaterial({ vertexShader: emberVert, fragmentShader: emberFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uH: { value: H }, uOn: { value: 0 } } });
    const embers = new THREE.Points(eg, emberMat); embers.frustumCulled = false; group.add(embers);
    const NP = 140; const pp = new Float32Array(NP * 3), pt = new Float32Array(NP);
    for (let j = 0; j < NP; j++) { const tt = j / (NP - 1); const q = trunkCurve.getPointAt(tt * 0.98); pp.set([q.x, q.y, q.z], j * 3); pt[j] = tt; }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pg.setAttribute('aT', new THREE.BufferAttribute(pt, 1));
    const pulseMat = new THREE.ShaderMaterial({ vertexShader: pulseVert, fragmentShader: pulseFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uOn: { value: 1 }, uAmber: { value: 0 }, uRed: { value: 0 }, uCol: { value: VERDICT_COLOR.pass.clone() }, uSeed: { value: i * 3.7 + 1 }, uWind: { value: 0.15 }, uH: { value: H } } });
    const pulses = new THREE.Points(pg, pulseMat); pulses.frustumCulled = false; group.add(pulses);
    // the ring slice: lies at the foot of the tree, lifts up to face you when you focus the tree
    const ringCanvas = document.createElement('canvas'); ringCanvas.width = ringCanvas.height = 1024;
    const tex = new THREE.CanvasTexture(ringCanvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.45, 96), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false }));
    disc.renderOrder = 2; this.scene.add(disc);
    // invisible hit box for clicking
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.2, H * 1.2, 8), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = H * 0.6; hit.userData.tree = i; group.add(hit);
    this.scene.add(group);
    const tree = { req, i, pos, H, group, trunk, glass, leafMat, emberMat, pulseMat, disc, ringCanvas, tex, hit, verdict: 'pass', burn: 0, growth: 1, col: VERDICT_COLOR.pass.clone(), lift: 0, glow: 1, dim: 1 };
    this.trees.push(tree);
    this.groundMat.uniforms.uTrees.value[i].set(pos.x, 1, pos.z);
  }

  ranger() {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64); grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.15, 'rgba(180,220,255,0.95)'); grd.addColorStop(0.4, 'rgba(90,140,255,0.35)'); grd.addColorStop(1, 'rgba(60,90,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, color: new THREE.Color(1.0, 1.1, 1.5) }));
    s.scale.setScalar(0.5); s.position.set(0, 6, 6); this.rangerSprite = s; this.rangerGoal = new THREE.Vector3(0, 6, 6); this.scene.add(s);
  }

  // ---------------------------------------------------------------- state from the app
  setTree(i, { verdict, growth, ringDraw, burn, amber, red }) {
    const t = this.trees[i];
    if (amber != null) { t.pulseMat.uniforms.uAmber.value = amber; t.pulseMat.uniforms.uRed.value = red; }
    if (verdict) t.verdict = verdict;
    if (growth != null) t.growth = growth;
    if (burn != null) t.burn = burn;
    if (ringDraw) { ringDraw(t.ringCanvas); t.tex.needsUpdate = true; }
  }
  setFocus(i) {
    this.focus = i;
    const t = i == null ? null : this.trees[i];
    if (!t) { this.flyTo(HOME.pos, HOME.target); this.rangerGoal.set(0, 6, 6); this.setRoots(null); return; }
    const out = t.pos.clone().setY(0).sub(new THREE.Vector3(0, 0, -2)).normalize();
    const target = t.pos.clone().add(new THREE.Vector3(0, t.H * 0.36, 0));
    const pos = t.pos.clone().addScaledVector(out, 9.6).add(new THREE.Vector3(0, t.H * 0.5, 0));
    this.flyTo(pos, target);
    this.rangerGoal.copy(t.pos).add(new THREE.Vector3(1.8, t.H * 0.85, 1.2));
  }
  flyTo(pos, target) { this.camGoal = { pos: pos.clone(), target: target.clone() }; }
  setWeather(kind) {
    this.weather = kind;
    if (kind === 'lightning') this.strike();
  }
  strike() {
    const t = this.trees[this.focus ?? 2];
    const top = t.pos.clone().add(new THREE.Vector3(0, t.H * t.growth, 0));
    const pts = []; let p = top.clone().add(new THREE.Vector3((Math.random() - 0.5) * 6, 20, (Math.random() - 0.5) * 4));
    for (let k = 0; k <= 14; k++) { const s = k / 14; const q = p.clone().lerp(top, s); if (k && k < 14) q.add(new THREE.Vector3((Math.random() - 0.5) * 1.6, 0, (Math.random() - 0.5) * 1.2)); pts.push(q); }
    this.bolt.geometry.dispose(); this.bolt.geometry = new THREE.BufferGeometry().setFromPoints(pts);
    this.flash = 1; t.strike = 1;
  }
  setRoots(i, nodes) {
    const G = this.rootsGroup; while (G.children.length) { const c = G.children.pop(); c.geometry?.dispose(); }
    this.rootNodes = [];
    if (i == null) return;
    const t = this.trees[i];
    const base = t.pos.clone().setY(0.05);
    nodes.forEach((nd, k) => {
      // spread the roots sideways across the view so every label stays on screen
      const out = t.pos.clone().setY(0).sub(new THREE.Vector3(0, 0, -2)).normalize();
      const right = new THREE.Vector3(out.z, 0, -out.x);
      const SP = [[-4.6, 0.4], [-2.2, 2.6], [2.2, 2.6], [4.6, 0.4]][k] || [0, 3];
      const end = base.clone().addScaledVector(right, -SP[0] * -1).addScaledVector(out, SP[1]);
      const mid = base.clone().lerp(end, 0.5).add(new THREE.Vector3((k % 2 ? 0.6 : -0.6), -0.02, 0));
      const curve = new THREE.CatmullRomCurve3([base, mid, end]);
      const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uCol: { value: new THREE.Color(nd.color || '#7cc7ff') }, uK: { value: k } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: 'uniform float uTime; uniform vec3 uCol; uniform float uK; varying vec2 vUv; void main(){ float f = smoothstep(0.0,0.15, fract(vUv.x*2.0 - uTime*0.6 - uK*0.2)); float pulse = 1.0 - f; gl_FragColor = vec4(uCol*(0.5+2.0*pulse*pulse), 0.55 + 0.45*pulse); }' });
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.035, 5, false), mat); G.add(tube);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(nd.color || '#7cc7ff').multiplyScalar(2), fog: false }));
      knob.position.copy(end).setY(0.16); G.add(knob);
      this.rootNodes.push({ ...nd, pos: knob.position.clone().setY(0.55) });
    });
  }

  pick(e, click) {
    const r = this.canvas.getBoundingClientRect();
    this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.mouse, this.camera);
    const hit = this.ray.intersectObjects(this.trees.map((t) => t.hit))[0];
    const i = hit ? hit.object.userData.tree : null;
    this.canvas.style.cursor = i != null ? 'pointer' : 'grab';
    if (i !== this.hover) { this.hover = i; this.emit('hover', i); }
    if (click && i != null) this.emit('pick', i);
  }
  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false); this.composer.setSize(w, h); this.bloom.resolution.set(w, h);
    this.camera.aspect = w / h; this.camera.fov = w / h < 1 ? 62 : 45; this.camera.updateProjectionMatrix();
  }
  // world -> screen, for DOM labels
  project(v) {
    const p = v.clone().project(this.camera);
    return { x: (p.x * 0.5 + 0.5) * this.canvas.clientWidth, y: (-p.y * 0.5 + 0.5) * this.canvas.clientHeight, behind: p.z > 1 };
  }

  frame() {
    const dt = Math.min(0.05, this.clock.getDelta()); this.time += dt; const T = this.time;
    const W = this.weather;
    const windGoal = W === 'wind' ? 1.1 : W === 'hail' ? 0.5 : W === 'lightning' ? 0.4 : 0.15;
    this.wind += (windGoal - this.wind) * dt * 1.5;
    this.rainMat.uniforms.uOn.value += ((W === 'lightning' || W === 'wind' ? 1 : 0) - this.rainMat.uniforms.uOn.value) * dt * 2;
    this.hailMat.uniforms.uOn.value += ((W === 'hail' ? 1 : 0) - this.hailMat.uniforms.uOn.value) * dt * 2;
    [this.rainMat, this.hailMat].forEach((m) => (m.uniforms.uTime.value = T));
    this.rainMat.uniforms.uWind.value = this.wind;
    if (W === 'lightning' && Math.random() < dt * 0.35) this.strike();
    this.flash = Math.max(0, this.flash - dt * 2.2);
    this.boltMat.opacity = this.flash > 0.5 ? 1 : this.flash * 1.6 * (Math.random() > 0.3 ? 1 : 0.2);
    this.renderer.toneMappingExposure = 1 + this.flash * 1.4;
    this.skyMat.uniforms.uTime.value = T; this.flyMat.uniforms.uTime.value = T;
    this.groundMat.uniforms.uTime.value = T;

    this.trees.forEach((t, i) => {
      const goal = VERDICT_COLOR[t.verdict];
      t.col.lerp(goal, Math.min(1, dt * 3));
      t.burnNow = (t.burnNow || 0) + ((t.burn ? 1 : 0) - (t.burnNow || 0)) * dt * 1.5;
      const dimGoal = this.focus == null || this.focus === i ? 1 : 0.35; t.dim += (dimGoal - t.dim) * dt * 3;
      t.strike = Math.max(0, (t.strike || 0) - dt * 1.5);
      const g = t.group.scale.x + (t.growth - t.group.scale.x) * Math.min(1, dt * 4);
      t.group.scale.setScalar(g);
      const hov = this.hover === i ? 1.25 : 1;
      t.glass.uniforms.uColor.value.copy(t.col); t.glass.uniforms.uTime.value = T + i; t.glass.uniforms.uWind.value = this.wind;
      t.glass.uniforms.uGlow.value = t.dim * hov; t.glass.uniforms.uFlash.value = t.strike;
      const lm = t.leafMat.uniforms; lm.uColor.value.copy(t.col); lm.uTime.value = T + i * 3; lm.uWind.value = this.wind; lm.uBurn.value = t.burnNow; lm.uGlow.value = t.dim * hov;
      const pm = t.pulseMat.uniforms; pm.uTime.value = T + i * 0.37; pm.uOn.value = t.dim; pm.uCol.value.copy(t.col); pm.uWind.value = this.wind;
      t.emberMat.uniforms.uTime.value = T; t.emberMat.uniforms.uOn.value = t.burnNow * t.dim;
      this.groundMat.uniforms.uCols.value[i].copy(t.col).multiplyScalar(t.dim * (1 + t.burnNow));
      this.groundMat.uniforms.uTrees.value[i].y = g;
      // ring slice: flat at the foot, or standing up beside the trunk facing the camera
      const liftGoal = this.focus === i ? 1 : 0; t.lift += (liftGoal - t.lift) * Math.min(1, dt * 2.5);
      const e = t.lift * t.lift * (3 - 2 * t.lift);
      const flatPos = t.pos.clone().setY(0.03);
      const side = new THREE.Vector3().subVectors(this.camera.position, t.pos).setY(0).normalize();
      const right = new THREE.Vector3(side.z, 0, -side.x);
      const upPos = t.pos.clone().add(new THREE.Vector3(0, t.H * 0.62, 0)).addScaledVector(right, -2.7).addScaledVector(side, 1.6);
      t.disc.position.lerpVectors(flatPos, upPos, e);
      const qFlat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
      const qUp = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(this.camera.position, t.disc.position, new THREE.Vector3(0, 1, 0)));
      t.disc.quaternion.slerpQuaternions(qFlat, qUp, e);
      t.disc.scale.setScalar((0.55 + 0.45 * g) * (1 - e * 0.12));
      t.disc.material.opacity = (0.55 + 0.45 * t.dim) * (this.focus === i || this.focus == null ? 1 : 0.6);
    });
    this.rootsGroup.children.forEach((c) => c.material.uniforms && (c.material.uniforms.uTime.value = T));
    // ranger lantern drifts to the focused tree
    const s = this.rangerSprite; s.position.lerp(this.rangerGoal, Math.min(1, dt * 1.2));
    s.position.y += Math.sin(T * 2) * 0.004; s.material.rotation = T * 0.3;
    if (this.camGoal) {
      const k = Math.min(1, dt * 2.2);
      this.camera.position.lerp(this.camGoal.pos, k); this.controls.target.lerp(this.camGoal.target, k);
      if (this.camera.position.distanceTo(this.camGoal.pos) < 0.02) this.camGoal = null;
    }
    this.controls.update();
    this.composer.render(dt);
    this.emit('frame', T);
  }
}
