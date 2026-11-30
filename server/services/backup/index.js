'use strict';

const { execFile } = require('child_process');
const { promisify } = require('util');
const config = require('../../config');
const logger = require('../../config/logger');

const runFile = promisify(execFile);
let timer = null;
let running = false;

async function invoke(args, timeoutMs = 15 * 60 * 1000) {
  const { stdout } = await runFile(process.execPath, [config.backup.command, ...args], {
    timeout: timeoutMs,
    maxBuffer: 8 * 1024 * 1024,
    env: process.env,
  });
  return JSON.parse(stdout.trim().split('\n').at(-1) || '{}');
}

async function status() {
  try {
    return { available: true, ...(await invoke(['status'])) };
  } catch (error) {
    return { available: false, error: error.message };
  }
}

async function list() {
  return invoke(['list']);
}

async function create() {
  return invoke(['backup', '--manual']);
}

async function scheduled() {
  if (running) return;
  running = true;
  try {
    const result = await create();
    logger.info('Scheduled backup completed', { name: result.name, status: result.status });
  } catch (error) {
    logger.error('Scheduled backup failed', { reason: error.message });
  } finally {
    running = false;
  }
}

function startScheduler() {
  if (!config.backup.enabled || config.isTest || timer) return null;
  timer = setInterval(scheduled, config.backup.scheduleHours * 3600_000);
  timer.unref();
  logger.info('Backup scheduler started', { hours: config.backup.scheduleHours });
  return timer;
}

function stopScheduler() {
  if (timer) clearInterval(timer);
  timer = null;
}

module.exports = { status, list, create, startScheduler, stopScheduler };
