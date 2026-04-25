const twilio = require("twilio"); // I use Twilio to send SMS messages when credentials are available.

const accountSid = process.env.TWILIO_ACCOUNT_SID; // I read the Twilio account ID from .env.
const authToken = process.env.TWILIO_AUTH_TOKEN; // I read the Twilio secret token from .env.
const fromNumber = process.env.TWILIO_PHONE_NUMBER; // I read the Twilio sending phone number from .env.

const smsReady = Boolean(accountSid && authToken && fromNumber); // I check if SMS is actually configured.

const client = smsReady ? twilio(accountSid, authToken) : null; // I only create a Twilio client if the setup exists.

async function sendSms(to, body) {
  if (!smsReady) {
    return {
      sent: false,
      skipped: true,
      reason: "Twilio SMS is not configured in .env.",
    }; // I skip SMS safely instead of breaking the whole check-in.
  }

  if (!to) {
    return {
      sent: false,
      skipped: true,
      reason: "No phone number was provided.",
    }; // I skip if there is no parent number.
  }

  try {
    const message = await client.messages.create({
      body,
      from: fromNumber,
      to,
    }); // I send the SMS through Twilio.

    return {
      sent: true,
      skipped: false,
      sid: message.sid,
    }; // I return success details for audit logs.
  } catch (error) {
    return {
      sent: false,
      skipped: false,
      reason: error.message,
    }; // I return the Twilio error without crashing the main system.
  }
}

module.exports = { sendSms }; // I export the SMS helper so routes can use it.