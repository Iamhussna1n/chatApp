const request = require("supertest");
const jwt = require("jsonwebtoken");
const { randomBytes } = require("node:crypto");
jest.mock("../db", () => ({ pool: { query: jest.fn() } }));
jest.mock("resend", () => ({ Resend: jest.fn() }));
const { pool } = require("../db");
const { Resend } = require("resend");
const app = require("../app");
const sender = "alice@example.test";
const recipient = "bob@example.test";
const originalFetch = global.fetch;
let sendEmail;
const authorized = (route) =>
  request(app)
    .post(route)
    .set(
      "Authorization",
      `Bearer ${jwt.sign({ email: sender }, process.env.TOKEN_SECRET)}`,
    );

beforeEach(() => {
  pool.query.mockReset().mockResolvedValue({ rows: [], rowCount: 0 });
  global.fetch = jest
    .fn()
    .mockResolvedValue({ ok: true, json: async () => ({ exists: true }) });
  process.env.AUTH_SERVICE_URL = "http://auth.test:4001/";
  delete process.env.RESEND_API_KEY;
  delete process.env.RESEND_FROM_EMAIL;
  sendEmail = jest
    .fn()
    .mockResolvedValue({ data: { id: "email-1" }, error: null });
  Resend.mockImplementation(() => ({ emails: { send: sendEmail } }));
});
afterAll(() => {
  global.fetch = originalFetch;
});

test("readiness queries PostgreSQL and reports unavailable storage", async () => {
  await request(app)
    .get("/health")
    .expect(200, { status: "ok", service: "messages-service" });
  expect(pool.query).toHaveBeenCalledWith("SELECT 1");
  pool.query.mockRejectedValueOnce(new Error("offline"));
  await request(app).get("/health").expect(503);
});

test.each(["/list", "/send", "/email"])(
  "%s requires a valid JWT",
  async (route) => {
    await request(app).post(route).send({}).expect(401);
    await request(app)
      .post(route)
      .set("Authorization", "Bearer invalid")
      .send({})
      .expect(401);
    const expired = jwt.sign({ email: sender }, process.env.TOKEN_SECRET, {
      expiresIn: -1,
    });
    await request(app)
      .post(route)
      .set("Authorization", `Bearer ${expired}`)
      .send({})
      .expect(401);
    expect(pool.query).not.toHaveBeenCalled();
  },
);

test("history queries only the authenticated user's conversation with the selected recipient", async () => {
  const rows = [
    { id: 1, userEmail: sender, recipientEmail: recipient, message: "hello" },
  ];
  pool.query.mockResolvedValueOnce({ rows });
  const result = await authorized("/list")
    .send({
      userEmail: "spoofed@example.test",
      recipientEmail: " BOB@example.test ",
    })
    .expect(200);
  expect(result.body).toEqual(rows);
  expect(pool.query.mock.calls[0][1]).toEqual([sender, recipient]);
  expect(pool.query.mock.calls[0][0]).toContain("ORDER BY created_at ASC");
  expect(global.fetch).toHaveBeenCalledWith(
    "http://auth.test:4001/users/exists?email=bob%40example.test",
    expect.objectContaining({
      headers: { "x-internal-api-key": process.env.INTERNAL_API_KEY },
    }),
  );
});

test("history accepts the original recipient field spelling", async () => {
  await authorized("/list").send({ recepientEmail: recipient }).expect(200);
  expect(pool.query.mock.calls[0][1]).toEqual([sender, recipient]);
});

test.each([{}, { recipientEmail: 123 }, { recipientEmail: " " }])(
  "history rejects an empty recipient %j",
  async (body) => {
    await authorized("/list").send(body).expect(400);
    expect(pool.query).not.toHaveBeenCalled();
  },
);

test("history handles unknown recipients and database failures", async () => {
  global.fetch.mockResolvedValueOnce({
    ok: true,
    json: async () => ({ exists: false }),
  });
  await authorized("/list").send({ recipientEmail: recipient }).expect(404);
  pool.query.mockRejectedValueOnce(new Error("offline"));
  await authorized("/list").send({ recipientEmail: recipient }).expect(500);
});

test("recipient verification failures do not execute message queries", async () => {
  global.fetch.mockResolvedValueOnce({ ok: false, status: 503 });
  await authorized("/list").send({ recipientEmail: recipient }).expect(500);
  expect(pool.query).not.toHaveBeenCalled();
  global.fetch.mockRejectedValueOnce(new Error("auth offline"));
  await authorized("/send")
    .send({ recipientEmail: recipient, message: "hello" })
    .expect(500);
});

test("recipient verification has safe default URL and missing internal-key behavior", async () => {
  const key = process.env.INTERNAL_API_KEY;
  delete process.env.AUTH_SERVICE_URL;
  delete process.env.INTERNAL_API_KEY;
  try {
    await authorized("/list").send({ recipientEmail: recipient }).expect(200);
    expect(global.fetch).toHaveBeenCalledWith(
      "http://localhost:4001/users/exists?email=bob%40example.test",
      expect.objectContaining({ headers: { "x-internal-api-key": "" } }),
    );
  } finally {
    process.env.INTERNAL_API_KEY = key;
  }
});

test("sending trims the message and uses the JWT sender instead of a supplied identity", async () => {
  const row = {
    id: 9,
    userEmail: sender,
    recipientEmail: recipient,
    message: "hello",
  };
  pool.query.mockResolvedValueOnce({ rows: [row] });
  const result = await authorized("/send")
    .send({
      userEmail: "attacker@example.test",
      recipientEmail: " BOB@example.test ",
      message: " hello ",
    })
    .expect(201);
  expect(result.body.data).toEqual(row);
  expect(pool.query.mock.calls[0][1]).toEqual([sender, recipient, "hello"]);
  expect(pool.query.mock.calls[0][0]).toContain("VALUES ($1, $2, $3)");
});

test("sending supports the original recipient spelling", async () => {
  pool.query.mockResolvedValueOnce({ rows: [{ id: 1 }] });
  await authorized("/send")
    .send({ recepientEmail: recipient, message: "hello" })
    .expect(201);
});

test.each([
  {},
  { recipientEmail: recipient },
  { recipientEmail: recipient, message: 12 },
  { recipientEmail: recipient, message: " " },
  { message: "hello" },
])("sending rejects incomplete content %j", async (body) => {
  await authorized("/send").send(body).expect(400);
  expect(pool.query).not.toHaveBeenCalled();
});

test("sending refuses unknown recipients and handles storage errors", async () => {
  global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({}) });
  await authorized("/send")
    .send({ recipientEmail: recipient, message: "hello" })
    .expect(404);
  pool.query.mockRejectedValueOnce(new Error("offline"));
  await authorized("/send")
    .send({ recipientEmail: recipient, message: "hello" })
    .expect(500);
});

test("email escapes HTML and sends only through the mocked provider", async () => {
  process.env.RESEND_API_KEY = randomBytes(16).toString("hex");
  process.env.RESEND_FROM_EMAIL = "Test <test@example.test>";
  await authorized("/email")
    .send({
      recipient: " BOB@example.test ",
      context: '<script>"O\'Reilly" & more</script>',
    })
    .expect(200);
  expect(sendEmail).toHaveBeenCalledWith({
    from: "Test <test@example.test>",
    to: [recipient],
    subject: `Email from ${sender}`,
    html: "<strong>&lt;script&gt;&quot;O&#39;Reilly&quot; &amp; more&lt;/script&gt;</strong>",
  });
});

test.each([undefined, " ", 12])(
  "email uses the default notification context for %j",
  async (context) => {
    process.env.RESEND_API_KEY = randomBytes(16).toString("hex");
    await authorized("/email")
      .send({ recepient: recipient, context })
      .expect(200);
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        html: `<strong>You have a new message from ${sender}</strong>`,
        from: "Hassnain <ourchatapp@hassnainsaleem.me>",
      }),
    );
  },
);

test("email rejects missing recipients, missing users and unconfigured email", async () => {
  await authorized("/email").send({}).expect(400);
  global.fetch.mockResolvedValueOnce({
    ok: true,
    json: async () => ({ exists: false }),
  });
  await authorized("/email").send({ recipient }).expect(404);
  await authorized("/email").send({ recipient }).expect(500);
  expect(sendEmail).not.toHaveBeenCalled();
});

test("email handles provider rejections and network errors", async () => {
  process.env.RESEND_API_KEY = randomBytes(16).toString("hex");
  sendEmail.mockResolvedValueOnce({
    data: null,
    error: { message: "provider rejected" },
  });
  await authorized("/email").send({ recipient }).expect(400);
  sendEmail.mockRejectedValueOnce(new Error("network error"));
  await authorized("/email").send({ recipient }).expect(500);
});
