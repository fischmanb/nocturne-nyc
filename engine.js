// Deterministic Ranking, Natural-Language + Negative-Sentiment Parser,
// Anchor-Spot Vector Seeding, and Live Behavioral/Post-Date Learning Engine.

import { VENUE_DIMENSIONS } from "./venues.js";

export const SPEND_TIERS = {
  value: { id: "value", label: "Smart & Sharp", range: "$80–$140", target: 115, min: 70, max: 145, desc: "Drinks + bites or sharp casual spot (~75% upper-bound comfort)" },
  sweet: { id: "sweet", label: "Sweet Spot", range: "$140–$220", target: 175, min: 115, max: 225, desc: "Elevated cocktails + dinner without check-shock" },
  splurge: { id: "splurge", label: "All-Out Impress", range: "$220–$340+", target: 265, min: 175, max: 390, desc: "High-conviction date, flagship NYC room" }
};

export const FOCUS_PILLS = [
  { id: "ambiance", label: "Ambiance", dim: "ambiance", desc: "Candlelit / high-design room" },
  { id: "talkability", label: "Talkable", dim: "talkability", desc: "Low noise / easy conversation" },
  { id: "impress", label: "Impress", dim: "impress", desc: "Cultural cachet & wow factor" },
  { id: "seating", label: "Bar / Corner", dim: "seating", desc: "L-bar or intimate corner booth" },
  { id: "exitOptionality", label: "Easy Exit", dim: "exitOptionality", desc: "1-drink escape optionality" },
  { id: "bookability", label: "Bookable", dim: "bookability", desc: "Walk-in or easy short-notice res" },
  { id: "lowKeyCool", label: "Low-Key Cool", dim: "lowKeyCool", desc: "Insider taste, zero try-hard" },
  { id: "intimacy", label: "Intimate", dim: "intimacy", desc: "Small room over big brasserie" },
  { id: "spend", label: "Spend", dim: "__spend__", desc: "Dial target budget up or down" }
];

export const REJECT_REASONS = [
  { id: "too_loud", label: "Too loud", deltas: { talkability: +0.28, intimacy: +0.12 }, anti: "Loud rooms" },
  { id: "too_pricey", label: "Too pricey", deltas: {}, spendDelta: -30, anti: "Overpriced / check shock" },
  { id: "hard_to_book", label: "Hard to book", deltas: { bookability: +0.30 }, anti: "Resy-sniper friction" },
  { id: "too_tryhard", label: "Too try-hard", deltas: { lowKeyCool: +0.26, impress: -0.10 }, anti: "Flashy / try-hard spots" },
  { id: "wrong_vibe", label: "Wrong vibe", deltas: { ambiance: +0.10 }, anti: "Off-vibe room" },
  { id: "been_there", label: "Been there", deltas: {}, anti: null }
];

export const POST_DATE_DRIVERS = [
  { id: "nailed_vibe", label: "Nailed the vibe", positive: true, deltas: { ambiance: +0.18, seating: +0.10 } },
  { id: "great_convo", label: "Easy to talk", positive: true, deltas: { talkability: +0.20, intimacy: +0.12 } },
  { id: "she_loved_it", label: "Date loved it", positive: true, deltas: { impress: +0.16, lowKeyCool: +0.12 } },
  { id: "too_loud", label: "Too loud", positive: false, deltas: { talkability: +0.32, intimacy: +0.15 }, anti: "Loud dining rooms" },
  { id: "check_shock", label: "Check shock", positive: false, deltas: {}, spendDelta: -35, anti: "Check shock" },
  { id: "bad_table", label: "Cramped / bad table", positive: false, deltas: { seating: +0.25 }, anti: "Cramped 2-tops" },
  { id: "felt_locked", label: "Too locked-in", positive: false, deltas: { exitOptionality: +0.28 }, anti: "Locked multi-course pace" }
];

const NEIGHBORHOOD_ALIASES = {
  "west village": "West Village",
  "wv": "West Village",
  "village": "West Village",
  "soho": "SoHo",
  "nolita": "NoLita",
  "tribeca": "TriBeCa",
  "lower east side": "Lower East Side",
  "les": "Lower East Side",
  "east village": "East Village",
  "ev": "East Village",
  "chelsea": "Chelsea",
  "flatiron": "Flatiron",
  "gramercy": "Gramercy",
  "noho": "NoHo",
  "williamsburg": "Williamsburg",
  "fort greene": "Fort Greene",
  "downtown brooklyn": "Downtown Brooklyn",
  "upper east side": "Upper East Side",
  "ues": "Upper East Side",
  "midtown": "Midtown East",
  "midtown east": "Midtown East",
  "fidi": "FiDi",
  "financial district": "FiDi"
};

const CUISINE_KEYWORDS = [
  { key: "italian", match: ["italian", "pasta", "aperitivo", "tuscan"] },
  { key: "french", match: ["french", "bistro", "brasserie"] },
  { key: "japanese", match: ["japanese", "sushi", "temaki", "izakaya", "sake"] },
  { key: "cocktails", match: ["cocktail", "cocktails", "martini", "speakeasy", "bar", "drinks"] },
  { key: "wine", match: ["wine", "wine bar", "natural wine"] },
  { key: "seafood", match: ["seafood", "oyster", "oysters"] },
  { key: "steak", match: ["steak", "steakhouse", "chophouse"] },
  { key: "asian", match: ["thai", "asian", "korean", "southeast asian"] },
  { key: "mediterranean", match: ["mediterranean", "middle eastern"] }
];

// Negative-sentiment triggers & what latent features they actually update
const NEGATIVE_RULES = [
  {
    id: "no_loud",
    regex: /\b(not|no|avoid|hate|skip|never|don't|dont|less|without|minus|too)\s+(too\s+)?(loud|noisy|deafening|chaotic|clubby|yelling|shouting|rowdy)\b/gi,
    chip: "Loud rooms",
    deltas: { talkability: +0.34, intimacy: +0.16 }
  },
  {
    id: "no_tryhard",
    regex: /\b(not|no|avoid|hate|skip|never|don't|dont|less|without|minus|zero)\s+(too\s+)?(try[\s-]?hard|pretentious|flashy|stuffy|stiff|corporate|finance[\s-]?bro|touristy|sceney|cliche|cliché)\b/gi,
    chip: "Try-hard / flashy",
    deltas: { lowKeyCool: +0.32, impress: -0.06 }
  },
  {
    id: "no_pricey",
    regex: /\b(not|no|avoid|hate|skip|don't|dont|nothing)\s+(too\s+)?(expensive|pricey|pricy|overpriced|crazy expensive|breaking the bank|bank[\s-]?breaking|splurge)\b/gi,
    chip: "Overpriced / check shock",
    deltas: {},
    spendDelta: -35
  },
  {
    id: "no_hard_book",
    regex: /\b(not|no|avoid|hate|skip|don't|dont|without)\s+(resy[\s-]?(impossible|sniper|nightmare)|hard[\s-]?to[\s-]?book|impossible[\s-]?to[\s-]?book|waiting in line|long wait|waitlist)\b/gi,
    chip: "Booking / waitlist friction",
    deltas: { bookability: +0.34 }
  },
  {
    id: "no_locked",
    regex: /\b(not|no|avoid|hate|skip|don't|dont|without)\s+(a\s+)?(tasting menu|locked[\s-]?in|long dinner|heavy dinner|3[\s-]?course|two[\s-]?hour|formal dinner|commitment)\b/gi,
    chip: "Locked-in dinner pace",
    deltas: { exitOptionality: +0.34 },
    formatPref: "drinks_bites"
  },
  {
    id: "no_cramped",
    regex: /\b(not|no|avoid|hate|skip|don't|dont|less)\s+(too\s+)?(cramped|packed|tight tables|elbow to elbow|sardine|standing only)\b/gi,
    chip: "Cramped seating",
    deltas: { seating: +0.26, intimacy: -0.08 }
  },
  {
    id: "no_bright",
    regex: /\b(not|no|avoid|hate|skip|don't|dont|less)\s+(too\s+)?(bright|sterile|fluorescent|cafeteria|boring|plain)\b/gi,
    chip: "Bright / sterile rooms",
    deltas: { ambiance: +0.28 }
  }
];

const POSITIVE_RULES = [
  { regex: /\b(dim|dimly lit|candlelit|moody|sexy|romantic|dark|luxe|gorgeous|vibe|ambiance|atmosphere)\b/i, chip: "Dim / high ambiance", deltas: { ambiance: +0.24 } },
  { regex: /\b(quiet|talk|conversation|hear each other|intimate chat|calm|chill)\b/i, chip: "Talkable acoustics", deltas: { talkability: +0.28 } },
  { regex: /\b(impress|wow|special|elevated|standout|memorable|high[\s-]?end|michelin|flex|upscale)\b/i, chip: "High impress factor", deltas: { impress: +0.26 } },
  { regex: /\b(bar seat|bar seats|counter|corner booth|booth|banquette|side by side|sit at the bar)\b/i, chip: "Bar / corner seating", deltas: { seating: +0.26 } },
  { regex: /\b(easy exit|escape|1 drink|one drink|drinks and bites|drinks \+ bites|small plates|low commitment|flexible|aperitivo|quick drink)\b/i, chip: "Easy exit / drinks+bites", deltas: { exitOptionality: +0.28 }, formatPref: "drinks_bites" },
  { regex: /\b(full dinner|sit[\s-]?down dinner|real dinner|entree|pasta dinner|date dinner)\b/i, chip: "Sit-down dinner", deltas: {}, formatPref: "dinner" },
  { regex: /\b(tonight|last minute|tomorrow|walk[\s-]?in|easy to book|available|no waitlist)\b/i, chip: "Short-notice bookable", deltas: { bookability: +0.28 } },
  { regex: /\b(low[\s-]?key|insider|cool|effortless|understated|local|hidden|neighborhood gem|not obvious)\b/i, chip: "Low-key insider", deltas: { lowKeyCool: +0.26 } },
  { regex: /\b(cozy|intimate|small|tiny|jewel box|tucked away)\b/i, chip: "Intimate scale", deltas: { intimacy: +0.24 } },
  { regex: /\b(lively|buzzing|electric|energetic|fun|upbeat)\b/i, chip: "Lively energy", deltas: { ambiance: +0.14, talkability: -0.10 } },
  { regex: /\b(rooftop|views|skyline)\b/i, chip: "Skyline / views", deltas: { impress: +0.18, ambiance: +0.18 } }
];

export function createDefaultProfile() {
  return {
    onboarded: false,
    idealWinText: "",
    spendTier: "sweet",
    spendTarget: SPEND_TIERS.sweet.target,
    anchorIds: [],
    // Baseline neutral-centered taste weights (-1..+1 adjustments layered on base 0.5)
    weights: {
      ambiance: 0.12,
      talkability: 0.12,
      impress: 0.10,
      seating: 0.08,
      exitOptionality: 0.08,
      bookability: 0.06,
      lowKeyCool: 0.08,
      intimacy: 0.08
    },
    likedVenueIds: [],
    dislikedVenueIds: [],
    excludedNeighborhoods: [],
    excludedCuisines: [],
    antiSignals: [], // { label, source, strength }
    interactionsCount: 0,
    dateLogs: [], // post-date ratings
    signalLog: [] // chronological audit trail
  };
}

export function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

export function parseNaturalLanguage(rawText) {
  const text = (rawText || "").trim();
  const lower = text.toLowerCase();

  const result = {
    raw: text,
    positiveChips: [],
    negativeChips: [],
    neighborhoods: [],
    excludedNeighborhoods: [],
    boroughs: [],
    excludedBoroughs: [],
    cuisines: [],
    excludedCuisines: [],
    formatPref: null,
    maxSpendOverride: null,
    spendDelta: 0,
    deltas: {
      ambiance: 0,
      talkability: 0,
      impress: 0,
      seating: 0,
      exitOptionality: 0,
      bookability: 0,
      lowKeyCool: 0,
      intimacy: 0
    }
  };

  if (!text) return result;

  // 1. Parse explicit dollar caps ("under $150", "max $200", "< $180", "around $160")
  const underMatch = lower.match(/\b(under|below|max|less than|cap(?:ped)? at|<=?)\s*\$?\s*(\d{2,3})\b/);
  if (underMatch) {
    const cap = parseInt(underMatch[2], 10);
    if (cap >= 50 && cap <= 600) {
      result.maxSpendOverride = cap;
      result.negativeChips.push(`Over $${cap} tab`);
    }
  } else {
    const aroundMatch = lower.match(/\b(around|about|~)\s*\$(\d{2,3})\b/);
    if (aroundMatch) {
      const target = parseInt(aroundMatch[2], 10);
      if (target >= 50 && target <= 600) {
        result.maxSpendOverride = target + 25;
        result.positiveChips.push(`Target ~$${target}`);
      }
    }
  }

  // 2. Parse negative sentiment rules first (and remember anti-signals)
  for (const rule of NEGATIVE_RULES) {
    if (rule.regex.test(lower)) {
      rule.regex.lastIndex = 0;
      if (!result.negativeChips.includes(rule.chip)) {
        result.negativeChips.push(rule.chip);
      }
      for (const [k, v] of Object.entries(rule.deltas || {})) {
        result.deltas[k] = (result.deltas[k] || 0) + v;
      }
      if (rule.spendDelta) result.spendDelta += rule.spendDelta;
      if (rule.formatPref) result.formatPref = rule.formatPref;
    }
  }

  // 3. Parse positive & negative neighborhoods
  for (const [alias, canonical] of Object.entries(NEIGHBORHOOD_ALIASES)) {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const negRe = new RegExp(`\\b(no|not|avoid|skip|hate|except|outside|minus)\\s+(in\\s+)?${escaped}\\b`, "i");
    const posRe = new RegExp(`\\b${escaped}\\b`, "i");
    if (negRe.test(lower)) {
      if (!result.excludedNeighborhoods.includes(canonical)) {
        result.excludedNeighborhoods.push(canonical);
        result.negativeChips.push(`Area: ${canonical}`);
      }
    } else if (posRe.test(lower)) {
      if (!result.neighborhoods.includes(canonical)) {
        result.neighborhoods.push(canonical);
        result.positiveChips.push(canonical);
      }
    }
  }

  // Borough parsing
  for (const b of ["Manhattan", "Brooklyn"]) {
    const negRe = new RegExp(`\\b(no|not|avoid|skip|hate|except)\\s+(in\\s+)?${b}\\b`, "i");
    const posRe = new RegExp(`\\b${b}\\b`, "i");
    if (negRe.test(lower)) {
      result.excludedBoroughs.push(b);
      result.negativeChips.push(`Borough: ${b}`);
    } else if (posRe.test(lower)) {
      result.boroughs.push(b);
      result.positiveChips.push(b);
    }
  }

  // 4. Parse positive & negative cuisines
  for (const c of CUISINE_KEYWORDS) {
    for (const term of c.match) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const negRe = new RegExp(`\\b(no|not|avoid|hate|skip|sick of|minus|without)\\s+${escaped}\\b`, "i");
      const posRe = new RegExp(`\\b${escaped}\\b`, "i");
      if (negRe.test(lower)) {
        if (!result.excludedCuisines.includes(c.key)) {
          result.excludedCuisines.push(c.key);
          result.negativeChips.push(`Cuisine: ${c.key}`);
        }
        break;
      } else if (posRe.test(lower)) {
        if (!result.cuisines.includes(c.key)) {
          result.cuisines.push(c.key);
          result.positiveChips.push(c.key[0].toUpperCase() + c.key.slice(1));
        }
        break;
      }
    }
  }

  // 5. Parse positive vibe rules (avoid clashing with already-parsed negative rules)
  for (const rule of POSITIVE_RULES) {
    if (rule.regex.test(lower)) {
      // Guard: if "not loud" already matched no_loud, don't trigger "lively" or vice versa
      if (rule.chip === "High impress factor" && result.negativeChips.includes("Try-hard / flashy")) {
        // Still allow impress, just softer
      }
      if (!result.positiveChips.includes(rule.chip)) {
        result.positiveChips.push(rule.chip);
      }
      for (const [k, v] of Object.entries(rule.deltas || {})) {
        result.deltas[k] = (result.deltas[k] || 0) + v;
      }
      if (rule.formatPref && !result.formatPref) {
        result.formatPref = rule.formatPref;
      }
    }
  }

  return result;
}

export function applyAnchorSpotsToProfile(profile, anchorIds, venues) {
  const next = structuredClone(profile);
  next.anchorIds = anchorIds.slice(0, 3);
  if (!next.anchorIds.length) return next;

  const picked = venues.filter(v => next.anchorIds.includes(v.id));
  if (!picked.length) return next;

  // Extract centroid of user's favorite NYC spots relative to NYC average (0.78)
  for (const d of VENUE_DIMENSIONS) {
    const avg = picked.reduce((sum, v) => sum + (v.features[d.key] || 0.75), 0) / picked.length;
    const shift = (avg - 0.76) * 0.85;
    next.weights[d.key] = clamp((next.weights[d.key] || 0.08) + shift, -0.5, 0.85);
  }

  // Subtle spend pull from favorite spots blended with stated spend tier
  const avgTab = picked.reduce((sum, v) => sum + v.spend.typical, 0) / picked.length;
  next.spendTarget = Math.round(next.spendTarget * 0.7 + avgTab * 0.3);
  next.interactionsCount += picked.length;
  next.signalLog.unshift({
    ts: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    type: "anchor",
    tone: "positive",
    summary: `Seeded cold-start DNA from ${picked.map(v => v.name).join(", ")}`
  });
  return next;
}

export function learnFromPromptSentiment(profile, parsed) {
  if (!parsed || !parsed.negativeChips.length) return profile;
  const next = structuredClone(profile);

  for (const [k, v] of Object.entries(parsed.deltas)) {
    if (v !== 0) {
      next.weights[k] = clamp((next.weights[k] || 0) + v * 0.45, -0.6, 0.95);
    }
  }
  if (parsed.spendDelta) {
    next.spendTarget = clamp(next.spendTarget + Math.round(parsed.spendDelta * 0.5), 80, 340);
  }
  for (const n of parsed.excludedNeighborhoods) {
    if (!next.excludedNeighborhoods.includes(n)) next.excludedNeighborhoods.push(n);
  }
  for (const c of parsed.excludedCuisines) {
    if (!next.excludedCuisines.includes(c)) next.excludedCuisines.push(c);
  }
  for (const chip of parsed.negativeChips) {
    if (!next.antiSignals.some(a => a.label === chip)) {
      next.antiSignals.unshift({ label: chip, source: "Prompt sentiment", strength: 1 });
    }
  }
  next.interactionsCount += 1;
  next.signalLog.unshift({
    ts: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    type: "sentiment",
    tone: "negative",
    summary: `Parsed negative sentiment from brief: − ${parsed.negativeChips.join(", − ")}`
  });
  return next;
}

export function applyCardVote(profile, venue, voteType, reasonId = null, noteText = "") {
  const next = structuredClone(profile);

  if (voteType === "up") {
    if (!next.likedVenueIds.includes(venue.id)) next.likedVenueIds.push(venue.id);
    next.dislikedVenueIds = next.dislikedVenueIds.filter(id => id !== venue.id);

    // Move taste vector toward this venue's strongest traits
    for (const d of VENUE_DIMENSIONS) {
      const val = venue.features[d.key] || 0.75;
      if (val >= 0.84) {
        next.weights[d.key] = clamp((next.weights[d.key] || 0) + 0.12, -0.6, 0.95);
      }
    }
    next.spendTarget = Math.round(next.spendTarget * 0.85 + venue.spend.typical * 0.15);
    next.interactionsCount += 1;
    next.signalLog.unshift({
      ts: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      type: "thumbs_up",
      tone: "positive",
      summary: `👍 ${venue.name} → boosted ${topTraits(venue).join(", ")}`
    });
    return next;
  }

  // Thumbs down
  if (!next.dislikedVenueIds.includes(venue.id)) next.dislikedVenueIds.push(venue.id);
  next.likedVenueIds = next.likedVenueIds.filter(id => id !== venue.id);

  const reason = REJECT_REASONS.find(r => r.id === reasonId);
  const logParts = [];

  if (reason) {
    logParts.push(reason.label);
    for (const [k, v] of Object.entries(reason.deltas || {})) {
      next.weights[k] = clamp((next.weights[k] || 0) + v, -0.6, 0.95);
    }
    if (reason.spendDelta) {
      next.spendTarget = clamp(next.spendTarget + reason.spendDelta, 80, 340);
    }
    if (reason.anti && !next.antiSignals.some(a => a.label === reason.anti)) {
      next.antiSignals.unshift({ label: reason.anti, source: `👎 ${venue.name}`, strength: 1 });
    }
  } else {
    // General thumbs-down nudges away from venue's most extreme polarizing traits
    if (venue.features.talkability < 0.65) next.weights.talkability = clamp(next.weights.talkability + 0.14, -0.6, 0.95);
    if (venue.features.lowKeyCool < 0.65) next.weights.lowKeyCool = clamp(next.weights.lowKeyCool + 0.14, -0.6, 0.95);
    if (venue.features.bookability < 0.40) next.weights.bookability = clamp(next.weights.bookability + 0.14, -0.6, 0.95);
    if (venue.spend.typical > next.spendTarget + 35) next.spendTarget = clamp(next.spendTarget - 15, 80, 340);
  }

  // Also run negative-sentiment parser on free-text reaction note!
  if (noteText && noteText.trim()) {
    const parsed = parseNaturalLanguage(noteText);
    for (const [k, v] of Object.entries(parsed.deltas)) {
      if (v !== 0) next.weights[k] = clamp((next.weights[k] || 0) + v * 0.7, -0.6, 0.95);
    }
    if (parsed.spendDelta) next.spendTarget = clamp(next.spendTarget + parsed.spendDelta, 80, 340);
    for (const chip of parsed.negativeChips) {
      logParts.push(`"${chip}"`);
      if (!next.antiSignals.some(a => a.label === chip)) {
        next.antiSignals.unshift({ label: chip, source: `Note on ${venue.name}`, strength: 1 });
      }
    }
    if (!parsed.negativeChips.length) {
      logParts.push(`"${noteText.trim().slice(0, 42)}"`);
    }
  }

  next.interactionsCount += 1;
  next.signalLog.unshift({
    ts: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    type: "thumbs_down",
    tone: "negative",
    summary: `👎 ${venue.name}${logParts.length ? ` (${logParts.join(" · ")})` : ""} → taste vector updated`
  });
  return next;
}

export function applyPostDateFeedback(profile, venue, outcome, driverIds, actualTab, noteText) {
  const next = structuredClone(profile);
  const multiplier = outcome === "miss" ? 1.25 : outcome === "nailed" ? 1.1 : 0.7;

  if (outcome === "nailed" && !next.likedVenueIds.includes(venue.id)) {
    next.likedVenueIds.push(venue.id);
  }
  if (outcome === "miss" && !next.dislikedVenueIds.includes(venue.id)) {
    next.dislikedVenueIds.push(venue.id);
  }

  const appliedLabels = [];
  for (const did of driverIds) {
    const drv = POST_DATE_DRIVERS.find(d => d.id === did);
    if (!drv) continue;
    appliedLabels.push(drv.label);
    for (const [k, v] of Object.entries(drv.deltas || {})) {
      next.weights[k] = clamp((next.weights[k] || 0) + v * multiplier, -0.6, 0.95);
    }
    if (drv.spendDelta) {
      next.spendTarget = clamp(next.spendTarget + drv.spendDelta, 80, 340);
    }
    if (drv.anti && !next.antiSignals.some(a => a.label === drv.anti)) {
      next.antiSignals.unshift({ label: drv.anti, source: `Post-date: ${venue.name}`, strength: 1.5 });
    }
  }

  if (actualTab && actualTab >= 50) {
    if (driverIds.includes("check_shock") || outcome === "miss") {
      next.spendTarget = clamp(Math.round(next.spendTarget * 0.65 + (actualTab - 35) * 0.35), 80, 340);
    } else if (outcome === "nailed") {
      next.spendTarget = clamp(Math.round(next.spendTarget * 0.75 + actualTab * 0.25), 80, 340);
    }
  }

  if (noteText && noteText.trim()) {
    const parsed = parseNaturalLanguage(noteText);
    for (const [k, v] of Object.entries(parsed.deltas)) {
      if (v !== 0) next.weights[k] = clamp((next.weights[k] || 0) + v * 0.8, -0.6, 0.95);
    }
    for (const chip of parsed.negativeChips) {
      appliedLabels.push(`− ${chip}`);
      if (!next.antiSignals.some(a => a.label === chip)) {
        next.antiSignals.unshift({ label: chip, source: `Post-date note`, strength: 1.5 });
      }
    }
  }

  next.interactionsCount += 2;
  next.dateLogs.unshift({
    venueId: venue.id,
    venueName: venue.name,
    outcome,
    actualTab,
    drivers: appliedLabels,
    ts: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  });
  next.signalLog.unshift({
    ts: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    type: "post_date",
    tone: outcome === "miss" ? "negative" : "positive",
    summary: `Post-date (${outcome.toUpperCase()}) at ${venue.name}${actualTab ? ` · $${actualTab} tab` : ""}${appliedLabels.length ? ` · ${appliedLabels.join(", ")}` : ""}`
  });
  return next;
}

export function getColdStartRatio(profile) {
  // Smooth tenure curve: starts 78% Editorial / 22% Personal -> shifts to 25% Editorial / 75% Personal
  const personalShare = clamp(0.22 + profile.interactionsCount * 0.065, 0.22, 0.78);
  return {
    editorialPct: Math.round((1 - personalShare) * 100),
    personalPct: Math.round(personalShare * 100),
    personalShare
  };
}

export function topTraits(venue) {
  return VENUE_DIMENSIONS
    .map(d => ({ label: d.short, val: venue.features[d.key] || 0 }))
    .sort((a, b) => b.val - a.val)
    .slice(0, 2)
    .map(x => x.label);
}

export function rankVenues(venues, { profile, parsedQuery, pillStates, formatFilter }) {
  const { personalShare } = getColdStartRatio(profile);
  const editorialShare = 1 - personalShare;

  // Combine base personal weights + session NL deltas + manual focus pills
  const effectiveWeights = {};
  for (const d of VENUE_DIMENSIONS) {
    const pWeight = profile.weights[d.key] || 0;
    const qWeight = (parsedQuery?.deltas?.[d.key] || 0);
    const pillVal = pillStates[d.key] || 0; // -1, 0, +1
    effectiveWeights[d.key] = clamp(0.45 + pWeight * 0.75 + qWeight * 1.15 + pillVal * 0.42, 0.02, 1.85);
  }

  // Target spend adjusted by Spend pill (+1 / -1) and query override
  const spendPill = pillStates["__spend__"] || 0;
  let targetSpend = profile.spendTarget + spendPill * 45 + (parsedQuery?.spendDelta || 0);
  if (parsedQuery?.maxSpendOverride) {
    targetSpend = Math.min(targetSpend, parsedQuery.maxSpendOverride - 15);
  }
  targetSpend = clamp(targetSpend, 80, 340);

  const activeFormat = formatFilter !== "all" ? formatFilter : (parsedQuery?.formatPref || "all");
  const allExcludedNeighborhoods = new Set([
    ...(profile.excludedNeighborhoods || []),
    ...(parsedQuery?.excludedNeighborhoods || [])
  ]);
  const allExcludedCuisines = new Set([
    ...(profile.excludedCuisines || []),
    ...(parsedQuery?.excludedCuisines || [])
  ]);

  const scored = venues.map(venue => {
    const isLiked = profile.likedVenueIds.includes(venue.id);
    const isDisliked = profile.dislikedVenueIds.includes(venue.id);
    const isAnchor = profile.anchorIds.includes(venue.id);

    // 1. Editorial cold-start prior (0..100)
    const editorialScore = venue.editorialPrior * 100;

    // 2. Weighted taste + NL + pill vector dot product (0..100)
    let weightedSum = 0;
    let weightTotal = 0;
    for (const d of VENUE_DIMENSIONS) {
      const w = effectiveWeights[d.key];
      weightedSum += (venue.features[d.key] || 0.7) * w;
      weightTotal += w;
    }
    const vectorScore = (weightedSum / (weightTotal || 1)) * 100;

    // 3. Spend comfort fit (models ~75% stretch-to-impress sweet spot, penalizes check shock)
    let spendScore = 92;
    const diff = venue.spend.typical - targetSpend;
    if (parsedQuery?.maxSpendOverride && venue.spend.min > parsedQuery.maxSpendOverride) {
      spendScore = 30;
    } else if (diff > 30) {
      // Overshoot penalty (check shock)
      spendScore = clamp(92 - (diff - 30) * 0.55, 25, 92);
    } else if (diff < -65) {
      // Too cheap when user wants to impress/splurge
      spendScore = clamp(92 - (Math.abs(diff) - 65) * 0.35, 55, 92);
    } else if (diff >= -15 && diff <= 20) {
      // Upper-bound impress sweet spot
      spendScore = 97;
    }

    // 4. Hard/soft intent boosts & negative-sentiment penalties
    let intentAdj = 0;
    const matchedReasons = [];
    const penalties = [];

    if (parsedQuery?.neighborhoods?.length) {
      if (parsedQuery.neighborhoods.includes(venue.neighborhood)) {
        intentAdj += 14;
        matchedReasons.push(`In ${venue.neighborhood}`);
      } else {
        intentAdj -= 14;
      }
    }
    if (parsedQuery?.boroughs?.length) {
      if (parsedQuery.boroughs.includes(venue.borough)) {
        intentAdj += 8;
      } else {
        intentAdj -= 16;
      }
    }
    if (parsedQuery?.excludedBoroughs?.includes(venue.borough)) {
      intentAdj -= 32;
      penalties.push(`Excluded ${venue.borough}`);
    }
    if (allExcludedNeighborhoods.has(venue.neighborhood)) {
      intentAdj -= 34;
      penalties.push(`Avoided ${venue.neighborhood}`);
    }

    if (parsedQuery?.cuisines?.length) {
      const hits = parsedQuery.cuisines.filter(c => venue.tags.includes(c) || venue.cuisine.toLowerCase().includes(c));
      if (hits.length) {
        intentAdj += 12;
        matchedReasons.push(`Matches ${hits.join(", ")}`);
      } else {
        intentAdj -= 10;
      }
    }
    for (const exc of allExcludedCuisines) {
      if (venue.tags.includes(exc) || venue.cuisine.toLowerCase().includes(exc)) {
        intentAdj -= 30;
        penalties.push(`Avoided ${exc}`);
      }
    }

    if (activeFormat !== "all") {
      if (venue.format === activeFormat || venue.format === "both") {
        intentAdj += 6;
      } else {
        intentAdj -= 16;
        penalties.push(activeFormat === "drinks_bites" ? "Full dinner pace" : "Drinks-only spot");
      }
    }

    // Penalty if user explicitly flagged loud rooms / try-hard / booking friction
    const hasAnti = label => profile.antiSignals.some(a => a.label.toLowerCase().includes(label)) ||
      (parsedQuery?.negativeChips || []).some(c => c.toLowerCase().includes(label));

    if (hasAnti("loud") && venue.features.talkability < 0.68) {
      intentAdj -= 18;
      penalties.push("Too loud for your profile");
    }
    if (hasAnti("try-hard") && venue.features.lowKeyCool < 0.68) {
      intentAdj -= 16;
      penalties.push("Too flashy / try-hard");
    }
    if (hasAnti("booking") && venue.features.bookability < 0.45) {
      intentAdj -= 18;
      penalties.push("High booking friction");
    }

    // Personal 👍 / 👎 & anchor adjustments
    if (isLiked) {
      intentAdj += 8;
      matchedReasons.push("You 👍'd this");
    }
    if (isAnchor) {
      matchedReasons.push("Your anchor DNA");
    }
    if (isDisliked) {
      intentAdj -= 42;
      penalties.push("Dismissed (👎)");
    }

    // Top trait badges for transparency
    const sortedDims = VENUE_DIMENSIONS
      .map(d => ({ ...d, val: venue.features[d.key], w: effectiveWeights[d.key] }))
      .sort((a, b) => (b.val * b.w) - (a.val * a.w));
    if (matchedReasons.length < 2) {
      matchedReasons.push(`${sortedDims[0].short} ${Math.round(sortedDims[0].val * 100)}`);
    }

    // Normalize into crisp, well-separated 0..99 scores (avoid ceiling clamping at 99%)
    const editorialNorm = editorialScore * 0.86;
    const vectorNorm = vectorScore * 0.90;
    const spendNorm = spendScore * 0.88;
    const blendedBase =
      editorialNorm * (editorialShare * 0.34) +
      vectorNorm * (0.44 + personalShare * 0.24) +
      spendNorm * (0.22 + (1 - personalShare) * 0.08);
    // Compress intent adjustments smoothly so #1..#5 separate cleanly (e.g. 95%, 91%, 88%, 83%)
    const scaledIntent = intentAdj * 0.52;
    const rawTotal = blendedBase + scaledIntent - 4;
    const matchScore = Math.round(clamp(rawTotal, 28, 98));

    return {
      ...venue,
      matchScore,
      isLiked,
      isDisliked,
      isAnchor,
      matchedReasons,
      penalties,
      breakdown: {
        editorial: Math.round(editorialScore),
        tasteFit: Math.round(vectorScore),
        spendFit: Math.round(spendScore),
        intentAdj: Math.round(intentAdj)
      }
    };
  });

  scored.sort((a, b) => {
    // Push disliked items to the bottom while keeping them inspectable/reversible
    if (a.isDisliked !== b.isDisliked) return a.isDisliked ? 1 : -1;
    return b.matchScore - a.matchScore;
  });

  return { ranked: scored, targetSpend, effectiveWeights };
}
