const request = require("supertest");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
jest.mock("../db", () => ({ pool: { query: jest.fn() } }));
const { pool } = require("../db");
const app = require("../app");
const email = "alice@example.test";
const password = "a-test-password";
const authorize = () =>
  `Bearer ${jwt.sign({ userId: 1, email }, process.env.TOKEN_SECRET)}`;

beforeEach(() =>
  pool.query.mockReset().mockResolvedValue({ rows: [], rowCount: 0 }),
);

test("readiness checks the database and reports a failure", async () => {
  await request(app)
    .get("/health")
    .expect(200, { status: "ok", service: "auth-service" });
  expect(pool.query).toHaveBeenCalledWith("SELECT 1");
  pool.query.mockRejectedValueOnce(new Error("database unavailable"));
  await request(app).get("/health").expect(503);
});

test("signup normalizes email and persists a hash rather than the password", async () => {
  await request(app)
    .post("/signup")
    .send({ email: " ALICE@example.test ", password })
    .expect(201);
  const [sql, values] = pool.query.mock.calls[0];
  expect(sql).toContain("VALUES ($1, $2)");
  expect(values[0]).toBe(email);
  expect(values[1]).not.toBe(password);
  expect(await bcrypt.compare(password, values[1])).toBe(true);
});

test.each([{}, { email }, { email: 12, password }, { email: " ", password }])(
  "signup rejects missing fields %j",
  async (body) => {
    await request(app).post("/signup").send(body).expect(400);
    expect(pool.query).not.toHaveBeenCalled();
  },
);

test("signup distinguishes duplicate accounts from unexpected database errors", async () => {
  pool.query.mockRejectedValueOnce(
    Object.assign(new Error("duplicate"), { code: "23505" }),
  );
  await request(app).post("/signup").send({ email, password }).expect(409);
  pool.query.mockRejectedValueOnce(new Error("offline"));
  await request(app).post("/signup").send({ email, password }).expect(500);
});

test("login verifies the hash and issues a usable token for the stored identity", async () => {
  pool.query.mockResolvedValueOnce({
    rows: [{ id: 1, email, password_hash: await bcrypt.hash(password, 4) }],
  });
  const response = await request(app)
    .post("/login")
    .send({ email: " ALICE@example.test ", password })
    .expect(200);
  const identity = jwt.verify(response.body.token, process.env.TOKEN_SECRET);
  expect(identity).toMatchObject({ userId: 1, email });
  expect(identity.exp - identity.iat).toBe(3600);
  expect(pool.query.mock.calls[0][1]).toEqual([email]);
});

test.each([{}, { email }, { email: false, password }])(
  "login rejects missing fields %j",
  async (body) => {
    await request(app).post("/login").send(body).expect(400);
    expect(pool.query).not.toHaveBeenCalled();
  },
);

test("login rejects unknown users and wrong passwords without issuing a token", async () => {
  const unknown = await request(app)
    .post("/login")
    .send({ email, password })
    .expect(401);
  expect(unknown.body.token).toBeUndefined();
  pool.query.mockResolvedValueOnce({
    rows: [{ id: 1, email, password_hash: await bcrypt.hash("different", 4) }],
  });
  await request(app).post("/login").send({ email, password }).expect(401);
  pool.query.mockRejectedValueOnce(new Error("offline"));
  await request(app).post("/login").send({ email, password }).expect(500);
});

test("dashboard rejects missing, invalid and expired tokens", async () => {
  await request(app).get("/dashboard").expect(401);
  await request(app)
    .get("/dashboard")
    .set("Authorization", "Bearer invalid")
    .expect(401);
  const expired = jwt.sign({ email }, process.env.TOKEN_SECRET, {
    expiresIn: -1,
  });
  await request(app)
    .get("/dashboard")
    .set("Authorization", `Bearer ${expired}`)
    .expect(401);
});

test("dashboard returns the token's identity", async () => {
  const response = await request(app)
    .get("/dashboard")
    .set("Authorization", authorize())
    .expect(200);
  expect(response.body.email).toBe(email);
});

test("recipient lookup allows authenticated users and the configured internal service", async () => {
  pool.query.mockResolvedValue({ rowCount: 1 });
  const response = await request(app)
    .get("/users/exists")
    .query({ email: " BOB@example.test " })
    .set("Authorization", authorize())
    .expect(200);
  expect(response.body).toEqual({ exists: true, email: "bob@example.test" });
  expect(pool.query.mock.calls[0][1]).toEqual(["bob@example.test"]);
  await request(app)
    .get("/users/exists?email=bob@example.test")
    .set("x-internal-api-key", process.env.INTERNAL_API_KEY)
    .expect(200);
});

test("recipient lookup rejects missing identity and invalid internal keys", async () => {
  await request(app).get("/users/exists?email=bob@example.test").expect(401);
  await request(app)
    .get("/users/exists?email=bob@example.test")
    .set("x-internal-api-key", "wrong")
    .expect(401);
  await request(app)
    .get("/users/exists?email=bob@example.test")
    .set("x-internal-api-key", "wrong")
    .set("Authorization", authorize())
    .expect(200);
});

test("an unconfigured internal key does not bypass JWT authentication", async () => {
  const key = process.env.INTERNAL_API_KEY;
  delete process.env.INTERNAL_API_KEY;
  try {
    await request(app)
      .get("/users/exists?email=bob@example.test")
      .set("x-internal-api-key", key)
      .expect(401);
  } finally {
    process.env.INTERNAL_API_KEY = key;
  }
});

test("recipient lookup validates input, reports missing users and handles database failure", async () => {
  await request(app)
    .get("/users/exists")
    .set("Authorization", authorize())
    .expect(400);
  const response = await request(app)
    .get("/users/exists?email=bob@example.test")
    .set("Authorization", authorize())
    .expect(200);
  expect(response.body.exists).toBe(false);
  pool.query.mockRejectedValueOnce(new Error("offline"));
  await request(app)
    .get("/users/exists?email=bob@example.test")
    .set("Authorization", authorize())
    .expect(500);
});
