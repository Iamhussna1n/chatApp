jest.mock("pg", () => ({ Pool: jest.fn() }));
const { Pool } = require("pg");

test("database initialization uses environment configuration and parameterized schema creation", async () => {
  const query = jest.fn().mockResolvedValue({ rows: [] });
  Pool.mockImplementation(() => ({ query }));
  process.env.PGPORT = "5432";
  jest.resetModules();
  jest.doMock("pg", () => ({ Pool }));
  const { initDB } = require("../db");
  await initDB();
  expect(Pool).toHaveBeenCalledWith(expect.objectContaining({ port: 5432 }));
  expect(query).toHaveBeenCalledWith(
    expect.stringContaining("CREATE TABLE IF NOT EXISTS users"),
  );
  query.mockRejectedValueOnce(new Error("database unavailable"));
  await expect(initDB()).rejects.toThrow("database unavailable");
  delete process.env.PGPORT;
});

test("database leaves connection defaults to pg when PGPORT is absent", () => {
  delete process.env.PGPORT;
  jest.resetModules();
  jest.doMock("pg", () => ({ Pool }));
  require("../db");
  expect(Pool).toHaveBeenLastCalledWith(
    expect.objectContaining({ port: undefined }),
  );
});
