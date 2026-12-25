import { Link, useParams } from 'react-router-dom';
import { Card, Empty, Figures, PageHeader, Progress, StatusBadge } from '../components/ui';
import { useData, useMe } from '../lib/data';
import { ROLE_NAME } from '../lib/format';
import { bauStats, kpis } from '../lib/stats';
import { ActivityTable } from './Activities';
import { BauTable } from './Bau';
import { CourseTable } from './Learning';

/** One person's work in one place. Leads can open their own members, and members can open themselves. */
export default function Member() {
  const { id } = useParams();
  const me = useMe();
  const { people, projects, activities, bau, courses, nameOf } = useData();
  const p = people.find((x) => x.$id === id);
  if (!p) return <Card><Empty title="Person not found">They may be in another group.</Empty></Card>;
  const acts = activities.filter((a) => a.assigned_to === p.$id), records = bau.filter((b) => b.assigned_to === p.$id), learned = courses.filter((c) => c.member === p.$id);
  const part = new Set(acts.map((a) => a.project));
  const projs = projects.filter((x) => x.owner === p.$id || part.has(x.$id));
  const k = kpis(projs, acts), b = bauStats(records);
  const heading = 'mt-6 mb-3 text-lg font-semibold';
  const about = [ROLE_NAME[p.role], p.department, p.lead && `Lead: ${nameOf(p.lead)}`].filter(Boolean).join(' · ');
  return (
    <>
      <PageHeader title={p.$id === me.$id ? 'My progress' : p.name} sub={<>{me.isStaff && <><Link className="hover:underline" to="/team">Team members</Link> / </>}{about}</>} />
      <Figures className="md:grid-cols-6" items={[['Open activities', k.activities - k.done - acts.filter((a) => a.status === 'Cancelled').length], ['Done', k.done], ['Overdue', k.overdue, k.overdue ? 'text-danger' : ''],
        ['BAU on time', b.rate], ['BAU overdue', b.overdue, b.overdue ? 'text-danger' : ''], ['Courses completed', learned.filter((c) => c.completed_date).length]]} />
      <h2 className={heading}>Projects</h2>
      <Card>{projs.length ? <ul className="divide-y">{projs.map((x) => (
        <li key={x.$id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5"><Link className="min-w-48 flex-1 font-medium text-primary hover:underline" to={`/projects/${x.$id}`}>{x.project_id} · {x.name}</Link><StatusBadge status={x.status} /><Progress value={x.progress} className="w-36" /></li>))}</ul> : <Empty title="No projects yet" />}</Card>
      <h2 className={heading}>Activities</h2>
      <ActivityTable rows={acts} empty={<Empty title="No activities yet" />} />
      <h2 className={heading}>BAU</h2>
      <BauTable rows={records} person={false} empty="No BAU records yet" />
      <h2 className={heading}>Self-Learning</h2>
      <CourseTable rows={learned} empty="No courses yet" />
    </>
  );
}
