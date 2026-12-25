import { Client } from 'node-appwrite';
import { AppwriteStore } from './appwrite-store.js';
import { syncAllTasks } from './bau.js';
import { ApiError, handle } from './handlers.js';

interface Context {
  req: { bodyJson: any; headers: Record<string, string> };
  res: { json: (body: unknown, status?: number) => unknown };
  error: (message: string) => void;
}

export default async ({ req, res, error }: Context) => {
  const userId = req.headers['x-appwrite-user-id'];
  // Appwrite starts the hourly run itself. A web request without a signed-in user is refused.
  const trigger = req.headers['x-appwrite-trigger'];
  const automatic = !userId && !!trigger && trigger !== 'http';
  if (!userId && !automatic) return res.json({ error: 'Please sign in.' }, 401);

  let body: any;
  try {
    body = automatic ? {} : req.bodyJson;
  } catch {
    return res.json({ error: 'The request was not valid JSON.' }, 400);
  }

  // The key is short-lived and supplied by Appwrite for this run only. Nothing secret is stored here.
  const client = new Client()
    .setEndpoint(process.env.TRACKER_ENDPOINT ?? '')
    .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID ?? '')
    .setKey(req.headers['x-appwrite-key'] ?? '');
  const store = new AppwriteStore(client, process.env.TRACKER_DATABASE_ID ?? 'tracker');

  try {
    if (automatic) return res.json({ data: { created: await syncAllTasks(store) } });
    return res.json({ data: await handle(String(body?.action ?? ''), body?.payload ?? {}, userId, store) });
  } catch (e) {
    if (e instanceof ApiError) return res.json({ error: e.message }, e.status);
    error(e instanceof Error ? (e.stack ?? e.message) : String(e));
    return res.json({ error: 'Something went wrong on the server. Please try again.' }, 500);
  }
};
