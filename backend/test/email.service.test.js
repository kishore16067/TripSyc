const test = require("node:test");
const assert = require("node:assert/strict");

process.env.RESEND_API_KEY = "test-key";
process.env.EMAIL_FROM = "Tripsyc <invites@example.test>";
process.env.APP_BASE_URL = "https://tripsyc.example.test";
const env = require("../src/config/env");
const { sendTripInvitation } = require("../src/services/email.service");

test("trip invitation is sent to the requested recipient and includes the join link", async () => {
  const originalFetch = global.fetch;
  let request;
  global.fetch = async (url, options) => {
    request = { url, options, body: JSON.parse(options.body) };
    return { ok: true, json: async () => ({ id: "email_test_123" }) };
  };
  try {
    const result = await sendTripInvitation({
      to: "friend@example.com",
      recipientName: "Friend",
      inviterName: "Trip Owner",
      tripName: "Summer break",
      inviteCode: "ABC-1234",
    });
    assert.deepEqual(result, {
      provider: "resend",
      id: "email_test_123",
      inviteUrl: "https://tripsyc.example.test/dashboard.html?invite=ABC-1234",
    });
    assert.equal(request.url, "https://api.resend.com/emails");
    assert.equal(request.options.headers.Authorization, "Bearer test-key");
    assert.deepEqual(request.body.to, ["friend@example.com"]);
    assert.match(request.body.html, /https:\/\/tripsyc\.example\.test\/dashboard\.html\?invite=ABC-1234/);
  } finally {
    global.fetch = originalFetch;
  }
});

test("trip invitation surfaces meaningful error when Resend rejects the request", async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => ({
    ok: false,
    status: 422,
    json: async () => ({ message: "The gmail.com domain is not verified." }),
  });
  try {
    await assert.rejects(
      sendTripInvitation({
        to: "friend@example.com",
        recipientName: "Friend",
        inviterName: "Owner",
        tripName: "Trip",
        inviteCode: "ABC-1234",
      }),
      { status: 502, message: /gmail\.com domain is not verified/ }
    );
  } finally {
    global.fetch = originalFetch;
  }
});

test("trip invitation surfaces clear guidance for Resend sandbox 403 restrictions", async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => ({
    ok: false,
    status: 403,
    json: async () => ({ message: "You can only send testing emails to your own email address." }),
  });
  try {
    await assert.rejects(
      sendTripInvitation({
        to: "otherperson@gmail.com",
        recipientName: "Friend",
        inviterName: "Owner",
        tripName: "Trip",
        inviteCode: "ABC-1234",
      }),
      { status: 502, message: /Resend sandbox restriction.*verify a custom domain/i }
    );
  } finally {
    global.fetch = originalFetch;
  }
});

test("trip invitation fails clearly when the email provider is not configured", async () => {
  const apiKey = env.RESEND_API_KEY;
  const from = env.EMAIL_FROM;
  env.RESEND_API_KEY = "";
  env.EMAIL_FROM = "";
  try {
    await assert.rejects(
      sendTripInvitation({
        to: "friend@example.com",
        recipientName: "Friend",
        inviterName: "Owner",
        tripName: "Trip",
        inviteCode: "ABC-1234",
      }),
      { status: 503, message: /RESEND_API_KEY and EMAIL_FROM/ }
    );
  } finally {
    env.RESEND_API_KEY = apiKey;
    env.EMAIL_FROM = from;
  }
});
