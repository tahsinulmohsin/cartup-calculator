# 🛒 Cartup — Commission & Cost Calculator

> 🌐 **Live at [cartup-calculator.vercel.app](https://cartup-calculator.vercel.app)**

<div align="center">

![Cartup Banner](https://img.shields.io/badge/Cartup-Seller%20Portal-6366f1?style=for-the-badge&logo=shopify&logoColor=white)
![Version](https://img.shields.io/badge/version-1.0.0-10b981?style=for-the-badge)
![License](https://img.shields.io/badge/license-MIT-f59e0b?style=for-the-badge)
[![Deployment](https://img.shields.io/badge/deployed%20on-Vercel-000000?style=for-the-badge&logo=vercel)](https://cartup-calculator.vercel.app)

**A smart, single-page seller tool for the Cartup e-commerce platform (Bangladesh)**  
Instantly match products to commission categories and calculate true total cost prices.

[🚀 Live Demo](https://cartup-calculator.vercel.app) · [📝 Report a Bug](../../issues) · [💡 Request a Feature](../../issues)

</div>

---

## 📋 Table of Contents

- [Overview](#-overview)
- [Features](#-features)
- [Screenshots](#-screenshots)
- [Getting Started](#-getting-started)
- [How It Works](#-how-it-works)
- [CSV Data Format](#-csv-data-format)
- [Project Structure](#-project-structure)
- [Deployment](#-deployment)
- [Changelog](#-changelog)
- [License](#-license)

---

## 🌟 Overview

The **Cartup Commission & Cost Calculator** is a zero-dependency, client-side web application built for Cartup sellers in Bangladesh. It allows sellers to:

1. **Search** for their product by name using an intelligent fuzzy-matching engine
2. **Match** it to the correct Cartup commission category automatically
3. **Calculate** the true total cost price after Cartup's commission (VAT inclusive)

No server, no backend, no sign-in required — just open and use.

---

## ✨ Features

| Feature | Description |
|---------|-------------|
| 🔍 **Fuzzy Product Search** | Multi-token keyword engine with bigram overlap scoring finds the right category even with partial or misspelled queries |
| 📂 **CSV Upload** | Upload your own Cartup commission structure CSV at runtime — no rebuild required |
| 🖱️ **Drag & Drop** | Drag a `.csv` file anywhere onto the page to load it |
| 📊 **Live Calculation** | Instant commission breakdown: cost, rate (excl. & incl. VAT), commission amount, and total |
| 📋 **Copy Results** | One-click copy of the full calculation summary to clipboard |
| ⌨️ **Fully Keyboard Navigable** | Tab, Arrow keys, Enter, and Escape work throughout |
| 📱 **Fully Responsive** | Mobile-first layout; works on all screen sizes |
| ♿ **Accessible** | ARIA roles, live regions, and focus management |
| 🌑 **Dark Glassmorphism UI** | Premium dark aesthetic with animated background orbs |

---

## 🚀 Getting Started

### Option 1 — Open Directly (Recommended)

Since this is a pure HTML/CSS/JS application with **no build step**, you can simply open it in any browser:

```bash
# Clone the repository
git clone https://github.com/tahsinulmohsin/cartup-calculator.git
cd cartup-calculator

# Open in browser (Windows)
start index.html

# Open in browser (macOS)
open index.html

# Open in browser (Linux)
xdg-open index.html
```

### Option 2 — Local Dev Server

If you prefer a local server (avoids any file:// quirks):

```bash
# Using Python (usually pre-installed)
python -m http.server 8080

# Using Node.js npx
npx serve .

# Using VS Code Live Server extension
# Right-click index.html → "Open with Live Server"
```

Then visit **http://localhost:8080** in your browser.

---

## 🧠 How It Works

### Search Engine

The search engine uses a **multi-token keyword scoring** algorithm:

```
Query → Tokenise → Score each category → Rank by score → Show top 5
```

Scoring rubric per token:

| Match Type | Score |
|------------|-------|
| Exact word match | +8 |
| Prefix match (`"lap"` → `"laptop"`) | +5 |
| Substring match | +3 |
| Bigram character overlap ≥ 65% | +1 |
| Path-level bonus (multiple tokens hit same segment) | +0.5× |

### Calculation Formula

```
Commission Amount = Initial Cost Price × Commission Rate (incl. VAT)
Total Cost Price  = Initial Cost Price + Commission Amount
```

**Example:**
```
Initial Cost:      ৳ 5,000.00
Commission Rate:   8.63% (incl. VAT)
Commission Amount: ৳ 431.50
─────────────────────────────
Total Cost Price:  ৳ 5,431.50
```

---

## 📄 CSV Data Format

The application can load any Cartup commission CSV with the following headers:

| Column | Description |
|--------|-------------|
| `Cat ID` | Unique numeric category identifier |
| `Cat Path` | Full human-readable path (e.g. `Cameras > DSLR > Body Only`) |
| `L1` – `L6` | Individual breadcrumb levels |
| `New Commission % (Excluding VAT)` | Rate without VAT (e.g. `5.00%` or `0.05`) |
| `New Commission % (Including VAT)` | Rate with VAT (e.g. `5.75%` or `0.0575`) |

**Example row:**
```csv
4015,Cameras > DSLR > Body Only,Cameras,DSLR,Body Only,,,, 4.00%,4.60%
```

> **Note:** Both percentage-string format (`5.75%`) and decimal format (`0.0575`) are supported.

---

## 📁 Project Structure

```
cartup-calculator/
├── index.html      # Main HTML — semantic structure, SEO meta tags
├── style.css       # All styles — dark glassmorphism design system
├── data.js         # Built-in commission data (180+ categories)
└── app.js          # Application logic:
                    #   - Fuzzy search engine
                    #   - CSV parser
                    #   - Calculation engine
                    #   - Event handlers & DOM management
```

**Zero dependencies.** No npm, no bundler, no framework. Pure HTML + CSS + JS.

---

## 🚢 Deployment

### Vercel (Live) ✅

**🌐 https://cartup-calculator.vercel.app**

The app is deployed on Vercel and automatically redeployed on every push to `main`.

**Manual deploy:**
```bash
npm i -g vercel
vercel login
vercel --prod
```

### GitHub Pages

```bash
# Settings → Pages → Source: Deploy from branch → main → / (root)
```

### Netlify

Drop the project folder onto [app.netlify.com/drop](https://app.netlify.com/drop) — no config needed.

---

## 📦 Changelog

### [v1.0.0] — 2026-06-03

#### Added
- Initial release of Cartup Commission & Cost Calculator
- Multi-token fuzzy search engine with bigram overlap scoring
- Built-in commission data for 180+ Cartup categories across:
  - Digital Goods, Cameras, Computers & Laptops
  - Home Appliances, Mobile & Tablets, Fashion
  - Beauty & Health, Sports & Outdoors, Home Living
  - Automotive, Baby & Kids, Food & Grocery
- Runtime CSV upload (replaces built-in data)
- Drag-and-drop CSV support
- Commission breakdown display (excl. & incl. VAT)
- Copy-to-clipboard results export
- Fully responsive dark glassmorphism UI
- Keyboard navigation and ARIA accessibility
- Edge case handling: invalid price, no results, malformed CSV

---

## 🛠️ Tech Stack

- **HTML5** — Semantic structure
- **CSS3** — Custom properties, Grid, Flexbox, animations, glassmorphism
- **Vanilla JavaScript (ES2020)** — No frameworks, no dependencies
- **Google Fonts** — Inter typeface
- **Vercel** — Hosting & CDN

---

## 📜 License

MIT License — see [LICENSE](LICENSE) for details.

---

<div align="center">

Made with ❤️ for Cartup sellers in Bangladesh  
**[tahsinulmohsin](https://github.com/tahsinulmohsin)**

</div>
