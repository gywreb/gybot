require('dotenv').config();
const { App, ExpressReceiver } = require('@slack/bolt');
const express = require('express');
const crypto = require('crypto');
const fs = require('fs-extra');
const pipeline = require('./src/pipeline');
const logger = require('./src/logger');

fs.ensureDirSync('logs');
fs.ensureDirSync(process.env.REPO_CLONE_DIR || '/opt/gybot/gybot-repos');

const receiver = new ExpressReceiver({
  signingSecret: process.env.SLACK_SIGNING_SECRET,
  endpoints: '/slack/events',
});

const app = new App({ token: process.env.SLACK_BOT_TOKEN, receiver });

receiver.app.get('/health', (_req, res) => res.json({ status: 'ok' }));

// ── Fetch full thread history for context ─────────────────────────────────────
async function getThreadContext(client, channelId, threadTs, currentTs) {
  try {
    const thread = await client.conversations.replies({
      channel: channelId,
      ts: threadTs,
      limit: 20,
    });
    return thread.messages
      .filter((m) => m.ts !== currentTs)
      .map((m) => {
        const role = m.bot_id ? 'GyBot' : 'User';
        const content = (m.text || '').replace(/<@[A-Z0-9]+>/g, '').trim();
        return `${role}: ${content}`;
      })
      .filter((line) => line.split(': ')[1]?.length > 0)
      .join('\n');
  } catch (e) {
    logger.warn(`Could not fetch thread: ${e.message}`);
    return '';
  }
}

// ── @mention trigger ──────────────────────────────────────────────────────────
app.event('app_mention', async ({ event, client }) => {
  const text = event.text.replace(/<@[A-Z0-9]+>/g, '').trim();

  if (!text || text.length < 2) {
    await client.chat.postMessage({
      channel: event.channel,
      thread_ts: event.ts,
      text: "Hey! Tell me what needs building and I'll handle it. 🤖",
    });
    return;
  }

  const threadTs = event.thread_ts || event.ts;
  const threadContext = await getThreadContext(
    client,
    event.channel,
    threadTs,
    event.ts,
  );

  logger.info(
    `Thread context loaded (${threadContext.split('\n').filter(Boolean).length} messages)`,
  );

  pipeline
    .runPipeline({
      messageText: text,
      threadContext,
      slackClient: client,
      channelId: event.channel,
      threadTs,
    })
    .catch((err) => logger.error(`Pipeline error: ${err.message}`));
});

// ── ✅ reaction trigger ───────────────────────────────────────────────────────
app.event('reaction_added', async ({ event, client }) => {
  if (event.reaction !== (process.env.TRIGGER_REACTION || 'white_check_mark'))
    return;
  if (event.item.type !== 'message') return;

  const result = await client.conversations.history({
    channel: event.item.channel,
    latest: event.item.ts,
    inclusive: true,
    limit: 1,
  });
  const original = result.messages?.[0];
  if (!original?.text) return;

  pipeline
    .runPipeline({
      messageText: original.text,
      threadContext: '',
      slackClient: client,
      channelId: event.item.channel,
      threadTs: event.item.ts,
    })
    .catch((err) => logger.error(`Pipeline error (reaction): ${err.message}`));
});

// ── GitHub webhook ────────────────────────────────────────────────────────────
receiver.app.use(
  '/github/webhook',
  express.json({
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

function verifyGitHubSignature(req) {
  const sig = req.headers['x-hub-signature-256'];
  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  if (!sig || !secret) return false;
  const expected =
    'sha256=' +
    crypto.createHmac('sha256', secret).update(req.rawBody).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  } catch {
    return false;
  }
}

receiver.app.post('/github/webhook', (req, res) => {
  if (!verifyGitHubSignature(req)) {
    logger.warn('Invalid GitHub signature');
    return res.status(401).send('Unauthorized');
  }
  res.status(200).send('OK');

  const event = req.headers['x-github-event'];
  const payload = req.body;

  if (event === 'pull_request_review_comment' && payload.action === 'created') {
    const comment = payload.comment.body;
    if (comment.startsWith('Auto-fixed:')) return;

    pipeline
      .handlePRReviewComment({
        prNumber: payload.pull_request.number,
        comment,
        filePath: payload.comment.path,
        prBranch: payload.pull_request.head.ref,
        slackClient: app.client,
        channelId: null,
        threadTs: null,
      })
      .catch((err) => logger.error(`Auto-fix error: ${err.message}`));
  }
});

(async () => {
  await app.start(parseInt(process.env.PORT) || 3000);
  logger.info(`GyBot running on port ${process.env.PORT || 3000}`);
})();
