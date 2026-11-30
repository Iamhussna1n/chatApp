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
