const jwt = require("jsonwebtoken");

function authenticateJWT(req, res, next) {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];

  if (!token) {
    return res.status(401).json({ message: "Missing authorization token" });
  }

  try {
    const decoded = jwt.verify(token, process.env.TOKEN_SECRET);
    req.user = decoded;
    return next();
  } catch (err) {
    return res.status(401).json({ message: "Invalid or expired token" });
  }
}

function authenticateUserOrInternal(req, res, next) {
  const internalKey = req.headers["x-internal-api-key"];
  if (
    process.env.INTERNAL_API_KEY &&
    internalKey &&
    internalKey === process.env.INTERNAL_API_KEY
  ) {
    return next();
  }
  return authenticateJWT(req, res, next);
}

module.exports = { authenticateJWT, authenticateUserOrInternal };
