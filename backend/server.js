const express = require("express"); // I use express to build the API server.
const mongoose = require("mongoose"); // I use mongoose to connect to MongoDB.
const cors = require("cors"); // I use cors so the React frontend can talk to this backend.
const bcrypt = require("bcryptjs"); // I use bcrypt to protect passwords.
require("dotenv").config(); // I load secret settings from the .env file.

const playerRoutes = require("./routes/playerRoutes"); // I load all player-related routes.
const authRoutes = require("./routes/authRoutes"); // I load login/register routes.
const attendanceRoutes = require("./routes/attendanceRoutes"); // I load attendance routes.
const User = require("./models/User"); // I load the user model so I can create the admin login.

const app = express(); // I create the express app.

app.use(cors()); // I allow frontend requests during development.
app.use(express.json()); // I let the server read JSON request bodies.

app.get("/", (req, res) => {
  res.send("Smart Kiosk API is running"); // I keep a simple test route to prove the backend is alive.
});

app.use("/api/auth", authRoutes); // I mount auth routes under /api/auth.
app.use("/api/players", playerRoutes); // I mount player routes under /api/players.
app.use("/api/attendance", attendanceRoutes); // I mount attendance routes under /api/attendance.

// I create a default admin user if one does not already exist.
const createAdminUser = async () => {
  try {
    const existingUser = await User.findOne({ email: "admin@test.com" }); // I check if admin already exists.

    if (!existingUser) {
      const hashedPassword = await bcrypt.hash("123456", 10); // I turn the password into a safe version before saving it.

      const adminUser = new User({
        name: "Admin",
        email: "admin@test.com",
        password: hashedPassword,
      });

      await adminUser.save(); // I save the admin user to MongoDB.
      console.log("Admin user created");
    } else {
      console.log("Admin user already exists");
    }
  } catch (error) {
    console.log("Error creating admin:", error.message);
  }
};

mongoose
  .connect(process.env.MONGO_URI)
  .then(async () => {
    console.log("MongoDB connected"); // I confirm the database connection worked.
    await createAdminUser(); // I create the admin user after MongoDB is ready.
  })
  .catch((error) => console.log("MongoDB error:", error.message)); // I show database errors clearly.

const PORT = process.env.PORT || 5000; // I use the env port or fallback to 5000.

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`); // I confirm the server is running.
});