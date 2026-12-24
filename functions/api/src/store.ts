/** The small set of database and user operations the API needs. */
export interface Row { $id: string; $createdAt: string; $updatedAt: string; $permissions?: string[]; [key: string]: any }
export type Data = Record<string, unknown>;
export interface Where { [column: string]: string | number | boolean | string[] }
export interface AuthUser { id: string; name: string; email: string; labels: string[] }

export interface Store {
  get(table: string, id: string): Promise<Row | null>;
  /** Every row that matches. A list value means "any of these". */
  find(table: string, where?: Where): Promise<Row[]>;
  /** The largest value in a number column, or 0. */
  max(table: string, column: string): Promise<number>;
  create(table: string, data: Data, readers?: string[], id?: string): Promise<Row>;
  update(table: string, id: string, data: Data, readers?: string[]): Promise<Row>;
  remove(table: string, id: string): Promise<void>;
  user(id: string): Promise<AuthUser | null>;
  setLabels(userId: string, labels: string[]): Promise<void>;
  setBlocked(userId: string, blocked: boolean): Promise<void>;
}

export class ConflictError extends Error {}
