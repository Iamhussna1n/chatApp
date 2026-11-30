const request = require("supertest");
const jwt = require("jsonwebtoken");
const { pool, initDB } = require("../db");
const app = require("../app");
const hasDatabase = Boolean(process.env.DATABASE_URL);
if (process.env.CI === "true" && !hasDatabase) {
  throw new Error("CI integration tests require DATABASE_URL");
}

(hasDatabase ? describe : describe.skip)("messaging with PostgreSQL", () => {
  const token = (email) =>
    `Bearer ${jwt.sign({ email }, process.env.TOKEN_SECRET)}`;
  const originalFetch = global.fetch;
  beforeAll(async () => {
    if (new URL(process.env.DATABASE_URL).pathname !== "/messages_test") {
      throw new Error(
        "Integration tests require the disposable messages_test database",
      );
    }
    await initDB();
    await pool.query("TRUNCATE TABLE messages RESTART IDENTITY");
    global.fetch = jest
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({ exists: true }) });
  });
  afterAll(async () => {
    global.fetch = originalFetch;
    await pool.end();
  });
  test("persists messages and isolates conversation history by the authenticated sender", async () => {
    const alice = "alice@example.test";
    const bob = "bob@example.test";
    await request(app)
      .post("/send")
      .set("Authorization", token(alice))
      .send({
        userEmail: "spoof@example.test",
        recipientEmail: bob,
        message: "hello",
      })
      .expect(201);
    const history = await request(app)
      .post("/list")
      .set("Authorization", token(bob))
      .send({ recipientEmail: alice })
      .expect(200);
    expect(history.body).toEqual([
      expect.objectContaining({
        userEmail: alice,
        recipientEmail: bob,
        message: "hello",
      }),
    ]);
    const unrelated = await request(app)
      .post("/list")
      .set("Authorization", token("other@example.test"))
      .send({ recipientEmail: bob })
      .expect(200);
    expect(unrelated.body).toEqual([]);
  });
});
