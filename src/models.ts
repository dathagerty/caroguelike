import * as THREE from 'three';

const std = (color: number, roughness = 0.6, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, ...extra });
const box = (l: number, h: number, w: number, mat: THREE.Material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(l, h, w), mat);
  m.position.set(x, y, z);
  return m;
};
const extrude = (pts: [number, number][], width: number, bevel: number, mat: THREE.Material) => {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), {
    depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, steps: 1,
  });
  g.translate(0, 0, -(width / 2 - bevel));
  return new THREE.Mesh(g, mat);
};

const BODY_PTS: [number, number][] = [
  [-1.94, 0.3], [-1.98, 0.6], [-1.9, 0.86], [-1.2, 0.9], [0.62, 0.89], [1.62, 0.74], [1.9, 0.62], [1.94, 0.3],
  [1.62, 0.22], [1.55, 0.44], [1.32, 0.56], [1.05, 0.56], [0.82, 0.44], [0.74, 0.22],
  [-1.0, 0.22], [-1.08, 0.44], [-1.3, 0.56], [-1.56, 0.56], [-1.78, 0.44], [-1.84, 0.26],
];
const CABIN_PTS: [number, number][] = [[-1.78, 0.88], [-1.38, 1.26], [-0.25, 1.3], [0.66, 0.88]];
const tire = new THREE.CylinderGeometry(0.29, 0.29, 0.19, 18).rotateX(Math.PI / 2);
const hub = new THREE.CylinderGeometry(0.17, 0.17, 0.2, 8).rotateX(Math.PI / 2);
const tireMat = std(0x121316, 0.95);
const hubMat = std(0x8b8f96, 0.45, { metalness: 0.6 });
const glass = std(0x10161f, 0.18, { metalness: 0.4 });
const snowMat = std(0xe9eff8, 0.95);

export interface CarModel {
  root: THREE.Group;
  /** Everything above the suspension, so it can pitch and roll. */
  body: THREE.Group;
  front: THREE.Group[];
  wheels: THREE.Object3D[];
  tail: THREE.MeshStandardMaterial;
  head: THREE.MeshStandardMaterial;
  glow: THREE.Mesh;
}

export function makeCar(paint: number, opts: { snowed?: boolean; hero?: boolean } = {}): CarModel {
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const paintMat = std(paint, 0.42, { metalness: 0.15 });
  body.add(extrude(BODY_PTS, 1.66, 0.07, paintMat), extrude(CABIN_PTS, 1.42, 0.06, glass));
  // Roof and pillars over the dark greenhouse
  body.add(box(1.14, 0.06, 1.3, paintMat, -0.81, 1.35));
  for (const z of [-0.7, 0.7]) body.add(box(0.09, 0.46, 0.06, paintMat, -0.62, 1.1, z));
  body.add(box(0.1, 0.16, 1.5, std(0x1b1c20, 0.8), 1.98, 0.38), box(0.1, 0.16, 1.5, std(0x1b1c20, 0.8), -2.02, 0.42));

  const head = std(0xfff3d0, 0.3, { emissive: 0xffe9b8, emissiveIntensity: opts.snowed ? 0 : 3 });
  const tail = std(0x6a1010, 0.4, { emissive: 0xff1a12, emissiveIntensity: opts.snowed ? 0 : 0.8 });
  for (const z of [-0.58, 0.58]) body.add(box(0.12, 0.13, 0.34, head, 1.9, 0.62, z), box(0.08, 0.15, 0.3, tail, -1.98, 0.72, z));

  if (opts.hero) {
    // One fender came off a different car.
    body.add(box(0.66, 0.3, 0.03, std(0x55585c, 0.8), 1.2, 0.68, 0.835));
    body.add(box(0.03, 0.12, 0.42, std(0xe8e6dc, 0.6), -2.08, 0.5, 0));
    for (const z of [-0.86, 0.86]) body.add(box(0.12, 0.12, 0.16, paintMat, 0.45, 0.95, z));
  }
  if (opts.snowed) {
    body.add(box(1.2, 0.16, 1.34, snowMat, -0.8, 1.45), box(1.0, 0.12, 1.4, snowMat, 1.15, 0.88));
    const drift = box(0.8, 0.05, 1.3, snowMat, 0.22, 1.14);
    drift.rotation.z = -0.43;
    body.add(drift);
  }

  const front: THREE.Group[] = [], wheels: THREE.Object3D[] = [];
  for (const [x, z] of [[1.18, 0.74], [1.18, -0.74], [-1.43, 0.74], [-1.43, -0.74]]) {
    const pivot = new THREE.Group(), spin = new THREE.Group();
    pivot.position.set(x, 0.29, z);
    spin.add(new THREE.Mesh(tire, tireMat), new THREE.Mesh(hub, hubMat));
    pivot.add(spin);
    root.add(pivot);
    wheels.push(spin);
    if (x > 0) front.push(pivot);
  }
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(6.4, 4.2).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: radial(), color: 0x9b3cff, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  glow.position.y = 0.06;
  glow.visible = false;
  root.add(glow);
  return { root, body, front, wheels, tail, head, glow };
}

let radialTex: THREE.Texture | null = null;
export function radial(): THREE.Texture {
  if (radialTex) return radialTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.35, 'rgba(255,255,255,.45)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return (radialTex = new THREE.CanvasTexture(c));
}

const steel = std(0xb9c0c9, 0.35, { metalness: 0.7 });
const cartWire = new THREE.LineBasicMaterial({ color: 0xc3ccd8 });

export function makeCart(): THREE.Group {
  const g = new THREE.Group();
  const basket = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.BoxGeometry(0.86, 0.42, 0.54, 3, 2, 2)), cartWire);
  basket.position.y = 0.76;
  g.add(basket, box(0.05, 0.05, 0.56, std(0xc4372c, 0.5), -0.5, 1.02), box(0.8, 0.05, 0.46, steel, 0, 0.24));
  for (const x of [-0.36, 0.36]) g.add(box(0.04, 0.4, 0.46, steel, x, 0.42));
  return g;
}

export function makeCorral(): THREE.Group {
  const g = new THREE.Group();
  for (const z of [-1, 1]) for (const y of [0.45, 1.0]) g.add(box(5.2, 0.08, 0.08, steel, 0, y, z));
  for (const x of [-2.6, 0, 2.6]) for (const z of [-1, 1]) g.add(box(0.08, 1.05, 0.08, steel, x, 0.52, z));
  g.add(box(0.06, 1.3, 0.06, steel, -2.6, 1.6, 1), box(0.05, 0.5, 0.9, std(0x2b5fae, 0.6), -2.6, 2.1, 0.6));
  for (let i = 0; i < 4; i++) { const c = makeCart(); c.position.set(-1.6 + i * 0.55, 0, -0.45); g.add(c); }
  return g;
}

export function makePlow(): { root: THREE.Group; beacon: THREE.MeshStandardMaterial } {
  const g = new THREE.Group(), y = std(0xd9a21c, 0.5), dark = std(0x1c1e22, 0.8);
  g.add(box(4.6, 0.7, 2.0, y, -0.4, 0.95), box(1.6, 0.85, 1.85, glass, 0.2, 1.7), box(1.7, 0.1, 1.95, y, 0.2, 2.17), box(2.2, 0.5, 1.9, snowMat, -1.6, 1.5));
  const blade = box(0.16, 0.95, 2.9, std(0xc8521f, 0.45, { metalness: 0.3 }), 2.75, 0.5);
  blade.rotation.z = 0.2;
  g.add(blade, box(0.9, 0.16, 0.5, dark, 2.2, 0.5));
  for (const x of [1.1, -1.8]) for (const z of [-0.95, 0.95]) { const w = new THREE.Mesh(tire, tireMat); w.scale.set(1.5, 1.5, 1.6); w.position.set(x, 0.44, z); g.add(w); }
  const beacon = std(0xffb020, 0.4, { emissive: 0xff9a10, emissiveIntensity: 3 });
  g.add(box(0.25, 0.22, 0.25, beacon, 0.2, 2.35));
  const lamp = std(0xffffff, 0.4, { emissive: 0xfff0cf, emissiveIntensity: 3 });
  for (const z of [-0.75, 0.75]) g.add(box(0.1, 0.2, 0.28, lamp, 1.92, 1.1, z));
  return { root: g, beacon };
}

export function makeGuard(): { root: THREE.Group; beacon: THREE.MeshStandardMaterial } {
  const g = new THREE.Group(), w = std(0xe7e7e2, 0.5), dark = std(0x23262c, 0.8);
  g.add(box(2.2, 0.4, 1.2, w, 0, 0.55), box(0.7, 0.35, 1.1, dark, -0.3, 0.92), box(1.7, 0.07, 1.25, w, -0.1, 1.85));
  for (const x of [-0.85, 0.65]) for (const z of [-0.55, 0.55]) g.add(box(0.05, 1.1, 0.05, dark, x, 1.3, z));
  const man = box(0.34, 0.6, 0.5, std(0x27314a, 0.8), -0.28, 1.3);
  g.add(man, box(0.24, 0.26, 0.24, std(0xc79a78, 0.8), -0.26, 1.68));
  for (const x of [0.75, -0.75]) for (const z of [-0.55, 0.55]) { const t = new THREE.Mesh(tire, tireMat); t.scale.setScalar(0.8); t.position.set(x, 0.24, z); g.add(t); }
  const beacon = std(0xffb020, 0.4, { emissive: 0xff9a10, emissiveIntensity: 3 });
  g.add(box(0.2, 0.14, 0.2, beacon, -0.1, 1.95));
  return { root: g, beacon };
}

export const LAMP_H = 9.4;
export interface PostModel { root: THREE.Group; lean: THREE.Group; bulb: THREE.MeshStandardMaterial; cone: THREE.Mesh; halo: THREE.Sprite; ring: THREE.Mesh; light: THREE.SpotLight }

export function makePost(): PostModel {
  const root = new THREE.Group(), lean = new THREE.Group();
  root.add(lean);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, 1.0, 16), std(0xe0ac1d, 0.75, { emissive: 0xe0a010, emissiveIntensity: 0.32 }));
  base.position.y = 0.5;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.38, 0.12, 16), snowMat);
  cap.position.y = 1.05;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, LAMP_H - 0.8, 8), std(0x6b707a, 0.6, { emissive: 0x3a4258, emissiveIntensity: 0.5 }));
  pole.position.y = 0.9 + (LAMP_H - 0.8) / 2;
  const bulb = std(0x3a3022, 0.4, { emissive: 0xffb45e, emissiveIntensity: 6 });
  const arm = box(2.6, 0.1, 0.12, std(0x4c5058, 0.6), 0, LAMP_H + 0.1);
  lean.add(pole, arm);
  root.add(base, cap);
  for (const x of [-1.35, 1.35]) lean.add(box(0.95, 0.16, 0.5, std(0x3b3e45, 0.6), x, LAMP_H + 0.14), box(0.8, 0.06, 0.4, bulb, x, LAMP_H + 0.04));

  const coneGeo = new THREE.CylinderGeometry(1.2, 9.5, LAMP_H, 28, 1, true);
  coneGeo.translate(0, LAMP_H / 2, 0);
  const cone = new THREE.Mesh(coneGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { k: { value: 1 } },
    vertexShader: 'varying float h; varying vec3 n; varying vec3 v; void main(){ h=position.y; n=normalize(normalMatrix*normal); vec4 p=modelViewMatrix*vec4(position,1.); v=normalize(-p.xyz); gl_Position=projectionMatrix*p; }',
    fragmentShader: `uniform float k; varying float h; varying vec3 n; varying vec3 v; void main(){ float f=pow(clamp(h/${LAMP_H.toFixed(1)},0.,1.),1.7); float e=pow(abs(dot(n,v)),1.6); gl_FragColor=vec4(vec3(1.,.62,.28)*f*e*.2*k,1.); }`,
  }));
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: radial(), color: 0xffa04a, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.scale.setScalar(5);
  halo.position.y = LAMP_H;
  lean.add(cone, halo);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.5, 1.66, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xff5a2a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  ring.position.y = 0.07;
  root.add(ring);

  const light = new THREE.SpotLight(0xffa85a, 420, 30, 1.12, 0.9, 1.7);
  light.position.set(0, LAMP_H, 0);
  light.target.position.set(0, 0, 0);
  root.add(light, light.target);
  return { root, lean, bulb, cone, halo, ring, light };
}

/** The store: long, low, still lit, closed since ten. */
export function makeStore(name: string, width: number): THREE.Group {
  const g = new THREE.Group();
  const W = 2048, H = 256, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d')!;
  x.fillStyle = '#2b2320'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#3a2f2a';
  for (let j = 0; j < H; j += 16) for (let i = (j / 16) % 2 ? -16 : 0; i < W; i += 32) x.fillRect(i + 1, j + 1, 30, 14);
  const grad = x.createLinearGradient(0, 96, 0, H);
  grad.addColorStop(0, '#dff3e4'); grad.addColorStop(1, '#7fa394');
  for (let i = 0; i < 9; i++) {
    const px = 420 + i * 136;
    if (i === 4) continue;
    x.fillStyle = '#15191a'; x.fillRect(px - 5, 101, 126, 130);
    x.fillStyle = grad; x.fillRect(px, 106, 116, 120);
    x.fillStyle = 'rgba(20,50,40,.5)';
    for (let k = 0; k < 3; k++) x.fillRect(px + 6, 146 + k * 28, 104, 9);
    x.fillStyle = ['#e5e058', '#f4f1e6', '#e0633f'][i % 3]; x.fillRect(px + 18, 112, 34, 24); x.fillRect(px + 64, 112, 34, 24);
  }
  x.fillStyle = '#eef8f0'; x.fillRect(420 + 4 * 136 - 4, 92, 124, 164);
  x.fillStyle = '#1d2422'; x.fillRect(420 + 4 * 136 + 56, 92, 5, 164);
  const facade = new THREE.CanvasTexture(c);
  facade.colorSpace = THREE.SRGBColorSpace;
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(width, 7), std(0xffffff, 0.9, { map: facade, emissiveMap: facade, emissive: 0xffffff, emissiveIntensity: 0.75 }));
  wall.position.y = 3.5;
  const roof = box(width, 0.5, 26, snowMat, 0, 7.1, -13);
  g.add(wall, roof, box(width, 7, 25.5, std(0x231d1b, 0.9), 0, 3.4, -13), box(26, 0.35, 3.4, std(0x7d2a22, 0.7), 0, 4.4, 1.6), box(26, 0.12, 3.4, snowMat, 0, 4.62, 1.6));

  const s = document.createElement('canvas');
  s.width = 1024; s.height = 192;
  const t = s.getContext('2d')!;
  t.textAlign = 'center'; t.textBaseline = 'middle';
  t.font = '800 150px "Barlow Condensed", Impact, sans-serif';
  t.shadowColor = '#ff3b2a'; t.shadowBlur = 26; t.fillStyle = '#ff5a43';
  t.fillText(name.toUpperCase(), 512, 100);
  t.shadowBlur = 0; t.fillStyle = '#ffd2c4';
  t.fillText(name.toUpperCase(), 512, 100);
  const sign = new THREE.CanvasTexture(s);
  sign.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.Mesh(new THREE.PlaneGeometry(24, 4.5), new THREE.MeshBasicMaterial({ map: sign, transparent: true, toneMapped: false }));
  board.position.set(0, 8.9, 0.3);
  g.add(board, box(25, 0.2, 0.2, std(0x222222), 0, 7.4, 0.1));
  return g;
}

export const snowMaterial = snowMat;
