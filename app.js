import { NYC_VENUES, VENUE_DIMENSIONS } from "./venues.js";
import {
  REJECT_REASONS,
  POST_DATE_DRIVERS,
  createDefaultProfile,
  parseNaturalLanguage,
  applyAnchorSpotsToProfile,
  learnFromPromptSentiment,
  applyCardVote,
  applyPostDateFeedback,
  getColdStartRatio,
  rankVenues
} from "./engine.js";

const STORAGE_KEY = "nocturne_nyc_profile_v2";

// Core NYC date zones — makes location first-class & effortless
const LOCATION_ZONES = [
  { id: "any", label: "Any NYC", neighborhoods: [], center: [40.728, -73.992], zoom: 13 },
  { id: "wv", label: "West Village", neighborhoods: ["West Village"], center: [40.7335, -74.004], zoom: 15 },
  { id: "soho", label: "SoHo / TriBeCa", neighborhoods: ["SoHo", "NoLita", "TriBeCa", "NoHo"], center: [40.722, -74.001], zoom: 14 },
  { id: "les", label: "LES / EV", neighborhoods: ["Lower East Side", "East Village"], center: [40.720, -73.989], zoom: 15 },
  { id: "flatiron", label: "Flatiron / Chelsea", neighborhoods: ["Flatiron", "Gramercy", "Chelsea"], center: [40.740, -73.992], zoom: 14 },
  { id: "bk", label: "Brooklyn", neighborhoods: ["Williamsburg", "Fort Greene", "Downtown Brooklyn"], center: [40.708, -73.968], zoom: 13 },
  { id: "uptown", label: "Uptown / Midtown", neighborhoods: ["Upper East Side", "Midtown East"], center: [40.766, -73.968], zoom: 14 }
];

// 5 core high-impact focus pills (cut from 9 for low cognitive load)
const CORE_PILLS = [
  { label: "Quiet", dim: "talkability" },
  { label: "Ambiance", dim: "ambiance" },
  { label: "Impress", dim: "impress" },
  { label: "Bar Seats", dim: "seating" },
  { label: "Easy Exit", dim: "exitOptionality" }
];

let state = {
  profile: loadProfile(),
  locationZone: "any",
  queryText: "",
  parsedQuery: parseNaturalLanguage(""),
  pillStates: {},
  formatFilter: "all",
  openRejectId: null,
  selectedVenueId: null,
  showAllVenues: false,
  postDateVenueId: null,
  postDateOutcome: "nailed",
  postDateDrivers: new Set(),
  onboardingAnchors: new Set(),
  anchorDrawerOpen: false,
  anchorSearchText: ""
};

let map = null;
let markers = new Map();

function loadProfile() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...createDefaultProfile(), ...JSON.parse(raw) };
  } catch (_) {}
  return createDefaultProfile();
}

function saveProfile() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.profile));
  } catch (_) {}
}

function priceGuideLabel(val) {
  if (val <= 130) return `$${val} · Smart & Sharp`;
  if (val <= 210) return `$${val} · Sweet Spot`;
  return `$${val}${val >= 320 ? "+" : ""} · All-Out Impress`;
}

function initMap() {
  if (typeof L === "undefined") return;
  map = L.map("map", { center: [40.728, -73.992], zoom: 13, zoomControl: false });
  L.control.zoom({ position: "topright" }).addTo(map);
  L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
    {
      attribution: "Tiles &copy; Esri",
      maxNativeZoom: 16,
      maxZoom: 19
    }
  ).addTo(map);
  L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
    {
      attribution: "",
      maxNativeZoom: 16,
      maxZoom: 19,
      opacity: 0.88
    }
  ).addTo(map);
}

function renderOnboarding() {
  const modal = document.getElementById("onboardingModal");
  if (state.profile.onboarded) {
    modal.classList.add("hidden");
    return;
  }
  modal.classList.remove("hidden");

  // Location zone buttons
  const locGrid = document.getElementById("onboardLocGrid");
  locGrid.innerHTML = LOCATION_ZONES.map(z => `
    <button type="button" class="loc-pill ${state.locationZone === z.id ? "active" : ""}" data-onboard-loc="${z.id}">${z.label}</button>
  `).join("");
  locGrid.querySelectorAll("[data-onboard-loc]").forEach(btn => {
    btn.addEventListener("click", () => {
      state.locationZone = btn.dataset.onboardLoc;
      renderOnboarding();
    });
  });

  // Price slider sync
  const slider = document.getElementById("onboardPriceSlider");
  slider.value = state.profile.spendTarget;
  document.getElementById("onboardPriceVal").textContent = priceGuideLabel(state.profile.spendTarget);

  // Anchor toggle + searchable compact list (max 8 shown at once!)
  const badge = document.getElementById("anchorCountBadge");
  badge.textContent = state.onboardingAnchors.size ? `${state.onboardingAnchors.size}/3 selected` : "";
  badge.style.color = "var(--gold)";

  const drawer = document.getElementById("anchorDrawer");
  drawer.classList.toggle("hidden", !state.anchorDrawerOpen);

  const q = state.anchorSearchText.trim().toLowerCase();
  const filteredAnchors = NYC_VENUES.filter(v =>
    !q || v.name.toLowerCase().includes(q) || v.neighborhood.toLowerCase().includes(q)
  );
  // Always keep selected anchors visible + up to 8 suggestions so screen stays ultra clean
  const selectedList = NYC_VENUES.filter(v => state.onboardingAnchors.has(v.id));
  const visible = [...new Map([...selectedList, ...filteredAnchors.slice(0, 8)].map(v => [v.id, v])).values()];

  const anchorGrid = document.getElementById("anchorGrid");
  anchorGrid.innerHTML = visible.map(v => {
    const sel = state.onboardingAnchors.has(v.id);
    return `<button type="button" class="anchor-chip ${sel ? "selected" : ""}" data-anchor="${v.id}">${v.name} · ${v.neighborhood}</button>`;
  }).join("");

  anchorGrid.querySelectorAll("[data-anchor]").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.anchor;
      if (state.onboardingAnchors.has(id)) state.onboardingAnchors.delete(id);
      else if (state.onboardingAnchors.size < 3) state.onboardingAnchors.add(id);
      renderOnboarding();
    });
  });
}

function getEffectiveQuery() {
  const zone = LOCATION_ZONES.find(z => z.id === state.locationZone);
  const merged = structuredClone(state.parsedQuery);
  if (zone && zone.neighborhoods.length) {
    merged.neighborhoods = [...new Set([...(merged.neighborhoods || []), ...zone.neighborhoods])];
  }
  return merged;
}

function renderAll() {
  // Header personal weight pill
  const ratio = getColdStartRatio(state.profile);
  document.getElementById("meterLabel").innerHTML =
    `Personal <strong>${ratio.personalPct}%</strong> · ${state.profile.interactionsCount} signals`;

  // Location row
  const locRow = document.getElementById("locationRow");
  locRow.innerHTML = LOCATION_ZONES.map(z => `
    <button type="button" class="loc-pill ${state.locationZone === z.id ? "active" : ""}" data-loc="${z.id}">${z.label}</button>
  `).join("");
  locRow.querySelectorAll("[data-loc]").forEach(btn => {
    btn.addEventListener("click", () => {
      state.locationZone = btn.dataset.loc;
      const z = LOCATION_ZONES.find(x => x.id === state.locationZone);
      if (z && map) map.flyTo(z.center, z.zoom, { duration: 0.55 });
      renderAll();
    });
  });

  // Price slider
  document.getElementById("mainPriceSlider").value = state.profile.spendTarget;
  document.getElementById("mainPriceVal").textContent = priceGuideLabel(state.profile.spendTarget);

  // Format control
  document.querySelectorAll("#formatSeg .seg-btn").forEach(b => {
    b.classList.toggle("active", b.dataset.format === state.formatFilter);
  });

  // 5 core focus pills
  const pillsRow = document.getElementById("pillsRow");
  pillsRow.innerHTML = CORE_PILLS.map(p => {
    const v = state.pillStates[p.dim] || 0;
    const cls = v > 0 ? "up" : v < 0 ? "down" : "";
    const arrow = v > 0 ? " ↑" : v < 0 ? " ↓" : "";
    return `<button type="button" class="focus-pill ${cls}" data-dim="${p.dim}">${p.label}${arrow}</button>`;
  }).join("");
  pillsRow.querySelectorAll("[data-dim]").forEach(btn => {
    btn.addEventListener("click", () => {
      const dim = btn.dataset.dim;
      const cur = state.pillStates[dim] || 0;
      state.pillStates[dim] = cur === 0 ? 1 : cur === 1 ? -1 : 0;
      renderAll();
    });
  });

  // Parsed sentiment chips (only when active)
  const strip = document.getElementById("parsedStrip");
  const pos = state.parsedQuery.positiveChips || [];
  const neg = [...new Set([...(state.parsedQuery.negativeChips || []), ...(state.profile.antiSignals || []).slice(0, 3).map(a => a.label)])];
  const tags = [];
  if (state.profile.anchorIds.length) {
    const names = NYC_VENUES.filter(v => state.profile.anchorIds.includes(v.id)).map(v => v.name);
    tags.push(`<span class="parsed-tag meta">Like ${names.join(", ")}</span>`);
  }
  pos.slice(0, 4).forEach(c => tags.push(`<span class="parsed-tag pos">+ ${escapeHtml(c)}</span>`));
  neg.slice(0, 4).forEach(c => tags.push(`<span class="parsed-tag neg">− ${escapeHtml(c)}</span>`));
  strip.innerHTML = tags.join("");

  // Rank venues deterministically
  const { ranked, targetSpend, effectiveWeights } = rankVenues(NYC_VENUES, {
    profile: state.profile,
    parsedQuery: getEffectiveQuery(),
    pillStates: state.pillStates,
    formatFilter: state.formatFilter
  });

  const displayed = state.showAllVenues ? ranked : ranked.slice(0, 8);
  renderCards(displayed, ranked.length);
  renderMap(displayed);
  renderInspector(effectiveWeights, targetSpend);
}

function renderCards(displayed, totalCount) {
  const list = document.getElementById("cardsList");
  const cardsHtml = displayed.map((v, idx) => {
    const rank = idx + 1;
    const talkShort = v.features.talkability >= 0.80 ? "Quiet" : v.features.talkability >= 0.66 ? "Balanced" : "Loud peak";
    const firstBadge = v.editorialBadges[0] || "";

    const rejectHtml = state.openRejectId === v.id ? `
      <div class="reject-drawer">
        <div class="reject-chips">
          ${REJECT_REASONS.map(r => `<button type="button" class="reject-chip" data-reject-venue="${v.id}" data-reason="${r.id}">${r.label}</button>`).join("")}
        </div>
        <div class="reject-note-row">
          <input type="text" class="reject-note-input" id="rejectNote_${v.id}" placeholder="Why pass? (negative sentiment parsed)…" />
          <button type="button" class="btn-ghost" data-reject-submit="${v.id}">Apply</button>
        </div>
      </div>
    ` : "";

    return `
      <article class="venue-card ${v.isLiked ? "liked" : ""} ${v.isDisliked ? "disliked" : ""} ${state.selectedVenueId === v.id ? "highlighted" : ""}" data-venue-id="${v.id}">
        <div class="card-head">
          <div class="card-title-row">
            <span class="rank-num">0${rank}</span>
            <h3 class="venue-name" data-focus-venue="${v.id}">${escapeHtml(v.name)}</h3>
          </div>
          <div class="score-num">${v.matchScore}%</div>
        </div>

        <div class="venue-meta">
          <span>${escapeHtml(v.neighborhood)}</span>·
          <span>${escapeHtml(v.cuisine)}</span>·
          <span>~$${v.spend.typical} for two</span>·
          <span>${talkShort}</span>·
          <span>${escapeHtml(v.bookingLabel)}</span>
          ${firstBadge ? `<span class="editorial-tag">${escapeHtml(firstBadge)}</span>` : ""}
          ${v.penalties.slice(0, 1).map(p => `<span class="penalty-tag">− ${escapeHtml(p)}</span>`).join("")}
        </div>

        <div class="card-copy">${escapeHtml(v.whyItFits)}</div>
        <div class="card-watchout"><strong>Note:</strong> ${escapeHtml(v.watchout)}</div>

        <div class="card-actions">
          <div class="vote-group">
            <button type="button" class="vote-btn up ${v.isLiked ? "active" : ""}" data-vote="up" data-venue="${v.id}">👍 ${v.isLiked ? "Liked" : ""}</button>
            <button type="button" class="vote-btn down ${v.isDisliked ? "active" : ""}" data-vote="down" data-venue="${v.id}">👎 ${v.isDisliked ? "Passed" : ""}</button>
          </div>
          <div class="action-links">
            <button type="button" class="postdate-btn" data-postdate="${v.id}">Log Date</button>
            <a class="link-btn" href="${v.bookingUrl}" target="_blank" rel="noopener noreferrer">${v.bookingPlatform} ↗</a>
          </div>
        </div>
        ${rejectHtml}
      </article>
    `;
  }).join("");

  const toggleMoreHtml = totalCount > 8
    ? `<button type="button" class="show-more-btn" id="toggleShowAllBtn">${state.showAllVenues ? "Show curated top 8" : `Show all ${totalCount} NYC venues`}</button>`
    : "";

  list.innerHTML = cardsHtml + toggleMoreHtml;

  const moreBtn = document.getElementById("toggleShowAllBtn");
  if (moreBtn) {
    moreBtn.addEventListener("click", () => {
      state.showAllVenues = !state.showAllVenues;
      renderAll();
    });
  }

  list.querySelectorAll(".venue-card").forEach(card => {
    const id = card.dataset.venueId;
    card.addEventListener("mouseenter", () => highlightPin(id, displayed));
  });

  list.querySelectorAll("[data-focus-venue]").forEach(el => {
    el.addEventListener("click", () => {
      const v = displayed.find(x => x.id === el.dataset.focusVenue);
      if (v && map) map.flyTo([v.lat, v.lng], 15, { duration: 0.5 });
      state.selectedVenueId = v.id;
      highlightPin(v.id, displayed);
    });
  });

  list.querySelectorAll("[data-vote]").forEach(btn => {
    btn.addEventListener("click", () => {
      const venue = NYC_VENUES.find(x => x.id === btn.dataset.venue);
      if (btn.dataset.vote === "up") {
        state.openRejectId = null;
        state.profile = applyCardVote(state.profile, venue, "up");
        saveProfile();
        renderAll();
      } else {
        state.openRejectId = state.openRejectId === venue.id ? null : venue.id;
        renderAll();
      }
    });
  });

  list.querySelectorAll("[data-reject-venue]").forEach(btn => {
    btn.addEventListener("click", () => {
      const venue = NYC_VENUES.find(x => x.id === btn.dataset.rejectVenue);
      const noteEl = document.getElementById(`rejectNote_${venue.id}`);
      state.profile = applyCardVote(state.profile, venue, "down", btn.dataset.reason, noteEl ? noteEl.value : "");
      state.openRejectId = null;
      saveProfile();
      renderAll();
    });
  });

  list.querySelectorAll("[data-reject-submit]").forEach(btn => {
    btn.addEventListener("click", () => {
      const venue = NYC_VENUES.find(x => x.id === btn.dataset.rejectSubmit);
      const noteEl = document.getElementById(`rejectNote_${venue.id}`);
      state.profile = applyCardVote(state.profile, venue, "down", null, noteEl ? noteEl.value : "");
      state.openRejectId = null;
      saveProfile();
      renderAll();
    });
  });

  list.querySelectorAll("[data-postdate]").forEach(btn => {
    btn.addEventListener("click", () => openPostDateModal(btn.dataset.postdate));
  });
}

function renderMap(displayed) {
  if (!map) return;
  markers.forEach(m => m.remove());
  markers.clear();

  displayed.forEach((v, idx) => {
    const cls = `custom-pin ${v.isLiked ? "liked" : ""} ${v.isDisliked ? "disliked" : ""} ${state.selectedVenueId === v.id ? "active" : ""}`;
    const icon = L.divIcon({
      className: "",
      html: `<div class="${cls}">${idx + 1}</div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14]
    });
    const marker = L.marker([v.lat, v.lng], { icon }).addTo(map);
    marker.on("click", () => {
      state.selectedVenueId = v.id;
      highlightPin(v.id, displayed);
      const card = document.querySelector(`.venue-card[data-venue-id="${v.id}"]`);
      if (card) card.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    markers.set(v.id, marker);
  });
}

function highlightPin(venueId, displayed) {
  const v = displayed.find(x => x.id === venueId);
  if (!v) return;
  document.getElementById("mapOverlayTitle").textContent = `${v.name} · ${v.matchScore}%`;
  document.getElementById("mapOverlaySub").textContent = `${v.neighborhood} · ${v.signatureMove}`;
  markers.forEach((m, id) => {
    const el = m.getElement()?.querySelector(".custom-pin");
    if (el) el.classList.toggle("active", id === venueId);
  });
}

function renderInspector(effectiveWeights, targetSpend) {
  const body = document.getElementById("inspectorBody");
  const ratio = getColdStartRatio(state.profile);

  const vecHtml = VENUE_DIMENSIONS.map(d => {
    const pct = Math.min(100, Math.max(8, Math.round((effectiveWeights[d.key] / 1.5) * 100)));
    return `
      <div class="vec-row">
        <span>${d.short}</span>
        <div class="vec-track"><div class="vec-fill" style="width:${pct}%"></div></div>
        <span style="text-align:right;color:var(--gold);">${effectiveWeights[d.key].toFixed(2)}</span>
      </div>
    `;
  }).join("");

  const antiHtml = state.profile.antiSignals.length
    ? state.profile.antiSignals.map(a => `<span class="parsed-tag neg" style="margin:2px;">− ${escapeHtml(a.label)}</span>`).join("")
    : `<span style="color:var(--text-dim);font-size:12px;">None yet — type negative constraints or click 👎.</span>`;

  const logHtml = state.profile.signalLog.length
    ? state.profile.signalLog.slice(0, 14).map(item => `
        <div class="log-item ${item.tone === "negative" ? "neg" : "pos"}">${escapeHtml(item.summary)}</div>
      `).join("")
    : `<div style="color:var(--text-dim);font-size:12px;">No signals recorded yet.</div>`;

  body.innerHTML = `
    <div style="font-size:12px;color:var(--text-muted);margin-bottom:16px;">
      Editorial Priors <strong>${ratio.editorialPct}%</strong> · Personal Signals <strong style="color:var(--gold)">${ratio.personalPct}%</strong><br/>
      Calibrated Tab Target: <strong style="color:var(--gold)">~$${targetSpend}</strong>
    </div>
    <div class="micro-label" style="margin-bottom:8px;">Learned Weight Vector</div>
    ${vecHtml}
    <div class="micro-label" style="margin:16px 0 6px;">Negative Anti-Signals</div>
    <div style="display:flex;flex-wrap:wrap;gap:4px;">${antiHtml}</div>
    <div class="micro-label" style="margin:16px 0 6px;">Signal Ledger</div>
    ${logHtml}
  `;
}

function applyNlQuery(text, persistNegative = true) {
  state.queryText = text;
  state.parsedQuery = parseNaturalLanguage(text);
  if (persistNegative && state.parsedQuery.negativeChips.length) {
    state.profile = learnFromPromptSentiment(state.profile, state.parsedQuery);
    saveProfile();
  }
  renderAll();
}

function openPostDateModal(venueId) {
  const venue = NYC_VENUES.find(v => v.id === venueId);
  if (!venue) return;
  state.postDateVenueId = venueId;
  state.postDateOutcome = "nailed";
  state.postDateDrivers = new Set();
  document.getElementById("postDateTitle").textContent = venue.name;
  const tabSlider = document.getElementById("actualTabSlider");
  tabSlider.value = venue.spend.typical;
  document.getElementById("postDateTabVal").textContent = `$${venue.spend.typical}`;
  document.getElementById("postDateNote").value = "";

  document.querySelectorAll("#outcomeRow .outcome-btn").forEach(b => {
    b.classList.toggle("active", b.dataset.outcome === state.postDateOutcome);
  });
  renderPostDateDrivers();
  document.getElementById("postDateModal").classList.remove("hidden");
}

function renderPostDateDrivers() {
  const grid = document.getElementById("driverGrid");
  grid.innerHTML = POST_DATE_DRIVERS.map(d => {
    const active = state.postDateDrivers.has(d.id);
    return `<button type="button" class="driver-chip ${active ? "active" : ""} ${!d.positive ? "neg" : ""}" data-driver="${d.id}">${d.label}</button>`;
  }).join("");
  grid.querySelectorAll("[data-driver]").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.driver;
      if (state.postDateDrivers.has(id)) state.postDateDrivers.delete(id);
      else state.postDateDrivers.add(id);
      renderPostDateDrivers();
    });
  });
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function wireEvents() {
  document.querySelectorAll("[data-win-preset]").forEach(btn => {
    btn.addEventListener("click", () => {
      document.getElementById("winInput").value = btn.dataset.winPreset;
    });
  });

  document.getElementById("onboardPriceSlider").addEventListener("input", e => {
    const val = parseInt(e.target.value, 10);
    state.profile.spendTarget = val;
    document.getElementById("onboardPriceVal").textContent = priceGuideLabel(val);
  });

  document.getElementById("mainPriceSlider").addEventListener("input", e => {
    const val = parseInt(e.target.value, 10);
    state.profile.spendTarget = val;
    saveProfile();
    renderAll();
  });

  document.getElementById("toggleAnchorBtn").addEventListener("click", () => {
    state.anchorDrawerOpen = !state.anchorDrawerOpen;
    renderOnboarding();
  });

  document.getElementById("anchorSearch").addEventListener("input", e => {
    state.anchorSearchText = e.target.value;
    renderOnboarding();
  });

  document.getElementById("launchBtn").addEventListener("click", () => {
    const winText = document.getElementById("winInput").value.trim();
    state.profile.idealWinText = winText;
    state.profile.onboarded = true;
    state.profile = applyAnchorSpotsToProfile(state.profile, [...state.onboardingAnchors], NYC_VENUES);
    if (winText) {
      document.getElementById("nlInput").value = winText;
      state.queryText = winText;
      state.parsedQuery = parseNaturalLanguage(winText);
      if (state.parsedQuery.negativeChips.length) {
        state.profile = learnFromPromptSentiment(state.profile, state.parsedQuery);
      }
      state.profile.interactionsCount += 1;
      state.profile.signalLog.unshift({
        ts: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        type: "activation",
        tone: "positive",
        summary: `Win brief locked (${state.parsedQuery.positiveChips.length} +signals, ${state.parsedQuery.negativeChips.length} −signals)`
      });
    }
    saveProfile();
    renderOnboarding();
    const z = LOCATION_ZONES.find(x => x.id === state.locationZone);
    if (z && map) map.flyTo(z.center, z.zoom, { duration: 0.55 });
    renderAll();
  });

  document.getElementById("skipOnboardingBtn").addEventListener("click", () => {
    state.profile.onboarded = true;
    saveProfile();
    renderOnboarding();
    renderAll();
  });

  document.getElementById("editWinBtn").addEventListener("click", () => {
    state.onboardingAnchors = new Set(state.profile.anchorIds);
    state.profile.onboarded = false;
    renderOnboarding();
  });

  document.getElementById("resetProfileBtn").addEventListener("click", () => {
    state.profile = createDefaultProfile();
    state.locationZone = "any";
    state.pillStates = {};
    state.formatFilter = "all";
    state.queryText = "";
    state.parsedQuery = parseNaturalLanguage("");
    state.onboardingAnchors = new Set();
    state.anchorDrawerOpen = false;
    state.showAllVenues = false;
    document.getElementById("nlInput").value = "";
    document.getElementById("winInput").value = "";
    saveProfile();
    renderOnboarding();
    renderAll();
  });

  const nlInput = document.getElementById("nlInput");
  document.getElementById("applyNlBtn").addEventListener("click", () => applyNlQuery(nlInput.value, true));
  nlInput.addEventListener("keydown", e => {
    if (e.key === "Enter") applyNlQuery(nlInput.value, true);
  });
  nlInput.addEventListener("input", () => {
    state.queryText = nlInput.value;
    state.parsedQuery = parseNaturalLanguage(nlInput.value);
    renderAll();
  });

  document.querySelectorAll("#formatSeg .seg-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      state.formatFilter = btn.dataset.format;
      renderAll();
    });
  });

  document.getElementById("openInspectorBtn").addEventListener("click", () => {
    document.getElementById("inspectorDrawer").classList.toggle("open");
  });
  document.getElementById("closeInspectorBtn").addEventListener("click", () => {
    document.getElementById("inspectorDrawer").classList.remove("open");
  });

  document.getElementById("actualTabSlider").addEventListener("input", e => {
    document.getElementById("postDateTabVal").textContent = `$${e.target.value}`;
  });

  document.querySelectorAll("#outcomeRow .outcome-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      state.postDateOutcome = btn.dataset.outcome;
      document.querySelectorAll("#outcomeRow .outcome-btn").forEach(b => {
        b.classList.toggle("active", b.dataset.outcome === state.postDateOutcome);
      });
    });
  });

  document.getElementById("closePostDateBtn").addEventListener("click", () => {
    document.getElementById("postDateModal").classList.add("hidden");
  });

  document.getElementById("savePostDateBtn").addEventListener("click", () => {
    const venue = NYC_VENUES.find(v => v.id === state.postDateVenueId);
    const tab = parseInt(document.getElementById("actualTabSlider").value, 10) || null;
    const note = document.getElementById("postDateNote").value;
    state.profile = applyPostDateFeedback(state.profile, venue, state.postDateOutcome, [...state.postDateDrivers], tab, note);
    saveProfile();
    document.getElementById("postDateModal").classList.add("hidden");
    renderAll();
  });
}

initMap();
wireEvents();
renderOnboarding();
if (state.profile.idealWinText) {
  document.getElementById("nlInput").value = state.profile.idealWinText;
  state.parsedQuery = parseNaturalLanguage(state.profile.idealWinText);
}
renderAll();
