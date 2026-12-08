"""
app.py
Streamlit Dashboard Application:
Comparative Evaluation of Virtualized Cloud Resource Utilization,
Dynamic Scaling, and Operational Cost Efficiency.

Run locally on Windows 11:
    streamlit run app.py
"""

from typing import List, Optional
import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
import streamlit as st

from database import (
    clear_all_experiments,
    delete_experiment,
    get_all_experiments,
    get_experiment_logs,
    init_db,
    save_experiment,
)
from simulation import SimulationConfig, run_comparative_simulation

# -----------------------------------------------------------------------------
# Page Configuration & Dark-Blue Professional Styling
# -----------------------------------------------------------------------------
st.set_page_config(
    page_title="Cloud Resource & Dynamic Scaling Evaluator",
    page_icon="☁️",
    layout="wide",
    initial_sidebar_state="expanded",
)

DARK_BLUE_CSS = """
<style>
    .stApp {
        background-color: #0A1124;
        color: #E2E8F0;
    }
    section[data-testid="stSidebar"] {
        background-color: #0D1730;
        border-right: 1px solid #1E2D4D;
    }
    .metric-card {
        background-color: #101C3A;
        border: 1px solid #1E325C;
        border-radius: 10px;
        padding: 16px 18px;
        margin-bottom: 8px;
    }
    .metric-label {
        font-size: 12px;
        color: #94A3B8;
        letter-spacing: 0.02em;
        margin-bottom: 4px;
    }
    .metric-value {
        font-size: 24px;
        font-weight: 700;
        color: #F8FAFC;
        font-variant-numeric: tabular-nums;
    }
    .metric-sub {
        font-size: 12px;
        color: #38BDF8;
        margin-top: 4px;
    }
    .section-header {
        font-size: 18px;
        font-weight: 600;
        color: #F1F5F9;
        margin-top: 10px;
        margin-bottom: 10px;
        padding-bottom: 6px;
        border-bottom: 1px solid #1E325C;
    }
    .info-banner {
        background-color: #112244;
        border: 1px solid #25467D;
        border-radius: 8px;
        padding: 14px 16px;
        color: #E2E8F0;
        margin-bottom: 14px;
    }
    div[data-testid="stDataFrame"] {
        background-color: #101C3A;
        border: 1px solid #1E325C;
        border-radius: 8px;
    }
</style>
"""
st.markdown(DARK_BLUE_CSS, unsafe_allow_html=True)

STRATEGY_COLORS = {
    "Fixed Allocation": "#94A3B8",
    "Reactive Scaling": "#38BDF8",
    "Proactive Scaling": "#22C55E",
}


def apply_plotly_theme(fig: go.Figure, title: str, yaxis_title: str) -> go.Figure:
    """Applies consistent dark-blue styling to all Plotly figures."""
    fig.update_layout(
        title=dict(text=title, font=dict(color="#F1F5F9", size=16)),
        paper_bgcolor="#101C3A",
        plot_bgcolor="#0D1730",
        font=dict(color="#CBD5E1", size=12),
        xaxis=dict(title="Time Interval", gridcolor="#1E2D4D", zeroline=False),
        yaxis=dict(title=yaxis_title, gridcolor="#1E2D4D", zeroline=False),
        legend=dict(
            orientation="h",
            yanchor="bottom",
            y=1.02,
            xanchor="right",
            x=1,
            bgcolor="rgba(0,0,0,0)",
        ),
        margin=dict(l=48, r=24, t=56, b=42),
        hovermode="x unified",
    )
    return fig


def parse_custom_workload(raw_text: str) -> Optional[List[float]]:
    """Parses comma-separated workload demand values entered by the user."""
    if not raw_text.strip():
        return None
    values: List[float] = []
    for item in raw_text.split(","):
        cleaned = item.strip()
        if cleaned:
            values.append(float(cleaned))
    if len(values) < 3:
        raise ValueError("Please enter at least 3 numeric workload values separated by commas.")
    return values


def render_metric_card(label: str, value: str, subtext: str = "") -> None:
    """Renders a clean dark-blue KPI card."""
    sub_html = f'<div class="metric-sub">{subtext}</div>' if subtext else ""
    st.markdown(
        f"""
        <div class="metric-card">
            <div class="metric-label">{label}</div>
            <div class="metric-value">{value}</div>
            {sub_html}
        </div>
        """,
        unsafe_allow_html=True,
    )


def main() -> None:
    try:
        init_db()
    except Exception as exc:
        st.error(f"Database initialization error: {exc}")
        return

    # -------------------------------------------------------------------------
    # Header
    # -------------------------------------------------------------------------
    st.markdown(
        """
        <h2 style="color:#F8FAFC; margin-bottom:2px;">
            Comparative Evaluation of Virtualized Cloud Resource Utilization, Dynamic Scaling, and Operational Cost Efficiency
        </h2>
        <p style="color:#94A3B8; font-size:14px; margin-top:0;">
            Local Cloud Simulation Workbench · Resource Monitoring · Reactive & Proactive Auto-Scaling · Cost Analysis · SQLite Experiment Store
        </p>
        """,
        unsafe_allow_html=True,
    )

    # -------------------------------------------------------------------------
    # Sidebar Navigation & Simulation Controls
    # -------------------------------------------------------------------------
    with st.sidebar:
        st.markdown("### Navigation")
        active_module = st.radio(
            "Select Module",
            [
                "1. Resource Monitoring",
                "2. Dynamic Scaling",
                "3. Cost Efficiency Analysis",
                "4. Comparative Evaluation",
                "5. Experiment History (SQLite)",
            ],
            label_visibility="collapsed",
        )

        st.markdown("---")
        st.markdown("### Workload & Cloud Setup")

        experiment_name = st.text_input(
            "Experiment Name",
            value="Flash Sale Spike Test",
            help="Name used when saving this run to SQLite.",
        )

        virtualization_type = st.selectbox(
            "Virtualization Layer",
            ["Virtual Machines (VMs)", "Containers (Docker)"],
            help="VMs carry higher hypervisor OS overhead; Containers are lightweight.",
        )

        workload_pattern = st.selectbox(
            "Workload Pattern",
            [
                "Sudden Traffic Spike",
                "Steady Load",
                "Gradual Ramp-Up",
                "Cyclic / Diurnal Wave",
                "Custom Sequence",
            ],
        )

        custom_workload_vals: Optional[List[float]] = None
        if workload_pattern == "Custom Sequence":
            custom_text = st.text_area(
                "Custom Requests/Min (comma-separated)",
                value="200, 240, 320, 580, 820, 910, 760, 420, 250, 180, 210, 260",
                height=85,
            )
            try:
                custom_workload_vals = parse_custom_workload(custom_text)
            except ValueError as err:
                st.error(str(err))

        time_steps = st.slider("Simulation Intervals (Steps)", min_value=12, max_value=48, value=24, step=2)
        base_load = st.slider("Base Workload (Req/Min)", min_value=100, max_value=800, value=300, step=50)
        peak_multiplier = st.slider("Peak Spike Multiplier", min_value=1.2, max_value=4.0, value=2.8, step=0.2)

        with st.expander("Scaling & Pricing Parameters", expanded=False):
            fixed_instances = st.slider("Fixed Allocation Instances", 1, 12, 4)
            initial_instances = st.slider("Dynamic Starting Instances", 1, 8, 2)
            min_instances = st.slider("Min Instances", 1, 4, 1)
            max_instances = st.slider("Max Instances", 4, 20, 12)
            scale_up_threshold = st.slider("Scale-Up CPU Threshold (%)", 55, 90, 70)
            scale_down_threshold = st.slider("Scale-Down CPU Threshold (%)", 10, 45, 30)
            ram_per_instance = st.number_input("RAM per Instance (GB)", min_value=1.0, max_value=32.0, value=4.0, step=1.0)
            server_rate = st.number_input("Server Cost ($ / Instance-Hr)", min_value=0.01, max_value=2.0, value=0.12, step=0.01)
            mem_rate = st.number_input("Memory Cost ($ / GB-Hr)", min_value=0.005, max_value=0.5, value=0.015, step=0.005)

        run_clicked = st.button("Run Simulation", type="primary", use_container_width=True)
        save_clicked = st.button("Save Experiment to SQLite", use_container_width=True)

    # -------------------------------------------------------------------------
    # Build Config & Run Simulation
    # -------------------------------------------------------------------------
    config = SimulationConfig(
        experiment_name=experiment_name,
        virtualization_type=virtualization_type,
        workload_pattern=workload_pattern,
        time_steps=time_steps,
        base_load=float(base_load),
        peak_multiplier=float(peak_multiplier),
        custom_workload=custom_workload_vals,
        fixed_instances=fixed_instances,
        initial_instances=initial_instances,
        min_instances=min_instances,
        max_instances=max(min_instances + 1, max_instances),
        scale_up_threshold=float(scale_up_threshold),
        scale_down_threshold=float(scale_down_threshold),
        ram_per_instance_gb=float(ram_per_instance),
        server_cost_per_hour=float(server_rate),
        memory_cost_per_gb_hour=float(mem_rate),
    )

    if "sim_results" not in st.session_state or run_clicked:
        try:
            combined_df, comparison_df, summary = run_comparative_simulation(config)
            st.session_state["sim_results"] = (combined_df, comparison_df, summary, config)
        except Exception as exc:
            st.error(f"Simulation error: {exc}")
            return

    combined_df, comparison_df, summary, active_config = st.session_state["sim_results"]

    if save_clicked:
        try:
            exp_id = save_experiment(
                experiment_name=active_config.experiment_name,
                virtualization_type=active_config.virtualization_type,
                workload_pattern=active_config.workload_pattern,
                time_steps=active_config.time_steps,
                base_load=active_config.base_load,
                peak_multiplier=active_config.peak_multiplier,
                scale_up_threshold=active_config.scale_up_threshold,
                scale_down_threshold=active_config.scale_down_threshold,
                comparison_df=comparison_df,
                combined_df=combined_df,
                recommended_strategy=str(summary["recommended_strategy"]),
            )
            st.success(f"Experiment saved to SQLite (ID #{exp_id}). Open 'Experiment History' to review.")
        except Exception as exc:
            st.error(f"Could not save experiment: {exc}")

    # -------------------------------------------------------------------------
    # Top KPI Strip
    # -------------------------------------------------------------------------
    proactive_row = comparison_df.loc[comparison_df["Strategy"] == "Proactive Scaling"].iloc[0]
    reactive_row = comparison_df.loc[comparison_df["Strategy"] == "Reactive Scaling"].iloc[0]
    fixed_row = comparison_df.loc[comparison_df["Strategy"] == "Fixed Allocation"].iloc[0]

    k1, k2, k3, k4 = st.columns(4)
    with k1:
        render_metric_card(
            "Recommended Strategy",
            str(summary["recommended_strategy"]),
            f"{summary['cost_savings_pct']}% cost savings vs Fixed",
        )
    with k2:
        render_metric_card(
            "Proactive Avg CPU / Memory",
            f"{proactive_row['Avg CPU (%)']}% / {proactive_row['Avg Memory (%)']}%",
            f"Peak CPU: {proactive_row['Peak CPU (%)']}%",
        )
    with k3:
        render_metric_card(
            "Total Operational Cost (Proactive)",
            f"${proactive_row['Total Cost ($)']:.2f}",
            f"Fixed: ${fixed_row['Total Cost ($)']:.2f} | Reactive: ${reactive_row['Total Cost ($)']:.2f}",
        )
    with k4:
        render_metric_card(
            "SLA Breaches (CPU > 85%)",
            f"Proactive: {int(proactive_row['SLA Breaches'])}",
            f"Fixed: {int(fixed_row['SLA Breaches'])} | Reactive: {int(reactive_row['SLA Breaches'])}",
        )

    # -------------------------------------------------------------------------
    # MODULE 1: Resource Monitoring
    # -------------------------------------------------------------------------
    if active_module == "1. Resource Monitoring":
        st.markdown('<div class="section-header">Module 1 · Virtualized Resource Monitoring (CPU, Memory & Network)</div>', unsafe_allow_html=True)

        selected_strategy = st.selectbox(
            "Inspect Live Telemetry for Strategy",
            ["Reactive Scaling", "Proactive Scaling", "Fixed Allocation"],
        )
        df_view = combined_df[combined_df["strategy"] == selected_strategy]

        c1, c2 = st.columns(2)
        with c1:
            fig_cpu = go.Figure()
            fig_cpu.add_trace(
                go.Scatter(
                    x=df_view["time_label"],
                    y=df_view["cpu_utilization"],
                    mode="lines+markers",
                    name="CPU Utilization (%)",
                    line=dict(color="#38BDF8", width=3),
                )
            )
            fig_cpu.add_hline(y=active_config.scale_up_threshold, line_dash="dash", line_color="#EF4444", annotation_text="Scale-Up (70%)")
            fig_cpu.add_hline(y=active_config.scale_down_threshold, line_dash="dash", line_color="#22C55E", annotation_text="Scale-Down (30%)")
            apply_plotly_theme(fig_cpu, f"CPU Utilization Over Time ({selected_strategy})", "CPU Usage (%)")
            st.plotly_chart(fig_cpu, use_container_width=True)

        with c2:
            fig_mem = go.Figure()
            fig_mem.add_trace(
                go.Scatter(
                    x=df_view["time_label"],
                    y=df_view["memory_utilization"],
                    mode="lines+markers",
                    name="Memory Utilization (%)",
                    line=dict(color="#A855F7", width=3),
                    fill="tozeroy",
                    fillcolor="rgba(168, 85, 247, 0.14)",
                )
            )
            apply_plotly_theme(fig_mem, f"Memory (RAM) Utilization ({selected_strategy})", "Memory Usage (%)")
            st.plotly_chart(fig_mem, use_container_width=True)

        c3, c4 = st.columns(2)
        with c3:
            fig_net = px.bar(
                df_view,
                x="time_label",
                y="network_mbps",
                color_discrete_sequence=["#0EA5E9"],
            )
            apply_plotly_theme(fig_net, "Network Throughput (MB/s)", "Throughput (MB/s)")
            st.plotly_chart(fig_net, use_container_width=True)

        with c4:
            fig_lat = go.Figure()
            fig_lat.add_trace(
                go.Scatter(
                    x=df_view["time_label"],
                    y=df_view["response_time_ms"],
                    mode="lines+markers",
                    name="Response Latency (ms)",
                    line=dict(color="#F59E0B", width=2.5),
                )
            )
            fig_lat.add_hline(y=200, line_dash="dot", line_color="#EF4444", annotation_text="SLA Limit (200 ms)")
            apply_plotly_theme(fig_lat, "Application Response Time (ms)", "Latency (ms)")
            st.plotly_chart(fig_lat, use_container_width=True)

        st.markdown("#### Detailed Telemetry Table")
        st.dataframe(
            df_view[
                [
                    "time_label",
                    "workload_req",
                    "instances",
                    "allocated_ram_gb",
                    "cpu_utilization",
                    "memory_utilization",
                    "network_mbps",
                    "response_time_ms",
                ]
            ],
            use_container_width=True,
            hide_index=True,
        )

    # -------------------------------------------------------------------------
    # MODULE 2: Dynamic Scaling
    # -------------------------------------------------------------------------
    elif active_module == "2. Dynamic Scaling":
        st.markdown('<div class="section-header">Module 2 · Dynamic Scaling Engine (Reactive vs Proactive)</div>', unsafe_allow_html=True)
        st.markdown(
            f"""
            <div class="info-banner">
                <strong>Auto-Scaling Policy Active:</strong>
                Scale Up automatically when CPU exceeds <b>{active_config.scale_up_threshold:.0f}%</b> ·
                Scale Down automatically when CPU falls below <b>{active_config.scale_down_threshold:.0f}%</b> ·
                Bounds: <b>{active_config.min_instances} – {active_config.max_instances} instances</b>.
            </div>
            """,
            unsafe_allow_html=True,
        )

        c1, c2 = st.columns(2)
        with c1:
            fig_inst = go.Figure()
            for strat in ["Fixed Allocation", "Reactive Scaling", "Proactive Scaling"]:
                sub = combined_df[combined_df["strategy"] == strat]
                fig_inst.add_trace(
                    go.Scatter(
                        x=sub["time_label"],
                        y=sub["instances"],
                        mode="lines+markers",
                        name=strat,
                        line=dict(color=STRATEGY_COLORS[strat], width=3, shape="hv"),
                    )
                )
            apply_plotly_theme(fig_inst, "Active Server Instances Over Time", "Running Instances")
            st.plotly_chart(fig_inst, use_container_width=True)

        with c2:
            fig_cpu_dyn = go.Figure()
            for strat in ["Reactive Scaling", "Proactive Scaling"]:
                sub = combined_df[combined_df["strategy"] == strat]
                fig_cpu_dyn.add_trace(
                    go.Scatter(
                        x=sub["time_label"],
                        y=sub["cpu_utilization"],
                        mode="lines+markers",
                        name=strat,
                        line=dict(color=STRATEGY_COLORS[strat], width=2.8),
                    )
                )
            fig_cpu_dyn.add_hline(y=active_config.scale_up_threshold, line_dash="dash", line_color="#EF4444", annotation_text="70% Scale-Up")
            fig_cpu_dyn.add_hline(y=active_config.scale_down_threshold, line_dash="dash", line_color="#22C55E", annotation_text="30% Scale-Down")
            apply_plotly_theme(fig_cpu_dyn, "Reactive vs Proactive CPU Stability", "CPU Utilization (%)")
            st.plotly_chart(fig_cpu_dyn, use_container_width=True)

        st.markdown("#### Scaling Decision Audit Log")
        strat_filter = st.radio(
            "Filter Scaling Events",
            ["Reactive Scaling", "Proactive Scaling"],
            horizontal=True,
        )
        events_df = combined_df[combined_df["strategy"] == strat_filter][
            ["time_label", "workload_req", "cpu_utilization", "instances", "scaling_action"]
        ]
        st.dataframe(events_df, use_container_width=True, hide_index=True)

    # -------------------------------------------------------------------------
    # MODULE 3: Cost Efficiency Analysis
    # -------------------------------------------------------------------------
    elif active_module == "3. Cost Efficiency Analysis":
        st.markdown('<div class="section-header">Module 3 · Operational Cost Efficiency & Resource Waste Analysis</div>', unsafe_allow_html=True)

        c1, c2 = st.columns(2)
        with c1:
            fig_cost_bar = go.Figure()
            fig_cost_bar.add_trace(
                go.Bar(
                    name="Server Compute Cost ($)",
                    x=comparison_df["Strategy"],
                    y=comparison_df["Server Cost ($)"],
                    marker_color="#38BDF8",
                )
            )
            fig_cost_bar.add_trace(
                go.Bar(
                    name="Memory Allocation Cost ($)",
                    x=comparison_df["Strategy"],
                    y=comparison_df["Memory Cost ($)"],
                    marker_color="#818CF8",
                )
            )
            fig_cost_bar.add_trace(
                go.Bar(
                    name="Estimated Idle Waste ($)",
                    x=comparison_df["Strategy"],
                    y=comparison_df["Idle Waste ($)"],
                    marker_color="#F59E0B",
                )
            )
            fig_cost_bar.update_layout(barmode="group")
            apply_plotly_theme(fig_cost_bar, "Cost Breakdown by Strategy ($)", "Cost (USD)")
            fig_cost_bar.update_xaxes(title="Scaling Strategy")
            st.plotly_chart(fig_cost_bar, use_container_width=True)

        with c2:
            fig_step_cost = go.Figure()
            for strat in ["Fixed Allocation", "Reactive Scaling", "Proactive Scaling"]:
                sub = combined_df[combined_df["strategy"] == strat]
                fig_step_cost.add_trace(
                    go.Scatter(
                        x=sub["time_label"],
                        y=sub["step_cost"],
                        mode="lines+markers",
                        name=strat,
                        line=dict(color=STRATEGY_COLORS[strat], width=2.8),
                    )
                )
            apply_plotly_theme(fig_step_cost, "Interval Operational Cost Over Time", "Step Cost (USD)")
            st.plotly_chart(fig_step_cost, use_container_width=True)

        st.markdown("#### Cost & Waste Summary Table")
        st.dataframe(
            comparison_df[
                [
                    "Strategy",
                    "Server Cost ($)",
                    "Memory Cost ($)",
                    "Total Cost ($)",
                    "Idle Waste ($)",
                    "Cost / 1K Req ($)",
                ]
            ],
            use_container_width=True,
            hide_index=True,
        )

    # -------------------------------------------------------------------------
    # MODULE 4: Comparative Evaluation
    # -------------------------------------------------------------------------
    elif active_module == "4. Comparative Evaluation":
        st.markdown('<div class="section-header">Module 4 · Integrated Comparative Evaluation</div>', unsafe_allow_html=True)

        st.markdown(
            f"""
            <div class="info-banner">
                <strong>Evaluation Finding:</strong> Under the <b>{active_config.workload_pattern}</b> workload on
                <b>{active_config.virtualization_type}</b>, <b>{summary['recommended_strategy']}</b> delivers the optimal
                balance between SLA reliability and operational expenditure (<b>{summary['cost_savings_pct']}%</b> savings vs Fixed Allocation).
            </div>
            """,
            unsafe_allow_html=True,
        )

        c1, c2 = st.columns(2)
        with c1:
            fig_comp_cpu = go.Figure()
            for strat in ["Fixed Allocation", "Reactive Scaling", "Proactive Scaling"]:
                sub = combined_df[combined_df["strategy"] == strat]
                fig_comp_cpu.add_trace(
                    go.Scatter(
                        x=sub["time_label"],
                        y=sub["cpu_utilization"],
                        mode="lines",
                        name=strat,
                        line=dict(color=STRATEGY_COLORS[strat], width=2.8),
                    )
                )
            fig_comp_cpu.add_hline(y=active_config.scale_up_threshold, line_dash="dash", line_color="#EF4444")
            fig_comp_cpu.add_hline(y=active_config.scale_down_threshold, line_dash="dash", line_color="#22C55E")
            apply_plotly_theme(fig_comp_cpu, "CPU Utilization Across All 3 Strategies", "CPU (%)")
            st.plotly_chart(fig_comp_cpu, use_container_width=True)

        with c2:
            fig_tradeoff = px.bar(
                comparison_df,
                x="Strategy",
                y=["Avg CPU (%)", "Avg Memory (%)"],
                barmode="group",
                color_discrete_sequence=["#38BDF8", "#A855F7"],
            )
            apply_plotly_theme(fig_tradeoff, "Average CPU vs Memory Utilization", "Utilization (%)")
            fig_tradeoff.update_xaxes(title="Scaling Strategy")
            st.plotly_chart(fig_tradeoff, use_container_width=True)

        st.markdown("#### Full Comparative Evaluation Matrix")
        st.dataframe(comparison_df, use_container_width=True, hide_index=True)

        csv_bytes = comparison_df.to_csv(index=False).encode("utf-8")
        st.download_button(
            "Download Comparative Report (CSV)",
            data=csv_bytes,
            file_name="cloud_comparative_evaluation.csv",
            mime="text/csv",
        )

    # -------------------------------------------------------------------------
    # MODULE 5: Experiment History (SQLite)
    # -------------------------------------------------------------------------
    elif active_module == "5. Experiment History (SQLite)":
        st.markdown('<div class="section-header">Experiment History · Local SQLite Database (cloud_experiments.db)</div>', unsafe_allow_html=True)

        try:
            history_df = get_all_experiments()
        except Exception as exc:
            st.error(f"Failed to read SQLite database: {exc}")
            return

        if history_df.empty:
            st.info("No saved experiments yet. Adjust parameters in the sidebar and click 'Save Experiment to SQLite'.")
        else:
            st.dataframe(
                history_df[
                    [
                        "id",
                        "experiment_name",
                        "created_at",
                        "virtualization_type",
                        "workload_pattern",
                        "fixed_total_cost",
                        "reactive_total_cost",
                        "proactive_total_cost",
                        "recommended_strategy",
                    ]
                ],
                use_container_width=True,
                hide_index=True,
            )

            col_a, col_b, col_c = st.columns([2, 1, 1])
            with col_a:
                selected_id = st.selectbox(
                    "Inspect Detailed Logs for Experiment ID",
                    history_df["id"].tolist(),
                )
            with col_b:
                st.write("")
                st.write("")
                if st.button("Delete Selected Run", use_container_width=True):
                    delete_experiment(int(selected_id))
                    st.rerun()
            with col_c:
                st.write("")
                st.write("")
                if st.button("Clear All History", use_container_width=True):
                    clear_all_experiments()
                    st.rerun()

            if selected_id:
                logs_df = get_experiment_logs(int(selected_id))
                st.markdown(f"#### Saved Telemetry Logs (Experiment #{selected_id})")
                st.dataframe(logs_df, use_container_width=True, hide_index=True)


if __name__ == "__main__":
    main()
