import type { Quality } from '@loser/render';

/** What stays in this browser. Nothing of it goes to a server. */
export interface Save {
  name: string;
  body: number;
  hat: number;
  skill: number;
  xp: number;
  matches: number;
  wins: number;
  rules: number;
  arena: number;
  goal: number;
  grade: number;
  daily: boolean;
  bots: number;
  quality: Quality | 'auto';
  sound: number;
  music: number;
  voice: number;
  calm: boolean;
  /** Shows the buttons in the first rounds. */
  taught: number;
}
const KEY = 'loser-makes-the-rule';
const NAMES = ['Bouncer', 'Rolly', 'Dribble', 'Spin', 'Lob', 'Bumper', 'Rebound', 'Volley'];
const fresh = (): Save => ({
  name: NAMES[Math.floor(Math.random() * NAMES.length)]!,
  body: Math.floor(Math.random() * 4),
  hat: 0,
  skill: 0,
  xp: 0,
  matches: 0,
  wins: 0,
  rules: 0,
  arena: 0,
  goal: 5,
  grade: 0,
  daily: false,
  bots: 3,
  quality: 'auto',
  sound: 0.8,
  music: 0.5,
  voice: 1,
  calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
  taught: 0,
});

function load(): Save {
  const s = fresh();
  try {
    const old = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Save>;
    for (const k of Object.keys(s) as (keyof Save)[])
      if (typeof old[k] === typeof s[k]) Object.assign(s, { [k]: old[k] });
  } catch {
    // Unreadable or forbidden: a new player
  }
  return s;
}
export const save = load();
export function keep(part: Partial<Save>) {
  Object.assign(save, part);
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // Private windows may forbid it. The game works without.
  }
}
