import { HOUSES, type Rule } from './rules.ts';
import type { SkillId } from './state.ts';

export interface Deeds {
  won: boolean;
  points: number;
  hits: number;
  catches: number;
  rules: number;
}
/** Every match to the end gives points, also without a single hit. Writing rules counts, because that is the loser's half. */
export const xpFor = (d: Deeds): [label: string, points: number][] =>
  (
    [
      ['Played to the end', 20],
      ['Match won', d.won ? 100 : 0],
      ['Rounds won', d.points * 20],
      ['Hits', d.hits * 6],
      ['Catches', d.catches * 15],
      ['Rules written', d.rules * 12],
    ] as [string, number][]
  ).filter(([, p]) => p > 0);

export const needed = (level: number) => Math.round((110 * level ** 1.15) / 10) * 10;
export function levelOf(xp: number) {
  let level = 1;
  let rest = xp;
  while (rest >= needed(level) && level < 50) rest -= needed(level++);
  return { level, rest, next: needed(level) };
}

/** The same house rule for everybody in the world, a new one every day. */
export function ruleOfTheDay(date: Date): Rule {
  const day = Math.floor(date.getTime() / 86_400_000);
  return { house: (day * 7) % HOUSES.length, when: -1, what: -1, by: -1, round: 0 };
}

export interface Skill {
  id: SkillId;
  name: string;
  text: string;
  level: number;
}
export const SKILL_INFO: Skill[] = [
  { id: 'dash', name: 'Dash', text: 'Straight through a ball, without being hit.', level: 1 },
  { id: 'hop', name: 'Second jump', text: 'One more jump in the air.', level: 1 },
  { id: 'magnet', name: 'Come here', text: 'The closest free ball flies to you.', level: 3 },
  {
    id: 'slam',
    name: 'Belly flop',
    text: 'Everybody near where you land loses the ball.',
    level: 5,
  },
  { id: 'ghost', name: 'Not here', text: 'Nobody sees you for a moment.', level: 8 },
];

/** The balls that have grown arms and legs. */
export interface Body {
  id: string;
  name: string;
  level: number;
}
export const BODIES: Body[] = [
  { id: 'football', name: 'Football', level: 1 },
  { id: 'basket', name: 'Basketball', level: 1 },
  { id: 'tennis', name: 'Tennis ball', level: 1 },
  { id: 'cricket', name: 'Cricket ball', level: 1 },
  { id: 'volley', name: 'Volleyball', level: 2 },
  { id: 'beach', name: 'Beach ball', level: 3 },
  { id: 'golf', name: 'Golf ball', level: 5 },
  { id: 'eight', name: 'Eight ball', level: 7 },
  { id: 'bowling', name: 'Bowling ball', level: 9 },
  { id: 'disco', name: 'Disco ball', level: 12 },
];
export const HATS: Body[] = [
  { id: 'none', name: 'Nothing', level: 1 },
  { id: 'band', name: 'Sweatband', level: 1 },
  { id: 'cap', name: 'Cap', level: 2 },
  { id: 'cone', name: 'Traffic cone', level: 4 },
  { id: 'bucket', name: 'Bucket', level: 6 },
  { id: 'whistle', name: 'Referee', level: 8 },
  { id: 'crown', name: 'Crown', level: 10 },
];
