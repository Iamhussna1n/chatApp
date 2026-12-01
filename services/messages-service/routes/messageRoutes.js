const express = require("express");
const { Resend } = require("resend");
const { pool } = require("../db");
const { authenticateJWT } = require("../middleware/auth");

const router = express.Router();

function normalizeEmail(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function verifyRecipientExists(email) {
  const authBaseUrl = (
    process.env.AUTH_SERVICE_URL || "http://localhost:4001"
  ).replace(/\/+$/, "");

  const response = await fetch(
    `${authBaseUrl}/users/exists?email=${encodeURIComponent(email)}`,
    {
      method: "GET",
      headers: {
        "x-internal-api-key": process.env.INTERNAL_API_KEY || "",
      },
    },
  );

  if (!response.ok) {
    throw new Error(`Auth service returned status ${response.status}`);
  }

  const data = await response.json();
  return Boolean(data.exists);
}

router.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    return res.status(200).json({ status: "ok", service: "messages-service" });
  } catch (error) {
    console.error("Healthcheck failed:", error);
    return res
      .status(503)
      .json({ status: "error", service: "messages-service" });
  }
});

// Fetch conversation history between logged-in user and recipient
router.post("/list", authenticateJWT, async (req, res) => {
  try {
    const userEmail = normalizeEmail(req.user.email);
    const recipientEmail = normalizeEmail(
      req.body.recipientEmail || req.body.recepientEmail,
    );

    if (!recipientEmail) {
      return res.status(400).json({ message: "Recipient email is required" });
    }

    const exists = await verifyRecipientExists(recipientEmail);
    if (!exists) {
      return res.status(404).json({ message: "Recipient user does not exist" });
    }

    const result = await pool.query(
      `SELECT id,
              sender_email AS "userEmail",
              recipient_email AS "recipientEmail",
              message,
              created_at AS "timeStamp"
       FROM messages
       WHERE (sender_email = $1 AND recipient_email = $2)
          OR (sender_email = $2 AND recipient_email = $1)
       ORDER BY created_at ASC`,
      [userEmail, recipientEmail],
    );

    return res.status(200).json(result.rows);
  } catch (error) {
    console.error("Fetch messages error:", error);
    return res.status(500).json({ message: "Failed to fetch messages" });
  }
});

// Send a chat message after verifying the recipient exists in auth-service
router.post("/send", authenticateJWT, async (req, res) => {
  try {
    const userEmail = normalizeEmail(req.user.email);
    const recipientEmail = normalizeEmail(
      req.body.recipientEmail || req.body.recepientEmail,
    );
    const message =
      typeof req.body.message === "string" ? req.body.message.trim() : "";

    if (!recipientEmail || !message) {
      return res
        .status(400)
        .json({ message: "Recipient email and message are required" });
    }

    const exists = await verifyRecipientExists(recipientEmail);
    if (!exists) {
      return res.status(404).json({ message: "Recipient user does not exist" });
    }

    const result = await pool.query(
      `INSERT INTO messages (sender_email, recipient_email, message)
       VALUES ($1, $2, $3)
       RETURNING id,
                 sender_email AS "userEmail",
                 recipient_email AS "recipientEmail",
                 message,
                 created_at AS "timeStamp"`,
      [userEmail, recipientEmail, message],
    );

    return res.status(201).json({
      message: "Message sent successfully",
      data: result.rows[0],
    });
  } catch (error) {
    console.error("Send message error:", error);
    return res.status(500).json({ message: "Failed to send message" });
  }
});

// Send email notification via Resend
router.post("/email", authenticateJWT, async (req, res) => {
  try {
    const senderEmail = normalizeEmail(req.user.email);
    const recipientEmail = normalizeEmail(
      req.body.recipient || req.body.recepient,
    );
    const context =
      typeof req.body.context === "string" && req.body.context.trim()
        ? req.body.context.trim()
        : `You have a new message from ${senderEmail}`;

    if (!recipientEmail) {
      return res.status(400).json({ message: "Recipient email is required" });
    }

    const exists = await verifyRecipientExists(recipientEmail);
    if (!exists) {
      return res.status(404).json({ message: "Recipient user does not exist" });
    }

    if (!process.env.RESEND_API_KEY) {
      return res
        .status(500)
        .json({ message: "Email service is not configured" });
    }

    const resend = new Resend(process.env.RESEND_API_KEY);
    const { data, error } = await resend.emails.send({
      from:
        process.env.RESEND_FROM_EMAIL ||
        "Hassnain <ourchatapp@hassnainsaleem.me>",
      to: [recipientEmail],
      subject: `Email from ${senderEmail}`,
      html: `<strong>${escapeHtml(context)}</strong>`,
    });

    if (error) {
      console.error("Resend error:", error);
      return res.status(400).json({ message: "Email failed" });
    }

    return res.status(200).json({ message: "Email sent successfully", data });
  } catch (error) {
    console.error("Send email error:", error);
    return res.status(500).json({ message: "Email failed" });
  }
});

module.exports = router;
