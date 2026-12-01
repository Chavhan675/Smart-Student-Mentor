import React, { useMemo, useState } from 'react';
import { BookOpen, Minus, TrendingDown, TrendingUp } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  buildGrowthComparisonData,
  GROWTH_DIMENSIONS,
  type GrowthDimensionComparison,
  type GrowthTrendRow,
} from '../lib/mte-utils.ts';
import type { GrowthMetric } from '../types/mte.ts';

interface GrowthComparisonChartProps {
  metrics: GrowthMetric[];
  height?: number;
  compact?: boolean;
}

type ChartViewMode = 'change' | 'compare' | 'trend';

interface ChangeChartPoint {
  label: string;
  delta: number;
  currentScore: number;
  previousScore: number;
  direction: GrowthDimensionComparison['direction'];
}

interface CompareChartPoint {
  label: string;
  previousScore: number;
  currentScore: number;
  delta: number;
  direction: GrowthDimensionComparison['direction'];
}

const DIRECTION_COLOR = {
  increasing: '#059669',
  decreasing: '#E11D48',
  steady: '#64748B',
  baseline: '#0F5C4D',
} as const;

export const GrowthComparisonChart: React.FC<GrowthComparisonChartProps> = ({
  metrics,
  height = 260,
  compact = false,
}) => {
  const [selectedCurrentId, setSelectedCurrentId] = useState('');
  const [selectedPreviousId, setSelectedPreviousId] = useState('');
  const [viewMode, setViewMode] = useState<ChartViewMode>('change');

  const comparison = useMemo(
    () =>
      buildGrowthComparisonData(metrics, {
        currentSubmissionId: selectedCurrentId || undefined,
        previousSubmissionId: selectedPreviousId || undefined,
      }),
    [metrics, selectedCurrentId, selectedPreviousId]
  );

  const hasMultipleMonths = comparison.sortedMetrics.length >= 2 && Boolean(comparison.previousMetric);

  const changeData: ChangeChartPoint[] = useMemo(
    () =>
      comparison.dimensions.map((d) => ({
        label: d.label,
        delta: d.delta ?? 0,
        currentScore: d.currentScore,
        previousScore: d.previousScore ?? 0,
        direction: d.direction,
      })),
    [comparison.dimensions]
  );

  const compareData: CompareChartPoint[] = useMemo(
    () =>
      comparison.dimensions.map((d) => ({
        label: d.label,
        previousScore: d.previousScore ?? 0,
        currentScore: d.currentScore,
        delta: d.delta ?? 0,
        direction: d.direction,
      })),
    [comparison.dimensions]
  );

  const maxAbsDelta = useMemo(() => {
    const raw = changeData.reduce((acc, item) => Math.max(acc, Math.abs(item.delta)), 0);
    return Math.max(1.5, Math.ceil((raw + 0.5) * 2) / 2);
  }, [changeData]);

  if (metrics.length === 0 || !comparison.currentMetric) {
    return (
      <div className="flex-1 min-h-[260px] flex flex-col items-center justify-center text-center p-6 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg space-y-2">
        <BookOpen className="w-6 h-6 text-slate-400" />
        <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
          Your growth chart appears after your first MTE submission.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Controls & Comparison Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {hasMultipleMonths && comparison.previousMetric ? (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <span className="font-medium text-slate-900 dark:text-slate-100">
              {comparison.previousMetric.monthLabel} → {comparison.currentMetric.monthLabel}
            </span>
            <span className="text-slate-400">·</span>
            <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-medium">
              {comparison.increasingCount} increasing
            </span>
            <span className="text-slate-400">·</span>
            <span className="font-mono tabular-nums text-rose-700 dark:text-rose-400 font-medium">
              {comparison.decreasingCount} decreasing
            </span>
            {comparison.steadyCount > 0 && (
              <>
                <span className="text-slate-400">·</span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {comparison.steadyCount} steady
                </span>
              </>
            )}
          </div>
        ) : (() => {
          const ranked = [...comparison.dimensions].sort((a, b) => b.currentScore - a.currentScore);
          const strongest = ranked[0];
          const nextFocus = ranked[ranked.length - 1];
          const allEqual = strongest && nextFocus && strongest.currentScore === nextFocus.currentScore;
          return (
            <p className="text-xs text-slate-600 dark:text-slate-300">
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {comparison.currentMetric.monthLabel}
              </span>
              {' · '}
              {allEqual && strongest
                ? `Steady ${strongest.currentScore}/10 across all ${comparison.dimensions.length} growth areas.`
                : strongest && nextFocus
                ? `Strongest in ${strongest.label} (${strongest.currentScore}/10), with room to grow ${nextFocus.label} (${nextFocus.currentScore}/10) next month.`
                : 'Your growth profile is recorded and ready for next month comparison.'}
            </p>
          );
        })()}

        {hasMultipleMonths && (
          <div className="flex flex-wrap items-center gap-2">
            {comparison.sortedMetrics.length >= 3 && !compact && (
              <div className="flex items-center gap-1.5 text-xs">
                <select
                  aria-label="Previous comparison month"
                  value={comparison.previousMetric?.submissionId || ''}
                  onChange={(e) => setSelectedPreviousId(e.target.value)}
                  className="px-2 py-1 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200"
                >
                  {comparison.sortedMetrics
                    .filter((m) => m.submissionId !== comparison.currentMetric?.submissionId)
                    .map((m) => (
                      <option key={m.submissionId} value={m.submissionId}>
                        Prev: {m.monthLabel}
                      </option>
                    ))}
                </select>
                <span className="text-slate-400">→</span>
                <select
                  aria-label="Current comparison month"
                  value={comparison.currentMetric.submissionId}
                  onChange={(e) => {
                    const nextCur = e.target.value;
                    setSelectedCurrentId(nextCur);
                    if (selectedPreviousId === nextCur) {
                      setSelectedPreviousId('');
                    }
                  }}
                  className="px-2 py-1 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200"
                >
                  {comparison.sortedMetrics.map((m) => (
                    <option key={m.submissionId} value={m.submissionId}>
                      Curr: {m.monthLabel}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
              {(
                [
                  { id: 'change', label: 'Up / Down' },
                  { id: 'compare', label: 'Prev vs Curr' },
                  { id: 'trend', label: 'Monthly Trend' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setViewMode(tab.id)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                    viewMode === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Main Chart Surface */}
      <div style={{ height }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          {!hasMultipleMonths ? (
            <BarChart data={comparison.dimensions} margin={{ top: 18, right: 12, left: -12, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} />
              <YAxis domain={[0, 10]} tick={{ fontSize: 11 }} />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const item = payload[0].payload as GrowthDimensionComparison;
                  return (
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 shadow-lg text-xs space-y-1">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{item.label}</p>
                      <p className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {comparison.currentMetric?.monthLabel}: {item.currentScore}/10 (Baseline)
                      </p>
                    </div>
                  );
                }}
              />
              <Bar dataKey="currentScore" name={comparison.currentMetric.monthLabel} radius={[4, 4, 0, 0]}>
                {comparison.dimensions.map((d) => (
                  <Cell key={d.key} fill={d.color} />
                ))}
                <LabelList
                  dataKey="currentScore"
                  position="top"
                  formatter={(v: unknown) => `${v}`}
                  style={{ fontSize: 11, fill: '#64748b', fontFamily: 'monospace' }}
                />
              </Bar>
            </BarChart>
          ) : viewMode === 'change' ? (
            <BarChart data={changeData} margin={{ top: 24, right: 12, left: -8, bottom: 22 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} />
              <YAxis
                domain={[-maxAbsDelta, maxAbsDelta]}
                tick={{ fontSize: 11 }}
                tickFormatter={(v) => (v > 0 ? `+${v}` : String(v))}
              />
              <ReferenceLine y={0} stroke="#64748b" strokeWidth={1.5} />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const item = payload[0].payload as ChangeChartPoint;
                  const statusLabel =
                    item.direction === 'increasing'
                      ? 'Increasing'
                      : item.direction === 'decreasing'
                      ? 'Decreasing'
                      : 'Steady';
                  return (
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-3 shadow-lg text-xs space-y-1">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{item.label}</p>
                      <p className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {comparison.previousMetric?.monthLabel}: {item.previousScore}/10
                      </p>
                      <p className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {comparison.currentMetric?.monthLabel}: {item.currentScore}/10
                      </p>
                      <p
                        className={`font-mono tabular-nums font-semibold ${
                          item.direction === 'increasing'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : item.direction === 'decreasing'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-500'
                        }`}
                      >
                        {item.delta > 0 ? `▲ +${item.delta}` : item.delta < 0 ? `▼ ${item.delta}` : '● 0.0'} · {statusLabel}
                      </p>
                    </div>
                  );
                }}
              />
              <Bar dataKey="delta" name="Change vs Previous" radius={[4, 4, 4, 4]}>
                {changeData.map((entry) => (
                  <Cell key={entry.label} fill={DIRECTION_COLOR[entry.direction]} />
                ))}
                <LabelList
                  dataKey="delta"
                  content={(props) => {
                    const x = Number(props.x ?? 0);
                    const y = Number(props.y ?? 0);
                    const width = Number(props.width ?? 0);
                    const height = Number(props.height ?? 0);
                    const num = Number(props.value);
                    if (Number.isNaN(num)) return null;
                    const topEdge = Math.min(y, y + height);
                    const bottomEdge = Math.max(y, y + height);
                    const textY = num < 0 ? bottomEdge + 13 : topEdge - 6;
                    const fill = num > 0 ? '#059669' : num < 0 ? '#E11D48' : '#64748B';
                    const text = num > 0 ? `+${num}` : num === 0 ? '0.0' : String(num);
                    return (
                      <text
                        x={x + width / 2}
                        y={textY}
                        textAnchor="middle"
                        fill={fill}
                        fontSize={11}
                        fontFamily="monospace"
                        fontWeight={600}
                      >
                        {text}
                      </text>
                    );
                  }}
                />
              </Bar>
            </BarChart>
          ) : viewMode === 'compare' ? (
            <BarChart data={compareData} margin={{ top: 18, right: 12, left: -12, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} />
              <YAxis domain={[0, 10]} tick={{ fontSize: 11 }} />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const item = payload[0].payload as CompareChartPoint;
                  return (
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-3 shadow-lg text-xs space-y-1">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{item.label}</p>
                      <p className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        Previous ({comparison.previousMetric?.monthLabel}): {item.previousScore}/10
                      </p>
                      <p className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        Current ({comparison.currentMetric?.monthLabel}): {item.currentScore}/10
                      </p>
                      <p
                        className={`font-mono tabular-nums font-semibold ${
                          item.direction === 'increasing'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : item.direction === 'decreasing'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-500'
                        }`}
                      >
                        {item.delta > 0 ? `▲ +${item.delta} Increasing` : item.delta < 0 ? `▼ ${item.delta} Decreasing` : '● 0.0 Steady'}
                      </p>
                    </div>
                  );
                }}
              />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Bar
                dataKey="previousScore"
                name={`Previous (${comparison.previousMetric?.monthLabel})`}
                fill="#94A3B8"
                radius={[4, 4, 0, 0]}
              />
              <Bar
                dataKey="currentScore"
                name={`Current (${comparison.currentMetric.monthLabel})`}
                fill="#059669"
                radius={[4, 4, 0, 0]}
              >
                {compareData.map((entry) => (
                  <Cell key={entry.label} fill={DIRECTION_COLOR[entry.direction]} />
                ))}
              </Bar>
            </BarChart>
          ) : (
            <LineChart data={comparison.trendRows} margin={{ top: 12, right: 12, left: -12, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} />
              <XAxis dataKey="monthLabel" tick={{ fontSize: 11 }} />
              <YAxis domain={[0, 10]} tick={{ fontSize: 11 }} />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload as GrowthTrendRow;
                  const allDims = [
                    ...GROWTH_DIMENSIONS,
                    ...(typeof row.mentorOverallScore === 'number'
                      ? [{ key: 'mentorOverallScore' as const, label: 'Mentor Rating', color: '#DB2777' }]
                      : []),
                  ];
                  return (
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-3 shadow-lg text-xs space-y-1.5 min-w-[215px]">
                      <p className="font-semibold text-slate-900 dark:text-slate-100 border-b border-slate-200 dark:border-slate-800 pb-1">
                        {row.monthLabel}
                      </p>
                      {allDims.map((dim) => {
                        const score = row[dim.key];
                        if (typeof score !== 'number') return null;
                        const deltaInfo = row.deltas[dim.key];
                        const d = deltaInfo?.delta;
                        const dir = deltaInfo?.direction;
                        return (
                          <div key={dim.key} className="flex items-center justify-between gap-3">
                            <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                              <span
                                className="w-2 h-2 rounded-sm shrink-0"
                                style={{ backgroundColor: dim.color }}
                              />
                              {dim.label}
                            </span>
                            <span className="font-mono tabular-nums flex items-center gap-1.5">
                              <span className="text-slate-900 dark:text-slate-100 font-medium">{score}/10</span>
                              {d !== null && d !== undefined && (
                                <span
                                  className={
                                    dir === 'increasing'
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : dir === 'decreasing'
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : 'text-slate-400'
                                  }
                                >
                                  {d > 0 ? `▲+${d}` : d < 0 ? `▼${d}` : '•0.0'}
                                </span>
                              )}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  );
                }}
              />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              {GROWTH_DIMENSIONS.map((dim) => (
                <Line
                  key={dim.key}
                  type="monotone"
                  dataKey={dim.key}
                  name={dim.label}
                  stroke={dim.color}
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  activeDot={{ r: 5 }}
                />
              ))}
              {comparison.sortedMetrics.some((m) => typeof m.mentorOverallScore === 'number') && (
                <Line
                  type="monotone"
                  dataKey="mentorOverallScore"
                  name="Mentor Rating"
                  stroke="#DB2777"
                  strokeWidth={2}
                  strokeDasharray="4 2"
                  dot={{ r: 3 }}
                />
              )}
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>

      {/* Per-Dimension Increasing / Decreasing Breakdown */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
        {comparison.dimensions.map((d) => {
          const isUp = d.direction === 'increasing';
          const isDown = d.direction === 'decreasing';
          const isSteady = d.direction === 'steady';
          return (
            <div
              key={d.key}
              className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                  {d.label}
                </span>
                <span className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {d.currentScore}/10
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {d.previousScore !== null ? `Prev ${d.previousScore}` : 'Baseline'}
                </span>
                <span
                  className={`inline-flex items-center gap-1 font-mono tabular-nums font-semibold ${
                    isUp
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : isDown
                      ? 'text-rose-700 dark:text-rose-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {isUp && (
                    <>
                      <TrendingUp className="w-3 h-3" />
                      +{d.delta} Up
                    </>
                  )}
                  {isDown && (
                    <>
                      <TrendingDown className="w-3 h-3" />
                      {d.delta} Down
                    </>
                  )}
                  {isSteady && (
                    <>
                      <Minus className="w-3 h-3" />
                      0.0 Steady
                    </>
                  )}
                  {d.direction === 'baseline' && 'First MTE'}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
