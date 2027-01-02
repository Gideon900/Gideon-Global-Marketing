const CEO_EMAIL = "agchu30@gmail.com";
const PROJECT = "gen-lang-client-0229422047";
const DATABASE = "ai-studio-android-gideongl-02f056c4-827b-41d4-a86b-025033c197d6";
const FIREBASE_API_KEY = "AIzaSyB0a7H56jjzJIjXzk1NB0crM9TFbPHQPWA";
const DAILY_DOMAIN = "gideonglobal.daily.co";
const JAAS_APP_ID = "vpaas-magic-cookie-ee96786fd1504606ac1ac525946ec8ec";
const JAAS_API_KEY_ID = "vpaas-magic-cookie-ee96786fd1504606ac1ac525946ec8ec/65228e";
const SITE_ORIGIN = "https://gideon900.github.io";
const CORS = {
  "Access-Control-Allow-Origin": SITE_ORIGIN,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store"
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

function reply(status, data) {
  return new Response(JSON.stringify(data), { status, headers: CORS });
}

async function request(url, options, label, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    throw new HttpError(502, label + " failed: " +
      (error.name === "AbortError" ? "request timed out" : error.message));
  } finally {
    clearTimeout(timer);
  }
}

const eq = (field, value) => ({
  fieldFilter: {
    field: { fieldPath: field },
    op: "EQUAL",
    value: { stringValue: String(value) }
  }
});
const str = (fields, name) => fields[name]?.stringValue || "";
const bool = (fields, name) => fields[name]?.booleanValue === true;

async function userFromToken(idToken) {
  const response = await request(
    "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + FIREBASE_API_KEY,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken })
    },
    "Google sign-in verification"
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.users?.[0]) {
    throw new HttpError(401, "Google sign-in could not be verified. Sign out and sign in again.");
  }
  return data.users[0];
}

async function queryDocuments(idToken, collectionName, filters) {
  const where = filters.length === 1
    ? filters[0]
    : { compositeFilter: { op: "AND", filters } };
  const url = "https://firestore.googleapis.com/v1/projects/" + PROJECT +
    "/databases/" + encodeURIComponent(DATABASE) + "/documents:runQuery";
  const response = await request(url, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + idToken,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: collectionName }],
        where,
        limit: 20
      }
    })
  }, "Firestore conference access check");
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data.error?.message || "Firestore denied the conference access check.";
    throw new HttpError(response.status === 401 ? 401 : response.status === 403 ? 403 : 503, message);
  }
  return (Array.isArray(data) ? data : [])
    .filter(item => item.document)
    .map(item => item.document.fields || {});
}

function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function pemBytes(pem) {
  // Normalise PEM, escaped PEM and URL-safe/unpadded base64 before decoding.
  let clean = String(pem || "").trim().replace(/^["']|["']$/g, "")
    .replace(/\\r\\n|\\n|\\r/g, "")
    .replace(/-----BEGIN [^-]+-----/g, "")
    .replace(/-----END [^-]+-----/g, "")
    .replace(/\s/g, "")
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  clean = clean.replace(/=+$/g, "");
  if (!clean || !/^[A-Za-z0-9+/]+$/.test(clean) || clean.length % 4 === 1) {
    throw new HttpError(503, "The JaaS private-key secret is not valid PEM/base64. Re-enter the complete RSA private key, including its BEGIN and END lines, as the JITSI_PRIVATE_KEY Worker secret.");
  }
  clean += "=".repeat((4 - (clean.length % 4)) % 4);
  let binary;
  try {
    binary = atob(clean);
  } catch {
    throw new HttpError(503, "The JaaS private-key secret could not be decoded. Re-enter the complete RSA private key as the JITSI_PRIVATE_KEY Worker secret.");
  }
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}

function derLength(length) {
  if (length < 128) return Uint8Array.of(length);
  const bytes = [];
  while (length > 0) { bytes.unshift(length & 255); length >>>= 8; }
  return Uint8Array.of(0x80 | bytes.length, ...bytes);
}

function der(tag, value) {
  const length = derLength(value.length);
  const out = new Uint8Array(1 + length.length + value.length);
  out[0] = tag; out.set(length, 1); out.set(value, 1 + length.length);
  return out;
}

function pkcs8Bytes(pem) {
  const raw = pemBytes(pem);
  if (/-----BEGIN PRIVATE KEY-----/.test(pem)) return raw;
  if (!/-----BEGIN RSA PRIVATE KEY-----/.test(pem)) {
    throw new Error("The JaaS private key must be a PKCS#8 or PKCS#1 RSA PEM key.");
  }
  const algorithm = Uint8Array.of(0x30,0x0d,0x06,0x09,0x2a,0x86,0x48,0x86,0xf7,0x0d,0x01,0x01,0x01,0x05,0x00);
  const version = Uint8Array.of(0x02,0x01,0x00);
  const octets = der(0x04, raw);
  const body = new Uint8Array(version.length + algorithm.length + octets.length);
  body.set(version); body.set(algorithm, version.length); body.set(octets, version.length + algorithm.length);
  return der(0x30, body);
}

async function createJaasToken(user, email, room, moderator, env) {
  const privatePem = env.JITSI_PRIVATE_KEY || env.JAAS_PRIVATE_KEY;
  if (!privatePem) throw new HttpError(503, "Cloudflare is missing JITSI_PRIVATE_KEY or JAAS_PRIVATE_KEY. Add the existing JaaS RSA private key as a Worker secret.");
  const keyBytes = pkcs8Bytes(privatePem);
  let key;
  try {
    key = await crypto.subtle.importKey("pkcs8", keyBytes, {
      name: "RSASSA-PKCS1-v1_5", hash: "SHA-256"
    }, false, ["sign"]);
  } catch (error) {
    console.error("JaaS RSA key import failed:", error.message);
    throw new HttpError(503, "The Cloudflare JaaS private key could not be imported. Check that the secret contains the matching RSA private .pk key.");
  }
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT", kid: JAAS_API_KEY_ID };
  const payload = {
    aud: "jitsi", iss: "chat", sub: JAAS_APP_ID, room,
    nbf: now - 5, exp: now + 3600,
    context: {
      user: {
        id: String(user.localId).slice(0, 36),
        name: String(user.displayName || email || "GGM attendee").slice(0, 80),
        email,
        moderator: moderator === true
      },
      features: {
        recording: false, livestreaming: false, transcription: false,
        "outbound-call": false
      }
    }
  };
  const encode = value => base64Url(new TextEncoder().encode(JSON.stringify(value)));
  const signingInput = encode(header) + "." + encode(payload);
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(signingInput)
  );
  return {
    token: signingInput + "." + base64Url(new Uint8Array(signature)),
    appId: JAAS_APP_ID,
    room,
    moderator: moderator === true,
    provider: "jaas"
  };
}

async function daily(path, apiKey, method = "GET", body) {
  const response = await request("https://api.daily.co/v1" + path, {
    method,
    headers: {
      Authorization: "Bearer " + apiKey,
      "Content-Type": "application/json"
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  }, "Daily video service");
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data.info || data.error || data.message || ("Daily API HTTP " + response.status);
    const status = response.status === 401 || response.status === 403
      ? 502
      : response.status === 404 ? 404
      : response.status === 429 ? 503
      : response.status >= 500 ? 502
      : 502;
    throw new HttpError(status, "Daily service: " + message);
  }
  return data;
}

async function ensureDailyRoom(room, apiKey) {
  try {
    return await daily("/rooms/" + encodeURIComponent(room), apiKey);
  } catch (error) {
    if (error.status !== 404) throw error;
  }

  try {
    return await daily("/rooms", apiKey, "POST", {
      name: room,
      privacy: "private",
      properties: {
        exp: Math.floor(Date.now() / 1000) + 28800,
        enable_chat: true,
        enable_screenshare: true,
        start_video_off: true,
        start_audio_off: true
      }
    });
  } catch (error) {
    // A simultaneous host/participant request may have created this room.
    if (error.message.includes("already exists") || error.message.includes("Room name is already in use")) {
      return await daily("/rooms/" + encodeURIComponent(room), apiKey);
    }
    throw error;
  }
}

export default {
  async fetch(request, env) {
    // Public, read-only diagnostic: confirms the deployed Worker is reachable
    // without exposing credentials or creating a meeting.
    if (request.method === "GET") {
      const origin = request.headers.get("Origin");
      if (origin && origin !== SITE_ORIGIN) return reply(403, { error: "This website is not authorised to use the conference service." });
      return reply(200, {
        service: "Gideon Global Marketing Daily conference token service",
        status: "online",
        dailyApiKeyConfigured: Boolean(env.DAILY_API_KEY),
        firebaseProject: PROJECT,
        databaseConfigured: Boolean(DATABASE),
        timestamp: new Date().toISOString()
      });
    }
    if (request.method === "OPTIONS") {
      const origin = request.headers.get("Origin");
      if (origin && origin !== SITE_ORIGIN) return new Response(null, { status: 403, headers: CORS });
      return new Response(null, { status: 204, headers: CORS });
    }
    if (request.method !== "POST") return reply(405, { error: "POST required." });

    const origin = request.headers.get("Origin");
    if (origin && origin !== SITE_ORIGIN) return reply(403, { error: "This website is not authorised to use the conference service." });

    try {
      const authorization = request.headers.get("Authorization") || "";
      const idToken = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
      if (!idToken) throw new HttpError(401, "Sign in with Google before opening or joining a conference.");

      let body;
      try { body = await request.json(); }
      catch { throw new HttpError(400, "The conference request must contain valid JSON."); }

      const room = String(body.room || "").trim();
      if (!/^[A-Za-z0-9_-]{4,100}$/.test(room)) {
        throw new HttpError(400, "A valid conference room name is required.");
      }

      const user = await userFromToken(idToken);
      const email = String(user.email || "").toLowerCase();
      const isCeo = email === CEO_EMAIL && user.emailVerified === true;
      const isModerator = body.role === "moderator";

      if (isModerator && !isCeo) {
        throw new HttpError(403, "Only the verified CEO Google account can host conferences.");
      }

      let parentRoom = room;
      if (!isCeo) {
        const groups = await queryDocuments(idToken, "breakoutGroups", [eq("roomName", room)]);
        if (groups.length) {
          if (!bool(groups[0], "active") || !str(groups[0], "parentRoom")) {
            throw new HttpError(403, "This breakout room is closed or invalid.");
          }
          parentRoom = str(groups[0], "parentRoom");
        }

        const tickets = await queryDocuments(idToken, "conferenceRegistrations", [
          eq("userId", user.localId),
          eq("meetingRoom", parentRoom),
          eq("ticketStatus", "ISSUED")
        ]);
        const hasValidTicket = tickets.some(ticket =>
          (str(ticket, "ticketType") === "FREE" && str(ticket, "paymentStatus") === "NOT_REQUIRED") ||
          (str(ticket, "ticketType") === "PAID" && str(ticket, "paymentStatus") === "PAYMENT_VERIFIED")
        );
        if (!hasValidTicket) {
          throw new HttpError(403, "No valid issued ticket was found for this conference room. Check that the ticket's meeting room matches the host's room.");
        }

        const admissions = await queryDocuments(idToken, "conferenceAdmissionRequests", [
          eq("parentRoom", parentRoom),
          eq("userId", user.localId),
          eq("status", "ADMITTED")
        ]);
        if (!admissions.length) {
          throw new HttpError(403, "Your ticket is valid, but the host has not admitted you yet. Ask the host to approve your waiting-room request.");
        }
      }

      const provider = String(body.provider || "jaas").toLowerCase();
      if (provider === "jaas" || provider === "jitsi") {
        const meeting = await createJaasToken(user, email, room, isCeo, env);
        return reply(200, meeting);
      }
      if (provider !== "daily") throw new HttpError(400, "Unsupported conference provider.");
      if (!env.DAILY_API_KEY) throw new HttpError(503, "Cloudflare Worker secret DAILY_API_KEY is missing.");
      const roomData = await ensureDailyRoom(room, env.DAILY_API_KEY);
      const tokenData = await daily("/meeting-tokens", env.DAILY_API_KEY, "POST", {
        properties: {
          room_name: room,
          is_owner: isCeo,
          user_name: String(user.displayName || email || "GGM attendee").slice(0, 80),
          user_id: String(user.localId).slice(0, 36),
          exp: Math.floor(Date.now() / 1000) + 3600,
          eject_at_token_exp: true,
          enable_screenshare: true
        }
      });
      if (!tokenData.token) throw new HttpError(502, "Daily did not return a meeting token. Check the Daily API account and key.");
      return reply(200, {
        token: tokenData.token, room,
        url: roomData.url || ("https://" + DAILY_DOMAIN + "/" + room),
        domain: DAILY_DOMAIN, moderator: isCeo, provider: "daily"
      });
    } catch (error) {
      const status = Number.isInteger(error.status) ? error.status : 500;
      console.error("GGM conference token error:", error.message);
      return reply(status, {
        error: error.message || "Daily conference token service failed."
      });
    }
  }
};