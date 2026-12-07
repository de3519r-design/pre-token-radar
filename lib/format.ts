// format.ts — the compass-1 model's single home for turning numbers into
// the strings and precisions the board publishes.
//
// The model computes in full floating point, but everything it hands to a
// reader — a factor on the board, a dollar figure inside a farm plan, a
// holding window — passes through here first. Keeping those renderings in
// one small module means the board, the farm plans and the dashboard data
// can never drift into two different ideas of how a number is written.

/**
 * The board's storage precision for factors: four decimal places.
 * Multiples, momentum, breadth and seasoning are all kept at this grain,
 * so a factor printed from the board and the same factor recomputed from
 * the snapshot agree digit for digit.
 */
export function round4(value: number): number {
  const scaled = Math.round(value * 1e4);
  return scaled / 1e4;
}

/**
 * A whole-dollar amount with its currency mark, the way farm plans quote
 * working capital and gas: 300 becomes "$300". Amounts in this model are
 * always whole dollars, so no cents and no grouping separators appear.
 */
export function usd(amount: number): string {
  return '$' + amount;
}

/**
 * A span of days written as a reader would say it: 45 becomes "45 days".
 * Holding windows and ages are quoted through here so the board and the
 * plans phrase durations the same way everywhere.
 */
export function daySpan(days: number): string {
  return days + ' days';
}
