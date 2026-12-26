/**
 * DEMO ONLY. Imitates the parts of Appwrite this app uses, in memory, so you can try the app without an account.
 * It runs the same api function code as production. Everything is lost when it stops. Never deploy this file.
 */
import { createServer, type IncomingMessage } from 'node:http';
import { randomUUID } from 'node:crypto';
import { ApiError, handle } from '../functions/api/src/handlers';
import { HOLIDAYS, PROJECT_TYPES } from '../scripts/schema';
import { MemoryStore } from './memory-store';
import { seed } from './seed';

const store = new MemoryStore();
const sessions = new Map<string, string>();
const PORT = 4100;

store.addUser('admin', 'Demo Admin', 'admin', 'demo-password');
store.addUser('lead', 'Demo Lead', 'manager', 'demo-password');
store.addUser('member', 'Demo Member', 'member', 'demo-password', 'lead');
store.addUser('lead2', 'Demo Lead Two', 'manager', 'demo-password');
store.addUser('member2', 'Demo Member Two', 'member', 'demo-password', 'lead2');
for (const [date, holiday_name] of HOLIDAYS) await store.create('working_calendar', { date, day_name: '', working_status: 'OFF', holiday_name, remark: '' });
for (const name of PROJECT_TYPES) await handle('lookup.save', { kind: 'type', name }, 'admin', store);
if (!process.env.EMPTY) await seed(store);

const body = async (req: IncomingMessage) => {
  let s = '';
  for await (const c of req) s += c;
  return s ? JSON.parse(s) : {};
};
class Http extends Error { constructor(public code: number, message: string, public type = 'demo') { super(message); } }

createServer(async (req, res) => {
  const url = new URL(req.url!, 'http://localhost');
  const send = (code: number, data: unknown) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
  res.setHeader('access-control-allow-origin', req.headers.origin ?? '*');
  res.setHeader('access-control-allow-credentials', 'true');
  res.setHeader('access-control-allow-headers', req.headers['access-control-request-headers'] ?? '*');
  res.setHeader('access-control-allow-methods', 'GET,POST,PUT,PATCH,DELETE');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  try {
    const path = url.pathname.replace(/^\/v1/, '');
    const sid = /demo_session=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1] ?? '';
    const userId = sessions.get(sid);
    const user = userId ? store.users.get(userId) : undefined;
    const account = (u = user) => {
      if (!u || u.blocked) throw new Http(401, 'Not signed in');
      return { $id: u.id, name: u.name, email: u.email, labels: u.labels, prefs: {} };
    };
    const route = `${req.method} ${path}`;
    if (route === 'POST /account') {
      const b = await body(req);
      if ([...store.users.values()].some((u) => u.email === b.email)) throw new Http(409, 'A user with the same email already exists.');
      const id = randomUUID().slice(0, 12);
      store.addUser(id, b.name, undefined, b.password);
      store.users.get(id)!.email = b.email;
      return send(201, account(store.users.get(id)));
    }
    if (route === 'POST /account/sessions/email') {
      const b = await body(req);
      if (user) throw new Http(401, 'Creation of a session is prohibited when a session is active.', 'user_session_already_exists');
      const u = [...store.users.values()].find((x) => x.email === b.email && x.password === b.password);
      if (!u) throw new Http(401, 'Invalid credentials. Please check the email and password.');
      if (u.blocked) throw new Http(401, 'The current user has been blocked.');
      const id = randomUUID();
      sessions.set(id, u.id);
      res.setHeader('set-cookie', `demo_session=${id}; Path=/; HttpOnly`);
      return send(201, { $id: id, userId: u.id });
    }
    if (route === 'GET /account') return send(200, account());
    if (route === 'PATCH /account/name') { account(); user!.name = (await body(req)).name; return send(200, account()); }
    if (route === 'PATCH /account/password') {
      account(); const b = await body(req);
      if (b.oldPassword !== user!.password) throw new Http(401, 'Invalid credentials.');
      user!.password = b.password; return send(200, account());
    }
    if (route === 'DELETE /account/sessions/current') { sessions.delete(sid); res.writeHead(204); return res.end(); }
    if (route === 'POST /account/recovery') {
      const b = await body(req);
      if (![...store.users.values()].some((u) => u.email === b.email)) throw new Http(404, 'User with the requested ID could not be found.', 'user_not_found');
      return send(201, {});
    }
    const list = /^GET \/tablesdb\/[^/]+\/tables\/([^/]+)\/rows$/.exec(route);
    if (list) {
      account();
      const q = [...url.searchParams].filter(([k]) => k.startsWith('queries')).map(([, v]) => JSON.parse(v));
      let rows = store.visible(list[1], user!.id);
      for (const x of q.filter((x) => x.method === 'equal')) rows = rows.filter((r) => x.values.includes(r[x.attribute]));
      const after = q.find((x) => x.method === 'cursorAfter')?.values[0];
      if (after) rows = rows.slice(rows.findIndex((r) => r.$id === after) + 1);
      return send(200, { total: rows.length, rows: rows.slice(0, q.find((x) => x.method === 'limit')?.values[0] ?? 25) });
    }
    if (/^POST \/functions\/[^/]+\/executions$/.test(route)) {
      account();
      const b = JSON.parse((await body(req)).body);
      try {
        const data = await handle(b.action, b.payload ?? {}, user!.id, store);
        return send(201, { status: 'completed', responseStatusCode: 200, responseBody: JSON.stringify({ data }) });
      } catch (e) {
        if (!(e instanceof ApiError)) console.error(e);
        return send(201, { status: 'completed', responseStatusCode: e instanceof ApiError ? e.status : 500,
          responseBody: JSON.stringify({ error: (e as Error).message }) });
      }
    }
    throw new Http(404, `The demo server has no route for ${route}`);
  } catch (e) {
    send(e instanceof Http ? e.code : 500, { message: (e as Error).message, code: e instanceof Http ? e.code : 500, type: e instanceof Http ? e.type : 'demo' });
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Demo backend on http://localhost:${PORT}. Sign in with admin@example.com / demo-password`));
