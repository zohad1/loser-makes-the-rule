# Design

## The idea in one breath

Twenty seconds of dodgeball. Whoever goes out first writes the next rule for everybody, as a sentence: **when somebody jumps, a ball falls on them.** The rules stay on the wall and add up, and rules set off other rules.

## The place

A school sports hall after closing time. The balls have grown arms and legs and play against each other. This gives a reason for the lamps, the lines on the floor, the whistle and the paper on the wall, and it gives characters that differ by silhouette, pattern and roughness even when they are 75 pixels high.

## A match

| Part | Time | What happens |
| --- | --- | --- |
| Ready | 1.5 s | Everybody drops in. New rule is read out |
| Fight | 20 s | Three hearts. Throw, catch, shove |
| Overtime | up to 14 s | Balls rain, so that a round always ends |
| New rule | 12 s at most | The first one out starts writing while the others still fight |

First to five points wins. The loser is the first one out, so there is no waiting for the person who would wait longest.

## Three decisions on every second

1. **Throw or keep.** A full charge flies almost twice as fast, but you stand out.
2. **Catch or dodge.** A catch hurts the thrower instead, as in real dodgeball. A missed catch leaves you open.
3. **Rule or tear.** The loser may also tear one rule off the wall.

## The rule grammar

`WHEN` (15) x `THEN` (26) gives 390 sentences, and 12 house rules change the whole hall. At most six hang on the wall. Each rule can go off for a player only twice a second, and a chain ends after three links.

## Movement

Taken from [Celeste and Forgiveness](https://maddymakesgames.com/articles/celeste_and_forgiveness/index.html): coyote time, jump buffering, half gravity at the top of a held jump, corner correction and a wide wall jump.

## Seeing what matters

After [How to Reduce Visual Confusion](https://gamedeveloper.com/design/how-to-reduce-visual-confusion-in-your-game):

- Players and live balls have the highest contrast. The hall behind them stays in a narrow range of values.
- A live ball glows in the color of its thrower and lights up its surroundings.
- Everything that can hurt has a light of its own. Nothing else that moves has one.

## Interface

| Taken from | What |
| --- | --- |
| [Boomerang Fu](https://www.boomerangfu.com) | Characters bigger than the menu, a thick outline around everything you can press |
| [Untitled Goose Game](https://goose.game) | One road sign and one typeface carry the whole identity |
| [Smash Karts](https://smashkarts.io) | From the link to the first round in two clicks |
| [skribbl.io](https://skribbl.io) | A room is a link. No account |
| [Ultimate Chicken Horse](https://www.cleverendeavourgames.com/ultimate-chicken-horse) | The choice between two rounds is a game of its own |
