# ChatApp CI

Start with the repository's [CI prerequisite checklist](../../CI_PREREQUISITES.md)
for teammate ownership, application changes, scanner credentials, and branch
protection setup.

This folder implements assignment stages 1–10 only. There are no AWS permissions,
registry logins, image pushes, production credentials, or deployment steps.
The active services are `frontend/chatApp`, `services/auth-service`, and
`services/messages-service`. `backend/` is the historical monolith and is excluded
from active-service checks. Secret scanning still covers the complete repository
history, including that directory.

## Workflow behavior

`ci.yml` runs on every branch push, every pull request, and manual dispatch.
Each stage is a separate job and depends on the previous stage:

| Required check         | Responsibility                                                                                 |
| ---------------------- | ---------------------------------------------------------------------------------------------- |
| 01 Source validation   | Check service paths and package manifests; fetch full history                                  |
| 02 Secret scanning     | Gitleaks across all fetched Git history; any finding fails                                     |
| 03 Linting             | ESLint, frontend TypeScript checking, actionlint, ShellCheck, and pipeline-helper tests        |
| 04 Formatting          | Prettier check without rewriting files                                                         |
| 05 Dockerfile linting  | Hadolint and multi-stage, exact-base-version, non-root, and dockerignore policies              |
| 06 Tests and coverage  | Real service test suites, separate PostgreSQL test databases, and 80% coverage in each service |
| 07 Static analysis     | SonarCloud analysis and blocking quality gate on the default branch and PRs targeting it       |
| 08 Dependency scanning | Snyk production and development dependency scans for every active service                      |
| 09 Image build         | Build three Linux amd64 images once and save checksummed image archives                        |
| 10 Image scanning      | Verify archives and scan those exact images with Trivy                                         |
| CI gate                | Fail if any numbered job fails, is cancelled, or is skipped                                    |

SonarCloud uses the **Free plan**. Stage 07 scans pushes/manual runs on the
repository's default branch (normally `main`) and PRs targeting that branch.
On feature-branch pushes, other PR targets, and manual runs on other branches,
stage 07 records that Sonar analysis does not apply and completes successfully;
this is not evidence of a passing Sonar scan. All other stages continue normally.
The entire stage is not skipped, so the strict `CI gate` stays unchanged.
Open a PR into the default branch to obtain a blocking Sonar quality-gate result.
This is a deliberate exception to running static analysis on every branch push
because the Free plan does not support those branch analyses. See the
[SonarCloud plan comparison](https://docs.sonarsource.com/sonarqube-cloud/administering-sonarcloud/managing-subscription/subscription-plans).

Snyk and Trivy fail on HIGH or CRITICAL vulnerabilities, including vulnerabilities
without a fix. Scanner errors also fail. Nothing uses `continue-on-error`,
`--if-present`, `--passWithNoTests`, or a successful fallback for a missing token.
Reports are uploaded on failure where available. Gitleaks reports are redacted.
Image archives are retained for three days; reports for seven days.

Actions are pinned to commit hashes. Scanner downloads use pinned upstream
versions and verified SHA-256 checksums. Prettier, ESLint, and Snyk CLI versions
are explicitly pinned. Run untrusted pull requests only on GitHub-hosted runners.

## One-time GitHub setup

1. In **Settings → Secrets and variables → Actions**, create these secrets:
   - `SONAR_TOKEN`: token allowed to analyze this SonarCloud project.
   - `SNYK_TOKEN`: token allowed to scan the group's Snyk projects.
2. In the same settings area, create these repository variables:
   - `SONAR_PROJECT_KEY`
   - `SONAR_ORGANIZATION`
3. Create/import the project in SonarCloud, choose GitHub Actions analysis,
   select the **Free plan**, and use its built-in quality gate. Confirm its main
   branch matches GitHub's default branch and establish an initial analysis of
   that branch during onboarding. Disable automatic analysis when switching to
   GitHub Actions. Generate `SONAR_TOKEN` under **My account → Access Tokens →
   Personal Tokens** from an account with Execute Analysis permission. Custom
   quality gates and independent feature-branch analyses are not in this plan.
4. Under **Dependabot secrets**, add the same `SONAR_TOKEN` and `SNYK_TOKEN`
   names with appropriately scoped credentials. Dependabot does not receive
   ordinary Actions secrets. `.github/dependabot.yml` enables weekly npm,
   Dockerfile, and GitHub Actions update PRs.
5. After the checks have appeared in a workflow run, protect `main` with all
   eleven check names above, a required pull request, an up-to-date branch, and
   at least one other group member's approval. Block direct pushes and bypasses.

Fork PRs cannot receive these secrets. Their secret-dependent jobs deliberately
fail rather than bypassing security. For this group project, use feature branches
in the same repository. Do not switch to `pull_request_target` and execute PR
code with secrets. Missing SonarCloud or Snyk credentials are setup failures, not
evidence of a passing scan.

## Application prerequisites included

All three services now include lockfiles, real Jest suites, and `test:ci`
commands. Their coverage configurations include all maintained runtime source,
including untested files, and enforce 80% lines, branches, functions, and
statements. Reports are written to `coverage/lcov.info` and
`coverage/coverage-summary.json` in each service. CI normalizes and combines LCOV
paths before SonarCloud analysis.

The backend suites cover authentication, authorization, recipient validation,
message persistence, database failures, email HTML escaping, and startup retries.
Resend and external recipient calls are mocked. Integration suites run against the
workflow's disposable PostgreSQL databases; with `CI=true`, a missing database URL
is a test failure. Local unit-only runs without `DATABASE_URL` explicitly skip
only those integration suites. Integration tests refuse to truncate any database
not named `auth_test` or `messages_test`.

Frontend tests cover routing, credentials, request errors, recipient selection,
polling cleanup, message sending, email notifications, and logout. They exercise
the real React components with mocked HTTP responses.

Every Dockerfile uses multiple stages, digest-pinned bases, and a non-root final
numeric UID. Backend images include only production dependencies and runtime
source. The frontend uses unprivileged Nginx on container port 8080. Compose keeps
the local browser URL at port 8080 and the EC2 frontend host port at 80.

Backend runtime images remove npm, npx, and Yarn after dependencies are installed
in the earlier stage; start them with `node server.js`. The frontend applies
pinned Nginx and Alpine security updates while retaining its digest-pinned base
and final non-root user. Image scan jobs print detailed vulnerability tables from
the saved JSON reports and retain the original scan exit status. See the
[container remediation record](../SECURITY.md#container-image-remediation--1-december-2026)
for the original findings and package versions.

Use `npm ci --prefix <service-directory>` after dependency changes; update and
commit lockfiles together with package manifests. Maintain the existing test
thresholds and container policies. Compatible frontend dependency updates remove
the high-severity findings seen during setup. Remaining moderate test-tool
findings are documented in [SECURITY.md](../SECURITY.md).

The frontend uses a custom environment based on Jest's
`@jest/environment-jsdom-abstract` so jsdom and its patched HTML parser can be
updated directly. A scoped Ajv 6 override replaces its abandoned URI parser with
`fast-uri`. Regression tests cover malformed HTML, schema references, and Unicode
URI paths. Keep these checks when updating frontend dependencies; details and
the original Snyk findings are recorded in [SECURITY.md](../SECURITY.md).

## Local pipeline checks

```bash
node --test .github/workflows/tests/*.test.mjs
node .github/workflows/scripts/ci.mjs source
bash -n .github/workflows/scripts/install-tool.sh
```

`source` expects a non-shallow Git checkout. On Linux x86_64, the tool installer
can install `gitleaks`, `actionlint`, `shellcheck`, `hadolint`, and `trivy` into
`/tmp/chatapp-ci-tools` (or `CI_TOOLS_DIR`). Add that directory to your local PATH.
In Actions the installer adds the directory to `GITHUB_PATH` automatically.

The other helper commands are `lint`,
`dockerfiles`, `tests`, `dependencies`, `build`, and `images`. `build` and `images`
require a full `GITHUB_SHA`; `build` requires Docker Buildx. Image scans verify the
archive checksum and source commit before starting Trivy.

To run all service suites, including real PostgreSQL integration tests, use:

```bash
bash .github/workflows/scripts/test-local.sh
```

This requires Docker, installs dependencies with `npm ci`, creates a temporary
PostgreSQL container bound only to localhost, runs the same test helper as CI, and
stops/removes the temporary container afterward. No application databases or
production secrets are used.

## Sources

- [GitHub Actions](https://docs.github.com/en/actions)
- [SonarCloud GitHub Actions analysis](https://docs.sonarsource.com/sonarqube-cloud/advanced-setup/ci-based-analysis/github-actions-for-sonarcloud)
- [Dependabot and Actions secrets](https://docs.github.com/en/code-security/reference/supply-chain-security/troubleshoot-dependabot/dependabot-on-actions)
- [Gitleaks](https://github.com/gitleaks/gitleaks)
- [Snyk CLI test](https://docs.snyk.io/developer-tools/snyk-cli/commands/test)
- [Trivy image scanning](https://trivy.dev/latest/docs/target/container_image/)
