# Financial Models & Economic Parameters

## Core Economic Model

### Electricity Price Components

**Market Clearing Price** (MCP):
- Determined by marginal generation cost (merit order)
- All accepted bids paid at MCP (uniform pricing)

**Nodal Price** (LMP):
$$LMP_i = \lambda_{energy} + \lambda_{congestion,i} + \lambda_{loss,i}$$

- **Energy**: Base MCP (non-location-specific)
- **Congestion**: 0 if no line congestion; positive if transmission constrained
  - Reflects cost to transmit additional MW to node $i$
- **Loss**: Marginal transmission loss cost
  - Positive in sending area, negative in receiving area

### Revenue Model

**Daily Revenue for GenCo**:
$$R_t = \sum_g (Q_{accepted,g,t} \times LMP_{bus_g,t} - Cost_{g,t})$$

Where:
- $Q_{accepted,g,t}$ = Accepted generation quantity (MW)
- $LMP_{bus_g,t}$ = Nodal price at generator's location
- $Cost_{g,t}$ = Variable + fuel + carbon cost

**Example Calculation**:
```
Generator: Coal Plant, 500 MW capacity, €32/MWh marginal cost
Location: North Bus

Day-Ahead Bid: 350 MW @ €40/MWh

Market Clearing Result:
- All bids <= €42/MWh accepted (MCP = €42)
- Coal bid ACCEPTED: 350 MW
- North nodal price: €40/MWh (€42 - €2 congestion discount)

Revenue Calculation:
- Generation: 350 MW × €40/MWh = €14,000
- Fuel cost: 350 MW × €32/MWh = €11,200
- Profit: €14,000 - €11,200 = €2,800 (before fixed costs)
```

---

## Generation Cost Parameters

### Variable Costs (€/MWh)

| Plant Type | Fuel | O&M | Carbon (€60/ton) | Total |
|-----------|------|-----|-----------------|-------|
| Nuclear | €5 | €3 | €0 | **€8** |
| Coal | €15 | €8 | €54 | **€77** |
| CCGT | €32 | €5 | €22 | **€59** |
| OCGT | €50 | €8 | €33 | **€91** |
| Wind | €0 | €0 | €0 | **€0** |
| Solar | €0 | €0 | €0 | **€0** |
| Hydro | €0 | €2 | €0 | **€2** |
| Battery | €0 | €5 | €0 | **€5** |

(Carbon cost scales with €/ton; above assumes €60/ton)

### Fixed Costs (Daily)

| Plant | Fixed O&M | Depreciation | ROI Target |
|-------|-----------|--------------|-----------|
| Nuclear (1000 MW) | €50k | €80k | €130k |
| Coal (500 MW) | €20k | €30k | €50k |
| CCGT (300 MW) | €10k | €15k | €25k |
| Wind (200 MW) | €5k | €8k | €13k |
| Solar (100 MW) | €2k | €3k | €5k |

---

## Investment Economics

### Capital Expenditure (CAPEX)

| Plant | Capacity | CAPEX | $/MW | Payback (yrs) |
|-------|----------|-------|------|--------------|
| Nuclear | 1000 MW | €10B | €10M | 20+ |
| Coal | 500 MW | €1.5B | €3M | 12-15 |
| CCGT | 300 MW | €600M | €2M | 10-12 |
| OCGT | 100 MW | €150M | €1.5M | 8-10 |
| Wind | 200 MW | €600M | €3M | 6-8 |
| Solar | 100 MW | €200M | €2M | 5-7 |
| Hydro | 500 MW | €3B | €6M | 25-30 |
| Battery | 100 MW / 400 MWh | €60M | €600k/MW | 8-12 |

**Construction Lead Times**:
- Nuclear: 5 game turns (assumes 10 real years → 2-year equivalence)
- Coal: 4 turns
- Gas: 2 turns
- Wind: 2 turns
- Solar: 1 turn
- Battery: 1 turn

---

## Financial Instruments Pricing

### Forward Contracts

**OTC Bilateral Forward**:
- Price negotiation between two players
- Typical: €5-10/MWh discount/premium vs. day-ahead spot
- Volume: 50-500 MW typical
- Delivery: Next 5-30 turns

**Valuation**:
$$Forward\_Price = Spot\_Price + CostOfCarry + TerminusSpread$$

Where:
- Forward spread typically 2-8% above current MCP
- Reflects funding cost + convenience yield of immediate delivery

### FTR (Financial Transmission Right)

**Value at Settlement**:
$$PayOff = (LMP_{sink} - LMP_{source}) \times MW\_held$$

Example:
- FTR between South ($70/MWh) and North ($40/MWh)
- Quantity: 100 MW
- Daily payoff: (€70 - €40) × 100 MW = €3,000/day
- Annual (250 trading days): €750,000

**Auction Prices**: FTRs typically 30-50% of expected spread value

### Cap & Floor Options

**Cap (Price Ceiling)**:
- Payoff: max(0, Spot - Strike)
- Example: Cap @ €60/MWh on generation
  - If Spot = €75, receive €15/MWh on volume
  - If Spot = €50, no payment
- Premium: 5-15% of Strike calculated at auction

**Floor (Price Cushion)**:
- Payoff: max(0, Strike - Spot)
- Example: Floor @ €30/MWh for fuel-flexible plant
  - If Spot = €20, receive €10/MWh subsidy
  - If Spot = €40, no payment
- Premium: Similar range

---

## Environmental Policy Economics

### Carbon Emissions & Taxes

**Daily CO₂ Emission**:
$$E_g = P_{generated} \times EmissionFactor_g$$

Example:
- Coal plant: 500 MW × 0.9 ton/MWh = 450 tons CO_2
- At €60/ton tax: €27,000 daily carbon cost

**Cap-and-Trade System**:
- Total allowance: 2,000,000 tons annually (€1.2B value @ €60/ton)
- Distribution: Auction to players proportional to capacity (examples):
  - Large GenCo (25% capacity): 500,000 tons
  - Small GenCo (8% capacity): 160,000 tons
- Overages: €100/ton penalty (creates incentive to trade/reduce)

### Renewable Portfolio Standard (RPS)

**Compliance Metric**:
$$RPS\_Ratio = \frac{MWh_{renewable}}{MWh_{total}} \geq Target$$

**Shortfall Penalty**:
- €50/MWh × deficit
- Example: Retailer must supply 1000 MWh, only 300 from renewables
  - Deficit: 700 MWh × (50% target) = 350 MWh shortfall
  - Penalty: €17,500

**REC Trading**:
- 1 REC = 1 MWh renewable electricity
- Market price: €15-40/MWh (supply/demand dependent)
- Players can bank/trade RECs across years

---

## Financial Statement Examples

### Daily P&L Summary (One Player)

```
DAILY P&L — GenCo Australia — Turn 10

REVENUE:
  Day-Ahead Generation (350 MW × €45) ............   €15,750
  Intraday Trading (100 MW net purchases) .......    €-2,500
  Ancillary Services (FCR capacity payment) .....    €1,200
  FTR Settlements (North-South 100 MW) ..........      €800
  ─────────────────────────────────────────────────────────
  TOTAL REVENUE ...............................    €15,250

OPERATING COSTS:
  Fuel (Coal: 350 MW × €25/MWh) ................   €8,750
  Carbon (350 MW × 0.9 × €60/ton) ..............   €18,900
  Variable O&M (350 MW × €5) ...................   €1,750
  Fixed O&M (Coal plant, Hydro) ................   €30,000
  Loan Interest (€2M @ 5% / 365) ...............    €273
  Depreciation (annual CAPEX / lifetime) .......    €100
  ─────────────────────────────────────────────────────────
  TOTAL COSTS ...................................   €59,773

NET INCOME .....................................   €-44,523

BALANCE SHEET IMPACTS:
  Cash balance: €1,200,000 → €1,155,477
  (After costs exceed revenue today)
```

### 30-Day Campaign Projection

```
Starting Cash: €1,000,000
Investment Plan: Build new wind farm (€600M, 200 MW, turn 2-4)
Financing: 80% debt (€480M loan @ 5%), 20% equity (€120M from cash)

Turn-by-turn projection:
T1:  Revenue €300k, Costs €200k, Free Cash €100k → Balance: €1.1M
T2:  Revenue €320k - Investment starts. Costs increase. → Balance: €900k
T3:  Loan drawn €480M. Debt service €6.6k/day. → Balance: €900k (after PV)
T4:  Wind farm online, generation increases 200 MW. 
     New revenue €500k + interest €7k  → Strong improvement
T5-30: Steady state. Wind + Coal portfolio. Expected total Net income €15M
       Loan payback over 10 years (€50k/day minimum).
       
Final Turn 30:  
   Profit YTD: €8.2M
   Cash Balance: €9.2M (€1M initial + €8.2M profit)
   Assets: €12M (plants + wind farm)
   Liabilities: €480M (remaining bank debt)
   Equity Value: €12M - €480k debt in current turn = €11.52M
```

---

## Bid Strategy Economics

### Conservative vs. Aggressive Bidding

**Conservative Approach**:
- Bid 60% of capacity
- Price = marginal cost + €15/MWh premium
- Example: Coal €32 → bid €47
- Expected acceptance: 70%
- Expected daily revenue: 0.6 × 0.7 × €47/MWh × 500 MW = €9,903/day

**Aggressive Approach**:
- Bid 100% of capacity
- Price = marginal cost + €2/MWh (near-marginal)
- Example: Coal €32 → bid €34
- Expected acceptance: 95%
- Expected daily revenue: 1.0 × 0.95 × €34/MWh × 500 MW = €16,150/day

**Risk Analysis**:
- Conservative: Lower variance, safer, but less competitive
- Aggressive: Higher average revenue but volatility risk (prices crash unexpectedly)
- Optimal mix depends on cash reserves and risk tolerance

---

## Economics of Maintenance & Outages

### Maintenance Cost Scenarios

**Scenario A: Scheduled Maintenance (Coal Plant, 500 MW, €32/MWh)**

```
Normal Day Revenue:    500 MW × €45/MWh = €22,500
Maintenance Day (2 days):
  Lost Revenue:         500 MW × €45/MWh × 2 = €45,000
  Maintenance Cost:     €50,000
  Fixed O&M still due:  €20,000 × 2 = €40,000
  
Total Impact:          €45k + €50k + €40k = €135,000 loss

Opportunity Cost:      Competitor captures market share
```

**Scenario B: Portfolio Diversification Benefit**

```
Portfolio: Coal (500 MW) + Wind (200 MW) + Gas (300 MW)

Coal maintenance day → Only lose €22.5k from coal
Wind available @ cost €0 → offset losses
Gas can ramp up → capture some market
Total impact: €22.5k loss (vs. €45k in coal-only scenario)
```

Lesson: Diversification reduces vulnerability to maintenance events.

---

**Document Version**: 1.0