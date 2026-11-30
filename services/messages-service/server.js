require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { initDB } = require("./db");
const messageRoutes = require("./routes/messageRoutes");

const app = express();
const PORT = process.env.PORT || 4002;

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/", messageRoutes);

async function startWithRetry(retries = 10, delayMs = 2000) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await initDB();
      app.listen(PORT, "0.0.0.0", () => {
        console.log(`Messages service listening on port ${PORT}`);
      });
      return;
    } catch (error) {
      console.error(
        `Messages DB connection attempt ${attempt}/${retries} failed:`,
        error.message
      );
      if (attempt === retries) {
        process.exit(1);
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

startWithRetry();
