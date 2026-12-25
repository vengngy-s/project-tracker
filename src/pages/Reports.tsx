import { Download } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, LabelList, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { MONTH_NAMES, today } from '../../functions/api/src/rules';
import { FilterBar, toOptions, useFilters } from '../components/Filters';
import { Button, Card, Figures, PageHeader, Segments, useFeedback } from '../components/ui';
import { message } from '../lib/api';
import { useData, useMe, usePersonOptions } from '../lib/data';
import { showDate } from '../lib/format';
import { buildReport, cellText, hasChart, trimChart, type Block, type Chart } from '../lib/reports';

const PARTS = ['Everything', 'Projects', 'Activities', 'BAU'] as const;
const FORMATS = ['Word', 'PDF', 'Excel'] as const;
const COLOR = { blue: 'var(--progress)', green: 'var(--done)', red: 'var(--late)' };

export default function Reports() {
  const me = useMe();
  const { projects, activities, bau, types } = useData();
  const persons = usePersonOptions();
  const { toast } = useFeedback();
  const [params, setParams] = useSearchParams();
  const part = PARTS.find((p) => p === params.get('part')) ?? 'Everything';
  const [busy, setBusy] = useState('');
  const filters = useFilters(['year', 'month', 'person', 'type'] as const);
  const f = filters.values;
  const report = useMemo(() => buildReport({ projects, activities, bau }, f), [projects, activities, bau, JSON.stringify(f)]);
  const sections = part === 'Everything' ? report : report.filter((s) => s.title === part);
  const years = [...new Set([...projects.map((p) => p.year), ...activities.map((a) => a.year), ...bau.map((b) => +b.deadline.slice(0, 4))])].sort((a, b) => b - a).map(String);
  const months = MONTH_NAMES.map((label, i) => ({ value: String(i + 1).padStart(2, '0'), label }));
  const name = (list: { value: string; label: string }[], id: string) => list.find((x) => x.value === id)?.label ?? '';
  const scope = me.isAdmin ? 'Everyone' : 'Your group';
  const words = [f.month && f.year ? `${name(months, f.month)} ${f.year}` : f.year ? `Year ${f.year}` : f.month ? `Every ${name(months, f.month)}` : 'All dates',
    f.person ? name(persons, f.person) : me.isAdmin ? 'everyone' : `${me.name}'s group`, f.type ? name(toOptions(types), f.type) : 'all project types'].join(', ');

  const save = async (format: (typeof FORMATS)[number]) => {
    setBusy(format);
    try {
      const files = await import('../lib/report-files');
      const info = { title: part === 'Everything' ? 'Project report' : `${part} report`, filters: words, by: me.name, sections };
      await { Word: files.saveWord, PDF: files.savePdf, Excel: files.saveExcel }[format](info);
    } catch (e) { toast(message(e), true); } finally { setBusy(''); }
  };
  return (
    <>
      <PageHeader title="Reports" sub={`${words}. ${showDate(today())}`}>
        {FORMATS.map((x) => <Button key={x} variant={x === 'Word' ? 'primary' : 'outline'} busy={busy === x} disabled={!!busy} onClick={() => save(x)}>{busy !== x && <Download className="size-4" />}{x}</Button>)}
      </PageHeader>
      <div className="mb-4"><Segments label="Part of the report" value={part} options={PARTS} onChange={(v) => setParams((p) => { if (v === 'Everything') p.delete('part'); else p.set('part', v); return p; }, { replace: true })} /></div>
      <FilterBar state={filters} filters={[{ key: 'year', label: 'All years', options: years }, { key: 'month', label: 'All months', options: months }, { key: 'person', label: scope, options: persons }, { key: 'type', label: 'All project types', options: toOptions(types) }]} />
      {f.month && <p className="mb-4 text-muted-fg">A month shows work finished in that month. Work that is not finished is placed by its due date, or its start date if it has none.</p>}
      {sections.map((s) => (
        <section key={s.key} className="mb-8">
          <h2 className="text-xl font-semibold">{s.title}</h2>{s.note && <p className="text-muted-fg">{s.note}{!me.isStaff && s.key === 'bau' && ' You see only your own BAU tasks.'}</p>}
          <Figures items={s.figures} className={`mt-3 ${s.figures.length === 5 ? 'md:grid-cols-5' : 'md:grid-cols-6'}`} />
          <div className="grid items-start gap-4 xl:grid-cols-2">{s.blocks.map((b) => <BlockCard key={b.title} block={b} />)}</div>
        </section>
      ))}
    </>
  );
}

function BlockCard({ block: b }: { block: Block }) {
  const number = b.columns.map((_, i) => i > 0 && b.rows.every((r) => r[i] === null || typeof r[i] === 'number'));
  return (
    <Card className={`min-w-0 overflow-hidden ${b.columns.length > 5 || !b.chart ? 'xl:col-span-2' : ''}`}>
      <div className="flex items-start justify-between gap-3 px-4 pt-4"><div><h3 className="font-semibold">{b.title}</h3>{b.note && <p className="text-xs text-muted-fg">{b.note}</p>}</div>
        {b.rows.length > 0 && <Button variant="ghost" className="h-7 px-2 text-xs text-muted-fg" aria-label={`Download ${b.title} as CSV`} onClick={async () => (await import('../lib/report-files')).saveCsv(b)}><Download className="size-3.5" />CSV</Button>}</div>
      {!b.rows.length ? <p className="px-4 py-10 text-center text-muted-fg">{b.empty}</p> : (
        <>
          {hasChart(b) && <div className="px-4 pt-3"><ScreenChart chart={trimChart(b.chart)} /></div>}
          <div className="mt-3 max-h-96 overflow-auto border-t"><table className="w-full text-left">
            <thead className="sticky top-0 bg-muted text-xs text-muted-fg"><tr>{b.columns.map((c, i) => <th key={c.name} className={`px-4 py-2 font-medium whitespace-nowrap ${number[i] ? 'text-right' : ''}`}>{c.name}</th>)}</tr></thead>
            <tbody className="divide-y">{b.rows.map((r, k) => <tr key={k}>{r.map((v, i) => <td key={i} className={`px-4 py-2 ${number[i] ? 'text-right tabular-nums' : b.columns[i].wide ? 'min-w-40' : 'whitespace-nowrap'}`}>{cellText(v, b.columns[i])}</td>)}</tr>)}</tbody>
          </table></div>
        </>
      )}
    </Card>
  );
}

const tick = { fill: 'var(--muted-fg)', fontSize: 12 }, label = { fill: 'var(--fg)', fontSize: 12 };
const tip = { contentStyle: { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 8, color: 'var(--fg)' }, itemStyle: { color: 'var(--fg)' }, labelStyle: { color: 'var(--fg)', fontWeight: 600 }, cursor: { fill: 'var(--muted)' } };
function ScreenChart({ chart }: { chart: Chart }) {
  const data = chart.labels.map((name, i) => ({ name, ...Object.fromEntries(chart.series.map((s) => [s.name, s.values[i]])) }));
  const text = (v: unknown) => (chart.percent ? `${v}%` : v ? String(v) : '');
  if (chart.kind === 'bars') return (
    <div style={{ height: chart.labels.length * 30 + 10 }}><ResponsiveContainer><BarChart data={data} layout="vertical" margin={{ right: 44 }}>
      <XAxis type="number" hide domain={chart.percent ? [0, 100] : [0, 'dataMax']} /><YAxis type="category" dataKey="name" width={150} tick={tick} axisLine={false} tickLine={false} interval={0} tickFormatter={(s: string) => (s.length > 22 ? s.slice(0, 21) + '…' : s)} />
      <Tooltip {...tip} formatter={(v) => [text(v) || '0', chart.series[0].name]} />
      <Bar dataKey={chart.series[0].name} fill={COLOR[chart.series[0].color]} radius={[0, 4, 4, 0]} maxBarSize={18}><LabelList position="right" formatter={text} {...label} /></Bar></BarChart></ResponsiveContainer></div>
  );
  return (
    <div className="h-56"><ResponsiveContainer><BarChart data={data} barGap={2} margin={{ top: 18 }}>
      <CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="name" tick={tick} axisLine={false} tickLine={false} /><YAxis allowDecimals={false} tick={tick} axisLine={false} tickLine={false} width={28} />
      <Tooltip {...tip} />{chart.series.length > 1 && <Legend itemSorter={null} iconType="square" iconSize={10} formatter={(v) => <span style={{ color: 'var(--fg)' }}>{v}</span>} />}
      {chart.series.map((s) => <Bar key={s.name} dataKey={s.name} fill={COLOR[s.color]} radius={[4, 4, 0, 0]} maxBarSize={32}><LabelList position="top" formatter={text} {...label} /></Bar>)}</BarChart></ResponsiveContainer></div>
  );
}
