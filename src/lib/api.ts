import { Account, Client, Functions, Query, TablesDB } from 'appwrite';

const env = import.meta.env;
export const configured = Boolean(env.VITE_APPWRITE_ENDPOINT && env.VITE_APPWRITE_PROJECT_ID);
export const isDemo = env.VITE_DEMO === 'true';
const databaseId: string = env.VITE_APPWRITE_DATABASE_ID || 'tracker';
const functionId: string = env.VITE_APPWRITE_FUNCTION_ID || 'api';

const client = new Client();
if (configured) client.setEndpoint(env.VITE_APPWRITE_ENDPOINT).setProject(env.VITE_APPWRITE_PROJECT_ID);
export const account = new Account(client);
const db = new TablesDB(client);
const functions = new Functions(client);

/** Every change goes through the server function, which checks the role and the values before saving. */
export async function call<T = unknown>(action: string, payload: object = {}): Promise<T> {
  const run = await functions.createExecution({ functionId, body: JSON.stringify({ action, payload }), async: false });
  let body: { data?: T; error?: string } = {};
  try { body = JSON.parse(run.responseBody); } catch { /* handled below */ }
  if (run.responseStatusCode !== 200) throw new Error(body.error || 'The server did not respond properly. Please try again.');
  return body.data as T;
}

const PAGE = 500;
export async function listAll<T>(tableId: string): Promise<T[]> {
  const out: any[] = [];
  for (;;) {
    const queries = [Query.limit(PAGE)];
    if (out.length) queries.push(Query.cursorAfter(out[out.length - 1].$id));
    const { rows } = await db.listRows({ databaseId, tableId, queries, total: false });
    out.push(...rows);
    if (rows.length < PAGE) return out as T[];
  }
}
export const message = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Something went wrong. Please try again.');
