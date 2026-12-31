import { HOUSES, type Rule, THENS, WHENS } from '@loser/sim';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

export const COLORS = ['#ff4d2e', '#2f8dff', '#ffc414', '#2fc46b'];

interface TapeProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: 'yellow' | 'white' | 'red' | 'blue' | 'green' | 'ink';
  big?: boolean;
  first?: boolean;
}
/** A button is a strip of tape. */
export const Tape = ({
  tone = 'white',
  big,
  first,
  className = '',
  children,
  ...more
}: TapeProps) => (
  <button
    type="button"
    className={`tape ${tone} ${big ? 'big' : ''} ${className}`}
    {...(first ? { 'data-first': true } : {})}
    {...more}
  >
    <span>{children}</span>
  </button>
);

export const Paper = ({
  children,
  className = '',
  tone,
  label,
}: {
  children: ReactNode;
  className?: string;
  tone?: string;
  label?: string;
}) => (
  <section
    className={`paper ${className}`}
    style={tone ? ({ '--tape': tone } as never) : undefined}
    aria-label={label}
  >
    {children}
  </section>
);

/** One value with an arrow on each side. */
export function Pick({
  label,
  value,
  onStep,
  lock,
}: {
  label: string;
  value: string;
  onStep: (d: number) => void;
  lock?: string;
}) {
  return (
    <div className="pick">
      <button
        type="button"
        className="arrow"
        aria-label={`${label}: previous`}
        onClick={() => onStep(-1)}
      >
        ‹
      </button>
      <div>
        <small>{label}</small>
        <b>{value}</b>
        {lock && <i>{lock}</i>}
      </div>
      <button
        type="button"
        className="arrow"
        aria-label={`${label}: next`}
        onClick={() => onStep(1)}
      >
        ›
      </button>
    </div>
  );
}
export function Choice<T extends string | number | boolean>({
  label,
  value,
  options,
  onPick,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onPick: (v: T) => void;
}) {
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
      {options.map(([v, text]) => (
        <button type="button" key={String(v)} aria-pressed={v === value} onClick={() => onPick(v)}>
          {text}
        </button>
      ))}
    </fieldset>
  );
}

export function RuleText({ rule }: { rule: Pick_ }) {
  if (rule.house >= 0) {
    const h = HOUSES[rule.house]!;
    return (
      <>
        <b className="notice">{h.title}</b>
        <span className="under">{h.text}</span>
      </>
    );
  }
  return (
    <>
      <span className="when">When {rule.when >= 0 ? WHENS[rule.when]!.text : '…'},</span>
      <span className="what">{rule.what >= 0 ? `${THENS[rule.what]!.text}!` : '…'}</span>
    </>
  );
}
type Pick_ = { [K in 'house' | 'when' | 'what']: Rule[K] };
