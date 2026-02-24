# Plan 005: Optimization Tools & Advanced AI

---
**ID**: 005  
**Origin**: 005  
**UUID**: e2b8g9c6  
**Status**: Active  
**Target Release**: v0.5.0  
**Epic Alignment**: Intelligence & Automation  
**Created**: 2026-02-24  

---

## Changelog

| Date | Change |
|------|--------|
| 2026-02-24 | Initial plan created |

---

## Value Statement and Business Objective

**As a** player seeking to optimize complex multi-market strategies,  
**I want to** use automated optimization tools for bid generation, portfolio management, and battery dispatch, plus compete against sophisticated AI opponents with reinforcement learning,  
**so that** I can make data-driven decisions, learn from AI strategies, and experience realistic competitive market dynamics.

---

## User Approval Required

**User Story**: Implement player-facing optimization tools and advanced AI:
- **Bid optimization** - Pyomo-based automated bidding across markets
- **Battery (BESS) optimization** - Charge/discharge scheduling for arbitrage
- **Portfolio optimization** - Multi-unit coordination and market selection
- **Reinforcement learning AI** - Deep Q-learning opponents with adaptive strategies
- **What-if analysis** - Scenario simulation and sensitivity testing
- **N-1 contingency analysis** - Network reliability testing

This transforms the game from manual decision-making to **strategic optimization and intelligent competition**.

**Please confirm this aligns with your objectives before I proceed with detailed planning.**

---

## Objective

Provide players with sophisticated optimization tools to automate bidding, manage battery storage, and coordinate generation portfolios across multiple markets. Implement reinforcement learning AI opponents that learn optimal strategies through simulation. Enable advanced players to compete against adaptive AI while using optimization tools to maximize profits in complex market scenarios.

---

## Assumptions

1. **Plan 004 completed**: All markets (day-ahead, intraday, ancillary, financial) operational
2. **Pyomo optimization**: Already used for market clearing; extend for player tools
3. **RL framework**: PyTorch or TensorFlow for deep reinforcement learning
4. **Training infrastructure**: Local training sufficient (cloud training optional)
5. **Battery optimization**: Physical BESS models with roundtrip efficiency
6. **What-if analysis**: Simplified sensitivity analysis (not Monte Carlo simulation)
7. **AI transparency**: Players can view AI strategies (educational mode)

**OPEN QUESTION**: Should optimization tools be available to all players or unlocked progressively? Recommend **all players, with tutorial** to reduce barrier.

**OPEN QUESTION [RESOLVED]**: RL algorithm choice - using Deep Q-Network (DQN) for proven effectiveness in discrete action spaces.

---

## Success Criteria

### Measurable Outcomes

1. **Bid Optimizer**: Generates optimal bids for day-ahead market in <10 seconds
2. **BESS Optimizer**: Maximizes battery arbitrage profit within ±5% of theoretical maximum
3. **Portfolio Optimizer**: Coordinates 5+ generators across 3 markets optimally
4. **RL AI Agents**: Match or exceed rule-based AI performance within 100 training games
5. **What-if Analysis**: Simulates 10 scenarios in <30 seconds
6. **N-1 Analysis**: Tests all contingencies in <60 seconds
7. **AI Training**: Trains competitive agent in <12 hours on standard hardware

### Qualitative Outcomes

- Players find optimization tools helpful (not overwhelming)
- BESS optimization demonstrates clear arbitrage value
- RL AI exhibits intelligent adaptive behavior
- What-if analysis supports strategic decision-making
- Tools are educational (players learn optimization concepts)
- AI provides challenging but fair competition

---

## Plan Overview

This plan implements optimization and AI in 6 major milestones:

1. **Bid Optimization Tool** - Automated day-ahead bidding based on price forecasts
2. **Battery Energy Storage System (BESS) Optimization** - Charge/discharge scheduling
3. **Multi-Market Portfolio Optimization** - Coordinate generators across markets
4. **Reinforcement Learning AI Framework** - DQN-based adaptive opponents
5. **What-If & Scenario Analysis** - Sensitivity testing and simulation
6. **N-1 Contingency Analysis** - Network reliability evaluation

---

## Detailed Milestones

### Milestone 1: Bid Optimization Tool

**Objective**: Provide automated bidding tool that maximizes expected profit based on price forecasts

**Tasks**:

1. **Price forecasting service**
   - Create `app/services/forecast_service.py`
   - Function: `forecast_prices(game_id, turns_ahead=1)`
   - Methods:
     - Simple moving average (last 5-10 turns)
     - Exponential smoothing
     - Linear regression on historical prices
   - Return: Expected MCP range (low, mid, high estimates)

2. **Bid optimization model**
   - Create `app/services/bid_optimizer.py`
   - Function: `optimize_bids(player_id, generators, price_forecast)`
   - Pyomo model:
     - **Decision variables**: Bid price and quantity per generator
     - **Objective**: Maximize expected profit
       - Profit = (bid_price - marginal_cost) × quantity × acceptance_probability
     - **Constraints**:
       - Quantity ≤ generator capacity
       - Bid price ≥ marginal cost (rational bidding)
       - Startup costs and minimum generation levels
   - Acceptance probability: Based on price forecast distribution

3. **Multi-block bid generation**
   - Generate 2-3 price blocks per generator:
     - Block 1: Low price (high acceptance, low margin)
     - Block 2: Medium price (moderate acceptance, moderate margin)
     - Block 3: High price (low acceptance, high margin)
   - Diversifies risk across price scenarios

4. **Risk-adjusted bidding**
   - User preference: Risk tolerance (conservative, balanced, aggressive)
   - Conservative: Bid below expected price (high acceptance)
   - Aggressive: Bid above expected price (high margin if accepted)
   - Balanced: Target expected price

5. **Optimization API endpoint**
   - Create `POST /api/v1/tools/optimize_bids`
   - Input: generators (list), price_forecast_method, risk_tolerance
   - Response: Recommended bids per generator
   - Player can review and modify before submitting

6. **Historical performance tracking**
   - Track: Optimizer suggested bids vs manual bids
   - Metrics: Acceptance rate, average margin, total profit
   - Display: "Optimizer would have earned €X more/less"

7. **Testing bid optimizer**
   - Unit tests: Optimization model solves correctly
   - Integration tests: Generate bids, submit, compare to expected
   - Validate: Bids respect capacity and cost constraints
   - Performance: Optimization completes in <10 seconds for 10 generators

**Acceptance Criteria**:
- ✅ Bid optimizer generates economically rational bids
- ✅ Multi-block bids maximize expected profit
- ✅ Risk tolerance parameter affects bid strategy
- ✅ Optimizer API responds in <10 seconds
- ✅ Generated bids can be reviewed and modified
- ✅ Historical performance tracking available
- ✅ Optimizer improves profit vs manual bidding (empirically tested)

**Dependencies**: Plan 002 (market engine), Plan 004 (multi-market)

**Estimated Effort**: 14-18 hours

---

### Milestone 2: Battery Energy Storage System (BESS) Optimization

**Objective**: Optimize battery charge/discharge schedules for energy arbitrage

**Tasks**:

1. **BESS physical model**
   - Create `app/models/battery.py`
   - Parameters:
     - Capacity (MWh): Energy storage
     - Power rating (MW): Max charge/discharge rate
     - Roundtrip efficiency: 85-90% (energy loss)
     - State of charge (SOC): Current energy level (%)
     - SOC limits: 10-90% (avoid degradation)
   - Degradation model (optional): Cycle count affects capacity

2. **BESS optimization model**
   - Create `app/services/bess_optimizer.py`
   - Function: `optimize_bess_schedule(battery_id, price_forecast_24h)`
   - Pyomo model:
     - **Decision variables**: 
       - charge[h]: MW charging in hour h
       - discharge[h]: MW discharging in hour h
       - soc[h]: State of charge in hour h
     - **Objective**: Maximize arbitrage profit
       - Profit = Σ (discharge[h] × price[h] - charge[h] × price[h])
     - **Constraints**:
       - SOC continuity: soc[h+1] = soc[h] + charge[h]×efficiency - discharge[h]/efficiency
       - SOC limits: soc_min ≤ soc[h] ≤ soc_max
       - Power limits: charge[h] ≤ power_rating, discharge[h] ≤ power_rating
       - No simultaneous charge/discharge: charge[h]×discharge[h] = 0

3. **Multi-market BESS optimization**
   - Extend to include intraday and ancillary markets
   - Decision: Which market to participate in each hour
   - Optimize across: Day-ahead energy, intraday energy, FCR capacity
   - Trade-off: Energy arbitrage vs capacity payments

4. **Real-time BESS dispatch**
   - During market execution, execute BESS schedule
   - Track actual SOC vs planned
   - Adjust for forecast errors (adaptive control)

5. **BESS financial tracking**
   - Revenue streams:
     - Day-ahead arbitrage profit
     - Intraday trading profit
     - Ancillary capacity payments
   - Costs:
     - Degradation cost ($/cycle)
     - Roundtrip losses (buy high, sell low due to efficiency)
   - Net profit displayed in dashboard

6. **BESS API endpoints**
   - Create `POST /api/v1/tools/optimize_bess`
   - Input: battery_id, price_forecast, market_selection
   - Response: Optimal charge/discharge schedule (24 hours)
   - Create `GET /api/v1/portfolio/batteries`
   - Response: BESS status, SOC, scheduled operations

7. **Testing BESS optimizer**
   - Unit tests: SOC continuity, constraint enforcement
   - Integration tests: Full 24-hour schedule execution
   - Validate: Profit maximization vs manual operation
   - Edge cases: Constant prices (no arbitrage), extreme volatility

**Acceptance Criteria**:
- ✅ BESS optimizer generates valid charge/discharge schedules
- ✅ Schedules respect SOC and power limits
- ✅ Arbitrage profit ≥95% of theoretical maximum
- ✅ Multi-market optimization selects optimal market participation
- ✅ SOC tracked accurately during execution
- ✅ BESS financial performance visible in portfolio
- ✅ Optimization completes in <5 seconds

**Dependencies**: Plan 004 (multi-market infrastructure)

**Estimated Effort**: 16-20 hours

---

### Milestone 3: Multi-Market Portfolio Optimization

**Objective**: Coordinate multiple generators across day-ahead, intraday, and ancillary markets

**Tasks**:

1. **Portfolio coordination problem**
   - Allocate generation capacity across markets:
     - Day-ahead energy: Baseload revenue
     - Intraday energy: Position adjustment
     - FCR/aFRR/mFRR: Capacity payments
   - Trade-offs:
     - Ancillary capacity → reduces energy market availability
     - Intraday flexibility → requires holding capacity

2. **Multi-unit optimization model**
   - Create `app/services/portfolio_optimizer.py`
   - Function: `optimize_portfolio(player_id, generators, forecasts)`
   - Pyomo model:
     - **Decision variables**:
       - energy_bid[g,h]: Energy market bid for generator g, hour h
       - ancillary_bid[g,m]: Ancillary capacity for market m
       - reserve_capacity[g]: Held for intraday flexibility
     - **Objective**: Maximize total expected revenue across all markets
     - **Constraints**:
       - Capacity allocation: energy + ancillary + reserve ≤ total_capacity
       - Minimum generation requirements
       - Ramp rate constraints (between hours)
       - Startup costs

3. **Market selection heuristics**
   - Rules for market participation:
     - If day-ahead price forecast high → Maximize energy bids
     - If ancillary prices high → Allocate to reserves
     - If high volatility forecast → Hold capacity for intraday
   - Optimization model chooses based on expected prices

4. **Inter-temporal constraints**
   - Ramp rate limits between hours
   - Minimum run time (once started, must run X hours)
   - Startup sequences (cannot cycle too frequently)
   - Link hourly decisions together

5. **Distributed optimization (advanced)**
   - For large portfolios (20+ generators):
     - Decompose into sub-problems per generator
     - Coordinate with dual decomposition or ADMM
     - Faster solution for large-scale problems

6. **Portfolio optimization API**
   - Create `POST /api/v1/tools/optimize_portfolio`
   - Input: player_id, planning_horizon (24 hours), market_forecasts
   - Response: Optimal bids for day-ahead, ancillary, and intraday reserves
   - Execution: Auto-submit or manual review

7. **Testing portfolio optimizer**
   - Unit tests: Multi-market constraint enforcement
   - Integration tests: 10-generator portfolio across 3 markets
   - Validate: Total revenue ≥ single-market optimization
   - Performance: <10 seconds for 10 generators, 24 hours, 3 markets

**Acceptance Criteria**:
- ✅ Portfolio optimizer coordinates multiple generators effectively
- ✅ Capacity allocated across markets optimally
- ✅ Ramp rate and startup constraints enforced
- ✅ Multi-market revenue exceeds single-market revenue
- ✅ Large portfolios (20+ units) solve in reasonable time
- ✅ API provides review-before-submit workflow
- ✅ Optimization results explainable and rational

**Dependencies**: Plan 004 (all markets operational)

**Estimated Effort**: 18-22 hours

---

### Milestone 4: Reinforcement Learning AI Framework

**Objective**: Implement adaptive AI opponents using deep reinforcement learning

**Tasks**:

1. **RL framework setup**
   - Install: PyTorch or TensorFlow, Gym (OpenAI Gym for RL environments)
   - Create `app/ai/` directory for AI agents
   - Setup training infrastructure

2. **Environment definition**
   - Create `app/ai/electricity_market_env.py`
   - OpenAI Gym environment:
     - **State space**: Market prices, player assets, SOC, time, weather, etc.
       - Dimensionality: ~50-100 features
     - **Action space**: Bid prices and quantities for each generator
       - Discrete or continuous action space
     - **Reward function**: Daily profit (revenue - costs)
     - **Episode**: 1 full game (30 turns)

3. **Deep Q-Network (DQN) agent**
   - Create `app/ai/dqn_agent.py`
   - Neural network architecture:
     - Input layer: State features
     - Hidden layers: 2-3 layers, 128-256 neurons each
     - Output layer: Q-values for each action
   - Loss function: Temporal Difference (TD) error
   - Optimizer: Adam

4. **Experience replay and training**
   - Replay buffer: Store (state, action, reward, next_state) tuples
   - Batch sampling: Train on random batches (avoid correlation)
   - Epsilon-greedy exploration: Start ε=1.0, decay to ε=0.1
   - Target network: Stabilize training with periodic updates

5. **Training pipeline**
   - Function: `train_agent(num_episodes=1000, save_interval=100)`
   - Self-play: AI plays against rule-based AI or other RL agents
   - Curriculum learning: Start with simple scenarios, increase difficulty
   - Checkpointing: Save model weights periodically

6. **AI opponent integration**
   - Load trained models in game
   - Function: `ai_make_bid_decision(agent, game_state)`
   - AI submits bids each turn based on learned policy
   - Multiple AI personalities: Conservative, aggressive, greedy (different training)

7. **AI performance evaluation**
   - Metrics: Average profit, win rate, bid acceptance rate
   - Benchmark against rule-based AI
   - Visualize learning curve (profit over training episodes)

8. **AI transparency (educational mode)**
   - Display AI's decision rationale (feature importance)
   - Show Q-values for actions taken
   - Players can learn from AI strategy

9. **Testing RL AI**
   - Unit tests: Environment step function, reward calculation
   - Training tests: Agent learns to bid above marginal cost
   - Validation: Trained agent outperforms random bidding
   - Integration: AI plays full game without errors

**Acceptance Criteria**:
- ✅ RL environment correctly simulates market dynamics
- ✅ DQN agent trains successfully over 1000+ episodes
- ✅ Trained AI matches or exceeds rule-based AI performance
- ✅ AI exhibits adaptive behavior (responds to market changes)
- ✅ Multiple AI difficulty levels available
- ✅ AI decisions are explainable (transparency mode)
- ✅ Training completes in <12 hours on standard hardware

**Dependencies**: Plan 004 (multi-market for rich state space)

**Estimated Effort**: 24-30 hours

---

### Milestone 5: What-If & Scenario Analysis

**Objective**: Enable players to simulate scenarios and test strategies before execution

**Tasks**:

1. **Scenario simulation engine**
   - Create `app/services/scenario_sim.py`
   - Function: `simulate_scenario(base_state, modifications, turns_ahead)`
   - Modifications:
     - Change demand forecast (+10%)
     - Change fuel prices (-20%)
     - Add/remove generator
     - Change carbon tax
     - Simulate competitor bid change

2. **What-if interface**
   - Create `POST /api/v1/tools/what_if`
   - Input: base_game_state, scenario_parameters, turns_to_simulate (1-10)
   - Output: Simulated prices, accepted bids, profit
   - Compare: Base case vs scenario outcome

3. **Sensitivity analysis**
   - Vary one parameter at a time:
     - Demand: -20%, -10%, 0%, +10%, +20%
     - Fuel cost: -30%, -15%, 0%, +15%, +30%
     - Carbon tax: €0, €25, €50, €75, €100
   - Display: Profit sensitivity curve

4. **Monte Carlo simulation (advanced)**
   - Run 100-1000 simulations with random demand shocks
   - Output: Profit distribution (mean, std dev, percentiles)
   - Risk metrics: Value at Risk (VaR), Expected Shortfall

5. **Scenario templates**
   - Predefined scenarios:
     - "Heat wave" (demand +20%, 3 days)
     - "Wind surge" (wind generation +50%)
     - "Carbon tax increase" (+€25/ton)
     - "Competitor enters market" (new generator added)
   - Players select template, modify parameters

6. **Comparison dashboard**
   - Display side-by-side:
     - Base case: Expected profit €X
     - Scenario 1: Profit €Y (Δ +Z%)
     - Scenario 2: Profit €W (Δ -V%)
   - Highlight best/worst scenarios

7. **Testing scenario analysis**
   - Unit tests: Simulation engine produces consistent results
   - Integration tests: Full scenario simulation end-to-end
   - Validate: Simulated outcomes match reality when scenario occurs
   - Performance: 10 scenarios in <30 seconds

**Acceptance Criteria**:
- ✅ Players can simulate "what-if" scenarios before committing
- ✅ Scenario modifications affect prices and outcomes logically
- ✅ Sensitivity analysis shows parameter impact clearly
- ✅ Scenario templates cover common situations
- ✅ Comparison dashboard helps decision-making
- ✅ Simulations run in <5 seconds per scenario
- ✅ Monte Carlo option available for risk assessment

**Dependencies**: Plan 002 (market engine), Plan 003 (network for realistic scenarios)

**Estimated Effort**: 12-16 hours

---

### Milestone 6: N-1 Contingency Analysis

**Objective**: Analyze network reliability under single-element failures

**Tasks**:

1. **N-1 contingency definition**
   - N-1 criterion: System remains stable if any single element fails
   - Elements to test:
     - Transmission lines
     - Transformers
     - Large generators
   - Failure modes: Outage (element offline)

2. **Contingency analysis engine**
   - Create `app/services/contingency_analyzer.py`
   - Function: `run_n1_analysis(game_id, current_dispatch)`
   - Process:
     1. Get current network and dispatch
     2. For each element:
        a. Remove element from network
        b. Rerun power flow
        c. Check: Voltage limits, line loadings, convergence
     3. Identify violations

3. **Violation detection**
   - Critical violations:
     - Line overload >100%
     - Voltage outside 0.95-1.05 p.u.
     - Power flow divergence (infeasibility)
   - Warning violations:
     - Line loading >90%
     - Voltage outside 0.97-1.03 p.u.

4. **Contingency ranking**
   - Severity score: Based on number and magnitude of violations
   - Most critical contingencies: 
     - Largest transmission lines
     - Main transformers
     - Largest generators
   - Display top 10 critical contingencies

5. **Corrective actions**
   - For each violation, suggest:
     - Redispatch (increase local generation, reduce remote)
     - Reduce line loading (lower dispatch in export zone)
     - Emergency reserves activation
   - Automated corrective action (optional)

6. **N-1 compliance tracking**
   - Metric: N-1 secure (yes/no)
   - Historical tracking: % of turns N-1 secure
   - Alerts: "Current dispatch not N-1 secure, contingency X violates"

7. **Contingency analysis API**
   - Create `GET /api/v1/tools/contingency_analysis`
   - Input: game_id, turn (default current)
   - Response: List of contingencies with violation status
   - Display: Red (violation), Yellow (warning), Green (secure)

8. **Testing N-1 analysis**
   - Unit tests: Single contingency simulation
   - Integration tests: Full N-1 analysis with 20 elements
   - Validate: Known contingency causes expected violation
   - Performance: Complete analysis <60 seconds

**Acceptance Criteria**:
- ✅ N-1 analysis tests all critical network elements
- ✅ Violations detected and reported accurately
- ✅ Contingencies ranked by severity
- ✅ Corrective actions suggested for violations
- ✅ Analysis completes in <60 seconds
- ✅ Results displayed clearly (traffic light colors)
- ✅ Historical N-1 compliance tracked

**Dependencies**: Plan 003 (network and power flow)

**Estimated Effort**: 14-18 hours

---

### Milestone 7: Version Management and Release Artifacts

**Objective**: Update version to v0.5.0 and document optimization and AI features

**Tasks**:

1. **Version updates**
   - Update `VERSION` file: `0.5.0`
   - Update `pyproject.toml` version
   - Update `app/__version__.py`

2. **CHANGELOG.md updates**
   - Add v0.5.0 section:
     - Bid optimization tool with risk preferences
     - BESS optimization for energy arbitrage
     - Multi-market portfolio optimization
     - Reinforcement learning AI agents (DQN)
     - What-if scenario analysis
     - N-1 contingency analysis
     - Educational AI transparency mode

3. **Documentation updates**
   - Create OPTIMIZATION.md:
     - Bid optimization usage guide
     - BESS scheduling strategies
     - Portfolio coordination best practices
   - Create AI.md:
     - RL agent architecture
     - Training methodology
     - AI difficulty levels
     - Learning from AI strategies
   - Update GAMEPLAY.md with optimizer tips

4. **Git tagging**
   - Tag: `git tag -a v0.5.0 -m "Optimization tools and advanced AI"`

**Acceptance Criteria**:
- ✅ Version files updated to v0.5.0
- ✅ CHANGELOG comprehensively documents all features
- ✅ Documentation explains optimization tools usage
- ✅ AI training and usage documented
- ✅ Git tag created

**Dependencies**: Milestones 1-6

**Estimated Effort**: 4-5 hours

---

## Testing Strategy

### Unit Testing
- Bid optimizer Pyomo model correctness
- BESS SOC continuity constraints
- Portfolio capacity allocation
- RL environment step function
- Scenario simulation consistency
- N-1 power flow execution

### Integration Testing
- End-to-end bid optimization → submission → market clearing
- BESS 24-hour schedule execution
- Portfolio optimizer → multi-market bids
- RL agent → full game playthrough
- What-if simulation → decision-making
- N-1 analysis → corrective actions

### Performance Testing
- Bid optimizer with 20 generators (<10 sec)
- BESS optimizer 24-hour horizon (<5 sec)
- Portfolio optimizer 10 units, 3 markets (<10 sec)
- RL agent inference (<1 sec per decision)
- What-if 10 scenarios (<30 sec)
- N-1 analysis 30 contingencies (<60 sec)

### AI Training Testing
- DQN convergence over 1000 episodes
- Trained agent profit vs random baseline
- AI learns to avoid bankruptcy
- AI adapts to changing market conditions

---

## Validation & Handoff

### Pre-Implementation Checklist
- [ ] Plan 004 completed with all markets
- [ ] PyTorch or TensorFlow installed
- [ ] Training hardware configured (GPU optional)
- [ ] Optimization model architectures reviewed

### Post-Implementation Validation
- [ ] Bid optimizer generates profitable bids
- [ ] BESS optimizer achieves arbitrage profit
- [ ] Portfolio optimizer coordinates across markets
- [ ] RL AI trains successfully and competes effectively
- [ ] What-if analysis supports decision-making
- [ ] N-1 analysis identifies critical contingencies
- [ ] All optimizers perform within time limits
- [ ] AI exhibits intelligent adaptive behavior

### Handoff Notes
- **To Implementer**: RL training can be unstable - use careful hyperparameter tuning; start with simple state space
- **To QA**: Test optimizers with hand-calculated examples; verify AI doesn't exploit bugs
- **To Frontend**: Optimization tools need clear "Explain" button showing how results were derived

---

## Risks and Mitigations

| Risk | Impact | Probability | Mitigation |
|------|--------|-------------|------------|
| RL training unstable | High | Medium | Use proven architectures (DQN); extensive hyperparameter tuning; checkpoint frequently |
| Optimization too slow | Medium | Medium | Profile and optimize Pyomo models; use warm starts; consider heuristics for large problems |
| BESS optimizer infeasible solutions | Medium | Low | Careful constraint formulation; validate inputs; handle edge cases explicitly |
| AI exploits game bugs | Medium | Medium | Extensive testing; limit AI action space; penalize irrational behavior in reward function |
| Optimization results not explainable | Low | Low | Provide decision rationale; show constraint bindings; educational tooltips |
| Players overly reliant on optimizers | Low | Medium | Teach concepts first; make tools optional; show when manual beats optimizer |

---

## Dependencies on Other Plans

**Requires**:
- Plan 001: Project Foundation
- Plan 002: Basic Market Engine
- Plan 003: Network Integration (for contingency analysis)
- Plan 004: Advanced Markets (for multi-market optimization)

**Blocks**:
- None (this is the final major feature plan)

---

## Acceptance Sign-Off

**Definition of Done**:
- [ ] All 7 milestones completed
- [ ] Bid optimizer functional and helpful
- [ ] BESS optimizer achieves arbitrage profit
- [ ] Portfolio optimizer coordinates multi-market bidding
- [ ] RL AI trains and competes effectively
- [ ] What-if analysis runs multiple scenarios quickly
- [ ] N-1 contingency analysis identifies risks
- [ ] Test suite passes with ≥80% coverage
- [ ] Version artifacts updated to v0.5.0

**Ready for Next Phase**: Upon completion, game has full suite of optimization tools and intelligent AI. Ready for frontend development, polish, and deployment (Phase 6).

---

**Plan Status**: Active  
**Next Review**: After user approval  
**Estimated Total Effort**: 102-129 hours (~3-4 weeks solo, ~6-9 days team)
