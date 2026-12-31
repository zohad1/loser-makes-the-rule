/** The sentences a loser can put together. The order is part of the network protocol. */
export const WHENS = [
  { id: 'jump', text: 'somebody jumps' },
  { id: 'land', text: 'somebody lands' },
  { id: 'throw', text: 'somebody throws' },
  { id: 'hurt', text: 'somebody gets hit' },
  { id: 'catch', text: 'somebody catches a ball' },
  { id: 'shove', text: 'somebody shoves' },
  { id: 'pick', text: 'somebody picks up a ball' },
  { id: 'wall', text: 'somebody touches a wall' },
  { id: 'still', text: 'somebody stands still' },
  { id: 'air', text: 'somebody stays in the air' },
  { id: 'meet', text: 'two players touch' },
  { id: 'skill', text: 'somebody uses an ability' },
  { id: 'out', text: 'somebody goes out' },
  { id: 'clock', text: 'four seconds pass' },
  { id: 'empty', text: 'somebody has no ball' },
] as const;
export type When = (typeof WHENS)[number]['id'];

export const THENS = [
  { id: 'launch', text: 'they fly up', mood: 'wild' },
  { id: 'giant', text: 'they grow', mood: 'bad' },
  { id: 'tiny', text: 'they shrink', mood: 'good' },
  { id: 'freeze', text: 'they freeze', mood: 'bad' },
  { id: 'flip', text: 'they fall upwards', mood: 'wild' },
  { id: 'ghost', text: 'they turn invisible', mood: 'good' },
  { id: 'quick', text: 'they speed up', mood: 'good' },
  { id: 'heavy', text: 'they get heavy', mood: 'bad' },
  { id: 'drop', text: 'a ball falls on them', mood: 'bad' },
  { id: 'swap', text: 'they swap places with somebody', mood: 'wild' },
  { id: 'bomb', text: 'they leave a bomb', mood: 'bad' },
  { id: 'banana', text: 'they leave a banana', mood: 'wild' },
  { id: 'spring', text: 'they leave a trampoline', mood: 'wild' },
  { id: 'fumble', text: 'they drop everything', mood: 'bad' },
  { id: 'heal', text: 'they get a heart back', mood: 'good' },
  { id: 'freezeAll', text: 'everybody else freezes', mood: 'good' },
  { id: 'launchAll', text: 'everybody else flies up', mood: 'good' },
  { id: 'leaderBall', text: 'a ball falls on the leader', mood: 'wild' },
  { id: 'leaderFreeze', text: 'the leader freezes', mood: 'wild' },
  { id: 'dark', text: 'the lights go out', mood: 'wild' },
  { id: 'hop', text: 'all balls jump', mood: 'wild' },
  { id: 'gust', text: 'a gust of wind blows', mood: 'wild' },
  { id: 'more', text: 'one more ball appears', mood: 'wild' },
  { id: 'turn', text: 'the hall turns upside down', mood: 'wild' },
  { id: 'blast', text: 'it goes bang', mood: 'bad' },
  { id: 'live', text: 'all balls turn dangerous', mood: 'wild' },
] as const;
export type Then = (typeof THENS)[number]['id'];

export const HOUSES = [
  { id: 'moon', title: 'Moon gravity', text: 'Everything falls slowly.' },
  { id: 'ice', title: 'Freshly mopped', text: 'The floor is ice.' },
  { id: 'big', title: 'Big balls only', text: 'Every ball is huge.' },
  { id: 'lava', title: 'The floor is lava', text: 'Stay on the platforms.' },
  { id: 'dark', title: 'Power cut', text: 'Only what glows gives light.' },
  { id: 'glass', title: 'Glass bones', text: 'One heart for everybody.' },
  { id: 'rubber', title: 'Rubber shoes', text: 'You bounce off floors and walls.' },
  { id: 'full', title: 'Open the ball cupboard', text: 'Twice as many balls.' },
  { id: 'wind', title: 'Somebody left a window open', text: 'It always blows.' },
  { id: 'super', title: 'Superballs', text: 'Balls never lose speed.' },
  { id: 'tiny', title: 'Junior league', text: 'Everybody is tiny.' },
  { id: 'magnet', title: 'Sticky hands', text: 'Balls fly to empty hands.' },
] as const;
export type House = (typeof HOUSES)[number]['id'];

/** At most this many hang on the wall. The oldest one falls off. */
export const WALL = 6;

export interface Rule {
  /** Index in HOUSES, or -1 for a sentence. */
  house: number;
  when: number;
  what: number;
  /** Who wrote it. */
  by: number;
  /** The round in which it was written. */
  round: number;
}
export interface Hand {
  whens: number[];
  thens: number[];
  houses: number[];
}

/**
 * What the loser chose, as one number of the input:
 * 1 to 9 a sentence (when, then), 10 to 12 a house rule, 21 to 26 tear a rule off the wall.
 */
export type Pick = number;
export const sentence = (when: number, then: number): Pick => 1 + when * 3 + then;
export const house = (n: number): Pick => 10 + n;
export const tear = (n: number): Pick => 21 + n;

export function read(pick: Pick, hand: Hand): Omit<Rule, 'by' | 'round'> | { tear: number } | null {
  if (pick >= 1 && pick <= 9) {
    const when = hand.whens[Math.floor((pick - 1) / 3)];
    const what = hand.thens[(pick - 1) % 3];
    return when === undefined || what === undefined ? null : { house: -1, when, what };
  }
  if (pick >= 10 && pick <= 12) {
    const h = hand.houses[pick - 10];
    return h === undefined ? null : { house: h, when: -1, what: -1 };
  }
  if (pick >= 21 && pick <= 26) return { tear: pick - 21 };
  return null;
}

export const say = (r: Pick_<Rule>) =>
  r.house >= 0
    ? `${HOUSES[r.house]!.title}. ${HOUSES[r.house]!.text}`
    : `When ${WHENS[r.when]!.text}, ${THENS[r.what]!.text}.`;
type Pick_<T> = { [K in keyof T as K extends 'house' | 'when' | 'what' ? K : never]: T[K] };
