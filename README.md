# GyBot

An autonomous dev agent that lives in Slack. Mention it with a task, and it will plan the work, create a JIRA ticket, implement the code changes, and open a pull request — all without leaving the conversation.

Built on [Claude Code](https://docs.anthropic.com/en/docs/claude-code) with MCP integrations for JIRA, GitHub, and Slack.

![Example 1](assets/ex1.png)
![Example 2](assets/ex2.png)

## How It Works

```
Slack message ──> GyBot ──> Claude Code (autonomous) ──> JIRA + GitHub + Slack
```

1. **You describe a task** in Slack (mention `@GyBot` or react with :white_check_mark:)
2. **GyBot proposes a plan** — what ticket to create, what files to change, what the PR will look like
3. **You confirm** ("go ahead", "looks good")
4. **GyBot executes** — creates the JIRA ticket, implements the changes, pushes a branch, and opens a PR

It also handles **PR review comments** via GitHub webhooks — when someone leaves a review comment, GyBot can automatically address the feedback and push a fix.

## Features

- **Slack triggers** — `@mention` or emoji reaction to kick off a task
- **Threaded conversations** — maintains context across a Slack thread for multi-turn interactions
- **Autonomous execution** — Claude Code decides what actions to take based on the conversation
- **JIRA integration** — creates tickets with appropriate summary, type, and priority
- **GitHub integration** — clones repos, implements changes, pushes branches, opens PRs
- **PR review auto-fix** — listens for GitHub webhook events and addresses review comments automatically
- **Docker deployment** — runs in a container with PM2 process management

## Prerequisites

- Node.js 18+
- A [Slack app](https://api.slack.com/apps) with Bot Token and Event Subscriptions
- A [GitHub personal access token](https://github.com/settings/tokens)
- A [JIRA API token](https://id.atlassian.com/manage-profile/security/api-tokens)
- [Claude Code](https://docs.anthropic.com/en/docs/claude-code) CLI installed (included in Docker image)

## Quick Start

### 1. Clone the repo

```bash
git clone https://github.com/your-username/gybot.git
cd gybot
```

### 2. Configure environment

```bash
cp .env.example .env
# Edit .env with your tokens and credentials
```

### 3. Configure Claude Code MCP servers

```bash
cp .claude.json.example .claude.json
# Edit .claude.json with your JIRA, GitHub, and Slack credentials
```

### 4. Run with Docker (recommended)

```bash
npm run docker:up
```

Or run locally for development:

```bash
npm install
npm run dev
```

## Configuration

### Environment Variables

| Variable                | Description                                                     |
| ----------------------- | --------------------------------------------------------------- |
| `SLACK_BOT_TOKEN`       | Slack Bot User OAuth Token (`xoxb-...`)                         |
| `SLACK_SIGNING_SECRET`  | Slack app signing secret                                        |
| `TRIGGER_REACTION`      | Emoji that triggers the bot (default: `white_check_mark`)       |
| `GITHUB_TOKEN`          | GitHub personal access token                                    |
| `GITHUB_OWNER`          | GitHub org or username                                          |
| `GITHUB_REPO`           | Target repository name                                          |
| `GITHUB_WEBHOOK_SECRET` | Secret for verifying GitHub webhook payloads                    |
| `GITHUB_BASE_BRANCH`    | Base branch for PRs (default: `main`)                           |
| `JIRA_BASE_URL`         | JIRA instance URL                                               |
| `JIRA_EMAIL`            | JIRA account email                                              |
| `JIRA_API_TOKEN`        | JIRA API token                                                  |
| `JIRA_PROJECT_KEY`      | JIRA project key (e.g., `ENG`)                                  |
| `PORT`                  | Server port (default: `3000`)                                   |
| `REPO_CLONE_DIR`        | Directory for cloning repos (default: `/opt/gybot/gybot-repos`) |

### Slack App Setup

Your Slack app needs:

- **Bot Token Scopes**: `app_mentions:read`, `chat:write`, `channels:history`, `reactions:read`
- **Event Subscriptions**: `app_mention`, `reaction_added`
- **Request URL**: `https://your-domain.com/slack/events`

### GitHub Webhook Setup

Create a webhook on your repo pointing to `https://your-domain.com/github/webhook` with:

- **Content type**: `application/json`
- **Secret**: Same as `GITHUB_WEBHOOK_SECRET`
- **Events**: Pull request review comments

## Deployment

### Docker Compose (with ngrok for local dev)

The included `docker-compose.yml` runs both GyBot and an ngrok tunnel:

```bash
npm run docker:up      # Start containers
npm run docker:logs    # View logs
npm run docker:down    # Stop containers
```

The ngrok dashboard is available at `http://localhost:4040` to get your public URL.

### Production

For production, remove the ngrok service from `docker-compose.yml` and point your domain directly to port 3000 (e.g., via Nginx reverse proxy).

## Endpoints

| Endpoint               | Description              |
| ---------------------- | ------------------------ |
| `GET /health`          | Health check             |
| `POST /slack/events`   | Slack event subscription |
| `POST /github/webhook` | GitHub webhook receiver  |

## Project Structure

```
gybot/
├── index.js                 # Entry point — Slack app, event handlers, GitHub webhook
├── src/
│   ├── claude.js            # Claude Code CLI wrapper with conversation history
│   ├── github.js            # GitHub API helpers (clone, PR comments, file content)
│   ├── logger.js            # Winston logger configuration
│   └── pipeline.js          # Task orchestration pipeline
├── Dockerfile               # Ubuntu-based image with Node.js, Claude Code, PM2
├── docker-compose.yml       # GyBot + ngrok services
├── ecosystem.config.js      # PM2 process config
├── .env.example             # Environment variable template
└── .claude.json.example     # Claude Code MCP server config template
```

## License

MIT
