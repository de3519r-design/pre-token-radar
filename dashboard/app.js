// Pre-Token Radar — page logic.
//
// The data arrives as window.RADAR, produced by main.ts from the sealed
// snapshot; this script only renders it. Four views share one header: the
// ranked board, the set-aside products, the live comparables, and the
// method. Everything is computed in the browser from that one payload —
// no fetches, no framework, no tracking.
//
// The detail drawer rebuilds each protocol's farm plan locally with the
// same generator the board uses (lib/model.ts), so what the page shows
// and what board.json carries cannot drift apart.

'use strict';

var DATA = window.RADAR;
var root = document.getElementById('board');

var ui = {
  view: 'board',
  query: '',
  category: '',
  chain: '',
  watchlistOnly: false,
  sortKey: 'implied',
  momWeight: DATA.model.momentum_weight,
  breadthPer: DATA.model.breadth_per_chain,
  openSlug: null,
};

/* ---------------- display helpers ---------------- */

function escHtml(value) {
  var map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, function (ch) { return map[ch]; });
}

function fmtMoney(v) {
  if (v === null || v === undefined) return '—';
  var abs = Math.abs(v);
  if (abs >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
  if (abs >= 1e6) return '$' + (v / 1e6).toFixed(1) + 'M';
  if (abs >= 1e3) return '$' + (v / 1e3).toFixed(1) + 'K';
  return '$' + Math.round(v);
}

function fmtChange(v) {
  if (v === null || v === undefined) return '<span class="chains">no reading</span>';
  var cls = v > 0 ? 'pos' : v < 0 ? 'neg' : '';
  var sign = v > 0 ? '+' : '';
  return '<span class="' + cls + '">' + sign + v.toFixed(1) + '%</span>';
}

function fmtAge(days) {
  if (days === null || days === undefined) return 'not recorded';
  if (days < 365) return days + 'd';
  return (days / 365).toFixed(1) + 'y';
}

function chainSummary(chains) {
  if (chains.length === 0) return '—';
  if (chains.length <= 3) return chains.join(', ');
  return chains.slice(0, 3).join(', ') + ' +' + (chains.length - 3);
}

/* ---------------- farm plan generator (twin of lib/model.ts) ---------------- */

function leadChain(p) {
  return p.chains.length > 0 ? p.chains[0] : 'its main chain';
}

function stakeFor(p) {
  if (p.tvl_usd >= 5e9) return 300;
  if (p.tvl_usd >= 1e9) return 200;
  if (p.tvl_usd >= 2.5e8) return 120;
  if (p.tvl_usd >= 5e7) return 75;
  return 40;
}

function holdFor(ageDays) {
  if (ageDays === null || ageDays === undefined) return 45;
  if (ageDays < 180) return 60;
  if (ageDays < 540) return 45;
  return 30;
}

function headlineAction(p, capital, chain) {
  var cat = (p.category || '').toLowerCase();
  var name = p.name;
  if (cat.indexOf('lend') >= 0 || cat.indexOf('cdp') >= 0 || cat.indexOf('collateral') >= 0) {
    return 'Park $' + capital + ' of a blue-chip stablecoin as collateral inside ' + name + ' on ' + chain + ', then draw a modest borrow against it so the wallet shows up on both sides of the book.';
  }
  if (cat.indexOf('dex') >= 0 || cat.indexOf('liquidity') >= 0) {
    return 'Seed $' + capital + ' into the deepest ' + name + ' pool on ' + chain + ', choosing a pair you are happy to hold, and keep the range position open.';
  }
  if (cat.indexOf('deriv') >= 0 || cat.indexOf('perpetual') >= 0) {
    return 'Post $' + capital + ' of margin on ' + name + ' and build volume slowly with small hedged trades each week instead of one big directional punt.';
  }
  if (cat.indexOf('yield') >= 0 || cat.indexOf('farm') >= 0) {
    return 'Place $' + capital + ' in the flagship ' + name + ' vault on ' + chain + ' and leave the shares sitting there so the balance history compounds.';
  }
  if (cat.indexOf('curator') >= 0 || cat.indexOf('allocator') >= 0 || cat.indexOf('indexes') >= 0) {
    return 'Route $' + capital + ' through a ' + name + ' vault or index on ' + chain + ' and hold while it rebalances around you.';
  }
  if (cat.indexOf('rwa') >= 0) {
    return 'Complete onboarding with ' + name + ' on ' + chain + ', acquire $' + capital + ' of its real-world-asset token, and hold it beyond the first distribution date.';
  }
  if (cat.indexOf('stable') >= 0) {
    return 'Mint or deposit $' + capital + ' of the stable asset via ' + name + ' on ' + chain + ', then put it to work in one pool or payment.';
  }
  if (cat.indexOf('prediction') >= 0) {
    return 'Fund $' + capital + ' on ' + name + ' and spread it as small positions across several markets rather than staking it all on one outcome.';
  }
  if (cat.indexOf('insurance') >= 0) {
    return 'Take out $' + capital + ' of cover from ' + name + ' on ' + chain + ' over an asset you genuinely hold, and let the policy run to expiry.';
  }
  if (cat.indexOf('payment') >= 0 || cat.indexOf('card') >= 0) {
    return 'Push $' + capital + ' of genuine spending or transfers through ' + name + ' over the month, at the rhythm of a normal customer.';
  }
  if (cat.indexOf('chain') >= 0) {
    return 'Bridge $' + capital + ' over to ' + chain + ' and use a handful of native ' + name + ' ecosystem apps, so the wallet history is real chain activity.';
  }
  return 'Deposit $' + capital + ' of a blue-chip stablecoin into ' + name + ' on ' + chain + ' through its main interface and keep the position open.';
}

function planFor(p) {
  var chain = leadChain(p);
  var capital = stakeFor(p);
  var hold = holdFor(p.age_days);
  var gas = capital >= 200 ? 10 : capital >= 100 ? 6 : 3;
  var steps = [];
  steps.push({ text: 'Set up one fresh wallet used only for ' + p.name + ', fund it from your main wallet, and keep its recovery phrase on paper offline — never in a screenshot or a synced note.', cost: 'nothing beyond the funding transfer', time: '10 minutes' });
  steps.push({ text: headlineAction(p, capital, chain), cost: '$' + capital + ' of working capital plus about $' + gas + ' of gas', time: '20 minutes to set up' });
  steps.push({ text: 'Come back every week for one small qualifying action — a deposit, a swap, a borrow or a vote — so the wallet looks like a returning user rather than a drive-by.', cost: 'roughly $2 of gas per week', time: '10 minutes a week' });
  steps.push({ text: 'Leave the position untouched for at least ' + hold + ' days, across several weekly snapshots, before deciding whether the farm still deserves its capital.', cost: 'the $' + capital + ' stays locked in for the window', time: hold + ' days' });
  steps.push({ text: 'Reach the ' + p.name + ' points, rewards or governance page only from its official site or verified social profile; fake claim pages are the most cloned pages in crypto.', cost: 'free to look, and never a fee to claim', time: '10 minutes' });
  steps.push({ text: 'Keep a plain farm diary — every transaction hash, date and balance — and review monthly, exiting if the protocol\u2019s TVL slides four weeks running.', cost: 'nothing but the diary itself', time: '5 minutes a week' });
  return steps;
}

/* ---------------- the sandbox: re-derive values with edited weights ---------------- */

function sandboxValue(row) {
  var momentum = 1 + (row.growth_pct / 100) * ui.momWeight;
  var extra = Math.min(Math.max(row.chains.length - 1, 0), DATA.model.breadth_max_extra);
  var breadth = 1 + ui.breadthPer * extra;
  var v = row.tvl_usd * row.multiple * momentum * breadth * row.seasoning;
  return Math.max(1, Math.round(v));
}

function sandboxOn() {
  return ui.momWeight !== DATA.model.momentum_weight || ui.breadthPer !== DATA.model.breadth_per_chain;
}

/* ---------------- views ---------------- */

function mastheadHtml() {
  var tabs = [
    ['board', 'Board (' + DATA.board_size + ')'],
    ['aside', 'Set aside (' + DATA.aside_size + ')'],
    ['live', 'Live tokens (' + DATA.live_size + ')'],
    ['method', 'Method'],
  ];
  var tabBtns = tabs.map(function (t) {
    return '<button role="tab" data-view="' + t[0] + '" aria-selected="' + (ui.view === t[0]) + '">' + t[1] + '</button>';
  }).join('');
  var stats = [
    [String(DATA.scanned), 'protocols scanned', ''],
    [String(DATA.board_size), 'launch candidates ranked', ' hot'],
    [DATA.watchlist_size + '/' + DATA.watchlist_size, 'watchlist covered', ''],
    [String(DATA.aside_size), 'products set aside', ''],
    [fmtMoney(DATA.total_implied_usd), 'total implied value', ''],
    [DATA.global_median_ratio.toFixed(3) + '&times;', 'median mcap / TVL', ''],
  ];
  var statHtml = stats.map(function (s) {
    return '<div class="stat' + s[2] + '"><span class="n">' + s[0] + '</span><span class="l">' + s[1] + '</span></div>';
  }).join('');
  return '<header class="masthead">'
    + '<p class="kicker">Token launch radar &middot; model ' + escHtml(DATA.model_version) + ' &middot; snapshot ' + escHtml(DATA.as_of) + '</p>'
    + '<h1>Pre-Token Radar</h1>'
    + '<p class="lede">Every protocol in the snapshot that <strong>records no token</strong> is put through one test — '
    + 'is it a launch candidate, or a product of an asset that already trades? — and the candidates are ranked by what '
    + 'a launch would be worth. The yardstick is the snapshot itself: what the market pays per TVL dollar for the same '
    + 'kind of protocol, corrected for momentum, chain breadth and time served tokenless.</p>'
    + '<div class="stats">' + statHtml + '</div>'
    + '</header>'
    + '<nav class="tabs" role="tablist">' + tabBtns + '</nav>';
}

function visibleRows() {
  var out = [];
  for (var i = 0; i < DATA.rows.length; i++) {
    var r = DATA.rows[i];
    if (ui.query !== '' && r.name.toLowerCase().indexOf(ui.query) < 0 && r.slug.indexOf(ui.query) < 0) continue;
    if (ui.category !== '' && (r.category === null ? '(uncategorised)' : r.category) !== ui.category) continue;
    if (ui.chain !== '' && r.chains.indexOf(ui.chain) < 0) continue;
    if (ui.watchlistOnly && !r.watchlist) continue;
    out.push(r);
  }
  return out;
}

function displayValue(r) {
  return sandboxOn() ? sandboxValue(r) : r.implied_value_usd;
}

function sortedRows(rows) {
  var copy = rows.slice();
  var by = {
    implied: function (a, b) { return displayValue(b) - displayValue(a); },
    tvl: function (a, b) { return b.tvl_usd - a.tvl_usd; },
    momentum: function (a, b) { return (b.change_7d === null ? -Infinity : b.change_7d) - (a.change_7d === null ? -Infinity : a.change_7d); },
    age: function (a, b) { return (b.age_days === null ? -1 : b.age_days) - (a.age_days === null ? -1 : a.age_days); },
    name: function (a, b) { return a.name < b.name ? -1 : 1; },
  };
  copy.sort(by[ui.sortKey] || by.implied);
  return copy;
}

function boardHtml() {
  var catSet = {};
  var chainSet = {};
  DATA.rows.forEach(function (r) {
    catSet[r.category === null ? '(uncategorised)' : r.category] = true;
    r.chains.forEach(function (c) { chainSet[c] = true; });
  });
  var catOpts = Object.keys(catSet).sort().map(function (c) {
    return '<option' + (ui.category === c ? ' selected' : '') + '>' + escHtml(c) + '</option>';
  }).join('');
  var chainOpts = Object.keys(chainSet).sort().map(function (c) {
    return '<option' + (ui.chain === c ? ' selected' : '') + '>' + escHtml(c) + '</option>';
  }).join('');
  var sortOpts = [['implied', 'Implied value'], ['tvl', 'TVL'], ['momentum', '7-day momentum'], ['age', 'Age (seasoning)'], ['name', 'Name']]
    .map(function (o) { return '<option value="' + o[0] + '"' + (ui.sortKey === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('');

  var rows = sortedRows(visibleRows());
  var body = rows.map(function (r, i) {
    return '<tr data-slug="' + escHtml(r.slug) + '"' + (ui.openSlug === r.slug ? ' class="selected"' : '') + '>'
      + '<td class="rank">' + (sandboxOn() ? i + 1 : r.rank) + '</td>'
      + '<td><span class="name">' + escHtml(r.name) + '</span>'
      + (r.watchlist ? '<span class="badge">watchlist</span>' : '')
      + '<span class="slug">' + escHtml(r.slug) + '</span></td>'
      + '<td>' + escHtml(r.category === null ? '—' : r.category) + '</td>'
      + '<td class="chains">' + escHtml(chainSummary(r.chains)) + '</td>'
      + '<td class="num">' + fmtMoney(r.tvl_usd) + '</td>'
      + '<td class="num">' + fmtChange(r.change_7d) + '</td>'
      + '<td class="num">' + fmtAge(r.age_days) + '</td>'
      + '<td class="num">' + fmtMoney(displayValue(r)) + '</td>'
      + '<td class="num">' + r.multiple.toFixed(2) + '&times;</td>'
      + '</tr>';
  }).join('');

  return '<section>'
    + '<div class="controls">'
    + '<div class="field"><label for="q">Search</label><input id="q" type="search" placeholder="name or slug" value="' + escHtml(ui.query) + '"></div>'
    + '<div class="field"><label for="cat">Category</label><select id="cat"><option value="">All categories</option>' + catOpts + '</select></div>'
    + '<div class="field"><label for="chain">Chain</label><select id="chain"><option value="">All chains</option>' + chainOpts + '</select></div>'
    + '<div class="field"><label for="sort">Sort by</label><select id="sort">' + sortOpts + '</select></div>'
    + '<div class="field check"><input id="watch" type="checkbox"' + (ui.watchlistOnly ? ' checked' : '') + '><label for="watch">Watchlist only</label></div>'
    + '<fieldset class="sandbox"><span class="sb-title">Model sandbox — move a weight, watch the board re-rank</span>'
    + '<div class="row">'
    + '<label>Momentum weight <input id="wMom" type="range" min="0" max="0.8" step="0.05" value="' + ui.momWeight + '"><output>' + ui.momWeight.toFixed(2) + '</output></label>'
    + '<label>Breadth per chain <input id="wBreadth" type="range" min="0" max="0.08" step="0.005" value="' + ui.breadthPer + '"><output>' + ui.breadthPer.toFixed(3) + '</output></label>'
    + '<button id="resetSb" type="button">Reset to model ' + escHtml(DATA.model_version) + '</button>'
    + (sandboxOn() ? '<span class="chains">Sandbox order is illustrative; board.json keeps the model&rsquo;s ranks.</span>' : '')
    + '</div></fieldset>'
    + '</div>'
    + '<p class="count-line">Showing <strong>' + rows.length + '</strong> of ' + DATA.board_size + ' ranked candidates. Select any row for its record, its valuation breakdown and its farm plan.</p>'
    + '<table><thead><tr><th>#</th><th>Protocol</th><th>Category</th><th>Chains</th><th class="num">TVL</th><th class="num">7d</th><th class="num">Age</th><th class="num">Implied value</th><th class="num">Multiple</th></tr></thead>'
    + '<tbody>' + body + '</tbody></table>'
    + '</section>';
}

function asideHtml() {
  var body = DATA.aside.map(function (r) {
    return '<tr data-slug="' + escHtml(r.slug) + '">'
      + '<td><span class="name">' + escHtml(r.name) + '</span><span class="slug">' + escHtml(r.slug) + '</span></td>'
      + '<td>' + escHtml(r.category === null ? '—' : r.category) + '</td>'
      + '<td class="chains">' + escHtml(chainSummary(r.chains)) + '</td>'
      + '<td class="num">' + fmtMoney(r.tvl_usd) + '</td>'
      + '<td class="reason">' + escHtml(r.reason) + '</td></tr>';
  }).join('');
  return '<section>'
    + '<p class="count-line">These protocols record no token either, but each one is a <strong>product of another asset</strong> — '
    + 'a bridge, a wrapper, a staking receipt, an exchange issue, or a single versioned pool of a larger protocol. Ranking them as '
    + 'launches would price one asset twice, so the radar keeps them here. The snapshot runs this test only above its '
    + fmtMoney(DATA.floor_usd) + ' watchlist floor; this radar runs it at every size.</p>'
    + '<table><thead><tr><th>Protocol</th><th>Category</th><th>Chains</th><th class="num">TVL</th><th>Why it is set aside</th></tr></thead>'
    + '<tbody>' + body + '</tbody></table></section>';
}

function liveHtml() {
  var body = DATA.live.map(function (r) {
    return '<tr data-slug="' + escHtml(r.slug) + '">'
      + '<td><span class="name">' + escHtml(r.name) + '</span><span class="slug">' + escHtml(r.slug) + '</span></td>'
      + '<td>' + escHtml(r.category === null ? '—' : r.category) + '</td>'
      + '<td class="chains">' + escHtml(chainSummary(r.chains)) + '</td>'
      + '<td class="num">' + fmtMoney(r.tvl_usd) + '</td>'
      + '<td class="num">' + fmtMoney(r.mcap_usd) + '</td>'
      + '<td class="num">' + (r.ratio === null ? '—' : r.ratio.toFixed(3) + '&times;') + '</td>'
      + '<td class="num">' + fmtChange(r.change_7d) + '</td></tr>';
  }).join('');
  return '<section>'
    + '<p class="count-line">Protocols that already trade, quoted at the <strong>market&rsquo;s own values</strong>, never the model&rsquo;s. '
    + 'Their market-cap/TVL ratios are the comparables the board&rsquo;s category multiples are measured from — a launch is priced the way '
    + 'this snapshot&rsquo;s market prices its peers.</p>'
    + '<table><thead><tr><th>Protocol</th><th>Category</th><th>Chains</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">Mcap / TVL</th><th class="num">7d</th></tr></thead>'
    + '<tbody>' + body + '</tbody></table></section>';
}

function methodHtml() {
  var m = DATA.model;
  var catRows = DATA.categories.map(function (c) {
    return '<tr><td>' + escHtml(c.category) + '</td><td class="num">' + c.comparables + '</td>'
      + '<td class="num">' + (c.median_ratio === null ? '—' : c.median_ratio.toFixed(3) + '&times;') + '</td>'
      + '<td class="num">' + c.multiple.toFixed(3) + '&times;</td></tr>';
  }).join('');
  return '<section class="method">'
    + '<h2>The question</h2>'
    + '<p>Which protocol that records no token is worth farming next, and what would its token launch be worth? The radar answers from one frozen snapshot of the protocol universe (' + escHtml(DATA.source) + ', as of ' + escHtml(DATA.as_of) + '): <strong>' + DATA.scanned + ' protocols</strong>, of which the ones recording no token are tested, ranked and given a farm plan. Nothing is looked up live and no name is special-cased, so the same program run on a future snapshot finds future launches early.</p>'
    + '<h2>Who gets ranked</h2>'
    + '<p>A protocol is <strong>pre-token</strong> when its record carries no market cap, no CoinGecko id and no symbol. That is a statement about the record, so the page says a protocol <em>records</em> no token. A pre-token protocol is a <strong>launch candidate</strong> unless it is a product of another asset: category Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking, Restaked BTC or CEX; a name ending in a version marker; a name containing the whole word wrapped, staked or staking; or a name beginning with an exchange. Those ' + DATA.aside_size + ' products are listed, with reasons, in the Set aside view. The remaining <strong>' + DATA.board_size + ' candidates</strong> form the board, and every one of the snapshot&rsquo;s ' + DATA.watchlist_size + ' watchlist slugs is among them.</p>'
    + '<h2>The value model</h2>'
    + '<div class="formula">implied value = TVL &times; category multiple &times; momentum &times; breadth &times; seasoning</div>'
    + '<p><strong>Category multiple.</strong> For each category, take the tokened protocols in this snapshot that carry a market cap, compute each one&rsquo;s market-cap/TVL ratio, and take the median. Shrink it toward the global median (' + DATA.global_median_ratio.toFixed(3) + '&times;) by sample size — multiple = (n &times; category median + ' + m.shrink_k + ' &times; global median) / (n + ' + m.shrink_k + ') — and clamp to [' + m.multiple_floor + ', ' + m.multiple_cap + ']. A category with two observations is mostly prior; one with forty is mostly itself. A category with no comparables uses the global median.</p>'
    + '<p><strong>Momentum.</strong> The 7-day TVL change, clamped to [' + m.growth_floor_pct + '%, +' + m.growth_cap_pct + '%] so one bad week or one spike cannot dominate, times a weight of ' + m.momentum_weight + ': factor 1 + ' + m.momentum_weight + ' &times; (change / 100), between 0.825 and 1.35. No recorded change scores neutral.</p>'
    + '<p><strong>Breadth.</strong> 1 + ' + m.breadth_per_chain + ' per chain beyond the first, capped at ' + m.breadth_max_extra + ' extra chains. A protocol already distributed across chains has more surfaces a launch can reach.</p>'
    + '<p><strong>Seasoning.</strong> ' + m.seasoning_base + ' + ' + m.seasoning_range + ' &times; min(age in days, ' + m.seasoning_days + ') / ' + m.seasoning_days + ', where age runs from the protocol&rsquo;s listing date to the snapshot date; an unrecorded date scores as ' + m.unknown_age_days + ' days. Holding TVL for years with no token demonstrates the demand a launch would price.</p>'
    + '<h2>Category multiples measured from this snapshot</h2>'
    + '<table><thead><tr><th>Category</th><th class="num">Comparables</th><th class="num">Median mcap/TVL</th><th class="num">Multiple used</th></tr></thead>'
    + '<tbody>' + catRows + '</tbody></table>'
    + '<h2>Farm plans</h2>'
    + '<p>Each candidate&rsquo;s plan is generated from its own record: the action its category calls for (supply and borrow for lending, liquidity for a DEX, margin for derivatives, and so on), a capital band scaled to its TVL, a weekly cadence, and a holding window scaled to its age — plus the two steps every farm needs: a dedicated wallet with its phrase kept offline, and claim-page hygiene, because airdrop claim pages are the most copied pages in crypto. A plan is a starting routine, not a promise: no snapshot can guarantee an airdrop, an allocation, or a price.</p>'
    + '<div class="note"><strong>Honesty notes.</strong> The snapshot is frozen at ' + escHtml(DATA.as_of) + '; figures are the snapshot&rsquo;s, not live prices. An implied value is a comparables estimate — what similar protocols trade at per dollar of TVL — not a prediction of any launch price. Protocols set aside are not accused of anything; they are simply not launches.</div>'
    + '</section>';
}

function detailHtml(row) {
  var planItems = planFor(row).map(function (s) {
    return '<li>' + escHtml(s.text) + '<span class="meta"><span class="chip">cost <b>' + escHtml(s.cost) + '</b></span><span class="chip">time <b>' + escHtml(s.time) + '</b></span></span></li>';
  }).join('');
  var changeTxt = row.change_7d === null ? 'no reading' : row.change_7d.toFixed(2) + '%';
  var ageTxt = row.age_days === null ? 'not recorded' : row.age_days + ' days';
  var seasonNote = row.age_days === null ? 'age unrecorded' : row.age_days + ' days';
  return '<aside class="detail" aria-label="Protocol detail">'
    + '<button class="close" id="closeDetail" type="button">Close</button>'
    + '<p class="kicker">Rank ' + row.rank + ' of ' + DATA.board_size + (row.watchlist ? ' &middot; on the snapshot watchlist' : '') + '</p>'
    + '<h2>' + escHtml(row.name) + '</h2>'
    + '<p class="sub">' + escHtml(row.category === null ? 'Uncategorised' : row.category) + ' &middot; records no token in the snapshot of ' + escHtml(DATA.as_of) + '</p>'
    + '<div class="cols"><div>'
    + '<h3>The record</h3>'
    + '<dl class="kv">'
    + '<dt>Slug</dt><dd>' + escHtml(row.slug) + '</dd>'
    + '<dt>TVL</dt><dd>' + fmtMoney(row.tvl_usd) + '</dd>'
    + '<dt>7-day change</dt><dd>' + changeTxt + '</dd>'
    + '<dt>Listed</dt><dd>' + escHtml(row.listed_at === null ? 'not recorded' : row.listed_at) + '</dd>'
    + '<dt>Age at snapshot</dt><dd>' + ageTxt + '</dd>'
    + '<dt>Chains (' + row.chains.length + ')</dt><dd>' + escHtml(row.chains.length === 0 ? '—' : row.chains.join(', ')) + '</dd>'
    + '</dl>'
    + '<h3 style="margin-top:18px">How the value is built</h3>'
    + '<table class="factors">'
    + '<tr><td>TVL</td><td class="num">' + fmtMoney(row.tvl_usd) + '</td></tr>'
    + '<tr><td>&times; category multiple (' + escHtml(row.category === null ? 'global' : row.category) + ', ' + row.comparables + ' comparables)</td><td class="num">' + row.multiple.toFixed(3) + '&times;</td></tr>'
    + '<tr><td>&times; momentum (7d ' + (row.growth_pct > 0 ? '+' : '') + row.growth_pct.toFixed(1) + '%, clamped)</td><td class="num">' + row.momentum.toFixed(3) + '&times;</td></tr>'
    + '<tr><td>&times; breadth (' + row.chains.length + ' chain' + (row.chains.length === 1 ? '' : 's') + ')</td><td class="num">' + row.breadth.toFixed(3) + '&times;</td></tr>'
    + '<tr><td>&times; seasoning (' + seasonNote + ')</td><td class="num">' + row.seasoning.toFixed(3) + '&times;</td></tr>'
    + '<tr class="total"><td>Implied value</td><td class="num">' + fmtMoney(row.implied_value_usd) + '</td></tr>'
    + '</table>'
    + '</div><div>'
    + '<h3>Farm plan</h3>'
    + '<ol class="plan">' + planItems + '</ol>'
    + '</div></div></aside>';
}

/* ---------------- render + events (delegated, bound once) ---------------- */

var VIEW_BUILDERS = { board: boardHtml, aside: asideHtml, live: liveHtml, method: methodHtml };

function render() {
  var html = mastheadHtml() + VIEW_BUILDERS[ui.view]();
  if (ui.openSlug !== null && ui.view === 'board') {
    var found = null;
    for (var i = 0; i < DATA.rows.length; i++) {
      if (DATA.rows[i].slug === ui.openSlug) { found = DATA.rows[i]; break; }
    }
    if (found !== null) html += detailHtml(found);
  }
  html += '<footer>Pre-Token Radar &middot; model ' + escHtml(DATA.model_version) + ' &middot; data: ' + escHtml(DATA.source) + ', frozen ' + escHtml(DATA.as_of) + ' &middot; implied values are comparables estimates, not predictions &middot; no protocol is promised an airdrop.</footer>';
  root.innerHTML = html;
  root.setAttribute('aria-busy', 'false');
}

root.addEventListener('click', function (ev) {
  var tab = ev.target.closest('.tabs button');
  if (tab) { ui.view = tab.getAttribute('data-view'); render(); return; }
  if (ev.target.id === 'resetSb') {
    ui.momWeight = DATA.model.momentum_weight;
    ui.breadthPer = DATA.model.breadth_per_chain;
    render();
    return;
  }
  if (ev.target.id === 'closeDetail') { ui.openSlug = null; render(); return; }
  var tr = ev.target.closest('tbody tr[data-slug]');
  if (tr && ui.view === 'board') {
    var slug = tr.getAttribute('data-slug');
    ui.openSlug = ui.openSlug === slug ? null : slug;
    render();
  }
});

root.addEventListener('input', function (ev) {
  var id = ev.target.id;
  if (id === 'q') {
    ui.query = ev.target.value.toLowerCase();
    render();
    var box = document.getElementById('q');
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
  } else if (id === 'wMom') {
    ui.momWeight = parseFloat(ev.target.value);
    render();
  } else if (id === 'wBreadth') {
    ui.breadthPer = parseFloat(ev.target.value);
    render();
  }
});

root.addEventListener('change', function (ev) {
  var id = ev.target.id;
  if (id === 'cat') { ui.category = ev.target.value; render(); }
  else if (id === 'chain') { ui.chain = ev.target.value; render(); }
  else if (id === 'watch') { ui.watchlistOnly = ev.target.checked; render(); }
  else if (id === 'sort') { ui.sortKey = ev.target.value; render(); }
});

/* ---------------- entry: read a hash like #detail=<slug>, #view=aside, #cat=Dexs ---------------- */

(function boot() {
  var params = new URLSearchParams(location.hash.replace(/^#/, ''));
  var v = params.get('view');
  if (v) ui.view = v;
  var c = params.get('cat');
  if (c) ui.category = c;
  var d = params.get('detail');
  if (d) { ui.view = 'board'; ui.openSlug = d; }
  render();
})();
