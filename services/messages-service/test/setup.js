const { randomBytes } = require("node:crypto");
process.env.TOKEN_SECRET = randomBytes(32).toString("hex");
process.env.INTERNAL_API_KEY = randomBytes(32).toString("hex");

beforeEach(() => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());
