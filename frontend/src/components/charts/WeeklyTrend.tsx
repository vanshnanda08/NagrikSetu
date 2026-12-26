import type { DayCount } from "@/lib/types";
import { MIN_ACTIVE_WEEKS, activeWeeks, weekly } from "@/lib/weekly";
import { TrendChart } from "./TrendChart";

/** New against resolved complaints by week: the same chart for the city, a ward and a department. */
export function WeeklyTrend({ days, height, fill }: { days: DayCount[]; height?: number; fill?: boolean }) {
  const weeks = weekly(days);
  const active = activeWeeks(weeks);
  const full = weeks.filter(w => !w.partial).length;
  return (
    <TrendChart
      title="New and resolved complaints per week, last 90 days"
      height={height}
      fill={fill}
      tooLittle={active >= MIN_ACTIVE_WEEKS ? undefined
        : `Not enough data to show a trend yet. Only ${active} of the last ${full} full weeks ${active === 1 ? "has" : "have"} any complaints, and a trend needs at least ${MIN_ACTIVE_WEEKS}.`}
      series={[
        { key: "reported", label: "New complaints", color: "var(--chart-context)", lineStyle: "dashed" },
        { key: "resolved", label: "Resolved", color: "var(--st-resolved)", lineStyle: "solid" },
      ]}
      rows={weeks}
      unit="week"
    />
  );
}
