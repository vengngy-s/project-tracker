import { AppwriteException, Client, ID, Permission, Query, Role, TablesDB, Users } from 'node-appwrite';
import { ConflictError, type AuthUser, type Data, type Row, type Store, type Where } from './store.js';

const PAGE = 100;
const code = (e: unknown) => (e instanceof AppwriteException ? e.code : 0);
const perms = (readers?: string[]) =>
  readers ? [...new Set(readers)].map((id) => Permission.read(Role.user(id))) : undefined;

export class AppwriteStore implements Store {
  private db: TablesDB;
  private users: Users;

  constructor(client: Client, private databaseId: string) {
    this.db = new TablesDB(client);
    this.users = new Users(client);
  }

  async get(tableId: string, rowId: string): Promise<Row | null> {
    try {
      return (await this.db.getRow({ databaseId: this.databaseId, tableId, rowId })) as Row;
    } catch (e) {
      if (code(e) === 404) return null;
      throw e;
    }
  }

  async find(tableId: string, where: Where = {}): Promise<Row[]> {
    for (const v of Object.values(where)) if (Array.isArray(v) && v.length === 0) return [];
    const filters = Object.entries(where).map(([k, v]) => Query.equal(k, v as any));
    const out: Row[] = [];
    let cursor: string | undefined;
    for (;;) {
      const queries = [...filters, Query.limit(PAGE), ...(cursor ? [Query.cursorAfter(cursor)] : [])];
      const { rows } = await this.db.listRows({ databaseId: this.databaseId, tableId, queries, total: false });
      out.push(...(rows as Row[]));
      if (rows.length < PAGE) return out;
      cursor = rows[rows.length - 1].$id;
    }
  }

  async max(tableId: string, column: string): Promise<number> {
    const { rows } = await this.db.listRows({
      databaseId: this.databaseId, tableId, total: false,
      queries: [Query.orderDesc(column), Query.limit(1)],
    });
    return Number((rows[0] as Row | undefined)?.[column] ?? 0);
  }

  async create(tableId: string, data: Data, readers?: string[], id?: string): Promise<Row> {
    try {
      return (await this.db.createRow({
        databaseId: this.databaseId, tableId, rowId: id ?? ID.unique(), data, permissions: perms(readers) ?? [],
      })) as Row;
    } catch (e) {
      if (code(e) === 409) throw new ConflictError('That record already exists.');
      throw e;
    }
  }

  async update(tableId: string, rowId: string, data: Data, readers?: string[]): Promise<Row> {
    try {
      return (await this.db.updateRow({
        databaseId: this.databaseId, tableId, rowId, permissions: perms(readers),
        data: Object.keys(data).length ? data : undefined,
      })) as Row;
    } catch (e) {
      if (code(e) === 409) throw new ConflictError('That record already exists.');
      throw e;
    }
  }

  async remove(tableId: string, rowId: string): Promise<void> {
    try {
      await this.db.deleteRow({ databaseId: this.databaseId, tableId, rowId });
    } catch (e) {
      if (code(e) !== 404) throw e;
    }
  }

  async user(id: string): Promise<AuthUser | null> {
    try {
      const u = await this.users.get({ userId: id });
      return { id: u.$id, name: u.name, email: u.email, labels: u.labels };
    } catch (e) {
      if (code(e) === 404) return null;
      throw e;
    }
  }

  async setLabels(userId: string, labels: string[]): Promise<void> {
    await this.users.updateLabels({ userId, labels });
  }

  async setBlocked(userId: string, blocked: boolean): Promise<void> {
    await this.users.updateStatus({ userId, status: !blocked });
  }
}
