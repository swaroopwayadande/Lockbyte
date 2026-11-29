# Known limitations

Honest list of what is not yet production-grade:

1. **External infrastructure.** MongoDB must be provided. Redis is used as a shared rate-limit/counter store when enabled; the in-process fallback is for single-instance development only. ClamAV must be installed and listening for real scanning. Production startup refuses to use the fallbacks.
2. **Key management.** The KEK is environment-provided. This is compatible with a future KMS but is not an HSM/KMS integration. An admin endpoint now re-wraps all file DEKs under the current key version without altering ciphertext.
3. **ClamAV testing.** The regular unit suite runs with scanning disabled for speed, but `npm --prefix server run test:live` exercises the `INSTREAM` client against a live `clamd` and has verified both clean and EICAR-infected uploads.
4. **Detection scope.** Rules are deterministic thresholds, not behavioural analytics. They cannot detect sophisticated or low-and-slow attacks.
5. **Preview types.** Inline preview streams the original MIME type with a sandbox CSP; browser-native viewers for Office documents are not implemented.
6. **Email delivery.** Notifications are in-app and real-time only; no SMTP or push provider is integrated.
7. **Storage scaling.** Encrypted files live on the local filesystem under `STORAGE_ROOT`. Object storage and multi-node sharing require a storage adapter.
8. **Audit export** is capped at 5,000 rows per request; larger exports need streaming/pagination.
9. **Rate limiting** uses a Redis-backed shared store whenever `REDIS_ENABLED=true`; without Redis it falls back to the process-local store, which is unsuitable for multi-instance deployments.
10. **Bundle size.** Route-level code splitting is enabled, but Recharts remains a large dependency in the analytics chunks; further tuning is possible.
11. **No penetration test.** Security tests cover common OWASP categories and production dependency audits are clean, but neither is a substitute for an independent assessment.

Every limitation above is intentional and documented rather than hidden behind a fake implementation.
