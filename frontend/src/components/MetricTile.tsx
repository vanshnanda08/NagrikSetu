/**
 * One figure on a dashboard.
 *
 * `pending` is a sentence saying what is still needed, not a zero and not a
 * dash: "0" is a claim about the city, and "we cannot tell you yet" is not.
 */
export interface MetricTileProps {
  label: string;
  value?: string;
  unit?: string;
  trend?: string;
  pending?: string;
  /** Show the figure in the overdue red. For counts of late work only. */
  alert?: boolean;
}

export function MetricTile({ label, value, unit, trend, pending, alert = false }: MetricTileProps) {
  return (
    <section className="metric-tile" data-alert={alert && !pending}>
      <h2>{label}</h2>
      {pending ? <p className="metric-pending">{pending}</p> : (
        <div className="metric-value">
          <p className="metric-figure"><span>{value}</span>{unit && <span className="metric-unit">{unit}</span>}</p>
          {trend && <p className="metric-caption">{trend}</p>}
        </div>
      )}
    </section>
  );
}
