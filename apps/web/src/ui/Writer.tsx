import { HOUSES, house, sentence, THENS, tear, WHENS } from '@loser/sim';
import { useEffect, useState } from 'react';
import type { Game, MatchView } from '../game/game.ts';
import { COLORS, RuleText, Tape } from './bits.tsx';

type Choice = { kind: 'sentence' } | { kind: 'house'; n: number } | { kind: 'tear'; n: number };

/** The loser puts the next rule together. */
export function Writer({ game, m }: { game: Game; m: MatchView }) {
  const [when, setWhen] = useState(-1);
  const [what, setWhat] = useState(-1);
  const [other, setOther] = useState<Choice>({ kind: 'sentence' });
  const { hand, writer, rules } = m;
  const name = m.seats[writer]!.name;
  const color = COLORS[writer]!;

  useEffect(() => {
    if (other.kind !== 'sentence' || when >= 0 || what >= 0) game.sound.scratch();
  }, [game, when, what, other]);
  if (!hand) return null;

  const ready = other.kind !== 'sentence' || (when >= 0 && what >= 0);
  const done = () => {
    if (!ready) return;
    game.sound.press();
    if (other.kind === 'house') game.choose(house(other.n));
    else if (other.kind === 'tear') game.choose(tear(other.n));
    else game.choose(sentence(when, what));
  };
  const words = other.kind === 'sentence';
  return (
    <div
      className={`writer ${m.phase === 'fight' ? 'early' : ''}`}
      style={{ '--tape': color } as never}
      data-nav
    >
      <header>
        <h2>{m.mine.length > 1 ? `${name}, you lost.` : 'You lost.'} Make the rule.</h2>
        <b className={`clock ${m.left <= 4 ? 'hurry' : ''}`}>
          {m.phase === 'fight' ? 'They still fight' : m.left}
        </b>
      </header>
      <div className="desk">
        <div className="column">
          <h3>When</h3>
          {hand.whens.map((w, i) => (
            <button
              type="button"
              key={w}
              className="slip"
              aria-pressed={words && when === i}
              {...(i === 0 ? { 'data-first': true } : {})}
              onClick={() => {
                setWhen(i);
                setOther({ kind: 'sentence' });
              }}
            >
              {WHENS[w]!.text}
            </button>
          ))}
        </div>
        <div className="column">
          <h3>then</h3>
          {hand.thens.map((t, i) => (
            <button
              type="button"
              key={t}
              className={`slip then ${THENS[t]!.mood}`}
              aria-pressed={words && what === i}
              onClick={() => {
                setWhat(i);
                setOther({ kind: 'sentence' });
              }}
            >
              {THENS[t]!.text}
            </button>
          ))}
        </div>
        <div className="column houses">
          <h3>or a house rule</h3>
          {hand.houses.map((h, i) => (
            <button
              type="button"
              key={h}
              className="slip yellow"
              aria-pressed={other.kind === 'house' && other.n === i}
              onClick={() => setOther({ kind: 'house', n: i })}
            >
              <b>{HOUSES[h]!.title}</b>
              <small>{HOUSES[h]!.text}</small>
            </button>
          ))}
        </div>
      </div>
      {rules.length > 0 && (
        <div className="tears">
          <h3>or tear one off</h3>
          {rules.map((r, i) => (
            <button
              type="button"
              key={i}
              className="mini"
              aria-pressed={other.kind === 'tear' && other.n === i}
              onClick={() => setOther({ kind: 'tear', n: i })}
            >
              <RuleText rule={r} />
            </button>
          ))}
        </div>
      )}
      <footer>
        <div
          className={`draft ${other.kind === 'house' ? 'yellow' : ''} ${other.kind === 'tear' ? 'torn' : ''}`}
        >
          {other.kind === 'house' ? (
            <RuleText rule={{ house: hand.houses[other.n]!, when: -1, what: -1 }} />
          ) : other.kind === 'tear' ? (
            <RuleText rule={rules[other.n] ?? { house: -1, when: -1, what: -1 }} />
          ) : (
            <RuleText
              rule={{ house: -1, when: hand.whens[when] ?? -1, what: hand.thens[what] ?? -1 }}
            />
          )}
        </div>
        <Tape tone="yellow" big disabled={!ready} onClick={done}>
          {other.kind === 'tear' ? 'Tear it off' : 'Stick it on the wall'}
        </Tape>
      </footer>
    </div>
  );
}
