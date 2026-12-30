import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatINR } from '../../utils/format.js';

export default function PriceTrendChart({ points }) {
  if (!Array.isArray(points) || points.length < 2) return null;
  const data = points.map((point) => ({ date: new Date(point.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), price: Number(point.price) }));
  return <div className="h-[220px] w-full"><ResponsiveContainer width="100%" height="100%"><LineChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}><CartesianGrid stroke="#e8eee8" strokeDasharray="3 3" /><XAxis dataKey="date" tick={{ fontSize: 10, fill: '#66736a' }} axisLine={false} tickLine={false} /><YAxis tickFormatter={(value) => `₹${value}`} tick={{ fontSize: 10, fill: '#66736a' }} axisLine={false} tickLine={false} width={48} /><Tooltip formatter={(value) => [formatINR(value), 'Reported price']} contentStyle={{ border: '1px solid #dce5dc', borderRadius: 10, fontSize: 12 }} /><Line type="monotone" dataKey="price" stroke="#166534" strokeWidth={2.5} dot={{ r: 3, fill: '#166534' }} activeDot={{ r: 5 }} /></LineChart></ResponsiveContainer></div>;
}
