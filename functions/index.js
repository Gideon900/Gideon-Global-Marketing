const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {defineSecret} = require("firebase-functions/params");
const admin = require("firebase-admin");
const {getFirestore} = require("firebase-admin/firestore");
const jwt = require("jsonwebtoken");

admin.initializeApp();
const db = getFirestore(admin.app(), "ai-studio-android-gideongl-02f056c4-827b-41d4-a86b-025033c197d6");
const jaasPrivateKey = defineSecret("JAAS_PRIVATE_KEY");

const APP_ID = "vpaas-magic-cookie-ee96786fd1504606ac1ac525946ec8ec";
const API_KEY_ID = "vpaas-magic-cookie-ee96786fd1504606ac1ac525946ec8ec/65228e";
const CEO_EMAIL = "agchu30@gmail.com";

exports.createJaasToken = onCall(
  { region: "us-central1", secrets: [jaasPrivateKey], enforceAppCheck: false },
  async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Sign in before joining a conference.");
    const uid = request.auth.uid;
    const userRecord = await admin.auth().getUser(uid);
    const email = (userRecord.email || "").toLowerCase();
    const isCeo = email === CEO_EMAIL && userRecord.emailVerified === true;

    const room = String(request.data?.room || "").trim();
    if (!/^[A-Za-z0-9_-]{4,100}$/.test(room)) {
      throw new HttpsError("invalid-argument", "A valid conference room name is required.");
    }

    const role = request.data?.role === "moderator" && isCeo ? "moderator" : "participant";
    if (role === "moderator" && !isCeo) {
      throw new HttpsError("permission-denied", "Only the verified CEO account can host conferences.");
    }

    if (!isCeo) {
      // Resolve an active breakout room on the server. Never trust a parent-room
      // value supplied by the browser when checking the attendee's ticket.
      let ticketRoom = room;
      const breakout = await db.collection("breakoutGroups")
        .where("roomName", "==", room).limit(1).get();
      if (!breakout.empty) {
        const group = breakout.docs[0].data();
        if (group.active !== true || typeof group.parentRoom !== "string") {
          throw new HttpsError("permission-denied", "This breakout room is closed or invalid.");
        }
        ticketRoom = group.parentRoom;
      }

      const tickets = await db.collection("conferenceRegistrations")
        .where("userId", "==", uid)
        .where("meetingRoom", "==", ticketRoom)
        .where("ticketStatus", "==", "ISSUED")
        .get();
      const allowed = tickets.docs.some((doc) => {
        const t = doc.data();
        return (t.ticketType === "FREE" && t.paymentStatus === "NOT_REQUIRED") ||
          (t.ticketType === "PAID" && t.paymentStatus === "PAYMENT_VERIFIED");
      });
      if (!allowed) {
        throw new HttpsError("permission-denied", "An approved ticket for this conference is required.");
      }

      // Enforce host admission on the server as well as in the browser UI.
      const admission = await db.collection("conferenceAdmissionRequests")
        .where("parentRoom", "==", ticketRoom)
        .where("userId", "==", uid)
        .where("status", "==", "ADMITTED")
        .limit(1).get();
      if (admission.empty) {
        throw new HttpsError("permission-denied", "The host must admit you before your meeting token can be issued.");
      }
    }

    const now = Math.floor(Date.now() / 1000);
    const payload = {
      aud: "jitsi",
      iss: "chat",
      sub: APP_ID,
      room,
      nbf: now - 5,
      exp: now + 60 * 60,
      context: {
        user: {
          id: uid,
          name: userRecord.displayName || email,
          email,
          moderator: role === "moderator"
        },
        features: {
          recording: false,
          livestreaming: false,
          transcription: false,
          "outbound-call": false
        }
      }
    };

    let privateKey = jaasPrivateKey.value();
    if (!privateKey) {
      throw new HttpsError("failed-precondition", "JaaS signing key is not configured. The JAAS_PRIVATE_KEY secret must be deployed.");
    }
    privateKey = privateKey.replace(/\\n/g, "\n").trim();
    let signingKey;
    try {
      signingKey = require("node:crypto").createPrivateKey(privateKey);
      if (signingKey.asymmetricKeyType !== "rsa") {
        throw new Error("The configured JaaS key is not an RSA private key.");
      }
    } catch (keyError) {
      console.error("GGM JaaS private-key validation failed:", keyError.message);
      throw new HttpsError("failed-precondition", "The JaaS signing key is invalid. Recheck the JAAS_PRIVATE_KEY GitHub secret against the JaaS private .pk key.");
    }
    let token;
    try {
      token = jwt.sign(payload, signingKey, {
        algorithm: "RS256",
        keyid: API_KEY_ID,
        header: { typ: "JWT" }
      });
    } catch (signError) {
      console.error("GGM JaaS token signing failed:", signError.message);
      throw new HttpsError("internal", "The JaaS token could not be signed. Check the JaaS API Key ID and RSA private key pairing.");
    }
    return { token, appId: APP_ID, room, moderator: role === "moderator" };
  }
);
