import type { Frequency, Priority, Role, Status } from '../../functions/api/src/rules';

interface Base { $id: string; $createdAt: string; $updatedAt: string }
export interface Profile extends Base { name: string; email: string; role: Role; department: string | null; active: boolean; approved: boolean; lead: string | null }
export interface Lookup extends Base { name: string; active: boolean }
export interface Project extends Base {
  project_id: string; name: string; description: string | null; type: string | null; status: Status; priority: Priority;
  start_date: string | null; due_date: string | null; completed_date: string | null; year: number;
  stakeholder: string | null; owner: string | null; progress: number; activity_count: number; remark: string | null; created_by: string | null;
}
export interface Activity extends Base {
  activity_id: string; project: string; name: string; status: Status; progress: number; priority: Priority;
  start_date: string | null; due_date: string | null; completed_date: string | null; year: number;
  stakeholder: string | null; assigned_to: string | null; remark: string | null; created_by: string | null; waits_for: string | null;
}
export interface Update extends Base {
  user_name: string; old_status: Status | null; new_status: Status; old_progress: number | null; new_progress: number; note: string | null;
}
/** Records with the linked names filled in, ready to show, search and sort. */
export interface ProjectView extends Project { typeName: string; stakeholderName: string; ownerName: string }
export interface ActivityView extends Activity {
  projectId: string; projectName: string; typeId: string | null; typeName: string; stakeholderName: string; assignedName: string; overdue: boolean;
}

export interface Milestone extends Base { project: string; name: string; date: string }
export interface CalendarDay extends Base { date: string; day_name: string; working_status: 'WD' | 'OFF'; holiday_name: string | null; remark: string | null }
export interface Course extends Base { course: string; title: string; completed_date: string | null; member: string; link: string | null }
export interface CourseView extends Course { no: number; memberName: string }
export interface BauTask extends Base {
  bau_id: string; name: string; description: string | null; frequency: Frequency; deadline_working_day: number | null; custom_dates: string | null;
  assigned_to: string | null; department: string | null; start_date: string | null; active: boolean; created_by: string | null;
}
export interface BauCycle extends Base {
  template: string; period: string; deadline: string; assigned_to: string | null; status: Status; progress: number; completed_at: string | null; remark: string | null;
}
export interface BauView extends BauCycle { bauId: string; taskName: string; assignedName: string }
