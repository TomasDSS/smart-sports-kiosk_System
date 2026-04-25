const express = require("express"); // I use express so I can create route links.
const Attendance = require("../models/Attendance"); // I load the attendance model.
const Player = require("../models/Player"); // I load the player model.

const router = express.Router(); // I create a mini route system for attendance.

// This route marks attendance when an NFC card or tag is scanned.
router.post("/scan", async (req, res) => {
  try {
    const { nfcId, session } = req.body; // I take the NFC ID and session name from the request.

    if (!nfcId || !session) {
      return res.status(400).json({
        message: "NFC ID and session are required",
      }); // I stop early if the scan data is missing.
    }

    const today = new Date().toISOString().split("T")[0]; // I get today's date in a simple YYYY-MM-DD format.

    const player = await Player.findOne({ nfcId }); // I look for a player with this NFC ID.

    if (!player) {
      return res.status(404).json({
        message: "Player not found",
      }); // I stop if no player has this NFC ID.
    }

    const alreadyCheckedIn = await Attendance.findOne({
      playerId: player._id,
      session,
      date: today,
    }); // I check if this player is already marked in for this session today.

    if (alreadyCheckedIn) {
      return res.status(409).json({
        message: `${player.fullName} is already checked in for this session`,
        player,
        attendance: alreadyCheckedIn,
      }); // I stop duplicate check-ins so the register stays clean.
    }

    const attendance = new Attendance({
      playerId: player._id,
      nfcId,
      session,
      date: today,
    }); // I prepare the new attendance record.

    await attendance.save(); // I save the attendance record to MongoDB.

    player.attendanceHistory.push({
      method: "NFC",
      notes: `Checked in for ${session}`,
    }); // I also save a quick history note inside the player profile.

    await player.save(); // I save the updated player profile.

    res.status(201).json({
      message: `${player.fullName} checked in successfully`,
      player,
      attendance,
    }); // I send back the success message and saved data.
  } catch (error) {
    res.status(500).json({
      message: "Attendance error",
      error: error.message,
    }); // I show the error clearly if something goes wrong.
  }
});

// This route gives the frontend a recent attendance list for the dashboard.
router.get("/", async (req, res) => {
  try {
    const attendance = await Attendance.find()
      .populate("playerId", "fullName dateOfBirth parentName")
      .sort({ timestamp: -1 })
      .limit(30); // I get the newest 30 attendance records first.

    res.json(attendance); // I send the attendance list back to the frontend.
  } catch (error) {
    res.status(500).json({
      message: "Could not load attendance records",
      error: error.message,
    }); // I show a clear error if loading fails.
  }
});

module.exports = router; // I export the router for server.js.