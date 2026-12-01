# chatApp

A direct-message chat application: two people register, sign in, pick each
other by email address, exchange messages and see a conversation history that
survives a page refresh. The repository holds the application, the tests, the
containers, the pipeline that guards them and the Terraform that provisions
where it runs.

This document describes the product first. Delivery and operations, which are
part of this repository but not the point of it, start at
[How it is delivered](#how-it-is-delivered).

## What it does

- Sign up and sign in with an email address and a password.
- Look up a recipient by email address and open a conversation with them.
- Send a message and read the history of that conversation, oldest first.
- Optionally email the conversation through Resend.
- Log out, which clears the browser session.

## Components

Four things run, and they are separable: each of the three services builds
and deploys on its own, and none reads another's database.

| Component        | Where                          | What it owns                                                          |
| ---------------- | ------------------------------ | --------------------------------------------------------------------- |
| Web              | `frontend/chatApp`             | The React application and the nginx that serves it and routes the API |
| Auth service     | `services/auth-service`        | Accounts, password hashes and sign-in tokens, in `auth_db`            |
| Messages service | `services/messages-service`    | Messages and conversation history, in `messages_db`                   |
| Databases        | PostgreSQL 16, one per service | `users` and `messages` tables, each with exactly one owner            |

### Web (`frontend/chatApp`)

React 19 with TypeScript, built by Vite, with the React Compiler enabled. The
screens are Signup, Login and the Dashboard, which holds the recipient picker,
the conversation and the message composer.

Two servers are involved. In development, Vite's dev server proxies `/api/auth`
and `/api/messages` to `localhost:4001` and `localhost:4002`. In a container,
the built bundle is served by nginx from `/usr/share/nginx/html`, and
`nginx/default.conf.template` does the same two proxying jobs while serving
`/healthz`. Either way the browser only ever sees one origin, so the API and
the page share a session and no cross-origin call is needed.

The session is a JSON Web Token held in `localStorage` and sent as an
`Authorization: Bearer` header on every API call. Logout removes it from the
browser; there is no server-side revocation endpoint.

### Auth service (`services/auth-service`)

Express on port 4001, its own PostgreSQL connection pool, and three
dependencies worth naming: `bcryptjs` hashes passwords at cost 10,
`jsonwebtoken` issues and verifies tokens signed with `TOKEN_SECRET`, and `pg`
talks to its database. The schema is created on start:

```sql
users (id SERIAL, email VARCHAR(255) UNIQUE, password_hash TEXT, created_at)
```

Emails are normalized to lower case before they are stored, so the same person
cannot register twice with different capitalisation. The signing key never
leaves this service: the messages service only asks it questions.

### Messages service (`services/messages-service`)

Express on port 4002 with its own PostgreSQL connection pool. Its schema:

```sql
messages (id SERIAL, sender_email, recipient_email, message TEXT, created_at)
INDEX (sender_email, recipient_email, created_at)
```

that index is the conversation query. This service never touches the users
table. To confirm a recipient exists it calls the auth service over HTTP at
`AUTH_SERVICE_URL`, authenticating as an internal caller with
`INTERNAL_API_KEY`. `TOKEN_SECRET` is shared between the two services, so a
token the auth service signs is one the messages service can verify; the
sender is taken from that token, never from the request body, so one user
cannot send as another.

### Public interface

Nginx strips nothing, so the paths below are what the browser calls; the
service itself sees the same path without its `/api/<service>` prefix.

| Call                                | Handled by    | What it does                                                      |
| ----------------------------------- | ------------- | ----------------------------------------------------------------- |
| `POST /api/auth/signup`             | auth          | Creates an account with a unique normalized email                 |
| `POST /api/auth/login`              | auth          | Checks the password and returns a JWT                             |
| `GET /api/auth/dashboard`           | auth          | Proves the session is valid; requires a token                     |
| `GET /api/auth/users/exists?email=` | auth          | Recipient lookup; token or internal key                           |
| `POST /api/messages/send`           | messages      | Accepts a recipient and a body, derives the sender from the token |
| `POST /api/messages/list`           | messages      | Returns one conversation, ordered, with pagination                |
| `POST /api/messages/email`          | messages      | Emails the conversation through Resend                            |
| `GET /health`                       | both services | Liveness, used by the container healthchecks                      |
| `GET /healthz`                      | nginx         | Liveness of the web container                                     |

## Run it locally

Use Node 24, the version CI pins. On Node 22 with npm 10 the frontend's
`npm ci` fails on a peer dependency between `@vitejs/plugin-react` and
`@rolldown/plugin-babel`; npm 11.21 and later resolve it, so the stack is
consistent with the pipeline but needs that toolchain.

The whole stack, including both databases:

```bash
docker compose -f docker-compose.local.yml up --build
```

The frontend is then on <http://localhost:8080>. Only that port is published;
the services are reached through nginx's proxy, exactly as in production.

To work on one service without the others, each has the same npm scripts:

```bash
cd services/auth-service && npm ci && npm start    # port 4001
cd services/messages-service && npm ci && npm start # port 4002
cd frontend/chatApp && npm ci && npm run dev        # port 5173, proxies /api
```

`auth-service` needs `DATABASE_URL`, `TOKEN_SECRET` and `INTERNAL_API_KEY`.
`messages-service` needs those plus `AUTH_SERVICE_URL`, and `RESEND_API_KEY`
for the email endpoint. `npm run test:ci` in each service runs the suite with
coverage. `deploy/ec2-*/` holds a `.env.example` for each service listing every
key it reads.

## How it is delivered

This is one part of the repository, not the whole of it.

### Containers

Each service has a multi-stage `Dockerfile` with a pinned base image digest,
a non-root user and a `.dockerignore`. All three build for `linux/amd64`.
`frontend/chatApp` also has an `nginx/` directory holding its routing template.

### The pipeline

`.github/workflows/ci.yml` runs ten numbered stages on every push and pull
request, chained so a failure stops the next stage, with an always-running
gate job that succeeds only when all ten did:

1. Source validation: service manifests and lockfiles, full history
2. Secret scanning: Gitleaks over the whole repository
3. Linting: ESLint, TypeScript, ShellCheck and Terraform format and validate
4. Formatting: Prettier over maintained files
5. Dockerfile linting: Hadolint plus the container policy
6. Tests and coverage: Jest per service, 80% minimum on all four metrics
7. Static analysis: SonarCloud with the quality gate waited on
8. Dependency scanning: Snyk including development dependencies
9. Image build: all three images built once
10. Image scanning: Trivy against those exact archives

Findings and their fixes are recorded in
[`.github/SECURITY.md`](.github/SECURITY.md). Nothing there changes a
threshold; the gate stays where the plan puts it.

### Infrastructure

[`deploy/terraform/`](deploy/terraform/README.md) provisions three EC2
instances in one VPC: a public frontend host and two private hosts for auth and
messages, each running its own compose stack with PostgreSQL inside its private
container network. Security groups follow
[`deploy/TERRAFORM_HANDOFF.md`](deploy/TERRAFORM_HANDOFF.md): 4001 is reachable
only from the frontend and messages hosts, 4002 only from the frontend host,
5432 is never published, and SSH is closed in favour of SSM Session Manager.
Credentials never enter the repository; the instances read them from Secrets
Manager at boot.

## Status

The pipeline is green on `main`: all ten stages and the gate pass, and the
SonarCloud quality gate passes with no open vulnerabilities on new code.
Four Dependabot updates stay closed with their reasons recorded in
[`.github/SECURITY.md`](.github/SECURITY.md): `node:25-alpine` for the two
services, which currently carries HIGH findings in its Alpine packages, and
the two Babel 8 updates, which cannot move without the whole preset family.

## Where to look next

| Question                                      | Answer                                         |
| --------------------------------------------- | ---------------------------------------------- |
| What does the deployment need from AWS?       | `deploy/TERRAFORM_HANDOFF.md`                  |
| How is the infrastructure priced and applied? | `deploy/terraform/README.md`                   |
| What did the scanners find and what was done? | `.github/SECURITY.md`                          |
| What are the next delivery stages?            | `PLAN.md` (local planning file, not committed) |

This line has   broken spacing and "quotes" to fail prettier.
