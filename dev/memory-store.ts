import { randomUUID } from 'node:crypto';
import { TABLES } from '../scripts/schema';
import { ConflictError, type AuthUser, type Data, type Row, type Store, type Where } from '../functions/api/src/store';

/** An in-memory stand-in for Appwrite. Used by the tests and `npm run demo` only, never by the real app. */
export class MemoryStore implements Store {
  tables = new Map<string, Row[]>();
  users = new Map<string, AuthUser & { password?: string; blocked?: boolean }>();
  private clock = Date.now();

  private rows(table: string) {
    if (!this.tables.has(table)) this.tables.set(table, []);
    return this.tables.get(table)!;
  }
  /** Reject what the real database would reject: unknown columns, missing values, over-long text and duplicates. */
  private check(table: string, row: Row) {
    const def = TABLES.find((t) => t.id === table);
    if (!def) throw new Error(`No table called ${table}`);
    const cols = new Map((def.columns as any[]).map((c) => [c.key, c]));
    for (const [k, v] of Object.entries(row)) {
      if (k.startsWith('$')) continue;
      const c = cols.get(k);
      if (!c) throw new Error(`${table} has no column ${k}`);
      if (v == null) continue;
      const kind = { integer: 'number', boolean: 'boolean' }[c.type as string] ?? 'string';
      if (typeof v !== kind) throw new Error(`${table}.${k} should be a ${kind}`);
      if (c.size && String(v).length > c.size) throw new Error(`${table}.${k} is too long`);
    }
    for (const c of cols.values()) if (c.required && row[c.key] == null) throw new Error(`${table}.${c.key} is required`);
    for (const ix of def.indexes as any[]) {
      if (ix.type !== 'unique') continue;
      if (this.rows(table).some((r) => r.$id !== row.$id && ix.attributes.every((a: string) => r[a] === row[a]))) {
        throw new ConflictError('That record already exists.');
      }
    }
  }
  async get(t: string, id: string) { const r = this.rows(t).find((x) => x.$id === id); return r ? { ...r } : null; }
  async find(t: string, where: Where = {}) {
    return this.rows(t).filter((r) => Object.entries(where).every(([k, v]) =>
      Array.isArray(v) ? v.includes(r[k]) : r[k] === v)).map((r) => ({ ...r }));
  }
  async max(t: string, c: string) { return Math.max(0, ...this.rows(t).map((r) => Number(r[c] ?? 0))); }
  async create(t: string, data: Data, readers: string[] = [], id: string = randomUUID().replaceAll('-', '').slice(0, 20)) {
    const at = new Date(this.clock++).toISOString();
    const row: Row = { ...data, $id: id, $createdAt: at, $updatedAt: at, $permissions: readers };
    if (this.rows(t).some((r) => r.$id === id)) throw new ConflictError('That record already exists.');
    this.check(t, row);
    this.rows(t).push(row);
    return { ...row };
  }
  async update(t: string, id: string, data: Data, readers?: string[]) {
    const i = this.rows(t).findIndex((r) => r.$id === id);
    if (i < 0) throw new Error('Row not found');
    const row: Row = { ...this.rows(t)[i], ...data, $updatedAt: new Date(this.clock++).toISOString() };
    if (readers) row.$permissions = readers;
    this.check(t, row);
    this.rows(t)[i] = row;
    return { ...row };
  }
  async remove(t: string, id: string) { this.tables.set(t, this.rows(t).filter((r) => r.$id !== id)); }
  async user(id: string) { return this.users.get(id) ?? null; }
  async setLabels(id: string, labels: string[]) { this.users.get(id)!.labels = labels; }
  async setBlocked(id: string, blocked: boolean) { this.users.get(id)!.blocked = blocked; }

  /** Rows this user may read directly, following the same table and row permissions as Appwrite. */
  visible(t: string, userId: string): Row[] {
    const def = TABLES.find((x) => x.id === t);
    const user = this.users.get(userId);
    if (!def || !user) return [];
    if (user.labels.some((l) => def.permissions.includes(`read("label:${l}")`))) return this.rows(t);
    return def.rowSecurity ? this.rows(t).filter((r) => r.$permissions?.includes(userId)) : [];
  }
  addUser(id: string, name: string, role?: string, password?: string, lead: string | null = null) {
    this.users.set(id, { id, name, email: `${id}@example.com`, labels: role ? [role] : [], password });
    if (role) this.rows('profiles').push({ $id: id, $createdAt: new Date().toISOString(), $updatedAt: new Date().toISOString(),
      $permissions: lead ? [id, lead] : [id], lead, name, email: `${id}@example.com`, role, department: '', active: true, approved: true });
  }
}
