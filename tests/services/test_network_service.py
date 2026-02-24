"""Tests for network service - pandapower network model."""

import pytest
import json
from sqlalchemy.orm import Session
import pandas as pd

from app.models import Game, Bus, Line, Generator, Load, User
from app.services.network_service import NetworkService


@pytest.fixture
def network_service(test_db: Session) -> NetworkService:
    """Create NetworkService instance."""
    return NetworkService(db=test_db)


@pytest.fixture
def game_setup(test_db: Session):
    """Create game and basic infrastructure for network."""
    # Create game
    game = Game(name="Network Test Game", max_turns=10, status="in_progress", created_by=1)
    test_db.add(game)
    test_db.flush()
    
    # Create buses for a simple network (placeholder)
    zones = ["North", "Center", "South", "East"]
    buses = []
    for zone in zones:
        bus = Bus(game_id=game.id, name=f"{zone}_380kV", zone=zone, voltage_kv=380)
        test_db.add(bus)
        test_db.flush()
        buses.append(bus)
    
    test_db.commit()
    return {"game": game, "buses": buses}


class TestNetworkModel:
    """Test pandapower network model creation."""

    def test_create_default_network(self, network_service: NetworkService):
        """Create default 4-zone network."""
        # Act: Create network
        net = network_service.create_default_network()
        
        # Assert: Network structure
        assert net is not None
        assert net.name == "MarketGame_4Zone"
        assert len(net.bus) == 8  # 8 buses total
        assert len(net.line) >= 9  # At least 9 lines

    def test_network_has_all_zones(self, network_service: NetworkService):
        """Network contains buses from all 4 zones."""
        net = network_service.create_default_network()
        
        # Extract zone info from bus names
        zones_in_network = set()
        for bus_idx in net.bus.index:
            zone = net.bus.at[bus_idx, 'zone']
            zones_in_network.add(zone)
        
        # Assert: All 4 zones present
        expected_zones = {"North", "Center", "South", "East"}
        assert zones_in_network == expected_zones

    def test_network_buses_have_coordinates(self, network_service: NetworkService):
        """Buses have x,y coordinates for visualization."""
        net = network_service.create_default_network()
        
        # Assert: Coordinate columns exist
        assert 'x' in net.bus.columns
        assert 'y' in net.bus.columns
        
        # Assert: All buses have valid coordinates
        for bus_idx in net.bus.index:
            x = net.bus.at[bus_idx, 'x']
            y = net.bus.at[bus_idx, 'y']
            assert isinstance(x, (int, float))
            assert isinstance(y, (int, float))

    def test_network_lines_have_capacity(self, network_service: NetworkService):
        """Transmission lines have capacity ratings."""
        net = network_service.create_default_network()
        
        # Assert: All lines have max_i_ka or max_loading_percent
        for line_idx in net.line.index:
            assert net.line.at[line_idx, 'max_i_ka'] > 0

    def test_network_converges_with_power_flow(self, network_service: NetworkService):
        """Network can run power flow without divergence."""
        net = network_service.create_default_network()
        
        # Act: Run power flow
        converged = network_service.run_power_flow(net)
        
        # Assert: Power flow converged
        assert converged is True

    def test_voltage_magnitudes_within_bounds(self, network_service: NetworkService):
        """Bus voltages stay within 0.95-1.05 p.u. after power flow."""
        net = network_service.create_default_network()
        
        # Act: Run power flow
        network_service.run_power_flow(net)
        
        # Assert: Voltage bounds
        voltages = net.res_bus['vm_pu'].values
        assert all(0.95 <= v <= 1.05 for v in voltages if not pd.isna(v))

    def test_network_line_loadings_valid(self, network_service: NetworkService):
        """Line loadings are reasonable after power flow."""
        net = network_service.create_default_network()
        
        # Act: Run power flow
        network_service.run_power_flow(net)
        
        # Assert: Line loadings < 100% under normal conditions
        loadings = net.res_line['loading_percent'].values
        assert all(0 <= l <= 100 for l in loadings if not pd.isna(l))

    def test_network_total_loss_calculation(self, network_service: NetworkService):
        """System calculates total active power losses."""
        net = network_service.create_default_network()
        
        # Act: Run power flow and get losses
        network_service.run_power_flow(net)
        total_loss = network_service.get_total_losses(net)
        
        # Assert: Losses are positive and reasonable (< 5% of total power)
        assert total_loss > 0
        assert total_loss < 50  # Less than 50 MW total system loss

    def test_save_and_load_network_from_db(self, network_service: NetworkService, game_setup):
        """Network can be serialized and stored in database."""
        game = game_setup["game"]
        
        # Create and save network
        net = network_service.create_default_network()
        network_service.save_network_to_db(game.id, net)
        
        # Load from database
        loaded_net = network_service.load_network_from_db(game.id)
        
        # Assert: Loaded network matches original
        assert loaded_net is not None
        assert len(loaded_net.bus) == len(net.bus)
        assert len(loaded_net.line) == len(net.line)

    def test_zone_demand_distribution(self, network_service: NetworkService):
        """Demand is distributed across zones according to weights."""
        net = network_service.create_default_network()
        
        # Get total demand per zone
        total_demand = {}
        for zone in ["North", "Center", "South", "East"]:
            zone_buses = [b for b in net.bus.index if net.bus.at[b, 'zone'] == zone]
            zone_load = sum(net.load.at[l, 'p_mw'] for l in net.load.index 
                           if net.load.at[l, 'bus'] in zone_buses)
            total_demand[zone] = zone_load
        
        # Assert: Demand distribution matches expected weights
        # Expected: North 15%, Center 45%, South 30%, East 10%
        total = sum(total_demand.values())
        north_pct = total_demand["North"] / total * 100
        center_pct = total_demand["Center"] / total * 100
        south_pct = total_demand["South"] / total * 100
        east_pct = total_demand["East"] / total * 100
        
        assert 12 < north_pct < 18  # Within ±3% of 15%
        assert 42 < center_pct < 48  # Within ±3% of 45%
        assert 27 < south_pct < 33   # Within ±3% of 30%
        assert 8 < east_pct < 12     # Within ±3% of 10%

    def test_network_initialization_time(self, network_service: NetworkService):
        """Network creation completes in <1 second."""
        import time
        
        # Act: Create network and measure time
        start = time.time()
        net = network_service.create_default_network()
        elapsed = time.time() - start
        
        # Assert: Creation < 1 second
        assert elapsed < 1.0

    def test_network_has_generators(self, network_service: NetworkService):
        """Network creation includes generator models."""
        net = network_service.create_default_network()
        
        # Assert: Generators exist
        assert len(net.gen) > 0
        
        # Assert: Generators have capacity ratings
        for gen_idx in net.gen.index:
            assert net.gen.at[gen_idx, 'p_mw'] >= 0
            assert net.gen.at[gen_idx, 'p_mw'] <= net.gen.at[gen_idx, 'max_p_mw']

    def test_network_power_balance(self, network_service: NetworkService):
        """Network maintains power balance (generation = demand + losses)."""
        net = network_service.create_default_network()
        
        # Act: Run power flow
        network_service.run_power_flow(net)
        
        # Calculate total generation and total demand
        total_gen = net.res_gen['p_mw'].sum()
        total_load = net.load['p_mw'].sum()
        total_loss = network_service.get_total_losses(net)
        
        # Assert: Power balance (within 0.1 MW due to numerical precision)
        assert abs(total_gen - (total_load + total_loss)) < 0.1
