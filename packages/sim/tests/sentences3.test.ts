import { test } from 'vitest';
import { sentences } from './sentences.ts';

// Three files, so that three processor cores share the 390 sentences.
test('sentences work, also when they set each other off, part 3', () => sentences(2));
