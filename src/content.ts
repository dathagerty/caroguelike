import type { CarTuning } from './physics';

/** Knobs the drift scoring and hour rules read; items and conditions edit them. */
export interface Mods {
  tuning: CarTuning;
  score: number;
  chainGrowth: number;
  grace: number;
  postRange: number;
  hourSeconds: number;
  /** Prop hits per hour that don't break a chain. */
  zipTies: number;
}

export type ItemId =
  | 'trays' | 'snowtires' | 'sandbags' | 'cable' | 'dryerhose' | 'baldies'
  | 'energy' | 'cd' | 'dice' | 'zipties' | 'medal' | 'receipt'
  | 'tyler' | 'thermos' | 'underglow' | 'seats' | 'scraper';

export interface Item {
  id: ItemId;
  name: string;
  /** What it does to the car. */
  effect: string;
  /** What it does to you, later, in the kitchen. */
  kitchen?: string;
  apply(m: Mods): void;
}

export const ITEMS: Item[] = [
  { id: 'trays', name: 'Cafeteria trays', effect: 'Rear tires barely grip. Slides start easily and run long.', kitchen: 'School property.', apply: (m) => { m.tuning.muRear *= 0.74; m.score *= 1.1; } },
  { id: 'snowtires', name: "Dad's snow tires", effect: 'Front tires bite 18% harder.', kitchen: 'He will notice.', apply: (m) => { m.tuning.muFront *= 1.18; } },
  { id: 'sandbags', name: 'Trunk sandbags', effect: 'The tail swings heavy and keeps swinging. Points up 20%.', apply: (m) => { m.tuning.inertia *= 1.3; m.tuning.mass *= 1.06; m.score *= 1.2; } },
  { id: 'cable', name: 'Tightened handbrake cable', effect: 'Rears lock fully, right now.', apply: (m) => { m.tuning.handbrake = 1; m.tuning.muRear *= 0.95; } },
  { id: 'dryerhose', name: 'Dryer hose intake', effect: '25% more engine, most of it noise.', kitchen: 'The dryer is disconnected.', apply: (m) => { m.tuning.power *= 1.25; } },
  { id: 'baldies', name: 'Bald all-seasons', effect: 'Less grip everywhere. Points up 35%.', apply: (m) => { m.tuning.muFront *= 0.88; m.tuning.muRear *= 0.86; m.score *= 1.35; } },
  { id: 'energy', name: 'Gas station energy drink', effect: 'Chains survive 0.7 s longer between slides.', apply: (m) => { m.grace += 0.7; } },
  { id: 'cd', name: 'Burned Eurobeat CD', effect: 'Chain multiplier climbs 50% faster.', apply: (m) => { m.chainGrowth *= 1.5; } },
  { id: 'dice', name: 'Fuzzy dice', effect: 'The light post bonus reaches 50% farther out.', apply: (m) => { m.postRange *= 1.5; } },
  { id: 'zipties', name: 'Zip-tied bumper', effect: 'Two hits an hour that don’t break your chain. Not light posts.', apply: (m) => { m.zipTies += 2; } },
  { id: 'medal', name: 'St. Christopher medal', effect: 'Does nothing for the car.', kitchen: 'Mom gave it to you.', apply: () => {} },
  { id: 'receipt', name: 'Receipt for milk', effect: 'Does nothing for the car.', kitchen: 'An alibi, timestamped 9:52 PM.', apply: () => {} },
  { id: 'tyler', name: 'Tyler, riding shotgun', effect: 'He yells. Points up 30%.', kitchen: 'A witness, with a mother.', apply: (m) => { m.score *= 1.3; m.tuning.mass *= 1.05; } },
  { id: 'thermos', name: 'Thermos of coffee', effect: '12 more seconds every hour.', apply: (m) => { m.hourSeconds += 12; } },
  { id: 'underglow', name: 'Purple underglow', effect: 'Points up 15%.', kitchen: 'Visible from the road.', apply: (m) => { m.score *= 1.15; } },
  { id: 'seats', name: 'No back seats', effect: '9% lighter. Turns in quicker.', kitchen: 'They’re in the garage.', apply: (m) => { m.tuning.mass *= 0.91; m.tuning.inertia *= 0.84; } },
  { id: 'scraper', name: "Mom's ice scraper", effect: 'Points up 10%. Keeps the windshield clear.', kitchen: 'She was worried about you.', apply: (m) => { m.score *= 1.1; } },
];

export const itemById = (id: ItemId) => ITEMS.find((i) => i.id === id)!;

export type ConditionId = 'ice' | 'powder' | 'dark' | 'whiteout' | 'plow' | 'carts' | 'nightshift' | 'guard' | 'frost';

export interface Condition { id: ConditionId; name: string; note: string }

export const CONDITIONS: Condition[] = [
  { id: 'ice', name: 'Black ice', note: 'Dark patches have almost no grip.' },
  { id: 'powder', name: 'Fresh powder', note: 'Softer, slower, slipperier.' },
  { id: 'dark', name: 'Lights out', note: 'Half the lamps are dead. The posts are still there.' },
  { id: 'whiteout', name: 'Whiteout', note: 'You can’t see across the lot.' },
  { id: 'plow', name: 'The plow guy', note: 'He leaves bare asphalt behind him. He won’t stop.' },
  { id: 'carts', name: 'Loose carts', note: 'Someone left the corral open and it’s windy.' },
  { id: 'nightshift', name: 'Night shift', note: 'More parked cars.' },
  { id: 'guard', name: 'Security', note: 'Don’t let the golf cart catch up to you.' },
  { id: 'frost', name: 'Defroster died', note: 'The windshield is closing in.' },
];

export const HOURS = 6;
export const QUOTAS = [600, 1100, 1700, 2500, 3500, 4800];
export const hourLabel = (h: number) => `${h === 0 ? 12 : h}:00 AM`;

export const STORES = ['Food Barn', 'Shop ’n Dash', 'Valu-Mart', 'Big Dale’s', 'Pantry King', 'SavMor Foods', 'Harvest Lane', 'Price Cabin'];
export const PAINTS: { name: string; hex: number }[] = [
  { name: 'faded red', hex: 0xa8322b }, { name: 'teal', hex: 0x1f7a78 }, { name: 'champagne', hex: 0xb7a17c },
  { name: 'dark green', hex: 0x27543a }, { name: 'electric blue', hex: 0x2854a8 }, { name: 'primer gray', hex: 0x7b7d80 },
  { name: 'white', hex: 0xd2d3cf }, { name: 'plum', hex: 0x5b2c4c },
];

/** What your last kitchen conversation left you with. */
export type SentenceId = 'none' | 'tip' | 'chores' | 'odometer' | 'sold';
export const SENTENCES: Record<SentenceId, { name: string; rule: string; apply(m: Mods): void }> = {
  none: { name: '', rule: '', apply: () => {} },
  tip: { name: 'Dad’s tip', rule: '“Look where you want to go, not at the pole.” Points up 15%.', apply: (m) => { m.score *= 1.15; } },
  chores: { name: 'Two weeks of dishes', rule: 'You’re tired, but you still have the keys. No penalty.', apply: () => {} },
  odometer: { name: 'Dad checks the odometer', rule: '6 fewer seconds every hour.', apply: (m) => { m.hourSeconds -= 6; } },
  sold: { name: 'They sold the car', rule: 'You bought a worse one. 15% less engine, 6 fewer seconds every hour.', apply: (m) => { m.tuning.power *= 0.85; m.hourSeconds -= 6; } },
};
