import type { Seat } from '@loser/net';
import { ARENAS, BODIES, HATS, ruleOfTheDay, SKILL_INFO, say } from '@loser/sim';
import { useState } from 'react';
import type { Game, View } from '../game/game.ts';
import { type Pad, padName } from '../game/pads.ts';
import { save } from '../game/save.ts';
import { Choice, COLORS, Pick, Tape } from './bits.tsx';
import { MicIcon } from './Match.tsx';

/** The next or previous thing that this level already has. */
function stepIn(list: { level: number }[], at: number, d: number, level: number) {
  let i = at;
  do i = (i + d + list.length) % list.length;
  while (list[i]!.level > level);
  return i;
}
const nextUp = (list: { level: number; name: string }[], level: number) => {
  const n = list.filter((x) => x.level > level).sort((a, b) => a.level - b.level)[0];
  return n ? `${n.name} at level ${n.level}` : '';
};

export function Lobby({ game, view }: { game: Game; view: View }) {
  const room = view.room;
  if (!room) return null;
  const hosting = room.host === view.me;
  const level = game.level.level;
  const { seats } = room;
  const today = ruleOfTheDay(new Date());
  return (
    <div className="lobby" data-nav>
      <header>
        <Tape onClick={() => game.go('title')}>Go home</Tape>
        <Invite game={game} view={view} hosting={hosting} />
        {view.code && (
          <button
            type="button"
            className={`round mic ${view.mic}`}
            onClick={() => game.mic()}
            aria-label={view.mic === 'on' ? 'Mute the microphone' : 'Talk to your friends'}
          >
            <MicIcon off={view.mic !== 'on'} />
          </button>
        )}
        <Tape onClick={() => game.settings(true)}>Settings</Tape>
      </header>
      <div className="board">
        <fieldset className="places" disabled={!hosting}>
          <legend>Where</legend>
          {ARENAS.map((a, i) => {
            const locked = a.level > level && hosting;
            return (
              <button
                type="button"
                key={a.id}
                aria-pressed={room.arena === i}
                disabled={locked}
                onClick={() => game.keep({ arena: i })}
              >
                <img src={`/arena-${a.id}.webp`} alt="" />
                <b>{a.name}</b>
                {locked && <em>Level {a.level}</em>}
              </button>
            );
          })}
        </fieldset>
        <fieldset className="how" disabled={!hosting}>
          <Choice
            label="Points to win"
            value={room.goal}
            options={[
              [3, '3'],
              [5, '5'],
              [7, '7'],
            ]}
            onPick={(goal) => game.keep({ goal })}
          />
          <Choice
            label="Computers"
            value={room.grade}
            options={[
              [0, 'Clumsy'],
              [1, 'Awake'],
              [2, 'Mean'],
            ]}
            onPick={(grade) => game.keep({ grade })}
          />
          <button
            type="button"
            className="daily"
            aria-pressed={room.daily}
            onClick={() => game.keep({ daily: !room.daily })}
          >
            <b>Rule of the day</b>
            <span>{say(today)}</span>
          </button>
        </fieldset>
        {hosting ? (
          <Tape tone="yellow" big first className="go" onClick={() => game.play()}>
            Blow the whistle
          </Tape>
        ) : (
          <p className="go wait">The host blows the whistle</p>
        )}
      </div>
      <div className="seats">
        {[0, 1, 2, 3].map((i) => {
          const seat = seats[i];
          return seat ? (
            <SeatCard
              key={seat.pad + seat.who}
              game={game}
              view={view}
              seat={seat}
              i={i}
              hosting={hosting}
              level={level}
            />
          ) : (
            <Empty key={`e${i}`} game={game} hosting={hosting} />
          );
        })}
      </div>
    </div>
  );
}

function Invite({ game, view, hosting }: { game: Game; view: View; hosting: boolean }) {
  const [copied, setCopied] = useState(false);
  if (!view.code)
    return hosting ? (
      <Tape tone="blue" disabled={!!view.busy} onClick={() => game.invite()}>
        {view.busy || 'Invite friends'}
      </Tape>
    ) : null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(game.link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };
  return (
    <button
      type="button"
      className="code"
      onClick={copy}
      aria-label={`Code ${[...view.code].join(' ')}. Copy the link`}
    >
      <b>{view.code}</b>
      <span>{copied ? 'Link copied. Send it to them.' : 'Copy the link'}</span>
    </button>
  );
}

function SeatCard({
  game,
  view,
  seat,
  i,
  hosting,
  level,
}: {
  game: Game;
  view: View;
  seat: Seat;
  i: number;
  hosting: boolean;
  level: number;
}) {
  const here = seat.who === view.me && !seat.bot;
  const first = here && view.room!.seats.find((s) => s.who === view.me && !s.bot) === seat;
  const change = (part: Partial<Seat>) => game.dress(seat, part);
  const skill = SKILL_INFO[seat.skill] ?? SKILL_INFO[0]!;
  return (
    <article className="seat" style={{ '--tape': COLORS[i] } as never}>
      <div className="name">
        {first ? (
          <input
            aria-label="Your name"
            defaultValue={save.name}
            maxLength={14}
            spellCheck={false}
            onChange={(e) => game.keep({ name: e.target.value.trim() || 'Nobody' })}
          />
        ) : (
          <b>{seat.name}</b>
        )}
        <small>
          {seat.bot
            ? 'Computer'
            : here
              ? padName(seat.pad)
              : `Level ${seat.level}${view.room!.mics.includes(seat.who) ? ', talks' : ''}`}
        </small>
      </div>
      {here && (
        <>
          <Pick
            label="Body"
            value={BODIES[seat.body]?.name ?? ''}
            lock={first ? nextUp(BODIES, level) : ''}
            onStep={(d) => change({ body: stepIn(BODIES, seat.body, d, level) })}
          />
          <Pick
            label="Hat"
            value={HATS[seat.hat]?.name ?? ''}
            lock={first ? nextUp(HATS, level) : ''}
            onStep={(d) => change({ hat: stepIn(HATS, seat.hat, d, level) })}
          />
          <Pick
            label="Ability"
            value={skill.name}
            lock={skill.text}
            onStep={(d) => change({ skill: stepIn(SKILL_INFO, seat.skill, d, level) })}
          />
        </>
      )}
      {here && !first && (
        <button type="button" className="less" onClick={() => game.removePad(seat)}>
          Leave
        </button>
      )}
      {seat.bot && hosting && (
        <button type="button" className="less" onClick={() => game.removeBot(seat)}>
          Send home
        </button>
      )}
    </article>
  );
}
function Empty({ game, hosting }: { game: Game; hosting: boolean }) {
  const [open, setOpen] = useState(false);
  const taken = game.view
    .room!.seats.filter((s) => s.who === game.view.me && !s.bot)
    .map((s) => s.pad);
  const free = game.pads.list().filter((p) => !taken.includes(p) && p !== 'mouse');
  if (open)
    return (
      <article className="seat empty">
        <p>Who plays with what?</p>
        {free.map((p: Pad) => (
          <button
            type="button"
            className="less"
            key={p}
            onClick={() => {
              game.addPad(p);
              setOpen(false);
            }}
          >
            {padName(p)}
          </button>
        ))}
        <small>Press a button on a gamepad to see it here.</small>
      </article>
    );
  return (
    <article className="seat empty">
      {hosting && (
        <button type="button" className="less" onClick={() => game.addBot()}>
          Add a computer
        </button>
      )}
      <button type="button" className="less" onClick={() => setOpen(true)}>
        Add a friend next to you
      </button>
    </article>
  );
}
