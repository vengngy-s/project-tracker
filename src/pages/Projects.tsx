import { Download, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PRIORITIES, STATUSES } from '../../functions/api/src/rules';
import { ActivityTable } from './Activities';
import { DataTable, type Col } from '../components/DataTable';
import { FilterBar, toOptions, useFilters, yearsOf } from '../components/Filters';
import { ActivityDialog, ProjectForm } from '../components/Forms';
import { Button, Card, Empty, PageHeader, Progress, StatusBadge, useFeedback } from '../components/ui';
import { call, message } from '../lib/api';
import { useData, useMe } from '../lib/data';
import { PROJECT_COLUMNS, exportRows } from '../lib/export';
import { plural, showDate } from '../lib/format';
import type { ProjectView } from '../lib/types';

const columns: Col<ProjectView>[] = [
  { key: 'id', header: 'Project ID', render: (p) => p.project_id, sort: (p) => p.project_id },
  { key: 'name', header: 'Name', render: (p) => <span className="font-medium">{p.name}</span>, sort: (p) => p.name, className: 'min-w-56' },
  { key: 'type', header: 'Type', render: (p) => p.typeName, sort: (p) => p.typeName }, { key: 'status', header: 'Status', render: (p) => <StatusBadge status={p.status} />, sort: (p) => STATUSES.indexOf(p.status) },
  { key: 'progress', header: 'Progress', render: (p) => <Progress value={p.progress} className="w-32" />, sort: (p) => p.progress },
  { key: 'count', header: 'Activities', render: (p) => p.activity_count, sort: (p) => p.activity_count },
  { key: 'priority', header: 'Priority', render: (p) => p.priority, sort: (p) => PRIORITIES.indexOf(p.priority) },
  { key: 'start', header: 'Start', render: (p) => showDate(p.start_date), sort: (p) => p.start_date }, { key: 'due', header: 'Due', render: (p) => showDate(p.due_date), sort: (p) => p.due_date },
  { key: 'year', header: 'Year', render: (p) => p.year, sort: (p) => p.year },
  { key: 'stakeholder', header: 'Stakeholder', render: (p) => p.stakeholderName, sort: (p) => p.stakeholderName }, { key: 'owner', header: 'Owner', render: (p) => p.ownerName, sort: (p) => p.ownerName },
];

export function Projects() {
  const me = useMe();
  const { projects, types, stakeholders } = useData();
  const { toast } = useFeedback();
  const go = useNavigate();
  const [adding, setAdding] = useState(false);
  const filters = useFilters(['q', 'year', 'type', 'status', 'stakeholder', 'priority'] as const);
  const f = filters.values, q = f.q.trim().toLowerCase();
  const rows = projects.filter((p) => (!q || [p.project_id, p.name, p.stakeholderName, p.ownerName].some((x) => x.toLowerCase().includes(q)))
    && (!f.year || p.year === +f.year) && (!f.type || p.type === f.type) && (!f.status || p.status === f.status) && (!f.stakeholder || p.stakeholder === f.stakeholder) && (!f.priority || p.priority === f.priority));
  const save = (format: 'xlsx' | 'csv') => exportRows('projects', rows, PROJECT_COLUMNS, format).catch((e) => toast(message(e), true));
  return (
    <>
      <PageHeader title="Projects">
        <Button variant="outline" disabled={!rows.length} onClick={() => save('xlsx')}><Download className="size-4" />Excel</Button>
        <Button variant="outline" disabled={!rows.length} onClick={() => save('csv')}><Download className="size-4" />CSV</Button>
        {me.isStaff && <Button onClick={() => setAdding(true)}><Plus className="size-4" />New project</Button>}
      </PageHeader>
      <FilterBar state={filters} filters={[{ key: 'q', label: 'Search projects', type: 'search' }, { key: 'year', label: 'All years', options: yearsOf(projects) }, { key: 'type', label: 'All types', options: toOptions(types) },
        { key: 'status', label: 'All statuses', options: STATUSES }, { key: 'stakeholder', label: 'All stakeholders', options: toOptions(stakeholders) }, { key: 'priority', label: 'All priorities', options: PRIORITIES }]} />
      <DataTable rows={rows} columns={columns} initialSort={{ key: 'id', desc: true }} onOpen={(p) => go(`/projects/${p.$id}`)}
        empty={<Empty title={projects.length ? 'No projects match these filters' : 'No projects yet'} />} />
      {adding && <ProjectForm onClose={() => setAdding(false)} />}
    </>
  );
}

export function ProjectDetail() {
  const { id } = useParams();
  const me = useMe();
  const { projects, activities, refresh } = useData();
  const { confirm, toast } = useFeedback();
  const go = useNavigate();
  const [dialog, setDialog] = useState<'edit' | 'add' | null>(null);
  const p = projects.find((x) => x.$id === id);
  if (!p) return <Card><Empty title="Project not found"><Link className="text-primary hover:underline" to="/projects">Back to projects</Link></Empty></Card>;
  const mine = activities.filter((a) => a.project === p.$id);
  const remove = async () => {
    if (!await confirm({ title: `Delete project ${p.project_id}?`, body: `"${p.name}" and its ${plural(p.activity_count, 'activity', 'activities')} will be permanently deleted. This cannot be undone.`, action: 'Delete project' })) return;
    try { await call('project.delete', { id: p.$id }); go('/projects'); toast('Project deleted'); } catch (e) { toast(message(e), true); }
    await refresh();
  };
  const facts = [['Type', p.typeName], ['Priority', p.priority], ['Stakeholder', p.stakeholderName], ['Owner', p.ownerName], ['Start', showDate(p.start_date)], ['Due', showDate(p.due_date)], ['Completed', showDate(p.completed_date)], ['Year', p.year]].filter(([, v]) => v);
  return (
    <>
      <PageHeader title={p.name} sub={<Link className="hover:underline" to="/projects">Projects / {p.project_id}</Link>}>
        {me.isAdmin && <Button variant="danger" onClick={remove}><Trash2 className="size-4" />Delete</Button>}
        {me.isStaff && <Button variant="outline" onClick={() => setDialog('edit')}><Pencil className="size-4" />Edit</Button>}
        {me.isStaff && <Button onClick={() => setDialog('add')}><Plus className="size-4" />Add activity</Button>}
      </PageHeader>
      <Card className="mb-5 p-5">
        <div className="flex flex-wrap items-center gap-4"><StatusBadge status={p.status} /><Progress value={p.progress} className="w-full max-w-sm" /></div>
        {p.description && <p className="mt-4 max-w-prose whitespace-pre-line">{p.description}</p>}
        <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">{facts.map(([k, v]) => <div key={k}><dt className="text-xs text-muted-fg">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl>
        {p.remark && <p className="mt-4 border-t pt-4 whitespace-pre-line"><span className="text-muted-fg">Remark: </span>{p.remark}</p>}
      </Card>
      <h2 className="mb-3 text-lg font-semibold">{me.isStaff ? 'Activities' : 'Your activities'}</h2>
      <ActivityTable rows={mine} inProject empty={<Empty title="No activities yet" />} />
      {dialog === 'edit' && <ProjectForm project={p} onClose={() => setDialog(null)} />}
      {dialog === 'add' && <ActivityDialog projectRef={p.$id} onClose={() => setDialog(null)} />}
    </>
  );
}
