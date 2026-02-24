# Detailed Game Scenarios & Learning Progressions

## Beginner Scenario: "First Day of Trading" (5 Turns)

### Objectives
- Learn basic mechanics (bid, clear, settle)
- Understand cost vs. price
- Make first profit

### Setup
```
Players: 1 human + 3 AI (conservative)
Network: Single node (no congestion complexity)
Plants: 3 total
  - Coal (500 MW): €35/MWh marginal cost
  - Gas (200 MW): €55/MWh marginal cost
  - Wind (150 MW): €0/MWh marginal cost
Base Demand: 3000 MW
Starting Capital: €1M per player
```

### Tutorial Sequence

**Turn 1: Bid Input**
- Prompt: "You own a 500 MW coal plant costing €35/MWh to run.
  Today's forecast demand is 3100 MW.
  Enter your bid for tomorrow (quantity and price)."
- Suggested bid: 300 MW @ €40/MWh → expected revenue €12k
- System shows merit order visualization
- Submit bid → Confirm

**Turn 2: Market Results**
- Actual demand: 3050 MW (forecast +50 MW)
- Market clearing:
  1. Wind: 150 MW @ €0
  2. Coal accepted: 300 MW @ €40
  3. Gas accepted: 200 MW @ €55
  4. MCP = €40/MWh (coal was marginal)
  - Your coal accepted at €40/MWh
- Revenue: 300 MW × €40 = €12,000
- Cost: 300 MW × €35 = €10,500
- Profit: €1,500
- Cash balance: €1,001,500
- Lesson: Conservative bidding works; coal made profit

**Turns 3-4: Experiment with Pricing**
- Turn 3: Try aggressive bid (lower price)
  - Bid 400 MW @ €36 → MCP becomes €36
  - Your revenue: 400 × €36 = €14,400
  - Profit: €14,400 - €14,000 = €400
  - Lesson: More volume but thinner margin (total profit lower)

- Turn 4: Try higher price
  - Bid 250 MW @ €50 → MCP €55 (Gas becomes marginal)
  - Your bid REJECTED (above clearing price)
  - Revenue: €0
  - Lesson: Pricing too high → missed market

**Turn 5: Capstone**
- Demand forecast: 3200 MW (high)
- Suggestion: "Try to maximize profit given high demand"
- Player decides strategy → execute → Assess result

### Learning Outcomes
✓ Bid mechanics
✓ Price discovery & merit order
✓ Cost-revenue-profit relationship
✓ Bid acceptance sensitivity

---

## Intermediate Scenario: "Grid Stress" (15 Turns)

### Objectives
- Understand multi-zone networks & congestion
- Navigate transmission constraints
- Use financial hedges (FTR)

### Setup
```
Players: 1-3 humans + 2 AI (balanced)
Network: 3 zones (North, Center, South)
  - North-Center Line: 2000 MW capacity, often congested
  - Center-South Line: 1500 MW capacity, rarely congested
  
Plants: 9 total
  - North: Wind 400 MW (€0/MWh), Gas peaker 200 MW (€60/MWh)
  - Center: Coal 500 MW (€32/MWh), Nuclear baseload 1000 MW (€10/MWh)
  - South: Solar 200 MW (€0/MWh), Gas 300 MW (€50/MWh)
  
Base Demand:
  - North: 400 MW
  - Center: 1200 MW
  - South: 1000 MW [optional: increases to 1400 on Turn 8]

Players: Typically different regions (GenCo-North, GenCo-South, etc.)
Starting Capital: €2M each
```

### Player Assignments
- **You**: GenCo operating in Center (Coal 500 MW, Nuclear 1000 MW)
- **AI-North**: Owns Wind farm, cost-cutting strategy
- **AI-South**: Gas-heavy, profit-maximizing

### Turn-by-Turn Progression

**Turns 1-3: Normal operation**
- Demand normal, winds steady
- Coal regularly accepted at €32-38 rangeCongestion: Occasional on N-C line
- Bid strategy: Mix of high (for scarcity) and low (for volume)

**Turn 4: Policy Announcement**
- Carbon tax increases to €70/ton (was €50)
- Coal cost now: €32 + (0.9 × €70) = €95/MWh
- Reaction: Wind becomes favorite, coal pushed out of merit order
- Strategy prompt: "Adjust your bids. Coal less competitive now."
- Expected: Lower accepted quantities from coal

**Turn 5-6: Investment Decision**
- Optional: "Invest €400M in Solar farm (200 MW) in South region"
- Lead time: 2 turns (ready Turn 7)
- Financing options: Loan (€10k/day interest) or cash (opportunity cost)
- Strategic question: Will renewables be profitable long-term?

**Turns 7-10: New Entrant Strategy**
- Solar farm online if player invested
- Demand surge in South (1400 MW from Turn 8 onwards)
- Congestion on South-Center line increases
- South-region prices spike (€70+/MWh) while North stays (€20/MWh)
- Opportunity: Buy FTRs from South-to-Center to lock in spread

**Turn 8: Demand Shock**
- Sudden heat wave: Demand increases ±20%
- South demand jumps to 1400 MW
- Congestion: North-Center line now frequently overloaded (>100%)
- Nodal prices: South €90/MWh, Center €50/MWh, North €15/MWh
- Player action: Decisions made under urgency
- Complex outcomes: Can a late investment (Turn 5) pay off by now?

**Turns 9-15: Steady-state optimization**
- Establish optimal portfolio across regions
- Use FTR hedges if purchased
- Assess profitability of investments

### Learning Outcomes
✓ Multiple regions & transmission constraints
✓ Nodal pricing & congestion arbitrage
✓ Investment decision-making
✓ Financial hedging strategy (FTRs)
✓ Policy adaptation

---

## Advanced Scenario: "Energy Transition" (30 Turns)

### Objectives
- Long-term strategic planning
- Environmental policy impact
- Portfolio optimization under changing policy

### Setup
```
Players: 2-4 human (ideally different regions)
Full network: 4 zones, 8 buses, 12 transmission lines
Full generation fleet: Coal, Gas CCGT, OCGT, Nuclear, Wind, Solar, Hydro, Battery
Market types: Day-ahead + Intraday + Ancillary services
Financial instruments: Forward contracts, FTRs, PPAs, Cap/Floor options, REC trading
Environmental policies: Carbon tax (escalating), RPS mandates (tightening)
Stochastic events: Plant outages, demand shocks, transmission failures, fuel price spikes

Base Demand: 6000 MW total (varies by hour seasonally)
Starting Portfolio (example): 
  - GenCo-A: Large coal operator (500 MW coal, 300 MW gas) — traditional
  - GenCo-B: Gas-focused (400 MW CCGT, 100 MW OCGT) — flexible
  - GenCo-C: Renewable pioneer (300 MW wind, 200 MW solar) — green
  - GenCo-D: Hydro operator (500 MW hydro, 100 MW battery) — storage

Starting Capital: €3M each
Game Duration: 30 turns (30 days)
```

### 3-Phase Campaign Structure

**Phase 1: Baseline Operations (Turns 1-10)**

```
Carbon Tax: €25/ton (rising €5 per 5 turns)
RPS Mandate: 20% (rising 10% per 10 turns)

GenCo-A (Coal): Profits good early, but cracks showing
  - T1-5: High profitability, dominates day-ahead market
  - T6-10: Cost rising as carbon increases; loses market share to Gas
  
GenCo-B (Gas): Balanced, adapts well
  - Steady profits, flexible assets pay off
  
GenCo-C (Renewables): Subsidized but expensive upfront
  - Low fuel costs offset high CAPEX/depreciation
  - RPS mandates create artificial demand (RECs valuable)
  
GenCo-D (Hydro): Stable, seasonal variation
  - Storage provides arbitrage opportunity in high-demand hours
```

**Investment Decisions** (mid-Phase-1):
- GenCo-A considers: Retire coal plants? Invest in gas?
- GenCo-B: Expand CCGT capacity? Enter renewable market?
- GenCo-C: Build more renewables or diversify to gas?
- GenCo-D: Upgrade battery storage for market opportunities?

**Phase 2: Energy Transition Acceleration (Turns 11-20)**

```
Carbon Tax: €50-70/ton (coal now uneconomical)
RPS Mandate: 30-40% (renewable shortage creates opportunity)
Market Dynamics: Renewable oversupply during windy/sunny periods, undersupply at night
New technology: Battery storage becomes economical

GenCo-A (Coal): Crisis phase
  - By T15, coal plants worth zero (can't compete on merit order)
  - Options: Invest in conversion (coal-to-gas retrofit), battery storage, or exit
  - Financial options: Loan for conversion (expensive) or sell batteries at loss
  
GenCo-B (Gas): Prime position
  - CCGT plants highly profitable (flexible peaking)
  - Loads dispatch as needed to match variable renewables
  - Investment: OCGT peaker expansion to capture high-price peaks
  
GenCo-C (Renewables): Explosive growth
  - RECs in shortage, prices €40-60 (were €15-20)
  - Expansion possible with equity or debt financing
  - But overcapacity risk if all players invest simultaneously
  
GenCo-D (Hydro + Battery): Storage is king
  - Pumping water when prices low (night), selling when high (day)
  - Battery dispatch optimization crucial
  - Investment: Expand battery to 500 MWh (profit-driver)
```

**Phase 2 Strategic Tension**:
- Can coal operator survive transition?
- If coal attempts conversion, how to finance?
- Renewable oversupply → price crashes in windy hours
  - Negative prices possible (€-20/MWh)
  - Wind must curtail or pay to generate
  - Storage operators profit (buy cheap, sell expensive)

**Turn 15 Shock Event**:
- Transmission line failure (2 of 4 lines)
- Renewable generation stuck in North (where it's produced) vs. demand in South
- Price spread: North €-10/MWh (oversupply), South €80/MWh (undersupply)
- Strategic options:
  - Play congestion spread (buy FTRs retroactively for next period)
  - Curtail renewable generation (painful)
  - Activate reserve contracts (ramp up gas, dispatch battery)
- Outcome: Winners and losers based on foresight

**Phase 3: Mature Clean Grid (Turns 21-30)**

```
Carbon Tax: €100/ton (fossil fuels nearly phased out except peakers)
RPS Mandate: 60% (regulatory requirement, not constraint anymore)
Market State: Wind/solar dominant, Hydro/Battery essential for balancing

GenCo-A (Coal): Surviving operator
  - 1-2 coal plants retrofitted to gas or shut down
  - Reduced market share but profitable in niche (winter peaking)
  - Financially strained but competitive on variable costs
  
GenCo-B (Gas): Still profitable but facing pressure
  - CCGT/OCGT fleets fully utilized only in peak hours
  - Low capacity factors (30-40%) vs. golden years (60-70%)
  - Profit margins thin due to competition
  
GenCo-C (Renewables): Market leader
  - Largest generation fleet by MW installed
  - But capacity factors still 35-45% (wind/solar not baseload)
  - RECs less valuable as RPS mandate satisfied
  - Profitability depends on favorable government auctions & PPAs
  
GenCo-D (Hydro + Battery): Most valuable assets
  - Hydro: Stable, always profitable, limited expansion opportunity
  - Battery: Highly utilized, substantial daily cycling profit
  - Capacity constraints: Can't expand arbitrage fast enough
  - Opportunity: Sell ancillary services (FCR, aFRR) for additional revenue
```

**Endgame Competition**:
- Market consolidation possible (weaker players bought out)
- Data shows: **In real energy markets, ~50% of coal operators eventually exit**
- Educational insight: Transition is inevitable but disruptive

### Learning Outcomes
✓ Long-term strategic planning
✓ Policy adaptation
✓ Technology transition dynamics
✓ Investment under uncertainty
✓ Financial sustainability challenges
✓ Systemic changes (renewables, storage) impact
✓ Survivor strategies (adaptation vs. exit)

---

## Challenge Scenarios (Replayable)

### "Black Swan" — 3-Turn Crisis

**Turn 1**:
- Plant failure: -500 MW capacity out (random selection)
- Demand shock: +25% above forecast
- Transmission line fail: Major congestion

**Turn 2**:
- Continued extreme demand
- Fuel price spike: Coal +40%, Gas +30%
- Market prices soar to €120+/MWh

**Turn 3**:
- Recovery: Demand normalizes
- Line repaired
- Plant attempts startup

**Challenge**: Survive without bankruptcy. Mitigation depends on:
- Forward contracts (locked-in prices help)
- Reserve funds (cash buffer)
- Portfolio diversification (different fuel types)
- Flexible capacity (gas peakers vs. baseload coal)

**Winning Strategies**:
1. Pre-crisis: Maintain 6+ months cash reserve
2. During crisis: Sell forward contracts at spot prices to lock in sales
3. Post-crisis: Invest in resilience (battery storage, geographic diversity)

### "Greenfield Entrant" — New Player at Turn 15

**Scenario**: Player joins game at Turn 15 (halfway through a 30-turn campaign)
- Existing players have established portfolios & market share
- Entrant starts with €2M (disadvantage vs. incumbents' €4-8M)
- Incumbent plants already depreciated (lower cost structure)

**Challenge Options**:
- **Option A (Aggressive)**: Invest heavily in cheap renewable capacity, undercut on price
  - Risk: Overcapacity, price crash
  - Reward: Market share + future value

- **Option B (Niche)**: Invest in peaker (OCGT) capacity, target scarcity periods
  - Profit on high-price events only
  - Less capital required

- **Option C (Conservative)**: Operate existing leased capacity, save capital
  - Lowest risk, lowest profit
  - Build reserves for later investment

---

**Document Version**: 1.0  
**Last Updated**: February 24, 2026