# pre-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/de3519r-design/pre-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/de3519r-design/pre-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar built on a frozen DefiLlama snapshot of 758 protocols. It tests every protocol that records no token, sets the wrapped, bridged, staked and exchange-issued products aside with a stated reason for each, and ranks the 198 launch candidates by an implied value measured from the snapshot itself: each category's median market-cap/TVL among its tokened protocols, shrunk toward the global median by sample size, then adjusted for 7-day momentum, chain breadth and time served with no token. The program writes a static dashboard — a sortable, filterable board with a model sandbox that re-ranks live, a per-protocol detail view with the full valuation breakdown and a generated farm plan (action, cost, time), the set-aside view, the live comparables the multiples were measured from, and a method view that shows the whole derivation. Node 22, standard library only, no network: the same snapshot always produces the same board.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=b8jwejhq&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
