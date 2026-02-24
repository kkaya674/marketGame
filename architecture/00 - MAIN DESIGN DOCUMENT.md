# Electricity Market Simulation Game — Comprehensive Design Document

## Executive Overview

This document presents a detailed design for a realistic, academically-grounded yet engaging multiplayer electricity market simulation game. The game integrates day-ahead markets, intraday trading, ancillary services markets, physical network constraints with power flow analysis, and optimization tools into a single platform.

The design draws heavily from **Stanford University's Energy Market Game (EMG)** project — featuring GenCo, Retailer, VPU (Virtual Power Unit), and Trader roles with nodal pricing, FTRs, environmental policies, and multi-node networks — and from **ASSUME Framework**, an open-source agent-based simulation toolkit for European electricity markets with reinforcement learning integration.

### Key Innovations Over Previous Versions

1. **Daily Demand Volatility**: Actual demand deviates ±10-20% from forecast, creating realistic price dynamics
2. **Forced Maintenance Events**: Plants randomly go offline (3-8% daily probability) with advance notice
3. **Transmission Infrastructure Failures**: Grid lines fail 3-5% daily with congestion impacts
4. **Zero Blackout Guarantee**: Grid never fails catastrophically; always remains stable
5. **Comprehensive Economic Models**: Includes cap-and-trade, FTR markets, ancillary services, forward contracts

---

## System Architecture

### Backend Technology Stack

- **Framework**: Python Flask or FastAPI
- **Database**: SQLite (development) with SQLAlchemy ORM
- **Power Flow Engine**: pandapower (AC/DC power flow, Optimal Power Flow)
- **Optimization Engine**: Pyomo (LP, MILP, NLP with CBC, GLPK, Gurobi solvers)
- **Real-Time Communication**: WebSocket (Flask-SocketIO)

### Frontend Technology Stack

- **Web Interface**: React or Vue.js (SPA)
- **Network Visualization**: D3.js or Plotly (interactive grid maps)
- **Charts & Analytics**: Plotly / Chart.js (merit order curves, price graphs, load profiles)

### Database Schema (Key Tables)

| Table | Purpose |
|-------|---------|
| `users` | User credentials, roles, authentication |
| `games` | Game sessions, configuration, state |
| `players` | Player roles, cash balance, assets |
| `buses` | Network nodes (substations), voltage levels |
| `lines` | Transmission lines (capacity, impedance, length) |
| `transformers` | Transformer parameters, tap settings |
| `generators` | Generation units (type, capacity, cost, emissions) |
| `loads` | Demand profiles (per bus, hourly) |
| `bids` | Day-ahead, intraday, ancillary service bids |
| `market_results` | Market clearing prices, nodal prices, dispatch |
| `contracts` | Forward agreements, FTRs, PPAs, capacity contracts |
| `powerflow_results` | Line loadings, voltages, losses, congestion status |
| `ancillary_results` | Reserve activation, balancing market settlements |
| `carbon_market` | Emission allowances, carbon prices, trading |
| `events` | Stochastic events (outages, demand shocks, rate changes) |

---

## User Management & Roles

### Authentication

User login system built with Flask-Login and SQLAlchemy. Passwords hashed with `werkzeug.security` (bcrypt or PBKDF2).

### Role-Based Access Control

| Role | Permissions |
|------|------------|
| **System Admin** | Game creation/deletion, network topology editing, user management, market parameters, power flow execution |
| **Game Master (GM)** | Game administration, turn advancement, market rule activation, player balance adjustments |
| **GenCo (Generator)** | Plant portfolio management, bidding, investment/retirement decisions, contract negotiation |
| **Retailer** | Demand management, wholesale procurement, retail price setting, demand response |
| **Trader** | Financial instrument trading (FTR, carbon, REC), derivatives, basis trading |
| **TSO (System Operator)** | Grid security, ancillary service procurement, redispatch, congestion management |
| **Observer** | Read-only access to market results and grid status |

---

## Physical Network & Geographic Structure

### Network Topology with pandapower

The game incorporates a realistic power system network using pandapower, supporting:
- Buses (nodes): substations at various voltage levels
- Lines: transmission corridors with impedance, capacity limits
- Transformers: voltage level conversion, tap changers
- Generators: player-owned and system generators
- Loads: demand at each bus
- Storage units: batteries, pumped hydro
- HVDC lines: long-distance transmission

### Geographic Zones (Example: Modified European Grid)

```
┌─────────────────────────────────────────┐
│  NORTH ZONE (Wind-Heavy)                │
│  - 2 buses, 500+ MW wind capacity       │
│  - Low baseline demand                  │
└────────────┬───────────────────────────┘
             │ 2000 MW TL (Congestion potential)
             │
┌────────────┴───────────────────────────┐
│  CENTER ZONE (Industrial Hub)           │
│  - 3 buses, mixed generation            │
│  - High baseline demand (800+ MW)       │
│  - Coal/Nuclear/Gas baseload            │
└────────────┬───────────────────────────┘
             │ 1500 MW TL
             │
┌────────────┴───────────────────────────┐
│  SOUTH ZONE (Solar + Gas)               │
│  - 2 buses, solar/CCGT                  │
│  - Moderate demand                      │
└────────────┬───────────────────────────┘
             │ 1200 MW TL
             │
┌────────────┴───────────────────────────┐
│  EAST ZONE (Hydro/Storage)              │
│  - 1 bus, pump storag + hydro           │
│  - Low demand, storage flexibility      │
└─────────────────────────────────────────┘
```

Zonal structure enables:
- Geographic arbitrage opportunities
- Congestion-based price differentials
- Regional planning strategies
- N-1 contingency analysis

### pandapower Network Model Example

```python
import pandapower as pp

net = pp.create_empty_network()

# Create buses (nodes)
b_north = pp.create_bus(net, vn_kv=380, name="North_380kV", zone="North")
b_center = pp.create_bus(net, vn_kv=380, name="Center_380kV", zone="Center")
b_south = pp.create_bus(net, vn_kv=380, name="South_380kV", zone="South")
b_east = pp.create_bus(net, vn_kv=380, name="East_380kV", zone="East")

# Create transmission lines with capacity constraints
pp.create_line_from_parameters(net, from_bus=b_north, to_bus=b_center,
    length_km=150, r_ohm_per_km=0.06, x_ohm_per_km=0.3,
    c_nf_per_km=11, max_i_ka=2.0, name="North-Center TL")

# Create generators (player-owned)
gen_wind = pp.create_gen(net, bus=b_north, p_mw=400, vm_pu=1.02,
    name="GenCo_A_WindFarm", type="WP", controllable=True)
gen_coal = pp.create_gen(net, bus=b_center, p_mw=500, vm_pu=1.00,
    name="GenCo_B_CoalPlant", type="Coal", controllable=True)

# Create demands (exogenous, varies stochastically)
pp.create_load(net, bus=b_center, p_mw=800, q_mvar=200, name="Center_Industrial")
```

---

## Market Structures & Trading Mechanisms

### Day-Ahead Market (Primary Trading Platform)

The main market where players submit generation bids for the next 24 hours.

**Bid Structure**:
- Each GenCo submits (Quantity MW, Price €/MWh) pairs per generation unit
- Multi-block bids supported: 0–100 MW @ 25 €/MWh, 100–200 MW @ 35 €/MWh, etc.
- Minimum stable generation levels
- Startup costs and minimum run times reflected

**Market Clearing (Merit Order Dispatch)**:
1. All bids sorted in ascending price order
2. Cheapest bids accepted first until demand met
3. Last accepted bid sets Market Clearing Price (uniform pricing)
4. All accepted bids paid at MCP regardless of their actual bid price

**Nodal Pricing with LMP (Locational Marginal Pricing)**:

When transmission constraints bind, prices differ by location:

$$LMP_i = \lambda_{energy} + \lambda_{congestion,i} + \lambda_{loss,i}$$

- $\lambda_{energy}$: Base marginal cost to serve demand
- $\lambda_{congestion,i}$: Cost of transmitting to node $i$ (if constrained)
- $\lambda_{loss,i}$: Marginal transmission loss cost at node $i$

Example: During North-Center congestion:
- Center price: 55 €/MWh
- North price: 35 €/MWh (cheaper to generate locally, congestion discount)
- South price: 62 €/MWh (expensive to transmit north, congestion premium)

### Intraday Market (Continuous Trading)

Opens after day-ahead closes; allows position adjustment based on updated forecasts.

- **Continuous matching**: Orders matched immediately when prices cross
- **Gate closure**: 30 minutes before delivery
- **Pay-as-bid pricing**: Each trade at its negotiated price
- **Use cases**:
  - Adjust for wind/solar forecast updates
  - Hedge day-ahead positions
  - Capitalize on price movements

### Balancing & Ancillary Services Markets

Three primary European balancing products modeled:

| Product | Activation Time | Duration | Use Case |
|---------|-----------------|----------|----------|
| **FCR** (Frequency Containment Reserve) | Automatic, <2s | Continuous | Frequency support (±50 mHz) |
| **aFRR** (auto Frequency Restoration) | Automatic, <30s | 5–15 min | Restore frequency to 50 Hz |
| **mFRR** (manual Frequency Restoration) | Manual, <15 min | 15+ min | Manual balancing by TSO |

**Procurement**:
- Day-1, 12:00: TSO announces reserve requirements for each 4-hour block
- Capacity auction: Fixed payment for making capacity available
- Energy auction: Variable payment if activated
- Unit constraint: Capacity allocated for reserves cannot be bid in energy market

---

## Demand Volatility System (NEW)

### Forecast vs. Reality

**Day-Ahead Forecast Phase**:
- Base demand calculated: 5000 MW
- Forecast published with confidence interval: 5000 ±300 MW (±6%)
- Players bid assuming this demand

**Real Demand Execution Phase** (next day):
- Actual demand: 5000 × (1 ± random shock)
- Shock magnitude: ±10–20% with probability distribution
- Examples:
  - Normal day: 5100 MW (actual +2%)
  - Heat wave: 5850 MW (actual +17%)
  - Industrial shutdown: 4300 MW (actual -14%)

### Demand Shock Distribution

| Event Type | Frequency | Demand Impact | Price Effect | Duration |
|-----------|-----------|---------------|--------------|----------|
| Heat/Cool Wave | 5% daily | ±15-25% | ±40-60% | 3-7 days |
| Industrial Shutdown | 3% daily | -10-15% | -30-40% | 1-2 days |
| Supply Shock (neighbor) | 4% daily | ±5-10% | ±20-30% | Same day |
| Normal Variation | Daily | ±5-8% | ±10-20% | N/A |
| Major Event | 2% daily | +5-15% | +20-35% | 1 day |

### Strategic Implications

**What happens when demand spikes?**
- Forecast: 5000 MW @ €55/MWh
- Actual: 5750 MW (heat wave)
- Shortage requires expensive generation
- Last-marginal unit (perhaps peaker plant @ €120/MWh) sets price
- Real market clearing price: €95/MWh (75% above forecast!)

**Forecast error = Profit/Loss opportunity**:
- Conservative bidders (higher reserve margin): Stable but lower profit
- Aggressive bidders (tight supply): High profits when lucky, losses when demand falls

---

## Transmission Infrastructure & Grid Stability

### Transmission Line Outages

**Failure Probability**: 3-5% per line per day (based on utility statistics)

**Timeline example**:
```
Day 5: North-Center TL (2000 MW capacity) fails
Alert: "Major transmission line offline, capacity reduced to 1000 MW"

Day 5-6: 
- Remaining lines congested
- Prices spike to €75/MWh (scarcity premium)
- North generators have advantage (local supply)
- South generators must pay congestion cost

Day 7: Line repaired, prices normalize
```

### Grid Stability Guarantee (Critical)

**The game never experiences blackouts or load shedding.**

If supply is insufficient during transmission constraints:
1. System operator activates emergency procedures:
   - Calls for maximum possible generation
   - Offers premium prices (€200+/MWh) for emergency capacity
   - Activates demand response contracts
   - Can shed non-critical loads (but this carries massive penalties)

2. Grid always remains stable:
   - All paying customers get electricity
   - System balances automatically
   - No cascading failures

3. From player perspective:
   - Your bids always settle
   - Prices reflect scarcity when constrained
   - Constraints create trading opportunities
   - Grid reliability bonus payments available

### Congestion Patterns

Typical congestion scenarios in the example network:

**Scenario 1: North-South Bottleneck**
- North has cheap wind (€20/MWh), South has expensive gas (€60/MWh)
- Limited transmission capacity → cannot transport all wind south
- Result: Negative prices in North (can't give away power), high prices in South

**Scenario 2: N-1 Contingency**
- Single line failure reduces zone connectivity
- System operator requires higher local reserve
- Expensive local units must stay online
- Even if not needed for generation, they're paid for reserve

**Scenario 3: Cascading Congestion**
- Multiple lines fail simultaneously (rare, 1-2% probability)
- Network becomes fragmented
- Regional market separation
- Extreme price differences possible

---

## Forced Maintenance System (NEW)

### Maintenance Probability by Plant Type

| Plant Type | Probability | Typical Interval | Duration | Cost |
|-----------|-------------|-----------------|----------|------|
| Coal (350 MW) | 7.5% per day | ~13 days | 1-3 days | €200k |
| Gas CCGT (200 MW) | 7.5% per day | ~13 days | 1-2 days | €100k |
| Nuclear (1000 MW) | 5.5% per day | ~18 days | 2-4 days | €500k |
| Wind Farm (150 MW) | 3.5% per day | ~29 days | 1 day | €50k |
| Solar Array (80 MW) | 3.5% per day | ~29 days | <1 day | €30k |
| Hydro (500 MW) | 4.5% per day | ~22 days | 1-2 days | €150k |

### Maintenance Events Timeline

**Scheduled Maintenance (Advance Notice)**:
```
Day 3: System announces Coal Plant #1 will be down Day 5-6
Alert: "Scheduled maintenance: -350 MW capacity"

Player options:
- Adjust day-ahead bids (reduce from 350 MW position)
- Bid other plants higher
- Prepare emergency budget

Day 5-6: Plant offline
- Cannot generate
- Still pays fixed operating costs (€5-10k/day)
- Lost revenue: 350 MW × (day-ahead price) × 2 days

Day 7: Plant back online
- Back to full operation
- Competitor filled that market gap → lost market share
```

**Unscheduled Emergency Failure**:
```
Day 10: During bidding for Day 10 → Coal Plant fails suddenly
Alert: "EMERGENCY OUTAGE: Coal Plant #1 (-350 MW)"

Consequences:
- Day 10 bid is already submitted (can potentially be reduced but with penalties)
- Instant capacity loss
- Competitors with available capacity benefit
- Player may face contract breach penalties

Day 10-11: Emergency repairs (20-30% premium)
- Standard repair cost: €50k + 2 days
- Expedited repair cost: €65k + 1 day (30% premium for speed)

Day 12: Online again
```

### Portfolio Diversification Impact

**Scenario A: Concentrated Fleet**
- 4× Coal plants (all 7.5% failure rate)
- Expected daily failure: ~24% chance one is down
- High variance in capacity
- Risky but manageable financially

**Scenario B: Diversified Fleet**  
```
2 × Coal (7.5% each)      = Weighted 7.5%
1 × Gas CCGT (7.5%)      = Weighted 7.5%
2 × Wind (3.5% each)     = Weighted 3.5%
1 × Hydro (4.5%)        = Weighted 4.5%
Average daily failure: ~5.3% chance one unit down
```
Lower variance, more predictable revenue

---

## Asset Classes & Generation Portfolio

### Plant Parameters

| Type | Capacity | Marginal Cost | Startup | CO₂ | Ramp | CAPEX | Lifetime |
|------|----------|---------------|---------|-----|------|-------|----------|
| Nuclear | 500-1600 MW | €8-12 | €500k | 0 | 5 MW/min | $10-15B | 60 yr |
| Coal | 200-800 MW | €30-45 | €50k | 0.9 | 10 MW/min | $2-4B | 40 yr |
| CCGT | 100-600 MW | €40-65 | €15k | 0.37 | 30 MW/min | €800M | 30 yr |
| OCGT | 50-200 MW | €70-100 | €5k | 0.55 | 50 MW/min | €400M | 20 yr |
| Wind | 50-400 MW | €0 | €0 | 0 | Variable | €2-3M/MW | 20 yr |
| Solar | 20-300 MW | €0 | €0 | 0 | Variable | €1-2M/MW | 20 yr |
| Hydro (Run) | 100-1000 MW | €3-8 | €0 | 0 | 100 MW/min | €5-7B | 80 yr |
| Pumped Hydro | 50-500 MW | Variable | €0 | 0 | 80 MW/min | €3-5B | 60 yr |
| Battery (BESS) | 10-200 MW / 50-1000 MWh | Variable | €0 | 0 | Instant | €400-600k/MW | 10-15 yr |

### Renewable Energy Stochasticity

**Wind Generation Profile**:
$$P_{wind}(t) = P_{capacity} \times CF(t) \times (1 + \epsilon(t))$$

where:
- $CF(t)$ = Capacity factor (0-100%, from weather)
- $\epsilon(t)$ = Forecast error (normal distribution, σ=10%)

Hourly wind output varies:
- Low wind day: 10-20% of capacity all day
- Normal day: 30-50% avg (peaks @ night)
- High wind day: 60-90% capacity
- Storm day: 80-95% but risk of automatic curtailment

**Solar Generation Profile**:
$$P_{solar}(t) = P_{capacity} \times GHI(t) / GHI_{ref} \times (1 + \epsilon(t))$$

Fully predictable day-day, but:
- Cloud cover forecasts improve through day
- Intraday market allows adjustment
- Strong noon peak, zero night generation

### Investment & Retirement Decisions

Players can expand/contract their portfolio every N turns:

**New Plant Investment**:
- Lead time: Nuclear 5 turns, Wind 2 turns, Coal 4 turns, Gas 2 turns
- CAPEX financing: Via bank loans or equity (reduces cash/profit)
- ROI timeline: Coal 10-15 years, Wind 6-8 years, Nuclear 20+ years

**Plant Retirement**:
- Decommissioning costs: 10-20% of CAPEX
- Tax treatment (losses, early retirement penalties)
- Regulatory constraints (minimum capacity reserve requirements)

---

## Financial Instruments & Derivative Markets

### Contract Types (After Stanford EMG)

| Instrument | Structure | Use Case | Risk Hedged |
|-----------|-----------|----------|------------|
| **Forward Swap** | Fixed price delivery over period | Stabilize revenue | Spot price volatility |
| **FTR** (Financial Transmission Right) | Receives congestion rent differential | Hedge transmission risk | Congestion cost swings |
| **PPA** (Power Purchase Agreement) | Long-term renewable offtake @ fixed price | Revenue certainty | Wholesale price risk |
| **Capacity Contract** | Guaranteed fixed payment for available capacity | Revenue floor | Forced outage losses |
| **Price Floor/Ceiling** | Option to buy/sell at strike if market crosses | Downside protection | Price extremes |
| **Carbon Allowance** | Right to emit 1 ton CO₂ (cap-and-trade) | Compliance | Carbon price swings |
| **REC** (Renewable Electricity Certificate) | Proof of 1 MWh renewable generation | Compliance tool | RPS mandate fulfillment |

### OTC & Exchange Trading

**OTC (Over-The-Counter)**:
- Direct bilateral offers between players
- Custom terms, flexible maturity
- No exchange fees
- Credit risk between parties

**Exchange-Based**:
- Central counterparty clearing (credit risk eliminated)
- Standardized contracts
- Daily settlement
- Tight bid-ask spreads

### Short Selling Rules (Optional)

Players can take negative positions (owe power):
- Useful for: hedging long exposure, arbitrage
- Requires good credit rating
- EOG (end-of-game) settlement: must buy back or face heavy penalties

---

## Environmental Policies

### Carbon Pricing Mechanisms

**Base Scenario: Fixed Carbon Tax**
- €25/ton CO₂ baseline
- Increases €5/turn every 5 turns (simulating phase-in)
- Applied to all thermal generation

Merit order shift example:
```
No carbon tax:
1. Wind €0/MWh
2. Coal €35/MWh (€30 + €5 O&M)
3. Gas €45/MWh

With €50/ton carbon tax:
1. Wind €0/MWh
2. Gas €45 + (€50×0.37) = €63/MWh
3. Coal €35 + (€50×0.9) = €80/MWh

Result: Gas becomes cheaper than coal!
```

### Cap-and-Trade Emissions Market

- Total annual allowance: 2,000,000 tons CO₂
- Distributed to players via auction or free allocation
- Tradeable: Players buy/sell allowances on exchange
- Penalty: €100/ton for overage
- Strategic: Banking allowances, speculating on future prices

### Renewable Portfolio Standard (RPS)

- Retailers must source X% renewable energy (starts at 20%, increases to 60%)
- Measured via REC ownership
- 1 MWh of renewable generation = 1 REC
- Market for RECs: separate from energy market
- Shortfall penalty: €50/MWh of deficit

---

## Optimization Tools (Pyomo Integration)

### Player-Side Optimization

**Bid Optimization Tool**:

```python
import pyomo.environ as pyo

model = pyo.ConcreteModel()
model.T = pyo.RangeSet(1, 24)  # 24 hours
model.P = pyo.Var(model.T, within=pyo.NonNegativeReals, bounds=(0, P_max))

# Maximize expected profit given price forecast
model.profit = pyo.Objective(
    expr=sum(price_forecast[t] * model.P[t] - marginal_cost * model.P[t] 
             for t in model.T),
    sense=pyo.maximize
)

# Ramping constraints
def ramp_rule(model, t):
    if t == 1: return pyo.Constraint.Skip
    return -ramp_rate <= model.P[t] - model.P[t-1] <= ramp_rate
model.ramp = pyo.Constraint(model.T, rule=ramp_rule)

# Minimum stable generation
def min_gen_rule(model, t):
    return model.P[t] >= min_stable_gen if t in online_hours else 0
model.min_gen = pyo.Constraint(model.T, rule=min_gen_rule)

solver = pyo.SolverFactory('cbc')
solver.solve(model)
```

**BESS Optimization**:

Optimal charging/discharging considering energy prices, round-trip losses, and battery degradation.

**Portfolio Optimization**:

Multi-unit coordination across day-ahead, intraday, and ancillary services simultaneously.

### System-Side Optimization (TSO/Admin)

- **Security-Constrained Economic Dispatch (SCED)**: Least-cost generation meeting N-1 security criteria
- **Unit Commitment**: Startup/shutdown decisions with minimum run times, ramp constraints
- **Optimal Power Flow (OPF)**: Minimize cost subject to voltage/thermal limits
- **Redispatch**: Congestion relief through post-market unit adjustments

Implementation via pandapower's OPF interface + Pyomo.

---

## Game Mechanics & Turn Structure

### Time Model

Each game turn = 1 day. Daily cycle:

1. **Planning Phase** — Players review portfolios, check forecasts, current prices
2. **Ancillary Services Auction (D-1 09:00)** — FCR/aFRR/mFRR capacity bids due
3. **Day-Ahead Bidding (D-1 12:00)** — 24-hour energy bids for next day submitted
4. **Market Clearing** — Merit order dispatch computed, MCP announced
5. **Intraday Trading (D-1 15:00 – D)** — Continuous order matching for position adjustments
6. **Real-Time Operation** — Demand realized, power flow executed, ancillary activation
7. **Settlement** — All transactions finalized, cash flows updated
8. **Investment Phase** — New plant construction/retirement (every 5 turns)

### Stochastic Events (Randomly Triggered)

Examples:
- **Plant forced outage**: Large generator unexpectedly offline
- **Renewable forecast error**: Wind/solar actual ≠ day-1 forecast
- **Demand shock**: Heat wave or economic disruption
- **Fuel price spike**: Geopolitical event affecting coal/gas prices
- **Transmission failure**: Major line goes down (N-1 scenario)
- **Policy change**: Carbon tax increase, RPS mandate tightens
- **Market manipulation**: Competitor floods market with bids

---

## Detailed Feature Checklist

### Market Features
- ✅ Uniform-price auction (day-ahead)
- ✅ Pay-as-bid auction (intraday, OTC)
- ✅ Zonal & nodal pricing modes
- ✅ Multi-block bids (step functions)
- ✅ Negative price support (renewable surplus)
- ✅ FTR auctions & trading
- ✅ Ancillary services with capacity/energy separation
- ✅ Congestion management (redispatch)

### Network Features
- ✅ N-1 contingency analysis
- ✅ AC/DC power flow calculation
- ✅ Optimal power flow
- ✅ Voltage control & reactive power
- ✅ Transformer tap changers
- ✅ HVDC long-distance transmission
- ✅ Bus voltage regulation
- ✅ Line temperature ratings

### System Features
- ✅ Portfolio management (buy/build/retire plants)
- ✅ Real-time market data dashboards
- ✅ Contract management interface
- ✅ Financial reporting (P&L, balance sheet)
- ✅ Loan/credit facilities
- ✅ Dividend payouts
- ✅ Forced maintenance events with advance warning
- ✅ Emergency plant failures (no warning)
- ✅ Startup/shutdown decisions
- ✅ Reserve capacity obligations

### Analytics & Visualization
- ✅ Merit order curve (with demand slider)
- ✅ Nodal price heatmap (geographic color coding)
- ✅ Line loading visualization (congestion indicators)
- ✅ Price time series (historical 30-turn view)
- ✅ Player financial dashboard
- ✅ Competitor portfolio overview
- ✅ Pmarket share (HHI index)
- ✅ Carbon emission tracking
- ✅ System reliability metrics (LOLP, EUE)

### Educational Modules
- **Beginner**: Single-node, 3 plants, merit order basics
- **Intermediate**: 4-zone network, congestion, FTR hedging
- **Advanced**: Full market (DA+ID+Ancillary), environmental policies, OPF
- **Expert**: Stochastic scenarios, game theory, AI opponents with RL

---

## Implementation Roadmap

### Phase 1 — MVP Foundation (Weeks 1-4)

- User login system (Flask-Login)
- Single-node market with day-ahead auction
- 3-5 plant types with merit order clearing
- Basic UI: bid form, market results display
- Simple financial tracking (cash balance, P&L)

### Phase 2 — Network Integration (Weeks 5-8)

- pandapower multi-node network integration
- AC/DC power flow execution
- Nodal pricing and congestion management
- Line loading visualization
- Transmission line outage events

### Phase 3 — Market Advancement (Weeks 9-12)

- Intraday continuous trading platform
- Ancillary services (FCR, aFRR, mFRR) auctions
- Financial derivatives (FTR, forward contracts, PPA)
- Carbon emission cap-and-trade system
- RPS compliance tracking

### Phase 4 — Optimization & AI (Weeks 13-16)

- Pyomo-based bid optimization tools for players
- AI opponents (rule-based + RL-trained)
- BESS multi-market optimization
- Portfolio optimization dashboard
- Stochastic event system (outages, shocks, policy changes)

### Phase 5 — Polish & Deployment (Weeks 17-20)

- Comprehensive tutorials (guided campaigns)
- Performance optimization & load testing
- Docker containerization
- Comprehensive API documentation
- Educational materials & lesson plans

---

## Design Philosophy & Pedagogical Goals

### Why This Game?

1. **Realism**: Incorporates actual market structures, physics, policies, and stochasticity
2. **Educational Depth**: Teaches supply/demand, optimization, risk management, physics constraints
3. **Engagement**: Unpredictability and strategic depth prevent "solving" the game
4. **Accessibility**: Clear tutorials + progressive difficulty accommodate new players
5. **Plausibility**: Results match real-world market observations and economic principles

### Who Should Play?

- Business/economics students learning renewable energy markets
- Energy professionals seeking strategic insight
- Policy makers understanding market design trade-offs
- Enthusiasts interested in grid operations
- Classroom groups (tournaments, competitions)

### Learning Outcomes

- Understand day-ahead and intraday electricity markets
- Recognize physical constraints (transmission, ramps, outages)
- Optimize generation portfolios given uncertainty
- Evaluate financial hedging strategies
- Assess environmental policy trade-offs
- Apply operations research techniques (optimization, game theory)

---

## Known Limitations & Future Extensions

### Current Scope
- Single electrical region (no inter-regional trading)
- No demand-side bidding (fixed exogenous demand)
- Simplified renewable forecasting model
- No agent-based learning (AI opponents rule-based only initially)

### Future Enhancements
1. **Multi-region coupling**: Connect to neighboring grids, trade across borders
2. **Demand-side participation**: Demand response, VPP aggregation
3. **Advanced renewables**: Real historical wind/solar data
4. **RL-based AI**: Train agents competitively, realistic bidding behavior
5. **Market clearing algorithms**: Test alternative mechanisms (EUPHEMIA, etc.)
6. **Cybersecurity scenarios**: Demonstrate attack impacts on grid
7. **Extreme weather events**: Model climate change impacts on stability

---

## References

[^1]: Energy Market Game | FSI - PESD, Stanford University
[^2]: ASSUME Framework - Agent-Based Electricity Market Simulation, TU Dortmund
[^3]: ASSUME on GitHub - https://github.com/assume-framework/assume
[^4]: Features of the Energy Market Game, Davis et al., 2024
[^5]: pandapower Power Flow Documentation
[^6]: pandapower - Open Source Power System Analysis Tool
[^7]: FlexPower BESS Optimization Model
[^8]: Pyomo Optimization Modeling in Python
[^9]: Flask-Login authentication
[^10]: pandapower Network Modeling
[^11]: Transmission Congestion Management - ZEW
[^12]: Congestion Management Games in Electricity Markets
[^13]: Merit Order Curve Analysis
[^14]: Advanced Nodal Pricing Strategies
[^15]: LMP Implementation Guide - RAP
[^16]: European FCR/aFRR/mFRR Balancing Markets
[^17]: Europe Balancing Power Markets
[^18]: PICASSO & MARI Platforms - European Grid Operators
[^19]: mFRR Manual Balancing - Elia
[^20]: Congestion Management in European Power Networks
[^21]: Pyomo Stochastic Control
[^22]: TU Delft Electricity Market Game
[^23]: pandapower HVDC Support

---

**Document Version**: 2.0 (Integrated with Demand Volatility, Maintenance, and Transmission Systems)  
**Last Updated**: February 24, 2026  
**Status**: Ready for Technical Specification Phase