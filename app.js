/**
 * app.js — Cartup Commission & Cost Calculator
 *
 * Architecture:
 *  - State     : reactive object controlling UI visibility
 *  - Fuzzy     : keyword-based scoring engine for category matching
 *  - CSV       : runtime parser for user-uploaded commission files
 *  - Render    : DOM manipulation helpers
 *  - Events    : all event listeners wired in init()
 */

'use strict';

/* ═══════════════════════════════════════════════════════════════
   STATE
   ═══════════════════════════════════════════════════════════════ */
const state = {
  /** Full category dataset (built-in or user-uploaded CSV) */
  categories: [],

  /** Currently selected category entry */
  selectedCategory: null,

  /** Debounce timer id for search input */
  searchDebounce: null,

  /** Whether the results panel is visible */
  resultsVisible: false,
};

/* ═══════════════════════════════════════════════════════════════
   FUZZY / KEYWORD SEARCH ENGINE
   ═══════════════════════════════════════════════════════════════ */

/**
 * Build a flat searchable string from a category entry.
 * Combines catPath + all Lx levels into one normalised lowercase blob.
 */
function buildSearchText(cat) {
  const levels = [cat.catPath, cat.l1, cat.l2, cat.l3, cat.l4, cat.l5, cat.l6];
  return levels
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')   // strip punctuation
    .replace(/\s+/g, ' ')           // collapse whitespace
    .trim();
}

/**
 * Tokenise a query string into individual words (min length 2).
 */
function tokenise(query) {
  return query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length >= 2);
}

/**
 * Score a category against a list of query tokens.
 *
 * Scoring rubric (per token):
 *  +8  exact full-word match
 *  +5  token is a prefix of a word in the text
 *  +3  token is a substring of a word in the text
 *  +1  partial character-level match (≥60% overlap)
 *
 * Returns a numeric score (0 = no match).
 */
function scoreCategory(cat, tokens) {
  const searchText = buildSearchText(cat);
  const words = searchText.split(' ');
  let totalScore = 0;

  for (const token of tokens) {
    let tokenScore = 0;

    for (const word of words) {
      if (word === token) {
        // Exact match
        tokenScore = Math.max(tokenScore, 8);
      } else if (word.startsWith(token)) {
        // Prefix match
        tokenScore = Math.max(tokenScore, 5);
      } else if (word.includes(token)) {
        // Substring match
        tokenScore = Math.max(tokenScore, 3);
      } else if (token.includes(word) && word.length >= 4) {
        // Token contains the word (e.g. user types "laptops", word is "laptop")
        tokenScore = Math.max(tokenScore, 3);
      } else {
        // Levenshtein-lite: character overlap ratio
        const overlap = charOverlap(token, word);
        if (overlap >= 0.65 && word.length >= 4) {
          tokenScore = Math.max(tokenScore, 1);
        }
      }
    }

    totalScore += tokenScore;
  }

  // Bonus: path-level boost when multiple tokens match the *same* path segment
  // This rewards highly specific matches
  const pathBonus = tokens.filter(t => cat.catPath.toLowerCase().includes(t)).length;
  totalScore += pathBonus * 0.5;

  return totalScore;
}

/**
 * Character-level overlap ratio between two strings.
 * Uses bigram overlap for speed.
 */
function charOverlap(a, b) {
  if (!a || !b) return 0;
  const bigramsA = toBigrams(a);
  const bigramsB = new Set(toBigrams(b));
  const shared = bigramsA.filter(bg => bigramsB.has(bg)).length;
  return (2 * shared) / (bigramsA.length + [...bigramsB].length);
}

function toBigrams(str) {
  const bigrams = [];
  for (let i = 0; i < str.length - 1; i++) {
    bigrams.push(str.slice(i, i + 2));
  }
  return bigrams;
}

/**
 * Main search function.
 * Returns top-N scored categories (score > 0) sorted descending.
 */
function searchCategories(query, topN = 5) {
  const tokens = tokenise(query);
  if (!tokens.length) return [];

  const scored = state.categories
    .map(cat => ({ cat, score: scoreCategory(cat, tokens) }))
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, topN);
}

/* ═══════════════════════════════════════════════════════════════
   CSV PARSER
   ═══════════════════════════════════════════════════════════════ */

/**
 * Parse a raw CSV string into category objects matching our schema.
 * Handles quoted fields, percentage strings ("5.00%"), decimal fractions.
 *
 * Expected headers (case-insensitive):
 *   Cat ID, Cat Path, L1–L6,
 *   New Commission % (Excluding VAT), New Commission % (Including VAT)
 */
function parseCSV(csvText) {
  const lines = csvText
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);

  if (lines.length < 2) throw new Error('CSV appears to be empty.');

  // Parse header row
  const headers = splitCSVRow(lines[0]).map(h => h.trim().toLowerCase());

  // Column index helpers
  const idx = name => {
    const i = headers.findIndex(h => h.includes(name.toLowerCase()));
    if (i === -1) throw new Error(`Missing expected column: "${name}"`);
    return i;
  };

  const iCatId   = idx('cat id');
  const iCatPath = idx('cat path');
  const iL1      = idx('l1');
  const iL2      = idx('l2');
  const iL3      = idx('l3');
  const iL4      = idx('l4');
  const iL5      = idx('l5');
  const iL6      = idx('l6');
  const iExcl    = idx('excluding');
  const iIncl    = idx('including');

  const parseRate = raw => {
    if (!raw) return 0;
    const cleaned = raw.replace('%', '').trim();
    const val = parseFloat(cleaned);
    if (isNaN(val)) return 0;
    // If value > 1, treat as percentage string (e.g. "5.00" → 0.05)
    return val > 1 ? val / 100 : val;
  };

  const parseCell = (row, i) => (row[i] || '').trim().replace(/^"|"$/g, '');

  const categories = [];
  for (let i = 1; i < lines.length; i++) {
    try {
      const row = splitCSVRow(lines[i]);
      if (row.length < 9) continue;  // skip malformed rows

      categories.push({
        catId:    parseCell(row, iCatId),
        catPath:  parseCell(row, iCatPath),
        l1:       parseCell(row, iL1),
        l2:       parseCell(row, iL2),
        l3:       parseCell(row, iL3),
        l4:       parseCell(row, iL4),
        l5:       parseCell(row, iL5),
        l6:       parseCell(row, iL6),
        commExcl: parseRate(parseCell(row, iExcl)),
        commIncl: parseRate(parseCell(row, iIncl)),
      });
    } catch {
      // Skip unparseable rows silently
    }
  }

  if (!categories.length) throw new Error('No valid data rows found in CSV.');
  return categories;
}

/**
 * Split a single CSV row respecting quoted fields.
 */
function splitCSVRow(line) {
  const result = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(cell);
      cell = '';
    } else {
      cell += ch;
    }
  }
  result.push(cell);
  return result;
}

/* ═══════════════════════════════════════════════════════════════
   FORMATTING HELPERS
   ═══════════════════════════════════════════════════════════════ */

/** Format a number as BDT currency string. */
const formatBDT = amount =>
  '৳ ' + amount.toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Format a decimal rate as a percentage string. */
const formatPct = rate => (rate * 100).toFixed(2) + '%';

/* ═══════════════════════════════════════════════════════════════
   DOM REFERENCES
   ═══════════════════════════════════════════════════════════════ */
const el = id => document.getElementById(id);

const dom = {
  // Inputs
  productSearch:        el('productSearch'),
  clearSearch:          el('clearSearch'),
  costPrice:            el('costPrice'),
  calcBtn:              el('calcBtn'),
  csvUpload:            el('csvUpload'),

  // Search UI
  dropdown:             el('categoryDropdown'),
  searchHint:           el('searchHint'),

  // Selected category
  selectedCategoryEl:   el('selectedCategory'),
  selectedCategoryText: el('selectedCategoryText'),
  changeCategory:       el('changeCategory'),

  // Data source bar
  dsDot:                el('dsDot'),
  dsText:               el('dsText'),

  // Results
  resultsCard:          el('resultsCard'),
  resultsEmpty:         el('resultsEmpty'),
  resultsContent:       el('resultsContent'),
  copyBtn:              el('copyBtn'),

  // Result fields
  rCategoryPath:        el('rCategoryPath'),
  rCategoryId:          el('rCategoryId'),
  rInitialCost:         el('rInitialCost'),
  rRateBadge:           el('rRateBadge'),
  rRateExcl:            el('rRateExcl'),
  rCommissionAmt:       el('rCommissionAmt'),
  rTotalCost:           el('rTotalCost'),

  // Error hint
  costError:            el('costError'),

  // Toast
  toast:                el('toast'),
};

/* ═══════════════════════════════════════════════════════════════
   TOAST NOTIFICATIONS
   ═══════════════════════════════════════════════════════════════ */
let toastTimer = null;

function showToast(message, duration = 3000) {
  dom.toast.textContent = message;
  dom.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => dom.toast.classList.remove('show'), duration);
}

/* ═══════════════════════════════════════════════════════════════
   DATA SOURCE STATUS
   ═══════════════════════════════════════════════════════════════ */
function setDataStatus(status, text) {
  dom.dsDot.className = `ds-dot ${status}`;
  dom.dsText.textContent = text;
}

/* ═══════════════════════════════════════════════════════════════
   DROPDOWN RENDERING
   ═══════════════════════════════════════════════════════════════ */

/** Render category search results in the dropdown. */
function renderDropdown(results) {
  dom.dropdown.innerHTML = '';

  if (!results.length) {
    const li = document.createElement('li');
    li.className = 'dropdown-no-results';
    li.textContent = 'No matching categories found. Try different keywords.';
    dom.dropdown.appendChild(li);
    showDropdown();
    return;
  }

  results.forEach(({ cat, score }, index) => {
    const li = document.createElement('li');
    li.className = 'dropdown-item';
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', 'false');
    li.setAttribute('tabindex', '0');
    li.dataset.index = index;

    // Match quality indicator
    const quality = score >= 10 ? '●●●' : score >= 5 ? '●●○' : '●○○';

    li.innerHTML = `
      <span class="di-path">${escapeHTML(cat.catPath)}</span>
      <span class="di-meta">
        <span class="di-score" title="Match score: ${score.toFixed(1)}">${quality} match</span>
        <span class="di-rate">${formatPct(cat.commIncl)} incl. VAT</span>
        <span>ID: ${escapeHTML(cat.catId)}</span>
      </span>
    `;

    li.addEventListener('click', () => selectCategory(cat));
    li.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectCategory(cat);
      }
      if (e.key === 'ArrowDown') {
        const next = li.nextElementSibling;
        if (next) next.focus();
      }
      if (e.key === 'ArrowUp') {
        const prev = li.previousElementSibling;
        if (prev) prev.focus();
        else dom.productSearch.focus();
      }
      if (e.key === 'Escape') {
        hideDropdown();
        dom.productSearch.focus();
      }
    });

    dom.dropdown.appendChild(li);
  });

  showDropdown();
}

function showDropdown() {
  dom.dropdown.hidden = false;
  dom.productSearch.setAttribute('aria-expanded', 'true');
}

function hideDropdown() {
  dom.dropdown.hidden = true;
  dom.productSearch.setAttribute('aria-expanded', 'false');
}

/** Minimal HTML escaping to prevent XSS. */
function escapeHTML(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ═══════════════════════════════════════════════════════════════
   CATEGORY SELECTION
   ═══════════════════════════════════════════════════════════════ */

function selectCategory(cat) {
  state.selectedCategory = cat;

  // Update search input to reflect chosen category path
  dom.productSearch.value = cat.catPath;
  dom.clearSearch.hidden = false;

  // Show the selected category pill
  dom.selectedCategoryText.textContent = cat.catPath;
  dom.selectedCategoryEl.hidden = false;

  hideDropdown();
  dom.searchHint.textContent = 'Category selected. Now enter your cost price below.';

  updateCalcButton();
  dom.costPrice.focus();
}

function clearCategorySelection() {
  state.selectedCategory = null;
  dom.selectedCategoryEl.hidden = true;
  dom.productSearch.value = '';
  dom.clearSearch.hidden = true;
  dom.productSearch.focus();
  dom.searchHint.textContent = 'Start typing to see matching categories.';
  updateCalcButton();
}

/* ═══════════════════════════════════════════════════════════════
   CALCULATE BUTTON STATE
   ═══════════════════════════════════════════════════════════════ */
function updateCalcButton() {
  const hasCat  = !!state.selectedCategory;
  const cost    = parseFloat(dom.costPrice.value);
  const hasPrice = !isNaN(cost) && cost > 0;
  dom.calcBtn.disabled = !(hasCat && hasPrice);
}

/* ═══════════════════════════════════════════════════════════════
   CALCULATION ENGINE
   ═══════════════════════════════════════════════════════════════ */
function calculate() {
  // ── Validate inputs ──────────────────────────────────────────
  const costRaw = parseFloat(dom.costPrice.value);

  if (!state.selectedCategory) {
    showToast('⚠ Please select a category first.');
    dom.productSearch.focus();
    return;
  }

  if (isNaN(costRaw) || costRaw <= 0) {
    dom.costError.hidden = false;
    dom.costPrice.focus();
    showToast('⚠ Please enter a valid positive cost price.');
    return;
  }

  dom.costError.hidden = true;

  // ── Core calculation ─────────────────────────────────────────
  const cat            = state.selectedCategory;
  const initialCost    = costRaw;
  const commRateIncl   = cat.commIncl;   // e.g. 0.0575
  const commRateExcl   = cat.commExcl;   // e.g. 0.05
  const commissionAmt  = initialCost * commRateIncl;
  const totalCost      = initialCost + commissionAmt;

  // ── Render results ───────────────────────────────────────────
  dom.rCategoryPath.textContent = cat.catPath;
  dom.rCategoryId.textContent   = `#${cat.catId}`;
  dom.rInitialCost.textContent  = formatBDT(initialCost);
  dom.rRateBadge.textContent    = formatPct(commRateIncl) + ' (incl. VAT)';
  dom.rRateExcl.textContent     = formatPct(commRateExcl) + ' (excl. VAT)';
  dom.rCommissionAmt.textContent = formatBDT(commissionAmt);
  dom.rTotalCost.textContent    = formatBDT(totalCost);

  // Show results
  dom.resultsEmpty.hidden   = true;
  dom.resultsContent.hidden = false;
  state.resultsVisible = true;

  // Smooth scroll to results on mobile
  if (window.innerWidth < 820) {
    dom.resultsCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

/* ═══════════════════════════════════════════════════════════════
   COPY RESULTS
   ═══════════════════════════════════════════════════════════════ */
function copyResults() {
  if (!state.selectedCategory || !state.resultsVisible) return;

  const cat  = state.selectedCategory;
  const cost = parseFloat(dom.costPrice.value);
  const commAmt   = cost * cat.commIncl;
  const totalCost = cost + commAmt;

  const text = [
    `Cartup Commission Calculation`,
    `Category:         ${cat.catPath}`,
    `Category ID:      #${cat.catId}`,
    `Initial Cost:     ${formatBDT(cost)}`,
    `Commission Rate:  ${formatPct(cat.commIncl)} (incl. VAT)`,
    `Commission Amt:   ${formatBDT(commAmt)}`,
    `─────────────────────────────────`,
    `TOTAL COST PRICE: ${formatBDT(totalCost)}`,
  ].join('\n');

  navigator.clipboard.writeText(text)
    .then(() => showToast('✓ Results copied to clipboard!'))
    .catch(() => showToast('Unable to copy. Please copy the values manually.'));
}

/* ═══════════════════════════════════════════════════════════════
   CSV FILE UPLOAD
   ═══════════════════════════════════════════════════════════════ */
function handleCSVUpload(file) {
  if (!file) return;

  setDataStatus('loading', `Loading ${file.name}…`);

  const reader = new FileReader();

  reader.onload = e => {
    try {
      const parsed = parseCSV(e.target.result);
      state.categories = parsed;

      setDataStatus('loaded', `${file.name} — ${parsed.length} categories loaded`);
      showToast(`✓ CSV loaded: ${parsed.length} categories imported from ${file.name}`);

      // Reset any existing selection since the dataset changed
      clearCategorySelection();
      resetResults();
    } catch (err) {
      setDataStatus('error', `Error: ${err.message}`);
      showToast(`✗ CSV Error: ${err.message}`, 5000);
      console.error('[CSV Parse Error]', err);
    }
  };

  reader.onerror = () => {
    setDataStatus('error', 'Failed to read file');
    showToast('✗ Failed to read the file. Please try again.', 4000);
  };

  reader.readAsText(file, 'UTF-8');
}

/* ═══════════════════════════════════════════════════════════════
   RESULTS RESET
   ═══════════════════════════════════════════════════════════════ */
function resetResults() {
  dom.resultsEmpty.hidden   = false;
  dom.resultsContent.hidden = true;
  state.resultsVisible      = false;
}

/* ═══════════════════════════════════════════════════════════════
   EVENT LISTENERS
   ═══════════════════════════════════════════════════════════════ */
function bindEvents() {

  /* ── Product search input ─────────────────────────────────── */
  dom.productSearch.addEventListener('input', () => {
    const query = dom.productSearch.value.trim();
    dom.clearSearch.hidden = !query;

    // Reset selection if user edits the field manually
    if (state.selectedCategory && query !== state.selectedCategory.catPath) {
      state.selectedCategory = null;
      dom.selectedCategoryEl.hidden = true;
      dom.searchHint.textContent = 'Start typing to see matching categories.';
      updateCalcButton();
    }

    clearTimeout(state.searchDebounce);

    if (!query) {
      hideDropdown();
      return;
    }

    // Debounce to avoid searching on every keystroke
    state.searchDebounce = setTimeout(() => {
      if (!state.categories.length) {
        dom.searchHint.textContent = 'No data loaded. Please upload a CSV file.';
        return;
      }

      const results = searchCategories(query, 5);

      if (!results.length) {
        dom.searchHint.textContent = 'No matches — try different keywords (e.g. "rice cooker", "laptop").';
      } else {
        dom.searchHint.textContent = `${results.length} match${results.length !== 1 ? 'es' : ''} found — select the most accurate category.`;
      }

      renderDropdown(results);
    }, 250);
  });

  /* Keyboard navigation: move from input into dropdown */
  dom.productSearch.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' && !dom.dropdown.hidden) {
      e.preventDefault();
      const first = dom.dropdown.querySelector('.dropdown-item');
      if (first) first.focus();
    }
    if (e.key === 'Escape') {
      hideDropdown();
    }
  });

  /* ── Clear search ─────────────────────────────────────────── */
  dom.clearSearch.addEventListener('click', clearCategorySelection);

  /* ── Change category (from selected pill) ─────────────────── */
  dom.changeCategory.addEventListener('click', () => {
    // Keep the current path in the input but clear the selection so the
    // user can choose a different one from the dropdown
    const currentQuery = dom.productSearch.value;
    state.selectedCategory = null;
    dom.selectedCategoryEl.hidden = true;
    updateCalcButton();

    dom.productSearch.focus();

    // Trigger a fresh search
    if (currentQuery) {
      const results = searchCategories(currentQuery, 5);
      renderDropdown(results);
    }
  });

  /* ── Cost price input ─────────────────────────────────────── */
  dom.costPrice.addEventListener('input', () => {
    const val = parseFloat(dom.costPrice.value);
    if (isNaN(val) || val <= 0) {
      dom.costError.hidden = dom.costPrice.value === '';
    } else {
      dom.costError.hidden = true;
    }
    updateCalcButton();
  });

  dom.costPrice.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !dom.calcBtn.disabled) {
      calculate();
    }
  });

  /* ── Calculate button ─────────────────────────────────────── */
  dom.calcBtn.addEventListener('click', calculate);

  /* ── Copy button ──────────────────────────────────────────── */
  dom.copyBtn.addEventListener('click', copyResults);

  /* ── CSV upload ───────────────────────────────────────────── */
  dom.csvUpload.addEventListener('change', e => {
    const file = e.target.files?.[0];
    if (file) {
      handleCSVUpload(file);
      // Reset the input value so the same file can be re-uploaded if needed
      e.target.value = '';
    }
  });

  /* ── Close dropdown on outside click ─────────────────────── */
  document.addEventListener('click', e => {
    if (
      !dom.productSearch.contains(e.target) &&
      !dom.dropdown.contains(e.target)
    ) {
      hideDropdown();
    }
  });

  /* ── Drag-and-drop CSV onto the page ─────────────────────── */
  document.addEventListener('dragover', e => {
    if ([...e.dataTransfer.items].some(i => i.type === 'text/csv' || i.name?.endsWith('.csv'))) {
      e.preventDefault();
    }
  });

  document.addEventListener('drop', e => {
    const file = [...(e.dataTransfer.files || [])].find(
      f => f.name.endsWith('.csv') || f.type === 'text/csv'
    );
    if (file) {
      e.preventDefault();
      handleCSVUpload(file);
    }
  });
}

/* ═══════════════════════════════════════════════════════════════
   INIT
   ═══════════════════════════════════════════════════════════════ */
function init() {
  // Load built-in data
  if (window.CARTUP_BUILT_IN_DATA && window.CARTUP_BUILT_IN_DATA.length) {
    state.categories = window.CARTUP_BUILT_IN_DATA;
    setDataStatus('loaded', `Built-in data: ${state.categories.length} categories`);
  } else {
    setDataStatus('error', 'No built-in data — please upload a CSV file');
  }

  bindEvents();

  console.log(
    `%c[Cartup] App initialised with ${state.categories.length} categories`,
    'color:#818cf8;font-weight:bold;'
  );
}

// Bootstrap
document.addEventListener('DOMContentLoaded', init);
