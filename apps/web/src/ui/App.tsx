import { levelOf } from '@loser/sim';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Game, View } from '../game/game.ts';
import { HINTS, moveFocus, PAD_NAMES } from '../game/pads.ts';
import { save } from '../game/save.ts';
import { Choice, COLORS, Tape } from './bits.tsx';
import { Lobby } from './Lobby.tsx';
import { Logo } from './Logo.tsx';
import { Match } from './Match.tsx';

export function App({ game }: { game: Game }) {
  const view = useSyncExternalStore(game.subscribe, game.get);
  useEffect(() => {
    game.pads.onNav = (n, pad) => {
      const v = game.view;
      if (n === 'back') {
        if (v.settings) game.settings(false);
        else if (v.screen === 'match') game.pause(!v.paused);
        else if (v.screen !== 'title') game.go(v.screen === 'result' ? 'lobby' : 'title');
        return;
      }
      if (n === 'ok' && v.screen === 'lobby' && pad.startsWith('pad')) {
        const seats = v.room?.seats.filter((s) => s.who === v.me && !s.bot) ?? [];
        // A new gamepad comes in. The first player may also use one for the menu.
        if (!seats.some((s) => s.pad === pad) && document.activeElement === document.body) {
          game.addPad(pad);
          return;
        }
      }
      if (!game.pads.menu || !game.nav(n, pad)) return;
      const roots = document.querySelectorAll('[data-nav]');
      const root = roots[roots.length - 1];
      if (!root) return;
      if (n === 'ok') (document.activeElement as HTMLElement | null)?.click?.();
      else {
        moveFocus(root, n);
        game.sound.tick();
      }
    };
  }, [game]);
  // Every new screen starts with the button that most people want
  useEffect(() => {
    void view.screen;
    if (matchMedia('(pointer: coarse)').matches) return;
    document.querySelector<HTMLElement>('[data-nav] [data-first]')?.focus({ preventScroll: true });
  }, [view.screen]);

  if (view.lost)
    return (
      <div className="veil">
        <div className="menu">
          <h2>The graphics chip lost the picture</h2>
          <Tape tone="yellow" big onClick={() => location.reload()}>
            Start again
          </Tape>
        </div>
      </div>
    );
  return (
    <div
      className={`ui ${view.screen}`}
      onPointerOver={(e) =>
        (e.target as HTMLElement).closest('button:not(:disabled)') &&
        e.pointerType === 'mouse' &&
        game.sound.tick()
      }
      onClickCapture={(e) => (e.target as HTMLElement).closest('button') && game.sound.press()}
    >
      {view.screen === 'title' && <Title game={game} view={view} />}
      {view.screen === 'help' && <Help game={game} />}
      {view.screen === 'lobby' && <Lobby game={game} view={view} />}
      {view.screen === 'match' && <Match game={game} view={view} />}
      {view.screen === 'result' && <Result game={game} view={view} />}
      {view.settings && <Settings game={game} />}
      {view.error && (
        <p className="error" role="alert">
          {view.error}
        </p>
      )}
      <p className="upright">Turn your phone. The hall is wide.</p>
    </div>
  );
}

function Title({ game, view }: { game: Game; view: View }) {
  const [code, setCode] = useState('');
  const l = levelOf(save.xp);
  return (
    <main className="title" data-nav>
      <h1>
        <Logo />
      </h1>
      <p className="pitch">Dodgeball. Whoever goes out first writes the next rule for everybody.</p>
      <nav>
        <Tape tone="yellow" big first onClick={() => game.host()}>
          Play
        </Tape>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void game.enter(code);
          }}
        >
          <input
            aria-label="Code from a friend"
            placeholder="CODE"
            value={code}
            maxLength={5}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
          />
          <Tape tone="blue" type="submit" disabled={!!view.busy}>
            {view.busy || 'Join a friend'}
          </Tape>
        </form>
        <div className="row">
          <Tape onClick={() => game.go('help')}>How it works</Tape>
          <Tape onClick={() => game.settings(true)}>Settings</Tape>
        </div>
      </nav>
      {save.matches > 0 && (
        <p className="badge">
          <b>Level {l.level}</b> {save.wins} of {save.matches} matches won, {save.rules} rules
          written
        </p>
      )}
    </main>
  );
}

function Help({ game }: { game: Game }) {
  return (
    <main className="help" data-nav>
      <div className="sheet">
        <h2>How it works</h2>
        <ol>
          <li>
            <b>Throw balls.</b> Three hits and you are out. Hold the button longer and the ball
            flies faster.
          </li>
          <li>
            <b>Catch balls.</b> Press just before it hits you. Then the thrower loses a heart, not
            you.
          </li>
          <li>
            <b>Lose, and make the rule.</b> The first one out puts a sentence together. It counts
            for everybody until somebody tears it off.
          </li>
          <li>
            <b>Win a round, get a point.</b> The rules stay on the wall and set each other off.
          </li>
        </ol>
        <div className="keys">
          {(['mouse', 'pad', 'left', 'right'] as const).map((k) => (
            <section key={k}>
              <h3>{k === 'pad' ? 'Gamepad' : PAD_NAMES[k]}</h3>
              <dl>
                {HINTS[k]!.map(([what, keys]) => (
                  <div key={what}>
                    <dt>{what}</dt>
                    <dd>{keys}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <Tape tone="yellow" first onClick={() => game.go('title')}>
          Got it
        </Tape>
      </div>
    </main>
  );
}

function Settings({ game }: { game: Game }) {
  const slide = (label: string, key: 'sound' | 'music' | 'voice') => (
    <label className="slide">
      {label}
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        defaultValue={save[key]}
        onChange={(e) => game.keep({ [key]: Number(e.target.value) })}
      />
    </label>
  );
  return (
    <div className="veil" data-nav>
      <div className="menu settings">
        <h2>Settings</h2>
        {slide('Sound', 'sound')}
        {slide('Music', 'music')}
        {slide('Friends', 'voice')}
        <Choice
          label="Picture"
          value={save.quality}
          options={[
            ['auto', 'Automatic'],
            ['low', 'Fast'],
            ['medium', 'Good'],
            ['high', 'Best'],
          ]}
          onPick={(quality) => game.keep({ quality })}
        />
        <Choice
          label="Camera"
          value={save.calm}
          options={[
            [false, 'Shakes'],
            [true, 'Calm'],
          ]}
          onPick={(calm) => game.keep({ calm })}
        />
        <Tape tone="yellow" first onClick={() => game.settings(false)}>
          Done
        </Tape>
      </div>
    </div>
  );
}

function Result({ game, view }: { game: Game; view: View }) {
  const r = view.result;
  if (!r) return null;
  const hosting = view.room?.host === view.me;
  const [a, b] = [levelOf(r.before), levelOf(r.after)];
  const sum = r.gained.reduce((n, [, p]) => n + p, 0);
  return (
    <main className="results" data-nav>
      <h2 style={{ color: COLORS[r.winner] }}>
        {r.winner === r.mine ? 'You win' : `${r.seats[r.winner]?.name} wins`}
      </h2>
      {r.mine >= 0 && (
        <section className="xp">
          <header>
            <b>Level {b.level}</b>
            <span>+{sum}</span>
          </header>
          <div className="bar">
            <i
              style={
                {
                  '--from': a.level === b.level ? a.rest / a.next : 0,
                  '--to': b.rest / b.next,
                } as never
              }
            />
          </div>
          <ul>
            {r.gained.map(([label, p]) => (
              <li key={label}>
                {label} <b>{p}</b>
              </li>
            ))}
          </ul>
          {r.unlocked.map((u) => (
            <p className="new" key={u}>
              New. {u}
            </p>
          ))}
        </section>
      )}
      <div className="again">
        {hosting ? (
          <>
            <Tape tone="yellow" big first onClick={() => game.play()}>
              Again
            </Tape>
            <Tape onClick={() => game.backToLobby()}>Change something</Tape>
          </>
        ) : (
          <>
            <p className="wait">The host decides about the next match</p>
            <Tape first onClick={() => game.backToLobby()}>
              Back to the bench
            </Tape>
            <Tape onClick={() => game.go('title')}>Go home</Tape>
          </>
        )}
      </div>
      <div className="seats">
        {[0, 1, 2, 3].map((i) => {
          const s = r.seats[i];
          const d = r.deeds[i];
          return s && d ? (
            <article className="seat" key={s.pad + s.who} style={{ '--tape': COLORS[i] } as never}>
              <div className="name">
                <b>{s.name}</b>
              </div>
              <dl>
                <div>
                  <dt>Rounds</dt>
                  <dd>{d.points}</dd>
                </div>
                <div>
                  <dt>Hits</dt>
                  <dd>{d.hits}</dd>
                </div>
                <div>
                  <dt>Catches</dt>
                  <dd>{d.catches}</dd>
                </div>
                <div>
                  <dt>Rules</dt>
                  <dd>{d.rules}</dd>
                </div>
              </dl>
            </article>
          ) : (
            <span key={`e${i}`} />
          );
        })}
      </div>
    </main>
  );
}
