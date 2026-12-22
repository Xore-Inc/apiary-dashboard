// The live workspace's two small charts (APIARY#4338 addenda 2 and 3), as
// ECharts options from the resolved theme (dash#305): the replay's event strip
// (a row per kind, a mark per event, the playhead) and the CPU/RAM bars over
// the run. Pure; colours come only from the theme's tokens.
import type { EChartsOption } from 'echarts'
import { DATA_INK, PALETTE, TOKENS } from './chartTheme'
import type { ChartTheme } from './chartTheme'
import type { Marker, MarkerKind } from './replay'
import type { StatPoint } from './liveWorkspace'

export const MARKER_ROWS: Array<{ kind: MarkerKind; label: string }> = [
  { kind: 'threat', label: 'Threats' },
  { kind: 'process', label: 'Processes' },
  { kind: 'file', label: 'Files' },
  { kind: 'page', label: 'Pages' },
  { kind: 'action', label: 'Actions' },
]

const ROW_COLOR: Record<MarkerKind, string> = {
  threat: 'var(--color-error)',
  process: PALETTE[0],
  file: PALETTE[1],
  page: PALETTE[2],
  action: PALETTE[3],
}

/** Event marks over the run's seconds, with the playhead at `position`. */
export function markerStripOption(
  markers: Marker[],
  start: number,
  duration: number,
  position: number,
  t: ChartTheme,
): EChartsOption {
  const rows = MARKER_ROWS.filter((r) => markers.some((m) => m.kind === r.kind))
  return {
    // The playhead moves the whole time: nothing grows in again.
    animation: false,
    grid: { top: 4, right: 8, bottom: 4, left: 72 },
    tooltip: {
      trigger: 'item',
      confine: true,
      backgroundColor: t.c(TOKENS.card),
      borderColor: t.c(TOKENS.border),
      textStyle: {
        color: t.c(TOKENS.text),
        fontFamily: t.fontFamily,
        fontSize: 12,
      },
      formatter: (p: unknown) => {
        const v = (p as { data?: { name?: string; value?: [number, string] } })
          .data
        return v
          ? `+${v.value?.[0]?.toFixed(1)} s · ${String(v.name ?? '').replace(/[<>&]/g, '')}`
          : ''
      },
    },
    xAxis: { type: 'value', min: 0, max: Math.max(1, duration), show: false },
    yAxis: {
      type: 'category',
      data: rows.map((r) => r.label),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: t.c(TOKENS.textSecondary), fontSize: 11 },
    },
    series: [
      ...rows.map((r) => ({
        type: 'scatter' as const,
        name: r.label,
        symbol: 'rect',
        symbolSize: [3, 10],
        itemStyle: { color: t.c(ROW_COLOR[r.kind]) },
        data: markers
          .filter((m) => m.kind === r.kind)
          .map((m) => ({
            name: m.label,
            value: [Math.max(0, m.t - start), r.label],
          })),
      })),
      {
        type: 'scatter' as const,
        name: 'playhead',
        silent: true,
        data: [],
        markLine: {
          silent: true,
          symbol: 'none',
          animation: false,
          lineStyle: { color: t.c(DATA_INK), width: 2, type: 'solid' },
          label: { show: false },
          data: [{ xAxis: Math.max(0, Math.min(duration, position)) }],
        },
      },
    ],
  }
}

/** CPU (percent) and guest memory in use (percent, else the host-side RSS in MiB) as bars over time. */
export function resourceBarsOption(
  points: StatPoint[],
  key: 'cpu' | 'mem',
  start: number,
  t: ChartTheme,
): EChartsOption {
  const values = points.map((p) =>
    key === 'cpu' ? (p.cpu ?? 0) : (p.memPct ?? (p.rssKib ?? 0) / 1024),
  )
  const percent = key === 'cpu' || points.some((p) => p.memPct !== null)
  return {
    // Redrawn with every sample, so nothing grows in again. With the large
    // mode below, 41 ms per update became 14 on a CPU slowed four times
    // (two charts, 300 samples, dash#657).
    animation: false,
    grid: { top: 2, right: 2, bottom: 2, left: 2 },
    tooltip: {
      trigger: 'axis',
      confine: true,
      backgroundColor: t.c(TOKENS.card),
      borderColor: t.c(TOKENS.border),
      textStyle: {
        color: t.c(TOKENS.text),
        fontFamily: t.fontFamily,
        fontSize: 12,
      },
      formatter: (params: unknown) => {
        const p = (
          params as Array<{ dataIndex: number; value: number } | undefined>
        )[0]
        if (!p) return ''
        const at = points[p.dataIndex]?.t ?? start
        return `+${Math.max(0, at - start).toFixed(0)} s · ${p.value.toFixed(percent ? 0 : 1)}${percent ? ' %' : ' MiB'}`
      },
    },
    xAxis: { type: 'category', show: false, data: points.map((_, i) => i) },
    yAxis: {
      type: 'value',
      show: false,
      min: 0,
      max: percent ? 100 : undefined,
    },
    series: [
      {
        type: 'bar',
        data: values,
        // One path for all the bars.
        large: true,
        largeThreshold: 1,
        barCategoryGap: '20%',
        itemStyle: { color: t.c(key === 'cpu' ? DATA_INK : PALETTE[2]) },
      },
    ],
  }
}
