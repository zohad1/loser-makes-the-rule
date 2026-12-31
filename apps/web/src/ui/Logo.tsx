/** Letters out of strips of court tape: [x0, y0, x1, y1] on a grid of 4 x 6. */
const LETTERS: Record<string, number[][]> = {
  L: [
    [0, 0, 0, 6],
    [0, 6, 3.4, 6],
  ],
  O: [
    [0, 0, 0, 6],
    [3.6, 0, 3.6, 6],
    [0, 0, 3.6, 0],
    [0, 6, 3.6, 6],
  ],
  S: [
    [3.6, 0, 0, 0],
    [0, 0, 0, 3],
    [0, 3, 3.6, 3],
    [3.6, 3, 3.6, 6],
    [3.6, 6, 0, 6],
  ],
  E: [
    [0, 0, 0, 6],
    [0, 0, 3.3, 0],
    [0, 3, 2.8, 3],
    [0, 6, 3.4, 6],
  ],
  R: [
    [0, 0, 0, 6],
    [0, 0, 3.4, 0],
    [3.4, 0, 3.4, 3],
    [0, 3, 3.4, 3],
    [1.3, 3, 3.6, 6],
  ],
  M: [
    [0, 6, 0, 0],
    [0, 0, 2.2, 3.6],
    [2.2, 3.6, 4.4, 0],
    [4.4, 0, 4.4, 6],
  ],
  A: [
    [0, 6, 1.9, 0],
    [1.9, 0, 3.8, 6],
    [0.8, 4, 3, 4],
  ],
  K: [
    [0, 0, 0, 6],
    [3.4, 0, 0.2, 3.2],
    [1, 2.6, 3.6, 6],
  ],
  T: [
    [0, 0, 4, 0],
    [2, 0, 2, 6],
  ],
  H: [
    [0, 0, 0, 6],
    [3.6, 0, 3.6, 6],
    [0, 3, 3.6, 3],
  ],
  U: [
    [0, 0, 0, 6],
    [0, 6, 3.6, 6],
    [3.6, 6, 3.6, 0],
  ],
};
const dice = (seed: number) => {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647 - 0.5;
  };
};
/** A strip with torn ends. */
function strip([x0, y0, x1, y1]: number[], w: number, r: () => number) {
  const len = Math.hypot(x1! - x0!, y1! - y0!);
  const [ux, uy] = [(x1! - x0!) / len, (y1! - y0!) / len];
  const at = (t: number, s: number) =>
    `${(x0! + ux * t - uy * s).toFixed(3)},${(y0! + uy * t + ux * s).toFixed(3)}`;
  const h = w / 2;
  const end = (t: number, dir: number) =>
    [-1, -0.5, 0, 0.5, 1].map((k, i) =>
      at(t + dir * (i % 2 ? 0.02 : 0.16) + r() * 0.12, k * h * dir),
    );
  return [...end(-h * 0.9, -1), ...end(len + h * 0.9, 1)].join(' ');
}
function Word({
  text,
  x,
  y,
  size,
  w,
  colors,
  seed,
}: {
  text: string;
  x: number;
  y: number;
  size: number;
  w: number;
  colors: string[];
  seed: number;
}) {
  const r = dice(seed);
  let at = 0;
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      {[...text].map((c, i) => {
        if (c === ' ') {
          at += 2.6;
          return null;
        }
        const strips = LETTERS[c]!;
        const wide = Math.max(...strips.flatMap((s) => [s[0]!, s[2]!]));
        const g = (
          <g key={i} transform={`translate(${at} ${r() * 0.3}) rotate(${r() * 3})`}>
            {strips.map((s, k) => (
              <polygon
                key={`o${k}`}
                points={strip(s, w + 0.5, dice(seed + i * 9 + k + 1))}
                fill="#17121c"
                stroke="#17121c"
                strokeWidth="0.2"
              />
            ))}
            {strips.map((s, k) => (
              <polygon
                key={k}
                points={strip(s, w, dice(seed + i * 9 + k + 1))}
                fill={colors[i % colors.length]}
                style={{ filter: `brightness(${1 + r() * 0.16})` }}
              />
            ))}
          </g>
        );
        at += wide + w + 0.75;
        return g;
      })}
    </g>
  );
}
export const Logo = () => (
  <svg className="logo" viewBox="0 0 96 32" role="img" aria-label="Loser Makes the Rule">
    <Word
      text="LOSER"
      x={2.6}
      y={3}
      size={2.35}
      w={1.5}
      colors={['#ff4d2e', '#ffc414', '#2f8dff', '#2fc46b', '#ff4d2e']}
      seed={5}
    />
    <Word
      text="MAKES THE RULE"
      x={2.4}
      y={22.6}
      size={1.05}
      w={1.15}
      colors={['#fff6e4']}
      seed={11}
    />
  </svg>
);
