const mongoose = require("mongoose"); // I use mongoose to shape attendance records.

// I define what an attendance record should look like.
const attendanceSchema = new mongoose.Schema({
  playerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Player",
    required: true,
  }, // I store which player checked in.

  nfcId: {
    type: String,
    required: true,
  }, // I store the NFC ID used (this must match Player.nfcId).

  session: {
    type: String,
    required: true,
  }, // I store which session this attendance belongs to.

  date: {
    type: String,
    required: true,
  }, // I store the day separately so I can stop duplicate check-ins on the same day.

  timestamp: {
    type: Date,
    default: Date.now,
  }, // I store the exact time of check-in.
});

// I export the Attendance model so routes can use it.
module.exports = mongoose.model("Attendance", attendanceSchema);