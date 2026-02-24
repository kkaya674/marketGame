# UI/UX Design Specification

## Overview

The user interface follows a "financial trading platform" design pattern (Bloomberg Terminal, E-SIGNAL style) with energy-sector theming. Goal: Support complex decision-making with information density while remaining intuitive for new players.

## Layout Architecture

### Main Dashboard (After Login)

```
┌─────────────────────────────────────────────────────────────────────┐
│ ELECTRICITY MARKET SIMULATOR — Company Name — Turn 5/30             │
│ [Menu] [Profile] [Settings] [Help] [Logout]                         │
├──────────────────┬───────────────────────┬──────────────────────────┤
│  QUICK STATS     │   MARKET STATUS       │  ALERTS & NOTIFICATIONS  │
│ ─────────────── │ ─────────────────────── │ ──────────────────────── │
│ Cash: €950,000  │ MCP: €45/MWh (+3%)    │ ⚠ Coal Plant fails tomorrow│
│ Assets: €5.2M   │ Demand: 5,400 MW      │ ⚠ Tx Line 5 offline 2d    │
│ Total Value: €5M│ Supply: 5,800 MW      │ ✓ Bid #3 accepted        │
│ Market Share: 8%│ Congestion: North    │ → View All                │
│                 │ Fuel Price: ↑2%      │                           │
├──────────────────┴───────────────────────┴──────────────────────────┤
│ [PORTFOLIO] [MARKET] [CONTRACTS] [ANALYTICS] [ADMIN]               │
├──────────────────────────────────────────────────────────────────────┤
│                                                                      │
│  [Placeholder for Tab Content]                                     │
│                                                                      │
└──────────────────────────────────────────────────────────────────────┘
```

## Tab 1: PORTFOLIO Management

### Generators List View

```
┌─ YOUR PLANTS ─────────────────────────────────────────────────────┐
│                                                                    │
│ Filter: [All ▼] Type: [All ▼] Status: [All ▼] [Search...]      │
│                                                                    │
│ ┌────────────────────────────────────────────────────────────┐   │
│ │ Name │Type │ Cap │ Avail│ Cost €/M│ Bid MW │ Status │Actions│  │
│ ├────────────────────────────────────────────────────────────┤   │
│ │Coal-North  │Coal │500MW│  500MW │€32/MWh│  350MW │Online │[▼]│  │
│ │ Wind-East  │Wind │200MW│   120MW│€0/MWh │  120MW │Online │[▼]│  │
│ │Gas-Central │CCGT │300MW│    0MW │€50/MWh│   0MW  │Offline│[▼]│  │
│ │            │     │     │    (Maint until T7)     │        │   │  │
│ │Hydro-West  │Hydro│400MW│  380MW │€8/MWh │   0MW  │Online │[▼]│  │
│ └────────────────────────────────────────────────────────────┘   │
│                                                                    │
│ [+ New Plant Investment] [Retire Plant] [Upgrade]                │
│                                                                    │
└────────────────────────────────────────────────────────────────────┘
```

**Plant Card (Click for Details)**:
```
┌────────────────────────────────┐
│ Coal-North (OFFLINE)           │
├────────────────────────────────┤
│ Type: Coal                     │
│ Capacity: 500 MW               │
│ Current Output: 0 MW           │
│ Status: Maintenance (2d left)  │
│                                │
│ ECONOMICS                      │
│ Marginal Cost: €32/MWh         │
│ Fixed O&M: €200k/day           │
│ CO₂ Emissions: 0.9 ton/MWh     │
│ Efficiency: 42%                │
│                                │
│ PERFORMANCE                    │
│ Availability: 90.2%            │
│ 30-day Revenue: €2.1M          │
│ 30-day Profit: €1.8M           │
│ ROI: 15% annual                │
│                                │
│ [Bid] [Details] [Retire] [X]   │
└────────────────────────────────┘
```

## Tab 2: MARKET Trading

### Bidding Interface

```
┌─ DAY-AHEAD MARKET (Turn 5/30) ─────────────────────────────────┐
│                                                                 │
│ Delivery: Turn 6 (Tomorrow, 09:00–21:00 hours)                │
│ Market Close: 15:30 today  [Time remaining: 3h 45m]           │
│ Current Status: Open (accepting bids)                          │
│                                                                 │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│ FORECAST & MARKET DATA                                         │
│ ─────────────────────────                                      │
│ Demand Forecast: 5,100 MW ±5%                                 │
│ Suggested Price: €45-55/MWh  (based on forecast)             │
│ Last 5 Clearing Prices: €43, €48, €52, €46, €50             │
│                                                                 │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│ YOUR BIDS (Turn 6)                                             │
│ ┌────────────────────────────────────────────────────┐        │
│ │Generator │  Bid 1   │  Bid 2   │  Bid 3   │Status │        │
│ ├────────────────────────────────────────────────────┤        │
│ │Coal-N    │100 @ €30 │200 @ €40 │ — — —   │Submited│       │
│ │Wind-E    │120 @ €5  │ — — —    │ — — —   │Submited│       │
│ │Gas-Ctr   │ — — —    │ — — —    │ — — —   │Empty   │        │
│ │Hydro-W   │ — — —    │ — — —    │ — — —   │Empty   │        │
│ └────────────────────────────────────────────────────┘        │
│                                                                 │
│ Total Offered Capacity: 420 MW (bid) / 1400 MW (available)   │
│ Estimated Revenue (at €45 MCP): €18,900                       │
│                                                                 │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│ EDIT BID for Coal-North                                        │
│ ┌──────────────────────────────────────────────────┐          │
│ │ Block 1: Quantity [100] MW @ Price [30] €/MWh  │          │
│ │ Block 2: Quantity [200] MW @ Price [40] €/MWh  │          │
│ │ Block 3: Quantity [200] MW @ Price [50] €/MWh  │          │
│ │ Minimum Generation: [0] MW                       │          │
│ │ Maximum Ramp Rate: [10] MW/min                   │          │
│ │                                                  │          │
│ │ [Add Block] [Delete Block]                      │          │
│ │                                                  │          │
│ │ [Preview] [Submit] [Cancel]                     │          │
│ └──────────────────────────────────────────────────┘          │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

### Merit Order Visualization

```
┌─ MERIT ORDER CURVE (Turn 6 Forecast) ──────────────────────┐
│                                                              │
│ Price (€/MWh)                                              │
│   120 │                                          * (Your bid│
│       │                                          * OCGT)    │
│   100 │                                    *  *            │
│       │                                   *  *             │
│    80 │                          *  *  *  *               │
│       │                        *  *  *                     │
│    60 │            * (Your bid)   *  *                    │
│       │          * CCGT) *  *  *  *                       │
│    40 │   *  *  * (Coal) *  *                            │
│       │ *  *  *                                            │
│    20 │ * (Wind)                                          │
│       │ *                                                  │
│     0 └──────────────────────────────────────────────────│
│       0      1000     2000     3000     4000     5000     │
│                       Quantity (MW)                        │
│                                                              │
│ Demand Forecast: 5,100 MW ▲ (slider to adjust)            │
│ Implied MCP: €48/MWh                                      │
│ Last Clear Price: €46/MWh  Clearing Qty: 5,080 MW         │
│                                                              │
└──────────────────────────────────────────────────────────────┘
```

### Intraday Continuous Trading

```
┌─ INTRADAY MARKET ────────────────────────────────────────┐
│                                                           │
│ Delivery: Turn 6 (Continuous matching)                  │
│ Gate Closure: T6 09:00 (5h 30m remaining)               │
│ Last Trade: 30 min ago @ €44.5/MWh (150 MW)            │
│                                                           │
├───────────────────────────────────────────────────────────┤
│                                                           │
│ ORDER BOOK (Current)                                    │
│ ┌───────────────────────────────────────────────────┐  │
│ │ BUY SIDE          │ ASK ORDERS    │ SELL SIDE    │  │
│ ├───────────────────┼───────────────┼──────────────┤  │
│ │ €45.0/100MW ← →   │ €45.1/400MW   │ Ask: €45.5   │  │
│ │ €44.5/200MW       │ €45.5/200MW   │ Bid: €45.0   │  │
│ │ €44.0/150MW       │ €46.0/100MW   │              │  │
│ │ €43.5/300MW       │ €47.0/150MW   │ Spread: €0.5 │  │
│ └───────────────────────────────────────────────────┘  │
│                                                           │
│ YOUR ORDERS                                              │
│ ┌───────────────────────────────────────────────────┐  │
│ │ Side │ Qty  │ Price │ Time    │ Filled │ Action  │  │
│ ├──────┼──────┼───────┼─────────┼────────┼─────────┤  │
│ │ SELL │ 200MW│ €45.50│ 10:30   │ 75 MW  │ [Cancel]│  │
│ │ BUY  │ 100MW│ €44.50│ 10:45   │ 100 MW │ [X]     │  │
│ └───────────────────────────────────────────────────┘  │
│                                                           │
│ [Place Buy Order] [Place Sell Order]                   │
│                                                           │
└───────────────────────────────────────────────────────────┘
```

## Tab 3: CONTRACTS & Financials

### Financial Dashboard

```
┌─ FINANCIAL SUMMARY ──────────────────────────────────────┐
│                                                          │
│ BALANCE SHEET                   INCOME STATEMENT        │
│ ──────────────                  ──────────────          │
│ Assets:     €6,200k             Revenue (DA):  €2,100k  │
│  + Plants:  €5,000k            Revenue (ID):    €150k  │
│  + Cash:    €1,200k            Revenue (Anc):   €50k   │
│  + Invest:    €0k                Total:        €2,300k  │
│                                                          │
│ Liabilities: €1,500k            Operating Costs: €800k │
│  + Loans:    €1,500k            Fixed O&M:     €1,000k │
│                                  Fuel Costs:      €0k   │
│ Equity:      €4,700k            Carbon Tax:      €60k   │
│                                  Total:         €1,860k │
│ Total:       €6,200k                                    │
│                                  Net Income:     €440k  │
│ EBITDA:      €1,300k            Profit Margin:  19.1%  │
│ Debt/Equity:  32%                                      │
│ ROE:          9.4% (annualized)                        │
│                                                          │
│ [30-day detail] [Loans] [Contracts] [Tax Report]      │
│                                                          │
└──────────────────────────────────────────────────────────┘
```

### Contracts Portfolio

```
┌─ CONTRACTS & HEDGES ──────────────────────────────────┐
│                                                        │
│ Filter: [Active ▼] Type: [All ▼] [Search...]        │
│                                                        │
│ ┌──────────────────────────────────────────────────┐ │
│ │ Type │ Counterparty │ Qty │ Strike │Period │ P&L │ │
│ ├──────────────────────────────────────────────────┤ │
│ │ FWD  │ GenCo Austria│1000│ €50/MW │T1–T10│ +€50k│ │
│ │ FTR  │ auction (TSO)│2000│ -€2/MW │T1–T30│ +€5k │ │
│ │ PPA  │ EDF         │ 200│ €40/MW │T1–T30│ +€200k│ │
│ │CARB  │carbon exch  │ 500│ €60/ton│T1–T10│ -€30k │ │
│ │REC   │ own gen     │1000│ €25    │T1–T30│ +€100k│ │
│ └──────────────────────────────────────────────────┘ │
│                                                        │
│ Total Locked Value: €325k                            │
│ Unhedged Exposure: 40%                               │
│                                                        │
│ [New Contract] [Close Position] [Analyze Risk]      │
│                                                        │
└────────────────────────────────────────────────────────┘
```

## Tab 4: ANALYTICS & Reporting

### Market Analysis

```
┌─ MARKET ANALYSIS ────────────────────────────────────────┐
│                                                           │
│ PRICE EVOLUTION (Last 10 Turns)                         │
│ ┌──────────────────────────────────────────────────────┐│
│ │ Price (€/MWh)                                        ││
│ │  60 │        /\                    /\               ││
│ │     │       /  \    /\            /  \              ││
│ │  50 │      /    \  /  \  /\      /    \            ││
│ │     │     /      \/    \/  \    /      \           ││
│ │  40 │    /                  \  /        \          ││
│ │     │   /                     \/          \         ││
│ │  30 │__/                                   \__      ││
│ │     T1  T2  T3  T4  T5  T6  T7  T8  T9 T10       ││
│ │  Actual ─── | Your Avg Bid ─ – – | Forecast ···  ││
│ └──────────────────────────────────────────────────────┘│
│                                                           │
│ MARKET CONCENTRATION (HHI)                              │
│ ┌────────────────────────────────────────────────────┐│
│ │ Your Market Share: 8.2% (+0.3%)                  ││
│ │ GenCo-A:          25.0% HHI = 2,100 (moderate)  ││
│ │ GenCo-B:          20.5%                          ││
│ │ GenCo-C:          18.3%                          ││
│ │ Others (4):       28.0%                          ││
│ │ [View detailed rankings]                         ││
│ └────────────────────────────────────────────────────┘│
│                                                           │
│ Your Performance vs. Market                            │
│ ┌────────────────────────────────────────────────────┐│
│ │ Avg Bid Price: €42/MWh (below market €45)        ││
│ │ Bid Acceptance Rate: 92%  (high)                 ││
│ │ Forecast Accuracy: 87%    (good)                 ││
│ │ [Detailed statistics...]                         ││
│ └────────────────────────────────────────────────────┘│
│                                                           │
└───────────────────────────────────────────────────────────┘
```

### Network Status

```
┌─ NETWORK TOPOLOGY & CONGESTION ─────────────────────────┐
│                                                          │
│  [Interactive Map Visualization using D3.js/Plotly]   │
│                                                          │
│        ┌─────── North ────────┐                       │
│        │  (Wind: 200 MW)      │                       │
│        │  Price: €22/MWh      │                       │
│        └────────┬────────┘                             │
│                 │  [TL-01]  (Loading: 78%)            │
│                 │  2000 MW capacity                    │
│                 ▼                                       │
│        ┌─────── Center ───────┐                       │
│        │  (Coal: 500 MW)      │  All: Congestion:    │
│        │  (Gas: 300 MW)       ├─────────────────────   │
│        │  Demand: 1200 MW     │  • TL-01: 78% [WARN]  │
│        │  Price: €45/MWh      │  • TL-02: 42%         │
│        └────┬───────┬─────┘  │  • TL-03: 65%         │
│             │ TL-02 │             │  • TL-04: 88% [WARN]  │
│      ┌──────▼──┬──────▼─────────┐                     │
│      │        │                 │                      │
│      ▼        ▼                 ▼                      │
│    South    East              (Offline)             │
│                                                          │
│ [Customize] [N-1 Analysis] [Export Map]              │
│                                                          │
└──────────────────────────────────────────────────────────┘
```

## Responsive Design

### Mobile Version (Tablet Friendly)

- Collapsible sidebar navigation
- Single-column layout with scrollable cards
- Touch-friendly buttons (min 44x44 px)
- Simplified view (key metrics only in portfolio)

## Color Scheme & Styling

- **Primary**: Electricity Blue (#0066CC)
- **Success**: Green (#00AA00) — profitable, accepted bids
- **Warning**: Yellow (#FFAA00) — maintenance warnings, high prices
- **Alert**: Red (#CC0000) — failures, critical events
- **Neutral**: Gray (#666666) — historical data

- **Plant Status**:
  - Green border: Online
  - Red dashed: Offline (maintenance)
  - Orange outline: Limited capacity

---

**Document Version**: 1.0  
**Last Updated**: February 24, 2026