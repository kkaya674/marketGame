# Plan 003: Network Integration & Power Flow

---
**ID**: 003  
**Origin**: 003  
**UUID**: c9f5e6a4  
**Status**: Active  
**Target Release**: v0.3.0  
**Epic Alignment**: Physical Grid Constraints  
**Created**: 2026-02-24  

---

## Changelog

| Date | Change |
|------|--------|
| 2026-02-24 | Initial plan created |

---

## Value Statement and Business Objective

**As a** player in a realistic electricity market simulation,  
**I want to** experience how physical transmission constraints affect market prices across different geographic zones,  
**so that** I can learn about nodal pricing, congestion management, and strategic generator placement decisions in power systems.

---

## User Approval Required

**User Story**: Integrate physical power network constraints into the market engine:
- Multi-zone network topology (4 zones: North, Center, South, East)
- pandapower integration for AC/DC power flow calculations
- Locational Marginal Pricing (LMP) with congestion components
- Transmission line capacity constraints and failures
- Network visualization data for frontend
- Congestion revenue and Financial Transmission Rights (FTRs)

This transforms the single-node market into a **realistic multi-zone electricity market** with geographic arbitrage opportunities and transmission risk.

**Please confirm this aligns with your objectives before I proceed with detailed planning.**

---

## Objective

Integrate pandapower-based power flow analysis into the market engine, implementing a realistic multi-zone electrical network with transmission constraints. This enables locational marginal pricing (LMP), where electricity prices vary by location due to congestion and transmission losses. Players will experience geographic arbitrage opportunities, transmission risk, and the strategic importance of generator location.

---

## Assumptions

1. **Plan 002 completed**: Day-ahead market engine operational with merit order dispatch
2. **pandapower available**: Python library installed and compatible with project dependencies
3. **Network topology fixed**: 4-zone network (North, Center, South, East) with ~8 buses and 12 lines
4. **AC power flow**: Using AC power flow for realistic results (DC power flow as fallback)
5. **Simplified transmission model**: Ignore reactive power constraints in MVP (focus on active power and thermal limits)
6. **No HVDC lines yet**: All AC transmission (HVDC in future enhancements)
7. **Demand distribution**: Demand allocated to buses based on zone weights

**OPEN QUESTION**: Should we implement N-1 contingency analysis in this phase? Recommend **defer to Plan 005** to keep scope manageable.

**OPEN QUESTION [RESOLVED]**: Transmission failure probability - using 3-5% per line per day as documented.

---

## Success Criteria

### Measurable Outcomes

1. **Network Model**: 4-zone network with 8 buses, 12 transmission lines operational in pandapower
2. **Power Flow Execution**: AC power flow runs successfully in <3 seconds for typical dispatch
3. **Nodal Pricing**: LMP calculated for all buses with energy, congestion, and loss components
4. **Price Variation**: ≥€5/MWh price differential between zones when congested
5. **Transmission Constraints**: Line loading respects thermal limits (no violations)
6. **Congestion Detection**: System identifies and reports congested lines
7. **Network Visualization API**: Provides bus voltages, line loadings, power flows for frontend display

### Qualitative Outcomes

- Players understand why prices differ across zones
- Congestion creates strategic bidding opportunities
- Generator location becomes strategically important
- Transmission failures create noticeable market impacts
- System handles both uncongested and congested scenarios

---

## Plan Overview

This plan integrates physical network constraints in 6 major milestones:

1. **pandapower Network Model** - Define multi-zone topology with buses, lines, transformers
2. **Power Flow Integration** - Integrate AC/DC power flow into market clearing
3. **Locational Marginal Pricing (LMP)** - Calculate nodal prices with congestion components
4. **Transmission Constraint Enforcement** - Respect line thermal limits in dispatch
5. **Network Events & Failures** - Implement transmission line outages and contingencies
6. **Network Visualization API** - Provide network state data for frontend mapping

---

## Detailed Milestones

### Milestone 1: pandapower Network Model

**Objective**: Define and initialize multi-zone electrical network using pandapower

**Tasks**:

1. **pandapower installation and setup**
   - Add to `requirements.txt`: pandapower, networkx
   - Verify compatibility with existing dependencies
   - Test basic pandapower functionality

2. **Network topology definition**
   - Create `app/services/network_service.py`
   - Function: `create_default_network()` returns pandapower network
   - **4-Zone Network Structure**:
     - **North Zone**: 2 buses (North_380kV, North_220kV)
     - **Center Zone**: 3 buses (Center_380kV, Center_220kV_A, Center_220kV_B)
     - **South Zone**: 2 buses (South_380kV, South_220kV)
     - **East Zone**: 1 bus (East_380kV)
   - Voltage levels: 380 kV (transmission), 220 kV (sub-transmission)

3. **Transmission line definitions**
   - Create lines connecting zones:
     - North_380kV ↔ Center_380kV: 150 km, 2000 MW capacity
     - Center_380kV ↔ South_380kV: 120 km, 1500 MW capacity
     - South_380kV ↔ East_380kV: 100 km, 1200 MW capacity
     - Center_380kV ↔ East_380kV: 180 km, 1000 MW capacity
   - Internal zone connections (220 kV level)
   - Electrical parameters:
     - Resistance: 0.06 Ω/km (typical for 380 kV)
     - Reactance: 0.30 Ω/km
     - Capacitance: 11 nF/km
     - Thermal rating: Based on conductor type

4. **Transformer definitions**
   - 380/220 kV transformers at each zone
   - Rating: 500-1000 MVA
   - Impedance: 10-15% on base
   - Tap changers: ±10% voltage control

5. **Load distribution**
   - Allocate demand to buses based on zone characteristics:
     - North: 15% of total (wind-heavy, low demand)
     - Center: 45% of total (industrial hub)
     - South: 30% of total (moderate demand)
     - East: 10% of total (hydro/storage, low demand)
   - Hourly load profiles per bus

6. **Generator placement**
   - Map existing generators to buses based on type:
     - Wind → North zone buses
     - Coal/Nuclear → Center zone buses
     - Solar/Gas → South zone buses
     - Hydro/Storage → East zone buses
   - Update Generator table with bus_id assignments
   - Seed generators for each zone if needed

7. **Network validation**
   - Run power flow with default dispatch
   - Verify network is feasible (converges)
   - Check voltage magnitudes within limits (0.95-1.05 p.u.)
   - Validate line loadings are reasonable

8. **Network storage and retrieval**
   - Function: `save_network_to_db(game_id, pandapower_net)`
   - Store network as JSON in Game.network_config
   - Function: `load_network_from_db(game_id)` reconstructs pandapower network
   - Enable network modifications per game

9. **Testing network model**
   - Unit tests: Create network, verify topology
   - Validate bus count, line count, transformer count
   - Test network convergence with various load levels
   - Performance: Network creation <1 second

**Acceptance Criteria**:
- ✅ 4-zone network created with 8 buses and 12 lines
- ✅ pandapower network converges for typical load scenarios
- ✅ Generators mapped to appropriate buses by zone
- ✅ Network stored and retrieved from database
- ✅ Voltage and line loading within valid ranges
- ✅ Network topology matches documentation specification

**Dependencies**: Plan 002 (market engine)

**Estimated Effort**: 12-16 hours

---

### Milestone 2: Power Flow Integration

**Objective**: Integrate pandapower AC power flow into the market clearing process

**Tasks**:

1. **Power flow execution service**
   - Create `app/services/power_flow_service.py`
   - Function: `run_power_flow(pandapower_net, generator_dispatch)`
   - Input: Generator output (MW) from market clearing
   - Output: Bus voltages, line loadings, power flows, losses
   - Power flow type: AC (Newton-Raphson solver)

2. **Dispatch injection into network**
   - Map market clearing results to pandapower generators
   - Set `gen.p_mw` for each generator based on accepted bids
   - Set `load.p_mw` for each bus based on actual demand
   - Reactive power: Use default power factor (0.95 lagging)

3. **Power flow solver configuration**
   - Algorithm: Newton-Raphson (default pandapower)
   - Convergence tolerance: 1e-5 (default)
   - Max iterations: 10
   - Fallback: If AC fails, try DC power flow for diagnostic

4. **Power flow results extraction**
   - Extract from pandapower results:
     - `res_bus`: Voltage magnitude (p.u.), voltage angle (deg)
     - `res_line`: Line loading (%), active power flow (MW), reactive power (MVAr), losses (MW)
     - `res_trafo`: Transformer loading (%), losses
   - Total system losses (MW)

5. **Power flow result storage**
   - Create `PowerFlowResult` model (new table):
     - Fields: id, game_id, turn, hour, bus_voltages (JSON), line_loadings (JSON), line_flows (JSON), total_loss_mw
   - Store results after each market clearing

6. **Transmission loss allocation**
   - Calculate total losses from power flow
   - Allocation methods:
     - Pro-rata by generation (simple)
     - Marginal loss factors (advanced, future)
   - Include in financial settlement

7. **Power flow failure handling**
   - If power flow doesn't converge:
     - Log error with details (voltage violations, iteration count)
     - Options: Reject dispatch, activate emergency measures, notify GM
     - Fallback: Reduce dispatch proportionally and retry

8. **Performance optimization**
   - Cache network model if unchanged
   - Parallel power flow for multiple hours (if needed)
   - Target: <3 seconds per power flow execution

9. **Testing power flow integration**
   - Unit tests: Power flow execution with various dispatches
   - Integration tests: Market clearing → power flow → results storage
   - Edge cases: High congestion, low voltage, divergence
   - Validate results match pandapower standalone execution

**Acceptance Criteria**:
- ✅ Power flow executes successfully after market clearing
- ✅ Results stored in PowerFlowResult table
- ✅ Voltage magnitudes within 0.95-1.05 p.u. under normal conditions
- ✅ Line loadings accurately reflect power flows
- ✅ Total system losses calculated correctly
- ✅ Power flow completes in <3 seconds
- ✅ Convergence failures handled gracefully

**Dependencies**: Milestone 1

**Estimated Effort**: 14-18 hours

---

### Milestone 3: Locational Marginal Pricing (LMP)

**Objective**: Calculate nodal prices with energy, congestion, and loss components

**Tasks**:

1. **LMP calculation fundamentals**
   - LMP = Marginal cost to serve 1 additional MW at a specific bus
   - Components:
     - λ_energy: System-wide energy component (MCP from merit order)
     - λ_congestion: Congestion component (due to transmission limits)
     - λ_loss: Marginal loss component (incremental losses)
   - Formula: `LMP_i = λ_energy + λ_congestion_i + λ_loss_i`

2. **Optimal Power Flow (OPF) implementation**
   - Use pandapower's OPF module: `pp.runopp(net)`
   - Objective: Minimize total generation cost
   - Constraints:
     - Power balance (supply = demand + losses)
     - Generator capacity limits
     - Line thermal limits (MVA ratings)
     - Voltage limits (0.95-1.05 p.u.)
   - Decision variables: Generator real power (P_gen)

3. **Extract LMP from OPF dual variables**
   - After OPF solution:
     - `res_bus.lam_p`: Dual variable of power balance (LMP at each bus)
     - `res_line.lam_theta_from/to`: Congestion prices on lines
   - LMP varies by bus due to congestion and losses

4. **Alternative: Security-Constrained Economic Dispatch (SCED)**
   - If pandapower OPP insufficient:
     - Implement custom Pyomo model with power flow equations
     - Include DC power flow approximation for linearization
     - Constraint: Line flows ≤ thermal limits
     - Extract dual variables for LMP

5. **Congestion identification**
   - Line is congested if: line_loading ≥ 95% of thermal limit
   - Congestion component: Price differential caused by enforcing line limit
   - Store congestion status: `MarketResult.congestion_status`

6. **Marginal loss pricing**
   - Calculate incremental loss factors (ILF) for each bus
   - ILF = ∂Losses/∂P_gen_i
   - Loss component: `λ_loss_i = λ_energy × ILF_i`
   - Generators in import areas pay higher (losses increase with more generation)

7. **Nodal price storage**
   - Update `MarketResult.nodal_prices` (JSON):
     ```json
     {
       "bus_1": {"lmp": 45.2, "energy": 42.0, "congestion": 2.5, "loss": 0.7},
       "bus_2": {"lmp": 48.1, "energy": 42.0, "congestion": 5.3, "loss": 0.8}
     }
     ```
   - Frontend can display price heatmap

8. **Generator revenue with nodal pricing**
   - Revenue = accepted_MW × LMP_at_generator_bus
   - Generators in high-price zones earn more
   - Update settlement service to use LMP instead of uniform MCP

9. **Congestion rent collection**
   - Congestion rent = Σ (line_flow × price_differential)
   - Collected by system operator (ISO/TSO)
   - Can be allocated via FTR auctions (Plan 004)

10. **Testing LMP calculation**
    - Unit tests: OPF execution, LMP extraction
    - Validate: LMP ≥ marginal cost of cheapest generator
    - Test congested scenario: North-Center line at capacity
    - Verify: North LMP < Center LMP when congested
    - Price differentials make economic sense

**Acceptance Criteria**:
- ✅ LMP calculated for all buses after market clearing
- ✅ LMP components (energy, congestion, loss) stored separately
- ✅ Prices vary across zones when congestion occurs
- ✅ Congestion component ≥ €0 (prices never lower due to congestion)
- ✅ Generator revenues use nodal prices correctly
- ✅ Congestion rent calculated and tracked
- ✅ LMP calculation completes in <5 seconds

**Dependencies**: Milestone 2

**Estimated Effort**: 18-22 hours

---

### Milestone 4: Transmission Constraint Enforcement

**Objective**: Ensure market clearing respects transmission line thermal limits

**Tasks**:

1. **Integrated market clearing with network constraints**
   - Modify market clearing algorithm from Plan 002
   - Add transmission constraints to Pyomo model:
     ```
     Line_flow[l] ≤ Line_capacity[l]  for all lines l
     ```
   - Use DC power flow approximation for tractability:
     - Power flow = B × θ (where B = susceptance matrix, θ = voltage angles)
     - Linearized constraint enables LP/MILP solving

2. **DC power flow approximation**
   - Function: `calculate_dc_power_flow(dispatch, network)`
   - Assumptions:
     - Voltage magnitudes = 1.0 p.u. (flat voltage profile)
     - Resistance neglected (only reactance matters)
     - Active power decoupled from reactive power
   - Line flow: `P_l = (θ_from - θ_to) / X_l`
   - Faster computation, sufficient for market clearing

3. **Transmission constraint in optimization model**
   - Add constraints to Pyomo model:
     ```python
     for line in lines:
         model.line_flow[line] <= line.max_capacity_mw
         model.line_flow[line] >= -line.max_capacity_mw  # bidirectional
     ```
   - Link line flows to generator dispatch via power balance:
     ```
     Σ P_gen[bus] - P_load[bus] = Σ P_flow_out[bus] - Σ P_flow_in[bus]
     ```

4. **Redispatch for constraint violations**
   - If unconstrained merit order violates line limits:
     - Expensive generators in import zone activated
     - Cheap generators in export zone curtailed
     - Price differentials emerge (LMP)
   - Automatically handled by OPF/SCED optimization

5. **Constraint shadow prices**
   - Dual variable of line constraint = congestion price
   - Indicates cost of relaxing constraint by 1 MW
   - Used to calculate LMP congestion component

6. **Post-clearing AC power flow verification**
   - After market clearing with DC approximation:
     - Run AC power flow for validation
     - Check if voltage limits satisfied
     - If violations: Apply corrective actions (redispatch, voltage control)

7. **Emergency procedures for infeasibility**
   - If no feasible dispatch exists:
     - Option 1: Shed load (with penalties)
     - Option 2: Emergency generation (at high cost)
     - Option 3: Violate line limits temporarily (emergency rating)
   - Game master notification

8. **Testing transmission constraints**
   - Integration test: Create scenario with high North-South flow
   - Verify: Line loading ≤ 100% of thermal limit
   - Check: More expensive Center generators dispatch when North-Center line congested
   - Validate: Congestion rent = (LMP_import - LMP_export) × line_flow

**Acceptance Criteria**:
- ✅ Market clearing respects all line thermal limits
- ✅ No line loading exceeds 100% after dispatch
- ✅ Congested scenarios trigger redispatch correctly
- ✅ Cheap generators may be curtailed due to congestion
- ✅ AC power flow post-verification successful
- ✅ Infeasible cases handled with emergency procedures
- ✅ Market clearing time remains <10 seconds even with network constraints

**Dependencies**: Milestone 3

**Estimated Effort**: 20-24 hours

---

### Milestone 5: Network Events & Transmission Failures

**Objective**: Implement transmission line outages and their market impacts

**Tasks**:

1. **Transmission failure event system**
   - Extend `Event` model with transmission failure types:
     - event_type: "transmission_failure", "transmission_repair", "transmission_maintenance"
   - Store affected line ID in affected_asset_id

2. **Stochastic line failure generation**
   - Function: `generate_transmission_failures(game_id, turn)`
   - Failure probability: 3-5% per line per day
   - Duration: 1-2 turns (random)
   - Trigger during turn advancement

3. **Line status management**
   - Update `Line.status` to "offline" when failure occurs
   - Set `Line.failure_end_turn` for automatic repair
   - Exclude offline lines from network model during power flow

4. **Network reconfiguration**
   - When line offline:
     - Remove from pandapower network
     - Rerun power flow and market clearing
     - Adjacent lines may now be congested (reduced capacity)

5. **Market impact of failures**
   - Example: North-Center line fails
     - North generators have surplus generation capacity
     - Center demand must be met by local (expensive) generators
     - North LMP drops, Center LMP rises
     - Players with generators in Center benefit

6. **Advance notice for scheduled maintenance**
   - Announce 1-2 turns before planned maintenance
   - Event: "Scheduled maintenance on Line X, turns Y-Z"
   - Players can prepare bids accordingly

7. **Cascading failure prevention**
   - If one line fails, check if remaining network can handle flows
   - If not: Trigger emergency load shedding or redispatch
   - Game guarantees grid stability (no cascading blackouts)

8. **Repair and restoration**
   - Automatic repair when failure_end_turn reached
   - Set Line.status back to "online"
   - Event notification: "Line X restored to service"

9. **Testing transmission failures**
   - Unit test: Line failure triggers correctly
   - Integration test: Full turn with line offline
   - Verify: Market clearing succeeds with reduced network
   - Check: Price differentials emerge as expected
   - Test: Multiple simultaneous failures (rare but possible)

**Acceptance Criteria**:
- ✅ Transmission failures occur at configured probability (3-5%)
- ✅ Failed lines excluded from power flow calculations
- ✅ Market clearing succeeds even with reduced network capacity
- ✅ Prices respond correctly to line outages (higher in import zones)
- ✅ Scheduled maintenance announced in advance
- ✅ Lines automatically repaired after duration expires
- ✅ Event records created for failures and repairs
- ✅ No cascading blackouts (grid always stable)

**Dependencies**: Milestones 2, 3, 4

**Estimated Effort**: 12-14 hours

---

### Milestone 6: Network Visualization API

**Objective**: Provide network state data for frontend visualization

**Tasks**:

1. **Network topology endpoint**
   - Enhance `GET /api/v1/network/topology`
   - Response includes:
     - Buses: id, name, zone, voltage_level, x_y_coordinates (for map)
     - Lines: id, name, from_bus, to_bus, capacity_mw, length_km, status
     - Generators: id, name, type, capacity, bus_id, status
     - Loads: demand per bus
   - Format suitable for D3.js network graphs

2. **Real-time power flow results endpoint**
   - Enhance `GET /api/v1/network/power_flow_results`
   - Response includes:
     - Bus voltages: {bus_id: voltage_pu}
     - Line loadings: {line_id: loading_percent}
     - Line flows: {line_id: flow_mw}
     - Total losses: system_loss_mw
   - Query params: `turn`, `hour` for historical data

3. **Congestion status endpoint**
   - Enhance `GET /api/v1/network/congestion_status`
   - Response:
     - Congested lines: [{line_id, loading_percent, from_price, to_price, congestion_rent}]
     - Congestion revenue total
     - Affected zones
   - Highlight congested lines in red on network map

4. **Nodal price heatmap data**
   - Create `GET /api/v1/network/price_heatmap`
   - Response: {bus_id: {lmp, energy, congestion, loss}}
   - Frontend can color-code buses by price
   - Include min/max prices for scale

5. **Geographic coordinates for visualization**
   - Add x_y_coordinate fields to Bus table (nullable)
   - Default coordinates for 4-zone network:
     - North: (0, 100)
     - Center: (0, 50)
     - South: (0, 0)
     - East: (50, 25)
   - Use for force-directed graph layout

6. **Line flow animation data**
   - Provide time-series data for animated flows
   - Response: Array of {time, line_id, flow_mw, direction}
   - Enable animated arrows showing power flow direction and magnitude

7. **System reliability metrics**
   - Create `GET /api/v1/network/reliability`
   - Metrics:
     - Uptime percentage per line
     - Average line loading
     - Voltage violation count
     - Loss percentage (losses / total generation)
   - Historical trends over game duration

8. **Testing visualization APIs**
   - Verify JSON schema matches frontend expectations
   - Test with various network states (congested, uncongested, failures)
   - Performance: Endpoints respond in <500ms
   - Validate coordinates enable proper graph layout

**Acceptance Criteria**:
- ✅ Network topology endpoint provides complete network structure
- ✅ Power flow results accessible for current and historical turns
- ✅ Congestion status highlights overloaded lines
- ✅ Nodal price data formatted for heatmap visualization
- ✅ Geographic coordinates enable network map rendering
- ✅ All endpoints respond in <500ms
- ✅ Data format validated with sample frontend rendering

**Dependencies**: Milestones 2, 3, 4, 5

**Estimated Effort**: 10-12 hours

---

### Milestone 7: Version Management and Release Artifacts

**Objective**: Update version to v0.3.0 and document network features

**Tasks**:

1. **Version updates**
   - Update `VERSION` file: `0.3.0`
   - Update `pyproject.toml` version
   - Update `app/__version__.py`

2. **CHANGELOG.md updates**
   - Add v0.3.0 section:
     - Multi-zone network with 4 zones, 8 buses, 12 lines
     - pandapower AC/DC power flow integration
     - Locational Marginal Pricing (LMP) with congestion components
     - Transmission constraint enforcement in market clearing
     - Transmission line failures and maintenance events
     - Network visualization APIs
     - Geographic price differentials and arbitrage opportunities

3. **Documentation updates**
   - Create NETWORK.md:
     - Network topology explanation
     - LMP calculation methodology
     - Congestion management
     - Strategic implications of generator location
   - Update GAMEPLAY.md with network strategy tips
   - Update README with network features

4. **Git tagging**
   - Tag: `git tag -a v0.3.0 -m "Network integration and nodal pricing"`

**Acceptance Criteria**:
- ✅ Version files updated to v0.3.0
- ✅ CHANGELOG comprehensively documents network features
- ✅ Documentation explains LMP and congestion
- ✅ Git tag created

**Dependencies**: Milestones 1-6

**Estimated Effort**: 3-4 hours

---

## Testing Strategy

### Unit Testing
- pandapower network creation and validation
- Power flow execution with various dispatches
- LMP calculation and component decomposition
- DC power flow approximation accuracy
- Transmission failure probability distribution

### Integration Testing
- End-to-end: Bid → Market clearing with network → Power flow → LMP → Settlement
- Congested vs uncongested scenarios
- Transmission failure during active game
- Network reconfiguration after line outage
- Multi-turn game with evolving network state

### Performance Testing
- Power flow with 50 generators across 8 buses
- Market clearing with transmission constraints (<10 sec)
- Network state retrieval (<500ms)
- 100 turns of network history queries

### Validation Testing
- Compare LMP calculations with theoretical values
- Verify congestion rent = price differential × flow
- Validate power balance (generation = demand + losses)
- Check voltage magnitudes and line loadings

---

## Validation & Handoff

### Pre-Implementation Checklist
- [ ] Plan 002 completed and validated
- [ ] pandapower installed and tested
- [ ] Network topology reviewed and approved
- [ ] LMP calculation methodology confirmed

### Post-Implementation Validation
- [ ] 4-zone network operational in pandapower
- [ ] Power flow executes successfully after market clearing
- [ ] LMP varies across buses during congestion
- [ ] Transmission constraints enforced in market clearing
- [ ] Line failures create observable price impacts
- [ ] Network visualization data accessible via API
- [ ] Multi-turn game playable with network dynamics

### Handoff Notes
- **To Implementer**: pandapower OPF can be tricky - ensure proper objective and constraints; test iteratively
- **To QA**: Focus on congested scenarios; verify LMP math manually for sample cases
- **To Frontend**: Network visualization data ready; consider force-directed graph with D3.js or Cytoscape.js

---

## Risks and Mitigations

| Risk | Impact | Probability | Mitigation |
|------|--------|-------------|------------|
| pandapower OPF convergence issues | High | Medium | Implement fallback DC power flow; tune solver parameters; validate network topology |
| LMP calculation complexity | Medium | Medium | Start with DC approximation; extensive testing against analytical cases |
| Performance degradation with network constraints | Medium | Low | Profile optimization model; consider pre-computing sensitivity factors |
| Network topology not realistic | Low | Medium | Review with power systems expert; use documented reference networks |
| AC power flow divergence | Medium | Low | Initialize with flat start; check network topology for islands |
| Transmission failures too disruptive | Low | Medium | Tune failure probability; provide advance warning for scheduled maintenance |

---

## Dependencies on Other Plans

**Requires**:
- Plan 001: Project Foundation (database, API framework)
- Plan 002: Basic Market Engine (market clearing algorithm)

**Blocks**:
- Plan 004: Advanced Markets (FTRs require nodal pricing)
- Plan 005: Optimization Tools (network-aware bid optimization)

---

## Implementation Notes

### pandapower Network Model Structure

```python
import pandapower as pp

def create_market_game_network():
    net = pp.create_empty_network(name="MarketGame_4Zone")
    
    # Create buses
    north_380 = pp.create_bus(net, vn_kv=380, name="North_380kV", zone="North")
    center_380 = pp.create_bus(net, vn_kv=380, name="Center_380kV", zone="Center")
    south_380 = pp.create_bus(net, vn_kv=380, name="South_380kV", zone="South")
    east_380 = pp.create_bus(net, vn_kv=380, name="East_380kV", zone="East")
    
    # Create transmission lines
    pp.create_line_from_parameters(
        net, from_bus=north_380, to_bus=center_380,
        length_km=150, r_ohm_per_km=0.06, x_ohm_per_km=0.30,
        c_nf_per_km=11, max_i_ka=2.5, name="North-Center", max_loading_percent=100
    )
    
    # Create generators (mapped from database)
    # Load demand (from Load table)
    
    return net
```

### LMP Calculation

```python
def calculate_lmp(network, dispatch):
    # Set generator setpoints
    network.gen['p_mw'] = dispatch  # MW dispatch from market clearing
    
    # Run OPF
    pp.runopp(network, calculate_voltage_angles=True)
    
    # Extract LMP from dual variables
    lmp = network.res_bus['lam_p'].to_dict()  # €/MWh per bus
    
    # Decompose into components
    energy_component = lmp['reference_bus']  # System lambda
    for bus in network.bus.index:
        congestion = lmp[bus] - energy_component
        loss = calculate_marginal_loss_factor(network, bus) * energy_component
        
    return lmp, energy_component, congestion, loss
```

### DC Power Flow for Market Clearing

```python
def dc_power_flow_constraints(model, network):
    # Power balance at each bus
    for bus in network.bus.index:
        gen_inj = sum(model.p_gen[g] for g in gens_at_bus(bus))
        load = demand_at_bus[bus]
        flow_out = sum(model.line_flow[l] for l in lines_from_bus(bus))
        flow_in = sum(model.line_flow[l] for l in lines_to_bus(bus))
        
        model.power_balance[bus] = (gen_inj - load == flow_out - flow_in)
    
    # Line flow = (angle_from - angle_to) / reactance
    for line in network.line.index:
        susceptance = 1 / network.line.at[line, 'x_ohm_per_km']
        model.line_flow[line] = susceptance * (model.theta[from_bus] - model.theta[to_bus])
        
    # Line thermal limits
    for line in network.line.index:
        model.line_limit_upper[line] = (model.line_flow[line] <= line_capacity[line])
        model.line_limit_lower[line] = (model.line_flow[line] >= -line_capacity[line])
```

---

## Acceptance Sign-Off

**Definition of Done**:
- [ ] All 7 milestones completed
- [ ] 4-zone network operational with power flow
- [ ] LMP calculated with congestion and loss components
- [ ] Transmission constraints enforced in market clearing
- [ ] Line failures create observable market impacts
- [ ] Network visualization APIs functional
- [ ] Test suite passes with ≥80% coverage
- [ ] Version artifacts updated to v0.3.0

**Ready for Next Phase**: Upon completion, game has realistic multi-zone network with nodal pricing. Ready for Plan 004 (Advanced Markets - intraday, ancillary services, FTRs).

---

**Plan Status**: Active  
**Next Review**: After user approval  
**Estimated Total Effort**: 86-106 hours (~2.5-3 weeks solo, ~5-7 days team)
