#!/usr/bin/env node
'use strict';

const path = require('path');
const fs = require('fs/promises');
const { backup, verify, list, restore, prune, status, settings } = require('./lib/backup');

function usage() {
  console.log(`Lockbyte encrypted backup tool

Usage:
  node scripts/backup/lockbyte-backup.js <command> [options]

Commands:
  init                       Create the backup destination and state file
  backup [--manual] [--include-secrets]  Create + verify an encrypted backup
  list                       Show backup history
  verify <name>              Verify an archive's authentication, manifest and hash
  restore <name> [options]   Restore a backup (safe by default)
  prune                      Apply retention policy
  status                     Show backup health summary

Restore options:
  --dry-run                  Validate and extract to temp, change nothing
  --target <dir>             Restore files to a separate directory
  --drop                     Replace non-empty MongoDB collections
  --force                    Overwrite live storage (renames current dirs first)
  --no-db                    Do not restore MongoDB

Environment:
  LOCKBYTE_BACKUP_PASSPHRASE or LOCKBYTE_BACKUP_PASSPHRASE_FILE  (required)
  BACKUP_DESTINATION, STORAGE_ROOT, MONGODB_URI, MONGODB_DB_NAME
  BACKUP_RETENTION_DAILY, BACKUP_RETENTION_WEEKLY
`);
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === '--help' || command === '-h') return usage();

  switch (command) {
    case 'init': {
      const cfg = settings();
      await fs.mkdir(path.join(cfg.destination, 'logs'), { recursive: true, mode: 0o700 });
      const statePath = path.join(cfg.destination, '.lockbyte-backup-state.json');
      try {
        await fs.access(statePath);
        console.log(`Backup destination ready: ${cfg.destination}`);
      } catch {
        await fs.writeFile(statePath, JSON.stringify({ version: 1, jobs: [], restores: [] }, null, 2), { mode: 0o600 });
        console.log(`Initialized backup destination: ${cfg.destination}`);
      }
      return;
    }
    case 'backup': {
      if (args.includes('--include-secrets')) process.env.BACKUP_INCLUDE_SECRETS = 'true';
      const job = await backup({ manual: args.includes('--manual') });
      console.log(JSON.stringify(job, null, 2));
      return;
    }
    case 'list':
      console.log(JSON.stringify(await list(), null, 2));
      return;
    case 'verify': {
      const result = await verify(args[0]);
      console.log(JSON.stringify(result, null, 2));
      if (!result.ok) process.exitCode = 1;
      return;
    }
    case 'restore': {
      if (!args[0]) throw new Error('restore requires a backup name');
      const targetIndex = args.indexOf('--target');
      const record = await restore({
        name: args[0],
        target: targetIndex >= 0 ? args[targetIndex + 1] : undefined,
        dryRun: args.includes('--dry-run'),
        drop: args.includes('--drop'),
        force: args.includes('--force'),
        restoreMongoData: !args.includes('--no-db'),
      });
      console.log(JSON.stringify(record, null, 2));
      return;
    }
    case 'prune':
      console.log(JSON.stringify(await prune(), null, 2));
      return;
    case 'status':
      console.log(JSON.stringify(await status(), null, 2));
      return;
    default:
      throw new Error(`Unknown command: ${command}`);
  }
}

main().catch((error) => {
  console.error(`[lockbyte-backup] ${error.message}`);
  process.exitCode = 1;
});
