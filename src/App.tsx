import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Cloud,
  Database,
  DollarSign,
  Download,
  Menu,
  Play,
  Save,
  Server,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  DEFAULT_CONFIG,
  SavedExperiment,
  SimulationConfig,
  StrategyName,
  VirtualizationType,
  WorkloadPattern,
  runComparativeSimulation,
} from './simulationEngine';
import { InteractiveBarChart, InteractiveLineChart } from './components/InteractiveCharts';
import { InfrastructureView } from './components/InfrastructureView';

type ModuleTab =
  | 'infrastructure'
  | 'monitoring'
  | 'scaling'
  | 'cost'
  | 'comparison'
  | 'history';

const NAV_ITEMS: { id: ModuleTab; label: string; icon: React.ReactNode }[] = [
  { id: 'infrastructure', label: '1. Virtual Infrastructure', icon: <Server className="w-4 h-4" /> },
  { id: 'monitoring', label: '2. Resource Monitoring', icon: <Activity className="w-4 h-4" /> },
  { id: 'scaling', label: '3. Dynamic Scaling', icon: <TrendingUp className="w-4 h-4" /> },
  { id: 'cost', label: '4. Cost Efficiency', icon: <DollarSign className="w-4 h-4" /> },
  { id: 'comparison', label: '5. Comparative Evaluation', icon: <BarChart3 className="w-4 h-4" /> },
  { id: 'history', label: '6. Experiment History', icon: <Database className="w-4 h-4" /> },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ModuleTab>('infrastructure');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Draft workload controls in sidebar
  const [draftConfig, setDraftConfig] = useState<SimulationConfig>(DEFAULT_CONFIG);
  const [customInputText, setCustomInputText] = useState(
    '200, 240, 320, 580, 820, 910, 760, 420, 250, 180, 210, 260'
  );
  const [customError, setCustomError] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Active simulation config & results
  const [activeConfig, setActiveConfig] = useState<SimulationConfig>(DEFAULT_CONFIG);
  const [monitorStrategy, setMonitorStrategy] = useState<StrategyName>('Reactive Scaling');
  const [scalingLogFilter, setScalingLogFilter] = useState<'Reactive Scaling' | 'Proactive Scaling'>(
    'Reactive Scaling'
  );
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  // Backend SQLite Experiment History state
  const [history, setHistory] = useState<SavedExperiment[]>([]);
  const [historyLoading, setHistoryLoading] = useState<boolean>(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [selectedHistoryItem, setSelectedHistoryItem] = useState<SavedExperiment | null>(null);
  const [savingToDb, setSavingToDb] = useState<boolean>(false);

  const simulationResult = useMemo(
    () => runComparativeSimulation(activeConfig),
    [activeConfig]
  );

  const { records, summary } = simulationResult;

  const fetchExperiments = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const res = await fetch('/api/experiments');
      if (!res.ok) throw new Error('Failed to load experiments');
      const data = await res.json();
      const list = (data.experiments ?? []) as SavedExperiment[];
      setHistory(list);
      if (list.length > 0 && !selectedHistoryItem) {
        setSelectedHistoryItem(list[0]);
      }
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : 'Unable to reach database API.');
    } finally {
      setHistoryLoading(false);
    }
  }, [selectedHistoryItem]);

  useEffect(() => {
    fetchExperiments();
  }, [fetchExperiments]);

  const parseCustomSequence = (raw: string): number[] | undefined => {
    if (draftConfig.workloadPattern !== 'Custom Sequence') {
      setCustomError(null);
      return undefined;
    }
    const parts = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length < 3) {
      setCustomError('Enter at least 3 comma-separated workload numbers.');
      return undefined;
    }
    const nums = parts.map((p) => Number(p));
    if (nums.some((n) => Number.isNaN(n) || n <= 0)) {
      setCustomError('All custom workload values must be positive numbers.');
      return undefined;
    }
    setCustomError(null);
    return nums;
  };

  const handleRunSimulation = () => {
    const parsedCustom = parseCustomSequence(customInputText);
    if (draftConfig.workloadPattern === 'Custom Sequence' && !parsedCustom) {
      return;
    }
    const nextConfig: SimulationConfig = {
      ...draftConfig,
      maxInstances: Math.max(draftConfig.minInstances + 1, draftConfig.maxInstances),
      customWorkload: parsedCustom,
    };
    setActiveConfig(nextConfig);
    setSaveFeedback(null);
    setSidebarOpen(false);
  };

  const handleSaveExperiment = async () => {
    setSavingToDb(true);
    setSaveFeedback(null);
    try {
      const res = await fetch('/api/experiments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          experimentName: activeConfig.experimentName,
          config: activeConfig,
          summary,
          records,
        }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || 'Failed to save experiment');
      }
      const created = await res.json();
      setSaveFeedback(`Saved #${created.id} to SQLite`);
      await fetchExperiments();
      setTimeout(() => setSaveFeedback(null), 3000);
    } catch (err) {
      setSaveFeedback(err instanceof Error ? err.message : 'Save error');
    } finally {
      setSavingToDb(false);
    }
  };

  const handleInspectExperiment = async (id: number) => {
    try {
      const res = await fetch(`/api/experiments/${id}`);
      if (!res.ok) return;
      const data = await res.json();
      if (data.experiment) {
        setSelectedHistoryItem(data.experiment);
      }
    } catch {
      // Fallback to list item
    }
  };

  const handleDeleteExperiment = async (id: number) => {
    try {
      const res = await fetch(`/api/experiments/${id}`, { method: 'DELETE' });
      if (!res.ok) return;
      setHistory((prev) => {
        const next = prev.filter((h) => h.id !== id);
        if (selectedHistoryItem?.id === id) {
          setSelectedHistoryItem(next[0] ?? null);
        }
        return next;
      });
    } catch {
      // Ignore error
    }
  };

  const handleClearHistory = async () => {
    try {
      const res = await fetch('/api/experiments', { method: 'DELETE' });
      if (!res.ok) return;
      setHistory([]);
      setSelectedHistoryItem(null);
    } catch {
      // Ignore error
    }
  };

  const handleDownloadCsv = () => {
    const headers = [
      'Strategy',
      'Avg CPU (%)',
      'Peak CPU (%)',
      'Avg Memory (%)',
      'Avg Instances',
      'Max Instances',
      'Server Cost ($)',
      'Memory Cost ($)',
      'Total Cost ($)',
      'Idle Waste ($)',
      'Cost per 1K Req ($)',
      'Avg Latency (ms)',
      'SLA Breaches',
      'Scaling Events',
    ];
    const rows = summary.comparison.map((r) =>
      [
        r.strategy,
        r.avgCpu,
        r.peakCpu,
        r.avgMemory,
        r.avgInstances,
        r.maxInstances,
        r.serverCost,
        r.memoryCost,
        r.totalCost,
        r.idleWaste,
        r.costPer1kReq,
        r.avgLatencyMs,
        r.slaBreaches,
        r.scalingEvents,
      ].join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cloud_comparative_evaluation.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const fixedRow = summary.comparison.find((r) => r.strategy === 'Fixed Allocation')!;
  const reactiveRow = summary.comparison.find((r) => r.strategy === 'Reactive Scaling')!;
  const proactiveRow = summary.comparison.find((r) => r.strategy === 'Proactive Scaling')!;

  const fixedSeries = records.filter((r) => r.strategy === 'Fixed Allocation');
  const reactiveSeries = records.filter((r) => r.strategy === 'Reactive Scaling');
  const proactiveSeries = records.filter((r) => r.strategy === 'Proactive Scaling');
  const monitoredSeries = records.filter((r) => r.strategy === monitorStrategy);
  const labels = fixedSeries.map((r) => r.timeLabel);

  return (
    <div className="min-h-screen bg-[#0A1124] text-slate-100 flex">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-black/60 z-30 lg:hidden"
        />
      )}

      {/* Left Sidebar (272px) */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-[272px] shrink-0 bg-[#0D1730] border-r border-[#1E325C] flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="px-5 py-4 border-b border-[#1E325C] flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <Cloud className="w-5 h-5 text-sky-400 shrink-0" />
            <span className="font-display font-bold text-sm text-slate-100 truncate">
              Cloud Evaluator
            </span>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1 text-slate-400 hover:text-slate-100"
            aria-label="Close sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="p-3 space-y-1 border-b border-[#1E325C]">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#172B54] text-sky-300'
                    : 'text-slate-300 hover:bg-[#132244] hover:text-slate-100'
                }`}
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Workload & Simulation Controls */}
        <div className="p-4 space-y-3.5 overflow-y-auto flex-1 text-xs">
          <div className="flex items-center gap-1.5 text-slate-300 font-semibold">
            <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
            <span>Workload & Cloud Setup</span>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Experiment Name</label>
            <input
              type="text"
              value={draftConfig.experimentName}
              onChange={(e) =>
                setDraftConfig({ ...draftConfig, experimentName: e.target.value })
              }
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#080E1E] border border-[#1E325C] text-slate-100 focus:outline-none focus:border-sky-400"
            />
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Virtualization Layer</label>
            <select
              value={draftConfig.virtualizationType}
              onChange={(e) =>
                setDraftConfig({
                  ...draftConfig,
                  virtualizationType: e.target.value as VirtualizationType,
                })
              }
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#080E1E] border border-[#1E325C] text-slate-100 focus:outline-none focus:border-sky-400"
            >
              <option value="Virtual Machines (VMs)">Virtual Machines (VMs)</option>
              <option value="Containers (Docker)">Containers (Docker)</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Workload Pattern</label>
            <select
              value={draftConfig.workloadPattern}
              onChange={(e) =>
                setDraftConfig({
                  ...draftConfig,
                  workloadPattern: e.target.value as WorkloadPattern,
                })
              }
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#080E1E] border border-[#1E325C] text-slate-100 focus:outline-none focus:border-sky-400"
            >
              <option value="Sudden Traffic Spike">Sudden Traffic Spike</option>
              <option value="Steady Load">Steady Load</option>
              <option value="Gradual Ramp-Up">Gradual Ramp-Up</option>
              <option value="Cyclic / Diurnal Wave">Cyclic / Diurnal Wave</option>
              <option value="Custom Sequence">Custom Sequence</option>
            </select>
          </div>

          {draftConfig.workloadPattern === 'Custom Sequence' && (
            <div>
              <label className="block text-slate-400 mb-1">
                Custom Requests/Min (comma-separated)
              </label>
              <textarea
                rows={3}
                value={customInputText}
                onChange={(e) => setCustomInputText(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#080E1E] border border-[#1E325C] text-slate-100 font-mono text-[11px] focus:outline-none focus:border-sky-400"
              />
              {customError && <p className="text-red-400 mt-1">{customError}</p>}
            </div>
          )}

          <div>
            <div className="flex justify-between text-slate-400 mb-1">
              <span>Simulation Intervals</span>
              <span className="font-mono text-slate-200 tabular-nums">{draftConfig.timeSteps}</span>
            </div>
            <input
              type="range"
              min={12}
              max={48}
              step={2}
              value={draftConfig.timeSteps}
              onChange={(e) =>
                setDraftConfig({ ...draftConfig, timeSteps: Number(e.target.value) })
              }
              className="w-full accent-sky-400"
            />
          </div>

          <div>
            <div className="flex justify-between text-slate-400 mb-1">
              <span>Base Workload (Req/Min)</span>
              <span className="font-mono text-slate-200 tabular-nums">{draftConfig.baseLoad}</span>
            </div>
            <input
              type="range"
              min={100}
              max={800}
              step={50}
              value={draftConfig.baseLoad}
              onChange={(e) =>
                setDraftConfig({ ...draftConfig, baseLoad: Number(e.target.value) })
              }
              className="w-full accent-sky-400"
            />
          </div>

          <div>
            <div className="flex justify-between text-slate-400 mb-1">
              <span>Peak Spike Multiplier</span>
              <span className="font-mono text-slate-200 tabular-nums">
                {draftConfig.peakMultiplier.toFixed(1)}x
              </span>
            </div>
            <input
              type="range"
              min={1.2}
              max={4.0}
              step={0.2}
              value={draftConfig.peakMultiplier}
              onChange={(e) =>
                setDraftConfig({ ...draftConfig, peakMultiplier: Number(e.target.value) })
              }
              className="w-full accent-sky-400"
            />
          </div>

          <button
            onClick={() => setShowAdvanced((v) => !v)}
            className="w-full text-left text-sky-400 hover:text-sky-300 font-medium py-1"
          >
            {showAdvanced ? 'Hide' : 'Show'} Scaling & Pricing Settings
          </button>

          {showAdvanced && (
            <div className="space-y-2.5 pt-1 border-t border-[#1E2D4D]">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">Fixed Nodes</label>
                  <input
                    type="number"
                    min={1}
                    max={16}
                    value={draftConfig.fixedInstances}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        fixedInstances: Math.max(1, Number(e.target.value)),
                      })
                    }
                    className="w-full px-2 py-1 rounded bg-[#080E1E] border border-[#1E325C] font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Max Nodes</label>
                  <input
                    type="number"
                    min={2}
                    max={24}
                    value={draftConfig.maxInstances}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        maxInstances: Math.max(2, Number(e.target.value)),
                      })
                    }
                    className="w-full px-2 py-1 rounded bg-[#080E1E] border border-[#1E325C] font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">Scale-Up CPU %</label>
                  <input
                    type="number"
                    min={50}
                    max={95}
                    value={draftConfig.scaleUpThreshold}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        scaleUpThreshold: Number(e.target.value),
                      })
                    }
                    className="w-full px-2 py-1 rounded bg-[#080E1E] border border-[#1E325C] font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Scale-Down %</label>
                  <input
                    type="number"
                    min={10}
                    max={45}
                    value={draftConfig.scaleDownThreshold}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        scaleDownThreshold: Number(e.target.value),
                      })
                    }
                    className="w-full px-2 py-1 rounded bg-[#080E1E] border border-[#1E325C] font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">Server $/hr</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={draftConfig.serverCostPerHour}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        serverCostPerHour: Math.max(0.01, Number(e.target.value)),
                      })
                    }
                    className="w-full px-2 py-1 rounded bg-[#080E1E] border border-[#1E325C] font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">RAM $/GB-hr</label>
                  <input
                    type="number"
                    step="0.005"
                    min="0.001"
                    value={draftConfig.memoryCostPerGbHour}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        memoryCostPerGbHour: Math.max(0.001, Number(e.target.value)),
                      })
                    }
                    className="w-full px-2 py-1 rounded bg-[#080E1E] border border-[#1E325C] font-mono tabular-nums"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="pt-2 space-y-2">
            <button
              onClick={handleRunSimulation}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              Run Simulation
            </button>
            <button
              onClick={handleSaveExperiment}
              disabled={savingToDb}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#14254A] hover:bg-[#1A3161] border border-[#25467D] text-slate-100 font-medium transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5 text-sky-400" />
              {savingToDb ? 'Saving...' : 'Save to SQLite'}
            </button>
            {saveFeedback && (
              <p className="text-[11px] text-emerald-400 text-center">{saveFeedback}</p>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract */}
        <header className="px-6 py-4 bg-[#0D1730] border-b border-[#1E325C] flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-[#1E325C] text-slate-300 hover:text-white"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-base md:text-lg font-bold text-slate-100 truncate">
                Comparative Evaluation of Virtualized Cloud Resource Utilization, Dynamic Scaling & Cost Efficiency
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-0.5">
                <span>{activeConfig.experimentName}</span>
                <span aria-hidden="true">·</span>
                <span>{activeConfig.virtualizationType}</span>
                <span aria-hidden="true">·</span>
                <span>{activeConfig.workloadPattern}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{activeConfig.timeSteps} intervals</span>
              </div>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-2.5 shrink-0">
            <button
              onClick={handleRunSimulation}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              Run Simulation
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="p-6 space-y-6 max-w-[1440px] w-full mx-auto">
          {/* 4-Column KPI Summary Strip */}
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-[#101C3A] border border-[#1E325C] rounded-xl p-4">
              <div className="text-xs text-slate-400">Recommended Strategy</div>
              <div className="text-xl font-bold text-slate-100 mt-1">
                {summary.recommendedStrategy}
              </div>
              <div className="text-xs text-sky-400 mt-1 tabular-nums">
                {summary.costSavingsPct >= 0
                  ? `${summary.costSavingsPct}% lower cost vs Fixed`
                  : `${Math.abs(summary.costSavingsPct)}% higher capacity for spike`}
              </div>
            </div>

            <div className="bg-[#101C3A] border border-[#1E325C] rounded-xl p-4">
              <div className="text-xs text-slate-400">Proactive Avg CPU / Memory</div>
              <div className="text-xl font-bold text-slate-100 mt-1 font-mono tabular-nums">
                {proactiveRow.avgCpu}% / {proactiveRow.avgMemory}%
              </div>
              <div className="text-xs text-slate-400 mt-1 tabular-nums">
                Peak CPU: {proactiveRow.peakCpu}% · Reactive Avg: {reactiveRow.avgCpu}%
              </div>
            </div>

            <div className="bg-[#101C3A] border border-[#1E325C] rounded-xl p-4">
              <div className="text-xs text-slate-400">Operational Cost (Proactive)</div>
              <div className="text-xl font-bold text-slate-100 mt-1 font-mono tabular-nums">
                ${proactiveRow.totalCost.toFixed(2)}
              </div>
              <div className="text-xs text-slate-400 mt-1 tabular-nums">
                Fixed: ${fixedRow.totalCost.toFixed(2)} · Reactive: ${reactiveRow.totalCost.toFixed(2)}
              </div>
            </div>

            <div className="bg-[#101C3A] border border-[#1E325C] rounded-xl p-4">
              <div className="text-xs text-slate-400">SLA Breaches (CPU &gt; 85%)</div>
              <div className="text-xl font-bold text-slate-100 mt-1 font-mono tabular-nums">
                {proactiveRow.slaBreaches} events
              </div>
              <div className="text-xs text-slate-400 mt-1 tabular-nums">
                Fixed: {fixedRow.slaBreaches} · Reactive: {reactiveRow.slaBreaches}
              </div>
            </div>
          </section>

          {/* MODULE 1: Virtualized Cloud Infrastructure */}
          {activeTab === 'infrastructure' && (
            <InfrastructureView config={activeConfig} records={records} />
          )}

          {/* MODULE 2: Resource Monitoring */}
          {activeTab === 'monitoring' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-100">
                    Module 2 · Resource Monitoring (CPU, Memory & Network)
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Real-time simulated utilization across virtualized compute instances
                  </p>
                </div>
                <div className="flex items-center gap-1 p-1 bg-[#0D1730] border border-[#1E325C] rounded-lg">
                  {(['Reactive Scaling', 'Proactive Scaling', 'Fixed Allocation'] as StrategyName[]).map(
                    (strat) => (
                      <button
                        key={strat}
                        onClick={() => setMonitorStrategy(strat)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          monitorStrategy === strat
                            ? 'bg-[#172B54] text-sky-300'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {strat}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                <InteractiveLineChart
                  title={`CPU Utilization Over Time (${monitorStrategy})`}
                  subtitle="Thresholds trigger Scale Up above 70% and Scale Down below 30%"
                  labels={labels}
                  yUnit="%"
                  yMax={100}
                  series={[
                    {
                      name: 'CPU %',
                      color: '#38BDF8',
                      values: monitoredSeries.map((r) => r.cpuUtilization),
                    },
                  ]}
                  thresholds={[
                    {
                      value: activeConfig.scaleUpThreshold,
                      label: `Scale-Up (${activeConfig.scaleUpThreshold}%)`,
                      color: '#EF4444',
                    },
                    {
                      value: activeConfig.scaleDownThreshold,
                      label: `Scale-Down (${activeConfig.scaleDownThreshold}%)`,
                      color: '#22C55E',
                    },
                  ]}
                />

                <InteractiveLineChart
                  title={`Memory (RAM) Utilization (${monitorStrategy})`}
                  subtitle={`Allocated ${activeConfig.ramPerInstanceGb} GB RAM per active instance`}
                  labels={labels}
                  yUnit="%"
                  yMax={100}
                  series={[
                    {
                      name: 'Memory %',
                      color: '#A855F7',
                      values: monitoredSeries.map((r) => r.memoryUtilization),
                      area: true,
                    },
                  ]}
                />

                <InteractiveLineChart
                  title="Network Throughput (MB/s)"
                  subtitle="Bandwidth demand driven by incoming request volume"
                  labels={labels}
                  yUnit=" MB/s"
                  series={[
                    {
                      name: 'Throughput',
                      color: '#0EA5E9',
                      values: monitoredSeries.map((r) => r.networkMbps),
                      area: true,
                    },
                  ]}
                />

                <InteractiveLineChart
                  title="Application Response Time (ms)"
                  subtitle="Latency spikes when CPU utilization saturates past 85%"
                  labels={labels}
                  yUnit=" ms"
                  series={[
                    {
                      name: 'Response Latency',
                      color: '#F59E0B',
                      values: monitoredSeries.map((r) => r.responseTimeMs),
                    },
                  ]}
                  thresholds={[{ value: 200, label: 'SLA Limit (200 ms)', color: '#EF4444' }]}
                />
              </div>

              <div className="bg-[#101C3A] border border-[#1E325C] rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-[#1E325C] flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-100">
                    Interval Resource Telemetry ({monitorStrategy})
                  </h3>
                  <span className="text-xs text-slate-400 tabular-nums">
                    {monitoredSeries.length} intervals
                  </span>
                </div>
                <div className="overflow-x-auto max-h-80">
                  <table className="w-full text-xs">
                    <thead className="bg-[#0D1730] text-slate-400 sticky top-0">
                      <tr>
                        <th className="text-left px-4 py-2.5 font-medium">Interval</th>
                        <th className="text-right px-4 py-2.5 font-medium">Workload (Req/m)</th>
                        <th className="text-right px-4 py-2.5 font-medium">Instances</th>
                        <th className="text-right px-4 py-2.5 font-medium">RAM (GB)</th>
                        <th className="text-right px-4 py-2.5 font-medium">CPU %</th>
                        <th className="text-right px-4 py-2.5 font-medium">Memory %</th>
                        <th className="text-right px-4 py-2.5 font-medium">Network (MB/s)</th>
                        <th className="text-right px-4 py-2.5 font-medium">Latency (ms)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E2D4D] tabular-nums">
                      {monitoredSeries.map((row) => (
                        <tr key={row.step} className="hover:bg-[#132244]">
                          <td className="px-4 py-2 font-mono text-slate-300">{row.timeLabel}</td>
                          <td className="px-4 py-2 text-right font-mono">{row.workloadReq}</td>
                          <td className="px-4 py-2 text-right font-mono">{row.instances}</td>
                          <td className="px-4 py-2 text-right font-mono">{row.allocatedRamGb}</td>
                          <td
                            className={`px-4 py-2 text-right font-mono font-medium ${
                              row.cpuUtilization > activeConfig.scaleUpThreshold
                                ? 'text-red-400'
                                : row.cpuUtilization < activeConfig.scaleDownThreshold
                                ? 'text-emerald-400'
                                : 'text-sky-300'
                            }`}
                          >
                            {row.cpuUtilization.toFixed(1)}%
                          </td>
                          <td className="px-4 py-2 text-right font-mono">
                            {row.memoryUtilization.toFixed(1)}%
                          </td>
                          <td className="px-4 py-2 text-right font-mono">{row.networkMbps}</td>
                          <td className="px-4 py-2 text-right font-mono">{row.responseTimeMs}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* MODULE 3: Dynamic Scaling */}
          {activeTab === 'scaling' && (
            <div className="space-y-6">
              <div className="bg-[#112244] border border-[#25467D] rounded-xl px-4 py-3 text-xs text-slate-200">
                <span className="font-semibold text-sky-300">Auto-Scaling Policy: </span>
                Automatically increases server instances when CPU exceeds{' '}
                <span className="font-mono font-semibold">{activeConfig.scaleUpThreshold}%</span> and
                decreases instances when CPU falls below{' '}
                <span className="font-mono font-semibold">{activeConfig.scaleDownThreshold}%</span>{' '}
                (Bounds: {activeConfig.minInstances}–{activeConfig.maxInstances} instances).
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                <InteractiveLineChart
                  title="Active Server Instances Over Time"
                  subtitle="Stepped capacity adjustments across Fixed, Reactive, and Proactive policies"
                  labels={labels}
                  series={[
                    {
                      name: 'Fixed Allocation',
                      color: '#94A3B8',
                      values: fixedSeries.map((r) => r.instances),
                      stepped: true,
                    },
                    {
                      name: 'Reactive Scaling',
                      color: '#38BDF8',
                      values: reactiveSeries.map((r) => r.instances),
                      stepped: true,
                    },
                    {
                      name: 'Proactive Scaling',
                      color: '#22C55E',
                      values: proactiveSeries.map((r) => r.instances),
                      stepped: true,
                    },
                  ]}
                />

                <InteractiveLineChart
                  title="Reactive vs Proactive CPU Stability"
                  subtitle="Proactive forecasting pre-warms servers before CPU crosses 70%"
                  labels={labels}
                  yUnit="%"
                  yMax={100}
                  series={[
                    {
                      name: 'Reactive Scaling',
                      color: '#38BDF8',
                      values: reactiveSeries.map((r) => r.cpuUtilization),
                    },
                    {
                      name: 'Proactive Scaling',
                      color: '#22C55E',
                      values: proactiveSeries.map((r) => r.cpuUtilization),
                    },
                  ]}
                  thresholds={[
                    {
                      value: activeConfig.scaleUpThreshold,
                      label: `Scale-Up (${activeConfig.scaleUpThreshold}%)`,
                      color: '#EF4444',
                    },
                    {
                      value: activeConfig.scaleDownThreshold,
                      label: `Scale-Down (${activeConfig.scaleDownThreshold}%)`,
                      color: '#22C55E',
                    },
                  ]}
                />
              </div>

              <div className="bg-[#101C3A] border border-[#1E325C] rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-[#1E325C] flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-slate-100">
                    Scaling Decision Audit Log
                  </h3>
                  <div className="flex items-center gap-1 p-1 bg-[#0D1730] border border-[#1E325C] rounded-lg">
                    {(['Reactive Scaling', 'Proactive Scaling'] as const).map((s) => (
                      <button
                        key={s}
                        onClick={() => setScalingLogFilter(s)}
                        className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                          scalingLogFilter === s
                            ? 'bg-[#172B54] text-sky-300'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="overflow-x-auto max-h-80">
                  <table className="w-full text-xs">
                    <thead className="bg-[#0D1730] text-slate-400 sticky top-0">
                      <tr>
                        <th className="text-left px-4 py-2.5 font-medium">Interval</th>
                        <th className="text-right px-4 py-2.5 font-medium">Workload</th>
                        <th className="text-right px-4 py-2.5 font-medium">CPU %</th>
                        <th className="text-right px-4 py-2.5 font-medium">Instances</th>
                        <th className="text-left px-4 py-2.5 font-medium">Scaling Decision</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E2D4D] tabular-nums">
                      {(scalingLogFilter === 'Reactive Scaling' ? reactiveSeries : proactiveSeries).map(
                        (row) => (
                          <tr key={row.step} className="hover:bg-[#132244]">
                            <td className="px-4 py-2 font-mono text-slate-300">{row.timeLabel}</td>
                            <td className="px-4 py-2 text-right font-mono">{row.workloadReq}</td>
                            <td className="px-4 py-2 text-right font-mono">
                              {row.cpuUtilization.toFixed(1)}%
                            </td>
                            <td className="px-4 py-2 text-right font-mono">{row.instances}</td>
                            <td
                              className={`px-4 py-2 font-medium ${
                                row.scalingAction.includes('Scale Up')
                                  ? 'text-amber-300'
                                  : row.scalingAction.includes('Scale Down')
                                  ? 'text-emerald-400'
                                  : 'text-slate-400'
                              }`}
                            >
                              {row.scalingAction}
                            </td>
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* MODULE 4: Cost Efficiency Analysis */}
          {activeTab === 'cost' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                <InteractiveBarChart
                  title="Server, Memory & Idle Waste Cost Breakdown"
                  subtitle="Total operational spend vs underutilized capacity waste (USD)"
                  categories={summary.comparison.map((c) => c.strategy)}
                  unitPrefix="$"
                  groups={[
                    {
                      name: 'Server Compute',
                      color: '#38BDF8',
                      values: summary.comparison.map((c) => c.serverCost),
                    },
                    {
                      name: 'Memory Allocation',
                      color: '#818CF8',
                      values: summary.comparison.map((c) => c.memoryCost),
                    },
                    {
                      name: 'Idle Waste Cost',
                      color: '#F59E0B',
                      values: summary.comparison.map((c) => c.idleWaste),
                    },
                  ]}
                />

                <InteractiveLineChart
                  title="Interval Operational Cost Trajectory ($)"
                  subtitle="Hourly instance + memory billing across simulation intervals"
                  labels={labels}
                  yUnit=""
                  series={[
                    {
                      name: 'Fixed Allocation',
                      color: '#94A3B8',
                      values: fixedSeries.map((r) => r.stepCost),
                    },
                    {
                      name: 'Reactive Scaling',
                      color: '#38BDF8',
                      values: reactiveSeries.map((r) => r.stepCost),
                    },
                    {
                      name: 'Proactive Scaling',
                      color: '#22C55E',
                      values: proactiveSeries.map((r) => r.stepCost),
                    },
                  ]}
                />
              </div>

              <div className="bg-[#101C3A] border border-[#1E325C] rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-[#1E325C]">
                  <h3 className="text-sm font-semibold text-slate-100">
                    Operational Cost & Resource Waste Summary
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#0D1730] text-slate-400">
                      <tr>
                        <th className="text-left px-4 py-2.5 font-medium">Strategy</th>
                        <th className="text-right px-4 py-2.5 font-medium">Server Cost ($)</th>
                        <th className="text-right px-4 py-2.5 font-medium">Memory Cost ($)</th>
                        <th className="text-right px-4 py-2.5 font-medium">Total Cost ($)</th>
                        <th className="text-right px-4 py-2.5 font-medium">Idle Waste ($)</th>
                        <th className="text-right px-4 py-2.5 font-medium">Cost / 1K Req ($)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E2D4D] tabular-nums">
                      {summary.comparison.map((row) => (
                        <tr key={row.strategy} className="hover:bg-[#132244]">
                          <td className="px-4 py-2.5 font-medium text-slate-100">{row.strategy}</td>
                          <td className="px-4 py-2.5 text-right font-mono">
                            ${row.serverCost.toFixed(2)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono">
                            ${row.memoryCost.toFixed(2)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold text-sky-300">
                            ${row.totalCost.toFixed(2)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-amber-300">
                            ${row.idleWaste.toFixed(2)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono">
                            ${row.costPer1kReq.toFixed(4)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* MODULE 5: Comparative Evaluation */}
          {activeTab === 'comparison' && (
            <div className="space-y-6">
              <div className="bg-[#112244] border border-[#25467D] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-200">
                  <span className="font-semibold text-sky-300">Integrated Evaluation: </span>
                  Under <span className="font-semibold">{activeConfig.workloadPattern}</span> on{' '}
                  <span className="font-semibold">{activeConfig.virtualizationType}</span>,{' '}
                  <span className="font-semibold text-emerald-400">
                    {summary.recommendedStrategy}
                  </span>{' '}
                  achieves the best trade-off between CPU utilization, SLA latency, and total cost.
                </p>
                <button
                  onClick={handleDownloadCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0D1730] border border-[#25467D] text-xs font-medium text-slate-200 hover:bg-[#15254A] transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-sky-400" />
                  Download CSV Report
                </button>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                <InteractiveLineChart
                  title="CPU Utilization Across All 3 Strategies"
                  subtitle="Fixed Allocation vs Reactive Scaling vs Proactive Scaling"
                  labels={labels}
                  yUnit="%"
                  yMax={100}
                  series={[
                    {
                      name: 'Fixed Allocation',
                      color: '#94A3B8',
                      values: fixedSeries.map((r) => r.cpuUtilization),
                    },
                    {
                      name: 'Reactive Scaling',
                      color: '#38BDF8',
                      values: reactiveSeries.map((r) => r.cpuUtilization),
                    },
                    {
                      name: 'Proactive Scaling',
                      color: '#22C55E',
                      values: proactiveSeries.map((r) => r.cpuUtilization),
                    },
                  ]}
                  thresholds={[
                    {
                      value: activeConfig.scaleUpThreshold,
                      label: `70% Scale-Up`,
                      color: '#EF4444',
                    },
                    {
                      value: activeConfig.scaleDownThreshold,
                      label: `30% Scale-Down`,
                      color: '#22C55E',
                    },
                  ]}
                />

                <InteractiveBarChart
                  title="Average CPU vs Memory Utilization"
                  subtitle="Resource efficiency comparison across scaling policies"
                  categories={summary.comparison.map((c) => c.strategy)}
                  unitSuffix="%"
                  groups={[
                    {
                      name: 'Avg CPU %',
                      color: '#38BDF8',
                      values: summary.comparison.map((c) => c.avgCpu),
                    },
                    {
                      name: 'Avg Memory %',
                      color: '#A855F7',
                      values: summary.comparison.map((c) => c.avgMemory),
                    },
                  ]}
                />
              </div>

              <div className="bg-[#101C3A] border border-[#1E325C] rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-[#1E325C]">
                  <h3 className="text-sm font-semibold text-slate-100">
                    Full Comparative Evaluation Matrix
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#0D1730] text-slate-400">
                      <tr>
                        <th className="text-left px-4 py-2.5 font-medium">Strategy</th>
                        <th className="text-right px-4 py-2.5 font-medium">Avg CPU %</th>
                        <th className="text-right px-4 py-2.5 font-medium">Peak CPU %</th>
                        <th className="text-right px-4 py-2.5 font-medium">Avg Mem %</th>
                        <th className="text-right px-4 py-2.5 font-medium">Avg Nodes</th>
                        <th className="text-right px-4 py-2.5 font-medium">Total Cost ($)</th>
                        <th className="text-right px-4 py-2.5 font-medium">Avg Latency (ms)</th>
                        <th className="text-right px-4 py-2.5 font-medium">SLA Breaches</th>
                        <th className="text-right px-4 py-2.5 font-medium">Scaling Events</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E2D4D] tabular-nums">
                      {summary.comparison.map((row) => (
                        <tr key={row.strategy} className="hover:bg-[#132244]">
                          <td className="px-4 py-2.5 font-medium text-slate-100">{row.strategy}</td>
                          <td className="px-4 py-2.5 text-right font-mono">{row.avgCpu}%</td>
                          <td className="px-4 py-2.5 text-right font-mono">{row.peakCpu}%</td>
                          <td className="px-4 py-2.5 text-right font-mono">{row.avgMemory}%</td>
                          <td className="px-4 py-2.5 text-right font-mono">{row.avgInstances}</td>
                          <td className="px-4 py-2.5 text-right font-mono text-sky-300 font-semibold">
                            ${row.totalCost.toFixed(2)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono">{row.avgLatencyMs}</td>
                          <td className="px-4 py-2.5 text-right font-mono">{row.slaBreaches}</td>
                          <td className="px-4 py-2.5 text-right font-mono">{row.scalingEvents}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* MODULE 6: SQLite Experiment History */}
          {activeTab === 'history' && (
            <div className="space-y-6">
              <div className="bg-[#101C3A] border border-[#1E325C] rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-[#1E325C] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-100">
                      Saved Experiment History (SQLite Database)
                    </h2>
                    <p className="text-xs text-slate-400">
                      Stored persistently in server-side SQLite (cloud_experiments.db)
                    </p>
                  </div>
                  {history.length > 0 && (
                    <button
                      onClick={handleClearHistory}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0D1730] border border-[#25467D] text-xs text-slate-300 hover:text-red-300 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Clear History
                    </button>
                  )}
                </div>

                {historyLoading ? (
                  <div className="p-8 text-center text-sm text-slate-400">
                    Loading experiments from SQLite...
                  </div>
                ) : historyError ? (
                  <div className="p-8 text-center text-sm text-red-400">{historyError}</div>
                ) : history.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-400">
                    No saved experiments yet. Click{' '}
                    <span className="text-sky-300 font-medium">Save to SQLite</span> in the sidebar
                    to record your simulation run.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-[#0D1730] text-slate-400">
                        <tr>
                          <th className="text-left px-4 py-2.5 font-medium">ID</th>
                          <th className="text-left px-4 py-2.5 font-medium">Experiment</th>
                          <th className="text-left px-4 py-2.5 font-medium">Virtualization</th>
                          <th className="text-left px-4 py-2.5 font-medium">Pattern</th>
                          <th className="text-right px-4 py-2.5 font-medium">Fixed ($)</th>
                          <th className="text-right px-4 py-2.5 font-medium">Reactive ($)</th>
                          <th className="text-right px-4 py-2.5 font-medium">Proactive ($)</th>
                          <th className="text-left px-4 py-2.5 font-medium">Recommended</th>
                          <th className="text-right px-4 py-2.5 font-medium">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E2D4D] tabular-nums">
                        {history.map((item) => {
                          const f = item.summary.comparison.find(
                            (c) => c.strategy === 'Fixed Allocation'
                          )!;
                          const r = item.summary.comparison.find(
                            (c) => c.strategy === 'Reactive Scaling'
                          )!;
                          const p = item.summary.comparison.find(
                            (c) => c.strategy === 'Proactive Scaling'
                          )!;
                          const isSelected = selectedHistoryItem?.id === item.id;
                          return (
                            <tr
                              key={item.id}
                              onClick={() => handleInspectExperiment(item.id)}
                              className={`cursor-pointer ${
                                isSelected ? 'bg-[#172B54]' : 'hover:bg-[#132244]'
                              }`}
                            >
                              <td className="px-4 py-2.5 font-mono text-slate-300">#{item.id}</td>
                              <td className="px-4 py-2.5 font-medium text-slate-100">
                                {item.experimentName}
                              </td>
                              <td className="px-4 py-2.5 text-slate-300">
                                {item.config.virtualizationType}
                              </td>
                              <td className="px-4 py-2.5 text-slate-300">
                                {item.config.workloadPattern}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono">
                                ${f.totalCost.toFixed(2)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono">
                                ${r.totalCost.toFixed(2)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono text-sky-300">
                                ${p.totalCost.toFixed(2)}
                              </td>
                              <td className="px-4 py-2.5 text-emerald-400 font-medium">
                                {item.summary.recommendedStrategy}
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteExperiment(item.id);
                                  }}
                                  className="text-slate-400 hover:text-red-400 p-1"
                                  aria-label={`Delete experiment ${item.id}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {selectedHistoryItem && (
                <div className="bg-[#101C3A] border border-[#1E325C] rounded-xl p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <h3 className="text-sm font-semibold text-slate-100">
                      Snapshot Details · #{selectedHistoryItem.id}{' '}
                      {selectedHistoryItem.experimentName}
                    </h3>
                    <button
                      onClick={() => {
                        setDraftConfig(selectedHistoryItem.config);
                        setActiveConfig(selectedHistoryItem.config);
                        setActiveTab('comparison');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-sky-500 text-slate-950 text-xs font-semibold hover:bg-sky-400 transition-colors"
                    >
                      Load Into Workbench
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    {selectedHistoryItem.summary.comparison.map((c) => (
                      <div
                        key={c.strategy}
                        className="p-3 rounded-lg bg-[#0D1730] border border-[#1E2D4D] tabular-nums"
                      >
                        <div className="font-semibold text-slate-100 mb-1">{c.strategy}</div>
                        <div className="text-slate-300">
                          Avg CPU: <span className="font-mono">{c.avgCpu}%</span> · Avg Mem:{' '}
                          <span className="font-mono">{c.avgMemory}%</span>
                        </div>
                        <div className="text-slate-300 mt-0.5">
                          Total Cost:{' '}
                          <span className="font-mono text-sky-300">${c.totalCost.toFixed(2)}</span>{' '}
                          · SLA Breaches: <span className="font-mono">{c.slaBreaches}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
