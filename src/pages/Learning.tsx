import { Download, ExternalLink, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { MONTH_NAMES, today } from '../../functions/api/src/rules';
import { DataTable, type Col } from '../components/DataTable';
import { FilterBar, toOptions, useFilters } from '../components/Filters';
import { usePeopleOptions, useSave } from '../components/Forms';
import { Alert, Button, Empty, Field, Input, Modal, PageHeader, Select, useFeedback } from '../components/ui';
import { call, message } from '../lib/api';
import { useData, useMe } from '../lib/data';
import { COURSE_COLUMNS, courseMonth, courseYear, exportRows } from '../lib/export';
import { showDate } from '../lib/format';
import type { CourseView } from '../lib/types';

const SITES = ['Coursera', 'Udemy', 'edX', 'DataCamp', 'LinkedIn Learning', 'Kaggle', 'YouTube'];
const columns: Col<CourseView>[] = [
  { key: 'no', header: 'No', render: (c) => c.no, sort: (c) => c.no }, { key: 'course', header: 'Course', render: (c) => c.course, sort: (c) => c.course },
  { key: 'title', header: 'Title', render: (c) => <span className="font-medium">{c.title}</span>, sort: (c) => c.title, className: 'min-w-64' },
  { key: 'completed', header: 'Completed date', render: (c) => showDate(c.completed_date), sort: (c) => c.completed_date }, { key: 'member', header: 'Member', render: (c) => c.memberName, sort: (c) => c.memberName },
  { key: 'link', header: 'Link', render: (c) => c.link && /^https?:\/\//i.test(c.link) && <a href={c.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline" onClick={(e) => e.stopPropagation()}>Certificate<ExternalLink className="size-3.5" /></a> },
  { key: 'month', header: 'Month', render: courseMonth, sort: (c) => (c.completed_date ? +c.completed_date.slice(5, 7) : null) }, { key: 'year', header: 'Year', render: courseYear, sort: courseYear },
];

export function CourseTable({ rows, empty }: { rows: CourseView[]; empty: string }) {
  const [edit, setEdit] = useState<CourseView | null>(null);
  return <><DataTable rows={rows} columns={columns} initialSort={{ key: 'no' }} onOpen={setEdit} empty={<Empty title={empty} />} />{edit && <CourseForm course={edit} onClose={() => setEdit(null)} />}</>;
}

export default function Learning() {
  const me = useMe();
  const { courses, people } = useData();
  const { toast } = useFeedback();
  const [adding, setAdding] = useState(false);
  const filters = useFilters(['q', 'member', 'course', 'month', 'year'] as const);
  const f = filters.values, q = f.q.trim().toLowerCase();
  const rows = courses.filter((c) => (!q || [c.course, c.title, c.memberName].some((x) => x.toLowerCase().includes(q))) && (!f.member || c.member === f.member) && (!f.course || c.course === f.course)
    && (!f.month || courseMonth(c) === f.month) && (!f.year || courseYear(c) === +f.year));
  const years = [...new Set(courses.map(courseYear).filter(Boolean))].sort().reverse().map(String);
  const save = (format: 'xlsx' | 'csv') => exportRows('self-learning', rows, COURSE_COLUMNS, format).catch((e) => toast(message(e), true));
  return (
    <>
      <PageHeader title="Self-Learning" sub="Courses taken on Coursera, Udemy and other sites">
        <Button variant="outline" disabled={!rows.length} onClick={() => save('xlsx')}><Download className="size-4" />Excel</Button><Button variant="outline" disabled={!rows.length} onClick={() => save('csv')}><Download className="size-4" />CSV</Button>
        <Button onClick={() => setAdding(true)}><Plus className="size-4" />Add course</Button>
      </PageHeader>
      <FilterBar state={filters} filters={[{ key: 'q', label: 'Search courses', type: 'search' }, ...(me.isStaff ? [{ key: 'member' as const, label: 'All members', options: toOptions(people) }] : []),
        { key: 'course', label: 'All sites', options: [...new Set(courses.map((c) => c.course))].sort() }, { key: 'month', label: 'All months', options: MONTH_NAMES }, { key: 'year', label: 'All years', options: years }]} />
      <CourseTable rows={rows} empty={courses.length ? 'No courses match these filters' : 'No courses yet'} />
      {adding && <CourseForm onClose={() => setAdding(false)} />}
    </>
  );
}

function CourseForm({ course, onClose }: { course?: CourseView; onClose: () => void }) {
  const me = useMe();
  const { courses } = useData();
  const { confirm } = useFeedback();
  const people = usePeopleOptions(course?.member ?? me.$id);
  const { busy, error, run } = useSave(onClose);
  const [f, setF] = useState({ course: course?.course ?? '', title: course?.title ?? '', completed_date: course?.completed_date ?? '', member: course?.member ?? me.$id, link: course?.link ?? '' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const remove = async () => { if (await confirm({ title: 'Delete this course?', body: `"${course!.title}" will be permanently deleted.`, action: 'Delete course' })) await run(() => call('course.delete', { id: course!.$id }), 'Course deleted'); };
  return (
    <Modal title={course ? 'Edit course' : 'Add course'} onClose={onClose}>
      <form className="grid gap-4" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(() => call('course.save', { ...f, id: course?.$id }), course ? 'Course saved' : 'Course added'); }}>
        <Field label="Course" hint="The learning site. Choose one or type your own">{(id) => <><Input id={id} required maxLength={120} list="sites" placeholder="Coursera" value={f.course} onChange={set('course')} /><datalist id="sites">{[...new Set([...SITES, ...courses.map((c) => c.course)])].map((s) => <option key={s} value={s} />)}</datalist></>}</Field>
        <Field label="Title" hint="The name of the course">{(id) => <Input id={id} required maxLength={300} value={f.title} onChange={set('title')} />}</Field>
        <Field label="Completed date" hint="Leave empty while the course is still in progress. Month and Year are filled in from this">{(id) => <Input id={id} type="date" max={today()} value={f.completed_date} onChange={set('completed_date')} />}</Field>
        {me.isStaff && <Field label="Member">{(id) => <Select id={id} required value={f.member} options={people} onChange={set('member')} />}</Field>}
        <Field label="Certificate link">{(id) => <Input id={id} type="url" maxLength={2000} placeholder="https://" value={f.link} onChange={set('link')} />}</Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">{course && <Button variant="danger" className="mr-auto" disabled={busy} onClick={remove}><Trash2 className="size-4" />Delete</Button>}<Button variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" busy={busy}>{course ? 'Save course' : 'Add course'}</Button></div>
      </form>
    </Modal>
  );
}
