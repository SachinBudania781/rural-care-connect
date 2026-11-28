import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export default function TrendChart({ data, label, unit, test }) {
  return <div className="chart" role="img" aria-label={label + ' over time. Values are also listed below.'}>
    <ResponsiveContainer width="100%" height={170} minWidth={0}>
      <LineChart data={data} margin={{ top: 10, right: 14, left: -15, bottom: 2 }}>
        <CartesianGrid vertical={false} stroke="#e1eaf0" strokeDasharray="4 4" />
        <XAxis dataKey="day" tick={{ fontSize: 11 }} tickFormatter={(value) => value.split(' ').slice(0, 2).join(' ')} />
        <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11 }} />
        <Tooltip formatter={(value) => [`${value} ${unit}`, test]} />
        <Line type="linear" dataKey="value" stroke="currentColor" strokeWidth={2.4} dot={{ r: 4 }} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  </div>;
}
