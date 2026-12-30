import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import '@fontsource/b612-mono/400.css';
import '@fontsource/b612-mono/700.css';
import './style.css';
import { Sound } from './audio';
import { HOURS, SENTENCES, hourLabel, itemById, type ItemId, type SentenceId } from './content';
import { Input } from './input';
import { frameKitchen, kitchenSvg, setFaces } from './kitchen-art';
import { ANSWER_SECONDS, Kitchen, evidence, factsFrom, type Exchange } from './parents';
import { speedOf } from './physics';
import { View } from './render';
import { Night } from './sim';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const num = (n: number) => Math.round(n).toLocaleString('en-US');
const plural = (n: number, w: string) => `${num(n)} ${w}${n === 1 ? '' : 's'}`;

// ---- what survives between nights ----
interface Save { best: number; totaled: number; dawns: number; sentence: SentenceId }
const KEY = 'caroguelike.v1';
const save: Save = { best: 0, totaled: 0, dawns: 0, sentence: 'none' };
try {
  const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Save>;
  for (const k of ['best', 'totaled', 'dawns'] as const) if (Number.isFinite(raw[k])) save[k] = raw[k]!;
  if (raw.sentence && raw.sentence in SENTENCES) save.sentence = raw.sentence;
} catch { /* first night, or storage is blocked */ }
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* fine */ } };

// ---- plumbing ----
const params = new URLSearchParams(location.search);
const screen = $('screen'), hud = $('hud'), pads = $('pads'), toasts = $('toasts');
const sound = new Sound(), input = new Input(pads);
const touch = matchMedia('(hover: none) and (pointer: coarse)').matches;
document.body.classList.toggle('touch', touch);

type State = 'title' | 'drive' | 'pause' | 'shop' | 'wreck' | 'kitchen' | 'end';
let state: State = 'title';
let night: Night;
let view: View;
let keyHandler: ((code: string) => void) | null = null;
let shownAt = 0;
let wreckClock = 0;

/** Replace the overlay. Everything here is our own copy, never outside input. */
function show(html: string, onKey: ((code: string) => void) | null = null) {
  screen.innerHTML = html;
  screen.scrollTop = 0;
  keyHandler = onKey;
  shownAt = performance.now();
  input.driving = html === '';
}
const click = (id: string, f: () => void) => $(id)?.addEventListener('click', f);

input.onKey = (code) => {
  if (code === 'KeyM') { sound.setMuted(!sound.muted); toast(sound.muted ? 'Sound off' : 'Sound on'); return; }
  if (state === 'drive') {
    if (code === 'Escape' || code === 'KeyP') pause();
    else if (code === 'KeyE') night.callIt();
    else if (code === 'KeyC') view.chaseOverhead = !view.chaseOverhead;
    else if (code === 'Space') sound.ratchet();
    return;
  }
  // Ignore keys still being mashed from the last screen.
  if (performance.now() - shownAt > 450) keyHandler?.(code);
};

function toast(text: string, cls = '', sub = '', secs = 1.6) {
  const d = document.createElement('div');
  d.className = cls;
  d.style.setProperty('--t', secs + 's');
  d.textContent = text;
  if (sub) { const s = document.createElement('small'); s.textContent = sub; d.append(s); }
  toasts.append(d);
  while (toasts.childElementCount > 3) toasts.firstElementChild!.remove();
  setTimeout(() => d.remove(), secs * 1000);
}

// ---- title ----
function title() {
  state = 'title';
  newNight();
  hud.hidden = pads.hidden = true;
  view.mode = 'title';
  view.cut();
  const rule = SENTENCES[save.sentence];
  const rec = [
    save.totaled ? `${plural(save.totaled, 'Civic')} totaled.` : '',
    save.best ? `Best night ${num(save.best)}.` : '',
    save.dawns ? `Made it to dawn ${save.dawns === 1 ? 'once' : save.dawns + ' times'}.` : '',
    rule.name ? `<b>${rule.name}.</b> ${rule.rule}` : '',
  ].filter(Boolean).join(' ');
  show(`<section class="title"><h1>Caroguelike</h1>
    <p>It’s midnight and the ${night.store} lot is empty. You have an old front-wheel-drive Civic and a handbrake. Slide close to the light posts. Hit one and you’ll have to explain it to your parents.</p>
    <div class="go"><button class="big" id="go">Take the ${night.paint.name} Civic out</button></div>
    ${rec ? `<p class="rec">${rec}</p>` : ''}
    ${touch ? '' : '<div class="keys"><span><kbd>W A S D</kbd> or arrows drive</span><span><kbd>Space</kbd> handbrake</span><span><kbd>C</kbd> camera</span><span><kbd>M</kbd> sound</span><span><kbd>Esc</kbd> pause</span></div>'}
  </section>`, (c) => { if (c === 'Enter' || c === 'Space') go(); });
  const go = () => { sound.start(); startHour(); };
  click('go', go);
}

function newNight() {
  const seed = Number(params.get('seed'));
  night = new Night(params.has('seed') && Number.isFinite(seed) ? seed : Math.floor(Math.random() * 1e9), save.sentence);
  view.setNight(night);
}

// ---- driving ----
function startHour() {
  state = 'drive';
  show('');
  toasts.innerHTML = '';
  hud.hidden = false;
  pads.hidden = !touch;
  input.clear();
  view.mode = 'chase';
  if (night.hour > 0) view.cut();
  $('conds').innerHTML = night.conditions.map((c) => `<li>${c.name}</li>`).join('');
  $('stuff').innerHTML = night.items.map((i) => `<li>${itemById(i).name}</li>`).join('');
  $('need').textContent = `of ${num(night.quota)} to stay out`;
  $('frost').style.opacity = night.has('frost') ? (night.items.includes('scraper') ? '0.35' : '1') : '0';
  if (night.hour === 0) {
    toast('Get some speed. Steer. Pull the handbrake.', '', 'Then let go, get on the gas, and it pulls itself straight.', 5);
  } else {
    const c = night.conditions.at(-1)!;
    toast(`${hourLabel(night.hour)}. ${c.name}.`, 'lamp', c.note, 3.6);
  }
}

function pause() {
  if (state !== 'drive') return;
  state = 'pause';
  sound.drive(0, 0, 0, 0, false);
  const resume = () => { state = 'drive'; show(''); input.clear(); };
  show(`<section class="card"><h2>Engine’s running</h2><p>${night.clock} AM. ${num(night.hourScore)} of ${num(night.quota)} this hour.</p>
    <div class="go"><button class="big" id="res">Back to it</button><button class="quietbtn" id="mute">${sound.muted ? 'Turn sound on' : 'Turn sound off'}</button><button class="quietbtn" id="quit">Give up and go home</button></div></section>`,
  (c) => { if (c === 'Escape' || c === 'KeyP' || c === 'Enter') resume(); });
  click('res', resume);
  click('mute', () => { sound.setMuted(!sound.muted); $('mute').textContent = sound.muted ? 'Turn sound on' : 'Turn sound off'; });
  click('quit', title);
}
click('pausebtn', pause);
click('callit', () => night.callIt());
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

function handleEvents() {
  for (const e of night.events) {
    if (e.type === 'bank') { toast(`+${num(e.points)}`, 'good'); sound.bank(e.mult); }
    else if (e.type === 'lost') { toast(e.why, 'bad', `Lost ${num(e.points)}`); sound.lost(); }
    else if (e.type === 'trick') { toast(e.name, 'lamp', e.name === 'Maypole' ? 'All the way around a light post' : ''); sound.trick(); }
    else if (e.type === 'thud') { if (e.kind === 'cart') sound.cart(); else sound.thud(e.speed); view.bump(e.speed * 0.06); }
    else if (e.type === 'tap') { toast('Tink.', 'lamp', 'That didn’t count. Back away slowly.', 2.4); sound.tap(); }
    else if (e.type === 'quota') { toast('That’s enough to stay out', 'good', night.hour < HOURS - 1 ? 'Go 50% over and you find two things instead of one.' : 'Now just don’t hit anything.', 2.8); sound.quota(); }
    else if (e.type === 'busted') toast('Security wrote down your plate', 'bad', '8 seconds gone', 2.4);
    else if (e.type === 'crash') wreck(e.speed, e.post);
  }
  night.events = [];
}

let lastBeep = 0;
function drawHud() {
  const n = night, left = Math.max(0, Math.ceil(n.timeLeft));
  $('clock').textContent = n.clock;
  const l = $('left');
  l.textContent = `${left}s`;
  l.classList.toggle('low', left <= 10);
  if (left <= 5 && left > 0 && left !== lastBeep) sound.beep();
  lastBeep = left;
  $('score').textContent = num(n.hourScore);
  $('bar').style.width = Math.min(100, (n.hourScore / n.quota) * 100) + '%';
  $('bar').parentElement!.parentElement!.classList.toggle('met', n.madeQuota);
  $('callit').hidden = !n.madeQuota;
  $('mph').textContent = String(Math.round(speedOf(n.car) * 2.237));
  $('park').classList.toggle('on', n.car.rearLocked > 0.3);
  const c = $('chain'), on = n.chain * n.mult > 8;
  c.classList.toggle('on', on);
  if (on) {
    $('cpts').textContent = num(n.chain);
    $('cmult').textContent = `×${n.mult.toFixed(1)}`;
    const hot = n.sliding && n.postBonus > 1.35;
    c.classList.toggle('hot', hot);
    $('cnear').textContent = hot ? `Light post ×${n.postBonus.toFixed(1)}` : '';
  }
}

// ---- between hours ----
function shop() {
  state = 'shop';
  hud.hidden = pads.hidden = true;
  const st = night.stats, picks = night.picks, offer = night.offer(3);
  let left = picks;
  const nextCond = night.conditionOrder[night.hour];
  const choose = (i: number) => {
    const b = screen.querySelectorAll<HTMLButtonElement>('.tag')[i];
    if (!b || b.disabled || left <= 0) return;
    night.take(offer[i].id);
    b.disabled = true; b.classList.add('got');
    sound.trick();
    if (--left <= 0) { left = -1; setTimeout(next, 420); }
    else $('pickline').textContent = 'One more.';
  };
  const next = () => { if (state !== 'shop') return; night.beginHour(night.hour + 1); view.setHour(); startHour(); };
  show(`<section class="shop">
    <div class="receipt"><h2>${night.store}</h2><p>${hourLabel(night.hour)}. Thank you for sliding.</p>
      <dl><dt>This hour</dt><dd>${num(night.hourScore)}</dd><dt>Needed</dt><dd>${num(night.quota)}</dd></dl>
      <dl class="opt"><dt>Best chain</dt><dd>${num(st.bestChain)}</dd><dt>Donuts</dt><dd>${st.donuts}</dd><dt>Maypoles</dt><dd>${st.maypoles}</dd><dt>Dents</dt><dd>${st.dents}</dd><dt>Closest post</dt><dd>${Number.isFinite(st.closest) ? Math.round(st.closest * 39.4) + ' in' : 'n/a'}</dd></dl>
      <dl class="tot"><dt>Tonight</dt><dd>${num(night.total)}</dd></dl></div>
    <div class="shelf"><h2 id="pickline">${picks > 1 ? 'You find some stuff. Take two.' : 'You find some stuff. Take one.'}</h2>
      <p>Next, ${hourLabel(night.hour + 1)}: <b>${nextCond.name}.</b> ${nextCond.note}</p>
      <div class="tags">${offer.map((i, k) => `<button class="tag"><strong>${i.name}</strong><span>${i.effect}</span>${i.kitchen ? `<em>${i.kitchen}</em>` : ''}<kbd>${k + 1}</kbd></button>`).join('')}</div>
      <button class="quietbtn" id="skip">Leave it all here</button></div>
  </section>`, (c) => { const k = /^(?:Digit|Numpad)([1-3])$/.exec(c); if (k) choose(+k[1] - 1); });
  screen.querySelectorAll('.tag').forEach((b, i) => b.addEventListener('click', () => choose(i)));
  click('skip', () => { left = -1; next(); });
}

const record = () => { const isBest = night.total > save.best; if (isBest) save.best = night.total; return isBest; };
const tally = (best: boolean) => `<dl><div><dt>Tonight</dt><dd>${num(night.total)}${best ? ', a new best' : ''}</dd></div><div><dt>Best chain</dt><dd>${num(night.stats.bestChain)}</dd></div><div><dt>Donuts</dt><dd>${night.stats.donuts}</dd></div><div><dt>Slid</dt><dd>${num(night.stats.slideMeters * 3.281)} ft</dd></div></dl>`;

function finish(heading: string, paras: string[], button: string) {
  state = 'end';
  hud.hidden = pads.hidden = true;
  const best = record();
  persist();
  view.mode = 'title';
  show(`<section class="card"><h2>${heading}</h2>${paras.map((p) => `<p>${p}</p>`).join('')}${tally(best)}<div class="go"><button class="big" id="again">${button}</button></div></section>`,
    (c) => { if (c === 'Enter') title(); });
  click('again', title);
}
const cold = () => finish('You got cold and went home', [`${num(night.hourScore)} of ${num(night.quota)} this hour. Nobody hit anything. Nobody saw anything.`, 'Your parents never find out, because there’s nothing to find out.'], 'Go back out');
function dawn() {
  save.dawns++;
  save.sentence = 'none';
  finish('6:00 AM', ['You coast into the driveway with the lights off. Dad is already up. He looks at the tires, then at you.', '“Good snow?”', 'There’s coffee.'], 'Wait for the next storm');
}

// ---- the end of the car ----
function wreck(speed: number, post: Night['posts'][number]) {
  state = 'wreck';
  wreckClock = 0;
  hud.hidden = pads.hidden = true;
  toasts.innerHTML = '';
  sound.drive(0, 0, 0, 0, false);
  sound.crash();
  view.onCrash(post);
  input.driving = false;
  void speed;
}
function phone() {
  state = 'kitchen';
  sound.hornOff();
  sound.ring();
  const kitchen = new Kitchen(factsFrom(night, save.totaled));
  save.totaled++;
  record();
  persist();
  const go = () => talk(kitchen);
  show(`<section class="phone"><b>${save.totaled % 2 ? 'Mom' : 'Dad'}</b><p>${night.clock} AM. Three missed calls.</p><button class="big" id="pick">Pick up</button></section>`, (c) => { if (c === 'Enter') go(); });
  click('pick', go);
}

// ---- the kitchen ----
function talk(k: Kitchen) {
  let order: number[] = [], waiting = false, clock = 0, timer = 0, mouth = 0, token = 0;
  show(`<section class="kitchen"><div class="scene">${kitchenSvg(night.clock)}<div class="table"><h3>On the kitchen table</h3><ul>${evidence(k.f).map((e) => `<li>${e}</li>`).join('')}</ul></div></div>
    <div class="talk"><p class="say" id="say" aria-live="polite"></p><div class="answers" id="answers"></div><div class="fuse"><i id="fuse"></i></div>
    <div class="moods"><div class="dad">Dad’s temper<i><u id="mdad"></u></i></div><div class="mom">Mom’s worry<i><u id="mmom"></u></i></div><div class="trust">What they believe<i><u id="mtrust"></u></i></div></div></div></section>`,
  (c) => { const m = /^(?:Digit|Numpad)([1-4])$/.exec(c); if (m) pick(+m[1] - 1); });

  const scene = screen.querySelector<HTMLElement>('.scene')!;
  new ResizeObserver(() => frameKitchen(scene)).observe(scene);
  frameKitchen(scene);

  const moods = () => { for (const m of ['dad', 'mom', 'trust'] as const) $('m' + m).style.width = k.mood[m] + '%'; };
  const speak = (who: 'mom' | 'dad', text: string, caught: boolean, done: () => void) => {
    const my = ++token, el = $('say'), name = document.createElement('b'), span = document.createElement('span');
    name.textContent = who === 'mom' ? 'Mom' : 'Dad';
    el.className = 'say' + (caught ? ' caught' : '');
    el.replaceChildren(name, span);
    let i = 0;
    const step = () => {
      if (my !== token || state !== 'kitchen') return;
      i = Math.min(text.length, i + 2);
      span.textContent = text.slice(0, i);
      if (i % 4 === 0) sound.talk(who);
      setFaces(screen, k.mood, who, (mouth++ >> 1) % 2 === 0);
      if (i < text.length) setTimeout(step, 34);
      else { setFaces(screen, k.mood, who, false); done(); }
    };
    step();
  };
  const ask = () => {
    const q = k.current;
    if (!q) return verdict(k);
    $('answers').innerHTML = '';
    $('fuse').style.width = '100%';
    speak(q.who, q.text, false, () => {
      // The honest answer isn't always the first button.
      order = q.answers.map((_, i) => i);
      for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      $('answers').innerHTML = order.map((a, i) => `<button><kbd>${i + 1}</kbd><span>${q.answers[a].text}</span></button>`).join('');
      $('answers').querySelectorAll('button').forEach((b, i) => b.addEventListener('click', () => pick(i)));
      waiting = true;
      clock = performance.now();
      cancelAnimationFrame(timer);
      timer = requestAnimationFrame(burn);
    });
  };
  const burn = () => {
    if (!waiting || state !== 'kitchen') return;
    const left = 1 - (performance.now() - clock) / 1000 / ANSWER_SECONDS;
    $('fuse').style.width = Math.max(0, left * 100) + '%';
    if (left <= 0) { waiting = false; react(k.silence()); } else timer = requestAnimationFrame(burn);
  };
  const pick = (i: number) => {
    if (!waiting || order[i] === undefined) return;
    waiting = false;
    react(k.answer(order[i]), i);
  };
  const react = (e: Exchange, chosen = -1) => {
    $('answers').querySelectorAll('button').forEach((b, i) => { b.disabled = true; b.style.opacity = i === chosen ? '1' : '.3'; });
    if (e.caught) sound.lost();
    moods();
    speak(e.by, e.reply, e.caught, () => setTimeout(() => { if (state === 'kitchen') ask(); }, 1150 + e.reply.length * 16));
  };
  moods();
  setFaces(screen, k.mood, null, false);
  ask();
}

function verdict(k: Kitchen) {
  const v = k.verdict(), s = SENTENCES[v.sentence];
  state = 'end';
  save.sentence = v.sentence;
  persist();
  const caught = k.caught ? `Caught in ${plural(k.caught, 'lie')}.` : k.lies ? `Told ${plural(k.lies, 'lie')}. Got away with ${k.lies === 1 ? 'it' : 'all of them'}.` : 'Told the truth, more or less.';
  view.mode = 'crash';
  show(`<section class="card"><h2>${v.title}</h2>${v.lines.map((l) => `<p>${l}</p>`).join('')}<p>${caught}</p><p><b>Next night:</b> ${s.rule}</p>${tally(night.total >= save.best && night.total > 0)}
    <div class="go"><button class="big" id="again">Find another Civic</button></div></section>`, (c) => { if (c === 'Enter') title(); });
  click('again', title);
}

// ---- loop ----
let last = performance.now();
function frame(now: number) {
  requestAnimationFrame(frame);
  const real = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  if (state === 'drive') {
    const i = input.read();
    night.update(real, i);
    const c = night.car;
    view.setBrakeLights(i.brake > 0);
    sound.drive(speedOf(c), i.throttle, c.frontSpin, night.sliding ? 0.35 + speedOf(c) * 0.06 : c.rearLocked * Math.min(1, speedOf(c) / 8), true);
    handleEvents();
    if (state === 'drive') {
      drawHud();
      if (night.phase === 'hourover') { sound.drive(0, 0, 0, 0, false); shop(); }
      else if (night.phase === 'cold') { sound.drive(0, 0, 0, 0, false); cold(); }
      else if (night.phase === 'dawn') { sound.drive(0, 0, 0, 0, false); dawn(); }
    }
  }
  if (state === 'wreck') {
    wreckClock += real;
    if (wreckClock > 3.6) phone();
  }
  if (state === 'pause' || state === 'shop' || state === 'kitchen') return;
  // A beat of slow motion on impact.
  const dt = state === 'wreck' && !view.calm && wreckClock < 0.9 ? real * 0.3 : real;
  view.frame(dt, state === 'drive');
}

try {
  view = new View($<HTMLCanvasElement>('gl'));
  void document.fonts.load('800 100px "Barlow Condensed"').catch(() => {}).then(() => { title(); requestAnimationFrame(frame); });
} catch (err) {
  console.error(err);
  screen.innerHTML = '<section class="card"><h2>No headlights</h2><p>This game needs WebGL, and this browser won’t start it. Try turning on hardware acceleration, or open it in another browser.</p></section>';
}

if (params.has('debug')) Object.assign(window, { game: { get night() { return night; }, get state() { return state; }, get view() { return view; }, take: (i: ItemId) => night.take(i) } });
