import { hashString, mulberry32, randRange, randInt, pick, chance } from './prng';

describe('prng deterministic utilities', () => {
  test('mulberry32 produces identical sequences for the same seed', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const seqA = Array.from({ length: 10 }, () => a());
    const seqB = Array.from({ length: 10 }, () => b());

    expect(seqA).toEqual(seqB);
    seqA.forEach((n) => {
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(1);
    });
  });

  test('mulberry32 produces distinct sequences for different seeds', () => {
    const a = mulberry32(101);
    const b = mulberry32(102);
    expect(a()).not.toEqual(b());
  });

  test('hashString is deterministic and sensitive to input', () => {
    expect(hashString('The ultimate guide to clipping')).toBe(
      hashString('The ultimate guide to clipping')
    );
    expect(hashString('title-a')).not.toBe(hashString('title-b'));
  });

  test('randRange, randInt, pick, and chance stay within bounds', () => {
    const rng = mulberry32(777);
    for (let i = 0; i < 30; i++) {
      const f = randRange(rng, 10, 20);
      expect(f).toBeGreaterThanOrEqual(10);
      expect(f).toBeLessThanOrEqual(20);

      const n = randInt(rng, 1, 5);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(5);

      expect(['a', 'b', 'c']).toContain(pick(rng, ['a', 'b', 'c']));
      expect(typeof chance(rng, 0.5)).toBe('boolean');
    }
  });
});
