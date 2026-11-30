'use strict';

const net = require('net');
const config = require('../../config');
const logger = require('../../config/logger');
const { File, Organization, ProcessExecutionEvent } = require('../../models');
const detection = require('../detection');

let timer = null;
let inFlight = false;

/** Send one newline-delimited JSON command to the local Python monitor. */
function request(command, payload = {}) {
  return new Promise((resolve, reject) => {
    if (!config.processMonitor.enabled) {
      reject(new Error('Process monitoring is disabled by configuration'));
      return;
    }
    const socket = net.createConnection(config.processMonitor.socketPath);
    let response = Buffer.alloc(0);
    let settled = false;
    const timerId = setTimeout(() => finish(new Error('Process monitor did not respond')), 4000);
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timerId);
      socket.destroy();
      if (error) reject(error);
      else resolve(value);
    };
    socket.on('connect', () => socket.write(`${JSON.stringify({ command, ...payload })}\n`));
    socket.on('error', (error) => finish(error));
    socket.on('data', (chunk) => {
      response = Buffer.concat([response, chunk]);
      if (!response.includes(0x0a)) return;
      try {
        finish(null, JSON.parse(response.toString('utf8').split('\n')[0]));
      } catch (error) {
        finish(new Error(`Invalid monitor response: ${error.message}`));
      }
    });
  });
}

async function health() {
  try {
    const result = await request('health');
    return { available: true, healthy: Boolean(result.healthy), ...result };
  } catch (error) {
    return { available: false, healthy: false, error: error.message };
  }
}

async function events(limit = 50) {
  const result = await request('events', { limit });
  return result.events || [];
}

async function alerts(minSeverity) {
  const result = await request('alerts', { min_severity: minSeverity });
  return result.alerts || [];
}

async function organizationFor(event) {
  if (event.related_file_id) {
    const file = await File.findById(event.related_file_id).select('organizationId');
    if (file) return file.organizationId;
  }
  if (config.processMonitor.organizationId) {
    const org = await Organization.findById(config.processMonitor.organizationId).select('_id');
    if (org) return org._id;
  }
  return null;
}

/** Pull high-severity monitor alerts into the Security Center. */
async function poll() {
  if (inFlight) return { imported: 0 };
  inFlight = true;
  try {
    const live = await health();
    if (!live.available) return { imported: 0, error: live.error };
    const items = await alerts('MEDIUM');
    let imported = 0;
    for (const item of items) {
      // eslint-disable-next-line no-await-in-loop
      if (await ProcessExecutionEvent.exists({ eventId: item.event_id })) continue;
      // eslint-disable-next-line no-await-in-loop
      const organizationId = await organizationFor(item);
      // eslint-disable-next-line no-await-in-loop
      await ProcessExecutionEvent.create({
        eventId: item.event_id,
        organizationId,
        timestamp: new Date(item.timestamp),
        pid: item.pid,
        ppid: item.ppid,
        uid: item.uid,
        username: item.username,
        exe: item.exe,
        argv: item.argv || [],
        parentExe: item.parent_exe,
        cwd: item.cwd,
        ancestry: item.ancestry || [],
        fromLockbytePath: Boolean(item.from_lockbyte_path),
        relatedFileId: item.related_file_id || null,
        severity: item.severity,
        ruleId: item.rule_id,
        detectionReason: item.detection_reason,
        collector: item.collector,
      });
      if (organizationId) {
        // eslint-disable-next-line no-await-in-loop
        await detection.evaluate(organizationId, {
          type: 'PROCESS_EXECUTION',
          severity: item.severity,
          subject: item.event_id,
          description: `${item.rule_id || 'Process execution'} (${item.severity}): ${item.exe || 'unknown executable'}`,
          resourceType: 'process_event',
          resourceId: item.event_id,
          metadata: {
            ruleId: item.rule_id, pid: item.pid, ppid: item.ppid,
            exe: item.exe, argv: item.argv, cwd: item.cwd,
            fromLockbytePath: Boolean(item.from_lockbyte_path),
          },
        });
      }
      imported += 1;
    }
    return { imported };
  } catch (error) {
    logger.warn('Process monitor poll failed', { reason: error.message });
    return { imported: 0, error: error.message };
  } finally {
    inFlight = false;
  }
}

function startPoller() {
  if (!config.processMonitor.enabled || config.isTest || timer) return null;
  timer = setInterval(poll, config.processMonitor.pollIntervalMs);
  timer.unref();
  logger.info('Process monitor poller started', {
    socket: config.processMonitor.socketPath,
    intervalMs: config.processMonitor.pollIntervalMs,
  });
  return timer;
}

function stopPoller() {
  if (timer) clearInterval(timer);
  timer = null;
}

module.exports = { request, health, events, alerts, poll, startPoller, stopPoller };
