import React, { useMemo, useState } from 'react';
import { BarChart3, Clock } from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { FirebaseMessageRecord } from '../types/studio';

interface NoaHourlyAnalyticsChartProps {
  messagesByChat: Record<string, FirebaseMessageRecord[]>;
  agentHours?: string;
  onNavigateToWhatsApp?: () => void;
}

type RangeMode = 'business' | 'full_day';
type MetricMode = 'combined' | 'volume' | 'latency';

interface HourlyBucket {
  hour: number;
  hourLabel: string;
  customer: number;
  noa: number;
  rami: number;
  system: number;
  total: number;
  avgLatencyMs: number | null;
  minLatencyMs: number | null;
  maxLatencyMs: number | null;
  latencySamplesCount: number;
}

function extractIsraelHour(msg: FirebaseMessageRecord): number {
  const tsText = String(msg.meta?.timestamp || '');
  const hmMatch = tsText.match(/(\d{1,2}):(\d{2})/);
  if (hmMatch) {
    const h = Number(hmMatch[1]);
    if (h >= 0 && h <= 23) return h;
  }

  if (typeof msg.meta?.ts === 'number' && Number.isFinite(msg.meta.ts)) {
    try {
      const formatted = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Jerusalem',
        hour: '2-digit',
        hour12: false,
      }).format(new Date(msg.meta.ts));
      const h = Number(formatted);
      if (h >= 0 && h <= 23) return h;
    } catch {
      const h = new Date(msg.meta.ts).getHours();
      if (h >= 0 && h <= 23) return h;
    }
  }
  return 8;
}

function parseAgentHoursRange(agentHours?: string): { startLabel: string; endLabel: string } | null {
  const match = String(agentHours || '').match(/(\d{1,2}):\d{2}\s*[-–]\s*(\d{1,2}):\d{2}/);
  if (!match) return null;
  const startH = Math.max(0, Math.min(23, Number(match[1])));
  const endH = Math.max(0, Math.min(23, Number(match[2])));
  return {
    startLabel: `${String(startH).padStart(2, '0')}:00`,
    endLabel: `${String(endH).padStart(2, '0')}:00`,
  };
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: HourlyBucket }>;
}

const CustomHourlyTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const bucket = payload[0]?.payload;
  if (!bucket) return null;

  return (
    <div
      dir="rtl"
      className="bg-white border border-slate-200 rounded-lg p-3 shadow-sm text-xs space-y-2 min-w-[205px]"
    >
      <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-1.5">
        <span className="font-bold text-slate-900 font-mono tabular-nums">
          שעה {bucket.hourLabel}
        </span>
        <span className="text-slate-500 tabular-nums">{bucket.total} הודעות</span>
      </div>

      <div className="space-y-1 tabular-nums">
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-slate-700">
            <span className="w-2 h-2 rounded-xs bg-blue-600 inline-block" />
            <span>לקוחות נכנס</span>
          </span>
          <span className="font-mono font-semibold text-slate-900">{bucket.customer}</span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-slate-700">
            <span className="w-2 h-2 rounded-xs bg-emerald-600 inline-block" />
            <span>מענה נועה AI</span>
          </span>
          <span className="font-mono font-semibold text-slate-900">{bucket.noa}</span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-slate-700">
            <span className="w-2 h-2 rounded-xs bg-amber-600 inline-block" />
            <span>ראמי ידני</span>
          </span>
          <span className="font-mono font-semibold text-slate-900">{bucket.rami}</span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-slate-700">
            <span className="w-2 h-2 rounded-xs bg-slate-500 inline-block" />
            <span>מערכת / חסימה</span>
          </span>
          <span className="font-mono font-semibold text-slate-900">{bucket.system}</span>
        </div>
      </div>

      <div className="pt-1.5 border-t border-slate-100 tabular-nums">
        {bucket.avgLatencyMs !== null ? (
          <div className="flex items-center justify-between gap-3">
            <span className="text-slate-600">זמן תגובה ממוצע (נועה)</span>
            <span className="font-mono font-bold text-slate-900">
              {bucket.avgLatencyMs} ms
            </span>
          </div>
        ) : (
          <div className="text-[11px] text-slate-400">אין מדדי שיהוי בשעה זו</div>
        )}
      </div>
    </div>
  );
};

export const NoaHourlyAnalyticsChart: React.FC<NoaHourlyAnalyticsChartProps> = ({
  messagesByChat,
  agentHours,
  onNavigateToWhatsApp,
}) => {
  const [rangeMode, setRangeMode] = useState<RangeMode>('business');
  const [metricMode, setMetricMode] = useState<MetricMode>('combined');

  const { buckets, summary } = useMemo(() => {
    const rawBuckets = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      hourLabel: `${String(hour).padStart(2, '0')}:00`,
      customer: 0,
      noa: 0,
      rami: 0,
      system: 0,
      latencies: [] as number[],
    }));

    let totalMessages = 0;
    let totalCustomer = 0;
    let totalNoa = 0;
    let totalRami = 0;
    const allLatencies: number[] = [];

    const safeMessagesByChat =
      messagesByChat && typeof messagesByChat === 'object' ? messagesByChat : {};
    for (const rawChatMessages of Object.values(safeMessagesByChat)) {
      const chatMessages = Array.isArray(rawChatMessages) ? rawChatMessages : [];
      const sorted = [...chatMessages].sort(
        (a, b) => (a.meta?.ts || 0) - (b.meta?.ts || 0)
      );
      let lastCustomerTs: number | null = null;

      for (const msg of sorted) {
        const hour = extractIsraelHour(msg);
        const bucket = rawBuckets[hour];
        const role = msg.meta?.role || 'customer';
        totalMessages += 1;

        if (role === 'customer') {
          bucket.customer += 1;
          totalCustomer += 1;
          if (typeof msg.meta?.ts === 'number') {
            lastCustomerTs = msg.meta.ts;
          }
        } else if (role === 'noa') {
          bucket.noa += 1;
          totalNoa += 1;
          const traceLatency = msg.trace?.latencyMs;
          if (typeof traceLatency === 'number' && traceLatency > 0) {
            bucket.latencies.push(traceLatency);
            allLatencies.push(traceLatency);
          } else if (
            lastCustomerTs !== null &&
            typeof msg.meta?.ts === 'number' &&
            msg.meta.ts >= lastCustomerTs
          ) {
            const delta = msg.meta.ts - lastCustomerTs;
            if (delta > 0 && delta <= 10 * 60 * 1000) {
              bucket.latencies.push(delta);
              allLatencies.push(delta);
            }
          }
          lastCustomerTs = null;
        } else if (role === 'rami') {
          bucket.rami += 1;
          totalRami += 1;
          lastCustomerTs = null;
        } else {
          bucket.system += 1;
          const traceLatency = msg.trace?.latencyMs;
          if (typeof traceLatency === 'number' && traceLatency > 0) {
            bucket.latencies.push(traceLatency);
            allLatencies.push(traceLatency);
          }
        }
      }
    }

    const finalBuckets: HourlyBucket[] = rawBuckets.map((b) => {
      const total = b.customer + b.noa + b.rami + b.system;
      const count = b.latencies.length;
      const avg =
        count > 0 ? Math.round(b.latencies.reduce((s, n) => s + n, 0) / count) : null;
      const min = count > 0 ? Math.min(...b.latencies) : null;
      const max = count > 0 ? Math.max(...b.latencies) : null;
      return {
        hour: b.hour,
        hourLabel: b.hourLabel,
        customer: b.customer,
        noa: b.noa,
        rami: b.rami,
        system: b.system,
        total,
        avgLatencyMs: avg,
        minLatencyMs: min,
        maxLatencyMs: max,
        latencySamplesCount: count,
      };
    });

    const peakBucket = finalBuckets.reduce(
      (best, curr) => (curr.total > best.total ? curr : best),
      finalBuckets[8]
    );

    const avgLatencyAll =
      allLatencies.length > 0
        ? Math.round(allLatencies.reduce((s, n) => s + n, 0) / allLatencies.length)
        : 0;
    const maxLatencyAll = allLatencies.length > 0 ? Math.max(...allLatencies) : 0;
    const noaCoveragePct =
      totalCustomer > 0 ? Math.min(100, Math.round((totalNoa / totalCustomer) * 100)) : 0;

    return {
      buckets: finalBuckets,
      summary: {
        totalMessages,
        totalCustomer,
        totalNoa,
        totalRami,
        avgLatencyAll,
        maxLatencyAll,
        noaCoveragePct,
        peakHourLabel: peakBucket && peakBucket.total > 0 ? peakBucket.hourLabel : '—',
        peakHourCount: peakBucket ? peakBucket.total : 0,
      },
    };
  }, [messagesByChat]);

  const visibleBuckets = useMemo(() => {
    if (rangeMode === 'full_day') return buckets;
    return buckets.filter(
      (b) => (b.hour >= 6 && b.hour <= 22) || b.total > 0
    );
  }, [buckets, rangeMode]);

  const agentWindow = useMemo(() => {
    const parsed = parseAgentHoursRange(agentHours);
    if (!parsed) return null;
    const hasStart = visibleBuckets.some((b) => b.hourLabel === parsed.startLabel);
    const hasEnd = visibleBuckets.some((b) => b.hourLabel === parsed.endLabel);
    return hasStart && hasEnd ? parsed : null;
  }, [agentHours, visibleBuckets]);

  const showVolume = metricMode === 'combined' || metricMode === 'volume';
  const showLatency = metricMode === 'combined' || metricMode === 'latency';

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-blue-600 shrink-0" />
            <h2 className="text-base font-semibold text-slate-900">
              נפח הודעות וזמני תגובה של נועה AI לפי שעות היום
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
            <span>חישוב חי מתוך תנועת השיחות ב-WhatsApp ובסימולטור</span>
            <span aria-hidden="true">·</span>
            <span>
              חלון סוכן פעיל: <strong className="font-mono text-slate-700">{agentHours || '07:00-17:00'}</strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Metric layer segmented control */}
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
            {(
              [
                { id: 'combined', label: 'משולב (נפח + שיהוי)' },
                { id: 'volume', label: 'נפח הודעות' },
                { id: 'latency', label: 'זמני תגובה (ms)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMetricMode(opt.id)}
                className={`px-2.5 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  metricMode === opt.id
                    ? 'bg-white text-slate-900 font-semibold shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Hour range segmented control */}
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setRangeMode('business')}
              className={`px-2.5 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                rangeMode === 'business'
                  ? 'bg-white text-slate-900 font-semibold shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              שעות פעילות
            </button>
            <button
              type="button"
              onClick={() => setRangeMode('full_day')}
              className={`px-2.5 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                rangeMode === 'full_day'
                  ? 'bg-white text-slate-900 font-semibold shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              24 שעות
            </button>
          </div>
        </div>
      </div>

      {/* Derived Real-Time KPI Summary Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs tabular-nums">
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
          <div className="text-slate-500">סה״כ הודעות מנותחות</div>
          <div className="text-xl font-bold text-slate-900 mt-1">
            {summary.totalMessages.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {summary.totalCustomer} לקוח · {summary.totalRami} ראמי
          </div>
        </div>

        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
          <div className="text-slate-500">תגובות נועה AI</div>
          <div className="text-xl font-bold text-emerald-700 mt-1">
            {summary.totalNoa.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            יחס מענה לפניות: {summary.noaCoveragePct}%
          </div>
        </div>

        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
          <div className="text-slate-500">זמן תגובה ממוצע (נועה)</div>
          <div className="text-xl font-bold text-slate-900 font-mono mt-1">
            {summary.avgLatencyAll > 0 ? `${summary.avgLatencyAll} ms` : '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
            {summary.maxLatencyAll > 0 ? `שיא: ${summary.maxLatencyAll} ms` : 'ללא דגימות שיהוי'}
          </div>
        </div>

        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
          <div className="text-slate-500">שעת שיא היום</div>
          <div className="text-xl font-bold text-blue-700 font-mono mt-1">
            {summary.peakHourLabel}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {summary.peakHourCount > 0 ? `${summary.peakHourCount} הודעות בשעה זו` : 'טרם נקלטו הודעות'}
          </div>
        </div>
      </div>

      {/* Main Chart or Empty State */}
      {summary.totalMessages === 0 ? (
        <div className="p-8 text-center border border-dashed border-slate-200 rounded-lg space-y-2.5">
          <Clock className="w-6 h-6 text-slate-400 mx-auto" />
          <div className="text-sm font-semibold text-slate-800">
            עדיין אין הודעות לניתוח גרפי לפי שעות
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            שלח הודעה ב-WhatsApp Live Canvas או חבר את שרת הוואטסאפ המקומי כדי לצפות בהתפלגות השעתית ובזמני התגובה של נועה בזמן אמת.
          </p>
          {onNavigateToWhatsApp && (
            <button
              type="button"
              onClick={onNavigateToWhatsApp}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              עבור ל-WhatsApp Live Canvas
            </button>
          )}
        </div>
      ) : (
        <>
          <div dir="ltr" className="w-full h-72 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={visibleBuckets}
                margin={{ top: 12, right: 12, left: 0, bottom: 4 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#E2E8F0"
                  vertical={false}
                />

                {agentWindow && (
                  <ReferenceArea
                    yAxisId={showVolume ? 'count' : 'latency'}
                    x1={agentWindow.startLabel}
                    x2={agentWindow.endLabel}
                    fill="#F1F5F9"
                    fillOpacity={0.75}
                  />
                )}

                <XAxis
                  dataKey="hourLabel"
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />

                {showVolume && (
                  <YAxis
                    yAxisId="count"
                    orientation="left"
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={false}
                    tickLine={false}
                    width={32}
                  />
                )}

                {showLatency && (
                  <YAxis
                    yAxisId="latency"
                    orientation={metricMode === 'latency' ? 'left' : 'right'}
                    unit="ms"
                    tick={{ fontSize: 11, fill: '#0F172A' }}
                    axisLine={false}
                    tickLine={false}
                    width={54}
                  />
                )}

                <Tooltip
                  content={<CustomHourlyTooltip />}
                  cursor={{ fill: 'rgba(226, 232, 240, 0.45)' }}
                />

                {showVolume && (
                  <>
                    <Bar
                      yAxisId="count"
                      dataKey="customer"
                      name="לקוחות נכנס"
                      stackId="messages"
                      fill="#2563EB"
                      barSize={18}
                    />
                    <Bar
                      yAxisId="count"
                      dataKey="noa"
                      name="נועה AI"
                      stackId="messages"
                      fill="#16A34A"
                      barSize={18}
                    />
                    <Bar
                      yAxisId="count"
                      dataKey="rami"
                      name="ראמי ידני"
                      stackId="messages"
                      fill="#D97706"
                      barSize={18}
                    />
                    <Bar
                      yAxisId="count"
                      dataKey="system"
                      name="מערכת / חסימה"
                      stackId="messages"
                      fill="#64748B"
                      radius={[3, 3, 0, 0]}
                      barSize={18}
                    />
                  </>
                )}

                {showLatency && (
                  <Line
                    yAxisId="latency"
                    type="monotone"
                    dataKey="avgLatencyMs"
                    name="זמן תגובה ממוצע (ms)"
                    stroke="#0F172A"
                    strokeWidth={2.25}
                    dot={{
                      r: 3.5,
                      fill: '#0F172A',
                      stroke: '#FFFFFF',
                      strokeWidth: 1.5,
                    }}
                    activeDot={{ r: 5 }}
                    connectNulls
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {/* Unboxed Horizontal Legend (Zero-Pill Rule) */}
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-4">
              {showVolume && (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
                    <span>לקוחות נכנס</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
                    <span>מענה נועה AI</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-amber-600 inline-block" />
                    <span>ראמי ידני</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-slate-500 inline-block" />
                    <span>מערכת / חסימה</span>
                  </span>
                </>
              )}
              {showLatency && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 h-0.5 bg-slate-900 inline-block" />
                  <span>זמן תגובה ממוצע (ms)</span>
                </span>
              )}
            </div>

            {agentWindow && (
              <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 tabular-nums">
                <span className="w-3 h-2.5 bg-slate-200 border border-slate-300 inline-block" />
                <span>
                  אזור מוצלל: חלון פעילות נועה ({agentWindow.startLabel}–{agentWindow.endLabel})
                </span>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
};
