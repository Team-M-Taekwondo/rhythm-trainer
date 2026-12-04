/* ============================================================
   MTEAM Tempo Trainer — UI controller
   Wires screens, builds sessions, and renders the run view.
   ============================================================ */
(function () {
  const MT = window.MT;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  let forms = MT.loadForms();
  let settings = MT.loadSettings();

  /* -------------------- admin gate --------------------
     Editor + Settings are admin-only. Unlock a device with ?admin=1
     (persists), lock it again with ?admin=0. The team uses the plain URL
     and never sees them. (Client-side gate — obscurity, not hard security.) */
  const _params = new URLSearchParams(location.search);
  if (_params.get("admin") === "1") localStorage.setItem("mteam.admin", "1");
  if (_params.get("admin") === "0") localStorage.removeItem("mteam.admin");
  const isAdmin = localStorage.getItem("mteam.admin") === "1";
  document.body.classList.toggle("admin", isAdmin);

  /* -------------------- debug overlay (?debug=1) --------------------
     Shows a live log of audio-context state + speech events on-screen, so we
     can see what iOS is doing to the spoken cues on a real device. */
  if (_params.get("debug") === "1") {
    const box = document.createElement("div");
    box.style.cssText =
      "position:fixed;top:0;left:0;right:0;max-height:38vh;overflow:hidden;z-index:99999;" +
      "background:rgba(0,0,0,.86);color:#7CFC00;font:11px/1.3 ui-monospace,Menlo,monospace;" +
      "padding:6px 8px;white-space:pre-wrap;pointer-events:none;";
    const add = () => document.body.appendChild(box);
    if (document.body) add(); else document.addEventListener("DOMContentLoaded", add);
    const lines = [];
    let n = 0;
    const t0 = performance.now();
    MT._log = function (m) {
      n++;
      lines.push(n + " +" + Math.round(performance.now() - t0) + "ms " + m);
      if (lines.length > 40) lines.shift();
      box.textContent = lines.join("\n");
    };
    MT._log(
      "debug on · SS=" + (window.speechSynthesis ? "yes" : "no") +
      " voices=" + (window.speechSynthesis ? speechSynthesis.getVoices().length : 0)
    );
  }

  /* -------------------- brand logo on every screen --------------------
     Home has the big logo; stamp a small MTEAM mark into every other screen's
     header so the brand shows across the whole app.
     The logo file is a black-on-white JPG. Home flips it with a CSS blend,
     but inside the glass topbar (its own stacking context) the blend can only
     see the bar, so the white box came out as a solid black block. Here the
     JPG goes through an SVG colour-matrix instead: black strokes → opaque
     white, white paper → transparent. Real transparency, no blending. */
  (function stampLogos() {
    const NS = "http://www.w3.org/2000/svg";
    const mk = (cls) => {
      const svg = document.createElementNS(NS, "svg");
      svg.setAttribute("class", cls);
      svg.setAttribute("viewBox", "0 0 520 150");
      svg.setAttribute("role", "img");
      svg.setAttribute("aria-label", "MTEAM");
      const id = "logo-ink-" + Math.random().toString(36).slice(2, 7);
      svg.innerHTML =
        `<filter id="${id}" color-interpolation-filters="sRGB">` +
        // R,G,B → 1 (white); alpha → 1 − luminance (ink opaque, paper clear)
        `<feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  -0.299 -0.587 -0.114 0 1"/>` +
        `</filter>` +
        `<image href="assets/logo1.JPG" width="520" height="150" preserveAspectRatio="xMidYMid meet" filter="url(#${id})"/>`;
      return svg;
    };
    // Size the viewBox to the JPG's real shape once it's known, so the mark
    // isn't letterboxed inside a 520×150 frame.
    const probe = new Image();
    probe.onload = () => {
      const w = probe.naturalWidth, h = probe.naturalHeight;
      if (!w || !h) return;
      $$(".topbar-logo, .run-top-logo").forEach((svg) => {
        svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
        const img = svg.querySelector("image");
        if (img) { img.setAttribute("width", w); img.setAttribute("height", h); }
        svg.style.aspectRatio = w + " / " + h;
      });
    };
    probe.src = "assets/logo1.JPG";
    $$(".topbar").forEach((bar) => bar.appendChild(mk("topbar-logo")));
    const runTop = $(".run-top");
    if (runTop) runTop.insertBefore(mk("run-top-logo"), runTop.querySelector(".run-meta"));
  })();

  /* -------------------- home button on every screen --------------------
     Quick way back to the home screen from anywhere (the run screen already
     has its own exit ×). Routed through the same data-goto click handler. */
  (function stampHomeButtons() {
    $$(".topbar").forEach((bar) => {
      const b = document.createElement("button");
      b.className = "icon-btn home-btn";
      b.dataset.goto = "home";
      b.setAttribute("aria-label", "Home");
      b.innerHTML =
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h5v-6h4v6h5V9.5"/></svg>';
      bar.appendChild(b);
    });
  })();

  /* -------------------- last-updated stamp --------------------
     document.lastModified is the HTML's Last-Modified header (GitHub Pages
     sends the deploy time), already converted to the viewer's local time.
     The HTML is never cached (no-cache metas) and changes every deploy
     (?v= bump), so this always reflects the latest update — no manual bump. */
  (function showLastUpdated() {
    const el = $("#app-updated");
    if (!el) return;
    const d = new Date(document.lastModified);
    if (isNaN(d.getTime())) return;
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    let h = d.getHours();
    const ap = h >= 12 ? "pm" : "am";
    h = h % 12 || 12;
    const min = String(d.getMinutes()).padStart(2, "0");
    el.textContent = `Last updated on ${months[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()} @ ${h}:${min} ${ap}`;
  })();

  /* -------------------- tempo preview --------------------
     ▶ Preview beside a tempo picker plays 5 beats at the picked speed so
     coaches can hear it before starting. Drills tick their chosen sound;
     Counting speaks the first five counts. The picker already shows the
     level-adjusted value, so the preview matches the run. One at a time —
     tap again, start the run or leave the screen to stop it; a new speed or
     level restarts it at the new pace. */
  const PREVIEW_BEATS = 5;
  let preview = null; // { kind, btn, label, bus, spoken, timers }
  function stopPreview(cut) {
    if (!preview) return;
    preview.timers.forEach(clearTimeout);
    if (preview.bus) {
      try { preview.bus.disconnect(); } catch (e) {}
    }
    if (cut !== false && preview.spoken) MT.cancelSpeech();
    preview.btn.classList.remove("playing");
    preview.btn.textContent = preview.label;
    preview = null;
  }
  // beats: how many hits/counts; hold: kick-hold seconds after the last beat
  // (woodblock ticks, like the real set end); chime: soft set chime at the end.
  function previewSettings(kind, btn) {
    if (kind === "drill")
      return { interval: Number($("#drill-tempo").value) || 0.8, sound: drillSound, hold: Number($("#drill-hold").value) || 0 };
    if (kind === "preset") {
      // Crane-style counted presets: spoken counts at their fixed pace, chime on the last.
      if (presetDrill && presetDrill.counted)
        return { interval: presetDrill.tempo, sound: null, beats: presetDrill.reps, chime: true };
      return { interval: Number($("#preset-tempo").value) || 0.8, sound: presetSound, hold: presetHold() };
    }
    if (kind === "cdrill") {
      // One Preset Counting drill row: its own interval at the current level.
      const d = MT.COUNT_DRILLS.find((x) => x.id === btn.dataset.cd);
      if (!d) return { interval: 1, sound: null };
      return { interval: drillTempo(d), sound: null, beats: d.count > 0 ? d.count : PREVIEW_BEATS, chime: d.count > 0 };
    }
    return { interval: Math.max(0.1, Number($("#count-interval").value) || 2), sound: null }; // counting: spoken counts
  }
  function startPreview(btn) {
    stopPreview();
    MT.unlockAudio();
    const kind = btn.dataset.preview;
    if (kind === "combo") return startComboPreview(btn);
    const { interval, sound, hold = 0, beats = PREVIEW_BEATS, chime = false } = previewSettings(kind, btn);
    const p = { kind, btn, label: btn.textContent, bus: null, spoken: !sound, timers: [] };
    preview = p;
    btn.classList.add("playing");
    btn.textContent = "■ Stop";
    let end = (beats - 1) * interval; // time of the last beat
    if (sound) {
      p.bus = MT.createBus(); // disconnecting it silences already-scheduled hits
      const t0 = MT.now() + 0.05;
      for (let i = 0; i < beats; i++) MT.playSound(sound, t0 + i * interval, false, p.bus);
      // Kick hold: the rep's tempo elapses, then one woodblock tick per held
      // second, last one accented — same as runCounts.
      const h = Math.round(Math.min(10, hold));
      for (let k = 1; k <= h; k++) MT.playSound("woodblock", t0 + end + interval + (k - 1), k === h, p.bus);
      if (h) end += interval + (h - 1);
    } else {
      for (let i = 0; i < beats; i++) {
        p.timers.push(setTimeout(() => MT.speak(MT.countWord(i + 1), { rate: 1.0 }), i * interval * 1000));
      }
      if (chime) {
        end += interval;
        p.timers.push(setTimeout(() => MT.playSetChime(), end * 1000));
        end += 0.6;
      }
    }
    // Reset the button once the last beat has rung out (don't cut its tail).
    p.timers.push(setTimeout(() => {
      if (preview === p) stopPreview(false);
    }, (end + 0.8) * 1000));
  }
  // Speed or level changed: if that screen's preview is playing, replay it.
  function refreshPreview(kind) {
    if (preview && preview.kind === kind) startPreview(preview.btn);
  }
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-preview]");
    if (!btn) return;
    if (preview && preview.btn === btn) stopPreview();
    else startPreview(btn);
  });

  /* -------------------- screen routing -------------------- */
  // Which bottom tab lights up for each screen.
  const TAB_FOR = {
    home: "home",
    "poomsae-hub": "poomsae", "build-forms": "poomsae", "build-pdrill": "poomsae",
    drills: "drills", "build-drill": "drills", "preset-drills": "drills", "preset-config": "drills", "build-combo": "drills",
    "build-count": "count",
    randomizer: "random",
  };
  function show(name) {
    stopPreview(); // leaving a screen (or starting a run) ends any preview
    $$(".screen").forEach((s) => s.classList.toggle("active", s.dataset.screen === name));
    $$("#tabbar .tab").forEach((t) => t.classList.toggle("active", TAB_FOR[name] === t.dataset.tab));
    window.scrollTo(0, 0);
  }
  // Point a screen's back arrow at a different screen when a config screen
  // is opened from somewhere other than its usual parent.
  function setBackButton(screen, dest) {
    const btn = $(`.screen[data-screen="${screen}"] .topbar .icon-btn`);
    if (btn) btn.dataset.goto = dest;
  }
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-goto]");
    if (t) {
      const dest = t.dataset.goto;
      // Block admin-only screens for the team.
      if (!isAdmin && (dest === "editor" || dest === "settings")) return;
      if (dest === "editor") renderEditor();
      if (dest === "settings") renderSettings();
      if (dest === "build-forms") {
        formsBoost = 1; // speed boost always starts at Normal
        renderFormsBuilder();
      }
      if (dest === "build-drill") renderDrillBuilder();
      if (dest === "build-combo") renderComboBuilder();
      if (dest === "preset-drills") {
        // A fresh landing from the Drills hub starts at the Standing/Ground
        // chooser; coming back from a config screen keeps the open group.
        const cur = document.querySelector(".screen.active");
        if (cur && cur.dataset.screen === "drills") presetGroup = presetStance = null;
        renderPresetList();
      }
      if (dest === "build-count") renderCountBuilder();
      if (dest === "randomizer") renderRandomizer();
      if (dest === "build-pdrill") {
        // The list depends on decoded audio — this tap is a user gesture, so
        // unlock, decode anything pending (iOS), then render with real data.
        MT.unlockAudio();
        pdrillBoost = 1; // speed boost always starts at Normal
        renderPdrillBuilder();
        if (MT.decodePendingClips) {
          Promise.resolve(MT.decodePendingClips()).then(() => {
            if ($(".screen[data-screen='build-pdrill']").classList.contains("active")) renderPdrillBuilder();
          });
        }
      }
      show(dest);
    }
  });

  /* -------------------- helpers -------------------- */
  function fillTempoSelect(sel, value, suffix, tempos) {
    const list = tempos || MT.TEMPOS;
    const suf = suffix != null ? suffix : " s";
    sel.innerHTML = list.map((v) => `<option value="${v}">${v}${suf}</option>`).join("");
    sel.value = value != null ? value : 1;
  }
  // Kick-hold picker: 0 (off) to 10 seconds, counted out on the woodblock.
  function fillHoldSelect(sel, value) {
    sel.innerHTML = Array.from(
      { length: 11 },
      (_, i) => `<option value="${i}">${i === 0 ? "0 s (no hold)" : i + " s"}</option>`
    ).join("");
    sel.value = value || 0;
  }

  /* -------------------- random-draw pool --------------------
     "Random from range" lists every poomsae in the range as a chip — tap one
     to leave it out of the draw (say, skip Pal Jang but keep 1–7 and Koryo).
     Exclusions are remembered per builder, so moving the range doesn't
     reset them. prefix is "rand" (Full Poomsae) or "pdrill-rand" (Intro). */
  const poolExcluded = { rand: new Set(), "pdrill-rand": new Set() };
  function poolForms(prefix) {
    const list = prefix === "rand" ? sectionForms(formsSection, formsDivision) : pdrillForms();
    const from = Number($(`#${prefix}-from`).value);
    const to = Number($(`#${prefix}-to`).value);
    return list.filter((f) => f.id >= from && f.id <= to);
  }
  // Poomsae still in the draw after the coach's exclusions.
  function poolActive(prefix) {
    const ex = poolExcluded[prefix];
    return poolForms(prefix).filter((f) => !ex.has(f.id));
  }
  const shortName = (f) => f.name.replace(/^Taegeuk /, "");
  function renderPool(prefix) {
    const ex = poolExcluded[prefix];
    const list = poolForms(prefix);
    $(`#${prefix}-pool`).innerHTML = list
      .map(
        (f) =>
          `<button type="button" class="pool-chip ${ex.has(f.id) ? "" : "active"}" data-pool-id="${f.id}" aria-pressed="${!ex.has(f.id)}">${f.id} · ${shortName(f)}</button>`
      )
      .join("");
    const on = list.filter((f) => !ex.has(f.id)).length;
    $(`#${prefix}-pool-count`).textContent = list.length ? `${on} of ${list.length}` : "";
  }
  document.addEventListener("click", (e) => {
    const all = e.target.closest("[data-pool-all]");
    const none = e.target.closest("[data-pool-none]");
    const chip = e.target.closest("[data-pool-id]");
    if (!all && !none && !chip) return;
    const prefix = all
      ? all.dataset.poolAll
      : none
      ? none.dataset.poolNone
      : chip.closest(".pool-chips").id.replace(/-pool$/, "");
    const ex = poolExcluded[prefix];
    if (all) poolForms(prefix).forEach((f) => ex.delete(f.id));
    else if (none) poolForms(prefix).forEach((f) => ex.add(f.id));
    else {
      const id = Number(chip.dataset.poolId);
      if (ex.has(id)) ex.delete(id);
      else ex.add(id);
    }
    renderPool(prefix);
    if (prefix === "rand") updateFormsEst();
    else updatePdrillEst();
  });

  /* -------------------- FORMS builder -------------------- */
  let formsSection = "black";
  let formsDivision = "cadet";
  let formsBoost = 1; // user speed boost — resets to Normal on entry
  function sectionForms(section, division) {
    const all = MT.loadForms();
    const ids = MT.poomsaeIdsFor(section, division, all);
    return all.filter((f) => ids.indexOf(f.id) !== -1);
  }
  // A form as the run-item shape the estimator expects.
  function formItemFor(f, section, division) {
    return {
      id: f.id,
      name: f.name,
      spoken: f.spoken || f.name,
      counts: f.counts,
      announce: true,
      section,
      division: section === "black" ? division : "",
      boost: formsBoost,
    };
  }
  // Total-time line under the builder — recomputed on every selection change.
  function updateFormsEst() {
    const el = $("#forms-est");
    if (!el) return;
    if (formsSection === "black" && formsDivision === "mixed") {
      const divisions = $$("#mixed-divisions input:checked").map((c) => c.value);
      if (!divisions.length) {
        el.textContent = "";
        return;
      }
      const t = MT.estimateSession({
        kind: "mixed",
        divisions,
        rounds: Math.max(1, Number($("#mixed-rounds").value) || 1),
        switchSeconds: Math.max(0, Number($("#mixed-switch").value) || 0),
        boost: formsBoost,
      });
      el.textContent = "Est. total: ~" + MT.fmtTime(t) + " · varies with the draw";
      return;
    }
    const settings = MT.loadSettings();
    const rest = Math.max(0, Number($("#forms-rest").value) || 0);
    const mode = $("#forms-mode .seg-btn.active").dataset.mode;
    if (mode === "pick") {
      const ids = $$("#forms-checklist input:checked").map((c) => Number(c.value));
      if (!ids.length) {
        el.textContent = "Pick poomsae to see a total time.";
        return;
      }
      const all = MT.loadForms();
      let t = 0;
      ids.forEach((id) => {
        const f = all.find((x) => x.id === id);
        if (f) t += MT.estimatePoomsaeItem(formItemFor(f, formsSection, formsDivision), settings);
      });
      t += Math.max(0, ids.length - 1) * rest;
      el.textContent = "Est. total: ~" + MT.fmtTime(t);
    } else {
      const from = Number($("#rand-from").value);
      const to = Number($("#rand-to").value);
      const count = Math.max(1, Number($("#rand-count").value) || 1);
      const pool = poolActive("rand");
      if (from > to) {
        el.textContent = "";
        return;
      }
      if (!pool.length) {
        el.textContent = "Include at least one poomsae in the draw.";
        return;
      }
      // Random draw — average the pool, since each poomsae runs a different length.
      let avg = 0;
      pool.forEach((f) => (avg += MT.estimatePoomsaeItem(formItemFor(f, formsSection, formsDivision), settings)));
      avg /= pool.length;
      el.textContent =
        "Est. total: ~" + MT.fmtTime(count * avg + Math.max(0, count - 1) * rest) + " · varies with the draw";
    }
  }
  function renderFormsBuilder() {
    forms = MT.loadForms();
    if (MT.prioritizeDivision) MT.prioritizeDivision(formsSection, formsSection === "black" ? formsDivision : "");
    $$("#forms-section .seg-btn").forEach((b) =>
      b.classList.toggle("active", b.dataset.section === formsSection)
    );
    $("#forms-division-wrap").hidden = formsSection !== "black";
    $("#forms-division").innerHTML = MT.DIVISIONS.map(
      (d) => `<option value="${d.id}">${d.label}</option>`
    ).join("");
    $("#forms-division").value = formsDivision;

    renderBoostChips("#forms-boost", formsBoost);

    // Mixed mode: swap the normal poomsae panels for the rotation config.
    const isMixed = formsSection === "black" && formsDivision === "mixed";
    $("#panel-choose").hidden = isMixed;
    $("#panel-rest").hidden = isMixed;
    $("#mixed-config").hidden = !isMixed;
    if (isMixed) {
      if (!$("#mixed-divisions").children.length) {
        $("#mixed-divisions").innerHTML = MT.CLIP_DIVISIONS.map((id) => {
          const label = (MT.DIVISIONS.find((d) => d.id === id) || {}).label || id;
          return `<label class="check-item"><input type="checkbox" value="${id}" checked /><span class="ci-name">${label}</span></label>`;
        }).join("");
      }
      updateFormsEst();
      return;
    }

    const estSettings = MT.loadSettings();
    const secForms = sectionForms(formsSection, formsDivision);
    $("#forms-checklist").innerHTML = secForms
      .map(
        (f) => `
      <label class="check-item">
        <input type="checkbox" value="${f.id}" />
        <span class="ci-name">${f.id}. ${f.name}</span>
        <span class="ci-meta">${f.movements} Pooms · ~${MT.fmtTime(
          MT.estimatePoomsaeItem(formItemFor(f, formsSection, formsDivision), estSettings)
        )}</span>
      </label>`
      )
      .join("");

    const opts = secForms
      .map((f) => `<option value="${f.id}">${f.id} · ${f.name}</option>`)
      .join("");
    $("#rand-from").innerHTML = opts;
    $("#rand-to").innerHTML = opts;
    $("#rand-from").value = secForms[0].id;
    $("#rand-to").value = secForms[secForms.length - 1].id;
    renderPool("rand");
    updateFormsEst();
  }
  $$("#forms-section .seg-btn").forEach((btn) =>
    btn.addEventListener("click", () => {
      formsSection = btn.dataset.section;
      renderFormsBuilder();
    })
  );
  $("#forms-division").addEventListener("change", (e) => {
    formsDivision = e.target.value;
    renderFormsBuilder();
  });

  $$("#forms-mode .seg-btn").forEach((btn) =>
    btn.addEventListener("click", () => {
      $$("#forms-mode .seg-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const random = btn.dataset.mode === "random";
      $("#forms-random").classList.toggle("hidden", !random);
      $("#forms-pick").classList.toggle("hidden", random);
      updateFormsEst();
    })
  );

  // Keep the total-time line live as the selection changes.
  $("#forms-checklist").addEventListener("change", updateFormsEst);
  $("#forms-rest").addEventListener("input", updateFormsEst);
  const onRandRange = () => {
    renderPool("rand");
    updateFormsEst();
  };
  $("#rand-from").addEventListener("change", onRandRange);
  $("#rand-to").addEventListener("change", onRandRange);
  $("#rand-count").addEventListener("input", updateFormsEst);
  $("#mixed-divisions").addEventListener("change", updateFormsEst);
  $("#mixed-rounds").addEventListener("input", updateFormsEst);
  $("#mixed-switch").addEventListener("input", updateFormsEst);

  $("#start-forms").addEventListener("click", () => {
    MT.unlockAudio();

    // Mixed rotation session.
    if (formsSection === "black" && formsDivision === "mixed") {
      const divisions = $$("#mixed-divisions input:checked").map((c) => c.value);
      if (!divisions.length) return alert("Pick at least one division for the rotation.");
      startRun({
        kind: "mixed",
        divisions,
        rounds: Math.max(1, Number($("#mixed-rounds").value) || 1),
        switchSeconds: Math.max(0, Number($("#mixed-switch").value) || 0),
        boost: formsBoost,
        tempoLabel: boostLabel(formsBoost),
      });
      return;
    }

    const mode = $("#forms-mode .seg-btn.active").dataset.mode;
    let config;
    if (mode === "pick") {
      const ids = $$("#forms-checklist input:checked").map((c) => Number(c.value));
      if (!ids.length) return alert("Pick at least one poomsae.");
      config = { mode: "pick", ids };
    } else {
      const from = Number($("#rand-from").value);
      const to = Number($("#rand-to").value);
      if (from > to) return alert("'From' must be ≤ 'To'.");
      if (!poolActive("rand").length) return alert("Include at least one poomsae in the draw.");
      config = {
        mode: "random",
        from,
        to,
        exclude: Array.from(poolExcluded.rand),
        count: Math.max(1, Number($("#rand-count").value) || 1),
        noRepeat: $("#rand-norepeat").checked,
      };
    }
    config.section = formsSection;
    config.division = formsSection === "black" ? formsDivision : "";
    config.boost = formsBoost;
    const items = MT.buildFormItems(config, MT.loadForms());
    startRun({
      items,
      sets: 1,
      restSeconds: Math.max(0, Number($("#forms-rest").value) || 0),
      tempoLabel: boostLabel(formsBoost),
    });
  });

  /* -------------------- DRILL builder -------------------- */
  let drillSound = "drum";
  function renderDrillBuilder() {
    fillTempoSelect($("#drill-tempo"), 0.8, "", MT.DRILL_TEMPOS);
    fillHoldSelect($("#drill-hold"), 0);
    renderDrillSoundChips();
    updateDrillEst();
  }
  function updateDrillEst() {
    const el = $("#drill-est");
    if (!el) return;
    const t = MT.estimateSession({
      kind: "drill",
      items: [
        MT.drillToItem({
          name: "Drill",
          reps: Math.max(1, Number($("#drill-reps").value) || 1),
          duration: Number($("#drill-tempo").value) || 0.8,
          hold: Number($("#drill-hold").value) || 0,
          sound: drillSound,
        }),
      ],
      sets: Math.max(1, Number($("#drill-sets").value) || 1),
      restSeconds: Math.max(0, Number($("#drill-rest").value) || 0),
    });
    el.textContent = "Est. total: ~" + MT.fmtTime(t);
  }
  $("#drill-reps").addEventListener("input", updateDrillEst);
  $("#drill-tempo").addEventListener("change", () => {
    updateDrillEst();
    refreshPreview("drill");
  });
  $("#drill-hold").addEventListener("change", () => {
    updateDrillEst();
    refreshPreview("drill");
  });
  $("#drill-sets").addEventListener("input", updateDrillEst);
  $("#drill-rest").addEventListener("input", updateDrillEst);
  function renderDrillSoundChips() {
    $("#drill-sound-chips").innerHTML = MT.SOUNDS.map(
      (s) =>
        `<button class="sound-chip ${s.id === drillSound ? "active" : ""}" data-sound="${s.id}">${s.label}</button>`
    ).join("");
  }
  $("#drill-sound-chips").addEventListener("click", (e) => {
    const chip = e.target.closest(".sound-chip");
    if (!chip) return;
    drillSound = chip.dataset.sound;
    renderDrillSoundChips();
    playSoundSample(drillSound);
  });

  $("#start-drill").addEventListener("click", () => {
    MT.unlockAudio();
    const tempo = Number($("#drill-tempo").value);
    const drill = {
      name: "Drill",
      reps: Math.max(1, Number($("#drill-reps").value) || 1),
      duration: tempo,
      hold: Number($("#drill-hold").value) || 0,
      sound: drillSound,
    };
    startRun({
      kind: "drill",
      items: [MT.drillToItem(drill)],
      sets: Math.max(1, Number($("#drill-sets").value) || 1),
      restSeconds: Math.max(0, Number($("#drill-rest").value) || 0),
      tempoLabel: tempo.toFixed(1) + "s / rep",
    });
  });

  /* -------------------- COMBO COUNTS --------------------
     Stationary technique combos. The Korean number is called, then the
     same number of hits (one technique per hit) follows on every count.
     The coach's last combo is remembered on this device. */
  const COMBO_KEY = "mteam.combo";
  const COMBO_MAX_COUNTS = 10; // 하나…열
  const COMBO_MAX_HITS = 8;
  const COMBO_HITGAPS = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0, 1.2, 1.5];
  const COMBO_COUNTGAPS = [0, 0.25, 0.5, 0.75, 1, 1.5, 2, 3];
  const COMBO_TIMING_V = 2; // bump to reset everyone's saved hit gap / reset pause to the defaults
  const comboDefault = () => ({
    counts: 10,
    hits: 3,
    note: "",
    hitGap: 1.0,
    countGap: 1,
    sound: "drum",
    timingV: COMBO_TIMING_V,
  });
  let combo = (function load() {
    try {
      let c = JSON.parse(localStorage.getItem(COMBO_KEY));
      // The first version stored a per-count list; only its sound carries over.
      if (c && Array.isArray(c.counts)) c = { sound: c.sound };
      // Timing saved before the 1s defaults (v118) resets once; counts, hits, note and sound stay.
      if (c && c.timingV !== COMBO_TIMING_V) {
        delete c.hitGap;
        delete c.countGap;
        c.timingV = COMBO_TIMING_V;
      }
      if (c) return Object.assign(comboDefault(), c.counts > 0 ? c : c.sound ? { sound: c.sound } : {});
    } catch (e) {}
    return comboDefault();
  })();
  const saveCombo = () => {
    try { localStorage.setItem(COMBO_KEY, JSON.stringify(combo)); } catch (e) {}
  };

  function comboSession() {
    return {
      kind: "combo",
      name: "Combo Counts",
      counts: combo.counts,
      hits: combo.hits,
      note: (combo.note || "").trim(),
      hitGap: combo.hitGap,
      countGap: combo.countGap,
      sound: combo.sound,
      loops: Math.max(1, Math.min(20, Number($("#combo-loops").value) || 1)),
      sets: Math.max(1, Number($("#combo-sets").value) || 1),
      restSeconds: Math.max(0, Number($("#combo-rest").value) || 0),
      tempoLabel: combo.hitGap.toFixed(1) + "s / hit",
    };
  }
  function renderComboBuilder() {
    renderComboSteppers();
    $("#combo-note").value = combo.note || "";
    $("#combo-hitgap").innerHTML = COMBO_HITGAPS.map((v) => `<option value="${v}">${v.toFixed(1)} s</option>`).join("");
    $("#combo-hitgap").value = combo.hitGap;
    $("#combo-countgap").innerHTML = COMBO_COUNTGAPS.map(
      (v) => `<option value="${v}">${v === 0 ? "0 s (no pause)" : v + " s"}</option>`
    ).join("");
    $("#combo-countgap").value = combo.countGap;
    renderComboSoundChips();
    updateComboEst();
  }
  function renderComboSteppers() {
    $("#combo-count-num").textContent = combo.counts;
    $("#combo-hits-num").textContent = combo.hits;
    $("#combo-count-range").textContent =
      combo.counts === 1 ? MT.KO_NUMBERS_10[0] : `${MT.KO_NUMBERS_10[0]} … ${MT.KO_NUMBERS_10[combo.counts - 1]}`;
    // Pattern of one count: the called number, then a dot per hit.
    $("#combo-pattern").innerHTML =
      '<span class="combo-call">1</span>' + '<i class="combo-dot"></i>'.repeat(combo.hits);
  }
  function renderComboSoundChips() {
    $("#combo-sound-chips").innerHTML = MT.SOUNDS.map(
      (s) => `<button class="sound-chip ${s.id === combo.sound ? "active" : ""}" data-sound="${s.id}">${s.label}</button>`
    ).join("");
  }
  function updateComboEst() {
    const el = $("#combo-est");
    if (!el) return;
    el.textContent =
      `${combo.counts} counts × ${combo.hits} hits · Est. total: ~` + MT.fmtTime(MT.estimateSession(comboSession()));
  }
  $(".screen[data-screen='build-combo']").addEventListener("click", (e) => {
    const total = e.target.closest("[data-combo-counts]");
    const hits = e.target.closest("[data-combo-hits]");
    if (!total && !hits) return;
    if (total) combo.counts = Math.max(1, Math.min(COMBO_MAX_COUNTS, combo.counts + Number(total.dataset.comboCounts)));
    else combo.hits = Math.max(1, Math.min(COMBO_MAX_HITS, combo.hits + Number(hits.dataset.comboHits)));
    saveCombo();
    renderComboSteppers();
    updateComboEst();
    refreshPreview("combo");
  });
  $("#combo-note").addEventListener("input", (e) => {
    combo.note = e.target.value;
    saveCombo();
  });
  $("#combo-hitgap").addEventListener("change", (e) => {
    combo.hitGap = Number(e.target.value) || 1.0;
    saveCombo();
    updateComboEst();
    refreshPreview("combo");
  });
  $("#combo-countgap").addEventListener("change", (e) => {
    combo.countGap = Number(e.target.value) || 0;
    saveCombo();
    updateComboEst();
    refreshPreview("combo");
  });
  $("#combo-sound-chips").addEventListener("click", (e) => {
    const chip = e.target.closest(".sound-chip");
    if (!chip) return;
    combo.sound = chip.dataset.sound;
    saveCombo();
    renderComboSoundChips();
    playSoundSample(combo.sound);
  });
  ["#combo-loops", "#combo-sets", "#combo-rest"].forEach((sel) => $(sel).addEventListener("input", updateComboEst));
  // Preview: one pass of the combo with the numbers called, like the real run.
  function startComboPreview(btn) {
    const p = { kind: "combo", btn, label: btn.textContent, bus: MT.createBus(), spoken: true, timers: [] };
    preview = p;
    btn.classList.add("playing");
    btn.textContent = "■ Stop";
    const voice = MT.loadSettings().voice;
    const t0 = MT.now() + 0.05;
    // Same timeline the run uses (MT.comboEvents), one time through.
    const { events, total } = MT.comboEvents(Object.assign(comboSession(), { loops: 1 }));
    events.forEach((e) => {
      if (e.kind === "hit") MT.playSound(combo.sound, t0 + e.rt, false, p.bus);
      else if (voice) {
        const word = MT.KO_NUMBERS_10[e.n - 1];
        p.timers.push(setTimeout(() => MT.speak(word, { rate: 1.0 }), e.rt * 1000));
      } else MT.playSound("beep", t0 + e.rt, true, p.bus);
    });
    p.timers.push(setTimeout(() => {
      if (preview === p) stopPreview(false);
    }, (total + 0.5) * 1000));
  }
  $("#start-combo").addEventListener("click", () => {
    MT.unlockAudio();
    startRun(comboSession());
  });

  /* -------------------- PRESET DRILLS -------------------- */
  let presetLevel = "black";
  let presetDrill = null; // the preset opened on the config screen
  let presetSound = "drum";
  let presetGroup = null; // which drill group is open — null shows the chooser
  let presetStance = null; // Standing drills: which stance is open — null shows the stance cards

  function renderPresetSoundChips() {
    $("#preset-sound-chips").innerHTML = MT.SOUNDS.map(
      (s) =>
        `<button class="sound-chip ${s.id === presetSound ? "active" : ""}" data-sound="${s.id}">${s.label}</button>`
    ).join("");
  }
  $("#preset-sound-chips").addEventListener("click", (e) => {
    const chip = e.target.closest(".sound-chip");
    if (!chip) return;
    presetSound = chip.dataset.sound;
    renderPresetSoundChips();
    playSoundSample(presetSound);
  });

  // Level moves tempo only (Color Belts add the drill's own colorDelta).
  const levelTempo = (d) => MT.presetTempo(d, presetLevel);

  function renderLevelSeg(sel) {
    $(sel).innerHTML = MT.PRESET_LEVELS.map(
      (l) =>
        `<button class="seg-btn ${l.id === presetLevel ? "active" : ""}" data-level="${l.id}">${l.label}</button>`
    ).join("");
  }
  // Black-only presets (Crane) drop out of the list at Color Belt level.
  const presetVisible = (d) => !(d.blackOnly && presetLevel !== "black");
  // Counted presets (Crane) run on the Korean Counting engine instead of the
  // metronome: Sijak, then 하나…일곱 at 1s, soft chime on the 8th second.
  function countedPresetSession(d, sets, rest) {
    return {
      kind: "count",
      target: d.reps,
      drills: [{ name: MT.presetName(d), say: d.say, interval: d.tempo, sets, count: d.reps, cue: "sijak" }],
      restSeconds: rest,
    };
  }
  // Total run time of a preset at the current level (as listed).
  function presetEstimate(d, tempo) {
    if (d.counted) return MT.estimateSession(countedPresetSession(d, d.sets, d.rest));
    return MT.estimateSession({
      kind: "drill",
      items: [MT.drillToItem({ name: MT.presetName(d), reps: d.reps, duration: tempo, sound: "drum" })],
      sets: d.sets,
      restSeconds: d.rest,
    });
  }
  function renderPresetList() {
    // Landing view: pick Standing or Ground drills first. The level pills and
    // drill rows only show once a group is open.
    $("#preset-level").closest(".panel").hidden = !presetGroup;
    if (!presetGroup) {
      $("#preset-list").innerHTML = `
      <div class="home-grid">
        <button class="card big" data-pgroup="Standing drills">
          <span class="card-kicker">Option 1</span>
          <span class="card-title">Standing Drills</span>
          <span class="card-sub">Stance work &mdash; blocks &amp; attacks in front, back, tiger &amp; horse stance</span>
        </button>
        <button class="card big" data-pgroup="Ground drills">
          <span class="card-kicker">Option 2</span>
          <span class="card-title">Ground Drills</span>
          <span class="card-sub">Kicking drills &mdash; front, round house &amp; side kicks</span>
        </button>
      </div>`;
      return;
    }
    // Standing drills: pick the stance first, so one screen never lists
    // every stance's drills at once.
    const stances = [];
    MT.PRESET_DRILLS.filter((d) => d.group === presetGroup && d.stance && presetVisible(d)).forEach((d) => {
      let s = stances.find((x) => x.name === d.stance);
      if (!s) stances.push((s = { name: d.stance, drills: [] }));
      s.drills.push(d);
    });
    // Switched to Color Belts while a black-only stance was open: back to the cards.
    if (presetStance && !stances.some((s) => s.name === presetStance)) presetStance = null;
    if (stances.length && !presetStance) {
      $("#preset-level").closest(".panel").hidden = true;
      $("#preset-list").innerHTML = `
      <div class="home-grid">
        ${stances
          .map(
            (s) => `
        <button class="card big" data-pstance="${s.name}">
          <span class="card-title">${s.name}</span>
          <span class="card-sub">${s.drills.map((d) => d.name).join(" &middot; ")}</span>
        </button>`
          )
          .join("")}
      </div>`;
      return;
    }
    renderLevelSeg("#preset-level");
    const groups = [];
    MT.PRESET_DRILLS.filter((d) => d.group === presetGroup && presetVisible(d) && (!presetStance || d.stance === presetStance)).forEach((d) => {
      let g = groups.find((x) => x.name === d.group);
      if (!g) groups.push((g = { name: d.group, drills: [] }));
      g.drills.push(d);
    });
    $("#preset-list").innerHTML = groups
      .map((g) => {
        const drills = g.drills;
        const row = (d) => `
            <button class="preset-row" data-preset="${d.id}">
              <span class="pr-name">${d.name}</span>
              <span class="pr-meta">${
                d.counted
                  ? `Sijak · ${d.reps} counts, chime on ${d.reps + 1}`
                  : `${levelTempo(d).toFixed(1)}s tempo · ${d.reps} reps`
              } · ${d.sets} sets · ${d.rest}s rest · ~${MT.fmtTime(presetEstimate(d, levelTempo(d)))}</span>
            </button>`;
        // Rows sit under a stance heading (Horse Stance, Front Stance…) so the
        // right drill is quick to find; drills without a stance list plainly.
        const stances = [];
        drills.forEach((d) => {
          const key = d.stance || "";
          let s = stances.find((x) => x.name === key);
          if (!s) stances.push((s = { name: key, drills: [] }));
          s.drills.push(d);
        });
        const rows = drills.length
          ? stances
              .map(
                (s) => `
            <div class="stance-group">
              ${s.name && !presetStance ? `<h3 class="stance-head">${s.name}</h3>` : ""}
              <div class="checklist">${s.drills.map(row).join("")}</div>
            </div>`
              )
              .join("")
          : `<p class="hint">No drills here yet.</p>`;
        return `
      <div class="panel">
        <h2>${presetStance ? presetStance : g.name}</h2>
        ${rows}
      </div>`;
      })
      .join("");
  }
  $("#preset-level").addEventListener("click", (e) => {
    const b = e.target.closest("[data-level]");
    if (!b) return;
    presetLevel = b.dataset.level;
    renderPresetList();
  });
  // The topbar back arrow steps the flow back one layer: drills → stance
  // cards → group chooser; on the chooser it falls through to its data-goto
  // (the Drills hub).
  $('.screen[data-screen="preset-drills"] .topbar .icon-btn').addEventListener("click", (e) => {
    if (!presetGroup) return;
    if (presetStance) presetStance = null;
    else presetGroup = null;
    renderPresetList();
    window.scrollTo(0, 0);
    e.stopPropagation(); // keep the data-goto router from leaving the screen
  });
  $("#preset-list").addEventListener("click", (e) => {
    const grp = e.target.closest("[data-pgroup]");
    if (grp) {
      presetGroup = grp.dataset.pgroup;
      presetStance = null;
      renderPresetList();
      window.scrollTo(0, 0);
      return;
    }
    const st = e.target.closest("[data-pstance]");
    if (st) {
      presetStance = st.dataset.pstance;
      renderPresetList();
      window.scrollTo(0, 0);
      return;
    }
    const row = e.target.closest("[data-preset]");
    if (!row) return;
    openPresetConfig(row.dataset.preset);
  });
  // opts (all optional) open this screen prefilled with custom variables:
  // { title, tempo, reps, sets, rest, hold, backTo }.
  let presetRunName = null; // display/run name when it differs from the preset's
  function openPresetConfig(id, opts) {
    const d = MT.PRESET_DRILLS.find((x) => x.id === id);
    if (!d) return;
    opts = opts || {};
    presetDrill = d;
    presetRunName = opts.title || null;
    $("#preset-title").textContent = opts.title || MT.presetName(d);
    renderLevelSeg("#preset-cfg-level");
    fillTempoSelect($("#preset-tempo"), opts.tempo != null ? opts.tempo : levelTempo(d), "", MT.DRILL_TEMPOS);
    renderPresetSoundChips();
    $("#preset-reps").value = opts.reps != null ? opts.reps : d.reps;
    $("#preset-sets").value = opts.sets != null ? opts.sets : d.sets;
    $("#preset-rest").value = opts.rest != null ? opts.rest : d.rest;
    // Kick hold — only makes sense on the kicking (ground) drills.
    $("#preset-hold-wrap").hidden = !d.kick;
    // Counted presets (Crane) are a fixed count — only sets and rest apply.
    const counted = !!d.counted;
    $("#preset-cfg-level").closest(".panel").hidden = counted;
    // Counted presets keep the ▶ Preview button (spoken counts + chime) but
    // drop the tempo picker, since their pace is fixed.
    $("#preset-tempo").hidden = counted;
    $("#preset-tempo").closest(".field").querySelector("span").textContent = counted
      ? "Hear the count"
      : "Tempo per rep (seconds)";
    $("#preset-sound-chips").closest(".field").hidden = counted;
    $("#preset-reps").closest(".field").hidden = counted;
    fillHoldSelect($("#preset-hold"), opts.hold || 0);
    setBackButton("preset-config", opts.backTo || "preset-drills");
    updatePresetEst();
    show("preset-config");
  }
  const presetHold = () =>
    presetDrill && presetDrill.kick ? Number($("#preset-hold").value) || 0 : 0;
  function updatePresetEst() {
    const el = $("#preset-est");
    if (!el || !presetDrill) return;
    const sets = Math.max(1, Number($("#preset-sets").value) || 1);
    const rest = Math.max(0, Number($("#preset-rest").value) || 0);
    if (presetDrill.counted) {
      el.textContent = "Est. total: ~" + MT.fmtTime(MT.estimateSession(countedPresetSession(presetDrill, sets, rest)));
      return;
    }
    const t = MT.estimateSession({
      kind: "drill",
      items: [
        MT.drillToItem({
          name: presetRunName || MT.presetName(presetDrill),
          reps: Math.max(1, Number($("#preset-reps").value) || 1),
          duration: Number($("#preset-tempo").value) || levelTempo(presetDrill),
          hold: presetHold(),
          sound: presetSound,
        }),
      ],
      sets: Math.max(1, Number($("#preset-sets").value) || 1),
      restSeconds: Math.max(0, Number($("#preset-rest").value) || 0),
    });
    el.textContent = "Est. total: ~" + MT.fmtTime(t);
  }
  $("#preset-tempo").addEventListener("change", () => {
    updatePresetEst();
    refreshPreview("preset");
  });
  $("#preset-hold").addEventListener("change", () => {
    updatePresetEst();
    refreshPreview("preset");
  });
  $("#preset-reps").addEventListener("input", updatePresetEst);
  $("#preset-sets").addEventListener("input", updatePresetEst);
  $("#preset-rest").addEventListener("input", updatePresetEst);
  $("#preset-cfg-level").addEventListener("click", (e) => {
    const b = e.target.closest("[data-level]");
    if (!b || !presetDrill) return;
    presetLevel = b.dataset.level;
    renderLevelSeg("#preset-cfg-level");
    $("#preset-tempo").value = levelTempo(presetDrill);
    updatePresetEst();
    refreshPreview("preset");
  });
  $("#start-preset").addEventListener("click", () => {
    if (!presetDrill) return;
    MT.unlockAudio();
    if (presetDrill.counted) {
      startRun(
        countedPresetSession(
          presetDrill,
          Math.max(1, Number($("#preset-sets").value) || 1),
          Math.max(0, Number($("#preset-rest").value) || 0)
        )
      );
      return;
    }
    const tempo = Number($("#preset-tempo").value);
    startRun({
      kind: "drill",
      items: [
        MT.drillToItem({
          name: presetRunName || MT.presetName(presetDrill),
          reps: Math.max(1, Number($("#preset-reps").value) || 1),
          duration: tempo,
          hold: presetHold(),
          sound: presetSound,
        }),
      ],
      sets: Math.max(1, Number($("#preset-sets").value) || 1),
      restSeconds: Math.max(0, Number($("#preset-rest").value) || 0),
      tempoLabel: tempo.toFixed(1) + "s / rep",
    });
  });

  /* -------------------- KOREAN COUNTING builder --------------------
     Two modes. Preset Counting (countMode "custom") runs the team's kick & stance drills: tick
     the drills, give each its sets, and the app announces each one, counts
     it up to the target at its own interval (black belt defaults, Color
     Belts +0.5s) and closes every set with a soft chime. General Counting
     is plain counting at a typed interval — no presets. */
  let countMode = "custom";
  let countLevel = "black";
  let countSection = "kicks";
  let countOrder = "order";
  // Per-drill choices, kept while switching level/section:
  // { on, sets, tempo } — tempo is a typed override at the current level,
  // cleared when the level changes so the new defaults show.
  const countCfg = {};
  const countDelta = () => (MT.COUNT_LEVELS.find((l) => l.id === countLevel) || {}).delta || 0;
  const countTempo = (base) => Math.max(0.1, Math.round((base + countDelta()) * 10) / 10);
  const cfgFor = (d) => countCfg[d.id] || (countCfg[d.id] = { on: false, sets: 2, tempo: null });
  const drillTempo = (d) => {
    const c = cfgFor(d);
    return c.tempo != null ? c.tempo : countTempo(d.tempo);
  };
  // Drills on screen at this level/section (hook kicks are black belt only).
  const visibleCountDrills = () =>
    MT.COUNT_DRILLS.filter((d) => d.section === countSection && !(d.blackOnly && countLevel !== "black"));
  const chosenCountDrills = () => visibleCountDrills().filter((d) => cfgFor(d).on);

  function renderCountBuilder() {
    $$("#count-mode .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.cmode === countMode));
    $("#count-custom-block").classList.toggle("hidden", countMode !== "custom");
    $("#count-general-block").classList.toggle("hidden", countMode !== "general");
    $("#start-count").textContent = countMode === "custom" ? "Start Drills" : "Start Counting";
    $("#count-level").innerHTML = MT.COUNT_LEVELS.map(
      (l) => `<button class="seg-btn ${l.id === countLevel ? "active" : ""}" data-level="${l.id}">${l.label}</button>`
    ).join("");
    $$("#count-section .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.csection === countSection));
    $$("#count-order .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.corder === countOrder));
    renderCountDrills();
    updateCountEst();
  }
  function renderCountDrills() {
    const row = (d) => {
      const c = cfgFor(d);
      return `
      <div class="check-item count-row">
        <label class="cr-main">
          <input type="checkbox" data-cd="${d.id}" ${c.on ? "checked" : ""} />
          <span class="ci-name">${d.name}</span>
        </label>
        <span class="count-vars">
          <input type="number" inputmode="decimal" step="0.1" min="0.1" max="30" value="${drillTempo(d).toFixed(1)}" data-cd-tempo="${d.id}" aria-label="Seconds between counts" /><span class="cv-unit">s</span>
          <input type="number" inputmode="numeric" min="1" max="20" value="${c.sets}" data-cd-sets="${d.id}" aria-label="Sets" /><span class="cv-unit">sets</span>
          <button type="button" class="sound-chip preview-btn row-preview" data-preview="cdrill" data-cd="${d.id}" aria-label="Preview ${d.name}">&#9654;</button>
        </span>
      </div>`;
    };
    // Stance drills sit under a stance heading, like the preset list.
    const groups = [];
    visibleCountDrills().forEach((d) => {
      const key = d.stance || "";
      let g = groups.find((x) => x.name === key);
      if (!g) groups.push((g = { name: key, drills: [] }));
      g.drills.push(d);
    });
    $("#count-drills").innerHTML = groups
      .map(
        (g) => `
      <div class="stance-group">
        ${g.name ? `<h3 class="stance-head">${g.name}</h3>` : ""}
        <div class="checklist">${g.drills.map(row).join("")}</div>
      </div>`
      )
      .join("");
  }
  // The session the Start button would run right now (drills in list order;
  // Random shuffles at start).
  function countSession() {
    if (countMode === "general") {
      const interval = Math.max(0.1, Number($("#count-interval").value) || 2);
      return {
        kind: "count",
        target: Math.max(1, Number($("#gcount-target").value) || 10),
        drills: [{ name: "Counting", interval, sets: Math.max(1, Number($("#gcount-sets").value) || 1) }],
        restSeconds: Math.max(0, Number($("#gcount-rest").value) || 0),
        tempoLabel: interval.toFixed(1) + "s / count",
      };
    }
    return {
      kind: "count",
      target: Math.max(1, Number($("#count-target").value) || 10),
      drills: chosenCountDrills().map((d) => ({
        name: MT.countDrillName(d),
        say: d.say,
        interval: drillTempo(d),
        sets: Math.max(1, cfgFor(d).sets || 1),
        count: d.count || 0, // Crane: fixed 8-count hold
        cue: d.cue || "joonbi",
      })),
      restSeconds: Math.max(0, Number($("#count-rest").value) || 0),
    };
  }
  function updateCountEst() {
    const el = $("#count-est");
    if (!el) return;
    const s = countSession();
    if (!s.drills.length) {
      el.textContent = "Tick at least one drill to see a total time.";
      return;
    }
    el.textContent = "Est. total: ~" + MT.fmtTime(MT.estimateSession(s));
  }
  $("#count-mode").addEventListener("click", (e) => {
    const b = e.target.closest("[data-cmode]");
    if (!b) return;
    countMode = b.dataset.cmode;
    stopPreview();
    renderCountBuilder();
  });
  $("#count-level").addEventListener("click", (e) => {
    const b = e.target.closest("[data-level]");
    if (!b) return;
    countLevel = b.dataset.level;
    stopPreview(); // the rows re-render at the new level's pace
    Object.keys(countCfg).forEach((k) => (countCfg[k].tempo = null)); // back to the level's defaults
    renderCountBuilder();
  });
  $("#count-section").addEventListener("click", (e) => {
    const b = e.target.closest("[data-csection]");
    if (!b) return;
    countSection = b.dataset.csection;
    renderCountBuilder();
  });
  $("#count-order").addEventListener("click", (e) => {
    const b = e.target.closest("[data-corder]");
    if (!b) return;
    countOrder = b.dataset.corder;
    renderCountBuilder();
  });
  // Ticks, tempos and set counts edit the config in place — no re-render, so
  // a field keeps focus while it's being typed in.
  $("#count-drills").addEventListener("change", (e) => {
    const cb = e.target.closest("[data-cd]");
    if (!cb) return;
    const d = MT.COUNT_DRILLS.find((x) => x.id === cb.dataset.cd);
    if (d) cfgFor(d).on = cb.checked;
    updateCountEst();
  });
  $("#count-drills").addEventListener("input", (e) => {
    const t = e.target.closest("[data-cd-tempo]");
    const s = e.target.closest("[data-cd-sets]");
    if (!t && !s) return;
    const d = MT.COUNT_DRILLS.find((x) => x.id === (t || s).dataset[t ? "cdTempo" : "cdSets"]);
    if (!d) return;
    if (t) cfgFor(d).tempo = Number(t.value) > 0 ? Math.round(Number(t.value) * 10) / 10 : null;
    else cfgFor(d).sets = Math.max(1, Math.min(20, Math.round(Number(s.value) || 1)));
    updateCountEst();
    // That drill's preview is playing: replay it at the new pace.
    if (t && preview && preview.kind === "cdrill" && preview.btn.dataset.cd === d.id) startPreview(preview.btn);
  });
  ["#count-target", "#count-rest", "#gcount-target", "#gcount-sets", "#gcount-rest"].forEach((sel) =>
    $(sel).addEventListener("input", updateCountEst)
  );
  $("#count-interval").addEventListener("input", () => {
    updateCountEst();
    refreshPreview("count");
  });
  $("#start-count").addEventListener("click", () => {
    const s = countSession();
    if (!s.drills.length) return alert("Tick at least one drill.");
    if (countMode === "custom" && countOrder === "random") {
      for (let i = s.drills.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [s.drills[i], s.drills[j]] = [s.drills[j], s.drills[i]];
      }
    }
    MT.unlockAudio();
    startRun(s);
  });

  /* -------------------- POOMSAE DRILLS: INTRO -------------------- */
  let pdrillSection = "black";
  let pdrillDivision = "cadet";
  let pdrillBoost = 1; // user speed boost — resets to Normal on entry
  const pdrillDiv = () => (pdrillSection === "black" ? pdrillDivision : "");
  // Only poomsae whose recording has a drill end marked (and audio decoded).
  function pdrillForms() {
    return sectionForms(pdrillSection, pdrillDivision).filter(
      (f) => MT.introDuration(pdrillSection, pdrillDiv(), f.id) > 0
    );
  }
  // A form as the pdrill-item shape the estimator expects.
  function pdrillEstItem(f) {
    return { id: f.id, name: f.name, spoken: f.spoken, section: pdrillSection, division: pdrillDiv(), boost: pdrillBoost };
  }

  function renderPdrillBuilder() {
    if (MT.prioritizeDivision) MT.prioritizeDivision(pdrillSection, pdrillDiv());
    $$("#pdrill-section .seg-btn").forEach((b) =>
      b.classList.toggle("active", b.dataset.section === pdrillSection)
    );
    $("#pdrill-division-wrap").hidden = pdrillSection !== "black";
    $("#pdrill-division").innerHTML = MT.CLIP_DIVISIONS.map((id) => {
      const d = MT.DIVISIONS.find((x) => x.id === id) || { id, label: id };
      return `<option value="${d.id}">${d.label}</option>`;
    }).join("");
    $("#pdrill-division").value = pdrillDivision;
    renderBoostChips("#pdrill-boost", pdrillBoost);

    const division = pdrillDiv();
    const list = pdrillForms();
    $("#pdrill-checklist").innerHTML = list.length
      ? list
          .map(
            (f) => `
      <label class="check-item">
        <input type="checkbox" value="${f.id}" />
        <span class="ci-name">${f.id}. ${f.name}</span>
        <span class="ci-meta">~${MT.fmtTime(MT.introDuration(pdrillSection, division, f.id, pdrillBoost))} intro</span>
      </label>`
          )
          .join("")
      : MT.clipsLoading && MT.clipsLoading()
      ? `<p class="hint">Loading audio… this list fills in as the recordings download.</p>`
      : `<p class="hint">No intro points set up for this selection yet.</p>`;

    const opts = list
      .map((f) => `<option value="${f.id}">${f.id} · ${f.name}</option>`)
      .join("");
    $("#pdrill-rand-from").innerHTML = opts;
    $("#pdrill-rand-to").innerHTML = opts;
    if (list.length) {
      $("#pdrill-rand-from").value = list[0].id;
      $("#pdrill-rand-to").value = list[list.length - 1].id;
    }
    renderPool("pdrill-rand");
    updatePdrillEst();
  }

  function updatePdrillEst() {
    const el = $("#pdrill-est");
    if (!el) return;
    const reps = Math.max(1, Number($("#pdrill-reps").value) || 1);
    const rest = Math.max(0, Number($("#pdrill-rest").value) || 0);
    const mode = $("#pdrill-mode .seg-btn.active").dataset.mode;
    if (mode === "random") {
      const from = Number($("#pdrill-rand-from").value);
      const to = Number($("#pdrill-rand-to").value);
      const count = Math.max(1, Number($("#pdrill-rand-count").value) || 1);
      const pool = poolActive("pdrill-rand");
      if (from > to) {
        el.textContent = "";
        return;
      }
      if (!pool.length) {
        el.textContent = "Include at least one poomsae in the draw.";
        return;
      }
      // Random draw — average the pool, since each intro runs a different
      // length. One chime ends the session, not each drawn poomsae.
      let avg = 0;
      pool.forEach((f) => {
        avg += MT.estimateSession({ kind: "pdrill", items: [pdrillEstItem(f)], reps, restSeconds: rest });
      });
      avg /= pool.length;
      const chimeFix = reps > 1 ? -(count - 1) * 2.4 : count > 1 ? 2.4 : 0;
      const t = count * avg + Math.max(0, count - 1) * (rest + 3) + chimeFix;
      el.textContent = "Est. total: ~" + MT.fmtTime(t) + " · varies with the draw";
      return;
    }
    const ids = $$("#pdrill-checklist input:checked").map((c) => Number(c.value));
    if (!ids.length) {
      el.textContent = "Pick poomsae to see a total time.";
      return;
    }
    const all = MT.loadForms();
    const items = ids.map((id) => pdrillEstItem(all.find((x) => x.id === id)));
    const t = MT.estimateSession({ kind: "pdrill", items, reps, restSeconds: rest });
    el.textContent = "Est. total: ~" + MT.fmtTime(t);
  }

  $$("#pdrill-section .seg-btn").forEach((btn) =>
    btn.addEventListener("click", () => {
      pdrillSection = btn.dataset.section;
      renderPdrillBuilder();
    })
  );
  $("#pdrill-division").addEventListener("change", (e) => {
    pdrillDivision = e.target.value;
    renderPdrillBuilder();
  });
  $$("#pdrill-mode .seg-btn").forEach((btn) =>
    btn.addEventListener("click", () => {
      $$("#pdrill-mode .seg-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const random = btn.dataset.mode === "random";
      $("#pdrill-random").classList.toggle("hidden", !random);
      $("#pdrill-pick").classList.toggle("hidden", random);
      updatePdrillEst();
    })
  );
  $("#pdrill-checklist").addEventListener("change", updatePdrillEst);
  const onPdrillRange = () => {
    renderPool("pdrill-rand");
    updatePdrillEst();
  };
  $("#pdrill-rand-from").addEventListener("change", onPdrillRange);
  $("#pdrill-rand-to").addEventListener("change", onPdrillRange);
  $("#pdrill-rand-count").addEventListener("input", updatePdrillEst);
  $("#pdrill-reps").addEventListener("input", updatePdrillEst);
  $("#pdrill-rest").addEventListener("input", updatePdrillEst);

  $("#start-pdrill").addEventListener("click", () => {
    MT.unlockAudio();
    const mode = $("#pdrill-mode .seg-btn.active").dataset.mode;
    let picked;
    if (mode === "pick") {
      const ids = $$("#pdrill-checklist input:checked").map((c) => Number(c.value));
      if (!ids.length) return alert("Pick at least one poomsae.");
      const all = MT.loadForms();
      picked = ids.map((id) => all.find((x) => x.id === id));
    } else {
      // Random from range — same draw rules as the Full Poomsae builder,
      // limited to poomsae with an intro point set up.
      const from = Number($("#pdrill-rand-from").value);
      const to = Number($("#pdrill-rand-to").value);
      if (from > to) return alert("'From' must be ≤ 'To'.");
      const pool = poolActive("pdrill-rand");
      if (!pool.length) return alert("Include at least one poomsae with an intro set up.");
      const count = Math.max(1, Number($("#pdrill-rand-count").value) || 1);
      const noRepeat = $("#pdrill-rand-norepeat").checked;
      picked = [];
      let bag = [];
      for (let i = 0; i < count; i++) {
        if (noRepeat) {
          if (!bag.length) {
            bag = pool.slice();
            for (let j = bag.length - 1; j > 0; j--) {
              const k = Math.floor(Math.random() * (j + 1));
              [bag[j], bag[k]] = [bag[k], bag[j]];
            }
          }
          picked.push(bag.pop());
        } else {
          picked.push(pool[Math.floor(Math.random() * pool.length)]);
        }
      }
    }
    const items = picked.map((f) => ({
      type: "form",
      id: f.id,
      name: f.name,
      spoken: f.spoken || f.name,
      sound: f.sound,
      counts: f.counts,
      announce: true,
      section: pdrillSection,
      division: pdrillDiv(),
      boost: pdrillBoost,
      intro: true, // playClip cuts the audio at the marked drill end
    }));
    startRun({
      kind: "pdrill",
      items,
      reps: Math.max(1, Number($("#pdrill-reps").value) || 1),
      restSeconds: Math.max(0, Number($("#pdrill-rest").value) || 0),
      tempoLabel: "Poomsae Intro" + (pdrillBoost > 1 ? " · " + boostLabel(pdrillBoost) : ""),
    });
  });

  /* -------------------- SPEED BOOST (Rhythm Trainer) --------------------
     Optional overspeed for Full Poomsae and Intro Poomsaes. The boost stacks
     on the division's own rate, and the 5/8 count sections are untouched:
     clipPlan always holds them at the recording's own pace, and metronome
     tension counts stay at 1s per count. Resets to Normal on entry. */
  const BOOST_CHIPS = [
    { v: 1, label: "Normal" },
    { v: 1.05, label: "+5%" },
    { v: 1.1, label: "+10%" },
    { v: 1.15, label: "+15%" },
    { v: 1.2, label: "+20%" },
  ];
  function renderBoostChips(sel, cur) {
    $(sel).innerHTML = BOOST_CHIPS.map(
      (b) =>
        `<button class="sound-chip ${Math.abs(b.v - cur) < 0.001 ? "active" : ""}" data-boost="${b.v}">${b.label}</button>`
    ).join("");
  }
  const boostLabel = (boost) => (boost > 1 ? "+" + Math.round((boost - 1) * 100) + "% speed" : "");
  // Refresh the per-poomsae times a boost change touches WITHOUT rebuilding
  // the checklist (a full re-render would wipe the checked poomsae).
  function refreshFormsMetas() {
    const all = MT.loadForms();
    const settings = MT.loadSettings();
    $$("#forms-checklist .check-item").forEach((el) => {
      const f = all.find((x) => x.id === Number(el.querySelector("input").value));
      const meta = el.querySelector(".ci-meta");
      if (f && meta)
        meta.textContent = `${f.movements} Pooms · ~${MT.fmtTime(
          MT.estimatePoomsaeItem(formItemFor(f, formsSection, formsDivision), settings)
        )}`;
    });
    updateFormsEst();
  }
  function refreshPdrillMetas() {
    $$("#pdrill-checklist .check-item").forEach((el) => {
      const id = Number(el.querySelector("input").value);
      const meta = el.querySelector(".ci-meta");
      if (meta)
        meta.textContent = "~" + MT.fmtTime(MT.introDuration(pdrillSection, pdrillDiv(), id, pdrillBoost)) + " intro";
    });
    updatePdrillEst();
  }
  $("#forms-boost").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-boost]");
    if (!chip) return;
    formsBoost = Number(chip.dataset.boost) || 1;
    renderBoostChips("#forms-boost", formsBoost);
    refreshFormsMetas();
  });
  $("#pdrill-boost").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-boost]");
    if (!chip) return;
    pdrillBoost = Number(chip.dataset.boost) || 1;
    renderBoostChips("#pdrill-boost", pdrillBoost);
    refreshPdrillMetas();
  });

  /* -------------------- POOMSAE RANDOMIZER -------------------- */
  let rzSection = "black";
  let rzDivision = "youth";
  let rzRank = "yellow";
  let rzAfter = "announce"; // "announce" just says the name; "rhythm" runs the poomsae too
  let rzBoost = 1;

  function renderRzAfter() {
    $$("#rz-after .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.after === rzAfter));
    $("#rz-rhythm-wrap").hidden = rzAfter !== "rhythm";
    renderBoostChips("#rz-boost", rzBoost);
    $("#rz-go").innerHTML = rzAfter === "rhythm" ? "&#127922; Randomize &amp; Run" : "&#127922; Randomize";
  }
  function renderRandomizer() {
    renderRzAfter();
    $$("#rz-section .seg-btn").forEach((b) =>
      b.classList.toggle("active", b.dataset.section === rzSection)
    );
    const isBlack = rzSection === "black";
    $("#rz-div-wrap").hidden = !isBlack;
    $("#rz-rank-wrap").hidden = isBlack;
    // Black → real divisions (Youth…O30); Color → belt-rank ladder.
    $("#rz-div").innerHTML = MT.CLIP_DIVISIONS.map((id) => {
      const d = MT.DIVISIONS.find((x) => x.id === id) || { id, label: id };
      return `<option value="${d.id}">${d.label}</option>`;
    }).join("");
    $("#rz-div").value = rzDivision;
    $("#rz-rank").innerHTML = MT.COLOR_RANKS.map(
      (r) => `<option value="${r.id}">${r.label}</option>`
    ).join("");
    $("#rz-rank").value = rzRank;
    updateRzPool();
    $("#rz-num").textContent = "—";
    $("#rz-name").textContent = "Tap Randomize";
  }

  function updateRzPool() {
    if (rzSection === "black") {
      const label = (MT.DIVISIONS.find((d) => d.id === rzDivision) || {}).label || rzDivision;
      $("#rz-pool").textContent = `Drawing from the ${label} compulsory set.`;
    } else {
      const rank = MT.COLOR_RANKS.find((r) => r.id === rzRank);
      $("#rz-pool").textContent = `Drawing from Taegeuk 1–${rank ? rank.max : 8}.`;
    }
  }

  $$("#rz-section .seg-btn").forEach((btn) =>
    btn.addEventListener("click", () => {
      rzSection = btn.dataset.section;
      renderRandomizer();
    })
  );
  $("#rz-div").addEventListener("change", (e) => {
    rzDivision = e.target.value;
    updateRzPool();
  });
  $("#rz-rank").addEventListener("change", (e) => {
    rzRank = e.target.value;
    updateRzPool();
  });
  $("#rz-after").addEventListener("click", (e) => {
    const b = e.target.closest("[data-after]");
    if (!b) return;
    rzAfter = b.dataset.after;
    renderRzAfter();
  });
  $("#rz-boost").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-boost]");
    if (!chip) return;
    rzBoost = Number(chip.dataset.boost) || 1;
    renderBoostChips("#rz-boost", rzBoost);
  });
  $("#rz-go").addEventListener("click", () => {
    const forms = MT.loadForms();
    const key = rzSection === "black" ? rzDivision : rzRank;
    const ids = MT.randomizerIdsFor(rzSection, key, forms);
    if (!ids.length) return;
    const id = ids[Math.floor(Math.random() * ids.length)];
    const f = forms.find((x) => x.id === id);
    if (!f) return;
    $("#rz-num").textContent = f.id;
    $("#rz-name").textContent = f.name;
    MT.unlockAudio();
    // Play the rhythm: the full poomsae flow on the run screen (it announces
    // the name itself), at the division's rhythm plus any speed boost.
    if (rzAfter === "rhythm") {
      const items = MT.buildFormItems(
        { mode: "pick", ids: [f.id], section: rzSection, division: rzSection === "black" ? rzDivision : "", boost: rzBoost },
        forms
      );
      startRun({ items, sets: 1, restSeconds: 0, tempoLabel: boostLabel(rzBoost) });
      return;
    }
    // Announce the poomsae name (respects the voice on/off setting).
    if (MT.loadSettings().voice) MT.speak(f.spoken || f.name);
    // quick pop animation
    const card = $("#rz-name").closest(".rz-result");
    if (card) {
      card.classList.remove("rz-pop");
      void card.offsetWidth; // reflow so the animation restarts
      card.classList.add("rz-pop");
    }
  });

  /* -------------------- RUN view -------------------- */
  const PHASE_LABELS = {
    announce: "Next Poomsae",
    loading: "Loading audio",
    joonbi: "Joonbi",
    count: "Ready",
    sijak: "Sijak!",
    go: "Go",
    hold: "Hold",
    baro: "Baro",
    rest: "Rest",
    countdown: "Ready",
    switch: "Switch",
    relax: "Suh",
    setdone: "Set complete",
    done: "", // session over — checkmark only, no wording
  };

  /* -------- keep the screen awake during a session (Screen Wake Lock) -------- */
  let wakeLock = null;
  async function requestWakeLock() {
    try {
      if ("wakeLock" in navigator && !wakeLock) {
        wakeLock = await navigator.wakeLock.request("screen");
        wakeLock.addEventListener("release", () => { wakeLock = null; });
      }
    } catch (e) {}
  }
  function releaseWakeLock() {
    try { if (wakeLock) wakeLock.release(); } catch (e) {}
    wakeLock = null;
  }
  // The lock drops when the tab is hidden — re-acquire it when we come back,
  // but only while a run is still on screen.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && document.body.classList.contains("running")) {
      requestWakeLock();
    }
  });

  // Taegeuk 1–8 get their number appended on the run screen, so color belts who
  // don't know the Korean name can still recognize which poomsae it is.
  function poomTitle(name, id) {
    return id != null && id >= 1 && id <= 8 ? `${name} (${id})` : name;
  }

  function beltLabel(section, division) {
    if (!section) return "";
    const sec = section === "black" ? "Black Belt" : "Color Belt";
    if (section === "black" && division) {
      const d = (MT.DIVISIONS.find((x) => x.id === division) || {}).label || division;
      return sec + " · " + d;
    }
    return sec;
  }

  let currentSession = null;
  let runFromScreen = "home"; // where Stop/× returns to — the screen that launched the run

  // Whole-session countdown ticker. MT.now() is the audio clock, which
  // freezes on Pause — so the countdown holds in place for free.
  let runTimerId = 0;
  function stopRunTimer() {
    if (runTimerId) clearInterval(runTimerId);
    runTimerId = 0;
  }

  function startRun(session) {
    currentSession = session;
    const active = document.querySelector(".screen.active");
    // A restart re-enters from the run screen itself — keep the original origin.
    if (active && active.dataset.screen !== "run") runFromScreen = active.dataset.screen;
    show("run");
    document.body.classList.add("running");
    requestWakeLock(); // keep the screen on during training
    setPauseUI(false);
    const elCount = $("#run-count");
    const elMax = $("#run-countmax");
    const elPhase = $("#run-phase");
    const elTitle = $("#run-title");
    const elSet = $("#run-setinfo");
    const elItem = $("#run-iteminfo");
    const elBelt = $("#run-belt");
    const elProg = $("#run-progress");

    scrubbing = false;
    progressBar.classList.remove("scrubbable", "scrubbing");
    setBar(0);
    elCount.textContent = "0";
    elMax.textContent = "";
    // Show the tempo this session runs at (drills & counting).
    $("#run-tempo").textContent = session.tempoLabel || "";

    // Estimated time left in the whole session. Re-anchored on every item so
    // Skip (and Mixed's random draws) snap the clock back to something honest.
    const elTimeLeft = $("#run-timeleft");
    stopRunTimer();
    let estLeft = MT.estimateSession(session);
    let estAnchor = MT.now();
    const drawTimeLeft = () => {
      elTimeLeft.textContent =
        "~" + MT.fmtTime(Math.max(0, estLeft - (MT.now() - estAnchor))) + " left";
    };
    drawTimeLeft();
    runTimerId = setInterval(drawTimeLeft, 250);

    MT.runSession(session, {
      onItem(info) {
        estLeft = MT.estimateRemaining(session, info);
        estAnchor = MT.now();
        if (session.kind === "pdrill") {
          elSet.textContent = `Rep ${info.set} / ${info.sets}`;
        } else {
          elSet.textContent = `Set ${info.set} / ${info.sets}`;
        }
        // Counting drills each run at their own interval — show the current one.
        if (info.tempo) $("#run-tempo").textContent = info.tempo;
        elItem.textContent =
          info.items > 1 ? `${info.item} / ${info.items}` : "";
        elTitle.textContent = poomTitle(info.name, info.id);
        elBelt.textContent = beltLabel(info.section, info.division);
      },
      onPhase(phase, label, num) {
        document.body.dataset.phase = phase;
        elPhase.textContent = PHASE_LABELS[phase] || label;
        if (phase === "announce" && session.kind === "count") elPhase.textContent = "Next Drill";
        // The bar is scrubbable only during the performance ("go") phase.
        // Counting sessions can't seek (speech-driven), so no thumb there.
        const seekable = phase === "go" && session.kind !== "count";
        progressBar.classList.toggle("scrubbable", seekable);
        if (!seekable) {
          scrubbing = false;
          progressBar.classList.remove("scrubbing");
        }
        if (!scrubbing) setBar(0);
        if (phase === "count") {
          elCount.textContent = num;
          elMax.textContent = "count-in";
        } else if (phase === "countdown") {
          elCount.textContent = num;
          elMax.textContent = "get ready";
        } else if (phase === "rest") {
          elCount.textContent = num;
          elMax.textContent = "seconds";
          elTitle.textContent = "Rest";
        } else if (phase === "switch") {
          elCount.textContent = num;
          elMax.textContent = "switch";
          elTitle.textContent = label + " up next";
        } else if (phase === "announce") {
          elCount.textContent = "";
          elMax.textContent = "";
          elTitle.textContent = poomTitle(label, num);
        } else if (phase === "loading") {
          elCount.textContent = "…";
          elMax.textContent = "downloading the recording";
        } else if (phase === "go") {
          elCount.textContent = "1";
        } else if (phase === "setdone") {
          elMax.textContent = "set complete"; // the big number stays on the last count
        } else if (phase === "done") {
          // Session over: just the big checkmark, no wording.
          elPhase.textContent = "";
          elCount.textContent = "✓";
          elMax.textContent = "";
          elTitle.textContent = "";
        } else if (
          phase === "joonbi" ||
          phase === "sijak" ||
          phase === "baro" ||
          phase === "relax"
        ) {
          elCount.textContent = "";
          elMax.textContent = "";
        }
      },
      onCount(n, total) {
        document.body.dataset.phase = "go";
        elCount.textContent = n;
        elMax.textContent = `of ${total}`;
      },
      // Combo Counts: big number is the count, dots fill in hit by hit, and
      // the coach's technique note (if any) sits in the title.
      onCombo(e) {
        document.body.dataset.phase = "go";
        elPhase.textContent = e.loops > 1 ? `Round ${e.loop} / ${e.loops}` : "Go";
        elCount.textContent = e.n;
        elMax.textContent = "●".repeat(e.h) + "○".repeat(e.H - e.h) + `  ·  count ${e.n} of ${e.N}`;
        elTitle.textContent = (session && session.note) || "Combo Counts";
      },
      onTension(k, N, formN) {
        document.body.dataset.phase = "tension";
        elPhase.textContent = `SLOW · ${N}s`;
        elCount.textContent = k;
        elMax.textContent = `hold ${k} / ${N}`;
      },
      // Kick hold — woodblock counts each held second, big number shows it.
      onHold(k, N) {
        document.body.dataset.phase = "tension";
        elPhase.textContent = `HOLD · ${N}s`;
        elCount.textContent = k;
        elMax.textContent = `hold ${k} / ${N}`;
      },
      onClip(elapsed, dur) {
        document.body.dataset.phase = "go";
        elPhase.textContent = "GO";
        elCount.textContent = Math.max(0, Math.ceil(dur - elapsed));
        elMax.textContent = "audio";
      },
      onProgress(p) {
        if (!scrubbing) setBar(p);
      },
      onDone() {
        // Session over: just the big checkmark, no wording.
        elPhase.textContent = "";
        elTitle.textContent = "";
        elCount.textContent = "✓";
        elMax.textContent = "";
        document.body.dataset.phase = "done";
        stopRunTimer();
        elTimeLeft.textContent = "";
        releaseWakeLock(); // session over — let the screen sleep normally again
      },
    });
  }

  function exitRun() {
    MT.stopSession();
    stopRunTimer();
    releaseWakeLock();
    document.body.classList.remove("running");
    document.body.dataset.phase = "";
    show(runFromScreen);
  }
  function restartRun() {
    if (!currentSession) return;
    MT.stopSession();
    // brief tick so the stopped run fully unwinds before restarting
    setTimeout(() => startRun(currentSession), 120);
  }
  function setPauseUI(paused) {
    const b = $("#run-pause");
    if (!b) return;
    b.textContent = paused ? "Resume" : "Pause";
    b.classList.toggle("paused", paused);
  }
  $("#run-pause").addEventListener("click", () => {
    if (MT.isPaused()) {
      MT.resumeSession();
      setPauseUI(false);
    } else {
      MT.pauseSession();
      setPauseUI(MT.isPaused());
    }
  });
  $("#run-skip").addEventListener("click", () => {
    MT.skipSession(); // advances to the next poomsae/round/set (auto-resumes)
    setPauseUI(false);
  });
  $("#run-stop").addEventListener("click", exitRun);
  $("#run-exit").addEventListener("click", exitRun);
  $("#run-restart").addEventListener("click", restartRun);

  /* -------- scrubbable progress bar (YouTube-style seek) -------- */
  const progressBar = $("#run-progressbar");
  const elThumb = $("#run-thumb");
  let scrubbing = false;
  function setBar(frac) {
    frac = Math.max(0, Math.min(1, frac));
    $("#run-progress").style.width = frac * 100 + "%";
    if (elThumb) elThumb.style.left = frac * 100 + "%";
  }
  function fracFromPointer(e) {
    const r = progressBar.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
  }
  progressBar.addEventListener("pointerdown", (e) => {
    if (!MT.canSeek || !MT.canSeek()) return; // only seekable during the poomsae
    scrubbing = true;
    progressBar.classList.add("scrubbing");
    try { progressBar.setPointerCapture(e.pointerId); } catch (_) {}
    setBar(fracFromPointer(e));
    e.preventDefault();
  });
  progressBar.addEventListener("pointermove", (e) => {
    if (scrubbing) setBar(fracFromPointer(e));
  });
  function endScrub(e) {
    if (!scrubbing) return;
    scrubbing = false;
    progressBar.classList.remove("scrubbing");
    const f = fracFromPointer(e);
    setBar(f);
    MT.seekCurrent(f); // jump the clip/metronome to here (works live or paused)
  }
  progressBar.addEventListener("pointerup", endScrub);
  progressBar.addEventListener("pointercancel", endScrub);

  /* -------------------- EDITOR -------------------- */
  let editorForm = null;
  let editorSection = "black";
  let editorDivision = "cadet";
  const editorDiv = () => (editorSection === "black" ? editorDivision : "");

  function renderEditor() {
    forms = MT.loadForms();
    $$("#editor-section .seg-btn").forEach((b) =>
      b.classList.toggle("active", b.dataset.section === editorSection)
    );
    $("#editor-division-wrap").hidden = editorSection !== "black";
    $("#editor-division").innerHTML = MT.DIVISIONS.filter((d) => d.id !== "mixed")
      .map((d) => `<option value="${d.id}">${d.label}</option>`)
      .join("");
    if (editorDivision === "mixed") editorDivision = "youth";
    $("#editor-division").value = editorDivision;

    renderEditorPoomsaeList();
  }
  function renderEditorPoomsaeList() {
    const secForms = sectionForms(editorSection, editorDivision);
    const sel = $("#editor-form");
    sel.innerHTML = secForms
      .map((f) => `<option value="${f.id}">${f.id} · ${f.name}</option>`)
      .join("");
    loadEditorForm(Number(sel.value));
  }
  $$("#editor-section .seg-btn").forEach((btn) =>
    btn.addEventListener("click", () => {
      editorSection = btn.dataset.section;
      renderEditor();
    })
  );
  $("#editor-division").addEventListener("change", (e) => {
    editorDivision = e.target.value;
    renderEditorPoomsaeList();
  });

  function loadEditorForm(id) {
    editorForm = JSON.parse(JSON.stringify(forms.find((f) => f.id === id)));
    updateClipUI();
  }

  /* ---- Audio clip (per section/division/poomsae) ---- */
  let clipPreviewSrc = null;
  function stopClipPreview() {
    if (clipPreviewSrc) {
      try {
        clipPreviewSrc.stop();
      } catch (e) {}
    }
    clipPreviewSrc = null;
    $("#clip-play").textContent = "Play";
  }
  function updateClipUI() {
    const has = editorForm && MT.hasClip(editorSection, editorDiv(), editorForm.id);
    $("#clip-status").textContent = has
      ? "✓ Clip saved (" +
        MT.clipDuration(editorSection, editorDiv(), editorForm.id).toFixed(1) +
        "s) — the drill plays this audio for " +
        (editorSection === "black" ? "Black · " + editorDivision : "Color Belt") +
        "."
      : "No clip yet — upload the poomsae audio to use it in the drill.";
    $("#clip-play").disabled = !has;
    $("#clip-delete").disabled = !has;
    stopClipPreview();
    updateSpeedUI();
    loadZoneDraft();
    loadIntroUI();
  }
  $("#clip-file").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    if (!f || !editorForm) return;
    $("#clip-status").textContent = "Saving clip…";
    try {
      await MT.saveClip(editorSection, editorDiv(), editorForm.id, f);
      updateClipUI();
    } catch (err) {
      $("#clip-status").textContent = "Couldn't read that audio file — try mp3/m4a/wav.";
    }
    e.target.value = "";
  });
  $("#clip-play").addEventListener("click", () => {
    if (clipPreviewSrc) {
      stopClipPreview();
      return;
    }
    MT.unlockAudio();
    stopSpeedPreview();
    const src = MT.playClip(editorSection, editorDiv(), editorForm.id, null);
    if (src) {
      clipPreviewSrc = src;
      $("#clip-play").textContent = "Stop";
      src.onended = stopClipPreview;
    }
  });
  $("#clip-delete").addEventListener("click", async () => {
    if (editorForm && MT.hasClip(editorSection, editorDiv(), editorForm.id)) {
      await MT.deleteClip(editorSection, editorDiv(), editorForm.id);
    }
    updateClipUI();
  });

  /* ---- Speed match: this division plays the U30 base audio at an
     adjusted speed (per poomsae). The U30 recording itself is untouched;
     the match is just a playback-rate multiplier stored per division. ---- */
  let speedPreviewSrc = null;
  const speedKey = () => MT.clipKey(editorSection, editorDiv(), editorForm.id);
  const speedVal = () => Number($("#speed-range").value) || 1;
  function stopSpeedPreview() {
    if (speedPreviewSrc) {
      try {
        speedPreviewSrc.stop();
      } catch (e) {}
    }
    speedPreviewSrc = null;
    $("#speed-preview").textContent = "Preview";
  }
  function setSpeedLabel() {
    const rate = speedVal();
    $("#speed-val").textContent = rate.toFixed(2) + "×";
    if (!editorForm || !MT.hasClip("black", "u30", editorForm.id)) return;
    const base = MT.clipDuration("black", "u30", editorForm.id);
    const pct = Math.round((rate - 1) * 100);
    // Length comes from the segment plan, so it accounts for any count
    // sections held back at the sample's own speed — including unsaved edits,
    // but only when the zone editor is pointed at the sample itself.
    const plan = MT.clipPlan("black", "u30", editorForm.id, rate, onBaseRecording() ? zoneDraft : undefined);
    const zones = onBaseRecording() ? MT.tidyZones(zoneDraft, base) : [];
    $("#speed-len").textContent =
      (pct === 0
        ? "Same speed as the sample recording"
        : pct > 0
          ? pct + "% faster than the sample recording"
          : -pct + "% slower than the sample recording") +
      " — plays in " + plan.duration.toFixed(1) + "s (sample: " + base.toFixed(1) + "s)." +
      (zones.length && pct !== 0
        ? zones.length === 1
          ? " 1 count section stays at the sample's speed."
          : " " + zones.length + " count sections stay at the sample's speed."
        : "");
  }
  function updateSpeedUI() {
    stopSpeedPreview();
    const panel = $("#speed-panel");
    const hasBase = editorForm && MT.hasClip("black", "u30", editorForm.id);
    panel.hidden = !hasBase;
    if (panel.hidden) return;
    const key = speedKey();
    const local = Number((MT.getClipMeta(key) || {}).speed) || 0;
    const repo = MT.repoTempoSpeed ? MT.repoTempoSpeed(key) : 0;
    $("#speed-range").value = local || repo || 1;
    $("#speed-clear").disabled = !local;
    const target = editorSection === "black" ? "Black · " + editorDivision : "Color Belt";
    // For U30 the sample IS its own clip, so there's nothing being overridden.
    const isBase = editorSection === "black" && editorDivision === "u30";
    const ownNote =
      !isBase && MT.hasClip(editorSection, editorDiv(), editorForm.id)
        ? " (overrides this division's own clip)"
        : "";
    $("#speed-status").textContent = local
      ? "✓ Match saved on this device (" + local.toFixed(2) + "×) — " + target +
        " plays the sample rhythm audio at this speed" + ownNote + "."
      : repo
        ? "Published match (" + repo.toFixed(2) + "×) — " + target +
          " plays the sample rhythm audio at this speed" + ownNote + "."
        : "No match yet for " + target + ".";
    setSpeedLabel();
  }
  // Live-adjust a running preview so he can dial it in by ear. A preview with
  // count sections has its timeline already scheduled, so it stops instead —
  // tap Preview again to hear the new speed.
  function retuneSpeedPreview() {
    if (!speedPreviewSrc) return;
    if (!speedPreviewSrc.setRate(speedVal())) stopSpeedPreview();
  }
  function nudgeSpeed(d) {
    const r = Math.max(0.7, Math.min(1.3, Math.round((speedVal() + d) * 100) / 100));
    $("#speed-range").value = r;
    setSpeedLabel();
    retuneSpeedPreview();
  }
  $("#speed-range").addEventListener("input", () => {
    setSpeedLabel();
    retuneSpeedPreview();
  });
  $("#speed-minus").addEventListener("click", () => nudgeSpeed(-0.01));
  $("#speed-plus").addEventListener("click", () => nudgeSpeed(0.01));
  $("#speed-preview").addEventListener("click", () => {
    if (speedPreviewSrc) return stopSpeedPreview();
    if (!editorForm) return;
    MT.unlockAudio();
    stopClipPreview();
    stopZonePlay();
    // Preview exactly what the division hears: the match speed everywhere
    // except the count sections, which stay at the sample's speed.
    const plan = MT.clipPlan(
      "black", "u30", editorForm.id, speedVal(), onBaseRecording() ? zoneDraft : undefined
    );
    const h = MT.playPlanAt("black", "u30", editorForm.id, null, plan, 0, stopSpeedPreview);
    if (h) {
      speedPreviewSrc = h;
      $("#speed-preview").textContent = "Stop";
    }
  });
  $("#speed-save").addEventListener("click", () => {
    if (!editorForm) return;
    MT.setClipMeta(speedKey(), { speed: speedVal() });
    updateSpeedUI();
    flash("#speed-save", "Saved ✓");
  });
  $("#speed-clear").addEventListener("click", () => {
    if (!editorForm) return;
    MT.setClipMeta(speedKey(), { speed: null });
    updateSpeedUI();
  });

  /* ---- Count sections: the ranges of a RECORDING where the audio counts in
     Korean. A speed match leaves those at the recording's own speed so the
     count never changes. The times are positions in the audio file, so every
     division on the same file shares one set — the division's speed decides
     when each range is heard. A division playing its own upload is a different
     file and gets its own set. ---- */
  let zoneDraft = []; // [[a, b], …] being edited, in recording seconds
  let zonePlaySrc = null; // playback used for marking
  let zonePlayStart = 0; // ctx time that maps to 0s in the recording
  let zonePlayRaf = 0;
  let zoneMarkStart = null; // pending "Mark start", waiting on "Mark end"

  // The recording the zone editor is pointed at: whatever the selected
  // division actually plays, falling back to the sample when nothing resolves.
  function zoneClip() {
    if (!editorForm) return null;
    const r = MT.resolveClip(editorSection, editorDiv(), editorForm.id);
    if (r) return r;
    return MT.hasClip("black", "u30", editorForm.id)
      ? { section: "black", division: "u30", id: editorForm.id, rate: 1 }
      : null;
  }
  const onBaseRecording = () => {
    const zc = zoneClip();
    return !!zc && zc.section === "black" && zc.division === "u30";
  };
  const zoneDur = () => {
    const zc = zoneClip();
    return zc ? MT.clipDuration(zc.section, zc.division, zc.id) : 0;
  };
  // Where the marking playback is right now, or null when it isn't running.
  const zoneHead = () =>
    zonePlaySrc ? Math.min(zoneDur(), Math.max(0, MT.now() - zonePlayStart)) : null;

  function stopZonePlay() {
    if (zonePlaySrc) {
      try {
        zonePlaySrc.stop();
      } catch (e) {}
    }
    zonePlaySrc = null;
    if (zonePlayRaf) cancelAnimationFrame(zonePlayRaf);
    zonePlayRaf = 0;
    const btn = $("#zone-play");
    if (btn) btn.textContent = "Play recording";
  }
  function loadZoneDraft() {
    stopZonePlay();
    zoneMarkStart = null;
    const zc = zoneClip();
    zoneDraft = zc ? MT.getZones(zc.section, zc.division, zc.id).map((z) => z.slice()) : [];
    renderZonesUI();
  }
  // Everyone who actually hears these sections: the divisions that land on
  // this same recording at a speed other than 1× (at 1× nothing is held back).
  function zoneAudience() {
    const zc = zoneClip();
    if (!zc) return [];
    const target = MT.clipKey(zc.section, zc.division, zc.id);
    const candidates = [{ s: "color", d: "", label: "Color Belt" }].concat(
      MT.CLIP_DIVISIONS.map((d) => ({
        s: "black",
        d: d,
        label: (MT.DIVISIONS.find((x) => x.id === d) || {}).label || d,
      }))
    );
    return candidates
      .filter((c) => {
        const r = MT.resolveClip(c.s, c.d, editorForm.id);
        return (
          r && MT.clipKey(r.section, r.division, r.id) === target && (r.rate || 1) !== 1
        );
      })
      .map((c) => c.label);
  }
  // Plain-English name for the file being edited.
  function zoneRecordingName() {
    const zc = zoneClip();
    if (!zc) return "";
    if (zc.section === "black" && zc.division === "u30") return "the sample recording";
    const label =
      zc.section === "color"
        ? "Color Belt"
        : (MT.DIVISIONS.find((x) => x.id === zc.division) || {}).label || zc.division;
    return label + "'s own recording";
  }
  function zonesStatus() {
    const zc = zoneClip();
    if (!zc) return "";
    const local = MT.localZones(zc.section, zc.division, zc.id);
    const repo = MT.repoZones(zc.section, zc.division, zc.id);
    if (local) {
      return local.length
        ? "✓ " + local.length + " section(s) saved on this device."
        : "✓ Saved on this device: no count sections (overrides the published set).";
    }
    return repo.length
      ? "Published: " + repo.length + " section(s) — shared with the whole team."
      : "No count sections set — this recording follows each division's match speed throughout.";
  }
  function renderZonesUI() {
    const panel = $("#zones-panel");
    const zc = zoneClip();
    panel.hidden = !zc;
    if (panel.hidden) return;
    const dur = zoneDur();
    const heard = zoneAudience();
    $("#zones-scope").textContent =
      editorForm.name + " · " + zoneRecordingName() + " · applies to " +
      (heard.length ? heard.join(", ") : "no division yet — set a speed match first");
    $("#zones-status").textContent = zonesStatus();
    $("#zones-list").innerHTML = zoneDraft.length
      ? zoneDraft
          .map(
            (z, i) => `
        <div class="zone-row">
          <span class="zone-num">${i + 1}</span>
          <input class="zone-in" type="number" inputmode="decimal" step="0.1" min="0" max="${dur.toFixed(1)}"
                 data-zi="${i}" data-edge="0" value="${z[0].toFixed(1)}" aria-label="Section ${i + 1} start" />
          <span class="zone-sep">&rarr;</span>
          <input class="zone-in" type="number" inputmode="decimal" step="0.1" min="0" max="${dur.toFixed(1)}"
                 data-zi="${i}" data-edge="1" value="${z[1].toFixed(1)}" aria-label="Section ${i + 1} end" />
          <span class="zone-sep">s</span>
          <button class="btn ghost zone-del" data-zi="${i}">Remove</button>
        </div>`
          )
          .join("")
      : `<p class="hint">No count sections yet.</p>`;
    $("#zones-clear").disabled = !MT.localZones(zc.section, zc.division, zc.id);
    setSpeedLabel(); // the heard length depends on these
  }
  $("#zone-play").addEventListener("click", () => {
    if (zonePlaySrc) return stopZonePlay();
    const zc = zoneClip();
    if (!zc) return;
    MT.unlockAudio();
    stopClipPreview();
    stopSpeedPreview();
    // Always at 1× — the times being marked are positions in the file itself.
    const src = MT.playClipAt(zc.section, zc.division, zc.id, null, 0, 1);
    if (!src) return;
    zonePlaySrc = src;
    zonePlayStart = MT.now();
    $("#zone-play").textContent = "Stop";
    src.onended = stopZonePlay;
    (function tick() {
      if (!zonePlaySrc) return;
      $("#zone-time").textContent =
        zoneHead().toFixed(1) + "s / " + zoneDur().toFixed(1) + "s";
      zonePlayRaf = requestAnimationFrame(tick);
    })();
  });
  $("#zone-mark-start").addEventListener("click", () => {
    const h = zoneHead();
    if (h == null) {
      $("#zones-status").textContent = "Tap “Play recording” first, then mark.";
      return;
    }
    zoneMarkStart = h;
    $("#zones-status").textContent =
      "Start marked at " + h.toFixed(1) + "s — tap “Mark end” when the counting stops.";
  });
  $("#zone-mark-end").addEventListener("click", () => {
    const h = zoneHead();
    if (h == null || zoneMarkStart == null) {
      $("#zones-status").textContent = "Mark a start first.";
      return;
    }
    zoneDraft.push([Math.min(zoneMarkStart, h), Math.max(zoneMarkStart, h)]);
    zoneMarkStart = null;
    renderZonesUI();
  });
  $("#zone-add").addEventListener("click", () => {
    const at = zoneHead() != null ? zoneHead() : 0;
    zoneDraft.push([at, Math.min(zoneDur(), at + 8)]);
    renderZonesUI();
  });
  // Typed edits mutate the draft in place — no re-render, so the field keeps focus.
  $("#zones-list").addEventListener("input", (e) => {
    const inp = e.target.closest(".zone-in");
    if (!inp) return;
    const z = zoneDraft[Number(inp.dataset.zi)];
    if (!z) return;
    z[Number(inp.dataset.edge)] = Math.max(0, Math.min(zoneDur(), Number(inp.value) || 0));
    setSpeedLabel();
  });
  $("#zones-list").addEventListener("click", (e) => {
    const del = e.target.closest(".zone-del");
    if (!del) return;
    zoneDraft.splice(Number(del.dataset.zi), 1);
    renderZonesUI();
  });
  $("#zones-save").addEventListener("click", () => {
    const zc = zoneClip();
    if (!zc) return;
    MT.setZones(zc.section, zc.division, zc.id, zoneDraft);
    loadZoneDraft(); // re-read the tidied, saved version
    flash("#zones-save", "Saved ✓");
  });
  $("#zones-clear").addEventListener("click", () => {
    const zc = zoneClip();
    if (!zc) return;
    MT.setZones(zc.section, zc.division, zc.id, null); // back to the published set
    loadZoneDraft();
  });

  /* ---- Poomsae Intro drill end: one point per RECORDING (like the count
     sections), so marking it on the sample covers every division on a speed
     match — they all stop at the same movement. Set it from the zone-panel
     playhead or type it, save, and it rides the same Export zip. ---- */
  let introPreviewSrc = null;
  function stopIntroPreview() {
    if (introPreviewSrc) {
      try {
        introPreviewSrc.stop();
      } catch (e) {}
    }
    introPreviewSrc = null;
    $("#intro-preview").textContent = "Preview intro";
  }
  function loadIntroUI() {
    stopIntroPreview();
    const panel = $("#intro-panel");
    const zc = zoneClip();
    panel.hidden = !zc;
    if (panel.hidden) return;
    const key = MT.clipKey(zc.section, zc.division, zc.id);
    const local = Number((MT.getClipMeta(key) || {}).intro) || 0;
    const repo = MT.repoIntroEnd ? MT.repoIntroEnd(zc.section, zc.division, zc.id) : 0;
    $("#intro-end").value = local || repo || "";
    $("#intro-clear").disabled = !local;
    $("#intro-status").textContent = local
      ? "✓ Saved on this device: the drill stops " + local.toFixed(1) + "s into " + zoneRecordingName() + "."
      : repo
        ? "Published: the drill stops " + repo.toFixed(1) + "s into " + zoneRecordingName() + "."
        : "No drill end yet — this poomsae won't appear in the Poomsae Intro drill.";
  }
  $("#intro-mark").addEventListener("click", () => {
    const h = zoneHead();
    if (h == null) {
      $("#intro-status").textContent = "Tap “Play recording” (in Count sections) first, then set from the playhead.";
      return;
    }
    $("#intro-end").value = h.toFixed(1);
  });
  // Preview exactly what the selected belt/division hears: their speed match,
  // count sections held back, cut at the drill end in the field (even unsaved).
  $("#intro-preview").addEventListener("click", () => {
    if (introPreviewSrc) return stopIntroPreview();
    if (!editorForm) return;
    const clip = MT.resolveClip(editorSection, editorDiv(), editorForm.id);
    const end = Number($("#intro-end").value);
    if (!clip || !(end > 0)) return;
    MT.unlockAudio();
    stopClipPreview();
    stopSpeedPreview();
    stopZonePlay();
    const plan = MT.clipPlan(clip.section, clip.division, clip.id, clip.rate || 1, undefined, end);
    const h = MT.playPlanAt(clip.section, clip.division, clip.id, null, plan, 0, stopIntroPreview);
    if (h) {
      introPreviewSrc = h;
      $("#intro-preview").textContent = "Stop";
    }
  });
  $("#intro-save").addEventListener("click", () => {
    const zc = zoneClip();
    if (!zc) return;
    const v = Number($("#intro-end").value);
    const dur = zoneDur();
    MT.setClipMeta(MT.clipKey(zc.section, zc.division, zc.id), {
      intro: v > 0 ? Math.round(Math.min(v, dur || v) * 100) / 100 : null,
    });
    loadIntroUI();
    flash("#intro-save", "Saved ✓");
  });
  $("#intro-clear").addEventListener("click", () => {
    const zc = zoneClip();
    if (!zc) return;
    MT.setClipMeta(MT.clipKey(zc.section, zc.division, zc.id), { intro: null });
    loadIntroUI();
  });

  function playSoundSample(soundId) {
    MT.unlockAudio();
    const t = MT.now() + 0.05;
    MT.playSound(soundId, t, false); // normal beat
    MT.playSound(soundId, t + 0.3, true); // accented variant
  }


  $("#editor-form").addEventListener("change", (e) =>
    loadEditorForm(Number(e.target.value))
  );
  $("#editor-save").addEventListener("click", () => {
    MT.saveForm(editorForm);
    forms = MT.loadForms();
    flash("#editor-save", "Saved ✓");
  });
  // Test tempo: run this one poomsae the full way (Joonbi → count → Sijak →
  // clip/rhythm → Baro → count) on the run screen, exactly as a real session.
  $("#editor-test").addEventListener("click", () => {
    if (!editorForm) return;
    MT.unlockAudio();
    const item = {
      type: "form",
      id: editorForm.id,
      name: editorForm.name,
      spoken: editorForm.spoken || editorForm.name,
      sound: editorForm.sound,
      counts: editorForm.counts,
      announce: false,
      section: editorSection,
      division: editorDiv(),
    };
    startRun({ items: [item], sets: 1, restSeconds: 0 });
  });

  /* -------------------- Export for GitHub (admin) --------------------
     Packages the uploaded clips + tension config into a zip that mirrors
     the repo (audio/… + data/clips.json). Unzip into the project, push. */
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(buf) {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }
  const _u16 = (n) => new Uint8Array([n & 255, (n >> 8) & 255]);
  const _u32 = (n) =>
    new Uint8Array([n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >> 24) & 255]);
  function makeZip(files) {
    const enc = new TextEncoder();
    const pieces = [];
    let offset = 0;
    const push = (a) => {
      pieces.push(a);
      offset += a.length;
    };
    const records = [];
    for (const f of files) {
      const name = enc.encode(f.name);
      const data = f.data;
      const crc = crc32(data);
      const localOffset = offset;
      push(_u32(0x04034b50)); push(_u16(20)); push(_u16(0)); push(_u16(0));
      push(_u16(0)); push(_u16(0)); push(_u32(crc)); push(_u32(data.length));
      push(_u32(data.length)); push(_u16(name.length)); push(_u16(0)); push(name); push(data);
      records.push({ name, crc, size: data.length, localOffset });
    }
    const cd = [];
    let cdSize = 0;
    const cpush = (a) => {
      cd.push(a);
      cdSize += a.length;
    };
    for (const r of records) {
      cpush(_u32(0x02014b50)); cpush(_u16(20)); cpush(_u16(20)); cpush(_u16(0)); cpush(_u16(0));
      cpush(_u16(0)); cpush(_u16(0)); cpush(_u32(r.crc)); cpush(_u32(r.size)); cpush(_u32(r.size));
      cpush(_u16(r.name.length)); cpush(_u16(0)); cpush(_u16(0)); cpush(_u16(0)); cpush(_u16(0));
      cpush(_u32(0)); cpush(_u32(r.localOffset)); cpush(r.name);
    }
    const cdOffset = offset;
    const end = [
      _u32(0x06054b50), _u16(0), _u16(0), _u16(records.length), _u16(records.length),
      _u32(cdSize), _u32(cdOffset), _u16(0),
    ];
    return new Blob([...pieces, ...cd, ...end], { type: "application/zip" });
  }
  function extFor(type) {
    type = type || "";
    if (/mpeg|mp3/.test(type)) return "mp3";
    if (/wav/.test(type)) return "wav";
    if (/mp4|m4a|aac/.test(type)) return "m4a";
    if (/ogg/.test(type)) return "ogg";
    if (/webm/.test(type)) return "webm";
    return "audio";
  }
  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      a.remove();
    }, 1000);
  }
  async function buildExportZip() {
    const clips = await MT.getAllClipBlobs();
    const files = [];
    const manifest = { clips: [] };
    for (const { key, blob } of clips) {
      const [section, division, idStr] = key.split("|");
      const id = Number(idStr);
      const ext = extFor(blob.type);
      const parts = ["audio", section];
      if (division) parts.push(division);
      parts.push(id + "." + ext);
      const file = parts.join("/");
      files.push({ name: file, data: new Uint8Array(await blob.arrayBuffer()) });
      manifest.clips.push({ section, division, poomsae: id, file });
    }
    // Only ship clips.json when this device actually has uploads — an empty
    // manifest would wipe the repo's shipped clips on unzip. And merge with
    // the published manifest: a device holding just a few local uploads must
    // not wipe the entries for every other shipped clip (the zip only
    // overwrites the files it contains, so published entries stay valid).
    if (clips.length) {
      try {
        const res = await fetch("data/clips.json?ts=" + Date.now());
        if (res.ok) {
          const repo = await res.json();
          const have = new Set(
            manifest.clips.map((c) => MT.clipKey(c.section, c.division || "", c.poomsae))
          );
          ((repo && repo.clips) || []).forEach((c) => {
            if (!have.has(MT.clipKey(c.section, c.division || "", c.poomsae))) manifest.clips.push(c);
          });
        }
      } catch (e) {}
      manifest.clips.sort(
        (a, b) =>
          a.section.localeCompare(b.section) ||
          (a.division || "").localeCompare(b.division || "") ||
          a.poomsae - b.poomsae
      );
      files.push({
        name: "data/clips.json",
        data: new TextEncoder().encode(JSON.stringify(manifest, null, 2) + "\n"),
      });
    }
    // Speed matches: the published map merged with this device's saved
    // matches (local wins), so an export never loses already-published ones.
    const tempo = new Map(MT.getRepoTempoMatches ? MT.getRepoTempoMatches() : []);
    const metaAll = MT.getAllClipMeta ? MT.getAllClipMeta() : {};
    Object.keys(metaAll).forEach((k) => {
      const s = Number(metaAll[k] && metaAll[k].speed);
      if (s > 0) tempo.set(k, s);
    });
    const matches = Array.from(tempo.entries())
      .map(([k, speed]) => {
        const [section, division, idStr] = k.split("|");
        return { section, division, poomsae: Number(idStr), speed };
      })
      .sort(
        (a, b) =>
          a.section.localeCompare(b.section) ||
          a.division.localeCompare(b.division) ||
          a.poomsae - b.poomsae
      );
    // Count sections, keyed by recording — same merge rule: the published set
    // unless this device has its own saved ranges for that recording.
    const zoneMap = new Map(MT.getRepoZones ? MT.getRepoZones() : []);
    Object.keys(metaAll).forEach((k) => {
      if (Array.isArray(metaAll[k] && metaAll[k].zones)) zoneMap.set(k, metaAll[k].zones);
    });
    const zones = Array.from(zoneMap.entries())
      .map(([k, ranges]) => {
        const [section, division, idStr] = k.split("|");
        return {
          section,
          division,
          poomsae: Number(idStr),
          ranges: MT.tidyZones(ranges, 0).map((z) => [
            Math.round(z[0] * 100) / 100,
            Math.round(z[1] * 100) / 100,
          ]),
        };
      })
      .filter((z) => z.poomsae > 0 && z.ranges.length)
      .sort(
        (a, b) =>
          a.section.localeCompare(b.section) ||
          a.division.localeCompare(b.division) ||
          a.poomsae - b.poomsae
      );
    // Poomsae Intro drill ends, keyed by recording — same merge rule again.
    const introMap = new Map(MT.getRepoIntros ? MT.getRepoIntros() : []);
    Object.keys(metaAll).forEach((k) => {
      const v = Number(metaAll[k] && metaAll[k].intro);
      if (v > 0) introMap.set(k, v);
    });
    const intros = Array.from(introMap.entries())
      .map(([k, end]) => {
        const [section, division, idStr] = k.split("|");
        return { section, division, poomsae: Number(idStr), end: Math.round(end * 100) / 100 };
      })
      .filter((z) => z.poomsae > 0 && z.end > 0)
      .sort(
        (a, b) =>
          a.section.localeCompare(b.section) ||
          a.division.localeCompare(b.division) ||
          a.poomsae - b.poomsae
      );
    files.push({
      name: "data/tempomap.json",
      data: new TextEncoder().encode(JSON.stringify({ matches, zones, intros }, null, 2) + "\n"),
    });
    return {
      blob: makeZip(files),
      count: clips.length,
      matchCount: matches.length,
      zoneCount: zones.length,
      introCount: intros.length,
      manifest,
    };
  }
  async function exportForGitHub() {
    $("#export-status").textContent = "Packaging…";
    try {
      const { blob, count, matchCount, zoneCount, introCount } = await buildExportZip();
      if (!count && !matchCount && !zoneCount && !introCount) {
        $("#export-status").textContent = "Nothing to export yet — no clips, speed matches, count sections or drill ends.";
        return;
      }
      downloadBlob(blob, "mteam-rhythm-data.zip");
      $("#export-status").textContent =
        "Exported " + count + " clip(s) + " + matchCount + " speed match(es) + " +
        zoneCount + " poomsae with count sections + " + introCount + " drill end(s) → mteam-rhythm-data.zip. " +
        "Unzip into the project folder, then push.";
    } catch (e) {
      $("#export-status").textContent = "Export failed: " + e.message;
    }
  }
  if ($("#export-github")) $("#export-github").addEventListener("click", exportForGitHub);

  /* -------------------- SETTINGS -------------------- */
  function renderSettings() {
    settings = MT.loadSettings();
    $("#set-voice").checked = settings.voice;
    $("#set-countbeat").value = settings.countBeat;
    $("#set-rate").value = settings.rate;
    $("#set-pitch").value = settings.pitch;
    $("#set-rate-val").textContent = Number(settings.rate).toFixed(2) + "×";
    $("#set-pitch-val").textContent = Number(settings.pitch).toFixed(2) + "×";
    populateVoices();
  }
  function populateVoices() {
    const { all, ko } = MT.getKoreanVoices();
    const sel = $("#set-voicepick");
    const list = ko.length ? ko : all;
    sel.innerHTML =
      `<option value="">Auto (best Korean)</option>` +
      list
        .map((v, i) => {
          const tag = ko.length && i === 0 ? " — recommended" : "";
          return `<option value="${v.voiceURI}">${v.name} (${v.lang})${tag}</option>`;
        })
        .join("");
    sel.value = settings.voiceURI || "";
    if (!ko.length) {
      $("#voice-hint").textContent =
        "No Korean voice found on this device — cues may sound off. Install a Korean voice in your OS settings (see your device's Text-to-Speech / Spoken Content options).";
    }
  }
  if (window.speechSynthesis) {
    window.speechSynthesis.onvoiceschanged = () => {
      if ($(".screen[data-screen='settings']").classList.contains("active")) populateVoices();
    };
  }
  $("#set-voice").addEventListener("change", (e) => {
    settings.voice = e.target.checked;
    MT.saveSettings(settings);
  });
  $("#set-voicepick").addEventListener("change", (e) => {
    settings.voiceURI = e.target.value;
    MT.setVoiceURI(settings.voiceURI);
    MT.saveSettings(settings);
  });
  $("#set-countbeat").addEventListener("change", (e) => {
    settings.countBeat = Math.max(0.5, Number(e.target.value) || 1);
    MT.saveSettings(settings);
  });
  $("#set-rate").addEventListener("input", (e) => {
    settings.rate = Number(e.target.value);
    $("#set-rate-val").textContent = settings.rate.toFixed(2) + "×";
    MT.setVoiceTuning(settings);
    MT.saveSettings(settings);
  });
  $("#set-pitch").addEventListener("input", (e) => {
    settings.pitch = Number(e.target.value);
    $("#set-pitch-val").textContent = settings.pitch.toFixed(2) + "×";
    MT.setVoiceTuning(settings);
    MT.saveSettings(settings);
  });
  $("#set-testvoice").addEventListener("click", async () => {
    MT.unlockAudio();
    MT.setVoiceURI(settings.voiceURI);
    MT.setVoiceTuning(settings);
    await MT.speak(MT.CUES.joonbi.say, { rate: 0.9 });
    for (const n of MT.KO_NUMBERS) await MT.speak(n, { rate: 1.05 });
    await MT.speak(MT.CUES.sijak.say, { rate: 1.08, pitch: 1.04 });
    await new Promise((r) => setTimeout(r, 400));
    await MT.speak(MT.CUES.baro.say, { rate: 1.0, pitch: 0.97 });
  });

  /* -------------------- misc -------------------- */
  function flash(sel, text) {
    const el = $(sel);
    const old = el.textContent;
    el.textContent = text;
    setTimeout(() => (el.textContent = old), 1200);
  }

  // Time estimates depend on audio durations that decode after first render
  // (and on iOS only after the first tap) — refresh whatever's on screen once
  // the real durations exist.
  function refreshEstimates() {
    const active = document.querySelector(".screen.active");
    if (!active) return;
    const name = active.dataset.screen;
    const restore = keepChoices(active);
    if (name === "build-forms") renderFormsBuilder();
    else if (name === "build-drill") updateDrillEst();
    else if (name === "build-count") updateCountEst();
    else if (name === "preset-drills") renderPresetList();
    else if (name === "preset-config") updatePresetEst();
    else if (name === "build-pdrill") renderPdrillBuilder();
    restore();
    // The range dropdowns were just put back — redraw the include chips for it.
    if (name === "build-forms") {
      renderPool("rand");
      updateFormsEst();
    } else if (name === "build-pdrill") {
      renderPool("pdrill-rand");
      updatePdrillEst();
    }
  }
  // Clips now land one by one, so a refresh can happen while someone is
  // picking poomsae. Snapshot the ticked boxes and dropdowns on screen and put
  // them back after the re-render.
  function keepChoices(screen) {
    const ticked = $$(".check-item input", screen)
      .filter((c) => c.checked)
      .map((c) => ((c.closest("[id]") || {}).id || "") + ":" + c.value);
    const picks = $$("select[id]", screen).map((s) => [s.id, s.value]);
    return () => {
      $$(".check-item input", screen).forEach((c) => {
        if (ticked.indexOf(((c.closest("[id]") || {}).id || "") + ":" + c.value) !== -1) c.checked = true;
      });
      picks.forEach(([id, v]) => {
        const s = document.getElementById(id);
        if (s && Array.from(s.options).some((o) => o.value === v)) s.value = v;
      });
    };
  }
  // Recordings arrive in the background — refresh the builder when they do
  // (not mid-run; the run screen re-anchors its own estimate per item).
  MT.onClipsChanged = function () {
    if (!document.body.classList.contains("running")) refreshEstimates();
  };

  // Offline support (sw.js): after one visit the app and every recording are
  // kept on the phone, so it works in a gym with no signal or abroad. Off on
  // localhost so dev edits always show; ?sw=1 turns it on there for testing.
  const localDev = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && _params.get("sw") !== "1";
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol) && !localDev) {
    MT.offlineEnabled = true;
    navigator.serviceWorker
      .register("sw.js")
      .then(() => {
        // First visit: this page loaded before the worker existed, so cache
        // the app files now. Recordings stash themselves as they download.
        if (navigator.serviceWorker.controller || !window.caches) return;
        const urls = new Set(["index.html", "data/clips.json", "data/tempomap.json", "assets/logo1.JPG", "assets/logo-light.svg"]);
        $$("script[src], link[href]").forEach((el) => urls.add(el.getAttribute("src") || el.getAttribute("href")));
        caches.open(MT.OFFLINE_CACHE).then((c) =>
          urls.forEach((u) => {
            const abs = new URL(u, location.href);
            if (abs.origin === location.origin) c.add(abs.href).catch(() => {});
          })
        );
      })
      .catch(() => {});
  }

  // Initialize voice choice + tuning on load, and preload recorded name clips.
  MT.setVoiceURI(settings.voiceURI);
  MT.setVoiceTuning(settings);
  // Load the admin's local uploads, then the team's shipped clips from the
  // repo (a local upload takes precedence for authoring/preview).
  if (MT.loadClips) MT.loadClips().then(() => MT.loadRepoClips && MT.loadRepoClips()).then(refreshEstimates);
  else if (MT.loadRepoClips) MT.loadRepoClips().then(refreshEstimates);
  // Published speed matches (division → U30 base at an adjusted speed).
  if (MT.loadTempoMap) MT.loadTempoMap();
  // Bundled voice clips (numbers/commands/names) — natural Yuna recordings.
  if (MT.loadVoiceClips) MT.loadVoiceClips().then(refreshEstimates);
})();
