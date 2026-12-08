export type VirtualizationType = 'Virtual Machines (VMs)' | 'Containers (Docker)';
export type WorkloadPattern =
  | 'Sudden Traffic Spike'
  | 'Steady Load'
  | 'Gradual Ramp-Up'
  | 'Cyclic / Diurnal Wave'
  | 'Custom Sequence';

export type StrategyName = 'Fixed Allocation' | 'Reactive Scaling' | 'Proactive Scaling';

export interface SimulationConfig {
  experimentName: string;
  virtualizationType: VirtualizationType;
  workloadPattern: WorkloadPattern;
  timeSteps: number;
  baseLoad: number;
  peakMultiplier: number;
  customWorkload?: number[];
  fixedInstances: number;
  initialInstances: number;
  minInstances: number;
  maxInstances: number;
  scaleUpThreshold: number;
  scaleDownThreshold: number;
  instanceCapacityReq: number;
  ramPerInstanceGb: number;
  serverCostPerHour: number;
  memoryCostPerGbHour: number;
}

export interface SimulationStepRecord {
  step: number;
  timeLabel: string;
  strategy: StrategyName;
  workloadReq: number;
  instances: number;
  allocatedRamGb: number;
  cpuUtilization: number;
  memoryUtilization: number;
  networkMbps: number;
  responseTimeMs: number;
  serverCost: number;
  memoryCost: number;
  stepCost: number;
  idleWasteCost: number;
  slaBreach: number;
  scalingAction: string;
}

export interface StrategyComparisonRow {
  strategy: StrategyName;
  avgCpu: number;
  peakCpu: number;
  avgMemory: number;
  avgInstances: number;
  maxInstances: number;
  serverCost: number;
  memoryCost: number;
  totalCost: number;
  idleWaste: number;
  costPer1kReq: number;
  avgLatencyMs: number;
  slaBreaches: number;
  scalingEvents: number;
}

export interface SimulationSummary {
  experimentName: string;
  virtualizationType: VirtualizationType;
  workloadPattern: WorkloadPattern;
  timeSteps: number;
  totalRequests: number;
  recommendedStrategy: StrategyName;
  costSavingsPct: number;
  comparison: StrategyComparisonRow[];
}

export interface SavedExperiment {
  id: number;
  experimentName: string;
  createdAt: string;
  config: SimulationConfig;
  summary: SimulationSummary;
  records: SimulationStepRecord[];
}

export const DEFAULT_CONFIG: SimulationConfig = {
  experimentName: 'Flash Sale Spike Test',
  virtualizationType: 'Virtual Machines (VMs)',
  workloadPattern: 'Sudden Traffic Spike',
  timeSteps: 24,
  baseLoad: 300,
  peakMultiplier: 2.8,
  fixedInstances: 4,
  initialInstances: 2,
  minInstances: 1,
  maxInstances: 12,
  scaleUpThreshold: 70,
  scaleDownThreshold: 30,
  instanceCapacityReq: 150,
  ramPerInstanceGb: 4,
  serverCostPerHour: 0.12,
  memoryCostPerGbHour: 0.015,
};

export function generateWorkload(config: SimulationConfig): number[] {
  const steps = Math.max(6, Math.round(config.timeSteps));
  const base = Math.max(50, config.baseLoad);
  const peak = Math.max(1, config.peakMultiplier);

  if (config.workloadPattern === 'Custom Sequence' && config.customWorkload && config.customWorkload.length > 0) {
    const vals = config.customWorkload.map((v) => Math.max(10, Number(v)));
    while (vals.length < steps) {
      vals.push(vals[vals.length - 1]);
    }
    return vals.slice(0, steps).map((v) => Math.round(v * 100) / 100);
  }

  const workload: number[] = [];
  for (let t = 0; t < steps; t++) {
    const progress = t / Math.max(1, steps - 1);
    let req = base;

    if (config.workloadPattern === 'Steady Load') {
      req = base * (1.0 + 0.12 * Math.sin(t * 0.9));
    } else if (config.workloadPattern === 'Sudden Traffic Spike') {
      if (progress >= 0.3 && progress <= 0.62) {
        req = base * peak;
      } else if ((progress >= 0.22 && progress < 0.3) || (progress > 0.62 && progress <= 0.72)) {
        req = base * (1.0 + (peak - 1.0) * 0.55);
      } else {
        req = base * (0.85 + 0.1 * Math.sin(t * 0.8));
      }
    } else if (config.workloadPattern === 'Gradual Ramp-Up') {
      req = base * (0.7 + (peak - 0.7) * progress);
    } else if (config.workloadPattern === 'Cyclic / Diurnal Wave') {
      const cycle = 0.5 * (1.0 - Math.cos(2.0 * Math.PI * progress * 2.0));
      req = base * (0.65 + (peak - 0.65) * cycle);
    }

    workload.push(Math.round(Math.max(20, req) * 100) / 100);
  }
  return workload;
}

function getVirtualizationProfile(virtType: VirtualizationType) {
  if (virtType.includes('Container')) {
    return {
      cpuOverheadPct: 3.5,
      memOverheadPct: 6.0,
      bootPenaltyMs: 12.0,
      efficiencyFactor: 1.08,
    };
  }
  return {
    cpuOverheadPct: 10.5,
    memOverheadPct: 15.0,
    bootPenaltyMs: 45.0,
    efficiencyFactor: 1.0,
  };
}

function computeStepMetrics(
  workloadReq: number,
  instances: number,
  config: SimulationConfig,
  virtProfile: ReturnType<typeof getVirtualizationProfile>,
  justScaledUp: boolean
) {
  const effectiveCapacity = instances * config.instanceCapacityReq * virtProfile.efficiencyFactor;
  const rawCpu = (workloadReq / Math.max(1, effectiveCapacity)) * 75.0 + virtProfile.cpuOverheadPct;
  const cpuUtilization = Math.min(100, Math.max(5, Math.round(rawCpu * 100) / 100));

  const rawMem =
    virtProfile.memOverheadPct +
    (workloadReq / Math.max(1, instances * config.instanceCapacityReq)) * 52.0;
  const memoryUtilization = Math.min(98, Math.max(12, Math.round(rawMem * 100) / 100));

  const networkMbps = Math.round(workloadReq * 0.085 * 100) / 100;

  const baseLatency = 42.0 + (justScaledUp ? virtProfile.bootPenaltyMs : 0);
  let saturationPenalty = 0;
  if (cpuUtilization > 85) {
    saturationPenalty = Math.pow(cpuUtilization - 85, 1.75) * 4.5;
  } else if (cpuUtilization > 70) {
    saturationPenalty = (cpuUtilization - 70) * 3.2;
  } else {
    saturationPenalty = cpuUtilization * 0.45;
  }
  const responseTimeMs = Math.round((baseLatency + saturationPenalty) * 100) / 100;

  const serverCost = Math.round(instances * config.serverCostPerHour * 10000) / 10000;
  const memoryCost =
    Math.round(instances * config.ramPerInstanceGb * config.memoryCostPerGbHour * 10000) / 10000;
  const stepCost = Math.round((serverCost + memoryCost) * 10000) / 10000;

  const utilizationRatio = Math.min(1.0, cpuUtilization / 75.0);
  const idleWasteCost = Math.round(stepCost * Math.max(0, 1.0 - utilizationRatio) * 10000) / 10000;

  const slaBreach = cpuUtilization > 85 || responseTimeMs > 200 ? 1 : 0;

  return {
    cpuUtilization,
    memoryUtilization,
    networkMbps,
    responseTimeMs,
    serverCost,
    memoryCost,
    stepCost,
    idleWasteCost,
    slaBreach,
  };
}

function simulateStrategy(
  strategy: StrategyName,
  workload: number[],
  config: SimulationConfig
): SimulationStepRecord[] {
  const virtProfile = getVirtualizationProfile(config.virtualizationType);
  const records: SimulationStepRecord[] = [];

  let currentInstances =
    strategy === 'Fixed Allocation'
      ? Math.max(config.minInstances, Math.min(config.maxInstances, config.fixedInstances))
      : Math.max(config.minInstances, Math.min(config.maxInstances, config.initialInstances));

  let pendingInstances = currentInstances;
  let justScaledUp = false;

  for (let t = 0; t < workload.length; t++) {
    const req = workload[t];
    if (strategy === 'Reactive Scaling') {
      justScaledUp = pendingInstances > currentInstances;
      currentInstances = pendingInstances;
    }

    let metrics = computeStepMetrics(req, currentInstances, config, virtProfile, justScaledUp);
    const cpu = metrics.cpuUtilization;
    let action = 'No Change (Optimal)';

    if (strategy === 'Fixed Allocation') {
      action = 'Fixed Capacity (Static)';
    } else if (strategy === 'Reactive Scaling') {
      if (cpu > config.scaleUpThreshold && currentInstances < config.maxInstances) {
        const stepDelta = cpu > 90 && currentInstances + 2 <= config.maxInstances ? 2 : 1;
        pendingInstances = currentInstances + stepDelta;
        action = `Scale Up (+${stepDelta}) | CPU ${cpu.toFixed(1)}% > ${config.scaleUpThreshold}%`;
      } else if (cpu < config.scaleDownThreshold && currentInstances > config.minInstances) {
        pendingInstances = currentInstances - 1;
        action = `Scale Down (-1) | CPU ${cpu.toFixed(1)}% < ${config.scaleDownThreshold}%`;
      } else {
        pendingInstances = currentInstances;
      }
    } else if (strategy === 'Proactive Scaling') {
      let predictedReq = req;
      if (t >= 2) {
        const recentSlope = workload[t] - workload[t - 1];
        const prevSlope = workload[t - 1] - workload[t - 2];
        predictedReq = Math.max(20, req + 0.65 * recentSlope + 0.35 * prevSlope);
      } else if (t === 1) {
        predictedReq = Math.max(20, req + 0.7 * (workload[1] - workload[0]));
      }

      if (t + 1 < workload.length) {
        predictedReq = 0.45 * predictedReq + 0.55 * workload[t + 1];
      }

      const predictedMetrics = computeStepMetrics(
        predictedReq,
        currentInstances,
        config,
        virtProfile,
        false
      );
      const predictedCpu = predictedMetrics.cpuUtilization;
      justScaledUp = false;

      if (
        (predictedCpu > config.scaleUpThreshold || cpu > config.scaleUpThreshold) &&
        currentInstances < config.maxInstances
      ) {
        const needed = Math.ceil(
          (Math.max(req, predictedReq) * 75.0) /
            (Math.max(1, config.scaleUpThreshold - virtProfile.cpuOverheadPct - 5.0) *
              config.instanceCapacityReq *
              virtProfile.efficiencyFactor)
        );
        const target = Math.min(config.maxInstances, Math.max(currentInstances + 1, needed));
        const delta = target - currentInstances;
        if (delta > 0) {
          currentInstances = target;
          justScaledUp = true;
          metrics = computeStepMetrics(req, currentInstances, config, virtProfile, true);
          action = `Proactive Scale Up (+${delta}) | Forecast CPU ${predictedCpu.toFixed(1)}%`;
        }
      } else if (
        predictedCpu < config.scaleDownThreshold &&
        cpu < config.scaleDownThreshold &&
        currentInstances > config.minInstances
      ) {
        currentInstances -= 1;
        metrics = computeStepMetrics(req, currentInstances, config, virtProfile, false);
        action = `Proactive Scale Down (-1) | Forecast CPU ${predictedCpu.toFixed(1)}%`;
      }
    }

    records.push({
      step: t + 1,
      timeLabel: `T${String(t + 1).padStart(2, '0')}`,
      strategy,
      workloadReq: req,
      instances: currentInstances,
      allocatedRamGb: Math.round(currentInstances * config.ramPerInstanceGb * 10) / 10,
      cpuUtilization: metrics.cpuUtilization,
      memoryUtilization: metrics.memoryUtilization,
      networkMbps: metrics.networkMbps,
      responseTimeMs: metrics.responseTimeMs,
      serverCost: metrics.serverCost,
      memoryCost: metrics.memoryCost,
      stepCost: metrics.stepCost,
      idleWasteCost: metrics.idleWasteCost,
      slaBreach: metrics.slaBreach,
      scalingAction: action,
    });
  }

  return records;
}

export function runComparativeSimulation(config: SimulationConfig): {
  records: SimulationStepRecord[];
  summary: SimulationSummary;
} {
  const workload = generateWorkload(config);
  const strategies: StrategyName[] = ['Fixed Allocation', 'Reactive Scaling', 'Proactive Scaling'];

  const allRecords: SimulationStepRecord[] = [];
  const comparison: StrategyComparisonRow[] = [];
  const totalRequests = workload.reduce((acc, v) => acc + v, 0);

  for (const strategy of strategies) {
    const rows = simulateStrategy(strategy, workload, config);
    allRecords.push(...rows);

    const n = rows.length;
    const totalCost = Math.round(rows.reduce((s, r) => s + r.stepCost, 0) * 100) / 100;
    const serverCost = Math.round(rows.reduce((s, r) => s + r.serverCost, 0) * 100) / 100;
    const memoryCost = Math.round(rows.reduce((s, r) => s + r.memoryCost, 0) * 100) / 100;
    const idleWaste = Math.round(rows.reduce((s, r) => s + r.idleWasteCost, 0) * 100) / 100;
    const avgCpu = Math.round((rows.reduce((s, r) => s + r.cpuUtilization, 0) / n) * 100) / 100;
    const peakCpu = Math.round(Math.max(...rows.map((r) => r.cpuUtilization)) * 100) / 100;
    const avgMemory =
      Math.round((rows.reduce((s, r) => s + r.memoryUtilization, 0) / n) * 100) / 100;
    const avgInstances = Math.round((rows.reduce((s, r) => s + r.instances, 0) / n) * 100) / 100;
    const maxInstances = Math.max(...rows.map((r) => r.instances));
    const avgLatencyMs =
      Math.round((rows.reduce((s, r) => s + r.responseTimeMs, 0) / n) * 100) / 100;
    const slaBreaches = rows.reduce((s, r) => s + r.slaBreach, 0);
    const scalingEvents = rows.filter(
      (r) => r.scalingAction.includes('Scale Up') || r.scalingAction.includes('Scale Down')
    ).length;
    const costPer1kReq = Math.round((totalCost / Math.max(1, totalRequests)) * 1000 * 10000) / 10000;

    comparison.push({
      strategy,
      avgCpu,
      peakCpu,
      avgMemory,
      avgInstances,
      maxInstances,
      serverCost,
      memoryCost,
      totalCost,
      idleWaste,
      costPer1kReq,
      avgLatencyMs,
      slaBreaches,
      scalingEvents,
    });
  }

  const fixed = comparison.find((c) => c.strategy === 'Fixed Allocation')!;
  const reactive = comparison.find((c) => c.strategy === 'Reactive Scaling')!;
  const proactive = comparison.find((c) => c.strategy === 'Proactive Scaling')!;

  const reactiveScore = reactive.totalCost + reactive.slaBreaches * 0.45;
  const proactiveScore = proactive.totalCost + proactive.slaBreaches * 0.45;

  let recommendedStrategy: StrategyName = 'Proactive Scaling';
  if (proactiveScore <= reactiveScore && proactive.totalCost <= fixed.totalCost * 1.15) {
    recommendedStrategy = 'Proactive Scaling';
  } else if (reactive.totalCost < fixed.totalCost) {
    recommendedStrategy = 'Reactive Scaling';
  } else {
    recommendedStrategy = 'Fixed Allocation';
  }

  const bestDynamicCost = Math.min(reactive.totalCost, proactive.totalCost);
  const costSavingsPct =
    Math.round(((fixed.totalCost - bestDynamicCost) / Math.max(0.01, fixed.totalCost)) * 1000) / 10;

  return {
    records: allRecords,
    summary: {
      experimentName: config.experimentName,
      virtualizationType: config.virtualizationType,
      workloadPattern: config.workloadPattern,
      timeSteps: config.timeSteps,
      totalRequests: Math.round(totalRequests),
      recommendedStrategy,
      costSavingsPct,
      comparison,
    },
  };
}
