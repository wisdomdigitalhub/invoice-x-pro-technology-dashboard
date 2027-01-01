import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getMessaging, getToken } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js";
import {
  getAuth, signInWithEmailAndPassword, sendPasswordResetEmail,
  onAuthStateChanged, signOut, createUserWithEmailAndPassword,
  setPersistence, inMemoryPersistence
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, doc, getDoc, getDocs, setDoc, addDoc, updateDoc,
  deleteDoc, collection, query, where, serverTimestamp, onSnapshot, orderBy,
  runTransaction, limit, writeBatch
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
// NO FIREBASE STORAGE SDK: Video Studio stays local in IndexedDB. The public
// Media Hub uploads promotional videos directly from the administrator browser
// to Cloudinary using an unsigned upload preset, or accepts an existing video URL.

const firebaseConfig = {
  apiKey: "AIzaSyB_wmCZ7i8ls7AIaqklmXYdpWgbSOMdfvw",
  authDomain: "invoice-x-pro-technology-rrm.firebaseapp.com",
  projectId: "invoice-x-pro-technology-rrm",
  messagingSenderId: "1076554149675",
  appId: "1:1076554149675:web:7f118ee7a42e4910cedf6e",
  measurementId: "G-BXETKX480W",
};

const IXP_PUSH_WORKER_URL = "https://invoice-x-pro-notifications.wisdomebubedaniel2009.workers.dev";
const IXP_FCM_VAPID_KEY = "BAbMrpOurEdxFghkf5_AuPbLHDFJ9GOv0_M-pakqkz3kZwERuwZzK4Pfz8f9MhJNB3JeQ-f0ixWbk3GTfwb4Mqs";
let ixpPushToken = null;

const app = initializeApp(firebaseConfig);
const messaging = getMessaging(app);
const auth = getAuth(app);
const db = getFirestore(app);

// Paystack PUBLIC key only — this is safe to expose client-side (it can only
// initiate a payment, never move money or read transactions on its own).
// Replace with your real key from Paystack Dashboard → Settings → API Keys & Webhooks.
// Use a pk_test_... key while testing, pk_live_... once you go live.
const PAYSTACK_PUBLIC_KEY = "pk_test_replace_with_your_paystack_public_key";

// ================= PWA: install, service worker, updates =================
(function setupPWA(){
  const installBtn = document.getElementById("installAppBtn");
  const installOverlay = document.getElementById("iosInstallOverlay");
  const helpTitle = document.getElementById("installHelpTitle");
  const helpIntro = document.getElementById("installHelpIntro");
  const helpSteps = document.getElementById("installHelpSteps");
  if (!installBtn) return;

  const ua = navigator.userAgent || "";
  const isIos = /iphone|ipad|ipod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isAndroid = /android/i.test(ua);
  const standaloneQuery = window.matchMedia && window.matchMedia("(display-mode: standalone)");
  const isStandalone = () => !!((standaloneQuery && standaloneQuery.matches) || window.navigator.standalone === true);
  let deferredInstallPrompt = null;
  let installPromptConsumed = false;

  function hideInstallButton(){
    installBtn.classList.add("hidden");
    installBtn.setAttribute("aria-hidden", "true");
  }
  function showInstallButton(label){
    if (isStandalone()) return;
    installBtn.textContent = label || "Install App";
    installBtn.classList.remove("hidden");
    installBtn.removeAttribute("aria-hidden");
  }


  if (isStandalone()) hideInstallButton();
  else showInstallButton("Install App");

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    installPromptConsumed = false;
    showInstallButton("Install App");
  });

  installBtn.addEventListener("click", async () => {
    if (isStandalone()) { hideInstallButton(); return; }
    if (deferredInstallPrompt && !installPromptConsumed) {
      const promptEvent = deferredInstallPrompt;
      deferredInstallPrompt = null;
      installPromptConsumed = true;
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        if (choice && choice.outcome === "accepted") hideInstallButton();
        else showInstallButton("Install App");
      } catch (error) {
        console.warn("The app install prompt could not be opened:", error);
        showInstallButton("Install App");
      }
      return;
    }
    // Browsers only allow the native install sheet after they dispatch
    // beforeinstallprompt. Never replace it with a how-to modal.
    installBtn.setAttribute("aria-label", "Installation is not currently available in this browser");
    installBtn.title = "Installation is not currently available in this browser";
  });

  window.addEventListener("appinstalled", () => {
    hideInstallButton();
    deferredInstallPrompt = null;
    if (typeof recordAppInstallation === "function") recordAppInstallation();
  });

  if (standaloneQuery && typeof standaloneQuery.addEventListener === "function") {
    standaloneQuery.addEventListener("change", (event) => {
      if (event.matches) hideInstallButton();
      else showInstallButton("Install App");
    });
  }

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("service-worker.js").then((registration) => {
        registration.addEventListener("updatefound", () => {
          const newWorker = registration.installing;
          if (!newWorker) return;
          newWorker.addEventListener("statechange", () => {
            if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
              document.getElementById("updateBanner")?.classList.remove("hidden");
            }
          });
        });
      }).catch((error) => console.error("Service worker registration failed:", error));
      let refreshing = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (refreshing) return;
        refreshing = true;
        window.location.reload();
      });
      document.getElementById("updateNowBtn")?.addEventListener("click", () => {
        navigator.serviceWorker.getRegistration().then((registration) => registration?.waiting?.postMessage("SKIP_WAITING"));
      });
    });
  }
})();
// ---------- Helpers ----------
const $ = (id) => document.getElementById(id);
function toast(msg){
  const t = $("toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(()=> t.classList.remove("show"), 2600);
}
function genCode(prefix){
  const n = Math.floor(1000 + Math.random()*9000);
  return `${prefix}-${n}`;
}
function genPassword(){
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  let out = "";
  for(let i=0;i<10;i++) out += chars[Math.floor(Math.random()*chars.length)];
  return out;
}
function setFormMsg(el, text, type){
  el.textContent = text;
  el.className = "form-msg " + (type || "");
}
function ngn(amount){
  return "₦" + Number(amount||0).toLocaleString();
}
function fmtDate(ts){
  if(!ts) return "—";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"});
}
function initials(name){
  if(!name) return "?";
  return name.trim().split(/\s+/).slice(0,2).map(w=>w[0]?.toUpperCase()).join("");
}

let currentUser = null;
let currentUserDoc = null;
let unsubClients = null;
let unsubReps = null;
let unsubMaterials = null;
let unsubShowcaseAdmin = null;
let unsubNotifications = null;
let unsubReferralCommissions = null;
let unsubSelfSignupClients = null;
let unsubAdminClientDirectory = null;
let adminClientDirectoryCache = [];
let unsubAppInstallClients = null;
let unsubMyFeedback = null;
let unsubFeedbackAdmin = null;

// ---------- Landing / modal wiring ----------
let selectedRole = "rep";

function openModal(role){
  selectedRole = role;
  updateRoleUI();
  $("loginOverlay").classList.remove("hidden");
  $("loginMsg").className = "form-msg";
  $("loginForm").reset();
}
function closeModal(){
  $("loginOverlay").classList.add("hidden");
}
function updateRoleUI(){
  $("roleRepBtn").classList.toggle("active", selectedRole === "rep");
  $("roleClientBtn").classList.toggle("active", selectedRole === "client");
  $("roleAdminBtn").classList.toggle("active", selectedRole === "admin");
  if(selectedRole === "admin"){
    $("modalTitle").textContent = "Admin sign in";
    $("modalSub").textContent = "Restricted access.";
  } else if(selectedRole === "client"){
    $("modalTitle").textContent = "Client sign in";
    $("modalSub").textContent = "Use the email and password you set when your rep signed you up.";
  } else {
    $("modalTitle").textContent = "Representative sign in";
    $("modalSub").textContent = "Use the credentials issued by your office.";
  }
}

// Admin login is only reachable via a double tap / double click on the IXP logo.
// A manual tap-timing fallback is included alongside the native dblclick event
// so this works consistently across mobile browsers that don't always fire
// a synthetic dblclick from two quick taps.
(function wireLogoDoubleTap(){
  const logo = $("logoTap");
  let lastTap = 0;
  const THRESHOLD_MS = 320;

  logo.addEventListener("dblclick", (e)=>{
    e.preventDefault();
    openModal("admin");
  });

  logo.addEventListener("touchend", (e)=>{
    const now = Date.now();
    if(now - lastTap < THRESHOLD_MS){
      e.preventDefault();
      openModal("admin");
      lastTap = 0;
    } else {
      lastTap = now;
    }
  });
})();
$("clientLoginNavBtn").addEventListener("click", ()=> openModal("client"));
$("repLoginNavBtn").addEventListener("click", ()=> openModal("rep"));
$("repLoginHeroBtn").addEventListener("click", ()=> openModal("rep"));
$("repLoginCtaBtn").addEventListener("click", ()=> openModal("rep"));
$("closeModalBtn").addEventListener("click", closeModal);
$("loginOverlay").addEventListener("click", (e)=>{ if(e.target.id === "loginOverlay") closeModal(); });

// ---------- Sign Up (open self-registration) ----------
let signUpRole = "client";
// Referral capture: a link shaped ?ref=<representative accountCode> permanently
// links a self-signed-up client to that representative. Looked up once on
// load and held in memory only — never trusted for anything financial; the
// actual permanent link is written to the client's own user document at
// signup time and is never re-derived from this value afterward.
let pendingReferralRep = null;
let pendingReferralKind = null; // "rep" | "team"
(async function captureReferralParam(){
  try{
    const params = new URLSearchParams(window.location.search);
    const refCode = params.get("ref");
    if(!refCode) return;
    const snap = await getDoc(doc(db, "repProfiles", refCode));
    if(snap.exists()){
      const data = snap.data();
      pendingReferralRep = { id: data.uid, fullName: data.fullName || "your representative", accountCode: refCode };
      pendingReferralKind = "rep";
      openSignUp("client");
      return;
    }
    const teamSnap = await getDoc(doc(db, "teamReferralCodes", refCode));
    if(teamSnap.exists()){
      const data = teamSnap.data();
      pendingReferralRep = { id: data.uid, fullName: data.fullName || "your Team referrer", accountCode: refCode };
      pendingReferralKind = "team";
      openSignUp("client");
    }
  }catch(err){ console.error("Referral lookup failed:", err); }
})();
function openSignUp(role){
  signUpRole = "client";
  updateSignUpUI();
  $("signUpOverlay").classList.remove("hidden");
  $("signUpMsg").className = "form-msg";
  $("signUpForm").reset();
  if($("suReferralCode") && pendingReferralRep) $("suReferralCode").value = pendingReferralRep.accountCode;
}
function closeSignUp(){ $("signUpOverlay").classList.add("hidden"); }
function updateSignUpUI(){
  $("suClientFields").classList.toggle("hidden", signUpRole !== "client");
  $("suRepFields").classList.toggle("hidden", signUpRole !== "rep");
  $("signUpTitle").textContent = "Create your business account";
  $("signUpSub").textContent = "Free plan includes 20 invoices/receipts to start — no card required.";
  const banner = $("suReferralBanner");
  if(signUpRole === "client" && pendingReferralRep){
    banner.textContent = `Referred by ${pendingReferralRep.fullName} — you'll get instant access to your dashboard.`;
    banner.classList.remove("hidden");
  } else {
    banner.classList.add("hidden");
  }
}
$("signUpNavBtn").addEventListener("click", ()=> openSignUp("client"));
$("closeSignUpBtn").addEventListener("click", closeSignUp);
$("signUpOverlay").addEventListener("click", (e)=>{ if(e.target.id === "signUpOverlay") closeSignUp(); });

// ---------- Landing page v2: nav actions, hamburger menu, FAQ, legal modals ----------
(function(){
  // Any extra Sign Up / Login triggers on the redesigned landing page reuse
  // the exact same openSignUp / openModal functions as the original nav buttons.
  ["heroSignUpBtn","finalCtaSignUpBtn","footerSignUpBtn","lpMobileSignUpBtn","demoTryBtn"].forEach(id=>{
    const el = $(id); if(el) el.addEventListener("click", ()=> openSignUp("client"));
  });
  ["heroLoginBtn","finalCtaLoginBtn","footerLoginBtn","lpMobileLoginBtn"].forEach(id=>{
    const el = $(id); if(el) el.addEventListener("click", ()=> openModal("client"));
  });
  document.querySelectorAll(".lp-plan-cta").forEach(btn=>{
    btn.addEventListener("click", ()=> openSignUp("client"));
  });

  // Hamburger menu
  const toggle = $("lpMenuToggle"), menu = $("lpMobileMenu"), backdrop = $("lpMobileBackdrop");
  function closeMenu(){
    if(!toggle || !menu || !backdrop) return;
    toggle.classList.remove("open"); toggle.setAttribute("aria-expanded","false");
    menu.classList.remove("open"); menu.setAttribute("aria-hidden","true");
    backdrop.classList.remove("open");
  }
  function openMenu(){
    if(!toggle || !menu || !backdrop) return;
    toggle.classList.add("open"); toggle.setAttribute("aria-expanded","true");
    menu.classList.add("open"); menu.setAttribute("aria-hidden","false");
    backdrop.classList.add("open");
  }
  if(toggle){
    toggle.addEventListener("click", ()=> toggle.classList.contains("open") ? closeMenu() : openMenu());
  }
  if(backdrop) backdrop.addEventListener("click", closeMenu);
  document.querySelectorAll(".lp-close-on-nav").forEach(el=> el.addEventListener("click", closeMenu));

  // FAQ accordion
  document.querySelectorAll(".lp-faq-q").forEach(q=>{
    q.addEventListener("click", ()=>{
      const item = q.closest(".lp-faq-item");
      const wasOpen = item.classList.contains("open");
      document.querySelectorAll(".lp-faq-item.open").forEach(o=> o.classList.remove("open"));
      if(!wasOpen) item.classList.add("open");
    });
  });

  // Privacy / Terms modals (self-contained, no backend)
  function wireOverlay(openIds, overlayId, closeId){
    const overlay = $(overlayId);
    if(!overlay) return;
    openIds.forEach(id=>{
      const el = $(id);
      if(el) el.addEventListener("click", ()=> overlay.classList.remove("hidden"));
    });
    const closeBtn = $(closeId);
    if(closeBtn) closeBtn.addEventListener("click", ()=> overlay.classList.add("hidden"));
    overlay.addEventListener("click", (e)=>{ if(e.target === overlay) overlay.classList.add("hidden"); });
  }
  wireOverlay(["lpPrivacyLinkFooter","lpPrivacyLinkMobile"], "lpPrivacyOverlay", "lpPrivacyCloseBtn");
  wireOverlay(["lpTermsLinkFooter","lpTermsLinkMobile"], "lpTermsOverlay", "lpTermsCloseBtn");
})();
$("switchToLoginBtn").addEventListener("click", ()=>{ closeSignUp(); openModal("client"); });
$("suReferralCode")?.addEventListener("blur", async ()=>{
  const code = $("suReferralCode").value.trim().toUpperCase();
  const banner = $("suReferralBanner");
  if(!code){ if(!pendingReferralRep) banner.classList.add("hidden"); return; }
  try{
    const snap = await getDoc(doc(db, "repProfiles", code));
    if(snap.exists()){
      const data = snap.data();
      banner.textContent = `Referred by ${data.fullName || "your representative"} — you'll get instant access to your dashboard.`;
      banner.classList.remove("hidden");
      return;
    }
    const teamSnap = await getDoc(doc(db, "teamReferralCodes", code));
    if(teamSnap.exists()){
      const data = teamSnap.data();
      banner.textContent = `Referred by ${data.fullName || "your Team referrer"} — you'll get instant access to your dashboard.`;
      banner.classList.remove("hidden");
    }else{
      banner.textContent = "Referral code not recognized — double-check it, or leave the field blank.";
      banner.classList.remove("hidden");
    }
  }catch(err){ /* silent — this is just live feedback, submit-time check still validates */ }
});

$("signUpForm").addEventListener("submit", async (e)=>{
  e.preventDefault();
  const btn = $("signUpSubmitBtn");
  btn.disabled = true; btn.textContent = "Creating account…";
  setFormMsg($("signUpMsg"), "", "");
  const email = $("suEmail").value.trim();
  const password = $("suPassword").value;

  // A manually-typed referral code (entered by hand, not via a ?ref= link)
  // always wins if present — it's an explicit action by the person signing
  // up. It must resolve to a real representative or signup is blocked with
  // a clear message, so a mistyped code never silently signs someone up
  // with no referral instead of the one they meant to enter.
  let referralRep = pendingReferralRep;
  let referralKind = pendingReferralKind;
  if(signUpRole === "client"){
    const manualCode = ($("suReferralCode")?.value || "").trim().toUpperCase();
    if(manualCode){
      try{
        const msnap = await getDoc(doc(db, "repProfiles", manualCode));
        if(msnap.exists()){
          const mdata = msnap.data();
          referralRep = { id: mdata.uid, fullName: mdata.fullName || "your representative", accountCode: manualCode };
          referralKind = "rep";
        }else{
          const tsnap = await getDoc(doc(db, "teamReferralCodes", manualCode));
          if(!tsnap.exists()){
            setFormMsg($("signUpMsg"), "That referral code was not found. Please check it, or leave the field blank to sign up without one.", "error");
            btn.disabled = false; btn.textContent = "Create account";
            return;
          }
          const tdata = tsnap.data();
          referralRep = { id: tdata.uid, fullName: tdata.fullName || "your Team referrer", accountCode: manualCode };
          referralKind = "team";
        }
      }catch(err){
        setFormMsg($("signUpMsg"), "Could not verify that referral code right now. Please try again.", "error");
        btn.disabled = false; btn.textContent = "Create account";
        return;
      }
    }
  }
  try{
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    const uid = cred.user.uid;

    if(signUpRole === "rep"){
      // Representatives get full account access the instant they sign up —
      // no admin approval gate. Admin can still see and, if needed, later
      // place a representative "on hold" from the admin dashboard, but that
      // is no longer a precondition for a brand-new self-signup to log in.
      await setDoc(doc(db, "users", uid), {
        role: "rep",
        fullName: $("suFullName").value.trim(),
        email,
        phone: $("suPhone").value.trim(),
        branch: $("suBranch").value.trim(),
        status: "pending",
        accountCode: genCode("REP"),
        createdBy: "self-signup",
        createdAt: serverTimestamp()
      });
      const repDocForProfile = await getDoc(doc(db, "users", uid));
      const repAccountCode = repDocForProfile.data()?.accountCode;
      if(repAccountCode){
        try{
          await setDoc(doc(db, "repProfiles", repAccountCode), {
            uid, fullName: $("suFullName").value.trim() || email, accountCode: repAccountCode
          });
        }catch(profileErr){ console.error("repProfiles write failed:", profileErr); }
      }
      sendNotification("ADMIN_BROADCAST", "New representative sign-up",
        `${$("suFullName").value.trim() || email} signed up and is awaiting your approval.`, "rep-signup");
      setFormMsg($("signUpMsg"), "Your representative account has been created and is awaiting admin approval. You will get full access to your dashboard and referral tools once it is approved.", "success");
    } else {
      // Clients get instant dashboard access on signup, whether or not they
      // arrived through a representative's referral link. Account access is
      // separate from Premium/commission eligibility (see rule below) — the
      // referral fields here are written once, at signup, and are never
      // overwritten afterward, so the relationship is permanent.
      const clientDoc = {
        role: "client",
        email,
        fullName: $("suBusinessName").value.trim(),
        businessName: $("suBusinessName").value.trim(),
        address: $("suAddress").value.trim(),
        documentAccess: "both",
        credits: STARTING_CREDITS,
        creditsExpireAt: new Date(Date.now() + CREDIT_EXPIRY_DAYS*24*60*60*1000),
        premiumPlan: "none",
        premiumExpiresAt: null,
        promotionName: null,
        promotionPackage: null,
        promotionDurationDays: null,
        promotionStartsAt: null,
        promotionExpiresAt: null,
        promotionCreatedAt: null,
        promotionCreatedBy: null,
        paymentStatus: "none",
        createdBy: "self-signup",
        createdAt: serverTimestamp()
      };
      if(referralRep && referralKind === "team"){
        clientDoc.referredByTeamMemberUid = referralRep.id;
        clientDoc.referredByTeamMemberName = referralRep.fullName;
        clientDoc.referralCode = referralRep.accountCode;
        clientDoc.referredAt = serverTimestamp();
      }else if(referralRep){
        clientDoc.referredByRepId = referralRep.id;
        clientDoc.referredByRepName = referralRep.fullName;
        clientDoc.referralCode = referralRep.accountCode;
        clientDoc.referredAt = serverTimestamp();
      }
      await setDoc(doc(db, "users", uid), clientDoc);
      sendNotification("ADMIN_BROADCAST", "New client registration", `${clientDoc.businessName || email} created a new Invoice X Pro client account.`, "client-signup");
      if(referralRep){
        sendNotification(referralRep.id, "New referral 🎉",
          `${clientDoc.businessName || email} signed up through your referral link. You'll earn a commission when they go Premium.`, "referral-signup");
      }
      setFormMsg($("signUpMsg"), "Account created! Taking you in…", "success");
    }
    setTimeout(closeSignUp, 900);
  }catch(err){
    setFormMsg($("signUpMsg"), err.message || "Could not create account.", "error");
  }finally{
    btn.disabled = false; btn.textContent = "Create account";
  }
});
$("roleRepBtn").addEventListener("click", ()=>{ selectedRole="rep"; updateRoleUI(); });
$("roleClientBtn").addEventListener("click", ()=>{ selectedRole="client"; updateRoleUI(); });
$("roleAdminBtn").addEventListener("click", ()=>{ selectedRole="admin"; updateRoleUI(); });

$("forgotPasswordBtn").addEventListener("click", async ()=>{
  const email = $("loginEmail").value.trim();
  if(!email){ setFormMsg($("loginMsg"), "Enter your email above first.", "error"); return; }
  try{
    await sendPasswordResetEmail(auth, email);
    setFormMsg($("loginMsg"), "Password reset email sent.", "success");
  }catch(err){
    setFormMsg($("loginMsg"), err.message, "error");
  }
});

// Auto-provisioning helper: the very first time someone signs in on the
// Admin tab with an email/password combo that has no existing Auth account,
// this creates that Auth account AND its Firestore /users/{uid} admin
// profile automatically — no manual Firebase Console or Firestore setup
// is ever required. Once that account exists, future logins are a normal
// sign-in. This only applies to the Admin tab; representative accounts must
// still be created from the admin dashboard, by design.
// Disabled for security: anyone could previously create an admin account here.
async function bootstrapAdminAccount(){
  throw new Error("Admin accounts cannot be created from the sign-in screen.");
}

$("loginForm").addEventListener("submit", async (e)=>{
  e.preventDefault();
  const email = $("loginEmail").value.trim();
  const password = $("loginPassword").value;
  const btn = $("loginSubmitBtn");
  btn.disabled = true; btn.textContent = "Signing in…";
  setFormMsg($("loginMsg"), "", "");
  try{
    await signInWithEmailAndPassword(auth, email, password);
    closeModal();
    // routing handled by onAuthStateChanged
  }catch(err){
    const noSuchAccount = err.code === "auth/user-not-found" || err.code === "auth/invalid-credential";
    // SECURITY: admin accounts are never created from the sign-in screen.
    setFormMsg($("loginMsg"), "Sign in failed — check your email and password.", "error");
  }finally{
    btn.disabled = false; btn.textContent = "Sign in";
  }
});

// ---------- Logout handlers ----------
function wireLogout(id){
  $(id).addEventListener("click", async ()=>{
    if(unsubClients){ unsubClients(); unsubClients = null; }
    if(unsubReps){ unsubReps(); unsubReps = null; }
    if(unsubMaterials){ unsubMaterials(); unsubMaterials = null; }
    if(unsubShowcaseAdmin){ unsubShowcaseAdmin(); unsubShowcaseAdmin = null; }
    if(unsubNotifications){ unsubNotifications(); unsubNotifications = null; }
    if(unsubClientUserDoc){ unsubClientUserDoc(); unsubClientUserDoc = null; }
    if(unsubPaymentRequest){ unsubPaymentRequest(); unsubPaymentRequest = null; }
    if(unsubPremiumAdmin){ unsubPremiumAdmin(); unsubPremiumAdmin = null; }
    if(unsubReferralCommissions){ unsubReferralCommissions(); unsubReferralCommissions = null; }
    if(unsubSelfSignupClients){ unsubSelfSignupClients(); unsubSelfSignupClients = null; }
    if(unsubAdminClientDirectory){ unsubAdminClientDirectory(); unsubAdminClientDirectory = null; }
    $("notifPanel").classList.add("hidden");
    await signOut(auth);
  });
}
wireLogout("logoutBtn");
wireLogout("notAcceptedLogout");
wireLogout("clientPendingLogout");
wireLogout("userNotAvailableLogout");

// ---------- View switching ----------
function showLanding(){
  $("landing").classList.remove("hidden");
  $("app-shell").classList.remove("active");
  $("notAcceptedScreen").classList.add("hidden");
  $("userNotAvailableScreen").classList.add("hidden");
  $("clientPendingScreen").classList.add("hidden");
  $("adminDash").classList.add("hidden");
  $("repDash").classList.add("hidden");
  $("clientDash").classList.add("hidden");
}
function showNotAccepted(){
  $("landing").classList.add("hidden");
  $("app-shell").classList.remove("active");
  $("userNotAvailableScreen").classList.add("hidden");
  $("clientPendingScreen").classList.add("hidden");
  $("notAcceptedScreen").classList.remove("hidden");
}
function showClientPending(){
  $("landing").classList.add("hidden");
  $("app-shell").classList.remove("active");
  $("notAcceptedScreen").classList.add("hidden");
  $("userNotAvailableScreen").classList.add("hidden");
  $("clientPendingScreen").classList.remove("hidden");
}
function showUserNotAvailable(){
  $("landing").classList.add("hidden");
  $("app-shell").classList.remove("active");
  $("notAcceptedScreen").classList.add("hidden");
  $("clientPendingScreen").classList.add("hidden");
  $("userNotAvailableScreen").classList.remove("hidden");
}
function showAppShell(role){
  $("landing").classList.add("hidden");
  $("notAcceptedScreen").classList.add("hidden");
  $("userNotAvailableScreen").classList.add("hidden");
  $("clientPendingScreen").classList.add("hidden");
  $("app-shell").classList.add("active");
  $("adminDash").classList.toggle("hidden", role !== "admin");
  $("repDash").classList.toggle("hidden", role !== "rep");
  $("clientDash").classList.toggle("hidden", role !== "client");
  if(currentUser) initNotifications(currentUser.uid, role);
}

// ---------- Auth state / routing ----------
onAuthStateChanged(auth, async (user)=>{
  if(user) await loadCreditPackageSettings();
  $("authLoadingScreen").classList.add("hidden"); // auth resolved — safe to reveal real content now
  if(window.__isVerifyMode) return; // public certificate verification runs independent of login
  if(!user){
    currentUser = null; currentUserDoc = null;
    if(unsubClients){ unsubClients(); unsubClients = null; }
    if(unsubReps){ unsubReps(); unsubReps = null; }
    if(unsubMaterials){ unsubMaterials(); unsubMaterials = null; }
    if(unsubShowcaseAdmin){ unsubShowcaseAdmin(); unsubShowcaseAdmin = null; }
    if(unsubNotifications){ unsubNotifications(); unsubNotifications = null; }
    if(unsubClientUserDoc){ unsubClientUserDoc(); unsubClientUserDoc = null; }
    if(unsubPaymentRequest){ unsubPaymentRequest(); unsubPaymentRequest = null; }
    if(unsubPremiumAdmin){ unsubPremiumAdmin(); unsubPremiumAdmin = null; }
    if(unsubReferralCommissions){ unsubReferralCommissions(); unsubReferralCommissions = null; }
    if(unsubSelfSignupClients){ unsubSelfSignupClients(); unsubSelfSignupClients = null; }
    if(unsubAdminClientDirectory){ unsubAdminClientDirectory(); unsubAdminClientDirectory = null; }
    if(unsubMyFeedback){ unsubMyFeedback(); unsubMyFeedback = null; }
    if(unsubFeedbackAdmin){ unsubFeedbackAdmin(); unsubFeedbackAdmin = null; }
    showLanding();
    return;
  }
  currentUser = user;
  try{
    const userSnap = await getDoc(doc(db, "users", user.uid));
    if(!userSnap.exists()){
      $("debugInfo").textContent = `No profile document found for UID: ${user.uid}`;
      showUserNotAvailable();
      return;
    }
    const data = userSnap.data();
    currentUserDoc = data;
    window.dispatchEvent(new Event("ixp-user-profile-ready"));
    recordAppSeen();
    const standaloneNow = window.matchMedia && window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    if(standaloneNow && data.appInstalled !== true){ recordAppInstallation(); }

    $("whoName").textContent = data.fullName || user.email;
    $("whoRole").textContent = data.role === "admin" ? "Administrator" : (data.role === "client" ? "Client" : (data.role === "teamMember" ? (data.teamRole || "Team Member") : (data.role === "teamApplicant" ? "Team Applicant" : "Representative")));
    $("avatarInitial").textContent = initials(data.fullName || user.email);

    if(data.role === "teamMember" || data.role === "teamApplicant") {
      showAppShell("client");
      setTimeout(()=>{
        if(typeof ixpTeamShowWorkspace === "function") ixpTeamShowWorkspace();
        const sub = typeof ixpTeamEl === "function" ? ixpTeamEl("ixptWorkspaceSub") : null;
        if(sub) sub.textContent = data.role === "teamMember"
          ? "Welcome, "+(data.fullName||user.email)+" — "+(data.teamRole||"Team Member")
          : "Welcome, "+(data.fullName||user.email)+" — Application pending review";
      },150);
      return;
    } else if(data.role === "admin"){
      showAppShell("admin");
      try{ initAdminDashboard(); }
      catch(dashErr){ console.error(dashErr); toast("Dashboard error: " + (dashErr.message || dashErr)); }
    } else if(data.role === "rep"){
      if(data.status === "accepted"){
        showAppShell("rep");
        try{ initRepDashboard(user.uid, data); }
        catch(dashErr){ console.error(dashErr); toast("Dashboard error: " + (dashErr.message || dashErr)); }
      } else {
        showNotAccepted();
      }
    } else if(data.role === "client"){
      try{
        const clientRecordId = data.clientRecordId;
        if(!clientRecordId){
          // Self-signed-up client (no rep submission behind them) — instant
          // access, gated only by the freemium document limit, not admin approval.
          showAppShell("client");
          try{ initClientDashboard(null, null); }
          catch(dashErr){ console.error(dashErr); toast("Dashboard error: " + (dashErr.message || dashErr)); }
        } else {
          const clientSnap = await getDoc(doc(db, "clients", clientRecordId));
          if(!clientSnap.exists()){
            $("debugInfo").textContent = "Client profile has no linked submission record.";
            showUserNotAvailable();
            return;
          }
          const clientRecord = clientSnap.data();
          if(clientRecord.approvalStatus === "approved"){
            showAppShell("client");
            try{ initClientDashboard(clientRecordId, clientRecord); }
            catch(dashErr){ console.error(dashErr); toast("Dashboard error: " + (dashErr.message || dashErr)); }
          } else {
            showClientPending();
          }
        }
      }catch(dashErr){
        console.error(dashErr);
        showUserNotAvailable();
      }
    } else {
      $("debugInfo").textContent = `Profile found but role is "${data.role}" (expected "admin", "rep", or "client").`;
      showUserNotAvailable();
    }
  }catch(err){
    console.error(err);
    $("debugInfo").textContent = `Error reading profile (UID: ${user.uid}): ${err.code || ""} ${err.message || err}`;
    showUserNotAvailable();
  }
});

// ================= ADMIN DASHBOARD =================
function initAdminDashboard(){
  initViralMarketingAdmin();
  loadCreditPackageSettings().then(()=>{creditPackageEditorDraft=JSON.parse(JSON.stringify(CREDIT_PACKAGES));renderCreditPackageEditor();});
  wireCreditPackageEditor();
  loadReps();
  loadClientsForAdmin();
  loadSelfSignupClientsForAdmin();
  loadAdminClientDirectory();
  loadMaterialsForAdmin();
  loadCommissionRates();
  loadPremiumPricing();
  loadPremiumRequestsForAdmin();
  loadCreditPurchasesForAdmin();
  loadClientPromotionsForAdmin();
  initRecognitionModuleAdmin();
  loadFeedbackForAdmin();
  loadShowcaseForAdmin();
}

async function loadReps(){
  if(unsubReps) unsubReps();
  const q = query(collection(db, "users"), where("role","==","rep"));
  unsubReps = onSnapshot(q, (snap)=>{
    const reps = [];
    snap.forEach(d=> reps.push({ id: d.id, ...d.data() }));
    renderRepTable(reps);
    $("statRepCount").textContent = reps.length;
    window.__repsById = Object.fromEntries(reps.map(r=>[r.id, r]));
  }, (err)=> console.error(err));
}

function renderRepTable(reps){
  const tbody = $("repTableBody");
  tbody.innerHTML = "";
  $("repEmptyState").classList.toggle("hidden", reps.length > 0);
  $("repListHint").textContent = `${reps.length} representative${reps.length===1?"":"s"}`;
  reps.sort((a,b)=> (b.createdAt?.seconds||0) - (a.createdAt?.seconds||0));
  for(const r of reps){
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td data-label="Name">${escapeHtml(r.fullName||"—")}<div style="font-size:11px;color:rgba(15,26,46,.55);overflow-wrap:anywhere">${escapeHtml(r.email||"")}</div></td>
      <td class="mono" data-label="Code">${escapeHtml(r.accountCode||"—")}</td>
      <td data-label="Branch">${escapeHtml(r.branch||"—")}</td>
      <td data-label="Status"><span class="status-chip ${r.status==="accepted"?"approved":"pending"}">${r.status||"pending"}</span></td>
      <td data-label="Wallet">₦${(Number(r.wallet)||0).toLocaleString()}</td>
      <td data-label="Actions" class="rep-actions-cell">
        ${r.status === "accepted"
          ? `<button class="btn-sm reject" data-uid="${r.id}" data-action="hold">Hold</button>`
          : `<button class="btn-sm confirm" data-uid="${r.id}" data-action="accept">Accept</button>`}
        <button class="btn-sm confirm" data-uid="${r.id}" data-action="pay">Pay commission</button>
        <button class="btn-sm reject" data-uid="${r.id}" data-action="delete">Delete</button>
      </td>`;
    tbody.appendChild(tr);
  }
  tbody.querySelectorAll("button[data-action]").forEach(btn=>{
    btn.addEventListener("click", async ()=>{
      const uid = btn.dataset.uid;
      const action = btn.dataset.action;
      if(action === "pay"){ ixpAdminPayRep(window.__repsById?.[uid]); return; }
      if(action === "delete"){
        const rep = window.__repsById?.[uid];
        if(!confirm(`Delete ${rep?.fullName || "this representative"}? This removes their login access immediately. Their referral link stops working, but clients they already referred and their past commission history stay on record. Note: this only removes their Invoice X Pro profile — their original sign-in email/password (Firebase Auth account) can't be deleted from this app and would need to be removed from the Firebase console if you want it fully gone.`)) return;
        try{
          await deleteDoc(doc(db, "users", uid));
          toast("Representative deleted.");
        }catch(err){ toast("Could not delete representative."); }
        return;
      }
      const newStatus = action === "accept" ? "accepted" : "pending";
      try{
        if(newStatus === "accepted"){
          const [agreementSnap,photoSnap]=await Promise.all([getDoc(doc(db,"repAgreements",uid)),getDoc(doc(db,"recruitmentPhotos",uid))]);
          if(!agreementSnap.exists() || agreementSnap.data()?.accepted!==true){toast("Representative must accept the agreement before approval.");return;}
          if(!photoSnap.exists() || !photoSnap.data()?.fileId){toast("Representative photograph is required before approval.");return;}
        }
        await updateDoc(doc(db,"users",uid), { status: newStatus, updatedAt: serverTimestamp() });
        toast(newStatus === "accepted" ? "Representative accepted." : "Representative put on hold.");
        if(newStatus === "accepted"){
          sendNotification(uid, "Account accepted 🎉", "Your representative account has been accepted. You can now log in and start submitting clients.", "rep-accepted");
        }
      }catch(err){ toast("Could not update representative."); }
    });
  });
}

$("syncRepProfilesBtn")?.addEventListener("click", async ()=>{
  const btn = $("syncRepProfilesBtn");
  btn.disabled = true; btn.textContent = "Syncing…";
  try{
    const reps = Object.values(window.__repsById || {});
    let count = 0;
    for(const r of reps){
      if(!r.accountCode) continue;
      await setDoc(doc(db, "repProfiles", r.accountCode), { uid: r.id, fullName: r.fullName || r.email || "", accountCode: r.accountCode });
      count++;
    }
    toast(`Synced ${count} representative referral code${count===1?"":"s"}.`);
  }catch(err){ toast("Could not sync referral codes."); }
  btn.disabled = false; btn.textContent = "Sync referral codes";
});

$("createRepForm").addEventListener("submit", async (e)=>{
  e.preventDefault();
  const btn = $("createRepBtn");
  btn.disabled = true; btn.textContent = "Creating…";
  setFormMsg($("createRepMsg"), "", "");
  $("credBox").classList.add("hidden");

  const fullName = $("repFullName").value.trim();
  const email = $("repEmail").value.trim();
  const phone = $("repPhone").value.trim();
  const branch = $("repBranch").value.trim();
  const status = "pending";
  let password = $("repPassword").value.trim();
  const generatedPassword = !password;
  if(!password) password = genPassword();
  const accountCode = genCode("REP");
  const refNumber = genCode("REF");

  try{
    // Create the rep in a secondary, isolated auth context so the admin
    // session is not replaced. IMPORTANT: force in-memory persistence on
    // this secondary instance — Firebase's default browser persistence is
    // keyed by API key (not by app name), so two app instances against the
    // same project can otherwise collide and corrupt each other's stored
    // session. In-memory persistence keeps this secondary session fully
    // isolated and disposable.
    const secondaryApp = initializeApp(firebaseConfig, "secondary-" + Date.now());
    const secondaryAuth = getAuth(secondaryApp);
    await setPersistence(secondaryAuth, inMemoryPersistence);
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
    const uid = cred.user.uid;
    await signOut(secondaryAuth);

    await setDoc(doc(db, "users", uid), {
      fullName, email, phone, branch,
      role: "rep",
      status,
      accountCode,
      refNumber,
      createdBy: currentUser?.uid || "admin",
      createdAt: serverTimestamp()
    });
    try{
      await setDoc(doc(db, "repProfiles", accountCode), { uid, fullName: fullName || email, accountCode });
    }catch(profileErr){ console.error("repProfiles write failed:", profileErr); }

    // Verify the write actually landed before telling the admin it worked —
    // catches silent permission issues instead of showing a false success.
    const verifySnap = await getDoc(doc(db, "users", uid));
    if(!verifySnap.exists()){
      throw new Error("Profile write could not be verified. Check Firestore rules are published.");
    }

    setFormMsg($("createRepMsg"), "Representative account created and verified.", "success");
    $("credBox").classList.remove("hidden");
    $("credBox").innerHTML = `
      <div><b>Email:</b> ${escapeHtml(email)}</div>
      <div><b>Password:</b> ${escapeHtml(password)}</div>
      <div><b>Account code:</b> ${escapeHtml(accountCode)}</div>
      <div><b>Reference number:</b> ${escapeHtml(refNumber)}</div>
      <div><b>Status:</b> Pending — applicant must complete the agreement and photo steps before approval</div>
    `;
    $("createRepForm").reset();
  }catch(err){
    setFormMsg($("createRepMsg"), err.message || "Could not create representative.", "error");
  }finally{
    btn.disabled = false; btn.textContent = "Create representative";
  }
});

async function loadClientsForAdmin(){
  if(unsubClients) unsubClients();
  const q = query(collection(db, "clients"));
  unsubClients = onSnapshot(q, (snap)=>{
    const clients = [];
    snap.forEach(d=> clients.push({ id:d.id, ...d.data() }));
    renderClientTableAdmin(clients);
    allClientsCache = clients; // used by the Recognition & Awards module for rankings
    const pending = clients.filter(c=>c.paymentStatus === "pending").length;
    const confirmed = clients.filter(c=>c.paymentStatus === "confirmed").length;
    const approved = clients.filter(c=>c.approvalStatus === "approved").length;
    $("statPendingClients").textContent = pending;
    $("statConfirmedClients").textContent = confirmed;
    $("statApprovedClients").textContent = approved;
  }, (err)=> console.error(err));
}

function renderClientTableAdmin(clients){
  const tbody = $("clientTableBodyAdmin");
  tbody.innerHTML = "";
  $("clientEmptyStateAdmin").classList.toggle("hidden", clients.length > 0);
  clients.sort((a,b)=> (b.createdAt?.seconds||0) - (a.createdAt?.seconds||0));
  for(const c of clients){
    const tr = document.createElement("tr");
    const paymentConfirmed = c.paymentStatus === "confirmed";
    const paymentRejected = c.paymentStatus === "rejected";
    const approved = c.approvalStatus === "approved";
    const rejected = c.approvalStatus === "rejected";
    tr.innerHTML = `
      <td>${escapeHtml(c.clientName||"—")}<div style="font-size:11px;color:rgba(15,26,46,.45)">${escapeHtml(c.phone||"")}</div></td>
      <td>${escapeHtml(c.repName||"—")}</td>
      <td>${escapeHtml(c.package||"—")}<div style="font-size:11px;color:rgba(15,26,46,.45);">₦${Number(c.packageAmount||0).toLocaleString()}</div></td>
      <td class="mono">${escapeHtml(c.repAccountNumber||"—")}</td>
      <td><span class="status-chip ${c.paymentStatus==="confirmed"?"confirmed":(c.paymentStatus==="rejected"?"rejected":"pending")}">${c.paymentStatus||"pending"}</span>${c.paymentReference ? `<div style="font-size:10.5px; color:rgba(15,26,46,.5); margin-top:4px;" class="mono">ref: ${escapeHtml(c.paymentReference)}<br/>₦${Number(c.paidAmount||0).toLocaleString()} paid</div>` : ""}</td>
      <td><span class="status-chip ${approved?"approved":(rejected?"rejected":"pending")}">${c.approvalStatus||"pending"}</span></td>
      <td class="mono">${c.commissionAmount!=null ? "₦"+Number(c.commissionAmount).toLocaleString() : "—"}</td>
      <td><input class="note-input" data-id="${c.id}" placeholder="Add note" value="${escapeHtml(c.adminNote||"")}" /></td>
      <td style="white-space:nowrap;">
        <button class="btn-sm confirm" data-id="${c.id}" data-action="confirm-payment" ${paymentConfirmed?"disabled":""}>Confirm payment</button>
        <button class="btn-sm approve" data-id="${c.id}" data-action="approve" ${(!paymentConfirmed || approved)?"disabled":""}>Approve</button>
        <button class="btn-sm reject" data-id="${c.id}" data-action="reject">Reject</button>
        <button class="btn-sm reject" data-id="${c.id}" data-action="delete">Delete</button>
      </td>`;
    tbody.appendChild(tr);
  }

  tbody.querySelectorAll("input.note-input").forEach(inp=>{
    inp.addEventListener("change", async ()=>{
      try{
        await updateDoc(doc(db,"clients",inp.dataset.id), { adminNote: inp.value, updatedAt: serverTimestamp() });
        toast("Note saved.");
      }catch(err){ toast("Could not save note."); }
    });
  });

  tbody.querySelectorAll("button[data-action]").forEach(btn=>{
    btn.addEventListener("click", async ()=>{
      const id = btn.dataset.id;
      const action = btn.dataset.action;
      const ref = doc(db, "clients", id);
      if(action === "delete"){
        const client = clients.find(c=>c.id===id);
        if(!confirm(`Delete ${client?.clientName || "this client"}? This removes their submission record permanently. If their account was already approved, it also removes their login access. This can't be undone.`)) return;
        try{
          await deleteDoc(ref);
          if(client?.clientUid){
            try{ await deleteDoc(doc(db, "users", client.clientUid)); }catch(e){ /* profile may not exist — fine */ }
          }
          toast("Client record deleted.");
        }catch(err){ toast("Could not delete client."); }
        return;
      }
      try{
        if(action === "confirm-payment"){
          const snap = await getDoc(ref);
          const data = snap.data();
          await updateDoc(ref, { paymentStatus: "confirmed", updatedAt: serverTimestamp() });
          toast("Payment marked as confirmed.");
          sendNotification(data.repId, "Payment confirmed",
            `Payment for ${data.clientName} has been confirmed. You can now wait for admin approval.`, "payment-confirmed");
        } else if(action === "approve"){
          try{
            const result = await approveClientAndCreditCommission(id);
            if(result.alreadyApproved){
              toast("Already approved.");
            } else {
              toast(`Client approved — ₦${result.amount.toLocaleString()} credited to ${result.repName}.`);
              recalcRankingForRep(result.repId);
              sendNotification(result.repId, "Client approved 🎉",
                `${result.clientName} was approved — ₦${result.amount.toLocaleString()} commission credited to your wallet.`, "approved");
              if(result.clientUid){
                sendNotification(result.clientUid, "You're approved!",
                  `Your account is approved. Log in to create your invoices and receipts.`, "client-approved");
              }
            }
          }catch(err){
            toast(err.message || "Could not approve.");
          }
        } else if(action === "reject"){
          const snap = await getDoc(ref);
          const data = snap.data();
          await updateDoc(ref, { approvalStatus: "rejected", updatedAt: serverTimestamp() });
          toast("Client rejected.");
          recalcRankingForRep(data.repId);
          sendNotification(data.repId, "Client rejected",
            `${data.clientName} was not approved. Check the admin note for details.`, "rejected");
        }
      }catch(err){ toast("Action failed."); }
    });
  });
}

// Self-signup clients live directly in `users` (role: "client") with no
// linked `clients` record — this covers both plain self-signups and
// referral-link signups, which the table above never showed since it only
// reads the legacy rep-submitted `clients` collection.
async function loadSelfSignupClientsForAdmin(){
  if(unsubSelfSignupClients) unsubSelfSignupClients();
  const q = query(collection(db, "users"), where("role","==","client"));
  unsubSelfSignupClients = onSnapshot(q, (snap)=>{
    const items = [];
    snap.forEach(d=>{
      const data = d.data();
      if(!data.clientRecordId) items.push({ id: d.id, ...data }); // exclude legacy rep-submitted clients, already shown above
    });
    renderSelfSignupClientsAdmin(items);
  }, (err)=> console.error(err));
}

function renderSelfSignupClientsAdmin(items){
  const tbody = $("selfSignupClientTableBody");
  tbody.innerHTML = "";
  $("selfSignupClientEmptyState").classList.toggle("hidden", items.length > 0);
  items.sort((a,b)=> (b.createdAt?.seconds||0) - (a.createdAt?.seconds||0));
  for(const c of items){
    const tr = document.createElement("tr");
    const premium = (c.premiumPlan && c.premiumPlan !== "none") ? c.premiumPlan : "Free";
    tr.innerHTML = `
      <td>${escapeHtml(c.businessName || c.fullName || "—")}</td>
      <td>${escapeHtml(c.email || "—")}</td>
      <td>${escapeHtml(c.referredByRepName || "—")}</td>
      <td><span class="status-chip ${premium==="Free"?"pending":"approved"}">${escapeHtml(premium)}</span></td>
      <td>${fmtDate(c.createdAt)}</td>
      <td><button class="btn-sm reject" data-id="${c.id}">Delete</button></td>`;
    tbody.appendChild(tr);
  }
  tbody.querySelectorAll("button[data-id]").forEach(btn=>{
    btn.addEventListener("click", async ()=>{
      const client = items.find(c=>c.id===btn.dataset.id);
      if(!confirm(`Delete ${client?.businessName || client?.email || "this client"}? This removes their login access immediately and can't be undone. Note: this only removes their Invoice X Pro profile — the underlying sign-in email/password (Firebase Auth account) can't be deleted from this app and would need to be removed from the Firebase console if you want it fully gone.`)) return;
      try{
        await deleteDoc(doc(db, "users", btn.dataset.id));
        toast("Client deleted.");
      }catch(err){ toast("Could not delete client."); }
    });
  });
}

// ================= REP DASHBOARD =================
function initRepDashboard(uid, data){
  $("repWelcomeName").textContent = (data.fullName || "").split(" ")[0] || "there";
  $("repStatStatus").textContent = data.status || "—";
  initRecognitionModuleRep(uid);
  const commissions = Number(data.commissions) || 0;
  const wallet = Number(data.wallet) || 0;
  $("repStatCommissions").textContent = ngn(commissions);
  $("repStatWallet").textContent = ngn(wallet);
  loadClientsForRep(uid);
  loadMaterialsForRep();
  loadReferralEarningsForRep(uid, data);
  initViralMarketingForRep(uid, data);
  if($("repBankName")) $("repBankName").value = data.bankName || "";
  if($("repAccountName")) $("repAccountName").value = data.accountName || "";
  if($("repAccountNumber")) $("repAccountNumber").value = data.accountNumber || "";
  const repBankForm = $("repBankForm");
  if(repBankForm && !repBankForm.dataset.wired){
    repBankForm.dataset.wired = "1";
    repBankForm.addEventListener("submit", async (e)=>{
      e.preventDefault();
      const msg = $("repBankMsg");
      msg.textContent = "Saving…";
      try{
        await updateDoc(doc(db,"users",uid), {
          bankName: $("repBankName").value.trim(),
          accountName: $("repAccountName").value.trim(),
          accountNumber: $("repAccountNumber").value.trim(),
          updatedAt: serverTimestamp()
        });
        setFormMsg(msg, "Bank details saved.", "success");
      }catch(err){ setFormMsg(msg, err.message || "Could not save bank details.", "error"); }
    });
  }
}

// ================= INVOICE X PRO CREATIVE STUDIO =================
function ixpViralSetStatus(label, kind="pending"){
  const el=$("ixpViralStatus"); if(!el) return;
  el.textContent=label; el.className="status-chip "+(kind==="success"?"approved":kind==="error"?"rejected":"pending");
}
async function ixpViralApi(path, payload={}){
  if(!currentUser) throw new Error("Please sign in again to access your Creative Studio.");
  const token=await currentUser.getIdToken(true);
  const response=await fetch(IXP_PUSH_WORKER_URL+path,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(payload)});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.ok) throw new Error(data.detail ? `${data.error||"Campaign service error"}: ${data.detail}` : (data.error||"Campaign service returned HTTP "+response.status));
  return data;
}
function initViralMarketingForRep(uid, profile){
  const root=$("ixpViralRepPanel");if(!root)return;
  const code=String(profile.accountCode||"").trim().toUpperCase(),name=String(profile.fullName||profile.name||currentUser?.displayName||"Invoice X Pro Representative").trim();
  const link="https://wisdomdigitalhub.github.io/invoice-x-pro-technology-dashboard/?ref="+encodeURIComponent(code);
  const captionFallback=`Your business deserves a smarter way to work. Discover Invoice X Pro for professional invoicing, receipts and everyday business tools.\n\nCreate your account here: ${link}\nUse my personal referral code: ${code}\n\nSmart Business. Better Management.\n#InvoiceXPro #BusinessGrowth #SmallBusiness`;
  $("ixpViralCode").textContent=code||"CODE NOT FOUND";$("ixpViralCaption").value=captionFallback;
  const copy=value=>navigator.clipboard?.writeText(value).then(()=>toast("Copied successfully.")).catch(()=>toast("Copy was not available on this device."));
  $("ixpViralCopyCode").onclick=()=>copy(code);$("ixpViralCopyCaption").onclick=()=>copy($("ixpViralCaption").value);
  const refresh=async()=>{
    const btn=$("ixpViralRefreshBtn");if(btn){btn.disabled=true;btn.textContent="Checking video…";}
    ixpViralSetStatus("Checking today's video");
    try{
      const result=await ixpViralApi("/marketing/rep/daily",{}),item=result.campaign||{};
      if(item.headline)$("ixpViralHeadline").textContent=item.headline;if(item.script)$("ixpViralScript").textContent=item.script;
      if(item.referralCode)$("ixpViralCode").textContent=item.referralCode;if(item.caption)$("ixpViralCaption").value=item.caption;
      const video=$("ixpViralVideo"),placeholder=$("ixpViralVideoPlaceholder"),download=$("ixpViralDownloadBtn"),share=$("ixpViralShareBtn");
      if(item.status==="succeeded"&&item.videoUrl){
        video.src=item.videoUrl;video.style.display="block";video.load();placeholder.style.display="none";
        download.href=item.videoUrl;download.download=`Invoice-X-Pro-${item.referralCode||code}-${item.campaignDate||new Date().toISOString().slice(0,10)}.mp4`;download.style.display="inline-flex";
        share.disabled=false;share.onclick=()=>{const text=$("ixpViralCaption").value;window.open("https://wa.me/?text="+encodeURIComponent(text+"\n\nVideo: "+item.videoUrl),"_blank","noopener");};
        ixpViralSetStatus("Your MP4 video is ready","success");$("ixpViralHelp").textContent="Your finished MP4 with original background music is stored in Cloudinary. Download it or share the video link and caption.";
      }else{
        video.removeAttribute("src");video.style.display="none";placeholder.style.display="block";download.style.display="none";share.disabled=true;
        const label=item.status==="rendering"?"Your video is being rendered and uploaded…":item.status==="failed"?"Today's video encountered an error. Refresh later or contact the administrator.":"Your personalised video is queued for automatic cloud generation.";
        ixpViralSetStatus(item.status==="failed"?"Video generation failed":"Video generation in progress",item.status==="failed"?"error":"pending");$("ixpViralHelp").textContent=label;
        placeholder.querySelector("div:nth-child(2)").textContent="Your personal video is being prepared automatically";
      }
    }catch(err){ixpViralSetStatus("Could not load video status","error");$("ixpViralHelp").textContent=err.message||"Please try again later.";}
    finally{if(btn){btn.disabled=false;btn.textContent="↻ Refresh video status";}}
  };
  $("ixpViralRefreshBtn").onclick=refresh;refresh();
  if(root.dataset.polling!=="1"){root.dataset.polling="1";window.setInterval(()=>{if(document.visibilityState==="visible")refresh();},60000);}
}
function initViralMarketingAdmin(){
  const btn=$("ixpViralAdminGenerate");if(!btn||btn.dataset.wired)return;btn.dataset.wired="1";
  btn.addEventListener("click",async()=>{btn.disabled=true;btn.textContent="Starting video generation…";const resultEl=$("ixpViralAdminResult"),status=$("ixpViralAdminStatus");if(resultEl)resultEl.textContent="Queuing personalised MP4 rendering for approved representatives and active Team members…";
    try{const result=await ixpViralApi("/admin/marketing/generate-daily",{});if(resultEl)resultEl.textContent=`Started cloud video generation · ${result.processed||0} people eligible (${result.acceptedRepresentatives||0} representatives + ${result.activeTeamMembers||0} active Team members) · ${result.queued||0} queued · ${result.ready||0} already ready`;if(status){status.textContent="Video generation started";status.className="status-chip approved";}}
    catch(err){if(resultEl)resultEl.textContent=err.message||"Could not prepare campaigns.";if(status){status.textContent="Action failed";status.className="status-chip rejected";}}
    finally{btn.disabled=false;btn.textContent="Generate today's videos";}
  });
}

// ---------- Referral Earnings (self-signup referral link → Premium commission) ----------
function loadReferralEarningsForRep(uid, data){
  const link = `${window.location.origin}${window.location.pathname}?ref=${encodeURIComponent(data.accountCode || "")}`;
  $("repReferralLinkOut").textContent = link;
  $("copyReferralLinkBtn").onclick = ()=>{
    navigator.clipboard?.writeText(link).then(()=> toast("Referral link copied — share it with businesses you refer."))
      .catch(()=> toast("Could not copy link."));
  };
  $("repReferralCommission").textContent = ngn(Number(data.commissions) || 0);
  $("repReferralWallet").textContent = ngn(Number(data.wallet) || 0);

  // Referred / Premium client counts — read once (not a live listener) to
  // keep this lightweight; it refreshes every time the rep dashboard loads.
  (async ()=>{
    try{
      const q = query(collection(db, "users"), where("role","==","client"), where("referredByRepId","==",uid));
      const snap = await getDocs(q);
      let premiumCount = 0;
      snap.forEach(d=>{ if((d.data().premiumPlan||"none") !== "none") premiumCount++; });
      $("repReferredClientCount").textContent = snap.size;
      $("repPremiumClientCount").textContent = premiumCount;
    }catch(err){ console.error(err); }
  })();

  if(unsubReferralCommissions) unsubReferralCommissions();
  const cq = query(collection(db, "commissions"), where("repId","==",uid), orderBy("createdAt","desc"));
  unsubReferralCommissions = onSnapshot(cq, (snap)=>{
    const rows = [];
    snap.forEach(d=> rows.push({ id: d.id, ...d.data() }));
    const tbody = $("referralCommissionHistoryBody");
    tbody.innerHTML = "";
    $("referralCommissionEmptyState").classList.toggle("hidden", rows.length > 0);
    const pkgLabels = { invoice: "Invoice only", receipt: "Receipt only", both: "Both" };
    for(const r of rows){
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${escapeHtml(r.clientName||"—")}</td>
        <td>${escapeHtml(pkgLabels[r.premiumPackage] || r.premiumPackage || "—")}</td>
        <td class="mono">${ngn(r.paymentAmount||0)}</td>
        <td class="mono">${ngn(r.commissionAmount||0)}</td>
        <td>${fmtDate(r.createdAt)}</td>
        <td><span class="status-chip approved">${escapeHtml(r.status||"paid")}</span></td>`;
      tbody.appendChild(tr);
    }
  }, (err)=> console.error(err));
}

$("submitClientForm").addEventListener("submit", async (e)=>{
  e.preventDefault();
  if(!currentUser || !currentUserDoc) return;
  const btn = $("submitClientBtn");
  btn.disabled = true; btn.textContent = "Submitting…";
  setFormMsg($("submitClientMsg"), "", "");
  try{
    const email = $("cEmail").value.trim();
    const password = $("cClientPassword").value;
    const businessName = $("cBusinessName").value.trim();

    // Create the client's own login account now, using a short-lived secondary
    // Firebase app instance — same pattern used for representative account
    // creation — so the rep's own session is never disturbed.
    const secondaryApp = initializeApp(firebaseConfig, "secondary-" + Date.now());
    const secondaryAuth = getAuth(secondaryApp);
    await setPersistence(secondaryAuth, inMemoryPersistence);
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
    const clientUid = cred.user.uid;
    await signOut(secondaryAuth);

    const newClientRef = await addDoc(collection(db, "clients"), {
      repId: currentUser.uid,
      repName: currentUserDoc.fullName || currentUser.email,
      clientName: $("cName").value.trim(),
      businessName,
      phone: $("cPhone").value.trim(),
      email,
      address: $("cAddress").value.trim(),
      package: $("cPackage").value.trim(),
      packageAmount: Number($("cPackageAmount").value) || 0,
      repAccountNumber: $("cRepAccountNumber").value.trim(),
      documentAccess: $("cDocumentAccess").value,
      clientUid,
      notes: $("cNotes").value.trim(),
      paymentStatus: "pending",
      approvalStatus: "pending",
      adminNote: "",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    // The client's own profile doc — role "client", linked back to this
    // specific submission. Portal access unlocks once that submission's
    // approvalStatus becomes "approved" (checked at login time).
    await setDoc(doc(db, "users", clientUid), {
      role: "client",
      email,
      fullName: businessName,
      businessName,
      clientRecordId: newClientRef.id,
      credits: STARTING_CREDITS,
      creditsExpireAt: new Date(Date.now() + CREDIT_EXPIRY_DAYS*24*60*60*1000),
      premiumPlan: "none",
      premiumExpiresAt: null,
      paymentStatus: "none",
      createdBy: currentUser.uid,
      createdAt: serverTimestamp()
    });

    setFormMsg($("submitClientMsg"), "Client submitted, with their app login ready. Awaiting admin payment confirmation.", "success");
    sendNotification("ADMIN_BROADCAST", "New client submitted",
      `${currentUserDoc.fullName || currentUser.email} submitted ${$("cName").value.trim()} — ₦${(Number($("cPackageAmount").value)||0).toLocaleString()} package.`,
      "client-submitted");
    $("submitClientForm").reset();
  }catch(err){
    setFormMsg($("submitClientMsg"), err.message || "Could not submit client.", "error");
  }finally{
    btn.disabled = false; btn.textContent = "Submit client";
  }
});

async function loadClientsForRep(uid){
  if(unsubClients) unsubClients();
  const q = query(collection(db, "clients"), where("repId","==",uid));
  unsubClients = onSnapshot(q, (snap)=>{
    const clients = [];
    snap.forEach(d=> clients.push({ id:d.id, ...d.data() }));
    renderClientTableRep(clients);
    $("repStatClientCount").textContent = clients.length;
  }, (err)=> console.error(err));
}

function renderClientTableRep(clients){
  const tbody = $("clientTableBodyRep");
  tbody.innerHTML = "";
  $("clientEmptyStateRep").classList.toggle("hidden", clients.length > 0);
  clients.sort((a,b)=> (b.createdAt?.seconds||0) - (a.createdAt?.seconds||0));
  for(const c of clients){
    const approved = c.approvalStatus === "approved";
    const rejected = c.approvalStatus === "rejected";
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${escapeHtml(c.clientName||"—")}</td>
      <td>${escapeHtml(c.package||"—")}<div style="font-size:11px;color:rgba(15,26,46,.45);">₦${Number(c.packageAmount||0).toLocaleString()}</div></td>
      <td class="mono">${escapeHtml(c.repAccountNumber||"—")}</td>
      <td><span class="status-chip ${c.paymentStatus==="confirmed"?"confirmed":(c.paymentStatus==="rejected"?"rejected":"pending")}">${c.paymentStatus||"pending"}</span></td>
      <td><span class="status-chip ${approved?"approved":(rejected?"rejected":"pending")}">${c.approvalStatus||"pending"}</span></td>
      <td class="mono">${c.commissionAmount!=null ? ngn(c.commissionAmount) : "—"}</td>
      <td>${fmtDate(c.createdAt)}</td>
      <td>${c.paymentStatus==="pending" ? `<button type="button" class="btn-sm approve" data-action="paylink" data-id="${c.id}">Copy payment link</button>` : "—"}</td>`;
    tbody.appendChild(tr);
  }
  tbody.querySelectorAll("button[data-action='paylink']").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      const link = `${window.location.origin}${window.location.pathname}?pay=${encodeURIComponent(btn.dataset.id)}`;
      navigator.clipboard?.writeText(link).then(()=> toast("Payment link copied — send it to your client."))
        .catch(()=> toast("Could not copy link."));
    });
  });
}

// ================= MARKETING MATERIALS =================
async function loadMaterialsForAdmin(){
  if(unsubMaterials) unsubMaterials();
  const q = query(collection(db, "materials"), orderBy("createdAt","desc"));
  unsubMaterials = onSnapshot(q, (snap)=>{
    const materials = [];
    snap.forEach(d=> materials.push({ id:d.id, ...d.data() }));
    renderMaterialsGrid(materials, "materialsGridAdmin", "materialsEmptyStateAdmin", true);
  }, (err)=> console.error(err));
}

async function loadMaterialsForRep(){
  if(unsubMaterials) unsubMaterials();
  const q = query(collection(db, "materials"), orderBy("createdAt","desc"));
  unsubMaterials = onSnapshot(q, (snap)=>{
    const materials = [];
    snap.forEach(d=> materials.push({ id:d.id, ...d.data() }));
    renderMaterialsGrid(materials, "materialsGridRep", "materialsEmptyStateRep", false);
  }, (err)=> console.error(err));
}

function renderMaterialsGrid(materials, gridId, emptyId, isAdmin){
  const grid = $(gridId);
  if(!grid) return;
  grid.innerHTML = "";
  $(emptyId).classList.toggle("hidden", materials.length > 0);
  for(const m of materials){
    const ext = (m.fileName || "file").split(".").pop().slice(0,4).toUpperCase();
    const sizeKb = m.fileSize ? Math.round(m.fileSize/1024) : null;
    const card = document.createElement("div");
    card.className = "material-card";
    card.innerHTML = `
      <div class="material-icon">${escapeHtml(ext)}</div>
      <div class="material-title">${escapeHtml(m.title || "Untitled")}</div>
      <div class="material-meta">${fmtDate(m.createdAt)}${sizeKb ? ` · ${sizeKb}KB` : ""}</div>
      <div class="material-actions">
        <a href="${m.fileData}" download="${escapeHtml(m.fileName || "material")}" class="material-download">Download</a>
        ${isAdmin ? `<button type="button" class="material-delete" data-id="${m.id}">Delete</button>` : ""}
      </div>`;
    grid.appendChild(card);
  }
  if(isAdmin){
    grid.querySelectorAll("button.material-delete").forEach(btn=>{
      btn.addEventListener("click", async ()=>{
        try{
          await deleteDoc(doc(db, "materials", btn.dataset.id));
          toast("Material deleted.");
        }catch(err){ toast("Could not delete material."); }
      });
    });
  }
}

// Materials are stored entirely inside the Firestore document — no Firebase
// Storage bucket involved. Firestore caps a document at 1MB, so images are
// auto-compressed (reusing the same compressImageFile() used for payment
// screenshots) and any other file type is capped at MAX_MATERIAL_BYTES raw,
// leaving comfortable headroom for base64's ~37% size overhead plus the
// document's other fields.
const MAX_MATERIAL_BYTES = 700 * 1024;

function readFileAsDataURL(file){
  return new Promise((resolve, reject)=>{
    const reader = new FileReader();
    reader.onload = ()=> resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

$("uploadMaterialForm").addEventListener("submit", async (e)=>{
  e.preventDefault();
  const file = $("materialFile").files[0];
  const title = $("materialTitle").value.trim();
  if(!file) return;
  const btn = $("uploadMaterialBtn");
  btn.disabled = true; btn.textContent = "Processing…";
  setFormMsg($("uploadMaterialMsg"), "", "");
  $("uploadProgressBar").classList.add("active");
  $("uploadProgressFill").style.width = "25%";
  try{
    let fileData;
    if(file.type.startsWith("image/")){
      fileData = await compressImageFile(file, MAX_MATERIAL_BYTES);
    } else {
      if(file.size > MAX_MATERIAL_BYTES){
        throw new Error(`That file is ${Math.round(file.size/1024)}KB — please use a file under ${Math.round(MAX_MATERIAL_BYTES/1024)}KB (images are auto-compressed, other file types aren't).`);
      }
      fileData = await readFileAsDataURL(file);
    }
    $("uploadProgressFill").style.width = "75%";
    await addDoc(collection(db, "materials"), {
      title, fileName: file.name, fileType: file.type || "application/octet-stream",
      fileSize: file.size, fileData,
      uploadedBy: currentUser?.uid || "admin",
      createdAt: serverTimestamp()
    });
    $("uploadProgressFill").style.width = "100%";
    setFormMsg($("uploadMaterialMsg"), "Uploaded.", "success");
    $("uploadMaterialForm").reset();
  }catch(err){
    setFormMsg($("uploadMaterialMsg"), err.message || "Upload failed.", "error");
  }finally{
    btn.disabled = false; btn.textContent = "Upload";
    setTimeout(()=>{
      $("uploadProgressBar").classList.remove("active");
      $("uploadProgressFill").style.width = "0%";
    }, 600);
  }
});

// ================= ADMIN CLIENT DIRECTORY =================
function adminClientSubValue(value){
  return value == null ? "" : String(value);
}
function getAdminClientSubscriptionLabel(c){
  const pkg=c.premiumPlan && c.premiumPlan !== "none" ? promotionAccessLabel(c.premiumPlan) : "Free";
  const expiry=promotionDate(c.premiumExpiresAt);
  if(expiry && Date.now() < expiry.getTime()) return `${pkg} until ${expiry.toLocaleDateString('en-NG')}`;
  if(c.promotionExpiresAt){
    const pEnd=promotionDate(c.promotionExpiresAt);
    if(pEnd && Date.now() < pEnd.getTime()) return `${promotionAccessLabel(c.promotionPackage||"both")} promotion until ${pEnd.toLocaleDateString('en-NG')}`;
  }
  return pkg;
}
function loadAdminClientDirectory(){
  if(unsubAdminClientDirectory) unsubAdminClientDirectory();
  const q=query(collection(db,"users"),where("role","==","client"));
  unsubAdminClientDirectory=onSnapshot(q,snap=>{
    adminClientDirectoryCache=[];
    snap.forEach(d=>adminClientDirectoryCache.push({id:d.id,...d.data()}));
    adminClientDirectoryCache.sort((a,b)=>(a.businessName||a.fullName||a.email||"").localeCompare(b.businessName||b.fullName||b.email||""));
    renderAdminClientDirectory();
    renderAppInstallationClients();
  },err=>console.error("Client directory load failed:",err));
}
function renderAdminClientDirectory(){
  const tbody=$("adminClientDirectoryBody"); if(!tbody) return;
  const search=($("adminClientSearch")?.value||"").trim().toLowerCase();
  const rows=adminClientDirectoryCache.filter(c=>{
    if(!search) return true;
    return [c.businessName,c.fullName,c.email,c.address].some(v=>String(v||"").toLowerCase().includes(search));
  });
  tbody.innerHTML="";
  $("adminClientDirectoryEmpty")?.classList.toggle("hidden",rows.length>0);
  if($("adminClientDirectoryCount")) $("adminClientDirectoryCount").textContent=`${rows.length} client${rows.length===1?"":"s"}`;
  for(const c of rows){
    const tr=document.createElement("tr");
    tr.innerHTML=`
      <td><input class="admin-client-edit" data-field="businessName" data-id="${escapeHtml(c.id)}" value="${escapeHtml(adminClientSubValue(c.businessName||c.fullName))}" placeholder="Business name"></td>
      <td><input class="admin-client-edit" data-field="email" data-id="${escapeHtml(c.id)}" type="email" value="${escapeHtml(adminClientSubValue(c.email))}" placeholder="Business Gmail/email"></td>
      <td><input class="admin-client-edit" data-field="address" data-id="${escapeHtml(c.id)}" value="${escapeHtml(adminClientSubValue(c.address))}" placeholder="Business address"></td>
      <td>${escapeHtml(getAdminClientSubscriptionLabel(c))}</td>
      <td><button type="button" class="btn-sm confirm" data-save-client="${escapeHtml(c.id)}">Save</button></td>`;
    tbody.appendChild(tr);
  }
  tbody.querySelectorAll("button[data-save-client]").forEach(btn=>btn.addEventListener("click",async()=>{
    const id=btn.dataset.saveClient;
    const row=btn.closest("tr");
    const payload={updatedAt:serverTimestamp()};
    row.querySelectorAll("input.admin-client-edit").forEach(inp=>payload[inp.dataset.field]=inp.value.trim());
    if(!payload.businessName){toast("Business name cannot be empty.");return;}
    if(payload.email && !/^\\S+@\\S+\\.\\S+$/.test(payload.email)){toast("Enter a valid business Gmail/email.");return;}
    btn.disabled=true; btn.textContent="Saving…";
    try{
      await updateDoc(doc(db,"users",id),payload);
      // Keep the legacy client record in sync when this user came from a representative.
      const client=adminClientDirectoryCache.find(c=>c.id===id);
      if(client?.clientRecordId){
        try{ await updateDoc(doc(db,"clients",client.clientRecordId),{clientName:payload.businessName,businessName:payload.businessName,email:payload.email,address:payload.address,updatedAt:serverTimestamp()}); }catch(e){ console.warn("Legacy client record sync skipped",e); }
      }
      toast("Client business details updated successfully.");
    }catch(err){console.error(err);toast(err.message||"Could not save client details.");}
    finally{btn.disabled=false;btn.textContent="Save";}
  }));
}
$("adminClientSearch")?.addEventListener("input",renderAdminClientDirectory);

// ================= APP INSTALLATION TRACKING =================
function getInstallationId(){
  let id=localStorage.getItem("ixp_installation_id");
  if(!id){
    id=(crypto?.randomUUID ? crypto.randomUUID() : "ixp-"+Date.now()+"-"+Math.random().toString(36).slice(2));
    localStorage.setItem("ixp_installation_id",id);
  }
  return id;
}
function getInstallPlatform(){
  const ua=navigator.userAgent||"";
  if(/android/i.test(ua)) return "Android";
  if(/iphone|ipad|ipod/i.test(ua)) return "iOS";
  if(/windows/i.test(ua)) return "Windows";
  if(/macintosh|mac os/i.test(ua)) return "macOS";
  return "Web";
}
async function recordAppInstallation(){
  try{
    if(!currentUser) return;
    const id=getInstallationId();
    await setDoc(doc(db,"users",currentUser.uid),{
      appInstalled:true,
      appInstalledAt:serverTimestamp(),
      appInstallId:id,
      appInstallPlatform:getInstallPlatform(),
      lastAppSeenAt:serverTimestamp(),
      updatedAt:serverTimestamp()
    },{merge:true});
  }catch(err){console.error("Could not record app installation:",err);}
}
async function recordAppSeen(){
  try{
    if(!currentUser) return;
    await updateDoc(doc(db,"users",currentUser.uid),{lastAppSeenAt:serverTimestamp()});
  }catch(err){/* optional activity field */}
}
function renderAppInstallationClients(){
  const tbody=$("appInstallationsTableBody"); if(!tbody) return;
  const rows=[...adminClientDirectoryCache].sort((a,b)=>{
    const ai=a.appInstalledAt?.seconds||0, bi=b.appInstalledAt?.seconds||0;
    return bi-ai;
  });
  const installed=rows.filter(c=>c.appInstalled).length;
  $("installRegisteredClients") && ($("installRegisteredClients").textContent=String(rows.length));
  $("installCountClients") && ($("installCountClients").textContent=String(installed));
  $("installNotCountClients") && ($("installNotCountClients").textContent=String(Math.max(0,rows.length-installed)));
  tbody.innerHTML="";
  $("appInstallationsEmpty")?.classList.toggle("hidden",rows.length>0);
  for(const c of rows){
    const tr=document.createElement("tr");
    tr.innerHTML=`<td>${escapeHtml(c.businessName||c.fullName||"—")}</td><td>${escapeHtml(c.email||"—")}</td><td><span class="status-chip ${c.appInstalled?"approved":"pending"}">${c.appInstalled?fmtDate(c.appInstalledAt):"Not recorded"}</span></td><td>${escapeHtml(c.appInstallPlatform||"—")}</td><td>${escapeHtml(fmtDate(c.lastAppSeenAt))}</td>`;
    tbody.appendChild(tr);
  }
}

// ================= CLIENT PROMOTIONS =================
let unsubClientPromotionsAdmin = null;
let adminPromotionClientsCache = [];

function promotionDate(value){
  if(!value) return null;
  return value.toDate ? value.toDate() : new Date(value);
}

function getPromotionStatus(data, nowMs=Date.now()){
  const start = promotionDate(data.promotionStartsAt);
  const end = promotionDate(data.promotionExpiresAt);
  if(!start || !end) return "Invalid";
  if(nowMs < start.getTime()) return "Scheduled";
  if(nowMs < end.getTime()) return "Active";
  return "Expired";
}

function promotionAccessLabel(pkg){
  return pkg === "both" ? "Invoice + Receipt" : (pkg === "invoice" ? "Invoice only" : "Receipt only");
}

function loadClientPromotionClients(){
  const sel = $("promotionClientSelect");
  if(!sel) return;
  const q = query(collection(db, "users"), where("role", "==", "client"));
  onSnapshot(q, (snap)=>{
    adminPromotionClientsCache = [];
    snap.forEach(d=> adminPromotionClientsCache.push({id:d.id, ...d.data()}));
    adminPromotionClientsCache.sort((a,b)=> (a.businessName||a.fullName||a.email||"").localeCompare(b.businessName||b.fullName||b.email||""));
    const current = sel.value;
    sel.innerHTML = '<option value="">Select a client</option>' + adminPromotionClientsCache.map(c=>
      `<option value="${escapeHtml(c.id)}">${escapeHtml(c.businessName || c.fullName || c.email || c.id)} — ${escapeHtml(c.email || "")}</option>`
    ).join("");
    if(current && adminPromotionClientsCache.some(c=>c.id===current)) sel.value=current;
    updatePromotionScheduleHint();
  }, (err)=>{ console.error(err); sel.innerHTML='<option value="">Could not load clients</option>'; });
}

function updatePromotionScheduleHint(){
  const selectedValue=$("promotionClientSelect")?.value;
  const client = selectedValue === "__ALL_CLIENTS__" ? null : adminPromotionClientsCache.find(c=>c.id === selectedValue);
  const hint = $("promotionScheduleHint");
  if(!hint) return;
  if(!client){ hint.textContent = "Select a client to see when the promotion will start."; return; }
  const premiumPlan = client.premiumPlan;
  const premiumExpiry = promotionDate(client.premiumExpiresAt);
  const activePremium = premiumPlan && premiumPlan !== "none" && premiumExpiry && Date.now() < premiumExpiry.getTime();
  if(activePremium){
    hint.textContent = `This client currently has ${premiumPlan === "both" ? "Invoice + Receipt" : premiumPlan} Premium until ${premiumExpiry.toLocaleDateString('en-NG')}. The promotion will automatically start after that subscription expires.`;
  } else {
    hint.textContent = "This client has no active Premium subscription, so the promotion will start immediately after you create it.";
  }
}

$("promotionClientSelect")?.addEventListener("change", ()=>{
  const selectAll=$("promotionSelectAllClients");
  if(selectAll) selectAll.checked=false;
  updatePromotionScheduleHint();
  const hint=$("promotionSelectedClientsHint");
  if(hint) hint.textContent=$("promotionClientSelect").value ? "1 client selected." : "No clients selected.";
});
$("promotionSelectAllClients")?.addEventListener("change", (e)=>{
  const sel=$("promotionClientSelect");
  const hint=$("promotionSelectedClientsHint");
  if(e.target.checked){
    sel.value="__ALL_CLIENTS__";
    if(hint) hint.textContent=`All ${adminPromotionClientsCache.length} clients selected.`;
    updatePromotionScheduleHint();
  }else{
    sel.value="";
    if(hint) hint.textContent="No clients selected.";
    updatePromotionScheduleHint();
  }
});
$("promotionDurationPreset")?.addEventListener("change", ()=>{
  const custom = $("promotionDurationPreset").value === "custom";
  $("promotionCustomDaysWrap")?.classList.toggle("hidden", !custom);
  updatePromotionScheduleHint();
});

async function loadClientPromotionsForAdmin(){
  loadClientPromotionClients();
  if(unsubClientPromotionsAdmin) unsubClientPromotionsAdmin();
  const q = query(collection(db, "users"), where("role", "==", "client"));
  unsubClientPromotionsAdmin = onSnapshot(q, (snap)=>{
    const rows=[];
    snap.forEach(d=>{
      const data=d.data();
      if(data.promotionExpiresAt || data.promotionStartsAt || data.promotionName) rows.push({id:d.id,...data});
    });
    rows.sort((a,b)=> (promotionDate(b.promotionStartsAt)?.getTime()||0) - (promotionDate(a.promotionStartsAt)?.getTime()||0));
    renderClientPromotionsAdmin(rows);
    updatePromotionScheduleHint();
  }, (err)=> console.error(err));
}

function renderClientPromotionsAdmin(rows){
  const tbody=$("clientPromotionTableBody");
  if(!tbody) return;
  tbody.innerHTML="";
  $("clientPromotionEmptyState")?.classList.toggle("hidden", rows.length>0);
  for(const r of rows){
    const status=getPromotionStatus(r);
    const statusClass=status === "Active" ? "approved" : (status === "Expired" ? "rejected" : "pending");
    const tr=document.createElement("tr");
    tr.innerHTML=`
      <td>${escapeHtml(r.businessName||r.fullName||r.email||"—")}</td>
      <td>${escapeHtml(r.promotionName||"Free Promotion")}</td>
      <td>${escapeHtml(promotionAccessLabel(r.promotionPackage||"both"))}</td>
      <td>${escapeHtml(String(r.promotionDurationDays||"—"))} days</td>
      <td>${fmtDate(r.promotionStartsAt)}</td>
      <td>${fmtDate(r.promotionExpiresAt)}</td>
      <td><span class="status-chip ${statusClass}">${status}</span></td>
      <td><button type="button" class="btn-sm reject" data-promotion-delete="${r.id}">Remove</button></td>`;
    tbody.appendChild(tr);
  }
  tbody.querySelectorAll("button[data-promotion-delete]").forEach(btn=>btn.addEventListener("click", async()=>{
    const uid=btn.dataset.promotionDelete;
    const client=rows.find(r=>r.id===uid);
    if(!confirm(`Remove the promotion for ${client?.businessName||client?.email||"this client"}?`)) return;
    try{
      await updateDoc(doc(db,"users",uid),{
        promotionName:null, promotionPackage:null, promotionDurationDays:null,
        promotionStartsAt:null, promotionExpiresAt:null, promotionCreatedAt:null, promotionCreatedBy:null
      });
      toast("Promotion removed.");
    }catch(err){ console.error(err); toast("Could not remove promotion."); }
  }));
}

$("clientPromotionForm")?.addEventListener("submit", async(e)=>{
  e.preventDefault();
  const selectAll=$("promotionSelectAllClients")?.checked;
  const selectedIds=selectAll ? adminPromotionClientsCache.map(c=>c.id) : [$("promotionClientSelect").value].filter(Boolean);
  const client=adminPromotionClientsCache.find(c=>c.id===selectedIds[0]);
  const name=$("promotionName").value.trim();
  const pkg=$("promotionPackage").value;
  const preset=$("promotionDurationPreset").value;
  const days=preset === "custom" ? Number($("promotionCustomDays").value) : Number(preset);
  const btn=$("createPromotionBtn");
  if(!selectedIds.length){ setFormMsg($("clientPromotionMsg"),"Select a client or choose Select all clients.","error"); return; }
  if(!name){ setFormMsg($("clientPromotionMsg"),"Enter a promotion name.","error"); return; }
  if(!Number.isInteger(days) || days<1 || days>3650){ setFormMsg($("clientPromotionMsg"),"Promotion duration must be between 1 and 3650 days.","error"); return; }
  btn.disabled=true; btn.textContent="Creating…";
  setFormMsg($("clientPromotionMsg"),"","");
  try{
    const selectedClients=selectedIds.map(id=>adminPromotionClientsCache.find(c=>c.id===id)).filter(Boolean);
    let scheduledCount=0;
    let activeCount=0;
    for(const selectedClient of selectedClients){
      const premiumExpiry=promotionDate(selectedClient.premiumExpiresAt);
      const premiumActive=selectedClient.premiumPlan && selectedClient.premiumPlan !== "none" && premiumExpiry && Date.now() < premiumExpiry.getTime();
      const startsAt = premiumActive ? premiumExpiry : new Date();
      const expiresAt = new Date(startsAt.getTime() + days*24*60*60*1000);
      await updateDoc(doc(db,"users",selectedClient.id),{
        promotionName:name, promotionPackage:pkg, promotionDurationDays:days,
        promotionStartsAt:startsAt, promotionExpiresAt:expiresAt,
        promotionCreatedAt:serverTimestamp(), promotionCreatedBy:currentUser?.uid||"admin"
      });
      const startText=startsAt.toLocaleDateString('en-NG');
      const endText=expiresAt.toLocaleDateString('en-NG');
      if(premiumActive) scheduledCount++; else activeCount++;
      sendNotification(selectedClient.id, premiumActive ? "🎁 Promotion scheduled" : "🎁 Free promotion activated",
        premiumActive ? `${name} has been scheduled for ${days} days and will start after your current Premium subscription expires on ${startText}.` : `${name} is now active for ${days} days, until ${endText}.`,
        "client-promotion");
    }
    setFormMsg($("clientPromotionMsg"), `${selectedClients.length} client${selectedClients.length===1?"":"s"} updated. ${activeCount} active now${scheduledCount ? `, ${scheduledCount} scheduled after Premium expires` : ""}.`, "success");
    $("clientPromotionForm").reset();
    $("promotionCustomDaysWrap")?.classList.add("hidden");
    if($("promotionSelectedClientsHint")) $("promotionSelectedClientsHint").textContent="No clients selected.";
    updatePromotionScheduleHint();
  }catch(err){
    console.error(err);
    setFormMsg($("clientPromotionMsg"),err.message||"Could not create promotion.","error");
  }finally{ btn.disabled=false; btn.textContent="Create promotion"; }
});

// ================= RECOGNITION & AWARDS MODULE =================
// Design notes (so future edits stay consistent):
// - Awards, Prizes, Ambassadors, Badge thresholds, Certificates and the
//   certificate-counter are all admin-write / read-restricted per the
//   Firestore rules shipped alongside this file.
// - Rankings are a DELIBERATE denormalized collection (`rankings/{repUid}`)
//   recomputed by admin actions (see recalcRankingForRep), rather than
//   reps scanning the full `clients` collection live — the existing
//   Firestore rules only let a rep read their OWN client records, and that
//   privacy boundary is intentional. Denormalizing keeps rep-visible
//   rankings non-sensitive (name/branch/badge/counts only) without loosening
//   that boundary.
// - "Revenue Generated" on rankings/certificates reuses the existing
//   `commissions` field already tracked per rep — no new monetary field
//   was invented.
// - Certificate PNGs are stored in Firebase Storage; JPG/PDF are generated
//   on demand client-side from that PNG (or the live canvas right after
//   generation), so nothing extra needs to be stored per format.

const MONTH_NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const BADGE_TIERS = ["bronze","silver","gold","platinum","diamond","elite","legend"];
const DEFAULT_BADGE_THRESHOLDS = { bronze:1, silver:5, gold:15, platinum:30, diamond:50, elite:75, legend:100 };

let badgeThresholds = { ...DEFAULT_BADGE_THRESHOLDS };
let allClientsCache = [];
let commissionRates = { percent: 50 };

// ---------- Commission rate (admin-configurable percentage of package amount) ----------
async function loadCommissionRates(){
  try{
    const snap = await getDoc(doc(db, "settings", "commissionRates"));
    if(snap.exists()) commissionRates = { percent: 50, ...snap.data() };
  }catch(err){ console.error(err); }
  const p = $("ratePercent"); if(p) p.value = commissionRates.percent;
}

$("commissionRatesForm")?.addEventListener("submit", async (e)=>{
  e.preventDefault();
  const btn = $("saveCommissionRatesBtn");
  btn.disabled = true; btn.textContent = "Saving…";
  setFormMsg($("commissionRatesMsg"), "", "");
  try{
    const percent = Number($("ratePercent").value);
    if(!Number.isFinite(percent) || percent < 0 || percent > 100) throw new Error("Enter a commission percentage from 0 to 100.");
    const rates = { percent };
    await setDoc(doc(db, "settings", "commissionRates"), rates);
    commissionRates = rates;
    setFormMsg($("commissionRatesMsg"), "Commission rate saved.", "success");
    toast("Commission rate updated.");
  }catch(err){
    setFormMsg($("commissionRatesMsg"), err.message || "Could not save rate.", "error");
  }finally{
    btn.disabled = false; btn.textContent = "Save rate";
  }
});

// Approving a client and crediting the rep's commission happen atomically in
// one transaction, so a double-click (or two admins approving at once) can
// never credit the same client twice, and the credited amount is locked in
// at the rate that was active the moment of approval.
async function approveClientAndCreditCommission(clientId){
  const clientRef = doc(db, "clients", clientId);
  const result = await runTransaction(db, async (tx)=>{
    const clientSnap = await tx.get(clientRef);
    if(!clientSnap.exists()) throw new Error("Client not found.");
    const client = clientSnap.data();
    if(client.paymentStatus !== "confirmed"){
      throw new Error("Confirm payment before approving.");
    }
    if(client.approvalStatus === "approved"){
      return { alreadyApproved: true, repId: client.repId, repName: client.repName, amount: client.commissionAmount||0, clientName: client.clientName, clientUid: client.clientUid||null };
    }
    const repRef = doc(db, "users", client.repId);
    const repSnap = await tx.get(repRef);
    const repData = repSnap.exists() ? repSnap.data() : {};
    const amount = Math.round((Number(client.packageAmount)||0) * ((commissionRates.percent||0) / 100));
    const newCommissions = (Number(repData.commissions)||0) + amount;
    const newWallet = (Number(repData.wallet)||0) + amount;
    tx.update(clientRef, { approvalStatus: "approved", commissionAmount: amount, updatedAt: serverTimestamp() });
    if(repSnap.exists()){
      tx.update(repRef, { commissions: newCommissions, wallet: newWallet });
    }
    return { alreadyApproved: false, repId: client.repId, repName: client.repName || "the representative", amount, clientName: client.clientName, clientUid: client.clientUid||null };
  });
  return result;
}

// ================= REFERRAL COMMISSION (self-signup ?ref= link) =================
// Credits a representative's wallet the moment — and ONLY the moment — a
// referred client's Premium payment is confirmed (admin-approved) here in
// the app. This is intentionally separate from approveClientAndCreditCommission
// above, which is the pre-existing, unrelated "rep manually submits an
// already-paying client" commission system; both share the same duplicate-
// safe transaction pattern and the same admin-configured commission rate,
// but operate on different data.
//
// Duplicate-credit prevention: the commission document's ID is the Premium
// paymentRequest's own ID, and everything happens inside one Firestore
// transaction. Two simultaneous "Approve" clicks (or a retried click) both
// try to read/create the same commissions/{paymentRequestId} document; only
// one can win the write, so only one commission is ever created for a given
// payment — even under a race. Repeat Premium purchases later create a new
// paymentRequests document with a new ID, so they correctly generate a new,
// separate commission rather than being blocked as a duplicate.
//
// Security note: because this app has no backend, this still runs in the
// browser like the rest of the app's financial logic — see the honest note
// on the Paystack payment flow above. The commission amount is computed here
// from server-loaded data (commissionRates.percent, the rep's own stored
// wallet/commissions, and the paymentRequest's own stored `amount`), never
// from a value the client could pass in, and it only ever fires from the
// admin's "Approve" action on a genuine Premium payment record — but a
// determined admin-side attacker with browser dev tools could still in
// theory call this function directly. Removing that residual risk requires
// moving this crediting logic into a Firebase Cloud Function triggered off
// the paymentRequests document, which is the same upgrade path already
// noted for Paystack verification.
async function creditReferralCommissionForPremium(paymentRequestId, clientUid, premiumAmount, packageType, clientDisplayName){
  const commissionRef = doc(db, "commissions", paymentRequestId);
  const clientUserRef = doc(db, "users", clientUid);
  return await runTransaction(db, async (tx)=>{
    const commissionSnap = await tx.get(commissionRef);
    if(commissionSnap.exists()){
      return { credited: false, reason: "already-credited" };
    }
    const clientSnap = await tx.get(clientUserRef);
    const clientData = clientSnap.exists() ? clientSnap.data() : {};
    // The client's own permanent referredByRepId — never the currently
    // logged-in representative — decides who gets paid.
    const repId = clientData.referredByRepId;
    if(!repId){
      return { credited: false, reason: "no-referral" };
    }
    const repRef = doc(db, "users", repId);
    const repSnap = await tx.get(repRef);
    if(!repSnap.exists()){
      return { credited: false, reason: "rep-not-found" };
    }
    const repData = repSnap.data();
    const rate = Number.isFinite(Number(repData.commissionRateOverride)) && repData.commissionRateOverride !== null && repData.commissionRateOverride !== "" ? Number(repData.commissionRateOverride) : (Number(commissionRates.percent) || 0);
    const amount = Math.round((Number(premiumAmount) || 0) * rate / 100);
    const newCommissions = (Number(repData.commissions) || 0) + amount;
    const newWallet = (Number(repData.wallet) || 0) + amount;
    // Store the actual credited amount and the rate used on the transaction
    // itself, so a later change to the commission percentage never alters
    // this historical record.
    tx.set(commissionRef, {
      repId,
      repName: repData.fullName || repData.email || "the representative",
      clientId: clientUid,
      clientName: clientDisplayName || clientData.businessName || clientData.fullName || "—",
      paymentRequestId,
      premiumPackage: packageType || "both",
      paymentAmount: Number(premiumAmount) || 0,
      commissionAmount: amount,
      commissionRate: rate,
      status: "paid",
      createdAt: serverTimestamp()
    });
    tx.update(repRef, { commissions: newCommissions, wallet: newWallet });
    return { credited: true, repId, repName: repData.fullName || repData.email || "the representative", amount };
  });
}
let unsubAwards = null, unsubPrizes = null, unsubAmbassadors = null;
let unsubRankings = null, unsubCertsAdmin = null, unsubCertsRep = null;

// Credits a Team Member's referral commission the moment — and ONLY the
// moment — a client they referred to a business signup (via their Team
// referral code, entered the same way a Representative's code is) completes
// a verified Premium payment. Mirrors creditReferralCommissionForPremium
// exactly, but writes into the existing teamReferrals collection so the
// money shows up in that member's normal Team dashboard earnings,
// leaderboard points, and the existing Team Payroll (last-7-days-of-month)
// flow — no separate payout system needed. Deterministic id on the referral
// record (based on the paymentRequestId) makes this idempotent even if
// "Approve" is clicked more than once.
async function creditTeamReferralForPremium(paymentRequestId, clientUid, premiumAmount, clientDisplayName){
  const referralRef=doc(db,"teamReferrals","premium-"+paymentRequestId);
  const clientUserRef=doc(db,"users",clientUid);
  const settingsRef=doc(db,"settings","commissionRates");
  return await runTransaction(db,async tx=>{
    const referralSnap=await tx.get(referralRef);
    if(referralSnap.exists()) return {credited:false,reason:"already-credited"};
    const clientSnap=await tx.get(clientUserRef);
    const clientData=clientSnap.exists()?clientSnap.data():{};
    const memberUid=clientData.referredByTeamMemberUid;
    if(!memberUid) return {credited:false,reason:"no-referral"};
    const memberRef=doc(db,"teamMembers",memberUid);
    const memberSnap=await tx.get(memberRef);
    const settingsSnap=await tx.get(settingsRef);
    if(!memberSnap.exists()||memberSnap.data().status!=="active") return {credited:false,reason:"member-not-found-or-inactive"};
    const m=memberSnap.data();
    const globalRate=Number(settingsSnap.exists()?settingsSnap.data().percent:commissionRates.percent);
    const hasOverride=m.commissionRateOverride!==undefined&&m.commissionRateOverride!==null&&m.commissionRateOverride!=="";
    const rate=hasOverride?Number(m.commissionRateOverride):(Number.isFinite(globalRate)?globalRate:50);
    const fixed=m.commissionMode==="fixed";
    const fixedValue=Number(m.commissionValue||0);
    const amount=fixed?(Number.isFinite(fixedValue)&&fixedValue>=0?fixedValue:0):Math.round((Number(premiumAmount)||0)*rate/100);
    tx.set(referralRef,{memberUid,memberName:m.fullName||m.email||"the Team Member",
      clientEmail:clientData.email||"",clientName:clientDisplayName||clientData.businessName||clientData.fullName||"—",
      amountPaid:Number(premiumAmount)||0,paidAmount:Number(premiumAmount)||0,plan:"Business Premium signup referral",paymentVerified:true,
      commissionAmount:Math.round(amount*100)/100,commissionRate:fixed?null:rate,commissionMode:fixed?"fixed":"percentage",
      commissionValue:fixed?amount:rate,commissionStatus:"approved",status:"approved",proofId:"premium-"+paymentRequestId,
      paymentProofId:"premium-"+paymentRequestId,verifiedBy:currentUser?.uid||"admin",approvedBy:currentUser?.uid||"admin",
      verifiedAt:serverTimestamp(),approvedAt:serverTimestamp(),createdAt:serverTimestamp()});
    return {credited:true,memberUid,memberName:m.fullName||m.email||"the Team Member",amount};
  });
}
function computeBadge(verifiedCount){
  let earned = "none";
  for(const tier of BADGE_TIERS){
    if(verifiedCount >= (badgeThresholds[tier] ?? Infinity)) earned = tier;
  }
  return earned;
}
function badgeChipHtml(tier){
  const label = tier === "none" ? "Unranked" : tier.charAt(0).toUpperCase()+tier.slice(1);
  return `<span class="badge-chip badge-${tier}">${label}</span>`;
}
async function ensureFontsReady(){
  try{
    await Promise.all([
      document.fonts.load('700 40px Fraunces'),
      document.fonts.load('italic 700 72px Fraunces'),
      document.fonts.load('700 22px Inter'),
      document.fonts.load('400 18px "JetBrains Mono"'),
      document.fonts.load('64px "Great Vibes"')
    ]);
    await document.fonts.ready;
  }catch(e){ /* degrade gracefully to fallback fonts if a font fails to load */ }
}

// ---------- shared tab switching ----------
function wireSubnav(navId){
  const nav = $(navId);
  if(!nav) return;
  nav.querySelectorAll("button[data-tab]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      nav.querySelectorAll("button").forEach(b=>b.classList.remove("active"));
      btn.classList.add("active");
      const container = nav.parentElement;
      container.querySelectorAll(".subpanel").forEach(p=>p.classList.remove("active"));
      const target = container.querySelector(`.subpanel[data-panel="${btn.dataset.tab}"]`);
      if(target) target.classList.add("active");
    });
  });
}

// ---------- module entry points ----------
function initRecognitionModuleAdmin(){
  wireSubnav("adminAwardsSubnav");
  populateCertMonthYear();
  populateCertTeamMemberSelect().catch(e=>console.warn("Team member recipient list",e));
  loadBadgeThresholds();
  loadAwards();
  loadPrizes();
  loadAmbassadors();
  loadRankings();
  loadCertificatesForAdmin();
}
function initRecognitionModuleRep(uid){
  // Recognition & Awards is intentionally not available to external sales representatives.
  const panel = $("repRecognitionAwardsPanel");
  if(panel) panel.classList.add("hidden");
}

function populateCertMonthYear(){
  const monthSel = $("certMonth");
  if(monthSel && !monthSel.dataset.filled){
    monthSel.innerHTML = MONTH_NAMES.map((m,i)=>`<option value="${i+1}">${m}</option>`).join("");
    monthSel.value = new Date().getMonth()+1;
    monthSel.dataset.filled = "1";
  }
  const yearInput = $("certYear");
  if(yearInput && !yearInput.value) yearInput.value = new Date().getFullYear();
}

// ---------- Awards ----------
function loadAwards(){
  if(unsubAwards) unsubAwards();
  unsubAwards = onSnapshot(collection(db,"awards"), (snap)=>{
    const awards = [];
    snap.forEach(d=> awards.push({ id:d.id, ...d.data() }));
    awards.sort((a,b)=> (b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
    const teamAwards = awards.filter(a=>a.audience === "teamMember");
    renderAwardsAdmin(teamAwards);
    populateAwardSelect(teamAwards.filter(a=>a.active));
    const rc = $("rcActiveAwards"); if(rc) rc.textContent = teamAwards.filter(a=>a.active).length;
  }, err=>console.error(err));
}

function renderAwardsAdmin(awards){
  const grid = $("awardsGrid");
  if(!grid) return;
  grid.innerHTML = "";
  $("awardsEmptyState")?.classList.toggle("hidden", awards.length>0);
  for(const a of awards){
    const card = document.createElement("div");
    card.className = "award-card";
    card.innerHTML = `
      <h4>${escapeHtml(a.title)}</h4>
      <p>${escapeHtml(a.description||"")}</p>
      <span class="status-chip ${a.active?"approved":"rejected"}" style="width:fit-content;">${a.active?"Active":"Inactive"}</span>
      <div style="display:flex; gap:8px; margin-top:6px;">
        <button type="button" class="btn-sm ${a.active?"reject":"confirm"}" data-id="${a.id}" data-action="toggle">${a.active?"Deactivate":"Activate"}</button>
        <button type="button" class="btn-sm reject" data-id="${a.id}" data-action="delete">Delete</button>
      </div>`;
    grid.appendChild(card);
  }
  grid.querySelectorAll("button[data-action]").forEach(btn=>{
    btn.addEventListener("click", async ()=>{
      const award = awards.find(a=>a.id===btn.dataset.id);
      try{
        if(btn.dataset.action === "toggle"){
          await updateDoc(doc(db,"awards",btn.dataset.id), { active: !award.active });
        } else {
          await deleteDoc(doc(db,"awards",btn.dataset.id));
        }
        toast("Updated.");
      }catch(err){ toast("Action failed."); }
    });
  });
}
function renderAwardsRep(activeAwards){
  const grid = $("awardsGridRep");
  if(!grid) return;
  grid.innerHTML = "";
  $("awardsEmptyStateRep")?.classList.toggle("hidden", activeAwards.length>0);
  for(const a of activeAwards){
    const card = document.createElement("div");
    card.className = "award-card";
    card.innerHTML = `<h4>${escapeHtml(a.title)}</h4><p>${escapeHtml(a.description||"")}</p>`;
    grid.appendChild(card);
  }
}
function populateAwardSelect(activeAwards){
  const sel = $("certAwardSelect");
  if(!sel) return;
  const current = sel.value;
  sel.innerHTML = activeAwards.map(a=>`<option value="${a.id}" data-title="${escapeHtml(a.title)}">${escapeHtml(a.title)}</option>`).join("");
  if(current) sel.value = current;
}

$("createAwardForm")?.addEventListener("submit", async (e)=>{
  e.preventDefault();
  const btn = $("createAwardBtn");
  btn.disabled = true; btn.textContent = "Adding…";
  setFormMsg($("createAwardMsg"), "", "");
  try{
    const selectVal = $("awardTitleSelect").value;
    const title = selectVal === "__custom" ? $("awardCustomTitle").value.trim() : selectVal;
    if(!title){ setFormMsg($("createAwardMsg"), "Enter a title.", "error"); return; }
    await addDoc(collection(db,"awards"), {
      title, description: $("awardDescription").value.trim(), audience: "teamMember", active: true, createdBy: currentUser?.uid || "admin", createdAt: serverTimestamp()
    });
    setFormMsg($("createAwardMsg"), "Award added.", "success");
    $("createAwardForm").reset();
  }catch(err){
    setFormMsg($("createAwardMsg"), err.message || "Could not add award.", "error");
  }finally{
    btn.disabled = false; btn.textContent = "Add award";
  }
});

// ---------- Badge Manager ----------
async function loadBadgeThresholds(){
  try{
    const snap = await getDoc(doc(db,"settings","badgeThresholds"));
    if(snap.exists()) badgeThresholds = { ...DEFAULT_BADGE_THRESHOLDS, ...snap.data() };
  }catch(err){ console.error(err); }
  for(const tier of BADGE_TIERS){
    const input = $("th"+tier.charAt(0).toUpperCase()+tier.slice(1));
    if(input) input.value = badgeThresholds[tier];
  }
}
$("badgeThresholdForm")?.addEventListener("submit", async (e)=>{
  e.preventDefault();
  const btn = $("saveBadgeThresholdsBtn");
  btn.disabled = true; btn.textContent = "Saving…";
  setFormMsg($("badgeThresholdMsg"), "", "");
  try{
    const next = {};
    for(const tier of BADGE_TIERS){
      const input = $("th"+tier.charAt(0).toUpperCase()+tier.slice(1));
      next[tier] = Number(input.value) || 0;
    }
    await setDoc(doc(db,"settings","badgeThresholds"), next);
    badgeThresholds = next;
    setFormMsg($("badgeThresholdMsg"), "Thresholds saved.", "success");
    toast("Recalculating rankings against new thresholds…");
    await recalcAllRankings();
  }catch(err){
    setFormMsg($("badgeThresholdMsg"), err.message || "Could not save.", "error");
  }finally{
    btn.disabled = false; btn.textContent = "Save thresholds";
  }
});

// ---------- Prize Manager ----------
function loadPrizes(){
  if(unsubPrizes) unsubPrizes();
  unsubPrizes = onSnapshot(collection(db,"prizes"), (snap)=>{
    const prizes = [];
    snap.forEach(d=> prizes.push({ id:d.id, ...d.data() }));
    renderPrizesAdmin(prizes);
    populatePrizeSelect(prizes);
  }, err=>console.error(err));
}
function renderPrizesAdmin(prizes){
  const tbody = $("prizesTableBody");
  if(!tbody) return;
  tbody.innerHTML = "";
  $("prizesEmptyState")?.classList.toggle("hidden", prizes.length>0);
  for(const p of prizes){
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${escapeHtml(p.title)}</td>
      <td>${escapeHtml(p.type)}</td>
      <td>${escapeHtml(p.value||"—")}</td>
      <td>${escapeHtml(p.note||"—")}</td>
      <td><button type="button" class="btn-sm reject" data-id="${p.id}">Delete</button></td>`;
    tbody.appendChild(tr);
  }
  tbody.querySelectorAll("button[data-id]").forEach(btn=>{
    btn.addEventListener("click", async ()=>{
      try{ await deleteDoc(doc(db,"prizes",btn.dataset.id)); toast("Prize deleted."); }
      catch(err){ toast("Could not delete."); }
    });
  });
}
function populatePrizeSelect(prizes){
  const sel = $("certPrizeSelect");
  if(!sel) return;
  const current = sel.value;
  sel.innerHTML = '<option value="">— none —</option>' + prizes.map(p=>
    `<option value="${p.id}" data-title="${escapeHtml(p.title)}" data-value="${escapeHtml(p.value||"")}">${escapeHtml(p.title)}${p.value?" — "+escapeHtml(p.value):""}</option>`
  ).join("");
  if(current) sel.value = current;
}
$("createPrizeForm")?.addEventListener("submit", async (e)=>{
  e.preventDefault();
  const btn = $("createPrizeBtn");
  btn.disabled = true; btn.textContent = "Adding…";
  setFormMsg($("createPrizeMsg"), "", "");
  try{
    await addDoc(collection(db,"prizes"), {
      title: $("prizeTitle").value.trim(),
      type: $("prizeType").value,
      value: $("prizeValue").value.trim(),
      note: $("prizeNote").value.trim(),
      createdAt: serverTimestamp()
    });
    setFormMsg($("createPrizeMsg"), "Prize added.", "success");
    $("createPrizeForm").reset();
  }catch(err){
    setFormMsg($("createPrizeMsg"), err.message || "Could not add prize.", "error");
  }finally{
    btn.disabled = false; btn.textContent = "Add prize";
  }
});

// ---------- Rankings ----------
async function recalcRankingForRep(repUid){
  if(!repUid || !window.__repsById) return;
  const rep = window.__repsById[repUid];
  if(!rep) return;
  const repClients = allClientsCache.filter(c=>c.repId===repUid);
  const verified = repClients.filter(c=>c.approvalStatus==="approved").length;
  const rejected = repClients.filter(c=>c.approvalStatus==="rejected").length;
  const revenue = Number(rep.commissions)||0;
  const badge = computeBadge(verified);
  try{
    await setDoc(doc(db,"rankings",repUid), {
      repId: repUid, repName: rep.fullName || rep.email || "—", branch: rep.branch || "—",
      verifiedReferrals: verified, rejectedReferrals: rejected, revenue, badge,
      updatedAt: serverTimestamp()
    });
  }catch(err){ console.error(err); }
}
async function recalcAllRankings(){
  if(!window.__repsById) return;
  for(const uid of Object.keys(window.__repsById)){
    await recalcRankingForRep(uid);
  }
  toast("Rankings recalculated.");
}
$("recalcRankingsBtn")?.addEventListener("click", recalcAllRankings);

function loadRankings(){
  if(unsubRankings) unsubRankings();
  const q = query(collection(db,"rankings"), orderBy("verifiedReferrals","desc"));
  unsubRankings = onSnapshot(q, (snap)=>{
    const rankings = [];
    snap.forEach(d=> rankings.push({ id:d.id, ...d.data() }));
    renderRankings(rankings, "rankingsTableBodyAdmin", "rankingsEmptyStateAdmin", true);
    renderRankings(rankings, "rankingsTableBodyRep", "rankingsEmptyStateRep", false);
    if(currentUserDoc?.role === "rep" && currentUser){
      const idx = rankings.findIndex(r=>r.id===currentUser.uid);
      const rankEl = $("repNationalRank"); if(rankEl) rankEl.textContent = idx>=0 ? `#${idx+1}` : "—";
      const mine = rankings[idx];
      if(mine){
        const vEl = $("repVerifiedCount"); if(vEl) vEl.textContent = mine.verifiedReferrals||0;
        const bEl = $("repBadgeDisplay"); if(bEl) bEl.innerHTML = badgeChipHtml(mine.badge||"none");
      }
    }
  }, err=>console.error(err));
}
function renderRankings(rankings, tbodyId, emptyId, isAdmin){
  const tbody = $(tbodyId);
  if(!tbody) return;
  tbody.innerHTML = "";
  $(emptyId)?.classList.toggle("hidden", rankings.length>0);
  const maxVerified = Math.max(1, ...rankings.map(r=>r.verifiedReferrals||0));
  rankings.forEach((r,i)=>{
    const pct = Math.round(((r.verifiedReferrals||0)/maxVerified)*100);
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="mono">#${i+1}</td>
      <td>${escapeHtml(r.repName||"—")}</td>
      <td>${escapeHtml(r.branch||"—")}</td>
      <td>${badgeChipHtml(r.badge||"none")}</td>
      <td>
        <div style="display:flex; align-items:center; gap:8px;">
          <div class="rank-bar-track" style="max-width:80px;"><div class="rank-bar-fill" style="width:${pct}%;"></div></div>
          <span>${r.verifiedReferrals||0}</span>
        </div>
      </td>
      ${isAdmin ? `<td>${ngn(r.revenue)}</td><td></td>` : ""}`;
    tbody.appendChild(tr);
  });
}

// ---------- Ambassadors ----------
function loadAmbassadors(){
  if(unsubAmbassadors) unsubAmbassadors();
  unsubAmbassadors = onSnapshot(collection(db,"ambassadors"), (snap)=>{
    const ambassadors = [];
    snap.forEach(d=> ambassadors.push({ id:d.id, ...d.data() }));
    renderAmbassadors(ambassadors);
    populateAmbassadorRepSelect();
    const rc = $("rcAmbassadorCount"); if(rc) rc.textContent = ambassadors.filter(a=>a.active).length;
    renderAmbassadorBanner(ambassadors.filter(a=>a.active));
  }, err=>console.error(err));
}
function renderAmbassadors(ambassadors){
  const tbodyA = $("ambassadorsTableBodyAdmin");
  if(tbodyA){
    tbodyA.innerHTML = "";
    $("ambassadorsEmptyStateAdmin")?.classList.toggle("hidden", ambassadors.length>0);
    for(const a of ambassadors){
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${escapeHtml(a.repName||"—")}</td>
        <td>${fmtDate(a.since)}</td>
        <td>${escapeHtml(a.note||"—")}</td>
        <td><span class="status-chip ${a.active?"approved":"rejected"}">${a.active?"Active":"Retired"}</span></td>
        <td>
          <button type="button" class="btn-sm ${a.active?"reject":"confirm"}" data-id="${a.id}" data-action="toggle">${a.active?"Retire":"Reinstate"}</button>
          <button type="button" class="btn-sm reject" data-id="${a.id}" data-action="delete">Delete</button>
        </td>`;
      tbodyA.appendChild(tr);
    }
    tbodyA.querySelectorAll("button[data-action]").forEach(btn=>{
      btn.addEventListener("click", async ()=>{
        const amb = ambassadors.find(a=>a.id===btn.dataset.id);
        try{
          if(btn.dataset.action === "toggle") await updateDoc(doc(db,"ambassadors",btn.dataset.id), { active: !amb.active });
          else await deleteDoc(doc(db,"ambassadors",btn.dataset.id));
          toast("Updated.");
        }catch(err){ toast("Action failed."); }
      });
    });
  }
  const tbodyR = $("ambassadorsTableBodyRep");
  if(tbodyR){
    tbodyR.innerHTML = "";
    $("ambassadorsEmptyStateRep")?.classList.toggle("hidden", ambassadors.length>0);
    for(const a of ambassadors){
      const tr = document.createElement("tr");
      tr.innerHTML = `<td>${escapeHtml(a.repName||"—")}</td><td>${fmtDate(a.since)}</td><td><span class="status-chip ${a.active?"approved":"rejected"}">${a.active?"Active":"Retired"}</span></td>`;
      tbodyR.appendChild(tr);
    }
  }
}
function renderAmbassadorBanner(activeAmbassadors){
  const html = activeAmbassadors.map(a=>`
    <div class="ambassador-banner">
      <div><div class="label">National Ambassador</div><h3>${escapeHtml(a.repName||"—")}</h3></div>
      <div class="mono" style="font-size:12px; color:rgba(247,244,236,0.6);">Since ${fmtDate(a.since)}</div>
    </div>`).join("");
  const a1 = $("ambassadorBannerAdmin"); if(a1) a1.innerHTML = html;
  const a2 = $("ambassadorBannerRep"); if(a2) a2.innerHTML = html;
}
function populateAmbassadorRepSelect(){
  const sel = $("ambassadorRepSelect");
  if(!sel || !window.__repsById) return;
  const current = sel.value;
  sel.innerHTML = Object.entries(window.__repsById)
    .filter(([,r])=>r.status==="accepted")
    .map(([uid,r])=>`<option value="${uid}">${escapeHtml(r.fullName||r.email)}</option>`).join("");
  if(current) sel.value = current;
}
$("assignAmbassadorForm")?.addEventListener("submit", async (e)=>{
  e.preventDefault();
  const btn = $("assignAmbassadorBtn");
  btn.disabled = true; btn.textContent = "Assigning…";
  setFormMsg($("assignAmbassadorMsg"), "", "");
  try{
    const uid = $("ambassadorRepSelect").value;
    const rep = window.__repsById?.[uid];
    if(!rep){ setFormMsg($("assignAmbassadorMsg"), "Select a representative.", "error"); return; }
    await addDoc(collection(db,"ambassadors"), {
      uid, repName: rep.fullName || rep.email, note: $("ambassadorNote").value.trim(),
      active: true, since: serverTimestamp(), createdAt: serverTimestamp()
    });
    setFormMsg($("assignAmbassadorMsg"), "Ambassador assigned.", "success");
    $("assignAmbassadorForm").reset();
  }catch(err){
    setFormMsg($("assignAmbassadorMsg"), err.message || "Could not assign.", "error");
  }finally{
    btn.disabled = false; btn.textContent = "Assign as ambassador";
  }
});

// ---------- Certificate canvas rendering ----------
function drawCertificate(canvas, data){
  const ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height;

  const bg = ctx.createLinearGradient(0,0,W,H);
  bg.addColorStop(0, "#0F1A2E"); bg.addColorStop(1, "#152442");
  ctx.fillStyle = bg; ctx.fillRect(0,0,W,H);

  // faint diagonal anti-copy watermark — spacing is measured from the actual
  // rendered text width so tiles never overlap into an unreadable jumble
  ctx.save();
  ctx.globalAlpha = 0.045;
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "700 34px Inter, sans-serif";
  const wmText = "INVOICE X PRO TECHNOLOGY";
  const wmGap = 140;
  const wmStepX = ctx.measureText(wmText).width + wmGap;
  const wmStepY = 130;
  ctx.translate(W/2, H/2);
  ctx.rotate(-Math.PI/11);
  for(let y=-H; y<H*1.5; y+=wmStepY){
    for(let x=-W; x<W*1.5; x+=wmStepX){
      ctx.fillText(wmText, x, y);
    }
  }
  ctx.restore();

  // luxury border frame
  const pad = 46;
  ctx.strokeStyle = "#B8863E"; ctx.lineWidth = 6;
  ctx.strokeRect(pad, pad, W-pad*2, H-pad*2);
  ctx.strokeStyle = "rgba(217,174,108,0.55)"; ctx.lineWidth = 2;
  ctx.strokeRect(pad+16, pad+16, W-(pad+16)*2, H-(pad+16)*2);

  function corner(cx0, cy0, fx, fy){
    ctx.save(); ctx.translate(cx0, cy0); ctx.scale(fx, fy);
    ctx.strokeStyle = "#D9AE6C"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0,60); ctx.quadraticCurveTo(0,0,60,0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0,40); ctx.quadraticCurveTo(0,0,40,0); ctx.stroke();
    ctx.restore();
  }
  corner(pad+16, pad+16, 1, 1);
  corner(W-pad-16, pad+16, -1, 1);
  corner(pad+16, H-pad-16, 1, -1);
  corner(W-pad-16, H-pad-16, -1, -1);

  const cx = W/2;
  ctx.textAlign = "center";

  ctx.strokeStyle = "#D9AE6C"; ctx.lineWidth = 2;
  ctx.strokeRect(cx-38, 105, 76, 76);
  ctx.fillStyle = "#D9AE6C"; ctx.font = "700 40px Fraunces, serif";
  ctx.fillText("IX", cx, 155);

  ctx.font = "700 22px Inter, sans-serif";
  ctx.fillText("INVOICE X PRO TECHNOLOGY", cx, 225);

  ctx.fillStyle = "#FDFCF8"; ctx.font = "700 56px Fraunces, serif";
  ctx.fillText("CERTIFICATE OF RECOGNITION", cx, 300);

  ctx.strokeStyle = "#D9AE6C"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(cx-70,325); ctx.lineTo(cx+70,325); ctx.stroke();

  ctx.fillStyle = "rgba(253,252,248,0.75)"; ctx.font = "400 26px Inter, sans-serif";
  ctx.fillText("This certifies that", cx, 375);

  ctx.fillStyle = "#FDFCF8"; ctx.font = "italic 700 72px Fraunces, serif";
  ctx.fillText(data.recipientName, cx, 460);
  ctx.strokeStyle = "rgba(217,174,108,0.6)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(cx-260,485); ctx.lineTo(cx+260,485); ctx.stroke();

  ctx.fillStyle = "#D9AE6C"; ctx.font = "700 32px Inter, sans-serif";
  ctx.fillText("has been honored with", cx, 530);
  ctx.fillStyle = "#FDFCF8"; ctx.font = "700 42px Fraunces, serif";
  ctx.fillText(data.awardTitle, cx, 585);

  const stats = [
    ["STATE", data.state], ["PERIOD", `${data.monthName} ${data.year}`], ["BADGE", data.badge.toUpperCase()],
    ["VERIFIED REFERRALS", String(data.verifiedReferrals)], ["REVENUE GENERATED", ngn(data.revenue)],
    ["NATIONAL RANK", data.rank ? "#"+data.rank : "—"],
  ];
  const statY = 655;
  const colW = (W - pad*2 - 64) / stats.length;
  stats.forEach((s,i)=>{
    const x = pad+32 + colW*i + colW/2;
    ctx.fillStyle = "#D9AE6C"; ctx.font = "700 15px Inter, sans-serif";
    ctx.fillText(s[0], x, statY);
    ctx.fillStyle = "#FDFCF8"; ctx.font = "700 25px Inter, sans-serif";
    ctx.fillText(s[1], x, statY+36);
  });

  if(data.prizeTitle){
    ctx.fillStyle = "rgba(253,252,248,0.8)"; ctx.font = "400 22px Inter, sans-serif";
    ctx.fillText(`Prize: ${data.prizeTitle}${data.prizeValue?" — "+data.prizeValue:""}`, cx, 740);
  }

  // gold seal
  const sealX = W-pad-190, sealY = H-pad-190, sealR = 80;
  const sealGrad = ctx.createRadialGradient(sealX,sealY,10,sealX,sealY,sealR);
  sealGrad.addColorStop(0,"#F0D9A8"); sealGrad.addColorStop(1,"#B8863E");
  ctx.fillStyle = sealGrad; ctx.beginPath(); ctx.arc(sealX,sealY,sealR,0,Math.PI*2); ctx.fill();
  ctx.strokeStyle = "#7a5a28"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(sealX,sealY,sealR-8,0,Math.PI*2); ctx.stroke();
  ctx.fillStyle = "#3a2a10"; ctx.font = "700 20px Fraunces, serif"; ctx.fillText("IXP", sealX, sealY-4);
  ctx.font = "700 12px Inter, sans-serif"; ctx.fillText("CERTIFIED", sealX, sealY+18);

  // signature — a single authentic-looking cursive mark, no second/admin
  // signature, no handwriting image (pure typography as required)
  ctx.textAlign = "center";
  ctx.fillStyle = "#D9AE6C";
  ctx.font = "64px 'Great Vibes', cursive";
  ctx.fillText("Invoice X Pro Technology", cx, H-pad-150);

  // hand-drawn-style flourish swash under the signature (bezier, not a
  // straight ruler line, so it reads as an actual pen stroke)
  ctx.strokeStyle = "rgba(217,174,108,0.7)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx-230, H-pad-120);
  ctx.bezierCurveTo(cx-90, H-pad-108, cx+90, H-pad-132, cx+230, H-pad-118);
  ctx.stroke();

  ctx.fillStyle = "rgba(253,252,248,0.6)"; ctx.font = "400 16px Inter, sans-serif";
  ctx.fillText("Authorized Signature", cx, H-pad-90);
  ctx.textAlign = "left";

  ctx.fillStyle = "rgba(253,252,248,0.55)"; ctx.font = "400 18px 'JetBrains Mono', monospace";
  ctx.fillText(data.certId, pad+80, H-pad-40);
  ctx.fillText(`Issued ${data.issueDateStr}`, pad+80, H-pad-16);
}

function drawQRCodeOntoCanvas(ctx, url, x, y, size){
  return new Promise((resolve, reject)=>{
    if(!window.QRCode){ resolve(); return; } // degrade gracefully if the CDN failed to load
    window.QRCode.toDataURL(url, { width:size, margin:1, color:{ dark:"#0F1A2E", light:"#FDFCF8" } }, (err, dataUrl)=>{
      if(err) return reject(err);
      const img = new Image();
      img.onload = ()=>{
        ctx.save();
        ctx.fillStyle = "#FDFCF8";
        ctx.fillRect(x-8, y-8, size+16, size+16);
        ctx.drawImage(img, x, y, size, size);
        ctx.restore();
        resolve();
      };
      img.onerror = reject;
      img.src = dataUrl;
    });
  });
}

// ---------- Certificate generation ----------
async function populateCertTeamMemberSelect(){
  const sel = $("certTeamMemberSelect");
  if(!sel) return;
  const current = sel.value;
  const snap = await getDocs(collection(db,"teamMembers"));
  const members=[];
  snap.forEach(d=>{const m=d.data(); if(m.status==="active") members.push({uid:d.id,...m});});
  members.sort((a,b)=>(a.fullName||a.email||"").localeCompare(b.fullName||b.email||""));
  sel.innerHTML = members.map(m=>`<option value="${escapeHtml(m.uid)}">${escapeHtml(m.fullName||m.email||m.uid)} · ${escapeHtml(m.roleTitle||"Team Member")}</option>`).join("");
  if(current) sel.value=current;
  if(!members.length) sel.innerHTML='<option value="">No active team members available</option>';
  window.__teamMembersForAwards = Object.fromEntries(members.map(m=>[m.uid,m]));
}

$("generateCertForm")?.addEventListener("submit", async (e)=>{
  e.preventDefault();
  const btn = $("generateCertBtn");
  btn.disabled = true; btn.textContent = "Generating…";
  setFormMsg($("generateCertMsg"), "", "");
  try{
    await populateCertTeamMemberSelect();
    const uid = $("certTeamMemberSelect").value;
    const member = window.__teamMembersForAwards?.[uid];
    if(!member || member.status!=="active") throw new Error("Select an active Team Member.");
    const awardSel = $("certAwardSelect");
    const awardTitle = awardSel.options[awardSel.selectedIndex]?.dataset.title || awardSel.value;
    if(!awardTitle) throw new Error("Select an active award.");
    const prizeSel = $("certPrizeSelect");
    const prizeTitle = prizeSel.options[prizeSel.selectedIndex]?.dataset.title || "";
    const prizeValue = prizeSel.options[prizeSel.selectedIndex]?.dataset.value || "";
    const state = ($("certState").value.trim() || member.country || "TEAM").toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,6) || "TEAM";
    const month = Number($("certMonth").value), year = Number($("certYear").value);
    const monthStr=String(month).padStart(2,"0"), monthName=MONTH_NAMES[month-1];
    const badge = "team-recognition";
    const counterKey=`${year}-${monthStr}-${state}`;
    const counterRef=doc(db,"certCounters",counterKey);
    const certId=await runTransaction(db,async tx=>{const cs=await tx.get(counterRef);const next=(cs.exists()?cs.data().count:0)+1;tx.set(counterRef,{count:next});return `IXP-CERT-${year}-${monthStr}-${state}-${String(next).padStart(6,"0")}`;});
    const issueDate=new Date(), verifyUrl=`${window.location.origin}${window.location.pathname}?verify=${encodeURIComponent(certId)}`;
    await ensureFontsReady();
    const canvas=$("certCanvas"),ctx=canvas.getContext("2d");
    const certData={certId,recipientName:member.fullName||member.email,awardTitle,state,monthName,year,badge,verifiedReferrals:0,revenue:0,rank:null,prizeTitle,prizeValue,issueDateStr:issueDate.toLocaleDateString()};
    drawCertificate(canvas,certData);
    await drawQRCodeOntoCanvas(ctx,verifyUrl,canvas.width-46-380,canvas.height-46-195,150);
    $("certCanvasWrap").classList.remove("hidden");$("certActionsRow").classList.remove("hidden");
    await setDoc(doc(db,"certificates",certId),{
      certificateId:certId,recipientUid:uid,recipientType:"teamMember",recipientName:certData.recipientName,
      teamMemberRole:member.roleTitle||"Team Member",accountCode:member.referralCode||"",awardTitle,state,month,monthName,year,
      prizeTitle,prizeValue,verifiedReferrals:0,rejectedReferrals:0,revenue:0,badge,rank:null,
      issueDate:serverTimestamp(),status:"active",verifyUrl,createdBy:currentUser?.uid||"admin",createdAt:serverTimestamp()
    });
    try{await ixpTeamLog("team_member_recognition_issued",certId,{recipientUid:uid,recipientName:certData.recipientName,awardTitle,certificateId:certId});}catch(_){}
    window.__lastCertCanvas=canvas;window.__lastCertId=certId;
    setFormMsg($("generateCertMsg"),`Recognition certificate ${certId} issued to ${certData.recipientName}.`,"success");
    toast("Team Member recognition issued.");
    sendNotification(uid,"You have received team recognition! 🏆",`${awardTitle} — certificate ${certId} is ready to view and download.`,"certificate-issued");
  }catch(err){console.error(err);setFormMsg($("generateCertMsg"),err.message||"Could not generate certificate.","error");}
  finally{btn.disabled=false;btn.textContent="Generate certificate";}
});

$("certDownloadPngBtn")?.addEventListener("click", ()=>{
  const canvas = window.__lastCertCanvas; if(!canvas) return;
  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/png"); a.download = `${window.__lastCertId||"certificate"}.png`; a.click();
});
$("certDownloadJpgBtn")?.addEventListener("click", ()=>{
  const canvas = window.__lastCertCanvas; if(!canvas) return;
  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/jpeg", 0.92); a.download = `${window.__lastCertId||"certificate"}.jpg`; a.click();
});
$("certDownloadPdfBtn")?.addEventListener("click", ()=>{
  const canvas = window.__lastCertCanvas;
  if(!canvas || !window.jspdf){ toast("PDF library still loading — try again in a moment."); return; }
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ orientation:"landscape", unit:"pt", format:"a4" });
  const pageW = pdf.internal.pageSize.getWidth(), pageH = pdf.internal.pageSize.getHeight();
  pdf.addImage(canvas.toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, pageW, pageH);
  pdf.save(`${window.__lastCertId||"certificate"}.pdf`);
});

// Regenerate a certificate's image entirely client-side from its Firestore
// data fields — no Firebase Storage involved anywhere in this module. Used
// for every download/preview/share action on a previously-issued certificate.
async function regenerateCertCanvas(cert){
  await ensureFontsReady();
  const canvas = document.createElement("canvas");
  canvas.width = 1754; canvas.height = 1241;
  const ctx = canvas.getContext("2d");
  const certId = cert.certificateId || cert.id;
  const verifyUrl = cert.verifyUrl || `${window.location.origin}${window.location.pathname}?verify=${encodeURIComponent(certId)}`;
  const issueDateStr = cert.issueDate?.toDate ? cert.issueDate.toDate().toLocaleDateString() : new Date().toLocaleDateString();
  drawCertificate(canvas, {
    certId, recipientName: cert.recipientName, awardTitle: cert.awardTitle,
    state: cert.state, monthName: cert.monthName, year: cert.year, badge: cert.badge,
    verifiedReferrals: cert.verifiedReferrals, revenue: cert.revenue, rank: cert.rank,
    prizeTitle: cert.prizeTitle, prizeValue: cert.prizeValue, issueDateStr
  });
  await drawQRCodeOntoCanvas(ctx, verifyUrl, canvas.width-46-380, canvas.height-46-195, 150);
  return canvas;
}

async function downloadCertificate(cert, format){
  try{
    const canvas = await regenerateCertCanvas(cert);
    const certId = cert.certificateId || cert.id;
    if(format === "png"){
      const a = document.createElement("a");
      a.href = canvas.toDataURL("image/png"); a.download = `${certId}.png`; a.click();
    } else if(format === "jpg"){
      const a = document.createElement("a");
      a.href = canvas.toDataURL("image/jpeg",0.92); a.download = `${certId}.jpg`; a.click();
    } else if(format === "pdf"){
      if(!window.jspdf){ toast("PDF library still loading — try again in a moment."); return; }
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({ orientation:"landscape", unit:"pt", format:"a4" });
      const pageW = pdf.internal.pageSize.getWidth(), pageH = pdf.internal.pageSize.getHeight();
      pdf.addImage(canvas.toDataURL("image/jpeg",0.95), "JPEG", 0, 0, pageW, pageH);
      pdf.save(`${certId}.pdf`);
    } else if(format === "preview"){
      const visible = $("certCanvas");
      visible.getContext("2d").drawImage(canvas, 0, 0, visible.width, visible.height);
      $("certCanvasWrap").classList.remove("hidden");
      $("certActionsRow").classList.remove("hidden");
      window.__lastCertCanvas = canvas;
      window.__lastCertId = certId;
      $("certCanvasWrap").scrollIntoView({ behavior:"smooth", block:"center" });
    }
  }catch(err){
    console.error(err);
    toast("Could not prepare that download.");
  }
}

// ---------- Share ----------
function buildShareUrls(url, text){
  const enc = encodeURIComponent;
  return {
    whatsapp: `https://wa.me/?text=${enc(text+" "+url)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}`,
    twitter: `https://twitter.com/intent/tweet?text=${enc(text)}&url=${enc(url)}`,
    telegram: `https://t.me/share/url?url=${enc(url)}&text=${enc(text)}`,
    email: `mailto:?subject=${enc(text)}&body=${enc(url)}`
  };
}
function openShareRow(url, title, evt){
  if(!url){ toast("No verification link available for this certificate."); return; }
  document.getElementById("__shareMenu")?.remove();
  const urls = buildShareUrls(url, `Certificate: ${title}`);
  const menu = document.createElement("div");
  menu.id = "__shareMenu";
  menu.style.cssText = "position:fixed; z-index:400; background:#FDFCF8; border:1px solid rgba(15,26,46,0.15); border-radius:12px; padding:14px; box-shadow:0 12px 30px rgba(15,26,46,0.25); display:flex; flex-direction:column; gap:4px; max-width:220px;";
  const items = [["WhatsApp",urls.whatsapp],["Facebook",urls.facebook],["LinkedIn",urls.linkedin],["Twitter/X",urls.twitter],["Telegram",urls.telegram],["Email",urls.email]];
  menu.innerHTML = items.map(([label,href])=>`<a href="${href}" target="_blank" rel="noopener" style="font-size:13px; font-weight:600; color:#0F1A2E; text-decoration:none; padding:6px 8px; border-radius:6px;">${label}</a>`).join("")
    + `<button type="button" id="__copyLinkBtn" style="text-align:left; font-size:13px; font-weight:600; background:none; border:none; padding:6px 8px; color:#0F1A2E; cursor:pointer;">Copy link</button>`;
  document.body.appendChild(menu);
  const rect = evt?.currentTarget?.getBoundingClientRect?.() || { left:20, bottom:20 };
  menu.style.left = Math.min(rect.left, window.innerWidth-240)+"px";
  menu.style.top = (rect.bottom+8)+"px";
  document.getElementById("__copyLinkBtn").addEventListener("click", ()=>{
    navigator.clipboard?.writeText(url).then(()=>toast("Link copied.")).catch(()=>{});
    menu.remove();
  });
  setTimeout(()=>{
    document.addEventListener("click", function outside(ev){
      if(!menu.contains(ev.target)){ menu.remove(); document.removeEventListener("click", outside); }
    });
  }, 0);
}

// ---------- Certificates: admin list ----------
function loadCertificatesForAdmin(){
  if(unsubCertsAdmin) unsubCertsAdmin();
  const q = query(collection(db,"certificates"), orderBy("createdAt","desc"));
  unsubCertsAdmin = onSnapshot(q, (snap)=>{
    const certs = [];
    snap.forEach(d=> certs.push({ id:d.id, ...d.data() }));
    populateCertTeamMemberSelect().catch(e=>console.warn("Team member recipient list",e));
    renderCertsAdmin(certs.filter(c=>c.recipientType === "teamMember"));
    const rc = $("rcCertCount"); if(rc) rc.textContent = certs.length;
    const now = new Date();
    const thisMonth = certs.filter(c=>{
      const d = c.createdAt?.toDate ? c.createdAt.toDate() : null;
      return d && d.getMonth()===now.getMonth() && d.getFullYear()===now.getFullYear();
    }).length;
    const rm = $("rcMonthCount"); if(rm) rm.textContent = thisMonth;
    renderHallOfFame(certs);
  }, err=>console.error(err));
}
function renderCertsAdmin(certs){
  const tbody = $("certTableBodyAdmin");
  if(!tbody) return;
  tbody.innerHTML = "";
  $("certEmptyStateAdmin")?.classList.toggle("hidden", certs.length>0);
  for(const c of certs){
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="mono" style="font-size:12px;">${escapeHtml(c.certificateId||c.id)}</td>
      <td>${escapeHtml(c.recipientName||"—")}</td>
      <td>${escapeHtml(c.awardTitle||"—")}</td>
      <td>${badgeChipHtml(c.badge||"none")}</td>
      <td>${fmtDate(c.createdAt)}</td>
      <td><span class="status-chip ${c.status==="revoked"?"rejected":"approved"}">${c.status||"active"}</span></td>
      <td style="white-space:nowrap;">
        <button type="button" class="btn-sm approve" data-action="preview" data-id="${c.id}">Preview</button>
        <button type="button" class="btn-sm confirm" data-action="png" data-id="${c.id}">PNG</button>
        <button type="button" class="btn-sm confirm" data-action="jpg" data-id="${c.id}">JPG</button>
        <button type="button" class="btn-sm confirm" data-action="pdf" data-id="${c.id}">PDF</button>
        <button type="button" class="btn-sm reject" data-action="revoke" data-id="${c.id}">${c.status==="revoked"?"Reinstate":"Revoke"}</button>
        <button type="button" class="btn-sm reject" data-action="delete" data-id="${c.id}">Delete</button>
      </td>`;
    tbody.appendChild(tr);
  }
  tbody.querySelectorAll("button[data-action]").forEach(btn=>{
    btn.addEventListener("click", async ()=>{
      const { action, id } = btn.dataset;
      const cert = certs.find(c=>c.id===id);
      if(!cert) return;
      if(action==="preview") return downloadCertificate(cert, "preview");
      if(action==="png") return downloadCertificate(cert, "png");
      if(action==="jpg") return downloadCertificate(cert, "jpg");
      if(action==="pdf") return downloadCertificate(cert, "pdf");
      if(action==="revoke"){
        try{ await updateDoc(doc(db,"certificates",id), { status: cert.status==="revoked" ? "active" : "revoked" }); toast("Updated."); }
        catch(err){ toast("Could not update."); }
        return;
      }
      if(action==="delete"){
        try{ await deleteDoc(doc(db,"certificates",id)); toast("Certificate deleted."); }
        catch(err){ toast("Could not delete."); }
      }
    });
  });
}

// ---------- Certificates: rep list ----------
function loadCertificatesForRep(uid){
  if(unsubCertsRep) unsubCertsRep();
  const q = query(collection(db,"certificates"), where("recipientUid","==",uid));
  unsubCertsRep = onSnapshot(q, (snap)=>{
    const certs = [];
    snap.forEach(d=> certs.push({ id:d.id, ...d.data() }));
    certs.sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
    renderCertsRep(certs);
    const rc = $("repCertCount"); if(rc) rc.textContent = certs.length;
  }, err=>console.error(err));
}
function renderCertsRep(certs){
  const tbody = $("certTableBodyRep");
  if(!tbody) return;
  tbody.innerHTML = "";
  $("certEmptyStateRep")?.classList.toggle("hidden", certs.length>0);
  for(const c of certs){
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="mono" style="font-size:12px;">${escapeHtml(c.certificateId||c.id)}</td>
      <td>${escapeHtml(c.awardTitle||"—")}</td>
      <td>${badgeChipHtml(c.badge||"none")}</td>
      <td>${fmtDate(c.createdAt)}</td>
      <td style="white-space:nowrap;">
        <button type="button" class="btn-sm approve" data-action="preview" data-id="${c.id}">Preview</button>
        <button type="button" class="btn-sm confirm" data-action="png" data-id="${c.id}">PNG</button>
        <button type="button" class="btn-sm confirm" data-action="jpg" data-id="${c.id}">JPG</button>
        <button type="button" class="btn-sm confirm" data-action="pdf" data-id="${c.id}">PDF</button>
        <button type="button" class="btn-sm approve" data-action="share" data-url="${c.verifyUrl||''}" data-title="${escapeHtml(c.awardTitle||'')}">Share</button>
      </td>`;
    tbody.appendChild(tr);
  }
  tbody.querySelectorAll("button[data-action]").forEach(btn=>{
    btn.addEventListener("click", (evt)=>{
      const { action, id, url, title } = btn.dataset;
      const cert = certs.find(c=>c.id===id);
      if(action==="preview" && cert) return downloadCertificate(cert, "preview");
      if(action==="png" && cert) return downloadCertificate(cert, "png");
      if(action==="jpg" && cert) return downloadCertificate(cert, "jpg");
      if(action==="pdf" && cert) return downloadCertificate(cert, "pdf");
      if(action==="share") return openShareRow(url, title, evt);
    });
  });
}

// ---------- Hall of Fame ----------
function renderHallOfFame(certs){
  const sorted = [...certs].filter(c=>c.recipientType === "teamMember" && c.status!=="revoked")
    .sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0)).slice(0,24);
  [["hofGridAdmin","hofEmptyStateAdmin"], ["hofGridRep","hofEmptyStateRep"]].forEach(([gridId,emptyId])=>{
    const grid = $(gridId);
    if(!grid) return;
    grid.innerHTML = "";
    $(emptyId)?.classList.toggle("hidden", sorted.length>0);
    for(const c of sorted){
      const card = document.createElement("div");
      card.className = "hof-card";
      card.innerHTML = `
        <div class="hof-award">${escapeHtml(c.awardTitle||"—")}</div>
        <h4>${escapeHtml(c.recipientName||"—")}</h4>
        <div class="hof-meta">${escapeHtml(c.state||"")} · ${escapeHtml(c.monthName||"")} ${c.year||""}</div>
        <div style="margin-top:10px;">${badgeChipHtml(c.badge||"none")}</div>`;
      grid.appendChild(card);
    }
  });
}

// ---------- Verification (works with zero login) ----------
async function lookupCertificate(certId){
  certId = (certId||"").trim();
  if(!certId) return null;
  const snap = await getDoc(doc(db,"certificates",certId));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}
function renderVerifyResult(container, cert){
  if(!container) return;
  if(!cert){
    container.innerHTML = `<div class="verify-result invalid"><h3 style="margin:0;">Invalid Certificate</h3><p style="margin:8px 0 0;">No certificate was found with that ID.</p></div>`;
    return;
  }
  const revoked = cert.status === "revoked";
  container.innerHTML = `
    <div class="verify-result ${revoked?"invalid":"valid"}">
      <h3 style="margin:0;">${revoked?"Certificate Revoked":"Verified Certificate"}</h3>
      <dl>
        <dt>Recipient</dt><dd>${escapeHtml(cert.recipientName||"—")}</dd>
        <dt>Award</dt><dd>${escapeHtml(cert.awardTitle||"—")}</dd>
        <dt>State</dt><dd>${escapeHtml(cert.state||"—")}</dd>
        <dt>Period</dt><dd>${escapeHtml(cert.monthName||"")} ${cert.year||""}</dd>
        <dt>Badge</dt><dd>${badgeChipHtml(cert.badge||"none")}</dd>
        <dt>Prize</dt><dd>${escapeHtml(cert.prizeTitle||"—")}${cert.prizeValue?" — "+escapeHtml(cert.prizeValue):""}</dd>
        <dt>Rank</dt><dd>${cert.rank ? "#"+cert.rank : "—"}</dd>
        <dt>Issued</dt><dd>${fmtDate(cert.issueDate)}</dd>
      </dl>
    </div>`;
}
async function runVerify(inputId, resultId){
  const val = $(inputId)?.value;
  const container = $(resultId);
  if(container) container.innerHTML = `<p class="hint">Checking…</p>`;
  try{
    const cert = await lookupCertificate(val);
    renderVerifyResult(container, cert);
  }catch(err){
    if(container) container.innerHTML = `<div class="verify-result invalid"><h3 style="margin:0;">Could not verify</h3><p style="margin:8px 0 0;">${escapeHtml(err.message||"Try again.")}</p></div>`;
  }
}
$("verifyCertBtnAdmin")?.addEventListener("click", ()=> runVerify("verifyCertInputAdmin","verifyResultAdmin"));
$("verifyCertBtnRep")?.addEventListener("click", ()=> runVerify("verifyCertInputRep","verifyResultRep"));
$("publicVerifyBtn")?.addEventListener("click", ()=> runVerify("publicVerifyInput","publicVerifyResult"));
$("backToSiteBtn")?.addEventListener("click", ()=>{
  window.__isVerifyMode = false;
  $("publicVerifyPage").classList.add("hidden");
  const url = new URL(window.location.href);
  url.searchParams.delete("verify");
  window.history.replaceState({}, "", url.pathname);
  showLanding();
});

// Auto-run verification if the URL was opened with ?verify=<certId> (e.g. from a QR scan)
(function checkVerifyParam(){
  const params = new URLSearchParams(window.location.search);
  const certId = params.get("verify");
  if(certId){
    window.__isVerifyMode = true;
    $("authLoadingScreen").classList.add("hidden");
    $("publicVerifyPage").classList.remove("hidden");
    $("landing").classList.add("hidden");
    $("publicVerifyInput").value = certId;
    runVerify("publicVerifyInput","publicVerifyResult");
  }
})();

// ================= PUBLIC CLIENT PAYMENT PAGE =================
// Opened via a ?pay=<clientDocId> link that a rep copies and sends to their
// client (see "Copy payment link" in the rep dashboard). No login required.
//
// IMPORTANT — honest security note: this app has no backend server, so this
// payment flow uses Paystack's public key directly in the browser (safe —
// a public key can only *start* a payment, never move money or read past
// transactions). After Paystack confirms payment in the popup, the browser
// records the reference/amount on the client's record — but that reference
// is NOT cryptographically re-verified against Paystack's servers here,
// since doing that safely requires a secret key, which must never live in
// client-side code. That's exactly why the admin's "Confirm payment" button
// stays a required, separate, manual step: admin cross-checks the reference
// shown against their real Paystack dashboard before approving. For fully
// automatic, tamper-proof verification with no manual check, the correct
// upgrade path is a Firebase Cloud Function (a small backend) that verifies
// the reference server-side with your Paystack secret key — happy to build
// that if you want to remove the manual cross-check step later.
(function checkPayParam(){
  const params = new URLSearchParams(window.location.search);
  const clientId = params.get("pay");
  if(clientId){
    window.__isVerifyMode = true; // reuse the same guard so login routing doesn't fight this page
    $("authLoadingScreen").classList.add("hidden");
    $("landing").classList.add("hidden");
    $("publicPayPage").classList.remove("hidden");
    loadPaymentClient(clientId);
  }
})();

async function loadPaymentClient(clientId){
  const summary = $("payClientSummary");
  try{
    const snap = await getDoc(doc(db, "clients", clientId));
    if(!snap.exists()){
      summary.textContent = "We couldn't find this payment request. Please ask your representative for a new link.";
      return;
    }
    const client = snap.data();
    if(client.paymentStatus !== "pending"){
      summary.textContent = client.paymentStatus === "confirmed"
        ? "This payment has already been confirmed — no further action is needed."
        : "This payment request is no longer active. Please contact your representative.";
      return;
    }
    summary.innerHTML = `<b>${escapeHtml(client.clientName||"")}</b> — ${escapeHtml(client.package||"package")}`;
    $("payAmountBlock").innerHTML = `<div style="font-family:'Fraunces',serif; font-size:32px; margin:14px 0; color:var(--ink);">₦${Number(client.packageAmount||0).toLocaleString()}</div>`;
    const payBtn = $("payNowBtn");
    payBtn.classList.remove("hidden");
    payBtn.onclick = ()=> startPaystackPayment(clientId, client);
  }catch(err){
    console.error(err);
    summary.textContent = "Something went wrong loading this payment request.";
  }
}

function startPaystackPayment(clientId, client){
  if(!window.PaystackPop){
    $("payResultMsg").innerHTML = `<div class="verify-result invalid">Payment system is still loading — please try again in a moment.</div>`;
    return;
  }
  if(PAYSTACK_PUBLIC_KEY.startsWith("pk_test_replace_")){
    $("payResultMsg").innerHTML = `<div class="verify-result invalid"><h3 style="margin:0;">Payments aren't set up yet</h3><p style="margin:8px 0 0;">The site owner hasn't added a real Paystack key yet. No money can move until they do — please check back shortly.</p></div>`;
    return;
  }
  if(!client.email){
    $("payResultMsg").innerHTML = `<div class="verify-result invalid">This payment request has no email on file. Please contact your representative.</div>`;
    return;
  }
  const handler = window.PaystackPop.setup({
    key: PAYSTACK_PUBLIC_KEY,
    email: client.email,
    amount: Math.round(Number(client.packageAmount||0) * 100), // Paystack expects kobo
    currency: "NGN",
    ref: `IXP-PAY-${clientId}-${Date.now()}`,
    metadata: { clientId, clientName: client.clientName || "", package: client.package || "" },
    callback: function(response){
      recordClientPayment(clientId, response.reference, client.packageAmount);
    },
    onClose: function(){
      toast("Payment window closed.");
    }
  });
  handler.openIframe();
}

async function recordClientPayment(clientId, reference, amount){
  try{
    await updateDoc(doc(db, "clients", clientId), {
      paymentReference: reference,
      paidAmount: Number(amount) || 0,
      paidAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    $("payResultMsg").innerHTML = `
      <div class="verify-result valid">
        <h3 style="margin:0;">Payment received</h3>
        <p style="margin:8px 0 0;">Reference: <b>${escapeHtml(reference)}</b>. Your representative's office will confirm this shortly.</p>
      </div>`;
    $("payNowBtn").classList.add("hidden");
  }catch(err){
    console.error(err);
    $("payResultMsg").innerHTML = `
      <div class="verify-result invalid">
        Payment went through, but we couldn't save the reference automatically. Please keep this reference and share it with your representative: <b>${escapeHtml(reference)}</b>
      </div>`;
  }
}

$("backToSiteBtnPay")?.addEventListener("click", ()=>{
  window.__isVerifyMode = false;
  $("publicPayPage").classList.add("hidden");
  const url = new URL(window.location.href);
  url.searchParams.delete("pay");
  window.history.replaceState({}, "", url.pathname);
  showLanding();
});

// ================= CLIENT DASHBOARD (Invoice / Receipt) =================
// Decorative barcode (visual authenticity for the receipt, not a real
// scannable code) — bar widths are deterministically derived from the
// receipt number so it looks consistent rather than random-per-render.
function generateBarcode(containerId, seedText){
  const el = $(containerId);
  if(!el) return;
  el.innerHTML = "";
  let seed = 0;
  for(let i=0; i<seedText.length; i++) seed = (seed * 31 + seedText.charCodeAt(i)) >>> 0;
  function rand(){ seed = (seed * 1103515245 + 12345) >>> 0; return (seed >>> 8) / 16777216; }
  const barCount = 46;
  for(let i=0; i<barCount; i++){
    const bar = document.createElement("div");
    const w = 1 + Math.floor(rand()*2);
    const h = 55 + Math.floor(rand()*45);
    bar.style.width = w + "px";
    bar.style.height = h + "%";
    el.appendChild(bar);
  }
}

const WORLD_CURRENCIES = [{"code":"AED","name":"United Arab Emirates Dirham","symbol":"AED"},{"code":"AFN","name":"Afghan Afghani","symbol":"AFN"},{"code":"ALL","name":"Albanian Lek","symbol":"ALL"},{"code":"AMD","name":"Armenian Dram","symbol":"AMD"},{"code":"AOA","name":"Angolan Kwanza","symbol":"AOA"},{"code":"ARS","name":"Argentine Peso","symbol":"ARS"},{"code":"AUD","name":"Australian Dollar","symbol":"A$"},{"code":"AWG","name":"Aruban Florin","symbol":"AWG"},{"code":"AZN","name":"Azerbaijani Manat","symbol":"AZN"},{"code":"BAM","name":"Bosnia-Herzegovina Convertible Mark","symbol":"BAM"},{"code":"BBD","name":"Barbadian Dollar","symbol":"BBD"},{"code":"BDT","name":"Bangladeshi Taka","symbol":"BDT"},{"code":"BGN","name":"Bulgarian Lev","symbol":"BGN"},{"code":"BHD","name":"Bahraini Dinar","symbol":"BHD"},{"code":"BIF","name":"Burundian Franc","symbol":"BIF"},{"code":"BMD","name":"Bermudan Dollar","symbol":"BMD"},{"code":"BND","name":"Brunei Dollar","symbol":"BND"},{"code":"BOB","name":"Bolivian Boliviano","symbol":"BOB"},{"code":"BRL","name":"Brazilian Real","symbol":"R$"},{"code":"BSD","name":"Bahamian Dollar","symbol":"BSD"},{"code":"BTN","name":"Bhutanese Ngultrum","symbol":"BTN"},{"code":"BWP","name":"Botswanan Pula","symbol":"BWP"},{"code":"BYN","name":"Belarusian Ruble","symbol":"BYN"},{"code":"BZD","name":"Belize Dollar","symbol":"BZD"},{"code":"CAD","name":"Canadian Dollar","symbol":"CA$"},{"code":"CDF","name":"Congolese Franc","symbol":"CDF"},{"code":"CHF","name":"Swiss Franc","symbol":"CHF"},{"code":"CLP","name":"Chilean Peso","symbol":"CLP"},{"code":"CNY","name":"Chinese Yuan","symbol":"CN¥"},{"code":"COP","name":"Colombian Peso","symbol":"COP"},{"code":"CRC","name":"Costa Rican Colón","symbol":"CRC"},{"code":"CUP","name":"Cuban Peso","symbol":"CUP"},{"code":"CVE","name":"Cape Verdean Escudo","symbol":"CVE"},{"code":"CZK","name":"Czech Koruna","symbol":"CZK"},{"code":"DJF","name":"Djiboutian Franc","symbol":"DJF"},{"code":"DKK","name":"Danish Krone","symbol":"DKK"},{"code":"DOP","name":"Dominican Peso","symbol":"DOP"},{"code":"DZD","name":"Algerian Dinar","symbol":"DZD"},{"code":"EGP","name":"Egyptian Pound","symbol":"EGP"},{"code":"ERN","name":"Eritrean Nakfa","symbol":"ERN"},{"code":"ETB","name":"Ethiopian Birr","symbol":"ETB"},{"code":"EUR","name":"Euro","symbol":"€"},{"code":"FJD","name":"Fijian Dollar","symbol":"FJD"},{"code":"FKP","name":"Falkland Islands Pound","symbol":"FKP"},{"code":"GBP","name":"British Pound","symbol":"£"},{"code":"GEL","name":"Georgian Lari","symbol":"GEL"},{"code":"GHS","name":"Ghanaian Cedi","symbol":"GHS"},{"code":"GIP","name":"Gibraltar Pound","symbol":"GIP"},{"code":"GMD","name":"Gambian Dalasi","symbol":"GMD"},{"code":"GNF","name":"Guinean Franc","symbol":"GNF"},{"code":"GTQ","name":"Guatemalan Quetzal","symbol":"GTQ"},{"code":"GYD","name":"Guyanaese Dollar","symbol":"GYD"},{"code":"HKD","name":"Hong Kong Dollar","symbol":"HK$"},{"code":"HNL","name":"Honduran Lempira","symbol":"HNL"},{"code":"HTG","name":"Haitian Gourde","symbol":"HTG"},{"code":"HUF","name":"Hungarian Forint","symbol":"HUF"},{"code":"IDR","name":"Indonesian Rupiah","symbol":"IDR"},{"code":"ILS","name":"Israeli New Shekel","symbol":"₪"},{"code":"INR","name":"Indian Rupee","symbol":"₹"},{"code":"IQD","name":"Iraqi Dinar","symbol":"IQD"},{"code":"IRR","name":"Iranian Rial","symbol":"IRR"},{"code":"ISK","name":"Icelandic Króna","symbol":"ISK"},{"code":"JMD","name":"Jamaican Dollar","symbol":"JMD"},{"code":"JOD","name":"Jordanian Dinar","symbol":"JOD"},{"code":"JPY","name":"Japanese Yen","symbol":"¥"},{"code":"KES","name":"Kenyan Shilling","symbol":"KES"},{"code":"KGS","name":"Kyrgystani Som","symbol":"KGS"},{"code":"KHR","name":"Cambodian Riel","symbol":"KHR"},{"code":"KMF","name":"Comorian Franc","symbol":"KMF"},{"code":"KPW","name":"North Korean Won","symbol":"KPW"},{"code":"KRW","name":"South Korean Won","symbol":"₩"},{"code":"KWD","name":"Kuwaiti Dinar","symbol":"KWD"},{"code":"KYD","name":"Cayman Islands Dollar","symbol":"KYD"},{"code":"KZT","name":"Kazakhstani Tenge","symbol":"KZT"},{"code":"LAK","name":"Laotian Kip","symbol":"LAK"},{"code":"LBP","name":"Lebanese Pound","symbol":"LBP"},{"code":"LKR","name":"Sri Lankan Rupee","symbol":"LKR"},{"code":"LRD","name":"Liberian Dollar","symbol":"LRD"},{"code":"LSL","name":"Lesotho Loti","symbol":"LSL"},{"code":"LYD","name":"Libyan Dinar","symbol":"LYD"},{"code":"MAD","name":"Moroccan Dirham","symbol":"MAD"},{"code":"MDL","name":"Moldovan Leu","symbol":"MDL"},{"code":"MGA","name":"Malagasy Ariary","symbol":"MGA"},{"code":"MKD","name":"Macedonian Denar","symbol":"MKD"},{"code":"MMK","name":"Myanmar Kyat","symbol":"MMK"},{"code":"MNT","name":"Mongolian Tugrik","symbol":"MNT"},{"code":"MOP","name":"Macanese Pataca","symbol":"MOP"},{"code":"MRU","name":"Mauritanian Ouguiya","symbol":"MRU"},{"code":"MUR","name":"Mauritian Rupee","symbol":"MUR"},{"code":"MVR","name":"Maldivian Rufiyaa","symbol":"MVR"},{"code":"MWK","name":"Malawian Kwacha","symbol":"MWK"},{"code":"MXN","name":"Mexican Peso","symbol":"MX$"},{"code":"MYR","name":"Malaysian Ringgit","symbol":"MYR"},{"code":"MZN","name":"Mozambican Metical","symbol":"MZN"},{"code":"NAD","name":"Namibian Dollar","symbol":"NAD"},{"code":"NGN","name":"Nigerian Naira","symbol":"NGN"},{"code":"NIO","name":"Nicaraguan Córdoba","symbol":"NIO"},{"code":"NOK","name":"Norwegian Krone","symbol":"NOK"},{"code":"NPR","name":"Nepalese Rupee","symbol":"NPR"},{"code":"NZD","name":"New Zealand Dollar","symbol":"NZ$"},{"code":"OMR","name":"Omani Rial","symbol":"OMR"},{"code":"PAB","name":"Panamanian Balboa","symbol":"PAB"},{"code":"PEN","name":"Peruvian Sol","symbol":"PEN"},{"code":"PGK","name":"Papua New Guinean Kina","symbol":"PGK"},{"code":"PHP","name":"Philippine Peso","symbol":"₱"},{"code":"PKR","name":"Pakistani Rupee","symbol":"PKR"},{"code":"PLN","name":"Polish Zloty","symbol":"PLN"},{"code":"PYG","name":"Paraguayan Guarani","symbol":"PYG"},{"code":"QAR","name":"Qatari Riyal","symbol":"QAR"},{"code":"RON","name":"Romanian Leu","symbol":"RON"},{"code":"RSD","name":"Serbian Dinar","symbol":"RSD"},{"code":"RUB","name":"Russian Ruble","symbol":"RUB"},{"code":"RWF","name":"Rwandan Franc","symbol":"RWF"},{"code":"SAR","name":"Saudi Riyal","symbol":"SAR"},{"code":"SBD","name":"Solomon Islands Dollar","symbol":"SBD"},{"code":"SCR","name":"Seychellois Rupee","symbol":"SCR"},{"code":"SDG","name":"Sudanese Pound","symbol":"SDG"},{"code":"SEK","name":"Swedish Krona","symbol":"SEK"},{"code":"SGD","name":"Singapore Dollar","symbol":"SGD"},{"code":"SHP","name":"St. Helena Pound","symbol":"SHP"},{"code":"SLE","name":"Sierra Leonean Leone","symbol":"SLE"},{"code":"SOS","name":"Somali Shilling","symbol":"SOS"},{"code":"SRD","name":"Surinamese Dollar","symbol":"SRD"},{"code":"SSP","name":"South Sudanese Pound","symbol":"SSP"},{"code":"STN","name":"São Tomé & Príncipe Dobra","symbol":"STN"},{"code":"SYP","name":"Syrian Pound","symbol":"SYP"},{"code":"SZL","name":"Swazi Lilangeni","symbol":"SZL"},{"code":"THB","name":"Thai Baht","symbol":"THB"},{"code":"TJS","name":"Tajikistani Somoni","symbol":"TJS"},{"code":"TMT","name":"Turkmenistani Manat","symbol":"TMT"},{"code":"TND","name":"Tunisian Dinar","symbol":"TND"},{"code":"TOP","name":"Tongan Paʻanga","symbol":"TOP"},{"code":"TRY","name":"Turkish Lira","symbol":"TRY"},{"code":"TTD","name":"Trinidad & Tobago Dollar","symbol":"TTD"},{"code":"TWD","name":"New Taiwan Dollar","symbol":"NT$"},{"code":"TZS","name":"Tanzanian Shilling","symbol":"TZS"},{"code":"UAH","name":"Ukrainian Hryvnia","symbol":"UAH"},{"code":"UGX","name":"Ugandan Shilling","symbol":"UGX"},{"code":"USD","name":"US Dollar","symbol":"$"},{"code":"UYU","name":"Uruguayan Peso","symbol":"UYU"},{"code":"UZS","name":"Uzbekistani Som","symbol":"UZS"},{"code":"VES","name":"Venezuelan Bolívar","symbol":"VES"},{"code":"VND","name":"Vietnamese Dong","symbol":"₫"},{"code":"VUV","name":"Vanuatu Vatu","symbol":"VUV"},{"code":"WST","name":"Samoan Tala","symbol":"WST"},{"code":"XAF","name":"Central African CFA Franc","symbol":"FCFA"},{"code":"XCD","name":"East Caribbean Dollar","symbol":"EC$"},{"code":"XCG","name":"Caribbean guilder","symbol":"Cg."},{"code":"XOF","name":"West African CFA Franc","symbol":"F CFA"},{"code":"XPF","name":"CFP Franc","symbol":"CFPF"},{"code":"YER","name":"Yemeni Rial","symbol":"YER"},{"code":"ZAR","name":"South African Rand","symbol":"ZAR"},{"code":"ZMW","name":"Zambian Kwacha","symbol":"ZMW"},{"code":"ZWG","name":"Zimbabwean Gold","symbol":"ZWG"}];

function currencyInfo(code){
  return WORLD_CURRENCIES.find(c => c.code === code) || WORLD_CURRENCIES.find(c => c.code === "NGN") || {code:"NGN",name:"Nigerian Naira",symbol:"NGN"};
}

function populateCurrencySelect(selectId, selectedCode="NGN"){
  const el = $(selectId);
  if(!el) return;
  el.innerHTML = WORLD_CURRENCIES.map(c => `<option value="${c.code}">${escapeHtml(c.name)} (${c.code}) — ${escapeHtml(c.symbol || c.code)}</option>`).join("");
  el.value = WORLD_CURRENCIES.some(c => c.code === selectedCode) ? selectedCode : "NGN";
}

function formatCurrency(amount, code="NGN"){
  const n = Number(amount) || 0;
  try{
    return new Intl.NumberFormat(undefined, {style:"currency", currency:code, currencyDisplay:"symbol", maximumFractionDigits: 2}).format(n);
  }catch(e){
    const info = currencyInfo(code);
    return `${info.symbol || info.code}${n.toLocaleString()}`;
  }
}

function currencyName(code){
  const info = currencyInfo(code);
  return info.name || code;
}

function savedCurrency(key){
  try{ return localStorage.getItem(`ixp_${currentUser?.uid || "guest"}_${key}`) || "NGN"; }catch(e){ return "NGN"; }
}

function saveCurrency(key, code){
  try{ localStorage.setItem(`ixp_${currentUser?.uid || "guest"}_${key}`, code); }catch(e){}
}

function numberToWords(num){
  num = Math.round(Number(num) || 0);
  const units = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
  const teens = ['Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const thousands = ['', 'Thousand', 'Million', 'Billion'];
  function convert(n){
    if(n < 10) return units[n];
    if(n < 20) return teens[n-10];
    if(n < 100) return (tens[Math.floor(n/10)] + ' ' + units[n%10]).trim();
    if(n < 1000) return (units[Math.floor(n/100)] + ' Hundred ' + convert(n%100)).trim();
    let i = 0, orig = n;
    while(n >= 1000){ n = Math.floor(n/1000); i++; }
    return (convert(n) + ' ' + thousands[i] + ' ' + convert(orig % Math.pow(1000,i))).trim();
  }
  const words = convert(num).trim();
  return words ? words : "Zero";
}

function initClientDashboard(clientRecordId, clientRecord){
  // Self-signed-up clients have no linked rep-submission record — fall back
  // to their own profile doc for business name/address/document access.
  const source = clientRecord || currentUserDoc || {};
  const businessName = source.businessName || source.clientName || source.fullName || "Your Business";
  const address = source.address || "";
  window.__currentBusinessName = businessName; // used by renderBusinessLogo() for the initials fallback
  $("clientBizNameHead").textContent = businessName;
  $("clientBizAddressHead").textContent = address;
  $("invBizNameOut").textContent = businessName;
  $("invBizAddressOut").textContent = address;
  $("rcpBizNameOut").textContent = businessName;
  $("rcpBizAddressOut").textContent = address;
  renderBusinessLogo();
  loadPremiumPricing();
  if(currentUser) loadMyFeedback(currentUser.uid);

  const referredByBanner = $("clientReferredByBanner");
  if(referredByBanner){
    const referrerName = source.referredByRepName || source.repName;
    if(referrerName){
      referredByBanner.textContent = `Referred by: ${referrerName}`;
      referredByBanner.classList.remove("hidden");
    } else {
      referredByBanner.classList.add("hidden");
    }
  }

  // Show only the document type(s) this client is entitled to. The subnav
  // itself always stays visible now (Settings lives there too), even when
  // only one document type is shown.
  const access = source.documentAccess || "both";
  const showInvoice = access === "invoice" || access === "both";
  const showReceipt = access === "receipt" || access === "both";
  const invoiceTabBtn = document.querySelector('#clientDocSubnav button[data-tab="clientInvoiceTab"]');
  const receiptTabBtn = document.querySelector('#clientDocSubnav button[data-tab="clientReceiptTab"]');
  if(invoiceTabBtn) invoiceTabBtn.classList.toggle("hidden", !showInvoice);
  if(receiptTabBtn) receiptTabBtn.classList.toggle("hidden", !showReceipt);
  $("clientInvoicePanel").classList.toggle("hidden", !showInvoice);
  $("clientReceiptPanel").classList.toggle("hidden", !showReceipt);
  if(showInvoice){ $("clientInvoicePanel").classList.add("active"); }
  else if(showReceipt){ $("clientReceiptPanel").classList.add("active"); }

  wireSubnav("clientDocSubnav");
  initInvoiceGenerator();
  initReceiptGenerator();
  initPremiumSystem(currentUser.uid);
  initCreditSystem(currentUser.uid);
  initSignatureSettings();
  $("invShowSignature")?.addEventListener("change", updateInvoicePreview);
  $("rcpShowSignature")?.addEventListener("change", updateReceiptPreview);
}

// ---------- Invoice ----------
let invNo = "";
let invSessionConsumed = false;

function resetInvoiceSession(){
  invNo = "INV-" + (Math.floor(Math.random()*900000)+100000);
  $("invNoOut").textContent = invNo;
  $("invDateOut").textContent = new Date().toLocaleDateString('en-NG', {year:'numeric', month:'short', day:'numeric'});
  $("invClientName").value = "";
  $("invClientAddress").value = "";
  $("invDiscount").value = 0;
  $("invVat").value = 7.5;
  populateCurrencySelect("invCurrency", savedCurrency("invoiceCurrency"));
  $("invItemRows").innerHTML = "";
  addInvoiceRow();
  invSessionConsumed = false;
  $("invDownloadPdfBtn").classList.add("hidden");
  $("invPrintBtn").classList.add("hidden");
  $("invDownloadPngBtn").classList.add("hidden");
  $("invShareRow").classList.add("hidden");
  $("invGenerateBtn").classList.remove("hidden");
  setFormMsg($("invGenerateMsg"), "", "");
  updateInvoicePreview();
}

function addInvoiceRow(){
  const row = document.createElement("div");
  row.className = "doc-item-row";
  row.innerHTML = `
    <input placeholder="Description" class="inv-desc" />
    <input type="number" placeholder="Qty" value="1" min="1" class="inv-qty" />
    <input type="number" placeholder="Price" value="0" min="0" class="inv-price" />
    <button type="button" class="doc-remove-row">✕</button>`;
  row.querySelectorAll("input").forEach(inp=> inp.addEventListener("input", updateInvoicePreview));
  row.querySelector(".doc-remove-row").addEventListener("click", ()=>{ row.remove(); updateInvoicePreview(); });
  $("invItemRows").appendChild(row);
}

function initInvoiceGenerator(){
  $("invAddItemBtn").onclick = addInvoiceRow;
  $("invNewBtn").onclick = resetInvoiceSession;

  ["invClientName","invClientAddress","invDiscount","invVat","invBizPhone","invBizEmail","invPaymentTerms","invBankName","invAccountName","invAccountNumber"].forEach(id=>{
    $(id).addEventListener("input", updateInvoicePreview);
  });
  $("invCurrency")?.addEventListener("change", ()=>{{ saveCurrency("invoiceCurrency", $("invCurrency").value); updateInvoicePreview(); }});

  resetInvoiceSession();

  $("invGenerateBtn").onclick = async ()=>{
    if(invSessionConsumed){
      $("invDownloadPdfBtn").classList.remove("hidden");
      $("invDownloadPngBtn").classList.remove("hidden");
      $("invShareRow").classList.remove("hidden");
      return;
    }
    if(!canCreateDocument("invoice")){
      showBuyCredits();
      return;
    }
    const btn = $("invGenerateBtn");
    btn.disabled = true; btn.textContent = "Generating…";
    const ok = await consumeDocumentCredit("invoice", { documentId: invNo });
    btn.disabled = false; btn.textContent = "Generate invoice";
    if(!ok){
      showBuyCredits();
      return;
    }
    invSessionConsumed = true;
    // Persist the generated invoice and customer in the owner's private records archive.
    try {
      const currency = $("invCurrency")?.value || "NGN";
      const items = Array.from(document.querySelectorAll("#invItemRows .doc-item-row")).map(row => ({
        description: row.querySelector(".inv-desc")?.value || "Item",
        quantity: Number(row.querySelector(".inv-qty")?.value) || 0,
        unitPrice: Number(row.querySelector(".inv-price")?.value) || 0,
        lineTotal: (Number(row.querySelector(".inv-qty")?.value) || 0) * (Number(row.querySelector(".inv-price")?.value) || 0)
      }));
      const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
      const discountPercent = Number($("invDiscount")?.value) || 0;
      const vatPercent = Number($("invVat")?.value) || 0;
      const discountAmount = subtotal * discountPercent / 100;
      const vatAmount = (subtotal - discountAmount) * vatPercent / 100;
      const total = subtotal - discountAmount + vatAmount;
      await window.IXPRecords?.saveInvoice({
        number: invNo, customerName: $("invClientName")?.value || "", customerAddress: $("invClientAddress")?.value || "",
        businessName: currentUserDoc?.businessName || currentUserDoc?.fullName || "", currency, items,
        subtotal, discountPercent, discountAmount, vatPercent, vatAmount, total, amountPaid: 0,
        status: "Unpaid", issueDate: new Date().toISOString(), paymentTerms: $("invPaymentTerms")?.value || "Immediate",
        documentTitle: "Invoice", savedFrom: "invoice-generator"
      });
    } catch (recordError) {
      console.error("Invoice archive save failed:", recordError);
      setFormMsg($("invGenerateMsg"), "Invoice generated, but could not be archived. Please check Records & History permissions.", "info");
    }
    $("invGenerateBtn").classList.add("hidden");
    $("invDownloadPdfBtn").classList.remove("hidden");
    $("invDownloadPngBtn").classList.remove("hidden");
    $("invPrintBtn").classList.remove("hidden");
    $("invShareRow").classList.remove("hidden");
    setFormMsg($("invGenerateMsg"), "Invoice generated — download below.", "success");
  };

  $("invDownloadPdfBtn").onclick = ()=> downloadDoc("invoicePreview", `Proforma-${invNo}`, "pdf", "portrait-a4");
  $("invDownloadPngBtn").onclick = ()=> downloadDoc("invoicePreview", `Proforma-${invNo}`, "png");
  wireShareRow("invShare", "invoicePreview", ()=> `Proforma-${invNo}`, ()=> `Invoice ${invNo}`);
}

function updateInvoicePreview(){
  $("invClientNameOut").textContent = $("invClientName").value || "Customer name";
  $("invClientAddressOut").textContent = $("invClientAddress").value || "";

  // Business contact line (phone / email), only shown if provided
  const bizPhone = $("invBizPhone").value.trim();
  const bizEmail = $("invBizEmail").value.trim();
  const contactParts = [];
  if(bizPhone) contactParts.push("Ph: " + bizPhone);
  if(bizEmail) contactParts.push(bizEmail);
  $("invBizContactOut").textContent = contactParts.join("  ·  ");

  $("invMetaNoOut").textContent = $("invNoOut").textContent;
  $("invMetaDateOut").textContent = $("invDateOut").textContent;
  $("invMetaTermsOut").textContent = $("invPaymentTerms").value.trim() || "Immediate";

  // Bank details box — only rendered if the client filled at least one field
  const bankName = $("invBankName").value.trim();
  const acctName = $("invAccountName").value.trim();
  const acctNo = $("invAccountNumber").value.trim();
  if(bankName || acctName || acctNo){
    $("invBankBox").classList.remove("hidden");
    $("invBankOut").innerHTML = [
      acctName ? `<div>A/c Name: <b>${escapeHtml(acctName)}</b></div>` : "",
      bankName ? `<div>Bank: <b>${escapeHtml(bankName)}</b></div>` : "",
      acctNo ? `<div>A/c No.: <b>${escapeHtml(acctNo)}</b></div>` : ""
    ].join("");
  } else {
    $("invBankBox").classList.add("hidden");
  }

  const discountPct = Number($("invDiscount").value) || 0;
  const vatPct = Number($("invVat").value) || 0;
  $("invVatLabelOut").textContent = `VAT (${vatPct}%)`;

  const currency = $("invCurrency")?.value || "NGN";
  const info = currencyInfo(currency);
  const money = value => formatCurrency(value, currency);
  const headSymbol = info.symbol || currency;
  $("invCurrencyHead").textContent = headSymbol;
  $("invCurrencyHead2").textContent = headSymbol;

  let sub = 0;
  let rowsHtml = "";
  let sr = 1;
  document.querySelectorAll("#invItemRows .doc-item-row").forEach(row=>{
    const desc = row.querySelector(".inv-desc").value || "Item";
    const qty = Number(row.querySelector(".inv-qty").value) || 0;
    const price = Number(row.querySelector(".inv-price").value) || 0;
    const total = qty * price;
    sub += total;
    rowsHtml += `<tr><td>${sr}</td><td>${escapeHtml(desc)}</td><td>${qty}</td><td>${escapeHtml(money(price))}</td><td>${escapeHtml(money(total))}</td></tr>`;
    sr++;
  });
  $("invRowsOut").innerHTML = rowsHtml;

  const dis = sub * (discountPct/100);
  const afterDiscount = sub - dis;
  const vat = afterDiscount * (vatPct/100);
  const grand = afterDiscount + vat;

  $("invSubMoney").textContent = money(sub);
  $("invDisMoney").textContent = money(dis);
  $("invVatMoney").textContent = money(vat);
  $("invGrandMoney").textContent = money(grand);
  $("invWordsOut").innerHTML = "Amount in words: <b>" + numberToWords(grand) + " " + escapeHtml(currencyName(currency)) + " Only</b>";

  const sig = currentUserDoc?.signature;
  const wantSig = $("invShowSignature") ? $("invShowSignature").checked : true;
  const invSigImg = $("invSignatureImg");
  if(sig && sig.imageData && wantSig){
    invSigImg.src = sig.imageData;
    invSigImg.classList.remove("hidden");
  } else if(invSigImg){
    invSigImg.classList.add("hidden");
  }
}

// ---------- Receipt ----------
let rcpSessionConsumed = false;

function resetReceiptSession(){
  $("rcpClientName").value = "";
  $("rcpClientAddress").value = "";
  $("rcpPackage").value = "";
  $("rcpTotal").value = "";
  $("rcpPaid").value = "";
  populateCurrencySelect("rcpCurrency", savedCurrency("receiptCurrency"));
  $("rcpNoOut").textContent = "";
  rcpSessionConsumed = false;
  $("rcpDownloadPdfBtn").classList.add("hidden");
  $("rcpPrintBtn").classList.add("hidden");
  $("rcpDownloadPngBtn").classList.add("hidden");
  $("rcpShareRow").classList.add("hidden");
  setFormMsg($("rcpGenerateMsg"), "", "");
  updateReceiptPreview();
}

function initReceiptGenerator(){
  $("rcpNewBtn").onclick = resetReceiptSession;

  $("rcpGenerateBtn").onclick = async ()=>{
    if(rcpSessionConsumed){
      updateReceiptPreview();
      return;
    }
    if(!canCreateDocument("receipt")){
      showBuyCredits();
      return;
    }
    const btn = $("rcpGenerateBtn");
    btn.disabled = true; btn.textContent = "Generating…";
    const ok = await consumeDocumentCredit("receipt", { documentId: $("rcpNoOut").textContent || "" });
    btn.disabled = false; btn.textContent = "Generate receipt";
    if(!ok){
      showBuyCredits();
      return;
    }
    rcpSessionConsumed = true;
    updateReceiptPreview();
    // Persist receipt details and the associated customer in the owner's private archive.
    try {
      const currency = $("rcpCurrency")?.value || "NGN";
      const amountTotal = Number($("rcpTotal")?.value) || 0;
      const amountPaid = Number($("rcpPaid")?.value) || 0;
      await window.IXPRecords?.saveReceipt({
        number: $("rcpNoOut")?.textContent || "", customerName: $("rcpClientName")?.value || "Cash Customer",
        customerAddress: $("rcpClientAddress")?.value || "", businessName: currentUserDoc?.businessName || currentUserDoc?.fullName || "",
        description: $("rcpPackage")?.value || "Payment receipt", currency, total: amountTotal, amountPaid,
        balance: amountTotal - amountPaid, status: amountTotal > 0 && amountPaid >= amountTotal ? "Paid" : "Partially paid",
        paymentDate: new Date().toISOString(), savedFrom: "receipt-generator"
      });
    } catch (recordError) {
      console.error("Receipt archive save failed:", recordError);
      setFormMsg($("rcpGenerateMsg"), "Receipt generated, but could not be archived. Please check Records & History permissions.", "info");
    }
    $("rcpDownloadPdfBtn").classList.remove("hidden");
    $("rcpDownloadPngBtn").classList.remove("hidden");
    $("rcpPrintBtn").classList.remove("hidden");
    $("rcpShareRow").classList.remove("hidden");
    setFormMsg($("rcpGenerateMsg"), "Receipt generated — download below.", "success");
  };

  resetReceiptSession();
  ["rcpClientName","rcpClientAddress","rcpPackage","rcpTotal","rcpPaid","rcpVat"].forEach(id=> $(id)?.addEventListener("input", updateReceiptPreview));
  $("rcpCurrency")?.addEventListener("change", ()=>{{ saveCurrency("receiptCurrency", $("rcpCurrency").value); updateReceiptPreview(); }});

  $("rcpDownloadPdfBtn").onclick = ()=>{
    const receiptNo = $("rcpNoOut").textContent || "receipt";
    downloadDoc("receiptPreview", `Receipt-${receiptNo}`, "pdf", "landscape-a5");
  };
  $("rcpDownloadPngBtn").onclick = ()=>{
    const receiptNo = $("rcpNoOut").textContent || "receipt";
    downloadDoc("receiptPreview", `Receipt-${receiptNo}`, "png");
  };
  wireShareRow("rcpShare", "receiptPreview",
    ()=> `Receipt-${$("rcpNoOut").textContent || "receipt"}`,
    ()=> `Receipt ${$("rcpNoOut").textContent || ""}`);
}

function updateReceiptPreview(){
  const clientName = $("rcpClientName").value || "Cash Customer";
  const clientAddress = $("rcpClientAddress").value || "";
  const pkg = $("rcpPackage").value || "";
  const total = Number($("rcpTotal").value) || 0;
  const paid = Number($("rcpPaid").value) || 0;
  const vatPct = Number($("rcpVat").value) || 0;
  const balance = total - paid;

  // Treat the entered total as VAT-inclusive, and break it down —
  // matches how a real POS receipt shows Sub Total + VAT = Total.
  const subTotal = vatPct > 0 ? total / (1 + vatPct/100) : total;
  const vatAmount = total - subTotal;

  $("rcpClientNameOut").textContent = clientName;
  $("rcpClientAddressOut").textContent = clientAddress;
  $("rcpPackageOut").textContent = pkg ? `For: ${pkg}` : "";
  const currency = $("rcpCurrency")?.value || "NGN";
  const money = value => formatCurrency(value, currency);
  $("rcpVatLabelOut").textContent = `VAT (${vatPct}%)`;
  $("rcpSubMoney").textContent = money(Math.round(subTotal));
  $("rcpVatMoney").textContent = money(Math.round(vatAmount));
  $("rcpTotalMoney").textContent = money(total);
  $("rcpPaidMoney").textContent = money(paid);
  $("rcpBalanceMoney").textContent = money(balance);
  $("rcpWordsOut").innerHTML = "Amount in words: <b>" + numberToWords(paid) + " " + escapeHtml(currencyName(currency)) + " Only</b>";

  const rcpSig = currentUserDoc?.signature;
  const rcpWantSig = $("rcpShowSignature") ? $("rcpShowSignature").checked : true;
  const rcpSigImg = $("rcpSignatureImg");
  if(rcpSig && rcpSig.imageData && rcpWantSig){
    rcpSigImg.src = rcpSig.imageData;
    rcpSigImg.classList.remove("hidden");
  } else if(rcpSigImg){
    rcpSigImg.classList.add("hidden");
  }

  if(!$("rcpNoOut").textContent){
    $("rcpNoOut").textContent = "RCP-" + (Math.floor(Math.random()*900000)+100000);
  }
  const now = new Date();
  $("rcpDateOut").textContent = now.toLocaleDateString('en-NG', {year:'numeric', month:'short', day:'numeric'});
  $("rcpTimeOut").textContent = now.toLocaleTimeString('en-NG', {hour:'2-digit', minute:'2-digit'});
  $("rcpStampDate").textContent = now.toLocaleDateString('en-NG') + " " + now.toLocaleTimeString('en-NG', {hour:'2-digit', minute:'2-digit'});

  generateBarcode("rcpBarcode", $("rcpNoOut").textContent);
  $("rcpBarcodeText").textContent = $("rcpNoOut").textContent;

  const stamp = $("rcpStamp");
  if(balance <= 0){
    $("rcpStampStatus").textContent = "✓ FULLY PAID";
    stamp.style.borderColor = "#22c55e"; stamp.style.color = "#22c55e"; stamp.style.background = "rgba(34,197,94,0.1)";
  } else {
    $("rcpStampStatus").textContent = "⚠ PARTIAL";
    stamp.style.borderColor = "#ef4444"; stamp.style.color = "#ef4444"; stamp.style.background = "rgba(239,68,68,0.1)";
  }
}

// ---------- Shared PDF/PNG export (mirrors the reference invoice/receipt tools) ----------
async function downloadDoc(elementId, filename, format, pdfLayout){
  if(!window.html2canvas){ toast("Document renderer still loading — try again in a moment."); return; }
  const el = $(elementId);
  const canvas = await window.html2canvas(el, { scale: 3, backgroundColor: "#ffffff", useCORS: true, logging: false });
  if(format === "png"){
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png", 1.0);
    a.download = `${filename}.png`;
    a.click();
    return;
  }
  if(!window.jspdf){ toast("PDF library still loading — try again in a moment."); return; }
  const { jsPDF } = window.jspdf;
  const imgData = canvas.toDataURL("image/png", 1.0);
  let pdf;
  if(pdfLayout === "landscape-a5"){
    pdf = new jsPDF("l", "mm", [210, 148]);
  } else {
    pdf = new jsPDF("p", "mm", "a4");
  }
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const ratio = Math.min((pageWidth-20)/canvas.width, (pageHeight-20)/canvas.height);
  const finalWidth = canvas.width * ratio;
  const finalHeight = canvas.height * ratio;
  const x = (pageWidth - finalWidth)/2;
  const y = (pageHeight - finalHeight)/2;
  pdf.addImage(imgData, "PNG", x, y, finalWidth, finalHeight);
  pdf.save(`${filename}.pdf`);
}

// ================= SHARE (Invoice / Receipt) =================
// Renders the same document image used for "Download PNG", then shares it
// to WhatsApp, Gmail, or Facebook:
//  - Where the browser supports the Web Share API with file attachments
//    (most Android and iOS mobile browsers), tapping any of the three
//    buttons opens the phone's native share sheet with the actual PNG
//    already attached — the person picks the app and the file goes
//    straight in. The web platform doesn't allow a page to force-launch one
//    specific app with a file (only the OS/person can choose that), so all
//    three buttons open the same native sheet on a capable phone — tapping
//    "WhatsApp" is simply a shortcut to "share this file, and I'm about to
//    tap WhatsApp in the sheet that opens."
//  - On desktop, or any browser without file-sharing support, there is no
//    equivalent — no website can hand a file directly to WhatsApp Web,
//    Gmail, or Facebook from outside their own page. So there the image
//    downloads automatically and the matching site opens in a new tab,
//    pre-filled with a message, ready for the file to be attached by hand.
async function renderDocToFile(elementId, filename){
  if(!window.html2canvas) throw new Error("Document renderer still loading — try again in a moment.");
  const el = $(elementId);
  const canvas = await window.html2canvas(el, { scale: 3, backgroundColor: "#ffffff", useCORS: true, logging: false });
  const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png", 1.0));
  if(!blob) throw new Error("Could not generate the document image.");
  return new File([blob], `${filename}.png`, { type: "image/png" });
}

function downloadFileObject(file){
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url; a.download = file.name; a.click();
  setTimeout(()=> URL.revokeObjectURL(url), 4000);
}

// channel === "native" always forces the OS share sheet (used by the
// "More" button, so people can reach any app installed on their phone —
// Instagram, Messenger, Notes, AirDrop, etc — not just the six shortcuts
// with their own button). channel === "copy" doesn't touch the file at
// all; it just copies the app link to the clipboard for pasting anywhere.
async function shareDoc(elementId, filename, title, channel){
  if(channel === "copy"){
    const link = window.location.origin + window.location.pathname;
    try{
      await navigator.clipboard.writeText(link);
      toast("Link copied — the document image itself still needs Download PNG/PDF to attach as a file.");
    }catch(err){
      toast("Could not copy the link — copy it from your address bar instead.");
    }
    return;
  }

  let file;
  try{
    file = await renderDocToFile(elementId, filename);
  }catch(err){
    toast(err.message || "Could not prepare the document for sharing.");
    return;
  }
  const shareText = `${title} — Invoice X Pro Technology`;

  if(channel === "native" || (navigator.canShare && navigator.canShare({ files: [file] }))){
    if(navigator.canShare && navigator.canShare({ files: [file] })){
      try{
        await navigator.share({ files: [file], title, text: shareText });
        return;
      }catch(err){
        if(err?.name === "AbortError") return; // person cancelled the native share sheet
        // otherwise fall through to the web-link fallback below
      }
    } else if(channel === "native"){
      toast("Your browser doesn't support the native share sheet — downloading the image instead.");
    }
  }

  downloadFileObject(file);
  const pageUrl = window.location.origin + window.location.pathname;
  const attachNote = shareText + " — I've downloaded the file, attaching it here now.";
  const urls = {
    whatsapp: `https://wa.me/?text=${encodeURIComponent(attachNote)}`,
    gmail: `https://mail.google.com/mail/?view=cm&fs=1&su=${encodeURIComponent(title)}&body=${encodeURIComponent(shareText + " — the file has just downloaded on your device, please attach it to this email before sending.")}`,
    email: `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(shareText + " — the file has just downloaded on your device, please attach it to this email before sending.")}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(pageUrl)}`,
    telegram: `https://t.me/share/url?url=${encodeURIComponent(pageUrl)}&text=${encodeURIComponent(attachNote)}`,
    sms: `sms:?body=${encodeURIComponent(attachNote)}`,
    x: `https://twitter.com/intent/tweet?text=${encodeURIComponent(attachNote)}`
  };
  if(!urls[channel]) return; // "native" with no fallback URL — already handled/toasted above
  toast("Image downloaded — attach it in the window that just opened.");
  window.open(urls[channel], channel === "email" || channel === "sms" ? "_self" : "_blank", "noopener");
}

function wireShareRow(rowId, elementId, getFilename, getTitle){
  const map = {
    [`${rowId}WhatsappBtn`]: "whatsapp",
    [`${rowId}GmailBtn`]: "gmail",
    [`${rowId}EmailBtn`]: "email",
    [`${rowId}FacebookBtn`]: "facebook",
    [`${rowId}TelegramBtn`]: "telegram",
    [`${rowId}SmsBtn`]: "sms",
    [`${rowId}XBtn`]: "x",
    [`${rowId}MoreBtn`]: "native",
    [`${rowId}CopyBtn`]: "copy"
  };
  Object.entries(map).forEach(([btnId, channel])=>{
    const btn = $(btnId);
    if(!btn) return;
    btn.onclick = ()=> shareDoc(elementId, getFilename(), getTitle(), channel);
  });
}

// ================= NOTIFICATIONS =================
// Firestore powers the in-app inbox. Cloudflare Worker + FCM powers device push.
let notifSeenIds = new Set();
let notifFirstLoad = true;
let notifItemsCache = [];

async function sendNotification(userId, title, body, type){
  try{
    await addDoc(collection(db, "notifications"), {
      userId, title, body, type: type || "info", read: false, createdAt: serverTimestamp()
    });
    const sender = auth.currentUser;
    if(sender){
      const idToken = await sender.getIdToken();
      const response = await fetch(IXP_PUSH_WORKER_URL + "/send-notification", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + idToken },
        body: JSON.stringify({ userId, title, body, type: type || "info" })
      });
      if(!response.ok) console.warn("Invoice X Pro push delivery was not accepted:", await response.text());
    }
  }catch(err){ console.error("Notification send failed:", err); }
}

async function enableInvoiceXProPush(){
  if(!currentUser) throw new Error("Sign in before enabling notifications.");
  if(!messaging) throw new Error("Firebase Messaging is not initialized.");
  if(!window.isSecureContext) throw new Error("Push notifications require HTTPS.");
  if(!("Notification" in window) || !("serviceWorker" in navigator)) throw new Error("This browser does not support web push notifications.");
  const permission = await Notification.requestPermission();
  if(permission !== "granted") throw new Error("Notification permission was not granted. Allow notifications in your browser settings.");
  const registration = await navigator.serviceWorker.ready;
  const token = await getToken(messaging, { vapidKey: IXP_FCM_VAPID_KEY, serviceWorkerRegistration: registration });
  if(!token) throw new Error("Firebase did not return a push token. Check the VAPID key and Firebase Cloud Messaging configuration.");
  const idToken = await currentUser.getIdToken(true);
  const response = await fetch(IXP_PUSH_WORKER_URL + "/register-device", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": "Bearer " + idToken },
    body: JSON.stringify({ token, platform: /android|iphone|ipad/i.test(navigator.userAgent) ? "mobile-web" : "web" })
  });
  const result = await response.json().catch(()=>({}));
  if(!response.ok || result.ok === false) throw new Error(result.error || "Worker could not register this device.");
  ixpPushToken = token;
  const button = $("ixpEnablePushBtn");
  if(button){ button.textContent = "Push notifications enabled"; button.disabled = true; }
  toast("Push notifications enabled on this device.");
  return result;
}

async function testInvoiceXProPush(){
  if(!currentUser || currentUserDoc?.role !== "admin") throw new Error("Only an administrator can run this test.");
  const button = $("ixpTestPushBtn");
  const status = $("ixpPushTestStatus");
  if(button){ button.disabled = true; button.textContent = "Testing…"; }
  if(status) status.textContent = "Contacting notification service…";
  try{
    const idToken = await currentUser.getIdToken(true);
    const response = await fetch(IXP_PUSH_WORKER_URL + "/admin/test", {
      method: "POST",
      headers: { "Authorization": "Bearer " + idToken, "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Invoice X Pro test", body: "Your push notification system is reachable." })
    });
    const result = await response.json().catch(async()=>({ error: await response.text().catch(()=>"") }));
    if(!response.ok || result.ok === false) throw new Error(result.error || result.message || ("Worker returned HTTP " + response.status));
    const summary = `Test request completed — devices: ${result.devices ?? "?"}, sent: ${result.sent ?? "?"}, failed: ${result.failed ?? "?"}.`;
    if(status) status.textContent = summary;
    toast(summary);
    return result;
  }catch(err){
    if(status) status.textContent = "Test failed: " + (err.message || "Unknown error");
    console.error("Invoice X Pro push test failed:", err);
    throw err;
  }finally{
    if(button){ button.disabled = false; button.textContent = "Test Push Notification"; }
  }
}

async function testInvoiceXProEmail(){
  if(!currentUser || currentUserDoc?.role !== "admin") throw new Error("Only an administrator can run this test.");
  const recipient = window.prompt("Enter the email address that should receive the test email:");
  if(!recipient) return;
  if(!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(recipient.trim())) throw new Error("Enter a valid recipient email address.");
  const button = $("ixpTestEmailBtn");
  const status = $("ixpEmailTestStatus");
  if(button){ button.disabled = true; button.textContent = "Sending test email…"; }
  if(status) status.textContent = "Contacting Brevo securely…";
  try{
    const idToken = await currentUser.getIdToken(true);
    const response = await fetch(IXP_PUSH_WORKER_URL + "/admin/email-test", {
      method: "POST",
      headers: { "Authorization": "Bearer " + idToken, "Content-Type": "application/json" },
      body: JSON.stringify({ to: recipient.trim() })
    });
    const result = await response.json().catch(()=>({}));
    if(!response.ok || result.ok === false) throw new Error(result.error || result.message || ("Worker returned HTTP " + response.status));
    const summary = "Brevo accepted the test email for " + recipient.trim() + ". Check the inbox and spam folder.";
    if(status) status.textContent = summary;
    toast(summary);
    return result;
  }catch(err){
    if(status) status.textContent = "Email test failed: " + (err.message || "Unknown error");
    console.error("Invoice X Pro email test failed:", err);
    throw err;
  }finally{
    if(button){ button.disabled = false; button.textContent = "Test Email Delivery"; }
  }
}

function addPushOptInControl(){
  const panel = $("notifPanel");
  if(!panel) return;
  const list = $("notifList");

  // Keep device opt-in independent from the admin test control. The old
  // early-return skipped the admin control whenever the opt-in button existed.
  if(!$("ixpEnablePushBtn")){
    const button = document.createElement("button");
    button.id = "ixpEnablePushBtn";
    button.type = "button";
    button.textContent = ("Notification" in window && Notification.permission === "granted")
      ? "Enable push on this device"
      : "Enable phone / browser notifications";
    button.style.cssText = "display:block;width:calc(100% - 24px);margin:10px 12px;padding:10px 12px;border:1px solid rgba(184,134,62,.45);border-radius:10px;background:#0F1A2E;color:#FDFCF8;font-weight:600;font-size:12px;";
    button.addEventListener("click", async ()=>{
      button.disabled = true; button.textContent = "Enabling…";
      try{
        await enableInvoiceXProPush();
        button.textContent = "Push enabled on this device";
      }catch(err){
        button.disabled = false;
        button.textContent = "Try enabling notifications again";
        toast(err.message || "Push setup failed");
        console.error(err);
      }
    });
    panel.insertBefore(button, list || null);
  }

  // Only authenticated administrators receive the server-side test control.
  if(currentUserDoc?.role === "admin"){
    if(!$("ixpTestPushBtn")){
      const test = document.createElement("button");
      test.id = "ixpTestPushBtn";
      test.type = "button";
      test.textContent = "Test Push Notification";
      test.style.cssText = "display:block;width:calc(100% - 24px);margin:0 12px 8px;padding:10px 12px;border:1px solid #c99b50;border-radius:10px;background:#fff;color:#17243a;font-weight:700;font-size:12px;";
      test.addEventListener("click", async ()=>{
        try{ await testInvoiceXProPush(); }
        catch(err){ toast(err.message || "Push test failed"); }
      });
      panel.insertBefore(test, list || null);
    }
    if(!$("ixpTestEmailBtn")){
      const emailTest = document.createElement("button");
      emailTest.id = "ixpTestEmailBtn";
      emailTest.type = "button";
      emailTest.textContent = "Test Email Delivery";
      emailTest.style.cssText = "display:block;width:calc(100% - 24px);margin:0 12px 8px;padding:10px 12px;border:1px solid #2f8b68;border-radius:10px;background:#effaf4;color:#145b3c;font-weight:700;font-size:12px;";
      emailTest.addEventListener("click", async ()=>{
        try{ await testInvoiceXProEmail(); }
        catch(err){ toast(err.message || "Email test failed"); }
      });
      panel.insertBefore(emailTest, list || null);
    }
    if(!$("ixpEmailTestStatus")){
      const emailStatus = document.createElement("div");
      emailStatus.id = "ixpEmailTestStatus";
      emailStatus.style.cssText = "padding:0 12px 10px;font-size:11px;line-height:1.45;color:#68788d;";
      panel.insertBefore(emailStatus, list || null);
    }
    if(!$("ixpPushTestStatus")){
      const status = document.createElement("div");
      status.id = "ixpPushTestStatus";
      status.style.cssText = "padding:0 12px 10px;font-size:11px;line-height:1.45;color:#68788d;";
      panel.insertBefore(status, list || null);
    }
  }
}

// Render the notification inbox safely. Notification text is inserted with
// textContent/escaped HTML so user-supplied names and messages cannot inject markup.
function renderNotifications(items){
  const list = $("notifList");
  const empty = $("notifEmptyState");
  const badge = $("notifBadge");
  if(!list) return;
  list.innerHTML = "";
  const unread = (items || []).filter(item => item.read !== true).length;
  if(badge){
    badge.textContent = unread > 99 ? "99+" : String(unread);
    badge.classList.toggle("hidden", unread === 0);
  }
  if(!(items || []).length){
    if(empty) empty.classList.remove("hidden");
    return;
  }
  if(empty) empty.classList.add("hidden");
  (items || []).forEach(item=>{
    const card = document.createElement("div");
    card.className = "ixp-notification-item" + (item.read === true ? " is-read" : " is-unread");
    card.style.cssText = "padding:12px 14px;border-bottom:1px solid #e8edf3;background:"+(item.read===true?"#fff":"#f8fbff")+";";
    const title = document.createElement("div");
    title.textContent = item.title || "Invoice X Pro notification";
    title.style.cssText = "font-size:13px;font-weight:750;color:#17243a;line-height:1.4;";
    const body = document.createElement("div");
    body.textContent = item.body || "";
    body.style.cssText = "font-size:12px;color:#536277;line-height:1.5;margin-top:4px;white-space:pre-wrap;overflow-wrap:anywhere;";
    const meta = document.createElement("div");
    const date = item.createdAt?.toDate ? item.createdAt.toDate() : (item.createdAt ? new Date(item.createdAt) : null);
    meta.textContent = (date && !Number.isNaN(date.getTime()) ? date.toLocaleString() : "Date unavailable") + (item.type ? " · "+item.type : "");
    meta.style.cssText = "font-size:10px;color:#8793a3;margin-top:6px;";
    card.append(title, body, meta);
    if(item.read !== true){
      const readBtn = document.createElement("button");
      readBtn.type = "button";
      readBtn.textContent = "Mark as read";
      readBtn.style.cssText = "margin-top:7px;border:0;background:transparent;color:#8a672d;font-size:11px;font-weight:700;padding:3px 0;cursor:pointer;";
      readBtn.addEventListener("click", async()=>{
        readBtn.disabled = true;
        try{
          await updateDoc(doc(db,"notifications",item.id),{read:true});
        }catch(err){
          console.error("Could not mark notification as read:",err);
          toast(err.message || "Could not update notification.");
          readBtn.disabled = false;
        }
      });
      card.appendChild(readBtn);
    }
    list.appendChild(card);
  });
}

let notifHistoricalRegistrations = [];
async function loadHistoricalRegistrations(){
  if(currentUserDoc?.role !== "admin") return;
  const historyBox = $("notifHistoryList");
  if(historyBox) historyBox.textContent = "Loading previous registrations…";
  try{
    // Read-only history: show existing user profiles without creating duplicate
    // notification documents or sending push messages to old users.
    const snap = await getDocs(query(collection(db,"users"),where("role","in",["client","rep"])));
    const records=[];
    snap.forEach(d=>{
      const u=d.data()||{};
      records.push({id:d.id,role:u.role,fullName:u.fullName||u.businessName||"Unnamed account",email:u.email||"",status:u.status||"",createdAt:u.createdAt||null,createdBy:u.createdBy||""});
    });
    const millis=v=>v?.toMillis?v.toMillis():(v?new Date(v).getTime():0);
    records.sort((a,b)=>millis(b.createdAt)-millis(a.createdAt));
    notifHistoricalRegistrations=records;
    renderHistoricalRegistrations();
  }catch(err){
    console.error("Historical registration list could not be loaded:",err);
    if(historyBox) historyBox.textContent="Previous registrations could not be loaded: "+(err.message||"Check Firestore user-read permissions.");
  }
}
function renderHistoricalRegistrations(){
  const root=$("notifHistoryList");
  if(!root) return;
  root.innerHTML="";
  if(!notifHistoricalRegistrations.length){root.textContent="No existing client or representative accounts were found.";return;}
  notifHistoricalRegistrations.forEach(u=>{
    const row=document.createElement("div");
    row.style.cssText="padding:9px 12px;border-bottom:1px solid #e8edf3;";
    const name=document.createElement("div");name.textContent=u.fullName;name.style.cssText="font-size:12px;font-weight:700;color:#17243a;";
    const detail=document.createElement("div");detail.textContent=(u.role==="rep"?"Representative":"Client")+(u.email?" · "+u.email:"")+(u.status?" · "+u.status:"");detail.style.cssText="font-size:11px;color:#5d6b7e;margin-top:3px;overflow-wrap:anywhere;";
    const date=document.createElement("div");const d=u.createdAt?.toDate?u.createdAt.toDate():(u.createdAt?new Date(u.createdAt):null);date.textContent=d&&!Number.isNaN(d.getTime())?"Registered "+d.toLocaleString():"Registration date unavailable";date.style.cssText="font-size:10px;color:#8793a3;margin-top:3px;";
    row.append(name,detail,date);root.appendChild(row);
  });
}

function wireNotificationControls(){
  const bell=$("notifBellBtn"),panel=$("notifPanel"),markAll=$("notifMarkAllBtn");
  if(bell && !bell.dataset.ixpWired){
    bell.dataset.ixpWired="1";
    bell.addEventListener("click",()=>{
      if(!panel) return;
      const opening=panel.classList.contains("hidden");
      panel.classList.toggle("hidden",!opening);
      bell.setAttribute("aria-expanded",opening?"true":"false");
      if(opening && currentUserDoc?.role==="admin") loadHistoricalRegistrations();
    });
    document.addEventListener("click",e=>{
      const wrap=bell.closest(".notif-wrap");
      if(panel && !panel.classList.contains("hidden") && wrap && !wrap.contains(e.target)) panel.classList.add("hidden");
    });
  }
  if(markAll && !markAll.dataset.ixpWired){
    markAll.dataset.ixpWired="1";
    markAll.addEventListener("click",async()=>{
      const pending=(notifItemsCache||[]).filter(x=>x.read!==true);
      if(!pending.length){toast("All notifications are already read.");return;}
      markAll.disabled=true;
      try{
        for(let i=0;i<pending.length;i+=450){
          const batch=writeBatch(db);
          pending.slice(i,i+450).forEach(x=>batch.update(doc(db,"notifications",x.id),{read:true}));
          await batch.commit();
        }
        toast("All notifications marked as read.");
      }catch(err){console.error("Mark all notifications failed:",err);toast(err.message||"Could not mark all as read.");}
      finally{markAll.disabled=false;}
    });
  }
}

function showOsNotification(title, body){
  if(!("Notification" in window) || Notification.permission !== "granted") return;
  if(navigator.serviceWorker && navigator.serviceWorker.getRegistration){
    navigator.serviceWorker.getRegistration().then(reg=>{
      if(reg) reg.showNotification(title, { body, tag: "ixp-" + Date.now() });
      else new Notification(title, { body });
    }).catch(()=> new Notification(title, { body }));
  } else new Notification(title, { body });
}

function initNotifications(uid, role){
  wireNotificationControls();
  const historySection=$("notifHistorySection");
  if(historySection) historySection.style.display = role === "admin" ? "" : "none";
  addPushOptInControl();
  notifSeenIds = new Set();
  notifFirstLoad = true;
  notifItemsCache = [];
  if(unsubNotifications) unsubNotifications();
  const targets = role === "admin" ? [uid, "ADMIN_BROADCAST"] : (role === "rep" ? [uid, "REP_BROADCAST"] : [uid]);
  // Avoid requiring a composite Firestore index; sort the small result set locally.
  const q = query(collection(db, "notifications"), where("userId", "in", targets));
  unsubNotifications = onSnapshot(q, (snap)=>{
    const items = [];
    snap.forEach(d=> items.push({ id: d.id, ...d.data() }));
    const millis = value => value && typeof value.toMillis === "function" ? value.toMillis() : (value instanceof Date ? value.getTime() : (typeof value === "number" ? value : 0));
    items.sort((a,b)=>millis(b.createdAt)-millis(a.createdAt));
    if(!notifFirstLoad){
      snap.docChanges().forEach(change=>{
        if(change.type === "added" && !notifSeenIds.has(change.doc.id)){
          const data = change.doc.data();
          showOsNotification(data.title || "Invoice X Pro", data.body || "");
          toast(data.title || "New notification");
        }
      });
    }
    notifFirstLoad = false;
    items.forEach(it=>notifSeenIds.add(it.id));
    notifItemsCache = items;
    renderNotifications(items);
  }, (err)=>{
    console.error("Invoice X Pro notification listener error:", err);
    const list = $("notifList"), empty = $("notifEmptyState"), badge = $("notifBadge");
    list.innerHTML = "";
    const message = document.createElement("div");
    message.style.cssText = "padding:18px;color:#b42318;font-size:13px;line-height:1.5;";
    const heading = document.createElement("strong"); heading.textContent = "Unable to load notifications.";
    const detail = document.createElement("p"); detail.textContent = err?.message || "Firestore could not read notifications.";
    const hint = document.createElement("p"); hint.textContent = "Check Firestore notification read permissions and the browser console.";
    message.append(heading, detail, hint); list.appendChild(message);
    if(empty) empty.classList.add("hidden"); if(badge) badge.classList.add("hidden");
  });
}

// ================= FREEMIUM / PREMIUM SYSTEM (credit-based) =================
// No Firebase Storage anywhere in this flow, per instruction: the payment
// screenshot is compressed client-side and stored as inline data directly
// in the Firestore paymentRequests document so admin can view it in-app.
// No email service is used by this version.
const STARTING_CREDITS = 1000;      // every new client starts with this many
const CREDIT_COST_PER_DOC = 50;     // deducted for each invoice/receipt generated

// ===================== CREDIT PACKAGES & DOCUMENT COSTS =====================
// Centralized so new packages/document types can be added without touching
// the purchase or consumption logic elsewhere. firestore.rules independently
// re-validates these same values server-side (creditPackage() / the
// DOCUMENT_CREATION amount check) — keep both in sync when you change these.
let CREDIT_PACKAGES = {
  launch:        {credits:1500, price:2500, currency:"NGN", label:"Launch", docs:30, active:true},
  standardPlus:  {credits:3500, price:5000, currency:"NGN", label:"Standard Plus", docs:70, active:true},
  growth:        {credits:7000, price:9000, currency:"NGN", label:"Growth", docs:140, active:true, popular:true},
  professional:  {credits:14000, price:16000, currency:"NGN", label:"Professional", docs:280, active:true},
  premiumPlus:   {credits:35000, price:35000, currency:"NGN", label:"Premium Plus", docs:700, active:true},
  enterpriseMax: {credits:70000, price:65000, currency:"NGN", label:"Enterprise Max", docs:1400, active:true}
};
const DOCUMENT_CREDIT_COSTS = { invoice: CREDIT_COST_PER_DOC, receipt: CREDIT_COST_PER_DOC }; // add future document types here
const LOW_CREDIT_THRESHOLD = 500;
let selectedCreditPackageId = null;
let currentCreditProofDataUrl = null;
let creditUIWired = false;
let unsubMyCreditTx = null;
let unsubMyCreditPurchases = null;
let unsubCreditPurchasesAdmin = null;
let creditPurchasesAdminCache = [];
const CREDIT_EXPIRY_DAYS = 90;      // credits stop working after this many days, even if unused
// Premium duration depends on which billing period was approved — a monthly
// plan must NEVER get the yearly duration or vice versa. Both are read from
// here everywhere a duration is needed, so there is exactly one place that
// defines "how long is a month/year of Premium" in this app.
const PREMIUM_DURATION_DAYS = { monthly: 30, yearly: 365 };
// Any paymentRequest written before this feature existed has no
// billingPeriod field at all — the whole app was yearly-only back then, so
// treating a missing value as "yearly" (rather than crashing or silently
// defaulting to monthly) is the only backward-compatible reading of it.
function normalizeBillingPeriod(period){
  return period === "monthly" ? "monthly" : "yearly";
}
let unsubClientUserDoc = null;
let unsubPaymentRequest = null;
let latestPaymentRequest = null;
let currentProofDataUrl = null;
let selectedPremiumPackage = "both";
let selectedBillingPeriod = "monthly";

// Premium is per-document-type ("invoice" | "receipt" | "both") and expires
// after PREMIUM_DURATION_DAYS from the date admin approved it — this is what
// makes it a subscription, not lifetime — monthly or yearly, whichever was
// approved. Falls back to the shared credit balance for
// whichever document type isn't (or is no longer) covered by Premium.
function isPromotionActiveFor(docType){
  const pkg=currentUserDoc?.promotionPackage;
  const start=currentUserDoc?.promotionStartsAt;
  const expiry=currentUserDoc?.promotionExpiresAt;
  if(!pkg || !start || !expiry) return false;
  const startDate=start.toDate ? start.toDate() : new Date(start);
  const expiryDate=expiry.toDate ? expiry.toDate() : new Date(expiry);
  const now=Date.now();
  if(now < startDate.getTime() || now >= expiryDate.getTime()) return false;
  return pkg === "both" || pkg === docType;
}

function isPremiumActiveFor(docType){
  // A live admin promotion grants the same unlimited document access as
  // Premium, but only for the document type selected in the promotion.
  if(isPromotionActiveFor(docType)) return true;
  const plan = currentUserDoc?.premiumPlan;
  if(!plan || plan === "none") return false;
  const expiry = currentUserDoc?.premiumExpiresAt;
  if(!expiry) return false;
  const expiryDate = expiry.toDate ? expiry.toDate() : new Date(expiry);
  if(Date.now() > expiryDate.getTime()) return false;
  return plan === "both" || plan === docType;
}

function initPremiumSystem(uid){
  if(unsubClientUserDoc) unsubClientUserDoc();
  unsubClientUserDoc = onSnapshot(doc(db, "users", uid), (snap)=>{
    if(!snap.exists()) return;
    currentUserDoc = snap.data(); // keep live — this is what unlocks Premium instantly on approval
    renderPlanStatusCard();
    renderBusinessLogo();
    renderCreditSummary();
  });

  if(unsubPaymentRequest) unsubPaymentRequest();
  const q = query(collection(db, "paymentRequests"), where("uid", "==", uid), orderBy("createdAt", "desc"), limit(1));
  unsubPaymentRequest = onSnapshot(q, (snap)=>{
    latestPaymentRequest = snap.empty ? null : { id: snap.docs[0].id, ...snap.docs[0].data() };
    renderPlanStatusCard();
  }, (err)=> console.error(err));

  $("premFullName").value = "";
  const d = new Date();
  $("premPaymentDate").value = d.toISOString().slice(0,10);
}

function creditsExpired(){
  const expiry = currentUserDoc?.creditsExpireAt;
  if(!expiry) return false; // no expiry set (e.g. legacy/admin-created accounts) — never expires
  const expiryDate = expiry.toDate ? expiry.toDate() : new Date(expiry);
  return Date.now() > expiryDate.getTime();
}

function fmtExpiry(ts){
  if(!ts) return "";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleDateString('en-NG', {year:'numeric', month:'short', day:'numeric'});
}

function renderPlanStatusCard(){
  const card = $("planStatusCard");
  if(!card || !currentUserDoc) return;
  const credits = Number(currentUserDoc.credits) || 0;
  const invoicePremium = isPremiumActiveFor("invoice");
  const receiptPremium = isPremiumActiveFor("receipt");
  const plan = currentUserDoc.premiumPlan;
  const expiryText = fmtExpiry(currentUserDoc.premiumExpiresAt);
  const promotionStart = promotionDate(currentUserDoc.promotionStartsAt);
  const promotionExpiry = promotionDate(currentUserDoc.promotionExpiresAt);
  const promotionActive = promotionStart && promotionExpiry && Date.now() >= promotionStart.getTime() && Date.now() < promotionExpiry.getTime();
  const promotionScheduled = promotionStart && promotionExpiry && Date.now() < promotionStart.getTime();

  if(promotionActive){
    const promoPkg=currentUserDoc.promotionPackage || "both";
    const promoLabel=promoPkg === "both" ? "Invoice + Receipt" : (promoPkg === "invoice" ? "Invoice only" : "Receipt only");
    card.innerHTML = `
      <div class="plan-card plan-premium">
        <div>
          <div class="plan-title">🎁 Promotion Active — ${escapeHtml(currentUserDoc.promotionName || "Free Promotion")}</div>
          <div class="plan-sub">Free ${escapeHtml(promoLabel)} access until ${fmtExpiry(currentUserDoc.promotionExpiresAt)}. Your normal Premium subscription remains separate.</div>
        </div>
      </div>`;
    return;
  }

  if(promotionScheduled){
    const promoPkg=currentUserDoc.promotionPackage || "both";
    const promoLabel=promoPkg === "both" ? "Invoice + Receipt" : (promoPkg === "invoice" ? "Invoice only" : "Receipt only");
    card.innerHTML = `
      <div class="plan-card plan-pending">
        <div>
          <div class="plan-title">🎁 Promotion Scheduled — ${escapeHtml(currentUserDoc.promotionName || "Free Promotion")}</div>
          <div class="plan-sub">Your ${escapeHtml(promoLabel)} promotion starts on ${fmtExpiry(currentUserDoc.promotionStartsAt)} and runs until ${fmtExpiry(currentUserDoc.promotionExpiresAt)}.</div>
        </div>
      </div>`;
    return;
  }

  if(invoicePremium || receiptPremium){
    const label = invoicePremium && receiptPremium ? "Invoice + Receipt" : (invoicePremium ? "Invoice only" : "Receipt only");
    card.innerHTML = `
      <div class="plan-card plan-premium">
        <div>
          <div class="plan-title">⭐ Premium Active — ${label}</div>
          <div class="plan-sub">Unlimited creation for your plan. Renews/expires ${expiryText}.</div>
        </div>
        ${(plan !== "both") ? `<button type="button" class="btn-sm approve" id="planUpgradeBtn">Add the other document type</button>` : ""}
      </div>`;
    $("planUpgradeBtn")?.addEventListener("click", showPremiumUpgrade);
    return;
  }

  if(plan && plan !== "none" && !invoicePremium && !receiptPremium){
    // Had premium, it lapsed — monthly or yearly, never lifetime, so this really happens.
    card.innerHTML = `
      <div class="plan-card plan-rejected">
        <div>
          <div class="plan-title">Premium expired</div>
          <div class="plan-sub">Your ${plan === "both" ? "Invoice + Receipt" : plan} Premium plan expired on ${expiryText}. Renew to keep unlimited access.</div>
        </div>
        <button type="button" class="btn-sm approve" id="planUpgradeBtn">Renew Premium</button>
      </div>`;
    $("planUpgradeBtn")?.addEventListener("click", showPremiumUpgrade);
    return;
  }

  if(latestPaymentRequest && latestPaymentRequest.paymentStatus === "Pending Review"){
    card.innerHTML = `
      <div class="plan-card plan-pending">
        <div>
          <div class="plan-title">Payment under review</div>
          <div class="plan-sub">Your payment is currently under review. Please wait while our team verifies your payment.</div>
        </div>
      </div>`;
    return;
  }

  if(latestPaymentRequest && latestPaymentRequest.paymentStatus === "Rejected"){
    card.innerHTML = `
      <div class="plan-card plan-rejected">
        <div>
          <div class="plan-title">Payment not verified</div>
          <div class="plan-sub">Unfortunately, we could not verify your payment. Please check your details or contact support if you believe this is an error.</div>
        </div>
        <button type="button" class="btn-sm approve" id="planRetryBtn">Try again</button>
      </div>`;
    $("planRetryBtn")?.addEventListener("click", showPremiumUpgrade);
    return;
  }

  const expired = creditsExpired();
  const pct = Math.min(100, (credits / STARTING_CREDITS) * 100);
  const creditExpiryText = fmtExpiry(currentUserDoc?.creditsExpireAt);

  card.innerHTML = `
    <div class="plan-card ${expired ? 'plan-rejected' : 'plan-free'}">
      <div>
        <div class="plan-title">${expired ? "Credits expired" : "Free Plan"}</div>
        <div class="plan-sub">
          ${expired
            ? `Your free credits expired on ${creditExpiryText}. Upgrade to keep creating documents.`
            : `${credits.toLocaleString()} credits remaining · ${CREDIT_COST_PER_DOC} credits per document${creditExpiryText ? ` · expires ${creditExpiryText}` : ""}`}
        </div>
        ${!expired ? `<div class="plan-usage-track"><div class="plan-usage-fill" style="width:${pct}%;"></div></div>` : ""}
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button type="button" class="btn-sm approve" id="planUpgradeBtn">Upgrade to Premium</button>
      </div>
    </div>`;
  $("planUpgradeBtn")?.addEventListener("click", showPremiumUpgrade);
}

function canCreateDocument(docType){
  if(isPremiumActiveFor(docType)) return true;
  if(creditsExpired()) return false;
  const cost = DOCUMENT_CREDIT_COSTS[docType] || CREDIT_COST_PER_DOC;
  return (Number(currentUserDoc?.credits) || 0) >= cost;
}

// Atomically checks-and-deducts so two rapid clicks (or two tabs) can never
// spend below zero or bypass the expiry check. Also writes the matching
// DOCUMENT_CREATION ledger entry in the SAME transaction, so a balance
// change and its ledger record are never created independently — either
// both happen or neither does. meta.documentId/meta.description are
// optional, purely for the Credit History display.
async function consumeDocumentCredit(docType, meta={}){
  if(isPremiumActiveFor(docType)) return true;
  const uid = currentUser.uid;
  const cost = DOCUMENT_CREDIT_COSTS[docType] || CREDIT_COST_PER_DOC;
  try{
    const result = await runTransaction(db, async (tx)=>{
      const ref = doc(db, "users", uid);
      const snap = await tx.get(ref);
      const data = snap.data() || {};
      const expiry = data.creditsExpireAt;
      if(expiry){
        const expiryDate = expiry.toDate ? expiry.toDate() : new Date(expiry);
        if(Date.now() > expiryDate.getTime()) return false;
      }
      const credits = Number(data.credits) || 0;
      if(credits < cost) return false;
      const remaining = credits - cost;
      const totalUsed = (Number(data.totalUsed) || 0) + cost;
      tx.update(ref, { credits: remaining, totalUsed });
      const txRef = doc(collection(db, "creditTransactions"));
      const docLabel = docType.charAt(0).toUpperCase() + docType.slice(1);
      tx.set(txRef, {
        uid, type: "DOCUMENT_CREATION", amount: -cost,
        balanceBefore: credits, balanceAfter: remaining,
        documentType: docType, documentId: meta.documentId || null,
        description: meta.description || `Created ${docLabel}${meta.documentId ? " " + meta.documentId : ""}`,
        status: "Completed", createdAt: serverTimestamp(), createdBy: uid
      });
      return { ok: true, remaining };
    });
    if(result && result.remaining < LOW_CREDIT_THRESHOLD){
      sendNotification(uid, "Low on credits",
        `You have ${result.remaining} credits left. Buy more credits or upgrade to Premium to keep going.`, "low-credits");
    }
    return result ? result.ok : false;
  }catch(err){ console.error(err); return false; }
}

function showPremiumUpgrade(){
  document.querySelectorAll('#clientDash .subpanel').forEach(p=> p.classList.remove('active'));
  $("premiumUpgradePanel").classList.add("active");
  $("clientDocSubnav").classList.add("hidden");
  if(currentUserDoc && !$("premFullName").value){
    $("premFullName").value = currentUserDoc.fullName || currentUserDoc.businessName || "";
    $("premEmail").value = currentUserDoc.email || "";
  }
  updatePackagePriceDisplay();
}

function showPremiumSuccessScreen(){
  document.querySelectorAll('#clientDash .subpanel').forEach(p=> p.classList.remove('active'));
  $("premiumSuccessPanel").classList.add("active");
}

// ===================== BUY CREDITS =====================

function showBuyCredits(){
  document.querySelectorAll('#clientDash .subpanel').forEach(p=> p.classList.remove('active'));
  $("clientCreditsPanel").classList.add("active");
  $("clientDocSubnav").classList.add("hidden");
  renderCreditSummary();
  renderBuyCreditsPackages();
}

// Always-visible balance card (mirrors renderPlanStatusCard) — shown above
// the document tabs so the balance, an estimate of remaining documents, and
// a low-credit warning are visible without navigating anywhere.
function renderCreditSummary(){
  const card = $("creditSummaryCard");
  if(!card || !currentUserDoc) return;
  const credits = Number(currentUserDoc.credits) || 0;
  const totalPurchased = Number(currentUserDoc.totalPurchased) || 0;
  const totalUsed = Number(currentUserDoc.totalUsed) || 0;
  const costPerDoc = DOCUMENT_CREDIT_COSTS.invoice || CREDIT_COST_PER_DOC;
  const estimatedDocs = Math.floor(credits / costPerDoc);
  const low = credits <= LOW_CREDIT_THRESHOLD;
  card.innerHTML = `
    <div class="plan-card ${low ? 'plan-rejected' : 'plan-free'}">
      <div>
        <div class="plan-title">💳 ${credits.toLocaleString()} Credits</div>
        <div class="plan-sub">${low ? "You're running low on credits. " : ""}Enough for up to ${estimatedDocs.toLocaleString()} more document${estimatedDocs===1?"":"s"} at ${costPerDoc} credits each. This is only an estimate.</div>
        <div class="plan-sub" style="margin-top:4px;">Total purchased: ${totalPurchased.toLocaleString()} · Total used: ${totalUsed.toLocaleString()}</div>
      </div>
      <button type="button" class="btn-sm approve" id="creditBuyMoreBtn">Buy Credits</button>
    </div>`;
  $("creditBuyMoreBtn")?.addEventListener("click", showBuyCredits);
}


// Central, admin-editable credit package configuration.
const DEFAULT_CREDIT_PACKAGES = {
  launch:{credits:1500,price:2500,currency:"NGN",label:"Launch",docs:30,active:true},
  standardPlus:{credits:3500,price:5000,currency:"NGN",label:"Standard Plus",docs:70,active:true},
  growth:{credits:7000,price:9000,currency:"NGN",label:"Growth",docs:140,active:true,popular:true},
  professional:{credits:14000,price:16000,currency:"NGN",label:"Professional",docs:280,active:true},
  premiumPlus:{credits:35000,price:35000,currency:"NGN",label:"Premium Plus",docs:700,active:true},
  enterpriseMax:{credits:70000,price:65000,currency:"NGN",label:"Enterprise Max",docs:1400,active:true}
};
let creditPackageEditorDraft = {};
function renderPublicCreditPricing(){
  const body=$("publicCreditPricingRows"); if(!body)return;
  body.innerHTML="";
  Object.entries(CREDIT_PACKAGES).filter(([id,p])=>p && p.active!==false).forEach(([id,p])=>{
    const tr=document.createElement("tr");
    [p.label,Number(p.credits).toLocaleString(),Number(p.docs).toLocaleString(),"₦"+Number(p.price).toLocaleString()].forEach(v=>{
      const td=document.createElement("td");td.textContent=v;tr.appendChild(td);
    });
    body.appendChild(tr);
  });
}
renderPublicCreditPricing();
async function loadCreditPackageSettings(){
  try{
    const snap=await getDoc(doc(db,"public","creditPackages"));
    CREDIT_PACKAGES=snap.exists() && snap.data().packages ? snap.data().packages : DEFAULT_CREDIT_PACKAGES;
  }catch(err){console.warn("Using default credit packages",err);}
  renderPublicCreditPricing();
  if($("creditPackagesGrid"))renderBuyCreditsPackages();
}
function renderCreditPackageEditor(){
  const root=$("creditPackageEditorRows");if(!root)return;
  root.innerHTML="";
  Object.entries(creditPackageEditorDraft).forEach(([id,p])=>{
    const row=document.createElement("div");
    row.style.cssText="display:grid;grid-template-columns:1.2fr repeat(3,minmax(70px,.8fr)) 1fr;gap:7px;align-items:end;padding:10px 0;border-bottom:1px solid #e5eaf0;";
    row.innerHTML=`<div class="field"><label>Name</label><input data-k="label" data-id="${id}" value="${escapeHtml(p.label)}"></div>
      <div class="field"><label>Credits</label><input data-k="credits" data-id="${id}" type="number" min="1" value="${p.credits}"></div>
      <div class="field"><label>Documents</label><input data-k="docs" data-id="${id}" type="number" min="1" value="${p.docs}"></div>
      <div class="field"><label>Price ₦</label><input data-k="price" data-id="${id}" type="number" min="1" value="${p.price}"></div>
      <div style="padding-bottom:8px"><label><input data-k="active" data-id="${id}" type="checkbox" ${p.active!==false?"checked":""}> Active</label>
      <label><input data-k="popular" data-id="${id}" type="checkbox" ${p.popular?"checked":""}> Popular</label>
      <button type="button" class="btn-sm" data-remove="${id}">Remove</button></div>`;
    root.appendChild(row);
  });
  root.querySelectorAll("[data-k]").forEach(el=>el.addEventListener("change",()=>{
    const p=creditPackageEditorDraft[el.dataset.id];if(!p)return;
    p[el.dataset.k]=el.type==="checkbox"?el.checked:(["credits","docs","price"].includes(el.dataset.k)?Number(el.value):el.value.trim());
  }));
  root.querySelectorAll("[data-remove]").forEach(el=>el.addEventListener("click",()=>{
    delete creditPackageEditorDraft[el.dataset.remove];renderCreditPackageEditor();
  }));
}
function wireCreditPackageEditor(){
  const add=$("addCreditPackageBtn"),save=$("saveCreditPackagesBtn");
  if(add&&!add.dataset.wired){add.dataset.wired="1";add.addEventListener("click",()=>{
    const id="package"+Date.now().toString(36);
    creditPackageEditorDraft[id]={label:"New package",credits:1000,docs:20,price:2000,active:true,popular:false};renderCreditPackageEditor();
  });}
  if(save&&!save.dataset.wired){save.dataset.wired="1";save.addEventListener("click",async()=>{
    save.disabled=true;const msg=$("creditPackagesAdminMsg");
    try{
      const packages={};
      Object.entries(creditPackageEditorDraft).forEach(([id,p])=>{
        const label=String(p.label||"").trim(),credits=Number(p.credits),docs=Number(p.docs),price=Number(p.price);
        if(!/^[A-Za-z][A-Za-z0-9_-]{1,39}$/.test(id)||!label||![credits,docs,price].every(n=>Number.isSafeInteger(n)&&n>0))
          throw new Error("Enter a valid name and positive whole numbers for credits, documents and price.");
        packages[id]={label,credits,docs,price,currency:"NGN",active:p.active!==false,popular:p.popular===true};
      });
      if(!Object.values(packages).some(p=>p.active))throw new Error("Keep at least one package active.");
      await setDoc(doc(db,"public","creditPackages"),{packages,updatedAt:serverTimestamp(),updatedBy:currentUser.uid});
      CREDIT_PACKAGES=packages;creditPackageEditorDraft=JSON.parse(JSON.stringify(packages));
      renderCreditPackageEditor();renderPublicCreditPricing();renderBuyCreditsPackages();
      setFormMsg(msg,"Packages saved successfully.","success");toast("Credit packages updated.");
    }catch(err){setFormMsg(msg,err.message||"Could not save packages.","error");}
    finally{save.disabled=false;}
  });}
}

function renderBuyCreditsPackages(){
  const wrap = $("creditPackagesGrid");
  if(!wrap) return;
  wrap.innerHTML = "";
  Object.entries(CREDIT_PACKAGES).filter(([id,pkg])=>pkg && pkg.active !== false).forEach(([id, pkg])=>{
    const div = document.createElement("div");
    div.className = "credit-pkg-option" + (selectedCreditPackageId === id ? " active" : "") + (pkg.popular ? " popular" : "");
    div.innerHTML = `
      ${pkg.popular ? '<div class="pkg-badge">⭐ Most Popular</div>' : ""}
      <div class="pkg-name">${pkg.label}</div>
      <div class="pkg-credits">${pkg.credits.toLocaleString()} credits</div>
      <div class="pkg-price">₦${pkg.price.toLocaleString()}</div>
      <div class="pkg-docs">${pkg.docs.toLocaleString()} documents</div>
      <button type="button" class="btn-sm confirm" data-pkg-id="${id}">Buy Credits</button>`;
    div.querySelector("button").addEventListener("click", ()=> selectCreditPackage(id));
    wrap.appendChild(div);
  });
}

function selectCreditPackage(id){
  const pkg = CREDIT_PACKAGES[id];
  if(!pkg) return;
  selectedCreditPackageId = id;
  renderBuyCreditsPackages();
  $("creditPurchaseFormWrap").classList.remove("hidden");
  $("creditSelectedPkgLabel").value = `${pkg.label} — ${pkg.credits.toLocaleString()} Credits (${pkg.docs.toLocaleString()} docs)`;
  $("creditSelectedAmount").value = pkg.price;
  $("creditPaymentDate").value = new Date().toISOString().slice(0,10);
  $("creditPurchaseFormWrap").scrollIntoView({ behavior: "smooth", block: "start" });
}

function resetCreditPurchaseForm(){
  selectedCreditPackageId = null;
  currentCreditProofDataUrl = null;
  $("creditPurchaseFormWrap")?.classList.add("hidden");
  $("creditPurchaseForm")?.reset();
  if($("creditUploadPreviewImg")){ $("creditUploadPreviewImg").classList.add("hidden"); $("creditUploadPreviewImg").src = ""; }
  $("creditUploadPromptText")?.classList.remove("hidden");
  setFormMsg($("creditPurchaseMsg"), "", "");
  renderBuyCreditsPackages();
}

async function submitCreditPurchase(e){
  e.preventDefault();
  if(!selectedCreditPackageId){ setFormMsg($("creditPurchaseMsg"), "Please choose a package first.", "error"); return; }
  const pkg = CREDIT_PACKAGES[selectedCreditPackageId];
  if(!currentCreditProofDataUrl){ setFormMsg($("creditPurchaseMsg"), "Please upload your payment screenshot first.", "error"); return; }
  const btn = $("creditPurchaseSubmitBtn");
  btn.disabled = true; btn.textContent = "Submitting…";
  setFormMsg($("creditPurchaseMsg"), "", "");
  try{
    // Credits are NEVER added here — this only files a Pending request.
    // They're added only once Admin verifies the payment (see
    // handleCreditPurchaseAction's "approve" branch).
    await addDoc(collection(db, "creditPurchases"), {
      uid: currentUser.uid,
      customerName: currentUserDoc?.businessName || currentUserDoc?.fullName || currentUser.email,
      email: currentUser.email,
      packageId: selectedCreditPackageId,
      credits: pkg.credits,
      amount: pkg.price,
      currency: pkg.currency,
      status: "Pending",
      paymentReference: $("creditTxnRef").value.trim() || null,
      bankUsed: $("creditBankUsed").value.trim(),
      paymentDate: $("creditPaymentDate").value,
      proof: currentCreditProofDataUrl,
      createdAt: serverTimestamp()
    });
    sendNotification(currentUser.uid, "Credit purchase submitted",
      `Your purchase of ${pkg.credits.toLocaleString()} credits (₦${pkg.price.toLocaleString()}) has been submitted for verification.`, "credit-purchase-submitted");
    toast("Purchase submitted — awaiting verification.");
    resetCreditPurchaseForm();
  }catch(err){
    console.error(err);
    setFormMsg($("creditPurchaseMsg"), err.message || "Could not submit. Please try again.", "error");
  }finally{
    btn.disabled = false; btn.textContent = "Submit for verification";
  }
}

function wireBuyCreditsUI(){
  if(creditUIWired) return;
  creditUIWired = true;
  $("creditUploadDropZone")?.addEventListener("click", ()=> $("creditProofFileInput").click());
  $("creditProofFileInput")?.addEventListener("change", async (e)=>{
    const file = e.target.files[0];
    if(!file) return;
    try{
      currentCreditProofDataUrl = await compressImageFile(file, 300 * 1024);
      $("creditUploadPreviewImg").src = currentCreditProofDataUrl;
      $("creditUploadPreviewImg").classList.remove("hidden");
      $("creditUploadPromptText").classList.add("hidden");
    }catch(err){
      console.error(err);
      setFormMsg($("creditUploadMsg"), "Could not process that image. Try a smaller screenshot.", "error");
    }
  });
  $("creditPurchaseForm")?.addEventListener("submit", submitCreditPurchase);
}

function renderCreditHistory(items){
  const list = $("creditHistoryList");
  if(!list) return;
  list.innerHTML = "";
  $("creditHistoryEmpty")?.classList.toggle("hidden", items.length > 0);
  for(const t of items){
    const amount = Number(t.amount) || 0;
    const positive = amount > 0;
    const row = document.createElement("div");
    row.className = "credit-history-row";
    row.innerHTML = `
      <div class="chr-top">
        <span>${escapeHtml(t.description || t.type || "")}</span>
        <span class="chr-amount ${positive ? 'pos' : 'neg'}">${positive ? '+' : ''}${amount.toLocaleString()} Credits</span>
      </div>
      <div class="chr-date">${fmtDate(t.createdAt)}</div>
      <div class="chr-balance">Balance: ${Number(t.balanceAfter || 0).toLocaleString()}</div>`;
    list.appendChild(row);
  }
}

function renderCreditPurchaseHistory(items){
  const list = $("creditPurchaseHistoryList");
  if(!list) return;
  list.innerHTML = "";
  $("creditPurchaseHistoryEmpty")?.classList.toggle("hidden", items.length > 0);
  for(const p of items){
    const statusClass = p.status === "Approved" ? "approved" : (p.status === "Rejected" ? "rejected" : "pending");
    const row = document.createElement("div");
    row.className = "credit-history-row";
    row.innerHTML = `
      <div class="chr-top">
        <span>${Number(p.credits || 0).toLocaleString()} Credits — ₦${Number(p.amount || 0).toLocaleString()}</span>
        <span class="status-chip ${statusClass}">${escapeHtml(p.status || "Pending")}</span>
      </div>
      <div class="chr-date">${p.paymentDate ? escapeHtml(p.paymentDate) : fmtDate(p.createdAt)}${p.paymentReference ? " · Ref: " + escapeHtml(p.paymentReference) : ""}</div>`;
    list.appendChild(row);
  }
}

function initCreditSystem(uid){
  if(unsubMyCreditTx) unsubMyCreditTx();
  const txQ = query(collection(db, "creditTransactions"), where("uid", "==", uid), orderBy("createdAt", "desc"), limit(50));
  unsubMyCreditTx = onSnapshot(txQ, (snap)=>{
    const items = []; snap.forEach(d=> items.push({ id: d.id, ...d.data() }));
    renderCreditHistory(items);
  }, (err)=> console.error(err));

  if(unsubMyCreditPurchases) unsubMyCreditPurchases();
  const puQ = query(collection(db, "creditPurchases"), where("uid", "==", uid), orderBy("createdAt", "desc"), limit(50));
  unsubMyCreditPurchases = onSnapshot(puQ, (snap)=>{
    const items = []; snap.forEach(d=> items.push({ id: d.id, ...d.data() }));
    renderCreditPurchaseHistory(items);
  }, (err)=> console.error(err));

  wireBuyCreditsUI();
  renderCreditSummary();
  renderBuyCreditsPackages();
}

function hidePremiumPanels(){
  $("clientDocSubnav").classList.remove("hidden");
  const activeBtn = document.querySelector('#clientDocSubnav button:not(.hidden)');
  if(activeBtn) activeBtn.click();
}
$("premReturnBtn").addEventListener("click", hidePremiumPanels);

$("copyBankAccBtn").addEventListener("click", ()=>{
  navigator.clipboard?.writeText("9041498427")
    .then(()=> toast("Account number copied."))
    .catch(()=> toast("Could not copy — copy it manually: 9041498427"));
});

$("copyGroomingBankAccBtn").addEventListener("click", ()=>{
  navigator.clipboard?.writeText("1107325365")
    .then(()=> toast("Grooming Microfinance Bank account number copied."))
    .catch(()=> toast("Could not copy — copy it manually: 1107325365"));
});

// ---------- Premium pricing (admin-configurable, monthly + yearly) ----------
// Single source of truth for every price shown or charged anywhere in the
// app — the client package cards, the amount saved on a paymentRequest, and
// the admin pricing form all read from (or write to) this one object, so
// there is never a second, drifting copy of a price living in the UI.
const PREMIUM_PRICING_DEFAULTS = {
  monthly: { invoice: 1300, receipt: 1300, both: 2600 },
  yearly:  { invoice: 15000, receipt: 15000, both: 30000 }
};
let premiumPricing = JSON.parse(JSON.stringify(PREMIUM_PRICING_DEFAULTS));
const PKG_LABELS = { invoice: "Invoice only", receipt: "Receipt only", both: "Both (Invoice + Receipt)" };
const PERIOD_LABELS = { monthly: "Monthly", yearly: "Yearly" };

// The one function anything in the app should call to find out what a
// package+period actually costs, or to validate a combination before it's
// allowed to go any further (a new payment request, an admin approval,
// etc). Throws rather than returning a fallback number, so a bad
// package/period can never silently turn into a ₦0 or wrong-priced request —
// see instruction #7 (never trust/guess a price; reject invalid input).
function getPremiumAmount(period, pkg){
  const p = normalizeBillingPeriod(period);
  if(pkg !== "invoice" && pkg !== "receipt" && pkg !== "both"){
    throw new Error("Invalid package type.");
  }
  const amount = Number(premiumPricing?.[p]?.[pkg]);
  if(!Number.isFinite(amount) || amount <= 0){
    throw new Error("Invalid Premium price configuration — contact support.");
  }
  return amount;
}

async function loadPremiumPricing(){
  try{
    const snap = await getDoc(doc(db, "settings", "premiumPricing"));
    if(snap.exists()){
      const data = snap.data() || {};
      if(data.monthly || data.yearly){
        // Current shape: { monthly:{invoice,receipt,both}, yearly:{...} }
        premiumPricing = {
          monthly: { ...PREMIUM_PRICING_DEFAULTS.monthly, ...(data.monthly || {}) },
          yearly:  { ...PREMIUM_PRICING_DEFAULTS.yearly,  ...(data.yearly  || {}) }
        };
      } else if(data.invoice || data.receipt || data.both){
        // Legacy shape from before Monthly/Yearly existed: a flat
        // {invoice,receipt,both} object that was always yearly pricing.
        // Read it as the yearly tier and keep the new monthly defaults,
        // rather than losing whatever the admin had already configured.
        premiumPricing = {
          monthly: { ...PREMIUM_PRICING_DEFAULTS.monthly },
          yearly:  { invoice: data.invoice, receipt: data.receipt, both: data.both }
        };
      }
    }
  }catch(err){ console.error(err); }
  const setVal = (id, val)=>{ const el = $(id); if(el) el.value = val; };
  setVal("priceMonthlyInvoiceInput", premiumPricing.monthly.invoice);
  setVal("priceMonthlyReceiptInput", premiumPricing.monthly.receipt);
  setVal("priceMonthlyBothInput", premiumPricing.monthly.both);
  setVal("priceYearlyInvoiceInput", premiumPricing.yearly.invoice);
  setVal("priceYearlyReceiptInput", premiumPricing.yearly.receipt);
  setVal("priceYearlyBothInput", premiumPricing.yearly.both);
  updatePackagePriceDisplay();
}

function updatePackagePriceDisplay(){
  const periodSuffix = selectedBillingPeriod === "monthly" ? "/month" : "/year";
  const rates = premiumPricing[selectedBillingPeriod];
  const iOut = $("pkgPriceInvoice"); if(iOut) iOut.textContent = rates.invoice.toLocaleString();
  const rOut = $("pkgPriceReceipt"); if(rOut) rOut.textContent = rates.receipt.toLocaleString();
  const bOut = $("pkgPriceBoth"); if(bOut) bOut.textContent = rates.both.toLocaleString();
  const iPer = $("pkgPeriodInvoice"); if(iPer) iPer.textContent = periodSuffix;
  const rPer = $("pkgPeriodReceipt"); if(rPer) rPer.textContent = periodSuffix;
  const bPer = $("pkgPeriodBoth"); if(bPer) bPer.textContent = periodSuffix;
  const badge = $("premiumBadgeLabel"); if(badge) badge.textContent = `Premium Plan · ${PERIOD_LABELS[selectedBillingPeriod]}`;
  syncSelectedPackageAmount();
}

function syncSelectedPackageAmount(){
  let amt = 0;
  try{ amt = getPremiumAmount(selectedBillingPeriod, selectedPremiumPackage); }catch(err){ amt = 0; }
  const amtEl = $("premAmount"); if(amtEl) amtEl.value = amt;
  const labelEl = $("premPackageLabel"); if(labelEl) labelEl.value = PKG_LABELS[selectedPremiumPackage];
  const billingEl = $("premBillingLabel"); if(billingEl) billingEl.value = PERIOD_LABELS[selectedBillingPeriod];
}

document.querySelectorAll('#billingToggle .billing-toggle-btn').forEach(btn=>{
  btn.addEventListener("click", ()=>{
    document.querySelectorAll('#billingToggle .billing-toggle-btn').forEach(b=>{
      b.classList.remove("active"); b.setAttribute("aria-selected","false");
    });
    btn.classList.add("active"); btn.setAttribute("aria-selected","true");
    selectedBillingPeriod = btn.dataset.period === "yearly" ? "yearly" : "monthly";
    updatePackagePriceDisplay();
  });
});

document.querySelectorAll('#packageSelect .pkg-option').forEach(opt=>{
  opt.addEventListener("click", ()=>{
    document.querySelectorAll('#packageSelect .pkg-option').forEach(o=> o.classList.remove("active"));
    opt.classList.add("active");
    opt.querySelector('input[type="radio"]').checked = true;
    selectedPremiumPackage = opt.dataset.pkg;
    syncSelectedPackageAmount();
  });
});

$("premiumPricingForm")?.addEventListener("submit", async (e)=>{
  e.preventDefault();
  const btn = $("savePremiumPricingBtn");
  btn.disabled = true; btn.textContent = "Saving…";
  setFormMsg($("premiumPricingMsg"), "", "");
  try{
    const num = (id)=> Number($(id).value) || 0;
    const rates = {
      monthly: { invoice: num("priceMonthlyInvoiceInput"), receipt: num("priceMonthlyReceiptInput"), both: num("priceMonthlyBothInput") },
      yearly:  { invoice: num("priceYearlyInvoiceInput"),  receipt: num("priceYearlyReceiptInput"),  both: num("priceYearlyBothInput") }
    };
    await setDoc(doc(db, "settings", "premiumPricing"), rates);
    premiumPricing = rates;
    updatePackagePriceDisplay();
    setFormMsg($("premiumPricingMsg"), "Premium pricing saved.", "success");
    toast("Premium pricing updated.");
  }catch(err){
    setFormMsg($("premiumPricingMsg"), err.message || "Could not save pricing.", "error");
  }finally{
    btn.disabled = false; btn.textContent = "Save pricing";
  }
});

// ---------- Payment proof upload (compressed, no Firebase Storage) ----------
$("uploadDropZone").addEventListener("click", ()=> $("proofFileInput").click());
$("proofFileInput").addEventListener("change", async (e)=>{
  const file = e.target.files[0];
  if(!file) return;
  setFormMsg($("uploadMsg"), "", "");

  const allowedTypes = ["image/jpeg", "image/jpg", "image/png"];
  if(!allowedTypes.includes(file.type)){
    setFormMsg($("uploadMsg"), "Please upload a JPG or PNG image.", "error");
    return;
  }
  if(file.size > 5 * 1024 * 1024){
    setFormMsg($("uploadMsg"), "Image must be under 5MB.", "error");
    return;
  }

  try{
    currentProofDataUrl = await compressImageFile(file, 300 * 1024);
    $("uploadPreviewImg").src = currentProofDataUrl;
    $("uploadPreviewImg").classList.remove("hidden");
    $("uploadPromptText").textContent = "Tap to replace screenshot";
    $("uploadDropZone").classList.add("has-image");
  }catch(err){
    console.error(err);
    setFormMsg($("uploadMsg"), "Could not process that image — try a different file.", "error");
  }
});

// Resizes/re-compresses in a loop until the result fits comfortably under a
// target size, so it's safe to store directly in a Firestore document
// (1MB doc limit) and safe to inline into an email.
// Signature-specific compressor: unlike compressImageFile() (used for photo
// content like payment screenshots, where JPEG's lossy compression is the
// right tradeoff), a signature needs to end up as a transparent PNG so it
// blends onto the invoice/receipt instead of sitting inside a white or
// black box. Two things make that actually work well for a normal user who
// just photographs their signature on plain paper:
//   1. Format: always export PNG (never JPEG) so any transparency survives,
//      and resolution — not quality — is what's reduced to hit a target size.
//   2. Background removal: most uploads will NOT already be transparent
//      (a phone photo of ink on paper never is), so this automatically keys
//      out anything close to white/light-gray and fades it to transparent,
//      while keeping darker ink strokes solid — a lightweight luminance
//      threshold, applied via canvas pixel data. It's automatic; there's no
//      extra step for the person to figure out.
function removeLightBackground(canvas){
  const ctx = canvas.getContext("2d");
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imgData.data;
  const blackThreshold = 185; // pixels darker than this stay fully opaque (ink)
  const white = 255;
  for(let i=0; i<d.length; i+=4){
    const luminance = (d[i] + d[i+1] + d[i+2]) / 3;
    const fade = 1 - Math.min(1, Math.max(0, (luminance - blackThreshold) / (white - blackThreshold)));
    d[i+3] = Math.round(d[i+3] * fade);
  }
  ctx.putImageData(imgData, 0, 0);
}
// Shared downscale loop, used by both the "upload a photo of your signature"
// path (where the source is a File) and the "draw it" path (where the
// source is already a canvas data URL and just needs to be brought under
// the Firestore-safe target size — see compressSignatureDataUrl below).
// `targetBytes` is the size it tries to land under comfortably; `hardCapBytes`
// is a wall it must never cross, because the Firestore security rule itself
// hard-rejects any signature.imageData at or above 400,000 bytes (see
// firestore.rules — users/{uid} update rule) regardless of how the app feels
// about it. Previously this loop only aimed for a soft target and stopped
// shrinking once maxW hit 250px even if still over that hard rule limit —
// on a busy/detailed signature that could still get silently written past
// the target, and Firestore would then reject the whole save with
// permission-denied (which looked like an unrelated permissions bug).
// Now it keeps shrinking, well past 250px if it has to, until it's
// genuinely under the rule's cap — and throws a clear error instead of
// returning something Firestore is guaranteed to reject.
const SIGNATURE_HARD_CAP_BYTES = 390000; // stays safely under the rule's 400000
async function compressSignatureFromImage(img, targetBytes, opts){
  const stripBackground = opts?.stripBackground !== false; // default true
  const hardCapBytes = opts?.hardCapBytes || SIGNATURE_HARD_CAP_BYTES;
  let maxW = opts?.maxW || 900;
  let dataUrl = "";
  for(let attempt=0; attempt<12; attempt++){
    const scale = Math.min(1, maxW / img.width);
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    // Do NOT fill a background color first — leave the canvas transparent
    // so any transparent pixels in the source PNG stay transparent here.
    canvas.getContext("2d").drawImage(img, 0, 0, w, h);
    if(stripBackground) removeLightBackground(canvas);
    dataUrl = canvas.toDataURL("image/png");
    if(dataUrl.length <= targetBytes) break;
    if(dataUrl.length <= hardCapBytes && maxW <= 250) break; // acceptable, even if above the soft target
    if(maxW <= 60) break; // hit the practical floor — let the caller decide what to do
    maxW = Math.round(maxW * 0.75);
  }
  if(dataUrl.length > hardCapBytes){
    throw new Error("Signature image is too detailed to compress small enough to save — try a simpler photo, or use the drawn or typed signature instead.");
  }
  return dataUrl;
}
async function compressSignatureImage(file, targetBytes){
  const img = await new Promise((resolve, reject)=>{
    const reader = new FileReader();
    reader.onload = ()=>{
      const im = new Image();
      im.onload = ()=> resolve(im);
      im.onerror = reject;
      im.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  return compressSignatureFromImage(img, targetBytes);
}
// The hand-drawn signature was previously saved with a raw, uncompressed
// canvas.toDataURL() call — on a high-DPI phone (devicePixelRatio 3) that
// canvas is rendered at 3x resolution, so the resulting PNG could be far
// larger than the upload/typed paths ever produce, and had no consistent
// size ceiling. That was one direct cause of "failed to save" on real
// phones: it pushed the users/{uid} Firestore document (which also holds
// logoData, plus every other profile field) over Firestore's 1 MiB
// per-document limit, especially once a logo was already saved on the same
// doc. Routing it through the same compressor as the other two methods
// fixes that, and also means all three save methods produce a consistently
// sized, transparent PNG.
async function compressSignatureDataUrl(dataUrl, targetBytes){
  const img = await new Promise((resolve, reject)=>{
    const im = new Image();
    im.onload = ()=> resolve(im);
    im.onerror = reject;
    im.src = dataUrl;
  });
  // The draw canvas is already transparent with clean dark strokes, so
  // skip the background-removal pass (it's redundant work, and re-running
  // a luminance threshold on already-transparent pixels is just wasted
  // time on slower phones).
  return compressSignatureFromImage(img, targetBytes, { stripBackground: false });
}

async function compressImageFile(file, targetBytes){
  const img = await new Promise((resolve, reject)=>{
    const reader = new FileReader();
    reader.onload = ()=>{
      const im = new Image();
      im.onload = ()=> resolve(im);
      im.onerror = reject;
      im.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

  let maxW = 1100;
  let quality = 0.82;
  let dataUrl = "";
  for(let attempt=0; attempt<6; attempt++){
    const scale = Math.min(1, maxW / img.width);
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    canvas.getContext("2d").drawImage(img, 0, 0, w, h);
    dataUrl = canvas.toDataURL("image/jpeg", quality);
    if(dataUrl.length <= targetBytes * 1.37 || (maxW <= 480 && quality <= 0.4)) break;
    maxW = Math.round(maxW * 0.8);
    quality = Math.max(0.35, quality - 0.12);
  }
  return dataUrl;
}

// ---------- Business logo (custom upload, or auto-initials fallback) ----------
// ================= SIGNATURE SYSTEM =================
// Same architecture as the logo: no Firebase Storage — compressed PNG
// (transparency preserved) stored directly on the client's own Firestore
// profile doc, under users/{uid}.signature.
let sigCtx = null;
let sigDrawing = false;
let sigStrokes = [];       // completed strokes, for undo
let sigCurrentStroke = [];
let sigHasContent = false;
let sigSelectedMethod = "draw";
let sigSelectedFont = "'Great Vibes', cursive";
let sigUploadDataUrl = null;

function initSignatureSettings(){
  setupSignatureCanvas();
  renderSavedSignatureUI();

  document.querySelectorAll("#sigMethodTabs button").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      document.querySelectorAll("#sigMethodTabs button").forEach(b=> b.classList.remove("active"));
      btn.classList.add("active");
      sigSelectedMethod = btn.dataset.method;
      document.querySelectorAll(".sig-method-panel").forEach(p=> p.classList.remove("active"));
      document.querySelector(`.sig-method-panel[data-method-panel="${sigSelectedMethod}"]`).classList.add("active");
      if(sigSelectedMethod === "draw") setTimeout(setupSignatureCanvas, 30); // ensure correct size once visible
    });
  });

  $("sigChangeBtn")?.addEventListener("click", ()=>{
    $("currentSignatureBox").classList.add("hidden");
    $("signatureEditorBox").classList.remove("hidden");
  });

  // Same as logo removal: this only sets signature to null on the user's
  // own profile document via updateDoc — never a real Firebase delete.
  $("sigRemoveBtn")?.addEventListener("click", async ()=>{
    try{
      await updateDoc(doc(db, "users", currentUser.uid), { signature: null });
      currentUserDoc.signature = null;
      renderSavedSignatureUI();
      updateInvoicePreview(); updateReceiptPreview();
      setFormMsg($("sigMsg"), "Signature removed.", "success");
    }catch(err){
      console.error(err);
      setFormMsg($("sigMsg"), describeSaveError(err, "signature"), "error");
    }
  });
}

function renderSavedSignatureUI(){
  const sig = currentUserDoc?.signature;
  const hasSig = sig && sig.imageData;
  $("currentSignatureBox")?.classList.toggle("hidden", !hasSig);
  $("signatureEditorBox")?.classList.toggle("hidden", !!hasSig);
  if(hasSig){
    $("currentSignaturePreviewImg").src = sig.imageData;
  }
  // Sync per-document toggles' default visibility
  ["invSigToggleRow","rcpSigToggleRow"].forEach(id=> $(id)?.classList.toggle("hidden", !hasSig));
  if($("invShowSignature")) $("invShowSignature").checked = true;
  if($("rcpShowSignature")) $("rcpShowSignature").checked = true;
}

// ---- Draw ----
function setupSignatureCanvas(){
  const canvas = $("sigCanvas");
  if(!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.max(300, rect.width) * ratio;
  canvas.height = 220 * ratio;
  sigCtx = canvas.getContext("2d");
  sigCtx.scale(ratio, ratio);
  sigCtx.lineWidth = 2.4;
  sigCtx.lineCap = "round";
  sigCtx.lineJoin = "round";
  sigCtx.strokeStyle = "#1a1a1a";
  sigStrokes = [];
  sigCurrentStroke = [];
  sigHasContent = false;
  redrawSignatureCanvas();

  function getPos(e){
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function start(e){
    e.preventDefault();
    sigDrawing = true;
    sigCurrentStroke = [getPos(e)];
  }
  function move(e){
    if(!sigDrawing) return;
    e.preventDefault();
    const p = getPos(e);
    sigCurrentStroke.push(p);
    redrawSignatureCanvas();
    drawStroke(sigCurrentStroke);
  }
  function end(){
    if(!sigDrawing) return;
    sigDrawing = false;
    if(sigCurrentStroke.length > 1){
      sigStrokes.push(sigCurrentStroke);
      sigHasContent = true;
    }
    sigCurrentStroke = [];
  }
  canvas.onpointerdown = start;
  canvas.onpointermove = move;
  canvas.onpointerup = end;
  canvas.onpointerleave = end;
  canvas.onpointercancel = end;
}

function drawStroke(points){
  if(!sigCtx || points.length < 2) return;
  sigCtx.beginPath();
  sigCtx.moveTo(points[0].x, points[0].y);
  for(let i=1; i<points.length; i++) sigCtx.lineTo(points[i].x, points[i].y);
  sigCtx.stroke();
}
function redrawSignatureCanvas(){
  if(!sigCtx) return;
  const canvas = $("sigCanvas");
  const ratio = window.devicePixelRatio || 1;
  sigCtx.clearRect(0, 0, canvas.width/ratio, canvas.height/ratio);
  sigStrokes.forEach(drawStroke);
}
$("sigClearBtn")?.addEventListener("click", ()=>{
  sigStrokes = []; sigCurrentStroke = []; sigHasContent = false;
  redrawSignatureCanvas();
});
$("sigUndoBtn")?.addEventListener("click", ()=>{
  sigStrokes.pop();
  sigHasContent = sigStrokes.length > 0;
  redrawSignatureCanvas();
});
$("sigSaveDrawBtn")?.addEventListener("click", async ()=>{
  if(!sigHasContent){
    setFormMsg($("sigMsg"), "Please draw your signature first.", "error");
    return;
  }
  const btn = $("sigSaveDrawBtn");
  if(btn){ btn.disabled = true; btn.textContent = "Saving…"; }
  try{
    const canvas = $("sigCanvas");
    const compressed = await compressSignatureDataUrl(canvas.toDataURL("image/png"), 260 * 1024);
    await persistSignature("draw", compressed, {});
  }catch(err){
    console.error(err);
    setFormMsg($("sigMsg"), "Could not process your drawn signature — try again.", "error");
    if(btn){ btn.disabled = false; btn.textContent = "Save Signature"; }
  }
});

// ---- Upload ----
$("sigUploadDropZone")?.addEventListener("click", ()=> $("sigUploadFileInput").click());
$("sigUploadFileInput")?.addEventListener("change", async (e)=>{
  const file = e.target.files[0];
  if(!file) return;
  setFormMsg($("sigMsg"), "", "");
  const allowed = ["image/png","image/jpeg","image/jpg","image/webp"];
  if(!allowed.includes(file.type)){
    setFormMsg($("sigMsg"), "Please upload a PNG, JPG, JPEG or WEBP image.", "error");
    return;
  }
  if(file.size > 5 * 1024 * 1024){
    setFormMsg($("sigMsg"), "Signature image must be under 5MB.", "error");
    return;
  }
  try{
    sigUploadDataUrl = await compressSignatureImage(file, 260 * 1024);
    $("sigUploadPreviewImg").src = sigUploadDataUrl;
    $("sigUploadPreviewImg").classList.remove("hidden");
    $("sigUploadPromptText").textContent = "Tap to replace";
    $("sigUploadDropZone").classList.add("has-image");
    $("sigSaveUploadBtn").disabled = false;
  }catch(err){
    setFormMsg($("sigMsg"), "Could not process that image — try a different file.", "error");
  }
});
$("sigSaveUploadBtn")?.addEventListener("click", async ()=>{
  if(!sigUploadDataUrl){
    setFormMsg($("sigMsg"), "Please choose an image first.", "error");
    return;
  }
  await persistSignature("upload", sigUploadDataUrl, {});
});

// ---- Typed ----
function renderTypedPreview(){
  const text = $("sigTypedInput").value.trim() || "Your signature";
  const preview = $("sigTypedPreview");
  preview.textContent = text;
  preview.style.fontFamily = sigSelectedFont;
}
$("sigTypedInput")?.addEventListener("input", renderTypedPreview);
document.querySelectorAll(".sig-font-option").forEach(btn=>{
  btn.addEventListener("click", ()=>{
    document.querySelectorAll(".sig-font-option").forEach(b=> b.classList.remove("active"));
    btn.classList.add("active");
    sigSelectedFont = btn.dataset.font;
    renderTypedPreview();
  });
});
$("sigSaveTypedBtn")?.addEventListener("click", async ()=>{
  const text = $("sigTypedInput").value.trim();
  if(!text){
    setFormMsg($("sigMsg"), "Please type your name first.", "error");
    return;
  }
  await ensureFontsReady();
  const canvas = document.createElement("canvas");
  canvas.width = 700; canvas.height = 220;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#1a1a1a";
  ctx.font = `64px ${sigSelectedFont}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, canvas.width/2, canvas.height/2);
  await persistSignature("typed", canvas.toDataURL("image/png"), { text, fontFamily: sigSelectedFont });
});

// Firestore rejects any document over ~1 MiB total. This app stores logoData
// and signature.imageData as base64 strings directly on the same
// users/{uid} profile document (by design — no Firebase Storage), so it's
// possible for a logo save to succeed and then leave no headroom for the
// signature (or vice versa). Checking the combined size *before* writing
// means the person gets one clear, specific message instead of a bare
// Firebase "resource-exhausted" error after the fact.
const FIRESTORE_DOC_BYTE_LIMIT = 1_048_487;
function estimateUserDocBytes(patch){
  const merged = { ...(currentUserDoc || {}), ...patch };
  return new Blob([JSON.stringify(merged)]).size;
}
// Turns a raw Firebase/Firestore error into something the person can
// actually act on, instead of the generic "please try again" that was
// masking the real cause before.
function describeSaveError(err, fieldLabel){
  const code = err?.code || "";
  if(code === "permission-denied") return `Save blocked by this account's Firestore permission rules. This usually means the account's "role" field is missing or not set correctly — have an admin check this user's document in the Firebase console, or contact support.`;
  if(code === "resource-exhausted" || code === "invalid-argument") return `That ${fieldLabel} is too large for your profile to store. Try a smaller/simpler image.`;
  if(code === "unavailable" || code === "deadline-exceeded") return `Connection dropped while saving — check your internet and try again.`;
  return err?.message ? `Could not save your ${fieldLabel}: ${err.message}` : `Could not save your ${fieldLabel}. Please try again.`;
}

async function persistSignature(type, imageData, extra){
  const btnIds = { draw: "sigSaveDrawBtn", upload: "sigSaveUploadBtn", typed: "sigSaveTypedBtn" };
  const btn = $(btnIds[type]);
  if(btn){ btn.disabled = true; btn.textContent = "Saving…"; }
  setFormMsg($("sigMsg"), "", "");
  try{
    const signaturePayload = { type, imageData, updatedAt: new Date(), ...extra };
    if(imageData.length >= SIGNATURE_HARD_CAP_BYTES){
      setFormMsg($("sigMsg"), "This signature image is too large to save (Firestore's own limit, not a bug) — try the drawn or typed style, or a simpler/smaller photo.", "error");
      return;
    }
    if(estimateUserDocBytes({ signature: signaturePayload }) >= FIRESTORE_DOC_BYTE_LIMIT){
      setFormMsg($("sigMsg"), "This signature is too large to save alongside your current profile/logo. Try the drawn or typed style, or a simpler image.", "error");
      return;
    }
    await updateDoc(doc(db, "users", currentUser.uid), { signature: signaturePayload });
    currentUserDoc.signature = signaturePayload;
    renderSavedSignatureUI();
    updateInvoicePreview(); updateReceiptPreview();
    setFormMsg($("sigMsg"), "✓ Signature saved successfully. Your signature will now appear on your invoices and receipts.", "success");
    // reset editors
    sigUploadDataUrl = null;
    $("sigUploadPreviewImg")?.classList.add("hidden");
    if($("sigUploadFileInput")) $("sigUploadFileInput").value = "";
  }catch(err){
    console.error(err);
    setFormMsg($("sigMsg"), describeSaveError(err, "signature"), "error");
  }finally{
    if(btn){ btn.disabled = false; btn.textContent = "Save Signature"; }
  }
}

// ---- Print ----
$("invPrintBtn")?.addEventListener("click", ()=> window.print());
$("rcpPrintBtn")?.addEventListener("click", ()=> window.print());

function renderBusinessLogo(){
  const logoData = currentUserDoc?.logoData || "";
  const name = window.__currentBusinessName || currentUserDoc?.businessName || "Business";
  const initialsText = initials(name);

  const targets = [$("invLogoMark"), $("posLogoMark"), $("logoPreviewBox")];
  targets.forEach(el=>{
    if(!el) return;
    if(logoData){
      el.innerHTML = `<img src="${logoData}" alt="Business logo" />`;
    } else {
      el.textContent = initialsText;
    }
  });

  $("logoRemoveBtn")?.classList.toggle("hidden", !logoData);
}

$("logoUploadBtn")?.addEventListener("click", ()=> $("logoFileInput").click());
$("logoFileInput")?.addEventListener("change", async (e)=>{
  const file = e.target.files[0];
  if(!file) return;
  setFormMsg($("logoMsg"), "", "");

  const allowedTypes = ["image/jpeg", "image/jpg", "image/png"];
  if(!allowedTypes.includes(file.type)){
    setFormMsg($("logoMsg"), "Please upload a JPG or PNG image.", "error");
    return;
  }
  if(file.size > 5 * 1024 * 1024){
    setFormMsg($("logoMsg"), "Logo image must be under 5MB.", "error");
    return;
  }

  let compressed;
  try{
    compressed = await compressImageFile(file, 120 * 1024); // small — it's just a logo mark
  }catch(err){
    console.error(err);
    setFormMsg($("logoMsg"), "Could not process that image — try a different file.", "error");
    $("logoFileInput").value = "";
    return;
  }

  try{
    if(estimateUserDocBytes({ logoData: compressed }) >= FIRESTORE_DOC_BYTE_LIMIT){
      setFormMsg($("logoMsg"), "This logo is too large to save alongside your current profile/signature. Try a smaller or simpler image.", "error");
      return;
    }
    await updateDoc(doc(db, "users", currentUser.uid), { logoData: compressed });
    currentUserDoc.logoData = compressed;
    renderBusinessLogo();
    setFormMsg($("logoMsg"), "Logo saved — it'll be used on every invoice and receipt from now on.", "success");
  }catch(err){
    console.error(err);
    setFormMsg($("logoMsg"), describeSaveError(err, "logo"), "error");
  }finally{
    $("logoFileInput").value = "";
  }
});

// Note: this only clears the logoData field on the user's own profile
// document via updateDoc — it never calls deleteDoc/deleteField or removes
// anything else from Firebase, so there's no way for a logo removal here to
// touch the user's account, auth record, or any other data.
$("logoRemoveBtn")?.addEventListener("click", async ()=>{
  try{
    await updateDoc(doc(db, "users", currentUser.uid), { logoData: "" });
    currentUserDoc.logoData = "";
    renderBusinessLogo();
    setFormMsg($("logoMsg"), "Logo removed — back to your business initials.", "success");
  }catch(err){
    console.error(err);
    setFormMsg($("logoMsg"), describeSaveError(err, "logo"), "error");
  }
});

function resetUploadUI(){
  currentProofDataUrl = null;
  $("uploadPreviewImg").classList.add("hidden");
  $("uploadPreviewImg").src = "";
  $("uploadPromptText").textContent = "Tap to choose a screenshot of your payment";
  $("uploadDropZone").classList.remove("has-image");
  $("proofFileInput").value = "";
}

$("premiumPaymentForm").addEventListener("submit", async (e)=>{
  e.preventDefault();
  if(!currentProofDataUrl){
    setFormMsg($("premSubmitMsg"), "Please upload your payment screenshot first.", "error");
    return;
  }
  const btn = $("premSubmitBtn");
  btn.disabled = true; btn.textContent = "Submitting…";
  setFormMsg($("premSubmitMsg"), "", "");
  try{
    // Never trust a price (or package/period) coming from the DOM — always
    // recompute it here from the pricing config, the same source of truth
    // the price cards themselves render from. getPremiumAmount() throws on
    // an invalid package, invalid period, or a non-positive configured
    // price, so a mismatched or tampered submission can never reach
    // Firestore with a price that doesn't match what was actually selected.
    const billingPeriod = normalizeBillingPeriod(selectedBillingPeriod);
    const packageType = selectedPremiumPackage;
    const amount = getPremiumAmount(billingPeriod, packageType);

    const payload = {
      uid: currentUser.uid,
      customerName: $("premFullName").value.trim(),
      email: $("premEmail").value.trim(),
      phone: $("premPhone").value.trim(),
      packageType,
      billingPeriod,
      amount,
      bankName: "OPay",
      accountName: "Daniel C Princewill",
      accountNumber: "9041498427",
      bankUsed: $("premBankUsed").value.trim(),
      paymentDate: $("premPaymentDate").value,
      transactionReference: $("premTxnRef").value.trim(),
      screenshotData: currentProofDataUrl,
      paymentStatus: "Pending Review",
      createdAt: serverTimestamp()
    };
    await addDoc(collection(db, "paymentRequests"), payload);

    sendNotification("ADMIN_BROADCAST", "New Premium payment submitted",
      `${payload.customerName} submitted payment proof for ₦${payload.amount.toLocaleString()} (${PKG_LABELS[packageType]}, ${PERIOD_LABELS[billingPeriod]}).`, "premium-payment");


    showPremiumSuccessScreen();
    $("premiumPaymentForm").reset();
    resetUploadUI();
  }catch(err){
    console.error(err);
    setFormMsg($("premSubmitMsg"), err.message || "Could not submit. Please try again.", "error");
  }finally{
    btn.disabled = false; btn.textContent = "Submit for verification";
  }
});

// ---------- Admin: Premium verification ----------
let unsubPremiumAdmin = null;

function loadPremiumRequestsForAdmin(){
  if(unsubPremiumAdmin) unsubPremiumAdmin();
  const q = query(collection(db, "paymentRequests"), orderBy("createdAt", "desc"));
  unsubPremiumAdmin = onSnapshot(q, (snap)=>{
    const items = [];
    snap.forEach(d=> items.push({ id: d.id, ...d.data() }));
    renderPremiumTableAdmin(items);
  }, (err)=> console.error(err));
}

function renderPremiumTableAdmin(items){
  const tbody = $("premiumTableBodyAdmin");
  tbody.innerHTML = "";
  $("premiumEmptyStateAdmin").classList.toggle("hidden", items.length > 0);

  for(const r of items){
    // Backward compatibility: any record from before Monthly/Yearly existed
    // has no billingPeriod field — the whole app was yearly-only then.
    const billingPeriod = normalizeBillingPeriod(r.billingPeriod);
    const statusClass = r.paymentStatus === "Approved" ? "approved" : (r.paymentStatus === "Rejected" ? "rejected" : "pending");
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${escapeHtml(r.customerName || "—")}</td>
      <td>${escapeHtml(r.email || "—")}</td>
      <td>${escapeHtml(r.phone || "—")}</td>
      <td>${escapeHtml(PKG_LABELS[r.packageType] || "Both (Invoice + Receipt)")}</td>
      <td>${escapeHtml(PERIOD_LABELS[billingPeriod])}</td>
      <td class="mono">${ngn(r.amount)}</td>
      <td>${r.screenshotData ? `<img class="premium-thumb" src="${r.screenshotData}" data-action="view"  alt="Invoice X Pro visual" />` : "—"}</td>
      <td>${escapeHtml(r.paymentDate || "—")}</td>
      <td><span class="status-chip ${statusClass}">${escapeHtml(r.paymentStatus || "Pending Review")}</span></td>
      <td style="white-space:nowrap;">
        <button type="button" class="btn-sm confirm" data-action="approve" data-id="${r.id}" ${r.paymentStatus==="Approved"?"disabled":""}>Approve</button>
        <button type="button" class="btn-sm reject" data-action="reject" data-id="${r.id}" ${r.paymentStatus==="Rejected"?"disabled":""}>Reject</button>
        <button type="button" class="btn-sm reject" data-action="delete" data-id="${r.id}">Delete</button>
      </td>`;
    const thumb = tr.querySelector('img[data-action="view"]');
    if(thumb){
      thumb.addEventListener("click", ()=>{
        $("lightboxImg").src = r.screenshotData;
        $("screenshotLightbox").classList.remove("hidden");
      });
    }
    tbody.appendChild(tr);
  }

  tbody.querySelectorAll("button[data-action]").forEach(btn=>{
    btn.addEventListener("click", async ()=>{
      const { action, id } = btn.dataset;
      const record = items.find(r=> r.id === id);
      if(!record) return;

      if(action === "delete"){
        try{ await deleteDoc(doc(db, "paymentRequests", id)); toast("Payment request deleted."); }
        catch(err){ toast("Could not delete."); }
        return;
      }

      if(action === "approve"){
        try{
          const pkg = record.packageType === "invoice" || record.packageType === "receipt" ? record.packageType : "both";
          // Read the billing period straight from the payment request record
          // (falling back to "yearly" only for old, pre-existing records with
          // no billingPeriod at all — see normalizeBillingPeriod). A monthly
          // approval must NEVER get the yearly duration, and vice versa.
          const billingPeriod = normalizeBillingPeriod(record.billingPeriod);
          const durationDays = PREMIUM_DURATION_DAYS[billingPeriod];
          // Renewal: a fresh/expired subscription always starts its new
          // period from today (the approval date) — this newly approved
          // package and billing period are what count, regardless of
          // whatever plan/period the account had before.
          const expiresAt = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000);
          await updateDoc(doc(db, "paymentRequests", id), {
            paymentStatus: "Approved", reviewedAt: serverTimestamp(), reviewedBy: currentUser?.uid || "admin"
          });
          await updateDoc(doc(db, "users", record.uid), {
            premiumPlan: pkg, premiumBillingPeriod: billingPeriod, premiumExpiresAt: expiresAt, paymentStatus: "Approved",
            approvedDate: serverTimestamp(), approvedBy: currentUser?.uid || "admin"
          });
          const expiryDateStr = expiresAt.toLocaleDateString('en-NG');
          toast(`${record.customerName} is now Premium (${PKG_LABELS[pkg]}) — ${durationDays} days, until ${expiryDateStr}.`);
          sendNotification(record.uid, "🎉 Premium activated!",
            `Your ${pkg === "both" ? "Invoice + Receipt" : pkg} Premium plan (${PERIOD_LABELS[billingPeriod]}) is active for ${durationDays} days, until ${expiryDateStr}.`, "premium-approved");

          // This confirmed Premium payment is the ONLY event that can ever
          // generate referral commission (never signup, login, or free use).
          // creditReferralCommissionForPremium() is itself idempotent — see
          // its own comment — so it's safe even if "Approve" is clicked more
          // than once or fires twice in a row.
          try{
            const creditResult = await creditReferralCommissionForPremium(id, record.uid, record.amount, pkg, record.customerName);
            if(creditResult.credited){
              toast(`₦${creditResult.amount.toLocaleString()} referral commission credited to ${creditResult.repName}.`);
              sendNotification(creditResult.repId, "💰 Referral commission earned",
                `${record.customerName} completed a Premium payment — ₦${creditResult.amount.toLocaleString()} has been credited to your wallet.`, "referral-commission");
            }
          }catch(commErr){ console.error("Referral commission crediting failed:", commErr); }

          // A client can only ever be referred by a Representative OR a Team
          // Member (never both — see the signup form), so this is always the
          // other, independent branch. Same idempotent, admin-approval-only
          // trigger as the rep path above.
          try{
            const teamCreditResult = await creditTeamReferralForPremium(id, record.uid, record.amount, record.customerName);
            if(teamCreditResult.credited){
              toast(`₦${teamCreditResult.amount.toLocaleString()} referral commission credited to ${teamCreditResult.memberName} (Team).`);
              sendNotification(teamCreditResult.memberUid, "💰 Referral commission earned",
                `${record.customerName} completed a Premium payment — ₦${teamCreditResult.amount.toLocaleString()} has been added to your Team earnings.`, "team-commission-approved");
              try{ await ixpTeamUpdateLeaderboardStats(teamCreditResult.memberUid); }catch(_){ }
            }
          }catch(teamCommErr){ console.error("Team referral commission crediting failed:", teamCommErr); }
        }catch(err){ console.error(err); toast("Could not approve payment."); }
        return;
      }

      if(action === "reject"){
        try{
          await updateDoc(doc(db, "paymentRequests", id), {
            paymentStatus: "Rejected", reviewedAt: serverTimestamp(), reviewedBy: currentUser?.uid || "admin"
          });
          await updateDoc(doc(db, "users", record.uid), { paymentStatus: "Rejected" });
          toast(`${record.customerName}'s payment was rejected.`);
          sendNotification(record.uid, "Payment not verified",
            "Unfortunately, we could not verify your payment. Please check your details or contact support.", "premium-rejected");
        }catch(err){ console.error(err); toast("Could not reject payment."); }
      }
    });
  });
}

// ===================== ADMIN: CREDIT PURCHASES & MANAGEMENT =====================

function loadCreditPurchasesForAdmin(){
  if(unsubCreditPurchasesAdmin) unsubCreditPurchasesAdmin();
  const q = query(collection(db, "creditPurchases"), orderBy("createdAt", "desc"));
  unsubCreditPurchasesAdmin = onSnapshot(q, (snap)=>{
    creditPurchasesAdminCache = [];
    snap.forEach(d=> creditPurchasesAdminCache.push({ id: d.id, ...d.data() }));
    renderCreditPurchasesAdmin();
    renderCreditManagementStats();
  }, (err)=> console.error(err));
}

// Purchased/revenue/pending/approved/rejected come from creditPurchases
// (already loaded above). Outstanding balance and usage come from the
// admin client directory listener, which already holds every client's
// users/{uid} doc — reusing it here avoids a second, expensive read of
// every client's data just for these two numbers.
function renderCreditManagementStats(){
  const approved = creditPurchasesAdminCache.filter(p=> p.status === "Approved");
  const pending = creditPurchasesAdminCache.filter(p=> p.status === "Pending");
  const rejected = creditPurchasesAdminCache.filter(p=> p.status === "Rejected");
  const totalPurchased = approved.reduce((s,p)=> s + (Number(p.credits) || 0), 0);
  const revenue = approved.reduce((s,p)=> s + (Number(p.amount) || 0), 0);
  if($("creditStatTotalPurchased")) $("creditStatTotalPurchased").textContent = totalPurchased.toLocaleString();
  if($("creditStatRevenue")) $("creditStatRevenue").textContent = ngn(revenue);
  if($("creditStatPending")) $("creditStatPending").textContent = String(pending.length);
  if($("creditStatApproved")) $("creditStatApproved").textContent = String(approved.length);
  if($("creditStatRejected")) $("creditStatRejected").textContent = String(rejected.length);
  const outstanding = (adminClientDirectoryCache || []).reduce((s,c)=> s + (Number(c.credits) || 0), 0);
  const used = (adminClientDirectoryCache || []).reduce((s,c)=> s + (Number(c.totalUsed) || 0), 0);
  if($("creditStatOutstanding")) $("creditStatOutstanding").textContent = outstanding.toLocaleString();
  if($("creditStatUsed")) $("creditStatUsed").textContent = used.toLocaleString();
}

function renderCreditPurchasesAdmin(){
  const tbody = $("creditPurchaseTableBodyAdmin");
  if(!tbody) return;
  const search = ($("creditPurchaseSearch")?.value || "").trim().toLowerCase();
  const statusFilter = $("creditPurchaseStatusFilter")?.value || "";
  const items = creditPurchasesAdminCache.filter(r=>{
    if(statusFilter && r.status !== statusFilter) return false;
    if(!search) return true;
    return [r.customerName, r.email, r.paymentReference].some(v=> String(v || "").toLowerCase().includes(search));
  });
  tbody.innerHTML = "";
  $("creditPurchaseEmptyStateAdmin")?.classList.toggle("hidden", items.length > 0);

  for(const r of items){
    const pkg = CREDIT_PACKAGES[r.packageId];
    const statusClass = r.status === "Approved" ? "approved" : (r.status === "Rejected" ? "rejected" : "pending");
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${escapeHtml(r.customerName || "—")}</td>
      <td>${escapeHtml(r.email || "—")}</td>
      <td>${escapeHtml(pkg ? pkg.label : (r.credits ? Number(r.credits).toLocaleString() + " Credits" : "—"))}</td>
      <td class="mono">${ngn(r.amount)}</td>
      <td>${escapeHtml(r.paymentReference || "—")}</td>
      <td>${r.proof ? `<img class="premium-thumb" src="${r.proof}" data-action="view"  alt="Invoice X Pro visual" />` : "—"}</td>
      <td>${escapeHtml(r.paymentDate || fmtDate(r.createdAt))}</td>
      <td><span class="status-chip ${statusClass}">${escapeHtml(r.status || "Pending")}</span></td>
      <td style="white-space:nowrap;">
        <button type="button" class="btn-sm confirm" data-action="approve" data-id="${r.id}" ${r.status !== "Pending" ? "disabled" : ""}>Approve</button>
        <button type="button" class="btn-sm reject" data-action="reject" data-id="${r.id}" ${r.status !== "Pending" ? "disabled" : ""}>Reject</button>
      </td>`;
    const thumb = tr.querySelector('img[data-action="view"]');
    if(thumb){
      thumb.addEventListener("click", ()=>{
        $("lightboxImg").src = r.proof;
        $("screenshotLightbox").classList.remove("hidden");
      });
    }
    tbody.appendChild(tr);
  }

  tbody.querySelectorAll("button[data-action]").forEach(btn=>{
    btn.addEventListener("click", ()=> handleCreditPurchaseAction(btn.dataset.action, btn.dataset.id, btn));
  });
}
$("creditPurchaseSearch")?.addEventListener("input", renderCreditPurchasesAdmin);
$("creditPurchaseStatusFilter")?.addEventListener("change", renderCreditPurchasesAdmin);

// Approve/reject each run inside a Firestore transaction that re-reads the
// purchase itself and only proceeds while it's still "Pending" — this is
// the duplicate-approval guard: a second click (or a second admin) sees
// status !== "Pending" inside the transaction and does nothing, regardless
// of how stale the button's disabled state in the browser might be.
async function handleCreditPurchaseAction(action, id, btn){
  const record = creditPurchasesAdminCache.find(r=> r.id === id);
  if(!record) return;
  if(btn) btn.disabled = true;
  try{
    if(action === "approve"){
      const result = await runTransaction(db, async (tx)=>{
        const purchaseRef = doc(db, "creditPurchases", id);
        const purchaseSnap = await tx.get(purchaseRef);
        if(!purchaseSnap.exists()) throw new Error("Purchase not found.");
        const purchase = purchaseSnap.data();
        if(purchase.status !== "Pending") return { already: true };
        const userRef = doc(db, "users", purchase.uid);
        const userSnap = await tx.get(userRef);
        const userData = userSnap.data() || {};
        const before = Number(userData.credits) || 0;
        const credits = Number(purchase.credits) || 0;
        const after = before + credits;
        const totalPurchased = (Number(userData.totalPurchased) || 0) + credits;
        tx.update(userRef, { credits: after, totalPurchased });
        tx.update(purchaseRef, { status: "Approved", verifiedAt: serverTimestamp(), verifiedBy: currentUser?.uid || "admin" });
        const txRef = doc(collection(db, "creditTransactions"));
        tx.set(txRef, {
          uid: purchase.uid, type: "PURCHASE", amount: credits,
          balanceBefore: before, balanceAfter: after,
          packageId: purchase.packageId || null, paymentId: id,
          description: `Credit purchase approved — ${credits.toLocaleString()} credits`,
          status: "Completed", createdAt: serverTimestamp(), createdBy: currentUser?.uid || "admin"
        });
        return { already: false, credits, after, uid: purchase.uid, customerName: purchase.customerName };
      });
      if(result.already){
        toast("This purchase was already processed.");
      }else{
        toast(`${result.credits.toLocaleString()} credits added to ${result.customerName || "client"}.`);
        sendNotification(result.uid, "Credit purchase approved",
          `${result.credits.toLocaleString()} credits have been added to your account. New balance: ${result.after.toLocaleString()} credits.`, "credit-purchase-approved");
      }
    }else if(action === "reject"){
      const purchaseRef = doc(db, "creditPurchases", id);
      const result = await runTransaction(db, async (tx)=>{
        const snap = await tx.get(purchaseRef);
        if(!snap.exists()) throw new Error("Purchase not found.");
        const purchase = snap.data();
        if(purchase.status !== "Pending") return { already: true };
        tx.update(purchaseRef, { status: "Rejected", rejectedAt: serverTimestamp(), rejectedBy: currentUser?.uid || "admin" });
        return { already: false, uid: purchase.uid };
      });
      if(result.already){
        toast("This purchase was already processed.");
      }else{
        toast("Purchase rejected.");
        sendNotification(result.uid, "Credit purchase rejected",
          "We could not verify your credit purchase payment. Please check your details or contact support.", "credit-purchase-rejected");
      }
    }
  }catch(err){
    console.error(err);
    toast(err.message || "Could not process this action.");
  }finally{
    renderCreditPurchasesAdmin();
  }
}

// Admin bonus/support credit grant — always requires a reason, always logs
// an ADMIN_ADJUSTMENT ledger entry inside the same transaction as the
// balance change (see section 21/22 of the spec: never a silent edit).
$("adminAddCreditsForm")?.addEventListener("submit", async (e)=>{
  e.preventDefault();
  const email = $("adminCreditClientEmail").value.trim().toLowerCase();
  const amount = Number($("adminCreditAmount").value);
  const reason = $("adminCreditReason").value.trim();
  const msgEl = $("adminAddCreditsMsg");
  setFormMsg(msgEl, "", "");
  if(!amount || amount <= 0){ setFormMsg(msgEl, "Enter a valid credit amount.", "error"); return; }
  if(!reason){ setFormMsg(msgEl, "A reason is required.", "error"); return; }
  const client = (adminClientDirectoryCache || []).find(c=> (c.email || "").toLowerCase() === email);
  if(!client){ setFormMsg(msgEl, "No client found with that email. Check the Client Directory above.", "error"); return; }
  const btn = $("adminAddCreditsBtn");
  btn.disabled = true; btn.textContent = "Adding…";
  try{
    const result = await runTransaction(db, async (tx)=>{
      const userRef = doc(db, "users", client.id);
      const userSnap = await tx.get(userRef);
      const userData = userSnap.data() || {};
      const before = Number(userData.credits) || 0;
      const after = before + amount;
      tx.update(userRef, { credits: after });
      const txRef = doc(collection(db, "creditTransactions"));
      tx.set(txRef, {
        uid: client.id, type: "ADMIN_ADJUSTMENT", amount,
        balanceBefore: before, balanceAfter: after,
        reason, description: reason,
        status: "Completed", createdAt: serverTimestamp(), createdBy: currentUser?.uid || "admin"
      });
      return { after };
    });
    toast(`${amount.toLocaleString()} credits added to ${client.businessName || client.email}.`);
    sendNotification(client.id, "Credits added to your account",
      `${amount.toLocaleString()} bonus credits have been added to your account. New balance: ${result.after.toLocaleString()} credits.`, "credit-admin-adjustment");
    setFormMsg(msgEl, "Credits added successfully.", "success");
    e.target.reset();
  }catch(err){
    console.error(err);
    setFormMsg(msgEl, err.message || "Could not add credits.", "error");
  }finally{
    btn.disabled = false; btn.textContent = "Add credits";
  }
});

$("closeScreenshotLightbox").addEventListener("click", ()=> $("screenshotLightbox").classList.add("hidden"));
$("screenshotLightbox").addEventListener("click", (e)=>{
  if(e.target.id === "screenshotLightbox") $("screenshotLightbox").classList.add("hidden");
});

function escapeHtml(str){
  return String(str ?? "").replace(/[&<>"']/g, (m)=>({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[m]));
}

// ================= CLIENT FEEDBACK SYSTEM =================
// Additive feature — does not touch any existing collection, function, or
// UI panel. Clients submit feedback/test reports from their dashboard,
// admin reviews/replies from a new "Client Feedback" admin panel, and the
// client sees the admin's reply in their own feedback history.
//
// Architecture notes:
//  - Uses the existing Firestore `db`, the existing addDoc/onSnapshot/query
//    helpers, the existing sendNotification()/notifications collection
//    (no new notification system, no email, no announcements), and the
//    existing compressImageFile() helper for the optional screenshot
//    (no Firebase Storage — same pattern as payment proof / logos).
//  - New Firestore collection: `feedback/{feedbackId}` — see the payload
//    object built inside the feedbackForm submit handler below for the
//    exact field list.
//  - Internal admin notes are kept in a private subcollection
//    (`feedback/{feedbackId}/private/note`) instead of a field on the main
//    document. Firestore can't hide individual fields from someone who is
//    allowed to read a document at all, so the only reliable way to keep
//    internal notes invisible to the client is to put them somewhere the
//    client's read rule never grants access to at all.
//  - IMPORTANT — Firestore security rules are not part of this HTML file
//    and must be published separately in the Firebase console. A matching
//    `match /feedback/{feedbackId} { ... }` block (using this project's own
//    isSignedIn()/isAdmin() helpers, with a private-notes subcollection
//    locked to admin-only) has been added to this project's rules file —
//    publish that updated rules file before relying on this feature in
//    production; until then this collection is only as secure as whatever
//    blanket rules already exist.

const FEEDBACK_CATEGORIES = ["General Feedback","Bug / Problem","Feature Request","User Experience","Invoice","Receipt","Subscription","Payment","Currency","Performance","Other"];
const FEEDBACK_FEATURES = ["Sign up","Login","Client dashboard","Business information","Invoice creation","Receipt creation","Currency selection","World currencies","Business logo","Signature","PDF generation","Downloading documents","Sharing documents","Subscription","Payment","Promotions","Notifications","PWA/app installation","Other"];
const FEEDBACK_STATUSES = ["New","Reviewing","In Progress","Resolved","Rejected","Archived"];
const FEEDBACK_APP_VERSION = "1.0.0";

let feedbackAdminCache = [];
let currentFeedbackScreenshotData = null;
let currentFeedbackDetailItem = null; // the feedback item currently open in the shared detail modal

function fbStandaloneMode(){
  return !!((window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true);
}
function genFeedbackCode(){
  return "FB-" + Date.now().toString(36).toUpperCase() + "-" + Math.floor(100 + Math.random()*900);
}
function fbStatusClass(status){
  const map = { "New":"fb-new","Reviewing":"fb-reviewing","In Progress":"fb-inprogress","Resolved":"fb-resolved","Rejected":"fb-rejected","Archived":"fb-archived" };
  return map[status] || "fb-new";
}
function renderStarsReadonly(n){
  n = Number(n) || 0;
  let out = "";
  for(let i=1;i<=5;i++) out += `<span style="color:${i<=n ? 'var(--brass)' : 'rgba(15,26,46,0.2)'};">★</span>`;
  return `<span class="star-display">${out}</span>`;
}

// ---------- Build static form options (runs once at load) ----------
(function buildFeedbackFormOptions(){
  const catSel = $("fbCategory");
  if(catSel) catSel.innerHTML = FEEDBACK_CATEGORIES.map(c=>`<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");

  const starWrap = $("fbStarRating");
  if(starWrap){
    starWrap.innerHTML = [1,2,3,4,5].map(n=>`<button type="button" class="star-btn" data-val="${n}" aria-label="${n} star">★</button>`).join("");
    starWrap.querySelectorAll(".star-btn").forEach(btn=>{
      btn.addEventListener("click", ()=>{
        const val = Number(btn.dataset.val);
        $("fbRatingValue").value = val;
        starWrap.querySelectorAll(".star-btn").forEach(b=> b.classList.toggle("active", Number(b.dataset.val) <= val));
      });
    });
  }

  const testGrid = $("fbTestGrid");
  if(testGrid){
    testGrid.innerHTML = FEEDBACK_FEATURES.map(f=>`
      <label class="chip">
        <input type="checkbox" class="fb-test-chip" value="${escapeHtml(f)}" style="display:none;" />
        <span>${escapeHtml(f)}</span>
      </label>`).join("");
    testGrid.querySelectorAll(".chip").forEach(chip=>{
      chip.addEventListener("click", (e)=>{
        e.preventDefault();
        const input = chip.querySelector("input");
        input.checked = !input.checked;
        chip.classList.toggle("active", input.checked);
      });
    });
  }

  const workedToggle = $("fbWorkedToggle");
  if(workedToggle){
    workedToggle.querySelectorAll(".fb-worked-btn").forEach(btn=>{
      btn.addEventListener("click", ()=>{
        workedToggle.querySelectorAll(".fb-worked-btn").forEach(b=> b.classList.remove("active"));
        btn.classList.add("active");
        $("fbWorkedValue").value = btn.dataset.val;
        $("fbProblemWrap").classList.toggle("hidden", btn.dataset.val === "Yes");
      });
    });
  }

  const statusSel = $("fdStatusSelect");
  if(statusSel) statusSel.innerHTML = FEEDBACK_STATUSES.map(s=>`<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");

  const catFilter = $("fbFilterCategory");
  if(catFilter) catFilter.insertAdjacentHTML("beforeend", FEEDBACK_CATEGORIES.map(c=>`<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join(""));

  const statusFilter = $("fbFilterStatus");
  if(statusFilter) statusFilter.insertAdjacentHTML("beforeend", FEEDBACK_STATUSES.map(s=>`<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join(""));

  const featureFilter = $("fbFilterFeature");
  if(featureFilter) featureFilter.insertAdjacentHTML("beforeend", FEEDBACK_FEATURES.map(f=>`<option value="${escapeHtml(f)}">${escapeHtml(f)}</option>`).join(""));
})();

// ---------- Client: submission modal ----------
function resetFeedbackForm(){
  $("feedbackForm").reset();
  $("fbRatingValue").value = "0";
  $("fbStarRating").querySelectorAll(".star-btn").forEach(b=> b.classList.remove("active"));
  $("fbTestGrid").querySelectorAll(".chip").forEach(c=>{ c.classList.remove("active"); c.querySelector("input").checked = false; });
  $("fbWorkedToggle").querySelectorAll(".fb-worked-btn").forEach(b=> b.classList.remove("active"));
  $("fbWorkedValue").value = "";
  $("fbProblemWrap").classList.add("hidden");
  $("fbProblem").value = "";
  $("fbScreenshotPreview").classList.add("hidden");
  $("fbScreenshotPreview").src = "";
  $("fbScreenshotInput").value = "";
  $("fbScreenshotPromptText").textContent = "Tap to attach a screenshot";
  $("fbRemoveScreenshotBtn").classList.add("hidden");
  currentFeedbackScreenshotData = null;
  $("feedbackFormMsg").className = "form-msg";
}
function openFeedbackModal(){
  resetFeedbackForm();
  $("feedbackOverlay").classList.remove("hidden");
}
function closeFeedbackModal(){
  $("feedbackOverlay").classList.add("hidden");
}
if($("openFeedbackBtn")) $("openFeedbackBtn").addEventListener("click", openFeedbackModal);
if($("closeFeedbackBtn")) $("closeFeedbackBtn").addEventListener("click", closeFeedbackModal);
if($("feedbackOverlay")) $("feedbackOverlay").addEventListener("click", (e)=>{ if(e.target.id === "feedbackOverlay") closeFeedbackModal(); });

if($("fbScreenshotDrop")) $("fbScreenshotDrop").addEventListener("click", ()=> $("fbScreenshotInput").click());
if($("fbScreenshotInput")) $("fbScreenshotInput").addEventListener("change", async (e)=>{
  const file = e.target.files[0];
  if(!file) return;
  if(file.size > 5*1024*1024){ toast("Screenshot must be under 5MB."); e.target.value=""; return; }
  try{
    currentFeedbackScreenshotData = await compressImageFile(file, 250*1024);
    $("fbScreenshotPreview").src = currentFeedbackScreenshotData;
    $("fbScreenshotPreview").classList.remove("hidden");
    $("fbScreenshotPromptText").textContent = "Screenshot attached — tap to change";
    $("fbRemoveScreenshotBtn").classList.remove("hidden");
  }catch(err){ console.error(err); toast("Could not process that image."); }
});
if($("fbRemoveScreenshotBtn")) $("fbRemoveScreenshotBtn").addEventListener("click", (e)=>{
  e.stopPropagation();
  currentFeedbackScreenshotData = null;
  $("fbScreenshotInput").value = "";
  $("fbScreenshotPreview").classList.add("hidden");
  $("fbScreenshotPreview").src = "";
  $("fbScreenshotPromptText").textContent = "Tap to attach a screenshot";
  $("fbRemoveScreenshotBtn").classList.add("hidden");
});

if($("feedbackForm")) $("feedbackForm").addEventListener("submit", async (e)=>{
  e.preventDefault();
  if(!currentUser || !currentUserDoc){ toast("Please sign in again."); return; }

  const rating = Number($("fbRatingValue").value || 0);
  const worked = $("fbWorkedValue").value;
  const title = $("fbTitle").value.trim();
  const message = $("fbMessage").value.trim();

  if(rating < 1){ setFormMsg($("feedbackFormMsg"), "Please choose a star rating.", "error"); return; }
  if(!title || !message){ setFormMsg($("feedbackFormMsg"), "Please fill in a title and your feedback.", "error"); return; }
  if(!worked){ setFormMsg($("feedbackFormMsg"), "Please tell us whether the feature worked.", "error"); return; }

  const testedFeatures = Array.from($("fbTestGrid").querySelectorAll(".fb-test-chip:checked")).map(i=>i.value);
  const btn = $("fbSubmitBtn");
  btn.disabled = true; btn.textContent = "Submitting…";
  try{
    const feedbackCode = genFeedbackCode();
    const payload = {
      feedbackCode,
      clientUid: currentUser.uid,
      clientEmail: currentUser.email || currentUserDoc.email || "",
      businessName: currentUserDoc.businessName || currentUserDoc.fullName || "",
      businessAddress: currentUserDoc.address || "",
      clientRecordId: currentUserDoc.clientRecordId || null,
      representativeId: currentUserDoc.referredByRepId || null,
      category: $("fbCategory").value,
      rating,
      title,
      message,
      testedFeatures,
      workedStatus: worked,
      problem: worked === "Yes" ? "" : $("fbProblem").value.trim(),
      suggestion: $("fbSuggestion").value.trim(),
      screenshotData: currentFeedbackScreenshotData || null,
      platform: getInstallPlatform(),
      isStandalone: fbStandaloneMode(),
      appVersion: FEEDBACK_APP_VERSION,
      subscriptionStatus: (currentUserDoc.premiumPlan && currentUserDoc.premiumPlan !== "none") ? currentUserDoc.premiumPlan : "Free",
      status: "New",
      adminResponse: "",
      adminResponseAt: null,
      adminUid: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    await addDoc(collection(db, "feedback"), payload);
    sendNotification("ADMIN_BROADCAST", "New client feedback 📝",
      `${payload.businessName || payload.clientEmail} submitted "${title}" (${payload.category}).`, "feedback-new");
    setFormMsg($("feedbackFormMsg"), `Thank you for helping us improve Invoice X Pro. Feedback ID: ${feedbackCode}`, "success");
    setTimeout(()=> closeFeedbackModal(), 2200);
  }catch(err){
    console.error(err);
    setFormMsg($("feedbackFormMsg"), describeSaveError(err, "feedback"), "error");
  }finally{
    btn.disabled = false; btn.textContent = "Submit Feedback";
  }
});

// ---------- Client: feedback history ----------
function loadMyFeedback(uid){
  if(unsubMyFeedback) unsubMyFeedback();
  const q = query(collection(db, "feedback"), where("clientUid", "==", uid), orderBy("createdAt", "desc"));
  unsubMyFeedback = onSnapshot(q, (snap)=>{
    const items = [];
    snap.forEach(d=> items.push({ id: d.id, ...d.data() }));
    renderMyFeedback(items);
  }, (err)=> console.error("My feedback listener failed:", err));
}
function renderMyFeedback(items){
  const list = $("myFeedbackList");
  const empty = $("myFeedbackEmptyState");
  const hint = $("myFeedbackHint");
  if(!list) return;
  list.innerHTML = "";
  empty.classList.toggle("hidden", items.length > 0);
  hint.textContent = items.length ? `${items.length} submitted` : "—";

  items.forEach(item=>{
    const card = document.createElement("div");
    card.className = "feedback-mini-card";
    card.innerHTML = `
      <div class="fmc-top">
        <div class="fmc-title">${escapeHtml(item.title || "Untitled feedback")}</div>
        <span class="status-chip ${fbStatusClass(item.status)}">${escapeHtml(item.status || "New")}</span>
      </div>
      <div class="fmc-meta">${escapeHtml(item.category || "")} · ${renderStarsReadonly(item.rating)} · ${fmtDate(item.createdAt)}</div>
      ${item.adminResponse ? `<div class="fmc-meta" style="margin-top:6px;color:var(--confirm);">💬 Admin replied — tap to view</div>` : ""}
    `;
    card.addEventListener("click", ()=> openFeedbackDetail(item, false));
    list.appendChild(card);
  });
}

// ---------- Admin: dashboard ----------
function loadFeedbackForAdmin(){
  if(unsubFeedbackAdmin) unsubFeedbackAdmin();
  const q = query(collection(db, "feedback"), orderBy("createdAt", "desc"));
  unsubFeedbackAdmin = onSnapshot(q, (snap)=>{
    feedbackAdminCache = [];
    snap.forEach(d=> feedbackAdminCache.push({ id: d.id, ...d.data() }));
    renderFeedbackStatsAdmin(feedbackAdminCache);
    applyFeedbackFiltersAdmin();
  }, (err)=> console.error("Admin feedback listener failed:", err));
}
function renderFeedbackStatsAdmin(items){
  const total = items.length;
  const newCount = items.filter(i=> (i.status||"New") === "New").length;
  const reviewed = items.filter(i=> ["Reviewing","In Progress"].includes(i.status)).length;
  const resolved = items.filter(i=> i.status === "Resolved").length;
  const bugs = items.filter(i=> i.category === "Bug / Problem").length;
  const features = items.filter(i=> i.category === "Feature Request").length;
  const rated = items.filter(i=> Number(i.rating) > 0);
  const avg = rated.length ? (rated.reduce((s,i)=> s + Number(i.rating||0), 0) / rated.length) : 0;

  $("fbStatTotal").textContent = total;
  $("fbStatNew").textContent = newCount;
  $("fbStatReviewed").textContent = reviewed;
  $("fbStatResolved").textContent = resolved;
  $("fbStatBugs").textContent = bugs;
  $("fbStatFeatures").textContent = features;
  $("fbStatAvgRating").textContent = rated.length ? avg.toFixed(1) + " ★" : "—";
}
function applyFeedbackFiltersAdmin(){
  const search = ($("fbSearchInput").value || "").trim().toLowerCase();
  const category = $("fbFilterCategory").value;
  const status = $("fbFilterStatus").value;
  const rating = $("fbFilterRating").value;
  const feature = $("fbFilterFeature").value;
  const dateStr = $("fbFilterDate").value;

  const filtered = feedbackAdminCache.filter(item=>{
    if(category && item.category !== category) return false;
    if(status && (item.status || "New") !== status) return false;
    if(rating && Number(item.rating) !== Number(rating)) return false;
    if(feature && !(item.testedFeatures || []).includes(feature)) return false;
    if(dateStr){
      const d = item.createdAt?.toDate ? item.createdAt.toDate() : (item.createdAt ? new Date(item.createdAt) : null);
      if(!d) return false;
      const iso = d.toISOString().slice(0,10);
      if(iso !== dateStr) return false;
    }
    if(search){
      const hay = [item.businessName, item.clientEmail, item.feedbackCode, item.title].map(v=> String(v||"").toLowerCase()).join(" ");
      if(!hay.includes(search)) return false;
    }
    return true;
  });
  renderFeedbackTableAdmin(filtered);
}
["fbSearchInput","fbFilterCategory","fbFilterStatus","fbFilterRating","fbFilterFeature","fbFilterDate"].forEach(id=>{
  const el = $(id);
  if(el) el.addEventListener("input", applyFeedbackFiltersAdmin);
});
function renderFeedbackTableAdmin(items){
  const tbody = $("feedbackTableBodyAdmin");
  const empty = $("feedbackEmptyStateAdmin");
  if(!tbody) return;
  tbody.innerHTML = "";
  empty.classList.toggle("hidden", items.length > 0);
  items.forEach(item=>{
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="mono">${escapeHtml(item.feedbackCode || item.id.slice(0,8))}</td>
      <td>${escapeHtml(item.businessName || "—")}</td>
      <td>${escapeHtml(item.clientEmail || "—")}</td>
      <td>${escapeHtml(item.category || "—")}</td>
      <td>${renderStarsReadonly(item.rating)}</td>
      <td>${escapeHtml(item.title || "—")}</td>
      <td>${fmtDate(item.createdAt)}</td>
      <td>${escapeHtml(item.workedStatus || "—")}</td>
      <td><span class="status-chip ${fbStatusClass(item.status)}">${escapeHtml(item.status || "New")}</span></td>
      <td><button type="button" class="btn-sm confirm fb-view-btn">View</button></td>
    `;
    tr.querySelector(".fb-view-btn").addEventListener("click", ()=> openFeedbackDetail(item, true));
    tbody.appendChild(tr);
  });
}

// ---------- Shared detail modal (admin full view / client read-only view) ----------
async function openFeedbackDetail(item, isAdminView){
  currentFeedbackDetailItem = item;
  $("fdCode").textContent = item.feedbackCode || item.id;

  const repName = (window.__repsById && item.representativeId && window.__repsById[item.representativeId])
    ? (window.__repsById[item.representativeId].fullName || window.__repsById[item.representativeId].email)
    : (item.representativeId || "—");

  $("fdMainInfo").innerHTML = `
    <div><b>Client</b>${escapeHtml(item.clientEmail || "—")}</div>
    <div><b>Business</b>${escapeHtml(item.businessName || "—")}</div>
    <div><b>Category</b>${escapeHtml(item.category || "—")}</div>
    <div><b>Rating</b>${renderStarsReadonly(item.rating)}</div>
    <div><b>Date</b>${fmtDate(item.createdAt)}</div>
    <div><b>Did it work?</b>${escapeHtml(item.workedStatus || "—")}</div>
    <div><b>Features tested</b>${(item.testedFeatures||[]).map(escapeHtml).join(", ") || "—"}</div>
    <div><b>Subscription</b>${escapeHtml(item.subscriptionStatus || "—")}</div>
    ${isAdminView ? `<div><b>Representative</b>${escapeHtml(String(repName))}</div>` : ""}
    ${isAdminView ? `<div><b>Platform</b>${escapeHtml(item.platform || "—")}${item.isStandalone ? " (installed app)" : ""}</div>` : ""}
    ${isAdminView ? `<div><b>App version</b>${escapeHtml(item.appVersion || "—")}</div>` : ""}
    ${isAdminView ? `<div><b>Business address</b>${escapeHtml(item.businessAddress || "—")}</div>` : ""}
  `;

  $("fdMessage").textContent = item.message || "—";

  const problemWrap = $("fdProblemWrap");
  if(item.problem){
    $("fdProblem").textContent = item.problem;
    problemWrap.classList.remove("hidden");
  } else {
    problemWrap.classList.add("hidden");
  }

  const suggestionWrap = $("fdSuggestionWrap");
  if(item.suggestion){
    $("fdSuggestion").textContent = item.suggestion;
    suggestionWrap.classList.remove("hidden");
  } else {
    suggestionWrap.classList.add("hidden");
  }

  const shotWrap = $("fdScreenshotWrap");
  if(item.screenshotData){
    $("fdScreenshotImg").src = item.screenshotData;
    shotWrap.classList.remove("hidden");
  } else {
    shotWrap.classList.add("hidden");
  }

  // Toggle admin-only sections
  document.querySelectorAll(".admin-only-detail").forEach(el=> el.classList.toggle("hidden", !isAdminView));

  const responseReadonly = $("fdResponseReadonly");
  const responseInput = $("fdAdminResponseInput");
  const saveResponseBtn = $("fdSaveResponseBtn");
  if(isAdminView){
    responseReadonly.classList.add("hidden");
    responseInput.classList.remove("hidden");
    saveResponseBtn.classList.remove("hidden");
    responseInput.value = item.adminResponse || "";

    $("fdStatusSelect").value = item.status || "New";
    $("fdStatusMsg").className = "form-msg";
    $("fdNoteMsg").className = "form-msg";
    $("fdResponseMsg").className = "form-msg";

    try{
      const noteSnap = await getDoc(doc(db, "feedback", item.id, "private", "note"));
      $("fdInternalNote").value = noteSnap.exists() ? (noteSnap.data().note || "") : "";
    }catch(err){
      console.error("Could not load internal note:", err);
      $("fdInternalNote").value = "";
    }
  } else {
    responseInput.classList.add("hidden");
    saveResponseBtn.classList.add("hidden");
    responseReadonly.classList.remove("hidden");
    responseReadonly.textContent = item.adminResponse ? item.adminResponse : "No response yet.";
  }

  $("feedbackDetailOverlay").classList.remove("hidden");
}
function closeFeedbackDetail(){
  $("feedbackDetailOverlay").classList.add("hidden");
  currentFeedbackDetailItem = null;
}
if($("closeFeedbackDetailBtn")) $("closeFeedbackDetailBtn").addEventListener("click", closeFeedbackDetail);
if($("feedbackDetailOverlay")) $("feedbackDetailOverlay").addEventListener("click", (e)=>{ if(e.target.id === "feedbackDetailOverlay") closeFeedbackDetail(); });
if($("fdScreenshotImg")) $("fdScreenshotImg").addEventListener("click", ()=>{
  const src = $("fdScreenshotImg").src;
  const lightbox = $("screenshotLightbox");
  if(src && lightbox && $("lightboxImg")){
    $("lightboxImg").src = src;
    lightbox.classList.remove("hidden");
  }
});

if($("fdSaveStatusBtn")) $("fdSaveStatusBtn").addEventListener("click", async ()=>{
  if(!currentFeedbackDetailItem) return;
  const newStatus = $("fdStatusSelect").value;
  const btn = $("fdSaveStatusBtn");
  btn.disabled = true;
  try{
    await updateDoc(doc(db, "feedback", currentFeedbackDetailItem.id), { status: newStatus, updatedAt: serverTimestamp() });
    setFormMsg($("fdStatusMsg"), "Status updated.", "success");
    currentFeedbackDetailItem.status = newStatus;
  }catch(err){
    console.error(err);
    setFormMsg($("fdStatusMsg"), describeSaveError(err, "status"), "error");
  }finally{ btn.disabled = false; }
});

if($("fdSaveNoteBtn")) $("fdSaveNoteBtn").addEventListener("click", async ()=>{
  if(!currentFeedbackDetailItem) return;
  const btn = $("fdSaveNoteBtn");
  btn.disabled = true;
  try{
    await setDoc(doc(db, "feedback", currentFeedbackDetailItem.id, "private", "note"), {
      note: $("fdInternalNote").value,
      updatedAt: serverTimestamp(),
      updatedBy: currentUser?.uid || null
    }, { merge: true });
    setFormMsg($("fdNoteMsg"), "Internal note saved.", "success");
  }catch(err){
    console.error(err);
    setFormMsg($("fdNoteMsg"), describeSaveError(err, "internal note"), "error");
  }finally{ btn.disabled = false; }
});

if($("fdSaveResponseBtn")) $("fdSaveResponseBtn").addEventListener("click", async ()=>{
  if(!currentFeedbackDetailItem) return;
  const responseText = $("fdAdminResponseInput").value.trim();
  const btn = $("fdSaveResponseBtn");
  btn.disabled = true; btn.textContent = "Sending…";
  try{
    await updateDoc(doc(db, "feedback", currentFeedbackDetailItem.id), {
      adminResponse: responseText,
      adminResponseAt: serverTimestamp(),
      adminUid: currentUser?.uid || null,
      updatedAt: serverTimestamp()
    });
    setFormMsg($("fdResponseMsg"), "Response sent to client.", "success");
    currentFeedbackDetailItem.adminResponse = responseText;
    if(currentFeedbackDetailItem.clientUid){
      sendNotification(currentFeedbackDetailItem.clientUid, "💬 Admin replied to your feedback",
        `Your feedback "${currentFeedbackDetailItem.title || ""}" received a response.`, "feedback-reply");
    }
  }catch(err){
    console.error(err);
    setFormMsg($("fdResponseMsg"), describeSaveError(err, "response"), "error");
  }finally{ btn.disabled = false; btn.textContent = "Send response"; }
});

// ================= PARTNERS, MENTORS & SUPPORTERS — PUBLIC SHOWCASE =================
// Additive feature — does not touch any existing collection, function, or UI panel.
// Architecture notes:
//  - Uses the existing Firestore `db`, the existing addDoc/updateDoc/deleteDoc/
//    onSnapshot/query helpers, and the existing compressImageFile() /
//    readFileAsDataURL() helpers for the logo (no Firebase Storage — same
//    pattern as marketing materials / business logos).
//  - New Firestore collection: `organizationShowcase/{docId}`.
//  - Two concepts stay separate: this is the ADMIN-CURATED public showcase.
//    It is not connected to any partnership-application/lead system — if this
//    project later adds one, an accepted application still requires an admin
//    to manually create/publish a showcase record; nothing here auto-publishes.
//  - IMPORTANT — Firestore security rules are not part of this HTML file and
//    must be published separately in the Firebase console. A matching
//    `match /organizationShowcase/{docId} { ... }` block (using this
//    project's own isAdmin() helper) has been added to this project's rules
//    file — publish that updated rules file before relying on this feature in
//    production; until then this collection is only as secure as whatever
//    blanket rules already exist.

const SHOWCASE_TYPES = ["Partner","Mentor","Sponsor","Technology Partner","Ecosystem Partner","Supporter","Investor","Media Partner","Training Partner","Strategic Partner","Other"];
const SHOWCASE_SECTION_LABELS = {
  "Partner":"Our Partners","Mentor":"Our Mentors","Sponsor":"Our Sponsors",
  "Technology Partner":"Technology Partners","Ecosystem Partner":"Ecosystem Partners",
  "Supporter":"Supporters","Investor":"Investors","Media Partner":"Media Partners",
  "Training Partner":"Training Partners","Strategic Partner":"Strategic Partners","Other":"Other"
};
const MAX_SHOWCASE_LOGO_BYTES = 250 * 1024;

let showcaseAdminRecords = [];
let showcaseLogoDataPending = "";

function safeExternalUrl(raw){
  const v = (raw || "").trim();
  if(!v) return "";
  try{
    const withScheme = /^https?:\/\//i.test(v) ? v : `https://${v}`;
    const u = new URL(withScheme);
    if(u.protocol !== "https:" && u.protocol !== "http:") return "";
    return u.href;
  }catch(e){ return ""; }
}

// ---------- Admin: load + render ----------
function loadShowcaseForAdmin(){
  if(unsubShowcaseAdmin) unsubShowcaseAdmin();
  const q = query(collection(db, "organizationShowcase"), orderBy("displayOrder","asc"));
  unsubShowcaseAdmin = onSnapshot(q, (snap)=>{
    showcaseAdminRecords = [];
    snap.forEach(d=> showcaseAdminRecords.push({ id:d.id, ...d.data() }));
    renderShowcaseAdminList();
  }, (err)=>{ console.error(err); toast("Could not load partners/mentors: " + (err.message||err)); });
}

function showcaseFilteredRecords(){
  const term = ($("scSearchInput")?.value || "").trim().toLowerCase();
  const typeFilter = $("scFilterType")?.value || "";
  const statusFilter = $("scFilterStatus")?.value || "";
  const featuredFilter = $("scFilterFeatured")?.value || "";
  return showcaseAdminRecords.filter(r=>{
    if(typeFilter && r.type !== typeFilter) return false;
    if(statusFilter === "published" && r.published !== true) return false;
    if(statusFilter === "hidden" && r.published === true) return false;
    if(featuredFilter === "yes" && r.featured !== true) return false;
    if(term){
      const hay = [r.name, r.publicName, r.description, r.type].filter(Boolean).join(" ").toLowerCase();
      if(!hay.includes(term)) return false;
    }
    return true;
  });
}

function renderShowcaseAdminList(){
  const records = showcaseFilteredRecords();

  // Stats are computed from the full unfiltered set, not the current filter.
  const published = showcaseAdminRecords.filter(r=> r.published === true).length;
  const hidden = showcaseAdminRecords.length - published;
  const featured = showcaseAdminRecords.filter(r=> r.featured === true).length;
  if($("scStatPublished")) $("scStatPublished").textContent = published;
  if($("scStatHidden")) $("scStatHidden").textContent = hidden;
  if($("scStatFeatured")) $("scStatFeatured").textContent = featured;
  if($("scStatTotal")) $("scStatTotal").textContent = showcaseAdminRecords.length;

  const tbody = $("showcaseTableBodyAdmin");
  const cardsWrap = $("showcaseCardsMobileAdmin");
  if(tbody) tbody.innerHTML = "";
  if(cardsWrap) cardsWrap.innerHTML = "";
  $("showcaseEmptyStateAdmin")?.classList.toggle("hidden", showcaseAdminRecords.length > 0);

  for(const r of records){
    const logoHtml = r.logo
      ? `<img class="showcase-logo-thumb" src="${r.logo}" alt="${escapeHtml(r.publicName || r.name)} logo" />`
      : `<div class="showcase-logo-thumb-fallback">—</div>`;
    const statusChip = r.published
      ? `<span class="status-chip approved">Published</span>`
      : `<span class="status-chip pending">Hidden</span>`;
    const featuredLabel = r.featured ? "Yes" : "No";

    if(tbody){
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${logoHtml}</td>
        <td>${escapeHtml(r.name || "")}</td>
        <td>${escapeHtml(r.type || "")}</td>
        <td>${statusChip}</td>
        <td>${featuredLabel}</td>
        <td>${Number.isFinite(r.displayOrder) ? r.displayOrder : 0}</td>
        <td>${fmtDate(r.createdAt)}</td>
        <td>
          <button type="button" class="btn-sm confirm sc-edit-btn" data-id="${r.id}">Edit</button>
          <button type="button" class="btn-sm approve sc-toggle-btn" data-id="${r.id}">${r.published ? "Hide" : "Publish"}</button>
          <button type="button" class="btn-sm reject sc-delete-btn" data-id="${r.id}">Delete</button>
        </td>`;
      tbody.appendChild(tr);
    }

    if(cardsWrap){
      const card = document.createElement("div");
      card.className = "showcase-admin-card";
      card.innerHTML = `
        <div class="sac-head">${logoHtml}<div class="sac-name">${escapeHtml(r.name || "")}</div></div>
        <div class="sac-meta">
          <div>Type: ${escapeHtml(r.type || "")}</div>
          <div>Status: ${r.published ? "Published" : "Hidden"}</div>
          <div>Featured: ${featuredLabel}</div>
          <div>Order: ${Number.isFinite(r.displayOrder) ? r.displayOrder : 0}</div>
          <div>Added: ${fmtDate(r.createdAt)}</div>
        </div>
        <div class="sac-actions">
          <button type="button" class="btn-sm confirm sc-edit-btn" data-id="${r.id}">Edit</button>
          <button type="button" class="btn-sm approve sc-toggle-btn" data-id="${r.id}">${r.published ? "Hide" : "Publish"}</button>
          <button type="button" class="btn-sm reject sc-delete-btn" data-id="${r.id}">Delete</button>
        </div>`;
      cardsWrap.appendChild(card);
    }
  }

  document.querySelectorAll(".sc-edit-btn").forEach(btn=>{
    btn.addEventListener("click", ()=> openShowcaseForm(btn.dataset.id));
  });
  document.querySelectorAll(".sc-toggle-btn").forEach(btn=>{
    btn.addEventListener("click", async ()=>{
      const rec = showcaseAdminRecords.find(x=> x.id === btn.dataset.id);
      if(!rec) return;
      try{
        await updateDoc(doc(db, "organizationShowcase", rec.id), {
          published: !rec.published, updatedAt: serverTimestamp(), updatedBy: currentUser?.uid || null
        });
        toast(rec.published ? "Partner hidden successfully." : "Partner published successfully.");
      }catch(err){ toast("Could not update status: " + (err.message||err)); }
    });
  });
  document.querySelectorAll(".sc-delete-btn").forEach(btn=>{
    btn.addEventListener("click", async ()=>{
      if(!confirm("Are you sure you want to remove this organization from the public showcase?")) return;
      try{
        await deleteDoc(doc(db, "organizationShowcase", btn.dataset.id));
        toast("Partner deleted successfully.");
      }catch(err){ toast("Could not delete: " + (err.message||err)); }
    });
  });
}

$("scSearchInput")?.addEventListener("input", renderShowcaseAdminList);
$("scFilterType")?.addEventListener("change", renderShowcaseAdminList);
$("scFilterStatus")?.addEventListener("change", renderShowcaseAdminList);
$("scFilterFeatured")?.addEventListener("change", renderShowcaseAdminList);

// ---------- Admin: add/edit form ----------
function resetShowcaseForm(){
  $("scRecordId").value = "";
  $("showcaseForm").reset();
  $("scDisplayOrder").value = "0";
  showcaseLogoDataPending = "";
  renderShowcaseLogoPreview();
  setFormMsg($("scLogoMsg"), "", "");
  setFormMsg($("scFormMsg"), "", "");
}

function renderShowcaseLogoPreview(){
  const wrap = $("scLogoPreviewWrap");
  if(!wrap) return;
  wrap.innerHTML = showcaseLogoDataPending
    ? `<img class="showcase-logo-preview" src="${showcaseLogoDataPending}" alt="Logo preview" />`
    : `<div class="showcase-logo-preview-fallback" id="scLogoPreviewFallback">No logo</div>`;
  $("scLogoRemoveBtn")?.classList.toggle("hidden", !showcaseLogoDataPending);
}

function openShowcaseForm(recordId){
  resetShowcaseForm();
  if(recordId){
    const rec = showcaseAdminRecords.find(x=> x.id === recordId);
    if(!rec) return;
    $("scFormTitle").textContent = "Edit Partner / Mentor";
    $("scRecordId").value = rec.id;
    $("scName").value = rec.name || "";
    $("scType").value = rec.type || "Partner";
    $("scWebsite").value = rec.website || "";
    $("scDescription").value = rec.description || "";
    $("scPublicName").value = rec.publicName || "";
    $("scPublicCategory").value = rec.publicCategory || "";
    $("scDisplayOrder").value = Number.isFinite(rec.displayOrder) ? rec.displayOrder : 0;
    $("scFeatured").checked = rec.featured === true;
    $("scPublished").checked = rec.published === true;
    $("scStartDate").value = rec.startDate || "";
    $("scEndDate").value = rec.endDate || "";
    showcaseLogoDataPending = rec.logo || "";
    renderShowcaseLogoPreview();
  } else {
    $("scFormTitle").textContent = "Add Partner / Mentor";
  }
  $("showcaseFormOverlay").classList.remove("hidden");
}

$("scAddBtn")?.addEventListener("click", ()=> openShowcaseForm(null));
$("scCloseFormBtn")?.addEventListener("click", ()=> $("showcaseFormOverlay").classList.add("hidden"));
$("showcaseFormOverlay")?.addEventListener("click", (e)=>{
  if(e.target.id === "showcaseFormOverlay") $("showcaseFormOverlay").classList.add("hidden");
});

$("scLogoUploadBtn")?.addEventListener("click", ()=> $("scLogoFileInput").click());
$("scLogoRemoveBtn")?.addEventListener("click", ()=>{
  showcaseLogoDataPending = "";
  $("scLogoFileInput").value = "";
  renderShowcaseLogoPreview();
});
$("scLogoFileInput")?.addEventListener("change", async ()=>{
  const file = $("scLogoFileInput").files[0];
  if(!file) return;
  const allowed = ["image/png","image/jpeg","image/jpg","image/webp"];
  if(!allowed.includes(file.type)){
    setFormMsg($("scLogoMsg"), "Please choose a PNG, JPG or WEBP image.", "error");
    $("scLogoFileInput").value = "";
    return;
  }
  setFormMsg($("scLogoMsg"), "Processing image…", "info");
  try{
    const compressed = await compressImageFile(file, MAX_SHOWCASE_LOGO_BYTES);
    showcaseLogoDataPending = compressed;
    renderShowcaseLogoPreview();
    setFormMsg($("scLogoMsg"), "Logo ready.", "success");
  }catch(err){
    setFormMsg($("scLogoMsg"), "Could not process that image — try a smaller file.", "error");
  }finally{
    $("scLogoFileInput").value = "";
  }
});

$("showcaseForm")?.addEventListener("submit", async (e)=>{
  e.preventDefault();
  const btn = $("scSaveBtn");
  setFormMsg($("scFormMsg"), "", "");

  const name = $("scName").value.trim();
  if(!name){ setFormMsg($("scFormMsg"), "Name is required.", "error"); return; }
  if(!showcaseLogoDataPending){ setFormMsg($("scFormMsg"), "A logo is required.", "error"); return; }
  const type = $("scType").value;
  if(!SHOWCASE_TYPES.includes(type)){ setFormMsg($("scFormMsg"), "Choose a relationship type.", "error"); return; }

  const rawWebsite = $("scWebsite").value.trim();
  let website = "";
  if(rawWebsite){
    website = safeExternalUrl(rawWebsite);
    if(!website){ setFormMsg($("scFormMsg"), "That website address doesn't look valid.", "error"); return; }
  }

  const displayOrderNum = Number($("scDisplayOrder").value);
  const recordId = $("scRecordId").value;

  const payload = {
    name,
    logo: showcaseLogoDataPending,
    type,
    description: $("scDescription").value.trim().slice(0, 400),
    website,
    publicName: $("scPublicName").value.trim() || name,
    publicCategory: $("scPublicCategory").value.trim() || type,
    featured: $("scFeatured").checked === true,
    published: $("scPublished").checked === true,
    displayOrder: Number.isFinite(displayOrderNum) ? displayOrderNum : 0,
    startDate: $("scStartDate").value || null,
    endDate: $("scEndDate").value || null,
    updatedAt: serverTimestamp(),
    updatedBy: currentUser?.uid || null
  };

  btn.disabled = true; btn.textContent = "Saving…";
  try{
    if(recordId){
      await updateDoc(doc(db, "organizationShowcase", recordId), payload);
      toast("Partner updated successfully.");
    } else {
      await addDoc(collection(db, "organizationShowcase"), {
        ...payload,
        createdAt: serverTimestamp(),
        createdBy: currentUser?.uid || null
      });
      toast("Partner added successfully.");
    }
    $("showcaseFormOverlay").classList.add("hidden");
    resetShowcaseForm();
  }catch(err){
    console.error(err);
    setFormMsg($("scFormMsg"), describeSaveError(err, "partner record"), "error");
  }finally{
    btn.disabled = false; btn.textContent = "Save";
  }
});

// ---------- Public showcase ----------
async function loadPublicShowcase(){
  const wrap = $("showcaseContent");
  if(!wrap) return;
  try{
    // Deliberately a single where() with no orderBy() here — combining an
    // equality filter (published==true) with orderBy() on a different field
    // (displayOrder) requires a Firestore composite index that doesn't exist
    // by default, and the query throws until one is manually created in the
    // Firebase console. Sorting client-side instead avoids that dependency
    // entirely, so newly-published partners show up with zero extra setup.
    const q = query(
      collection(db, "organizationShowcase"),
      where("published","==",true)
    );
    const snap = await getDocs(q);
    const records = [];
    snap.forEach(d=> records.push({ id:d.id, ...d.data() }));
    records.sort((a,b)=> (Number.isFinite(a.displayOrder)?a.displayOrder:0) - (Number.isFinite(b.displayOrder)?b.displayOrder:0));
    renderPublicShowcase(records);
  }catch(err){
    console.error(err);
    wrap.innerHTML = `<div class="empty-state">Couldn't load partners right now — please refresh the page.</div>`;
  }
}

function showcaseCardHtml(r){
  const publicName = r.publicName || r.name || "";
  const category = r.publicCategory || r.type || "";
  const logoHtml = r.logo
    ? `<img class="showcase-logo" src="${r.logo}" alt="${escapeHtml(publicName)} logo" />`
    : `<div class="showcase-logo-fallback">${escapeHtml((publicName||"?").slice(0,1).toUpperCase())}</div>`;
  const websiteHtml = r.website
    ? `<a class="sc-link" href="${r.website}" target="_blank" rel="noopener noreferrer">Visit Website</a>`
    : "";
  return `
    <div class="showcase-card">
      ${logoHtml}
      <div class="sc-name">${escapeHtml(publicName)}</div>
      ${category ? `<div class="sc-category">${escapeHtml(category)}</div>` : ""}
      ${r.description ? `<div class="sc-desc">${escapeHtml(r.description)}</div>` : ""}
      ${websiteHtml}
    </div>`;
}

function renderPublicShowcase(records){
  const wrap = $("showcaseContent");
  if(!wrap) return;

  if(records.length === 0){
    wrap.innerHTML = `
      <div class="showcase-empty">
        <h3 style="margin:0 0 8px; font-family:'Fraunces',serif;">Partner With Us</h3>
        <p>Invoice X Pro is open to meaningful partnerships, mentorship, technology collaboration and ecosystem support.</p>
        <a class="pm-action primary" href="mailto:invoicexpro3@gmail.com?subject=Invoice%20X%20Pro%20Partnership%20%2F%20Mentorship%20Opportunity" style="display:inline-flex;">Become a Partner</a>
      </div>`;
    return;
  }

  let html = "";

  const featuredRecords = records.filter(r=> r.featured === true);
  if(featuredRecords.length){
    html += `
      <div class="showcase-category featured">
        <h3>Featured Partners &amp; Mentors</h3>
        <div class="showcase-grid">${featuredRecords.map(showcaseCardHtml).join("")}</div>
      </div>`;
  }

  for(const type of SHOWCASE_TYPES){
    const group = records.filter(r=> (r.type || "Other") === type);
    if(!group.length) continue;
    html += `
      <div class="showcase-category">
        <h3>${escapeHtml(SHOWCASE_SECTION_LABELS[type] || type)}</h3>
        <div class="showcase-grid">${group.map(showcaseCardHtml).join("")}</div>
      </div>`;
  }

  wrap.innerHTML = html;
}

// Public read — no auth required, matches the world-readable certificate
// verification / announcements pattern already used elsewhere in this app.
loadPublicShowcase();


/* ================= INVOICE X PRO TEAM ENGINE =================
   Additive module. Collections:
   teamOpportunities, teamApplications, teamMembers, teamReferrals,
   teamPaymentProofs, teamPayouts, teamAuditLogs, teamSettings.
*/
const IXP_TEAM={commissionDefault:50, paymentCutoffDay:24, country:"Nigeria", adminWhatsApp:"09041498427", version:"1.0.0"};
let ixpTeamCache={opps:[],apps:[],members:[],referrals:[],proofs:[],payouts:[]};
let ixpTeamUnsubs=[];
const ixpTeamEl=id=>document.getElementById(id);
const ixpTeamEsc=s=>escapeHtml(s==null?"":String(s));
const ixpTeamSlug=s=>(String(s||"").toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"")||"opportunity");
const ixpTeamNow=()=>new Date();
function ixpTeamWaNumber(raw){const digits=String(raw||"").replace(/[^0-9]/g,"");return digits.startsWith("0")?"234"+digits.slice(1):digits;}
function ixpTeamLastDayOfMonth(y,m){return new Date(y,m+1,0).getDate()}
function ixpTeamPayoutWindow(d=new Date()){
  const y=d.getFullYear(),m=d.getMonth(),lastDay=ixpTeamLastDayOfMonth(y,m),start=lastDay-6;
  return {year:y,month:m,lastDay,start,inWindow:d.getDate()>=start,label:new Date(y,m,1).toLocaleString("en-US",{month:"long",year:"numeric"}),monthKey:y+"-"+String(m+1).padStart(2,"0")};
}
// Representative commission payout — reuses the same last-7-days-of-month
// window and deterministic per-month payout ID pattern as the Team payroll,
// but writes to repPayouts and clears the rep's own `wallet` field, since the
// existing Representative referral system stores its running balance there.
async function ixpAdminPayRep(rep){
  if(!rep){ toast("Representative not found."); return; }
  const win=ixpTeamPayoutWindow();
  const wallet=Number(rep.wallet)||0;
  const body='<div class="ixpt-detail-list">'+
    '<div class="ixpt-detail"><b>Representative</b><br>'+ixpTeamEsc(rep.fullName||rep.email)+'</div>'+
    '<div class="ixpt-detail"><b>Wallet balance due</b><br>₦'+wallet.toLocaleString()+'</div>'+
    '<div class="ixpt-detail"><b>Bank name</b><br>'+ixpTeamEsc(rep.bankName||"Not provided yet")+'</div>'+
    '<div class="ixpt-detail"><b>Account name</b><br>'+ixpTeamEsc(rep.accountName||"Not provided yet")+'</div>'+
    '<div class="ixpt-detail"><b>Account number</b><br>'+ixpTeamEsc(rep.accountNumber||"Not provided yet")+'</div>'+
    '</div>'+
    (win.inWindow
      ?'<div class="ixpt-msg ok">You are inside the payout window: day '+win.start+'–'+win.lastDay+' of '+win.label+'. Payouts are due now.</div>'
      :'<div class="ixpt-msg">Payout window for '+win.label+' opens on day '+win.start+' (the final 7 calendar days of the month).</div>')+
    '<div class="ixpt-actions">'+
    (wallet<=0?'<div class="ixpt-empty">Nothing owed — this representative has no referred client with a verified payment yet.</div>'
      :'<button class="ixpt-btn primary" id="ixptPayRepConfirm">Mark ₦'+wallet.toLocaleString()+' as paid</button>')+
    '</div><div id="ixptPayRepMsg"></div>';
  ixpTeamOpen("Pay representative commission",body);
  if(ixpTeamEl("ixptPayRepConfirm")) ixpTeamEl("ixptPayRepConfirm").onclick=async()=>{
    const msg=ixpTeamEl("ixptPayRepMsg");msg.innerHTML="Recording payout…";
    try{
      const repRef=doc(db,"users",rep.id);
      const payoutRef=doc(db,"repPayouts",rep.id+"_"+win.monthKey);
      const amountPaid=await runTransaction(db, async(tx)=>{
        const repSnap=await tx.get(repRef);
        const current=Number(repSnap.data()?.wallet)||0;
        if(current<=0) return 0;
        const existing=await tx.get(payoutRef);
        const alreadyRecorded=existing.exists()?Number(existing.data().amount||0):0;
        tx.set(payoutRef,{
          repId:rep.id,repName:rep.fullName||rep.email||"",amount:alreadyRecorded+current,
          currency:"NGN",month:win.month+1,year:win.year,method:"BANK TRANSFER",
          bankName:repSnap.data()?.bankName||"",accountName:repSnap.data()?.accountName||"",accountNumber:repSnap.data()?.accountNumber||"",
          status:"paid",paidAt:serverTimestamp(),processedBy:currentUser?.uid||"admin",updatedAt:serverTimestamp()
        },{merge:true});
        tx.update(repRef,{wallet:0});
        return current;
      });
      if(amountPaid<=0){ msg.innerHTML=ixpTeamMsg("Nothing to pay — balance already cleared.","err"); return; }
      sendNotification(rep.id,"💸 Commission paid","₦"+amountPaid.toLocaleString()+" has been sent to your bank account for "+win.label+".","rep-payout-paid");
      toast("₦"+amountPaid.toLocaleString()+" marked as paid to "+(rep.fullName||rep.email)+".");
      ixpTeamClose();
    }catch(err){ msg.innerHTML=ixpTeamMsg(err.message||"Could not record payout","err"); }
  };
}
function ixpTeamDate(v){try{if(!v)return "—"; if(v.toDate)return v.toDate().toLocaleDateString(); return new Date(v).toLocaleDateString();}catch(e){return "—"}}
function ixpTeamToast(m){try{toast(m)}catch(e){alert(m)}}
function ixpTeamMsg(text,type="ok"){return '<div class="ixpt-msg '+type+'">'+ixpTeamEsc(text)+'</div>'}
function ixpTeamPublicUrl(slug,ref,code){let u=location.origin+location.pathname+"?team="+encodeURIComponent(slug||"");if(ref)u+="&ref="+encodeURIComponent(ref);if(code)u+="&rc="+encodeURIComponent(code);return u}
function ixpTeamClose(){ixpTeamEl("ixpTeamModal").classList.add("hidden")}
ixpTeamEl("ixptModalClose").addEventListener("click",ixpTeamClose);
ixpTeamEl("ixpTeamModal").addEventListener("click",e=>{if(e.target.id==="ixpTeamModal")ixpTeamClose()});
function ixpTeamOpen(title,body){ixpTeamEl("ixptModalBody").innerHTML='<div class="ixpt-kicker">Invoice X Pro Team</div><h2>'+ixpTeamEsc(title)+'</h2>'+body;ixpTeamEl("ixpTeamModal").classList.remove("hidden")}
function ixpTeamRole(){return currentUserDoc?.role||null}
function ixpTeamIsAdmin(){return ixpTeamRole()==="admin"}
function ixpTeamMember(){return ixpTeamCache.members.find(m=>m.uid===currentUser?.uid)||null}
async function ixpTeamLog(action,entityId,details={}){try{await addDoc(collection(db,"teamAuditLogs"),{action,entityId,details,actorUid:currentUser?.uid||null,actorRole:ixpTeamRole(),createdAt:serverTimestamp()})}catch(e){console.warn("Team audit",e)}}
function ixpTeamOpportunityStatus(o){
  const now=Date.now(), open=o.status!=="closed"&&o.status!=="paused"&&(o.openAt?.toDate?o.openAt.toDate().getTime():new Date(o.openAt||0).getTime())<=now;
  const deadline=o.closeAt?.toDate?o.closeAt.toDate().getTime():new Date(o.closeAt||0).getTime();
  if(deadline&&deadline<now)return "closed"; if(!open)return o.status||"draft"; return "open";
}
function ixpTeamCanApply(o,profile){
  if(ixpTeamOpportunityStatus(o)!=="open")return "This opportunity is not currently open.";
  if(o.maxApplicants && Number(o.applicantCount||0)>=Number(o.maxApplicants))return "Applications are currently full.";
  if(o.maxSelected && Number(o.selectedCount||0)>=Number(o.maxSelected))return "All available positions have been filled.";
  // Country/age are only checked here when we already have real data for the person
  // (e.g. an existing profile). Anonymous visitors haven't filled the form yet, so
  // those two are (re)checked at submit time instead — never used to pre-block anyone.
  if(profile && profile.age){
    if(o.minAge && Number(profile.age)<Number(o.minAge))return "You do not meet the minimum age for this opportunity.";
    if(o.maxAge && Number(profile.age)>Number(o.maxAge))return "You do not meet the maximum age for this opportunity.";
  }
  if(profile && profile.country && o.country && o.country!=="Any" && o.country!==profile.country)return "This opportunity is restricted to "+o.country+".";
  return "";
}
function ixpTeamValidateSubmission(o,data){
  if(o.minAge && Number(data.age)<Number(o.minAge))return "You do not meet the minimum age for this opportunity.";
  if(o.maxAge && Number(data.age)>Number(o.maxAge))return "You do not meet the maximum age for this opportunity.";
  if(o.country && o.country!=="Any" && o.country!==data.country)return "This opportunity is restricted to "+o.country+".";
  return "";
}
function ixpTeamOpportunityCard(o){
 const status=ixpTeamOpportunityStatus(o), slots=o.maxSelected?Math.max(0,Number(o.maxSelected)-Number(o.selectedCount||0)):null;
 return '<article class="ixpt-card"><div class="ixpt-meta"><span class="ixpt-pill '+(status==="open"?'live':'full')+'">'+ixpTeamEsc(status.toUpperCase())+'</span>'+(slots!==null?'<span class="ixpt-pill">'+slots+' slot'+(slots===1?'':'s')+' left</span>':'')+'</div><h3>'+ixpTeamEsc(o.title)+'</h3><p style="color:rgba(15,26,46,.62);line-height:1.55;font-size:13px;min-height:58px">'+ixpTeamEsc(o.shortDescription||o.description||"")+'</p><div class="ixpt-meta"><span>📍 '+ixpTeamEsc(o.country||"Nigeria")+'</span><span>💰 '+ixpTeamEsc(o.paymentSummary||"See role details")+'</span></div><div class="ixpt-actions"><button class="ixpt-btn primary" data-team-view="'+ixpTeamEsc(o.slug)+'">View opportunity</button><button class="ixpt-btn ghost" data-team-copy="'+ixpTeamEsc(o.slug)+'">Copy link</button></div></article>';
}
async function ixpTeamLoadPublic(slug=""){
 const list=ixpTeamEl("ixptOpportunityList");list.innerHTML='<div class="ixpt-empty">Loading opportunities…</div>';
 try{
   const snap=await getDocs(query(collection(db,"teamOpportunities"),where("published","==",true),where("status","in",["open","paused","closed"])));
   ixpTeamCache.opps=[];snap.forEach(d=>ixpTeamCache.opps.push({id:d.id,...d.data()}));
   ixpTeamCache.opps.sort((a,b)=>(a.displayOrder||999)-(b.displayOrder||999));
   if(slug){const o=ixpTeamCache.opps.find(x=>x.slug===slug);if(o) return ixpTeamOpenOpportunity(o,false);}
   const visible=ixpTeamCache.opps.filter(o=>o.published!==false);
   list.innerHTML=visible.length?visible.map(ixpTeamOpportunityCard).join(""):'<div class="ixpt-empty">No opportunities are open right now. Please check again later.</div>';
   list.querySelectorAll("[data-team-view]").forEach(b=>b.addEventListener("click",()=>{const o=ixpTeamCache.opps.find(x=>x.slug===b.dataset.teamView);if(o)ixpTeamOpenOpportunity(o,false)}));
   list.querySelectorAll("[data-team-copy]").forEach(b=>b.addEventListener("click",async()=>{await navigator.clipboard?.writeText(ixpTeamPublicUrl(b.dataset.teamCopy));ixpTeamToast("Opportunity link copied.")}));
 }catch(e){list.innerHTML=ixpTeamMsg("Could not load opportunities: "+(e.message||e),"err")}
}
function ixpTeamProfile(){return {fullName:currentUserDoc?.fullName||currentUser?.displayName||"",username:currentUserDoc?.username||"",email:currentUser?.email||currentUserDoc?.email||"",phone:currentUserDoc?.phone||"",whatsapp:currentUserDoc?.whatsapp||currentUserDoc?.phone||"",country:currentUserDoc?.country||"Nigeria",state:currentUserDoc?.state||"",city:currentUserDoc?.city||"",age:currentUserDoc?.age||"",gender:currentUserDoc?.gender||"",skills:currentUserDoc?.skills||"",experience:currentUserDoc?.experience||"",socialMedia:currentUserDoc?.socialMedia||"",linkedin:currentUserDoc?.linkedin||""}}
function ixpTeamApplicationForm(o){
  const prof=typeof ixpTeamProfile==='function'?ixpTeamProfile():{};
  const q=(o.applicationQuestions||[]).map((x,i)=>{
    const lbl='<label>'+ixpTeamEsc(x.label||('Question '+(i+1)))+(x.required!==false?' *':'')+'</label>';
    const req=x.required!==false?'required':'';
    const type=x.type||'long';
    let control='';
    if(type==='short') control='<input type="text" data-custom-q="'+i+'" '+req+'>';
    else if(type==='number') control='<input type="number" data-custom-q="'+i+'" '+req+'>';
    else if(type==='yesno') control='<select data-custom-q="'+i+'" '+req+'><option value="">Select…</option><option value="Yes">Yes</option><option value="No">No</option></select>';
    else if(type==='select') control='<select data-custom-q="'+i+'" '+req+'><option value="">Select…</option>'+(x.options||[]).map(o2=>'<option value="'+ixpTeamEsc(o2)+'">'+ixpTeamEsc(o2)+'</option>').join("")+'</select>';
    else if(type==='multi') control='<div class="ixpt-checkgroup">'+(x.options||[]).map((o2,oi)=>'<label style="display:inline-flex;align-items:center;gap:4px;margin:2px 8px 2px 0;font-weight:400"><input type="checkbox" data-custom-q="'+i+'" data-custom-q-multi="1" value="'+ixpTeamEsc(o2)+'"> '+ixpTeamEsc(o2)+'</label>').join("")+'</div>';
    else control='<textarea data-custom-q="'+i+'" rows="3" '+req+'></textarea>';
    return '<div class="ixpt-field">'+lbl+control+'</div>';
  }).join("");
  const isKnown=!!(currentUser && prof.email);
  const blockedRole=currentUserDoc?.role==="client"?"Client":currentUserDoc?.role==="admin"?"Admin":currentUserDoc?.role==="rep"?"Representative":null;
  if(blockedRole==="Client"){
    return '<div class="ixpt-msg err">Team applications are separate from Client accounts. This email is already registered as an Invoice X Pro Client account. You cannot apply for a Team position using an existing Client account.</div>';
  }
  if(blockedRole){
    return '<div class="ixpt-msg err">This account is registered as an Invoice X Pro '+blockedRole+' account. Team applications require a separate Team account — please use a different email to apply.</div>';
  }
  const field=(l,k,type='text',req=true,extra='')=>'<div class="ixpt-field"><label>'+l+(req?' *':'')+'</label><input name="'+k+'" type="'+type+'" value="'+ixpTeamEsc(prof[k]||'')+'" '+(req?'required':'')+' '+extra+'></div>';
  return '<form id="ixptApplyForm" class="ixpt-form">'+
    '<div class="ixpt-alert">'+(isKnown?'You are already signed in with a Team account, so we will use it for this application.':'<b>Create your Invoice X Pro Team login here.</b><br>Your Team account is separate from an Invoice X Pro Client account. You will not need to sign up again if you are selected — use the same email and password to log in to your Team dashboard.')+'</div>'+
    '<div class="ixpt-two">'+
    field('Full name','fullName')+
    field('Username','username')+
    field('Email','email','email',true,isKnown?'readonly':'autocomplete="username"')+
    (isKnown?'':field('Password','password','password',true,'minlength="6" autocomplete="new-password"'))+
    (isKnown?'':field('Confirm password','confirmPassword','password',true,'minlength="6" autocomplete="new-password"'))+
    field('Phone number','phone','tel')+
    field('WhatsApp number','whatsapp','tel')+
    field('Country','country','text',true,'')+
    field('State','state')+
    field('City','city')+
    field('Age','age','number',true,'min="1" max="120"')+
    field('Gender','gender')+
    field('Skills','skills')+
    field('Experience','experience')+
    field('Social media','socialMedia','text',false)+
    field('LinkedIn (optional)','linkedin','url',false)
    +'</div>'+
    '<div class="ixpt-field"><label>Short introduction *</label><textarea name="introduction" rows="3" required></textarea></div>'+
    '<div class="ixpt-field"><label>Why do you want this role? *</label><textarea name="whyRole" rows="3" required></textarea></div>'+
    '<div class="ixpt-field"><label>References *</label><textarea name="references" rows="3" required></textarea></div>'+
    '<div class="ixpt-field"><label>Applicant photograph *</label><input name="recruitmentPhoto" type="file" accept="image/jpeg,image/png,image/webp" required><small>Use a clear recent head-and-shoulders photograph. Maximum 5 MB before compression.</small></div>'+q+
    '<div class="ixpt-alert">Bank details are collected only after you are selected as a Team Member — not during application.</div>'+
    '<label style="font-size:12px;display:block;margin:10px 0"><input type="checkbox" required> I confirm that the information is accurate and I agree to the rules of this opportunity.</label>'+
    '<button class="ixpt-btn primary" type="submit" id="ixptSubmitApplicationBtn">'+(isKnown?'Submit application':'Create account & submit application')+'</button>'+
    '<div id="ixptApplyMsg"></div></form>';
}
function ixpTeamOpenOpportunity(o,admin=false){
  const status=ixpTeamOpportunityStatus(o), link=ixpTeamPublicUrl(o.slug);
  let body='<div class="ixpt-meta"><span class="ixpt-pill">'+ixpTeamEsc(o.roleType||"Opportunity")+'</span><span class="ixpt-pill">'+ixpTeamEsc(status)+'</span></div>'+
    '<h2>'+ixpTeamEsc(o.title)+'</h2><p class="ixpt-sub">'+ixpTeamEsc(o.description||o.shortDescription||"")+'</p>'+
    '<div class="ixpt-detail-list"><div class="ixpt-detail"><b>Location</b><br>'+ixpTeamEsc(o.country||"Nigeria")+'</div>'+
    '<div class="ixpt-detail"><b>Slots</b><br>'+ixpTeamEsc(o.maxSelected||"Custom")+'</div>'+
    '<div class="ixpt-detail"><b>Payment</b><br>'+ixpTeamEsc(o.paymentSummary||"See terms")+'</div>'+
    '<div class="ixpt-detail"><b>Age</b><br>'+ixpTeamEsc((o.minAge||"Any")+" – "+(o.maxAge||"Any"))+'</div></div>'+
    '<div class="ixpt-section"><h3>Responsibilities</h3><p style="white-space:pre-line;line-height:1.7;font-size:13px">'+ixpTeamEsc(o.responsibilities||"Not specified")+'</p></div>'+
    '<div class="ixpt-section"><h3>Requirements & restrictions</h3><p style="white-space:pre-line;line-height:1.7;font-size:13px">'+ixpTeamEsc(o.requirements||"Not specified")+'</p></div>'+
    '<div class="ixpt-section"><h3>Payment rules</h3><p style="white-space:pre-line;line-height:1.7;font-size:13px">'+ixpTeamEsc(o.paymentRules||o.paymentSummary||"See role terms")+'</p></div>'+
    '<div class="ixpt-section"><h3>Referral rules</h3><p style="white-space:pre-line;line-height:1.7;font-size:13px">'+ixpTeamEsc(o.referralRules||"Commission is earned only on eligible verified client payments.")+'</p></div>'+
    '<div class="ixpt-section"><h3>Code of conduct</h3><p style="white-space:pre-line;line-height:1.7;font-size:13px">'+ixpTeamEsc(o.codeOfConduct||"Act professionally, provide truthful information and follow Invoice X Pro policies.")+'</p></div>'+
    '<div class="ixpt-section"><h3>Opportunity link</h3><div class="ixpt-copy">'+ixpTeamEsc(link)+'</div></div>';
  if(!admin){
    // Anyone can start an application — logged in or not. Only capacity/status block it here;
    // age/country are validated against the real form data at submit time.
    const clientBlocked=currentUserDoc?.role==="client";
    const otherRoleBlocked=currentUserDoc?.role==="admin"||currentUserDoc?.role==="rep";
    const reason=clientBlocked?"":otherRoleBlocked?"":ixpTeamCanApply(o,currentUser?ixpTeamProfile():null);
    if(clientBlocked){
      body+='<div class="ixpt-actions"><div class="ixpt-msg err">Team applications are separate from Client accounts. This email is already registered as an Invoice X Pro Client account. You cannot apply for a Team position using an existing Client account.</div></div>';
    }else if(otherRoleBlocked){
      body+='<div class="ixpt-actions"><div class="ixpt-msg err">This account is registered as an Invoice X Pro '+(currentUserDoc.role==="admin"?"Admin":"Representative")+' account. Team applications require a separate Team account.</div></div>';
    }else{
      body+='<div class="ixpt-actions">'+(reason?'<div class="ixpt-msg err">'+ixpTeamEsc(reason)+'</div>':'<button class="ixpt-btn alt" id="ixptStartApply">Apply for this opportunity</button>')+'</div>';
    }
  }
  ixpTeamOpen(o.title,body);
  if(ixpTeamEl("ixptStartApply")) ixpTeamEl("ixptStartApply").onclick=()=>{
    ixpTeamEl("ixptModalBody").innerHTML='<div class="ixpt-kicker">Application</div><h2>'+ixpTeamEsc(o.title)+'</h2>'+ixpTeamApplicationForm(o);
    const formEl=ixpTeamEl("ixptApplyForm");
    if(formEl) formEl.addEventListener("submit",e=>ixpTeamSubmitApplication(e,o));
  };
}
async function ixpTeamSubmitApplication(e,o){
  e.preventDefault();
  const f=e.target,msg=ixpTeamEl("ixptApplyMsg"),btn=ixpTeamEl("ixptSubmitApplicationBtn");
  if(btn) btn.disabled=true;
  msg.innerHTML=currentUser?"Submitting…":"Creating your account and submitting application…";
  try{
    if(currentUser && (currentUserDoc?.role==="client"||currentUserDoc?.role==="admin"||currentUserDoc?.role==="rep")){
      throw new Error(currentUserDoc.role==="client"
        ?"Team applications are separate from Client accounts. This email is already registered as an Invoice X Pro Client account. You cannot apply for a Team position using an existing Client account."
        :"This account is registered as an Invoice X Pro "+(currentUserDoc.role==="admin"?"Admin":"Representative")+" account. Team applications require a separate Team account.");
    }
    const fd=new FormData(f),data={};
    for(const [k,v] of fd.entries()) data[k]=String(v).trim();

    const ageCountryIssue=ixpTeamValidateSubmission(o,data);
    if(ageCountryIssue) throw new Error(ageCountryIssue);

    let rawPassword=null;
    if(!currentUser){
      if(data.password!==data.confirmPassword) throw new Error("Passwords do not match.");
      if(data.password.length<6) throw new Error("Password must be at least 6 characters.");
      rawPassword=data.password;
    }
    delete data.confirmPassword;delete data.password;

    const custom={};
    f.querySelectorAll("[data-custom-q]").forEach(x=>{
      const idx=x.dataset.customQ;
      if(x.dataset.customQMulti){ if(!x.checked) return; custom[idx]=custom[idx]?custom[idx]+", "+x.value:x.value; }
      else custom[idx]=(x.value||"").trim();
    });

    const attribution=teamAttr();
    let uid=currentUser?.uid||null;

    // If the applicant is not logged in, create (or sign into) their Firebase Auth account here.
    if(!uid){
      try{
        const cred=await createUserWithEmailAndPassword(auth,data.email,rawPassword);
        uid=cred.user.uid;
      }catch(authErr){
        if(authErr?.code==="auth/email-already-in-use"){
          // Do NOT blindly continue: sign in only to verify identity, then check the
          // resulting role before allowing anything to be written under this account.
          let cred;
          try{
            cred=await signInWithEmailAndPassword(auth,data.email,rawPassword);
          }catch(signInErr){
            if(signInErr?.code==="auth/wrong-password" || signInErr?.code==="auth/invalid-credential"){
              throw new Error("An account with this email already exists but the password doesn't match. If this is your existing account, use the correct password or reset it from Team Member Login. Team applications cannot be created from an existing Client account.");
            }
            throw signInErr;
          }
          const existingSnap=await getDoc(doc(db,"users",cred.user.uid));
          const existingRole=existingSnap.exists()?existingSnap.data().role:null;
          if(existingRole==="client"){
            await signOut(auth);
            throw new Error("Team applications are separate from Client accounts. This email is already registered as an Invoice X Pro Client account. You cannot apply for a Team position using an existing Client account.");
          }
          if(existingRole==="admin" || existingRole==="rep"){
            await signOut(auth);
            throw new Error("This email is already registered as an Invoice X Pro "+(existingRole==="admin"?"Admin":"Representative")+" account. Team applications require a separate account.");
          }
          // teamApplicant / teamMember / no role yet -> safe to resume as this account.
          uid=cred.user.uid;
        }else if(authErr?.code==="auth/weak-password"){
          throw new Error("Please choose a stronger password (at least 6 characters).");
        }else if(authErr?.code==="auth/invalid-email"){
          throw new Error("Please enter a valid email address.");
        }else if(authErr?.code==="auth/wrong-password" || authErr?.code==="auth/invalid-credential"){
          throw new Error("An account with this email already exists but the password doesn't match. Please use the correct password or reset it from Team Member Login.");
        }else if(authErr?.code==="auth/network-request-failed"){
          throw new Error("Network error — please check your connection and try again.");
        }else if(authErr?.code==="auth/too-many-requests"){
          throw new Error("Too many attempts. Please wait a moment and try again.");
        }else throw authErr;
      }
    }

    // Password is never written to Firestore — Firebase Authentication owns it.
    const userPayload={
      fullName:data.fullName,username:data.username,email:data.email,phone:data.phone,whatsapp:data.whatsapp,
      country:data.country||"Nigeria",state:data.state,city:data.city,age:Number(data.age)||null,gender:data.gender,
      skills:data.skills,experience:data.experience,socialMedia:data.socialMedia,linkedin:data.linkedin,
      role:(currentUserDoc?.role && currentUserDoc.role!=="teamApplicant" ? currentUserDoc.role : "teamApplicant"),
      teamApplicationStatus:"pending",updatedAt:serverTimestamp()
    };
    const existingUser=await getDoc(doc(db,"users",uid));
    if(!existingUser.exists()){
      await setDoc(doc(db,"users",uid),{...userPayload,createdAt:serverTimestamp()},{merge:true});
    }else{
      const old=existingUser.data()||{};
      // Never touch an existing Admin/Rep/Client profile document — those roles have their
      // own protected self-update rules, and the full profile is already on the application.
      if(!old.role || old.role==="teamApplicant" || old.role==="teamMember"){
        await setDoc(doc(db,"users",uid),{...userPayload,role:old.role||userPayload.role,updatedAt:serverTimestamp()},{merge:true});
      }
    }

    const existing=await getDocs(query(collection(db,"teamApplications"),where("opportunityId","==",o.id),where("applicantUid","==",uid),limit(1)));
    if(!existing.empty){
      msg.innerHTML=ixpTeamMsg("You have already applied for this opportunity.","err");
      if(btn) btn.disabled=false;
      return;
    }
    // Photograph is stored in a private Google Drive folder through the Apps Script endpoint.
    // It is never written as base64 into Firestore.
    const photoInput=f.querySelector('input[name="recruitmentPhoto"]');
    const photoFile=photoInput?.files?.[0];
    if(!photoFile) throw new Error('Please upload your applicant photograph.');
    delete data.recruitmentPhoto;
    const photoRecord=await window.ixpRecruitmentUploadPhoto(uid,photoFile);
    const application={
      opportunityId:o.id,opportunitySlug:o.slug,opportunityTitle:o.title,applicantUid:uid,applicantEmail:data.email,
      profile:{...data,photoFileId:photoRecord.fileId,photoUploadedAt:new Date().toISOString()},customAnswers:custom,status:"pending",country:data.country||"Nigeria",
      termsAccepted:true,termsAcceptedAt:serverTimestamp(),
      referralMemberUid:(attribution?.teamSlug===o.slug?attribution.memberUid:null),
      createdAt:serverTimestamp(),updatedAt:serverTimestamp()
    };
    const appRef=await addDoc(collection(db,"teamApplications"),application);
    try{await updateDoc(doc(db,"teamOpportunities",o.id),{applicantCount:(Number(o.applicantCount)||0)+1});}catch(_){/* cosmetic counter; never block a saved application */}
    try{await addDoc(collection(db,"notifications"),{userId:"ADMIN_BROADCAST",title:"New Team application",body:data.fullName+" applied for "+o.title+".",createdAt:serverTimestamp(),read:false,type:"team-application"});}catch(_){ }
    try{await ixpTeamLog("application_submitted",o.id,{applicationId:appRef.id,title:o.title,applicantUid:uid});}catch(_){ }
    const reference=appRef.id.slice(-8).toUpperCase();
    msg.innerHTML='<div style="padding:16px;border:1px solid #b9dfca;border-radius:12px;background:#f1fbf5;color:#174d35"><h3 style="margin:0 0 8px">Application received successfully</h3><p><b>Reference:</b> '+ixpTeamEsc(reference)+'</p><p>What to do next:</p><ol style="padding-left:20px;line-height:1.7"><li>Keep your application reference safe.</li><li>Check the email address you supplied regularly, including your spam folder.</li><li>Respond promptly if the recruitment team requests more information or documents.</li><li>Do not make any payment unless an official Invoice X Pro communication clearly explains and verifies that a payment is required.</li></ol><p>Submitting an application does not mean you have been selected. We will contact you if you progress to another stage.</p><p>'+ (currentUser?'You can close this window or explore other opportunities.':'Your Invoice X Pro Team login has been created. If selected, use the same email and password to access your Team dashboard.') +'</p><button type="button" class="ixpt-btn primary" id="ixptApplicationDone">Continue</button></div>';
    if(btn) btn.disabled=false;
    const done=ixpTeamEl("ixptApplicationDone");if(done)done.onclick=ixpTeamClose;
  }catch(err){
    console.error(err);
    msg.innerHTML=ixpTeamMsg(err?.message||"Could not submit application.","err");
    if(btn) btn.disabled=false;
  }
}
function ixpTeamClientPanel(){return '<div class="ixpt-card"><div class="ixpt-kicker">Opportunities</div><h2>Invoice X Pro Team</h2><p class="ixpt-sub">Explore open roles, apply for more than one opportunity and track your applications.</p><div class="ixpt-actions"><button class="ixpt-btn primary" id="ixptOpenOpportunities">View opportunities</button></div></div>'}
async function ixpTeamLoadClient(){const root=ixpTeamEl("ixptClientTeam");if(ixpTeamRole()!=="client"){root.innerHTML="";return}root.innerHTML=ixpTeamClientPanel();ixpTeamEl("ixptOpenOpportunities").onclick=()=>ixpTeamShowPublic();}
let ixpTeamMemberCache=null;
window.addEventListener("ixp-agreement-signed",()=>{try{ixpTeamLoadMember()}catch(_){}});
async function ixpTeamLoadMember(){
  const root=ixpTeamEl("ixptMemberTeam");if(!root||!currentUser){if(root)root.innerHTML="";return;}
  try{
    if(currentUserDoc?.role === "admin"){ root.innerHTML = ""; return; }
    const uid=currentUser.uid;
    const mSnap=await getDoc(doc(db,"teamMembers",uid));
    const aSnap=await getDocs(query(collection(db,"teamApplications"),where("applicantUid","==",uid)));
    const rSnap=await getDocs(query(collection(db,"teamReferrals"),where("memberUid","==",uid)));
    const member=mSnap.exists()?{id:mSnap.id,...mSnap.data()}:null;
    const apps=[],refs=[];aSnap.forEach(d=>apps.push({id:d.id,...d.data()}));rSnap.forEach(d=>refs.push({id:d.id,...d.data()}));
    if(!member){
      const pending=apps.find(x=>x.status==="offer_pending")||apps.find(x=>["pending","shortlisted","under_review"].includes(x.status))||apps[apps.length-1];
      if(pending?.status==="offer_pending"){
        root.innerHTML='<div class="ixpt-card"><div class="ixpt-kicker">Recruitment offer</div><h2>Agreement awaiting your acceptance</h2><p class="ixpt-sub">Your application for '+ixpTeamEsc(pending.opportunityTitle||"Invoice X Pro Team")+' has reached the offer stage. Review and sign the agreement to continue.</p><button class="ixpt-btn primary" id="ixptReviewAgreement">Review agreement</button><div id="ixptAgreementStatus"></div></div>';
        ixpTeamEl("ixptReviewAgreement").onclick=()=>ixpRecruitmentShowTeamAgreement(pending);getDoc(doc(db,"teamAgreements",pending.id)).then(s=>{if(s.exists()&&s.data().accepted===true){ixpTeamEl("ixptReviewAgreement")?.remove();const st=ixpTeamEl("ixptAgreementStatus");if(st)st.innerHTML="<b>Agreement signed.</b> Awaiting Admin activation."}}).catch(e=>console.error("Agreement lookup failed:",e?.code||e?.message));
      }else{
        root.innerHTML='<div class="ixpt-card"><div class="ixpt-kicker">Application status</div><h2>'+(pending?.status==="rejected"?"Application not selected":"Pending Review")+'</h2><p class="ixpt-sub">Your application for '+ixpTeamEsc(pending?.opportunityTitle||currentUserDoc?.teamRole||"Invoice X Pro Team")+' is '+ixpTeamEsc(pending?.status||"being reviewed")+'.</p><div class="ixpt-detail-list"><div class="ixpt-detail"><b>Login account</b><br>Your email and password are already active. You do not need to sign up again.</div><div class="ixpt-detail"><b>Status</b><br>'+ixpTeamEsc(pending?.status||"pending")+'</div></div></div>';
      }
      return;
    }
    let leadCount=0;
    try{const lSnap=await getDocs(query(collection(db,"teamReferralLeads"),where("teamMemberUid","==",uid)));leadCount=lSnap.size;}catch(e){}
    ixpTeamMemberCache={member,apps,refs,leadCount,uid};
    ixpTeamRenderMemberTab("overview");
  }catch(e){root.innerHTML=ixpTeamMsg(e.message||"Could not load Team dashboard","err")}
}
function ixpTeamRenderMemberTab(tab){
  const root=ixpTeamEl("ixptMemberTeam");if(!root||!ixpTeamMemberCache)return;
  const {member,apps,refs,leadCount,uid}=ixpTeamMemberCache;
  const isSales=member.category==="sales";
  const nav='<div class="ixpt-role-nav">'+
    '<button data-mtab="overview" class="'+(tab==="overview"?"active":"")+'">Overview</button>'+
    '<button data-mtab="tasks" class="'+(tab==="tasks"?"active":"")+'">Tasks</button>'+
    (isSales?'<button data-mtab="crm" class="'+(tab==="crm"?"active":"")+'">CRM leads</button>':'')+
    '<button data-mtab="leaderboard" class="'+(tab==="leaderboard"?"active":"")+'">Leaderboard</button>'+
    '<button data-mtab="recognition" class="'+(tab==="recognition"?"active":"")+'">My Recognition</button>'+
    '<button data-mtab="videos" class="'+(tab==="videos"?"active":"")+'">Daily promo videos</button>'+
    '</div>';
  root.innerHTML=nav+'<div id="ixptMemberTabBody"><div class="ixpt-empty">Loading…</div></div>';
  root.querySelectorAll("[data-mtab]").forEach(b=>b.onclick=()=>ixpTeamRenderMemberTab(b.dataset.mtab));
  const body=ixpTeamEl("ixptMemberTabBody");

  if(tab==="overview"){
    const earned=refs.filter(x=>x.commissionStatus==="approved").reduce((s,x)=>s+Number(x.commissionAmount||0),0);
    const needsBank=!member.accountNumber;
    
    body.innerHTML=(needsBank?'<div class="ixpt-card" style="border:1px solid #f5b400"><h3>Complete your payout details</h3><p class="ixpt-sub">Bank details are required before you can be paid. They are private — only you and Admin can see them.</p><form id="ixptBankForm" class="ixpt-form"><div class="ixpt-two"><div class="ixpt-field"><label>Bank name *</label><input name="bankName" required></div><div class="ixpt-field"><label>Account name *</label><input name="accountName" required></div><div class="ixpt-field"><label>Account number *</label><input name="accountNumber" required inputmode="numeric" autocomplete="off"></div></div><div id="ixptBankMsg"></div><button class="ixpt-btn primary">Save bank details</button></form></div>':'')+
    '<div class="ixpt-card" style="margin-top:'+(needsBank?'16px':'0')+'"><div class="ixpt-kicker">Your role</div><h2>'+ixpTeamEsc(member.roleTitle||"Team Member")+' <span class="ixpt-pill">'+ixpTeamEsc(ixpTeamCategoryLabel(member.category))+'</span></h2><p class="ixpt-sub">Welcome, '+ixpTeamEsc(member.fullName||currentUser.email)+'. This is your Team dashboard.</p><div class="ixpt-statgrid"><div class="ixpt-stat"><b>'+leadCount+'</b><span>Link clicks</span></div><div class="ixpt-stat"><b>'+refs.length+'</b><span>Referrals</span></div><div class="ixpt-stat"><b>'+refs.filter(x=>x.paymentVerified).length+'</b><span>Verified paid</span></div><div class="ixpt-stat"><b>₦'+earned.toLocaleString()+'</b><span>Approved earnings</span></div></div><div class="ixpt-detail-list"><div class="ixpt-detail"><b>Role</b><br>'+ixpTeamEsc(member.roleTitle||"Team Member")+'</div><div class="ixpt-detail"><b>Referral code</b><br>'+ixpTeamEsc(member.referralCode||"—")+'</div><div class="ixpt-detail"><b>Referral link</b><div class="ixpt-copy">'+ixpTeamEsc(member.referralLink||"")+'</div></div><div class="ixpt-detail"><b>Payment rules</b><br>'+ixpTeamEsc(member.paymentRules||member.paymentSummary||"Custom")+'</div><div class="ixpt-detail"><b>Referral rules</b><br>'+ixpTeamEsc(member.referralRules||"Commission is earned only after eligible payment verification.")+'</div></div><div class="ixpt-actions"><button class="ixpt-btn alt" id="ixptCopyReferral">Copy referral link</button><button class="ixpt-btn ghost" id="ixptSubmitProof">Submit client payment proof</button></div></div><div class="ixpt-card" style="margin-top:16px"><h3>My applications</h3>'+(apps.length?'<div class="ixpt-table-wrap"><table class="ixpt-table"><thead><tr><th>Opportunity</th><th>Status</th><th>Applied</th><th></th></tr></thead><tbody>'+apps.map(x=>'<tr><td>'+ixpTeamEsc(x.opportunityTitle)+'</td><td>'+ixpTeamEsc(x.status)+'</td><td>'+ixpTeamDate(x.createdAt)+'</td><td>'+((x.status==="pending"||x.status==="shortlisted"||x.status==="under_review")?'<button class="ixpt-btn ghost" data-withdraw-app="'+x.id+'" style="padding:4px 10px;font-size:12px">Withdraw</button>':'')+'</td></tr>').join("")+'</tbody></table></div>':'<div class="ixpt-empty">No applications yet.</div>')+'</div>';
    body.insertAdjacentHTML("beforeend",
      '<div class="ixpt-card" style="margin-top:16px;border:1px solid rgba(116,87,220,.35);background:linear-gradient(135deg,rgba(116,87,220,.10),rgba(116,87,220,.025))">'+
      '<div class="ixpt-kicker">Team workspace benefit</div><h3 style="margin:4px 0">Invoice X Pro Video Studio</h3>'+
      '<p class="ixpt-sub">Record your screen, manage video projects and access the shared team media workspace.</p>'+
      '<div class="ixpt-actions"><button type="button" class="ixpt-btn primary" onclick="window.ixpOpenStudio && window.ixpOpenStudio()">Open Video Studio ↗</button></div></div>');
    ixpTeamEl("ixptCopyReferral").onclick=async()=>{try{await navigator.clipboard.writeText(member.referralLink||"");ixpTeamToast("Referral link copied.")}catch(e){ixpTeamToast("Could not copy link.")}};
    ixpTeamEl("ixptSubmitProof").onclick=()=>ixpTeamProofForm(member);
    if(ixpTeamEl("ixptBankForm")) ixpTeamEl("ixptBankForm").addEventListener("submit",async ev=>{
      ev.preventDefault();const bfd=new FormData(ev.target),bmsg=ixpTeamEl("ixptBankMsg");bmsg.innerHTML="Saving…";
      try{
        await updateDoc(doc(db,"teamMembers",uid),{bankName:String(bfd.get("bankName")).trim(),accountName:String(bfd.get("accountName")).trim(),accountNumber:String(bfd.get("accountNumber")).trim(),updatedAt:serverTimestamp()});
        ixpTeamToast("Bank details saved.");ixpTeamLoadMember();
      }catch(err){bmsg.innerHTML=ixpTeamMsg(err.message||"Could not save bank details","err")}
    });
    body.querySelectorAll("[data-withdraw-app]").forEach(btn=>btn.onclick=async()=>{
      if(!confirm("Withdraw this application?")) return;
      try{await updateDoc(doc(db,"teamApplications",btn.dataset.withdrawApp),{status:"withdrawn",updatedAt:serverTimestamp()});ixpTeamToast("Application withdrawn.");ixpTeamLoadMember();}catch(err){ixpTeamToast(err.message||"Could not withdraw application")}
    });
    return;
  }

  if(tab==="videos"){
    body.innerHTML='<div class="ixpt-card"><div class="ixpt-kicker">Your daily marketing studio</div><h2>Personalised promotional video</h2><p class="ixpt-sub">Your own Invoice X Pro video is created in the cloud with your active Team referral code, even when you are offline.</p><div id="ixptDailyVideoStatus" class="ixpt-pill">Checking today’s video…</div><div id="ixptDailyVideoPlayer" style="margin-top:14px"></div><div id="ixptDailyVideoCaption" class="ixpt-detail" style="white-space:pre-wrap;margin-top:12px"></div><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="ixpt-btn primary" id="ixptDailyVideoRefresh">Refresh video</button><a class="ixpt-btn" id="ixptDailyVideoDownload" style="display:none" target="_blank" rel="noopener" download>Download MP4</a><button class="ixpt-btn" id="ixptDailyVideoShare" style="display:none">Share video</button><button class="ixpt-btn" id="ixptDailyVideoCopy" style="display:none">Copy caption</button></div></div>';
    const status=ixpTeamEl("ixptDailyVideoStatus"),player=ixpTeamEl("ixptDailyVideoPlayer"),caption=ixpTeamEl("ixptDailyVideoCaption"),download=ixpTeamEl("ixptDailyVideoDownload"),share=ixpTeamEl("ixptDailyVideoShare"),copy=ixpTeamEl("ixptDailyVideoCopy"),refresh=ixpTeamEl("ixptDailyVideoRefresh");
    const load=async()=>{
      refresh.disabled=true;refresh.textContent="Checking…";status.textContent="Preparing your personal video…";
      try{
        const result=await ixpViralApi("/marketing/rep/daily",{}),item=result.campaign||{};
        caption.textContent=item.caption||"";
        if(item.status==="succeeded"&&item.videoUrl&&/^https:\/\//i.test(item.videoUrl)){
          player.innerHTML='<video controls playsinline preload="metadata" style="width:100%;max-width:360px;aspect-ratio:9/16;background:#071326;border-radius:16px"></video>';
          const video=player.querySelector("video");video.src=item.videoUrl;
          download.href=item.videoUrl;download.download=`Invoice-X-Pro-${item.referralCode||"Team"}-${item.campaignDate||new Date().toISOString().slice(0,10)}.mp4`;download.style.display="inline-flex";
          share.style.display="inline-flex";
          share.onclick=async()=>{
            const shareText=(item.caption||"Discover Invoice X Pro.")+"\\n\\nWatch/download my personalised video: "+item.videoUrl;
            if(navigator.share){
              try{await navigator.share({title:"My Invoice X Pro promotional video",text:shareText,url:item.videoUrl});return;}catch(e){if(e&&e.name==="AbortError")return;}
            }
            window.open("https://wa.me/?text="+encodeURIComponent(shareText),"_blank","noopener");
          };
          copy.style.display="inline-flex";status.textContent="Your personalised video is ready";
        }else{
          player.textContent=item.status==="failed"?"Video generation failed. Please contact the administrator.":"Your video is queued or rendering. Refresh in a little while.";
          download.style.display="none";share.style.display="none";copy.style.display="none";status.textContent=item.status==="failed"?"Video unavailable":"Video is being prepared";
        }
      }catch(err){status.textContent=err.message||"Could not load your video.";}
      finally{refresh.disabled=false;refresh.textContent="Refresh video";}
    };
    refresh.onclick=load;copy.onclick=()=>navigator.clipboard?.writeText(caption.textContent).then(()=>toast("Caption copied.")).catch(()=>toast("Could not copy caption."));
    load();
    return;
  }
  if(tab==="tasks"){
    getDocs(query(collection(db,"teamTasks"),where("memberUid","==",uid))).then(snap=>{
      const tasks=[];snap.forEach(d=>tasks.push({id:d.id,...d.data()}));
      tasks.sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
      body.innerHTML='<div class="ixpt-card"><h3>My tasks</h3>'+(tasks.length?tasks.map(t=>'<div class="ixpt-detail" style="margin-bottom:10px"><b>'+ixpTeamEsc(t.title)+'</b> <span class="ixpt-pill">'+ixpTeamEsc(t.status)+'</span><br><span style="font-size:12px">'+ixpTeamEsc(t.description||"")+'</span><br><span style="font-size:11px;opacity:.7">Due '+(t.dueDate?ixpTeamEsc(t.dueDate):"No due date")+' · '+t.points+' pt'+(t.points===1?"":"s")+'</span>'+(t.status==="assigned"?'<div style="margin-top:6px"><button class="ixpt-btn ghost" data-submit-task="'+t.id+'" style="padding:4px 10px;font-size:12px">Submit proof of completion</button></div>':'')+(t.status==="submitted"?'<div style="margin-top:6px;font-size:12px;color:rgba(15,26,46,.6)">Awaiting Admin review.</div>':'')+(t.proofText?'<div style="margin-top:6px;font-size:12px"><b>Your proof:</b> '+ixpTeamEsc(t.proofText)+'</div>':'')+'</div>').join(""):'<div class="ixpt-empty">No tasks assigned yet.</div>')+'</div>';
      body.querySelectorAll("[data-submit-task]").forEach(btn=>btn.onclick=()=>{
        const t=tasks.find(x=>x.id===btn.dataset.submitTask);
        ixpTeamOpen("Submit proof of completion",'<form id="ixptTaskProofForm" class="ixpt-form"><div class="ixpt-field"><label>What did you do? *</label><textarea name="proofText" rows="4" required></textarea></div><div class="ixpt-field"><label>Link (optional)</label><input name="proofUrl" type="url" placeholder="https://..."></div><div id="ixptTaskProofMsg"></div><button class="ixpt-btn primary">Submit</button></form>');
        ixpTeamEl("ixptTaskProofForm").addEventListener("submit",async ev=>{
          ev.preventDefault();const fd=new FormData(ev.target),msg=ixpTeamEl("ixptTaskProofMsg");msg.innerHTML="Submitting…";
          try{
            await updateDoc(doc(db,"teamTasks",t.id),{status:"submitted",proofText:String(fd.get("proofText")||"").trim(),proofUrl:String(fd.get("proofUrl")||"").trim(),submittedAt:serverTimestamp(),updatedAt:serverTimestamp()});
            ixpTeamToast("Task submitted for review.");ixpTeamClose();ixpTeamRenderMemberTab("tasks");
          }catch(err){msg.innerHTML=ixpTeamMsg(err.message||"Could not submit task","err")}
        });
      });
    }).catch(e=>body.innerHTML=ixpTeamMsg(e.message||"Could not load tasks","err"));
    return;
  }

  if(tab==="crm"){
    getDocs(query(collection(db,"teamCrmLeads"),where("memberUid","==",uid))).then(snap=>{
      const leads=[];snap.forEach(d=>leads.push({id:d.id,...d.data()}));
      leads.sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
      const stages=["new","contacted","negotiating","won","lost"];
      body.innerHTML='<div class="ixpt-card"><div class="ixpt-top"><h3>My leads</h3><button class="ixpt-btn alt" id="ixptAddLead">+ Add lead</button></div>'+(leads.length?'<div class="ixpt-table-wrap"><table class="ixpt-table"><thead><tr><th>Name</th><th>Contact</th><th>Source</th><th>Stage</th></tr></thead><tbody>'+leads.map(l=>'<tr><td>'+ixpTeamEsc(l.name)+'</td><td>'+ixpTeamEsc(l.contact||"—")+'</td><td>'+ixpTeamEsc(l.source||"—")+'</td><td><select data-lead-stage="'+l.id+'">'+stages.map(s=>'<option value="'+s+'" '+(l.stage===s?"selected":"")+'>'+s+'</option>').join("")+'</select></td></tr>').join("")+'</tbody></table></div>':'<div class="ixpt-empty">No leads yet.</div>')+'</div>';
      ixpTeamEl("ixptAddLead").onclick=()=>{
        ixpTeamOpen("Add a lead",'<form id="ixptLeadForm" class="ixpt-form"><div class="ixpt-field"><label>Name *</label><input name="name" required></div><div class="ixpt-field"><label>Contact (phone/email)</label><input name="contact"></div><div class="ixpt-field"><label>Source</label><input name="source" placeholder="Referral, cold outreach, event..."></div><div class="ixpt-field"><label>Notes</label><textarea name="notes" rows="3"></textarea></div><div id="ixptLeadMsg"></div><button class="ixpt-btn primary">Add lead</button></form>');
        ixpTeamEl("ixptLeadForm").addEventListener("submit",async ev=>{
          ev.preventDefault();const fd=new FormData(ev.target),msg=ixpTeamEl("ixptLeadMsg");msg.innerHTML="Saving…";
          try{
            await addDoc(collection(db,"teamCrmLeads"),{memberUid:uid,name:String(fd.get("name")).trim(),contact:String(fd.get("contact")||"").trim(),source:String(fd.get("source")||"").trim(),notes:String(fd.get("notes")||"").trim(),stage:"new",createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
            ixpTeamToast("Lead added.");ixpTeamClose();ixpTeamRenderMemberTab("crm");
          }catch(err){msg.innerHTML=ixpTeamMsg(err.message||"Could not add lead","err")}
        });
      };
      body.querySelectorAll("[data-lead-stage]").forEach(sel=>sel.onchange=async()=>{
        const newStage=sel.value,leadId=sel.dataset.leadStage,payload={stage:newStage,updatedAt:serverTimestamp()};
        if(newStage==="won") payload.wonAt=serverTimestamp();
        try{await updateDoc(doc(db,"teamCrmLeads",leadId),payload);ixpTeamToast("Lead updated.")}catch(err){ixpTeamToast(err.message||"Could not update lead")}
      });
    }).catch(e=>body.innerHTML=ixpTeamMsg(e.message||"Could not load leads","err"));
    return;
  }

  if(tab==="recognition"){
    body.innerHTML='<div class="ixpt-card"><div class="ixpt-kicker">Your achievements</div><h3>My Recognition &amp; Awards</h3><p class="ixpt-sub">Awards and certificates issued by Invoice X Pro Admin for active internal Team Members.</p><div id="ixptMyAwards" class="ixpt-grid"><div class="ixpt-empty">Loading your recognition…</div></div></div>';
    Promise.all([getDocs(collection(db,"awards")),getDocs(query(collection(db,"certificates"),where("recipientUid","==",uid)))]).then(([as,cs])=>{
      const active=[];as.forEach(d=>{if(d.data().active && d.data().audience === "teamMember")active.push({id:d.id,...d.data()})});
      const certs=[];cs.forEach(d=>{if(d.data().recipientType==="teamMember"&&d.data().status!=="revoked")certs.push({id:d.id,...d.data()})});
      const target=ixpTeamEl("ixptMyAwards");if(!target)return;
      target.innerHTML=(active.length?'<div class="ixpt-detail"><b>Current award programmes</b><br>'+active.map(a=>ixpTeamEsc(a.title)+(a.description?' — '+ixpTeamEsc(a.description):'')).join('<br>')+'</div>':'<div class="ixpt-empty">No active award programmes at the moment.</div>')+
        (certs.length?certs.map(c=>'<div class="ixpt-card" style="margin-top:12px"><div class="ixpt-kicker">Official recognition</div><h3>'+ixpTeamEsc(c.awardTitle||"Certificate of Recognition")+'</h3><p class="ixpt-sub">'+ixpTeamEsc(c.certificateId||c.id)+' · '+ixpTeamEsc(c.monthName||"")+' '+ixpTeamEsc(c.year||"")+'</p><button class="ixpt-btn alt" data-team-cert="'+ixpTeamEsc(c.id)+'">Preview / Download</button></div>').join(''):'<div class="ixpt-empty" style="margin-top:12px">You have not received a certificate yet. Keep up the excellent work.</div>');
      target.querySelectorAll('[data-team-cert]').forEach(b=>b.onclick=()=>{const c=certs.find(x=>x.id===b.dataset.teamCert);if(c)downloadCertificate(c,"preview")});
    }).catch(e=>{const target=ixpTeamEl("ixptMyAwards");if(target)target.innerHTML=ixpTeamMsg(e.message||"Could not load recognition.","err")});
    return;
  }
  if(tab==="leaderboard"){
    getDocs(collection(db,"teamLeaderboardStats")).then(snap=>{
      const rows=[];snap.forEach(d=>rows.push({uid:d.id,...d.data()}));
      rows.sort((a,b)=>(b.points||0)-(a.points||0));
      body.innerHTML='<div class="ixpt-card"><h3>Team leaderboard</h3><p class="ixpt-sub">Ranked by points — 10 per approved referral, 1 per approved task.</p>'+(rows.length?'<div class="ixpt-table-wrap"><table class="ixpt-table"><thead><tr><th>#</th><th>Name</th><th>Role</th><th>Rank</th><th>Points</th><th>This month</th></tr></thead><tbody>'+rows.map((r,i)=>{const rank=ixpTeamRankFor(r.points);return '<tr'+(r.uid===uid?' style="font-weight:700;background:rgba(0,150,80,.06)"':'')+'><td>'+(i+1)+'</td><td>'+ixpTeamEsc(r.fullName)+'</td><td>'+ixpTeamEsc(r.roleTitle||"")+'</td><td><span class="ixpt-pill ixpt-rank-'+rank.cls+'">'+rank.label+'</span></td><td>'+(r.points||0)+'</td><td>₦'+Number(r.approvedThisMonth||0).toLocaleString()+'</td></tr>'}).join("")+'</tbody></table></div>':'<div class="ixpt-empty">No leaderboard data yet.</div>')+'</div>';
    }).catch(e=>body.innerHTML=ixpTeamMsg(e.message||"Could not load leaderboard","err"));
    return;
  }
}
function ixpTeamProofForm(member){ixpTeamOpen("Verify a client payment",'<form id="ixptProofForm" class="ixpt-form"><div class="ixpt-field"><label>Client email *</label><input name="clientEmail" type="email" required></div><div class="ixpt-field"><label>Client name/business *</label><input name="clientName" required></div><div class="ixpt-field"><label>Amount paid (₦) *</label><input name="amount" type="number" min="1" required></div><div class="ixpt-field"><label>Plan *</label><input name="plan" placeholder="Monthly / Yearly / Custom" required></div><div class="ixpt-field"><label>Payment reference (if available)</label><input name="paymentReference"></div><div class="ixpt-field"><label>Payment screenshot *</label><input id="ixptProofFile" type="file" accept="image/*" required></div><div id="ixptProofMsg"></div><button class="ixpt-btn primary">Submit proof</button></form>');ixpTeamEl("ixptProofForm").addEventListener("submit",async e=>{e.preventDefault();const msg=ixpTeamEl("ixptProofMsg"),file=ixpTeamEl("ixptProofFile").files[0];if(!file){msg.innerHTML=ixpTeamMsg("Please choose a screenshot.","err");return}try{msg.innerHTML="Compressing screenshot…";const proof=await compressImageFile(file,350000),fd=new FormData(e.target),amount=Number(fd.get("amount"));await addDoc(collection(db,"teamPaymentProofs"),{memberUid:currentUser.uid,memberName:currentUserDoc?.fullName||currentUser.email,opportunityId:member?.opportunityId||null,clientEmail:String(fd.get("clientEmail")).trim(),clientName:String(fd.get("clientName")).trim(),amount,plan:String(fd.get("plan")).trim(),paymentReference:String(fd.get("paymentReference")||"").trim(),screenshot:proof,status:"pending",createdAt:serverTimestamp(),whatsapp:IXP_TEAM.adminWhatsApp});await addDoc(collection(db,"notifications"),{userId:"ADMIN_BROADCAST",title:"Team payment proof submitted",body:(currentUserDoc?.fullName||currentUser.email)+" submitted a payment proof for ₦"+amount.toLocaleString()+". Open Team → Payment Proofs to review.",createdAt:serverTimestamp(),read:false,type:"team-payment-proof"});msg.innerHTML=ixpTeamMsg("Submitted for admin verification. You will only earn after approval.");await ixpTeamLog("payment_proof_submitted",currentUser.uid,{amount,clientEmail:String(fd.get("clientEmail"))});setTimeout(ixpTeamClose,1000)}catch(err){msg.innerHTML=ixpTeamMsg(err.message||"Could not submit proof","err")}})}
function ixpTeamAdminPanel(){return '<div class="ixpt-role-nav"><button class="active" data-team-admin-tab="overview">Overview</button><button data-team-admin-tab="opps">Opportunities</button><button data-team-admin-tab="apps">Applications</button><button data-team-admin-tab="external">Form applications</button><button data-team-admin-tab="email">Email Centre</button><button data-team-admin-tab="members">Team members</button><button data-team-admin-tab="tasks">Tasks</button><button data-team-admin-tab="crm">CRM leads</button><button data-team-admin-tab="leaderboard">Leaderboard</button><button data-team-admin-tab="leads">Referral leads</button><button data-team-admin-tab="proofs">Payment proofs</button><button data-team-admin-tab="payroll">Payroll</button><button data-team-admin-tab="settings">Settings</button></div><div id="ixptAdminTab"></div>'}
async function ixpTeamLoadSettings(){try{
  const [s,ratesSnap]=await Promise.all([getDoc(doc(db,"teamSettings","main")),getDoc(doc(db,"settings","commissionRates"))]);
  if(s.exists()){const v=s.data();IXP_TEAM.adminWhatsApp=v.adminWhatsApp||IXP_TEAM.adminWhatsApp;IXP_TEAM.policies=v.policies||"";}
  if(ratesSnap.exists()&&Number.isFinite(Number(ratesSnap.data().percent))) IXP_TEAM.commissionDefault=Number(ratesSnap.data().percent);
  else if(s.exists()&&Number.isFinite(Number(s.data().commissionDefault))) IXP_TEAM.commissionDefault=Number(s.data().commissionDefault);
  commissionRates={percent:IXP_TEAM.commissionDefault};
}catch(e){console.warn("Team settings load",e)}}
setTimeout(ixpTeamLoadSettings,500);
async function ixpTeamLoadAdmin(){const root=ixpTeamEl("ixptAdminTeam");if(!ixpTeamIsAdmin()){root.innerHTML="";return}await ixpTeamLoadSettings();root.innerHTML=ixpTeamAdminPanel();root.querySelectorAll("[data-team-admin-tab]").forEach(b=>b.onclick=()=>{root.querySelectorAll("[data-team-admin-tab]").forEach(x=>x.classList.remove("active"));b.classList.add("active");ixpTeamAdminTab(b.dataset.teamAdminTab)});ixpTeamAdminTab("overview")}
async function ixpTeamFetchAll(){const cols=["teamOpportunities","teamApplications","teamMembers","teamReferrals","teamPaymentProofs","teamPayouts","teamReferralLeads","teamTasks","teamCrmLeads"];const out={};for(const c of cols){out[c]=[];const s=await getDocs(collection(db,c));s.forEach(d=>out[c].push({id:d.id,...d.data()}))}ixpTeamCache.opps=out.teamOpportunities;ixpTeamCache.apps=out.teamApplications;ixpTeamCache.members=out.teamMembers;ixpTeamCache.referrals=out.teamReferrals;ixpTeamCache.proofs=out.teamPaymentProofs;ixpTeamCache.payouts=out.teamPayouts;ixpTeamCache.leads=out.teamReferralLeads;ixpTeamCache.tasks=out.teamTasks;ixpTeamCache.crmLeads=out.teamCrmLeads;return out}
// ===== Google Form applications (collection: externalTeamApplications, written by Apps Script) =====
async function ixpTeamRenderExternal(root){
  const E=ixpTeamEsc;
  try{
    const snap=await getDocs(collection(db,"externalTeamApplications"));
    const rows=[];snap.forEach(d=>rows.push({id:d.id,...d.data()}));
    rows.sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
    const counts={pending:0,shortlisted:0,accepted:0,rejected:0};
    rows.forEach(r=>{const s=r.status||"pending";if(counts[s]!==undefined)counts[s]++;});
    const waLink=p=>{let n=String(p||"").replace(/\D/g,"");if(!n)return"";if(n.startsWith("0"))n="234"+n.slice(1);return"https://wa.me/"+n;};
    const body=rows.map(r=>{
      const a=r.applicant||{};
      const name=a.fullName||a.email||a.collectedEmail||"Unknown applicant";
      const email=a.email||a.collectedEmail||"";
      const phone=a.whatsapp||a.phone||"";
      const when=r.createdAt?.toDate?r.createdAt.toDate().toLocaleString():(r.submittedAt||"");
      const status=r.status||"pending";
      const wa=waLink(phone);
      return '<tr><td><b>'+E(name)+'</b><br><span class="ixpt-sub">'+E(email)+'</span></td>'
        +'<td>'+E(a.position||"—")+'</td>'
        +'<td>'+(wa?'<a href="'+E(wa)+'" target="_blank" rel="noopener">'+E(phone)+'</a>':E(phone||"—"))+'</td>'
        +'<td>'+E(when)+'</td>'
        +'<td><span class="ixpt-pill">'+E(status)+'</span></td>'
        +'<td><button class="ixpt-btn ghost" data-ext-view="'+E(r.id)+'">View</button> '
        +'<button class="ixpt-btn ghost" data-ext-set="shortlisted" data-id="'+E(r.id)+'">Shortlist</button> '
        +'<button class="ixpt-btn alt" data-ext-set="accepted" data-id="'+E(r.id)+'">Accept</button> '
        +'<button class="ixpt-btn ghost" data-ext-set="rejected" data-id="'+E(r.id)+'">Reject</button></td></tr>';
    }).join("");
    root.innerHTML='<div class="ixpt-card"><div class="ixpt-top"><h3>Google Form applications</h3><button class="ixpt-btn ghost" id="ixptExtRefresh">Refresh</button></div>'
      +'<p class="ixpt-sub">'+rows.length+' total · '+counts.pending+' pending · '+counts.shortlisted+' shortlisted · '+counts.accepted+' accepted · '+counts.rejected+' rejected. These people applied through the Google Form and do not have a website login yet. Accepting marks the application only; contact the applicant (tap their number to open WhatsApp) and invite them to apply in the app so they receive a login.</p>'
      +(rows.length?'<div class="ixpt-table-wrap"><table class="ixpt-table"><thead><tr><th>Applicant</th><th>Position</th><th>Contact</th><th>Submitted</th><th>Status</th><th>Actions</th></tr></thead><tbody>'+body+'</tbody></table></div>':'<div class="ixpt-empty">No Google Form applications yet.</div>')
      +'</div>';
    const refresh=()=>ixpTeamRenderExternal(root);
    const refreshBtn=ixpTeamEl("ixptExtRefresh");if(refreshBtn)refreshBtn.onclick=refresh;
    root.querySelectorAll("[data-ext-view]").forEach(b=>b.onclick=()=>{
      const r=rows.find(x=>x.id===b.dataset.extView);if(!r)return;
      const a=r.applicant||{},raw=r.rawAnswers||{};
      let html;
      if(Object.keys(raw).length){
        html=Object.keys(raw).map(k=>'<div class="ixpt-detail" style="margin-bottom:8px"><b>'+E(k)+'</b><br>'+E(raw[k]||"—")+'</div>').join("");
      }else{
        const labels=[["Full name","fullName"],["Email","email"],["Phone","phone"],["WhatsApp","whatsapp"],["Country","country"],["State","state"],["City/LGA","city"],["Age","age"],["Gender","gender"],["Position","position"],["Institution","institution"],["Qualification","qualification"],["Skills","skills"],["Work experience","workExperience"],["Experience details","experienceDetails"],["Motivation","motivation"],["Promotion strategy","promotionStrategy"],["Weekly availability","weeklyAvailability"],["Remote work","remoteWork"],["Declaration","declaration"]];
        html=labels.map(l=>'<div class="ixpt-detail" style="margin-bottom:8px"><b>'+E(l[0])+'</b><br>'+E(a[l[1]]||"—")+'</div>').join("");
      }
      ixpTeamOpen(a.fullName||"Application",html);
    });
    root.querySelectorAll("[data-ext-set]").forEach(b=>b.onclick=async()=>{
      const id=b.dataset.id,status=b.dataset.extSet;
      if(status==="rejected"&&!confirm("Reject this application?"))return;
      b.disabled=true;
      try{
        await updateDoc(doc(db,"externalTeamApplications",id),{status,reviewedBy:currentUser.uid,reviewedAt:serverTimestamp(),updatedAt:serverTimestamp()});
        try{await ixpTeamLog("external_application_"+status,id,{source:"google_forms"});}catch(_){}
        ixpTeamToast("Application "+status+".");
        refresh();
      }catch(err){b.disabled=false;ixpTeamToast(err.message||"Could not update application");}
    });
  }catch(err){
    root.innerHTML=ixpTeamMsg(err.message||"Could not load Google Form applications","err");
  }
}
async function ixpTeamRenderEmailCentre(root){
  const E=ixpTeamEsc;
  root.innerHTML='<div class="ixpt-card"><div class="ixpt-top"><h3>Application Email Centre</h3><button class="ixpt-btn ghost" id="ixptEmailRefresh">Refresh</button></div><p class="ixpt-sub">Applicants are grouped by the state they submitted. Select a state, customise the instructions, then send a separate email to each applicant. Website and Google Form applications are included.</p><div style="display:grid;grid-template-columns:1fr;gap:10px;margin:12px 0"><label>Applicant stage<select id="ixptEmailStage" class="ixpt-input" style="width:100%;padding:10px;border:1px solid #d8e0ea;border-radius:8px"><option value="google">Google Form application</option><option value="website">Website application</option><option value="signature">Signature required</option><option value="bank">Bank details required</option><option value="welcome">Welcome / approved</option></select></label><label>Filter by state<select id="ixptEmailState" class="ixpt-input" style="width:100%;padding:10px;border:1px solid #d8e0ea;border-radius:8px"><option value="all">All states</option></select></label><label>Email subject<input id="ixptEmailSubject" class="ixpt-input" style="width:100%;padding:10px;border:1px solid #d8e0ea;border-radius:8px" value="Invoice X Pro Technology — Next steps for your application"></label><label>Message to applicants<textarea id="ixptEmailBody" rows="8" style="width:100%;padding:10px;border:1px solid #d8e0ea;border-radius:8px;font:inherit;border:1px solid #d8e0ea;border-radius:8px">Hello {{name}},\n\nThank you for applying to Invoice X Pro Technology. Your application has been received and is being reviewed.\n\nWhat to do next:\n1. Keep your application details and reference safe.\n2. Check your email regularly, including your spam folder, for updates.\n3. Respond promptly if our recruitment team requests additional information or documents.\n4. Please do not make any payment unless an official Invoice X Pro communication clearly explains and verifies a required payment.\n\nSubmitting an application does not mean you have been selected. We will contact you if you progress to the next stage.\n\nRegards,\nInvoice X Pro Technology Recruitment Team</textarea></label><p class="ixpt-sub">Personalisation supported: {{name}}, {{position}}, {{state}}. Each applicant receives an individual email; the email addresses of other applicants are never exposed.</p></div><div id="ixptEmailApplicantList"><div class="ixpt-empty">Loading applicants…</div></div></div>';

  root.insertAdjacentHTML('beforeend', `<section class="ixpt-card" id="ixpCustomEmailCard" style="margin-top:18px">
  <div class="ixpt-top"><div><h3 style="margin:0">Custom Email Composer</h3><p class="ixpt-sub">Compose professional emails, build tables and attach documents.</p></div><span class="ixpt-pill live">Administrator</span></div>
  <div style="display:grid;gap:12px;margin-top:14px">
  <label>To * <input id="ixpCustomTo" class="ixpt-input" placeholder="person@example.com, another@example.com" style="width:100%;padding:11px;border:1px solid #d8e0ea;border-radius:9px"></label>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><label>CC <input id="ixpCustomCc" class="ixpt-input" placeholder="Optional" style="width:100%;padding:11px;border:1px solid #d8e0ea;border-radius:9px"></label><label>BCC <input id="ixpCustomBcc" class="ixpt-input" placeholder="Optional" style="width:100%;padding:11px;border:1px solid #d8e0ea;border-radius:9px"></label></div>
  <label>Subject * <input id="ixpCustomSubject" class="ixpt-input" maxlength="180" placeholder="Enter email subject" style="width:100%;padding:11px;border:1px solid #d8e0ea;border-radius:9px"></label>
  <div><div class="ixpt-top"><b>Email message *</b><span class="ixpt-sub">Rich text editor</span></div>
  <div style="display:flex;flex-wrap:wrap;gap:6px;padding:8px;border:1px solid #d8e0ea;border-bottom:0;border-radius:10px 10px 0 0;background:#f5f7fb">
  <button type="button" class="ixpt-btn ghost" data-ixp-cmd="bold"><b>B</b></button><button type="button" class="ixpt-btn ghost" data-ixp-cmd="italic"><i>I</i></button><button type="button" class="ixpt-btn ghost" data-ixp-cmd="underline"><u>U</u></button><button type="button" class="ixpt-btn ghost" data-ixp-cmd="insertUnorderedList">• List</button><button type="button" class="ixpt-btn ghost" data-ixp-cmd="insertOrderedList">1. List</button><button type="button" class="ixpt-btn ghost" data-ixp-cmd="justifyLeft">Left</button><button type="button" class="ixpt-btn ghost" data-ixp-cmd="justifyCenter">Center</button><button type="button" class="ixpt-btn ghost" id="ixpCustomLink">Add link</button><button type="button" class="ixpt-btn ghost" id="ixpCustomTable">Insert table</button><button type="button" class="ixpt-btn ghost" id="ixpCustomClear">Clear formatting</button></div>
  <div id="ixpCustomEditor" contenteditable="true" role="textbox" aria-multiline="true" style="min-height:230px;padding:15px;border:1px solid #d8e0ea;border-radius:0 0 10px 10px;outline:none;line-height:1.65;background:#fff;color:#172033"><p>Hello,</p><p></p><p>Write your message here.</p><p></p><p>Regards,<br>Invoice X Pro Technology</p></div><p class="ixpt-sub">You can paste formatted text. Inserted tables are included in the email.</p></div>
  <div style="border:1px dashed #aab6c8;border-radius:10px;padding:13px"><div class="ixpt-top"><b>Attachments</b><span class="ixpt-sub">Up to 5 files · 5 MB each</span></div><input id="ixpCustomFiles" type="file" multiple accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.png,.jpg,.jpeg,.webp" style="width:100%;margin:10px 0"><div id="ixpCustomFileList" class="ixpt-sub">No files attached.</div></div>
  <div style="display:flex;flex-wrap:wrap;gap:9px;justify-content:space-between"><button type="button" class="ixpt-btn ghost" id="ixpCustomPreview">Preview email</button><button type="button" class="ixpt-btn primary" id="ixpCustomSend">Send custom email</button></div><div id="ixpCustomStatus" aria-live="polite"></div></div></section>`);
  const customEditor=ixpTeamEl('ixpCustomEditor'), customFiles=ixpTeamEl('ixpCustomFiles');
  let customAttachments=[];
  root.querySelectorAll('[data-ixp-cmd]').forEach(b=>b.onclick=()=>{customEditor.focus();document.execCommand(b.dataset.ixpCmd,false,null);});
  ixpTeamEl('ixpCustomLink').onclick=()=>{const url=prompt('Enter a full HTTPS link');if(url&&/^https:\/\/\S+$/i.test(url)){customEditor.focus();document.execCommand('createLink',false,url);}};
  ixpTeamEl('ixpCustomTable').onclick=()=>{const rows=Math.max(1,Math.min(15,Number(prompt('Rows (1–15)','3'))||0)),cols=Math.max(1,Math.min(8,Number(prompt('Columns (1–8)','3'))||0));if(!rows||!cols)return;let t='<table border="1" cellpadding="8" cellspacing="0" style="border-collapse:collapse;width:100%;margin:12px 0"><tbody>';for(let r=0;r<rows;r++){t+='<tr>';for(let c=0;c<cols;c++)t+='<td style="border:1px solid #9aa6b2;padding:8">'+(r===0?'<strong>Heading</strong>':'&nbsp;')+'</td>';t+='</tr>';}t+='</tbody></table><p></p>';customEditor.focus();document.execCommand('insertHTML',false,t);};
  ixpTeamEl('ixpCustomClear').onclick=()=>{customEditor.focus();document.execCommand('removeFormat',false,null);};
  customFiles.onchange=async()=>{customAttachments=[];const chosen=Array.from(customFiles.files||[]);if(chosen.length>5){ixpTeamToast('Maximum 5 attachments.');customFiles.value='';return;}for(const f of chosen){if(f.size>5*1024*1024){ixpTeamToast(f.name+' exceeds 5 MB.');customAttachments=[];customFiles.value='';break;}const content=await new Promise((resolve,reject)=>{const rd=new FileReader();rd.onload=()=>resolve(String(rd.result).split(',')[1]||'');rd.onerror=reject;rd.readAsDataURL(f);});customAttachments.push({name:f.name,type:f.type||'application/octet-stream',content});}const total=customAttachments.reduce((s,a)=>s+Math.floor(a.content.length*3/4),0);if(total>9*1024*1024){customAttachments=[];customFiles.value='';ixpTeamToast('Combined attachments must be below 9 MB.');}ixpTeamEl('ixpCustomFileList').textContent=customAttachments.length?customAttachments.map(a=>a.name+' ('+(Math.ceil(a.content.length*3/4)/1048576).toFixed(2)+' MB)').join(' · '):'No files attached.';};
  const customRecipients=id=>ixpTeamEl(id).value.split(/[;,\\n]+/).map(x=>x.trim().toLowerCase()).filter(Boolean), customHtml=()=>customEditor.innerHTML;
  ixpTeamEl('ixpCustomPreview').onclick=()=>{const w=window.open('','_blank','width=850,height=700');if(!w){ixpTeamToast('Allow pop-ups to preview.');return;}w.document.write('<!doctype html><html><head><title>Message preview</title></head><body style="font-family:Arial,sans-serif;max-width:760px;margin:30px auto;padding:20px;color:#172033">'+customHtml()+'</body></html>');w.document.close();};
  ixpTeamEl('ixpCustomSend').onclick=async()=>{const to=customRecipients('ixpCustomTo'),cc=customRecipients('ixpCustomCc'),bcc=customRecipients('ixpCustomBcc'),subject=ixpTeamEl('ixpCustomSubject').value.trim(),htmlBody=customHtml(),plain=customEditor.innerText.trim(),all=[...to,...cc,...bcc],status=ixpTeamEl('ixpCustomStatus'),send=ixpTeamEl('ixpCustomSend'),valid=x=>/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(x)&&x.length<=254;if(!to.length||!subject||!plain){status.innerHTML=ixpTeamMsg('Enter a recipient, subject and message.','err');return;}if(all.some(x=>!valid(x))||new Set(all).size!==all.length){status.innerHTML=ixpTeamMsg('Check for invalid or duplicate email addresses.','err');return;}if(all.length>20){status.innerHTML=ixpTeamMsg('Maximum 20 recipients including CC and BCC.','err');return;}if(!currentUser||currentUserDoc?.role!=='admin'){status.innerHTML=ixpTeamMsg('Administrator access is required.','err');return;}if(!confirm('Send this email to '+to.length+' To, '+cc.length+' CC and '+bcc.length+' BCC recipient(s), with '+customAttachments.length+' attachment(s)?'))return;send.disabled=true;send.textContent='Sending…';status.innerHTML=ixpTeamMsg('Submitting securely to Brevo…');try{const token=await currentUser.getIdToken(true),response=await fetch(IXP_PUSH_WORKER_URL+'/admin/custom-email',{method:'POST',headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({to,cc,bcc,subject,html:htmlBody,text:plain,attachments:customAttachments})}),result=await response.json().catch(()=>({}));if(!response.ok||!result.ok)throw new Error(result.error||'Email service returned HTTP '+response.status);status.innerHTML=ixpTeamMsg('Brevo accepted the email request. Message ID: '+E(result.messageId||'not supplied')+'. Acceptance does not guarantee inbox delivery.');try{await ixpTeamLog('custom_email_accepted',currentUser.uid,{to,ccCount:cc.length,bccCount:bcc.length,subject,attachmentCount:customAttachments.length});}catch(_){}}catch(err){status.innerHTML=ixpTeamMsg(err.message||'Could not send email.','err');}finally{send.disabled=false;send.textContent='Send custom email';}};

  const stateSelect=ixpTeamEl('ixptEmailState');
  const stageSelect=ixpTeamEl('ixptEmailStage');
  const bodyText=ixpTeamEl('ixptEmailBody');
  const subjectInput=ixpTeamEl('ixptEmailSubject');
  const stageTemplates={
    google:{subject:'Invoice X Pro Technology — We received your application',body:'Hello {{name}},\n\nThank you for submitting your application through our Google Form for {{position}}. We have received your details.\n\nPlease continue to our official website to complete the next part of your application: https://wisdomdigitalhub.github.io/invoice-x-pro-technology-dashboard/?team=sales-representative-commission-based\n\nSubmitting an application does not guarantee selection. Please use only our official website for further steps.\n\nRegards,\nInvoice X Pro Technology Recruitment Team'},
    website:{subject:'Invoice X Pro Technology — Website application received',body:'Hello {{name}},\n\nThank you for completing the website application for {{position}}. Your application has been received for review.\n\nPlease monitor your email for an update. If you are moved to the agreement stage, you will be asked to sign through your secure applicant account on our official website.\n\nRegards,\nInvoice X Pro Technology Recruitment Team'},
    signature:{subject:'Invoice X Pro Technology — Signature required',body:'Hello {{name}},\n\nYour application has reached the agreement-signature stage. Please sign in to your Invoice X Pro applicant account and review and sign the agreement displayed there.\n\nDo not send a signature, password or verification code by email. Complete this step only through the official website.\n\nRegards,\nInvoice X Pro Technology Recruitment Team'},
    bank:{subject:'Invoice X Pro Technology — Secure bank details submission',body:'Hello {{name}},\n\nYour application has reached the bank-details stage. Please sign in to your official Invoice X Pro account and submit the required payout details through the secure form provided there.\n\nNever reply to this email with your account number, BVN, password, PIN or OTP. Use only the secure website form.\n\nRegards,\nInvoice X Pro Technology Recruitment Team'},
    welcome:{subject:'Welcome to Invoice X Pro Technology',body:'Hello {{name}},\n\nWelcome to the Invoice X Pro Technology team. Your application has been approved. Please sign in to your account to review your role, referral tools, reporting instructions and applicable commission arrangement.\n\nYour commission rate and eligibility are those shown in your approved opportunity or agreement; earnings are not guaranteed and depend on qualifying activity and the applicable terms.\n\nWe are glad to have you with us.\n\nRegards,\nInvoice X Pro Technology Team'}
  };
  stageSelect.onchange=()=>{const t=stageTemplates[stageSelect.value];if(t){subjectInput.value=t.subject;bodyText.value=t.body;}};
  stageSelect.dispatchEvent(new Event('change'));
  let records=[];
  const getState=r=>String(r.state||r.profile?.state||r.applicant?.state||r.applicant?.State||'State not provided').trim()||'State not provided';
  const getName=r=>r.profile?.fullName||r.applicant?.fullName||r.applicant?.name||r.applicant?.collectedName||'Applicant';
  const getEmail=r=>r.applicantEmail||r.profile?.email||r.applicant?.email||r.applicant?.collectedEmail||'';
  const getPosition=r=>r.opportunityTitle||r.applicant?.position||r.applicant?.role||'Team opportunity';
  const render=()=>{
    const selected=stateSelect.value||'all';
    const shown=records.filter(r=>selected==='all'||r.state===selected);
    const host=ixpTeamEl('ixptEmailApplicantList');
    if(!shown.length){host.innerHTML='<div class="ixpt-empty">No applicants found for this state.</div>';return;}
    const groups={};shown.forEach(r=>(groups[r.state]||(groups[r.state]=[])).push(r));
    host.innerHTML=Object.keys(groups).sort().map(st=>'<section style="margin-top:16px"><div class="ixpt-top"><h3>'+E(st)+'</h3><span class="ixpt-pill">'+groups[st].length+' applicant(s)</span></div><div class="ixpt-table-wrap"><table class="ixpt-table"><thead><tr><th>Applicant</th><th>Opportunity / position</th><th>Email status</th><th>Action</th></tr></thead><tbody>'+groups[st].map(r=>'<tr><td><b>'+E(r.name)+'</b><br><span class="ixpt-sub">'+E(r.email||'No email recorded')+'</span><br><span class="ixpt-sub">'+E(r.sourceLabel)+'</span></td><td>'+E(r.position)+'</td><td>'+E(r.emailStatus||'Not sent')+'</td><td><button class="ixpt-btn primary" data-send-app-email="'+E(r.id)+'" data-source="'+E(r.source)+'" '+(!r.email?'disabled':'')+'>'+(r.emailStatus==='accepted'?'Send again':'Send Email')+'</button></td></tr>').join('')+'</tbody></table></div></section>').join('');
    host.querySelectorAll('[data-send-app-email]').forEach(btn=>btn.onclick=async()=>{
      const r=records.find(x=>x.id===btn.dataset.sendAppEmail&&x.source===btn.dataset.source);if(!r)return;
      if(!r.email){ixpTeamToast('This applicant has no email address on record.');return;}
      const subject=subjectInput.value.trim();
      let message=bodyText.value.trim();
      if(!subject||!message){ixpTeamToast('Enter an email subject and message first.');return;}
      message=message.replace(/\{\{name\}\}/g,r.name).replace(/\{\{position\}\}/g,r.position).replace(/\{\{state\}\}/g,r.state);
      if(!confirm('Send an individual email to '+r.name+' at '+r.email+'?'))return;
      btn.disabled=true;btn.textContent='Sending…';
      try{
        if(!currentUser||currentUserDoc?.role!=='admin')throw new Error('Administrator access is required.');
        const token=await currentUser.getIdToken(true);
        const response=await fetch(IXP_PUSH_WORKER_URL+'/admin/application-email',{method:'POST',headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({to:r.email,subject,text:message,stage:stageSelect.value,applicantName:r.name,applicationId:r.id,source:r.source})});
        const result=await response.json().catch(()=>({}));
        if(!response.ok||result.ok===false)throw new Error(result.error||result.message||('Email service returned HTTP '+response.status));
        const col=r.source==='website'?'teamApplications':'externalTeamApplications';
        await updateDoc(doc(db,col,r.id),{emailStatus:'accepted',emailSentAt:serverTimestamp(),emailSubject:subject,emailStage:stageSelect.value,emailSentBy:currentUser.uid});
        r.emailStatus='accepted';btn.textContent='Send again';ixpTeamToast('Brevo accepted the email request for '+r.email+'. Inbox delivery is not yet confirmed.');
        try{await ixpTeamLog('application_email_accepted',r.id,{source:r.source,to:r.email,subject,stage:stageSelect.value});}catch(_){}
        render();
      }catch(err){btn.disabled=false;btn.textContent='Retry Email';ixpTeamToast(err.message||'Could not send email');console.error('Application email error',err);}
    });
  };
  try{
    const [siteSnap,formSnap]=await Promise.all([getDocs(collection(db,'teamApplications')),getDocs(collection(db,'externalTeamApplications'))]);
    siteSnap.forEach(d=>{const v=d.data()||{};records.push({id:d.id,source:'website',sourceLabel:'Website application',name:getName(v),email:getEmail(v),position:getPosition(v),state:getState(v),emailStatus:v.emailStatus==='accepted'?'accepted':(v.emailStatus||'Not sent')});});
    formSnap.forEach(d=>{const v=d.data()||{};records.push({id:d.id,source:'external',sourceLabel:'Google Form application',name:getName(v),email:getEmail(v),position:getPosition(v),state:getState(v),emailStatus:v.emailStatus==='accepted'?'accepted':(v.emailStatus||'Not sent')});});
    records.sort((a,b)=>a.state.localeCompare(b.state)||a.name.localeCompare(b.name));
    const states=[...new Set(records.map(r=>r.state))].sort();stateSelect.innerHTML='<option value="all">All states ('+records.length+')</option>'+states.map(st=>'<option value="'+E(st)+'">'+E(st)+' ('+records.filter(r=>r.state===st).length+')</option>').join('');
    stateSelect.onchange=render;render();
    ixpTeamEl('ixptEmailRefresh').onclick=()=>ixpTeamRenderEmailCentre(root);
  }catch(err){ixpTeamEl('ixptEmailApplicantList').innerHTML=ixpTeamMsg(err.message||'Could not load applicants','err');}
}
async function ixpTeamAdminTab(tab){const root=ixpTeamEl("ixptAdminTab");root.innerHTML='<div class="ixpt-empty">Loading…</div>';if(tab==="external"){await ixpTeamRenderExternal(root);return}if(tab==="email"){await ixpTeamRenderEmailCentre(root);return}try{const d=await ixpTeamFetchAll();if(tab==="overview"){const pending=d.teamPaymentProofs.filter(x=>x.status==="pending").length;root.innerHTML='<div class="ixpt-statgrid"><div class="ixpt-stat"><b>'+d.teamOpportunities.length+'</b><span>Opportunities</span></div><div class="ixpt-stat"><b>'+d.teamApplications.length+'</b><span>Applications</span></div><div class="ixpt-stat"><b>'+d.teamMembers.length+'</b><span>Team members</span></div><div class="ixpt-stat"><b>'+d.teamReferrals.length+'</b><span>Referrals</span></div><div class="ixpt-stat"><b>'+pending+'</b><span>Proofs pending</span></div><div class="ixpt-stat"><b>₦'+d.teamPayouts.reduce((s,x)=>s+Number(x.amount||0),0).toLocaleString()+'</b><span>Total recorded payouts</span></div></div><div class="ixpt-card"><h3>Quick actions</h3><div class="ixpt-actions"><button class="ixpt-btn alt" id="ixptCreateOpp">Create opportunity</button><button class="ixpt-btn ghost" id="ixptRefreshAdmin">Refresh</button></div></div>';ixpTeamEl("ixptCreateOpp").onclick=()=>ixpTeamOpportunityEditor();ixpTeamEl("ixptRefreshAdmin").onclick=()=>ixpTeamAdminTab("overview");return}
if(tab==="opps"){root.innerHTML='<div class="ixpt-card"><div class="ixpt-top"><h3>Opportunities</h3><button class="ixpt-btn alt" id="ixptCreateOpp2">+ New opportunity</button></div><div class="ixpt-table-wrap"><table class="ixpt-table"><thead><tr><th>Opportunity</th><th>Status</th><th>Applicants</th><th>Slots</th><th>Commission</th><th>Link</th><th></th></tr></thead><tbody>'+d.teamOpportunities.map(o=>'<tr><td><b>'+ixpTeamEsc(o.title)+'</b><br><small>'+ixpTeamEsc(o.roleType||"")+'</small></td><td>'+ixpTeamEsc(ixpTeamOpportunityStatus(o))+'</td><td>'+Number(o.applicantCount||0)+'</td><td>'+ixpTeamEsc(o.maxSelected||"—")+'</td><td>'+ixpTeamEsc(o.commissionMode||"10%")+'</td><td><button class="ixpt-btn ghost" data-copy-o="'+ixpTeamEsc(o.slug)+'">Copy</button></td><td><button class="ixpt-btn primary" data-edit-o="'+o.id+'">Edit</button></td></tr>').join("")+'</tbody></table></div></div>';ixpTeamEl("ixptCreateOpp2").onclick=()=>ixpTeamOpportunityEditor();root.querySelectorAll("[data-copy-o]").forEach(b=>b.onclick=async()=>{await navigator.clipboard?.writeText(ixpTeamPublicUrl(b.dataset.copyO));ixpTeamToast("Link copied")});root.querySelectorAll("[data-edit-o]").forEach(b=>b.onclick=()=>ixpTeamOpportunityEditor(d.teamOpportunities.find(x=>x.id===b.dataset.editO)));return}
if(tab==="apps"){root.innerHTML='<div class="ixpt-card"><h3>All applications</h3><div class="ixpt-table-wrap"><table class="ixpt-table"><thead><tr><th>Applicant</th><th>Opportunity</th><th>Status</th><th>Applied</th><th></th></tr></thead><tbody>'+d.teamApplications.map(a=>'<tr><td><b>'+ixpTeamEsc(a.profile?.fullName||a.applicantEmail)+'</b><br>'+ixpTeamEsc(a.profile?.phone||"")+'</td><td>'+ixpTeamEsc(a.opportunityTitle)+'</td><td>'+ixpTeamEsc(a.status)+'</td><td>'+ixpTeamDate(a.createdAt)+'</td><td><button class="ixpt-btn primary" data-app="'+a.id+'">Review</button></td></tr>').join("")+'</tbody></table></div></div>';root.querySelectorAll("[data-app]").forEach(b=>b.onclick=()=>ixpTeamReviewApplication(d.teamApplications.find(x=>x.id===b.dataset.app),d.teamOpportunities.find(o=>o.id===d.teamApplications.find(x=>x.id===b.dataset.app)?.opportunityId)));return}
if(tab==="members"){root.innerHTML='<div class="ixpt-card"><div class="ixpt-top"><h3>Selected team members</h3><button class="ixpt-btn ghost" id="ixptSyncTeamCodes">Sync referral codes</button></div><div class="form-msg info" style="display:block;margin:8px 0">If members were selected before referral codes worked in business signup, click this once to fix their existing codes.</div><div class="ixpt-table-wrap"><table class="ixpt-table"><thead><tr><th>Name</th><th>Role</th><th>Referrals</th><th>Approved earnings</th><th>Commission</th><th>Status</th><th>Bank details</th><th>Actions</th></tr></thead><tbody>'+d.teamMembers.map(m=>{const rr=d.teamReferrals.filter(r=>r.memberUid===m.uid);const earn=rr.filter(r=>r.commissionStatus==="approved").reduce((s,r)=>s+Number(r.commissionAmount||0),0);return '<tr><td>'+ixpTeamEsc(m.fullName||m.email)+'</td><td>'+ixpTeamEsc(m.roleTitle)+'</td><td>'+rr.length+'</td><td>₦'+earn.toLocaleString()+'</td><td>'+(m.commissionMode==="fixed"?"₦"+Number(m.commissionValue||0).toLocaleString()+" fixed":(m.commissionRateOverride!==undefined&&m.commissionRateOverride!==null&&m.commissionRateOverride!==""?Number(m.commissionRateOverride)+"% override":Number(commissionRates.percent||IXP_TEAM.commissionDefault)+"% global"))+'</td><td>'+ixpTeamEsc(m.status||"active")+'</td><td>'+(m.accountNumber?'<span class="ixpt-pill live">On file</span>':'<span class="ixpt-pill">Missing</span>')+'</td><td><button class="ixpt-btn ghost" data-edit-commission="'+m.uid+'" style="padding:4px 10px;font-size:12px">Edit commission</button> <button class="ixpt-btn ghost" data-view-bank="'+m.uid+'" style="padding:4px 10px;font-size:12px">Bank details</button></td></tr>'}).join("")+'</tbody></table></div></div>';
  ixpTeamEl("ixptSyncTeamCodes").onclick=async()=>{
    const b=ixpTeamEl("ixptSyncTeamCodes");b.disabled=true;b.textContent="Syncing…";
    try{
      let count=0;
      for(const m of d.teamMembers){
        if(!m.referralCode) continue;
        await setDoc(doc(db,"teamReferralCodes",m.referralCode),{uid:m.uid,fullName:m.fullName||m.email||"",referralCode:m.referralCode});
        count++;
      }
      ixpTeamToast("Synced "+count+" Team Member referral code"+(count===1?"":"s")+".");
    }catch(err){ ixpTeamToast(err.message||"Could not sync referral codes"); }
    b.disabled=false;b.textContent="Sync referral codes";
  };
  root.querySelectorAll("[data-edit-commission]").forEach(btn=>btn.onclick=()=>{const m=d.teamMembers.find(x=>x.uid===btn.dataset.editCommission);ixpTeamEditMemberCommission(m);});
  root.querySelectorAll("[data-view-bank]").forEach(btn=>btn.onclick=()=>{
    const m=d.teamMembers.find(x=>x.uid===btn.dataset.viewBank);
    ixpTeamOpen("Bank details — "+(m.fullName||m.email),'<div class="ixpt-detail-list"><div class="ixpt-detail"><b>Bank name</b><br>'+ixpTeamEsc(m.bankName||"Not submitted yet")+'</div><div class="ixpt-detail"><b>Account name</b><br>'+ixpTeamEsc(m.accountName||"Not submitted yet")+'</div><div class="ixpt-detail"><b>Account number</b><br>'+ixpTeamEsc(m.accountNumber||"Not submitted yet")+'</div><div class="ixpt-detail"><b>Payout status</b><br>'+ixpTeamEsc(m.payoutStatus||"unpaid")+'</div></div>');
  });
  return}
if(tab==="leads"){const leads=(d.teamReferralLeads||[]).slice().sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));root.innerHTML='<div class="ixpt-card"><h3>Referral leads</h3><p class="ixpt-sub">Every time someone opens a Team Member referral link, it is logged here.</p>'+(leads.length?'<div class="ixpt-table-wrap"><table class="ixpt-table"><thead><tr><th>Team member</th><th>Opportunity</th><th>Referral code</th><th>Status</th><th>Source</th><th>Clicked</th></tr></thead><tbody>'+leads.map(l=>{const m=d.teamMembers.find(x=>x.uid===l.teamMemberUid);return '<tr><td>'+ixpTeamEsc(m?.fullName||l.teamMemberUid)+'</td><td>'+ixpTeamEsc(l.opportunitySlug||"")+'</td><td>'+ixpTeamEsc(l.referralCode||"")+'</td><td>'+ixpTeamEsc(l.status||"visitor")+'</td><td>'+ixpTeamEsc(l.source||"direct")+'</td><td>'+ixpTeamDate(l.createdAt)+'</td></tr>'}).join("")+'</tbody></table></div>':'<div class="ixpt-empty">No referral link clicks recorded yet.</div>')+'</div>';return}
if(tab==="tasks"){
  const tasks=(d.teamTasks||[]).slice().sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
  root.innerHTML='<div class="ixpt-card"><div class="ixpt-top"><h3>Tasks</h3><button class="ixpt-btn alt" id="ixptAssignTask">+ Assign task</button></div>'+(tasks.length?'<div class="ixpt-table-wrap"><table class="ixpt-table"><thead><tr><th>Member</th><th>Task</th><th>Due</th><th>Status</th><th>Points</th><th></th></tr></thead><tbody>'+tasks.map(t=>{const m=d.teamMembers.find(x=>x.uid===t.memberUid);return '<tr><td>'+ixpTeamEsc(m?.fullName||t.memberUid)+'</td><td>'+ixpTeamEsc(t.title)+'</td><td>'+ixpTeamEsc(t.dueDate||"—")+'</td><td>'+ixpTeamEsc(t.status)+'</td><td>'+t.points+'</td><td>'+(t.status==="submitted"?'<button class="ixpt-btn ghost" data-review-task="'+t.id+'" style="padding:4px 10px;font-size:12px">Review</button>':'')+'</td></tr>'}).join("")+'</tbody></table></div>':'<div class="ixpt-empty">No tasks yet.</div>')+'</div>';
  ixpTeamEl("ixptAssignTask").onclick=()=>ixpTeamAssignTaskForm(d.teamMembers);
  root.querySelectorAll("[data-review-task]").forEach(btn=>btn.onclick=()=>{
    const t=tasks.find(x=>x.id===btn.dataset.reviewTask);
    ixpTeamOpen("Review task",'<div class="ixpt-detail-list"><div class="ixpt-detail"><b>Task</b><br>'+ixpTeamEsc(t.title)+'</div><div class="ixpt-detail"><b>Submitted proof</b><br>'+ixpTeamEsc(t.proofText||"—")+'</div>'+(t.proofUrl?'<div class="ixpt-detail"><b>Link</b><br>'+ixpTeamEsc(t.proofUrl)+'</div>':'')+'</div><div class="ixpt-actions"><button class="ixpt-btn alt" id="ixptApproveTask">Approve</button><button class="ixpt-btn ghost" id="ixptRejectTask">Reject</button></div>');
    ixpTeamEl("ixptApproveTask").onclick=()=>ixpTeamReviewTask(t,"approved");
    ixpTeamEl("ixptRejectTask").onclick=()=>ixpTeamReviewTask(t,"rejected");
  });
  return;
}
if(tab==="crm"){
  const leads=(d.teamCrmLeads||[]).slice().sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
  root.innerHTML='<div class="ixpt-card"><h3>CRM leads (all Sales members)</h3>'+(leads.length?'<div class="ixpt-table-wrap"><table class="ixpt-table"><thead><tr><th>Member</th><th>Lead</th><th>Contact</th><th>Stage</th><th>Added</th></tr></thead><tbody>'+leads.map(l=>{const m=d.teamMembers.find(x=>x.uid===l.memberUid);return '<tr><td>'+ixpTeamEsc(m?.fullName||l.memberUid)+'</td><td>'+ixpTeamEsc(l.name)+'</td><td>'+ixpTeamEsc(l.contact||"—")+'</td><td>'+ixpTeamEsc(l.stage)+'</td><td>'+ixpTeamDate(l.createdAt)+'</td></tr>'}).join("")+'</tbody></table></div>':'<div class="ixpt-empty">No leads recorded yet.</div>')+'</div>';
  return;
}
if(tab==="leaderboard"){
  const rows=d.teamMembers.map(m=>{
    const refs=d.teamReferrals.filter(r=>r.memberUid===m.uid&&r.commissionStatus==="approved");
    const tasksApproved=d.teamTasks.filter(t=>t.memberUid===m.uid&&t.status==="approved").length;
    const points=refs.length*10+tasksApproved*1;
    return {name:m.fullName||m.email,role:m.roleTitle,points,earned:refs.reduce((s,r)=>s+Number(r.commissionAmount||0),0)};
  }).sort((a,b)=>b.points-a.points);
  root.innerHTML='<div class="ixpt-card"><h3>Leaderboard (full detail)</h3>'+(rows.length?'<div class="ixpt-table-wrap"><table class="ixpt-table"><thead><tr><th>#</th><th>Name</th><th>Role</th><th>Rank</th><th>Points</th><th>Total approved earnings</th></tr></thead><tbody>'+rows.map((r,i)=>{const rank=ixpTeamRankFor(r.points);return '<tr><td>'+(i+1)+'</td><td>'+ixpTeamEsc(r.name)+'</td><td>'+ixpTeamEsc(r.role||"")+'</td><td>'+rank.label+'</td><td>'+r.points+'</td><td>₦'+r.earned.toLocaleString()+'</td></tr>'}).join("")+'</tbody></table></div>':'<div class="ixpt-empty">No members yet.</div>')+'</div>';
  return;
}

if(tab==="proofs"){root.innerHTML='<div class="ixpt-card"><h3>Payment proofs</h3><div class="ixpt-table-wrap"><table class="ixpt-table"><thead><tr><th>Member</th><th>Client</th><th>Amount</th><th>Status</th><th>Submitted</th><th></th></tr></thead><tbody>'+d.teamPaymentProofs.map(p=>'<tr><td>'+ixpTeamEsc(p.memberName)+'</td><td>'+ixpTeamEsc(p.clientName)+'<br>'+ixpTeamEsc(p.clientEmail)+'</td><td>₦'+Number(p.amount||0).toLocaleString()+'</td><td>'+ixpTeamEsc(p.status)+'</td><td>'+ixpTeamDate(p.createdAt)+'</td><td><button class="ixpt-btn primary" data-proof="'+p.id+'">Review</button></td></tr>').join("")+'</tbody></table></div></div>';root.querySelectorAll("[data-proof]").forEach(b=>b.onclick=()=>ixpTeamReviewProof(d.teamPaymentProofs.find(x=>x.id===b.dataset.proof)));return}
if(tab==="payroll"){const win=ixpTeamPayoutWindow();const rows=d.teamMembers.map(m=>{const rr=d.teamReferrals.filter(r=>r.memberUid===m.uid&&r.commissionStatus==="approved");const amount=rr.reduce((s,r)=>s+Number(r.commissionAmount||0),0);const paidThisMonth=d.teamPayouts.find(p=>p.memberUid===m.uid&&p.monthKey===win.monthKey&&p.status==="paid");return '<tr><td>'+ixpTeamEsc(m.fullName||m.email)+'</td><td>'+ixpTeamEsc(m.roleTitle)+'</td><td>'+rr.length+'</td><td>₦'+amount.toLocaleString()+'</td><td>'+(paidThisMonth?'Paid ✓':ixpTeamEsc(m.payoutStatus||"Not paid"))+'</td><td><button class="ixpt-btn ghost" data-paymsg="'+m.id+'">Copy payment message</button> <button class="ixpt-btn alt" data-recordpay="'+m.id+'" '+(paidThisMonth?'disabled':'')+'>Record payout</button></td></tr>'});
root.innerHTML='<div class="ixpt-card"><h3>'+win.label+' payroll</h3>'+
  (win.inWindow
    ?'<div class="ixpt-msg ok">You are inside the payout window: day '+win.start+'–'+win.lastDay+' of '+win.lastDay+' ('+win.label+'). Payouts are due now.</div>'
    :'<div class="ixpt-msg">Payout window for '+win.label+' opens on day '+win.start+' (the last 7 calendar days of this month, day '+win.lastDay+').</div>')+
  '<p class="ixpt-sub">Review earnings for the month. Pay manually via bank transfer, then record the payout below.</p>'+
  '<div class="ixpt-table-wrap"><table class="ixpt-table"><thead><tr><th>Member</th><th>Role</th><th>Verified referrals</th><th>Approved earnings</th><th>Status</th><th></th></tr></thead><tbody>'+rows.join("")+'</tbody></table></div>'+
  '<div class="ixpt-section"><h3>Payout history</h3>'+(d.teamPayouts.length?'<div class="ixpt-table-wrap"><table class="ixpt-table"><thead><tr><th>Member</th><th>Month</th><th>Amount</th><th>Reference</th><th>Status</th><th>Date</th></tr></thead><tbody>'+d.teamPayouts.slice().sort((a,b)=>(b.createdAt?.toMillis?.()||0)-(a.createdAt?.toMillis?.()||0)).map(p=>{const mm=d.teamMembers.find(x=>x.uid===p.memberUid);return '<tr><td>'+ixpTeamEsc(mm?.fullName||p.memberUid)+'</td><td>'+ixpTeamEsc(p.monthLabel||p.monthKey)+'</td><td>₦'+Number(p.amount||0).toLocaleString()+'</td><td>'+ixpTeamEsc(p.reference||"—")+'</td><td>'+ixpTeamEsc(p.status)+'</td><td>'+ixpTeamDate(p.createdAt)+'</td></tr>'}).join("")+'</tbody></table></div>':'<div class="ixpt-empty">No payouts recorded yet.</div>')+'</div>'+
'</div>';
root.querySelectorAll("[data-paymsg]").forEach(b=>b.onclick=()=>{const m=d.teamMembers.find(x=>x.id===b.dataset.paymsg);const rr=d.teamReferrals.filter(r=>r.memberUid===m.uid&&r.commissionStatus==="approved");const amount=rr.reduce((s,r)=>s+Number(r.commissionAmount||0),0);ixpTeamOpen("Payment message",'<textarea style="width:100%;min-height:180px">Hello '+ixpTeamEsc(m.fullName||"there")+', your Invoice X Pro Team earnings for '+win.label+' are ₦'+amount.toLocaleString()+'. Thank you for your work and contribution.</textarea>')});
root.querySelectorAll("[data-recordpay]").forEach(b=>b.onclick=()=>{const m=d.teamMembers.find(x=>x.id===b.dataset.recordpay);const rr=d.teamReferrals.filter(r=>r.memberUid===m.uid&&r.commissionStatus==="approved");const amount=rr.reduce((s,r)=>s+Number(r.commissionAmount||0),0);ixpTeamRecordPayoutForm(m,amount,win)});
return}
if(tab==="settings"){
  let cur={};try{const s=await getDoc(doc(db,"teamSettings","main"));if(s.exists())cur=s.data();}catch(e){}
  root.innerHTML='<div class="ixpt-card"><h3>Team settings</h3><form id="ixptSettingsForm" class="ixpt-form">'+
    '<div class="ixpt-field"><label>Admin WhatsApp number *</label><input name="adminWhatsApp" value="'+ixpTeamEsc(cur.adminWhatsApp||IXP_TEAM.adminWhatsApp)+'" required></div>'+
    '<div class="ixpt-field"><label>Default commission (%)</label><input name="commissionDefault" type="number" min="0" value="'+ixpTeamEsc(IXP_TEAM.commissionDefault)+'"></div>'+
    '<div class="ixpt-field"><label>Team policies (shown to applicants/members)</label><textarea name="policies" rows="6">'+ixpTeamEsc(cur.policies||"")+'</textarea></div>'+
    '<div id="ixptSettingsMsg"></div><button class="ixpt-btn primary" type="submit">Save settings</button></form></div>';
  ixpTeamEl("ixptSettingsForm").addEventListener("submit",async e=>{
    e.preventDefault();const fd=new FormData(e.target),msg=ixpTeamEl("ixptSettingsMsg");
    try{
      const commissionDefault=Number(fd.get("commissionDefault"));if(!Number.isFinite(commissionDefault)||commissionDefault<0||commissionDefault>100)throw new Error("Default commission must be between 0 and 100%.");
      const payload={adminWhatsApp:String(fd.get("adminWhatsApp")||"").trim(),commissionDefault,policies:String(fd.get("policies")||"").trim(),updatedAt:serverTimestamp(),updatedBy:currentUser.uid};
      await setDoc(doc(db,"teamSettings","main"),payload,{merge:true});
      await setDoc(doc(db,"settings","commissionRates"),{percent:commissionDefault,updatedAt:serverTimestamp(),updatedBy:currentUser.uid},{merge:true});commissionRates={percent:commissionDefault};
      const mainRate=$("ratePercent");if(mainRate)mainRate.value=commissionDefault;
      IXP_TEAM.adminWhatsApp=payload.adminWhatsApp;IXP_TEAM.commissionDefault=payload.commissionDefault;IXP_TEAM.policies=payload.policies;
      await ixpTeamLog("settings_updated",currentUser.uid,{});
      msg.innerHTML=ixpTeamMsg("Settings saved.");
    }catch(err){msg.innerHTML=ixpTeamMsg(err.message||"Could not save settings","err")}
  });
  return
}
}catch(e){root.innerHTML=ixpTeamMsg(e.message||"Could not load Team data","err")}}
function ixpTeamRecordPayoutForm(m,approvedAmount,win){
  ixpTeamOpen("Record payout — "+ (m.fullName||m.email),
    '<div class="ixpt-alert">This does not transfer money. Use it after you have manually paid the member by bank transfer.</div>'+
    '<div class="ixpt-detail-list"><div class="ixpt-detail"><b>Bank</b><br>'+ixpTeamEsc(m.bankName||"—")+'</div><div class="ixpt-detail"><b>Account name</b><br>'+ixpTeamEsc(m.accountName||"—")+'</div><div class="ixpt-detail"><b>Account number</b><br>'+ixpTeamEsc(m.accountNumber||"—")+'</div></div>'+
    '<form id="ixptPayoutForm" class="ixpt-form"><div class="ixpt-field"><label>Amount paid (₦) *</label><input name="amount" type="number" min="0" step="0.01" value="'+ixpTeamEsc(approvedAmount||0)+'" required></div>'+
    '<div class="ixpt-field"><label>Payment reference</label><input name="reference"></div>'+
    '<div class="ixpt-field"><label>Payment date *</label><input name="paymentDate" type="date" value="'+new Date().toISOString().slice(0,10)+'" required></div>'+
    '<div class="ixpt-field"><label>Notes</label><textarea name="notes" rows="2"></textarea></div>'+
    '<div id="ixptPayoutMsg"></div><button class="ixpt-btn primary" type="submit">Mark as paid</button></form>'
  );
  ixpTeamEl("ixptPayoutForm").addEventListener("submit",async e=>{
    e.preventDefault();const fd=new FormData(e.target),msg=ixpTeamEl("ixptPayoutMsg");
    try{
      msg.innerHTML="Saving…";
      const amount=Number(fd.get("amount"))||0;
      const payoutRef=await addDoc(collection(db,"teamPayouts"),{
        memberUid:m.uid,memberName:m.fullName||m.email,roleTitle:m.roleTitle||"",
        method:"BANK TRANSFER",amount,bankName:m.bankName||"",accountName:m.accountName||"",accountNumber:m.accountNumber||"",
        reference:String(fd.get("reference")||"").trim(),paymentDate:String(fd.get("paymentDate")||""),
        notes:String(fd.get("notes")||"").trim(),monthKey:win.monthKey,monthLabel:win.label,
        status:"paid",createdBy:currentUser.uid,createdAt:serverTimestamp(),updatedAt:serverTimestamp()
      });
      await setDoc(doc(db,"teamMembers",m.uid),{payoutStatus:"paid",lastPayoutAt:serverTimestamp(),lastPayoutId:payoutRef.id},{merge:true});
      await ixpTeamLog("payout_recorded",m.uid,{amount,monthKey:win.monthKey});
      msg.innerHTML=ixpTeamMsg("Payout recorded.");ixpTeamToast("Payout recorded for "+(m.fullName||m.email));
      setTimeout(()=>{ixpTeamClose();ixpTeamAdminTab("payroll")},700);
    }catch(err){msg.innerHTML=ixpTeamMsg(err.message||"Could not record payout","err")}
  });
}
function ixpTeamQuestionToLine(x){const type=x.type||"long";const opts=(x.options||[]).join(",");return type+"|"+(x.label||"")+(["select","multi"].includes(type)?"|"+opts:"")}
function ixpTeamParseQuestionLine(line){const parts=String(line).split("|").map(s=>s.trim());const knownTypes=["short","long","number","yesno","select","multi"];let type="long",label,options=[];if(parts.length>1&&knownTypes.includes((parts[0]||"").toLowerCase())){type=parts[0].toLowerCase();label=parts[1]||"";options=(parts[2]||"").split(",").map(s=>s.trim()).filter(Boolean);}else{label=line.trim();}return {label,required:true,type,options}}
function ixpTeamOpportunityEditor(o={}){const edit=!!o.id;const q=(o.applicationQuestions||[{label:"What makes you a good fit for this role?",required:true,type:"long"}]).map(ixpTeamQuestionToLine).join("\n");ixpTeamOpen(edit?"Edit opportunity":"Create opportunity",'<form id="ixptOppForm" class="ixpt-form"><div class="ixpt-two"><div class="ixpt-field"><label>Opportunity title *</label><input name="title" value="'+ixpTeamEsc(o.title||"")+'" required></div><div class="ixpt-field"><label>Role type *</label><input name="roleType" value="'+ixpTeamEsc(o.roleType||"")+'" placeholder="Social Media Manager" required></div><div class="ixpt-field"><label>Team category *</label><select name="category"><option value="growth" '+(o.category==="growth"||!o.category?'selected':'')+'>Growth</option><option value="sales" '+(o.category==="sales"?'selected':'')+'>Sales</option><option value="representative" '+(o.category==="representative"?'selected':'')+'>Representative</option><option value="general" '+(o.category==="general"?'selected':'')+'>General</option></select></div><div class="ixpt-field"><label>Country</label><input name="country" value="'+ixpTeamEsc(o.country||"Nigeria")+'" required></div><div class="ixpt-field"><label>Minimum age</label><input name="minAge" type="number" value="'+ixpTeamEsc(o.minAge||"")+'"></div><div class="ixpt-field"><label>Maximum age</label><input name="maxAge" type="number" value="'+ixpTeamEsc(o.maxAge||"")+'"></div><div class="ixpt-field"><label>Maximum selected slots</label><input name="maxSelected" type="number" min="1" value="'+ixpTeamEsc(o.maxSelected||"")+'"></div><div class="ixpt-field"><label>Maximum applicants</label><input name="maxApplicants" type="number" min="1" value="'+ixpTeamEsc(o.maxApplicants||"")+'"></div><div class="ixpt-field"><label>Commission mode</label><select name="commissionMode"><option '+(o.commissionMode==="percentage"||!o.commissionMode?'selected':'')+' value="percentage">Percentage of verified payment</option><option '+(o.commissionMode==="fixed"?'selected':'')+' value="fixed">Fixed per verified payment</option><option '+(o.commissionMode==="custom"?'selected':'')+' value="custom">Custom</option></select></div><div class="ixpt-field"><label>Commission value</label><input name="commissionValue" type="number" value="'+ixpTeamEsc(o.commissionValue??10)+'"></div><div class="ixpt-field"><label>Status</label><select name="status"><option value="open" '+(o.status!=="closed"?'selected':'')+'>Open</option><option value="paused" '+(o.status==="paused"?'selected':'')+'>Paused</option><option value="closed" '+(o.status==="closed"?'selected':'')+'>Closed</option></select></div></div><div class="ixpt-field"><label>Short description *</label><textarea name="shortDescription" required>'+ixpTeamEsc(o.shortDescription||"")+'</textarea></div><div class="ixpt-field"><label>Full description</label><textarea name="description" rows="4">'+ixpTeamEsc(o.description||"")+'</textarea></div><div class="ixpt-field"><label>Responsibilities</label><textarea name="responsibilities" rows="5">'+ixpTeamEsc(o.responsibilities||"")+'</textarea></div><div class="ixpt-field"><label>Requirements & restrictions</label><textarea name="requirements" rows="5">'+ixpTeamEsc(o.requirements||"")+'</textarea></div><div class="ixpt-field"><label>Payment summary shown to applicants</label><input name="paymentSummary" value="'+ixpTeamEsc(o.paymentSummary||"")+'" placeholder="10% of verified client payment"></div><div class="ixpt-field"><label>Application questions — one per line</label><div style="font-size:11px;color:rgba(15,26,46,.6);margin-bottom:4px">Format: <code>type|Question text|option1,option2</code> (options only needed for select/multi). Types: short, long, number, yesno, select, multi. A line with no <code>|</code> is treated as a long-text question.</div><textarea name="questions" rows="5" placeholder="short|How many years of experience do you have?&#10;select|Which platforms do you manage?|Instagram,TikTok,Twitter,Facebook&#10;yesno|Do you have prior remote work experience?">'+ixpTeamEsc(q)+'</textarea></div><div class="ixpt-field"><label><input type="checkbox" name="published" '+(o.published!==false?'checked':'')+'> Publish this opportunity</label></div><button class="ixpt-btn primary">'+(edit?'Save changes':'Create opportunity')+'</button><div id="ixptOppMsg"></div></form>');ixpTeamEl("ixptOppForm").addEventListener("submit",async e=>{e.preventDefault();const fd=new FormData(e.target),title=String(fd.get("title")).trim(),slug=ixpTeamSlug(title),questions=String(fd.get("questions")||"").split("\n").map(x=>x.trim()).filter(Boolean).map(ixpTeamParseQuestionLine);const payload={title,slug,roleType:String(fd.get("roleType")),category:String(fd.get("category")||"growth"),country:String(fd.get("country")||"Nigeria"),minAge:Number(fd.get("minAge"))||null,maxAge:Number(fd.get("maxAge"))||null,maxSelected:Number(fd.get("maxSelected"))||null,maxApplicants:Number(fd.get("maxApplicants"))||null,commissionMode:String(fd.get("commissionMode")),commissionValue:Number(fd.get("commissionValue"))||10,shortDescription:String(fd.get("shortDescription")),description:String(fd.get("description")||""),responsibilities:String(fd.get("responsibilities")||""),requirements:String(fd.get("requirements")||""),paymentSummary:String(fd.get("paymentSummary")||""),applicationQuestions:questions,published:e.target.published.checked,status:String(fd.get("status")),applicantCount:o.applicantCount||0,selectedCount:o.selectedCount||0,updatedAt:serverTimestamp()};try{if(edit)await updateDoc(doc(db,"teamOpportunities",o.id),payload);else{payload.createdAt=serverTimestamp();await addDoc(collection(db,"teamOpportunities"),payload)}ixpTeamClose();ixpTeamAdminTab("opps");ixpTeamToast(edit?"Opportunity updated":"Opportunity created")}catch(err){ixpTeamEl("ixptOppMsg").innerHTML=ixpTeamMsg(err.message||"Could not save opportunity","err")}})}
function ixpTeamReviewApplication(a,o){if(!a)return;const profile=a.profile||{};ixpTeamOpen("Review application",'<div class="ixpt-detail-list">'+Object.entries(profile).map(([k,v])=>'<div class="ixpt-detail"><b>'+ixpTeamEsc(k)+'</b><br>'+ixpTeamEsc(v)+'</div>').join("")+'</div><div class="ixpt-section"><h3>Custom answers</h3><pre style="white-space:pre-wrap;font-size:12px">'+ixpTeamEsc(JSON.stringify(a.customAnswers||{},null,2))+'</pre></div><div class="ixpt-actions"><button class="ixpt-btn ghost" id="ixptUnderReview">Under review</button><button class="ixpt-btn ghost" id="ixptShortlist">Shortlist</button><button class="ixpt-btn alt" id="ixptSelect">Select</button><button class="ixpt-btn ghost" id="ixptReject">Reject</button></div>');ixpTeamEl("ixptUnderReview").onclick=()=>ixpTeamSetApplication(a,o,"under_review");ixpTeamEl("ixptShortlist").onclick=()=>ixpTeamSetApplication(a,o,"shortlisted");ixpTeamEl("ixptSelect").onclick=()=>ixpTeamSetApplication(a,o,"selected");ixpTeamEl("ixptReject").onclick=()=>ixpTeamSetApplication(a,o,"rejected")}
async function ixpTeamSetApplication(a,o,status){
  try{
    if(status==="selected"){
      if(!a?.applicantUid) throw new Error("Applicant account UID is missing.");
      const agreementSnap=await getDoc(doc(db,"teamAgreements",a.id));
      if(!agreementSnap.exists() || agreementSnap.data()?.accepted!==true || agreementSnap.data()?.applicantUid!==a.applicantUid){
        await updateDoc(doc(db,"teamApplications",a.id),{status:"offer_pending",updatedAt:serverTimestamp()});
        try{await addDoc(collection(db,"notifications"),{userId:a.applicantUid,title:"Your Invoice X Pro offer is ready",body:"Please sign in to review and accept your role agreement before activation.",type:"recruitment-agreement",read:false,createdAt:serverTimestamp()});}catch(_){}
        ixpTeamToast("Offer issued. The applicant must accept the agreement before activation.");
        ixpTeamClose();ixpTeamAdminTab("apps");return;
      }
      const photoSnap=await getDoc(doc(db,"recruitmentPhotos",a.applicantUid));
      if(!photoSnap.exists() || !photoSnap.data()?.fileId) throw new Error("Applicant photograph is required before activation.");
      const memberRef=doc(db,"teamMembers",a.applicantUid);
      const existing=await getDoc(memberRef);
      if(existing.exists()){ixpTeamToast("This applicant is already a Team Member.");return;}
      const referralCode=(ixpTeamSlug(a.profile?.username||a.profile?.fullName)+"-"+a.applicantUid.slice(-6)).toUpperCase();
      const link=ixpTeamPublicUrl(o?.slug||a.opportunitySlug,a.applicantUid,referralCode);
      const batch=writeBatch(db);
      batch.set(memberRef,{
        uid:a.applicantUid,teamMemberId:a.applicantUid,fullName:a.profile?.fullName||a.applicantEmail,email:a.applicantEmail,
        username:a.profile?.username||"",phone:a.profile?.phone||"",whatsapp:a.profile?.whatsapp||"",
        country:a.profile?.country||"Nigeria",state:a.profile?.state||"",city:a.profile?.city||"",age:Number(a.profile?.age)||null,
        gender:a.profile?.gender||"",skills:a.profile?.skills||"",experience:a.profile?.experience||"",
        socialMedia:a.profile?.socialMedia||"",linkedin:a.profile?.linkedin||"",
        bankName:a.profile?.bankName||"",accountName:a.profile?.accountName||"",accountNumber:a.profile?.accountNumber||"",
        roleTitle:o?.title||a.opportunityTitle,roleType:o?.roleType||"",category:o?.category||"growth",opportunityId:o?.id||a.opportunityId,opportunitySlug:o?.slug||a.opportunitySlug,
        referralCode,referralLink:link,commissionMode:o?.commissionMode||"percentage",commissionValue:Number(o?.commissionValue??commissionRates.percent??IXP_TEAM.commissionDefault),
        paymentSummary:o?.paymentSummary||"Custom",paymentRules:o?.paymentRules||"",referralRules:o?.referralRules||"",
        codeOfConduct:o?.codeOfConduct||"",status:"active",payoutStatus:"unpaid",selectedAt:serverTimestamp(),updatedAt:serverTimestamp()
      });
      batch.set(doc(db,"teamReferralCodes",referralCode),{uid:a.applicantUid,fullName:a.profile?.fullName||a.applicantEmail,referralCode});
      batch.update(doc(db,"users",a.applicantUid),{role:"teamMember",teamStatus:"active",teamRole:o?.title||a.opportunityTitle,teamOpportunityId:o?.id||a.opportunityId,teamOpportunitySlug:o?.slug||a.opportunitySlug,teamSelectedAt:serverTimestamp(),updatedAt:serverTimestamp()});
      batch.update(doc(db,"teamApplications",a.id),{status:"selected",updatedAt:serverTimestamp()});
      if(o?.id) batch.update(doc(db,"teamOpportunities",o.id),{selectedCount:(Number(o.selectedCount)||0)+1,updatedAt:serverTimestamp()});
      batch.set(doc(collection(db,"teamAuditLogs")),{action:"member_selected",entityId:a.id,details:{role:a.opportunityTitle,uid:a.applicantUid},actorUid:currentUser.uid,actorRole:"admin",createdAt:serverTimestamp()});
      await batch.commit();
      ixpTeamToast("Applicant selected. They can now log in with the email and password created during application.");
    }else{
      await updateDoc(doc(db,"teamApplications",a.id),{status,updatedAt:serverTimestamp()});
      ixpTeamToast("Application updated.");
    }
    ixpTeamClose();ixpTeamAdminTab("apps");
  }catch(e){ixpTeamToast(e.message||"Could not update application")}
}
function ixpTeamEditMemberCommission(m){
  if(!m)return;
  const mode=m.commissionMode==="fixed"?"fixed":"percentage";
  const hasOverride=m.commissionRateOverride!==undefined&&m.commissionRateOverride!==null&&m.commissionRateOverride!=="";
  ixpTeamOpen("Commission — "+(m.fullName||m.email),
    '<form id="ixptMemberCommissionForm" class="ixpt-form"><div class="ixpt-alert">Changes apply to future verified payments only. Previously approved commissions remain unchanged.</div>'+
    '<div class="ixpt-field"><label>Commission method</label><select name="commissionMode"><option value="percentage" '+(mode==="percentage"?"selected":"")+'>Percentage of each verified payment</option><option value="fixed" '+(mode==="fixed"?"selected":"")+'>Fixed amount per verified payment</option></select></div>'+
    '<div class="ixpt-field" id="ixptMemberRateWrap"><label>Personal percentage override (0–100%). Leave blank to use global rate.</label><input name="commissionRateOverride" type="number" min="0" max="100" step="0.1" value="'+(hasOverride?ixpTeamEsc(m.commissionRateOverride):"")+'" placeholder="Use global rate"></div>'+
    '<div class="ixpt-field" id="ixptMemberFixedWrap"><label>Fixed commission amount (₦)</label><input name="commissionValue" type="number" min="0" step="0.01" value="'+ixpTeamEsc(m.commissionValue??0)+'"></div>'+
    '<div id="ixptMemberCommissionMsg"></div><button class="ixpt-btn primary" type="submit">Save commission settings</button></form>');
  const form=ixpTeamEl("ixptMemberCommissionForm"),modeInput=form.elements.commissionMode;
  const sync=()=>{ixpTeamEl("ixptMemberRateWrap").style.display=modeInput.value==="fixed"?"none":"block";ixpTeamEl("ixptMemberFixedWrap").style.display=modeInput.value==="fixed"?"block":"none";};
  modeInput.addEventListener("change",sync);sync();
  form.addEventListener("submit",async e=>{
    e.preventDefault();const fd=new FormData(form),chosen=String(fd.get("commissionMode")),raw=String(fd.get("commissionRateOverride")||"").trim(),fixed=Number(fd.get("commissionValue"));
    if(raw!==""&&(!Number.isFinite(Number(raw))||Number(raw)<0||Number(raw)>100)){ixpTeamEl("ixptMemberCommissionMsg").innerHTML=ixpTeamMsg("Percentage override must be between 0 and 100%.","err");return;}
    if(chosen==="fixed"&&(!Number.isFinite(fixed)||fixed<0)){ixpTeamEl("ixptMemberCommissionMsg").innerHTML=ixpTeamMsg("Enter a valid fixed commission amount.","err");return;}
    try{
      const update={commissionMode:chosen,commissionValue:chosen==="fixed"?fixed:Number(m.commissionValue??0),updatedAt:serverTimestamp(),commissionUpdatedBy:currentUser.uid};
      update.commissionRateOverride=raw===""?null:Number(raw);
      await updateDoc(doc(db,"teamMembers",m.uid),update);
      await ixpTeamLog("member_commission_updated",m.uid,{commissionMode:chosen,commissionRateOverride:update.commissionRateOverride,commissionValue:update.commissionValue});
      ixpTeamToast("Commission settings saved for "+(m.fullName||m.email)+".");ixpTeamClose();ixpTeamAdminTab("members");
    }catch(err){ixpTeamEl("ixptMemberCommissionMsg").innerHTML=ixpTeamMsg(err.message||"Could not save commission settings","err");}
  });
}
function ixpTeamReviewProof(p){if(!p)return;ixpTeamOpen("Payment verification",'<div class="ixpt-detail-list"><div class="ixpt-detail"><b>Member</b><br>'+ixpTeamEsc(p.memberName)+'</div><div class="ixpt-detail"><b>Client</b><br>'+ixpTeamEsc(p.clientName)+'<br>'+ixpTeamEsc(p.clientEmail)+'</div><div class="ixpt-detail"><b>Amount</b><br>₦'+Number(p.amount||0).toLocaleString()+'</div><div class="ixpt-detail"><b>Plan</b><br>'+ixpTeamEsc(p.plan)+'</div></div>'+(p.screenshot?'<div class="ixpt-section"><img class="ixpt-proof" src="'+p.screenshot+'" alt="Payment proof"></div>':'')+'<div class="ixpt-actions"><button class="ixpt-btn alt" id="ixptApproveProof">Approve & calculate commission</button><button class="ixpt-btn ghost" id="ixptHoldProof">Keep pending</button><button class="ixpt-btn ghost" id="ixptRejectProof">Reject</button><a class="ixpt-btn ghost" target="_blank" rel="noopener" href="https://wa.me/'+ixpTeamWaNumber(IXP_TEAM.adminWhatsApp)+'?text='+encodeURIComponent("Invoice X Pro Team: payment proof submitted by "+(p.memberName||"")+" for "+(p.clientName||"")+" — ₦"+Number(p.amount||0).toLocaleString()+". Please review in the dashboard.")+'">Open WhatsApp</a></div>');ixpTeamEl("ixptApproveProof").onclick=()=>ixpTeamApproveProof(p);ixpTeamEl("ixptHoldProof").onclick=()=>{ixpTeamClose()};ixpTeamEl("ixptRejectProof").onclick=()=>ixpTeamRejectProof(p)}
function ixpTeamCategoryLabel(cat){
  if(cat==="sales") return "Sales";
  if(cat==="representative") return "Representative";
  if(cat==="general") return "General";
  return "Growth";
}
function ixpTeamRankFor(points){
  points=Number(points)||0;
  if(points>=300) return {label:"Platinum",cls:"platinum"};
  if(points>=150) return {label:"Gold",cls:"gold"};
  if(points>=50) return {label:"Silver",cls:"silver"};
  return {label:"Bronze",cls:"bronze"};
}
// Recomputes a member's leaderboard-visible stats (points + this month's
// approved commission) from the real teamReferrals/teamTasks records, then
// writes only the safe, non-sensitive subset the rules allow anyone to read.
async function ixpTeamUpdateLeaderboardStats(uid){
  try{
    const mSnap=await getDoc(doc(db,"teamMembers",uid));
    if(!mSnap.exists()) return;
    const m=mSnap.data();
    const now=new Date(),monthStart=new Date(now.getFullYear(),now.getMonth(),1).getTime()/1000;
    const [rSnap,tSnap]=await Promise.all([
      getDocs(query(collection(db,"teamReferrals"),where("memberUid","==",uid))),
      getDocs(query(collection(db,"teamTasks"),where("memberUid","==",uid)))
    ]);
    let approvedRefs=0,approvedThisMonth=0;
    rSnap.forEach(d=>{const r=d.data();if(r.commissionStatus==="approved"){approvedRefs++;const t=r.approvedAt?.seconds||0;if(t>=monthStart)approvedThisMonth+=Number(r.commissionAmount||0);}});
    let approvedTasks=0;
    tSnap.forEach(d=>{if(d.data().status==="approved")approvedTasks++;});
    const points=approvedRefs*10+approvedTasks*1;
    await setDoc(doc(db,"teamLeaderboardStats",uid),{
      fullName:m.fullName||m.email||"Team Member",roleTitle:m.roleTitle||"",category:m.category||"growth",
      points,approvedThisMonth,updatedAt:serverTimestamp()
    });
  }catch(e){console.warn("Leaderboard stats update",e)}
}
function ixpTeamAssignTaskForm(members){
  const active=(members||[]).filter(m=>m.status==="active");
  if(!active.length){ixpTeamToast("No active Team Members to assign a task to.");return;}
  ixpTeamOpen("Assign task",'<form id="ixptTaskForm" class="ixpt-form"><div class="ixpt-field"><label>Team member *</label><select name="memberUid" required>'+active.map(m=>'<option value="'+m.uid+'">'+ixpTeamEsc(m.fullName||m.email)+' ('+ixpTeamEsc(m.roleTitle||"")+')</option>').join("")+'</select></div><div class="ixpt-field"><label>Task title *</label><input name="title" required></div><div class="ixpt-field"><label>Description</label><textarea name="description" rows="3"></textarea></div><div class="ixpt-two"><div class="ixpt-field"><label>Due date</label><input name="dueDate" type="date"></div><div class="ixpt-field"><label>Points</label><input name="points" type="number" min="1" value="1"></div></div><div id="ixptTaskMsg"></div><button class="ixpt-btn primary">Assign task</button></form>');
  ixpTeamEl("ixptTaskForm").addEventListener("submit",async e=>{
    e.preventDefault();const fd=new FormData(e.target),msg=ixpTeamEl("ixptTaskMsg");msg.innerHTML="Assigning…";
    try{
      await addDoc(collection(db,"teamTasks"),{memberUid:String(fd.get("memberUid")),title:String(fd.get("title")).trim(),description:String(fd.get("description")||"").trim(),dueDate:String(fd.get("dueDate")||""),points:Number(fd.get("points"))||1,status:"assigned",assignedBy:currentUser.uid,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
      try{await addDoc(collection(db,"notifications"),{userId:String(fd.get("memberUid")),title:"New task assigned",body:String(fd.get("title")),createdAt:serverTimestamp(),read:false,type:"team-task-assigned"});}catch(_){}
      ixpTeamToast("Task assigned.");ixpTeamClose();ixpTeamAdminTab("tasks");
    }catch(err){msg.innerHTML=ixpTeamMsg(err.message||"Could not assign task","err")}
  });
}
async function ixpTeamReviewTask(t,decision){
  try{
    await updateDoc(doc(db,"teamTasks",t.id),{status:decision,reviewedBy:currentUser.uid,reviewedAt:serverTimestamp(),updatedAt:serverTimestamp()});
    if(decision==="approved") await ixpTeamUpdateLeaderboardStats(t.memberUid);
    try{await addDoc(collection(db,"notifications"),{userId:t.memberUid,title:decision==="approved"?"Task approved":"Task rejected",body:t.title,createdAt:serverTimestamp(),read:false,type:"team-task-"+decision});}catch(_){}
    ixpTeamToast("Task "+decision+".");ixpTeamClose();ixpTeamAdminTab("tasks");
  }catch(err){ixpTeamToast(err.message||"Could not review task")}
}
async function ixpTeamApproveProof(p){
 try{
  const proofRef=doc(db,"teamPaymentProofs",p.id),referralRef=doc(db,"teamReferrals","proof-"+p.id);
  const memberRef=doc(db,"teamMembers",p.memberUid),settingsRef=doc(db,"settings","commissionRates");
  const result=await runTransaction(db,async tx=>{
    const proofSnap=await tx.get(proofRef);
    if(!proofSnap.exists()) throw new Error("Payment proof not found.");
    const proof=proofSnap.data();
    if(proof.status==="approved") return {alreadyApproved:true,amount:Number(proof.commissionAmount||0)};
    if(proof.status!=="pending") throw new Error("Only pending payment proofs can be approved.");
    const memberSnap=await tx.get(memberRef),settingsSnap=await tx.get(settingsRef),existing=await tx.get(referralRef);
    if(!memberSnap.exists()) throw new Error("Team member not found.");
    if(existing.exists()) throw new Error("A commission record already exists for this proof.");
    const m=memberSnap.data(),globalRate=Number(settingsSnap.exists()?settingsSnap.data().percent:commissionRates.percent);
    const hasOverride=m.commissionRateOverride!==undefined&&m.commissionRateOverride!==null&&m.commissionRateOverride!=="";
    const rate=hasOverride?Number(m.commissionRateOverride):(Number.isFinite(globalRate)?globalRate:50);
    const amount=Number(proof.amount||p.amount||0);
    if(!Number.isFinite(amount)||amount<=0) throw new Error("The verified payment amount is invalid.");
    const fixed=m.commissionMode==="fixed",rawCommission=fixed?Number(m.commissionValue||0):amount*rate/100;
    if(!Number.isFinite(rawCommission)||rawCommission<0) throw new Error("The member commission setting is invalid.");
    const commission=Math.round(rawCommission*100)/100;
    tx.set(referralRef,{memberUid:p.memberUid,memberName:m.fullName||m.email||p.memberName||"Team Member",
      clientEmail:proof.clientEmail||p.clientEmail||"",clientName:proof.clientName||p.clientName||"",
      amountPaid:amount,paidAmount:amount,plan:proof.plan||p.plan||"",paymentVerified:true,
      commissionAmount:commission,commissionRate:fixed?null:rate,commissionMode:fixed?"fixed":"percentage",
      commissionValue:fixed?commission:rate,commissionStatus:"approved",status:"approved",proofId:p.id,paymentProofId:p.id,
      verifiedBy:currentUser.uid,approvedBy:currentUser.uid,verifiedAt:serverTimestamp(),approvedAt:serverTimestamp(),createdAt:serverTimestamp()});
    // Keep this update within the fields permitted by the current Firestore
  // teamPaymentProofs rule. Commission mode/value are stored on the referral.
  tx.update(proofRef,{status:"approved",commissionAmount:commission,commissionRate:fixed?null:rate,
      verifiedBy:currentUser.uid,verifiedAt:serverTimestamp(),referralId:referralRef.id});
    return {alreadyApproved:false,amount:commission};
  });
  if(result.alreadyApproved) ixpTeamToast("This payment was already approved; no duplicate commission was added.");
  else{
    await addDoc(collection(db,"notifications"),{userId:p.memberUid,title:"Payment verified 🎉",
      body:"Your client payment of ₦"+Number(p.amount||0).toLocaleString()+" was verified. Commission added: ₦"+result.amount.toLocaleString()+".",
      createdAt:serverTimestamp(),read:false,type:"team-commission-approved"});
    ixpTeamToast("Payment approved. ₦"+result.amount.toLocaleString()+" commission recorded.");
  }
  await ixpTeamUpdateLeaderboardStats(p.memberUid);ixpTeamClose();ixpTeamAdminTab("proofs");
 }catch(e){ixpTeamToast(e.message||"Could not approve payment")}
}
async function ixpTeamRejectProof(p){try{await updateDoc(doc(db,"teamPaymentProofs",p.id),{status:"rejected",verifiedBy:currentUser.uid,verifiedAt:serverTimestamp()});ixpTeamToast("Payment proof rejected.");ixpTeamClose();ixpTeamAdminTab("proofs")}catch(e){ixpTeamToast(e.message||"Could not reject proof")}}
function ixpTeamShowPublic(slug=""){
  ixpTeamEl("landing")?.classList.add("hidden");ixpTeamEl("app-shell")?.classList.remove("active");
  ixpTeamEl("ixpTeamWorkspace")?.classList.add("hidden");ixpTeamEl("ixpTeamPublic")?.classList.remove("hidden");
  ixpTeamLoadPublic(slug);
  setTimeout(()=>{
    const hero=ixpTeamEl("ixptPublicHero");
    if(hero && !ixpTeamEl("ixptTeamLoginButton")){
      const b=document.createElement("div");b.className="ixpt-actions";b.style.marginTop="14px";
      b.innerHTML='<button class="ixpt-btn ghost" id="ixptTeamLoginButton">Team Member Login</button>';
      hero.appendChild(b);
      ixpTeamEl("ixptTeamLoginButton").onclick=()=>{
        ixpTeamOpen("Invoice X Pro Team Login",'<form id="ixptTeamLoginForm" class="ixpt-form"><div class="ixpt-alert">Selected Team Members use the same email and password they created during their application.</div><div class="ixpt-field"><label>Email *</label><input name="email" type="email" required autocomplete="username"></div><div class="ixpt-field"><label>Password *</label><input name="password" type="password" required autocomplete="current-password"></div><div id="ixptTeamLoginMsg"></div><button class="ixpt-btn primary">Login to Team dashboard</button><button type="button" class="ixpt-btn ghost" id="ixptTeamForgot" style="margin-top:8px">Forgot password?</button></form>');
        ixpTeamEl("ixptTeamLoginForm").onsubmit=async e=>{e.preventDefault();const fd=new FormData(e.target),m=ixpTeamEl("ixptTeamLoginMsg");m.innerHTML="Signing in…";try{await signInWithEmailAndPassword(auth,String(fd.get("email")).trim(),String(fd.get("password")));m.innerHTML=ixpTeamMsg("Login successful. Opening your dashboard…");setTimeout(ixpTeamClose,500)}catch(err){m.innerHTML=ixpTeamMsg(err.message||"Login failed","err")}};
        ixpTeamEl("ixptTeamForgot").onclick=async()=>{const email=ixpTeamEl("ixptTeamLoginForm").email.value.trim(),m=ixpTeamEl("ixptTeamLoginMsg");if(!email){m.innerHTML=ixpTeamMsg("Enter your email first.","err");return}try{await sendPasswordResetEmail(auth,email);m.innerHTML=ixpTeamMsg("Password reset email sent.")}catch(err){m.innerHTML=ixpTeamMsg(err.message||"Could not send reset email","err")}};
      };
    }
  },100);
}
function ixpTeamShowWorkspace(){ixpTeamEl("ixpTeamPublic")?.classList.add("hidden");ixpTeamEl("ixpTeamWorkspace")?.classList.remove("hidden");ixpTeamEl("ixptWorkspaceSub").textContent=currentUserDoc?.fullName?"Welcome, "+currentUserDoc.fullName:"Manage your Invoice X Pro Team opportunities.";ixpTeamLoadClient();ixpTeamLoadMember();ixpTeamLoadAdmin()}
ixpTeamEl("ixptPublicBack").onclick=()=>{ixpTeamEl("ixpTeamPublic").classList.add("hidden");if(currentUser)showAppShell(currentUserDoc?.role);else showLanding()};
ixpTeamEl("ixptWorkspaceBack").onclick=()=>{ixpTeamEl("ixpTeamWorkspace").classList.add("hidden");showAppShell(currentUserDoc?.role)};
function ixpTeamInjectNav(){
 const landingNav=document.querySelector("#landing nav > div");if(landingNav&&!document.getElementById("ixptNavBtn")){const b=document.createElement("button");b.id="ixptNavBtn";b.className="nav-cta";b.textContent="Team";b.style.cssText="background:var(--ink);color:#fff";b.onclick=()=>ixpTeamShowPublic();landingNav.prepend(b)}
 const clientDash=document.getElementById("clientDash");if(clientDash&&!document.getElementById("ixptClientDashCard")){const c=document.createElement("div");c.id="ixptClientDashCard";c.innerHTML=ixpTeamClientPanel();const target=clientDash.firstElementChild?.nextElementSibling||clientDash.firstElementChild;clientDash.insertBefore(c,target);document.getElementById("ixptOpenOpportunities").onclick=()=>ixpTeamShowPublic()}
 const adminDash=document.getElementById("adminDash");if(adminDash&&!document.getElementById("ixptAdminDashCard")){const c=document.createElement("div");c.id="ixptAdminDashCard";c.className="panel";c.innerHTML='<div class="panel-head"><h3>Invoice X Pro Team</h3><span class="hint">Opportunities, applications, members, referrals & payroll</span></div><button class="btn-primary" id="ixptOpenAdminTeam" style="max-width:250px">Open Team Management</button>';adminDash.prepend(c);document.getElementById("ixptOpenAdminTeam").onclick=()=>ixpTeamShowWorkspace()}
 const heroJoin=document.getElementById("ixptHeroJoinTeamBtn");if(heroJoin&&!heroJoin.dataset.wired){heroJoin.dataset.wired="1";heroJoin.onclick=()=>ixpTeamShowPublic()}
 const viewAll=document.getElementById("ixptLandingViewAll");if(viewAll&&!viewAll.dataset.wired){viewAll.dataset.wired="1";viewAll.onclick=()=>ixpTeamShowPublic()}
 ixpTeamRenderLandingJobs();
}
async function ixpTeamRenderLandingJobs(){
 const root=document.getElementById("ixptLandingJobs");if(!root)return;
 try{
   const snap=await getDocs(query(collection(db,"teamOpportunities"),where("published","==",true),where("status","in",["open","paused","closed"])));
   const opps=[];snap.forEach(d=>opps.push({id:d.id,...d.data()}));
   const open=opps.filter(o=>ixpTeamOpportunityStatus(o)==="open").sort((a,b)=>(a.displayOrder||999)-(b.displayOrder||999)).slice(0,6);
   if(!open.length){root.innerHTML='<div class="ixpt-empty">No open roles right now — check back soon.</div>';return}
   root.innerHTML=open.map(ixpTeamOpportunityCard).join("");
   root.querySelectorAll("[data-team-view]").forEach(b=>b.addEventListener("click",()=>ixpTeamShowPublic(b.dataset.teamView)));
   root.querySelectorAll("[data-team-copy]").forEach(b=>b.addEventListener("click",async()=>{await navigator.clipboard?.writeText(ixpTeamPublicUrl(b.dataset.teamCopy));ixpTeamToast("Opportunity link copied.")}));
 }catch(e){root.innerHTML='<div class="ixpt-empty">Could not load open roles.</div>';console.warn("Landing jobs",e)}
}
setTimeout(ixpTeamInjectNav,700);
try{const teamParam=new URLSearchParams(location.search).get("team");if(teamParam){setTimeout(()=>ixpTeamShowPublic(teamParam),900)}}catch(e){}
// Also expose a direct global hook for existing dashboard code/buttons.
window.openInvoiceXProTeam=ixpTeamShowPublic;

// ===== TEAM REFERRAL ATTRIBUTION + LEAD TRACKING =====
// (Everything below used to be duplicated inside a dead `window.ixpTeamX = ...`
// override block. Those assignments never actually took effect for any call made
// from elsewhere in this module -- a bare `ixpTeamX(...)` call always resolves to
// the function declared earlier in this same module scope, never to a same-named
// property stuck on `window`. The real, active versions now live inline above
// (ixpTeamPublicUrl, ixpTeamApplicationForm, ixpTeamOpenOpportunity,
// ixpTeamSubmitApplication, ixpTeamSetApplication, ixpTeamShowPublic,
// ixpTeamLoadMember). Only genuinely new, additive logic remains here.
const teamReferralKey="ixp_team_referral_attribution";
function teamAttr(){try{return JSON.parse(localStorage.getItem(teamReferralKey)||"null")}catch(e){return null}}
function saveTeamAttr(v){try{if(v)localStorage.setItem(teamReferralKey,JSON.stringify(v));}catch(e){}}
function clearTeamAttr(){try{localStorage.removeItem(teamReferralKey)}catch(e){}}

// Capture Team referral attribution + record a lead click as soon as a referral
// link (?team=slug&ref=memberUid&rc=referralCode) is opened. One lead per browser
// session per member so refreshing the page doesn't spam duplicate lead records.
(async function ixpTeamCaptureReferral(){
  try{
    const qp=new URLSearchParams(location.search), team=qp.get("team"), ref=qp.get("ref"), rc=qp.get("rc");
    if(!team || !ref) return;
    saveTeamAttr({teamSlug:team,memberUid:ref,referralCode:rc||null,capturedAt:Date.now()});
    if(!rc) return; // can't safely write a lead without the referral code the rule verifies against
    const sessionKey="ixp_team_lead_"+ref+"_"+team;
    if(sessionStorage.getItem(sessionKey)) return;
    if(currentUser && currentUser.uid===ref) return; // don't track a member clicking their own link
    await addDoc(collection(db,"teamReferralLeads"),{
      teamMemberUid:ref,teamMemberId:ref,referralCode:rc,opportunitySlug:team,
      anonymous:true,status:"visitor",source:document.referrer||"direct",
      landingUrl:location.href,createdAt:serverTimestamp()
    });
    sessionStorage.setItem(sessionKey,"1");
  }catch(e){ /* rule mismatch or offline -- never block the page for this */ }
})();

// Route a signed-in Team account (applicant or member) straight into the Team
// workspace. This is a second, additive onAuthStateChanged listener -- it does
// not replace or interfere with the existing Admin/Rep/Client routing.
onAuthStateChanged(auth, async user=>{
  if(!user || window.__isVerifyMode) return;
  try{
    const us=await getDoc(doc(db,"users",user.uid));
    if(!us.exists()) return;
    const d=us.data();
    if(d.role!=="teamMember" && d.role!=="teamApplicant") return;
    currentUser=user;currentUserDoc=d;
    showAppShell("client");
    setTimeout(()=>{
      ixpTeamShowWorkspace();
      const sub=ixpTeamEl("ixptWorkspaceSub");
      if(sub) sub.textContent=d.role==="teamMember"?"Welcome, "+(d.fullName||user.email)+" — "+(d.teamRole||"Team Member"):"Welcome, "+(d.fullName||user.email)+" — Application pending review";
    },250);
  }catch(e){console.warn("Team auth routing",e)}
});


/* ================= INVOICE X PRO VIDEO STUDIO — NO STORAGE EDITION =================
   Uses the existing Firebase Auth + Firestore instance. Video bytes stay in
   this browser's IndexedDB; Firestore stores metadata only. No Storage SDK.
*/
(function initIXPVideoStudio(){
  const $s = id => document.getElementById(id);
  const MAX_FILE_BYTES = 250 * 1024 * 1024;
  const DB_NAME = "ixp-video-studio-local";
  const DB_VERSION = 1;
  let studioUser = null, studioAllowed = false, studioAdmin = false;
  let accessUnsubs = [], recorder = null, captureStream = null, recordingChunks = [];
  let selectedUpload = null, selectedProject = null, currentObjectUrl = null;
  let localDbPromise = null;

  function studioMessage(id, message, kind=""){
    const node=$s(id); if(!node) return;
    node.textContent=message; node.className="ixps-status"+(kind?" "+kind:"");
  }
  function openLocalDb(){
    if(localDbPromise) return localDbPromise;
    localDbPromise=new Promise((resolve,reject)=>{
      if(!window.indexedDB){reject(new Error("This browser does not support local video storage."));return;}
      const req=indexedDB.open(DB_NAME,DB_VERSION);
      req.onupgradeneeded=()=>{const d=req.result;if(!d.objectStoreNames.contains("videos"))d.createObjectStore("videos",{keyPath:"key"});};
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||new Error("Could not open local video storage."));
    });
    return localDbPromise;
  }
  async function localPut(key,blob,name){
    const d=await openLocalDb();return new Promise((resolve,reject)=>{const tx=d.transaction("videos","readwrite");tx.objectStore("videos").put({key,blob,name,type:blob.type||"application/octet-stream",size:blob.size,savedAt:Date.now()});tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error||new Error("Could not save video locally."));tx.onabort=()=>reject(tx.error||new Error("Local save was interrupted."));});
  }
  async function localGet(key){
    const d=await openLocalDb();return new Promise((resolve,reject)=>{const tx=d.transaction("videos","readonly"),r=tx.objectStore("videos").get(key);r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>reject(r.error||new Error("Could not read local video."));});
  }
  async function localDelete(key){
    const d=await openLocalDb();return new Promise((resolve,reject)=>{const tx=d.transaction("videos","readwrite");tx.objectStore("videos").delete(key);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error||new Error("Could not delete local video."));});
  }
  function formatBytes(n){if(!Number(n))return "0 B";const u=["B","KB","MB","GB"];let i=0,v=n;while(v>=1024&&i<u.length-1){v/=1024;i++;}return v.toFixed(i?1:0)+" "+u[i];}
  function dateLabel(ts){try{const d=ts?.toDate?ts.toDate():ts?new Date(ts):new Date();return d.toLocaleString();}catch(_){return "";}}
  function safeText(v){return String(v??"");}
  function closeObjectUrl(){if(currentObjectUrl){URL.revokeObjectURL(currentObjectUrl);currentObjectUrl=null;}}
  function stopCaptureTracks(){if(captureStream){captureStream.getTracks().forEach(t=>t.stop());captureStream=null;}}
  function showLauncher(show){const b=$s("ixpStudioLauncher");if(b)b.style.display=show?"inline-flex":"none";}
  function lockStudio(){studioAllowed=false;showLauncher(false);if(!$s("ixpStudioOverlay").classList.contains("hidden"))closeStudio();}
  function clearAccessListeners(){accessUnsubs.forEach(fn=>{try{fn()}catch(_){}});accessUnsubs=[];}
  function updateAccess(userDoc,memberDoc){
    studioAdmin=userDoc?.role==="admin";
    const activeMember=userDoc?.role==="teamMember"&&memberDoc?.status==="active";
    studioAllowed=!!(studioAdmin||activeMember);
    showLauncher(studioAllowed);
    if($s("ixpsAccessBadge"))$s("ixpsAccessBadge").textContent=studioAdmin?"Administrator access":activeMember?"Active team member":"Access unavailable";
    if(!studioAllowed)lockStudio();
  }
  function watchAccess(user){
    clearAccessListeners();studioUser=user;
    if(!user){lockStudio();studioUser=null;return;}
    const userRef=doc(db,"users",user.uid);
    let latestUser=null,latestMember=null;
    const evaluate=()=>updateAccess(latestUser,latestMember);
    accessUnsubs.push(onSnapshot(userRef,s=>{latestUser=s.exists()?s.data():null;if(latestUser?.role==="admin"){latestMember=null;evaluate();}else if(latestUser?.role==="teamMember"){evaluate();}else{latestMember=null;evaluate();}},err=>{console.warn("Studio user access check",err);lockStudio();}));
    const memberRef=doc(db,"teamMembers",user.uid);
    accessUnsubs.push(onSnapshot(memberRef,s=>{latestMember=s.exists()?s.data():null;evaluate();},err=>{console.warn("Studio membership access check",err);latestMember=null;evaluate();}));
  }
  async function saveProjectFile(file,title,category,sourceLabel="upload"){
    if(!studioUser||!studioAllowed)throw new Error("Studio access is no longer active. Sign in with an approved Team account.");
    if(!file||!file.size)throw new Error("Choose a valid video file first.");
    if(file.size>MAX_FILE_BYTES)throw new Error("This version supports videos up to 250 MB per file. Choose a smaller file.");
    if(!file.type.startsWith("video/")&&!/\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name))throw new Error("Please choose a video file.");
    const fallbackName=sourceLabel==="screen-recording"?"Screen recording "+new Date().toISOString().replace(/[:.]/g,"-")+".webm":"video-file";
    const fileName=String(file.name||fallbackName).slice(0,180);
    const key=studioUser.uid+"_"+Date.now()+"_"+Math.random().toString(36).slice(2,9);
    await localPut(key,file,fileName);
    try{
      const ref=await addDoc(collection(db,"videoStudioProjects"),{
        ownerUid:studioUser.uid,title:(title||fileName).trim().slice(0,90),category:(category||"General recording").slice(0,60),
        fileName,fileSize:file.size,mimeType:file.type||"application/octet-stream",localKey:key,
        source:sourceLabel,createdAt:serverTimestamp(),updatedAt:serverTimestamp()
      });
      await loadProjects();return ref.id;
    }catch(err){try{await localDelete(key)}catch(_){}throw err;}
  }
  async function loadProjects(){
    const root=$s("ixpsProjectList");if(!root||!studioUser||!studioAllowed)return;
    root.innerHTML='<div class="ixps-empty">Loading your projects…</div>';
    try{
      // The ownerUid filter is required by the Firestore rule for non-admin members.
      const snap=await getDocs(query(collection(db,"videoStudioProjects"),where("ownerUid","==",studioUser.uid)));
      const items=[];snap.forEach(d=>items.push({id:d.id,...d.data()}));
      items.sort((a,b)=>{const x=a.createdAt?.toMillis?a.createdAt.toMillis():0,y=b.createdAt?.toMillis?b.createdAt.toMillis():0;return y-x;});
      root.innerHTML="";
      if(!items.length){root.innerHTML='<div class="ixps-empty">No projects yet. Record your screen or import a video to get started.</div>';return;}
      items.forEach(p=>{
        const card=document.createElement("article");card.className="ixps-project";
        const h=document.createElement("h3");h.textContent=p.title||p.fileName||"Untitled project";
        const meta=document.createElement("p");meta.textContent=(p.category||"Video")+" · "+formatBytes(p.fileSize||0);
        const name=document.createElement("p");name.textContent=p.fileName||"Video file";
        const date=document.createElement("p");date.textContent=dateLabel(p.createdAt);
        const btn=document.createElement("button");btn.className="ixps-btn primary";btn.textContent="Open project";btn.addEventListener("click",()=>openProject(p));
        card.append(h,meta,name,date,btn);root.appendChild(card);
      });
    }catch(err){root.innerHTML="";const box=document.createElement("div");box.className="ixps-empty";box.textContent="Could not load projects: "+(err.message||err);root.appendChild(box);}
  }
  async function openProject(project){
    selectedProject=project;$s("ixpsCurrentProject").classList.remove("ixps-hidden");$s("ixpsPreviewTitle").textContent=project.title||"Video project";
    $s("ixpsPreviewMeta").textContent=(project.fileName||"Video")+" · "+formatBytes(project.fileSize||0)+" · "+(project.category||"General");
    const stage=$s("ixpsPreviewStage");stage.innerHTML="";closeObjectUrl();
    try{
      const local=await localGet(project.localKey);
      if(!local?.blob){const msg=document.createElement("div");msg.className="placeholder";msg.textContent="The project details are available, but this video file is not stored in this browser. It may have been created on another device or local browser data may have been cleared. Re-import the original video on this device.";stage.appendChild(msg);$s("ixpsDownloadProject").disabled=true;studioMessage("ixpsPreviewStatus","Original video not found on this device.","error");return;}
      currentObjectUrl=URL.createObjectURL(local.blob);const video=document.createElement("video");video.controls=true;video.playsInline=true;video.src=currentObjectUrl;stage.appendChild(video);$s("ixpsDownloadProject").disabled=false;studioMessage("ixpsPreviewStatus","Video loaded from this device.","ok");
    }catch(err){studioMessage("ixpsPreviewStatus",err.message||"Could not load video.","error");}
  }
  async function downloadCurrent(){
    if(!selectedProject)return;
    const local=await localGet(selectedProject.localKey);if(!local?.blob){studioMessage("ixpsPreviewStatus","Video file is not present on this device.","error");return;}
    const u=URL.createObjectURL(local.blob),a=document.createElement("a");a.href=u;a.download=selectedProject.fileName||"invoice-x-pro-video.webm";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);
  }
  async function deleteCurrent(){
    if(!selectedProject||!confirm("Delete this project and its local video from this device?"))return;
    try{await deleteDoc(doc(db,"videoStudioProjects",selectedProject.id));try{await localDelete(selectedProject.localKey)}catch(_){}$s("ixpsCurrentProject").classList.add("ixps-hidden");selectedProject=null;closeObjectUrl();await loadProjects();}
    catch(err){studioMessage("ixpsPreviewStatus","Delete failed: "+(err.message||err),"error");}
  }
  async function startRecording(){
    if(!studioAllowed||!studioUser){alert("Only active Invoice X Pro Team members and administrators can use Video Studio.");return;}
    if(!navigator.mediaDevices?.getDisplayMedia||!window.MediaRecorder){studioMessage("ixpsRecordStatus","This browser does not support screen recording. Try desktop Chrome or Edge over HTTPS.","error");return;}
    try{
      captureStream=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:30},audio:true});
      const mimeCandidates=["video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm"];
      const mimeType=mimeCandidates.find(t=>MediaRecorder.isTypeSupported(t))||"";
      recorder=mimeType?new MediaRecorder(captureStream,{mimeType}):new MediaRecorder(captureStream);
      recordingChunks=[];recorder.ondataavailable=e=>{if(e.data&&e.data.size)recordingChunks.push(e.data);};
      recorder.onerror=e=>studioMessage("ixpsRecordStatus","Recording error: "+(e.error?.message||"unknown error"),"error");
      recorder.onstop=async()=>{
        const blob=new Blob(recordingChunks,{type:recorder.mimeType||"video/webm"});recordingChunks=[];stopCaptureTracks();
        $s("ixpsStartRecord").disabled=false;$s("ixpsPauseRecord").disabled=true;$s("ixpsResumeRecord").disabled=true;$s("ixpsStopRecord").disabled=true;
        if(!blob.size){studioMessage("ixpsRecordStatus","No recording data was produced.","error");return;}
        if(blob.size>MAX_FILE_BYTES){studioMessage("ixpsRecordStatus","Recording is larger than 250 MB and was not saved. Record a shorter clip.","error");return;}
        try{await saveProjectFile(blob,$s("ixpsRecordTitle").value||"Screen recording","Screen recording","screen-recording");studioMessage("ixpsRecordStatus","Recording saved to this device and project details synced.","ok");}
        catch(err){studioMessage("ixpsRecordStatus","Could not save recording: "+(err.message||err),"error");}
      };
      captureStream.getVideoTracks()[0].addEventListener("ended",()=>{if(recorder&&recorder.state!=="inactive")recorder.stop();});
      const preview=document.createElement("video");preview.autoplay=true;preview.muted=true;preview.playsInline=true;preview.srcObject=captureStream;$s("ixpsRecordStage").innerHTML="";$s("ixpsRecordStage").appendChild(preview);
      recorder.start(1000);$s("ixpsStartRecord").disabled=true;$s("ixpsPauseRecord").disabled=false;$s("ixpsStopRecord").disabled=false;studioMessage("ixpsRecordStatus","Recording in progress. Keep this page open until you stop and save.","ok");
    }catch(err){stopCaptureTracks();studioMessage("ixpsRecordStatus",err.message||"Screen capture was cancelled or unavailable.","error");}
  }
  function stopRecording(){if(recorder&&recorder.state!=="inactive")recorder.stop();}
  function pauseRecording(){if(recorder?.state==="recording"){recorder.pause();$s("ixpsPauseRecord").disabled=true;$s("ixpsResumeRecord").disabled=false;studioMessage("ixpsRecordStatus","Recording paused.");}}
  function resumeRecording(){if(recorder?.state==="paused"){recorder.resume();$s("ixpsPauseRecord").disabled=false;$s("ixpsResumeRecord").disabled=true;studioMessage("ixpsRecordStatus","Recording resumed.","ok");}}
  function closeStudio(){if(recorder&&recorder.state!=="inactive"){if(!confirm("A recording is in progress. Stop and save it before leaving Video Studio?"))return;stopRecording();} $s("ixpStudioOverlay").classList.add("hidden");document.body.style.overflow="";closeObjectUrl();}
  function openStudio(){if(!studioAllowed){alert("Video Studio is available only to active Invoice X Pro Team members and administrators.");return;}$s("ixpStudioOverlay").classList.remove("hidden");document.body.style.overflow="hidden";loadProjects();}
  window.ixpOpenStudio=openStudio;
  $s("ixpStudioLauncher").addEventListener("click",openStudio);$s("ixpsClose").addEventListener("click",closeStudio);$s("ixpsClosePreview").addEventListener("click",()=>{$s("ixpsCurrentProject").classList.add("ixps-hidden");selectedProject=null;closeObjectUrl();});
  document.querySelectorAll(".ixps-tab").forEach(btn=>btn.addEventListener("click",()=>{document.querySelectorAll(".ixps-tab").forEach(x=>x.classList.toggle("active",x===btn));document.querySelectorAll(".ixps-panel").forEach(x=>x.classList.add("ixps-hidden"));$s("ixpsPanel-"+btn.dataset.tab).classList.remove("ixps-hidden");if(btn.dataset.tab==="projects")loadProjects();}));
  $s("ixpsStartRecord").addEventListener("click",startRecording);$s("ixpsPauseRecord").addEventListener("click",pauseRecording);$s("ixpsResumeRecord").addEventListener("click",resumeRecording);$s("ixpsStopRecord").addEventListener("click",stopRecording);
  $s("ixpsChooseVideo").addEventListener("click",()=>$s("ixpsVideoFile").click());
  $s("ixpsVideoFile").addEventListener("change",e=>{selectedUpload=e.target.files?.[0]||null;$s("ixpsSelectedFile").textContent=selectedUpload?selectedUpload.name+" · "+formatBytes(selectedUpload.size):"No file selected.";$s("ixpsUploadTitle").value=selectedUpload?.name?.replace(/\.[^.]+$/,"")||"";$s("ixpsSaveUpload").disabled=!selectedUpload;studioMessage("ixpsUploadStatus",selectedUpload&&selectedUpload.size>MAX_FILE_BYTES?"File exceeds the 250 MB limit.":"");if(selectedUpload&&selectedUpload.size>MAX_FILE_BYTES)$s("ixpsSaveUpload").disabled=true;});
  $s("ixpsSaveUpload").addEventListener("click",async()=>{if(!selectedUpload)return;$s("ixpsSaveUpload").disabled=true;studioMessage("ixpsUploadStatus","Saving video locally and syncing project details…");try{await saveProjectFile(selectedUpload,$s("ixpsUploadTitle").value||selectedUpload.name,$s("ixpsUploadCategory").value,"upload");selectedUpload=null;$s("ixpsVideoFile").value="";$s("ixpsSelectedFile").textContent="No file selected.";studioMessage("ixpsUploadStatus","Video saved to this device. Project details are synced.","ok");}catch(err){studioMessage("ixpsUploadStatus",err.message||"Upload failed.","error");}finally{$s("ixpsSaveUpload").disabled=!selectedUpload;}});
  $s("ixpsRefreshProjects").addEventListener("click",loadProjects);$s("ixpsDownloadProject").addEventListener("click",()=>downloadCurrent().catch(e=>studioMessage("ixpsPreviewStatus",e.message||"Download failed.","error")));$s("ixpsDeleteProject").addEventListener("click",deleteCurrent);
  window.addEventListener("beforeunload",()=>{if(recorder&&recorder.state!=="inactive")try{recorder.stop()}catch(_){}stopCaptureTracks();closeObjectUrl();});
  onAuthStateChanged(auth,user=>watchAccess(user));
})();



// ================= MEDIA & PROMOTION HUB =============================
// Separate public library. Video bytes are uploaded directly to Cloudinary
// (never Firebase Storage), or the admin can paste a hosted video URL.
(function initMediaPromotionHub(){
 const $m=id=>document.getElementById(id);
 const overlay=$m('ixpMediaOverlay'); if(!overlay)return;
 const categories=['Official Advertisements','Product Demonstrations','Business Promotion','Representative Promotion','Tutorials','Success Stories','Social Media Videos'];
 let mediaItems=[],mediaAdminItems=[],mediaAdmin=false,editing=null;
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const msg=t=>{$m('ixpmStatus').textContent=t||''};
 const isSafeUrl=v=>{try{const u=new URL(v);return u.protocol==='https:'||u.protocol==='http:'}catch(_){return false}};
 const cloudCfgKey='ixp_media_cloudinary_config_v1';
 function getCloudConfig(){try{return JSON.parse(localStorage.getItem(cloudCfgKey)||'{}')}catch(_){return {}}}
 function loadCloudConfig(){const c=getCloudConfig();$m('ixpmCloudName').value=c.cloudName||'';$m('ixpmUploadPreset').value=c.uploadPreset||'';}
 function saveCloudConfig(){const cloudName=$m('ixpmCloudName').value.trim(),uploadPreset=$m('ixpmUploadPreset').value.trim();if(!cloudName||!uploadPreset){msg('Enter both Cloudinary cloud name and unsigned upload preset to enable file uploads.');return false;}localStorage.setItem(cloudCfgKey,JSON.stringify({cloudName,uploadPreset}));msg('Cloudinary upload settings saved on this browser.');return true;}
 function openHub(){overlay.classList.add('open');document.body.style.overflow='hidden';loadPublic();if(mediaAdmin)loadAdmin()}
 function closeHub(){overlay.classList.remove('open');document.body.style.overflow=''}
 async function loadPublic(){
  const root=$m('ixpmVideoGrid');root.innerHTML='<div class="ixpm-empty">Loading videos…</div>';
  try{const snap=await getDocs(query(collection(db,'promotionalVideos'),where('published','==',true)));mediaItems=[];snap.forEach(d=>mediaItems.push({id:d.id,...d.data()}));mediaItems.sort((a,b)=>(Number(!!b.featured)-Number(!!a.featured))||((b.sortOrder||0)-(a.sortOrder||0))||((b.createdAt?.seconds||0)-(a.createdAt?.seconds||0)));renderPublic();}
  catch(err){root.innerHTML='<div class="ixpm-empty">Could not load videos. Check the promotionalVideos Firestore read rule and published-video query. '+esc(err.message||'')+'</div>';}
 }
 function cardHtml(v,admin=false){const thumb=isSafeUrl(v.thumbnailUrl||'')?`<img loading="lazy" src="${esc(v.thumbnailUrl)}" alt="${esc(v.title)} thumbnail">`:'<span style="font-size:38px">▶</span>';return `<article class="ixpm-card"><div class="ixpm-thumb">${thumb}</div><div class="ixpm-cardbody"><div class="ixpm-meta">${esc(v.category||'Promotional video')}${v.featured?' · ★ FEATURED':''}${admin?' · '+(v.published?'PUBLISHED':'UNPUBLISHED'):''}</div><h3>${esc(v.title)}</h3><p>${esc(v.description||'Official Invoice X Pro promotional video.')}</p><div class="ixpm-cardactions"><button class="ixpm-btn dark" data-play="${esc(v.id)}" type="button">▶ Watch</button>${v.downloadEnabled&&v.videoUrl?`<a class="ixpm-btn" href="${esc(v.videoUrl)}" target="_blank" rel="noopener noreferrer" download>↓ Download / Open</a>`:''}${!admin?`<button class="ixpm-btn" data-share="${esc(v.id)}" type="button">Share</button>`:`<button class="ixpm-btn" data-edit="${esc(v.id)}" type="button">Edit</button><button class="ixpm-btn" data-delete="${esc(v.id)}" type="button">Delete</button>`}</div></div></article>`}
 function renderPublic(){const term=$m('ixpmSearch').value.trim().toLowerCase(),cat=$m('ixpmCategory').value;const items=mediaItems.filter(v=>(!cat||v.category===cat)&&(!term||[v.title,v.description,v.category].join(' ').toLowerCase().includes(term)));$m('ixpmVideoGrid').innerHTML=items.length?items.map(v=>cardHtml(v)).join(''):'<div class="ixpm-empty">No published videos match your search yet. Please check back soon.</div>';}
 async function loadAdmin(){if(!mediaAdmin)return;try{const snap=await getDocs(collection(db,'promotionalVideos'));const all=[];snap.forEach(d=>all.push({id:d.id,...d.data()}));mediaAdminItems=all.sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));$m('ixpmAdminList').innerHTML=mediaAdminItems.length?mediaAdminItems.map(v=>cardHtml(v,true)).join(''):'<div class="ixpm-empty">No promotional videos have been added.</div>'; }catch(err){$m('ixpmAdminList').innerHTML='<div class="ixpm-empty">Admin list unavailable: '+esc(err.message||'')+'</div>';}}
 function resetForm(){editing=null;$m('ixpmForm').reset();loadCloudConfig();$m('ixpmEditId').value='';$m('ixpmPublished').checked=true;$m('ixpmDownload').checked=true;$m('ixpmSave').textContent='Publish video';$m('ixpmProgress').style.width='0';msg('');}
 function uploadToCloudinary(file){
  const cfg=getCloudConfig();if(!cfg.cloudName||!cfg.uploadPreset) return Promise.reject(new Error('Configure Cloudinary cloud name and unsigned upload preset first.'));
  return new Promise((resolve,reject)=>{
   const endpoint='https://api.cloudinary.com/v1_1/'+encodeURIComponent(cfg.cloudName)+'/video/upload';
   const form=new FormData();form.append('file',file);form.append('upload_preset',cfg.uploadPreset);form.append('folder','invoice-x-pro/promotional-videos');
   const xhr=new XMLHttpRequest();xhr.open('POST',endpoint);xhr.upload.onprogress=e=>{if(e.lengthComputable){const pct=Math.round(e.loaded/e.total*100);$m('ixpmProgress').style.width=pct+'%';msg('Uploading to Cloudinary… '+pct+'%');}};
   xhr.onload=()=>{let data={};try{data=JSON.parse(xhr.responseText||'{}')}catch(_){}if(xhr.status>=200&&xhr.status<300&&data.secure_url){resolve({url:data.secure_url,publicId:data.public_id||'',provider:'cloudinary'});}else reject(new Error(data.error?.message||'Cloudinary upload failed ('+xhr.status+'). Check your cloud name and unsigned preset.'));};
   xhr.onerror=()=>reject(new Error('Network error while uploading to Cloudinary.'));xhr.onabort=()=>reject(new Error('Upload cancelled.'));xhr.send(form);
  });
 }
 async function saveVideo(e){e.preventDefault();if(!mediaAdmin){msg('Administrator access is required.');return;}const title=$m('ixpmTitle').value.trim(),category=$m('ixpmCatInput').value,file=$m('ixpmVideoFile').files?.[0],url=$m('ixpmVideoUrl').value.trim();if(!title){msg('Enter a video title.');return;}if(!file&&!url&&!editing){msg('Choose a video file or provide an external video URL.');return;}if(file){if(!file.type.startsWith('video/')){msg('Please select a valid video file.');return;}if(file.size>250*1024*1024){msg('Video exceeds the 250 MB limit. Choose a smaller file.');return;}}
  if(url&&!isSafeUrl(url)){msg('Use a valid HTTP or HTTPS video URL.');return;}if($m('ixpmThumb').value.trim()&&!isSafeUrl($m('ixpmThumb').value.trim())){msg('Thumbnail must be an HTTP or HTTPS URL.');return;}
  const btn=$m('ixpmSave');btn.disabled=true;let videoUrl=url||(editing?.videoUrl||''),provider=url?'external':(editing?.provider||'external'),providerPublicId=url?'':(editing?.providerPublicId||'');
  try{
   if(file){const uploaded=await uploadToCloudinary(file);videoUrl=uploaded.url;provider=uploaded.provider;providerPublicId=uploaded.publicId;}
   const data={title,category,description:$m('ixpmDescription').value.trim(),videoUrl,videoType:file?'upload':(editing?.videoType||'external'),provider,providerPublicId,thumbnailUrl:$m('ixpmThumb').value.trim(),caption:$m('ixpmCaption').value.trim(),published:$m('ixpmPublished').checked,featured:$m('ixpmFeatured').checked,downloadEnabled:$m('ixpmDownload').checked,sortOrder:Number($m('ixpmSortOrder').value||0),updatedAt:serverTimestamp(),updatedBy:currentUser?.uid||''};
   if(editing){await updateDoc(doc(db,'promotionalVideos',editing.id),data);}else{data.createdAt=serverTimestamp();data.createdBy=currentUser?.uid||'';await addDoc(collection(db,'promotionalVideos'),data);}msg('Video saved successfully.');resetForm();await loadAdmin();await loadPublic();
  }catch(err){msg('Could not save video: '+(err.message||err));}finally{btn.disabled=false;}
 }
 function playVideo(id){const v=mediaItems.find(x=>x.id===id);if(!v)return;const content=$m('ixpmPlayerContent');let src=v.videoUrl||'';if(!isSafeUrl(src)){content.textContent='This video has no valid playback URL.';}else if(/youtube\.com|youtu\.be|vimeo\.com/.test(src)){let embed=src;if(src.includes('youtu.be/'))embed='https://www.youtube.com/embed/'+src.split('youtu.be/')[1].split(/[?&]/)[0];else if(src.includes('youtube.com/watch'))embed='https://www.youtube.com/embed/'+(new URL(src).searchParams.get('v')||'');else if(src.includes('vimeo.com/'))embed='https://player.vimeo.com/video/'+src.split('vimeo.com/')[1].split(/[?&]/)[0];content.innerHTML='<iframe title="'+esc(v.title)+'" src="'+esc(embed)+'" style="width:100%;aspect-ratio:16/9;border:0;border-radius:12px" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>';}else{content.innerHTML='<video class="ixpm-player" controls playsinline autoplay src="'+esc(src)+'"></video>';}const h=document.createElement('h3');h.textContent=v.title;content.appendChild(h);const p=document.createElement('p');p.textContent=v.description||'';content.appendChild(p);$m('ixpmPlayerModal').classList.add('open');}
 async function editVideo(id){const v=mediaAdminItems.find(x=>x.id===id);if(!v)return;editing=v;$m('ixpmEditId').value=id;$m('ixpmTitle').value=v.title||'';$m('ixpmCatInput').value=v.category||categories[0];$m('ixpmDescription').value=v.description||'';$m('ixpmVideoUrl').value=v.videoType==='external'?v.videoUrl||'':'';$m('ixpmThumb').value=v.thumbnailUrl||'';$m('ixpmCaption').value=v.caption||'';$m('ixpmPublished').checked=!!v.published;$m('ixpmFeatured').checked=!!v.featured;$m('ixpmDownload').checked=!!v.downloadEnabled;$m('ixpmSortOrder').value=String(v.sortOrder||0);$m('ixpmSave').textContent='Save changes';$m('ixpmAdminPanel').scrollIntoView({behavior:'smooth'});msg('Editing '+v.title+'. Select a new file to replace the current video, paste a new URL, or leave both blank to keep the current video.');}
 async function deleteVideo(id){const v=mediaAdminItems.find(x=>x.id===id);if(!v||!confirm('Remove “'+v.title+'” from the public Media Hub? The hosted file may need separate deletion in your video provider dashboard.'))return;try{await deleteDoc(doc(db,'promotionalVideos',id));await loadAdmin();await loadPublic();}catch(err){alert('Delete failed: '+(err.message||err));}}
 async function shareVideo(id){const v=mediaItems.find(x=>x.id===id);if(!v)return;const shareUrl=location.href.split('#')[0]+'#media-'+encodeURIComponent(id);const text=[v.title,v.caption||v.description||'Discover Invoice X Pro.',shareUrl].filter(Boolean).join('\n\n');if(navigator.share){try{await navigator.share({title:v.title,text,url:shareUrl});return}catch(e){if(e.name==='AbortError')return}}try{await navigator.clipboard.writeText(text);alert('Promotional caption and link copied.')}catch(_){prompt('Copy this promotional text:',text)}}
 $m('ixpMediaLauncher').addEventListener('click',openHub);$m('ixpmClose').addEventListener('click',closeHub);$m('ixpmOpenAdmin').addEventListener('click',()=>{$m('ixpmAdminPanel').style.display='block';loadCloudConfig();loadAdmin();});$m('ixpmHideAdmin').addEventListener('click',()=>{$m('ixpmAdminPanel').style.display='none'});$m('ixpmSearch').addEventListener('input',renderPublic);$m('ixpmCategory').addEventListener('change',renderPublic);$m('ixpmForm').addEventListener('submit',saveVideo);$m('ixpmReset').addEventListener('click',resetForm);$m('ixpmSaveCloudConfig').addEventListener('click',saveCloudConfig);$m('ixpmPlayerClose').addEventListener('click',()=>{$m('ixpmPlayerModal').classList.remove('open');$m('ixpmPlayerContent').innerHTML=''});
 document.addEventListener('click',e=>{const b=e.target.closest('[data-play],[data-edit],[data-delete],[data-share]');if(!b)return;if(b.dataset.play)playVideo(b.dataset.play);if(b.dataset.edit)editVideo(b.dataset.edit);if(b.dataset.delete)deleteVideo(b.dataset.delete);if(b.dataset.share)shareVideo(b.dataset.share)});
 function syncMediaAdmin(){mediaAdmin=!!(currentUser&&currentUserDoc?.role==='admin');$m('ixpmOpenAdmin').style.display=mediaAdmin?'inline-block':'none';if(mediaAdmin&&overlay.classList.contains('open'))loadAdmin();}
 window.addEventListener('ixp-user-profile-ready',syncMediaAdmin);onAuthStateChanged(auth,user=>{if(!user){mediaAdmin=false;$m('ixpmOpenAdmin').style.display='none';}else syncMediaAdmin();});
})();
