import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, LineChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis, Cell, LabelList,
} from "recharts";
import type { ReactNode } from "react";

export const CHART = {
  primary: "#0f6b6b",
  primaryLight: "#7ccac8",
  navy: "#1e2a5a",
  accent: "#d97706",
  grid: "#e2e8f0",
  axis: "#64748b",
};

const tooltipStyle = { borderRadius: 12, border: "1px solid #e2e8f0", fontSize: 13 };
const nf = (v: unknown) => (typeof v === "number" ? v.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : String(v ?? ""));

/** Envolve o gráfico com descrição textual para leitores de tela. */
export function ChartBox({ children, description, height = 220 }: { children: ReactNode; description: string; height?: number }) {
  return (
    <figure className="w-full" style={{ height }}>
      <figcaption className="sr-only">{description}</figcaption>
      <div aria-hidden="true" className="h-full w-full">
        <ResponsiveContainer width="100%" height="100%">{children as never}</ResponsiveContainer>
      </div>
    </figure>
  );
}

export function SimpleArea({ data, x, y, name, description, minimal = false }: { data: object[]; x: string; y: string; name: string; description: string; minimal?: boolean }) {
  return (
    <ChartBox description={description} height={minimal ? 150 : 220}>
      <AreaChart data={data} margin={{ top: 10, right: 8, left: minimal ? 8 : -18, bottom: 0 }}>
        <defs>
          <linearGradient id="g1" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={CHART.primary} stopOpacity={0.35} />
            <stop offset="1" stopColor={CHART.primary} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        {!minimal && <CartesianGrid stroke={CHART.grid} vertical={false} />}
        <XAxis dataKey={x} tick={{ fontSize: 11, fill: CHART.axis }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
        <YAxis hide={minimal} domain={minimal ? ["dataMin - 30", "dataMax + 20"] : undefined} tick={{ fontSize: 11, fill: CHART.axis }} tickLine={false} axisLine={false} allowDecimals={false} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v) => [nf(v), name]} />
        <Area type="monotone" dataKey={y} name={name} stroke={CHART.primary} strokeWidth={2.5} fill="url(#g1)" dot={minimal ? false : { r: 3, fill: CHART.primary }} connectNulls />
      </AreaChart>
    </ChartBox>
  );
}

export function SimpleBars({
  data, x, y, name, description, colors, height, horizontal = false, showLabels = false,
}: { data: object[]; x: string; y: string; name: string; description: string; colors?: string[]; height?: number; horizontal?: boolean; showLabels?: boolean }) {
  return (
    <ChartBox description={description} height={height}>
      <BarChart data={data} layout={horizontal ? "vertical" : "horizontal"} margin={{ top: 16, right: horizontal ? 36 : 8, left: horizontal ? 8 : -18, bottom: 0 }}>
        <CartesianGrid stroke={CHART.grid} vertical={horizontal} horizontal={!horizontal} />
        {horizontal ? (
          <>
            <XAxis type="number" hide />
            <YAxis type="category" dataKey={x} width={110} tick={{ fontSize: 12, fill: CHART.axis }} tickLine={false} axisLine={false} />
          </>
        ) : (
          <>
            <XAxis dataKey={x} tick={{ fontSize: 11, fill: CHART.axis }} tickLine={false} axisLine={false} interval={data.length > 8 ? "preserveStartEnd" : 0} minTickGap={8} />
            <YAxis tick={{ fontSize: 11, fill: CHART.axis }} tickLine={false} axisLine={false} allowDecimals={false} />
          </>
        )}
        <Tooltip contentStyle={tooltipStyle} formatter={(v) => [nf(v), name]} cursor={{ fill: "#f1f5f9" }} />
        <Bar dataKey={y} name={name} radius={horizontal ? [0, 8, 8, 0] : [8, 8, 0, 0]} fill={CHART.primary} maxBarSize={48}>
          {colors && data.map((_, i) => <Cell key={i} fill={colors[i % colors.length]} />)}
          {showLabels && <LabelList dataKey={y} position={horizontal ? "right" : "top"} formatter={nf} style={{ fontSize: 12, fill: CHART.navy, fontWeight: 600 }} />}
        </Bar>
      </BarChart>
    </ChartBox>
  );
}

export function MultiLine({ data, x, series, description, height }: { data: object[]; x: string; series: { key: string; name: string; color: string }[]; description: string; height?: number }) {
  return (
    <ChartBox description={description} height={height ?? 260}>
      <LineChart data={data} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid stroke={CHART.grid} vertical={false} />
        <XAxis dataKey={x} tick={{ fontSize: 11, fill: CHART.axis }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
        <YAxis tick={{ fontSize: 11, fill: CHART.axis }} tickLine={false} axisLine={false} allowDecimals={false} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v, n) => [nf(v), n]} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        {series.map((s) => (
          <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2.2} dot={false} connectNulls />
        ))}
      </LineChart>
    </ChartBox>
  );
}

export function AttendanceBaptisms({ data, description }: { data: object[]; description: string }) {
  return (
    <ChartBox description={description} height={260}>
      <ComposedChart data={data} margin={{ top: 10, right: -10, left: -18, bottom: 0 }}>
        <CartesianGrid stroke={CHART.grid} vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 11, fill: CHART.axis }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
        <YAxis yAxisId="a" tick={{ fontSize: 11, fill: CHART.axis }} tickLine={false} axisLine={false} allowDecimals={false} />
        <YAxis yAxisId="b" orientation="right" tick={{ fontSize: 11, fill: CHART.accent }} tickLine={false} axisLine={false} allowDecimals={false} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v, n) => [nf(v), n]} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar yAxisId="b" dataKey="baptisms" name="Batismos" fill={CHART.accent} radius={[6, 6, 0, 0]} maxBarSize={22} />
        <Line yAxisId="a" type="monotone" dataKey="average" name="Média semanal" stroke={CHART.primary} strokeWidth={2.5} dot={false} connectNulls />
      </ComposedChart>
    </ChartBox>
  );
}
