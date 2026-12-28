const env = require("../config/env");

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  })[character]);
}

function buildInviteUrl(inviteCode) {
  const base = (env.APP_BASE_URL || "http://localhost:5000").replace(/\/?$/, "/");
  return new URL("dashboard.html?invite=" + encodeURIComponent(inviteCode), base).toString();
}

async function sendTripInvitation({ to, recipientName, inviterName, tripName, inviteCode }) {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    const error = new Error("Email invitations are not configured. Set RESEND_API_KEY and EMAIL_FROM in backend/.env.");
    error.status = 503;
    throw error;
  }

  const inviteUrl = buildInviteUrl(inviteCode);
  const safeName = escapeHtml(recipientName);
  const safeInviter = escapeHtml(inviterName);
  const safeTrip = escapeHtml(tripName);

  let response;
  try {
    response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + env.RESEND_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [to],
        subject: inviterName + " invited you to " + tripName,
        html: `<p>Hi ${safeName},</p><p>${safeInviter} invited you to join the trip <strong>${safeTrip}</strong> on Tripsyc.</p><p><a href="${escapeHtml(inviteUrl)}">View the invitation and join the trip</a></p><p>Invite code: <strong>${escapeHtml(inviteCode)}</strong></p>`,
        text: `Hi ${recipientName},\n\n${inviterName} invited you to join the trip "${tripName}" on Tripsyc.\n\nOpen the invitation: ${inviteUrl}\nInvite code: ${inviteCode}`,
      }),
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    console.error("Invitation email request failed:", error.name || "NetworkError");
    const failure = new Error("The email provider could not be reached. Please try again.");
    failure.status = 502;
    throw failure;
  }

  if (!response.ok) {
    const errBody = await response.json().catch(() => ({}));
    const providerDetail = typeof errBody.message === "string" ? errBody.message.trim() : "";
    console.error("Resend rejected an invitation email (HTTP " + response.status + ").");
    let message;
    if (response.status === 401) {
      message = "The email provider rejected its API credentials. Check RESEND_API_KEY.";
    } else if (response.status === 403 && /only send testing emails|verify a domain/i.test(providerDetail)) {
      message = "Resend sandbox restriction: EMAIL_FROM uses an unverified sender (such as onboarding@resend.dev), which can only email your own Resend account address. Verify a custom domain in Resend and set EMAIL_FROM to an address on that domain to invite any recipient.";
    } else if (response.status === 403) {
      message = providerDetail
        ? "The email provider rejected the sender or recipient: " + providerDetail
        : "The email provider rejected its API credentials or sender configuration. Check RESEND_API_KEY and EMAIL_FROM.";
    } else if (providerDetail) {
      message = "The email provider could not accept this invitation: " + providerDetail;
    } else {
      message = "The email provider could not accept this invitation. Check the sender and recipient settings, then try again.";
    }
    const failure = new Error(message);
    failure.status = 502;
    throw failure;
  }

  const result = await response.json().catch(() => ({}));
  if (!result.id) {
    console.error("Resend returned success without an email id.");
    const failure = new Error("The email provider did not confirm acceptance. Please try again.");
    failure.status = 502;
    throw failure;
  }

  return { provider: "resend", id: result.id, inviteUrl };
}

module.exports = { sendTripInvitation, buildInviteUrl };
