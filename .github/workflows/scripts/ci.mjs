import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../../../", import.meta.url));
const reports = path.join(root, ".ci-reports");
const images = path.join(root, ".ci-images");
const config = path.join(root, ".github/workflows/config");
const metrics = ["lines", "branches", "functions", "statements"];

export function services() {
  const result = JSON.parse(readFileSync(path.join(config, "services.json")));
  assert(Array.isArray(result) && result.length > 0, "No services configured");
  const names = new Set();
  for (const service of result) {
    assert(/^[a-z][a-z0-9-]*$/.test(service.name), "Invalid service name");
    assert(!names.has(service.name), `Duplicate service: ${service.name}`);
    names.add(service.name);
    assert(/^[a-z][a-z0-9-]*$/.test(service.image), "Invalid image name");
    assert(
      typeof service.path === "string" &&
        !path.isAbsolute(service.path) &&
        !service.path.split(/[\\/]/).includes(".."),
      "Service directory must be inside the repository",
    );
    assert(
      realpathSync(path.join(root, service.path)).startsWith(
        realpathSync(root) + path.sep,
      ),
      "Service directory resolves outside the repository",
    );
  }
  return result;
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: "inherit",
    ...options,
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, `${command} failed (exit ${result.status})`);
}

function capture(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    ...options,
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, `${command} failed (exit ${result.status})`);
  return result.stdout.trim();
}

function eachService(action) {
  const failures = [];
  for (const service of services()) {
    console.log(`::group::${service.name}`);
    try {
      action(service);
    } catch (error) {
      console.error(`::error::${service.name}: ${error.message}`);
      failures.push(service.name);
    } finally {
      console.log("::endgroup::");
    }
  }
  assert.equal(failures.length, 0, `Failed services: ${failures.join(", ")}`);
}

function install(service) {
  const directory = path.join(root, service.path);
  assert(
    existsSync(path.join(directory, "package-lock.json")),
    `Missing ${service.path}/package-lock.json. The service owner must generate and commit it; CI never creates lockfiles.`,
  );
  run("npm", ["ci", "--no-audit", "--no-fund"], { cwd: directory });
  return directory;
}

export function validateCoverage(summary, label) {
  assert(
    summary && typeof summary === "object",
    `${label}: missing coverage summary`,
  );
  assert(
    Object.keys(summary).some((key) => key !== "total"),
    `${label}: coverage must contain source files, not just totals`,
  );
  for (const metric of metrics) {
    const value = summary.total?.[metric];
    assert(
      value && Number.isFinite(value.pct),
      `${label}: invalid ${metric} coverage`,
    );
    assert(
      Number.isInteger(value.total) && value.total > 0,
      `${label}: no measured ${metric}`,
    );
    assert(
      Number.isInteger(value.covered) &&
        value.covered >= 0 &&
        value.covered <= value.total,
      `${label}: invalid ${metric} counts`,
    );
    assert(
      value.pct >= 80 && (100 * value.covered) / value.total >= 80,
      `${label}: ${metric} coverage ${value.pct}% is below 80%`,
    );
  }
}

export function normalizeLcov(contents, servicePath, repository = root) {
  let sourceCount = 0;
  const text = contents
    .split(/\r?\n/)
    .map((line) => {
      if (!line.startsWith("SF:")) return line;
      const source = line.slice(3).replaceAll("\\", "/");
      const absolute = path.isAbsolute(source)
        ? source
        : path.resolve(repository, servicePath, source);
      const relative = path.relative(repository, absolute);
      assert(
        relative && !relative.startsWith("..") && !path.isAbsolute(relative),
        `Coverage source is outside repository: ${source}`,
      );
      assert(existsSync(absolute), `Coverage source does not exist: ${source}`);
      const serviceRoot = path.resolve(repository, servicePath) + path.sep;
      assert(
        absolute.startsWith(serviceRoot),
        `Coverage is outside ${servicePath}`,
      );
      sourceCount += 1;
      return `SF:${relative.split(path.sep).join("/")}`;
    })
    .join("\n");
  assert(sourceCount > 0, `${servicePath}: LCOV contains no source files`);
  assert(
    text.includes("end_of_record"),
    `${servicePath}: incomplete LCOV report`,
  );
  return `${text.trim()}\n`;
}

export function dockerfileProblems(contents) {
  const problems = [];
  const lines = contents.replace(/\\\r?\n/g, " ").split(/\r?\n/);
  const from = lines.filter((line) => /^\s*FROM\s/i.test(line));
  if (from.length < 2) problems.push("Use a multi-stage Dockerfile");
  const stages = new Set();
  for (const line of from) {
    const match = line.match(
      /^\s*FROM\s+(?:--platform=\S+\s+)?(\S+)(?:\s+AS\s+(\S+))?/i,
    );
    if (!match) {
      problems.push("Cannot parse FROM instruction");
      continue;
    }
    const [, image, alias] = match;
    if (!stages.has(image.toLowerCase()) && image !== "scratch") {
      if (
        !/@sha256:[a-f0-9]{64}$/i.test(image) &&
        !/:\d+\.\d+\.\d+(?:[-.][a-zA-Z0-9_.-]+)?$/.test(image)
      ) {
        problems.push(
          `Pin an exact version or digest for ${image}; floating tags are not allowed`,
        );
      }
    }
    if (alias) stages.add(alias.toLowerCase());
  }
  const lastFrom = lines.findLastIndex((line) => /^\s*FROM\s/i.test(line));
  const users = lines
    .slice(lastFrom + 1)
    .filter((line) => /^\s*USER\s/i.test(line));
  const user = users.at(-1)?.trim().split(/\s+/)[1]?.split(":")[0];
  if (!user || user === "root" || /^0+$/.test(user) || user.includes("$")) {
    problems.push("The final stage must declare a concrete non-root USER");
  }
  return problems;
}

export function hashFile(filename) {
  return createHash("sha256").update(readFileSync(filename)).digest("hex");
}

export function verifyArchive(filename, expected) {
  assert(/^[a-f0-9]{64}$/.test(expected), "Invalid archive checksum");
  assert.equal(hashFile(filename), expected, "Image archive checksum mismatch");
}

export function scanOutcome(status, report) {
  assert.equal(status, 0, `Security scanner failed (exit ${status})`);
  assert(
    report && Array.isArray(report.Results),
    "Image scan report is missing Results",
  );
  const findings = report.Results.flatMap((item) => item.Vulnerabilities || []);
  assert(
    !findings.some((item) => ["HIGH", "CRITICAL"].includes(item.Severity)),
    "Image contains high or critical vulnerabilities",
  );
}

export function main(command) {
  mkdirSync(reports, { recursive: true });
  switch (command) {
    case "source":
      assert.equal(
        capture("git", ["rev-parse", "--is-shallow-repository"]),
        "false",
        "Fetch full Git history",
      );
      eachService((service) => {
        const pkg = JSON.parse(
          readFileSync(path.join(root, service.path, "package.json")),
        );
        assert(pkg.name && pkg.scripts, "Invalid package.json");
        console.log(`${service.name}: ${service.path}`);
      });
      break;
    case "lint":
      eachService((service) => {
        const cwd = install(service);
        if (service.name === "frontend") {
          run("npm", ["run", "lint", "--", "--max-warnings=0"], { cwd });
          run("npx", ["--no-install", "tsc", "-b"], { cwd });
        } else {
          run("npx", [
            "--yes",
            "eslint@10.16.0",
            "--config",
            path.join(config, "eslint.config.cjs"),
            service.path,
          ]);
        }
      });
      break;
    case "dockerfiles":
      eachService((service) => {
        const filename = path.join(root, service.path, "Dockerfile");
        assert(
          existsSync(path.join(root, service.path, ".dockerignore")),
          "Missing .dockerignore",
        );
        const problems = dockerfileProblems(readFileSync(filename, "utf8"));
        // Run Hadolint even when policy validation fails, so both sets of findings are visible.
        let lintFailure;
        try {
          run("hadolint", ["--failure-threshold", "warning", filename]);
        } catch (error) {
          lintFailure = error;
        }
        for (const problem of problems)
          console.error(`::error file=${service.path}/Dockerfile::${problem}`);
        assert(
          problems.length === 0 && !lintFailure,
          "Dockerfile lint or container policy failed",
        );
      });
      break;
    case "tests": {
      const lcov = [];
      eachService((service) => {
        const directory = path.join(root, service.path);
        const pkg = JSON.parse(
          readFileSync(path.join(directory, "package.json")),
        );
        assert(
          pkg.scripts?.["test:ci"],
          `Add a real test:ci script to ${service.path}/package.json; do not use --passWithNoTests`,
        );
        install(service);
        const env = { ...process.env };
        if (service.databaseEnv) {
          assert(env[service.databaseEnv], `Missing ${service.databaseEnv}`);
          env.DATABASE_URL = env[service.databaseEnv];
        }
        run("npm", ["run", "test:ci"], { cwd: directory, env });
        validateCoverage(
          JSON.parse(
            readFileSync(
              path.join(directory, "coverage/coverage-summary.json"),
            ),
          ),
          service.name,
        );
        lcov.push(
          normalizeLcov(
            readFileSync(path.join(directory, "coverage/lcov.info"), "utf8"),
            service.path,
          ),
        );
      });
      writeFileSync(path.join(reports, "lcov.info"), lcov.join("\n"));
      break;
    }
    case "dependencies":
      assert(
        process.env.SNYK_TOKEN,
        "Add SNYK_TOKEN as an Actions and Dependabot secret",
      );
      eachService((service) => {
        const cwd = install(service);
        run(
          "npx",
          [
            "--yes",
            "snyk@1.1303.0",
            "test",
            "--dev",
            "--severity-threshold=high",
            `--json-file-output=${path.join(reports, `snyk-${service.name}.json`)}`,
          ],
          { cwd },
        );
      });
      break;
    case "build": {
      assert(
        /^[a-f0-9]{40}$/.test(process.env.GITHUB_SHA || ""),
        "GITHUB_SHA must be the full commit SHA",
      );
      mkdirSync(images, { recursive: true });
      const manifest = [];
      eachService((service) => {
        const tag = `${service.image}:${process.env.GITHUB_SHA}`;
        run("docker", [
          "buildx",
          "build",
          "--platform",
          "linux/amd64",
          "--load",
          "--provenance=false",
          "--label",
          `org.opencontainers.image.revision=${process.env.GITHUB_SHA}`,
          // npm ci layers depend on the lockfiles, not on this commit, so
          // they survive a push. One scope per service, because a shared
          // scope would let each image overwrite the previous image's cache.
          "--cache-from",
          `type=gha,scope=${service.name}`,
          "--cache-to",
          `type=gha,mode=max,scope=${service.name},ignore-error=true`,
          "--tag",
          tag,
          service.path,
        ]);
        const imageId = capture("docker", [
          "image",
          "inspect",
          "--format",
          "{{.Id}}",
          tag,
        ]);
        const archive = `${service.name}.tar`;
        run("docker", [
          "image",
          "save",
          "--output",
          path.join(images, archive),
          tag,
        ]);
        manifest.push({
          name: service.name,
          tag,
          imageId,
          archive,
          sha256: hashFile(path.join(images, archive)),
        });
      });
      writeFileSync(
        path.join(images, "manifest.json"),
        JSON.stringify(
          { commit: process.env.GITHUB_SHA, images: manifest },
          null,
          2,
        ),
      );
      break;
    }
    case "images": {
      const manifest = JSON.parse(
        readFileSync(path.join(images, "manifest.json")),
      );
      assert.equal(
        manifest.commit,
        process.env.GITHUB_SHA,
        "Image artifacts belong to a different commit",
      );
      const configured = services();
      assert.equal(
        manifest.images.length,
        configured.length,
        "Incomplete image manifest",
      );
      const names = new Set();
      const failures = [];
      for (const image of manifest.images) {
        assert(
          configured.some((service) => service.name === image.name),
          "Unknown image in manifest",
        );
        assert(!names.has(image.name), "Duplicate image in manifest");
        names.add(image.name);
        assert.equal(
          image.archive,
          `${image.name}.tar`,
          "Unexpected image archive path",
        );
        const archive = path.join(images, image.archive);
        verifyArchive(archive, image.sha256);
        const report = path.join(reports, `trivy-${image.name}.json`);
        const result = spawnSync(
          "trivy",
          [
            "image",
            "--input",
            archive,
            "--scanners",
            "vuln",
            "--severity",
            "HIGH,CRITICAL",
            "--exit-code",
            "1",
            "--format",
            "json",
            "--output",
            report,
            "--timeout",
            "10m",
          ],
          { cwd: root, stdio: "inherit" },
        );
        try {
          if (result.error) throw result.error;
          const scanReport = JSON.parse(readFileSync(report));
          console.log(`Image vulnerability report: ${image.name}`);
          // Render the saved result without rescanning or changing its exit code.
          run("trivy", [
            "convert",
            "--format",
            "table",
            "--table-mode",
            "detailed",
            "--scanners",
            "vuln",
            "--severity",
            "HIGH,CRITICAL",
            report,
          ]);
          scanOutcome(result.status, scanReport);
        } catch (error) {
          console.error(`::error::${image.name}: ${error.message}`);
          failures.push(image.name);
        }
      }
      assert.equal(
        failures.length,
        0,
        `Image scanning failed: ${failures.join(", ")}`,
      );
      break;
    }
    default:
      throw new Error(
        "Usage: ci.mjs source|lint|dockerfiles|tests|dependencies|build|images",
      );
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    main(process.argv[2]);
  } catch (error) {
    console.error(`::error::${error.message}`);
    process.exitCode = 1;
  }
}
