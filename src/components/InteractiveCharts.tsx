import React, { useState } from 'react';

export interface SeriesConfig {
  name: string;
  color: string;
  values: number[];
  stepped?: boolean;
  area?: boolean;
}

interface LineChartProps {
  title: string;
  subtitle?: string;
  labels: string[];
  series: SeriesConfig[];
  yUnit?: string;
  yMin?: number;
  yMax?: number;
  thresholds?: { value: number; label: string; color: string }[];
  height?: number;
}

export const InteractiveLineChart: React.FC<LineChartProps> = ({
  title,
  subtitle,
  labels,
  series,
  yUnit = '',
  yMin = 0,
  yMax,
  thresholds = [],
  height = 260,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 680;
  const padLeft = 48;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const allVals = [
    ...series.flatMap((s) => s.values),
    ...thresholds.map((t) => t.value),
  ];
  const computedMax = yMax ?? Math.max(10, Math.ceil((Math.max(...allVals, 10) * 1.12) / 5) * 5);
  const range = Math.max(1, computedMax - yMin);

  const getX = (idx: number) =>
    labels.length <= 1 ? padLeft : padLeft + (idx / (labels.length - 1)) * plotW;

  const getY = (val: number) =>
    padTop + plotH - ((Math.min(computedMax, Math.max(yMin, val)) - yMin) / range) * plotH;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round((yMin + range * f) * 10) / 10);

  const buildPath = (vals: number[], stepped?: boolean) => {
    if (vals.length === 0) return '';
    return vals
      .map((val, idx) => {
        const x = getX(idx);
        const y = getY(val);
        if (idx === 0) return `M ${x} ${y}`;
        if (stepped) {
          const prevY = getY(vals[idx - 1]);
          return `L ${x} ${prevY} L ${x} ${y}`;
        }
        return `L ${x} ${y}`;
      })
      .join(' ');
  };

  return (
    <div className="bg-[#101C3A] border border-[#1E325C] rounded-xl p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
          {subtitle && <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
          {series.map((s) => (
            <span key={s.name} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span
                className="inline-block w-3 h-0.5 rounded"
                style={{ backgroundColor: s.color }}
              />
              {s.name}
            </span>
          ))}
        </div>
      </div>

      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto overflow-visible select-none"
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Horizontal grid lines */}
          {yTicks.map((tick) => {
            const y = getY(tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#1E2D4D"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px] font-mono tabular-nums"
                >
                  {tick}
                  {yUnit}
                </text>
              </g>
            );
          })}

          {/* Threshold lines */}
          {thresholds.map((t) => {
            const y = getY(t.value);
            return (
              <g key={t.label}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke={t.color}
                  strokeDasharray="5 4"
                  strokeWidth="1.5"
                />
                <text
                  x={width - padRight - 4}
                  y={y - 5}
                  textAnchor="end"
                  fill={t.color}
                  className="text-[10px] font-medium"
                >
                  {t.label}
                </text>
              </g>
            );
          })}

          {/* Area fills & lines */}
          {series.map((s) => {
            const pathD = buildPath(s.values, s.stepped);
            const areaD =
              s.area && s.values.length > 0
                ? `${pathD} L ${getX(s.values.length - 1)} ${padTop + plotH} L ${getX(0)} ${
                    padTop + plotH
                  } Z`
                : '';
            return (
              <g key={s.name}>
                {s.area && <path d={areaD} fill={s.color} fillOpacity="0.12" />}
                <path
                  d={pathD}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {s.values.map((v, idx) => (
                  <circle
                    key={idx}
                    cx={getX(idx)}
                    cy={getY(v)}
                    r={hoverIdx === idx ? 4.5 : 2.5}
                    fill={s.color}
                    stroke="#0A1124"
                    strokeWidth="1"
                  />
                ))}
              </g>
            );
          })}

          {/* X-axis labels */}
          {labels.map((lbl, idx) => {
            const step = Math.max(1, Math.ceil(labels.length / 8));
            if (idx % step !== 0 && idx !== labels.length - 1) return null;
            return (
              <text
                key={lbl}
                x={getX(idx)}
                y={height - 10}
                textAnchor="middle"
                className="fill-slate-400 text-[10px] font-mono"
              >
                {lbl}
              </text>
            );
          })}

          {/* Hover crosshair & invisible hit zones */}
          {hoverIdx !== null && (
            <line
              x1={getX(hoverIdx)}
              y1={padTop}
              x2={getX(hoverIdx)}
              y2={padTop + plotH}
              stroke="#38BDF8"
              strokeOpacity="0.45"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          )}

          {labels.map((_, idx) => {
            const bandW = plotW / Math.max(1, labels.length - 1);
            return (
              <rect
                key={idx}
                x={getX(idx) - bandW / 2}
                y={padTop}
                width={bandW}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(idx)}
              />
            );
          })}
        </svg>

        {hoverIdx !== null && (
          <div className="mt-2 flex flex-wrap items-center gap-4 px-3 py-2 rounded-lg bg-[#0D1730] border border-[#1E325C] text-xs tabular-nums">
            <span className="font-mono font-semibold text-sky-400">{labels[hoverIdx]}</span>
            {series.map((s) => (
              <span key={s.name} className="text-slate-200">
                <span className="text-slate-400">{s.name}: </span>
                <span className="font-mono font-medium">
                  {s.values[hoverIdx]?.toFixed(2)}
                  {yUnit}
                </span>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

interface GroupedBarProps {
  title: string;
  subtitle?: string;
  categories: string[];
  groups: { name: string; color: string; values: number[] }[];
  unitPrefix?: string;
  unitSuffix?: string;
  height?: number;
}

export const InteractiveBarChart: React.FC<GroupedBarProps> = ({
  title,
  subtitle,
  categories,
  groups,
  unitPrefix = '',
  unitSuffix = '',
  height = 250,
}) => {
  const [hovered, setHovered] = useState<{ cat: number; grp: number } | null>(null);

  const width = 640;
  const padLeft = 52;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxVal = Math.max(1, ...groups.flatMap((g) => g.values)) * 1.15;
  const catWidth = plotW / Math.max(1, categories.length);
  const barWidth = Math.min(34, (catWidth * 0.72) / Math.max(1, groups.length));

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(maxVal * f * 100) / 100);

  return (
    <div className="bg-[#101C3A] border border-[#1E325C] rounded-xl p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
          {subtitle && <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
          {groups.map((g) => (
            <span key={g.name} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span
                className="inline-block w-2.5 h-2.5 rounded-sm"
                style={{ backgroundColor: g.color }}
              />
              {g.name}
            </span>
          ))}
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto select-none">
        {yTicks.map((t) => {
          const y = padTop + plotH - (t / maxVal) * plotH;
          return (
            <g key={t}>
              <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke="#1E2D4D" />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono tabular-nums"
              >
                {unitPrefix}
                {t}
                {unitSuffix}
              </text>
            </g>
          );
        })}

        {categories.map((cat, catIdx) => {
          const groupTotalW = groups.length * barWidth + (groups.length - 1) * 4;
          const startX = padLeft + catIdx * catWidth + (catWidth - groupTotalW) / 2;

          return (
            <g key={cat}>
              {groups.map((g, grpIdx) => {
                const val = g.values[catIdx] ?? 0;
                const barH = Math.max(2, (val / maxVal) * plotH);
                const x = startX + grpIdx * (barWidth + 4);
                const y = padTop + plotH - barH;
                const isActive = hovered?.cat === catIdx && hovered?.grp === grpIdx;

                return (
                  <g
                    key={g.name}
                    onMouseEnter={() => setHovered({ cat: catIdx, grp: grpIdx })}
                    onMouseLeave={() => setHovered(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={x}
                      y={y}
                      width={barWidth}
                      height={barH}
                      rx="3"
                      fill={g.color}
                      fillOpacity={isActive ? 1 : 0.85}
                    />
                    {isActive && (
                      <text
                        x={x + barWidth / 2}
                        y={y - 6}
                        textAnchor="middle"
                        className="fill-slate-100 text-[10px] font-mono font-semibold tabular-nums"
                      >
                        {unitPrefix}
                        {val.toFixed(2)}
                        {unitSuffix}
                      </text>
                    )}
                  </g>
                );
              })}

              <text
                x={padLeft + catIdx * catWidth + catWidth / 2}
                y={height - 12}
                textAnchor="middle"
                className="fill-slate-300 text-[11px] font-medium"
              >
                {cat}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
