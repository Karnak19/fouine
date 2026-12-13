# Dashboard

The dashboard is served by fouine itself, at your server URL (`http://localhost:3000` locally). It has seven screens, in the same order in the sidebar, the command palette and the shortcut list.

## The seven screens

| Screen | URL | What it's for |
|---|---|---|
| **Inbox** | `/` | Where to start. One sentence on how things are going, then what is running now, what needs you (failed or stuck runs, each with a **Retry** button), and what the agents produced over the last 7 days. |
| **Runs** | `/runs` | Every run of every agent. Filter by agent, status, repo and time range, or group the list by PR to see every run on one pull request or issue. Open a run to see its findings and transcript at `/runs/<id>`. |
| **Repos** | `/repos` | Each repo with its last run, runs, failures and cost over 7 days, and its **Auto-review** toggle. A repo's page has two tabs: **Runs** and **Settings** (automation level, then the reviewer, refiner and implementer for that repo). |
| **Agents** | `/agents` | The loop from finding to merged fix, a table of the agents, the improver's proposals, and each agent's global model and prompt. |
| **Insights** | `/insights/stats` | Run counts, success rate, timing and cost, filtered by time range, repo and model. The **Build** tab (`/insights/build`) composes a dashboard from one sentence; see [Chat and /build](/guide/chat). |
| **Ask** | `/chat` | Ask a question about your review data in plain language; see [Chat and /build](/guide/chat). |
| **Settings** | `/settings` | Provider keys (with where each comes from and a **Test** button), automation defaults, fallback models, Slack and Discord channels, and reviewer skills. See [Configuration](/guide/configuration#dashboard-settings). |

Older links keep working: `/reviews` and `/reviews/<id>` go to Runs, the old per-PR page `/repos/<owner>/<name>/pr/<number>` goes to Runs filtered on that PR, `/stats` and `/build` go to Insights, and `/insights/chat` goes to Ask.

On a phone, Inbox, Runs, Repos, Agents and Insights sit in the bottom bar, and Ask and Settings are in the header.

## Keyboard shortcuts

Press `?` anywhere to see the full list for the page you're on.

| Keys | Does |
|---|---|
| `⌘K` (`Ctrl+K`) | Opens the command palette: jump to a screen, repo or run, stop a running run or retry a failed one, or type a question and pick **Ask fouine: …** to send it to Ask |
| `g` then `i` | Inbox |
| `g` then `r` | Runs |
| `g` then `p` | Repos |
| `g` then `a` | Agents |
| `g` then `n` | Insights |
| `g` then `c` | Ask |
| `g` then `s` | Settings |
| `j` / `k` | Next / previous row in a list |
| `Enter` | Opens the selected row |
| `r` | Retries the selected failed run in a list, or the run you're looking at |
| `Escape` | Leaves the Ask message box, so the shortcuts above work again |
