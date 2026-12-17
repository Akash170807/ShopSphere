import { useState } from 'react';

export interface ChartDatum {
  label: string;
  value: number;
  secondaryValue?: number;
  color?: string;
}

const DEFAULT_PALETTE = [
  '#1E3A8A', // Navy
  '#7C3AED', // Purple accent
  '#0284C7', // Sky
  '#059669', // Emerald
  '#D97706', // Amber
  '#4F46E5', // Indigo
];

export function BarChart({
  data,
  valueFormatter = (v) => String(v),
  height = 240,
  barColor = '#1E3A8A',
  accentColor = '#7C3AED',
}: {
  data: ChartDatum[];
  valueFormatter?: (val: number) => string;
  height?: number;
  barColor?: string;
  accentColor?: string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-48 text-sm text-slate-500 dark:text-slate-400">
        No chart data available for this period.
      </div>
    );
  }

  const maxVal = Math.max(...data.map((d) => d.value), 1);
  const svgWidth = 640;
  const paddingLeft = 56;
  const paddingRight = 16;
  const paddingTop = 20;
  const paddingBottom = 34;
  const chartW = svgWidth - paddingLeft - paddingRight;
  const chartH = height - paddingTop - paddingBottom;
  const slotW = chartW / data.length;
  const barW = Math.min(36, Math.max(12, slotW * 0.56));

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 ${svgWidth} ${height}`}
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label="Bar chart"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
          const y = paddingTop + chartH * (1 - tick);
          const val = Math.round(maxVal * tick);
          return (
            <g key={tick}>
              <line
                x1={paddingLeft}
                x2={svgWidth - paddingRight}
                y1={y}
                y2={y}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800"
                strokeDasharray={tick === 0 ? undefined : '3 3'}
              />
              <text
                x={paddingLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono tabular-nums"
              >
                {val >= 1000 ? `${Math.round(val / 1000)}k` : val}
              </text>
            </g>
          );
        })}

        {data.map((d, idx) => {
          const x = paddingLeft + idx * slotW + (slotW - barW) / 2;
          const barH = Math.max(2, (d.value / maxVal) * chartH);
          const y = paddingTop + chartH - barH;
          const isHovered = hoveredIdx === idx;

          return (
            <g
              key={d.label}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              <rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                rx={4}
                fill={isHovered ? accentColor : d.color || barColor}
                className="transition-colors duration-150"
              />
              <text
                x={x + barW / 2}
                y={height - 10}
                textAnchor="middle"
                className="fill-slate-500 dark:fill-slate-400 text-[11px]"
              >
                {d.label.length > 9 ? `${d.label.slice(0, 8)}…` : d.label}
              </text>
            </g>
          );
        })}
      </svg>

      {hoveredIdx !== null && data[hoveredIdx] && (
        <div className="mt-2 flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-200">
            {data[hoveredIdx].label}
          </span>
          <span className="font-mono font-semibold tabular-nums text-[#0F1E3D] dark:text-violet-300">
            {valueFormatter(data[hoveredIdx].value)}
            {data[hoveredIdx].secondaryValue !== undefined
              ? ` · ${data[hoveredIdx].secondaryValue} orders`
              : ''}
          </span>
        </div>
      )}
    </div>
  );
}

export function LineChart({
  data,
  valueFormatter = (v) => String(v),
  height = 240,
  strokeColor = '#7C3AED',
}: {
  data: ChartDatum[];
  valueFormatter?: (val: number) => string;
  height?: number;
  strokeColor?: string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-48 text-sm text-slate-500 dark:text-slate-400">
        No trend data available.
      </div>
    );
  }

  const maxVal = Math.max(...data.map((d) => d.value), 1);
  const svgWidth = 640;
  const paddingLeft = 56;
  const paddingRight = 20;
  const paddingTop = 20;
  const paddingBottom = 34;
  const chartW = svgWidth - paddingLeft - paddingRight;
  const chartH = height - paddingTop - paddingBottom;

  const points = data.map((d, idx) => {
    const x =
      data.length === 1
        ? paddingLeft + chartW / 2
        : paddingLeft + (idx / (data.length - 1)) * chartW;
    const y = paddingTop + chartH - (d.value / maxVal) * chartH;
    return { x, y, ...d };
  });

  const linePath = points
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(
          paddingTop + chartH
        ).toFixed(1)} L ${points[0].x.toFixed(1)} ${(paddingTop + chartH).toFixed(1)} Z`
      : '';

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 ${svgWidth} ${height}`}
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label="Line chart"
      >
        <defs>
          <linearGradient id="shopsphereLineGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.22" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
          const y = paddingTop + chartH * (1 - tick);
          const val = Math.round(maxVal * tick);
          return (
            <g key={tick}>
              <line
                x1={paddingLeft}
                x2={svgWidth - paddingRight}
                y1={y}
                y2={y}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800"
                strokeDasharray={tick === 0 ? undefined : '3 3'}
              />
              <text
                x={paddingLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono tabular-nums"
              >
                {val >= 1000 ? `${Math.round(val / 1000)}k` : val}
              </text>
            </g>
          );
        })}

        {areaPath && <path d={areaPath} fill="url(#shopsphereLineGrad)" />}
        {linePath && (
          <path
            d={linePath}
            fill="none"
            stroke={strokeColor}
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {points.map((pt, idx) => (
          <g
            key={pt.label}
            onMouseEnter={() => setHoveredIdx(idx)}
            onMouseLeave={() => setHoveredIdx(null)}
            className="cursor-pointer"
          >
            <circle
              cx={pt.x}
              cy={pt.y}
              r={hoveredIdx === idx ? 6 : 4}
              fill={hoveredIdx === idx ? '#0F1E3D' : strokeColor}
              stroke="#ffffff"
              strokeWidth={2}
            />
            <text
              x={pt.x}
              y={height - 10}
              textAnchor="middle"
              className="fill-slate-500 dark:fill-slate-400 text-[11px]"
            >
              {pt.label}
            </text>
          </g>
        ))}
      </svg>

      {hoveredIdx !== null && points[hoveredIdx] && (
        <div className="mt-2 flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-200">
            {points[hoveredIdx].label}
          </span>
          <span className="font-mono font-semibold tabular-nums text-[#0F1E3D] dark:text-violet-300">
            {valueFormatter(points[hoveredIdx].value)}
          </span>
        </div>
      )}
    </div>
  );
}

export function PieChart({
  data,
  valueFormatter = (v) => String(v),
}: {
  data: ChartDatum[];
  valueFormatter?: (val: number) => string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const total = data.reduce((sum, item) => sum + Math.max(0, item.value), 0);

  if (data.length === 0 || total === 0) {
    return (
      <div className="flex items-center justify-center h-48 text-sm text-slate-500 dark:text-slate-400">
        No distribution data available.
      </div>
    );
  }

  const size = 180;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 72;
  const innerRadius = 44;

  let cumulativeAngle = -Math.PI / 2;

  const slices = data.map((d, idx) => {
    const val = Math.max(0, d.value);
    const angle = (val / total) * Math.PI * 2;
    const startAngle = cumulativeAngle;
    const endAngle = cumulativeAngle + angle;
    cumulativeAngle = endAngle;

    const x1 = cx + radius * Math.cos(startAngle);
    const y1 = cy + radius * Math.sin(startAngle);
    const x2 = cx + radius * Math.cos(endAngle);
    const y2 = cy + radius * Math.sin(endAngle);

    const ix1 = cx + innerRadius * Math.cos(endAngle);
    const iy1 = cy + innerRadius * Math.sin(endAngle);
    const ix2 = cx + innerRadius * Math.cos(startAngle);
    const iy2 = cy + innerRadius * Math.sin(startAngle);

    const largeArc = angle > Math.PI ? 1 : 0;
    const path =
      data.length === 1
        ? `M ${cx} ${cy - radius} A ${radius} ${radius} 0 1 1 ${cx - 0.01} ${
            cy - radius
          } L ${cx - 0.01} ${cy - innerRadius} A ${innerRadius} ${innerRadius} 0 1 0 ${cx} ${
            cy - innerRadius
          } Z`
        : `M ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2} L ${ix1} ${iy1} A ${innerRadius} ${innerRadius} 0 ${largeArc} 0 ${ix2} ${iy2} Z`;

    return {
      ...d,
      color: d.color || DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length],
      path,
      percentage: Math.round((val / total) * 100),
    };
  });

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative shrink-0">
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Pie chart">
          {slices.map((slice, idx) => (
            <path
              key={slice.label}
              d={slice.path}
              fill={slice.color}
              opacity={hoveredIdx === null || hoveredIdx === idx ? 1 : 0.45}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer transition-opacity duration-150"
            />
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {hoveredIdx !== null ? slices[hoveredIdx].label.slice(0, 10) : 'Total'}
          </span>
          <span className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {hoveredIdx !== null ? `${slices[hoveredIdx].percentage}%` : valueFormatter(total)}
          </span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2">
        {slices.map((slice, idx) => (
          <div
            key={slice.label}
            onMouseEnter={() => setHoveredIdx(idx)}
            onMouseLeave={() => setHoveredIdx(null)}
            className={`flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
              hoveredIdx === idx
                ? 'bg-slate-100 dark:bg-slate-800'
                : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: slice.color }}
              />
              <span className="text-slate-700 dark:text-slate-300 truncate">
                {slice.label}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
              <span className="text-slate-500 dark:text-slate-400">{slice.percentage}%</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {valueFormatter(slice.value)}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
