require('dotenv').config();
const { v4: uuidv4 } = require('uuid');
const claude = require('./claude');
const logger = require('./logger');

/**
 * Main pipeline — passes everything to Claude Code and posts its response.
 * Claude Code decides autonomously what actions to take.
 */
async function runPipeline({
  messageText,
  threadContext = '',
  slackClient,
  channelId,
  threadTs,
}) {
  const jobId = uuidv4().slice(0, 8);
  const notify = (text) =>
    slackClient.chat.postMessage({
      channel: channelId,
      thread_ts: threadTs,
      text,
    });

  try {
    logger.info(`[${jobId}] Running pipeline...`);

    // Let Claude Code decide and act autonomously
    const response = claude.assess(messageText, threadTs, threadContext);

    // Post Claude's response back to Slack
    await notify(response);
  } catch (err) {
    logger.error(`[${jobId}] Pipeline failed: ${err.message}`);
    await notify(
      `*GyBot error* (Job \`${jobId}\`)\n\`\`\`${err.message}\`\`\``,
    );
    claude.clearThreadHistory(threadTs);
  }
}

/**
 * Handle PR review comments — passes context to Claude Code to decide how to address it.
 */
async function handlePRReviewComment({
  prNumber,
  comment,
  filePath,
  prBranch,
  slackClient,
  channelId,
  threadTs,
}) {
  try {
    logger.info(
      `PR #${prNumber} review comment on ${filePath} — sending to Claude...`,
    );

    const response = claude.assess(
      `There is a new PR review comment on PR #${prNumber}.
File: ${filePath}
Comment: "${comment}"
Branch: ${prBranch}

Please address this review comment by making the necessary code fix and pushing it to the branch.
Reply with a brief summary of what you fixed.`,
      `pr-${prNumber}`,
      '',
    );

    if (slackClient && channelId && threadTs) {
      await slackClient.chat.postMessage({
        channel: channelId,
        thread_ts: threadTs,
        text: `*PR #${prNumber} — auto-fix*\n${response}`,
      });
    }
  } catch (err) {
    logger.error(`Auto-fix failed for PR #${prNumber}: ${err.message}`);
  }
}

module.exports = { runPipeline, handlePRReviewComment };
