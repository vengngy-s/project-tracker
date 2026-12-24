import type { Priority, Role, Status } from '../../functions/api/src/rules';

interface Base { $id: string; $createdAt: string; $updatedAt: string }
export interface Profile extends Base { name: string; email: string; role: Role; department: string | null; active: boolean; approved: boolean }
export interface Lookup extends Base { name: string; active: boolean }
export interface Project extends Base {
  project_id: string; name: string; description: string | null; type: string | null; status: Status; priority: Priority;
  start_date: string | null; due_date: string | null; completed_date: string | null; year: number;
  stakeholder: string | null; owner: string | null; progress: number; activity_count: number; remark: string | null;
}
export interface Activity extends Base {
  activity_id: string; project: string; name: string; status: Status; progress: number; priority: Priority;
  start_date: string | null; due_date: string | null; completed_date: string | null; year: number;
  stakeholder: string | null; assigned_to: string | null; remark: string | null;
}
export interface Update extends Base {
  user_name: string; old_status: Status | null; new_status: Status; old_progress: number | null; new_progress: number; note: string | null;
}
/** Records with the linked names filled in, ready to show, search and sort. */
export interface ProjectView extends Project { typeName: string; stakeholderName: string; ownerName: string }
export interface ActivityView extends Activity {
  projectId: string; projectName: string; typeId: string | null; typeName: string; stakeholderName: string; assignedName: string; overdue: boolean;
}
