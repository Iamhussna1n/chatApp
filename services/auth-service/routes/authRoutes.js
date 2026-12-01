const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { pool } = require("../db");
const {
  authenticateJWT,
  authenticateUserOrInternal,
} = require("../middleware/auth");

const router = express.Router();

function normalizeEmail(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

router.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    return res.status(200).json({ status: "ok", service: "auth-service" });
  } catch (error) {
    console.error("Healthcheck failed:", error);
    return res.status(503).json({ status: "error", service: "auth-service" });
  }
});

router.post("/signup", async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    const password = req.body.password;

    if (!email || !password) {
      return res
        .status(400)
        .json({ message: "Email and password are required" });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    await pool.query(
      "INSERT INTO users (email, password_hash) VALUES ($1, $2)",
      [email, passwordHash],
    );

    return res.status(201).json({ message: "Signup successful" });
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({ message: "Email already registered" });
    }
    console.error("Signup error:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
});

router.post("/login", async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    const password = req.body.password;

    if (!email || !password) {
      return res
        .status(400)
        .json({ message: "Email and password are required" });
    }

    const result = await pool.query(
      "SELECT id, email, password_hash FROM users WHERE email = $1",
      [email],
    );
    const user = result.rows[0];

    if (!user) {
      return res.status(401).json({ message: "Wrong credentials" });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ message: "Wrong credentials" });
    }

    const token = jwt.sign(
      { userId: user.id, email: user.email },
      process.env.TOKEN_SECRET,
      { expiresIn: "1h" },
    );

    return res.status(200).json({
      token,
      email: user.email,
      message: "Successfully logged in",
    });
  } catch (error) {
    console.error("Login error:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
});

router.get("/dashboard", authenticateJWT, (req, res) => {
  return res.status(200).json({
    message: "Successful authentication",
    email: req.user.email,
  });
});

// Checks if a recipient email exists; callable by authenticated users or messages-service
router.get("/users/exists", authenticateUserOrInternal, async (req, res) => {
  try {
    const email = normalizeEmail(req.query.email);
    if (!email) {
      return res
        .status(400)
        .json({ exists: false, message: "Email is required" });
    }

    const result = await pool.query(
      "SELECT 1 FROM users WHERE email = $1 LIMIT 1",
      [email],
    );
    const exists = result.rowCount > 0;

    return res.status(200).json({ exists, email });
  } catch (error) {
    console.error("User exists check error:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
});

module.exports = router;
