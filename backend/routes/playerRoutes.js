const express = require("express"); // I use express to create API routes.
const crypto = require("crypto"); // I use crypto for proper unique IDs.
const Player = require("../models/Player"); // I load the Player model.
const AuditLog = require("../models/AuditLog"); // I load audit logs for traceability.
const { sendSms } = require("../utils/smsService"); // I load my SMS helper.
const { auth, authorize } = require("../middleware/auth"); // I use login and role protection.

const router = express.Router(); // I create a mini router for player routes.

function getActor(req) {
  return {
    actorName: req.user?.name || "Public Kiosk",
    actorRole: req.user?.role || "kiosk",
    actorId: req.user?.id ? String(req.user.id) : "",
  }; // I work out who triggered the action.
}

async function createAuditLog(req, logData) {
  try {
    await AuditLog.create({ ...getActor(req), ...logData }); // I save the audit record.
  } catch (error) {
    console.log("Audit log failed:", error.message); // I do not let audit failure crash the app.
  }
}

function refreshSmartPlayerData(player) {
  const attendanceCount = player.attendanceHistory?.length || 0; // I count attendance records.
  const balance = Number(player.balance || 0); // I make sure balance is treated as a number.
  const alerts = []; // I rebuild alerts from scratch.

  let score = 50 + Math.min(attendanceCount * 8, 35); // I reward attendance but keep it controlled.
  if (balance < 0) score -= 10; // Negative balance adds concern.
  if (player.safeguardingFlag) score -= 15; // Safeguarding flag adds caution.
  score = Math.max(0, Math.min(100, score)); // I keep score between 0 and 100.

  player.engagementScore = score; // I save the score.

  if (score >= 75) player.engagementStatus = "High"; // Strong score.
  else if (score < 45) player.engagementStatus = "At Risk"; // Low score.
  else player.engagementStatus = "Stable"; // Middle score.

  if (player.engagementStatus === "High") {
    player.lastSmartSummary = "Player is showing strong engagement based on attendance and account indicators.";
  } else if (player.engagementStatus === "At Risk") {
    player.lastSmartSummary = "Player may need follow-up due to attendance, payment or safeguarding indicators.";
  } else {
    player.lastSmartSummary = "Player engagement is currently stable.";
  } // I store a readable explanation.

  if (player.engagementStatus === "At Risk") {
    alerts.push({ type: "Attendance", level: "High", message: "Engagement score suggests follow-up may be needed." });
  } // I add engagement alert.

  if (balance < 0) {
    alerts.push({ type: "Payment", level: balance <= -5 ? "High" : "Medium", message: `Balance is negative (£${balance}).` });
  } // I add payment alert.

  if (player.safeguardingFlag) {
    alerts.push({ type: "Safeguarding", level: "High", message: "Safeguarding flag is active. Admin review may be required." });
  } // I add safeguarding alert.

  if (alerts.length === 0) {
    alerts.push({ type: "General", level: "Low", message: "No major alerts at this time." });
  } // I keep alerts useful even when nothing is wrong.

  player.smartAlerts = alerts; // I save alerts.
}

async function sendCheckInSms(req, player, method) {
  const phone = player.parentPhone || player.phoneNumber; // I choose the best parent phone number available.

  const smsResult = await sendSms(
    phone,
    `Smart Sports Kiosk: ${player.fullName} has checked in successfully using ${method}.`
  ); // I send a parent check-in SMS if Twilio is configured.

  await createAuditLog(req, {
    action: smsResult.sent ? "SMS_SENT" : "SMS_SKIPPED_OR_FAILED",
    targetPlayerId: String(player._id),
    targetPlayerName: player.fullName,
    method: "SMS",
    outcome: smsResult.sent ? "Success" : smsResult.skipped ? "Blocked" : "Failed",
    message: smsResult.sent ? "Parent SMS notification sent." : smsResult.reason,
    metadata: smsResult,
  }); // I log whether SMS worked, skipped, or failed.
}

async function checkInPlayer(req, player, method, notes) {
  player.attendanceHistory.push({
    method,
    notes,
    checkInTime: new Date(),
  }); // I add attendance.

  refreshSmartPlayerData(player); // I refresh score and alerts.
  const updatedPlayer = await player.save(); // I save the player.

  await createAuditLog(req, {
    action: `${method.toUpperCase().replaceAll(" ", "_")}_CHECK_IN`,
    targetPlayerId: String(player._id),
    targetPlayerName: player.fullName,
    method,
    outcome: "Success",
    message: `${method} check-in completed.`,
  }); // I log check-in.

  await sendCheckInSms(req, updatedPlayer, method); // I try SMS after check-in, but it will not break the system.

  return updatedPlayer; // I return updated player.
}

router.post("/", auth, authorize(["admin"]), async (req, res) => {
  try {
    const player = new Player({
      ...req.body,
      qrCodeId: req.body.qrCodeId || crypto.randomUUID(),
      faceProfileId: req.body.faceProfileId || crypto.randomUUID(),
      dataConsent: req.body.dataConsent || false,
      nfcConsent: req.body.nfcConsent || false,
      faceConsent: req.body.faceConsent || false,
      consentTimestamp: req.body.dataConsent ? new Date() : null,
    }); // I create player with IDs and consent.

    refreshSmartPlayerData(player); // I create smart fields.
    const savedPlayer = await player.save(); // I save player.

    await createAuditLog(req, {
      action: "PLAYER_CREATED",
      targetPlayerId: String(savedPlayer._id),
      targetPlayerName: savedPlayer.fullName,
      outcome: "Success",
      message: "Player profile created by admin.",
      metadata: {
        dataConsent: savedPlayer.dataConsent,
        nfcConsent: savedPlayer.nfcConsent,
        faceConsent: savedPlayer.faceConsent,
      },
    }); // I log player creation.

    res.status(201).json(savedPlayer); // I return saved player.
  } catch (error) {
    await createAuditLog(req, {
      action: "PLAYER_CREATE_FAILED",
      outcome: "Failed",
      message: "Player creation failed.",
      metadata: { error: error.message },
    }); // I log create failure.

    res.status(500).json({ message: "Error creating player", error: error.message }); // I return error.
  }
});

router.get("/", auth, authorize(["admin", "staff"]), async (req, res) => {
  try {
    const players = await Player.find().sort({ createdAt: -1 }); // I load players.
    res.json(players); // I return players.
  } catch (error) {
    res.status(500).json({ message: "Error fetching players", error: error.message }); // I return error.
  }
});

router.put("/:id", auth, authorize(["admin"]), async (req, res) => {
  try {
    const player = await Player.findById(req.params.id); // I find player to edit.

    if (!player) {
      return res.status(404).json({ message: "Player not found" }); // I stop if missing.
    }

    const before = {
      fullName: player.fullName,
      parentPhone: player.parentPhone,
      nfcId: player.nfcId,
      balance: player.balance,
    }; // I save key old values for audit.

    Object.assign(player, req.body); // I apply admin edits.
    refreshSmartPlayerData(player); // I refresh smart fields.
    const updatedPlayer = await player.save(); // I save edits.

    await createAuditLog(req, {
      action: "PLAYER_UPDATED",
      targetPlayerId: String(updatedPlayer._id),
      targetPlayerName: updatedPlayer.fullName,
      outcome: "Success",
      message: "Player profile updated by admin.",
      metadata: { before, after: req.body },
    }); // I log edit.

    res.json({ message: "Player updated successfully", player: updatedPlayer }); // I return updated player.
  } catch (error) {
    await createAuditLog(req, {
      action: "PLAYER_UPDATE_FAILED",
      outcome: "Failed",
      message: "Player update failed.",
      metadata: { error: error.message },
    }); // I log failed edit.

    res.status(500).json({ message: "Player update failed", error: error.message }); // I return error.
  }
});

router.delete("/:id", auth, authorize(["admin"]), async (req, res) => {
  try {
    const player = await Player.findById(req.params.id); // I find player first for audit.

    if (!player) {
      return res.status(404).json({ message: "Player not found" }); // I stop if missing.
    }

    await Player.findByIdAndDelete(req.params.id); // I delete player.

    await createAuditLog(req, {
      action: "PLAYER_DELETED",
      targetPlayerId: String(player._id),
      targetPlayerName: player.fullName,
      outcome: "Success",
      message: "Player profile deleted by admin.",
    }); // I log deletion.

    res.json({ message: "Player deleted successfully" }); // I confirm deletion.
  } catch (error) {
    await createAuditLog(req, {
      action: "PLAYER_DELETE_FAILED",
      outcome: "Failed",
      message: "Player deletion failed.",
      metadata: { error: error.message },
    }); // I log failed deletion.

    res.status(500).json({ message: "Player deletion failed", error: error.message }); // I return error.
  }
});

router.put("/:id/consent", auth, authorize(["admin"]), async (req, res) => {
  try {
    const { dataConsent, nfcConsent, faceConsent } = req.body; // I collect consent fields.
    const player = await Player.findById(req.params.id); // I find player.

    if (!player) {
      return res.status(404).json({ message: "Player not found" }); // I stop if missing.
    }

    const before = {
      dataConsent: player.dataConsent,
      nfcConsent: player.nfcConsent,
      faceConsent: player.faceConsent,
    }; // I save old consent.

    if (typeof dataConsent === "boolean") player.dataConsent = dataConsent; // I update data consent.
    if (typeof nfcConsent === "boolean") player.nfcConsent = nfcConsent; // I update NFC consent.
    if (typeof faceConsent === "boolean") player.faceConsent = faceConsent; // I update face consent.
    player.consentTimestamp = new Date(); // I timestamp consent change.

    refreshSmartPlayerData(player); // I refresh alerts.
    const updatedPlayer = await player.save(); // I save.

    await createAuditLog(req, {
      action: "CONSENT_UPDATED",
      targetPlayerId: String(player._id),
      targetPlayerName: player.fullName,
      outcome: "Success",
      message: "Consent settings updated by admin.",
      metadata: {
        before,
        after: {
          dataConsent: updatedPlayer.dataConsent,
          nfcConsent: updatedPlayer.nfcConsent,
          faceConsent: updatedPlayer.faceConsent,
        },
      },
    }); // I log consent change.

    res.json({ message: "Consent updated successfully", player: updatedPlayer }); // I return player.
  } catch (error) {
    await createAuditLog(req, {
      action: "CONSENT_UPDATE_FAILED",
      outcome: "Failed",
      message: "Consent update failed.",
      metadata: { error: error.message },
    }); // I log failure.

    res.status(500).json({ message: "Consent update failed", error: error.message }); // I return error.
  }
});

router.post("/check-in/nfc", async (req, res) => {
  try {
    const { nfcId } = req.body; // I collect NFC ID.
    const player = await Player.findOne({ nfcId }); // I find player.

    if (!player) {
      await createAuditLog(req, {
        action: "NFC_CHECK_IN_FAILED",
        method: "NFC",
        outcome: "Failed",
        message: "No player found with this NFC ID.",
        metadata: { nfcId },
      }); // I log failed lookup.

      return res.status(404).json({ message: "No player found with this NFC ID" }); // I return no match.
    }

    if (!player.nfcConsent) {
      await createAuditLog(req, {
        action: "NFC_CHECK_IN_BLOCKED",
        targetPlayerId: String(player._id),
        targetPlayerName: player.fullName,
        method: "NFC",
        outcome: "Blocked",
        message: "NFC check-in blocked because parental consent was not given.",
      }); // I log consent block.

      return res.status(403).json({ message: "NFC check-in blocked: parental consent not given" }); // I enforce consent.
    }

    const updatedPlayer = await checkInPlayer(req, player, "NFC", "Checked in using NFC tap"); // I check in.

    res.json({
      message: "NFC check-in successful",
      player: { fullName: updatedPlayer.fullName, engagementStatus: updatedPlayer.engagementStatus },
    }); // I return safe response.
  } catch (error) {
    res.status(500).json({ message: "NFC check-in failed", error: error.message }); // I return error.
  }
});

router.post("/check-in/face", async (req, res) => {
  try {
    const { playerId } = req.body; // I collect confirmed player ID.
    const player = await Player.findById(playerId); // I find player.

    if (!player) {
      await createAuditLog(req, {
        action: "FACE_CHECK_IN_FAILED",
        method: "Face ID",
        outcome: "Failed",
        message: "Face ID failed because player was not found.",
        metadata: { playerId },
      }); // I log no player.

      return res.status(404).json({ message: "Player not found" }); // I return missing.
    }

    if (!player.faceConsent) {
      await createAuditLog(req, {
        action: "FACE_CHECK_IN_BLOCKED",
        targetPlayerId: String(player._id),
        targetPlayerName: player.fullName,
        method: "Face ID",
        outcome: "Blocked",
        message: "Face ID check-in blocked because parental consent was not given.",
      }); // I log block.

      return res.status(403).json({ message: "Face ID check-in blocked: parental consent not given" }); // I enforce consent.
    }

    const updatedPlayer = await checkInPlayer(req, player, "Face ID", "Checked in using assisted Face ID prototype"); // I check in.

    res.json({
      message: "Face ID check-in successful",
      player: { fullName: updatedPlayer.fullName, engagementStatus: updatedPlayer.engagementStatus },
    }); // I return safe response.
  } catch (error) {
    res.status(500).json({ message: "Face ID check-in failed", error: error.message }); // I return error.
  }
});

router.post("/check-in/qr", async (req, res) => {
  try {
    const { qrCodeId } = req.body; // I collect QR ID.
    const player = await Player.findOne({ qrCodeId }); // I find player.

    if (!player) {
      await createAuditLog(req, {
        action: "QR_CHECK_IN_FAILED",
        method: "QR",
        outcome: "Failed",
        message: "No player found for this QR code.",
        metadata: { qrCodeId },
      }); // I log failed QR.

      return res.status(404).json({ message: "No player found for this QR code" }); // I return no match.
    }

    const updatedPlayer = await checkInPlayer(req, player, "QR", "Checked in using QR code"); // I check in.

    res.json({
      message: "QR check-in successful",
      player: { fullName: updatedPlayer.fullName, engagementStatus: updatedPlayer.engagementStatus },
    }); // I return safe response.
  } catch (error) {
    res.status(500).json({ message: "QR check-in failed", error: error.message }); // I return error.
  }
});

router.get("/audit/logs", auth, authorize(["admin"]), async (req, res) => {
  try {
    const logs = await AuditLog.find().sort({ createdAt: -1 }).limit(100); // I get recent logs.
    res.json(logs); // I return logs.
  } catch (error) {
    res.status(500).json({ message: "Failed to load audit logs", error: error.message }); // I return error.
  }
});

module.exports = router; // I export routes.