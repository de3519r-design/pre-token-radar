// compass-1 — the scoring model behind the pre-token radar.
//
// Input: one sealed DefiLlama-style snapshot. Output: a ranked board of
// protocols that could still launch a token, the ones that were left out and
// why, and the live protocols whose prices anchor the valuation. The model
// never hard-codes a protocol name; every number below is computed from the
// snapshot in hand, so pointing the same code at a newer snapshot re-derives
// the whole board from scratch.
//
// Vocabulary used throughout:
//   tokenless — the snapshot shows no market cap, no CoinGecko id and no
//     symbol for the protocol. Wording matters: the claim is about the
//     record, not about the world.
//   candidate — tokenless, and not itself a product of some other asset.
//     Wrappers, staking receipts, bridges and exchange issues are products:
//     their value already trades through the underlying, so ranking them as
//     launches would double-count one asset. They are reported separately,
//     each with its reason, instead of being silently dropped. (The
//     snapshot's own watchlist applies this product test only above its
//     $50M floor; this model applies it at every size.)
//
// A candidate's implied launch value is a product of five terms:
//
//   value = TVL · categoryMultiple · momentum · breadth · seasoning
//
//   categoryMultiple — what one TVL dollar is worth in this category,
//     measured inside the snapshot: take the tokened protocols of the
//     category, form each one's mcap/TVL, keep the median, then shrink that
//     median toward the snapshot-wide median in proportion to how few
//     comparables there are, and clamp the result into [0.02, 2.50].
//   momentum — the 7-day TVL move, first clamped into [-50, +100] percent,
//     then applied as 1 + 0.35 · move/100 (so the factor lives in
//     [0.825, 1.35]). A missing reading is treated as a flat week.
//   breadth — 1 plus 0.03 for every chain after the first, at most ten
//     extra chains: wider distribution means more communities in line for
//     a launch.
//   seasoning — from 0.85 up to 1.15 across the first four years after
//     listing: TVL that stayed for years with no token is demand a launch
//     can price; a protocol listed last week has not shown that yet. When
//     no listing date is recorded the model assumes one year.
//
// Farm plans are assembled per protocol from its own fields — category,
// first chain, size band, age — never from a per-name lookup table.

import { daySpan, round4, usd } from './format.ts';

/** One protocol entry, carrying the ten fields the sealed snapshot uses. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The snapshot document as a whole. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** Tunable constants of the model; the dashboard prints these on its method view. */
export interface ModelConstants {
  shrink_k: number;
  multiple_floor: number;
  multiple_cap: number;
  growth_floor_pct: number;
  growth_cap_pct: number;
  momentum_weight: number;
  breadth_per_chain: number;
  breadth_max_extra: number;
  seasoning_base: number;
  seasoning_range: number;
  seasoning_days: number;
  unknown_age_days: number;
}

export const MODEL: ModelConstants = {
  shrink_k: 6,
  multiple_floor: 0.02,
  multiple_cap: 2.5,
  growth_floor_pct: -50,
  growth_cap_pct: 100,
  momentum_weight: 0.35,
  breadth_per_chain: 0.03,
  breadth_max_extra: 10,
  seasoning_base: 0.85,
  seasoning_range: 0.3,
  seasoning_days: 1460,
  unknown_age_days: 365,
};

/** Version tag stamped on the board and shown across the dashboard. */
export const MODEL_VERSION = 'compass-1';

/** How many already-live protocols the comparables view lists, largest first. */
export const LIVE_ROWS = 24;

/** A single farm-plan step before it is flattened to one string. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** A ranked candidate, as written to board.json. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    category_multiple: number;
    comparables: number;
    growth_pct: number;
    momentum_multiplier: number;
    breadth_multiplier: number;
    seasoning_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The slimmer per-row shape the dashboard works with; the sandbox re-derives values from these parts. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  multiple: number;
  comparables: number;
  growth_pct: number;
  momentum: number;
  breadth: number;
  seasoning: number;
  watchlist: boolean;
}

/** A tokenless protocol the product test leaves off the board, with its reason. */
export interface AsideRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  reason: string;
}

/** An already-trading protocol; the board quotes the market's value for it, not the model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  ratio: number | null;
}

/** One category's measured pricing: sample size, raw median ratio, and the shrunk multiple actually used. */
export interface CategoryMultiple {
  category: string;
  comparables: number;
  median_ratio: number | null;
  multiple: number;
}

/** The full payload the dashboard renders from. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  scanned: number;
  watchlist_size: number;
  board_size: number;
  aside_size: number;
  live_size: number;
  global_median_ratio: number;
  total_implied_usd: number;
  rows: RadarRow[];
  aside: AsideRow[];
  live: LiveRow[];
  categories: CategoryMultiple[];
}

/** Raised when the input document is not a snapshot this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// A number the caller can trust: the value itself when finite, else the fallback.
function numOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clampTo(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

// Median of a non-empty list: the middle element, or the mean of the middle pair.
function midValue(values: number[]): number {
  const ordered = values.slice().sort((x, y) => x - y);
  const half = Math.floor(ordered.length / 2);
  if (ordered.length % 2 === 1) return ordered[half]!;
  return (ordered[half - 1]! + ordered[half]!) / 2;
}

/** Whole days between a listing date and the snapshot date; null when a date is missing or unreadable. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const end = Date.parse(asOf + 'T00:00:00Z');
  const start = Date.parse(listedAt + 'T00:00:00Z');
  if (!Number.isFinite(end) || !Number.isFinite(start)) return null;
  const days = Math.floor((end - start) / MS_PER_DAY);
  return days < 0 ? 0 : days;
}

/** True when the record shows no token at all: no cap, no Gecko id, no symbol. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

// Categories whose protocols are claims on another asset rather than launches.
const PRODUCT_CATEGORIES: ReadonlySet<string> = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

// A trailing release tag (V2, v1.5, 2.0) marks one pool of a larger protocol.
const RELEASE_SUFFIX = /(?:\sV\d+(?:\.\d+)?|\sv\d+(?:\.\d+)?|\s\d+\.\d+)$/;

// Whole words in a name that announce a wrapped or staked claim.
const CLAIM_WORD = /\b(?:wrapped|staked|staking)\b/i;

// Names opening with an exchange's brand belong to that exchange's product line.
const EXCHANGE_NAMES = ['binance', 'coinbase', 'kraken', 'okx', 'bybit', 'bitstamp', 'gemini', 'kucoin', 'bitget', 'huobi', 'gate'];
const EXCHANGE_PREFIX = new RegExp('^(?:' + EXCHANGE_NAMES.join('|') + ')\\b', 'i');

/**
 * The product test. Returns the reason a tokenless protocol is not a launch
 * candidate, or null when it is one. Mirrors the test behind the snapshot's
 * watchlist, but applied at every TVL rather than only above the floor.
 */
export function asideReason(p: SnapshotProtocol): string | null {
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) {
    return 'A ' + p.category + ' product: it holds, stakes or carries another asset, so that asset is where its value already trades.';
  }
  if (RELEASE_SUFFIX.test(p.name)) {
    return 'A versioned pool: the name closes with a release tag, which marks it as one pool inside another protocol.';
  }
  if (CLAIM_WORD.test(p.name)) {
    return 'A wrapped or staked claim: the name itself says the asset stands for another asset held elsewhere.';
  }
  if (EXCHANGE_PREFIX.test(p.name)) {
    return 'An exchange product: the name opens with an exchange brand, so a token call would be the exchange\u2019s to make, not a launch.';
  }
  return null;
}

/**
 * Measure every category's multiple from the snapshot's tokened protocols.
 * A protocol contributes its mcap/TVL when it trades (not tokenless) and both
 * figures are positive. Each category median is shrunk toward the global
 * median with weight shrink_k, then clamped; the returned global median is
 * the rounded figure the fallback path and the dashboard both quote.
 */
export function categoryMultiples(snapshot: Snapshot, model: ModelConstants = MODEL): { table: CategoryMultiple[]; globalMedian: number; byCategory: Map<string, CategoryMultiple> } {
  const perCategory = new Map<string, number[]>();
  const everyRatio: number[] = [];
  for (const p of snapshot.protocols) {
    if (isPreToken(p)) continue;
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    everyRatio.push(ratio);
    const bucket = p.category === null ? '(uncategorised)' : p.category;
    const existing = perCategory.get(bucket);
    if (existing === undefined) perCategory.set(bucket, [ratio]);
    else existing.push(ratio);
  }
  const globalRaw = everyRatio.length === 0 ? 0.2 : midValue(everyRatio);
  const table: CategoryMultiple[] = [];
  const byCategory = new Map<string, CategoryMultiple>();
  for (const [category, ratios] of perCategory) {
    const med = midValue(ratios);
    const blended = (ratios.length * med + model.shrink_k * globalRaw) / (ratios.length + model.shrink_k);
    const entry: CategoryMultiple = {
      category,
      comparables: ratios.length,
      median_ratio: round4(med),
      multiple: round4(clampTo(blended, model.multiple_floor, model.multiple_cap)),
    };
    table.push(entry);
    byCategory.set(category, entry);
  }
  table.sort((x, y) => y.comparables - x.comparables || (x.category < y.category ? -1 : 1));
  return { table, globalMedian: round4(globalRaw), byCategory };
}

// The multiple a single protocol is priced with, plus how many comparables back it.
// A category absent from the table (or none recorded) falls back to the global median.
function lookupMultiple(
  p: SnapshotProtocol,
  cats: { globalMedian: number; byCategory: Map<string, CategoryMultiple> },
  model: ModelConstants,
): { multiple: number; comparables: number } {
  const hit = p.category === null ? undefined : cats.byCategory.get(p.category);
  if (hit !== undefined) return { multiple: hit.multiple, comparables: hit.comparables };
  return { multiple: clampTo(cats.globalMedian, model.multiple_floor, model.multiple_cap), comparables: 0 };
}

/** Break one protocol's valuation into its five terms under the given model. */
export function impliedValue(
  p: SnapshotProtocol,
  asOf: string,
  cats: { globalMedian: number; byCategory: Map<string, CategoryMultiple> },
  model: ModelConstants,
): { implied: number; multiple: number; comparables: number; growthPct: number; momentum: number; breadth: number; seasoning: number; age: number | null } {
  const age = ageDays(asOf, p.listed_at);
  const priced = lookupMultiple(p, cats, model);
  const growthPct = clampTo(numOr(p.change_7d, 0), model.growth_floor_pct, model.growth_cap_pct);
  const momentum = 1 + (growthPct / 100) * model.momentum_weight;
  const extraChains = clampTo(p.chains.length - 1, 0, model.breadth_max_extra);
  const breadth = 1 + model.breadth_per_chain * extraChains;
  const effectiveAge = age === null ? model.unknown_age_days : age;
  const seasonedFraction = clampTo(effectiveAge, 0, model.seasoning_days) / model.seasoning_days;
  const seasoning = model.seasoning_base + seasonedFraction * model.seasoning_range;
  const implied = Math.max(1, Math.round(p.tvl_usd * priced.multiple * momentum * breadth * seasoning));
  return { implied, multiple: priced.multiple, comparables: priced.comparables, growthPct, momentum, breadth, seasoning, age };
}

/** Score every candidate and order the board: implied value descending, slug ascending on ties. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const cats = categoryMultiples(snapshot, model);
  const scored: { p: SnapshotProtocol; v: ReturnType<typeof impliedValue> }[] = [];
  for (const p of snapshot.protocols) {
    if (!isPreToken(p) || asideReason(p) !== null) continue;
    scored.push({ p, v: impliedValue(p, snapshot.as_of, cats, model) });
  }
  scored.sort((x, y) => {
    if (y.v.implied !== x.v.implied) return y.v.implied - x.v.implied;
    return x.p.slug < y.p.slug ? -1 : x.p.slug > y.p.slug ? 1 : 0;
  });
  const rows: BoardRow[] = [];
  scored.forEach((s, i) => {
    rows.push({
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      mcap_usd: s.p.mcap_usd,
      listed_at: s.p.listed_at,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      token_status: 'pre-token',
      age_days: s.v.age,
      implied_value_usd: s.v.implied,
      model: {
        category_multiple: s.v.multiple,
        comparables: s.v.comparables,
        growth_pct: s.v.growthPct,
        momentum_multiplier: round4(s.v.momentum),
        breadth_multiplier: round4(s.v.breadth),
        seasoning_multiplier: round4(s.v.seasoning),
        age_days: s.v.age,
      },
      farm_steps: farmSteps(s.p, s.v.age).map(stepText),
    });
  });
  return rows;
}

/** The set-aside list: every tokenless product the test rejects, largest TVL first, reason attached. */
export function buildAside(snapshot: Snapshot): AsideRow[] {
  const kept: { p: SnapshotProtocol; reason: string }[] = [];
  for (const p of snapshot.protocols) {
    if (!isPreToken(p)) continue;
    const reason = asideReason(p);
    if (reason !== null) kept.push({ p, reason });
  }
  kept.sort((x, y) => y.p.tvl_usd - x.p.tvl_usd || (x.p.slug < y.p.slug ? -1 : x.p.slug > y.p.slug ? 1 : 0));
  return kept.map((x) => ({
    slug: x.p.slug,
    name: x.p.name,
    category: x.p.category,
    chains: x.p.chains,
    tvl_usd: x.p.tvl_usd,
    change_7d: x.p.change_7d,
    reason: x.reason,
  }));
}

/** Flatten a step to its board string — action, then cost, then time — held inside the gate's 20..600 chars. */
export function stepText(step: FarmStep): string {
  let joined = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
  if (joined.length > 600) joined = joined.slice(0, 596) + '...';
  if (joined.length < 20) joined += ' Stay active and review the position each week.';
  return joined;
}

// Where a protocol's activity is centred: its first listed chain, else a neutral phrase.
function firstChain(p: SnapshotProtocol): string {
  return p.chains.length === 0 ? 'its main chain' : p.chains[0]!;
}

// Working-capital band for one farm position, stepped by the protocol's own TVL.
function stakeBand(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 300;
  if (p.tvl_usd >= 1_000_000_000) return 200;
  if (p.tvl_usd >= 250_000_000) return 120;
  if (p.tvl_usd >= 50_000_000) return 75;
  return 40;
}

// Days a position should stay open: younger protocols get the longer qualifying window.
function holdWindow(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 540) return 45;
  return 30;
}

// The headline action a category calls for, phrased as one instruction a farmer can act on.
function coreAction(p: SnapshotProtocol, capital: number, chain: string): string {
  const cat = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (cat.includes('lend') || cat.includes('cdp') || cat.includes('collateral')) {
    return 'Park ' + usd(capital) + ' of a blue-chip stablecoin as collateral inside ' + name + ' on ' + chain + ', then draw a modest borrow against it so the wallet shows up on both sides of the book.';
  }
  if (cat.includes('dex') || cat.includes('liquidity')) {
    return 'Seed ' + usd(capital) + ' into the deepest ' + name + ' pool on ' + chain + ', choosing a pair you are happy to hold, and keep the range position open.';
  }
  if (cat.includes('deriv') || cat.includes('perpetual')) {
    return 'Post ' + usd(capital) + ' of margin on ' + name + ' and build volume slowly with small hedged trades each week instead of one big directional punt.';
  }
  if (cat.includes('yield') || cat.includes('farm')) {
    return 'Place ' + usd(capital) + ' in the flagship ' + name + ' vault on ' + chain + ' and leave the shares sitting there so the balance history compounds.';
  }
  if (cat.includes('curator') || cat.includes('allocator') || cat.includes('indexes')) {
    return 'Route ' + usd(capital) + ' through a ' + name + ' vault or index on ' + chain + ' and hold while it rebalances around you.';
  }
  if (cat.includes('rwa')) {
    return 'Complete onboarding with ' + name + ' on ' + chain + ', acquire ' + usd(capital) + ' of its real-world-asset token, and hold it beyond the first distribution date.';
  }
  if (cat.includes('stable')) {
    return 'Mint or deposit ' + usd(capital) + ' of the stable asset via ' + name + ' on ' + chain + ', then put it to work in one pool or payment.';
  }
  if (cat.includes('prediction')) {
    return 'Fund ' + usd(capital) + ' on ' + name + ' and spread it as small positions across several markets rather than staking it all on one outcome.';
  }
  if (cat.includes('insurance')) {
    return 'Take out ' + usd(capital) + ' of cover from ' + name + ' on ' + chain + ' over an asset you genuinely hold, and let the policy run to expiry.';
  }
  if (cat.includes('payment') || cat.includes('card')) {
    return 'Push ' + usd(capital) + ' of genuine spending or transfers through ' + name + ' over the month, at the rhythm of a normal customer.';
  }
  if (cat.includes('chain')) {
    return 'Bridge ' + usd(capital) + ' over to ' + chain + ' and use a handful of native ' + name + ' ecosystem apps, so the wallet history is real chain activity.';
  }
  return 'Deposit ' + usd(capital) + ' of a blue-chip stablecoin into ' + name + ' on ' + chain + ' through its main interface and keep the position open.';
}

/**
 * Six steps per protocol, generated from its record: wallet hygiene first, the
 * category's core action second, then cadence, holding window, claim safety
 * and record keeping. Capital, gas and holding days all scale off the record.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = firstChain(p);
  const capital = stakeBand(p);
  const hold = holdWindow(age);
  const gas = capital >= 200 ? 10 : capital >= 100 ? 6 : 3;
  const steps: FarmStep[] = [];
  steps.push({
    text: 'Set up one fresh wallet used only for ' + p.name + ', fund it from your main wallet, and keep its recovery phrase on paper offline — never in a screenshot or a synced note.',
    cost: 'nothing beyond the funding transfer',
    time: '10 minutes',
  });
  steps.push({
    text: coreAction(p, capital, chain),
    cost: usd(capital) + ' of working capital plus about ' + usd(gas) + ' of gas',
    time: '20 minutes to set up',
  });
  steps.push({
    text: 'Come back every week for one small qualifying action — a deposit, a swap, a borrow or a vote — so the wallet looks like a returning user rather than a drive-by.',
    cost: 'roughly $2 of gas per week',
    time: '10 minutes a week',
  });
  steps.push({
    text: 'Leave the position untouched for at least ' + daySpan(hold) + ', across several weekly snapshots, before deciding whether the farm still deserves its capital.',
    cost: 'the ' + usd(capital) + ' stays locked in for the window',
    time: daySpan(hold),
  });
  steps.push({
    text: 'Reach the ' + p.name + ' points, rewards or governance page only from its official site or verified social profile; fake claim pages are the most cloned pages in crypto.',
    cost: 'free to look, and never a fee to claim',
    time: '10 minutes',
  });
  steps.push({
    text: 'Keep a plain farm diary — every transaction hash, date and balance — and review monthly, exiting if the protocol\u2019s TVL slides four weeks running.',
    cost: 'nothing but the diary itself',
    time: '5 minutes a week',
  });
  return steps;
}

/** Already-live protocols by market cap (exchange issues excluded): the comparables behind the multiples. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  const trading = snapshot.protocols.filter((p) => !isPreToken(p) && p.category !== 'CEX');
  trading.sort((x, y) => (y.mcap_usd ?? 0) - (x.mcap_usd ?? 0) || y.tvl_usd - x.tvl_usd);
  return trading.slice(0, LIVE_ROWS).map((p) => ({
    slug: p.slug,
    name: p.name,
    category: p.category,
    chains: p.chains,
    tvl_usd: p.tvl_usd,
    mcap_usd: p.mcap_usd,
    change_7d: p.change_7d,
    ratio: p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
  }));
}

/** Compress a board row into the dashboard's row shape, flagging watchlist membership. */
export function radarRow(row: BoardRow, watchlist: Set<string>): RadarRow {
  const out: RadarRow = {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    multiple: row.model.category_multiple,
    comparables: row.model.comparables,
    growth_pct: row.model.growth_pct,
    momentum: row.model.momentum_multiplier,
    breadth: row.model.breadth_multiplier,
    seasoning: row.model.seasoning_multiplier,
    watchlist: watchlist.has(row.slug),
  };
  return out;
}

/** Assemble everything the dashboard needs — board, set-asides, comparables, category table — from one snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const aside = buildAside(snapshot);
  const live = liveRows(snapshot);
  const cats = categoryMultiples(snapshot, model);
  const watchlist = new Set<string>(snapshot.watchlist);
  let total = 0;
  for (const r of board) total += r.implied_value_usd;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    scanned: snapshot.protocols.length,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    aside_size: aside.length,
    live_size: live.length,
    global_median_ratio: cats.globalMedian,
    total_implied_usd: total,
    rows: board.map((r) => radarRow(r, watchlist)),
    aside,
    live,
    categories: cats.table,
  };
  return { board, radar };
}

/** Parse and validate a snapshot document; anything off-shape is refused with a SnapshotError. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('the snapshot is not valid JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new SnapshotError('the snapshot is not a JSON object');
  }
  const doc = raw as Record<string, unknown>;
  if (typeof doc.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(doc.as_of)) {
    throw new SnapshotError('the snapshot carries no as_of date');
  }
  if (typeof doc.source !== 'string') throw new SnapshotError('the snapshot carries no source');
  if (typeof doc.floor_usd !== 'number' || !Number.isSafeInteger(doc.floor_usd) || doc.floor_usd <= 0) {
    throw new SnapshotError('the snapshot carries no floor_usd');
  }
  if (!Array.isArray(doc.protocols)) throw new SnapshotError('the snapshot carries no protocols array');
  if (!Array.isArray(doc.watchlist) || doc.watchlist.some((s) => typeof s !== 'string')) {
    throw new SnapshotError('the snapshot watchlist is not a list of slugs');
  }
  const protocols: SnapshotProtocol[] = doc.protocols.map((entry, i) => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new SnapshotError('protocol entry ' + i + ' is not an object');
    }
    const p = entry as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError('protocol entry ' + i + ' is missing its slug, name or TVL');
    }
    const chains: string[] = [];
    if (Array.isArray(p.chains)) {
      for (const c of p.chains) if (typeof c === 'string') chains.push(c);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains,
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: doc.as_of,
    source: doc.source,
    floor_usd: doc.floor_usd,
    protocols,
    watchlist: doc.watchlist as string[],
  };
}

/** Gate check: returns the first reason this board is unacceptable, or null when it passes. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) {
    return 'board size ' + board.length + ' sits outside the allowed 100..4000';
  }
  const seen = new Set<string>();
  for (const r of board) {
    if (seen.has(r.slug)) return 'the board lists ' + r.slug + ' twice';
    seen.add(r.slug);
  }
  const absent = snapshot.watchlist.filter((s) => !seen.has(s));
  if (absent.length > 0) {
    return 'the board omits ' + absent.length + ' watchlist slug(s): ' + absent.slice(0, 5).join(', ');
  }
  const ranksInOrder = board.map((r) => r.rank).sort((x, y) => x - y);
  for (let i = 0; i < ranksInOrder.length; i++) {
    if (ranksInOrder[i] !== i + 1) return 'rank position ' + (i + 1) + ' holds rank ' + ranksInOrder[i];
  }
  for (let i = 1; i < board.length; i++) {
    if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) {
      return 'row ' + (i + 1) + ' is worth more than row ' + i + ' above it';
    }
  }
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return 'every row carries the same implied value, so the board ranks nothing';
  }
  for (const r of board) {
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) {
      return r.slug + ' carries ' + r.farm_steps.length + ' farm steps';
    }
    for (const s of r.farm_steps) {
      const len = s.trim().length;
      if (len < 20 || len > 600) return r.slug + ' has a farm step of ' + len + ' characters';
    }
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000) {
      return r.slug + ' has an implied value of ' + r.implied_value_usd;
    }
  }
  return null;
}

/** Serialise the dashboard payload as the data.js script the page loads. */
export function dataScript(radar: RadarData): string {
  return 'window.RADAR=' + JSON.stringify(radar) + ';\n';
}
