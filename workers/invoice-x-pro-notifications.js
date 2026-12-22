/**
 * Invoice X Pro Technology — Cloudflare Notifications Worker
 * Required secret: GOOGLE_SERVICE_ACCOUNT_JSON
 * Required vars: FIREBASE_PROJECT_ID, FIREBASE_API_KEY, ALLOWED_ORIGIN
 * Required secret: GOOGLE_SERVICE_ACCOUNT_JSON
 * Daily personalised MP4 videos are rendered by the GitHub Actions FFmpeg workflow and stored in Cloudinary.
 */
const JSON_HEADERS = { "content-type": "application/json; charset=utf-8" };
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging https://www.googleapis.com/auth/datastore";

export default {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(dispatchDailyVideoWorkflow(env).then(result => {
      console.log("Invoice X Pro daily video workflow dispatched", JSON.stringify(result));
    }).catch(error => console.error("Daily video workflow dispatch failed", error?.message || error)));
  },
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = env.ALLOWED_ORIGIN || "https://wisdomdigitalhub.github.io";
    const cors = {
      "Access-Control-Allow-Origin": origin === allowed ? origin : allowed,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin"
    };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const respond = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS, ...cors } });
    try {
      const url = new URL(request.url);
      if (url.pathname === "/health" && request.method === "GET") {
        return respond({ ok: true, service: "Invoice X Pro Notifications", project: env.FIREBASE_PROJECT_ID || "not-configured" });
      }
      if (!["/register-device", "/unregister-device", "/send-notification", "/admin/test", "/admin/broadcast", "/admin/email-test", "/admin/application-email", "/admin/send-applicant-message", "/admin/custom-email", "/marketing/rep/daily", "/admin/marketing/generate-daily"].includes(url.pathname)) {
        return respond({ error: "Not found" }, 404);
      }
      if (request.method !== "POST") return respond({ error: "Method not allowed" }, 405);
      const user = await authenticate(request, env);
      if (!user) return respond({ error: "Unauthenticated: valid Firebase ID token required" }, 401);
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== "object") return respond({ error: "Invalid JSON body" }, 400);
      const svc = await getServiceAccessToken(env);

      if (url.pathname === "/marketing/rep/daily") {
        const profile = await getUserProfileRecord(env, svc, user.uid);
        const isAcceptedRep=profile?.role==="rep" && profile?.status==="accepted";
        const teamMember=await firestoreGet(env,svc,`teamMembers/${user.uid}`);
        const isActiveTeamMember=profile?.role==="teamMember" && profile?.teamStatus==="active" && teamMember?.data?.status==="active";
        if (!isAcceptedRep && !isActiveTeamMember) return respond({ error: "Active representative or Website Team membership is required" }, 403);
        if (isActiveTeamMember) profile.accountCode=String(teamMember.data.referralCode||teamMember.data.accountCode||"").trim().toUpperCase();
        if (!profile.accountCode) return respond({ error: "Your personal referral code is not configured" }, 409);
        const campaign = await ensureRepDailyVideo(env, svc, user.uid, profile);
        return respond({ ok: true, campaign });
      }

      if (url.pathname === "/admin/marketing/generate-daily") {
        const profile = await getUserProfile(env, svc, user.uid);
        if (profile?.role !== "admin") return respond({ error: "Administrator access required" }, 403);

        // Keep this Worker invocation small. The GitHub Actions runner performs
        // the full Firestore scan, per-member lookups, video rendering and
        // Cloudinary uploads outside Cloudflare's per-invocation subrequest cap.
        const dispatch = await dispatchDailyVideoWorkflow(env);
        return respond({
          ok: true,
          providerConfigured: true,
          rendering: "github-actions-ffmpeg-cloudinary",
          dispatched: true,
          queued: true,
          workflow: dispatch,
          message: "Video generation has been queued. GitHub Actions will process all accepted representatives and active team members."
        });
      }

      if (url.pathname === "/register-device") {
        const token = String(body.token || "").trim();
        if (token.length < 40 || token.length > 4096) return respond({ error: "Invalid FCM token" }, 400);
        const profile = await getUserProfile(env, svc, user.uid);
        if (!profile) return respond({ error: "User profile not found" }, 403);
        const id = await sha256Hex(`${user.uid}:${token}`);
        await firestorePatch(env, svc, `userDevices/${id}`, {
          userId: user.uid, token, role: String(profile.role || "client"), enabled: true,
          platform: String(body.platform || "web").slice(0, 40), updatedAt: new Date().toISOString()
        });
        return respond({ ok: true, registered: true });
      }

      if (url.pathname === "/unregister-device") {
        const token = String(body.token || "").trim();
        if (!token) return respond({ error: "Token required" }, 400);
        const id = await sha256Hex(`${user.uid}:${token}`);
        await firestoreDelete(env, svc, `userDevices/${id}`);
        return respond({ ok: true, unregistered: true });
      }

      if (url.pathname === "/send-notification" || url.pathname === "/admin/test") {
        const target = url.pathname === "/admin/test" ? user.uid : String(body.userId || "");
        const title = String(body.title || "Invoice X Pro").slice(0, 120);
        const message = String(body.body || "").slice(0, 1000);
        if (!target || !message) return respond({ error: "userId and body are required" }, 400);
        const profile = await getUserProfile(env, svc, user.uid);
        const allowedTarget = target === user.uid || (profile?.role === "admin") || (profile?.role === "rep" && target === "ADMIN_BROADCAST");
        if (!allowedTarget) return respond({ error: "Not authorized to notify this recipient" }, 403);
        const devices = await findDevices(env, svc, target);
        const result = await sendToDevices(env, svc, devices, title, message, String(body.type || "info"));
        return respond({ ok: true, ...result });
      }

     
      if (url.pathname === "/admin/email-test") {
        const profile = await getUserProfile(env, svc, user.uid);
        if (profile?.role !== "admin") {
          return respond({ error: "Administrator access required" }, 403);
        }

        const recipient = String(body.to || "").trim().toLowerCase();

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient) || recipient.length > 254) {
          return respond({ error: "A valid test recipient email address is required in the 'to' field" }, 400);
        }

        if (!env.BREVO_API_KEY) {
          return respond({ error: "BREVO_API_KEY secret is not configured" }, 503);
        }

        const result = await sendBrevoTestEmail(env, recipient);

        return respond({
          ok: true,
          message: "Brevo accepted the test email request",
          messageId: result.messageId || null
        });
      }

      // ADMIN: SEND AN INDIVIDUAL APPLICANT EMAIL
      if (url.pathname === "/admin/application-email" || url.pathname === "/admin/send-applicant-message") {
        const profile = await getUserProfile(env, svc, user.uid);

        if (profile?.role !== "admin") {
          return respond({ error: "Administrator access required" }, 403);
        }

        const recipient = String(body.to || "").trim().toLowerCase();
        const subject = String(body.subject || "").trim();
        const message = String(body.text || "").trim();
        const stage = String(body.stage || "custom").trim().slice(0, 40);

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient) || recipient.length > 254) {
          return respond({ error: "A valid applicant email address is required" }, 400);
        }

        if (!subject || subject.length > 180) {
          return respond({ error: "Subject is required and must not exceed 180 characters" }, 400);
        }

        if (!message || message.length > 10000) {
          return respond({ error: "Message is required and must not exceed 10000 characters" }, 400);
        }

        if (!env.BREVO_API_KEY) {
          return respond({ error: "BREVO_API_KEY secret is not configured" }, 503);
        }

        try {
          const result = await sendBrevoEmail(
            env,
            recipient,
            subject,
            message
          );

          return respond({
            ok: true,
            status: "accepted",
            message: "Brevo accepted the applicant email request",
            stage,
            messageId: result.messageId || null
          });
        } catch (error) {
          console.error("Applicant email route failed:", error.message);

          return respond({
            error: "The applicant email could not be accepted by Brevo"
          }, 502);
        }
      }


      if (url.pathname === "/admin/custom-email") {
        const profile = await getUserProfile(env, svc, user.uid);
        if (profile?.role !== "admin") return respond({ error: "Administrator access required" }, 403);
        if (!env.BREVO_API_KEY) return respond({ error: "BREVO_API_KEY secret is not configured" }, 503);
        const list = v => Array.isArray(v) ? v.map(x => String(x || "").trim().toLowerCase()).filter(Boolean) : [];
        const to=list(body.to), cc=list(body.cc), bcc=list(body.bcc), all=[...to,...cc,...bcc];
        const valid=x=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)&&x.length<=254;
        if(!to.length||all.length>20||all.some(x=>!valid(x))||new Set(all).size!==all.length)return respond({error:"Provide valid, unique recipients (maximum 20 including CC/BCC)"},400);
        const subject=String(body.subject||"").trim().slice(0,180), html=String(body.html||""), text=String(body.text||"").trim();
        if(!subject||!text||text.length>30000||html.length>60000)return respond({error:"Subject and message are required; content is too large"},400);
        const raw=Array.isArray(body.attachments)?body.attachments:[];
        if(raw.length>5)return respond({error:"Maximum 5 attachments allowed"},400);
        let total=0;const attachments=[];
        for(const a of raw){const name=String(a?.name||"attachment").replace(/[^\w.\- ()]/g,"_").slice(0,120),content=String(a?.content||"");if(!name||!/^[A-Za-z0-9+/]*={0,2}$/.test(content)||!content)return respond({error:"Invalid attachment"},400);const bytes=Math.floor(content.length*3/4);if(bytes>5*1024*1024)return respond({error:"Each attachment must be 5 MB or smaller"},400);total+=bytes;if(total>9*1024*1024)return respond({error:"Combined attachments must be below 9 MB"},400);attachments.push({name,content});}
        try{const result=await sendBrevoCustomEmail(env,{to,cc,bcc,subject,html:sanitizeEmailHtml(html),text,attachments});return respond({ok:true,status:"accepted",messageId:result.messageId||null});}
        catch(error){console.error("Custom email failed",error?.message||error);return respond({error:"Brevo could not accept the custom email. Check sender, attachment types and account limits."},502);}
      }

      if (url.pathname === "/admin/broadcast") {
        const profile = await getUserProfile(env, svc, user.uid);
        if (profile?.role !== "admin") {
          return respond({ error: "Administrator access required" }, 403);
        }

        const title = String(body.title || "Invoice X Pro").slice(0, 120);
        const message = String(body.body || "").slice(0, 1000);
        const role = ["admin", "rep", "client"].includes(body.role) ? body.role : null;

        if (!message || !role) {
          return respond({ error: "A message and valid role are required" }, 400);
        }

        const devices = await findDevicesByRole(env, svc, role);
        const result = await sendToDevices(env, svc, devices, title, message, "broadcast");

        return respond({ ok: true, ...result });
      }

      return respond({ error: "Not found" }, 404);

    } catch (error) {
      console.error("Notification worker error", error?.stack || error);
      return respond({ error: "Notification service error", detail: String(error?.message || error).slice(0, 240) }, 500);
    }
  }
};

const IXP_MARKETING_BASE_URL = "https://wisdomdigitalhub.github.io/invoice-x-pro-technology-dashboard/";
const IXP_DAILY_CAMPAIGNS = [
  {id:"business-control",headline:"Your business deserves better management",script:"Stop losing time between invoices, receipts and customer records. Invoice X Pro brings essential business tools together so you can work smarter and look more professional.",cta:"Create your business account today. Use the referral code shown in this video."},
  {id:"professional-image",headline:"Make every transaction look professional",script:"A professional business experience builds trust. Create invoices and receipts, organize customer information and manage your business with Invoice X Pro.",cta:"Get started with Invoice X Pro. Register with my personal referral code."},
  {id:"small-business",headline:"Small business. Smarter tools.",script:"You do not need a complicated office to manage your business properly. Invoice X Pro helps business owners handle everyday invoicing, receipts and customer workflows.",cta:"Visit the registration link and enter my referral code."},
  {id:"time-saving",headline:"Spend less time on paperwork",script:"Your time should go into serving customers and growing your business, not repeating paperwork. Discover the business tools available with Invoice X Pro.",cta:"Join Invoice X Pro today using my referral code."},
  {id:"growth-ready",headline:"Build a business that is ready to grow",script:"As your business grows, your records should grow with it. Invoice X Pro gives you a more organized way to manage transactions and customer activity.",cta:"Register today and use the personal code displayed on this video."},
  {id:"customer-trust",headline:"Give your customers a better experience",script:"Clear invoices, organized receipts and better customer records help your business communicate with confidence. Make Invoice X Pro part of your daily workflow.",cta:"Create an account through my link and enter my referral code."},
  {id:"digital-business",headline:"Take your business operations digital",script:"Move beyond scattered notes and manual paperwork. Explore Invoice X Pro and discover tools designed to make business management easier.",cta:"Start with Invoice X Pro today. My referral code is displayed here."}
];
function ixpDateKey(date=new Date()) { return date.toISOString().slice(0,10); }
function ixpCampaignForDate(date=new Date()) {
  const start = Date.UTC(date.getUTCFullYear(),0,0);
  const day = Math.floor((Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate())-start)/86400000);
  return IXP_DAILY_CAMPAIGNS[(day-1)%IXP_DAILY_CAMPAIGNS.length];
}
function firestoreDecode(fields={}) {
  const out={}; for(const [k,v] of Object.entries(fields)) {
    if(v.stringValue!==undefined) out[k]=v.stringValue;
    else if(v.integerValue!==undefined) out[k]=Number(v.integerValue);
    else if(v.doubleValue!==undefined) out[k]=Number(v.doubleValue);
    else if(v.booleanValue!==undefined) out[k]=v.booleanValue;
    else if(v.timestampValue!==undefined) out[k]=v.timestampValue;
    else if(v.nullValue!==undefined) out[k]=null;
    else if(v.mapValue) out[k]=firestoreDecode(v.mapValue.fields||{});
    else if(v.arrayValue) out[k]=(v.arrayValue.values||[]).map(x=>firestoreDecode({x}).x);
  } return out;
}
function firestoreEncode(value) {
  if(value===null||value===undefined) return {nullValue:null};
  if(typeof value==="boolean") return {booleanValue:value};
  if(typeof value==="number") return Number.isInteger(value)?{integerValue:String(value)}:{doubleValue:value};
  if(Array.isArray(value)) return {arrayValue:{values:value.map(firestoreEncode)}};
  if(typeof value==="object") { const fields={};for(const [k,v] of Object.entries(value))fields[k]=firestoreEncode(v);return {mapValue:{fields}}; }
  return {stringValue:String(value)};
}
async function getUserProfileRecord(env, access, uid) {
  const r=await fetch(`${dbBase(env)}/users/${encodeURIComponent(uid)}`,{headers:{Authorization:`Bearer ${access}`}});
  if(!r.ok)return null;const d=await r.json();return firestoreDecode(d.fields||{});
}
async function firestoreGet(env, access, path) {
  const r=await fetch(`${dbBase(env)}/${path}`,{headers:{Authorization:`Bearer ${access}`}});
  if(r.status===404)return null;if(!r.ok)throw new Error(`Firestore read failed: ${r.status}`);
  const d=await r.json();return {name:d.name,data:firestoreDecode(d.fields||{})};
}
async function firestoreSetRich(env, access, path, data) {
  const fields={};for(const [k,v] of Object.entries(data))fields[k]=firestoreEncode(v);
  const r=await fetch(`${dbBase(env)}/${path}`,{method:"PATCH",headers:{Authorization:`Bearer ${access}`,...JSON_HEADERS},body:JSON.stringify({fields})});
  if(!r.ok)throw new Error(`Firestore marketing write failed: ${r.status} ${await r.text()}`);
}
async function queryCollection(env, access, collectionId, fieldPath, value, limit=500) {
  const structuredQuery={from:[{collectionId}],limit};
  if(fieldPath) structuredQuery.where={fieldFilter:{field:{fieldPath},op:"EQUAL",value:firestoreEncode(value)}};
  const r=await fetch(`${dbBase(env)}:runQuery`,{method:"POST",headers:{Authorization:`Bearer ${access}`,...JSON_HEADERS},body:JSON.stringify({structuredQuery})});
  if(!r.ok) throw new Error(`${collectionId} query failed: ${r.status} ${await r.text()}`);
  const rows=await r.json();
  return rows.map(x=>x.document).filter(Boolean).map(d=>({uid:d.name.split("/").pop(),...firestoreDecode(d.fields||{})}));
}
async function queryEligiblePromoters(env, access) {
  const [users, activeMembers]=await Promise.all([
    queryCollection(env,access,"users","role","rep",500),
    queryCollection(env,access,"teamMembers","status","active",500)
  ]);
  const eligible=new Map();
  for(const profile of users) {
    if(String(profile.status||"").toLowerCase()==="accepted" && profile.accountCode) {
      eligible.set(profile.uid,{...profile,_marketingRole:"rep"});
    }
  }
  for(const member of activeMembers) {
    if(String(member.status||"").toLowerCase()!=="active") continue;
    const profile=await getUserProfileRecord(env,access,member.uid);
    if(profile?.role!=="teamMember" || String(profile.teamStatus||"").toLowerCase()!=="active") continue;
    const code=String(member.referralCode||member.accountCode||"").trim().toUpperCase();
    if(!code) continue;
    eligible.set(member.uid,{...profile,accountCode:code,fullName:profile.fullName||member.fullName||profile.name||"Invoice X Pro Team Member",_marketingRole:"teamMember"});
  }
  return [...eligible.entries()].map(([uid,profile])=>({uid,...profile}));
}

function makeRepCampaign(uid,profile,date=new Date()) {
  const code=String(profile.accountCode||"").trim().toUpperCase();
  const link=IXP_MARKETING_BASE_URL+"?ref="+encodeURIComponent(code);
  const campaign=ixpCampaignForDate(date);
  const caption=`${campaign.headline}\n\n${campaign.script}\n\nRegister here: ${link}\nUse my referral code: ${code}\n\n#InvoiceXPro #BusinessGrowth #SmallBusiness #Entrepreneurship`;
  return {id:campaign.id,headline:campaign.headline,script:campaign.script,cta:campaign.cta,referralCode:code,referralLink:link,caption,hashtags:"#InvoiceXPro #BusinessGrowth #SmallBusiness #Entrepreneurship",instructions:`Visit ${link}, create your business account and enter referral code ${code}.`};
}
async function renderRepCampaign(env, svc, uid, profile, dateKey, campaign) {
  const docId=`${uid}_${dateKey}`.replace(/[^A-Za-z0-9_-]/g,"_");
  const existing=await firestoreGet(env,svc,`marketingVideos/${docId}`);
  if(existing?.data?.status==="succeeded" && existing.data.videoUrl) return existing.data;
  const now=new Date().toISOString();
  const data={
    repUid:uid, repName:String(profile.fullName||profile.name||"Invoice X Pro Representative"),
    campaignDate:dateKey, campaignId:campaign.id, headline:campaign.headline, script:campaign.script,
    cta:campaign.cta, referralCode:campaign.referralCode, referralLink:campaign.referralLink,
    caption:campaign.caption, hashtags:campaign.hashtags, instructions:campaign.instructions,
    status:existing?.data?.status==="rendering"?"rendering":"queued",
    provider:"github-actions-ffmpeg-cloudinary", videoUrl:existing?.data?.videoUrl||"",
    renderId:existing?.data?.renderId||"", renderError:"",
    createdAt:existing?.data?.createdAt||now, updatedAt:now
  };
  await firestoreSetRich(env,svc,`marketingVideos/${docId}`,data);
  return data;
}
async function ensureRepDailyVideo(env,svc,uid,profile) {
  const dateKey=ixpDateKey();const campaign=makeRepCampaign(uid,profile);
  return renderRepCampaign(env,svc,uid,profile,dateKey,campaign);
}
async function generateDailyForAllReps(env,svc) {
  const reps=await queryEligiblePromoters(env,svc);let queued=0,ready=0,failed=0;
  const dateKey=ixpDateKey();
  for(let i=0;i<reps.length;i+=4) {
    const batch=await Promise.all(reps.slice(i,i+4).map(async rep=>{
      try{return await renderRepCampaign(env,svc,rep.uid,rep,dateKey,makeRepCampaign(rep.uid,rep));}
      catch(e){console.error("Daily marketing queue failed for",rep.uid,e?.message||e);return {status:"failed"};}
    }));
    for(const item of batch){if(item.status==="succeeded"&&item.videoUrl)ready++;else if(item.status==="failed")failed++;else queued++;}
  }
  return {processed:reps.length,queued,ready,failed,date:dateKey,rendering:"github-actions-ffmpeg-cloudinary"};
}
async function dispatchDailyVideoWorkflow(env) {
  if(!env.GITHUB_ACTIONS_TOKEN) throw new Error("Missing GITHUB_ACTIONS_TOKEN Worker secret. Add a GitHub token with Actions: write permission.");
  const repo=env.GITHUB_REPOSITORY||"wisdomdigitalhub/invoice-x-pro-technology-dashboard";
  const response=await fetch(`https://api.github.com/repos/${repo}/actions/workflows/daily-video-render.yml/dispatches`,{
    method:"POST",headers:{Authorization:`Bearer ${env.GITHUB_ACTIONS_TOKEN}`,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","User-Agent":"Invoice-X-Pro-Worker","Content-Type":"application/json"},
    body:JSON.stringify({ref:"main"})
  });
  if(response.status!==204) throw new Error(`GitHub Actions dispatch failed (${response.status}): ${(await response.text()).slice(0,220)}`);
  return {status:"queued",workflow:"daily-video-render.yml",repository:repo};
}

async function authenticate(request, env) {
  const header = request.headers.get("Authorization") || "";
  const idToken = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!idToken) return null;
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(env.FIREBASE_API_KEY || "")}`, {
    method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ idToken })
  });
  if (!r.ok) return null;
  const data = await r.json();
  const u = data.users?.[0];
  return u?.localId ? { uid: u.localId } : null;
}

async function getServiceAccessToken(env) {
  if (!env.GOOGLE_SERVICE_ACCOUNT_JSON) throw new Error("Missing GOOGLE_SERVICE_ACCOUNT_JSON secret");
  const sa = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  if (!sa.client_email || !sa.private_key || !sa.project_id) throw new Error("Service account JSON is incomplete");
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({ iss: sa.client_email, scope: FCM_SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 }));
  const unsigned = `${header}.${claims}`;
  const key = await importPrivateKey(sa.private_key);
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  const assertion = `${unsigned}.${bytesToB64url(new Uint8Array(signature))}`;
  const r = await fetch(TOKEN_URL, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) });
  const data = await r.json();
  if (!r.ok || !data.access_token) throw new Error(`Google OAuth failed: ${data.error_description || data.error || r.status}`);
  return data.access_token;
}

async function importPrivateKey(pem) {
  const clean = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const raw = Uint8Array.from(atob(clean), c => c.charCodeAt(0));
  return crypto.subtle.importKey("pkcs8", raw, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
}
function b64url(s) { return bytesToB64url(new TextEncoder().encode(s)); }
function bytesToB64url(bytes) { let bin = ""; bytes.forEach(b => bin += String.fromCharCode(b)); return btoa(bin).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_"); }
async function sha256Hex(s) { const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)); return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, "0")).join(""); }
function dbBase(env) { return `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`; }
function fsValue(v) {
  if (v === null) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return { integerValue: String(v) };
  return { stringValue: String(v) };
}
async function firestorePatch(env, access, path, data) {
  const fields = {}; for (const [k, v] of Object.entries(data)) fields[k] = fsValue(v);
  const r = await fetch(`${dbBase(env)}/${path}`, { method: "PATCH", headers: { Authorization: `Bearer ${access}`, ...JSON_HEADERS }, body: JSON.stringify({ fields }) });
  if (!r.ok) throw new Error(`Firestore write failed: ${r.status} ${await r.text()}`);
}
async function firestoreDelete(env, access, path) {
  const r = await fetch(`${dbBase(env)}/${path}`, { method: "DELETE", headers: { Authorization: `Bearer ${access}` } });
  if (!r.ok && r.status !== 404) throw new Error(`Firestore delete failed: ${r.status}`);
}
async function getUserProfile(env, access, uid) {
  const url = `${dbBase(env)}/users/${encodeURIComponent(uid)}`;

  let r;

  try {
    r = await fetch(url, {
      headers: { Authorization: `Bearer ${access}` }
    });
  } catch (error) {
    console.error("Firestore profile lookup network failure:", error?.message || error);
    throw new Error("Firestore profile lookup failed: network error");
  }

  if (r.status === 404) return null;

  if (!r.ok) {
    const errorBody = await r.text();

    console.error(
      "Firestore profile lookup diagnostic:",
      r.status,
      errorBody.slice(0, 1500)
    );

    throw new Error(
      `Firestore profile lookup failed (HTTP ${r.status}): ${errorBody.slice(0, 500)}`
    );
  }

  let d;

  try {
    d = await r.json();
  } catch (error) {
    throw new Error("Firestore profile response was invalid");
  }

  const f = firestoreDecode(d.fields || {});
  return f;
}
async function findDevices(env, access, target) {
  if (target === "ADMIN_BROADCAST") return findDevicesByRole(env, access, "admin");
  if (target === "REP_BROADCAST") return findDevicesByRole(env, access, "rep");
  const q = { structuredQuery: { from: [{ collectionId: "userDevices" }], where: { fieldFilter: { field: { fieldPath: "userId" }, op: "EQUAL", value: { stringValue: target } } }, limit: 500 } };
  return runDeviceQuery(env, access, q);
}
async function findDevicesByRole(env, access, role) {
  const q = { structuredQuery: { from: [{ collectionId: "userDevices" }], where: { fieldFilter: { field: { fieldPath: "role" }, op: "EQUAL", value: { stringValue: role } } }, limit: 500 } };
  return runDeviceQuery(env, access, q);
}
async function runDeviceQuery(env, access, query) {
  const r = await fetch(`${dbBase(env)}:runQuery`, { method: "POST", headers: { Authorization: `Bearer ${access}`, ...JSON_HEADERS }, body: JSON.stringify(query) });
  if (!r.ok) throw new Error(`Firestore device query failed: ${r.status} ${await r.text()}`);
  const rows = await r.json();
  return rows.map(x => x.document?.fields).filter(f => f?.enabled?.booleanValue !== false && f?.token?.stringValue).map(f => ({ token: f.token.stringValue }));
}
async function sendToDevices(env, access, devices, title, body, type) {
  const unique = [...new Set(devices.map(d => d.token))];
  let sent = 0, failed = 0;
  for (let i = 0; i < unique.length; i += 100) {
    const batch = unique.slice(i, i + 100);
    const results = await Promise.all(batch.map(async token => {
      const r = await fetch(`https://fcm.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/messages:send`, {
        method: "POST", headers: { Authorization: `Bearer ${access}`, ...JSON_HEADERS },
        body: JSON.stringify({ message: { token, notification: { title, body }, data: { type: String(type), url: "https://wisdomdigitalhub.github.io/invoice-x-pro-technology-dashboard/" }, webpush: { fcmOptions: { link: "https://wisdomdigitalhub.github.io/invoice-x-pro-technology-dashboard/" }, notification: { icon: "https://wisdomdigitalhub.github.io/invoice-x-pro-technology-dashboard/favicon-192.png" } } } })
      });
      if (r.ok) return true;
      console.warn("FCM send failed", r.status, await r.text()); return false;
    }));
    sent += results.filter(Boolean).length; failed += results.filter(x => !x).length;
  }
  return { devices: unique.length, sent, failed };
}

async function sendBrevoTestEmail(env, recipient) {
  const payload = {
    sender: { name: "Invoice X Pro Technology", email: "invoicexpro3@gmail.com" },
    to: [{ email: recipient }],
    subject: "Invoice X Pro Technology — Email delivery test",
    textContent: "This is a test email from Invoice X Pro Technology. Your Brevo connection is working if you received this message.",
    htmlContent: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#172033"><h2>Invoice X Pro Technology</h2><p>This is a test email from Invoice X Pro Technology.</p><p>Your Brevo connection is working if you received this message.</p></div>`
  };
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": env.BREVO_API_KEY,
      "accept": "application/json",
      "content-type": "application/json"
    },
    body: JSON.stringify(payload)
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    console.error("Brevo email test failed", r.status, JSON.stringify(data).slice(0, 500));
    throw new Error(`Brevo rejected the test email request (HTTP ${r.status}). Check Brevo transactional activation, sender verification, and API key permissions.`);
  }
  return data;
}

function escapeEmailHtml(value) {
  return String(value || "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

async function sendBrevoEmail(env, recipient, subject, message) {
  if (!env.BREVO_API_KEY) {
    throw new Error("BREVO_API_KEY secret is not configured");
  }

  const safeSubject = String(subject || "").trim().slice(0, 180);
  const safeMessage = String(message || "").trim().slice(0, 10000);

  if (!recipient || !safeSubject || !safeMessage) {
    throw new Error("Recipient, subject and message are required");
  }

  const htmlMessage = escapeEmailHtml(safeMessage).replace(/\n/g, "<br>");

  const payload = {
    sender: {
      name: "Invoice X Pro Technology",
      email: "invoicexpro3@gmail.com"
    },
    to: [{ email: recipient }],
    subject: safeSubject,
    textContent: safeMessage,
    htmlContent: `
      <div style="font-family:Arial,sans-serif;line-height:1.7;color:#172033;max-width:650px;margin:auto">
        <h2 style="color:#173b70">Invoice X Pro Technology</h2>
        <div>${htmlMessage}</div>
        <p style="margin-top:28px">Regards,<br><strong>Invoice X Pro Technology Team</strong></p>
      </div>
    `
  };

  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": env.BREVO_API_KEY,
      "accept": "application/json",
      "content-type": "application/json"
    },
    body: JSON.stringify(payload)
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    console.error(
      "Applicant email failed",
      response.status,
      JSON.stringify(data).slice(0, 500)
    );
    throw new Error(`Brevo rejected the email request (HTTP ${response.status})`);
  }

  return data;
}

function sanitizeEmailHtml(input) {
  let html=String(input||"");
  html=html.replace(/<(script|style|iframe|object|embed|form|input|button|video|audio)[\s\S]*?<\/\1\s*>/gi,"");
  html=html.replace(/<(script|style|iframe|object|embed|form|input|button|video|audio)\b[^>]*\/?>/gi,"");
  html=html.replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi,"");
  html=html.replace(/\s+(src|href)\s*=\s*(['"])\s*javascript:[\s\S]*?\2/gi,"");
  return html.slice(0,60000);
}
async function sendBrevoCustomEmail(env, mail) {
  const payload={sender:{name:"Invoice X Pro Technology",email:"invoicexpro3@gmail.com"},to:mail.to.map(email=>({email})),subject:mail.subject,textContent:mail.text,htmlContent:`<div style="font-family:Arial,sans-serif;line-height:1.65;color:#172033;max-width:760px;margin:auto">${mail.html}</div>`};
  if(mail.cc.length)payload.cc=mail.cc.map(email=>({email}));
  if(mail.bcc.length)payload.bcc=mail.bcc.map(email=>({email}));
  if(mail.attachments.length)payload.attachment=mail.attachments.map(a=>({name:a.name,content:a.content}));
  const r=await fetch("https://api.brevo.com/v3/smtp/email",{method:"POST",headers:{"api-key":env.BREVO_API_KEY,"accept":"application/json","content-type":"application/json"},body:JSON.stringify(payload)});
  const data=await r.json().catch(()=>({}));
  if(!r.ok){console.error("Brevo custom email rejected",r.status,JSON.stringify(data).slice(0,500));throw new Error(`Brevo rejected custom email (HTTP ${r.status})`);}
  return data;
}
