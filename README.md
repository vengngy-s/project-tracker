# Project Tracker

Tracks all of a team's projects and their activities, with roles, a dashboard, and Excel import and export. Recurring BAU work gets one page of its own and is kept separate from project figures.

**Built so far (Phase 1):** accounts and approval, roles, dashboard, projects, activities, update history, Excel/CSV import and export, search, light and dark mode.
**Next:** the BAU page and the working calendar (Phase 2), reports (Phase 3), notifications (Phase 4). Their database tables are already created when it is published.

## Try it first, without any account

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install
npm run demo
```

Open http://localhost:5173 and sign in as `admin@example.com`, `manager@example.com` or `member@example.com`, password `demo-password`. The data is made up and disappears when you stop it. To start with no projects, for example to test your own Excel file, use `EMPTY=1 npm run demo` (PowerShell: `$env:EMPTY=1; npm run demo`).

## How it is published

Every push to `main` starts `.github/workflows/deploy.yml`. It runs the tests, then updates everything on Appwrite: database, server function and website. Your records are kept. Until the settings below exist, it runs the tests only.

### One-time setup
1. The Appwrite project already exists. Its ID and endpoint are in `.github/workflows/deploy.yml`. To use another project, change them there.
2. In that project, create an **API key** with read and write scopes for: databases, tables, columns, indexes, rows, users, functions, sites, rules and platforms.
3. In this GitHub repository, open **Settings > Secrets and variables > Actions > Secrets** and add `APPWRITE_API_KEY`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` (your first sign-in, at least 8 characters)
4. Open **Actions > Test and publish > Run workflow**. The finished run shows your web address.

After the first successful run, delete the `ADMIN_PASSWORD` and `ADMIN_EMAIL` secrets. They are only used to create the first administrator. If the API key expires, make a new one and replace the secret.

### Add your team
Each person creates an account on the sign-in page. You approve them and choose their role under **Team members**.

### Work on it on your own computer
Copy `.env.example` to `.env`, fill it in, then run `npm install` and `npm run dev`. Git ignores `.env`, and also Excel and CSV files.

## Who can do what

| | Administrator | Manager | Member |
|---|---|---|---|
| See | Everything | Everything | Projects and activities assigned to them |
| Create and edit projects and activities, import | Yes | Yes | No |
| Update status, progress, completed date and remark | Yes | Yes | On their own activities |
| Delete activities | Yes | Yes | No |
| Delete projects, manage users and project types | Yes | No | No |

## Rules worth knowing
- Project_ID is text (`01`, `02`, ...) and keeps counting up across years.
- Not Started is 0%, In Progress is 1 to 99%, Done is 100%. Pending, On Hold and Cancelled keep their progress.
- Project progress is the average of its activities, without cancelled ones. With no activities yet, a Done project shows 100% and any other shows 0%. Project status is set by hand.
- Activities without a due date are left out of on-time, late and overdue figures.
- A duplicate is the same Project_ID, activity name and start date.
- Duration counts calendar days, including the first and last day.
- "Today" is the date in Cambodia.

## Free plan limits
Appwrite's free plan pauses a project after a week without activity and does not include backups. Check https://appwrite.io/pricing for current limits. Until you have backups, export your activities to Excel regularly.

## How it is built

| Folder | What it holds |
|---|---|
| `src/` | The React website |
| `functions/api/` | The server function. Every change passes through it, and it checks the role and the values |
| `functions/api/src/rules.ts` | Shared rules for progress, delays and duplicates |
| `scripts/schema.ts` | All tables, columns, indexes and read permissions |
| `scripts/setup.ts` | Sets up Appwrite and publishes the function and website |
| `.github/workflows/` | Runs the tests and publishes on every push |
| `dev/` | The demo backend and sample data. Never used by the live site |
| `tests/` | Automated tests |

The browser can only read, and Appwrite's permissions limit what each person can read. It has no write access to the tables.

`npm test` runs the tests. `npm run build` checks the types and builds the site.
