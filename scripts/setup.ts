/**
 * Sets up and publishes everything on Appwrite: database, tables, first administrator, project types, the `api` function and the website.
 * GitHub runs it on every push to main (.github/workflows/deploy.yml). It can also be run by hand with `npm run deploy`.
 * Safe to run again: it keeps your data, adds what is missing, and publishes the current code.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Adapter, AppwriteException, BuildRuntime, Client, Framework, Functions, ID, Project, ProjectKeyScopes, Proxy, Query, Runtime, Sites, TablesDB, Users } from 'node-appwrite';
import { InputFile } from 'node-appwrite/file';
import { PROJECT_TYPES, TABLES } from './schema';

if (existsSync('.env')) process.loadEnvFile('.env');
const env = (key: string) => {
  const v = process.env[key]?.trim();
  if (!v) { console.error(`Missing ${key}. See README.md, One-time setup.`); process.exit(1); }
  return v;
};
const endpoint = env('VITE_APPWRITE_ENDPOINT');
const projectId = env('VITE_APPWRITE_PROJECT_ID');
const databaseId = process.env.VITE_APPWRITE_DATABASE_ID?.trim() || 'tracker';
const functionId = process.env.VITE_APPWRITE_FUNCTION_ID?.trim() || 'api';
const siteId = 'web';
const client = new Client().setEndpoint(endpoint).setProject(projectId).setKey(env('APPWRITE_API_KEY'));
const db = new TablesDB(client);
const users = new Users(client);
const functions = new Functions(client);
const sites = new Sites(client);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Run a create call. Returns false if the thing already exists. */
async function create(label: string, call: () => Promise<unknown>): Promise<boolean> {
  try {
    await call();
    console.log(`  created  ${label}`);
    return true;
  } catch (e) {
    if (e instanceof AppwriteException && e.code === 409) { console.log(`  exists   ${label}`); return false; }
    throw e;
  }
}

/** Look first, then create. On plan limits, Appwrite refuses a create call even when the thing already exists. */
async function ensure(label: string, get: () => Promise<unknown>, make: () => Promise<unknown>): Promise<boolean> {
  try {
    await get();
    console.log(`  exists   ${label}`);
    return false;
  } catch (e) {
    if (!(e instanceof AppwriteException && e.code === 404)) throw e;
  }
  return create(label, make);
}

async function database() {
  console.log('Database');
  await ensure(databaseId, () => db.get({ databaseId }), () => db.create({ databaseId, name: 'Project tracker' }));
  for (const t of TABLES) {
    const made = await ensure(t.name, () => db.getTable({ databaseId, tableId: t.id }), () => db.createTable({
      databaseId, tableId: t.id, name: t.name, permissions: t.permissions, rowSecurity: t.rowSecurity, columns: t.columns, indexes: t.indexes,
    }));
    // Make sure an existing table still has the right permissions.
    if (!made) await db.updateTable({ databaseId, tableId: t.id, name: t.name, permissions: t.permissions, rowSecurity: t.rowSecurity });
  }
  for (const t of TABLES) {
    for (let i = 0; ; i++) {
      const { columns } = await db.listColumns({ databaseId, tableId: t.id, queries: [Query.limit(100)] });
      const missing = (t.columns as { key: string }[]).filter((c) => !columns.some((x: any) => x.key === c.key && x.status === 'available'));
      if (!missing.length) break;
      if (i > 60) throw new Error(`Table ${t.id} is missing columns: ${missing.map((c) => c.key).join(', ')}`);
      await sleep(1000);
    }
  }
}

async function admin() {
  console.log('Administrator');
  const { rows } = await db.listRows({ databaseId, tableId: 'profiles', queries: [Query.equal('role', 'admin'), Query.equal('active', true), Query.limit(1)] });
  // Only ever creates the first one. After that, administrators are managed in the app.
  if (rows.length) return console.log('  exists   an administrator is already set up');
  const email = env('ADMIN_EMAIL');
  const name = process.env.ADMIN_NAME?.trim() || email.split('@')[0];
  const found = await users.list({ queries: [Query.equal('email', email)] });
  const user = found.users[0] ?? await users.create({ userId: ID.unique(), email, password: env('ADMIN_PASSWORD'), name });
  await users.updateLabels({ userId: user.$id, labels: ['admin'] });
  await db.upsertRow({
    databaseId, tableId: 'profiles', rowId: user.$id, permissions: [`read("user:${user.$id}")`],
    data: { name: user.name || name, email, role: 'admin', active: true, approved: true },
  });
  console.log('  created  first administrator');
}

async function projectTypes() {
  console.log('Project types');
  const { rows } = await db.listRows({ databaseId, tableId: 'project_types', queries: [Query.limit(1)] });
  if (rows.length) return console.log('  exists   your list is kept as it is');
  for (const name of PROJECT_TYPES) {
    await create(name, () => db.createRow({ databaseId, tableId: 'project_types', rowId: ID.unique(), data: { name, active: true } as any }));
  }
}

async function apiFunction() {
  console.log('Server function');
  const settings = {
    functionId, name: 'Tracker API', runtime: Runtime.Node22, execute: ['users'], timeout: 30, entrypoint: 'dist/main.js',
    commands: 'npm ci --include=dev && npm run build',
    scopes: [ProjectKeyScopes.RowsRead, ProjectKeyScopes.RowsWrite, ProjectKeyScopes.UsersRead, ProjectKeyScopes.UsersWrite],
  };
  if (!await ensure(functionId, () => functions.get({ functionId }), () => functions.create(settings))) await functions.update(settings);

  const { variables } = await functions.listVariables({ functionId });
  for (const [key, value] of Object.entries({ TRACKER_ENDPOINT: endpoint, TRACKER_DATABASE_ID: databaseId })) {
    const old = variables.find((v) => v.key === key);
    if (old) await functions.updateVariable({ functionId, variableId: old.$id, key, value });
    else await functions.createVariable({ functionId, variableId: ID.unique(), key, value });
  }

  const code = pack('functions/api', ['node_modules', 'dist']);
  const { $id: deploymentId } = await functions.createDeployment({ functionId, activate: true, code });
  await waitFor('function', () => functions.getDeployment({ functionId, deploymentId }));
}

/** Put a folder into a compressed file, leaving out the named items. */
function pack(folder: string, leaveOut: string[]) {
  const file = join(mkdtempSync(join(tmpdir(), 'tracker-')), 'code.tar.gz');
  execFileSync('tar', [...leaveOut.map((x) => `--exclude=${x}`), '-czf', file, '-C', folder, '.']);
  return InputFile.fromBuffer(readFileSync(file), 'code.tar.gz');
}

async function waitFor(what: string, get: () => Promise<{ status: string; buildLogs: string }>) {
  process.stdout.write('  building ');
  for (let i = 0; i < 240; i++) {
    const d = await get();
    if (d.status === 'ready') return console.log(' ready');
    if (d.status === 'failed') throw new Error(`The ${what} did not build:\n${d.buildLogs}`);
    process.stdout.write('.');
    await sleep(2500);
  }
  throw new Error(`The ${what} is still building. Check it in the Appwrite console.`);
}

async function website() {
  console.log('Website');
  const settings = {
    siteId, name: 'Project Tracker', framework: Framework.Vite, buildRuntime: BuildRuntime.Node22, adapter: Adapter.Static,
    installCommand: 'npm ci --include=dev', buildCommand: 'npm run build', outputDirectory: './dist',
    fallbackFile: 'index.html', // makes links such as /projects work when opened directly
  };
  if (!await ensure(siteId, () => sites.get({ siteId }), () => sites.create(settings))) await sites.update(settings);

  const { variables } = await sites.listVariables({ siteId });
  const wanted = {
    VITE_APPWRITE_ENDPOINT: endpoint, VITE_APPWRITE_PROJECT_ID: projectId,
    VITE_APPWRITE_DATABASE_ID: databaseId, VITE_APPWRITE_FUNCTION_ID: functionId,
  };
  for (const [key, value] of Object.entries(wanted)) {
    const old = variables.find((v) => v.key === key);
    if (old) await sites.updateVariable({ siteId, variableId: old.$id, key, value });
    else await sites.createVariable({ siteId, variableId: ID.unique(), key, value });
  }

  const code = pack('.', ['node_modules', 'dist', '.git', '.env', '.env.*', '*.xlsx', '*.xls', '*.csv']);
  const { $id: deploymentId } = await sites.createDeployment({ siteId, activate: true, code });
  await waitFor('website', () => sites.getDeployment({ siteId, deploymentId }));
}

/**
 * The site's public address. Uses the one it has, or asks Appwrite for a free one.
 * Each deployment also gets a preview address, but only members of the Appwrite organization can open those.
 */
async function address(): Promise<string | null> {
  const proxy = new Proxy(client);
  const find = async () => (await proxy.listRules({ queries: [Query.limit(100)] })).rules
    .find((r) => r.deploymentResourceId === siteId && r.trigger === 'manual' && !r.redirectUrl && !r.deploymentVcsProviderBranch)?.domain;
  try {
    const has = await find();
    if (has) return has;
    const domain = `project-tracker-${projectId.toLowerCase().replace(/[^a-z0-9]/g, '').slice(-10)}.appwrite.network`;
    await proxy.createSiteRule({ domain, siteId });
    return domain;
  } catch (e) {
    console.log(`  skipped  web address: ${(e as Error).message}\n           Add one in the Appwrite console: Sites > Project Tracker > Domains.`);
    return null;
  }
}

async function webPlatforms(site: string | null) {
  console.log('Allowed websites');
  const hosts = ['localhost', ...(site ? [site] : [])];
  for (const hostname of hosts) {
    try {
      await create(hostname, () => new Project(client).createWebPlatform({
        platformId: hostname.replace(/[^a-zA-Z0-9]/g, '-').slice(0, 36), name: hostname, hostname,
      }));
    } catch (e) {
      console.log(`  skipped  ${hostname}: ${(e as Error).message}\n           Add it by hand in the Appwrite console: Overview > Platforms > Add platform > Web.`);
    }
  }
}

try {
  await database();
  await admin();
  await projectTypes();
  await apiFunction();
  await website();
  const site = await address();
  await webPlatforms(site);
  console.log(`\nDone.${site ? ` Your site: https://${site}` : ''}`);
  if (site && process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `Published: https://${site}\n`);
} catch (e) {
  console.error(`\nStopped: ${(e as Error).message}\nFix the problem, then run it again. It continues from where it stopped.`);
  process.exit(1);
}
