---
ID: 002-IMPL-PLAN
Status: In Progress
Date: 2026-02-24
---

# Plan 002 Implementation Strategy

## Executive Summary

**Plan 002: Basic Market Engine (Day-Ahead MVP)** will be implemented in 7 sequential milestones over ~72-90 hours. This plan details the implementation strategy, dependencies, and tactical approach for each milestone.

**Batch Clearing Architecture:** Market clearing occurs **when game master advances turn** (not real-time), simplifying state management and enabling deterministic testing.

---

## Phase 1: Bid Management System (Milestones 1-2)

### Milestone 1: Bid Submission System ✅ (IN PROGRESS)

**Status:** Service logic 95% complete, tests need field name fixes, API endpoints pending

**Code Review Summary:**

✅ **Strengths:**
- Validation logic comprehensive and correct:
  - Capacity checking (total ≤ generator.capacity_mw)
  - Price ordering enforcement (ascending blocks mandatory)
  - Price range validation (€0-€500/MWh)
  - Block size limits (1-10 MW blocks, max 10 blocks)
  - Delivery hour validation (1-24)
- Transactional integrity:
  - Old bids automatically cancelled when replaced
  - Atomic bid submission with flush/commit
  - Player ownership verification
- Error messaging clear and actionable

⚠️ **Minor Issues:**
- Generator field name: uses `capacity` but model has `capacity_mw`
- Bus field names in tests: need adjustment for actual schema
- Test fixtures need `created_by=1` for Game model
- datetime import: should use `datetime.now()` with timezone awareness

✅ **Implementation Complete:**
- `submit_bid()` - Create/replace bids ✅
- `cancel_bid()` - Safe cancellation ✅
- `modify_bid()` - Atomic modification ✅
- `_validate_bid()` - Comprehensive validation ✅
- Pydantic schemas (BidBlockSchema, BidSubmitSchema, BidResponse) ✅

**Remaining Work (Milestone 1):**
1. Fix test field name references (capacity → capacity_mw, Bus fields)
2. Create API endpoints:
   - `POST /api/v1/bids/submit` - Submit bid
   - `DELETE /api/v1/bids/{bid_id}` - Cancel bid
   - `PATCH /api/v1/bids/{bid_id}` - Modify bid
   - `GET /api/v1/bids` - List player's active bids
3. Add fixture for Generator creation in conftest.py
4. Run all tests to 100% pass
5. Achieve ≥80% code coverage for bid service

**Estimated Time:** 6-8 hours

**Definition of Done:**
- [ ] All 7 test cases passing
- [ ] API integration tests passing
- [ ] Code coverage ≥80%
- [ ] Players can submit/modify/cancel bids via API
- [ ] Bid validation prevents invalid states

---

### Milestone 2: Market Clearing Algorithm (Pyomo Optimization)

**Objective:** Implement merit order dispatch using linear programming to determine market clearing price and accepted bids.

**Architecture:**

```
submit_bids (M1) → mark bidding_open=False → clear_market (M2) → calculate_settlement (M3)
                                                   ↓
                                         Pyomo LP optimization:
                                           Minimize: Cost = Σ(bid_price × accepted_qty)
                                           Subject to:
                                             - Σ accepted_qty ≥ demand_actual  
                                             - accepted_qty ≤ block_limit
                                             - Σ_blocks per gen ≤ capacity
                                             - All ≥ 0
                                           Output: MCP (market clearing price)
```

**Key Components:**

1. **Demand Generation** (`app/services/demand_service.py`)
   ```python
   class DemandService:
       def generate_actual_demand(self, game_id, turn):
           # Load forecast from database
           # Apply stochastic factor: N(0, 0.10) 
           # Clamp to ±20% bounds
           # Return actual_demand_mw
   ```

2. **Market Clearing Service** (`app/services/market_clearing.py`)
   ```python
   class MarketClearingService:
       def clear_day_ahead_market(self, game_id, turn, hour) -> MarketResult:
           # 1. Fetch all active bids for hour
           # 2. Fetch actual demand via DemandService
           # 3. Build Pyomo ConcreteModel:
               # Decision vars: accepted[g,b] for each generator g, block b
               # Objective: minimize total cost
               # Constraints: energy balance, capacity limits
           # 4. Solve with CBC/GLPK (30s timeout)
           # 5. Extract decisions: accept_qty per bid
           # 6. Calculate MCP from dual variable of demand constraint
           # 7. Create MarketResult record
           # 8. Update Bid.accepted_quantity, Bid.status
   ```

3. **Solver Management:**
   - Primary: Coopr CBC solver (open-source, good performance)
   - Fallback: GLPK solver
   - Timeout: 30 seconds
   - Tolerance: 0.1% MIP gap

**Data Flow:**

```
Bid {quantity_mw, price} → Pyomo model → CBC solver → Accepted {qty, mcp}
Load {forecast_mw} → DemandService → actual_mw ↓
                                     Market Clearing
```

**Tests Required:**
- Unit: Pyomo model formulation (merit order correctness)
- Integration: End-to-end clearing with sample bids
- Edge cases: Zero bids, demand exceeds capacity, solver infeasibility
- Performance: <5 seconds for 20 gens, 5000 MW demand

**Solver Installation:**
```bash
pip install pyomo
pip install coinor-cbc  # CBC solver
pip install glpk        # GLPK fallback
```

**Estimated Time:** 16-20 hours

**Definition of Done:**
- [ ] Market clearing completes in <5 seconds
- [ ] MCP correctly calculated as marginal bid price
- [ ] Merit order respected (cheapest bids accepted first)
- [ ] All bids updated with accepted quantities
- [ ] Edge cases handled (zero bids, insufficient supply, solver timeout)
- [ ] Test coverage ≥80%

---

## Phase 2: Financial & Turn Management (Milestones 3-4)

### Milestone 3: Financial Settlement Engine

**Objective:** Calculate revenues, costs, and update player cash balances after market clearing.

**Architecture:**

```
MarketResult {mcp, bids_accepted} → SettlementService → Transaction records
                                     + Player.cash_balance updates
                                     + P&L statements
```

**Settlement Logic:**

```python
class SettlementService:
    def settle_market(self, game_id, turn, hour):
        # For each accepted bid:
        revenue = accepted_quantity × mcp
        variable_cost = accepted_quantity × generator.marginal_cost
        
        # For online generators (hourly deduction):
        fixed_cost_hourly = generator.daily_fixed_cost / 24
        
        # If generator was offline last hour:
        startup_cost = generator.startup_cost
        
        profit = revenue - variable_cost - fixed_cost_hourly - startup_cost
        
        # Update player cash balance
        player.cash_balance += profit
        
        # Create audit trail Transaction
        transaction = Transaction(
            game_id, player_id, turn, hour,
            type='market_revenue', amount=revenue
        )
        
        # Detect bankruptcy
        if player.cash_balance < 0:
            player.status = 'bankrupt'
            # Alert game master
```

**Data Models (New):**

```python
# Transaction audit trail
class Transaction(Base):
    __tablename__ = "transactions"
    id = Column(Integer, primary_key=True)
    game_id = Column(Integer, ForeignKey("games.id"))
    player_id = Column(Integer, ForeignKey("players.id"))
    turn = Column(Integer)
    hour = Column(Integer)
    transaction_type = Column(String)  # market_revenue, cost, fixed, startup
    amount = Column(Float)  # €
    description = Column(String)
    created_at = Column(DateTime, default=datetime.now)
```

**Tests Required:**
- Revenue calculation: revenue = qty × mcp ✓
- Cost deduction: costs correctly subtracted
- Bankruptcy: negative balances detected
- Balance continuity: Σ transactions = final balance
- Multi-turn: Cash balances persist correctly

**Estimated Time:** 12-14 hours

**Definition of Done:**
- [ ] Cash balances update correctly after each market clear
- [ ] Transaction record created for each settlement event
- [ ] Revenue = accepted_qty × MCP for all accepted bids
- [ ] Costs deducted accurately
- [ ] Bankruptcy detection working
- [ ] Test coverage ≥80%

---

### Milestone 4: Turn Advancement Mechanics

**Objective:** Implement game turn sequencing with state machine and stochastic event generation.

**State Machine:**

```
Game.status: "setup" → "in_progress" → "completed"

turn_advancement_workflow():
  1. Validate game in "in_progress"
  2. Lock bidding (bidding_open = false) for current turn
  3. Generate stochastic demand volatility
  4. Generate maintenance events (random generator outages)
  5. Call market_clearing_service.clear_day_ahead_market()
  6. Call settlement_service.settle_market()
  7. Deduct fixed costs from all online generators
  8. Update generator maintenance statuses
  9. Increment game.current_turn
 10. If current_turn < max_turns:
        → Open bidding for next turn (bidding_open = true)
     Else:
        → Mark game as "completed"
        → Calculate final standings
```

**Turn Service:**

```python
class TurnService:
    def advance_turn(self, game_id: int) -> Game:
        """Execute complete turn advancement workflow."""
        game = db.query(Game).filter(Game.id == game_id).first()
        
        # Validate state
        if game.status != "in_progress":
            raise ValueError("Game not in progress")
        
        # 1. Close bidding for current turn
        # 2-3. Generate stochastic events
        events = self._generate_stochastic_events(game_id)  
        # 4-6. Clear market and settle
        self._clear_and_settle(game_id)
        # 7. Apply fixed costs
        self._apply_fixed_costs(game_id)
        # 8. Update maintenance
        self._update_maintenance_statuses(game_id)
        # 9-10. Advance turn or complete game
        game.current_turn += 1
        if game.current_turn >= game.max_turns:
            game.status = "completed"
        db.commit()
        return game
```

**Stochastic Events:**

```python
def _generate_stochastic_events(game_id):
    # Demand volatility
    stochastic_factor = np.random.normal(0, 0.10)  # Mean=0, SD=10%
    stochastic_factor = np.clip(stochastic_factor, -0.20, 0.20)  # Cap at ±20%
    
    # Maintenance events
    for generator in game.generators:
        if generator.status == "online":
            # Random outage probability (depends on type)
            probs = {
                "coal": 0.075,      # 7.5%
                "gas": 0.075,       # 7.5%
                "nuclear": 0.055,   # 5.5%
                "wind": 0.035       # 3.5%
            }
            if random() < probs.get(generator.gen_type, 0):
                generator.status = "offline"
                durations = {"coal": 2, "gas": 1, "nuclear": 3, "wind": 1}
                generator.maintenance_end_turn = (
                    current_turn + durations.get(generator.gen_type, 1)
                )
    
    # Create Event records for audit trail
    for event in events:
        db.add(Event(game_id, event_description, timestamp))
```

**Enhanced Game Model:**

```python
class Game(Base):
    # ... existing fields ...
    bidding_open = Column(Boolean, default=True)  # Can players bid this turn?
    # Already has: status, current_turn, max_turns
```

**Tests Required:**
- Turn advancement completes without errors
- Stochastic events generated each turn
- Generator maintenance status updates correctly
- Fixed costs deducted from player cash
- Game completes after max_turns reached
- Event records created for significant events
- 5+ turn complete games playable

**Estimated Time:** 14-16 hours

**Definition of Done:**
- [ ] Turn advancement executes all steps in sequence
- [ ] Stochastic events generated each turn
- [ ] Generator maintenance status updates correctly
- [ ] Fixed costs applied to players
- [ ] Game correctly transitions to "completed" at max_turns
- [ ] Event audit trail created
- [ ] 5-turn game playable without errors

---

## Phase 3: Analytics & Intelligence (Milestones 5-6)

### Milestone 5: Market Data API & Visualization

**Objective:** Provide API endpoints for merit order visualization, price history, and performance dashboards.

**Enhanced Endpoints:**

```
GET /api/v1/market/clearing_results?game_id=1&turn=5
  → {
      turn, hour, mcp, demand_forecast, demand_actual,
      total_accepted_gen_mw, num_bids_total, num_bids_accepted,
      min_accepted_price, max_accepted_price, renewable_pct
    }

GET /api/v1/market/merit_order?game_id=1&turn=5&hour=1
  → {
      bids: [
        {price: 0, cumulative_mw: 150, gen_name: "Wind-1", status: "accepted"},
        {price: 30, cumulative_mw: 450, gen_name: "Coal-1", status: "accepted"},
        {price: 50, cumulative_mw: 700, gen_name: "Gas-1", status: "rejected"}
      ],
      demand_forecast_mw: 600,
      demand_actual_mw: 650,
      mcp: 30,
      clearing_point_mw: 650
    }

GET /api/v1/analytics/price_history?game_id=1&turns_back=10
  → [
      {turn: 1, hour: 1, mcp: 25, demand: 600},
      {turn: 1, hour: 2, mcp: 28, demand: 580},
      ...
    ]

GET /api/v1/analytics/player_performance?game_id=1&player_id=2
  → {
      cash_balance_current: 950000,
      cash_balance_history: [1000000, 980000, 950000, ...],
      total_revenue: 250000,
      total_costs: 300000,
      profit: -50000,
      profit_margin: -17%,
      acceptance_rate: 0.85,  # % of bids accepted
      market_share: 0.45      # % of total generation
    }

GET /api/v1/analytics/leaderboard?game_id=1
  → [
      {rank: 1, player: "Company A", metric: "cash_balance", value: 1200000},
      {rank: 2, player: "Company B", metric: "cash_balance", value: 950000},
      ...
    ]
```

**Services Needed:**

```python
class AnalyticsService:
    def calculate_player_performance(game_id, player_id) -> dict:
        """Calculate comprehensive performance metrics."""
        # Access historical Market Results
        # Sum transactions for revenue/costs
        # Calculate acceptance rates from Bid statuses
        # Return aggregated metrics
    
    def get_leaderboard(game_id, metric='cash_balance') -> List[dict]:
        """Rank players by selected metric."""
        # Query all players in game
        # Sort by metric
        # Return ranked list
    
    def get_price_history(game_id, turns_back=10) -> List[dict]:
        """Retrieve historical MCP and demand."""
        # Query MarketResult table
        # Order by turn descending
        # Return time series data for charting
```

**Frontend Integration Points:**
- Merit order curve: Step function plot (price blocks vs cumulative qty)
- Price chart: Time-series line chart (MCP over turns)
- Player dashboard: Cash balance trend, revenue/cost breakdown
- Leaderboard: Sortable table by cash, profit, market share

**Tests Required:**
- Accuracy of performance metrics
- Leaderboard sorting correctness
- Price history completeness
- API response times <500ms
- Authorization (player-specific data hidden)

**Estimated Time:** 10-12 hours

**Definition of Done:**
- [ ] Merit order endpoint returns correctly sorted bid stack
- [ ] Price history endpoint returns time-series data
- [ ] Player performance metrics calculate accurately
- [ ] Leaderboard ranks players correctly
- [ ] All endpoints respond in <500ms
- [ ] Data visualization-ready (proper JSON structure)

---

### Milestone 6: Basic AI Opponents

**Objective:** Implement rule-based AI players for single-player gameplay experience.

**AI Architecture:**

```python
class AIStrategy:
    """Base class for AI bidding strategies."""
    def calculate_bid_price(self, generator, game_state) -> float:
        raise NotImplementedError

class ConservativeAI(AIStrategy):
    """Bid at marginal_cost + 20%, full capacity."""
    def calculate_bid_price(self, generator, game):
        chance = min(0.05, random())  # Add 5% noise
        return generator.marginal_cost * 1.20 * (1 + normal(0, chance))

class BalancedAI(AIStrategy):
    """Bid near recent MCP, adjust based on acceptance rate."""
    def calculate_bid_price(self, generator, game):
        recent_mcps = get_recent_mcps(game, turns=5)
        forecast_mcp = mean(recent_mcps)
        # Adjust based on acceptance rate
        acceptance_rate = get_generator_acceptance_rate(generator)
        adjustment = 1.0 + (0.5 - acceptance_rate) * 0.10  # ±10%
        return forecast_mcp * adjustment

class AggressiveAI(AIStrategy):
    """Bid low to capture market share."""
    def calculate_bid_price(self, generator, game):
        recent_mcps = get_recent_mcps(game, turns=5)
        forecast_mcp = mean(recent_mcps)
        return forecast_mcp * 0.95  # 5% below market

class GreedyAI(AIStrategy):
    """Bid just below forecast to maximize revenue."""
    def calculate_bid_price(self, generator, game):
        recent_mcps = get_recent_mcps(game, turns=5)
        forecast_mcp = mean(recent_mcps)
        return forecast_mcp * (1 - 0.01 * random())  # Just below market
```

**AI Service:**

```python
class AIService:
    def execute_ai_bids(self, game_id: int) -> List[Bid]:
        """Execute AI bidding for all AI players at end of turn."""
        game = db.query(Game).filter(Game.id == game_id).first()
        ai_bids = []
        
        for player in game.players:
            if not player.is_ai:
                continue  # Skip human players
            
            strategy = get_ai_strategy(player.ai_strategy)
            
            for generator in player.generators:
                if generator.status != "online":
                    continue  # Skip offline generators
                
                bid_price = strategy.calculate_bid_price(generator, game)
                bid_quantity = generator.capacity_mw * (0.80 if "aggressive" else 1.0)
                
                # Create multi-block bid
                blocks = [
                    {"quantity_mw": bid_quantity * 0.6, "price_eur_per_mwh": bid_price},
                    {"quantity_mw": bid_quantity * 0.4, "price_eur_per_mwh": bid_price + 5}
                ]
                
                bid = bid_service.submit_bid(
                    player_id=player.id,
                    generator_id=generator.id,
                    market_type="day_ahead",
                    blocks=blocks,
                    delivery_hour=game.current_turn
                )
                ai_bids.append(bid)
        
        return ai_bids
```

**Integration Points:**

1. **Turn Service** integration:
   ```python
   def advance_turn(game_id):
       # ... normal turn sequence ...
       # Before market clearing: execute AI bids
       ai_service.execute_ai_bids(game_id)
       # Then continue with clearing
   ```

2. **Player Model** enhancement:
   ```python
   class Player(Base):
       # ... existing ...
       is_ai = Column(Boolean, default=False)
       ai_strategy = Column(String)  # "conservative", "balanced", "aggressive"
   ```

3. **Game Creation** enhancement:
   ```python
   def create_game_with_ai(name, max_turns, num_ai_players=3):
       game = Game(name=name, max_turns=max_turns)
       
       # Create human player
       # Create AI players
       for i in range(num_ai_players):
           strategy = ["conservative", "balanced", "aggressive"][i]
           player = Player(
               game_id=game.id,
               is_ai=True,
               ai_strategy=strategy,
               ...
           )
   ```

**Tests Required:**
- AI strategies produce distinct bids
- Conservative AI bids conservatively
- Aggressive AI captures market share
- AI players maintain positive cash balance
- Multi-turn gameplay with AI opponents
- AI bidding integrates with turn advancement

**Estimated Time:** 12-14 hours

**Definition of Done:**
- [ ] AI players submit bids automatically each turn
- [ ] 4 distinct strategies implemented (conservative, balanced, aggressive, greedy)
- [ ] AI bids are economically rational
- [ ] Human player can compete with AI
- [ ] Difficulty levels perceptible
- [ ] 5-10 turn games playable with AI opponents

---

## Phase 4: Release Management (Milestone 7)

### Milestone 7: Version Management & Release (v0.2.0)

**Objective:** Update version artifacts and document market engine deliverables.

**Tasks:**

1. **Version Updates**
   - `VERSION`: "0.2.0"
   - `pyproject.toml`: version = "0.2.0"
   - `app/__init__.py`: `__version__ = "0.2.0"`

2. **CHANGELOG Entry**
   ```markdown
   ## [0.2.0] - 2026-02-24
   
   ### Added
   - Day-ahead market bidding system with multi-block bids
   - Merit order dispatch optimization (Pyomo + CBC solver)
   - Financial settlement engine with transaction audit trail
   - Turn advancement mechanics with stochastic events
   - Maintenance scheduling for generators (random outages)
   - Market data analytics APIs (merit order, price history, leaderboard)
   - Basic AI opponents with 4 strategies (conservative, balanced, aggressive, greedy)
   - Player performance dashboards and competitive leaderboards
   
   ### Technical
   - 500+ new test cases (80%+ coverage)
   - Market clearing performance: <5 seconds for 20 generators
   - Batch clearing architecture (per-turn, not real-time)
   - Stochastic demand volatility (±10% standard deviation)
   ```

3. **Documentation Updates**
   - Update README: Add "Market Gameplay" section
   - Create GAMEPLAY.md: "How to bid and understand market clearing"
   - Create API.md: Complete endpoint reference
   - Update API docs in code

4. **Git Operations**
   ```bash
   git add -A
   git commit -m "feat: Market engine v0.2.0 - Day-ahead market with merit order dispatch"
   git tag -a v0.2.0 -m "Market engine MVP: bidding, clearing, settlement, AI opponents"
   ```

**Estimated Time:** 3-4 hours

**Definition of Done:**
- [ ] Version files updated to 0.2.0
- [ ] CHANGELOG comprehensively documented
- [ ] API documentation updated
- [ ] README includes market gameplay guide
- [ ] Git tag created and pushed

---

## Overall Implementation Timeline

| Phase | Milestones | Estimated Hours | Calendar Days |
|-------|-----------|-----------------|---------------|
| **Phase 1** | M1, M2 | 22-28h | 3-4 days |
| **Phase 2** | M3, M4 | 26-30h | 3-4 days |
| **Phase 3** | M5, M6 | 22-26h | 2-3 days |
| **Phase 4** | M7 | 3-4h | 1 day |
| **TOTAL** | **All 7** | **73-88h** | **~10-12 days** |

---

## Dependency Graph

```
M1: Bid Submission System
    ↓ (depends on)
M2: Market Clearing Algorithm
    ↓ (depends on)
M3: Financial Settlement
    ↓ (depends on)
M4: Turn Advancement Mechanics
    ↓ (depends on)
M5: Market Data API
    ↓ (integrates with)
M6: AI Opponents  (can develop in parallel with M5)
    ↓ (depends on)
M7: Version Management & Release
```

---

## Testing Strategy

| Category | Approach | Coverage Target |
|----------|----------|-----------------|
| Unit | Per-function validation logic | ≥90% |
| Integration | API endpoint + service collaboration | ≥85% |
| Performance | Market clearing execution time | <5s for 20 gens |
| End-to-End | 5-10 turn complete game cycles | 100% completion |
| Edge Cases | Zero bids, bankruptcy, solver timeout | All handled |

---

## Risk Mitigation

| Risk | Impact | Probability | Mitigation |
|------|--------|-------------|-----------|
| Pyomo solver installation | High | Medium | Document for multiple OSes; fallback GLPK |
| Market clearing slow | Medium | Medium | Profile early; optimize model; add timeout |
| Settlement bugs | High | Medium | Extensive unit tests; manual verification |
| AI bids unrealistic | Low | High | Tune parameters; empirical playtesting |
| Stochastic events too extreme | Medium | Low | Make probabilities configurable |

---

## Sign-Off Criteria

**Implementation Complete When:**
- ✅ All 7 milestones completed
- ✅ Full game cycle (5+ turns) playable
- ✅ Market clearing <5 seconds
- ✅ Financial settlement mathematically correct
- ✅ AI opponents functional with 3+ strategies
- ✅ Test suite ≥80% coverage
- ✅ All core APIs documented
- ✅ Version 0.2.0 tagged and released

**Ready for Next Phase:** Plan 003 (Network Integration with nodal pricing and transmission constraints)

---

**Plan Status:** Ready for implementation  
**Start Date:** 2026-02-24  
**Next Milestone:** Fix Milestone 1 tests, begin Market Clearing
