import { getApps, getApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

(() => {
  "use strict";

  const STORE_PREFIX = "ixp-rep-growth-local-v1:";
  const lessons = [
    {
      title: "Welcome to Invoice X Pro",
      time: "10–15 minutes",
      intro: "Understand the purpose of the representative role and the value Invoice X Pro offers businesses.",
      points: [
        "Represent Invoice X Pro professionally and honestly.",
        "Explain that the platform helps businesses create invoices and receipts and manage business documents.",
        "Never promise features, earnings, discounts or results that have not been officially confirmed.",
        "Refer customers to the official website and support channels when you are unsure."
      ],
      task: "Write a short introduction explaining who you are and why you are introducing Invoice X Pro to businesses."
    },
    {
      title: "Understand the product and packages",
      time: "15–20 minutes",
      intro: "Learn to explain the product before attempting to sell it.",
      points: [
        "Understand the difference between invoices and receipts.",
        "Know where to find the current official package prices and features.",
        "Explain the business problem a feature solves instead of simply listing features.",
        "Do not quote outdated prices or invent package benefits. Always check the live pricing page."
      ],
      task: "Choose one type of business and write down three ways Invoice X Pro could help it."
    },
    {
      title: "Approaching business owners",
      time: "15–20 minutes",
      intro: "Start conversations respectfully and focus on the business owner's needs.",
      points: [
        "Introduce yourself and ask whether the business currently uses an invoicing or receipt system.",
        "Ask permission before demonstrating the product.",
        "Keep the first explanation short and relevant.",
        "Respect a person's decision if they are not interested."
      ],
      task: "Practise a 30-second introduction to a shop owner."
    },
    {
      title: "Referral links and attribution",
      time: "10–15 minutes",
      intro: "Understand how to share your personal referral link and help customers use it correctly.",
      points: [
        "Use the referral link displayed in your official representative dashboard.",
        "Share the complete link rather than removing its referral code.",
        "Encourage customers to open the link before registering.",
        "Never create fake accounts, refer yourself, or manipulate referral records.",
        "Check your dashboard for recorded referrals and report suspected tracking issues."
      ],
      task: "Copy your referral link from the existing dashboard and practise sharing it with a test message. Do not create a fake customer account."
    },
    {
      title: "Find suitable business prospects",
      time: "15–20 minutes",
      intro: "Identify businesses that may genuinely benefit from an invoicing and receipt solution.",
      points: [
        "Consider shops, supermarkets, restaurants, fashion businesses, electronics sellers, distributors and service providers.",
        "Look for a genuine business need rather than contacting people indiscriminately.",
        "Prepare a simple list of prospects and record when you plan to follow up.",
        "Use contact information responsibly and do not send repeated unwanted messages."
      ],
      task: "Identify five business categories in your area that may benefit from the product."
    },
    {
      title: "Follow-up and handling questions",
      time: "15–20 minutes",
      intro: "Help interested businesses make an informed decision without pressure.",
      points: [
        "Ask what information the business owner still needs.",
        "Answer only questions you can verify from official product information.",
        "Share the official package information when discussing price.",
        "Follow up at a time the prospect agrees to.",
        "Do not claim a customer has subscribed until the payment is confirmed."
      ],
      task: "Write a polite follow-up message for a business owner who asked for more information."
    },
    {
      title: "Professional conduct and next steps",
      time: "10–15 minutes",
      intro: "Review the standards expected of an Invoice X Pro representative.",
      points: [
        "Be truthful about product capabilities, prices and commission arrangements.",
        "Protect customer information and never request passwords or payment PINs.",
        "Use approved marketing materials and the referral link assigned to your account.",
        "Keep records accurate and report technical or payment problems to the administrator.",
        "Use your official dashboard as the source of truth for your account and earnings."
      ],
      task: "Make a personal action plan for your first week of prospecting."
    }
  ];

  const resources = [
    {
      title: "First contact – WhatsApp",
      body: "Hello. My name is [Your Name], and I represent Invoice X Pro Technology. We provide a business invoicing and receipt solution that can help businesses organise their transaction documents. Would you be interested in seeing how it works? I can share the official details with you."
    },
    {
      title: "Short product introduction",
      body: "Invoice X Pro helps businesses create professional invoices and receipts and manage their business documentation. You can review the available features and packages on our official website: [Official Website Link]."
    },
    {
      title: "Follow-up message",
      body: "Hello [Name]. Thank you for taking time to learn about Invoice X Pro. I wanted to check whether you had any questions about the system or its available packages. I would be happy to help you find the official information you need."
    },
    {
      title: "Respectful closing message",
      body: "Thank you for considering Invoice X Pro. If it becomes useful to your business in the future, you can reach me through this conversation. Have a wonderful day."
    }
  ];

  const categories = [
    "Retail shop", "Supermarket", "Restaurant / food business", "Fashion / clothing",
    "Electronics", "Pharmacy", "Distributor / wholesaler", "Freelancer",
    "Professional service", "Other"
  ];

  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  })[ch]);

  const moneyText = value => {
    const raw = String(value || "").replace(/[^\d.-]/g, "");
    const n = Number(raw);
    return Number.isFinite(n) ? "₦" + n.toLocaleString("en-NG") : (value || "—");
  };

  function readState(uid) {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORE_PREFIX + uid) || "{}");
      return {
        completed: Array.isArray(parsed.completed) ? parsed.completed.filter(n => Number.isInteger(n) && n >= 0 && n < lessons.length) : [],
        prospects: Array.isArray(parsed.prospects) ? parsed.prospects.slice(0, 200) : []
      };
    } catch {
      return { completed: [], prospects: [] };
    }
  }

  function writeState(uid, state) {
    try {
      localStorage.setItem(STORE_PREFIX + uid, JSON.stringify(state));
      return true;
    } catch {
      return false;
    }
  }

  function referralLink() {
    const el = document.getElementById("repReferralLinkOut");
    return (el?.textContent || "").trim();
  }

  function render(root, uid, options = {}) {
    if (root.querySelector("#ixpRepGrowthCentre")) return;
    const state = readState(uid);
    const host = document.createElement("section");
    host.id = "ixpRepGrowthCentre";
    host.className = "ixprg-wrap";
    const isTeamMember = options.kind === "teamMember";
    const memberLink = String(options.referralLink || "").trim();
    host.innerHTML = `
      <div class="ixprg-hero">
        <div class="ixprg-kicker">Invoice X Pro · ${isTeamMember ? "Team Member Academy" : "Representative development"}</div>
        <div class="ixprg-hero-row">
          <div>
            <h2>${isTeamMember ? "Team Member Growth Centre" : "Representative Growth Centre"}</h2>
            <p>${isTeamMember ? "Your guided development experience — build confidence, understand your role and grow professionally with Invoice X Pro." : "Learn the product, improve your sales conversations and organise your prospecting."}</p>
          </div>
          <span class="ixprg-pill">YOUR GROWTH JOURNEY</span>
        </div>
        <div class="ixprg-hero-art" aria-hidden="true"><span class="ixprg-orbit orbit-one"></span><span class="ixprg-orbit orbit-two"></span><span class="ixprg-art-icon">✦</span><span class="ixprg-art-caption">LEARN · PRACTISE · GROW</span></div>
        <div class="ixprg-safety"><strong>Learning workspace:</strong> training progress and prospect notes are saved only in this browser on this device. They do not change your official team status, commissions or payment records.</div>
      </div>

      <div class="ixprg-stats" aria-label="Current dashboard figures" ${isTeamMember ? "hidden" : ""}>
        <div><span>Referred customers</span><strong id="ixprgReferrals">—</strong></div>
        <div><span>Premium customers</span><strong id="ixprgPremium">—</strong></div>
        <div><span>Total commission</span><strong id="ixprgCommission">—</strong></div>
        <div><span>Wallet balance</span><strong id="ixprgWallet">—</strong></div>
      </div>

      <nav class="ixprg-tabs" aria-label="Growth Centre sections">
        <button type="button" class="active" data-ixprg-tab="academy">Academy</button>
        <button type="button" data-ixprg-tab="toolkit">Sales toolkit</button>
        <button type="button" data-ixprg-tab="prospects">Prospect planner</button>
        <button type="button" data-ixprg-tab="referral">My referral link</button>
      </nav>
      <div class="ixprg-content" id="ixprgContent"></div>
    `;
    if (options.kind === "teamMember") root.replaceChildren(host);
    else {
      const dashHead = root.querySelector(".dash-head");
      if (dashHead?.nextSibling) root.insertBefore(host, dashHead.nextSibling);
      else root.prepend(host);
    }

    const content = host.querySelector("#ixprgContent");
    const tabs = [...host.querySelectorAll("[data-ixprg-tab]")];

    function syncStats() {
      const mappings = [
        ["ixprgReferrals", "repReferredClientCount"],
        ["ixprgPremium", "repPremiumClientCount"],
        ["ixprgCommission", "repReferralCommission"],
        ["ixprgWallet", "repReferralWallet"]
      ];
      mappings.forEach(([target, source]) => {
        const node = document.getElementById(source);
        const output = host.querySelector("#" + target);
        if (output && node) output.textContent = node.textContent.trim() || "—";
      });
    }

    function save() {
      if (!writeState(uid, state)) {
        const note = host.querySelector("#ixprgStorageNotice");
        if (note) note.textContent = "Your browser could not save this information. Check available device storage.";
      }
      syncStats();
    }

    function academy() {
      const done = state.completed.length;
      content.innerHTML = `
        <div class="ixprg-section-head">
          <div><h3>Seven-day learning pathway</h3><p>Work through the lessons in order. You can revisit any lesson.</p></div>
          <div class="ixprg-count">${done} / 7 completed</div>
        </div>
        <div class="ixprg-progress"><i style="width:${done / 7 * 100}%"></i></div>
        <div class="ixprg-notice" id="ixprgStorageNotice">Progress is stored locally on this device only. It is not an official training or activation record.</div>
        <div class="ixprg-lesson-list">
          ${lessons.map((lesson, i) => `
            <article class="ixprg-lesson ${state.completed.includes(i) ? "is-done" : ""}">
              <div class="ixprg-lesson-top">
                <span class="ixprg-day">DAY ${i + 1}</span>
                <span class="ixprg-time">${esc(lesson.time)}</span>
              </div>
              <h4>${esc(lesson.title)}</h4>
              <p>${esc(lesson.intro)}</p>
              <details>
                <summary>Open lesson and activity</summary>
                <ul>${lesson.points.map(point => `<li>${esc(point)}</li>`).join("")}</ul>
                <div class="ixprg-task"><strong>Practice activity</strong><p>${esc(lesson.task)}</p></div>
                <label class="ixprg-check"><input type="checkbox" data-ixprg-complete="${i}" ${state.completed.includes(i) ? "checked" : ""}> Mark this lesson complete on this device</label>
              </details>
            </article>
          `).join("")}
        </div>
      `;
      content.querySelectorAll("[data-ixprg-complete]").forEach(input => {
        input.addEventListener("change", () => {
          const index = Number(input.dataset.ixprgComplete);
          const set = new Set(state.completed);
          if (input.checked) set.add(index); else set.delete(index);
          state.completed = [...set].sort((a,b) => a-b);
          academy();
          save();
        });
      });
    }

    function toolkit() {
      const link = referralLink();
      content.innerHTML = `
        <div class="ixprg-section-head"><div><h3>Ready-to-use sales resources</h3><p>Personalise these messages before sending. Always use current official product information.</p></div></div>
        <div class="ixprg-tool-card ixprg-link-card">
          <div><span class="ixprg-label">Your current referral link</span><p class="ixprg-link" id="ixprgToolLink">${esc(link || "Your referral link will appear when the dashboard loads.")}</p></div>
          <button type="button" class="ixprg-button" id="ixprgCopyLink" ${link ? "" : "disabled"}>Copy referral link</button>
        </div>
        <div class="ixprg-resource-grid">
          ${resources.map((r,i) => `<article class="ixprg-tool-card"><span class="ixprg-label">MESSAGE ${i+1}</span><h4>${esc(r.title)}</h4><p>${esc(r.body)}</p><button type="button" class="ixprg-button secondary" data-ixprg-copy="${i}">Copy message</button></article>`).join("")}
        </div>
        <div class="ixprg-tool-card">
          <span class="ixprg-label">Suggested business categories</span>
          <div class="ixprg-chips">${categories.map(c => `<span>${esc(c)}</span>`).join("")}</div>
        </div>
        <div class="ixprg-tool-card">
          <span class="ixprg-label">Existing promotional assets</span>
          <h4>Open your current marketing tools</h4>
          <p>Your existing representative video and marketing features remain in their original dashboard section.</p>
          <button type="button" class="ixprg-button secondary" id="ixprgOpenMarketing">Find my marketing tools</button>
        </div>
      `;
      content.querySelector("#ixprgCopyLink")?.addEventListener("click", () => copyText(link, "Referral link copied."));
      content.querySelectorAll("[data-ixprg-copy]").forEach(btn => btn.addEventListener("click", () => {
        copyText(resources[Number(btn.dataset.ixprgCopy)].body, "Message copied. Personalise it before sending.");
      }));
      content.querySelector("#ixprgOpenMarketing")?.addEventListener("click", () => {
        const target = document.getElementById("ixpViralRepPanel");
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
        else alert("Your existing marketing tools are not available in this view.");
      });
    }

    function prospects() {
      content.innerHTML = `
        <div class="ixprg-section-head"><div><h3>My prospect planner</h3><p>A simple personal planning list for businesses you intend to approach.</p></div><span class="ixprg-count">${state.prospects.length} saved</span></div>
        <div class="ixprg-notice">Privacy reminder: entries are stored only in this browser. Do not record passwords, bank details, sensitive personal information or private customer documents here. This list is not visible to administrators or other representatives.</div>
        <form class="ixprg-form" id="ixprgProspectForm">
          <label>Business name<input name="name" maxlength="100" required placeholder="e.g. Sunrise Fashion Store"></label>
          <label>Business category<select name="category">${categories.map(c => `<option>${esc(c)}</option>`).join("")}</select></label>
          <label>Current stage<select name="stage"><option>Not contacted</option><option>Contacted</option><option>Interested</option><option>Follow-up needed</option><option>Not interested</option><option>Converted (verify in official dashboard)</option></select></label>
          <label>Follow-up date<input name="followup" type="date"></label>
          <label class="ixprg-full">Private planning note<textarea name="note" rows="2" maxlength="500" placeholder="Keep this brief and avoid sensitive information."></textarea></label>
          <button class="ixprg-button" type="submit">Save prospect on this device</button>
        </form>
        <div class="ixprg-prospect-list">
          ${state.prospects.length ? state.prospects.map((p,i) => `
            <article class="ixprg-prospect">
              <div><h4>${esc(p.name)}</h4><p>${esc(p.category)} · ${esc(p.stage)}</p>${p.followup ? `<small>Follow-up: ${esc(p.followup)}</small>` : ""}${p.note ? `<p class="ixprg-note">${esc(p.note)}</p>` : ""}</div>
              <button type="button" class="ixprg-delete" data-ixprg-delete="${i}" aria-label="Delete ${esc(p.name)}">Delete</button>
            </article>
          `).join("") : `<div class="ixprg-empty">No prospects saved yet. Add a business you plan to approach.</div>`}
        </div>
      `;
      content.querySelector("#ixprgProspectForm").addEventListener("submit", e => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const name = String(fd.get("name") || "").trim();
        if (!name) return;
        state.prospects.unshift({
          name,
          category: String(fd.get("category") || ""),
          stage: String(fd.get("stage") || "Not contacted"),
          followup: String(fd.get("followup") || ""),
          note: String(fd.get("note") || "").trim(),
          createdAt: new Date().toISOString()
        });
        state.prospects = state.prospects.slice(0, 200);
        save();
        prospects();
      });
      content.querySelectorAll("[data-ixprg-delete]").forEach(btn => btn.addEventListener("click", () => {
        const index = Number(btn.dataset.ixprgDelete);
        if (!confirm("Delete this locally saved prospect?")) return;
        state.prospects.splice(index, 1);
        save();
        prospects();
      }));
    }

    function referral() {
      const link = memberLink || referralLink();
      content.innerHTML = `
        <div class="ixprg-section-head"><div><h3>Share your referral link</h3><p>Use the referral link generated by your existing Invoice X Pro account.</p></div></div>
        <div class="ixprg-tool-card">
          <span class="ixprg-label">Personal referral link</span>
          <p class="ixprg-link">${esc(link || "Your referral link is still loading. Refresh the dashboard and try again.")}</p>
          <button type="button" class="ixprg-button" id="ixprgCopyReferral" ${link ? "" : "disabled"}>Copy my link</button>
          <p class="ixprg-footnote">Referral attribution, customer payment verification and commissions continue to be managed by the existing Invoice X Pro system. This page does not create or modify referral records.</p>
        </div>
      `;
      content.querySelector("#ixprgCopyReferral")?.addEventListener("click", () => copyText(link, "Referral link copied."));
    }

    function copyText(text, success) {
      if (!text) return;
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).then(() => alert(success)).catch(() => fallbackCopy(text));
      } else fallbackCopy(text);
    }

    function fallbackCopy(text) {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try { document.execCommand("copy"); alert("Copied. You can now paste it."); }
      catch { alert("Copy was not available. Please select and copy the text manually."); }
      area.remove();
    }

    function showTab(name) {
      tabs.forEach(btn => btn.classList.toggle("active", btn.dataset.ixprgTab === name));
      if (name === "academy") academy();
      if (name === "toolkit") toolkit();
      if (name === "prospects") prospects();
      if (name === "referral") referral();
      syncStats();
    }

    tabs.forEach(btn => btn.addEventListener("click", () => showTab(btn.dataset.ixprgTab)));
    const statsObserver = new MutationObserver(syncStats);
    ["repReferredClientCount","repPremiumClientCount","repReferralCommission","repReferralWallet","repReferralLinkOut"].forEach(id => {
      const el = document.getElementById(id);
      if (el) statsObserver.observe(el, { childList:true, characterData:true, subtree:true });
    });
    showTab("academy");
    syncStats();
  }

  function start() {
    const apps = getApps();
    if (!apps.length) return;
    const auth = getAuth(getApp());
    const root = document.getElementById("repDash");
    if (!root) return;

    window.addEventListener("ixp-open-team-growth-centre", event => {
      const detail = event.detail || {};
      const target = document.getElementById("ixptMemberTabBody");
      if (target && detail.uid) render(target, detail.uid, { kind: "teamMember", referralLink: detail.referralLink || "" });
    });

    let activeUid = null;
    const attemptRender = () => {
      const user = auth.currentUser;
      if (!user || root.classList.contains("hidden")) return;
      if (activeUid === user.uid && root.querySelector("#ixpRepGrowthCentre")) return;
      activeUid = user.uid;
      render(root, user.uid);
    };

    const observer = new MutationObserver(attemptRender);
    observer.observe(root, { attributes:true, attributeFilter:["class"] });
    onAuthStateChanged(auth, user => {
      if (!user) {
        activeUid = null;
        root.querySelector("#ixpRepGrowthCentre")?.remove();
        return;
      }
      attemptRender();
      // The main dashboard resolves the role/profile asynchronously. Observe
      // the dashboard visibility rather than changing its auth or routing flow.
    });
  }

  try { start(); } catch (error) { console.warn("Representative Growth Centre could not start:", error); }
})();
