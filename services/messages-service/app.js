const express = require("express");
const cors = require("cors");
const messageRoutes = require("./routes/messageRoutes");

const app = express();
// Same-origin calls need no CORS headers. Only origins named in
// ALLOWED_ORIGINS may call this API cross-origin; empty means none.
const allowedOrigins = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
app.use(cors({ origin: allowedOrigins.length > 0 ? allowedOrigins : false }));
app.disable("x-powered-by");
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use("/", messageRoutes);

module.exports = app;
