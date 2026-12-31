# Architecture

```mermaid
flowchart LR
  subgraph browser [Every browser]
    web["apps/web<br/>screens, input, sound, scene"]
    net["packages/net<br/>room, session, rollback"]
    sim["packages/sim<br/>rules of the game"]
    render["packages/render<br/>WebGL 2 pipeline"]
    web --> net --> sim
    web --> render
  end
  net <-->|"WebRTC: presses, voices"| other["The other browsers"]
  net <-->|"Supabase Realtime:<br/>introduction, fallback"| other
```

| Package | What it knows | What it does not know |
| --- | --- | --- |
| `sim` | State, 60 ticks a second, rules, computer players, levels | Time, screen, network |
| `net` | Who is there, whose press counts for which tick | What a ball is |
| `render` | Shapes, light, lens | What a player is |
| `web` | Everything a person sees, hears and presses | |

## One frame

1. `Pads` reads mouse, keys, gamepads or fingers into 16 bits per seat.
2. `Session.update` adds ticks for the time that has passed, corrects wrong guesses, and returns the events that happened.
3. `Scene` turns the state between the last two ticks into a list of shapes. `Sound` plays the events.
4. `Stage` draws the shapes.
5. React hears about it only when something changes that a panel shows: a new phase, a second of the clock, a point.

## The pipeline of a picture

| Pass | Size on Medium | Output |
| --- | --- | --- |
| 1. Shapes | full | Albedo, normal with roughness, emission |
| 2. Light grid | small | What blocks light, what gives light, one bounce from the last frame |
| 3. Jump flooding | grid | Distance to the next shape |
| 4. Radiance cascades | grid | Light and its main direction for every place |
| 5. Lighting | full | HDR color with specular light and haze |
| 6. Bloom | half and smaller | Five steps down and up |
| 7. Lens | screen | Grading, aberration, grain, vignette |

The wall behind the arena is drawn once, when a rule is added or the place changes.

## A press on its way

```mermaid
sequenceDiagram
  participant G as Guest
  participant H as Host
  participant O as Other guests
  G->>G: applies the press after 2 ticks
  G->>H: presses of the last ticks
  H->>O: presses of everybody, and up to which tick they are final
  O->>O: goes back to the first wrong guess and plays again
  Note over H: After 30 ticks a missing press counts as "nothing changed"
```

Every 60 ticks the browsers compare a hash of the state. If it differs, the guest asks for a snapshot. The same snapshot lets somebody watch who came late.

## Tests

- `packages/sim/tests`: whole matches by computers, the same bits from the same presses, and all 390 sentences.
- `packages/net/tests`: an invented network with delay, jitter and loss, a sleeping laptop, a spoiled state, and rooms.
- `apps/web/tests/e2e`: eleven tests in Chrome. `SLOW=600` imitates a machine that needs 0.6 seconds per picture.
