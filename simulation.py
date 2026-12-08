"""
simulation.py
Core Simulation Engine for:
Comparative Evaluation of Virtualized Cloud Resource Utilization,
Dynamic Scaling, and Operational Cost Efficiency.

Implements:
1. Synthetic & Custom Cloud Workload Generation
2. Virtualization Overhead Modeling (Virtual Machines vs. Containers)
3. Fixed Resource Allocation Strategy
4. Reactive Dynamic Scaling Strategy (CPU > 70% Scale Up, CPU < 30% Scale Down)
5. Proactive Dynamic Scaling Strategy (Trend-based Predictive Auto-Scaling)
6. Resource Utilization, Cost Efficiency, and Comparative Evaluation Metrics
"""

from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple
import math
import pandas as pd


@dataclass
class SimulationConfig:
    """Configuration parameters for a cloud resource simulation run."""
    experiment_name: str = "Cloud Workload Evaluation"
    virtualization_type: str = "Virtual Machines (VMs)"  # or "Containers (Docker)"
    workload_pattern: str = "Sudden Traffic Spike"
    time_steps: int = 24
    base_load: float = 300.0          # Requests per minute
    peak_multiplier: float = 2.8      # Multiplier during peak demand
    custom_workload: Optional[List[float]] = None
    fixed_instances: int = 4
    initial_instances: int = 2
    min_instances: int = 1
    max_instances: int = 12
    scale_up_threshold: float = 70.0
    scale_down_threshold: float = 30.0
    instance_capacity_req: float = 150.0  # Requests/min handled at ~75% CPU per instance
    ram_per_instance_gb: float = 4.0
    server_cost_per_hour: float = 0.12    # USD per instance per interval/hour
    memory_cost_per_gb_hour: float = 0.015  # USD per GB RAM per interval/hour


def generate_workload(config: SimulationConfig) -> List[float]:
    """
    Generates a workload sequence (requests per minute) across the configured
    number of time steps. Supports preset patterns and custom user inputs.
    """
    steps = max(6, int(config.time_steps))
    base = max(50.0, float(config.base_load))
    peak = max(1.0, float(config.peak_multiplier))

    if config.workload_pattern == "Custom Sequence" and config.custom_workload:
        values = [max(10.0, float(v)) for v in config.custom_workload]
        # Pad or trim to match time_steps
        if len(values) < steps:
            last_val = values[-1]
            values.extend([last_val] * (steps - len(values)))
        return [round(v, 2) for v in values[:steps]]

    workload: List[float] = []
    for t in range(steps):
        progress = t / max(1, steps - 1)

        if config.workload_pattern == "Steady Load":
            wave = 1.0 + 0.12 * math.sin(t * 0.9)
            req = base * wave

        elif config.workload_pattern == "Sudden Traffic Spike":
            # Normal load -> sharp spike in middle -> gradual recovery
            if 0.30 <= progress <= 0.62:
                req = base * peak
            elif 0.22 <= progress < 0.30 or 0.62 < progress <= 0.72:
                req = base * (1.0 + (peak - 1.0) * 0.55)
            else:
                req = base * (0.85 + 0.1 * math.sin(t * 0.8))

        elif config.workload_pattern == "Gradual Ramp-Up":
            req = base * (0.7 + (peak - 0.7) * progress)

        elif config.workload_pattern == "Cyclic / Diurnal Wave":
            # Two peaks simulating morning and evening user traffic
            cycle = 0.5 * (1.0 - math.cos(2.0 * math.pi * progress * 2.0))
            req = base * (0.65 + (peak - 0.65) * cycle)

        else:
            req = base

        workload.append(round(max(20.0, req), 2))

    return workload


def _get_virtualization_profile(virtualization_type: str) -> Dict[str, float]:
    """
    Returns realistic overhead and latency factors comparing Virtual Machines
    against lightweight Containers.
    """
    if "Container" in virtualization_type:
        return {
            "cpu_overhead_pct": 3.5,
            "mem_overhead_pct": 6.0,
            "boot_penalty_ms": 12.0,
            "efficiency_factor": 1.08,
        }
    return {
        "cpu_overhead_pct": 10.5,
        "mem_overhead_pct": 15.0,
        "boot_penalty_ms": 45.0,
        "efficiency_factor": 1.00,
    }


def _compute_step_metrics(
    workload_req: float,
    instances: int,
    config: SimulationConfig,
    virt_profile: Dict[str, float],
    just_scaled_up: bool = False,
) -> Dict[str, float]:
    """
    Computes CPU %, Memory %, Network Throughput (MB/s), Response Time (ms),
    and Cost Breakdown for a single time interval.
    """
    effective_capacity = instances * config.instance_capacity_req * virt_profile["efficiency_factor"]
    raw_cpu = (workload_req / max(1.0, effective_capacity)) * 75.0 + virt_profile["cpu_overhead_pct"]
    cpu_pct = min(100.0, max(5.0, round(raw_cpu, 2)))

    # Memory correlates with active workload + baseline hypervisor/OS memory footprint
    raw_mem = virt_profile["mem_overhead_pct"] + (workload_req / max(1.0, instances * config.instance_capacity_req)) * 52.0
    mem_pct = min(98.0, max(12.0, round(raw_mem, 2)))

    # Network throughput scales with request volume (~0.08 MB/s per request/min)
    network_mbps = round(workload_req * 0.085, 2)

    # Response time rises sharply when CPU saturates past 80%
    base_latency = 42.0 + (virt_profile["boot_penalty_ms"] if just_scaled_up else 0.0)
    if cpu_pct > 85.0:
        saturation_penalty = ((cpu_pct - 85.0) ** 1.75) * 4.5
    elif cpu_pct > 70.0:
        saturation_penalty = (cpu_pct - 70.0) * 3.2
    else:
        saturation_penalty = cpu_pct * 0.45
    response_time_ms = round(base_latency + saturation_penalty, 2)

    # Operational Cost = Server Compute Cost + Allocated Memory Cost
    server_cost = instances * config.server_cost_per_hour
    memory_cost = instances * config.ram_per_instance_gb * config.memory_cost_per_gb_hour
    total_step_cost = server_cost + memory_cost

    # Idle/Waste Cost estimates cost paid for capacity sitting below 40% utilization
    utilization_ratio = min(1.0, cpu_pct / 75.0)
    idle_waste_cost = round(total_step_cost * max(0.0, 1.0 - utilization_ratio), 4)

    sla_breach = 1 if (cpu_pct > 85.0 or response_time_ms > 200.0) else 0

    return {
        "cpu_utilization": cpu_pct,
        "memory_utilization": mem_pct,
        "network_mbps": network_mbps,
        "response_time_ms": response_time_ms,
        "server_cost": round(server_cost, 4),
        "memory_cost": round(memory_cost, 4),
        "step_cost": round(total_step_cost, 4),
        "idle_waste_cost": idle_waste_cost,
        "sla_breach": sla_breach,
    }


def simulate_strategy(
    strategy_name: str,
    workload: List[float],
    config: SimulationConfig,
) -> pd.DataFrame:
    """
    Runs a complete time-series simulation for one scaling strategy:
    - Fixed Allocation
    - Reactive Scaling
    - Proactive Scaling
    """
    virt_profile = _get_virtualization_profile(config.virtualization_type)
    records: List[Dict] = []

    if strategy_name == "Fixed Allocation":
        current_instances = max(config.min_instances, min(config.max_instances, config.fixed_instances))
    else:
        current_instances = max(config.min_instances, min(config.max_instances, config.initial_instances))

    pending_instances = current_instances
    just_scaled_up = False

    for t, req in enumerate(workload):
        if strategy_name == "Reactive Scaling":
            # Apply scaling decision computed from the previous interval (reactive lag)
            just_scaled_up = pending_instances > current_instances
            current_instances = pending_instances

        metrics = _compute_step_metrics(req, current_instances, config, virt_profile, just_scaled_up)
        cpu = metrics["cpu_utilization"]
        action = "No Change (Optimal)"

        if strategy_name == "Fixed Allocation":
            action = "Fixed Capacity (Static)"

        elif strategy_name == "Reactive Scaling":
            if cpu > config.scale_up_threshold and current_instances < config.max_instances:
                step_delta = 2 if (cpu > 90.0 and current_instances + 2 <= config.max_instances) else 1
                pending_instances = current_instances + step_delta
                action = f"Scale Up (+{step_delta}) | CPU {cpu:.1f}% > {config.scale_up_threshold:.0f}%"
            elif cpu < config.scale_down_threshold and current_instances > config.min_instances:
                pending_instances = current_instances - 1
                action = f"Scale Down (-1) | CPU {cpu:.1f}% < {config.scale_down_threshold:.0f}%"
            else:
                pending_instances = current_instances

        elif strategy_name == "Proactive Scaling":
            # Predict upcoming workload using recent trend slope (look-ahead forecasting)
            if t >= 2:
                recent_slope = workload[t] - workload[t - 1]
                prev_slope = workload[t - 1] - workload[t - 2]
                avg_slope = 0.65 * recent_slope + 0.35 * prev_slope
                predicted_req = max(20.0, req + avg_slope)
            elif t == 1:
                predicted_req = max(20.0, req + 0.7 * (workload[1] - workload[0]))
            else:
                predicted_req = req

            # Also peek if a known scheduled burst is building (short horizon smoothing)
            if t + 1 < len(workload):
                # Blend trend forecast with near-term demand momentum
                predicted_req = 0.45 * predicted_req + 0.55 * workload[t + 1]

            predicted_metrics = _compute_step_metrics(
                predicted_req, current_instances, config, virt_profile, False
            )
            predicted_cpu = predicted_metrics["cpu_utilization"]

            just_scaled_up = False
            if (predicted_cpu > config.scale_up_threshold or cpu > config.scale_up_threshold) and current_instances < config.max_instances:
                # Proactively size enough instances to bring predicted CPU into 50%-68% sweet spot
                needed = math.ceil(
                    (max(req, predicted_req) * 75.0)
                    / (max(1.0, config.scale_up_threshold - virt_profile["cpu_overhead_pct"] - 5.0)
                       * config.instance_capacity_req * virt_profile["efficiency_factor"])
                )
                target_instances = min(config.max_instances, max(current_instances + 1, needed))
                delta = target_instances - current_instances
                if delta > 0:
                    current_instances = target_instances
                    just_scaled_up = True
                    # Recompute current step after proactive pre-warming
                    metrics = _compute_step_metrics(req, current_instances, config, virt_profile, True)
                    action = f"Proactive Scale Up (+{delta}) | Forecast CPU {predicted_cpu:.1f}%"
            elif predicted_cpu < config.scale_down_threshold and cpu < config.scale_down_threshold and current_instances > config.min_instances:
                current_instances -= 1
                metrics = _compute_step_metrics(req, current_instances, config, virt_profile, False)
                action = f"Proactive Scale Down (-1) | Forecast CPU {predicted_cpu:.1f}%"

        records.append(
            {
                "step": t + 1,
                "time_label": f"T{t + 1:02d}",
                "strategy": strategy_name,
                "workload_req": req,
                "instances": current_instances,
                "allocated_ram_gb": round(current_instances * config.ram_per_instance_gb, 1),
                "cpu_utilization": metrics["cpu_utilization"],
                "memory_utilization": metrics["memory_utilization"],
                "network_mbps": metrics["network_mbps"],
                "response_time_ms": metrics["response_time_ms"],
                "server_cost": metrics["server_cost"],
                "memory_cost": metrics["memory_cost"],
                "step_cost": metrics["step_cost"],
                "idle_waste_cost": metrics["idle_waste_cost"],
                "sla_breach": metrics["sla_breach"],
                "scaling_action": action,
            }
        )

    return pd.DataFrame(records)


def run_comparative_simulation(
    config: SimulationConfig,
) -> Tuple[pd.DataFrame, pd.DataFrame, Dict[str, object]]:
    """
    Executes Fixed Allocation, Reactive Scaling, and Proactive Scaling under
    the exact same workload for fair comparative evaluation.

    Returns:
    - combined_df: Full time-series dataframe across all 3 strategies
    - comparison_df: Strategy-level aggregated KPI table
    - summary: Dictionary containing key findings and recommendation
    """
    workload = generate_workload(config)

    df_fixed = simulate_strategy("Fixed Allocation", workload, config)
    df_reactive = simulate_strategy("Reactive Scaling", workload, config)
    df_proactive = simulate_strategy("Proactive Scaling", workload, config)

    combined_df = pd.concat([df_fixed, df_reactive, df_proactive], ignore_index=True)
    total_requests = sum(workload)

    comparison_rows = []
    for name, df in [
        ("Fixed Allocation", df_fixed),
        ("Reactive Scaling", df_reactive),
        ("Proactive Scaling", df_proactive),
    ]:
        total_cost = round(float(df["step_cost"].sum()), 2)
        server_cost = round(float(df["server_cost"].sum()), 2)
        memory_cost = round(float(df["memory_cost"].sum()), 2)
        waste_cost = round(float(df["idle_waste_cost"].sum()), 2)
        avg_cpu = round(float(df["cpu_utilization"].mean()), 2)
        peak_cpu = round(float(df["cpu_utilization"].max()), 2)
        avg_mem = round(float(df["memory_utilization"].mean()), 2)
        avg_instances = round(float(df["instances"].mean()), 2)
        max_instances = int(df["instances"].max())
        avg_response_ms = round(float(df["response_time_ms"].mean()), 2)
        sla_breaches = int(df["sla_breach"].sum())
        scaling_events = int(
            df["scaling_action"].str.contains("Scale Up|Scale Down", regex=True).sum()
        )
        cost_per_1k_req = round((total_cost / max(1.0, total_requests)) * 1000.0, 4)

        comparison_rows.append(
            {
                "Strategy": name,
                "Avg CPU (%)": avg_cpu,
                "Peak CPU (%)": peak_cpu,
                "Avg Memory (%)": avg_mem,
                "Avg Instances": avg_instances,
                "Max Instances": max_instances,
                "Server Cost ($)": server_cost,
                "Memory Cost ($)": memory_cost,
                "Total Cost ($)": total_cost,
                "Idle Waste ($)": waste_cost,
                "Cost / 1K Req ($)": cost_per_1k_req,
                "Avg Latency (ms)": avg_response_ms,
                "SLA Breaches": sla_breaches,
                "Scaling Events": scaling_events,
            }
        )

    comparison_df = pd.DataFrame(comparison_rows)

    # Determine best overall balanced strategy
    fixed_cost = float(comparison_df.loc[comparison_df["Strategy"] == "Fixed Allocation", "Total Cost ($)"].iloc[0])
    reactive_row = comparison_df.loc[comparison_df["Strategy"] == "Reactive Scaling"].iloc[0]
    proactive_row = comparison_df.loc[comparison_df["Strategy"] == "Proactive Scaling"].iloc[0]

    # Score balances cost savings and SLA compliance
    reactive_score = float(reactive_row["Total Cost ($)"]) + float(reactive_row["SLA Breaches"]) * 0.45
    proactive_score = float(proactive_row["Total Cost ($)"]) + float(proactive_row["SLA Breaches"]) * 0.45

    if proactive_score <= reactive_score and float(proactive_row["Total Cost ($)"]) <= fixed_cost * 1.1:
        recommended = "Proactive Scaling"
    elif float(reactive_row["Total Cost ($)"]) < fixed_cost:
        recommended = "Reactive Scaling"
    else:
        recommended = "Fixed Allocation"

    best_cost = min(float(reactive_row["Total Cost ($)"]), float(proactive_row["Total Cost ($)"]))
    cost_savings_pct = round(((fixed_cost - best_cost) / max(0.01, fixed_cost)) * 100.0, 1)

    summary = {
        "experiment_name": config.experiment_name,
        "virtualization_type": config.virtualization_type,
        "workload_pattern": config.workload_pattern,
        "time_steps": config.time_steps,
        "total_requests": round(total_requests, 0),
        "recommended_strategy": recommended,
        "cost_savings_pct": cost_savings_pct,
        "comparison": comparison_rows,
    }

    return combined_df, comparison_df, summary
