import type { Mood } from './parents';

/** The kitchen, drawn flat: one warm lamp, one cold window. */
export function kitchenSvg(clock: string): string {
  const flakes = Array.from({ length: 26 }, (_, i) => `<circle cx="${(i * 47) % 190 + 505}" cy="${(i * 83) % 150 + 62}" r="${1.4 + (i % 3) * 0.7}"/>`).join('');
  const tiles = Array.from({ length: 61 }, (_, i) => `<path d="M${i * 60 - 1200} 330V430"/>`).join('');
  return `<svg viewBox="0 100 1200 435" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <defs>
    <radialGradient id="kl" gradientUnits="userSpaceOnUse" cx="600" cy="74" r="820"><stop offset="0" stop-color="#ffd98a" stop-opacity=".75"/><stop offset=".55" stop-color="#e79a43" stop-opacity=".22"/><stop offset="1" stop-color="#2a1412" stop-opacity=".62"/></radialGradient>
    <linearGradient id="kw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#131b38"/><stop offset="1" stop-color="#3a4c7c"/></linearGradient>
  </defs>
  <rect x="-1500" y="-1500" width="4200" height="2120" fill="#c98a4a"/>
  <rect x="-1500" y="330" width="4200" height="100" fill="#e6c48c"/><g stroke="#c79a5c" stroke-width="3">${tiles}<path d="M-1500 380H2700M-1500 331H2700"/></g>
  <rect x="-1500" y="430" width="4200" height="190" fill="#8c4f2d"/>
  <g fill="#7a4024"><rect x="0" y="0" width="330" height="168"/><rect x="870" y="0" width="330" height="168"/></g>
  <g fill="#96552f"><rect x="16" y="14" width="142" height="138"/><rect x="172" y="14" width="142" height="138"/><rect x="886" y="14" width="142" height="138"/><rect x="1042" y="14" width="142" height="138"/></g>
  <g fill="#e6c48c"><circle cx="146" cy="134" r="6"/><circle cx="184" cy="134" r="6"/><circle cx="1016" cy="134" r="6"/><circle cx="1054" cy="134" r="6"/></g>
  <rect x="488" y="44" width="224" height="190" fill="#f2dfb6"/><rect x="502" y="58" width="196" height="162" fill="url(#kw)"/><g fill="#dfe8ff">${flakes}</g><path d="M600 58V220M502 139H698" stroke="#f2dfb6" stroke-width="8"/>
  <rect x="930" y="250" width="200" height="190" fill="#efe9db"/><rect x="930" y="250" width="200" height="44" fill="#d8cfba"/><rect x="980" y="258" width="100" height="28" fill="#101512"/>
  <text x="1030" y="279" text-anchor="middle" font-family="DSEG7, monospace" font-size="18" fill="#63f29a">${clock}</text>
  <rect x="950" y="312" width="160" height="96" fill="#3a3330"/><path d="M955 304H1105" stroke="#9a9184" stroke-width="6"/>
  <rect x="60" y="200" width="150" height="240" fill="#efe9db"/><path d="M60 280H210" stroke="#cfc5ae" stroke-width="5"/><rect x="190" y="225" width="7" height="40" fill="#a79c86"/><rect x="190" y="296" width="7" height="60" fill="#a79c86"/><rect x="84" y="300" width="46" height="56" fill="#fff" transform="rotate(-5 107 328)"/><path d="M92 312h28M92 324h22M92 336h26" stroke="#b9572f" stroke-width="3" transform="rotate(-5 107 328)"/>

  <g id="mom" transform="translate(395 208)">
    <path d="M-118 330C-122 214-86 172 0 168C86 172 122 214 118 330Z" fill="#3f7f86"/><path d="M0 168C46 172 74 184 92 206L96 330H20Z" fill="#336a72"/>
    <path d="M-38 172L0 250L38 172Z" fill="#f4e6da"/><path d="M-46 170L-4 262L-22 330H-52ZM46 170L4 262L22 330H52Z" fill="#5d9ba1"/>
    <rect x="-20" y="128" width="40" height="52" rx="14" fill="#d79a78"/>
    <path d="M-76 60C-84-24-34-54 4-54C56-54 86-14 76 66C74 96 60 108 54 96L-54 96C-62 108-74 92-76 60Z" fill="#6b3524"/><circle cx="4" cy="-58" r="30" fill="#5b2a1c"/>
    <path d="M-56 38C-56-10-30-28 0-28C30-28 56-10 56 38C56 104 28 142 0 142C-28 142-56 104-56 38Z" fill="#edb592"/><path d="M12-27C38-22 56-6 56 38C56 104 28 142 0 142C30 112 40 40 12-27Z" fill="#dc9d7a"/>
    <path d="M-58 24C-46-22 20-30 50-8C30-44-50-46-62 6Z" fill="#6b3524"/>
    <g fill="#fff"><ellipse cx="-24" cy="48" rx="13" ry="9"/><ellipse cx="24" cy="48" rx="13" ry="9"/></g><g class="eyes" fill="#2c1a14"><circle cx="-22" cy="49" r="5.5"/><circle cx="26" cy="49" r="5.5"/></g>
    <g fill="none" stroke="#8a2f3c" stroke-width="4"><rect x="-43" y="33" width="38" height="30" rx="12"/><rect x="5" y="33" width="38" height="30" rx="12"/><path d="M-5 45H5"/></g>
    <path class="browL" stroke="#4b2115" stroke-width="7" stroke-linecap="round"/><path class="browR" stroke="#4b2115" stroke-width="7" stroke-linecap="round"/>
    <path d="M0 56L-7 80H5" fill="none" stroke="#b9785a" stroke-width="4" stroke-linecap="round"/><path class="mouth" fill="#7c2a2a" stroke="#9a3f3c" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>
  </g>

  <g id="dad" transform="translate(805 190)">
    <path d="M-150 350C-152 226-104 180 0 176C104 180 152 226 150 350Z" fill="#a83a2c"/>
    <g stroke="#6d1f1c" stroke-width="12" opacity=".65"><path d="M-112 206V350M112 206V350M-150 276H-44M150 276H44"/></g><g stroke="#e6b65a" stroke-width="4" opacity=".7"><path d="M-92 198V350M92 198V350M-150 300H-44M150 300H44"/></g>
    <path d="M-52 178L-40 350H40L52 178C30 200-30 200-52 178Z" fill="#efeade"/><path d="M-30 182C-24 214 24 214 30 182Z" fill="#dba07c"/>
    <rect x="-30" y="126" width="60" height="66" rx="18" fill="#cf9270"/>
    <path d="M-68 34C-68-22-38-48 0-48C38-48 68-22 68 34C68 110 36 146 0 146C-36 146-68 110-68 34Z" fill="#e3a884"/><path d="M14-47C46-42 68-18 68 34C68 110 36 146 0 146C40 116 50 36 14-47Z" fill="#cf906d"/>
    <ellipse cx="-70" cy="46" rx="11" ry="18" fill="#d99c78"/><ellipse cx="70" cy="46" rx="11" ry="18" fill="#c78865"/>
    <path d="M-70 40C-82-6-66-30-56-34C-60-12-58 12-60 40ZM70 40C82-6 66-30 56-34C60-12 58 12 60 40Z" fill="#54473d"/><path d="M-14-46C-6-60 0-52 2-46M4-46C12-60 18-50 20-44" stroke="#54473d" stroke-width="4" fill="none" stroke-linecap="round"/>
    <g fill="#fff"><ellipse cx="-27" cy="42" rx="14" ry="9"/><ellipse cx="27" cy="42" rx="14" ry="9"/></g><g class="eyes" fill="#251a16"><circle cx="-29" cy="43" r="6"/><circle cx="25" cy="43" r="6"/></g>
    <path class="browL" stroke="#3f342d" stroke-width="11" stroke-linecap="round"/><path class="browR" stroke="#3f342d" stroke-width="11" stroke-linecap="round"/>
    <path d="M-2 48L-13 78C-6 88 8 88 12 78" fill="none" stroke="#a96c4e" stroke-width="5" stroke-linecap="round"/>
    <path class="mouth" fill="#5c1f1f" stroke="#7f3a34" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/><path d="M-42 104C-34 84-12 82 0 90C12 82 34 84 42 104C28 98 12 100 0 100C-12 100-28 98-42 104Z" fill="#4a3d34"/>
  </g>
  <path d="M600-1500V20" stroke="#2a1a14" stroke-width="5"/><path d="M540 44C546 14 654 14 660 44Z" fill="#b5402c"/><ellipse cx="600" cy="45" rx="42" ry="7" fill="#fff0bd"/>
  <rect x="-1500" y="-1500" width="4200" height="2120" fill="url(#kl)"/>
  <path d="M-1500 520H2700V620H-1500Z" fill="#5f2f1c"/><path d="M-1500 512H2700V530H-1500Z" fill="#a8613a"/>
  <g transform="translate(600 498)"><path d="M-34-22H26V14C26 24-34 24-34 14Z" fill="#f1ead8"/><path d="M26-12C46-14 46 10 26 8" fill="none" stroke="#f1ead8" stroke-width="7"/><path d="M-20-34C-26-46-12-50-18-62M4-34C-2-46 12-50 6-62" stroke="#fff" stroke-width="4" fill="none" opacity=".5"/></g>
  </svg>`;
}

/** Frame both parents whatever shape the box is: phones get height, desktops get width. */
export function frameKitchen(scene: HTMLElement) {
  const w = scene.clientWidth, h = scene.clientHeight;
  if (!w || !h) return;
  const k = Math.min(h / 425, w / 660), vw = w / k, vh = h / k;
  scene.querySelector('svg')!.setAttribute('viewBox', `${600 - vw / 2} ${538 - vh} ${vw} ${vh}`);
}

export function setFaces(root: ParentNode, m: Mood, talking: 'mom' | 'dad' | null, open: boolean) {
  const face = (id: string, x: number, y: number, tense: number, sad: boolean, mouthY: number, w: number) => {
    const g = root.querySelector('#' + id);
    if (!g) return;
    const t = tense / 100;
    // Dad's brows drop in the middle; Mom's lift in the middle.
    const inner = y + (sad ? -t * 13 : t * 13), outer = y + (sad ? t * 5 : -t * 5);
    g.querySelector('.browL')!.setAttribute('d', `M${-x - 14} ${outer}L${-x + 14} ${inner}`);
    g.querySelector('.browR')!.setAttribute('d', `M${x + 14} ${outer}L${x - 14} ${inner}`);
    const curve = 7 - t * 17, isOpen = talking === id && open;
    g.querySelector('.mouth')!.setAttribute('d', isOpen ? `M${-w * 0.7} ${mouthY}Q0 ${mouthY - 5} ${w * 0.7} ${mouthY}Q0 ${mouthY + 22} ${-w * 0.7} ${mouthY}Z` : `M${-w} ${mouthY}Q0 ${mouthY + curve} ${w} ${mouthY}Q0 ${mouthY + curve} ${-w} ${mouthY}Z`);
    g.classList.toggle('quiet', !!talking && talking !== id);
  };
  face('mom', 24, 22, m.mom, true, 104, 18);
  face('dad', 28, 17, m.dad, false, 112, 20);
}
