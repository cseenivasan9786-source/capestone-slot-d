import express from 'express';
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DB_FILE = path.join(__dirname, 'cloud_experiments.db');

// Initialize SQLite database using Node's built-in node:sqlite
const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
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
    config_json TEXT NOT NULL,
    summary_json TEXT NOT NULL,
    fixed_total_cost REAL NOT NULL,
    reactive_total_cost REAL NOT NULL,
    proactive_total_cost REAL NOT NULL,
    recommended_strategy TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS simulation_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    experiment_id INTEGER NOT NULL,
    step INTEGER NOT NULL,
    strategy TEXT NOT NULL,
    workload_req REAL NOT NULL,
    cpu_utilization REAL NOT NULL,
    memory_utilization REAL NOT NULL,
    network_mbps REAL NOT NULL,
    response_time_ms REAL NOT NULL,
    instances INTEGER NOT NULL,
    allocated_ram_gb REAL NOT NULL,
    server_cost REAL NOT NULL,
    memory_cost REAL NOT NULL,
    step_cost REAL NOT NULL,
    idle_waste_cost REAL NOT NULL,
    sla_breach INTEGER NOT NULL,
    scaling_action TEXT NOT NULL,
    FOREIGN KEY (experiment_id) REFERENCES experiments(id) ON DELETE CASCADE
  );
`);

interface ExperimentPayload {
  experimentName?: string;
  config?: {
    virtualizationType?: string;
    workloadPattern?: string;
    timeSteps?: number;
    baseLoad?: number;
    peakMultiplier?: number;
    scaleUpThreshold?: number;
    scaleDownThreshold?: number;
  };
  summary?: {
    recommendedStrategy?: string;
    comparison?: Array<{
      strategy: string;
      totalCost: number;
    }>;
  };
  records?: Array<{
    step: number;
    strategy: string;
    workloadReq: number;
    cpuUtilization: number;
    memoryUtilization: number;
    networkMbps: number;
    responseTimeMs: number;
    instances: number;
    allocatedRamGb: number;
    serverCost: number;
    memoryCost: number;
    stepCost: number;
    idleWasteCost: number;
    slaBreach: number;
    scalingAction: string;
  }>;
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', database: 'sqlite' });
  });

  // List all saved experiments
  app.get('/api/experiments', (_req, res) => {
    try {
      const stmt = db.prepare(`
        SELECT id, experiment_name, created_at, virtualization_type, workload_pattern,
               time_steps, base_load, peak_multiplier, scale_up_threshold, scale_down_threshold,
               config_json, summary_json, fixed_total_cost, reactive_total_cost,
               proactive_total_cost, recommended_strategy
        FROM experiments
        ORDER BY id DESC
      `);
      const rows = stmt.all() as Array<Record<string, unknown>>;
      const items = rows.map((row) => ({
        id: Number(row.id),
        experimentName: String(row.experiment_name),
        createdAt: String(row.created_at),
        config: JSON.parse(String(row.config_json)),
        summary: JSON.parse(String(row.summary_json)),
        fixedTotalCost: Number(row.fixed_total_cost),
        reactiveTotalCost: Number(row.reactive_total_cost),
        proactiveTotalCost: Number(row.proactive_total_cost),
        recommendedStrategy: String(row.recommended_strategy),
      }));
      res.json({ experiments: items });
    } catch (err) {
      console.error('Error fetching experiments:', err);
      res.status(500).json({ error: 'Failed to load experiments from SQLite.' });
    }
  });

  // Get single experiment with full step-by-step logs
  app.get('/api/experiments/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid experiment ID.' });
      return;
    }

    try {
      const expRow = db
        .prepare('SELECT * FROM experiments WHERE id = ?')
        .get(id) as Record<string, unknown> | undefined;

      if (!expRow) {
        res.status(404).json({ error: 'Experiment not found.' });
        return;
      }

      const logRows = db
        .prepare(
          'SELECT * FROM simulation_logs WHERE experiment_id = ? ORDER BY strategy ASC, step ASC'
        )
        .all(id) as Array<Record<string, unknown>>;

      const records = logRows.map((r) => ({
        step: Number(r.step),
        timeLabel: `T${String(r.step).padStart(2, '0')}`,
        strategy: String(r.strategy),
        workloadReq: Number(r.workload_req),
        cpuUtilization: Number(r.cpu_utilization),
        memoryUtilization: Number(r.memory_utilization),
        networkMbps: Number(r.network_mbps),
        responseTimeMs: Number(r.response_time_ms),
        instances: Number(r.instances),
        allocatedRamGb: Number(r.allocated_ram_gb),
        serverCost: Number(r.server_cost),
        memoryCost: Number(r.memory_cost),
        stepCost: Number(r.step_cost),
        idleWasteCost: Number(r.idle_waste_cost),
        slaBreach: Number(r.sla_breach),
        scalingAction: String(r.scaling_action),
      }));

      res.json({
        experiment: {
          id: Number(expRow.id),
          experimentName: String(expRow.experiment_name),
          createdAt: String(expRow.created_at),
          config: JSON.parse(String(expRow.config_json)),
          summary: JSON.parse(String(expRow.summary_json)),
          records,
        },
      });
    } catch (err) {
      console.error('Error fetching experiment logs:', err);
      res.status(500).json({ error: 'Failed to load experiment details.' });
    }
  });

  // Save a new simulation experiment and its telemetry logs
  app.post('/api/experiments', (req, res) => {
    const body = req.body as ExperimentPayload;
    if (!body || !body.config || !body.summary || !Array.isArray(body.records)) {
      res.status(400).json({ error: 'Invalid simulation payload.' });
      return;
    }

    const name = String(body.experimentName || 'Untitled Experiment').trim().slice(0, 120);
    const cfg = body.config;
    const sum = body.summary;
    const comparison = Array.isArray(sum.comparison) ? sum.comparison : [];

    const findCost = (strat: string) =>
      Number(comparison.find((c) => c.strategy === strat)?.totalCost ?? 0);

    const createdAt = new Date().toISOString().replace('T', ' ').slice(0, 19);

    try {
      db.exec('BEGIN IMMEDIATE;');
      const insertExp = db.prepare(`
        INSERT INTO experiments (
          experiment_name, created_at, virtualization_type, workload_pattern,
          time_steps, base_load, peak_multiplier, scale_up_threshold, scale_down_threshold,
          config_json, summary_json, fixed_total_cost, reactive_total_cost,
          proactive_total_cost, recommended_strategy
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const result = insertExp.run(
        name,
        createdAt,
        String(cfg.virtualizationType || 'Virtual Machines (VMs)'),
        String(cfg.workloadPattern || 'Sudden Traffic Spike'),
        Number(cfg.timeSteps || 24),
        Number(cfg.baseLoad || 300),
        Number(cfg.peakMultiplier || 2.8),
        Number(cfg.scaleUpThreshold || 70),
        Number(cfg.scaleDownThreshold || 30),
        JSON.stringify(cfg),
        JSON.stringify(sum),
        findCost('Fixed Allocation'),
        findCost('Reactive Scaling'),
        findCost('Proactive Scaling'),
        String(sum.recommendedStrategy || 'Proactive Scaling')
      );

      const experimentId = Number(result.lastInsertRowid);

      const insertLog = db.prepare(`
        INSERT INTO simulation_logs (
          experiment_id, step, strategy, workload_req, cpu_utilization,
          memory_utilization, network_mbps, response_time_ms, instances,
          allocated_ram_gb, server_cost, memory_cost, step_cost,
          idle_waste_cost, sla_breach, scaling_action
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const r of body.records) {
        insertLog.run(
          experimentId,
          Number(r.step),
          String(r.strategy),
          Number(r.workloadReq),
          Number(r.cpuUtilization),
          Number(r.memoryUtilization),
          Number(r.networkMbps),
          Number(r.responseTimeMs),
          Number(r.instances),
          Number(r.allocatedRamGb),
          Number(r.serverCost),
          Number(r.memoryCost),
          Number(r.stepCost),
          Number(r.idleWasteCost),
          Number(r.slaBreach),
          String(r.scalingAction)
        );
      }
      db.exec('COMMIT;');

      res.status(201).json({ id: experimentId, createdAt, experimentName: name });
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // Ignore rollback error
      }
      console.error('Error saving experiment:', err);
      res.status(500).json({ error: 'Failed to save experiment to SQLite.' });
    }
  });

  // Delete single experiment
  app.delete('/api/experiments/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid experiment ID.' });
      return;
    }

    try {
      const info = db.prepare('DELETE FROM experiments WHERE id = ?').run(id);
      if (info.changes === 0) {
        res.status(404).json({ error: 'Experiment not found.' });
        return;
      }
      res.json({ deleted: id });
    } catch (err) {
      console.error('Error deleting experiment:', err);
      res.status(500).json({ error: 'Failed to delete experiment.' });
    }
  });

  // Clear all experiments
  app.delete('/api/experiments', (_req, res) => {
    try {
      db.exec('DELETE FROM simulation_logs; DELETE FROM experiments;');
      res.json({ cleared: true });
    } catch (err) {
      console.error('Error clearing experiments:', err);
      res.status(500).json({ error: 'Failed to clear experiments.' });
    }
  });

  // Vite middleware in development, static dist/ in production
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.join(__dirname, 'dist'));
  if (isProd) {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
