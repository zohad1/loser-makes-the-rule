# 3. Rollback, with one friend as the host

**Status:** accepted, December 2026

## The question

A catch has to be pressed a few hundredths of a second before the ball arrives. How do four browsers at home play the same match, without a paid server?

## Options

| | Good | Bad |
| --- | --- | --- |
| Lockstep: wait for all presses | Simple, never wrong | The slowest line slows everybody down |
| Host sends the state, guests interpolate | Common, easy to join late | A guest sees the ball 100 ms late, so catching is a lottery. 16 balls, 60 times a second |
| Rollback, everybody with everybody | No delay for anybody | With 4 players it needs 6 lines, and all have to agree on who left |
| **Rollback, all presses through the host** | No delay for your own player. 3 lines. One judge for late presses, leavers and hashes | A press between two guests takes two hops |

## Decision

- Presses are applied 2 ticks after they are made, and guessed for the others: whatever was held is still held.
- The host closes a tick at the latest 30 ticks later. A sleeping laptop does not stop the others.
- Clocks are aligned by running up to 8% faster or slower.
- "Out", points and the text of a rule are shown only when they can no longer be taken back. Hits and bounces are shown at once.
- WebRTC data channels carry the presses. Supabase Realtime introduces the browsers and takes over where no direct line is possible.

## Results

Four players in a simulated network, and every browser corrected itself to the same state in all runs:

| Round trip | Deepest rollback | Median correction | All traffic |
| --- | --- | --- | --- |
| 60 ms | 5 ticks | 0.13 m | 34 kB/s |
| 120 ms | 9 ticks | 0.22 m | 42 kB/s |
| 200 ms | 14 ticks | 0.30 m | 57 kB/s |

Sending every second tick halves the traffic, but makes the corrections larger. So every tick is sent.

## Consequences

- When the host leaves, the match is over. When a guest leaves, a computer takes the seat.
- The host could cheat. This is a game for friends.
