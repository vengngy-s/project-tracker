import { Permission, Role } from 'node-appwrite';

/** Database schema for every phase. All writes go through the `api` function, so nobody has write permission here. */
const staff = [Permission.read(Role.label('admin')), Permission.read(Role.label('manager'))];
const team = [...staff, Permission.read(Role.label('member'))];

const str = (key: string, size: number, required = false) => ({ key, type: 'varchar', size, required });
const long = (key: string) => ({ key, type: 'text', required: false });
const int = (key: string, required = false) => ({ key, type: 'integer', required });
const bool = (key: string) => ({ key, type: 'boolean', required: false });
const time = (key: string) => ({ key, type: 'datetime', required: false });
const day = (key: string, required = false) => str(key, 10, required); // YYYY-MM-DD
const link = (key: string, required = false) => str(key, 36, required); // another row's ID
const unique = (...attributes: string[]) => ({ key: `u_${attributes[0]}`, type: 'unique', attributes });
const index = (...attributes: string[]) => ({ key: `i_${attributes[0]}`, type: 'key', attributes });

export interface TableDef { id: string; name: string; permissions: string[]; rowSecurity: boolean; columns: object[]; indexes: object[] }

export const TABLES: TableDef[] = [
  { id: 'profiles', name: 'Profiles', permissions: team, rowSecurity: true,
    columns: [str('name', 120, true), str('email', 320, true), str('role', 16, true), str('department', 120), bool('active'), bool('approved')],
    indexes: [] },
  { id: 'project_types', name: 'Project types', permissions: team, rowSecurity: false,
    columns: [str('name', 120, true), bool('active')], indexes: [unique('name')] },
  { id: 'stakeholders', name: 'Stakeholders', permissions: team, rowSecurity: false,
    columns: [str('name', 120, true), bool('active')], indexes: [unique('name')] },
  { id: 'projects', name: 'Projects', permissions: staff, rowSecurity: true,
    columns: [str('project_id', 36, true), int('seq', true), str('name', 200, true), long('description'), link('type'),
      str('status', 20, true), str('priority', 20, true), day('start_date'), day('due_date'), day('completed_date'), int('year', true),
      link('stakeholder'), link('owner'), int('progress'), int('activity_count'), bool('imported'), long('remark')],
    indexes: [unique('project_id'), index('seq'), index('year')] },
  { id: 'activities', name: 'Activities', permissions: staff, rowSecurity: true,
    columns: [str('activity_id', 36, true), int('seq', true), link('project', true), str('name', 500, true), str('status', 20, true),
      int('progress', true), str('priority', 20, true), day('start_date'), day('due_date'), day('completed_date'), int('year', true),
      link('stakeholder'), link('assigned_to'), long('remark')],
    indexes: [unique('activity_id'), index('seq'), index('project'), index('assigned_to'), index('due_date')] },
  // Read through the api function, which checks who is asking.
  { id: 'activity_updates', name: 'Activity updates', permissions: [], rowSecurity: false,
    columns: [link('activity', true), link('project', true), link('user', true), str('user_name', 120), str('old_status', 20),
      str('new_status', 20), int('old_progress'), int('new_progress'), long('note')],
    indexes: [index('activity')] },

  // Phase 2 to 4. Created now so the database does not need changing later.
  { id: 'bau_templates', name: 'BAU templates', permissions: staff, rowSecurity: true,
    columns: [str('bau_id', 36, true), int('seq', true), str('name', 200, true), long('description'), str('frequency', 20, true),
      int('deadline_working_day'), link('assigned_to'), str('department', 120), day('start_date'), bool('active')],
    indexes: [unique('bau_id')] },
  { id: 'bau_cycles', name: 'BAU cycles', permissions: staff, rowSecurity: true,
    columns: [link('template', true), str('period', 20, true), day('deadline', true), link('assigned_to'), str('status', 20, true),
      int('progress'), time('completed_at'), int('delay_days'), long('remark')],
    indexes: [unique('template', 'period'), index('deadline')] },
  { id: 'bau_completions', name: 'BAU completion log', permissions: [], rowSecurity: false,
    columns: [link('cycle', true), link('user', true), str('action', 40, true), time('at'), long('note')], indexes: [index('cycle')] },
  { id: 'working_calendar', name: 'Working calendar', permissions: team, rowSecurity: false,
    columns: [day('date', true), str('day_name', 10, true), str('working_status', 3, true), str('holiday_name', 200), str('remark', 500)],
    indexes: [unique('date')] },
  { id: 'notifications', name: 'Notifications', permissions: [], rowSecurity: true,
    columns: [link('user', true), str('type', 40, true), str('message', 500, true), str('link', 200), bool('read')],
    indexes: [index('user')] },
];

export const PROJECT_TYPES = ['General', 'Ad-Hoc', 'Data Analysis', 'Data Science', 'Machine Learning', 'Propensity Modeling',
  'Data Engineering', 'Automation', 'Business Analysis', 'Other'];
