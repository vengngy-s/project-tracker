# Project Tracker

Tracks all of a team's projects and their activities, with roles, a dashboard, and Excel import and export. Recurring BAU work gets one page of its own and is kept separate from project figures.

**What it does:** projects and activities, a dashboard with a timeline, BAU tasks with automatic deadlines, a working calendar with Cambodia's 2027 holidays, self-learning records, a progress page for each person, groups with leads, reports in Word, PDF, Excel and CSV, and Excel/CSV import and export.

## Try it first, without any account

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install
npm run demo
```

Open http://localhost:5173 and sign in as `admin@example.com`, `lead@example.com` or `member@example.com`, password `demo-password`. The data is made up and disappears when you stop it. To start with no projects, for example to test your own Excel file, use `EMPTY=1 npm run demo` (PowerShell: `$env:EMPTY=1; npm run demo`).

## How it is published

Every push to `main` starts `.github/workflows/deploy.yml`. It runs the tests, then updates everything on Appwrite: database, server function and website. Your records are kept. Until the settings below exist, it runs the tests only.

### One-time setup
1. The Appwrite project already exists. Its ID and endpoint are in `.github/workflows/deploy.yml`. To use another project, change them there.
2. In that project, create an **API key** with read and write scopes for: databases, tables, columns, indexes, rows, users, functions, sites, rules and platforms.
3. In this GitHub repository, open **Settings > Secrets and variables > Actions > Secrets** and add `APPWRITE_API_KEY`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` (your first sign-in, at least 8 characters)
4. Open **Actions > Test and publish > Run workflow**. The finished run shows your web address.

After the first successful run, delete the `ADMIN_PASSWORD` and `ADMIN_EMAIL` secrets. They are only used to create the first administrator. If the API key expires, make a new one and replace the secret.

### Two addresses
Every push publishes the same website to both, with the same accounts and data:
- https://vengngy-s.github.io/project-tracker/ (GitHub Pages)
- https://project-tracker-3d311fad32.appwrite.network (Appwrite)

Sign-in and data always use Appwrite, so `sgp.cloud.appwrite.io` must be reachable.

**This repository is public.** Never commit real project data, names or passwords. Git ignores `.env`, Excel and CSV files.

### Add your team
Sign-up is open: anyone with the link can create an account. A new account is a Member who can add their own work. Until they have a lead, only they and administrators see it, the stakeholder list is hidden from them, and they can add up to 20 projects, 100 activities and 20 BAU tasks. Then, under **Team members**, an administrator:
1. gives each lead the **Lead** role
2. chooses a **Lead** for every member

Turn off any account you do not recognise.

### Work on it on your own computer
Copy `.env.example` to `.env`, fill it in, then run `npm install` and `npm run dev`. Git ignores `.env`, and also Excel and CSV files.

## Who can do what

| | Administrator | Lead | Member |
|---|---|---|---|
| See projects and activities | Everyone's | Their group's | Their group's |
| See BAU tasks and courses | Everyone's | Their group's | Their own |
| Create and edit projects, activities and BAU tasks, import | All | Their group's | Their own |
| Assign work to someone else | Anyone | Their members | No |
| Delete activities and BAU tasks | All | Their group's | Their own, if they created them |
| Delete projects, change the calendar, roles, leads and project types | Yes | No | No |

- A group is a lead and the members who report to that lead.
- A project shared by two groups is visible to both. Each group sees only its own activities, but the project's progress covers everyone's.
- An activity's history shows who changed its name, dates or person, and from what to what.
- In the code and database, the Lead role is called `manager`.

## Rules worth knowing
- Project_ID is text (`01`, `02`, ...) and keeps counting up across years.
- Not Started is 0%, In Progress is 1 to 99%, Done is 100%. Pending, On Hold and Cancelled keep their progress.
- Project progress is the average of its activities, without cancelled ones. While a project has no activities, you set its progress by hand. Project status is set by hand.
- Activities without a due date are left out of on-time, late and overdue figures.
- A duplicate is the same Project_ID, activity name and start date.
- Duration counts calendar days, including the first and last day.
- **Reports:** a month shows work finished in that month. Unfinished work is placed by its due date. BAU records count once they are done or due.
- "Today" is the date in Cambodia.
- **BAU deadlines** use the working calendar: Monday to Friday, without holidays, plus any day an administrator changes. Monthly, quarterly and yearly tasks are due on the 5th working day unless the task says otherwise. Weekly tasks are due on the last working day of the week.
- Each BAU period has its own record. Records are made automatically, checked every hour, for the current period and the next one. Finished records never change, even if the calendar does.
- The completion time of a BAU record is the server's clock and cannot be typed in.
- Holidays are loaded once. After that, edit them in the app: Calendar, then click a day. Add the next year's holidays when they are announced.

## Free plan limits
Appwrite's free plan pauses a project after a week without activity and does not include backups. Check https://appwrite.io/pricing for current limits. Until you have backups, export your activities to Excel regularly.

## Install it as an app

- **Windows, Mac and Android (Chrome or Edge):** click **Install app** in the left panel.
- **iPhone and iPad (Safari):** tap Share, then **Add to Home Screen**.

The installed app is the live website in its own window, so it always has the latest version. It needs internet. No project data is stored for offline use: `public/sw.js` keeps only the "You're offline" page.

## How it is built

| Folder | What it holds |
|---|---|
| `src/` | The React website |
| `functions/api/` | The server function. Every change passes through it, and it checks the role and the values |
| `functions/api/src/rules.ts` | Shared rules for progress, delays, working days and BAU deadlines |
| `functions/api/src/access.ts` | Who may see and manage which records |
| `src/lib/reports.ts` | Works out every report. The screen and all four file types use it |
| `functions/api/src/bau.ts` | Makes and updates BAU records |
| `scripts/schema.ts` | All tables, columns, indexes and read permissions |
| `scripts/setup.ts` | Sets up Appwrite and publishes the function and website |
| `.github/workflows/` | Runs the tests and publishes on every push |
| `dev/` | The demo backend and sample data. Never used by the live site |
| `tests/` | Automated tests |

The browser can only read, and Appwrite's permissions limit what each person can read. It has no write access to the tables.

`npm test` runs the tests. `npm run build` checks the types and builds the site.
