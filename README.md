# Loser Makes the Rule

**Dodgeball for 1 to 4 players, in the browser.** Twenty seconds, three hearts. Whoever goes out first writes the next rule for everybody: *when somebody jumps, the lights go out.* The rules stay on the wall, and rules set off other rules.

[![CI](https://github.com/zohad1/loser-makes-the-rule/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/zohad1/loser-makes-the-rule/actions/workflows/ci.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-ff4d2e)](LICENSE)

![The title in strips of court tape over a school sports hall, where balls with arms and legs play dodgeball](docs/images/title.webp)

**[Play it](https://loser-makes-the-rule.vercel.app)** in Chrome or Edge. To play together, press **Invite friends** and send the link.

## A round

1. **Throw balls.** Hold longer, and the ball flies faster. Three hits and you are out.
2. **Catch balls.** Press just before it hits you. Then the thrower loses a heart.
3. **Lose, and make the rule.** Pick a *when* and a *then*, take a house rule, or tear one off the wall. You write while the others still fight.
4. **Win a round, get a point.** The first one to five wins. By then up to six rules hang on the wall.

| The loser writes while the others fight | *When somebody catches a ball, the lights go out* |
| --- | --- |
| ![A sheet of squared paper with three whens and three thens over a swimming pool](docs/images/writer.webp) | ![A dark roof at night, lit only by burning balls and neon](docs/images/dark.webp) |
| ***When somebody jumps, it goes bang*** | **The lobby is a gym bench** |
| ![An explosion in a school canteen while a paper on the wall flashes](docs/images/bang.webp) | ![Four balls with different hats on a bench, with cards for body, hat and ability](docs/images/lobby.webp) |

## What is in it

- **390 sentences and 12 house rules.** 15 triggers times 26 effects. Every one is tested by computer players.
- **Four places**: sports hall, swimming pool, roof, school canteen. Each has its own hazards and light.
- **Alone, together, or both.** Friends come in with a link. Two can share a keyboard, more with gamepads. Computers fill the rest, in three grades.
- **10 bodies, hats and 5 abilities** that you unlock with levels. They stay in the storage of your browser.
- **Rule of the day.** The same extra rule for everybody in the world.
- **Voice chat** between friends, from browser to browser.
- **Keyboard and mouse, half a keyboard, gamepad with rumble, or touch.**

## How it is drawn

No picture, model or sound was downloaded, and there is no game engine. Code draws and plays all of it, and the game is a download of about 0.4 MB.

| | |
| --- | --- |
| Shapes | Procedural instancing of signed distance fields. All bodies, balls and platforms are one draw call |
| Materials | G-buffer with albedo, normal map, roughness and metalness. Parquet, tiles, brick, cloth and leather from procedural noise |
| Global illumination | Radiance cascades over a distance field from jump flooding. Every glowing ball lights the hall and casts soft shadows |
| Post | HDR, emissive bloom, volumetric haze, ACES tone mapping, color grading, chromatic aberration on hits, vignette, film grain |
| Feel | Squash and stretch, procedural animation, trails, screen shake with a calm setting |
| Sound | Synthesised effects, a convolution reverb of a sports hall, and music that gets one more instrument per rule on the wall |

At 1920 × 1080 without a frame limit, four computer players in the sports hall:

| Graphics chip | Low | Medium | High |
| --- | --- | --- | --- |
| Built into a laptop (AMD Ryzen 9 5900HX) | 307 fps | 132 fps | 63 fps |
| NVIDIA RTX 3070 Laptop | 2059 fps | 798 fps | 433 fps |

## How it stays the same for everybody

The rules of the game are a deterministic simulation at 60 Hz. Only button presses travel. Every browser guesses the presses of the others, and when a guess was wrong it goes back and plays the last ticks again.

| Round trip | Deepest rollback | Typical correction | All traffic of four players |
| --- | --- | --- | --- |
| 60 ms | 5 ticks | 0.13 m | 34 kB/s |
| 120 ms | 9 ticks | 0.22 m | 42 kB/s |
| 200 ms | 14 ticks | 0.30 m | 57 kB/s |

A player is one metre high. The numbers are from a simulated network. The tests go up to 300 ms with 20% of the packets lost.

## Run it

You need Node 22.18 or newer, and a browser with WebGL 2.

```bash
git clone https://github.com/zohad1/loser-makes-the-rule.git
cd loser-makes-the-rule
npm install
npm run dev        # http://localhost:5173
```

Without more, friends can join between tabs of one browser. To play over the internet, copy `.env.example` to `apps/web/.env.local` and fill in a free Supabase project.

| Command | What it does |
| --- | --- |
| `npm test` | Computers play whole matches with every sentence. Also tests the network with delay and lost packets |
| `npm run build && npm run test:e2e` | Plays in Chrome: alone, with friends, with mouse, touch and a gamepad |

`A D` run, `W` or `Space` jump, left mouse button throws, right one catches, `Shift` uses the ability. **How it works** in the game shows the other devices.

## More

- [Architecture](docs/architecture.md)
- [Design notes and references](docs/design.md)
- Decisions: [own renderer](docs/adr/0001-own-renderer-with-radiance-cascades.md), [own physics](docs/adr/0002-own-deterministic-physics.md), [network](docs/adr/0003-rollback-with-one-host.md)

## Limits

- The host decides which presses were in time, and the match ends when the host leaves.
- Some home networks do not allow direct connections. Then the presses go through Supabase, which is slower, and voices do not work for that friend.
- It was played by computers and in automatic tests, not yet by many people on real home networks.
- On a phone the letters are small.
