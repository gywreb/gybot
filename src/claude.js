require('dotenv').config();
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const logger = require('./logger');

// Per-thread conversation history — keyed by Slack thread_ts
const conversationHistory = {};

// Claude Code binary path — verified on container
const CLAUDE_BIN = '/usr/bin/claude';

/**
 * Send a prompt to Claude Code Pro via shell redirection.
 * Claude Code handles all MCP calls (JIRA, GitHub, Slack) autonomously.
 * Full conversation history is passed each time for thread context.
 */
function sendToClaude(prompt, threadTs = 'default') {
  const history = conversationHistory[threadTs] || [];
  history.push({ role: 'user', content: prompt });
  conversationHistory[threadTs] = history;

  const fullPrompt = history
    .map((m) => `${m.role === 'user' ? 'Human' : 'Assistant'}: ${m.content}`)
    .join('\n\n');

  logger.info(
    `Claude query (thread: ${threadTs}, turns: ${history.length})...`,
  );

  const tmpFile = path.join(os.tmpdir(), `gybot-${Date.now()}-${threadTs}.txt`);

  try {
    fs.writeFileSync(tmpFile, fullPrompt, 'utf8');

    const output = execFileSync(
      'sh',
      [
        '-c',
        `"${CLAUDE_BIN}" --dangerously-skip-permissions --print < "${tmpFile}"`,
      ],
      {
        encoding: 'utf8',
        timeout: 600_000,
        maxBuffer: 20 * 1024 * 1024,
        env: {
          ...process.env,
          JIRA_API_TOKEN: process.env.JIRA_API_TOKEN,
          GITHUB_TOKEN: process.env.GITHUB_TOKEN,
          SLACK_BOT_TOKEN: process.env.SLACK_BOT_TOKEN,
        },
      },
    ).trim();

    history.push({ role: 'assistant', content: output });
    conversationHistory[threadTs] = history;
    return output;
  } finally {
    try {
      fs.unlinkSync(tmpFile);
    } catch (_) {}
  }
}

/**
 * Main entry point — Claude Code decides everything autonomously.
 * No hardcoded if/else. Claude reads the full context and decides:
 * - Reply conversationally
 * - Create JIRA ticket + implement code + open PR
 * - Address a PR review comment
 * - Any combination of the above
 *
 * Returns { reply, should_act, actions_taken }
 */
function assess(messageText, threadTs, threadContext = '') {
  logger.info('Sending to Claude Code for autonomous decision...');

  const contextBlock = threadContext
    ? `Here is the full Slack thread conversation so far:\n---\n${threadContext}\n---\n`
    : '';

  const output = sendToClaude(
    `You are GyBot, an autonomous dev agent connected to JIRA, GitHub, and Slack via MCP tools.

${contextBlock}
The user just sent: """${messageText}"""

Follow this decision process:

1. If this is a greeting, question, or casual message → reply conversationally only, do nothing else.

2. If this is a dev task and you have NOT yet shared a plan with the user → reply with a clear plan first:
   - What JIRA ticket you will create (summary, type, priority)
   - What files you will change and roughly how
   - What the PR will look like
   Then END your reply with: "Should I go ahead? 🚀"
   Do NOT take any action yet.

3. If the user confirms your plan ("yes", "go ahead", "looks good", "do it") → look at your previously proposed plan in the conversation history and execute it fully:
   - Create the JIRA ticket using atlassian MCP
   - Clone the repo, implement the changes, push the branch using github MCP
   - Open a PR
   Then reply with a summary including the JIRA and PR links.

4. If this is about an existing PR comment → address it directly without planning, just fix and reply.

5. If unclear → ask a clarifying question.

Always reply in plain conversational text. Never reply with raw JSON.`,
    threadTs,
  );

  return output;
}

function clearThreadHistory(threadTs) {
  delete conversationHistory[threadTs];
  logger.info(`Cleared history for thread: ${threadTs}`);
}

module.exports = { assess, clearThreadHistory };
