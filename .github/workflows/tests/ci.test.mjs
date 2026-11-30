import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  dockerfileProblems,
  hashFile,
  normalizeLcov,
  scanOutcome,
  services,
  validateCoverage,
  verifyArchive,
} from "../scripts/ci.mjs";

function summary(covered = 80, total = 100) {
  return {
    total: Object.fromEntries(
      ["lines", "branches", "functions", "statements"].map((key) => [
        key,
        { covered, total, pct: (100 * covered) / total },
      ]),
    ),
    "src/example.js": {},
  };
}

test("all three active services are configured", () => {
  assert.deepEqual(
    services().map((service) => service.name),
    ["frontend", "auth", "messages"],
  );
});

test("coverage accepts the boundary and rejects insufficient or empty measurement", () => {
  validateCoverage(summary(), "example");
  assert.throws(() => validateCoverage(summary(79), "example"), /below 80/);
  assert.throws(
    () => validateCoverage({ total: summary().total }, "example"),
    /source files/,
  );
  assert.throws(
    () => validateCoverage(summary(0, 0), "example"),
    /invalid|no measured/,
  );
  const forged = summary(1);
  forged.total.lines.pct = 100;
  assert.throws(() => validateCoverage(forged, "example"), /below 80/);
});

test("LCOV paths become repository relative and escaping paths are rejected", () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "chatapp-coverage-"));
  try {
    mkdirSync(path.join(directory, "service/src"), { recursive: true });
    writeFileSync(
      path.join(directory, "service/src/app.js"),
      "module.exports = {};\n",
    );
    assert.equal(
      normalizeLcov(
        "SF:src/app.js\nDA:1,1\nend_of_record\n",
        "service",
        directory,
      ),
      "SF:service/src/app.js\nDA:1,1\nend_of_record\n",
    );
    assert.match(
      normalizeLcov(
        `SF:${directory}/service/src/app.js\nend_of_record\n`,
        "service",
        directory,
      ),
      /^SF:service\/src/,
    );
    assert.throws(
      () =>
        normalizeLcov(
          "SF:../../outside.js\nend_of_record",
          "service",
          directory,
        ),
      /outside/,
    );
    assert.throws(() => normalizeLcov("", "service", directory), /no source/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("Docker policy requires multi-stage, exact bases and a final non-root user", () => {
  const valid =
    "FROM node:24.11.1-alpine3.22 AS build\nRUN npm ci\nFROM node:24.11.1-alpine3.22\nCOPY --from=build /app /app\nUSER node\n";
  assert.deepEqual(dockerfileProblems(valid), []);
  assert(
    dockerfileProblems('FROM node:20-alpine\nCMD ["node", "server.js"]')
      .length >= 3,
  );
  assert(
    dockerfileProblems(valid.replace("USER node", "USER root")).some((item) =>
      item.includes("non-root"),
    ),
  );
  assert(
    dockerfileProblems(valid.replace("USER node", "USER 000")).some((item) =>
      item.includes("non-root"),
    ),
  );
  assert(
    dockerfileProblems(
      valid.replace("node:24.11.1-alpine3.22", "node:latest"),
    ).some((item) => item.includes("Pin")),
  );
  assert(
    dockerfileProblems(valid.replace("USER node", "USER $RUNTIME_USER")).some(
      (item) => item.includes("non-root"),
    ),
  );
});

test("image scanning fails on scanner errors, missing results and high findings", () => {
  scanOutcome(0, { Results: [{ Vulnerabilities: [] }] });
  assert.throws(() => scanOutcome(2, {}), /scanner failed/);
  assert.throws(() => scanOutcome(0, {}), /missing Results/);
  assert.throws(
    () =>
      scanOutcome(0, {
        Results: [{ Vulnerabilities: [{ Severity: "HIGH" }] }],
      }),
    /high or critical/,
  );
  assert.throws(() => scanOutcome(null, {}), /scanner failed/);
});

test("tampering with a built archive is detected before scanning", () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "chatapp-image-"));
  try {
    const archive = path.join(directory, "image.tar");
    writeFileSync(archive, "original image");
    const digest = hashFile(archive);
    verifyArchive(archive, digest);
    writeFileSync(archive, "changed image");
    assert.throws(() => verifyArchive(archive, digest), /checksum mismatch/);
    assert.throws(
      () => verifyArchive(archive, "bad"),
      /Invalid archive checksum/,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
