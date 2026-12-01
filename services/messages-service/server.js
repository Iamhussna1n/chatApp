require("dotenv").config();
const app = require("./app");
const { initDB, pool } = require("./db");
const PORT = process.env.PORT || 4002;

async function startWithRetry(retries = 10, delayMs = 2000) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await initDB();
      return app.listen(PORT, "0.0.0.0", () => {
        console.log(`Messages service listening on port ${PORT}`);
      });
    } catch (error) {
      console.error(
        `Messages DB connection attempt ${attempt}/${retries} failed:`,
        error.message,
      );
      if (attempt === retries) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

if (require.main === module) {
  startWithRetry().catch(async () => {
    await pool.end();
    process.exitCode = 1;
  });
}

module.exports = { startWithRetry };
