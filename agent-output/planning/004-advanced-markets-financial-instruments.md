# Plan 004: Advanced Markets & Financial Instruments

---
**ID**: 004  
**Origin**: 004  
**UUID**: d1a7f8b5  
**Status**: Active  
**Target Release**: v0.4.0  
**Epic Alignment**: Market Sophistication  
**Created**: 2026-02-24  

---

## Changelog

| Date | Change |
|------|--------|
| 2026-02-24 | Initial plan created |

---

## Value Statement and Business Objective

**As a** sophisticated electricity market trader,  
**I want to** participate in intraday markets, ancillary services auctions, and trade financial derivatives (FTRs, forwards, PPAs, caps/floors),  
**so that** I can hedge risks, optimize revenue across multiple markets, and implement advanced trading strategies beyond simple day-ahead bidding.

---

## User Approval Required

**User Story**: Implement advanced market capabilities:
- **Intraday continuous trading** - Adjust positions after day-ahead closes
- **Ancillary services markets** - FCR, aFRR, mFRR capacity and energy auctions
- **Financial instruments** - FTRs, forward contracts, PPAs, price caps/floors
- **Carbon and REC trading** - Environmental compliance markets
- **Contract management** - OTC bilateral trading and exchange-based instruments

This transforms the game from basic energy trading to a **comprehensive multi-market platform** mimicking real-world electricity markets.

**Please confirm this aligns with your objectives before I proceed with detailed planning.**

---

## Objective

Expand the market simulation beyond day-ahead energy trading to include intraday markets, ancillary services (frequency regulation), and financial derivative instruments. Players can hedge transmission risk with FTRs, lock in prices with forward contracts, trade environmental credits (RECs, carbon allowances), and participate in continuous intraday trading for position optimization.

---

## Assumptions

1. **Plan 003 completed**: Network integration with nodal pricing operational
2. **Intraday market**: Continuous order matching (simplified order book)
3. **Ancillary services**: European model (FCR, aFRR, mFRR) per documentation
4. **Financial instruments**: Basic versions in this phase, advanced derivatives later
5. **Carbon market**: Cap-and-trade system with tradeable allowances
6. **RPS compliance**: Renewable Portfolio Standard enforced via REC trading
7. **Settlement cycle**: Daily settlement for simplicity (real-time in future)

**OPEN QUESTION**: Should FTR auctions be automated or manual (GM initiated)? Recommend **automated monthly auctions** for gameplay flow.

**OPEN QUESTION [RESOLVED]**: REC price determination - market-based trading with clearing price from supply/demand.

---

## Success Criteria

### Measurable Outcomes

1. **Intraday Market**: Players can submit buy/sell orders with continuous matching
2. **Ancillary Services**: FCR, aFRR, mFRR markets clear each turn with capacity payments
3. **FTR Trading**: FTR auctions execute monthly, holders receive congestion rents
4. **Forward Contracts**: Players can create bilateral forward agreements
5. **Carbon Trading**: Cap-and-trade system with allowance trading and penalties for overage
6. **REC Market**: Renewable generators earn RECs, retailers buy for RPS compliance
7. **Contract Management**: Players can view, trade, and settle all contract types

### Qualitative Outcomes

- Players use intraday market to adjust renewable forecast errors
- Ancillary services provide revenue diversification
- FTRs hedge transmission risk effectively
- Financial instruments reduce profit volatility
- Carbon costs influence generation dispatch decisions
- REC market supports renewable investment

---

## Plan Overview

This plan implements advanced market features in 7 major milestones:

1. **Intraday Continuous Trading** - Order book, matching engine, pay-as-bid settlement
2. **Ancillary Services Markets** - FCR, aFRR, mFRR capacity and energy auctions
3. **Financial Transmission Rights (FTRs)** - Auctions, trading, congestion rent distribution
4. **Forward Contracts & PPAs** - OTC bilateral agreements for price certainty
5. **Price Caps and Floors** - Option contracts for downside protection
6. **Carbon & REC Trading** - Environmental compliance markets
7. **Contract Management System** - Unified interface for all financial instruments

---

## Detailed Milestones

### Milestone 1: Intraday Continuous Trading

**Objective**: Implement continuous intraday market for position adjustment after day-ahead closes

**Tasks**:

1. **Intraday market data models**
   - Extend `Bid` model to support intraday market_type
   - Add fields for intraday-specific attributes:
     - side: "buy" or "sell"
     - order_type: "limit" or "market"
     - time_in_force: "GTC" (Good Till Cancelled), "IOC" (Immediate Or Cancel)
     - filled_quantity: Partial fill tracking
   - Order book table (optional optimization)

2. **Order submission API**
   - Create `POST /api/v1/market/intraday/orders`
   - Input: side, order_type, quantity_mw, limit_price, delivery_hour
   - Validations:
     - Market is open (after day-ahead close, before gate closure)
     - Player has capacity to fulfill (buy) or supply (sell)
     - Limit price reasonable (€0-500/MWh)
   - Response: order_id, status

3. **Continuous matching engine**
   - Create `app/services/intraday_matching.py`
   - Function: `match_orders(game_id, delivery_hour)`
   - Matching algorithm:
     - Sort buy orders by price (descending), sell orders by price (ascending)
     - Match when buy_price ≥ sell_price
     - Execute at seller's ask price (pay-as-bid)
     - Partial fills supported
   - Called: Every 5 minutes (simulated) or on new order submission

4. **Order book management**
   - Function: `get_order_book(game_id, delivery_hour)`
   - Returns: Active buy and sell orders sorted by price
   - Aggregate quantities at same price level
   - Display bid-ask spread

5. **Trade execution and settlement**
   - Create `IntradayTrade` table:
     - Fields: id, game_id, buyer_id, seller_id, quantity_mw, price, delivery_hour, timestamp
   - Update player cash balances immediately on trade
   - Buyer pays: quantity × price
   - Seller receives: quantity × price (minus fees if applicable)

6. **Gate closure mechanism**
   - Intraday market closes 30 minutes before delivery (simulated as before hour starts)
   - Unmatched orders cancelled
   - Final positions locked for delivery

7. **Position tracking**
   - Track net position per player per hour:
     - Day-ahead accepted bids
     - Intraday buy/sell trades
     - Net position = must be deliverable from assets
   - Alert if position cannot be fulfilled (contract breach)

8. **Testing intraday market**
   - Unit tests: Order matching logic, partial fills
   - Integration tests: Submit orders, verify matches, check settlements
   - Edge cases: No match, multiple matches, price crossing
   - Performance: 100 orders matched in <1 second

**Acceptance Criteria**:
- ✅ Players can submit buy and sell orders for intraday market
- ✅ Orders match automatically when prices cross
- ✅ Trades execute at pay-as-bid pricing
- ✅ Order book displays active orders correctly
- ✅ Cash balances update on trade execution
- ✅ Gate closure prevents late trading
- ✅ Position tracking prevents overcommitment

**Dependencies**: Plan 003 (network and nodal pricing)

**Estimated Effort**: 16-20 hours

---

### Milestone 2: Ancillary Services Markets

**Objective**: Implement FCR, aFRR, mFRR markets for frequency regulation services

**Tasks**:

1. **Ancillary services data models**
   - Extend `Bid` model for ancillary market types: "fcr", "afrr", "mfrr"
   - Bid structure:
     - Capacity offered (MW)
     - Capacity price (€/MW/hour)
     - Energy price (€/MWh, if called for activation)
   - Separate capacity and energy bids

2. **TSO reserve requirements**
   - Function: `calculate_reserve_requirements(game_id, turn)`
   - Based on system size and stochastic risks:
     - FCR: 1-2% of peak demand (always active)
     - aFRR: 3-5% of peak demand (automatic activation)
     - mFRR: 5-10% of peak demand (manual activation)
   - Publish requirements 1 turn in advance

3. **Capacity auction for reserves**
   - Create `POST /api/v1/market/ancillary/capacity_bid`
   - Input: market_type (fcr/afrr/mfrr), generator_id, capacity_mw, price_eur_per_mw_hour
   - Clearing: Merit order of capacity bids until reserve requirement met
   - Pay-as-cleared: All accepted bids receive clearing price
   - Constraint: Capacity reserved cannot be bid in energy market

4. **Energy activation simulation**
   - Function: `activate_reserves(game_id, turn, activation_need_mw)`
   - Triggered by: Demand forecast errors, generator outages
   - Activation priority: aFRR first (automatic), then mFRR (manual)
   - Energy payment: activated_mw × energy_bid_price

5. **Revenue streams for ancillary providers**
   - **Capacity payment**: capacity_mw × capacity_clearing_price × hours
   - **Energy payment**: activated_energy_mwh × energy_price (when called)
   - Total revenue higher when activated, but activation uncertain

6. **Integration with day-ahead market**
   - Capacity allocated to reserves reduces available energy capacity
   - Example: 500 MW generator offers 100 MW to FCR → only 400 MW available for energy market
   - Enforce in bid validation

7. **Ancillary services results storage**
   - Create `AncillaryResult` table:
     - Fields: id, game_id, turn, market_type, capacity_clearing_price, energy_clearing_price, total_capacity_procured, total_energy_activated
   - Track historical reserve prices

8. **Testing ancillary services**
   - Unit tests: Reserve requirement calculation, capacity auction clearing
   - Integration tests: Full cycle (requirement → auction → activation → settlement)
   - Edge cases: Insufficient capacity offered, high activation need
   - Validate: Revenue calculations correct

**Acceptance Criteria**:
- ✅ TSO publishes reserve requirements each turn
- ✅ Players can bid capacity for FCR, aFRR, mFRR
- ✅ Capacity auctions clear successfully
- ✅ Reserved capacity excluded from energy market
- ✅ Energy activation simulated based on system imbalance
- ✅ Capacity and energy payments calculated correctly
- ✅ Ancillary revenue visible in financial statements

**Dependencies**: Plan 002 (market engine)

**Estimated Effort**: 18-22 hours

---

### Milestone 3: Financial Transmission Rights (FTRs)

**Objective**: Implement FTR auctions and trading for transmission hedging

**Tasks**:

1. **FTR data model**
   - Extend `Contract` model with FTR-specific fields:
     - contract_type: "ftr"
     - source_bus: Origin node
     - sink_bus: Destination node
     - quantity: MW of transmission right
     - strike_price: Auction clearing price (€/MW/month)
     - Maturity: start_turn, end_turn

2. **FTR auction system**
   - Create `POST /api/v1/market/ftr/auction`
   - Auction frequency: Monthly (every 30 turns)
   - Players submit bids: {source_bus, sink_bus, quantity_mw, bid_price}
   - Auction clearing:
     - Simultaneous feasibility test (SFT): Ensure FTRs don't exceed line capacities
     - Accept highest bids while maintaining network feasibility
     - Clearing price: Lowest accepted bid price per path

3. **FTR valuation**
   - Expected value ≈ Average congestion rent on path
   - Congestion rent = (LMP_sink - LMP_source) × MW
   - Historical data helps players estimate FTR value

4. **FTR settlement (daily)**
   - For each FTR holder each turn:
     - Daily payout = (LMP_sink - LMP_source) × ftr_quantity_mw
     - Payout can be positive (congestion occurred) or negative (reverse flow)
   - Update player cash balance

5. **FTR secondary trading (OTC)**
   - Players can sell FTRs to other players
   - Create `POST /api/v1/market/ftr/trade`
   - Input: ftr_id, buyer_id, price
   - Transfer ownership, record transaction

6. **FTR portfolio management**
   - Create `GET /api/v1/portfolio/ftrs`
   - Response: Active FTRs with source, sink, quantity, remaining_duration, mtm_value
   - Mark-to-market based on recent congestion rents

7. **Testing FTR system**
   - Unit tests: FTR auction clearing, feasibility test
   - Integration tests: Auction → Hold FTR → Receive payouts → Sell FTR
   - Validate: FTR payouts match congestion rents
   - Edge cases: Reverse congestion (negative payouts), zero congestion

**Acceptance Criteria**:
- ✅ FTR auctions execute monthly with feasible clearing
- ✅ Players can purchase FTRs for specific transmission paths
- ✅ Daily FTR payouts match actual congestion rents
- ✅ FTRs can be traded in secondary market
- ✅ Portfolio displays FTR positions with MTM value
- ✅ FTR hedging reduces transmission cost volatility

**Dependencies**: Plan 003 (nodal pricing and congestion)

**Estimated Effort**: 14-18 hours

---

### Milestone 4: Forward Contracts & PPAs

**Objective**: Enable bilateral forward contracts and Power Purchase Agreements

**Tasks**:

1. **Forward contract creation**
   - Create `POST /api/v1/market/forwards/create`
   - Input: counterparty, quantity_mw, strike_price, start_turn, end_turn, delivery_profile
   - Contract type: "forward_swap"
   - Requires: Both parties acceptance (pending → active)

2. **OTC negotiation workflow**
   - Player A creates forward offer
   - Player B receives notification
   - Player B accepts/rejects
   - If accepted: Contract becomes active, both parties bound

3. **Forward settlement (daily)**
   - For each active forward:
     - Cash flow = (strike_price - spot_price) × quantity
     - Buyer pays strike, receives spot exposure (hedged)
     - Seller receives strike, pays spot exposure (hedged)
   - Net: Both parties locked to strike price regardless of spot

4. **PPA contracts (renewable off-take)**
   - Contract type: "ppa"
   - Structure: Renewable generator sells all output at fixed price to buyer (retailer)
   - Benefit to generator: Predictable revenue
   - Benefit to retailer: REC compliance + fixed cost

5. **Contract breach handling**
   - If generator cannot deliver contracted quantity (outage):
     - Breach penalty: Buy replacement power at spot + penalty fee
     - Example: 10% penalty on shortfall value
   - Record breach events

6. **Forward price discovery**
   - Create `GET /api/v1/market/forwards/quotes`
   - Display: Recent forward contract prices by maturity
   - Players can use for price discovery
   - Optional: Exchange-based forwards with automated matching (future)

7. **Testing forward contracts**
   - Integration test: Create forward → Execute over multiple turns → Settlement
   - Validate: Cash flows net to zero (hedged)
   - Edge cases: Contract breach, early termination
   - Check: Both parties' P&L correctly reflect hedge

**Acceptance Criteria**:
- ✅ Players can create and accept forward contracts bilaterally
- ✅ Forward settlements execute daily with correct cash flows
- ✅ PPAs support renewable revenue certainty
- ✅ Contract breaches penalized appropriately
- ✅ Forward prices visible for market transparency
- ✅ Contracts hedge spot price volatility effectively

**Dependencies**: Plan 002 (market engine)

**Estimated Effort**: 12-16 hours

---

### Milestone 5: Price Caps and Floors (Options)

**Objective**: Implement option contracts for price risk management

**Tasks**:

1. **Cap contract (price ceiling)**
   - Contract type: "cap"
   - Structure: Pays max(0, spot_price - strike_price) × quantity
   - Use case: Generator protects against low prices (selling cap = buying floor for buyer)
   - Premium: Upfront payment when creating cap

2. **Floor contract (price protection)**
   - Contract type: "floor"
   - Structure: Pays max(0, strike_price - spot_price) × quantity
   - Use case: Generator protects against low prices
   - Premium: Upfront payment

3. **Option auction/trading**
   - Create `POST /api/v1/market/options/create`
   - Input: option_type (cap/floor), strike_price, quantity, premium, start_turn, end_turn
   - Buyer pays premium upfront
   - Seller receives premium, obligated to payout if triggered

4. **Option settlement (daily)**
   - For each active option:
     - Calculate intrinsic value based on spot price
     - If in-the-money: Transfer payout from seller to buyer
     - If out-of-the-money: No payout
   - Update cash balances

5. **Option pricing guidance**
   - Provide historical volatility data
   - Suggested premium ≈ 10-20% of expected payout (simplified Black-Scholes analogy)
   - Players negotiate actual premium

6. **Testing option contracts**
   - Unit tests: Payout calculation for various spot price scenarios
   - Integration tests: Cap triggered, Floor not triggered, premium payments
   - Validate: Option value = max(0, intrinsic value)

**Acceptance Criteria**:
- ✅ Players can create cap and floor option contracts
- ✅ Premium payments processed upfront
- ✅ Daily settlements execute correctly based on spot prices
- ✅ Options provide downside protection as expected
- ✅ Pricing guidance helps players value options

**Dependencies**: Plan 002 (market engine)

**Estimated Effort**: 10-12 hours

---

### Milestone 6: Carbon & REC Trading

**Objective**: Implement environmental compliance markets (cap-and-trade, renewable credits)

**Tasks**:

1. **Carbon allowance system**
   - Total annual allowance cap: Configurable (e.g., 2,000,000 tons CO₂)
   - Allocation: Auction or free allocation to players
   - Each player receives allowances proportional to generation capacity
   - Tradeable allowance tokens

2. **Carbon emissions tracking**
   - Track daily emissions per generator:
     - Emissions = generation_mwh × co2_ton_per_mwh
   - Aggregate per player per turn
   - Compare to allocated allowances

3. **Carbon trading market**
   - Create `POST /api/v1/market/carbon/trade`
   - Input: side (buy/sell), quantity_tons, limit_price
   - Matching: Continuous order book (similar to intraday)
   - Clearing price determined by supply/demand

4. **Carbon compliance and penalties**
   - At year end (every 365 turns, or simplified to 30 turns):
     - Total emissions vs total allowances
     - If overage: Penalty €100/ton for excess
     - If under: Allowances can be banked for next period
   - Penalty revenue to system (not redistributed)

5. **REC generation tracking**
   - Renewable generators earn 1 REC per 1 MWh generated
   - RECs stored in player portfolio
   - No expiration (can be banked)

6. **REC trading market**
   - Create `POST /api/v1/market/rec/trade`
   - Input: side (buy/sell), quantity_recs, limit_price
   - Matching: Order book similar to carbon

7. **RPS compliance for retailers**
   - Retailers must source X% renewable energy (configurable, starts at 20%)
   - Compliance: total_recs_owned / total_energy_sold ≥ RPS_target
   - If shortfall: Penalty €50/MWh for deficit
   - Alternative Compliance Payment (ACP)

8. **Environmental policy updates**
   - Carbon price escalation: €25/ton → €30/ton after N turns (configurable)
   - RPS target escalation: 20% → 30% → 50% over game duration
   - Announcements 5 turns in advance

9. **Testing environmental markets**
   - Unit tests: Emissions calculation, REC generation, compliance checking
   - Integration tests: Trade carbon allowances, buy RECs for compliance
   - Edge cases: Carbon overage penalties, RPS shortfall penalties
   - Validate: Compliance logic correct

**Acceptance Criteria**:
- ✅ Carbon allowances allocated to players
- ✅ Emissions tracked accurately per generator
- ✅ Carbon allowances tradeable in continuous market
- ✅ Overage penalties enforced
- ✅ RECs generated for renewable generation
- ✅ REC trading functional
- ✅ RPS compliance enforced for retailers
- ✅ Environmental policies influence dispatch decisions

**Dependencies**: Plan 002 (market engine, generator tracking)

**Estimated Effort**: 16-20 hours

---

### Milestone 7: Contract Management System

**Objective**: Unified interface for viewing and managing all financial instruments

**Tasks**:

1. **Consolidated contract dashboard**
   - Create `GET /api/v1/portfolio/contracts`
   - Response: All active contracts across types:
     - FTRs, forwards, PPAs, caps, floors, carbon, RECs
   - Display: Type, counterparty, quantity, price, maturity, MTM value

2. **Contract analytics**
   - MTM (Mark-to-Market) valuation for each contract
   - P&L attribution: How much profit/loss from each contract type
   - Historical performance: Contract ROI over time

3. **Contract notifications**
   - Alerts for:
     - Contract maturity approaching
     - Option in-the-money
     - FTR payout available
     - Compliance shortfall warning
   - Email/in-game notifications

4. **Contract search and filtering**
   - Filter by: contract_type, status, maturity_date, counterparty
   - Sort by: MTM value, remaining_duration, payout
   - Export to CSV for analysis

5. **Contract termination**
   - Early termination (if both parties agree)
   - Buyout price negotiation
   - Record termination with reason

6. **Testing contract management**
   - Integration tests: Create multiple contract types, view portfolio
   - Validate: MTM calculations accurate
   - Edge cases: Expired contracts, terminated contracts
   - Performance: Dashboard loads in <1 second with 100+ contracts

**Acceptance Criteria**:
- ✅ All contract types visible in unified dashboard
- ✅ MTM valuations calculated correctly
- ✅ Contract notifications timely and relevant
- ✅ Search and filtering functional
- ✅ Contract analytics provide actionable insights
- ✅ Dashboard performs well with large portfolios

**Dependencies**: Milestones 1-6

**Estimated Effort**: 8-10 hours

---

### Milestone 8: Version Management and Release Artifacts

**Objective**: Update version to v0.4.0 and document advanced market features

**Tasks**:

1. **Version updates**
   - Update `VERSION` file: `0.4.0`
   - Update `pyproject.toml` version
   - Update `app/__version__.py`

2. **CHANGELOG.md updates**
   - Add v0.4.0 section:
     - Intraday continuous trading with order book
     - Ancillary services markets (FCR, aFRR, mFRR)
     - Financial Transmission Rights (FTR) auctions and trading
     - Forward contracts and Power Purchase Agreements
     - Price caps and floors (option contracts)
     - Carbon cap-and-trade system
     - Renewable Energy Credit (REC) trading
     - RPS compliance for retailers
     - Unified contract management dashboard

3. **Documentation updates**
   - Create TRADING.md:
     - Intraday market strategies
     - Ancillary services optimization
     - FTR hedging techniques
     - Contract types and use cases
   - Update GAMEPLAY.md with advanced strategies
   - Create ENVIRONMENTAL.md: Carbon and REC markets

4. **Git tagging**
   - Tag: `git tag -a v0.4.0 -m "Advanced markets and financial instruments"`

**Acceptance Criteria**:
- ✅ Version files updated to v0.4.0
- ✅ CHANGELOG comprehensively documents all market features
- ✅ Documentation explains trading strategies
- ✅ Git tag created

**Dependencies**: Milestones 1-7

**Estimated Effort**: 4-5 hours

---

## Testing Strategy

### Unit Testing
- Intraday order matching algorithm
- Ancillary capacity auction clearing
- FTR feasibility testing
- Forward contract settlement calculations
- Option payout calculations
- Carbon and REC emission/generation tracking

### Integration Testing
- Full multi-market cycle: day-ahead → intraday → ancillary → settlement
- FTR auction → Hold → Receive payouts → Trade
- Forward contract creation → Multi-turn settlement → Maturity
- Carbon trading → Compliance check → Penalty/banking
- REC generation → Trading → RPS compliance

### Performance Testing
- Intraday matching with 500 orders
- Contract portfolio with 200+ instruments
- Multi-market clearing (<15 seconds total)

### Economic Testing
- Verify hedging reduces volatility
- FTR payouts match congestion rents
- Carbon prices affect dispatch economically
- REC market clears at equilibrium

---

## Validation & Handoff

### Pre-Implementation Checklist
- [ ] Plan 003 completed with nodal pricing
- [ ] Contract data model reviewed and approved
- [ ] Ancillary service requirements understood
- [ ] Environmental policy parameters configured

### Post-Implementation Validation
- [ ] Intraday market matches orders correctly
- [ ] Ancillary services auctions clear successfully
- [ ] FTRs provide congestion rent payouts
- [ ] Forward contracts hedge price risk
- [ ] Options provide downside protection
- [ ] Carbon and REC markets functional
- [ ] Contract dashboard displays all instruments
- [ ] Multi-market gameplay tested end-to-end

### Handoff Notes
- **To Implementer**: FTR simultaneous feasibility test is complex - consider simplified version for MVP
- **To QA**: Focus on settlement accuracy across all contract types
- **To Frontend**: Contract dashboard needs table with sorting/filtering capabilities

---

## Risks and Mitigations

| Risk | Impact | Probability | Mitigation |
|------|--------|-------------|------------|
| FTR feasibility test too complex | Medium | Medium | Simplify to path-based rights without full SFT; document limitation |
| Intraday matching performance | Medium | Low | Index order book by price; use efficient data structures |
| Contract settlement bugs | High | Medium | Extensive unit tests; validate with manual calculations |
| Environmental market imbalance | Low | Medium | Tune parameters during gameplay testing; allow GM overrides |
| Too many contract types overwhelm players | Medium | Medium | Phase introduction with tutorials; start simple, add complexity |
| Option pricing guidance inaccurate | Low | Low | Use historical volatility; players negotiate actual prices |

---

## Dependencies on Other Plans

**Requires**:
- Plan 001: Project Foundation
- Plan 002: Basic Market Engine
- Plan 003: Network Integration (for FTRs and nodal pricing)

**Blocks**:
- Plan 005: Optimization Tools (multi-market optimization requires all markets operational)

---

## Acceptance Sign-Off

**Definition of Done**:
- [ ] All 8 milestones completed
- [ ] Intraday market functional with continuous matching
- [ ] Ancillary services markets clear correctly
- [ ] FTR system operational with auctions and payouts
- [ ] Forward contracts and PPAs work end-to-end
- [ ] Option contracts (caps/floors) settle correctly
- [ ] Carbon and REC markets support compliance
- [ ] Contract management dashboard functional
- [ ] Test suite passes with ≥80% coverage
- [ ] Version artifacts updated to v0.4.0

**Ready for Next Phase**: Upon completion, game has full suite of electricity market mechanisms. Ready for Plan 005 (Optimization Tools & Advanced AI).

---

**Plan Status**: Active  
**Next Review**: After user approval  
**Estimated Total Effort**: 94-118 hours (~2.5-3.5 weeks solo, ~6-8 days team)
