/**
 * A clock that tests can move forward.
 *
 * The alert rate limit counts per minute and lives as long as the process, so
 * all test files share it, in an order that differs between systems. The clock
 * therefore only ever moves forward and is never reset. It is not a spy, because
 * Bun undoes spies after each test file.
 */

let offset = 0;
const realNow = Date.now;
Date.now = () => realNow() + offset;

/** Moves on far enough that the rate limit starts counting anew. */
export function skipRateLimitWindow(): void {
  offset += 120_000;
}
