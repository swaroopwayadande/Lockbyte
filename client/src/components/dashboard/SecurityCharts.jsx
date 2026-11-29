import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { SEVERITY_STYLE } from '../../utils/format';

const AXIS = { stroke: '#475569', fontSize: 11 };
const TOOLTIP = {
  contentStyle: { background: '#131e2c', border: '1px solid #1e2b3c', borderRadius: 8, fontSize: 12 },
  labelStyle: { color: '#94a3b8' },
};

export function EventsAreaChart({ data = [] }) {
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -22 }}>
          <defs>
            <linearGradient id="eventsFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity={0.35} />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#1e2b3c" vertical={false} />
          <XAxis dataKey="date" tick={AXIS} tickLine={false} axisLine={false} tickFormatter={(d) => d.slice(5)} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} />
          <Tooltip {...TOOLTIP} />
          <Area type="monotone" dataKey="count" name="Events" stroke="#38bdf8" strokeWidth={2} fill="url(#eventsFill)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SeverityChart({ severity = {} }) {
  const colors = { CRITICAL: '#f87171', HIGH: '#fb923c', MEDIUM: '#fbbf24', LOW: '#38bdf8', INFO: '#94a3b8' };
  const data = Object.entries(severity).map(([name, value]) => ({ name, value })).filter((row) => row.value > 0);
  if (!data.length) return <div className="flex h-56 items-center justify-center text-xs text-muted">No security events recorded yet.</div>;
  return (
    <div className="flex h-56 items-center gap-4">
      <div className="h-full w-1/2 min-w-[150px]">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius={50} outerRadius={75} paddingAngle={3} stroke="none">
              {data.map((row) => <Cell key={row.name} fill={colors[row.name]} />)}
            </Pie>
            <Tooltip {...TOOLTIP} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="flex-1 space-y-2">
        {data.map((row) => (
          <div key={row.name} className="flex items-center gap-2 text-xs">
            <span className="h-2 w-2 rounded-full" style={{ background: colors[row.name] }} />
            <span className={`badge border ${SEVERITY_STYLE[row.name]}`}>{row.name}</span>
            <span className="ml-auto font-medium text-slate-200">{row.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ActivityBarChart({ data = [] }) {
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -22 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1e2b3c" vertical={false} />
          <XAxis dataKey="name" tick={AXIS} tickLine={false} axisLine={false} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} />
          <Tooltip {...TOOLTIP} />
          <Bar dataKey="count" name="Actions" fill="#38bdf8" radius={[4, 4, 0, 0]} maxBarSize={36} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
