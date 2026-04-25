const express = require("express"); // I use express to create auth routes.
const bcrypt = require("bcryptjs"); // I use bcrypt to check hashed passwords.
const jwt = require("jsonwebtoken"); // I use JWT to create login tokens.
const User = require("../models/User"); // I load the user model.
const AuditLog = require("../models/AuditLog"); // I load audit logs, but safely.

const router = express.Router(); // I create the auth router.

async function safeAudit(logData) {
  try {
    await AuditLog.create(logData); // I try to save an audit log.
  } catch (error) {
    console.log("Audit log skipped:", error.message); // I never let audit logging break login.
  }
}

router.post("/register", async (req, res) => {
  try {
    const { name, email, password, role } = req.body; // I get account details.

    if (!name || !email || !password) {
      return res.status(400).json({ message: "Name, email and password are required." }); // I block missing data.
    }

    const existingUser = await User.findOne({ email }); // I check for duplicate email.

    if (existingUser) {
      return res.status(400).json({ message: "An account with this email already exists." }); // I block duplicate account.
    }

    const hashedPassword = await bcrypt.hash(password, 10); // I hash the password.

    const user = await User.create({
      name,
      email,
      password: hashedPassword,
      role: role || "staff",
    }); // I create the user.

    await safeAudit({
      action: "REGISTER_SUCCESS",
      actorName: user.name,
      actorRole: user.role,
      actorId: String(user._id),
      outcome: "Success",
      message: "User account created successfully.",
      metadata: { email: user.email },
    }); // I log register without risking the route.

    res.status(201).json({
      message: "User account created successfully.",
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    }); // I return safe user data.
  } catch (error) {
    console.log("Register error:", error.message); // I show real backend error.
    res.status(500).json({ message: "Failed to create user account.", error: error.message }); // I return useful error.
  }
});

router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body; // I get login details.

    if (!email || !password) {
      return res.status(400).json({ message: "Email and password are required." }); // I block empty login.
    }

    const user = await User.findOne({ email }); // I find the user.

    if (!user || !user.isActive) {
      return res.status(401).json({ message: "Invalid login details." }); // I keep this vague for security.
    }

    const passwordMatches = await bcrypt.compare(password, user.password); // I compare password with hash.

    if (!passwordMatches) {
      return res.status(401).json({ message: "Invalid login details." }); // I block wrong password.
    }

    const token = jwt.sign(
      {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
      process.env.JWT_SECRET,
      { expiresIn: "2h" }
    ); // I create a 2-hour token.

    await safeAudit({
      action: "LOGIN_SUCCESS",
      actorName: user.name,
      actorRole: user.role,
      actorId: String(user._id),
      outcome: "Success",
      message: "User logged in successfully.",
      metadata: { email: user.email },
    }); // I log login, but safely.

    res.json({
      message: "Login successful.",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    }); // I return token and user.
  } catch (error) {
    console.log("Login error:", error.message); // I show the real backend error.
    res.status(500).json({ message: "Login failed.", error: error.message }); // I return useful error.
  }
});

module.exports = router; // I export auth routes.