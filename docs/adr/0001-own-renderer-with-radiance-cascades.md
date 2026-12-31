# 1. An own renderer with radiance cascades

**Status:** accepted, December 2026

## The question

The rules say things like "the lights go out" and "the ball burns". Light is part of the game, so glowing balls must light the hall and cast shadows, for 16 balls at once and on a laptop without a graphics card. What draws the picture?

## Options

| | Good | Bad |
| --- | --- | --- |
| PixiJS or Phaser with sprites | Ready, many examples | Needs drawn or downloaded pictures. Lights are sprites that are added, without shadows |
| three.js | PBR materials are there | Built for 3D. Its lights need a shadow map each |
| **Own WebGL 2 pipeline: shapes as signed distance fields, light by radiance cascades** | The cost does not depend on the number of lights. Sharp at every size. No files | All of it has to be written and measured |

## Decision

- Every part is one instance of a quad. The fragment shader has nine shapes and 22 materials, and writes a G-buffer.
- Light comes from radiance cascades: few rays per place for near light, many per place for far light. The rays walk through a distance field that jump flooding makes from the same shapes.
- Three quality levels change the resolution, the grid and the number of cascades. "Automatic" measures frame times.

## Results

1920 × 1080: 63 fps on High and 132 on Medium on the chip inside an AMD Ryzen 9 5900HX. 433 and 798 on an RTX 3070 Laptop.

The first version froze the page for 8 seconds at the first visit, because the compiler wrote about sixty copies of the noise function into one shader, twice. Now the noise comes from a texture, and the pass for the light grid has a shader without materials. The programs compile side by side behind a loading screen, and the same visit takes about 1.7 seconds.

## Consequences

- Things that are thinner than a cell of the light grid let some light through.
- A lost WebGL context needs a reload. The game says so.
