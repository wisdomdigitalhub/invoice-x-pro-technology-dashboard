import { getApps, getApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

(() => {
  "use strict";

  const STORE_PREFIX = "ixp-rep-growth-local-v2:";
  const LEGACY_STORE_PREFIX = "ixp-rep-growth-local-v1:";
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

  function readState(uid, kind) {
    try {
      const current = localStorage.getItem(STORE_PREFIX + uid);
      const legacy = current ? null : localStorage.getItem(LEGACY_STORE_PREFIX + uid);
      const parsed = JSON.parse(current || legacy || "{}");
      const isNewAcademy = parsed.academyVersion === "phase4a";
      return {
        academyVersion: kind === "teamMember" ? "phase4a" : (parsed.academyVersion || "legacy"),
        completed: kind === "teamMember" && !isNewAcademy ? [] : (Array.isArray(parsed.completed) ? parsed.completed.filter(n => Number.isInteger(n) && n >= 0 && n < lessons.length) : []),
        prospects: Array.isArray(parsed.prospects) ? parsed.prospects.slice(0, 200) : [],
        missionDate: typeof parsed.missionDate === "string" ? parsed.missionDate : "",
        missionDone: Array.isArray(parsed.missionDone) ? parsed.missionDone.filter(Number.isInteger) : [],
        examAttempts: kind === "teamMember" && !isNewAcademy ? 0 : (Number.isInteger(parsed.examAttempts) ? Math.max(0, Math.min(2, parsed.examAttempts)) : 0),
        examPassed: kind === "teamMember" && !isNewAcademy ? false : parsed.examPassed === true,
        retrainingRequired: kind === "teamMember" && !isNewAcademy ? false : parsed.retrainingRequired === true,
        lastExamScore: kind === "teamMember" && !isNewAcademy ? 0 : (Number.isFinite(Number(parsed.lastExamScore)) ? Number(parsed.lastExamScore) : 0)
      };
    } catch {
      return { academyVersion: kind === "teamMember" ? "phase4a" : "legacy", completed: [], prospects: [], missionDate: "", missionDone: [], examAttempts: 0, examPassed: false, retrainingRequired: false, lastExamScore: 0 };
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

  function buildRoleCurriculum(roleTitle, roleCategory, isSalesRole) {
    const role = (roleTitle + " " + roleCategory).toLowerCase();
    const common = [
      {title:"Welcome to Invoice X Pro",time:"10–15 minutes",intro:"Understand the company, its mission and the standards expected of every team member.",points:["Understand the purpose of Invoice X Pro Technology.","Know the difference between your assigned role and other company roles.","Use official company information and approved communication channels.","Never promise unapproved features, earnings, discounts or results."],task:"Give a short introduction to Invoice X Pro and explain your assigned role."},
      {title:"Know your role and boundaries",time:"15–20 minutes",intro:"Learn what you are responsible for, what you may do and when to ask for approval.",points:["Follow your assigned responsibilities and supervisor instructions.","Do not use another person's account or credentials.","Do not make commitments outside your authority.","Escalate unclear or restricted requests to the authorised person."],task:"Write three responsibilities in your role and two matters you must escalate."}
    ];
    let specialist;
    if (/support|customer care|service/.test(role)) specialist = [
      {title:"Product knowledge for customer support",time:"15–20 minutes",intro:"Learn how to guide customers using verified product information.",points:["Listen to the customer's description before suggesting a solution.","Ask clear questions and repeat the issue to confirm understanding.","Use only verified product instructions.","Escalate technical issues you cannot resolve."],task:"Write a clear response to a customer who cannot find a saved receipt."},
      {title:"Professional communication and active listening",time:"15 minutes",intro:"Build trust through calm, clear and respectful communication.",points:["Acknowledge the customer's concern.","Avoid blame, arguments or defensive language.","Explain the next step and realistic expectations.","Keep communication concise and courteous."],task:"Practise a three-sentence response to a frustrated customer."},
      {title:"Complaint handling and escalation",time:"15–20 minutes",intro:"Resolve what is within your authority and escalate the rest.",points:["Stay calm and gather only necessary details.","Never request passwords, PINs or full payment credentials.","Do not claim an issue is fixed until verified.","Record and escalate unresolved matters through approved channels."],task:"Prepare an escalation note that explains a problem without exposing sensitive data."},
      {title:"Privacy, accuracy and service quality",time:"15 minutes",intro:"Protect customer information and maintain reliable support standards.",points:["Share customer information only with authorised people.","Verify details before giving instructions.","Do not store private customer records in personal notes.","Use respectful language and close conversations clearly."],task:"List five details you should never ask a customer to send in chat."},
      {title:"Support readiness simulation",time:"20 minutes",intro:"Apply your learning to realistic support situations.",points:["Identify the customer's actual need.","Choose a safe and accurate response.","Explain what happens next.","Escalate issues outside your access or knowledge."],task:"Complete the support scenarios in the Practice Studio and explain your decisions."}
    ];
    else if (/market|content|social/.test(role)) specialist = [
      {title:"Product knowledge and brand voice",time:"15–20 minutes",intro:"Understand what the product does and how to describe it accurately.",points:["Learn the verified product purpose and features.","Use approved brand names, visuals and descriptions.","Avoid exaggerated claims and guaranteed results.","Check current package information before publishing."],task:"Write a short, accurate product description for a business audience."},
      {title:"Audience and campaign planning",time:"15 minutes",intro:"Create useful content for the right audience.",points:["Identify the audience and its business needs.","Choose one clear campaign objective.","Select an appropriate channel and format.","Use helpful, honest calls to action."],task:"Create a simple campaign idea for one business category."},
      {title:"Content creation and visual standards",time:"15–20 minutes",intro:"Prepare clear, consistent and professional marketing materials.",points:["Use approved logos and current product details.","Keep text readable on mobile screens.","Use authentic images and properly licensed assets.","Proofread links, prices and contact information."],task:"Prepare a checklist for reviewing a promotional post before publishing."},
      {title:"Campaign ethics and performance",time:"15 minutes",intro:"Promote responsibly and learn from campaign results.",points:["Do not spam or mislead audiences.","Respect copyright and privacy.","Do not publish unapproved offers.","Report performance honestly without inventing results."],task:"Identify three ways to improve a campaign without misleading customers."},
      {title:"Marketing readiness challenge",time:"20 minutes",intro:"Present a campaign that follows company and brand standards.",points:["Explain the campaign objective.","Identify the intended audience.","Show the message and call to action.","Check accuracy, permissions and brand consistency."],task:"Complete the marketing scenarios in the Practice Studio."}
    ];
    else if (/admin|operation|operations|coordinator|office/.test(role)) specialist = [
      {title:"Company processes and workflow",time:"15–20 minutes",intro:"Understand how your work fits into the company's operations.",points:["Follow documented procedures and approved workflows.","Use only the access granted to your account.","Keep task records clear and accurate.","Ask for approval before changing official records or processes."],task:"Describe the correct steps for receiving and escalating an incomplete task."},
      {title:"Documentation and record accuracy",time:"15 minutes",intro:"Maintain reliable records and communicate status clearly.",points:["Enter accurate information from verified sources.","Do not alter records to hide errors.","Keep internal information within authorised systems.","Report discrepancies promptly."],task:"Create a sample task update with status, action taken and next step."},
      {title:"Internal communication and coordination",time:"15 minutes",intro:"Work effectively with colleagues and supervisors.",points:["Use clear subject lines and concise updates.","Confirm ownership and deadlines.","Escalate blockers early.","Do not disclose confidential information in public channels."],task:"Write a concise handover note for an unfinished task."},
      {title:"Privacy, access and accountability",time:"15 minutes",intro:"Protect company information and respect access boundaries.",points:["Never share passwords or verification codes.","Use approved devices and channels where required.","Do not download or forward restricted records without permission.","Keep an audit-friendly record of work performed."],task:"List the steps you would take if you sent information to the wrong recipient."},
      {title:"Operations readiness challenge",time:"20 minutes",intro:"Demonstrate sound judgement in common operational situations.",points:["Prioritise accurately.","Check information before acting.","Respect approval requirements.","Escalate exceptions instead of improvising."],task:"Complete the operations scenarios in the Practice Studio."}
    ];
    else if (isSalesRole) specialist = [
      {title:"Product knowledge and packages",time:"15–20 minutes",intro:"Understand the product before explaining it to a potential customer.",points:["Understand invoices, receipts and business documentation.","Use the official website for current features and package prices.","Explain benefits in relation to a business need.","Never invent discounts, features or guaranteed results."],task:"Choose a business type and describe three verified ways the product may help it."},
      {title:"Approaching business owners",time:"15–20 minutes",intro:"Start conversations respectfully and discover the business owner's needs.",points:["Introduce yourself briefly and politely.","Ask permission before demonstrating the product.","Ask open questions and listen carefully.","Respect a person's decision not to continue."],task:"Practise a 30-second introduction to a business owner."},
      {title:"Demonstrations and objection handling",time:"15–20 minutes",intro:"Explain relevant product value and respond honestly to concerns.",points:["Demonstrate only verified features.","Connect features to the customer's stated needs.","Acknowledge price or trust concerns without pressure.","Refer questions you cannot verify to the authorised team."],task:"Practise responding to a customer who says the product is too expensive."},
      {title:"Follow-up, referrals and ethical selling",time:"15 minutes",intro:"Manage follow-ups responsibly and use only approved referral information.",points:["Follow up only at an agreed or appropriate time.","Use the referral link shown in your official dashboard if your role includes referrals.","Never create fake accounts or manipulate attribution.","Do not claim a sale until payment is officially confirmed."],task:"Write a polite follow-up message and identify when you should stop contacting a prospect."},
      {title:"Sales readiness challenge",time:"20 minutes",intro:"Demonstrate professional judgement through realistic sales situations.",points:["Discover needs before presenting.","Use verified product information.","Handle objections respectfully.","Agree on a clear, pressure-free next step."],task:"Complete the sales scenarios in the Practice Studio."}
    ];
    else specialist = [
      {title:"Understand the product and company workflow",time:"15–20 minutes",intro:"Learn the core product purpose and how your work supports customers and colleagues.",points:["Understand the platform's verified purpose.","Know the internal teams and escalation paths relevant to your work.","Use official information when answering questions.","Do not make commitments outside your authority."],task:"Explain how your role contributes to a reliable customer experience."},
      {title:"Communication and task delivery",time:"15 minutes",intro:"Communicate clearly, manage expectations and complete assigned work.",points:["Confirm the task and expected outcome.","Ask questions when instructions are unclear.","Provide timely, factual updates.","Raise blockers rather than silently missing deadlines."],task:"Write a concise update about a task that is delayed and explain the next step."},
      {title:"Problem solving and teamwork",time:"15–20 minutes",intro:"Handle routine issues and work constructively with other teams.",points:["Understand the issue before proposing a solution.","Use approved procedures.","Respect colleagues and customers.","Escalate high-risk or unfamiliar issues."],task:"Describe how you would hand over an issue to the correct team."},
      {title:"Professional standards and privacy",time:"15 minutes",intro:"Protect information and represent the company responsibly.",points:["Keep confidential information private.","Never share login credentials or verification codes.","Use approved materials and channels.","Be honest about progress and mistakes."],task:"Write a short checklist for protecting company information."},
      {title:"Role readiness challenge",time:"20 minutes",intro:"Apply your role knowledge to realistic work situations.",points:["Follow your assigned responsibilities.","Communicate accurately.","Protect customer and company information.","Escalate matters outside your authority."],task:"Complete the role-specific scenarios in the Practice Studio."}
    ];
    return [...common, ...specialist];
  }

  function buildRoleMissions(roleTitle, roleCategory, isSalesRole) {
    const role = (roleTitle + " " + roleCategory).toLowerCase();
    if (/support|customer care|service/.test(role)) return [
      {title:"Practise active listening",detail:"Read a sample customer concern and write a response that acknowledges the issue before suggesting a next step."},
      {title:"Verify before advising",detail:"Find one product question you must verify from official information instead of guessing."},
      {title:"Prepare a safe escalation",detail:"Write a short, privacy-safe handover note for an issue outside your authority."}
    ];
    if (/market|content|social/.test(role)) return [
      {title:"Study the brand",detail:"Review the approved brand presentation and identify three consistency rules."},
      {title:"Create a campaign concept",detail:"Prepare a short campaign idea for a clearly defined business audience."},
      {title:"Run a quality check",detail:"Check a sample post for accuracy, readability, approved claims and working links."}
    ];
    if (/admin|operation|operations|coordinator|office/.test(role)) return [
      {title:"Review a workflow",detail:"Describe the approved steps for receiving, processing and escalating a task."},
      {title:"Prepare a status update",detail:"Write a concise update with completed work, current status and next action."},
      {title:"Check information safety",detail:"Identify information that must only be handled in authorised company systems."}
    ];
    if (isSalesRole) return [
      {title:"Practise your introduction",detail:"Prepare a respectful 30-second introduction to Invoice X Pro without making unverified promises."},
      {title:"Discover a business need",detail:"Choose a business type and write two useful questions that help you understand its invoicing process."},
      {title:"Handle an objection",detail:"Practise responding to a customer who is unsure about price, without pressure or an unapproved discount."}
    ];
    return [
      {title:"Understand your priorities",detail:"Write the three most important outcomes expected from your assigned role."},
      {title:"Practise clear communication",detail:"Prepare a concise update for a colleague or supervisor."},
      {title:"Review professional standards",detail:"Identify one privacy risk and one situation that should be escalated."}
    ];
  }

  function render(root, uid, options = {}) {
    if (root.querySelector("#ixpRepGrowthCentre")) return;
    const state = readState(uid, options.kind);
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
    const activeLessons = isTeamMember ? buildRoleCurriculum(roleTitle, roleCategory, isSalesRole) : lessons;
    const dailyMissions = buildRoleMissions(roleTitle, roleCategory, isSalesRole);
    if (!Array.isArray(state.missionDone)) state.missionDone = [];
    const localToday = new Date();
    const todayKey = `${localToday.getFullYear()}-${String(localToday.getMonth()+1).padStart(2,"0")}-${String(localToday.getDate()).padStart(2,"0")}`;
    if (state.missionDate !== todayKey) { state.missionDate = todayKey; state.missionDone = []; }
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
        ${isTeamMember ? '<button type="button" data-ixprg-tab="missions">Daily missions</button><button type="button" data-ixprg-tab="assessment">Final assessment</button><button type="button" data-ixprg-tab="certificate">Graduation</button>' : ''}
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
      const retraining = isTeamMember && state.retrainingRequired && !state.examPassed;
      content.innerHTML = `
        <div class="ixprg-academy-banner"><div><span class="ixprg-label">YOUR 7-DAY PROFESSIONAL JOURNEY</span><h3>${retraining ? "Your retraining pathway" : "Become confident in your role"}</h3><p>${retraining ? "Your first assessment was unsuccessful. Review and complete all seven learning days again before your second attempt." : "Learn the company, master your assigned role and practise before taking the final assessment."}</p></div><div class="ixprg-academy-emblem">✦</div></div>
        <div class="ixprg-section-head"><div><h3>Seven-day learning pathway</h3><p>Complete each day in order. The next day unlocks after the previous day is completed.</p></div><div class="ixprg-count">${done} / 7 completed</div></div>
        <div class="ixprg-progress"><i style="width:${done / 7 * 100}%"></i></div>
        <div class="ixprg-role-brief"><span>YOUR ROLE BRIEFING</span><strong>${esc(roleTitle)}</strong><p>${isSalesRole ? "For client-facing work, listen first, ask respectful questions and explain only verified product information." : "For your assigned work, communicate clearly, protect information, follow approved procedures and refer requests outside your role to the authorised person."}</p></div>
        <div class="ixprg-notice" id="ixprgStorageNotice"><strong>Preview mode:</strong> this device stores learning progress locally. It is not yet an official company training record and does not activate your account.</div>
        <div class="ixprg-lesson-list">
          ${activeLessons.map((lesson, i) => {
            const unlocked = i === 0 || state.completed.includes(i-1);
            const complete = state.completed.includes(i);
            return `<article class="ixprg-lesson ${complete ? "is-done" : ""} ${!unlocked ? "is-locked" : ""}">
              <div class="ixprg-lesson-top"><span class="ixprg-day">DAY ${i + 1}</span><span class="ixprg-time">${esc(lesson.time)}</span></div>
              <h4>${esc(lesson.title)}</h4><p>${esc(lesson.intro)}</p>
              <details ${unlocked && !complete ? "open" : ""} ${!unlocked ? "class=ixprg-locked-details" : ""}>
                <summary>${unlocked ? (complete ? "Review completed lesson" : "Start this learning session →") : "🔒 Complete the previous day to unlock"}</summary>
                <ul>${lesson.points.map(point => `<li>${esc(point)}</li>`).join("")}</ul>
                <div class="ixprg-task"><strong>Practical activity</strong><p>${esc(lesson.task)}</p></div>
                <label class="ixprg-check"><input type="checkbox" data-ixprg-complete="${i}" ${complete ? "checked" : ""} ${!unlocked || state.examPassed ? "disabled" : ""}> I have completed this lesson and its activity</label>
              </details>
            </article>`;
          }).join("")}
        </div>
        <div class="ixprg-next-step"><strong>${done === 7 ? "All seven learning days completed" : "Your next step"}</strong><p>${done === 7 ? "Continue to the Practice Studio, complete the required practice and prepare for your final assessment." : `Complete Day ${Math.min(7, done + 1)} to continue your learning journey.`}</p><button type="button" class="ixprg-button" id="ixprgGoPractice">Go to Practice Studio →</button></div>
      `;
      content.querySelectorAll("[data-ixprg-complete]").forEach(input => {
        input.addEventListener("change", () => {
          const index = Number(input.dataset.ixprgComplete);
          const set = new Set(state.completed);
          if (input.checked) set.add(index); else {
            set.delete(index);
            [...set].filter(n => n > index).forEach(n => set.delete(n));
          }
          state.completed = [...set].sort((a,b) => a-b);
          academy(); save();
        });
      });
      content.querySelector("#ixprgGoPractice")?.addEventListener("click", () => showTab("practice"));
    }

    function missions() {
      const done = state.missionDone.length;
      content.innerHTML = `<div class="ixprg-section-head"><div><span class="ixprg-label">ROLE-BASED DAILY PLAN</span><h3>Your daily missions</h3><p>Today's practice tasks are selected for your assigned role: <strong>${esc(roleTitle)}</strong>.</p></div><span class="ixprg-count">${done} / ${dailyMissions.length} complete</span></div>
        <div class="ixprg-progress"><i style="width:${done/dailyMissions.length*100}%"></i></div>
        <div class="ixprg-notice">These are learning missions, not permission to contact real customers or change company records. Follow your assigned duties and supervisor instructions.</div>
        <div class="ixprg-mission-grid">${dailyMissions.map((m,i)=>`<article class="ixprg-mission-card ${state.missionDone.includes(i)?"is-complete":""}"><span class="ixprg-mission-number">MISSION 0${i+1}</span><h4>${esc(m.title)}</h4><p>${esc(m.detail)}</p><label class="ixprg-check"><input type="checkbox" data-ixprg-mission="${i}" ${state.missionDone.includes(i)?"checked":""}> Mark practice complete on this device</label></article>`).join("")}</div>`;
      content.querySelectorAll("[data-ixprg-mission]").forEach(input=>input.addEventListener("change",()=>{const n=Number(input.dataset.ixprgMission);const set=new Set(state.missionDone);if(input.checked)set.add(n);else set.delete(n);state.missionDone=[...set].sort((a,b)=>a-b);save();missions();}));
    }

    const examQuestions = isSalesRole ? [
      {q:"A business owner is busy. What is the best opening?",a:["Demand a few minutes.","Introduce yourself briefly and ask if this is a suitable time.","Start listing package prices."],c:1,e:"Respect their time and ask permission before continuing."},
      {q:"A prospect asks whether a feature exists, but you are unsure.",a:["Guess confidently.","Promise it will be added.","Check official information before answering."],c:2,e:"Only provide verified product information."},
      {q:"A customer says the current package is too expensive.",a:["Offer an unapproved discount.","Acknowledge the concern and share official package information.","Pressure them to pay immediately."],c:1,e:"Never invent discounts or pressure a customer."},
      {q:"What should you do before a product demonstration?",a:["Ask permission and understand the customer's need.","Collect their password.","Promise a guaranteed result."],c:0,e:"Ask permission and tailor the demonstration to a real need."},
      {q:"A prospect says they are not interested.",a:["Keep messaging repeatedly.","Threaten to stop supporting them.","Thank them and respect their decision."],c:2,e:"Respect boundaries and avoid unwanted contact."},
      {q:"When may you say a customer has subscribed?",a:["When they say they may pay.","Only when payment is confirmed in the official system.","When you send the payment link."],c:1,e:"Use the official system as the source of truth."},
      {q:"Which referral link should you share?",a:["Any link you create.","Another member's link.","Only the link assigned to your account, if referrals are part of your role."],c:2,e:"Never manipulate referral attribution."},
      {q:"A customer sends a password in chat. What should you do?",a:["Ask them to send the PIN too.","Do not request or retain credentials; direct them to safe official channels.","Save it in your notes."],c:1,e:"Protect credentials and sensitive information."},
      {q:"A customer asks for a commitment outside your authority.",a:["Promise it to close the sale.","Ignore the question.","Explain your limits and refer it to an authorised person."],c:2,e:"Stay within your assigned authority."},
      {q:"What is a professional follow-up?",a:["A polite message at an agreed or appropriate time.","Repeated messages every hour.","A message that invents urgency."],c:0,e:"Follow up respectfully and honestly."}
    ] : [
      {q:"A request is outside your assigned role. What should you do?",a:["Promise to do it anyway.","Use another person's account.","Explain your role and refer it to the authorised colleague."],c:2,e:"Stay within your role and follow the correct escalation path."},
      {q:"You are unsure whether information is correct.",a:["Guess to save time.","Verify it from an official source before advising.","Ask a customer to decide."],c:1,e:"Accuracy protects customers and the company."},
      {q:"A customer is upset. What is the best first response?",a:["Listen, acknowledge the concern and clarify the issue.","Argue with them.","Blame another team."],c:0,e:"Active listening and calm communication build trust."},
      {q:"A colleague asks for your password.",a:["Share it temporarily.","Send your verification code.","Never share credentials; use approved access procedures."],c:2,e:"Accounts and verification codes must remain private."},
      {q:"You discover an error in a work record.",a:["Hide it.","Report it and follow the approved correction process.","Delete the whole record."],c:1,e:"Be accountable and follow the official process."},
      {q:"A customer sends sensitive information in an ordinary chat.",a:["Save it in your personal notes.","Forward it to friends for advice.","Avoid retaining it and use approved secure channels."],c:2,e:"Protect private information and use authorised systems."},
      {q:"A task is delayed. What should you do?",a:["Say nothing.","Give a factual update and explain the next step.","Claim it is finished."],c:1,e:"Clear and honest updates support teamwork."},
      {q:"You receive an instruction that conflicts with company policy.",a:["Follow it without question.","Ask a customer what to do.","Pause and seek clarification from the authorised supervisor."],c:2,e:"Escalate conflicts and do not bypass policy."},
      {q:"What should a good handover include?",a:["Relevant facts, current status and next action without unnecessary sensitive data.","Passwords and private credentials.","Rumours about the customer."],c:0,e:"A good handover is concise, factual and privacy-safe."},
      {q:"What does completing training mean?",a:["You can ignore future instructions.","You understand your role but must still follow permissions and company processes.","You automatically gain administrator access."],c:1,e:"Training never grants new permissions by itself."}
    ];

    function assessment() {
      const ready = state.completed.length === 7;
      const locked = !ready || (state.retrainingRequired && state.completed.length < 7);
      content.innerHTML = `<div class="ixprg-section-head"><div><span class="ixprg-label">FINAL KNOWLEDGE CHECK</span><h3>Your role readiness assessment</h3><p>Ten questions based on your assigned role. You need at least 8 correct answers to pass.</p></div><span class="ixprg-count">80% required</span></div>
        <div class="ixprg-exam-summary"><div><small>ATTEMPTS USED</small><strong>${state.examAttempts} / 2</strong></div><div><small>PASS MARK</small><strong>80%</strong></div><div><small>LESSONS</small><strong>${state.completed.length} / 7</strong></div></div>
        <div class="ixprg-notice">Preview mode: attempt counts are stored on this device and are not tamper-proof or administrator-visible. Official examination enforcement requires secure backend support.</div>
        ${state.examPassed ? `<div class="ixprg-quiz-result"><div class="ixprg-result-icon">🏆</div><h4>Assessment passed in this preview</h4><p>Your local result is ${state.lastExamScore || 80}%. Official graduation and activation still require server verification.</p><button type="button" class="ixprg-button" id="ixprgOpenCertificate">View graduation preview →</button></div>` : state.examAttempts>=2 ? `<div class="ixprg-notice ixprg-warning"><strong>Two attempts used.</strong> Your next step is an administrator training review. No further attempt or official certificate is available in this preview.</div>` : locked ? `<div class="ixprg-notice ixprg-warning">${!ready ? "Complete all seven lessons in order before opening the final assessment." : "Complete the required retraining before your second attempt."}</div>` : `<div class="ixprg-exam-start"><h4>${state.examAttempts===1?"Second and final attempt":"Ready for your final assessment?"}</h4><p>Read each question carefully. Your result will be calculated when you submit all ten answers. A score below 80% requires retraining.</p><button type="button" class="ixprg-button" id="ixprgBeginExam">Start assessment →</button></div>`}
        <div id="ixprgExamArea"></div>`;
      content.querySelector("#ixprgOpenCertificate")?.addEventListener("click",()=>showTab("certificate"));
      content.querySelector("#ixprgBeginExam")?.addEventListener("click",()=>runExam());
    }

    function runExam() {
      const shuffled = examQuestions.map((q)=>({...q,answers:q.a.map((text,i)=>({text,correct:i===q.c})).sort(()=>Math.random()-.5)}));
      const area=content.querySelector("#ixprgExamArea");let index=0;const picks=[];
      function draw(){
        if(index>=shuffled.length){
          const score=picks.reduce((n,v,i)=>n+(v===true?1:0),0);const percent=Math.round(score/shuffled.length*100);state.examAttempts=Math.min(2,state.examAttempts+1);state.lastExamScore=percent;
          if(percent>=80){state.examPassed=true;state.retrainingRequired=false;}else{state.examPassed=false;state.retrainingRequired=true;if(state.examAttempts<2)state.completed=[];}
          save();
          area.innerHTML=`<div class="ixprg-quiz-result"><div class="ixprg-result-icon">${percent>=80?"🏆":"📘"}</div><h4>${percent>=80?"You passed the assessment":"Retraining required"}</h4><p>You scored <strong>${percent}%</strong> (${score} of ${shuffled.length}). ${percent>=80?"Your local graduation preview is now available.":state.examAttempts<2?"Review all seven learning days again before your second and final attempt.":"Both attempts have been used. Please seek administrator review."}</p><button type="button" class="ixprg-button" id="ixprgExamResultNext">${percent>=80?"View graduation preview →":state.examAttempts<2?"Return to retraining →":"Return to Academy"}</button></div>`;
          area.querySelector("#ixprgExamResultNext").onclick=()=>showTab(percent>=80?"certificate":"academy");return;
        }
        const q=shuffled[index];area.innerHTML=`<article class="ixprg-exam-question"><div class="ixprg-exam-top"><span>QUESTION ${index+1} OF ${shuffled.length}</span><span>${Math.round(index/shuffled.length*100)}% complete</span></div><div class="ixprg-progress"><i style="width:${index/shuffled.length*100}%"></i></div><h4>${esc(q.q)}</h4><div class="ixprg-answer-list">${q.answers.map((a,i)=>`<button type="button" data-exam-answer="${i}">${String.fromCharCode(65+i)}. ${esc(a.text)}</button>`).join("")}</div><div class="ixprg-exam-controls"><button type="button" class="ixprg-button" id="ixprgExamNext" disabled>${index===shuffled.length-1?"Submit assessment":"Next question →"}</button></div></article>`;
        area.querySelectorAll("[data-exam-answer]").forEach(btn=>btn.addEventListener("click",()=>{area.querySelectorAll("[data-exam-answer]").forEach(b=>b.classList.remove("is-selected"));btn.classList.add("is-selected");picks[index]=q.answers[Number(btn.dataset.examAnswer)].correct;area.querySelector("#ixprgExamNext").disabled=false;}));
        area.querySelector("#ixprgExamNext").onclick=()=>{if(typeof picks[index]!=="boolean")return;index++;draw();};
      }
      draw();
    }

    function certificate() {
      const passed=state.examPassed===true && state.completed.length===7;
      content.innerHTML = passed ? `<div class="ixprg-section-head"><div><span class="ixprg-label">GRADUATION PREVIEW</span><h3>Your learning achievement</h3><p>You have completed the local learning pathway and passed the preview assessment.</p></div></div><article class="ixprg-certificate"><div class="ixprg-cert-brand">INVOICE X PRO TECHNOLOGY</div><div class="ixprg-cert-star">✦</div><div class="ixprg-cert-kicker">CERTIFICATE OF LEARNING · PREVIEW ONLY</div><h2>Certificate of Completion</h2><p class="ixprg-cert-intro">This preview recognises the learning progress recorded on this device for</p><h3>${esc(memberName)}</h3><p class="ixprg-cert-role">${esc(roleTitle)}</p><p class="ixprg-cert-copy">for completing the seven-day Invoice X Pro Professional Academy learning pathway and achieving a passing score in the local practice assessment.</p><div class="ixprg-cert-footer"><span>Score: ${Number(state.lastExamScore||0)}%</span><span>${new Date().toLocaleDateString()}</span></div><div class="ixprg-cert-warning">NOT AN OFFICIAL CERTIFICATE · Server verification is not connected in this phase.</div></article><button type="button" class="ixprg-button" id="ixprgPrintCertificate">Print preview</button>` : `<div class="ixprg-section-head"><div><span class="ixprg-label">GRADUATION</span><h3>Your certificate journey</h3><p>Your certificate preview becomes available after completing all seven lessons and passing the final assessment.</p></div></div><div class="ixprg-notice">${state.examAttempts>=2?"Your two attempts are complete. Contact the administrator for a training review.":"Keep learning, practise your role and complete the assessment when you are ready."}</div><button type="button" class="ixprg-button" id="ixprgCertificateAcademy">Continue learning →</button>`;
      content.querySelector("#ixprgPrintCertificate")?.addEventListener("click",()=>window.print());
      content.querySelector("#ixprgCertificateAcademy")?.addEventListener("click",()=>showTab("academy"));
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

    const salesPracticeScenes = [
      {eyebrow:"SCENE 01 · THE FIRST HELLO",title:"Start with respect, not a sales pitch",actor:"👩🏽‍💼",bubble:"Good afternoon. I am busy right now. What do you need?",voice:"You approach a business owner. They are busy and ask what you need. A good team member stays calm, introduces themselves briefly and asks permission to continue.",tip:"Keep your first contact short. Ask permission before demonstrating anything."},
      {eyebrow:"SCENE 02 · DISCOVER THE NEED",title:"Ask before you explain",actor:"🧑🏾‍💻",bubble:"We currently write receipts manually. It works for us.",voice:"The business owner explains that they currently write receipts manually. Do not argue. Ask a useful question about how they keep records or find past transactions.",tip:"Good discovery questions help you understand whether there is a real need."},
      {eyebrow:"SCENE 03 · EXPLAIN THE VALUE",title:"Connect the product to the problem",actor:"🧾",bubble:"How would Invoice X Pro actually help my business?",voice:"Explain only what you can verify. Invoice X Pro supports business invoicing and receipts. Relate the official features to the need the customer has described.",tip:"Never invent a feature, package, discount, guarantee or result."},
      {eyebrow:"SCENE 04 · HANDLE AN OBJECTION",title:"Be helpful when someone hesitates",actor:"🤔",bubble:"I am not sure I want to pay for another system.",voice:"The customer is uncertain about paying. Acknowledge their concern, offer official package information and give them room to decide. Never pressure them or promise an unapproved discount.",tip:"Respect the customer's decision. Trust is more valuable than pressure."},
      {eyebrow:"SCENE 05 · CLOSE PROFESSIONALLY",title:"Agree on a clear next step",actor:"🤝",bubble:"Can you send me the details? I will look at them later.",voice:"The customer asks for details. Confirm the best channel, share the official website or approved information, and ask when a follow-up would be welcome.",tip:"Record only necessary business follow-up notes. Do not collect passwords, PINs or sensitive data."}
    ];
    const supportPracticeScenes = [
      {eyebrow:"SCENE 01 · LISTEN FIRST",title:"Understand the customer before responding",actor:"🧑🏾‍💻",bubble:"I cannot find the receipt I created yesterday.",voice:"A customer says they cannot find a receipt. Listen carefully, acknowledge the issue and ask a clarifying question without requesting their password.",tip:"Start by understanding the issue. Never ask for login credentials."},
      {eyebrow:"SCENE 02 · CLARIFY THE ISSUE",title:"Ask useful, safe questions",actor:"👩🏽‍💼",bubble:"I remember the customer name, but not the date.",voice:"Ask only for information needed to guide the customer. Do not request private credentials or unnecessary personal data.",tip:"Collect the minimum information needed to help."},
      {eyebrow:"SCENE 03 · VERIFY",title:"Check before giving instructions",actor:"🧾",bubble:"Can you guarantee it is not lost?",voice:"Do not guarantee an outcome before checking. Explain that you will confirm the correct steps using official guidance.",tip:"Be transparent about what you know and what you still need to verify."},
      {eyebrow:"SCENE 04 · ESCALATE",title:"Know when to involve another team",actor:"🤝",bubble:"I have tried that and it still does not work.",voice:"If the issue is outside your access or knowledge, prepare a factual escalation and direct it to the authorised support channel.",tip:"Escalation is a professional action, not a failure."},
      {eyebrow:"SCENE 05 · CLOSE CLEARLY",title:"Set a realistic next step",actor:"💬",bubble:"When will I hear back?",voice:"Do not invent a deadline. Explain the next step and provide a time only when it has been confirmed by the authorised team.",tip:"Never promise an unverified resolution time."}
    ];
    const marketingPracticeScenes = [
      {eyebrow:"SCENE 01 · KNOW THE BRAND",title:"Start with accurate product information",actor:"🎨",bubble:"Can I say Invoice X Pro guarantees more sales?",voice:"No. Marketing must describe verified product benefits and avoid guaranteed business outcomes.",tip:"Use accurate claims that can be supported."},
      {eyebrow:"SCENE 02 · KNOW THE AUDIENCE",title:"Speak to a real business need",actor:"🧑🏾‍💼",bubble:"Who is this campaign meant to help?",voice:"Define the business audience and the problem the message is intended to address.",tip:"A focused campaign is clearer than a generic message."},
      {eyebrow:"SCENE 03 · BUILD THE MESSAGE",title:"Make the message clear",actor:"📱",bubble:"The poster has too much text. What should I do?",voice:"Prioritise one clear message, readable text and a verified call to action.",tip:"Design for mobile readability."},
      {eyebrow:"SCENE 04 · CHECK APPROVAL",title:"Use approved offers and assets",actor:"🛡️",bubble:"Can I create a discount to attract customers?",voice:"Do not publish unapproved offers. Ask the authorised manager for approval before making a price or promotion claim.",tip:"Never invent discounts or package terms."},
      {eyebrow:"SCENE 05 · REVIEW RESULTS",title:"Report honestly",actor:"📊",bubble:"The campaign did not get many responses. Should I change the report?",voice:"No. Report results honestly and recommend a test or improvement based on what actually happened.",tip:"Accurate reporting helps the team improve."}
    ];
    const operationsPracticeScenes = [
      {eyebrow:"SCENE 01 · RECEIVE THE TASK",title:"Confirm what is expected",actor:"📋",bubble:"Please handle this new request today.",voice:"Confirm the task, expected outcome, priority and deadline before starting.",tip:"Clear task ownership prevents missed work."},
      {eyebrow:"SCENE 02 · CHECK THE RECORD",title:"Use verified information",actor:"🗂️",bubble:"The details do not match the source record.",voice:"Pause and verify the source. Do not guess or silently change official records.",tip:"Accuracy is more important than speed."},
      {eyebrow:"SCENE 03 · PROTECT ACCESS",title:"Respect permissions",actor:"🔐",bubble:"Can I use your login to finish this faster?",voice:"Never share accounts or verification codes. Request the correct authorised access instead.",tip:"Never bypass account permissions."},
      {eyebrow:"SCENE 04 · REPORT A BLOCKER",title:"Escalate early",actor:"🤝",bubble:"I cannot complete this without approval.",voice:"Explain the blocker, what you have checked and what approval or decision is needed.",tip:"Do not improvise around approval requirements."},
      {eyebrow:"SCENE 05 · HAND OVER",title:"Leave a clear update",actor:"📝",bubble:"What should the next person know?",voice:"Provide the current status, actions taken and next step without including unnecessary sensitive information.",tip:"A good handover is concise and factual."}
    ];
    const practiceScenes = isSalesRole ? salesPracticeScenes : (/support|customer care|service/i.test(roleTitle+" "+roleCategory) ? supportPracticeScenes : (/market|content|social/i.test(roleTitle+" "+roleCategory) ? marketingPracticeScenes : operationsPracticeScenes));
    const roleScenarios = isSalesRole ? [
      {q:"A shop owner says: ‘I already use a notebook. Why should I listen?’",answers:["Your notebook is useless. You must change today.","That makes sense. How do you find an old transaction when a customer asks for it?","Invoice X Pro guarantees you will double your income."],correct:1,why:"You respect their current process and ask a discovery question. You do not insult them or promise results."},
      {q:"A prospect asks for a discount you have not been authorised to offer. What do you say?",answers:["I can promise you 50% off.","Pay now and we will settle the discount later.","I can share the current official packages. I cannot promise an unapproved discount."],correct:2,why:"Only share approved prices and offers. Never invent a discount or commitment."},
      {q:"A customer says ‘not interested’. What is the best response?",answers:["Respect that. Thank them and leave the door open politely.","Keep calling until they agree.","Tell them their business will fail without it."],correct:0,why:"Respect boundaries and do not spam, threaten or pressure prospects."}
    ] : (/support|customer care|service/i.test(roleTitle+" "+roleCategory) ? [
      {q:"A customer says they cannot find a receipt. What should you do first?",answers:["Ask for their password.","Acknowledge the issue and ask a relevant clarifying question.","Tell them it is their fault."],correct:1,why:"Listen first and ask only for information needed to understand the issue."},
      {q:"You cannot resolve a technical issue. What is the right next step?",answers:["Promise it will be fixed today.","Ignore the customer.","Prepare a factual escalation through the approved channel."],correct:2,why:"Escalate issues outside your access or knowledge. Do not invent resolution times."},
      {q:"A customer shares a password in chat. What should you do?",answers:["Do not request or retain credentials; direct them to safe official channels.","Save it for later.","Forward it to another colleague's personal phone."],correct:0,why:"Protect credentials and sensitive information. Never ask for passwords or PINs."}
    ] : (/market|content|social/i.test(roleTitle+" "+roleCategory) ? [
      {q:"Which marketing claim is appropriate?",answers:["Invoice X Pro guarantees every business more profit.","Describe verified product features and benefits without guaranteeing results.","Invent a feature to make the advert exciting."],correct:1,why:"Marketing claims must be accurate and supportable."},
      {q:"A campaign includes a discount that has not been approved. What should you do?",answers:["Publish it quickly.","Tell customers the discount is guaranteed.","Pause and request approval before publishing the offer."],correct:2,why:"Never publish unapproved offers or pricing commitments."},
      {q:"A campaign performs poorly. What belongs in the report?",answers:["The actual results and a realistic improvement recommendation.","Invented engagement numbers.","Hide the campaign from the report."],correct:0,why:"Honest reporting helps the company learn and improve."}
    ] : [
      {q:"A work record does not match its source. What should you do?",answers:["Change it without checking.","Pause, verify the source and follow the approved correction process.","Delete the record."],correct:1,why:"Accuracy and accountability matter. Do not silently alter official records."},
      {q:"A colleague asks for your login to finish a task. What should you do?",answers:["Share your password.","Send your verification code.","Do not share credentials; request authorised access."],correct:2,why:"Never share accounts or verification codes."},
      {q:"A task is blocked pending approval. What should you do?",answers:["Bypass the approval.","Explain the blocker and request the required decision from the authorised person.","Mark the task completed."],correct:1,why:"Follow approval requirements and report blockers honestly."}
    ]));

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
        <div class="ixprg-section-head"><div><span class="ixprg-label">IMMERSIVE LEARNING · WATCH, LISTEN, PRACTISE</span><h3>Practice Studio</h3><p>A video-style guided walkthrough followed by real-world decision practice. Use Play, Pause, Back and Next. If your browser supports speech, you can listen to the narration too.</p></div><span class="ixprg-count">${practiceScenes.length} scenes · ${roleScenarios.length} challenges</span></div>
        <div class="ixprg-player" aria-label="Animated client conversation walkthrough">
          <div class="ixprg-player-top"><span><i></i> INVOICE X PRO FIELD CLASS</span><b id="ixprgSceneNo">1 / 5</b></div>
          <div class="ixprg-player-stage"><div class="ixprg-stage-glow"></div><div class="ixprg-scene-badge">LIVE PRACTICE SIMULATION</div><div class="ixprg-stage-person" id="ixprgActor">👩🏽‍💼</div><div class="ixprg-dialogue" id="ixprgDialogue">Good afternoon. I am busy right now. What do you need?</div><div class="ixprg-stage-subtitle" id="ixprgSceneCaption">You approach a business owner. They are busy and ask what you need.</div></div>
          <div class="ixprg-player-info"><small id="ixprgSceneEyebrow">SCENE 01 · THE FIRST HELLO</small><h4 id="ixprgSceneTitle">Start with respect, not a sales pitch</h4><p><b>Coach tip:</b> <span id="ixprgSceneTip">Keep your first contact short.</span></p></div>
          <div class="ixprg-player-progress"><i id="ixprgSceneProgress"></i></div>
          <div class="ixprg-player-controls"><button type="button" class="ixprg-button secondary" id="ixprgSceneBack">← Back</button><button type="button" class="ixprg-button" id="ixprgScenePlay">▶ Play walkthrough</button><button type="button" class="ixprg-button" id="ixprgSceneNext">Next scene →</button></div>
          <p class="ixprg-footnote">This is an interactive animated training simulation, not a recorded customer conversation. Narration depends on your device/browser voice support.</p>
        </div>
        <div class="ixprg-quiz-shell"><div class="ixprg-section-head"><div><span class="ixprg-label">YOUR TURN</span><h3>Role readiness challenge</h3><p>Choose the most professional response for your assigned role. Learn from the feedback after each answer.</p></div><span class="ixprg-count" id="ixprgQuizScore">Score: 0 / 3</span></div><div id="ixprgQuizArea"></div></div>
      `;
      paintScene();
      content.querySelector("#ixprgScenePlay").addEventListener("click",()=>{if(sceneTimer){stopScenePlayback();content.querySelector("#ixprgScenePlay").textContent="▶ Resume walkthrough";try{window.speechSynthesis?.cancel()}catch(_){}}else startScenePlayback()});
      content.querySelector("#ixprgSceneBack").addEventListener("click",()=>{stopScenePlayback();sceneIndex=Math.max(0,sceneIndex-1);paintScene()});
      content.querySelector("#ixprgSceneNext").addEventListener("click",()=>{stopScenePlayback();if(sceneIndex<practiceScenes.length-1){sceneIndex++;paintScene()}else{content.querySelector("#ixprgQuizArea").scrollIntoView({behavior:"smooth",block:"center"});speakScene("Now complete the client conversation challenge.")}});
      function drawQuiz(){
        const q=roleScenarios[quizIndex];
        content.querySelector("#ixprgQuizScore").textContent=`Score: ${quizScore} / ${roleScenarios.length}`;
        const area=content.querySelector("#ixprgQuizArea");
        if(!q){area.innerHTML=`<div class="ixprg-quiz-result"><div class="ixprg-result-icon">${quizScore===roleScenarios.length?"🏆":"🌱"}</div><h4>${quizScore===roleScenarios.length?"Excellent professional judgement!":"Practice makes progress."}</h4><p>You scored ${quizScore} out of ${roleScenarios.length}. Review the explanations, revisit the scenes and try again to strengthen your judgement.</p><button class="ixprg-button" id="ixprgQuizAgain">Try challenge again</button></div>`;area.querySelector("#ixprgQuizAgain").onclick=()=>{quizIndex=0;quizScore=0;drawQuiz()};return;}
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
      {tab:"practice",title:"5. Practise your role",body:"Watch the animated walkthrough, listen to narration if available and complete the role-play challenge."},
      {tab:"missions",title:"6. Complete daily missions",body:"Your daily practice missions are selected for your assigned role. Mark them complete after doing the activity."},
      {tab:"assessment",title:"7. Prepare for your assessment",body:"Complete all seven learning days before taking the 80% final assessment. You have two attempts, with retraining after a failed first attempt."},
      {tab:"certificate",title:"8. Graduation preview",body:"After passing, view your certificate preview. Official verification and administrator records will be connected in a later secure backend phase."}
    ];
    let tourIndex=0;
    let tourBoundTargets=[];
    function closeTour(){document.getElementById("ixprgTourLayer")?.remove();host.querySelectorAll(".ixprg-tour-target").forEach(x=>x.classList.remove("ixprg-tour-target"));tourBoundTargets.forEach(x=>x.removeEventListener("click",advanceTour));tourBoundTargets=[];window.removeEventListener("resize",positionTour);}
    function advanceTour(){
      tourIndex++;
      if(tourIndex>=tourSteps.length){closeTour();showTab("academy");return;}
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
      if (name === "missions") missions();
      if (name === "assessment") assessment();
      if (name === "certificate") certificate();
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
