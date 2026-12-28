import { getApps, getApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

(() => {
  "use strict";

  const STORE_PREFIX = "ixp-rep-growth-local-v1:";
  const lessons = [
    {
      title: "Welcome to Invoice X Pro",
      time: "10–15 minutes",
      intro: "Understand your assigned team role and the value Invoice X Pro offers businesses.",
      points: [
        "Carry out your assigned Invoice X Pro role professionally and honestly.",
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
        "Use only the referral link displayed in your official Team Member dashboard, if referrals are part of your assigned role.",
        "Share the complete link rather than removing its referral code.",
        "Encourage customers to open the link before registering.",
        "Never create fake accounts, refer yourself, or manipulate referral records.",
        "Check your official dashboard for recorded referrals, where applicable, and report suspected tracking issues."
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
      task: "Make a personal action plan for your first week of work in your assigned role."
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
    const roleTitle = String(options.roleTitle || (isTeamMember ? "Team Member" : "Representative"));
    const roleCategory = String(options.category || "general").toLowerCase();
    const memberName = String(options.fullName || "Team Member");
    const isSalesRole = /sales|marketing|business development|growth|representative/i.test(roleTitle + " " + roleCategory);
    const roleResources = isSalesRole ? resources : [
      {title:"Professional client greeting",body:"Hello [Name]. My name is [Your Name], and I am part of the Invoice X Pro Technology team. I am reaching out regarding [your assigned service or task]. How may I assist you today?"},
      {title:"When a request needs another team",body:"Thank you for explaining that. I want to make sure you receive accurate help. This request is handled by the appropriate team, so I will direct you to the authorised contact rather than give you incorrect information."},
      {title:"Clear follow-up update",body:"Hello [Name]. I am following up on [matter]. The current update is [verified update]. Please let me know if there is anything else you need from me within my assigned role."},
      {title:"Professional closing",body:"Thank you for contacting Invoice X Pro Technology. I appreciate your time. If you need further assistance, please use the official support channel or contact the appropriate team."}
    ];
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
        <div class="ixprg-role-strip"><span class="ixprg-role-avatar">${esc((memberName.trim()[0] || "T").toUpperCase())}</span><span><small>YOUR ASSIGNED ROLE</small><strong>${esc(roleTitle)}</strong><em>${isSalesRole ? "Client conversations · product knowledge · responsible growth" : "Role clarity · communication · professional delivery"}</em></span><button type="button" class="ixprg-button ixprg-tour-launch" id="ixprgStartTour">👆 Show me where to click</button></div>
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
        <button type="button" data-ixprg-tab="practice">▶ Practice Studio</button>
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
        <div class="ixprg-role-brief"><span>YOUR ROLE BRIEFING</span><strong>${esc(roleTitle)}</strong><p>Learn the responsibilities assigned to this role. Work within your permissions, follow the instructions from your team lead and ask for clarification whenever a task is unclear. ${isSalesRole ? "For client-facing work, listen first, ask respectful questions and explain only verified product information." : "For customer or colleague interactions, communicate clearly, protect information and refer requests outside your role to the authorised person."}</p></div>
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
      const link = memberLink || referralLink();
      content.innerHTML = `
        <div class="ixprg-section-head"><div><h3>${isSalesRole ? "Ready-to-use client approach toolkit" : "Ready-to-use communication toolkit"}</h3><p>${isSalesRole ? "Use these conversation starters to approach suitable businesses respectfully. Personalise each message and verify all product information." : "Use these professional templates for client communication, follow-up and referring requests to the right team. Stay within your assigned role."}</p></div></div>
        <div class="ixprg-tool-card ixprg-link-card">
          <div><span class="ixprg-label">Your current referral link</span><p class="ixprg-link" id="ixprgToolLink">${esc(link || "Your referral link will appear when the dashboard loads.")}</p></div>
          <button type="button" class="ixprg-button" id="ixprgCopyLink" ${link ? "" : "disabled"}>Copy referral link</button>
        </div>
        <div class="ixprg-resource-grid">
          ${roleResources.map((r,i) => `<article class="ixprg-tool-card"><span class="ixprg-label">${isSalesRole ? "CLIENT SCRIPT" : "TEAM SCRIPT"} ${i+1}</span><h4>${esc(r.title)}</h4><p>${esc(r.body)}</p><button type="button" class="ixprg-button secondary" data-ixprg-copy="${i}">Copy message</button></article>`).join("")}
        </div>
        <div class="ixprg-tool-card">
          <span class="ixprg-label">Suggested business categories</span>
          <div class="ixprg-chips">${categories.map(c => `<span>${esc(c)}</span>`).join("")}</div>
        </div>
        <div class="ixprg-tool-card">
          <span class="ixprg-label">Existing promotional assets</span>
          <h4>Open your current marketing tools</h4>
          <p>${isTeamMember ? "Your existing Team Member daily promotional videos and Video Studio remain in their original dashboard sections." : "Your existing representative video and marketing features remain in their original dashboard section."}</p>
          <button type="button" class="ixprg-button secondary" id="ixprgOpenMarketing">Open my video tools</button>
        </div>
      `;
      content.querySelector("#ixprgCopyLink")?.addEventListener("click", () => copyText(link, "Referral link copied."));
      content.querySelectorAll("[data-ixprg-copy]").forEach(btn => btn.addEventListener("click", () => {
        copyText(roleResources[Number(btn.dataset.ixprgCopy)].body, "Message copied. Personalise it before sending.");
      }));
      content.querySelector("#ixprgOpenMarketing")?.addEventListener("click", () => {
        if (isTeamMember) {
          const teamVideos = document.querySelector('#ixptMemberTeam [data-mtab="videos"]');
          if (teamVideos) { teamVideos.click(); return; }
        }
        const target = document.getElementById("ixpViralRepPanel");
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
        else alert("Your existing marketing tools are not available in this view.");
      });
    }

    function prospects() {
      content.innerHTML = `
        <div class="ixprg-section-head"><div><h3>${isSalesRole ? "My prospect planner" : "My work & follow-up planner"}</h3><p>${isSalesRole ? "Organise businesses you intend to approach and the next agreed follow-up." : "Organise client enquiries, assigned follow-ups and work items relevant to your role."}</p></div><span class="ixprg-count">${state.prospects.length} saved</span></div>
        <div class="ixprg-notice">Privacy reminder: entries are stored only in this browser. Do not record passwords, bank details, sensitive personal information or private customer documents here. This list is not visible to administrators or other team members.</div>
        <form class="ixprg-form" id="ixprgProspectForm">
          <label>${isSalesRole ? "Business name" : "Client / work item"}<input name="name" maxlength="100" required placeholder="${isSalesRole ? "e.g. Sunrise Fashion Store" : "e.g. Customer enquiry follow-up"}"></label>
          <label>${isSalesRole ? "Business category" : "Work category"}<select name="category">${(isSalesRole ? categories : ["Client inquiry","Assigned task","Customer follow-up","Internal coordination","Other"]).map(c => `<option>${esc(c)}</option>`).join("")}</select></label>
          <label>Current stage<select name="stage">${(isSalesRole ? ["Not contacted","Contacted","Interested","Follow-up needed","Not interested","Converted (verify in official dashboard)"] : ["Not started","In progress","Waiting for response","Follow-up needed","Completed","Escalation needed"]).map(x=>`<option>${esc(x)}</option>`).join("")}</select></label>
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

    const practiceScenes = [
      {eyebrow:"SCENE 01 · THE FIRST HELLO",title:"Start with respect, not a sales pitch",actor:"👩🏽‍💼",bubble:"Good afternoon. I am busy right now. What do you need?",voice:"You approach a business owner. They are busy and ask what you need. A good team member stays calm, introduces themselves briefly and asks permission to continue.",tip:"Keep your first contact short. Ask permission before demonstrating anything."},
      {eyebrow:"SCENE 02 · DISCOVER THE NEED",title:"Ask before you explain",actor:"🧑🏾‍💻",bubble:"We currently write receipts manually. It works for us.",voice:"The business owner explains that they currently write receipts manually. Do not argue. Ask a useful question about how they keep records or find past transactions.",tip:"Good discovery questions help you understand whether there is a real need."},
      {eyebrow:"SCENE 03 · EXPLAIN THE VALUE",title:"Connect the product to the problem",actor:"🧾",bubble:"How would Invoice X Pro actually help my business?",voice:"Explain only what you can verify. Invoice X Pro supports business invoicing and receipts. Relate the official features to the need the customer has described.",tip:"Never invent a feature, package, discount, guarantee or result."},
      {eyebrow:"SCENE 04 · HANDLE AN OBJECTION",title:"Be helpful when someone hesitates",actor:"🤔",bubble:"I am not sure I want to pay for another system.",voice:"The customer is uncertain about paying. Acknowledge their concern, offer official package information and give them room to decide. Never pressure them or promise an unapproved discount.",tip:"Respect the customer's decision. Trust is more valuable than pressure."},
      {eyebrow:"SCENE 05 · CLOSE PROFESSIONALLY",title:"Agree on a clear next step",actor:"🤝",bubble:"Can you send me the details? I will look at them later.",voice:"The customer asks for details. Confirm the best channel, share the official website or approved information, and ask when a follow-up would be welcome.",tip:"Record only necessary business follow-up notes. Do not collect passwords, PINs or sensitive data."}
    ];
    const roleScenarios = isSalesRole ? [
      {q:"A shop owner says: ‘I already use a notebook. Why should I listen?’",answers:["Your notebook is useless. You must change today.","That makes sense. How do you find an old transaction when a customer asks for it?","Invoice X Pro guarantees you will double your income."],correct:1,why:"Correct. You respect their current process and ask a discovery question. You do not insult them or promise results."},
      {q:"A prospect asks for a discount you have not been authorised to offer. What do you say?",answers:["I can promise you 50% off.","Pay now and we will settle the discount later.","I can share the current official packages. I cannot promise an unapproved discount."],correct:2,why:"Correct. Only share approved prices and offers. Never invent a discount or commitment."},
      {q:"A customer says ‘not interested’. What is the best response?",answers:["Respect that. Thank them and leave the door open politely.","Keep calling until they agree.","Tell them their business will fail without it."],correct:0,why:"Correct. Respect boundaries and do not spam, threaten or pressure prospects."}
    ] : [
      {q:"A customer asks you to do something outside your assigned role. What should you do?",answers:["Promise it anyway so they stay happy.","Explain your role clearly and refer the request to the authorised colleague or manager.","Use another staff member's login."],correct:1,why:"Correct. Stay within your role and use the proper escalation path. Never share accounts."},
      {q:"You are unsure whether a product feature is available. What should you say?",answers:["Guess confidently.","Tell them it is definitely available.","I want to confirm that from the official information before advising you."],correct:2,why:"Correct. Accuracy and honesty protect the customer and the company."},
      {q:"A customer shares private account information with you. What is the right approach?",answers:["Ask them to send their password too.","Protect their information and never request passwords or payment PINs.","Forward it to your personal group chat."],correct:1,why:"Correct. Protect private information and never request or share credentials."}
    ];

    let sceneIndex = 0, sceneTimer = null, quizIndex = 0, quizScore = 0;
    function stopScenePlayback(){ if(sceneTimer){clearInterval(sceneTimer);sceneTimer=null;} }
    function speakScene(text){
      try { if(!window.speechSynthesis || !window.SpeechSynthesisUtterance) return; window.speechSynthesis.cancel(); const u=new SpeechSynthesisUtterance(text);u.rate=.94;u.pitch=1;u.lang="en-NG";window.speechSynthesis.speak(u); } catch(_) {}
    }
    function paintScene(){
      const scene=practiceScenes[sceneIndex];
      content.querySelector("#ixprgSceneNo").textContent=`${sceneIndex+1} / ${practiceScenes.length}`;
      content.querySelector("#ixprgSceneProgress").style.width=((sceneIndex+1)/practiceScenes.length*100)+"%";
      content.querySelector("#ixprgSceneEyebrow").textContent=scene.eyebrow;
      content.querySelector("#ixprgSceneTitle").textContent=scene.title;
      content.querySelector("#ixprgActor").textContent=scene.actor;
      content.querySelector("#ixprgDialogue").textContent=scene.bubble;
      content.querySelector("#ixprgSceneTip").textContent=scene.tip;
      content.querySelector("#ixprgSceneCaption").textContent=scene.voice;
      content.querySelector("#ixprgSceneBack").disabled=sceneIndex===0;
      content.querySelector("#ixprgSceneNext").textContent=sceneIndex===practiceScenes.length-1?"Start my role-play challenge →":"Next scene →";
    }
    function startScenePlayback(){
      stopScenePlayback();
      const btn=content.querySelector("#ixprgScenePlay"); if(btn)btn.textContent="Ⅱ Pause walkthrough";
      speakScene(practiceScenes[sceneIndex].voice);
      sceneTimer=setInterval(()=>{
        if(sceneIndex<practiceScenes.length-1){sceneIndex++;paintScene();speakScene(practiceScenes[sceneIndex].voice);}
        else{stopScenePlayback();if(btn)btn.textContent="▶ Play walkthrough again";}
      },6500);
    }
    function practiceStudio(){
      stopScenePlayback(); sceneIndex=0; quizIndex=0; quizScore=0;
      content.innerHTML=`
        <div class="ixprg-section-head"><div><span class="ixprg-label">IMMERSIVE LEARNING · WATCH, LISTEN, PRACTISE</span><h3>Practice Studio</h3><p>A video-style guided walkthrough followed by real-world decision practice. Use Play, Pause, Back and Next. If your browser supports speech, you can listen to the narration too.</p></div><span class="ixprg-count">5 scenes · 3 challenges</span></div>
        <div class="ixprg-player" aria-label="Animated client conversation walkthrough">
          <div class="ixprg-player-top"><span><i></i> INVOICE X PRO FIELD CLASS</span><b id="ixprgSceneNo">1 / 5</b></div>
          <div class="ixprg-player-stage"><div class="ixprg-stage-glow"></div><div class="ixprg-scene-badge">LIVE PRACTICE SIMULATION</div><div class="ixprg-stage-person" id="ixprgActor">👩🏽‍💼</div><div class="ixprg-dialogue" id="ixprgDialogue">Good afternoon. I am busy right now. What do you need?</div><div class="ixprg-stage-subtitle" id="ixprgSceneCaption">You approach a business owner. They are busy and ask what you need.</div></div>
          <div class="ixprg-player-info"><small id="ixprgSceneEyebrow">SCENE 01 · THE FIRST HELLO</small><h4 id="ixprgSceneTitle">Start with respect, not a sales pitch</h4><p><b>Coach tip:</b> <span id="ixprgSceneTip">Keep your first contact short.</span></p></div>
          <div class="ixprg-player-progress"><i id="ixprgSceneProgress"></i></div>
          <div class="ixprg-player-controls"><button type="button" class="ixprg-button secondary" id="ixprgSceneBack">← Back</button><button type="button" class="ixprg-button" id="ixprgScenePlay">▶ Play walkthrough</button><button type="button" class="ixprg-button" id="ixprgSceneNext">Next scene →</button></div>
          <p class="ixprg-footnote">This is an interactive animated training simulation, not a recorded customer conversation. Narration depends on your device/browser voice support.</p>
        </div>
        <div class="ixprg-quiz-shell"><div class="ixprg-section-head"><div><span class="ixprg-label">YOUR TURN</span><h3>Client conversation challenge</h3><p>Choose the most professional response. Learn from the feedback after each answer.</p></div><span class="ixprg-count" id="ixprgQuizScore">Score: 0 / 3</span></div><div id="ixprgQuizArea"></div></div>
      `;
      paintScene();
      content.querySelector("#ixprgScenePlay").addEventListener("click",()=>{if(sceneTimer){stopScenePlayback();content.querySelector("#ixprgScenePlay").textContent="▶ Resume walkthrough";try{window.speechSynthesis?.cancel()}catch(_){}}else startScenePlayback()});
      content.querySelector("#ixprgSceneBack").addEventListener("click",()=>{stopScenePlayback();sceneIndex=Math.max(0,sceneIndex-1);paintScene()});
      content.querySelector("#ixprgSceneNext").addEventListener("click",()=>{stopScenePlayback();if(sceneIndex<practiceScenes.length-1){sceneIndex++;paintScene()}else{content.querySelector("#ixprgQuizArea").scrollIntoView({behavior:"smooth",block:"center"});speakScene("Now complete the client conversation challenge.")}});
      function drawQuiz(){
        const q=roleScenarios[quizIndex];
        content.querySelector("#ixprgQuizScore").textContent=`Score: ${quizScore} / ${roleScenarios.length}`;
        const area=content.querySelector("#ixprgQuizArea");
        if(!q){area.innerHTML=`<div class="ixprg-quiz-result"><div class="ixprg-result-icon">${quizScore===3?"🏆":"🌱"}</div><h4>${quizScore===3?"Excellent professional judgement!":"Practice makes progress."}</h4><p>You scored ${quizScore} out of ${roleScenarios.length}. Review the explanations, revisit the scenes and try again to strengthen your judgement.</p><button class="ixprg-button" id="ixprgQuizAgain">Try challenge again</button></div>`;area.querySelector("#ixprgQuizAgain").onclick=()=>{quizIndex=0;quizScore=0;drawQuiz()};return;}
        area.innerHTML=`<article class="ixprg-quiz-card"><small>CHALLENGE ${quizIndex+1} OF ${roleScenarios.length}</small><h4>${esc(q.q)}</h4><div class="ixprg-answer-list">${q.answers.map((a,i)=>`<button type="button" data-ixprg-answer="${i}">${String.fromCharCode(65+i)}. ${esc(a)}</button>`).join("")}</div><div class="ixprg-answer-feedback" id="ixprgAnswerFeedback" hidden></div><button type="button" class="ixprg-button" id="ixprgQuizNext" hidden>${quizIndex===roleScenarios.length-1?"See my result":"Next challenge →"}</button></article>`;
        area.querySelectorAll("[data-ixprg-answer]").forEach(b=>b.onclick=()=>{if(area.dataset.answered==="1")return;area.dataset.answered="1";const picked=Number(b.dataset.ixprgAnswer);const correct=picked===q.correct;if(correct)quizScore++;area.querySelectorAll("[data-ixprg-answer]").forEach((x,i)=>{x.disabled=true;if(i===q.correct)x.classList.add("is-correct");else if(i===picked)x.classList.add("is-wrong")});const fb=area.querySelector("#ixprgAnswerFeedback");fb.hidden=false;fb.textContent=(correct?"✓ Well done. ":"Not quite. ")+q.why;area.querySelector("#ixprgQuizNext").hidden=false;content.querySelector("#ixprgQuizScore").textContent=`Score: ${quizScore} / ${roleScenarios.length}`});
        area.querySelector("#ixprgQuizNext").onclick=()=>{quizIndex++;area.dataset.answered="0";drawQuiz()};
      }
      drawQuiz();
    }

    const tourSteps = [
      {tab:"academy",title:"1. Start in the Academy",body:"Open a lesson, study the guidance, complete the activity and mark your learning progress on this device."},
      {tab:"toolkit",title:"2. Use the Sales Toolkit",body:"Choose a message, personalise it and copy it. Always confirm current features and prices before sending."},
      {tab:"prospects",title:"3. Plan your client follow-ups",body:"Add a business you intend to contact. Keep notes minimal and never store passwords, bank details or private customer documents."},
      {tab:"referral",title:"4. Share your official referral link",body:"Copy only the link assigned to your account. Keep the referral code intact. Attribution and commission stay in the official system."},
      {tab:"practice",title:"5. Practise before approaching clients",body:"Watch the animated walkthrough, listen to narration if available and complete the role-play challenge."}
    ];
    let tourIndex=0;
    let tourBoundTargets=[];
    function closeTour(){document.getElementById("ixprgTourLayer")?.remove();host.querySelectorAll(".ixprg-tour-target").forEach(x=>x.classList.remove("ixprg-tour-target"));tourBoundTargets.forEach(x=>x.removeEventListener("click",advanceTour));tourBoundTargets=[];window.removeEventListener("resize",positionTour);}
    function advanceTour(){
      tourIndex++;
      if(tourIndex>=tourSteps.length){closeTour();showTab("practice");return;}
      showTab(tourSteps[tourIndex].tab);
      const nextTarget=host.querySelector(`[data-ixprg-tab="${tourSteps[tourIndex].tab}"]`);
      nextTarget?.scrollIntoView({behavior:"smooth",block:"center",inline:"center"});
      setTimeout(positionTour,220);
    }
    function positionTour(){
      const layer=document.getElementById("ixprgTourLayer");if(!layer)return;
      const step=tourSteps[tourIndex];const target=host.querySelector(`[data-ixprg-tab="${step.tab}"]`);if(!target)return;
      host.querySelectorAll(".ixprg-tour-target").forEach(x=>x.classList.remove("ixprg-tour-target"));target.classList.add("ixprg-tour-target");
      const r=target.getBoundingClientRect();const spotlight=layer.querySelector(".ixprg-tour-spotlight");spotlight.style.left=(r.left-5)+"px";spotlight.style.top=(r.top-5)+"px";spotlight.style.width=(r.width+10)+"px";spotlight.style.height=(r.height+10)+"px";
      const hand=layer.querySelector(".ixprg-tour-hand");hand.style.left=Math.max(12,Math.min(window.innerWidth-55,r.left+r.width/2-12))+"px";hand.style.top=Math.max(12,Math.min(window.innerHeight-90,r.top-42))+"px";
      const panel=layer.querySelector(".ixprg-tour-card");panel.querySelector("h4").textContent=step.title;panel.querySelector("p").textContent=step.body;panel.querySelector("small").textContent=`GUIDED TOUR · ${tourIndex+1} OF ${tourSteps.length}`;panel.querySelector("#ixprgTourNext").textContent=tourIndex===tourSteps.length-1?"Finish tour ✓":"Next — show me →";
      if(!tourBoundTargets.includes(target)){target.addEventListener("click",advanceTour);tourBoundTargets.push(target);}
    }
    function startTour(){
      closeTour();tourIndex=0;showTab(tourSteps[0].tab);
      const layer=document.createElement("div");layer.id="ixprgTourLayer";layer.className="ixprg-tour-layer";layer.innerHTML=`<div class="ixprg-tour-dim"></div><div class="ixprg-tour-spotlight"></div><div class="ixprg-tour-hand" aria-hidden="true">👆</div><div class="ixprg-tour-card"><small>GUIDED TOUR · 1 OF 5</small><h4>Start in the Academy</h4><p>Learn your role and practise the skills.</p><div><button type="button" class="ixprg-button secondary" id="ixprgTourClose">Exit tour</button><button type="button" class="ixprg-button" id="ixprgTourNext">Next — show me →</button></div></div>`;
      document.body.appendChild(layer);layer.querySelector("#ixprgTourClose").onclick=closeTour;layer.querySelector("#ixprgTourNext").onclick=advanceTour;
      try { localStorage.setItem("ixp-growth-tour-seen:"+uid,"1"); } catch(_) {}
      const firstTarget=host.querySelector(`[data-ixprg-tab="${tourSteps[0].tab}"]`);firstTarget?.scrollIntoView({behavior:"smooth",block:"center",inline:"center"});
      setTimeout(positionTour,220);window.addEventListener("resize",positionTour,{passive:true});
    }
    host.querySelector("#ixprgStartTour")?.addEventListener("click",startTour);

    function showTab(name) {
      stopScenePlayback();
      tabs.forEach(btn => btn.classList.toggle("active", btn.dataset.ixprgTab === name));
      if (name === "academy") academy();
      if (name === "toolkit") toolkit();
      if (name === "prospects") prospects();
      if (name === "referral") referral();
      if (name === "practice") practiceStudio();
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
    if (isTeamMember) {
      let hasSeenTour = false;
      try { hasSeenTour = localStorage.getItem("ixp-growth-tour-seen:"+uid) === "1"; } catch(_) {}
      if (!hasSeenTour) setTimeout(startTour, 700);
    }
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
      if (target && detail.uid) render(target, detail.uid, { kind: "teamMember", referralLink: detail.referralLink || "", roleTitle: detail.roleTitle || "Team Member", category: detail.category || "general", fullName: detail.fullName || "Team Member" });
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
