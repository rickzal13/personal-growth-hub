import { describe, expect, it } from 'vitest';
import { shuffleMcqOptions, stripOptionLetterPrefix } from './mcq';

describe('shuffleMcqOptions', () => {
  it('preserves the exact winning option text after shuffling', () => {
    const options = ['Wrong 0', 'Winning Answer', 'Wrong 2', 'Wrong 3'];
    // Deterministic rng sequence
    const values = [0.2, 0.7, 0.1];
    let idx = 0;
    const result = shuffleMcqOptions(options, 1, () => values[idx++ % values.length]);

    expect(result.options).toHaveLength(4);
    expect(result.options[result.correctOptionIndex]).toBe('Winning Answer');
    expect(new Set(result.options)).toEqual(new Set(options));
  });

  it('can place the winning option at any index A/B/C/D', () => {
    const options = ['A0', 'B1', 'C2', 'D3'];
    const seenIndices = new Set<number>();
    for (let s = 0; s < 100; s += 1) {
      let seed = s + 1;
      const lcg = () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
      };
      const res = shuffleMcqOptions(options, 1, lcg);
      expect(res.options[res.correctOptionIndex]).toBe('B1');
      seenIndices.add(res.correctOptionIndex);
    }
    expect(seenIndices).toEqual(new Set([0, 1, 2, 3]));
  });
});

describe('stripOptionLetterPrefix', () => {
  it('removes leading letter prefixes cleanly', () => {
    expect(stripOptionLetterPrefix('Correct: B. Use compareTo().')).toBe(
      'Use compareTo().'
    );
    expect(
      stripOptionLetterPrefix('Correct answer: C - Unbuffered channels block.')
    ).toBe('Unbuffered channels block.');
    expect(stripOptionLetterPrefix('Always add an index.')).toBe(
      'Always add an index.'
    );
  });
});
