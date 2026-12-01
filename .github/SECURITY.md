# Security policy

The CI pipeline blocks on any detected secret, a failed SonarCloud quality gate,
or a HIGH/CRITICAL Snyk or Trivy vulnerability. Scanner errors block the pipeline.
Do not disable a scanner, lower a threshold, or use an exception to make a
required check pass.

Never commit real credentials. Store SonarCloud and Snyk credentials in GitHub
Secrets and matching Dependabot secrets. The CI-only workflow has no AWS access
and must not receive production runtime credentials.

If a real secret is found in Git history, revoke or rotate it immediately and
coordinate history cleanup with the group. Deleting the current file alone does
not remove it from the full-history scan.

Record confirmed findings below with the affected package or file, severity,
remediation owner, remediation or investigation, and tracking reference. A record
does not override the security gate. Synthetic local/CI database credentials are
only for disposable environments and must never be reused in production.

## Blocked upstream findings, 1 December 2026

Two Dependabot major-version updates cannot pass CI in this repository. They
are recorded here rather than suppressed, and neither has been merged.

| Update                                                         | Where it blocks         | Evidence and position                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| node 24-alpine to 25-alpine, PRs 3 and 5                       | Stage 10 image scanning | The node:25-alpine image ships 7 HIGH findings in its Alpine packages: CVE-2026-14456 and CVE-2026-45447 in libcrypto3 and libssl3, CVE-2026-107891 in musl and CVE-2026-85091 in zlib. Trivy reports Total: 7 (HIGH: 7, CRITICAL: 0) and the stage fails. There is no repository-side fix: the packages are part of the upstream base image. Stay on node 24-alpine until the Alpine repositories carry the fixed versions. |
| @babel/core 8.1.4 and @babel/preset-react 8.0.1, PRs 14 and 17 | Stage 03 linting        | Each PR fails on its own. @babel/preset-react 8 requires @babel/core ^8, and @babel/core 8 rejects @babel/preset-env 7 with "Requires Babel ^7.0.0-0, but was loaded with 8.1.4". Moving to Babel 8 means moving the whole preset family in one change, which is a migration to plan rather than a bump to merge. Left open and unmerged.                                                                                    |

Recorded without changing the quality gate or any scanner threshold.

## Recorded static analysis findings

A newly published openssl vulnerability reached the Trivy database on 1
December 2026 and failed image scanning on the auth and messages images.
`node:24-alpine` had shipped libcrypto3 and libssl3 3.5.9-r0, and
CVE-2026-124709 (openssl denial of service via a memory leak in QUIC stream
handling, HIGH) is fixed in 3.5.9-r2. Both service Dockerfiles now upgrade
those two packages with pinned versions until the base image tag catches up,
which is the pattern the frontend image already used. Verified by building
and scanning the image locally before pushing.

A SonarCloud quality gate run on main failed on 1 December 2026 with
new_security_rating = C, from seven VULNERABILITY issues in new code. All seven
were remediated in code and re-verified by the same gate:

| Rule and location                                               | Severity    | Remediation                                                                                                                                                                                    |
| --------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| docker:S6505 - both service Dockerfiles, npm ci                 | MAJOR       | Added --ignore-scripts to npm ci. No production dependency ships an install script, so no prebuilt binary is lost.                                                                             |
| javascript:S5122 - auth-service/app.js, messages-service/app.js | MAJOR       | Replaced the blanket cors() with an origin allowlist read from ALLOWED_ORIGINS. Same-origin browser calls need no CORS headers, so an empty value is correct for the single-origin deployment. |
| javascript:S5689 - both service app.js                          | MINOR       | app.disable("x-powered-by") removes the Express version header.                                                                                                                                |
| tssecurity:S8476 - Dashboard.tsx recipient lookup               | HIGH impact | The recipient email is checked against an anchored allowlist before it is used, and the query string is built with URLSearchParams instead of string interpolation.                            |

Recorded without changing the quality gate or any scanner threshold.

## Recorded dependency findings

A local npm audit on 30 November 2026 reported no HIGH or CRITICAL findings after
compatible frontend dependency updates. Moderate findings remain in development
and test tooling through Jest/Istanbul's `glob` and `minimatch` dependencies:

| Finding                                                                           | Severity | Assessment and next action                                                                                                                                                                               |
| --------------------------------------------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [glob cancellation behavior](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4)   | Moderate | Test-tool dependency used with repository-controlled file patterns. Excluded from backend production images; frontend runtime contains only built assets. CI owner will track compatible upstream fixes. |
| [minimatch glob amplification](https://github.com/advisories/GHSA-g3hv-75wg-m249) | Moderate | Same development/test-tool dependency chain. Keep recorded while reviewing compatible upstream updates; do not introduce an untested major-version override.                                             |

These records do not suppress findings or change scanner thresholds. npm audit
is separate from the required Snyk/Trivy scans. Their workflow results and the
SonarCloud quality gate must still pass before merging.
