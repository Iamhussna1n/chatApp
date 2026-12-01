jest.mock("../db", () => ({ initDB: jest.fn(), pool: { end: jest.fn() } }));
jest.mock("../app", () => ({ listen: jest.fn() }));
const { initDB } = require("../db");
const app = require("../app");
const { startWithRetry } = require("../server");
beforeEach(() => {
  initDB.mockReset().mockResolvedValue();
  app.listen.mockImplementation((_port, _host, callback) => {
    callback();
    return "listening-server";
  });
});

test("listens after initializing the database", async () => {
  expect(await startWithRetry()).toBe("listening-server");
  expect(initDB).toHaveBeenCalledTimes(1);
  expect(app.listen).toHaveBeenCalledWith(
    expect.anything(),
    "0.0.0.0",
    expect.any(Function),
  );
});
test("recovers from a transient database error", async () => {
  initDB.mockRejectedValueOnce(new Error("connection refused"));
  expect(await startWithRetry(2, 0)).toBe("listening-server");
  expect(initDB).toHaveBeenCalledTimes(2);
});
test("rejects permanently unavailable storage without listening", async () => {
  initDB.mockRejectedValue(new Error("offline"));
  await expect(startWithRetry(2, 0)).rejects.toThrow("offline");
  expect(app.listen).not.toHaveBeenCalled();
});
