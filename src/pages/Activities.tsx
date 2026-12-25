import { Download, Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PRIORITIES, STATUSES } from '../../functions/api/src/rules';
import { DataTable, type Col } from '../components/DataTable';
import { FilterBar, toOptions, useFilters, yearsOf } from '../components/Filters';
import { ActivityDialog } from '../components/Forms';
import { Button, Empty, PageHeader, Progress, StatusBadge, Tag, useFeedback } from '../components/ui';
import { message } from '../lib/api';
import { useData, usePersonOptions } from '../lib/data';
import { ACTIVITY_COLUMNS, exportRows } from '../lib/export';
import { showDate } from '../lib/format';
import type { ActivityView } from '../lib/types';

const columns: Col<ActivityView>[] = [
  { key: 'id', header: 'Activity ID', render: (a) => a.activity_id, sort: (a) => a.activity_id },
  { key: 'pid', header: 'Project ID', render: (a) => a.projectId, sort: (a) => a.projectId },
  { key: 'project', header: 'Project', render: (a) => a.projectName, sort: (a) => a.projectName, className: 'min-w-44' },
  { key: 'name', header: 'Activity', render: (a) => <span className="line-clamp-3 font-medium">{a.name}</span>, sort: (a) => a.name, className: 'min-w-64' },
  { key: 'type', header: 'Type', render: (a) => a.typeName, sort: (a) => a.typeName },
  { key: 'status', header: 'Status', render: (a) => <StatusBadge status={a.status} />, sort: (a) => STATUSES.indexOf(a.status) },
  { key: 'progress', header: 'Progress', render: (a) => <Progress value={a.progress} className="w-28" />, sort: (a) => a.progress },
  { key: 'start', header: 'Start', render: (a) => showDate(a.start_date), sort: (a) => a.start_date },
  { key: 'due', header: 'Due', render: (a) => <>{showDate(a.due_date)} {a.overdue && <Tag tone="danger">Overdue</Tag>}</>, sort: (a) => a.due_date },
  { key: 'completed', header: 'Completed', render: (a) => showDate(a.completed_date), sort: (a) => a.completed_date },
  { key: 'year', header: 'Year', render: (a) => a.year, sort: (a) => a.year },
  { key: 'stakeholder', header: 'Stakeholder', render: (a) => a.stakeholderName, sort: (a) => a.stakeholderName },
  { key: 'assigned', header: 'Assigned to', render: (a) => a.assignedName, sort: (a) => a.assignedName },
  { key: 'priority', header: 'Priority', render: (a) => a.priority, sort: (a) => PRIORITIES.indexOf(a.priority) },
  { key: 'remark', header: 'Remark', render: (a) => <span className="line-clamp-2">{a.remark}</span>, className: 'min-w-48' },
];
const inProjectColumns = columns.filter((c) => !['pid', 'project', 'type'].includes(c.key));

/** The open activity is kept in the web address, so search results and shared links can open it directly. */
export function ActivityTable({ rows, empty, inProject }: { rows: ActivityView[]; empty: ReactNode; inProject?: boolean }) {
  const { activities } = useData();
  const [params, setParams] = useSearchParams();
  const open = activities.find((a) => a.$id === params.get('open'));
  const show = (id?: string) => setParams((p) => { if (id) p.set('open', id); else p.delete('open'); return p; }, { replace: true });
  return (
    <>
      <DataTable rows={rows} columns={inProject ? inProjectColumns : columns} initialSort={{ key: 'id', desc: true }} onOpen={(a) => show(a.$id)} empty={empty} />
      {open && <ActivityDialog key={open.$id} activity={open} onClose={() => show()} />}
    </>
  );
}

export default function Activities() {
  const persons = usePersonOptions();
  const { activities, projects, types, stakeholders } = useData();
  const { toast } = useFeedback();
  const [adding, setAdding] = useState(false);
  const filters = useFilters(['q', 'year', 'type', 'status', 'priority', 'stakeholder', 'assigned', 'from', 'to'] as const);
  const f = filters.values, q = f.q.trim().toLowerCase();
  const statusOptions = ['Overdue', ...STATUSES];
  const rows = activities.filter((a) => (!q || [a.activity_id, a.projectId, a.projectName, a.name, a.stakeholderName, a.assignedName].some((x) => x.toLowerCase().includes(q)))
    && (!f.year || a.year === +f.year) && (!f.type || a.typeId === f.type) && (!f.status || (f.status === 'Overdue' ? a.overdue : a.status === f.status)) && (!f.priority || a.priority === f.priority)
    && (!f.stakeholder || a.stakeholder === f.stakeholder) && (!f.assigned || a.assigned_to === f.assigned) && (!f.from || (a.start_date ?? '') >= f.from) && (!f.to || (!!a.start_date && a.start_date <= f.to)));
  const save = (format: 'xlsx' | 'csv') => exportRows('activities', rows, ACTIVITY_COLUMNS, format).catch((e) => toast(message(e), true));
  return (
    <>
      <PageHeader title="Activities">
        <Button variant="outline" disabled={!rows.length} onClick={() => save('xlsx')}><Download className="size-4" />Excel</Button>
        <Button variant="outline" disabled={!rows.length} onClick={() => save('csv')}><Download className="size-4" />CSV</Button>
        <Button disabled={!projects.length} title={projects.length ? undefined : 'Create a project first'} onClick={() => setAdding(true)}><Plus className="size-4" />New activity</Button>
      </PageHeader>
      <FilterBar state={filters} filters={[{ key: 'q', label: 'Search activities', type: 'search' }, { key: 'year', label: 'All years', options: yearsOf(activities) }, { key: 'type', label: 'All types', options: toOptions(types) },
        { key: 'status', label: 'All statuses', options: statusOptions }, { key: 'priority', label: 'All priorities', options: PRIORITIES }, { key: 'stakeholder', label: 'All stakeholders', options: toOptions(stakeholders) },
        { key: 'assigned', label: 'Everyone', options: persons }, { key: 'from', label: 'Started from', type: 'date' }, { key: 'to', label: 'to', type: 'date' }]} />
      <ActivityTable rows={rows} empty={<Empty title={activities.length ? 'No activities match these filters' : 'No activities yet'}>{!activities.length && 'Create a project first, then add its activities.'}</Empty>} />
      {adding && <ActivityDialog onClose={() => setAdding(false)} />}
    </>
  );
}
