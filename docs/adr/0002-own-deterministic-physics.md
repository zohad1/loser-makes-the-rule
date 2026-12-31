# 2. Own deterministic physics

**Status:** accepted, December 2026

## The question

Rollback needs three things from the physics: the same bits on every computer, a cheap copy of the state 60 times a second, and several ticks inside one frame. Which engine can do this?

## Options, measured

Four players and 16 balls on 18 boxes, in Node 24 on a Ryzen 9 5900HX, median and slowest 1% in milliseconds:

| | One step | Save the state | Go back 8 ticks and play them again | Size of the state |
| --- | --- | --- | --- | --- |
| Rapier 2D, deterministic build | 0.029 / 0.341 | 0.063 / 0.427 | 0.780 / 7.541 | 33 kB |
| planck.js | 0.099 / 1.889 | not exact, contacts are lost | | |
| **Own solver for circles and boxes** | 0.034 / 0.284 | 0.001 / 0.008 | 0.301 / 1.753 | 0.8 kB |

## Decision

An own solver. The game only has circles against boxes and circles against circles, and the movement of the players is hand-made anyway: coyote time, wall jumps and corner correction are not physics.

- Only `+ - * /` and `Math.sqrt` are used, because the standard fixes their results to the last bit. Sine and cosine may differ between browsers, so there are 64 directions in a table that is rounded once.
- Random numbers are part of the state.
- The state is plain data. `copy` and `hash` go through all of it.

## Results

The finished game, with rules and computer players, takes 18 microseconds per tick. Computers that get the same presses end whole matches with the same hash.

## Consequences

- Boxes do not turn. Things that swing or roll follow a formula of the tick.
- The state may only hold numbers, flat objects and lists of them. `copy` copies exactly one level deep. A test goes back in time every 50 ticks of a match and compares the hash at the end.
