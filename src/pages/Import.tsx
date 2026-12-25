import { clsx } from 'clsx';
import { FileSpreadsheet } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { duplicateKey } from '../../functions/api/src/rules';
import { toOptions } from '../components/Filters';
import { Alert, Button, Card, Field, PageHeader, Select, Tag, useFeedback } from '../components/ui';
import { call, message } from '../lib/api';
import { useData, useMe } from '../lib/data';
import { plural } from '../lib/format';
import { FIELDS, check, detect, findHeader, readFile, toDrafts, type Cell, type Draft, type Field as Key, type Mapping } from '../lib/importer';

const BATCH = 25;
interface Result { created: number; skipped: number; projects: number; errors: { row: number; message: string }[] }

export default function Import() {
  const me = useMe();
  const { projects, activities, types, people, refresh } = useData();
  const { confirm } = useFeedback();
  const [sheets, setSheets] = useState<{ name: string; rows: Cell[][] }[]>([]);
  const [sheet, setSheet] = useState(0);
  const [map, setMap] = useState<Mapping>({});
  const [drafts, setDrafts] = useState<{ row: number; draft: Draft }[] | null>(null);
  const [assignee, setAssignee] = useState(me.$id);
  const [show, setShow] = useState<'all' | 'problems'>('all');
  const [limit, setLimit] = useState(100);
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');

  const rows = sheets[sheet]?.rows ?? [];
  const header = useMemo(() => findHeader(rows), [rows]);
  const checked = useMemo(() => drafts && check(drafts, {
    existing: new Set(activities.map((a) => duplicateKey(a.projectId, a.name, a.start_date))),
    projects: new Map(projects.map((p) => [p.project_id, { name: p.name, typeName: p.typeName }])), types: types.map((t) => t.name), canAddTypes: me.isAdmin,
  }), [drafts, activities, projects, types, me.isAdmin]);

  const choose = (list: typeof sheets, i: number) => { setSheet(i); setMap(detect(list[i].rows[findHeader(list[i].rows)] ?? [])); setDrafts(null); };
  const open = async (file?: File) => {
    if (!file) return;
    setError(''); setResult(null);
    try {
      const list = (await readFile(file)).filter((s) => s.rows.length > 1);
      if (!list.length) throw new Error('This file has no rows to import.');
      setSheets(list); choose(list, 0);
    } catch (e) { setSheets([]); setError(message(e)); }
  };
  const reset = () => { setSheets([]); setDrafts(null); setResult(null); setError(''); };

  const bad = checked?.filter((r) => Object.keys(r.errors).length) ?? [];
  const repeat = checked?.filter((r) => r.duplicate && !Object.keys(r.errors).length) ?? [];
  const good = checked?.filter((r) => !r.duplicate && !Object.keys(r.errors).length) ?? [];
  const missing = FIELDS.filter((f) => f.required && map[f.key] === undefined);

  const run = async () => {
    if (bad.length && !await confirm({ title: `Leave out ${plural(bad.length, 'row')} with errors?`, body: `${plural(good.length, 'row')} will be imported now. You can fix the others and import the file again; rows already imported are skipped.`, action: 'Import the rest' })) return;
    setError(''); setProgress(0);
    const total: Result = { created: 0, skipped: 0, projects: 0, errors: [] };
    try {
      for (let i = 0; i < good.length; i += BATCH) {
        const r = await call<Result>('import.commit', { rows: good.slice(i, i + BATCH).map((x) => x.payload), assigned_to: assignee || null });
        total.created += r.created; total.skipped += r.skipped; total.projects += r.projects; total.errors.push(...r.errors);
        setProgress(Math.min(good.length, i + BATCH));
      }
      setResult(total); setDrafts(null); setSheets([]);
    } catch (e) { setError(`${message(e)} ${plural(total.created, 'row was', 'rows were')} imported before this. Import again to continue; rows already imported are skipped.`); }
    setProgress(null);
    await refresh();
  };

  return (
    <>
      <PageHeader title="Excel import" sub="Bring in your existing records. Project_ID values stay exactly as they are." />
      {!me.isStaff && !me.lead && <p className="mb-4 rounded-lg bg-soft px-4 py-3 text-soft-fg">You have no lead yet, so the Stakeholder column is left out, and you can add up to 20 projects and 100 activities.</p>}
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}

      {result && (
        <Card className="mb-4 p-5">
          <h2 className="text-lg font-semibold">Import finished</h2>
          <p className="mt-1">{plural(result.created, 'activity', 'activities')} and {plural(result.projects, 'new project')} added.{result.skipped > 0 && ` ${plural(result.skipped, 'duplicate')} skipped.`}</p>
          {result.errors.length > 0 && <ul className="mt-3 list-disc pl-5 text-danger">{result.errors.map((e) => <li key={e.row}>Row {e.row}: {e.message}</li>)}</ul>}
          <div className="mt-4 flex gap-2"><Link to="/activities" className="inline-flex h-9 items-center rounded-lg bg-primary px-3.5 font-medium text-primary-fg">View activities</Link><Button variant="outline" onClick={reset}>Import another file</Button></div>
        </Card>
      )}

      {!sheets.length && !result && (
        <label onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void open(e.dataTransfer.files[0]); }}
          className="grid cursor-pointer place-items-center gap-2 rounded-xl border-2 border-dashed bg-card px-4 py-16 text-center hover:border-primary focus-within:border-primary">
          <FileSpreadsheet className="size-9 text-primary" /><span className="text-base font-medium">Choose an Excel or CSV file, or drop it here</span>
          <span className="text-muted-fg">Nothing is saved until you have checked the preview.</span>
          <input type="file" accept=".xlsx,.csv" className="sr-only" onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      )}

      {sheets.length > 0 && !drafts && (
        <Card className="p-5">
          <h2 className="text-lg font-semibold">Match your columns</h2>
          <p className="mb-4 text-muted-fg">Header found on row {header + 1}. Change anything that was matched wrongly.</p>
          {sheets.length > 1 && <Field label="Sheet" className="mb-4 max-w-xs">{(id) => <Select id={id} value={sheet} options={sheets.map((s, i) => ({ value: String(i), label: s.name }))} onChange={(e) => choose(sheets, +e.target.value)} />}</Field>}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{FIELDS.map((f) => (
            <Field key={f.key} label={f.label + (f.required ? ' *' : '')}>{(id) => <Select id={id} aria-invalid={f.required && map[f.key] === undefined} empty="Not in my file" value={map[f.key] ?? ''}
              options={(rows[header] ?? []).map((h, i) => ({ value: String(i), label: String(h ?? '') || `Column ${i + 1}` }))} onChange={(e) => setMap({ ...map, [f.key]: e.target.value === '' ? undefined : +e.target.value })} />}</Field>
          ))}</div>
          {missing.length > 0 && <p className="mt-4 text-danger">Choose a column for {missing.map((f) => f.label).join(', ')}.</p>}
          <div className="mt-5 flex gap-2"><Button disabled={missing.length > 0} onClick={() => { setDrafts(toDrafts(rows, header, map)); setLimit(100); }}>Check the rows</Button><Button variant="outline" onClick={reset}>Cancel</Button></div>
        </Card>
      )}

      {checked && (
        <>
          <Card className="mb-4 flex flex-wrap items-end gap-x-8 gap-y-4 p-5">
            <Count n={good.length} label="ready to import" /><Count n={bad.length} label="with errors" tone={bad.length ? 'text-danger' : ''} /><Count n={repeat.length} label="duplicates, skipped" />
            {me.isStaff && <Field label="Assign these activities to" className="w-60">{(id) => <Select id={id} empty="Nobody yet" value={assignee} options={toOptions(people.filter((p) => p.active))} onChange={(e) => setAssignee(e.target.value)} />}</Field>}
            <div className="ml-auto flex gap-2"><Button variant="outline" disabled={progress !== null} onClick={() => setDrafts(null)}>Back</Button>
              <Button busy={progress !== null} disabled={!good.length} onClick={run}>{progress !== null ? `Importing ${progress} of ${good.length}` : `Import ${plural(good.length, 'row')}`}</Button></div>
          </Card>
          <div className="mb-3 flex gap-2">{(['all', 'problems'] as const).map((s) => <Button key={s} variant={show === s ? 'primary' : 'outline'} onClick={() => setShow(s)}>{s === 'all' ? 'All rows' : 'Errors and notes'}</Button>)}</div>
          <Preview rows={show === 'all' ? checked : checked.filter((r) => Object.keys(r.errors).length || r.notes.length || r.duplicate)} limit={limit} more={() => setLimit(limit + 100)}
            edit={(row, key, value) => setDrafts((d) => d!.map((x) => (x.row === row ? { ...x, draft: { ...x.draft, [key]: value } } : x)))} />
        </>
      )}
    </>
  );
}
const Count = ({ n, label, tone }: { n: number; label: string; tone?: string }) => <div><p className={clsx('text-2xl font-semibold', tone)}>{n.toLocaleString()}</p><p className="text-muted-fg">{label}</p></div>;
const WIDTH: Partial<Record<Key, string>> = { project_name: 'w-52', activity_name: 'w-80', stakeholder: 'w-48', remark: 'w-48', project_id: 'w-20', year: 'w-16', progress: 'w-20' };

function Preview({ rows, limit, more, edit }: { rows: ReturnType<typeof check>; limit: number; more: () => void; edit: (row: number, key: Key, value: string) => void }) {
  if (!rows.length) return <Card className="p-8 text-center text-muted-fg">No errors or notes.</Card>;
  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="text-left">
          <thead className="border-b bg-muted/60 text-xs text-muted-fg"><tr><th className="px-3 py-2 font-medium">Row</th><th className="min-w-56 px-3 py-2 font-medium">Check</th>{FIELDS.map((f) => <th key={f.key} className="px-2 py-2 font-medium whitespace-nowrap">{f.label}</th>)}</tr></thead>
          <tbody className="divide-y">{rows.slice(0, limit).map((r) => {
            const errors = Object.entries(r.errors) as [Key, string][];
            return (
              <tr key={r.row} className="align-top">
                <td className="px-3 py-2.5 text-muted-fg tabular-nums">{r.row}</td>
                <td className="px-3 py-2.5 text-xs">
                  {errors.map(([k, m]) => <p key={k} className="text-danger">{FIELDS.find((f) => f.key === k)!.label}: {m}</p>)}
                  {!errors.length && (r.duplicate ? <Tag>Duplicate, skipped</Tag> : <Tag tone="info">Ready</Tag>)}
                  {r.notes.map((n) => <p key={n} className="mt-1 text-muted-fg">{n}</p>)}
                </td>
                {FIELDS.map((f) => <td key={f.key} className="p-1"><input aria-label={`${f.label}, row ${r.row}`} aria-invalid={!!r.errors[f.key]} value={r.draft[f.key]} onChange={(e) => edit(r.row, f.key, e.target.value)}
                  className={clsx('h-8 rounded-md border border-transparent bg-transparent px-1.5 hover:border-line focus:bg-card aria-invalid:border-danger aria-invalid:bg-danger/10', WIDTH[f.key] ?? 'w-32')} /></td>)}
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      {rows.length > limit && <div className="border-t p-3 text-center"><Button variant="outline" onClick={more}>Show more ({(rows.length - limit).toLocaleString()} left)</Button></div>}
    </Card>
  );
}
