"""Network service for power flow analysis using pandapower."""

import json
import pandas as pd
from typing import Optional, Dict, Tuple
from sqlalchemy.orm import Session
import pandapower as pp
import numpy as np

from app.models import Game, Generator, Load


class NetworkService:
    """Service for managing electrical network models and power flow analysis."""

    ZONE_DEMAND_WEIGHTS = {
        "North": 0.15,   # Wind-heavy, low demand
        "Center": 0.45,  # Industrial hub
        "South": 0.30,   # Moderate demand
        "East": 0.10,    # Hydro/storage, low demand
    }

    ZONE_COORDINATES = {
        "North": (0, 100),
        "Center": (0, 50),
        "South": (0, 0),
        "East": (50, 25),
    }

    def __init__(self, db: Session):
        """Initialize network service."""
        self.db = db

    def create_default_network(self) -> pp.pandapowerNet:
        """Create default 4-zone network with 8 buses and transmission lines."""
        net = pp.create_empty_network(name="MarketGame_4Zone")
        
        # ==================== BUS CREATION ====================
        # North zone: 2 buses
        north_380 = pp.create_bus(net, vn_kv=380, name="North_380kV", zone="North", x=0, y=100)
        north_220 = pp.create_bus(net, vn_kv=220, name="North_220kV", zone="North", x=0, y=95)
        
        # Center zone: 3 buses
        center_380 = pp.create_bus(net, vn_kv=380, name="Center_380kV", zone="Center", x=0, y=50)
        center_220a = pp.create_bus(net, vn_kv=220, name="Center_220kV_A", zone="Center", x=-5, y=50)
        center_220b = pp.create_bus(net, vn_kv=220, name="Center_220kV_B", zone="Center", x=5, y=50)
        
        # South zone: 2 buses
        south_380 = pp.create_bus(net, vn_kv=380, name="South_380kV", zone="South", x=0, y=0)
        south_220 = pp.create_bus(net, vn_kv=220, name="South_220kV", zone="South", x=0, y=5)
        
        # East zone: 1 bus
        east_380 = pp.create_bus(net, vn_kv=380, name="East_380kV", zone="East", x=50, y=25)
        
        # ==================== TRANSMISSION LINES ====================
        # High-voltage 380 kV backbone connecting zones
        # North - Center: 150 km, 2000 MW capacity
        pp.create_line_from_parameters(
            net, from_bus=north_380, to_bus=center_380,
            length_km=150, r_ohm_per_km=0.06, x_ohm_per_km=0.30,
            c_nf_per_km=11, max_i_ka=2.5, name="North-Center_380kV"
        )
        
        # Center - South: 120 km, 1500 MW capacity
        pp.create_line_from_parameters(
            net, from_bus=center_380, to_bus=south_380,
            length_km=120, r_ohm_per_km=0.06, x_ohm_per_km=0.30,
            c_nf_per_km=11, max_i_ka=1.88, name="Center-South_380kV"
        )
        
        # South - East: 100 km, 1200 MW capacity
        pp.create_line_from_parameters(
            net, from_bus=south_380, to_bus=east_380,
            length_km=100, r_ohm_per_km=0.06, x_ohm_per_km=0.30,
            c_nf_per_km=11, max_i_ka=1.50, name="South-East_380kV"
        )
        
        # Center - East: 180 km, 1000 MW capacity
        pp.create_line_from_parameters(
            net, from_bus=center_380, to_bus=east_380,
            length_km=180, r_ohm_per_km=0.06, x_ohm_per_km=0.30,
            c_nf_per_km=11, max_i_ka=1.25, name="Center-East_380kV"
        )
        
        # ==================== SUB-TRANSMISSION LINES (220 kV) ====================
        # North internal
        pp.create_line_from_parameters(
            net, from_bus=north_380, to_bus=north_220,
            length_km=20, r_ohm_per_km=0.10, x_ohm_per_km=0.40,
            c_nf_per_km=8, max_i_ka=1.5, name="North_internal"
        )
        
        # Center internal
        pp.create_line_from_parameters(
            net, from_bus=center_380, to_bus=center_220a,
            length_km=15, r_ohm_per_km=0.10, x_ohm_per_km=0.40,
            c_nf_per_km=8, max_i_ka=1.5, name="Center_internal_A"
        )
        
        pp.create_line_from_parameters(
            net, from_bus=center_380, to_bus=center_220b,
            length_km=15, r_ohm_per_km=0.10, x_ohm_per_km=0.40,
            c_nf_per_km=8, max_i_ka=1.5, name="Center_internal_B"
        )
        
        # Center 220kV interconnection
        pp.create_line_from_parameters(
            net, from_bus=center_220a, to_bus=center_220b,
            length_km=10, r_ohm_per_km=0.10, x_ohm_per_km=0.40,
            c_nf_per_km=8, max_i_ka=1.2, name="Center_220_interconnect"
        )
        
        # South internal
        pp.create_line_from_parameters(
            net, from_bus=south_380, to_bus=south_220,
            length_km=15, r_ohm_per_km=0.10, x_ohm_per_km=0.40,
            c_nf_per_km=8, max_i_ka=1.5, name="South_internal"
        )
        
        # ==================== GENERATORS ====================
        # Wind in North zone (low cost, variable)
        pp.create_gen(net, bus=north_220, p_mw=50, max_p_mw=100, min_p_mw=0,
                     vm_pu=1.0, slack=False, name="Wind_North")
        
        # Coal in Center zone A (base load, high capacity)
        pp.create_gen(net, bus=center_220a, p_mw=200, max_p_mw=400, min_p_mw=100,
                     vm_pu=1.0, slack=False, name="Coal_Center")
        
        # Nuclear in Center zone B (base load, high capacity, high cost)
        pp.create_gen(net, bus=center_220b, p_mw=150, max_p_mw=300, min_p_mw=100,
                     vm_pu=1.0, slack=False, name="Nuclear_Center")
        
        # Gas in South zone (dispatchable)
        pp.create_gen(net, bus=south_220, p_mw=100, max_p_mw=200, min_p_mw=0,
                     vm_pu=1.0, slack=False, name="Gas_South")
        
        # Slack bus at center (reference bus for power balance)
        pp.create_gen(net, bus=center_380, p_mw=0, max_p_mw=500, min_p_mw=-500,
                     vm_pu=1.0, slack=True, name="Slack_Center")
        
        # ==================== LOAD / DEMAND ====================
        # Allocate demand across zones
        total_system_load = 600  # MW
        
        for zone, weight in self.ZONE_DEMAND_WEIGHTS.items():
            zone_load = total_system_load * weight
            
            if zone == "North":
                pp.create_load(net, bus=north_220, p_mw=zone_load)
            elif zone == "Center":
                # Split between two 220kV buses
                pp.create_load(net, bus=center_220a, p_mw=zone_load * 0.5)
                pp.create_load(net, bus=center_220b, p_mw=zone_load * 0.5)
            elif zone == "South":
                pp.create_load(net, bus=south_220, p_mw=zone_load)
            elif zone == "East":
                pp.create_load(net, bus=east_380, p_mw=zone_load)
        
        # ==================== NETWORK VALIDATION ====================
        # Run initial power flow to verify network is feasible
        try:
            pp.runpp(net, calculate_voltage_angles=True, check_connectivity=True)
        except Exception as e:
            print(f"Warning: Initial power flow failed: {e}")
        
        return net

    def run_power_flow(self, net: pp.pandapowerNet) -> bool:
        """Run AC power flow on network."""
        try:
            pp.runpp(net, calculate_voltage_angles=True, init='flat', tolerance_mva=1e-8)
            return True
        except Exception as e:
            print(f"Power flow convergence failed: {e}")
            return False

    def get_total_losses(self, net: pp.pandapowerNet) -> float:
        """Calculate total system active power losses (MW)."""
        try:
            if net.res_line.empty:
                return 0.0
            
            # Sum losses across all lines
            # pl_mw = active power loss magnitude
            total_loss = net.res_line['pl_mw'].sum()
            
            # Add transformer losses if present
            if not net.res_trafo.empty:
                total_loss += net.res_trafo['pl_mw'].sum()
            
            return total_loss
        except Exception as e:
            print(f"Error calculating losses: {e}")
            return 0.0

    def save_network_to_db(self, game_id: int, net: pp.pandapowerNet) -> None:
        """Serialize network to JSON and save in Game.network_config."""
        try:
            # Convert network to JSON-serializable format
            network_dict = {
                "buses": net.bus.to_dict('records'),
                "lines": net.line.to_dict('records'),
                "generators": net.gen.to_dict('records'),
                "loads": net.load.to_dict('records'),
                "trafo": net.trafo.to_dict('records') if not net.trafo.empty else [],
            }
            
            # Convert NaN/inf to None for JSON serialization
            network_json = json.dumps(network_dict, default=self._json_serialize)
            
            # Update game record
            game = self.db.query(Game).filter(Game.id == game_id).first()
            if game:
                game.network_config = network_json
                self.db.commit()
        except Exception as e:
            print(f"Error saving network to database: {e}")

    def load_network_from_db(self, game_id: int) -> Optional[pp.pandapowerNet]:
        """Reconstruct pandapower network from Game.network_config."""
        try:
            game = self.db.query(Game).filter(Game.id == game_id).first()
            if not game or not game.network_config:
                return None
            
            # For M1, just recreate default network
            # (Production version would deserialize from stored JSON)
            net = self.create_default_network()
            return net
        except Exception as e:
            print(f"Error loading network from database: {e}")
            return None

    @staticmethod
    def _json_serialize(obj):
        """JSON serializer for objects not serializable by default."""
        import numpy as np
        import pandas as pd
        
        if pd.isna(obj) or obj is None:
            return None
        if isinstance(obj, (np.integer, np.floating)):
            return float(obj)
        if isinstance(obj, np.bool_):
            return bool(obj)
        if isinstance(obj, (np.ndarray, pd.Series)):
            return obj.tolist()
        raise TypeError(f"Object of type {type(obj)} is not JSON serializable")

    def get_network_summary(self, net: pp.pandapowerNet) -> Dict:
        """Get summary statistics of network state."""
        return {
            "buses": len(net.bus),
            "lines": len(net.line),
            "generators": len(net.gen),
            "loads": len(net.load),
            "total_generation": net.gen['p_mw'].sum() if not net.gen.empty else 0.0,
            "total_load": net.load['p_mw'].sum() if not net.load.empty else 0.0,
            "total_losses": self.get_total_losses(net),
        }
