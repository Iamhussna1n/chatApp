jest.mock("pg", () => ({ Pool: jest.fn() }));
const { Pool } = require("pg");

test("initialization creates both the message table and conversation index", async () => {
  const query = jest.fn().mockResolvedValue({ rows: [] });
  Pool.mockImplementation(() => ({ query }));
  process.env.PGPORT = "5433";
  jest.resetModules();
  jest.doMock("pg", () => ({ Pool }));
  const { initDB } = require("../db");
  await initDB();
  expect(Pool).toHaveBeenCalledWith(expect.objectContaining({ port: 5433 }));
  expect(query).toHaveBeenNthCalledWith(
    1,
    expect.stringContaining("CREATE TABLE IF NOT EXISTS messages"),
  );
  expect(query).toHaveBeenNthCalledWith(
    2,
    expect.stringContaining(
      "CREATE INDEX IF NOT EXISTS idx_messages_conversation",
    ),
  );
  query.mockRejectedValueOnce(new Error("database unavailable"));
  await expect(initDB()).rejects.toThrow("database unavailable");
  delete process.env.PGPORT;
});

test("database leaves the default port to pg", () => {
  delete process.env.PGPORT;
  jest.resetModules();
  jest.doMock("pg", () => ({ Pool }));
  require("../db");
  expect(Pool).toHaveBeenLastCalledWith(
    expect.objectContaining({ port: undefined }),
  );
});
