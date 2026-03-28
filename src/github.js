const simpleGit = require('simple-git');
const fs = require('fs-extra');
const path = require('path');
const logger = require('./logger');

const OWNER = process.env.GITHUB_OWNER;
const REPO = process.env.GITHUB_REPO;
const BASE_BRANCH = process.env.GITHUB_BASE_BRANCH || 'main';

// Embed token in URL for authenticated git operations
const repoUrl = () =>
  `https://oauth2:${process.env.GITHUB_TOKEN}@github.com/${OWNER}/${REPO}.git`;

async function cloneRepo(workDir) {
  await fs.ensureDir(workDir);
  logger.info(`Cloning ${OWNER}/${REPO}...`);
  const git = simpleGit();
  await git.clone(repoUrl(), workDir, ['--depth', '1']);

  // Explicitly set remote URL with token to ensure authenticated pushes
  const repoGit = simpleGit(workDir);
  await repoGit.remote(['set-url', 'origin', repoUrl()]);

  return workDir;
}

async function getPRComments(prNumber) {
  const res = await fetch(
    `https://api.github.com/repos/${OWNER}/${REPO}/pulls/${prNumber}/comments`,
    {
      headers: {
        Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
        Accept: 'application/vnd.github+json',
      },
    },
  );
  return res.json();
}

async function getFileContent(filePath, branchName) {
  const res = await fetch(
    `https://api.github.com/repos/${OWNER}/${REPO}/contents/${filePath}?ref=${encodeURIComponent(branchName)}`,
    {
      headers: {
        Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
        Accept: 'application/vnd.github+json',
      },
    },
  );
  if (!res.ok) return null;
  return Buffer.from((await res.json()).content, 'base64').toString('utf8');
}

async function replyToComment(prNumber, commentId, message) {
  await fetch(
    `https://api.github.com/repos/${OWNER}/${REPO}/pulls/${prNumber}/comments/${commentId}/replies`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ body: message }),
    },
  );
}

module.exports = { cloneRepo, getPRComments, getFileContent, replyToComment };
