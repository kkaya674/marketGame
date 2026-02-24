"""Analytics service - market data aggregation and reporting."""

from typing import Dict, List, Optional
from sqlalchemy.orm import Session
from sqlalchemy import and_, func
from app.models import (
    Bid, MarketResult, Transaction, Player, Generator, Game
)


class AnalyticsService:
    """Provide analytics and visualization data for market results."""

    def __init__(self, db: Session):
        """Initialize analytics service.
        
        Args:
            db: Database session
        """
        self.db = db

    def get_market_clearing_results(self, game_id: int, turn: int, hour: int) -> Optional[Dict]:
        """Get market clearing results for a specific hour.
        
        Args:
            game_id: Game ID
            turn: Turn number
            hour: Hour (0-23)
            
        Returns:
            Dict with clearing price, demand, generation data
        """
        result = self.db.query(MarketResult).filter(
            and_(
                MarketResult.game_id == game_id,
                MarketResult.turn == turn,
                MarketResult.hour == hour,
                MarketResult.market_type == "day_ahead"
            )
        ).first()

        if not result:
            return None

        return {
            "turn": turn,
            "hour": hour,
            "clearing_price": result.clearing_price,
            "demand_forecast": result.demand_forecast,
            "demand_actual": result.demand_actual,
            "total_accepted_generation": result.total_accepted_generation,
            "market_type": result.market_type
        }

    def get_merit_order_curve(self, game_id: int, turn: int, hour: int) -> Optional[Dict]:
        """Get merit order curve data with bid stack and cumulative quantities.
        
        Args:
            game_id: Game ID
            turn: Turn number
            hour: Hour (0-23)
            
        Returns:
            Dict with bids sorted by price, cumulative quantities, MCP, demand
        """
        # Get all bids for this hour
        bids = self.db.query(Bid).filter(
            and_(
                Bid.game_id == game_id,
                Bid.delivery_start <= hour,
                Bid.delivery_end >= hour,
                Bid.market_type == "day_ahead"
            )
        ).all()

        if not bids:
            return None

        # Get generator names
        generators = {g.id: g.name for g in self.db.query(Generator).filter(
            Generator.game_id == game_id
        ).all()}

        # Build bid list with prices and quantities
        bid_list = []
        for bid in bids:
            if bid.generator_id not in generators:
                continue
            
            import json
            blocks = json.loads(bid.bid_blocks) if bid.bid_blocks else []
            
            for block in blocks:
                bid_list.append({
                    "price": block.get("price_eur_per_mwh", 0),
                    "quantity": block.get("quantity_mw", 0),
                    "generator": generators[bid.generator_id],
                    "status": bid.status,
                    "accepted_quantity": bid.accepted_quantity or 0
                })

        # Sort by price (ascending = merit order)
        bid_list.sort(key=lambda x: x["price"])

        # Calculate cumulative quantities
        cumulative = 0
        for bid_item in bid_list:
            cumulative += bid_item["quantity"]
            bid_item["cumulative_quantity"] = cumulative

        # Get market clearing results for MCP
        result = self.get_market_clearing_results(game_id, turn, hour)
        mcp = result["clearing_price"] if result else 0
        demand_actual = result["demand_actual"] if result else 0

        return {
            "turn": turn,
            "hour": hour,
            "bids": bid_list,
            "mcp": mcp,
            "demand_forecast": result["demand_forecast"] if result else 0,
            "demand_actual": demand_actual,
            "clearing_quantity": sum(b["accepted_quantity"] for b in bid_list)
        }

    def get_price_history(self, game_id: int, turns_back: int = 10) -> List[Dict]:
        """Get price history time series.
        
        Args:
            game_id: Game ID
            turns_back: Number of turns to return (default 10)
            
        Returns:
            List of {turn, hour, mcp, demand_forecast, demand_actual} dicts
        """
        # Get current turn for filtering
        game = self.db.query(Game).filter(Game.id == game_id).first()
        current_turn = game.current_turn or 0
        
        start_turn = max(0, current_turn - turns_back)

        # Query market results
        results = self.db.query(MarketResult).filter(
            and_(
                MarketResult.game_id == game_id,
                MarketResult.turn >= start_turn,
                MarketResult.market_type == "day_ahead"
            )
        ).order_by(MarketResult.turn, MarketResult.hour).all()

        history = []
        for result in results:
            history.append({
                "turn": result.turn,
                "hour": result.hour,
                "mcp": result.clearing_price,
                "demand_forecast": result.demand_forecast,
                "demand_actual": result.demand_actual,
                "generation_accepted": result.total_accepted_generation
            })

        return history

    def get_player_performance(self, game_id: int, player_id: int) -> Optional[Dict]:
        """Calculate player performance metrics.
        
        Args:
            game_id: Game ID
            player_id: Player ID
            
        Returns:
            Dict with cash balance, revenue, costs, profit, market share, acceptance rate
        """
        player = self.db.query(Player).filter(
            and_(Player.id == player_id, Player.game_id == game_id)
        ).first()

        if not player:
            return None

        # Get cash balance
        cash_balance = player.cash_balance
        cumulative_profit = player.cumulative_profit

        # Calculate total revenue and costs
        transactions = self.db.query(Transaction).filter(
            and_(Transaction.player_id == player_id, Transaction.game_id == game_id)
        ).all()

        total_revenue = sum(t.amount for t in transactions if t.transaction_type == "market_revenue")
        total_costs = sum(abs(t.amount) for t in transactions if t.transaction_type in [
            "variable_cost", "fixed_cost", "startup_cost"
        ])

        # Calculate bid acceptance metrics
        all_bids = self.db.query(Bid).filter(
            and_(Bid.player_id == player_id, Bid.game_id == game_id)
        ).all()

        total_bids = len(all_bids)
        accepted_bids = len([b for b in all_bids if b.status == "accepted"])
        acceptance_rate = (accepted_bids / total_bids * 100) if total_bids > 0 else 0

        # Calculate market share (% of total generation accepted)
        player_generation = sum(b.accepted_quantity or 0 for b in all_bids if b.status == "accepted")
        all_bids_game = self.db.query(Bid).filter(Bid.game_id == game_id).all()
        total_generation = sum(b.accepted_quantity or 0 for b in all_bids_game if b.status == "accepted")
        market_share_pct = (player_generation / total_generation * 100) if total_generation > 0 else 0

        return {
            "player_id": player_id,
            "player_name": player.company_name,
            "cash_balance": cash_balance,
            "cumulative_profit": cumulative_profit,
            "total_revenue": total_revenue,
            "total_costs": total_costs,
            "net_profit": total_revenue - total_costs,
            "bids_submitted": total_bids,
            "bids_accepted": accepted_bids,
            "acceptance_rate": acceptance_rate,
            "market_share_pct": market_share_pct,
            "total_generation_mwh": player_generation
        }

    def get_leaderboard(self, game_id: int, sort_by: str = "cash_balance") -> List[Dict]:
        """Get player leaderboard ranked by metric.
        
        Args:
            game_id: Game ID
            sort_by: Metric to sort by (cash_balance, cumulative_profit, market_share)
            
        Returns:
            List of players ranked by metric
        """
        players = self.db.query(Player).filter(Player.game_id == game_id).all()

        leaderboard = []
        for player in players:
            perf = self.get_player_performance(game_id, player.id)
            if perf:
                leaderboard.append(perf)

        # Sort based on metric
        if sort_by == "cash_balance":
            leaderboard.sort(key=lambda x: x["cash_balance"], reverse=True)
        elif sort_by == "cumulative_profit":
            leaderboard.sort(key=lambda x: x["cumulative_profit"], reverse=True)
        elif sort_by == "market_share":
            leaderboard.sort(key=lambda x: x["market_share_pct"], reverse=True)

        # Add rank
        for rank, entry in enumerate(leaderboard, 1):
            entry["rank"] = rank
            entry["metric"] = sort_by

        return leaderboard

    def get_system_statistics(self, game_id: int) -> Dict:
        """Calculate system-wide statistics.
        
        Args:
            game_id: Game ID
            
        Returns:
            Dict with energy traded, average price, demand met percentage, etc.
        """
        # Get all market results
        results = self.db.query(MarketResult).filter(
            and_(MarketResult.game_id == game_id, MarketResult.market_type == "day_ahead")
        ).all()

        if not results:
            return {
                "total_energy_traded_mwh": 0,
                "average_mcp": 0,
                "min_mcp": 0,
                "max_mcp": 0,
                "total_turns_cleared": 0,
                "demand_met_pct": 0
            }

        # Calculate statistics
        total_energy = sum(r.total_accepted_generation for r in results)
        prices = [r.clearing_price for r in results if r.clearing_price > 0]
        average_mcp = sum(prices) / len(prices) if prices else 0
        min_mcp = min(prices) if prices else 0
        max_mcp = max(prices) if prices else 0

        # Demand met percentage
        demand_met_count = sum(1 for r in results if r.total_accepted_generation >= r.demand_actual)
        demand_met_pct = (demand_met_count / len(results) * 100) if results else 0

        return {
            "total_energy_traded_mwh": total_energy,
            "average_mcp": average_mcp,
            "min_mcp": min_mcp,
            "max_mcp": max_mcp,
            "total_market_clears": len(results),
            "total_turns_cleared": len(set(r.turn for r in results)),
            "demand_met_pct": demand_met_pct
        }
