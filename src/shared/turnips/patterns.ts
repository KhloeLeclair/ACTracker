/**
 * Turnip price pattern metadata for the ACNH stalk market.
 *
 * Pattern indices match the values stored in the save file:
 *   0 = Fluctuating, 1 = LargeSpike, 2 = Decreasing, 3 = SmallSpike
 *
 * The actual prediction algorithm lives in `./predict.ts` — this file only
 * holds the human-facing names and the transition probability matrix used
 * when both current and previous patterns are unknown.
 */

export const PATTERN_NAMES = ['Fluctuating', 'Large spike', 'Decreasing', 'Small spike'] as const
export type PatternIndex = 0 | 1 | 2 | 3

/** Probability of transitioning from previousPattern (row) to current pattern
 *  (col), from the leaked source. Used by predict() when no current pattern
 *  is known but the previous one is. */
export const TRANSITION_MATRIX: number[][] = [
  // → Fluct  LSpike  Decr   SSpike
  [0.20, 0.30, 0.15, 0.35], // from Fluctuating
  [0.50, 0.05, 0.20, 0.25], // from LargeSpike
  [0.25, 0.45, 0.05, 0.25], // from Decreasing
  [0.45, 0.25, 0.15, 0.15], // from SmallSpike
]
