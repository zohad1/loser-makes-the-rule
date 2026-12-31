import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Game } from './game/game.ts';
import { App } from './ui/App.tsx';
import './ui/style.css';

const canvas = document.querySelector('canvas')!;
const root = createRoot(document.querySelector('#root')!);

try {
  const game = await Game.create(canvas);
  Object.assign(window, { game });
  root.render(
    <StrictMode>
      <App game={game} />
    </StrictMode>,
  );
  const code = new URLSearchParams(location.search).get('hall');
  if (code) {
    history.replaceState(null, '', '/');
    void game.enter(code);
  }
} catch (e) {
  root.render(
    <main className="broken">
      <h1>This browser cannot draw the hall</h1>
      <p>The game needs WebGL 2. Try a new Chrome, Edge, Firefox or Safari.</p>
      <p className="small">{(e as Error).message.slice(0, 200)}</p>
    </main>,
  );
}
