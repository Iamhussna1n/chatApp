const request = require("supertest");
const { pool, initDB } = require("../db");
const app = require("../app");
const hasDatabase = Boolean(process.env.DATABASE_URL);
if (process.env.CI === "true" && !hasDatabase) {
  throw new Error("CI integration tests require DATABASE_URL");
}

(hasDatabase ? describe : describe.skip)(
  "authentication with PostgreSQL",
  () => {
    beforeAll(async () => {
      if (new URL(process.env.DATABASE_URL).pathname !== "/auth_test") {
        throw new Error(
          "Integration tests require the disposable auth_test database",
        );
      }
      await initDB();
      await pool.query("TRUNCATE TABLE users RESTART IDENTITY");
    });
    afterAll(async () => {
      await pool.end();
    });
    test("signup, duplicate detection, password verification and authenticated lookup", async () => {
      const user = {
        email: "integration@example.test",
        password: "disposable-test-password",
      };
      await request(app).post("/signup").send(user).expect(201);
      await request(app).post("/signup").send(user).expect(409);
      await request(app)
        .post("/login")
        .send({ ...user, password: "wrong" })
        .expect(401);
      const login = await request(app).post("/login").send(user).expect(200);
      const dashboard = await request(app)
        .get("/dashboard")
        .set("Authorization", `Bearer ${login.body.token}`)
        .expect(200);
      expect(dashboard.body.email).toBe(user.email);
      const row = await pool.query(
        "SELECT password_hash FROM users WHERE email = $1",
        [user.email],
      );
      expect(row.rows[0].password_hash).not.toBe(user.password);
    });
  },
);
