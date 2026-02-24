# ElectricityMarketGame: Vault Index

**Welcome to the Electricity Market Game design vault.** This is your central navigation hub for understanding the complete game design, technical specification, UI/UX mockups, test strategy, financial models, and detailed gameplay scenarios.

---

## 📖 Reading Guide

### For Quick Overview (15 minutes)
1. This page (INDEX)
2. [00 - MAIN DESIGN DOCUMENT](00%20-%20MAIN%20DESIGN%20DOCUMENT.md) — First 5 sections only:
   - What is the Electricity Market Game?
   - Core Vision & Themes
   - Gameplay Loop
   - Academic Framework (Stanford EMG + ASSUME)

### For Complete Design Understanding (2-3 hours)
- [00 - MAIN DESIGN DOCUMENT](00%20-%20MAIN%20DESIGN%20DOCUMENT.md) **(Read in full)**
  - 50+ sections covering game mechanics, financial systems, stochastic events, implementation roadmap
  - Contains all design decisions with rationale
  - References Stanford EMG, ASSUME Framework, historical electricity markets

### For Implementation (Developers)
- [01 - Technical Specifications](01%20-%20Technical%20Specifications.md)
  - Flask/FastAPI API endpoints
  - SQLAlchemy database schema (11 tables)
  - Pyomo market clearing algorithm (LP model)
  - Power flow integration (pandapower)

### For UI/UX (Designers)
- [02 - UI_UX Design](02%20-%20UI_UX%20Design.md)
  - Dashboard layouts (ASCII mockups)
  - Bidding interface
  - Financial statements visualization
  - Color scheme & typography

### For Testing & QA
- [03 - Test Strategy](03%20-%20Test%20Strategy.md)
  - Unit test cases (market clearing, maintenance, demand)
  - Integration test sequences
  - Performance benchmarks
  - 5 balanced gameplay scenarios

### For Game Balance & Economics
- [04 - Financial Models](04%20-%20Financial%20Models.md)
  - Generation cost parameters (8 plant types)
  - Capital investment CAPEX/payback periods
  - Financial instruments pricing (FTR, Caps, Floors, Forwards)
  - P&L and balance sheet examples
  - Carbon tax & RPS policy economics

### For Game Design & Playtesting
- [05 - Detailed Game Scenarios](05%20-%20Detailed%20Game%20Scenarios.md)
  - **Beginner**: "First Day of Trading" (5 turns) — learn basics
  - **Intermediate**: "Grid Stress" (15 turns) — navigate congestion & hedging
  - **Advanced**: "Energy Transition" (30 turns) — long-term strategy
  - **Challenge**: "Black Swan" + "Greenfield Entrant" — test adaptation

---

## 🎮 Document Map

```
ElectricityMarketGame Vault
├── INDEX (you are here)
│
├── 00 - MAIN DESIGN DOCUMENT ⭐ [START HERE]
│   ├── Game Overview & Vision
│   ├── Core Game Loop & Turn Structure
│   ├── Players, Assets, & Market Structure
│   ├── Day-Ahead + Intraday Markets
│   ├── Network Infrastructure & Power Flow
│   ├── Stochastic Events System
│   │   ├── Demand Volatility (±10-20%)
│   │   ├── Forced Equipment Maintenance (3-8% daily)
│   │   └── Transmission Failures (3-5% daily)
│   ├── Financial Instruments
│   ├── Grid Stability Guarantee
│   ├── Roles & Simulation Controller
│   ├── Advanced Features (Optimization, AI)
│   └── Implementation Roadmap (14 weeks, 5 phases)
│
├── 01 - TECHNICAL SPECIFICATIONS [FOR DEVELOPERS]
│   ├── Backend Architecture (Flask/FastAPI)
│   ├── REST API Routes (50+ endpoints)
│   ├── Database Schema (SQLAlchemy, 11 tables)
│   ├── Market Clearing (Pyomo LP model)
│   ├── Power Flow (pandapower integration)
│   ├── Stochastic Events Model
│   ├── Turn Advancement Sequence
│   └── Testing Strategy (Unit/Integration/Load)
│
├── 02 - UI_UX DESIGN [FOR DESIGNERS]
│   ├── Dashboard Layout (4-tab system)
│   ├── Portfolio Management UI
│   ├── Market Bidding Interface
│   ├── Financial Dashboard
│   ├── Analytics & Network Visualization
│   └── Design System (Colors, Typography)
│
├── 03 - TEST STRATEGY [FOR QA]
│   ├── Unit Tests (algorithms, events)
│   ├── Integration Tests (turn cycles, congestion)
│   ├── Scenario Tests (5 replayable scenarios)
│   ├── Balanced Gameplay Tests
│   ├── Performance Benchmarks
│   └── Regression Test Matrix
│
├── 04 - FINANCIAL MODELS [FOR ECONOMISTS]
│   ├── Market Clearing Price (MCP) & LMP
│   ├── Generation Cost Parameters (8 types)
│   ├── Fixed & Variable O&M Costs
│   ├── Investment Economics (CAPEX/payback)
│   ├── Financial Instruments Pricing
│   ├── Environmental Policy Economics
│   ├── Daily P&L Examples
│   └── Bid Strategy Analysis
│
└── 05 - DETAILED GAME SCENARIOS [FOR GAME DESIGN]
    ├── Beginner: "First Day of Trading" (5T)
    ├── Intermediate: "Grid Stress" (15T)
    ├── Advanced: "Energy Transition" (30T)
    └── Challenges: "Black Swan" & "Greenfield Entrant"
```

---

## 🔗 Cross-References

### Key Concepts

**If you want to understand X, read Y:**

| Concept | Document | Section |
|---------|----------|---------|
| Market Clearing Algorithm | Tech Specs / Main Design | "Pyomo Market Clearing" / "Day-Ahead Market" |
| Stochastic Events | Main Design + Test Strategy | "Stochastic Events" + "Scenario Tests" |
| Grid Stability | Main Design | "Grid Stability Guarantee" |
| Database Schema | Tech Specs | "Database Schema (SQLAlchemy)" |
| Power Flow | Tech Specs + Main Design | "Power Flow Integration" + "Network Infrastructure" |
| Financial P&L | Financial Models | "Daily P&L Summary" |
| UI Mockups | UI/UX Design | All sections |
| Cost Parameters | Financial Models | "Generation Cost Parameters" |
| Game Loop | Main Design | "Core Game Loop & Turn Structure" |

---

## 🚀 Phase Timeline

| Phase | Duration | Focus | In Document |
|-------|----------|-------|-------------|
| Phase 1: MVP | 4-6 weeks | Core mechanics, single zone | Main Design → Roadmap |
| Phase 2: Network | 4-6 weeks | Multi-zone, power flow, congestion | Main Design → Roadmap |
| Phase 3: Markets | 6-8 weeks | Intraday, ancillary, advanced bidding | Main Design → Roadmap |
| Phase 4: AI/Optimization | 4-6 weeks | AI opponents, portfolio optimization | Main Design → Roadmap |
| Phase 5: Polish | 2-4 weeks | UI refinement, performance, launch | Main Design → Roadmap |

**Full Roadmap**: See [00 - MAIN DESIGN DOCUMENT](00%20-%20MAIN%20DESIGN%20DOCUMENT.md) → "Implementation Roadmap" section

---

## ✅ Feature Checklist

**MVP (Phase 1)**:
- ✅ Day-ahead market (single zone)
- ✅ Basic market clearing (merit order)
- ✅ 5 generator types (Coal, Gas, Wind, Solar, Hydro)
- ✅ Demand volatility (±10%)
- ✅ Basic UI (portfolio, bidding, results)
- ✅ Financial P&L

**Phase 2 (Network)**:
- ✅ Multi-zone network (4 zones, 12 lines)
- ✅ Power flow calculation (AC OPF)
- ✅ Nodal pricing (LMP)
- ✅ Transmission failures (3-5% daily)
- ✅ Congestion visualization

**Phase 3 (Markets)**:
- ✅ Intraday market (continuous trading)
- ✅ Ancillary services (FCR, aFRR, mFRR)
- ✅ Financial forwards & FTRs
- ✅ Cap & Floor options
- ✅ Advanced bidding (multi-block, merit curve)

**Phase 4+ (Advanced)**:
- ✅ AI opponents (rule-based, later RL)
- ✅ Renewable Energy Certificates (REC trading)
- ✅ Cap-and-trade carbon market
- ✅ Portfolio optimization tools
- ✅ Educational curriculum framework

See [05 - Detailed Game Scenarios](05%20-%20Detailed%20Game%20Scenarios.md) for learning progression and [00 - MAIN DESIGN DOCUMENT](00%20-%20MAIN%20DESIGN%20DOCUMENT.md) for complete feature list.

---

## 🔍 Quick Navigation

**I'm a...**
- **Developer**: Start → [01 - Technical Specifications](01%20-%20Technical%20Specifications.md)
- **Designer**: Start → [02 - UI_UX Design](02%20-%20UI_UX%20Design.md)
- **Game Designer**: Start → [05 - Detailed Game Scenarios](05%20-%20Detailed%20Game%20Scenarios.md)
- **Economist**: Start → [04 - Financial Models](04%20-%20Financial%20Models.md)
- **QA/Tester**: Start → [03 - Test Strategy](03%20-%20Test%20Strategy.md)
- **Project Manager**: Start → [00 - MAIN DESIGN DOCUMENT](00%20-%20MAIN%20DESIGN%20DOCUMENT.md) → "Implementation Roadmap"
- **Stakeholder/Executive**: Start → [00 - MAIN DESIGN DOCUMENT](00%20-%20MAIN%20DESIGN%20DOCUMENT.md) → First 10 sections

---

## 📋 Document Metadata

| Document | Size | Audience | Depth |
|----------|------|----------|-------|
| 00 - MAIN DESIGN DOCUMENT | ~15,000 words | All stakeholders | Comprehensive |
| 01 - TECHNICAL SPECIFICATIONS | ~8,000 words | Developers | Implementation detail |
| 02 - UI_UX DESIGN | ~6,000 words | Designers/Frontend | Visual mockups + specs |
| 03 - TEST STRATEGY | ~5,000 words | QA/Testers | Testing procedures |
| 04 - FINANCIAL MODELS | ~7,000 words | Economists/Game Design | Economic parameters |
| 05 - DETAILED GAME SCENARIOS | ~8,000 words | Game designers/Playtesters | Gameplay walkthroughs |

**Total Documentation**: ~49,000 words (130 pages equivalent)

---

## 🎓 Educational Framework

This game is built on two academic frameworks:

1. **Stanford Energy Market Game (EMG)**
   - Reference: Bushnell, Mansur, Saravia (2008)
   - Focus: Strategic bidding in competitive electricity markets
   - Our game inherits: Day-ahead auctions, merit order dispatch, player optimization

2. **ASSUME Framework** (Agent-based Supply-Side Utility Models Evaluation)
   - Reference: Bruninx et al. (2014), developed at KU Leuven
   - Focus: Stochastic generation (wind/solar) + ramping requirements
   - Our game inherits: Demand volatility, renewable output uncertainty, balancing market dynamics

**Educational outcomes**:
- Understand how electricity markets work
- Learn strategic decision-making under uncertainty
- See real-world energy transition dynamics
- Appreciate grid stability challenges

---

## 🔐 Design Principles

1. **Realism**: Mechanics based on actual electricity markets (Germany, Spain, Texas, Australia)
2. **Stochasticity**: Randomness is core gameplay (not cosmetic) — demand/output/equipment failures
3. **Stability**: Grid never fails catastrophically; system operator ensures electricity flow
4. **Learning Curve**: Scenarios progress from simple (5-turn intro) to complex (30-turn transition)
5. **Strategy Depth**: Multiple paths to victory (coal survivor, renewable pioneer, gas flexible, hydro storage)
6. **Fairness**: All player types can win with right strategy; market tests adaptation

---

## 💬 Feedback & Updates

**This vault represents the complete design as of February 24, 2026.**

Expected updates:
- Phase 1 (MVP) completion → Add "Development Notes" document
- Playtesting results → "Balancing Adjustments" document
- AI implementation → "AI Strategy Guide" document

---

## Quick Statistics

- **Total Asset Types**: 8 (Coal, CCGT, OCGT, Nuclear, Wind, Solar, Hydro, Battery)
- **Financial Instruments**: 5 (Day-ahead, Intraday, Forwards, FTRs, Options)
- **Network Zones**: 4 (North, Center, East, South)
- **Transmission Lines**: 12
- **Stochastic Events**: 3 primary + 2 secondary
- **Database Tables**: 11 (SQLAlchemy models)
- **API Endpoints**: 50+ (REST routes)
- **Game Scenarios**: 4 progressive + 2 challenge modes

---

**Last Updated**: February 24, 2026  
**Vault Status**: ✅ Design Complete, Ready for Development Phase  
**Version**: 2.0