# Technical Specifications — Implementation Details

## Backend API Architecture

### Flask/FastAPI Service Structure

```
/api/v1/
├── /auth
│   ├── POST /register
│   ├── POST /login
│   ├── POST /logout
│   └── GET /profile
├── /games
│   ├── POST /create
│   ├── GET /{game_id}
│   ├── POST /{game_id}/join
│   ├── POST /{game_id}/start
│   └── POST /{game_id}/advance_turn
├── /market
│   ├── POST /bids (submit day-ahead/intraday/ancillary)
│   ├── GET /bids (view own active bids)
│   ├── DELETE /bids/{bid_id}
│   ├── GET /clearing_results (market clearing prices, nodal prices)
│   ├── GET /merit_order (bid stacking curve)
│   └── POST /ftr_trade (bilateral FTR trading)
├── /network
│   ├── GET /topology (bus, line, generator lists)
│   ├── GET /power_flow_results (line loading, voltages)
│   └── GET /congestion_status
├── /portfolio
│   ├── GET /generators
│   ├── POST /build_plant (new investment)
│   ├── POST /retire_plant
│   ├── POST /upgrade_plant
│   └── GET /maintenance_schedule
├── /financial
│   ├── GET /balance_sheet
│   ├── GET /cash_flow
│   ├── GET /p_and_l
│   ├── GET /contracts
│   └── POST /loan_request
└── /analytics
    ├── GET /price_history
    ├── GET /carbon_emissions
    ├── GET /market_share
    └── GET /competitor_analysis
```

### Database Connection & ORM

```python
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

DATABASE_URL = "sqlite:///./electricity_market.db"
engine = create_engine(DATABASE_URL, echo=False)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
```

### Core Models (SQLAlchemy)

```python
from sqlalchemy.orm import declarative_base
from datetime import datetime

Base = declarative_base()

class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True)
    username = Column(String, unique=True, index=True)
    email = Column(String, unique=True)
    hashed_password = Column(String)
    role = Column(String, default="player")  # admin, gm, genco, retailer, trader, tso, observer
    created_at = Column(DateTime, default=datetime.utcnow)

class Game(Base):
    __tablename__ = "games"
    id = Column(Integer, primary_key=True)
    name = Column(String)
    status = Column(String, default="setup")  # setup, in_progress, completed
    current_turn = Column(Integer, default=0)
    max_turns = Column(Integer, default=30)
    created_by = Column(Integer, ForeignKey("users.id"))
    network_config = Column(JSON)  # Stores pandapower network config
    start_date = Column(DateTime)
    created_at = Column(DateTime, default=datetime.utcnow)

class Player(Base):
    __tablename__ = "players"
    id = Column(Integer, primary_key=True)
    game_id = Column(Integer, ForeignKey("games.id"))
    user_id = Column(Integer, ForeignKey("users.id"))
    company_name = Column(String)
    role = Column(String)  # GenCo, Retailer, Trader, TSO
    cash_balance = Column(Float, default=1000000)  # Initial €1M
    current_turn = Column(Integer)
    strategy = Column(String)  # aggressive, conservative, environmental, balanced

class Generator(Base):
    __tablename__ = "generators"
    id = Column(Integer, primary_key=True)
    game_id = Column(Integer, ForeignKey("games.id"))
    player_id = Column(Integer, ForeignKey("players.id"))
    name = Column(String)
    gen_type = Column(String)  # Coal, Nuclear, Gas, Wind, Solar, Hydro, BESS
    capacity_mw = Column(Float)
    bus_id = Column(Integer, ForeignKey("buses.id"))
    marginal_cost = Column(Float)  # €/MWh
    startup_cost = Column(Float)  # €
    co2_ton_per_mwh = Column(Float)
    availability = Column(Float, default=1.0)  # 0.0 = offline (maintenance)
    max_ramp_rate = Column(Float)  # MW/min
    min_stable_generation = Column(Float)  # MW
    status = Column(String, default="online")  # online, offline (maintenance), retired
    maintenance_end_turn = Column(Integer, nullable=True)
    investment_turn = Column(Integer)
    capex = Column(Float)
    expected_lifetime = Column(Integer)  # years

class Bid(Base):
    __tablename__ = "bids"
    id = Column(Integer, primary_key=True)
    game_id = Column(Integer, ForeignKey("games.id"))
    player_id = Column(Integer, ForeignKey("players.id"))
    generator_id = Column(Integer, ForeignKey("generators.id"))
    market_type = Column(String)  # day_ahead, intraday, fcr, afrr, mfrr
    delivery_start = Column(Integer)  # hour
    delivery_end = Column(Integer)  # hour
    quantity_mw = Column(Float)
    price_eur_per_mwh = Column(Float)
    bid_blocks = Column(JSON)  # multi-block bids: [{q: 100, p: 25}, {q: 100, p: 35}]
    status = Column(String)  # submitted, accepted, rejected, cancelled, partially_filled
    accepted_quantity = Column(Float, default=0.0)
    submitted_at = Column(DateTime, default=datetime.utcnow)

class Bus(Base):
    __tablename__ = "buses"
    id = Column(Integer, primary_key=True)
    game_id = Column(Integer, ForeignKey("games.id"))
    name = Column(String)
    zone = Column(String)
    voltage_kv = Column(Float)
    voltage_base_pu = Column(Float, default=1.0)

class Line(Base):
    __tablename__ = "lines"
    id = Column(Integer, primary_key=True)
    game_id = Column(Integer, ForeignKey("games.id"))
    name = Column(String)
    from_bus = Column(Integer, ForeignKey("buses.id"))
    to_bus = Column(Integer, ForeignKey("buses.id"))
    length_km = Column(Float)
    r_ohm_per_km = Column(Float)  # resistance
    x_ohm_per_km = Column(Float)  # reactance
    max_capacity_mva = Column(Float)  # MVA thermal limit
    max_current_ka = Column(Float)
    status = Column(String, default="online")  # online, offline (failure/maintenance)
    failure_end_turn = Column(Integer, nullable=True)

class MarketResult(Base):
    __tablename__ = "market_results"
    id = Column(Integer, primary_key=True)
    game_id = Column(Integer, ForeignKey("games.id"))
    turn = Column(Integer)
    hour = Column(Integer)
    market_type = Column(String)  # day_ahead, intraday, fcr, afrr, mfrr
    clearing_price = Column(Float)  # Uniform MCP
    demand_forecast = Column(Float)
    demand_actual = Column(Float)
    total_accepted_generation = Column(Float)
    nodal_prices = Column(JSON)  # {bus_id: price}
    line_loadings = Column(JSON)  # {line_id: pct_loading}
    congestion_status = Column(JSON)  # {line_id: is_congested}
    transmission_loss_mw = Column(Float)

class Contract(Base):
    __tablename__ = "contracts"
    id = Column(Integer, primary_key=True)
    game_id = Column(Integer, ForeignKey("games.id"))
    player_id = Column(Integer, ForeignKey("players.id"))
    contract_type = Column(String)  # forward_swap, ftr, ppa, capacity, cap_floor, carbon, rec
    asset_id = Column(Integer, nullable=True)  # generator or line, nullable for REC
    counterparty = Column(String)  # OTC player name, or "system" for TSO products
    quantity = Column(Float)
    strike_price = Column(Float)
    start_turn = Column(Integer)
    end_turn = Column(Integer)
    status = Column(String, default="active")  # active, expired, defaulted
    settlement_amount = Column(Float, default=0.0)
```

---

## Market Clearing Algorithm (Pyomo)

### Day-Ahead Uniform-Price Auction

```python
import pyomo.environ as pyo
from pyomo.opt import SolverFactory

def day_ahead_market_clearing(bids_list, total_demand_mw, pandapower_net):
    """
    Inputs:
      bids_list: [{'generator_id': int, 'blocks': [{'q': MW, 'p': €/MWh}], 
                   'capacity': MW, 'ramp_rate': MW/min}, ...]
      total_demand_mw: Float (actual demand for delivery hour)
      pandapower_net: pdp.Network instance with line capacities
    
    Returns:
      dispatch: {generator_id: accepted_mw}
      clearing_price: €/MWh (uniform)
      nodal_prices: {bus_id: €/MWh}
      feasible: Boolean (True if solved, False if infeasible)
    """
    
    model = pyo.ConcreteModel()
    
    # Sets & Parameters
    model.G = pyo.Set(initialize=[b['generator_id'] for b in bids_list])
    
    def blocks_init(model, g):
        gen = next((b for b in bids_list if b['generator_id'] == g), None)
        return range(len(gen['blocks']))
    
    model.B = pyo.Set(model.G, initialize=blocks_init)
    model.p_unit = pyo.Var(model.G, model.B, within=pyo.NonNegativeReals)
    
    # Upper bounds per block
    def block_ub_rule(model, g, b):
        idx = next(i for i, bid in enumerate(bids_list) if bid['generator_id'] == g)
        return model.p_unit[g, b] <= bids_list[idx]['blocks'][b]['q']
    model.block_ub = pyo.Constraint(model.G, model.B, rule=block_ub_rule)
    
    # Capacity constraint
    def capacity_rule(model, g):
        total = sum(model.p_unit[g, b] for b in model.B[g])
        gen = next(b for b in bids_list if b['generator_id'] == g)
        return total <= gen['capacity']
    model.capacity = pyo.Constraint(model.G, rule=capacity_rule)
    
    # Demand balance
    def balance_rule(model):
        return sum(sum(model.p_unit[g, b] for b in model.B[g]) for g in model.G) >= total_demand_mw
    model.balance = pyo.Constraint(rule=balance_rule)
    
    # Objective: Minimize total generation cost
    def cost_rule(model):
        cost = 0
        for g in model.G:
            for b in model.B[g]:
                idx = next(i for i, bid in enumerate(bids_list) if bid['generator_id'] == g)
                price = bids_list[idx]['blocks'][b]['p']
                cost += price * model.p_unit[g, b]
        return cost
    model.cost = pyo.Objective(expr=cost_rule, sense=pyo.minimize)
    
    # Solve
    solver = SolverFactory('cbc')
    result = solver.solve(model, tee=False)
    
    if result.solver.status == pyo.SolverStatus.ok:
        # Extract dispatch
        dispatch = {}
        for g in model.G:
            dispatch[g] = sum(pyo.value(model.p_unit[g, b]) for b in model.B[g])
        
        # Clearing price = duals of demand constraint
        clearing_price = model.balance.constraint.dual
        
        # Run power flow for nodal prices
        dispatch_dict = {
            next(b for b in bids_list if b['generator_id'] == g_id)['bus_id']: mw
            for g_id, mw in dispatch.items()
        }
        
        nodal_prices = compute_lmp(pandapower_net, dispatch_dict, total_demand_mw)
        
        return dispatch, clearing_price, nodal_prices, True
    else:
        return {}, 0, {}, False

def compute_lmp(network, dispatch, total_demand):
    """
    Compute Locational Marginal Prices via DC power flow sensitivities.
    Using pandapower OPF with fixed generation.
    """
    import pandapower as pp
    
    # Copy network
    net = network.deepcopy()
    
    # Set dispatch values
    for gen_idx, mw in dispatch.items():
        net.gen.loc[gen_idx, 'p_mw'] = mw
    
    # Run OPF to get LMP
    pp.optimal_power_flow(net, verbose=False)
    
    # Extract nodal prices (LMP = λ_energy + λ_congestion + λ_loss)
    # For simplicity, use bus-level prices from OPF dual
    nodal_prices = {}
    for bus_idx in net.bus.index:
        # LMP = dual of nodal balance constraint
        nodal_prices[bus_idx] = net.res_bus.loc[bus_idx, 'lp_constraint_dual']
    
    return nodal_prices
```

### Power Flow & Congestion Analysis

```python
import pandapower as pp

def run_powerflow_and_check_congestion(network, dispatch_dict, demand_dict):
    """
    Execute AC power flow given dispatch and demand.
    Check for line congestion and return nodal prices.
    
    dispatch_dict: {gen_id: mw_output}
    demand_dict: {bus_id: mw_load}
    """
    
    # Set generator dispatch
    for gen_id, mw_output in dispatch_dict.items():
        network.gen.at[gen_id, 'p_mw'] = mw_output
    
    # Set loads
    for bus_id, mw_load in demand_dict.items():
        network.load.at[bus_id, 'p_mw'] = mw_load
    
    # Check for generation failures (maintenance)
    for gen_id in network.gen.index:
        if network.gen.at[gen_id, 'in_service'] == False:
            network.gen.at[gen_id, 'p_mw'] = 0
    
    # Run AC power flow
    pp.runpp(network, algorithm='nr', calculate_voltage_angles=True)
    
    # Extract results
    line_loading = network.res_line.loading_percent
    overloaded_lines = network.res_line[line_loading > 100].index.tolist()
    voltages = network.res_bus.vm_pu
    losses = network.res_line.pl_mw.sum() + network.res_line.ql_mvar.sum()
    
    # If overloaded, run OPF for congestion relief (optional)
    if len(overloaded_lines) > 0:
        pp.optimal_power_flow(network, verbose=False)
        line_loading = network.res_line.loading_percent
    
    return {
        'line_loading': line_loading.to_dict(),
        'voltages': voltages.to_dict(),
        'losses_mw': losses,
        'overloaded': overloaded_lines,
        'feasible': len(overloaded_lines) == 0
    }
```

---

## Game State & Turn Advancement

### Turn Advancement Sequence

```python
def advance_turn(game_id, db):
    """
    1. Collect all day-ahead bids
    2. Generate actual demand (forecast ± random shock)
    3. Run market clearing
    4. Check transmission for congestion/failures
    5. Execute power flow
    6. Settle all transactions
    7. Apply stochastic events
    8. Update financial statements
    """
    
    game = db.query(Game).filter(Game.id == game_id).first()
    current_turn = game.current_turn
    
    # 1. Collect bids
    bids = db.query(Bid).filter(
        Bid.game_id == game_id,
        Bid.market_type == 'day_ahead',
        Bid.delivery_start <= current_turn + 1,
        Bid.delivery_end > current_turn + 1,
        Bid.status == 'submitted'
    ).all()
    
    # 2. Generate actual demand (forecast + shock)
    demand_forecast = game.network_config['base_demand'][current_turn + 1]
    demand_shock = np.random.normal(0, 0.15)  # ±15% std dev
    demand_actual = demand_forecast * (1 + demand_shock)
    
    # 3. Market clearing
    bids_list = [convert_bid_to_dict(b) for b in bids]
    dispatch, clearing_price, nodal_prices, feasible = day_ahead_market_clearing(
        bids_list, demand_actual, game.network_config
    )
    
    # 4-5. Check transmission failures, run power flow
    transmission_failed_lines = trigger_transmission_failures(game_id, db, current_turn)
    pf_results = run_powerflow_and_check_congestion(game.network_config, dispatch, demand_actual)
    
    # 6. Settle transactions
    for bid in bids:
        if bid.generator_id in dispatch:
            accepted_mw = dispatch[bid.generator_id]
            bid.accepted_quantity = accepted_mw
            bid.status = 'accepted'
            
            # Revenue = accepted_mw * clearing_price
            revenue = accepted_mw * clearing_price
            
            player = db.query(Player).filter(Player.id == bid.player_id).first()
            player.cash_balance += revenue
            
            # Record transaction
            market_result = MarketResult(
                game_id=game_id,
                turn=current_turn + 1,
                market_type='day_ahead',
                clearing_price=clearing_price,
                demand_forecast=demand_forecast,
                demand_actual=demand_actual,
                # ... other fields
            )
            db.add(market_result)
    
    # 7. Apply stochastic events (maintenance, fuel price, policy)
    apply_stochastic_events(game_id, db, current_turn + 1)
    
    # 8. Advance turn
    game.current_turn += 1
    
    db.commit()
    return game
```

---

## Stochastic Events Model

### Event Probability & Impact

```python
import random

STOCHASTIC_EVENTS = {
    'plant_outage': {
        'probability': 0.06,  # 6% daily
        'generators_affected': 1,
        'duration_turns': (1, 3),
        'impact': 'offline'
    },
    'demand_shock': {
        'probability': 0.10,  # 10% daily
        'magnitude': lambda: np.random.normal(0, 0.15),  # ±15%
        'impact': 'demand_multiplier'
    },
    'transmission_failure': {
        'probability': 0.04,  # 4% daily
        'lines_affected': 1,
        'duration_turns': (1, 2),
        'impact': 'congestion'
    },
    'fuel_price_spike': {
        'probability': 0.05,  # 5% daily
        'fuel_types': ['coal', 'gas'],
        'price_change': lambda: np.random.uniform(-0.20, 0.30),  # -20% to +30%
        'impact': 'marginal_cost_change'
    },
    'policy_change': {
        'probability': 0.02,  # 2% daily (every 50 days on average)
        'possible_changes': ['carbon_tax_increase', 'rps_mandate_tighten'],
        'impact': 'system_parameter_shift'
    }
}

def apply_stochastic_events(game_id, db, turn):
    game = db.query(Game).filter(Game.id == game_id).first()
    
    for event_type, event_config in STOCHASTIC_EVENTS.items():
        if random.random() < event_config['probability']:
            if event_type == 'plant_outage':
                trigger_plant_maintenance(game_id, db, turn, event_config)
            elif event_type == 'demand_shock':
                # Already applied in market clearing
                pass
            elif event_type == 'transmission_failure':
                trigger_transmission_failure(game_id, db, turn, event_config)
            elif event_type == 'fuel_price_spike':
                trigger_fuel_price_change(game_id, db, turn, event_config)
            elif event_type == 'policy_change':
                trigger_policy_change(game_id, db, turn, event_config)
    
    db.commit()
```

### Plant Maintenance Event

```python
def trigger_plant_maintenance(game_id, db, turn, config):
    """Randomly select a plant and force offline for maintenance."""
    
    game = db.query(Game).filter(Game.id == game_id).first()
    
    # Select random operating plant
    generators = db.query(Generator).filter(
        Generator.game_id == game_id,
        Generator.status == 'online'
    ).all()
    
    if not generators:
        return
    
    plant = random.choice(generators)
    duration = random.randint(*config['duration_turns'])
    
    # Update generator status
    plant.status = 'offline'
    plant.maintenance_end_turn = turn + duration
    plant.availability = 0.0
    
    # Log event
    event = GameEvent(
        game_id=game_id,
        turn=turn,
        event_type='plant_maintenance',
        description=f"{plant.name} forced offline for {duration} turns",
        affected_mw=-plant.capacity_mw,
        severity='medium'
    )
    db.add(event)
    
    # Notify affected player
    player = db.query(Player).filter(Player.id == plant.player_id).first()
    notification = Notification(
        player_id=player.id,
        message=f"MAINTENANCE: {plant.name} ({plant.capacity_mw} MW) offline for {duration} days",
        notification_type='alert',
        turn=turn
    )
    db.add(notification)
    
    db.commit()
```

---

## Performance & Scalability

### Database Indexing Strategy

```sql
CREATE INDEX idx_game_turn ON market_results(game_id, turn);
CREATE INDEX idx_player_game ON players(game_id, user_id);
CREATE INDEX idx_bids_active ON bids(game_id, status, market_type);
CREATE INDEX idx_generators_game ON generators(game_id, player_id, status);
CREATE INDEX idx_lines_status ON lines(game_id, status);
```

### Caching Strategy (Redis Optional)

```python
from flask_caching import Cache

cache = Cache(app, config={'CACHE_TYPE': 'redis'})

@app.route('/api/v1/market/merit_order')
@cache.cached(timeout=300)  # 5-minute cache
def get_merit_order(game_id):
    # Expensive calculation, cached
    ...
```

### Rate Limiting

```python
from flask_limiter import Limiter

limiter = Limiter(app, key_func=lambda: get_jwt_identity())

@app.route('/api/v1/market/bids', methods=['POST'])
@limiter.limit("10 per minute")
def submit_bid():
    # Players can submit max 10 bids/minute
    ...
```

---

## Testing Strategy

### Unit Tests (pytest)

```python
import pytest
from app import app, db

@pytest.fixture
def client():
    app.config['TESTING'] = True
    app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///:memory:'
    
    with app.app_context():
        db.create_all()
        yield app.test_client()
        db.session.remove()
        db.drop_all()

def test_market_clearing_basic(client):
    """Test uniform-price auction with simple 3-generator case."""
    bids = [
        {'generator_id': 1, 'blocks': [{'q': 100, 'p': 30}], 'capacity': 100},
        {'generator_id': 2, 'blocks': [{'q': 150, 'p': 45}], 'capacity': 150},
        {'generator_id': 3, 'blocks': [{'q': 200, 'p': 60}], 'capacity': 200},
    ]
    demand = 250  # Gen 1 + Gen 2 accepted
    
    dispatch, price, _, feasible = day_ahead_market_clearing(bids, demand, None)
    
    assert feasible == True
    assert dispatch[1] == 100
    assert dispatch[2] == 150
    assert price == 45  # Gen 2's bid sets price (marginal unit)

def test_demand_shock_generation(client):
    """Test stochastic demand shock."""
    base_demand = 5000
    shock = generate_demand_shock()
    adjusted_demand = base_demand * (1 + shock)
    
    assert -0.20 <= shock <= 0.20  # Within expected range
    assert 4000 <= adjusted_demand <= 6000
```

### Integration Tests

- Test full turn advancement
- Test multi-ZoneICOngestion
- Test maintenance + market clearing interaction
- Test financial reporting accuracy

### Load Testing (locust)

```python
from locust import HttpUser, task, between

class MarketGameUser(HttpUser):
    wait_time = between(5, 15)
    
    @task
    def submit_bid(self):
        self.client.post(
            '/api/v1/market/bids',
            json={'generator_id': 1, 'quantity': 100, 'price': 45}
        )
    
    @task
    def check_results(self):
        self.client.get('/api/v1/market/clearing_results')
```

---

**Document Version**: 1.0  
**Last Updated**: February 24, 2026