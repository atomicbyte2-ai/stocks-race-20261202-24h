// Staged dip-buy bot for the tokenized-stocks 24h race (NVDAX, QQQX, SPYX, TSLAX vs USDC).
//
// Idea: on-chain xStock prices mean-revert at the 1-2% dip scale and trend-following
// bleeds fees (a full round trip costs ~42 bps), so this bot only buys dips and sells
// the rebound. One position per asset, built in stages as the dip deepens:
//   stage 1 (scout 1): $10 when the close is 0.5% below the trailing 60-bar high
//   stage 2 (scout 2): $10 when the close is 0.9% below the trailing 60-bar high
//   stage 3 (main):    20% of equity when 1.5% below the trailing 120-bar high
//   stage 4 (deep):    10% of equity when 2.4% below the trailing 120-bar high
// Exit the whole position at +0.8% above the blended average entry price (cost/qty,
// fees included), at -2.0% below it, or after 240 bars held. No cooldown: a fresh dip
// after an exit is a fresh trade. QQQX/SPYX almost never dip 0.5% in an hour, so in
// practice the trades concentrate in NVDAX/TSLAX, the two volatile assets.
// Deterministic: decisions come only from the bars; no clock, no randomness, no files.
import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState } from './vendor/makefun-bars.ts';

const SYMBOLS = ['NVDAX', 'QQQX', 'SPYX', 'TSLAX'];
const MICRO = 1_000_000n; // micro-USDC per USDC

// Stages (fractions of the trailing high), sizes and exits.
const SCOUT_DIP = 0.005; // vs trailing 60-bar high
const SCOUT_SIZE = 10n * MICRO; // $10 fixed
const SCOUT2_DIP = 0.009; // vs trailing 60-bar high
const SCOUT2_SIZE = 10n * MICRO; // $10 fixed
const MAIN_DIP = 0.015; // vs trailing 120-bar high
const MAIN_SIZE_FRAC = 0.2; // 20% of equity
const DEEP_DIP = 0.024; // vs trailing 120-bar high
const DEEP_SIZE_FRAC = 0.1; // 10% of equity
const TAKE_PCT = 0.008;
const STOP_PCT = 0.02;
const MAX_HOLD_BARS = 240;
const MAX_SLIPPAGE_BPS = 200;

interface AssetState {
  stage: number; // 0 flat, 1 scout1 in, 2 scout2 in, 3 main in, 4 deep in
  heldBars: number;
}

const closes = new Map<string, number[]>(); // close prices (USDC/token) per symbol
const asset = new Map<string, AssetState>();
for (const s of SYMBOLS) {
  closes.set(s, []);
  asset.set(s, { stage: 0, heldBars: 0 });
}

function trailingHigh(symbol: string, n: number): number | null {
  const cl = closes.get(symbol)!;
  if (cl.length < n) return null;
  let hi = 0;
  for (let i = cl.length - n; i < cl.length; i++) if (cl[i]! > hi) hi = cl[i]!;
  return hi;
}

await runBars({
  onBatch(state: BarsState, batch) {
    // Record only the bars this batch actually carries: a symbol absent from a batch
    // must not repeat its previous close into the trailing highs.
    for (const bar of batch.bars) {
      closes.get(bar.symbol)!.push(Number(BigInt(bar.c)) / 1e7);
    }

    const orders: { side: 'buy' | 'sell'; symbol: string; notional_quote_units?: bigint; qty?: bigint; max_slippage_bps: number }[] = [];
    let plannedSpend = 0n;

    for (const s of SYMBOLS) {
      const cl = closes.get(s)!;
      if (cl.length <= 120) continue;
      const c = cl[cl.length - 1]!;
      const st = asset.get(s)!;
      const held = state.positions.get(s);
      const hi60 = trailingHigh(s, 60)!;
      const hi120 = trailingHigh(s, 120)!;

      if (held) {
        st.heldBars++;
        const avgPx = Number(held.cost) / Number(held.qty) * 100; // USDC/token, fees incl.
        if (c >= avgPx * (1 + TAKE_PCT) || c <= avgPx * (1 - STOP_PCT) || st.heldBars >= MAX_HOLD_BARS) {
          orders.push({ side: 'sell', symbol: s, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
          st.stage = 0;
          st.heldBars = 0;
        } else if (st.stage === 1 && c <= hi60 * (1 - SCOUT2_DIP)) {
          if (SCOUT2_SIZE >= MICRO && plannedSpend + SCOUT2_SIZE <= state.cash) {
            orders.push({ side: 'buy', symbol: s, notional_quote_units: SCOUT2_SIZE, max_slippage_bps: MAX_SLIPPAGE_BPS });
            plannedSpend += SCOUT2_SIZE;
            st.stage = 2;
          }
        } else if (st.stage === 2 && c <= hi120 * (1 - MAIN_DIP)) {
          const want = BigInt(Math.floor(MAIN_SIZE_FRAC * Number(state.equity)));
          const notional = want < state.weightRoom(s) ? want : state.weightRoom(s);
          if (notional >= MICRO && plannedSpend + notional <= state.cash) {
            orders.push({ side: 'buy', symbol: s, notional_quote_units: notional, max_slippage_bps: MAX_SLIPPAGE_BPS });
            plannedSpend += notional;
            st.stage = 3;
          }
        } else if (st.stage === 3 && c <= hi120 * (1 - DEEP_DIP)) {
          const want = BigInt(Math.floor(DEEP_SIZE_FRAC * Number(state.equity)));
          const notional = want < state.weightRoom(s) ? want : state.weightRoom(s);
          if (notional >= MICRO && plannedSpend + notional <= state.cash) {
            orders.push({ side: 'buy', symbol: s, notional_quote_units: notional, max_slippage_bps: MAX_SLIPPAGE_BPS });
            plannedSpend += notional;
            st.stage = 4;
          }
        }
      } else if (st.stage === 0 && c <= hi60 * (1 - SCOUT_DIP)) {
        if (SCOUT_SIZE >= MICRO && plannedSpend + SCOUT_SIZE <= state.cash) {
          orders.push({ side: 'buy', symbol: s, notional_quote_units: SCOUT_SIZE, max_slippage_bps: MAX_SLIPPAGE_BPS });
          plannedSpend += SCOUT_SIZE;
          st.stage = 1;
          st.heldBars = 0;
        }
      }
    }
    return orders;
  },
});
