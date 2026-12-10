// Graphiques maison (SVG, sans dépendance) -- anneaux, courbes, micro-courbes.
// Identité ALL BUSINESS : couleurs du schéma, ombres douces, horodatage accessible.
import { useId, useState, type ReactNode } from 'react';
import './charts.css';

export interface ChartPoint {
  label: string;
  value: number;
}

export interface RingSegment {
  value: number;
  color: string;
  label?: string;
}

/* ---------- Anneau (donut) -- total au centre ---------- */
export function RingChart({
  value,
  max,
  color = 'var(--c-primary)',
  thickness = 12,
  size = 132,
  segments,
  children,
}: {
  value?: number;
  max?: number;
  color?: string;
  thickness?: number;
  size?: number;
  segments?: RingSegment[];
  children?: ReactNode;
}) {
  const radius = 50 - thickness / 2 - 2;
  const circumference = 2 * Math.PI * radius;

  const arcs = (() => {
    if (segments && segments.length > 0) {
      const total = segments.reduce((a, s) => a + Math.max(s.value, 0), 0) || 1;
      let offset = 0;
      return segments
        .filter((s) => s.value > 0)
        .map((s, i) => {
          const frac = s.value / total;
          const len = Math.max(frac * circumference - 2, 0);
          const arc = {
            key: `${s.label ?? i}`,
            dash: `${len} ${circumference - len}`,
            offset: -offset,
            color: s.color,
            title: `${s.label ?? ''} : ${s.value}`,
          };
          offset += frac * circumference;
          return arc;
        });
    }
    const safeMax = Math.max(max ?? 1, value ?? 0, 1);
    const frac = Math.min((value ?? 0) / safeMax, 1);
    return [
      {
        key: 'value',
        dash: `${Math.max(frac * circumference - 2, 0)} ${circumference}`,
        offset: 0,
        color,
        title: '',
      },
    ];
  })();

  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className="ring-chart"
      role="img"
      aria-label="Répartition en anneau"
    >
      <circle
        cx="50"
        cy="50"
        r={radius}
        fill="none"
        stroke="var(--c-ring-track)"
        strokeWidth={thickness}
      />
      <g transform="rotate(-90 50 50)">
        {arcs.map((a) => (
          <circle
            key={a.key}
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke={a.color}
            strokeWidth={thickness}
            strokeLinecap="round"
            strokeDasharray={a.dash}
            strokeDashoffset={a.offset}
            className="ring-chart__seg"
          >
            {a.title ? <title>{a.title}</title> : null}
          </circle>
        ))}
      </g>
      <circle
        cx="50"
        cy="50"
        r={radius - thickness / 2 - 1}
        fill="none"
        stroke="var(--c-ring-inner)"
        strokeWidth="1"
      />
      {children ? (
        <foreignObject x="0" y="0" width="100" height="100">
          <div className="ring-chart__center">{children}</div>
        </foreignObject>
      ) : null}
    </svg>
  );
}

/* ---------- Courbe d'évolution -- aire, pic mis en avant, infobulle ---------- */
export function LineChart({
  points,
  color = 'var(--c-primary)',
  height = 210,
  showPeak = true,
  unit = '',
}: {
  points: ChartPoint[];
  color?: string;
  height?: number;
  showPeak?: boolean;
  unit?: string;
}) {
  const id = useId().replace(/:/g, '');
  const [hover, setHover] = useState<number | null>(null);

  if (points.length === 0) {
    return <p className="chart-empty">Aucune donnée sur la priode.</p>;
  }

  const width = 600;
  const padY = 18;
  const values = points.map((p) => p.value);
  const highest = Math.max(...values);
  const lowest = Math.min(...values, 0);
  const max = highest <= 0 ? 1 : highest;
  const min = lowest;
  const span = max - min || 1;

  const x = (i: number) => (points.length === 1 ? width / 2 : (i / (points.length - 1)) * width);
  const y = (v: number) => padY + (1 - (v - min) / span) * (height - padY * 2);

  const coords = points.map((p, i) => ({ x: x(i), y: y(p.value) }));

  const linePath = coords
    .map((c, i) => {
      if (i === 0) return `M ${c.x} ${c.y}`;
      const prev = coords[i - 1];
      const mx = (prev.x + c.x) / 2;
      return `Q ${mx} ${prev.y} ${c.x} ${c.y}`;
    })
    .join(' ');

  const areaPath = `${linePath} L ${coords[coords.length - 1].x} ${height} L ${coords[0].x} ${height} Z`;

  const peakIndex = Math.max(values.indexOf(highest), 0);
  const activeIndex = Math.min(Math.max(hover ?? peakIndex, 0), coords.length - 1);
  const active = coords[activeIndex];

  return (
    <div className="chart" style={{ ['--chart-h' as string]: `${height}px` }}>
      <svg viewBox={`0 0 ${width} ${height}`} className="chart__svg" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={`fill-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.34" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <g className="chart__grid">
          {[0, 1, 2, 3].map((i) => (
            <line
              key={i}
              x1="0"
              x2={width}
              y1={padY + (i * (height - padY * 2)) / 3}
              y2={padY + (i * (height - padY * 2)) / 3}
            />
          ))}
        </g>
        <path d={areaPath} fill={`url(#fill-${id})`} className="chart__area" />
        <path d={linePath} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" className="chart__line" />
        {showPeak ? (
          <circle cx={coords[peakIndex].x} cy={coords[peakIndex].y} r="9" fill={color} opacity="0.18" className="chart__pulse" />
        ) : null}
        {coords.map((c, i) => (
          <circle
            key={i}
            cx={c.x}
            cy={c.y}
            r={i === activeIndex ? 5.5 : 3}
            className={`chart__dot${i === activeIndex ? ' is-active' : ''}`}
            fill={color}
          />
        ))}
        <line
          x1={active.x}
          x2={active.x}
          y1={active.y}
          y2={height}
          stroke={color}
          strokeWidth="1.5"
          strokeDasharray="4 4"
          opacity="0.5"
        />
      </svg>

      <div
        className="chart__tooltip"
        style={{ left: `${(active.x / width) * 100}%`, top: `${active.y}px` }}
      >
        <strong>
          {points[activeIndex].value}
          {unit}
        </strong>
        <small>{points[activeIndex].label}</small>
      </div>

      <div className="chart__hit">
        {points.map((p, i) => (
          <button
            key={p.label + i}
            type="button"
            className="chart__hit-zone"
            style={{ left: `${(x(i) / width) * 100}%` }}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(i)}
            onBlur={() => setHover(null)}
            aria-label={`${p.label} : ${p.value}${unit}`}
          />
        ))}
      </div>

      <div className="chart__axis">
        {points.map((p, i) => (
          <span key={p.label + i} className={i === activeIndex ? 'is-active' : ''}>
            {p.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ---------- Micro-courbe dans une carte de chiffre cl ---------- */
export function Sparkline({
  values,
  color = 'var(--c-primary)',
  height = 34,
}: {
  values: number[];
  color?: string;
  height?: number;
}) {
  if (values.length < 2) return null;
  const width = 120;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = max - min || 1;
  const pts = values
    .map((v, i) => `${(i / (values.length - 1)) * width},${4 + (1 - (v - min) / span) * (height - 8)}`)
    .join(' ');
  return (
    <svg className="sparkline" viewBox={`0 0 ${width} ${height}`} height={height} preserveAspectRatio="none" aria-hidden="true">
      <polyline
        points={pts}
        fill="none"
        stroke={color}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
