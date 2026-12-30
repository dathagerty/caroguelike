/**
 * The kitchen. Pure logic: takes facts about the night, asks questions about
 * them, and remembers what you said. A lie works until it contradicts either
 * the evidence on the table or something you already told them.
 */
import type { ConditionId, ItemId, SentenceId } from './content';
import type { Night } from './sim';

export interface Facts {
  store: string;
  clock: string;
  mph: number;
  dents: number;
  donuts: number;
  carts: number;
  score: number;
  hour: number;
  busted: boolean;
  items: ItemId[];
  conditions: ConditionId[];
  priors: number;
}

export function factsFrom(n: Night, priors: number): Facts {
  return {
    store: n.store, clock: n.clock, mph: Math.max(3, Math.round(n.stats.crashSpeed * 2.237)),
    dents: n.stats.dents, donuts: n.stats.donuts + n.stats.maypoles, carts: n.stats.cartsHit,
    score: n.total, hour: n.hour, busted: n.stats.busted > 0,
    items: [...n.items], conditions: n.conditions.map((c) => c.id), priors,
  };
}

export type Who = 'mom' | 'dad';
export type Kind = 'truth' | 'lie' | 'dodge';
export interface Mood { dad: number; mom: number; trust: number }

interface Answer {
  text: string;
  kind: Kind;
  /** Change to [dad's temper, mom's worry, trust] if it lands. */
  d: [number, number, number];
  reply: string;
  replyBy?: Who;
  /** Remember this for later questions. */
  claim?: string;
  /** Why they don't believe it, or null if it holds. */
  busted?: string | null | false;
}
export interface Question { id: string; who: Who; text: string; answers: Answer[] }
export interface Exchange { reply: string; by: Who; caught: boolean; kind: Kind | 'silence' }

export const ANSWER_SECONDS = 16;
const s = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** What's lying on the kitchen table: everything they already know. */
export function evidence(f: Facts): string[] {
  const has = (i: ItemId) => f.items.includes(i);
  const out = [`It’s ${f.clock} in the morning`, 'A light post, in the hood'];
  if (f.donuts > 0) out.push('Circles in the snow, visible from the road');
  if (f.dents > 0) out.push(`${s(f.dents, 'other dent')}`);
  if (f.carts > 2) out.push('A shopping cart wheel in the grille');
  if (has('trays')) out.push('Two cafeteria trays');
  if (has('snowtires')) out.push('Dad’s snow tires');
  if (has('tyler')) out.push('Tyler’s mother, on hold');
  if (has('underglow')) out.push('A purple glow in the driveway');
  if (has('dryerhose')) out.push('The dryer hose');
  if (has('seats')) out.push('A back seat, in the garage');
  if (has('receipt')) out.push('A receipt for milk, 9:52 PM');
  if (has('medal')) out.push('Your St. Christopher medal');
  if (f.busted) out.push('A call from store security');
  return out;
}

export class Kitchen {
  mood: Mood;
  claims = new Set<string>();
  history: { q: string; a: string; caught: boolean }[] = [];
  lies = 0;
  caught = 0;
  private asked = new Set<string>();
  private count = 0;
  readonly length: number;
  current: Question | null;

  constructor(readonly f: Facts) {
    this.mood = { dad: 38 + Math.min(16, f.dents * 3) + Math.min(12, f.priors * 3), mom: 45, trust: 60 - Math.min(15, f.priors * 4) };
    if (f.items.includes('medal')) this.mood.mom -= 15;
    if (f.items.includes('scraper')) this.mood.mom -= 8;
    this.length = 7;
    this.current = this.next();
  }

  get progress() { return { at: this.count, of: this.length }; }

  answer(i: number): Exchange {
    const q = this.current!;
    const a = q.answers[i];
    const caught = !!a.busted;
    if (a.kind === 'lie') this.lies++;
    if (caught) {
      this.caught++;
      this.shift(12, 6, -20);
    } else {
      this.shift(...a.d);
      if (a.claim) this.claims.add(a.claim);
    }
    this.history.push({ q: q.text, a: a.text, caught });
    const reply = caught ? (a.busted as string) : a.reply;
    const by = a.replyBy ?? q.who;
    this.current = this.next();
    return { reply, by, caught, kind: a.kind };
  }

  silence(): Exchange {
    const q = this.current!;
    this.shift(9, 7, -7);
    this.history.push({ q: q.text, a: '(you said nothing)', caught: false });
    this.current = this.next();
    return { reply: q.who === 'dad' ? 'I asked you a question.' : 'Honey. Say something.', by: q.who, caught: false, kind: 'silence' };
  }

  private shift(dad: number, mom: number, trust: number) {
    const c = (v: number) => Math.max(0, Math.min(100, v));
    this.mood = { dad: c(this.mood.dad + dad), mom: c(this.mood.mom + mom), trust: c(this.mood.trust + trust) };
  }

  private next(): Question | null {
    if (this.count >= this.length) return null;
    this.count++;
    const all = questions(this.f, this.claims, this.mood);
    const open = all.filter((q) => !this.asked.has(q.id));
    let q: Question;
    if (this.count === this.length) q = all.find((x) => x.id === 'final')!;
    // A claim that needs following up jumps the queue.
    else q = open.find((x) => x.id.startsWith('follow')) ?? open.find((x) => x.id !== 'final')!;
    this.asked.add(q.id);
    return q;
  }

  verdict(): Verdict {
    const { dad, mom, trust } = this.mood;
    const standing = trust - dad * 0.55 - mom * 0.35;
    if (this.claims.has('goodslide') && trust >= 75 && dad <= 56) return VERDICTS.legend;
    if (standing >= 14) return VERDICTS.light;
    if (standing >= -28) return VERDICTS.grounded;
    return VERDICTS.sold;
  }
}

export interface Verdict { id: string; title: string; lines: string[]; sentence: SentenceId }
export const VERDICTS: Record<'legend' | 'light' | 'grounded' | 'sold', Verdict> = {
  legend: {
    id: 'legend', title: 'Dad puts his boots on', sentence: 'tip',
    lines: ['He doesn’t say anything for a while.', '“In ’87 I put your grandfather’s Chevette into the sign at the bowling alley.”', '“Come on. I’ll show you what you did wrong.”'],
  },
  light: {
    id: 'light', title: 'Two weeks of dishes', sentence: 'chores',
    lines: ['“We’re glad you’re okay. We’re not glad about anything else.”', 'You hear them laughing about it later, through the wall.'],
  },
  grounded: {
    id: 'grounded', title: 'Grounded until spring', sentence: 'odometer',
    lines: ['“School. Work. Home. That’s the whole list.”', 'Dad writes the odometer reading on the calendar, in pen.'],
  },
  sold: {
    id: 'sold', title: 'They sold the car', sentence: 'sold',
    lines: ['A man comes on Saturday with a trailer and four hundred dollars.', 'You watch from the window. He doesn’t even check the oil.'],
  },
};

/** Ordered by how badly they want to know. */
function questions(f: Facts, claims: Set<string>, mood: Mood): Question[] {
  const has = (i: ItemId) => f.items.includes(i);
  const said = (c: string) => claims.has(c);
  const icy = f.conditions.includes('ice');
  const qs: Question[] = [];
  const ask = (id: string, who: Who, text: string, answers: Answer[]) => qs.push({ id, who, text, answers });

  ask('hurt', 'mom', 'Are you hurt? Look at me. Are you hurt?', [
    { text: 'I’m okay. I’m sorry.', kind: 'truth', d: [-4, -16, 6], reply: 'Okay. Okay. Sit down.' },
    { text: 'My neck kind of hurts.', kind: 'lie', d: [-12, 14, 0], claim: 'neck', reply: 'Don’t move your head. Don’t move anything.' },
    { text: 'You should see the light post.', kind: 'dodge', d: [12, -4, 0], reply: 'This is funny to you.', replyBy: 'dad' },
  ]);

  if (said('neck')) ask('follow-neck', 'mom', 'Get your coat. We’re going to the emergency room.', [
    { text: 'It’s feeling a lot better, actually.', kind: 'dodge', d: [0, 0, 0], reply: '', busted: 'It got better. In four minutes.', replyBy: 'dad' },
    { text: 'Okay. Let’s go.', kind: 'lie', d: [10, 8, -4], reply: 'That’s a five hundred dollar copay.', replyBy: 'dad' },
    { text: 'I made that up. I got scared.', kind: 'truth', d: [2, -14, 8], reply: 'Don’t you ever do that to me again.' },
  ]);

  ask('where', 'dad', 'Where were you?', [
    { text: `The ${f.store} parking lot.`, kind: 'truth', d: [4, 0, 12], claim: 'lot', reply: 'In the snow. At this hour.' },
    { text: 'I went out to get milk.', kind: 'lie', d: [-10, -8, 2], claim: 'milk', reply: 'We did need milk.', replyBy: 'mom', busted: !has('receipt') && `${f.store} closes at ten. And I don’t see any milk.` },
    { text: 'At Tyler’s house.', kind: 'lie', d: [-4, -6, -2], claim: 'tylers', reply: 'Hm.', busted: has('tyler') && 'Tyler’s mother is on the phone right now. She’d also like to know.' },
  ]);

  if (said('tylers')) ask('follow-tylers', 'mom', 'I’m going to call Tyler’s mother.', [
    { text: 'It’s really late. She’ll be asleep.', kind: 'lie', d: [0, 6, -6], reply: 'I’ll call her at seven.' },
    { text: 'I wasn’t at Tyler’s. I was at the lot.', kind: 'truth', d: [6, 2, 6], claim: 'lot', reply: 'Then why would you say that?' },
    { text: 'Go ahead.', kind: 'dodge', d: [0, 0, 0], reply: '', busted: 'She says Tyler’s been asleep since nine thirty.' },
  ]);
  if (said('milk')) ask('follow-milk', 'dad', 'This receipt says 9:52. What have you been doing since 9:52?', [
    { text: 'There was a long line.', kind: 'lie', d: [0, 0, 0], reply: '', busted: 'At a store that closes at ten.' },
    { text: 'Driving around the lot after they closed.', kind: 'truth', d: [4, 0, 12], claim: 'lot', reply: 'So there it is.' },
    { text: 'The roads were bad. I went slow.', kind: 'lie', d: [-6, -8, -2], claim: 'slow', reply: 'Well. That part was smart.', replyBy: 'mom' },
  ]);

  ask('what', 'dad', 'What happened?', [
    { text: 'I pulled the handbrake and it didn’t come back around.', kind: 'truth', d: [6, 0, 16], claim: 'handbrake', reply: 'On purpose. You pulled it on purpose.' },
    { text: 'I hit black ice.', kind: 'lie', d: [-14, -4, 2], claim: 'ice', reply: 'It is slick out there tonight.', busted: !icy && 'I just walked out there. It’s powder. It’s all powder.' },
    { text: 'A deer ran out.', kind: 'lie', d: [-4, 8, -4], claim: 'deer', reply: 'Oh, the poor thing. Did you hit it?', replyBy: 'mom', busted: (said('lot') || f.donuts > 2) && `A deer. In the ${f.store} parking lot.` },
    { text: 'The post came out of nowhere.', kind: 'dodge', d: [12, 0, -4], reply: 'It’s been there since 1991.' },
  ]);

  if (said('deer')) ask('follow-deer', 'mom', 'What happened to the deer?', [
    { text: 'It ran off. It’s fine.', kind: 'lie', d: [2, -10, -5], reply: 'Thank goodness.' },
    { text: 'There wasn’t a deer.', kind: 'truth', d: [8, 0, 10], reply: 'There wasn’t a deer.', replyBy: 'dad' },
    { text: 'I think it’s dead.', kind: 'lie', d: [0, 14, 0], reply: '', busted: 'Then I’ll get my flashlight and we’ll go find it.', replyBy: 'dad' },
  ]);

  ask('speed', 'dad', 'How fast were you going?', [
    { text: `About ${f.mph}.`, kind: 'truth', d: [f.mph > 22 ? 10 : 2, 4, 12], reply: f.mph > 22 ? 'In a parking lot.' : 'That’s what I’d have guessed, looking at it.', claim: 'speed' },
    { text: 'Maybe five.', kind: 'lie', d: [-8, -6, 0], claim: 'slow', reply: 'Five. All right.', busted: f.mph > 12 && 'The radiator is in the front seat.' },
    { text: 'I wasn’t looking at the speedometer.', kind: 'dodge', d: [6, 6, 2], reply: 'What were you looking at?' },
  ]);

  if (f.donuts > 0) ask('circles', 'mom', 'Mrs. Kowalski drove past. She says there are circles. What are the circles?', [
    { text: `Donuts. ${f.donuts === 1 ? 'Just the one' : f.donuts > 40 ? 'I lost count' : `I did ${f.donuts}`}.`, kind: 'truth', d: [3, 4, 14], reply: 'I don’t know what that means and I don’t like it.' },
    { text: 'Those were there when I got there.', kind: 'lie', d: [-6, -4, -4], reply: 'Kids.', busted: f.conditions.includes('powder') ? 'It hasn’t stopped snowing. They’re fresh.' : f.donuts > 4 && 'She watched you make one.' },
    { text: 'Practice. Dad said to practice in the snow.', kind: 'dodge', d: [-8, -10, 2], reply: 'I did say that.', replyBy: 'dad' },
  ]);

  if (has('tyler') && !said('tylers')) ask('tyler', 'mom', 'Was anyone in the car with you?', [
    { text: 'Tyler. He’s fine. He had a great time.', kind: 'truth', d: [4, 8, 14], reply: 'I have to tell his mother something.' },
    { text: 'No. Just me.', kind: 'lie', d: [0, 0, 0], reply: '', busted: 'Then why is his mother on hold?' },
    { text: 'Define “with.”', kind: 'dodge', d: [12, 10, -6], reply: 'Go ahead. Keep going.', replyBy: 'dad' },
  ]);

  if (has('trays')) ask('trays', 'mom', 'Why does the car have cafeteria trays?', [
    { text: 'They go under the back tires. So it slides.', kind: 'truth', d: [-4, 6, 14], reply: 'That’s… huh.', replyBy: 'dad' },
    { text: 'For lunch.', kind: 'dodge', d: [8, 4, -4], reply: 'They have tire marks on them.' },
    { text: 'It’s for a physics project.', kind: 'lie', d: [-8, -12, -2], claim: 'physics', reply: 'Oh! Well, that’s good.', busted: said('handbrake') && 'You just told your father you did it on purpose.' },
  ]);

  if (has('snowtires')) ask('tires', 'dad', 'Are those my snow tires?', [
    { text: 'Yes. I put them on in the garage.', kind: 'truth', d: [4, 0, 14], reply: 'You torque the lugs?' },
    { text: 'They’re just similar tires.', kind: 'lie', d: [0, 0, 0], reply: '', busted: 'They have my initials on them.' },
    { text: 'I was being safe!', kind: 'dodge', d: [2, -10, 2], reply: 'That is safer, Greg.', replyBy: 'mom' },
  ]);

  if (has('underglow')) ask('glow', 'dad', 'Why is the driveway purple?', [
    { text: 'I bought underglow.', kind: 'truth', d: [4, 0, 12], reply: 'With money. You used money on that.' },
    { text: 'It came with the car.', kind: 'lie', d: [0, 0, 0], reply: '', busted: 'I bought you the car.' },
    { text: 'So other drivers can see me.', kind: 'dodge', d: [4, -10, 0], reply: 'That does make sense.', replyBy: 'mom' },
  ]);

  if (has('dryerhose')) ask('dryer', 'mom', 'Is that my dryer hose?', [
    { text: 'It’s a cold air intake now.', kind: 'truth', d: [-4, 8, 12], reply: 'Did it work?', replyBy: 'dad' },
    { text: 'I was going to fix the dryer.', kind: 'lie', d: [4, -4, -8], reply: 'The dryer was fine.' },
    { text: 'What’s a dryer hose?', kind: 'dodge', d: [6, 6, -8], reply: 'It’s that. It’s the thing in the car.' },
  ]);

  if (has('seats')) ask('seats', 'dad', 'There’s a back seat in my garage.', [
    { text: 'I took it out. It saves ninety pounds.', kind: 'truth', d: [2, 4, 12], reply: 'You weighed it.' },
    { text: 'I’m getting it cleaned. For Mom.', kind: 'lie', d: [-4, -12, -4], reply: 'That’s so thoughtful.', replyBy: 'mom', busted: said('handbrake') && 'You want to try that one again?' },
    { text: 'Is that where that went?', kind: 'dodge', d: [12, 0, -4], reply: 'Yes. That’s where that went.' },
  ]);

  if (f.busted) ask('guard', 'dad', 'The security guard says he spoke to you tonight.', [
    { text: 'He did. I didn’t leave.', kind: 'truth', d: [8, 4, 14], reply: 'He said you were polite, at least.' },
    { text: 'That was some other kid.', kind: 'lie', d: [0, 0, 0], reply: '', busted: 'He read me your license plate.' },
    { text: 'He was nice.', kind: 'dodge', d: [2, -4, 2], reply: 'He’s been there eleven years. He’s tired.' },
  ]);

  if (f.dents > 0) ask('dents', 'dad', `The front I understand. What about the other ${s(f.dents, 'dent')}?`, [
    { text: 'Those are also from tonight.', kind: 'truth', d: [8, 2, 14], reply: 'Appreciate you saying so.' },
    { text: 'Shopping carts. It was windy.', kind: 'lie', d: [-6, -4, 0], reply: 'They ought to lock those up.', busted: f.dents > 3 && 'This one has somebody’s paint in it.' },
    { text: 'Those were there before.', kind: 'lie', d: [-2, 0, -4], reply: 'Were they.', busted: f.dents > 1 && 'I washed that car on Sunday.' },
  ]);

  ask('time', 'mom', `Do you know what it’s like to get a phone call at ${f.clock} in the morning?`, [
    { text: 'No. I’m sorry I scared you.', kind: 'truth', d: [-4, -18, 6], reply: 'You did. You really did.' },
    { text: 'You could have let it ring.', kind: 'dodge', d: [12, 14, -4], reply: 'Go to your room. No. Come back. Sit down.' },
    { text: 'I thought it was earlier.', kind: 'lie', d: [4, 0, -6], reply: 'The car has a clock in it.', replyBy: 'dad' },
  ]);
  ask('before', 'dad', f.priors > 0 ? `This is Civic number ${f.priors + 1}. What did we say after the last one?` : 'Is this the first time you’ve done this?', [
    { text: f.priors > 0 ? '“Never again.”' : 'No. Every time it snows.', kind: 'truth', d: [6, 4, 14], reply: f.priors > 0 ? 'And yet.' : 'I knew it. I knew those tires were wearing funny.' },
    { text: f.priors > 0 ? 'That one was different.' : 'Yes. First time.', kind: 'lie', d: [-4, -4, -4], reply: 'Mm.', busted: f.priors > 1 ? 'It was the same post.' : f.donuts > 5 && 'Nobody’s that good at it the first time.' },
    { text: 'Can we talk about this tomorrow?', kind: 'dodge', d: [8, 2, -2], reply: 'It is tomorrow.' },
  ]);
  ask('pay', 'mom', 'Do you know what a light post costs?', [
    { text: 'No. I’ll pay for it.', kind: 'truth', d: [-8, -6, 8], reply: 'You’ll be paying for it until college.' },
    { text: 'Like fifty bucks?', kind: 'dodge', d: [8, 2, 0], reply: 'Four thousand dollars. I looked it up.', replyBy: 'dad' },
    { text: 'They have insurance for that.', kind: 'dodge', d: [10, 4, -4], reply: 'So do we. Did.', replyBy: 'dad' },
  ]);

  const proud = f.score >= 2500 || f.hour >= 2;
  ask('final', 'dad', 'Anything else you want to say?', [
    { text: 'I’m sorry. I’ll make it right.', kind: 'truth', d: [-10, -10, 8], reply: 'Okay.' },
    { text: 'It was a really good slide, though.', kind: 'truth', d: mood.trust >= 62 && proud ? [-12, 4, 6] : [16, 8, -4], claim: 'goodslide', reply: mood.trust >= 62 && proud ? '…How good?' : 'Unbelievable.' },
    { text: 'It wasn’t really my fault.', kind: 'lie', d: [14, 8, -14], reply: 'Whose was it?' },
    { text: 'Can I still have the car?', kind: 'dodge', d: [12, 4, 0], reply: 'There isn’t a car.' },
  ]);
  return qs;
}
