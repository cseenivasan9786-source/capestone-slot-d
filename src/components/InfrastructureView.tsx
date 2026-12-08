import React, { useEffect, useMemo, useState } from 'react';
import { Cpu, Layers, Pause, Play, RotateCcw, Server } from 'lucide-react';
import {
  SimulationConfig,
  SimulationStepRecord,
  StrategyName,
  runComparativeSimulation,
} from '../simulationEngine';

interface InfrastructureViewProps {
  config: SimulationConfig;
  records: SimulationStepRecord[];
}

export const InfrastructureView: React.FC<InfrastructureViewProps> = ({
  config,
  records,
}) => {
  const [strategy, setStrategy] = useState<StrategyName>('Proactive Scaling');
  const [stepIdx, setStepIdx] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const strategyRecords = useMemo(
    () => records.filter((r) => r.strategy === strategy),
    [records, strategy]
  );

  // Clamp stepIdx if timeSteps decreased
  const safeIdx = Math.min(stepIdx, Math.max(0, strategyRecords.length - 1));
  const currentStep = strategyRecords[safeIdx];

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setStepIdx((prev) => {
        if (prev + 1 >= strategyRecords.length) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 650);
    return () => window.clearInterval(timer);
  }, [isPlaying, strategyRecords.length]);

  // Also compute VM vs Container fair comparison for the exact same workload
  const vmVsContainer = useMemo(() => {
    const vmRun = runComparativeSimulation({
      ...config,
      virtualizationType: 'Virtual Machines (VMs)',
    });
    const ctRun = runComparativeSimulation({
      ...config,
      virtualizationType: 'Containers (Docker)',
    });
    return {
      vm: vmRun.summary.comparison.find((c) => c.strategy === strategy)!,
      ct: ctRun.summary.comparison.find((c) => c.strategy === strategy)!,
    };
  }, [config, strategy]);

  if (!currentStep) return null;

  const isContainer = config.virtualizationType.includes('Container');
  const nodePrefix = isContainer ? 'CT' : 'VM';
  const nodes = Array.from({ length: currentStep.instances }, (_, i) => {
    // Small deterministic load distribution across nodes (+/- 3%)
    const variance = ((i % 3) - 1) * 2.2;
    const nodeCpu = Math.min(100, Math.max(4, currentStep.cpuUtilization + variance));
    const nodeMem = Math.min(98, Math.max(10, currentStep.memoryUtilization + variance * 0.8));
    return {
      id: `${nodePrefix}-${String(i + 1).padStart(2, '0')}`,
      cpu: Math.round(nodeCpu * 10) / 10,
      mem: Math.round(nodeMem * 10) / 10,
      ramGb: config.ramPerInstanceGb,
    };
  });

  return (
    <div className="space-y-6">
      {/* Header & Playback Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Module 1 · Virtualized Cloud Infrastructure & Live Cluster Topology
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Inspect hypervisor / container allocation and step through automated instance provisioning
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#0D1730] border border-[#1E325C] rounded-lg">
            {(['Fixed Allocation', 'Reactive Scaling', 'Proactive Scaling'] as StrategyName[]).map(
              (s) => (
                <button
                  key={s}
                  onClick={() => setStrategy(s)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    strategy === s
                      ? 'bg-[#172B54] text-sky-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {s}
                </button>
              )
            )}
          </div>
        </div>
      </div>

      {/* Interactive Timeline Scrubber */}
      <div className="bg-[#101C3A] border border-[#1E325C] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                if (!isPlaying && safeIdx >= strategyRecords.length - 1) {
                  setStepIdx(0);
                }
                setIsPlaying((p) => !p);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500 text-slate-950 text-xs font-semibold hover:bg-sky-400 transition-colors whitespace-nowrap"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {isPlaying ? 'Pause' : 'Play Simulation'}
            </button>
            <button
              onClick={() => {
                setIsPlaying(false);
                setStepIdx(0);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0D1730] border border-[#25467D] text-slate-200 text-xs font-medium hover:bg-[#15254A] transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
            <span className="text-slate-400">
              Interval:{' '}
              <span className="font-mono font-semibold text-sky-300">
                {currentStep.timeLabel} / T{String(strategyRecords.length).padStart(2, '0')}
              </span>
            </span>
            <span className="text-slate-400">
              Demand:{' '}
              <span className="font-mono text-slate-100">{currentStep.workloadReq} req/min</span>
            </span>
            <span className="text-slate-400">
              Action:{' '}
              <span
                className={`font-medium ${
                  currentStep.scalingAction.includes('Scale Up')
                    ? 'text-amber-300'
                    : currentStep.scalingAction.includes('Scale Down')
                    ? 'text-emerald-400'
                    : 'text-slate-200'
                }`}
              >
                {currentStep.scalingAction}
              </span>
            </span>
          </div>
        </div>

        <input
          type="range"
          min={0}
          max={Math.max(0, strategyRecords.length - 1)}
          value={safeIdx}
          onChange={(e) => {
            setIsPlaying(false);
            setStepIdx(Number(e.target.value));
          }}
          className="w-full accent-sky-400"
        />
      </div>

      {/* Physical Host -> Hypervisor / Container Layer -> Active Nodes */}
      <div className="bg-[#101C3A] border border-[#1E325C] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#1E2D4D]">
          <div className="flex items-center gap-2.5">
            <Layers className="w-4 h-4 text-sky-400" />
            <div>
              <div className="text-sm font-semibold text-slate-100">
                {isContainer
                  ? 'Container Runtime Layer (Shared Host Kernel)'
                  : 'Type-1 Hypervisor Layer (Isolated Guest OS VMs)'}
              </div>
              <div className="text-xs text-slate-400">
                Active Pool: {currentStep.instances} {isContainer ? 'Containers' : 'Virtual Machines'} ·{' '}
                {currentStep.allocatedRamGb} GB Allocated RAM · Cost ${currentStep.stepCost.toFixed(3)}/interval
              </div>
            </div>
          </div>

          <div className="text-xs font-mono text-slate-300 tabular-nums">
            Cluster CPU: <span className="text-sky-300 font-semibold">{currentStep.cpuUtilization}%</span> · Mem:{' '}
            <span className="text-purple-300 font-semibold">{currentStep.memoryUtilization}%</span>
          </div>
        </div>

        {/* Active Node Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5">
          {nodes.map((node) => {
            const isHot = node.cpu > config.scaleUpThreshold;
            const isLow = node.cpu < config.scaleDownThreshold;
            return (
              <div
                key={node.id}
                className="bg-[#0D1730] border border-[#1E2D4D] rounded-lg p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Server className="w-3.5 h-3.5 text-sky-400" />
                    <span className="font-mono text-xs font-semibold text-slate-100">
                      {node.id}
                    </span>
                  </div>
                  <span
                    className={`text-[11px] font-medium ${
                      isHot
                        ? 'text-red-400'
                        : isLow
                        ? 'text-emerald-400'
                        : 'text-sky-300'
                    }`}
                  >
                    {isHot ? 'High (>70%)' : isLow ? 'Idle (<30%)' : 'Nominal'}
                  </span>
                </div>

                <div className="space-y-1.5 text-[11px] tabular-nums">
                  <div>
                    <div className="flex justify-between text-slate-400 mb-0.5">
                      <span>CPU Load</span>
                      <span className="font-mono text-slate-200">{node.cpu}%</span>
                    </div>
                    <div className="h-1.5 bg-[#080E1E] rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isHot ? 'bg-red-500' : isLow ? 'bg-emerald-500' : 'bg-sky-400'
                        }`}
                        style={{ width: `${node.cpu}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-slate-400 mb-0.5">
                      <span>RAM ({node.ramGb} GB)</span>
                      <span className="font-mono text-slate-200">{node.mem}%</span>
                    </div>
                    <div className="h-1.5 bg-[#080E1E] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-purple-500 rounded-full transition-all duration-300"
                        style={{ width: `${node.mem}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Fair Comparison: Virtual Machines vs Containers */}
      <div className="bg-[#101C3A] border border-[#1E325C] rounded-xl p-5">
        <div className="flex items-center gap-2 mb-3">
          <Cpu className="w-4 h-4 text-sky-400" />
          <h3 className="text-sm font-semibold text-slate-100">
            Virtualization Overhead Benchmark ({strategy})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#0D1730] text-slate-400">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium">Virtualization Type</th>
                <th className="text-right px-4 py-2.5 font-medium">Base OS Overhead</th>
                <th className="text-right px-4 py-2.5 font-medium">Avg CPU %</th>
                <th className="text-right px-4 py-2.5 font-medium">Avg Memory %</th>
                <th className="text-right px-4 py-2.5 font-medium">Avg Instances</th>
                <th className="text-right px-4 py-2.5 font-medium">Avg Latency (ms)</th>
                <th className="text-right px-4 py-2.5 font-medium">Total Cost ($)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2D4D] tabular-nums">
              <tr className="hover:bg-[#132244]">
                <td className="px-4 py-2.5 font-medium text-slate-100">Virtual Machines (VMs)</td>
                <td className="px-4 py-2.5 text-right font-mono text-slate-300">10.5% CPU · 15% RAM</td>
                <td className="px-4 py-2.5 text-right font-mono">{vmVsContainer.vm.avgCpu}%</td>
                <td className="px-4 py-2.5 text-right font-mono">{vmVsContainer.vm.avgMemory}%</td>
                <td className="px-4 py-2.5 text-right font-mono">{vmVsContainer.vm.avgInstances}</td>
                <td className="px-4 py-2.5 text-right font-mono">{vmVsContainer.vm.avgLatencyMs}</td>
                <td className="px-4 py-2.5 text-right font-mono text-sky-300">
                  ${vmVsContainer.vm.totalCost.toFixed(2)}
                </td>
              </tr>
              <tr className="hover:bg-[#132244]">
                <td className="px-4 py-2.5 font-medium text-slate-100">Containers (Docker)</td>
                <td className="px-4 py-2.5 text-right font-mono text-slate-300">3.5% CPU · 6% RAM</td>
                <td className="px-4 py-2.5 text-right font-mono">{vmVsContainer.ct.avgCpu}%</td>
                <td className="px-4 py-2.5 text-right font-mono">{vmVsContainer.ct.avgMemory}%</td>
                <td className="px-4 py-2.5 text-right font-mono">{vmVsContainer.ct.avgInstances}</td>
                <td className="px-4 py-2.5 text-right font-mono">{vmVsContainer.ct.avgLatencyMs}</td>
                <td className="px-4 py-2.5 text-right font-mono text-emerald-400 font-semibold">
                  ${vmVsContainer.ct.totalCost.toFixed(2)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
