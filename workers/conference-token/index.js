// Deployment refresh: use the current JaaS key and ticket/admission checks.
const APP_ID = "vpaas-magic-cookie-ee96786fd1504606ac1ac525946ec8ec";
const API_KEY_ID = APP_ID + "/65228e";
const CEO_EMAIL = "agchu30@gmail.com";
const PROJECT = "gen-lang-client-0229422047";
const DATABASE = "ai-studio-android-gideongl-02f056c4-827b-41d4-a86b-025033c197d6";
const FIREBASE_API_KEY = "AIzaSyB0a7H56jjzJIjXzk1NB0crM9TFbPHQPWA";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Content-Type": "application/json"
};
const response = (status, data) => new Response(JSON.stringify(data), {status, headers:CORS});
async function fetchWithTimeout(url, options, label) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try { return await fetch(url, {...options, signal:controller.signal}); }
  catch (error) {
    if (error.name === "AbortError") throw new Error(label + " timed out after 12 seconds. Check the Worker network request and Firebase service availability.");
    throw new Error(label + " network request failed: " + (error.message || "unknown network error"));
  } finally { clearTimeout(timer); }
}
const equal = (field, value) => ({fieldFilter:{field:{fieldPath:field},op:"EQUAL",value:{stringValue:value}}});
const value = (fields, name) => fields[name]?.stringValue || "";
const truth = (fields, name) => fields[name]?.booleanValue === true;
function base64url(bytes) {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");
}
function derLength(length) {
  if (length < 128) return Uint8Array.of(length);
  const bytes = [];
  while (length > 0) { bytes.unshift(length & 255); length >>>= 8; }
  return Uint8Array.of(0x80 | bytes.length, ...bytes);
}
function der(tag, content) {
  const body = content instanceof Uint8Array ? content : new Uint8Array(content);
  const length = derLength(body.length);
  const out = new Uint8Array(1 + length.length + body.length);
  out[0] = tag; out.set(length, 1); out.set(body, 1 + length.length);
  return out;
}
function concatBytes(...parts) {
  const size = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(size); let offset = 0;
  for (const part of parts) { out.set(part, offset); offset += part.length; }
  return out;
}
function privateKeyBytes(pem) {
  let normalized = String(pem || "").replace(/^\uFEFF/, "").trim();
  if ((normalized.startsWith('"') && normalized.endsWith('"')) ||
      (normalized.startsWith("'") && normalized.endsWith("'"))) {
    normalized = normalized.slice(1, -1).trim();
  }
  // Accept both real PEM line breaks and secrets stored with escaped \\n sequences.
  normalized = normalized.replace(/\\r\\n/g, "\n").replace(/\\n/g, "\n")
    .replace(/\\r/g, "\n").replace(/\\r\n?/g, "\n").trim();
  const isPkcs1 = normalized.startsWith("-----BEGIN RSA PRIVATE KEY-----");
  const isPkcs8 = normalized.startsWith("-----BEGIN PRIVATE KEY-----");
  if (!isPkcs1 && !isPkcs8) {
    throw new Error("JAAS_PRIVATE_KEY must be a complete PEM private key with BEGIN/END PRIVATE KEY lines.");
  }
  const label = isPkcs1 ? "RSA PRIVATE KEY" : "PRIVATE KEY";
  const pemMatch = normalized.match(new RegExp("^-----BEGIN " + label + "-----([\\s\\S]+?)-----END " + label + "-----$"));
  if (!pemMatch) {
    throw new Error("JAAS_PRIVATE_KEY has missing or mismatched PEM BEGIN/END lines.");
  }
  const clean = pemMatch[1].replace(/\s/g, "");
  if (!clean || !/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) {
    throw new Error("JAAS_PRIVATE_KEY contains invalid Base64. Store the complete private-key PEM.");
  }
  let raw;
  try { raw = Uint8Array.from(atob(clean), c => c.charCodeAt(0)); }
  catch (_) { throw new Error("JAAS_PRIVATE_KEY contains invalid Base64. Store the complete private-key PEM, including its BEGIN and END lines."); }
  if (raw.length < 128) throw new Error("JAAS_PRIVATE_KEY is incomplete or too short.");
  if (isPkcs1) {
    // WebCrypto imports PKCS#8; wrap an RSA PKCS#1 DER key in the PKCS#8 structure.
    const rsaEncryptionOid = Uint8Array.of(0x30,0x0d,0x06,0x09,0x2a,0x86,0x48,0x86,0xf7,0x0d,0x01,0x01,0x01,0x05,0x00);
    const privateKeyOctets = der(0x04, raw);
    return der(0x30, concatBytes(Uint8Array.of(0x02,0x01,0x00), rsaEncryptionOid, privateKeyOctets));
  }
  return raw;
}
async function createJwt(room, user, moderator, pem) {
  const key = await crypto.subtle.importKey("pkcs8", privateKeyBytes(pem),
    {name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"}, false, ["sign"]);
  const now = Math.floor(Date.now()/1000);
  const header = base64url(new TextEncoder().encode(JSON.stringify({alg:"RS256",typ:"JWT",kid:API_KEY_ID})));
  const payload = base64url(new TextEncoder().encode(JSON.stringify({
    aud:"jitsi",iss:"chat",sub:APP_ID,room,nbf:now-5,exp:now+3600,
    context:{user:{id:user.localId,name:user.displayName||user.email,email:user.email,moderator},
      features:{recording:false,livestreaming:false,transcription:false,"outbound-call":false}}
  })));
  const input = header+"."+payload;
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,new TextEncoder().encode(input));
  return input+"."+base64url(signature);
}
async function lookupUser(idToken, apiKey) {
  const result = await fetchWithTimeout("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key="+encodeURIComponent(apiKey), {
    method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({idToken})
  });
  if (!result.ok) throw new Error("Google sign-in could not be verified. Sign out and sign in again.");
  const data = await result.json();
  if (!data.users?.[0]) throw new Error("The signed-in account was not found.");
  return data.users[0];
}
async function queryDocuments(idToken, collection, filters) {
  const where = filters.length === 1 ? filters[0] : {compositeFilter:{op:"AND",filters}};
  const url = "https://firestore.googleapis.com/v1/projects/"+PROJECT+"/databases/"+DATABASE+"/documents:runQuery";
  const result = await fetchWithTimeout(url, {
    method:"POST",
    headers:{Authorization:"Bearer "+idToken,"Content-Type":"application/json"},
    body:JSON.stringify({structuredQuery:{from:[{collectionId:collection}],where,limit:10}})
  });
  if (!result.ok) throw new Error("Could not verify conference access records. Check Firestore access and indexes.");
  return (await result.json()).filter(row=>row.document).map(row=>row.document.fields||{});
}
export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null,{status:204,headers:CORS});
    if (request.method !== "POST") return response(405,{error:"POST required"});
    try {
      const authorization = request.headers.get("Authorization") || "";
      const idToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
      if (!idToken) return response(401,{error:"Sign in before joining a conference."});
      const body = await request.json();
      const room = String(body.room || "").trim();
      if (!/^[A-Za-z0-9_-]{4,100}$/.test(room)) return response(400,{error:"A valid conference room is required."});
      const privateKey = env.JAAS_PRIVATE_KEY || env.JITSI_PRIVATE_KEY;
      if (!privateKey) throw new Error("Conference signing service is not configured. Add JAAS_PRIVATE_KEY or JITSI_PRIVATE_KEY as a Worker secret.");
      const user = await lookupUser(idToken,env.FIREBASE_API_KEY || FIREBASE_API_KEY);
      const email = (user.email||"").toLowerCase();
      const isCeo = email === CEO_EMAIL && user.emailVerified === true;
      const moderator = body.role === "moderator";
      if (moderator && !isCeo) return response(403,{error:"Only the verified CEO account can host."});
      if (!isCeo) {
        let ticketRoom = room;
        const groups = await queryDocuments(idToken,"breakoutGroups",[equal("roomName",room)]);
        if (groups.length) {
          if (!truth(groups[0],"active") || !value(groups[0],"parentRoom")) return response(403,{error:"This breakout room is closed or invalid."});
          ticketRoom = value(groups[0],"parentRoom");
        }
        const tickets = await queryDocuments(idToken,"conferenceRegistrations",[
          equal("userId",user.localId),equal("meetingRoom",ticketRoom),equal("ticketStatus","ISSUED")
        ]);
        const ticketValid = tickets.some(ticket =>
          (value(ticket,"ticketType")==="FREE" && value(ticket,"paymentStatus")==="NOT_REQUIRED") ||
          (value(ticket,"ticketType")==="PAID" && value(ticket,"paymentStatus")==="PAYMENT_VERIFIED")
        );
        if (!ticketValid) return response(403,{error:"An approved ticket for this conference is required."});
        const admissions = await queryDocuments(idToken,"conferenceAdmissionRequests",[
          equal("parentRoom",ticketRoom),equal("userId",user.localId),equal("status","ADMITTED")
        ]);
        if (!admissions.length) return response(403,{error:"The host must admit you before a meeting token can be issued."});
      }
      const token = await createJwt(room,user,moderator,privateKey);
      return response(200,{token,appId:APP_ID,room,moderator});
    } catch (error) {
      return response(500,{error:error.message||"Secure conference token service failed."});
    }
  }
};
