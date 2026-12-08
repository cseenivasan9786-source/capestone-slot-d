"""
database.py
SQLite Persistence Layer for storing Cloud Simulation Experiments and
Detailed Time-Series Resource & Scaling Logs locally on Windows 11.
"""

from datetime import datetime
from typing import Dict, Optional
import sqlite3
import pandas as pd

DB_PATH = "cloud_experiments.db"


def get_connection(db_path: str = DB_PATH) -> sqlite3.Connection:
    """Creates and returns a SQLite database connection with foreign keys enabled."""
    conn = sqlite3.connect(db_path, check_same_thread=False)
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db(db_path: str = DB_PATH) -> None:
    """Initializes the SQLite database tables if they do not already exist."""
    try:
        with get_connection(db_path) as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS experiments (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    experiment_name TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    virtualization_type TEXT NOT NULL,
                    workload_pattern TEXT NOT NULL,
                    time_steps INTEGER NOT NULL,
                    base_load REAL NOT NULL,
                    peak_multiplier REAL NOT NULL,
                    scale_up_threshold REAL NOT NULL,
                    scale_down_threshold REAL NOT NULL,
                    fixed_avg_cpu REAL NOT NULL,
                    reactive_avg_cpu REAL NOT NULL,
                    proactive_avg_cpu REAL NOT NULL,
                    fixed_avg_mem REAL NOT NULL,
                    reactive_avg_mem REAL NOT NULL,
                    proactive_avg_mem REAL NOT NULL,
                    fixed_total_cost REAL NOT NULL,
                    reactive_total_cost REAL NOT NULL,
                    proactive_total_cost REAL NOT NULL,
                    fixed_avg_instances REAL NOT NULL,
                    reactive_avg_instances REAL NOT NULL,
                    proactive_avg_instances REAL NOT NULL,
                    fixed_sla_breaches INTEGER NOT NULL,
                    reactive_sla_breaches INTEGER NOT NULL,
                    proactive_sla_breaches INTEGER NOT NULL,
                    recommended_strategy TEXT NOT NULL
                );
                """
            )
            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS simulation_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    experiment_id INTEGER NOT NULL,
                    step INTEGER NOT NULL,
                    strategy TEXT NOT NULL,
                    workload_req REAL NOT NULL,
                    cpu_utilization REAL NOT NULL,
                    memory_utilization REAL NOT NULL,
                    instances INTEGER NOT NULL,
                    scaling_action TEXT NOT NULL,
                    step_cost REAL NOT NULL,
                    FOREIGN KEY (experiment_id) REFERENCES experiments(id) ON DELETE CASCADE
                );
                """
            )
            conn.commit()
    except sqlite3.Error as exc:
        raise RuntimeError(f"Failed to initialize SQLite database: {exc}") from exc


def save_experiment(
    experiment_name: str,
    virtualization_type: str,
    workload_pattern: str,
    time_steps: int,
    base_load: float,
    peak_multiplier: float,
    scale_up_threshold: float,
    scale_down_threshold: float,
    comparison_df: pd.DataFrame,
    combined_df: pd.DataFrame,
    recommended_strategy: str,
    db_path: str = DB_PATH,
) -> int:
    """
    Saves a completed comparative simulation experiment and its time-series logs
    into SQLite. Returns the newly created experiment_id.
    """
    init_db(db_path)

    def _row(strategy_name: str) -> Dict:
        matched = comparison_df.loc[comparison_df["Strategy"] == strategy_name]
        if matched.empty:
            raise ValueError(f"Missing strategy summary for {strategy_name}")
        return matched.iloc[0].to_dict()

    fixed = _row("Fixed Allocation")
    reactive = _row("Reactive Scaling")
    proactive = _row("Proactive Scaling")
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    try:
        with get_connection(db_path) as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                INSERT INTO experiments (
                    experiment_name, created_at, virtualization_type, workload_pattern,
                    time_steps, base_load, peak_multiplier, scale_up_threshold, scale_down_threshold,
                    fixed_avg_cpu, reactive_avg_cpu, proactive_avg_cpu,
                    fixed_avg_mem, reactive_avg_mem, proactive_avg_mem,
                    fixed_total_cost, reactive_total_cost, proactive_total_cost,
                    fixed_avg_instances, reactive_avg_instances, proactive_avg_instances,
                    fixed_sla_breaches, reactive_sla_breaches, proactive_sla_breaches,
                    recommended_strategy
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    experiment_name.strip() or "Untitled Experiment",
                    timestamp,
                    virtualization_type,
                    workload_pattern,
                    int(time_steps),
                    float(base_load),
                    float(peak_multiplier),
                    float(scale_up_threshold),
                    float(scale_down_threshold),
                    float(fixed["Avg CPU (%)"]),
                    float(reactive["Avg CPU (%)"]),
                    float(proactive["Avg CPU (%)"]),
                    float(fixed["Avg Memory (%)"]),
                    float(reactive["Avg Memory (%)"]),
                    float(proactive["Avg Memory (%)"]),
                    float(fixed["Total Cost ($)"]),
                    float(reactive["Total Cost ($)"]),
                    float(proactive["Total Cost ($)"]),
                    float(fixed["Avg Instances"]),
                    float(reactive["Avg Instances"]),
                    float(proactive["Avg Instances"]),
                    int(fixed["SLA Breaches"]),
                    int(reactive["SLA Breaches"]),
                    int(proactive["SLA Breaches"]),
                    recommended_strategy,
                ),
            )
            experiment_id = int(cursor.lastrowid)

            log_rows = [
                (
                    experiment_id,
                    int(row["step"]),
                    str(row["strategy"]),
                    float(row["workload_req"]),
                    float(row["cpu_utilization"]),
                    float(row["memory_utilization"]),
                    int(row["instances"]),
                    str(row["scaling_action"]),
                    float(row["step_cost"]),
                )
                for _, row in combined_df.iterrows()
            ]
            cursor.executemany(
                """
                INSERT INTO simulation_logs (
                    experiment_id, step, strategy, workload_req,
                    cpu_utilization, memory_utilization, instances,
                    scaling_action, step_cost
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                log_rows,
            )
            conn.commit()
            return experiment_id
    except sqlite3.Error as exc:
        raise RuntimeError(f"Failed to save experiment to SQLite: {exc}") from exc


def get_all_experiments(db_path: str = DB_PATH) -> pd.DataFrame:
    """Fetches all saved experiments ordered by newest first."""
    init_db(db_path)
    try:
        with get_connection(db_path) as conn:
            df = pd.read_sql_query(
                "SELECT * FROM experiments ORDER BY id DESC;",
                conn,
            )
            return df
    except sqlite3.Error as exc:
        raise RuntimeError(f"Failed to load experiment history: {exc}") from exc


def get_experiment_logs(experiment_id: int, db_path: str = DB_PATH) -> pd.DataFrame:
    """Fetches detailed step-by-step logs for a given experiment ID."""
    init_db(db_path)
    try:
        with get_connection(db_path) as conn:
            df = pd.read_sql_query(
                "SELECT * FROM simulation_logs WHERE experiment_id = ? ORDER BY strategy, step;",
                conn,
                params=(int(experiment_id),),
            )
            return df
    except sqlite3.Error as exc:
        raise RuntimeError(f"Failed to load experiment logs: {exc}") from exc


def delete_experiment(experiment_id: int, db_path: str = DB_PATH) -> None:
    """Deletes a specific experiment and its cascaded logs from SQLite."""
    init_db(db_path)
    try:
        with get_connection(db_path) as conn:
            conn.execute("DELETE FROM experiments WHERE id = ?;", (int(experiment_id),))
            conn.commit()
    except sqlite3.Error as exc:
        raise RuntimeError(f"Failed to delete experiment {experiment_id}: {exc}") from exc


def clear_all_experiments(db_path: str = DB_PATH) -> None:
    """Clears all saved experiments from the SQLite database."""
    init_db(db_path)
    try:
        with get_connection(db_path) as conn:
            conn.execute("DELETE FROM simulation_logs;")
            conn.execute("DELETE FROM experiments;")
            conn.commit()
    except sqlite3.Error as exc:
        raise RuntimeError(f"Failed to clear experiment history: {exc}") from exc
