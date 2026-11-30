# Testing

**Status: implemented and run. Actual results below.**

## Commands

```
npm test                                   # backend + frontend
npm --prefix server test                    # 8 backend files
npm --prefix client test                    # 4 frontend files
python3 -m unittest discover -s security/process_monitor/tests -v
node --test scripts/backup/tests/*.test.js
npm --prefix server run test:live           # optional live ClamAV E2E
```

## Results from this implementation

| Suite | Result |
|---|---|
| Backend (Vitest) | 8 files, **38 tests passed** |
| Frontend (Vitest) | 4 files, **13 tests passed** |
| Process monitor (unittest) | **12 tests passed** |
| Backup engine (node:test) | **5 tests passed** |
| `npm --prefix client run build` | ✅ built successfully |
| Live ClamAV `VERSION` / health | ✅ ClamAV 1.4.6, signatures 28196 |
| Live EICAR scan via INSTREAM | ✅ `Eicar-Test-Signature FOUND` |
| Live clean scan via INSTREAM | ✅ `stream: OK` |

## Coverage highlights

- Auth: registration (personal + org), login lockout, MFA, refresh reuse, CSRF.
- Files: encryption at rest, GCM tamper detection, RBAC/IDOR isolation, sharing links, audit trail.
- Upload security: categories, MIME/magic mismatches, high-risk rejection, SVG download-only, encrypted ZIP rejection, ERROR/INFECTED never CLEAN, rescan recovery.
- Workspaces: personal workspace, single-use/revoked invitations, wrong account, workspace switch, isolation.
- Monitor: audit parsing, redaction, rules, scope, dedup, health, JSONL rotation.
- Backup: encryption round trip, wrong/corrupt passphrase, lock, unsafe paths, full backup → verify → restore to temp.

No real malware was executed. The live API integration was not completed because no `mongod` binary was available in this environment; the scanner itself was verified directly.
