import { spawnSync } from "node:child_process";
import process from "node:process";

test("HTML parsing handles consecutive low surrogates without crashing", () => {
  const element = document.createElement("div");
  expect(() => {
    element.innerHTML = "<span>\uDC00\uDC00</span>";
  }).not.toThrow();
  expect(element.querySelector("span")).not.toBeNull();
});

test("Ajv resolves schema references and terminates on Unicode URI paths", () => {
  // Isolate the reported infinite loop so a regression fails within a deadline.
  const result = spawnSync(
    process.execPath,
    [
      "-e",
      `
        const assert = require("node:assert/strict");
        const { createRequire } = require("node:module");
        const Ajv = require("ajv");
        const fromAjv = createRequire(require.resolve("ajv"));
        const uri = fromAjv("uri-js");
        const ajv = new Ajv();
        ajv.addSchema({
          $id: "https://example.test/schemas/value.json",
          type: "integer",
          minimum: 1
        });
        const validate = ajv.compile({
          $id: "https://example.test/schemas/root.json",
          type: "object",
          properties: { value: { $ref: "value.json" } },
          required: ["value"]
        });
        assert.equal(validate({ value: 2 }), true);
        assert.equal(validate({ value: 0 }), false);
        assert.equal(validate({ value: "2" }), false);
        for (const separator of ["\\u2028", "\\u2029"]) {
          try {
            uri.resolve("https://example.test/base/", separator, { iri: true });
          } catch (error) {
            // Rejecting malformed input is also safe; hanging is not.
            assert.ok(error instanceof Error);
          }
        }
      `,
    ],
    { encoding: "utf8", timeout: 3000 },
  );
  expect(result.error).toBeUndefined();
  expect(result.stderr).toBe("");
  expect(result.status).toBe(0);
});
