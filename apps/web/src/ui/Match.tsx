import { CATCH, FIRE, SKILL, UP } from '@loser/sim';
import { type PointerEvent, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Game, MatchView, View } from '../game/game.ts';
import { hintsFor } from '../game/pads.ts';
import { save } from '../game/save.ts';
import { COLORS, RuleText, Tape } from './bits.tsx';
import { Writer } from './Writer.tsx';

export function Match({ game, view }: { game: Game; view: View }) {
  const m = view.match;
  if (!m) return null;
  const writing = m.writer >= 0 && !m.pick && m.phase !== 'end';
  const mine = m.mine.includes(m.writer);
  const last = m.rules.at(-1);
  const fresh = m.phase === 'ready' && last && (m.round > 1 ? last.round === m.round - 1 : true);
  const alone = m.mine.length === 1;
  const me = m.mine[0] ?? -1;
  return (
    <>
      <div className="corner">
        <button type="button" className="round" aria-label="Pause" onClick={() => game.pause(true)}>
          <i className="bars" />
        </button>
        {view.code && (
          <button
            type="button"
            className={`round mic ${view.mic}`}
            aria-label={view.mic === 'on' ? 'Mute the microphone' : 'Talk'}
            onClick={() => game.mic()}
          >
            <MicIcon off={view.mic !== 'on'} />
          </button>
        )}
      </div>
      {fresh && (
        <div
          className={`announce ${last.house >= 0 ? 'yellow' : ''}`}
          key={m.round}
          style={{ '--tape': COLORS[last.by] ?? '#5a4f5f' } as never}
          role="status"
        >
          <small>{last.by < 0 ? 'Rule of the day' : `New rule by ${m.seats[last.by]?.name}`}</small>
          <RuleText rule={last} />
        </div>
      )}
      {m.phase === 'ready' && !fresh && m.round > 1 && (
        <div className="announce plain" key={m.round} role="status">
          <span className="when">A rule is gone.</span>
        </div>
      )}
      {m.late && (
        <div className="late" role="status">
          Overtime
        </div>
      )}
      {writing && mine && !view.paused && !view.settings && (
        <Writer key={m.round} game={game} m={m} />
      )}
      {writing && !mine && m.phase === 'rule' && (
        <div className="waiting" style={{ '--tape': COLORS[m.writer] } as never} role="status">
          <b>{m.seats[m.writer]?.name}</b> lost and writes the next rule
          <i className="pencil" />
          <span>{m.left}</span>
        </div>
      )}
      {m.phase === 'rule' && m.winner >= 0 && (
        <div
          className={`point ${writing && mine ? 'above' : ''}`}
          style={{ color: COLORS[m.winner] }}
        >
          {m.mine.includes(m.winner) && alone
            ? 'Your point'
            : `Point for ${m.seats[m.winner]?.name}`}
        </div>
      )}
      {m.phase === 'end' && m.winner >= 0 && (
        <div className="point end" style={{ color: COLORS[m.winner] }}>
          {m.mine.includes(m.winner) && alone ? 'You win' : `${m.seats[m.winner]?.name} wins`}
        </div>
      )}
      {m.watching && <div className="note">You watch. The next match has a place for you.</div>}
      {m.slow && <div className="note">Waiting for the host</div>}
      {save.taught < 2 &&
        m.round === 1 &&
        me >= 0 &&
        !view.touch &&
        m.phase !== 'end' &&
        !writing && (
          <dl className="hints">
            {hintsFor(m.seats[me]!.pad).map(([what, keys]) => (
              <div key={what}>
                <dt>{what}</dt>
                <dd>{keys}</dd>
              </div>
            ))}
          </dl>
        )}
      {view.touch && me >= 0 && !writing && <Touch game={game} />}
      {view.paused && !view.settings && (
        <div className="veil" data-nav>
          <div className="menu">
            <h2>{view.code ? 'The others play on' : 'Break'}</h2>
            <Tape tone="yellow" big first onClick={() => game.pause(false)}>
              Back to the hall
            </Tape>
            <Tape onClick={() => game.settings(true)}>Settings</Tape>
            {view.room?.host === view.me && (
              <Tape onClick={() => game.backToLobby()}>
                {view.code ? 'Stop the match for everybody' : 'Stop the match'}
              </Tape>
            )}
            <Tape onClick={() => game.go('title')}>Go home</Tape>
          </div>
        </div>
      )}
    </>
  );
}
export const MicIcon = ({ off }: { off?: boolean }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
    <path
      d="M6 11a6 6 0 0 0 12 0M12 17v4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
    {off && <path d="M4 4l16 16" stroke="#ff4d2e" strokeWidth="3" strokeLinecap="round" />}
  </svg>
);

/** Left thumb: a stick. Right thumb: hold to charge, pull to aim. */
function Touch({ game }: { game: Game }) {
  const t = game.pads.touch;
  const stick = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [aim, setAim] = useState({ x: 0, y: 0 });
  useEffect(
    () => () => {
      Object.assign(t, { x: 0, y: 0, ax: 0, ay: 0, buttons: 0 });
    },
    [t],
  );
  const pull = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const [x, y] = [(e.clientX - r.x) / r.width - 0.5, (e.clientY - r.y) / r.height - 0.5];
    const l = Math.max(0.5, Math.hypot(x, y));
    return { x: x / l, y: y / l };
  };
  const move = (e: PointerEvent<HTMLElement>, down = false) => {
    if (down) e.currentTarget.setPointerCapture(e.pointerId);
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const p = pull(e);
    setKnob(p);
    t.x = p.x;
    t.y = -p.y;
  };
  const point = (e: PointerEvent<HTMLElement>, down = false) => {
    if (down) {
      e.currentTarget.setPointerCapture(e.pointerId);
      t.buttons |= FIRE;
    }
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const p = pull(e);
    setAim(p);
    t.ax = p.x;
    t.ay = -p.y;
  };
  const hold = (bit: number) => ({
    onPointerDown: () => {
      t.buttons |= bit;
    },
    onPointerUp: () => {
      t.buttons &= ~bit;
    },
    onPointerLeave: () => {
      t.buttons &= ~bit;
    },
  });
  // On the whole screen: a phone has empty stripes beside the hall for the thumbs
  return createPortal(
    <div className="touch">
      <div
        ref={stick}
        className="stick"
        onPointerDown={(e) => move(e, true)}
        onPointerMove={(e) => move(e)}
        onPointerUp={() => {
          setKnob({ x: 0, y: 0 });
          t.x = t.y = 0;
        }}
      >
        <i style={{ translate: `${knob.x * 70}% ${knob.y * 70}%` }} />
      </div>
      <button type="button" className="t skill" {...hold(SKILL)}>
        Ability
      </button>
      <button type="button" className="t catch" {...hold(CATCH)}>
        Catch
      </button>
      <button type="button" className="t jump" {...hold(UP)}>
        Jump
      </button>
      <div
        className="throw"
        onPointerDown={(e) => point(e, true)}
        onPointerMove={(e) => point(e)}
        onPointerUp={() => {
          t.buttons &= ~FIRE;
          setTimeout(() => {
            t.ax = t.ay = 0;
          }, 60);
          setAim({ x: 0, y: 0 });
        }}
      >
        <i style={{ translate: `${aim.x * 70}% ${aim.y * 70}%` }}>Throw</i>
      </div>
    </div>,
    document.body,
  );
}

export type { MatchView };
