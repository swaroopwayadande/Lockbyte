# Threat detection logic

`services/detection/evaluate(orgId, event)` loads the enabled `DetectionRule` for the event type, increments a namespaced counter in Redis (or the labelled dev fallback), and creates a `SecurityEvent` plus admin notifications when the configured threshold is crossed within the window. A dedupe key prevents repeated alerts for the same subject in the same window.

## Rules seeded per organization

| Rule | Default threshold | Default window | Severity |
|---|---|---|---|
| `FAILED_LOGIN` | 5 | 5 min | HIGH |
| `MFA_FAILURE` | 5 | 5 min | HIGH |
| `EXCESSIVE_DOWNLOAD` | 20 | 10 min | HIGH |
| `UNAUTHORIZED_ACCESS` | 5 | 5 min | MEDIUM |
| `MASS_DELETE` | 10 | 5 min | CRITICAL |
| `NEW_DEVICE_LOGIN` | 1 | 5 min | MEDIUM |
| `NEW_IP_LOGIN` | 1 | 5 min | MEDIUM |
| `PRIVILEGE_CHANGE` | 1 | 5 min | HIGH |
| `MALWARE_DETECTED` | 1 | 5 min | CRITICAL |
| `EXPIRED_LINK_ACCESS` | 3 | 5 min | MEDIUM |

Thresholds, windows, severities and enabled state are stored in `DetectionRule` and editable by administrators. Defaults can also be set with environment variables.

## Event sources

- Auth controller: failed logins, MFA failures, new device/IP, refresh-token reuse.
- File controller: download volume, mass deletion.
- Share controller: expired/limit-reached link access.
- User controller: role changes.
- Malware workflow: detected signatures.

## Honesty about capabilities

These are deterministic rule-based alerts. They cannot detect sophisticated or low-and-slow attacks, do not establish baselines, and must not be described as machine-learning or behavioural detection. The Security Center explicitly labels them as heuristic.
