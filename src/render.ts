import * as THREE from 'three';
import { LOT, type Night, type Post, type Prop } from './sim';
import { CAR, speedOf } from './physics';
import { makeRng } from './rng';
import { LAMP_H, makeCar, makeCart, makeCorral, makeGuard, makePlow, makePost, makeStore, radial, snowMaterial, type CarModel, type PostModel } from './models';

const GW = LOT.hx * 2 + 14, GH = LOT.hz * 2 + 14;
const MAX_QUADS = 64;
const SPRAY = 700;
export type CameraMode = 'title' | 'chase' | 'overhead' | 'crash';

/** Paints straight into the ground texture on the GPU, so tracks last all hour. */
class TrackLayer {
  readonly target: THREE.WebGLRenderTarget;
  private cam = new THREE.OrthographicCamera(-GW / 2, GW / 2, GH / 2, -GH / 2, -10, 10);
  private strokes = new THREE.Scene();
  private stamp = new THREE.Scene();
  private geo = new THREE.BufferGeometry();
  private pos = new Float32Array(MAX_QUADS * 36);
  private col = new Float32Array(MAX_QUADS * 48);
  private n = 0;
  private fill: THREE.MeshBasicMaterial;

  constructor(private r: THREE.WebGLRenderer, size: number) {
    this.target = new THREE.WebGLRenderTarget(size, Math.round((size * GH) / GW), { type: THREE.HalfFloatType, depthBuffer: false });
    this.target.texture.anisotropy = 4;
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, side: THREE.DoubleSide }));
    m.frustumCulled = false;
    this.strokes.add(m);
    this.fill = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false });
    this.stamp.add(new THREE.Mesh(new THREE.PlaneGeometry(GW, GH), this.fill));
  }

  reset(base: THREE.Texture) { this.fill.map?.dispose(); this.fill.map = base; this.fill.needsUpdate = true; this.refill(1); }
  /** Blend the untouched snow back over everything. */
  refill(opacity: number) { this.fill.opacity = opacity; this.draw(this.stamp); }

  stroke(x0: number, z0: number, x1: number, z1: number, wx: number, wz: number, shade: [number, number, number], alpha: number) {
    if (this.n >= MAX_QUADS) return;
    // Two strips that fade out from a solid centre line, so edges stay soft.
    let i = 0;
    const put = (x: number, z: number, side: number) => {
      this.pos.set([x + wx * side, -(z + wz * side), 0], this.n * 36 + i * 3);
      this.col.set([...shade, side ? 0 : alpha], this.n * 48 + i * 4);
      i++;
    };
    for (const s of [-1, 1]) { put(x0, z0, 0); put(x0, z0, s); put(x1, z1, s); put(x0, z0, 0); put(x1, z1, s); put(x1, z1, 0); }
    this.n++;
  }

  flush() {
    if (!this.n) return;
    this.geo.setDrawRange(0, this.n * 12);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    this.draw(this.strokes);
    this.n = 0;
  }

  private draw(s: THREE.Scene) {
    const auto = this.r.autoClear;
    this.r.autoClear = false;
    this.r.setRenderTarget(this.target);
    this.r.render(s, this.cam);
    this.r.setRenderTarget(null);
    this.r.autoClear = auto;
  }
}

export class View {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(52, 1, 0.1, 400);
  mode: CameraMode = 'title';
  chaseOverhead = false;
  calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  private tracks: TrackLayer;
  private night: Night | null = null;
  private world = new THREE.Group();
  private propGroup = new THREE.Group();
  private car!: CarModel;
  private posts: PostModel[] = [];
  private props: { p: Prop; o: THREE.Object3D; beacon?: THREE.MeshStandardMaterial; last?: { x: number; z: number } }[] = [];
  private shadows: THREE.Mesh[] = [];
  private headlight = new THREE.SpotLight(0xfff0cc, 260, 46, 0.5, 0.75, 1.5);
  private flakes: THREE.Points;
  private flakeMat: THREE.ShaderMaterial;
  private spray: { pos: Float32Array; vel: Float32Array; life: Float32Array; points: THREE.Points; next: number };
  private lastWheel: { x: number; z: number }[] | null = null;
  private camYaw = 0;
  private camPos = new THREE.Vector3(0, 20, 40);
  private camLook = new THREE.Vector3();
  private shake = 0;
  private time = 0;
  private refillIn = 2;
  private crash: { post: PostModel; t: number; dir: THREE.Vector3; at: THREE.Vector3 } | null = null;
  private wheelSpin = 0;
  private ratio: number;
  private slow = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.ratio = Math.min(devicePixelRatio, 1.75);
    const small = Math.min(innerWidth, innerHeight) < 500;
    this.tracks = new TrackLayer(this.renderer, Math.min(small ? 1536 : 2560, this.renderer.capabilities.maxTextureSize));

    const s = this.scene;
    s.background = new THREE.Color(0x141a2c);
    s.fog = new THREE.FogExp2(0x141a2c, 0.011);
    s.add(new THREE.HemisphereLight(0x5f7bb8, 0x5a6690, 0.95));
    const moon = new THREE.DirectionalLight(0x8fb0ff, 0.45);
    moon.position.set(-30, 50, 20);
    s.add(moon, this.world, this.propGroup);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(GW, GH).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: this.tracks.target.texture, bumpMap: this.tracks.target.texture, bumpScale: 5, roughness: 0.82 }),
    );
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc9d3e4, roughness: 0.82 }));
    outer.position.y = -0.06;
    s.add(ground, outer);
    this.buildSurroundings();

    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: radial(), color: 0x060a18, transparent: true, depthWrite: false, opacity: 0.5 }),
      );
      m.position.y = 0.03 + i * 0.004;
      m.renderOrder = 1;
      this.shadows.push(m);
      s.add(m);
    }
    s.add(this.headlight, this.headlight.target);

    // Falling snow: a box of flakes that wraps around the camera in the shader.
    const n = small ? 2200 : 4200, seeds = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) seeds[i] = Math.random();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
    this.flakeMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { t: { value: 0 }, eye: { value: new THREE.Vector3() }, px: { value: 1 }, amount: { value: 0.5 }, wind: { value: 1 } },
      vertexShader: `uniform float t, px, amount, wind; uniform vec3 eye; varying float a;
        void main(){ vec3 box=vec3(60.,26.,60.); vec3 p=position*box; float s=fract(position.x*91.7+position.z*13.3);
          p.y-=t*(1.6+s*1.6); p.x+=t*(1.2+s)*wind+sin(t*1.3+s*40.)*.5; p.z+=cos(t*.9+s*50.)*.5+t*.5*wind;
          vec3 o=eye-box*.5; p=mod(p-o,box)+o; p.y=mod(p.y,box.y);
          vec4 v=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v;
          gl_PointSize=clamp(px*(26.+s*34.)/-v.z,1.,9.*px); a=step(s,amount)*smoothstep(1.,5.,-v.z)*(.35+.5*s); }`,
      fragmentShader: 'varying float a; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(vec3(.85,.9,1.)*a*smoothstep(.5,.1,d),1.); }',
    });
    this.flakes = new THREE.Points(g, this.flakeMat);
    this.flakes.frustumCulled = false;
    s.add(this.flakes);

    // Snow thrown by the tyres
    const pos = new Float32Array(SPRAY * 3).fill(-50), life = new Float32Array(SPRAY), vel = new Float32Array(SPRAY * 3);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    const points = new THREE.Points(sg, new THREE.PointsMaterial({ map: radial(), color: 0xc9d6ee, size: 0.62, transparent: true, opacity: 0.42, depthWrite: false }));
    points.frustumCulled = false;
    s.add(points);
    this.spray = { pos, vel, life, points, next: 0 };

    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Portrait phones need a wider lens to see where they're sliding.
    this.camera.fov = w / h < 0.8 ? 74 : 52;
    this.camera.updateProjectionMatrix();
    this.flakeMat.uniforms.px.value = this.ratio;
  }

  private buildSurroundings() {
    const r = makeRng(11), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    const lump = new THREE.IcosahedronGeometry(1, 1);
    const spots: [number, number][] = [];
    for (let x = -LOT.hx - 2; x <= LOT.hx + 2; x += 1.7) spots.push([x, LOT.hz + 1.9], [x, -LOT.hz - 1.9]);
    for (let z = -LOT.hz; z <= LOT.hz; z += 1.7) spots.push([LOT.hx + 1.9, z], [-LOT.hx - 1.9, z]);
    const banks = new THREE.InstancedMesh(lump, new THREE.MeshStandardMaterial({ color: 0xdfe7f4, roughness: 0.95, flatShading: true }), spots.length);
    spots.forEach(([x, z], i) => {
      const k = r.range(1.2, 2.0);
      m.compose(new THREE.Vector3(x + r.range(-0.4, 0.4), -0.15, z + r.range(-0.4, 0.4)), q.setFromEuler(e.set(r.range(0, 6), r.range(0, 6), 0)), new THREE.Vector3(k * 1.25, k * 0.85, k * 1.1));
      banks.setMatrixAt(i, m);
    });
    const N = 150, dark = new THREE.InstancedMesh(new THREE.ConeGeometry(2.6, 10, 7), new THREE.MeshStandardMaterial({ color: 0x34505a, roughness: 1, flatShading: true }), N);
    const caps = new THREE.InstancedMesh(new THREE.ConeGeometry(1.5, 5, 7), snowMaterial, N);
    for (let i = 0; i < N; i++) {
      const side = i % 3, k = r.range(0.7, 1.5);
      const x = side === 0 ? r.range(-110, 110) : (side === 1 ? 1 : -1) * r.range(LOT.hx + 12, LOT.hx + 48);
      const z = side === 0 ? r.range(LOT.hz + 12, LOT.hz + 44) : r.range(-60, 80);
      q.identity();
      m.compose(new THREE.Vector3(x, 5 * k, z), q, new THREE.Vector3(k, k, k));
      dark.setMatrixAt(i, m);
      m.compose(new THREE.Vector3(x, 7.7 * k, z), q, new THREE.Vector3(k, k, k));
      caps.setMatrixAt(i, m);
    }
    this.scene.add(banks, dark, caps);
  }

  /** New night: new store, new Civic, new posts. */
  setNight(n: Night) {
    this.night = n;
    this.world.clear();
    const store = makeStore(n.store, 112);
    store.position.set(0, 0, -LOT.hz - 8);
    this.world.add(store);
    const door = new THREE.PointLight(0xd8ffe8, 160, 34, 1.6);
    door.position.set(0, 3.4, -LOT.hz - 2);
    this.world.add(door);
    this.car = makeCar(n.paint.hex, { hero: true });
    this.world.add(this.car.root);
    this.posts = n.posts.map((p) => {
      const m = makePost();
      m.root.position.set(p.x, 0, p.z);
      this.world.add(m.root);
      return m;
    });
    this.setHour();
  }

  setHour() {
    const n = this.night!;
    this.crash = null;
    this.car.body.scale.set(1, 1, 1);
    this.car.head.emissiveIntensity = 3;
    this.car.glow.visible = n.items.includes('underglow');
    this.headlight.intensity = 260;
    this.lastWheel = null;
    this.camYaw = n.car.heading;
    n.posts.forEach((p, i) => { this.lamp(this.posts[i], p.lit ? 1 : 0); this.posts[i].lean.rotation.set(0, 0, 0); });

    this.propGroup.traverse((o) => { if (o instanceof THREE.LineSegments) o.geometry.dispose(); });
    this.propGroup.clear();
    this.props = n.props.map((p) => {
      let o: THREE.Object3D, beacon: THREE.MeshStandardMaterial | undefined;
      if (p.kind === 'parked') o = makeCar([0x39424f, 0x5a2f2c, 0x2f4a3f, 0x6a6353, 0x2c3a5c][Math.floor(p.tint * 5)], { snowed: true }).root;
      else if (p.kind === 'corral') o = makeCorral();
      else if (p.kind === 'cart') o = makeCart();
      else if (p.kind === 'plow') ({ root: o, beacon } = makePlow());
      else ({ root: o, beacon } = makeGuard());
      this.propGroup.add(o);
      return { p, o, beacon };
    });

    const white = n.has('whiteout');
    const fog = this.scene.fog as THREE.FogExp2;
    fog.density = white ? 0.032 : 0.011;
    fog.color.set(white ? 0x3b4256 : 0x141a2c);
    (this.scene.background as THREE.Color).copy(fog.color);
    this.flakeMat.uniforms.amount.value = white ? 1 : n.has('powder') ? 0.75 : 0.42;
    this.flakeMat.uniforms.wind.value = white || n.has('carts') ? 4 : 1;
    this.tracks.reset(this.paintGround(n));
  }

  private lamp(m: PostModel, k: number) {
    m.light.intensity = 420 * k;
    m.bulb.emissiveIntensity = 6 * k;
    (m.cone.material as THREE.ShaderMaterial).uniforms.k.value = k;
    m.halo.material.opacity = 0.8 * k;
  }

  /** The lot before anyone drove on it: old ruts, ghost stall lines, ice, baked shadows. */
  private paintGround(n: Night): THREE.Texture {
    const S = this.tracks.target.width > 2000 ? 14 : 10;
    const c = document.createElement('canvas');
    c.width = Math.round(GW * S); c.height = Math.round(GH * S);
    const g = c.getContext('2d')!, r = makeRng(n.seed + n.hour * 97);
    g.fillStyle = '#c9d3e4'; g.fillRect(0, 0, c.width, c.height);
    g.setTransform(S, 0, 0, S, c.width / 2, c.height / 2);
    for (let i = 0; i < 520; i++) {
      const x = r.range(-GW / 2, GW / 2), z = r.range(-GH / 2, GH / 2), k = r.range(1.5, 7);
      const gr = g.createRadialGradient(x, z, 0, x, z, k), up = r.next() < 0.5;
      gr.addColorStop(0, up ? 'rgba(238,244,255,.20)' : 'rgba(140,154,184,.14)');
      gr.addColorStop(1, 'rgba(200,210,230,0)');
      g.fillStyle = gr; g.fillRect(x - k, z - k, k * 2, k * 2);
    }
    // Stall lines, mostly buried
    g.strokeStyle = 'rgba(214,180,70,.34)'; g.lineWidth = 0.14;
    for (const z of [-22, 0, 22]) {
      for (let x = -48; x <= 48; x += 3.1) {
        g.globalAlpha = r.range(0.15, 0.9);
        g.beginPath(); g.moveTo(x, z - 5); g.lineTo(x, z + 5); g.stroke();
      }
      g.globalAlpha = 0.6; g.beginPath(); g.moveTo(-48, z); g.lineTo(48, z); g.stroke();
    }
    g.globalAlpha = 1;
    // Ruts from the evening rush
    g.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const z = r.pick([-33, -11, 11, 33]) + r.range(-3, 3), bend = r.range(-4, 4), z2 = z + r.range(-3, 3);
      g.strokeStyle = 'rgba(112,124,152,.20)'; g.lineWidth = 0.24;
      for (const o of [-0.72, 0.72]) { g.beginPath(); g.moveTo(-GW / 2, z + o); g.bezierCurveTo(-20, z + bend + o, 20, z - bend + o, GW / 2, z2 + o); g.stroke(); }
    }
    for (const p of n.ice) {
      g.save(); g.translate(p.x, p.z); g.rotate(p.rot); g.scale(p.rx, p.rz);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      gr.addColorStop(0, 'rgba(52,74,122,.78)'); gr.addColorStop(0.8, 'rgba(62,86,136,.7)'); gr.addColorStop(1, 'rgba(110,134,180,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore();
    }
    const shade = (x: number, z: number, rad: number, a: number) => {
      const gr = g.createRadialGradient(x, z, 0, x, z, rad);
      gr.addColorStop(0, `rgba(14,20,42,${a})`); gr.addColorStop(1, 'rgba(14,20,42,0)');
      g.fillStyle = gr; g.fillRect(x - rad, z - rad, rad * 2, rad * 2);
    };
    for (const p of n.posts) shade(p.x, p.z, 1.3, 0.6);
    for (const p of n.props) {
      if (p.kind !== 'parked' && p.kind !== 'corral') continue;
      const l = n.posts.filter((q) => q.lit).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
      const a = l ? Math.atan2(p.z - l.z, p.x - l.x) : 0;
      for (let i = 0; i < 4; i++) shade(p.x + Math.cos(a) * i * 0.7, p.z + Math.sin(a) * i * 0.7, 2.6, p.kind === 'parked' ? 0.42 : 0.16);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  onCrash(post: Post) {
    const n = this.night!, i = n.posts.indexOf(post), c = n.car;
    const dir = new THREE.Vector3(post.x - c.x, 0, post.z - c.z).normalize();
    this.crash = { post: this.posts[i], t: 0, dir, at: new THREE.Vector3(post.x, 0, post.z) };
    this.mode = 'crash';
    this.shake = this.calm ? 0 : 1.4;
    for (let k = 0; k < 150; k++) {
      const a = Math.random() * 6.3, v = 2 + Math.random() * 7;
      this.puff(post.x, 0.6, post.z, Math.cos(a) * v, Math.random() * 6, Math.sin(a) * v, 1.6);
    }
  }
  bump(k: number) { if (!this.calm) this.shake = Math.min(1, this.shake + k); }

  private puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, life = 0.8) {
    const s = this.spray, i = s.next;
    s.next = (i + 1) % SPRAY;
    s.pos.set([x, y, z], i * 3); s.vel.set([vx, vy, vz], i * 3); s.life[i] = life;
  }

  frame(dt: number, live: boolean) {
    const n = this.night;
    if (!n) return;
    this.time += dt;
    const c = n.car, v = speedOf(c), cos = Math.cos(c.heading), sin = Math.sin(c.heading);
    const car = this.car;
    car.root.position.set(c.x, 0, c.z);
    car.root.rotation.y = -c.heading;
    car.body.rotation.z = THREE.MathUtils.clamp(c.ax * 0.011, -0.06, 0.06);
    car.body.rotation.x = THREE.MathUtils.clamp(c.ay * 0.014, -0.08, 0.08);
    car.front.forEach((w) => (w.rotation.y = -c.steer));
    const u = cos * c.vx + sin * c.vz;
    this.wheelSpin -= (u * dt) / 0.29;
    car.wheels.forEach((w, i) => { if (i < 2) w.rotation.z = this.wheelSpin - (c.frontSpin * this.time * 9) % 6.28; else if (c.rearLocked < 0.4) w.rotation.z = this.wheelSpin; });
    this.headlight.position.set(c.x + cos * 1.9, 0.9, c.z + sin * 1.9);
    this.headlight.target.position.set(c.x + cos * 13, 0, c.z + sin * 13);

    if (live) this.layTracks(n, v, dt);
    this.moveProps(n, live);
    this.castShadows(n);

    n.posts.forEach((p, i) => {
      const near = p === n.nearest && n.sliding ? Math.max(0, n.postBonus - 1) / 4 : 0;
      const m = this.posts[i].ring.material as THREE.MeshBasicMaterial;
      m.opacity += (near * 1.2 - m.opacity) * Math.min(1, dt * 8);
      this.posts[i].ring.scale.setScalar(1 + (1 - near) * 1.4);
    });

    const s = this.spray;
    for (let i = 0; i < SPRAY; i++) {
      if (s.life[i] <= 0) continue;
      s.life[i] -= dt;
      const k = i * 3;
      s.vel[k + 1] -= 7 * dt;
      s.pos[k] += s.vel[k] * dt; s.pos[k + 1] = Math.max(0.05, s.pos[k + 1] + s.vel[k + 1] * dt); s.pos[k + 2] += s.vel[k + 2] * dt;
      if (s.life[i] <= 0) s.pos[k + 1] = -50;
    }
    s.points.geometry.attributes.position.needsUpdate = true;

    if (this.crash) this.playCrash(dt);
    this.moveCamera(dt, n, v, u);
    this.flakeMat.uniforms.t.value = this.time;
    (this.flakeMat.uniforms.eye.value as THREE.Vector3).copy(this.camPos).lerp(this.camLook, 0.5);
    this.renderer.render(this.scene, this.camera);
    this.adapt(dt);
  }

  setBrakeLights(on: boolean) { this.car.tail.emissiveIntensity = on ? 5 : 0.8; }

  /** Drop resolution on machines that can't keep up. */
  private adapt(dt: number) {
    this.slow = dt > 0.024 ? this.slow + 1 : Math.max(0, this.slow - 2);
    if (this.slow > 70 && this.ratio > 0.8) { this.ratio = Math.max(0.75, this.ratio * 0.8); this.slow = 0; this.resize(); }
  }

  private layTracks(n: Night, v: number, dt: number) {
    const c = n.car, cos = Math.cos(c.heading), sin = Math.sin(c.heading);
    const at = [[CAR.a, 0.72], [CAR.a, -0.72], [-CAR.b, 0.72], [-CAR.b, -0.72]].map(([l, w]) => ({ x: c.x + cos * l - sin * w, z: c.z + sin * l + cos * w }));
    if (this.lastWheel) at.forEach((p, i) => {
      const q = this.lastWheel![i], dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz);
      if (d < 0.02) { at[i] = q; return; }
      // A tyre going sideways leaves a wide smear instead of a line.
      const yaw = c.heading + (i < 2 ? c.steer : 0);
      const across = Math.abs(Math.sin(Math.atan2(dz, dx) - yaw));
      const half = 0.19 + across * 0.26;
      this.tracks.stroke(q.x, q.z, p.x, p.z, (-dz / d) * half, (dx / d) * half, [0.1, 0.13, 0.21], 0.72 + across * 0.15);
      const digging = across * v > 1.6 || (i < 2 && c.frontSpin > 0.25);
      if (digging && Math.random() < Math.min(1, dt * (18 + across * v * 9))) {
        const k = 0.35 + Math.random() * 0.5;
        this.puff(p.x, 0.12, p.z, c.vx * k + (Math.random() - 0.5) * 1.6, 0.8 + Math.random() * 1.7, c.vz * k + (Math.random() - 0.5) * 1.6, 0.5 + Math.random() * 0.5);
      }
    });
    this.lastWheel = at;
    for (const e of this.props) if (e.p.kind === 'plow') {
      const p = e.p, l = e.last;
      if (l) {
        const dx = p.x - l.x, dz = p.z - l.z, d = Math.hypot(dx, dz);
        if (d > 0.05 && d < 4) this.tracks.stroke(l.x, l.z, p.x, p.z, (-dz / d) * 2.1, (dx / d) * 2.1, [0.05, 0.055, 0.075], 0.75);
        else if (d <= 0.05) continue;
      }
      e.last = { x: p.x, z: p.z };
    }
    this.tracks.flush();
    this.refillIn -= dt;
    if (this.refillIn < 0) { this.refillIn = 2; this.tracks.refill(n.has('powder') || n.has('whiteout') ? 0.07 : 0.02); }
  }

  private moveProps(n: Night, live: boolean) {
    for (const { p, o, beacon } of this.props) {
      o.position.set(p.x, 0, p.z);
      o.rotation.y = -p.heading;
      if (beacon) beacon.emissiveIntensity = live && Math.sin(this.time * 9) > 0 ? 7 : 0.6;
    }
    void n;
  }

  private castShadows(n: Night) {
    const c = n.car;
    const lit = n.posts.filter((p) => p.lit).map((p) => ({ p, d: Math.hypot(p.x - c.x, p.z - c.z) })).sort((a, b) => a.d - b.d);
    this.shadows.forEach((m, i) => {
      const mat = m.material as THREE.MeshBasicMaterial;
      if (i === 0) { // contact shadow
        m.position.x = c.x; m.position.z = c.z; m.rotation.y = -c.heading; m.scale.set(6.6, 1, 3.6); mat.opacity = 0.85;
        return;
      }
      const l = lit[i - 1];
      if (!l || l.d > 24) { mat.opacity = 0; return; }
      const a = Math.atan2(c.z - l.p.z, c.x - l.p.x), len = Math.min(7, (1.3 * l.d) / (LAMP_H - 1.3)) + 3.6;
      m.position.x = c.x + Math.cos(a) * len * 0.32; m.position.z = c.z + Math.sin(a) * len * 0.32;
      m.rotation.y = -a; m.scale.set(len * 1.5, 1, 4.6);
      mat.opacity = 0.75 * (1 - l.d / 24);
    });
  }

  private playCrash(dt: number) {
    const k = this.crash!;
    k.t += dt;
    const lean = Math.min(1, k.t * 3), wob = Math.sin(k.t * 26) * Math.exp(-k.t * 3) * 0.06;
    k.post.lean.rotation.z = -k.dir.x * (0.13 * lean + wob);
    k.post.lean.rotation.x = k.dir.z * (0.13 * lean + wob);
    const on = k.t < 1.7 && Math.sin(k.t * 47) + Math.sin(k.t * 31) > -0.4 + k.t * 0.7;
    this.lamp(k.post, on ? 1 : 0);
    this.car.body.scale.x = 1 - 0.1 * lean;
    this.car.head.emissiveIntensity = Math.sin(k.t * 39) > 0 ? 3 : 0.3;
    this.headlight.intensity = 130;
    if (Math.random() < dt * 22) this.puff(k.at.x - k.dir.x * 1.6, 1, k.at.z - k.dir.z * 1.6, 0.6, 2.6, 0.2, 1.5);
  }

  private moveCamera(dt: number, n: Night, v: number, u: number) {
    const c = n.car, pos = new THREE.Vector3(), look = new THREE.Vector3();
    let snap = Math.min(1, dt * 5);
    if (this.mode === 'title') {
      // Low, beside the car, with the lot and the store behind it. The words go on the left.
      const a = -0.75 + (this.calm ? 0 : Math.sin(this.time * 0.09) * 0.16), wide = this.camera.aspect > 1;
      const fx = -Math.sin(a), fz = -Math.cos(a), off = wide ? 4.3 : 0;
      pos.set(c.x - fx * 9.5, 2.9, c.z - fz * 9.5);
      look.set(c.x + fz * off, wide ? 1.3 : -1.2, c.z - fx * off);
      snap = Math.min(1, dt * 1.6);
    } else if (this.mode === 'crash') {
      const k = this.crash!, a = Math.atan2(k.dir.z, k.dir.x) + 1.9 + (this.calm ? 0 : k.t * 0.1);
      pos.set(k.at.x + Math.cos(a) * 9, 3.6, k.at.z + Math.sin(a) * 9);
      look.set(k.at.x - k.dir.x * 1.5, 1.8, k.at.z - k.dir.z * 1.5);
      snap = Math.min(1, dt * 2.4);
    } else if (this.chaseOverhead) {
      pos.set(c.x + c.vx * 0.5, 38, c.z + 14 + c.vz * 0.5);
      look.set(c.x + c.vx * 0.5, 0, c.z + c.vz * 0.5);
    } else {
      // Follow where the car is going, not where it's pointing: that's how you see the slide.
      const want = v > 2.5 && u > -2 ? Math.atan2(c.vz, c.vx) : c.heading;
      const d = Math.atan2(Math.sin(want - this.camYaw), Math.cos(want - this.camYaw));
      this.camYaw += d * Math.min(1, dt * (v > 2.5 ? 2.1 : 1.1));
      const x = Math.cos(this.camYaw), z = Math.sin(this.camYaw);
      pos.set(c.x - x * 11.5, 8.2 + v * 0.08, c.z - z * 11.5);
      look.set(c.x + x * 4.5, 0.4, c.z + z * 4.5);
      snap = Math.min(1, dt * 9);
    }
    this.camPos.lerp(pos, snap);
    this.camLook.lerp(look, snap);
    this.shake = Math.max(0, this.shake - dt * 2.2);
    this.camera.position.copy(this.camPos);
    if (this.shake > 0) this.camera.position.add(new THREE.Vector3((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake).multiplyScalar(0.7));
    this.camera.lookAt(this.camLook);
  }

  cut() {
    // Jump straight to the new shot instead of flying across the lot.
    const n = this.night!, v = speedOf(n.car);
    this.moveCamera(10, n, v, 0);
  }
}

