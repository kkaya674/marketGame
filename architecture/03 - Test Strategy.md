# Test Strategy & Scenario Validation

## Testing Layers

### Layer 1: Unit Tests (Core Models)

**Market Clearing Algorithm Tests**:
- ✅ Uniform-price auction with 2 generators (same cost) → tie-breaking
- ✅ Multi-block bidding → correct price detection
- ✅ Demand exceeds supply → all generators accepted
- ✅ Supply exceeds demand → partial fills
- ✅ Negative price scenario (renewable surplus)
- ✅ Infeasible power flow → OPF fallback

**Maintenance Event Tests**:
- ✅ Random outage triggers maintenance flag
- ✅ Maintenance flag prevents bidding
- ✅ Maintenance duration respected (ends on correct turn)
- ✅ Revenue loss calculated correctly

**Demand Shock Tests**:
- ✅ Shock magnitude within ±20% bounds
- ✅ Shock distribution follows normal(0, 0.15)
- ✅ Price volatility scales with shock magnitude
- ✅ Market clearing adjusts to higher/lower demand

### Layer 2: Integration Tests

**Turn Advancement Cycle**:
```python
def test_full_game_turn():
    # 1. Players submit bids
    # 2. Market clearing runs
    # 3. Power flow executes
    # 4. Stochastic events trigger
    # 5. Transactions settle
    # 6. Financial statements update
    # Validate all outputs consistent
```

**Multi-Zone Congestion**:
- Bid differential by zone
- Transmission line capacity exceeded
- Nodal price divergence calculated
- Congestion rent distributed correctly

**Plant Failure + Market Integration**:
- Plant goes offline
- Real-time dispatch adjusted
- Market clearing recalculates MCP
- Revenue impact reflected

### Layer 3: Scenario-Based Testing

**Scenario 1: "Energy Transition"** (30 turns)
- Initial: 40% coal, 25% gas, 35% renewables
- Turn 5: Carbon tax increases €50/ton
- Turn 15: RPS mandate increases to 50%
- Expected: Coal plants gradually shut down, renewables profitable
- Validation: Merit order shifts coal → renewable preference

**Scenario 2: "Grid Stress Test"** (10 turns)
- Single 2000 MW transmission line (North-South)
- High wind generation in North (400 MW actual)
- High demand in South (800 MW)
- Turn 5: Line fails
- Expected: Extreme price differential (North €10, South €80)
- Validation: Nodal prices diverge, locational arbitrage opportunity

**Scenario 3: "Black Swan"** (20 turns)
- Turn 8: Simultaneous events:
  - Major coal plant emergency failure (-500 MW)
  - Heat wave demand shock (+20%)
  - Transmission line failure
- Expected: Cascading price spike, emergency measures activated
- Validation: No blackout, all demand met, prices realistic (€120+/MWh)

**Scenario 4: "Player Bankruptcy"** (30 turns)
- Player bids aggressively but loses large bet
- Cash balance turns negative
- Next turn: Can they still participate?
- Validation: Credit constraints enforced, loans available

**Scenario 5: "Renewable Abundance"** (7 turns)
- Massive wind generation shift (70% actually output)
- Oversupply scenario
- Expected: Negative prices, wind curtailment
- Validation: System handles negative prices correctly, still profitable for wind

---

## Balanced Gameplay Tests

### Economic Fairness
- Small player (limited assets) vs. large player (diversified)
- Can small player win through strategy?
- Test win rates across different portfolios

### Difficulty Progression
- Tutorial (single plant, single bid)
- Intermediate (3 plants, multi-zone)
- Expert (full market, stochastic events)
- Measure learning curve with analytics

### AI Competitiveness
- Rule-based AI should win 40-50% against human in beginner mode
- Measure AI bidding reasonableness vs. humans

---

## Regression Testing Checklist

| System | Test | Acceptable Failure Rate |
|--------|------|------------------------|
| Market Clearing | 1000 random demand scenarios | <0.1% |
| Power Flow | Line capacity enforcement | 0% |
| Maintenance | Event scheduling | <1% |
| Financial | P&L accuracy vs. manual calc | ±0.01% |
| Transmission | Congestion grid | <0.01% |

---

## Performance Testing

**Load Test**: 100 simultaneous players submitting bids
- Market clearing time: <2 seconds
- Power flow calculation: <5 seconds
- API response time: <500 ms

**Scalability**: Monitor resource usage (CPU, RAM, DB connections) with growing player count

---

**Document Version**: 1.0