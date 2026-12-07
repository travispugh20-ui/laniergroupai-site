/* The Lanier Group AI Office — plan builder.
   BACK END: each request is POSTed to a Google Apps Script web app owned by
   travispugh20@gmail.com. The script adds a row to the Lanier Leads sheet, puts a
   tentative hold on Travis's calendar, emails Travis, and emails the customer a
   confirmation. If the post fails, the request is kept in this browser (localStorage)
   and the visitor is asked to call or email instead. */
(function () {
  "use strict";

  var PRICES = {
    bundle: 2297,        // AI Service Office bundle: Setup + Training + first month of Support
    setup: 1297,         // à la carte Setup, up to 10 users
    training: 997,       // per workshop
    extraUser: 75,       // per extra user beyond 10
    supportInvoice: 197, // per month
    supportAch: 177      // per month, automatic bank draft
  };
  var SEPARATE_TOTAL = PRICES.setup + PRICES.training + PRICES.supportInvoice; // 2,491
  var BUNDLE_SAVES = SEPARATE_TOTAL - PRICES.bundle;                            // 194

  var BACKEND_URL = "https://script.google.com/macros/s/AKfycbzKOzE_4WMaIfexGPWmX5ToTR0frw2LGE96DgiIHf6oMF072rxaqTI_-ntrP9Cfm8w/exec";   // Apps Script web app /exec URL
  var BACKEND_TIMEOUT_MS = 30000;
  var STORE_REQUESTS = "lanier_ai_office_requests_unsent";

  var state = { path: null, mode: "bundle", step: 1, answers: {}, requestNo: null };

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function money(n) { return "$" + n.toLocaleString("en-US"); }
  function checked(name) { var el = $('input[name="' + name + '"]:checked'); return el ? el.value : ""; }
  function isChecked(name) { var el = $('input[name="' + name + '"]'); return !!(el && el.checked); }

  /* ---------------- selection + running estimate ---------------- */
  function selection() {
    var sel = { path: state.path, lines: [], onetime: 0, monthly: 0, monthlyNote: "" };
    if (state.path === "eval") {
      sel.lines.push({ label: "Free AI Office Evaluation (20 minutes by phone)", amount: "Free" });
      sel.title = "Free evaluation";
      return sel;
    }
    if (state.path !== "known") { sel.title = "Nothing picked yet"; return sel; }

    var billing = checked("support_billing") === "ach" ? "ach" : "invoice";
    var supportRate = billing === "ach" ? PRICES.supportAch : PRICES.supportInvoice;
    var billingLabel = billing === "ach" ? "automatic bank draft" : "invoice or card autopay";
    var extra = Math.max(0, parseInt($("#extra-users").value || "0", 10) || 0);

    if (state.mode === "bundle") {
      sel.title = "AI Service Office bundle";
      sel.lines.push({ label: "AI Service Office bundle (Setup + Training + first month of Support)", amount: money(PRICES.bundle) });
      sel.onetime += PRICES.bundle;
      sel.monthly = supportRate;
      sel.monthlyNote = "after the included first month, " + billingLabel;
    } else {
      sel.title = "À la carte";
      var any = false;
      if (isChecked("setup")) { sel.lines.push({ label: "AI Office Setup (up to 10 users)", amount: "from " + money(PRICES.setup) }); sel.onetime += PRICES.setup; any = true; }
      if (isChecked("training")) {
        var q = Math.max(1, parseInt($("#training-qty").value || "1", 10) || 1);
        sel.lines.push({ label: "AI Office Training" + (q > 1 ? " × " + q + " workshops" : " (1 workshop)"), amount: money(PRICES.training * q) });
        sel.onetime += PRICES.training * q; any = true;
      }
      if (isChecked("support")) {
        sel.lines.push({ label: "AI Office Support (" + billingLabel + ")", amount: money(supportRate) + "/mo" });
        sel.monthly = supportRate; any = true;
      }
      if (!any) sel.lines.push({ label: "No pieces picked yet", amount: "" });
    }
    if (extra > 0) {
      sel.lines.push({ label: "Extra users beyond 10 × " + extra, amount: money(PRICES.extraUser * extra) });
      sel.onetime += PRICES.extraUser * extra;
    }
    sel.supportBilling = billingLabel;
    return sel;
  }

  function renderSummary() {
    var sel = selection();
    ["", "-2", "-3", "-4"].forEach(function (suffix) {
      var ul = $("#pb-lines" + suffix);
      if (!ul) return;
      ul.innerHTML = "";
      sel.lines.forEach(function (l) {
        var li = document.createElement("li");
        var a = document.createElement("span"); a.textContent = l.label;
        var b = document.createElement("span"); b.textContent = l.amount;
        li.appendChild(a); li.appendChild(b); ul.appendChild(li);
      });
      $("#pb-onetime" + suffix).textContent = sel.path === "eval" ? "Free" : money(sel.onetime);
      var m = $("#pb-monthly" + suffix);
      m.textContent = sel.monthly ? money(sel.monthly) + "/mo" : (sel.path === "eval" ? "None" : "$0/mo");
    });
    var after = $(".pb-after");
    if (after) after.textContent = (state.path === "known" && state.mode === "bundle") ? "(after the included first month)" : "";

    var save = $("#pb-save");
    if (state.path === "known" && state.mode === "bundle") {
      save.hidden = false;
      save.textContent = "Bundle vs. separately: " + money(PRICES.setup) + " + " + money(PRICES.training) + " + " + money(PRICES.supportInvoice) + " = " + money(SEPARATE_TOTAL) + ". The bundle is " + money(PRICES.bundle) + ", so you save " + money(BUNDLE_SAVES) + ".";
    } else if (state.path === "known" && state.mode === "alacarte" && isChecked("setup") && isChecked("training") && isChecked("support")) {
      save.hidden = false;
      save.textContent = "Tip: the AI Service Office bundle includes all three for " + money(PRICES.bundle) + ", which saves " + money(BUNDLE_SAVES) + " (plus any extra users).";
    } else {
      save.hidden = true;
    }
  }

  /* ---------------- steps ---------------- */
  function showStep(n) {
    state.step = n;
    [1, 2, 3, 4].forEach(function (i) { $("#step-" + i).hidden = i !== n; });
    $$("#pb-steps li").forEach(function (li) {
      var s = parseInt(li.getAttribute("data-step"), 10);
      li.classList.toggle("is-current", s === n);
      li.classList.toggle("is-done", s < n);
      if (s === n) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
    });
    if (n === 2) configureQuestionnaire();
    window.scrollTo({ top: 0, behavior: "auto" });
    renderSummary();
  }

  function setPath(path) {
    state.path = path;
    var r = $('input[name="path"][value="' + path + '"]');
    if (r) r.checked = true;
    $("#pb-build").hidden = path !== "known";
    $("#pb-eval-note").hidden = path !== "eval";
    renderSummary();
  }

  function setMode(mode) {
    state.mode = mode;
    $("#pb-alacarte").hidden = mode !== "alacarte";
    $("#bundle-math").hidden = mode !== "bundle";
    renderSummary();
  }

  function configureQuestionnaire() {
    var long = state.path === "known";
    $("#long-only").hidden = !long;
    // Disable hidden long-only inputs so they aren't collected or validated.
    $$("#long-only input, #long-only select, #long-only textarea").forEach(function (el) { el.disabled = !long; });
    $("#s2-title").textContent = long ? "Setup questionnaire" : "Free evaluation questionnaire";
    $("#q-sub").textContent = long
      ? "A few more questions so Travis can prepare your setup plan and written proposal. Takes about 5 minutes."
      : "Short and simple, about 2 minutes. No login needed for the evaluation.";
    var sel = selection();
    $("#q-context").textContent = "You picked: " + sel.title + (sel.path === "known" && sel.onetime ? " · starting estimate " + money(sel.onetime) + " one-time" : "");
  }

  /* ---------------- validation ---------------- */
  function showError(id, msg) {
    var el = $(id);
    el.textContent = msg || "";
    el.hidden = !msg;
  }

  function validateForm(form, errorId) {
    var bad = $$("input, select, textarea", form).filter(function (el) { return !el.disabled && !el.checkValidity(); });
    $$(".is-invalid", form).forEach(function (el) { el.classList.remove("is-invalid"); });
    if (!bad.length) { showError(errorId, ""); return true; }
    bad.forEach(function (el) { el.classList.add("is-invalid"); });
    showError(errorId, "Please fill in the highlighted " + (bad.length === 1 ? "field" : "fields") + " to continue.");
    bad[0].focus();
    return false;
  }

  /* ---------------- collect answers ---------------- */
  function collect(form) {
    var out = {};
    $$("input, select, textarea", form).forEach(function (el) {
      if (!el.name || el.disabled || el.classList.contains("hp")) return;
      if (el.type === "radio") { if (el.checked) out[el.name] = el.value; return; }
      if (el.type === "checkbox") {
        if (form.querySelectorAll('input[type="checkbox"][name="' + el.name + '"]').length > 1) {
          out[el.name] = out[el.name] || [];
          if (el.checked) out[el.name].push(el.value);
        } else {
          out[el.name] = el.checked ? (el.value || "yes") : "no";
        }
        return;
      }
      out[el.name] = el.value.trim();
    });
    return out;
  }

  function fmtDate(v) {
    if (!v) return "";
    var p = v.split("-");
    var d = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
    return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  }

  /* ---------------- submit to the back end ---------------- */
  function keepLocalCopy(payload) {
    try {
      var list = JSON.parse(localStorage.getItem(STORE_REQUESTS) || "[]");
      list = list.filter(function (x) { return x.client_id !== payload.client_id; });
      list.push(payload);
      localStorage.setItem(STORE_REQUESTS, JSON.stringify(list));
    } catch (e) { /* storage blocked: ignore */ }
  }
  function dropLocalCopy(payload) {
    try {
      var list = JSON.parse(localStorage.getItem(STORE_REQUESTS) || "[]");
      localStorage.setItem(STORE_REQUESTS, JSON.stringify(list.filter(function (x) { return x.client_id !== payload.client_id; })));
    } catch (e) { /* ignore */ }
  }

  // Resolves {ok:true, request_number} or {ok:false, error}. Never rejects.
  function submitRequest(payload) {
    keepLocalCopy(payload); // fallback copy, removed once the server confirms
    if (!BACKEND_URL || BACKEND_URL.indexOf("http") !== 0 || !window.fetch) {
      console.warn("Back end not configured; request kept in this browser only.");
      return Promise.resolve({ ok: false, error: "not_configured" });
    }
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, BACKEND_TIMEOUT_MS) : null;
    return fetch(BACKEND_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" }, // simple request: no CORS preflight
      body: JSON.stringify(payload),
      signal: ctl ? ctl.signal : undefined
    }).then(function (r) { return r.json(); }).then(function (data) {
      if (timer) clearTimeout(timer);
      if (data && data.ok && data.request_number) { dropLocalCopy(payload); return { ok: true, request_number: data.request_number }; }
      return { ok: false, error: (data && data.error) || "server" };
    }).catch(function (err) {
      if (timer) clearTimeout(timer);
      console.warn("Request post failed:", err);
      return { ok: false, error: "network" };
    });
  }

  function newClientId() {
    try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) { /* fall through */ }
    return "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }

  /* ---------------- wire up ---------------- */
  document.addEventListener("DOMContentLoaded", function () {
    // Date inputs: no past days.
    var today = new Date(); today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
    var minDate = today.toISOString().slice(0, 10);
    $$('input[type="date"]').forEach(function (el) { el.min = minDate; });

    $$('input[name="path"]').forEach(function (el) { el.addEventListener("change", function () { setPath(el.value); }); });
    $$('input[name="mode"]').forEach(function (el) { el.addEventListener("change", function () { setMode(el.value); }); });
    $$('input[name="support_billing"], #extra-users, #training-qty, input[name="setup"], input[name="support"]').forEach(function (el) {
      el.addEventListener("input", renderSummary); el.addEventListener("change", renderSummary);
    });
    $('input[name="training"]').addEventListener("change", function () {
      $("#training-qty-wrap").hidden = !this.checked; renderSummary();
    });

    $$("[data-next]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!state.path) return;
        if (state.path === "known" && state.mode === "alacarte" && !(isChecked("setup") || isChecked("training") || isChecked("support"))) {
          alert("Pick at least one piece (Setup, Training or Support), or choose the bundle.");
          return;
        }
        showStep(parseInt(btn.getAttribute("data-next"), 10));
      });
    });
    $$("[data-back]").forEach(function (btn) {
      btn.addEventListener("click", function () { showStep(parseInt(btn.getAttribute("data-back"), 10)); });
    });

    $("#q-form").addEventListener("submit", function (e) {
      e.preventDefault();
      if (!validateForm(this, "#q-error")) return;
      state.answers.questionnaire = collect(this);
      showStep(3);
    });

    $("#t-form").addEventListener("submit", function (e) {
      e.preventDefault();
      if (this.elements["company_fax"] && this.elements["company_fax"].value) return; // honeypot
      if (!validateForm(this, "#t-error")) return;
      var t = collect(this);
      state.answers.callTimes = t;
      var sel = selection();
      if (!state.clientId) state.clientId = newClientId();
      var payload = {
        client_id: state.clientId,
        submitted_at: new Date().toISOString(),
        page: window.location.origin + window.location.pathname,
        path: state.path === "eval" ? "Free evaluation" : "I already know what I want",
        plan_mode: state.path === "known" ? (state.mode === "bundle" ? "AI Service Office bundle" : "À la carte") : null,
        selection_lines: sel.lines,
        onetime_starting_estimate: sel.path === "eval" ? 0 : sel.onetime,
        monthly_support: sel.monthly,
        support_billing: sel.supportBilling || null,
        questionnaire: state.answers.questionnaire || {},
        intro_call_choices: [1, 2, 3].map(function (i) {
          return t["slot" + i + "_date"] ? { day: t["slot" + i + "_date"], time: t["slot" + i + "_time"] } : null;
        }).filter(Boolean),
        avoid_times: t.avoid_times || "",
        consent: t.consent === "yes"
      };
      var btn = $('button[type="submit"]', this);
      var btnLabel = btn.textContent;
      btn.disabled = true; btn.textContent = "Sending…";
      showError("#t-error", "");
      submitRequest(payload).then(function (res) {
        btn.disabled = false; btn.textContent = btnLabel;
        if (res.ok) {
          if (typeof gtag === 'function') {
            gtag('event', 'generate_lead', { method: 'consultation_form' });
          }
          payload.request_number = res.request_number;
          state.requestNo = res.request_number;
          renderConfirmation(payload);
          showStep(4);
        } else if (res.error === "invalid") {
          showError("#t-error", "Something in the form needs another look (check your email, phone and call days), then try again.");
        } else {
          showError("#t-error", "We could not send your request just now. Nothing was lost on your end, so you can press the button again, or call (945) 403-4434 or email hello@laniergroupai.net and we will take it from there.");
        }
      });
    });

    ["#q-form", "#t-form"].forEach(function (sel) {
      var f = $(sel);
      f.addEventListener("input", function (e) {
        e.target.classList.remove("is-invalid");
        var err = f.querySelector(".pb-error");
        if (err && !$$(".is-invalid", f).length) { err.hidden = true; err.textContent = ""; }
      });
    });

    // Deep links: plan-builder.html?path=eval | ?path=known
    // Optional ?industry=<slug> prefills the questionnaire if the option exists.
    var qs = new URLSearchParams(window.location.search);
    var p = (qs.get("path") || "").toLowerCase();
    if (p === "eval" || p === "known") setPath(p);
    var industryMap = {
      plumbing: "Plumbing",
      hvac: "HVAC",
      electricians: "Electrical",
      construction: "Construction",
      "home-builders": "Construction",
      "auto-repair": "Mechanic or auto shop",
      "home-services": "Other home service business",
      "pest-control": "Pest control",
      roofing: "Roofing",
      "site-acquisition": "Other small business"
    };
    var industrySlug = (qs.get("industry") || "").toLowerCase();
    var industryLabel = industryMap[industrySlug] || "";
    var industrySelect = document.querySelector('select[name="industry"]');
    if (industrySelect && industryLabel) {
      var opts = Array.prototype.slice.call(industrySelect.options);
      var match = opts.filter(function (o) { return o.text === industryLabel; })[0];
      if (match) industrySelect.value = match.value || match.text;
    }
    setMode("bundle");
    showStep(1);
  });

  function renderConfirmation(payload) {
    var full = (payload.questionnaire.name || "").replace(/\s*\(fake\)\s*/i, "").trim();
    $("#c-name").textContent = full || "there";
    $("#c-reqnum").textContent = payload.request_number;
    var ul = $("#c-slots"); ul.innerHTML = "";
    payload.intro_call_choices.forEach(function (c, i) {
      var li = document.createElement("li");
      var a = document.createElement("span"); a.textContent = "Choice " + (i + 1);
      var b = document.createElement("span"); b.textContent = fmtDate(c.day) + (c.time ? " · " + c.time : "");
      li.appendChild(a); li.appendChild(b); ul.appendChild(li);
    });
    if (payload.avoid_times) {
      var li2 = document.createElement("li");
      var a2 = document.createElement("span"); a2.textContent = "Doesn't work";
      var b2 = document.createElement("span"); b2.textContent = payload.avoid_times;
      li2.appendChild(a2); li2.appendChild(b2); ul.appendChild(li2);
    }
  }
})();
