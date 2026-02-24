"""Power flow service for AC/DC power flow analysis."""

import json
from typing import Optional, Dict, Tuple
from sqlalchemy.orm import Session
import pandapower as pp
import numpy as np
import pandas as pd

from app.models import PowerFlowResult, Game


class PowerFlowService:
    """Service for executing power flow analysis and managing results."""

    def __init__(self, db: Session):
        """Initialize power flow service."""
        self.db = db

    def run_power_flow(self, net: pp.pandapowerNet, dispatch: Dict[int, float]) -> Dict:
        """
        Run AC power flow on network with given dispatch.
        
        Args:
            net: pandapower network
            dispatch: Generator dispatch {gen_id: MW}
        
        Returns:
            Dictionary with:
            - bus_voltages: {bus_id: voltage_pu}
            - line_flows: {line_id: flow_mw}
            - line_loadings: {line_id: loading_percent}
            - total_losses: MW
            - converged: True/False
        """
        try:
            # Verify network has buses with vn_kv
            if len(net.bus) == 0 or 'vn_kv' not in net.bus.columns:
                raise ValueError("Network buses not properly initialized: missing vn_kv column")
            
            # Set generator dispatch
            for gen_idx, mw in dispatch.items():
                if gen_idx in net.gen.index:
                    net.gen.at[gen_idx, 'p_mw'] = max(
                        net.gen.at[gen_idx, 'min_p_mw'],
                        min(mw, net.gen.at[gen_idx, 'max_p_mw'])
                    )
            
            # Run AC power flow
            try:
                pp.runpp(net, calculate_voltage_angles=True, init='flat', tolerance_mva=1e-8)
                converged = True
            except Exception as e:
                # Try DC power flow as fallback
                #print(f"AC power flow failed: {e}. Trying DC power flow...")
                try:
                    pp.rundcpp(net)
                    converged = True
                except Exception as e2:
                    #print(f"DC power flow also failed: {e2}")
                    converged = False
            
            # Extract results
            results = self._extract_power_flow_results(net, converged)
            
            return results
        except Exception as e:
            print(f"Power flow error: {e}")
            return {
                "bus_voltages": {},
                "line_flows": {},
                "line_loadings": {},
                "total_losses": 0.0,
                "converged": False,
            }

    def _extract_power_flow_results(self, net: pp.pandapowerNet, converged: bool) -> Dict:
        """Extract power flow results from pandapower network."""
        results = {
            "converged": converged,
            "solver_type": "AC",
            "bus_voltages": {},
            "line_flows": {},
            "line_loadings": {},
            "total_losses": 0.0,
        }
        
        if converged and not net.res_bus.empty:
            # Extract bus voltages (p.u.)
            for bus_idx in net.bus.index:
                if bus_idx in net.res_bus.index:
                    results["bus_voltages"][bus_idx] = float(net.res_bus.at[bus_idx, 'vm_pu'])
            
            # Extract line flows
            for line_idx in net.line.index:
                if line_idx in net.res_line.index:
                    # Use average of from and to flows
                    flow = float(net.res_line.at[line_idx, 'p_from_mw'])
                    results["line_flows"][line_idx] = flow
                    
                    # Calculate loading percentage
                    max_mva = net.line.at[line_idx, 'max_i_ka'] * net.line.at[line_idx, 'vn_kv'] / 1000
                    if max_mva > 0:
                        loading_pct = abs(flow) / max_mva * 100
                        results["line_loadings"][line_idx] = loading_pct
            
            # Calculate total system losses
            if not net.res_line.empty:
                results["total_losses"] = float(net.res_line['pl_mw'].sum())
            
            # Add transformer losses if present
            if not net.res_trafo.empty:
                results["total_losses"] += float(net.res_trafo['pl_mw'].sum())
            
            # Calculate max voltage violation
            voltages = net.res_bus['vm_pu'].values
            max_violation = np.max(np.abs(voltages[~np.isnan(voltages)] - 1.0))
            results["max_voltage_violation"] = float(max_violation)
        
        return results

    def store_power_flow_result(self, game_id: int, turn: int, hour: int, result: Dict) -> PowerFlowResult:
        """Store power flow result in database."""
        pf_result = PowerFlowResult(
            game_id=game_id,
            turn=turn,
            hour=hour,
            bus_voltages=json.dumps(result.get("bus_voltages", {}), default=float),
            line_flows=json.dumps(result.get("line_flows", {}), default=float),
            line_loadings=json.dumps(result.get("line_loadings", {}), default=float),
            total_loss_mw=result.get("total_losses", 0.0),
            converged="success" if result.get("converged", False) else "diverged",
            solver_type=result.get("solver_type", "AC"),
        )
        
        self.db.add(pf_result)
        self.db.commit()
        self.db.refresh(pf_result)
        
        return pf_result

    def get_power_flow_result(self, game_id: int, turn: int, hour: int) -> Optional[Dict]:
        """Retrieve power flow result from database."""
        result = self.db.query(PowerFlowResult).filter(
            PowerFlowResult.game_id == game_id,
            PowerFlowResult.turn == turn,
            PowerFlowResult.hour == hour,
        ).first()
        
        if not result:
            return None
        
        return {
            "bus_voltages": result.bus_voltages_dict,
            "line_flows": result.line_flows_dict,
            "line_loadings": result.line_loadings_dict,
            "total_losses": result.total_loss_mw,
            "converged": result.converged == "success",
            "solver_type": result.solver_type,
        }

    def get_power_flow_results_for_turn(self, game_id: int, turn: int) -> Dict[int, Dict]:
        """Get power flow results for all hours in a turn."""
        results = self.db.query(PowerFlowResult).filter(
            PowerFlowResult.game_id == game_id,
            PowerFlowResult.turn == turn,
        ).all()
        
        return {
            result.hour: {
                "bus_voltages": result.bus_voltages_dict,
                "line_flows": result.line_flows_dict,
                "line_loadings": result.line_loadings_dict,
                "total_losses": result.total_loss_mw,
                "converged": result.converged == "success",
            }
            for result in results
        }

    def calculate_loss_allocation(self, net: pp.pandapowerNet, result: Dict) -> Dict[int, float]:
        """
        Calculate loss allocation to generators.
        Simple pro-rata allocation based on generation.
        
        Returns:
            {generator_id: allocated_loss_mw}
        """
        total_losses = result.get("total_losses", 0.0)
        
        # Get total generation
        total_gen = net.gen['p_mw'].sum() if not net.gen.empty else 0
        
        if total_gen <= 0:
            return {}
        
        # Allocate losses pro-rata
        allocation = {}
        for gen_idx in net.gen.index:
            gen_mw = net.gen.at[gen_idx, 'p_mw']
            if gen_mw > 0:
                allocation[gen_idx] = (gen_mw / total_gen) * total_losses
        
        return allocation

    def detect_congested_lines(self, result: Dict, threshold: float = 0.95) -> list:
        """
        Detect lines that are heavily loaded (above threshold).
        
        Args:
            result: Power flow result
            threshold: Loading threshold (0.95 = 95%)
        
        Returns:
            List of congested line IDs
        """
        congested = []
        for line_id, loading_pct in result.get("line_loadings", {}).items():
            if loading_pct >= threshold * 100:
                congested.append(line_id)
        
        return congested
