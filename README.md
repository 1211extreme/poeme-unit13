# Cake Store

A production-grade, zero-dependency e-commerce client engineered for Poeme Japanese Bakery. Built strictly on the native web platform using semantic HTML5, modern CSS3, and ES6+ modules.

---

## Technical Review

### 1. Platform & Runtime Architecture
- **Vanilla Core:** Zero frontend frameworks (no React, Vue, jQuery, or Bootstrap). No bundling overhead, virtual DOM abstraction, or runtime polyfill footprint.
- **Modularity:** Native ECMAScript Modules (`type="module"`), separation of concerns between state controllers, DOM renderers, and localized data stores.
- **State & Persistence:** Decoupled cart, order, and demo account state management with safe error handling and in-memory fallback for strict sandboxes (private browsing, third-party storage restrictions).
- **Internationalization (i18n):** Client-side dynamic dictionary synchronization supporting runtime switching between English (default) and Vietnamese across all static views.

### 2. Styling & Rendering Pipeline
- **CSS Architecture:** Layered stylesheet hierarchy (`base.css`, `header-footer.css`, `home.css`, `pages.css`, `auth.css`) using CSS Custom Properties for design tokens.
- **Rendering Performance:** Elimination of layout thrashing and reflow bottlenecks. All interactive animations (drawers, modal overlays, search transitions) execute strictly on the GPU compositor thread via `transform` and `opacity` with cubic-bezier timing curves.
- **Layout Engine:** Custom multi-column grid system combining modern CSS Grid and Flexbox with responsive breakpoints covering viewports from 320px to 1440px+.

### 3. Security & Demo Authentication Notice
- **Client-Side Auth Only (Demo):** Account registration, login, and session persistence (`poeme_users`, `poeme_session` in `localStorage`) use Web Crypto PBKDF2-SHA256 (`100,000` iterations, 16-byte random salt) strictly for **academic/demo purposes**. Client-side storage is not suitable for production authentication, where server-side sessions, HttpOnly cookies, and backend validation are required.

---

## Directory Structure

```text
.
├── 404.html                     # Root fallback 404 handler
├── index.html                   # Primary landing and storefront view
├── favicon.ico                  # Multi-resolution browser icon (16x16, 32x32, 48x48)
├── apple-touch-icon.png         # iOS touch icon
├── robots.txt                   # Web crawler directives
├── sitemap.xml                  # Canonical sitemap index
├── site.webmanifest             # Progressive Web Application manifest
├── vercel.json                  # Vercel headers, CSP, clean URLs, and rewrites
├── _redirects                   # Static hosting rewrite and 404 routing rules
├── assets/
│   ├── css/
│   │   ├── base.css             # CSS reset, variables, grid foundations, typography
│   │   ├── header-footer.css    # Navigation bar, drawer menu, search bar, footer
│   │   ├── home.css             # Landing page layouts and featured product sections
│   │   ├── pages.css            # Catalog, product detail, cart, checkout, stores
│   │   └── auth.css             # Responsive account nav, login, register, account views
│   └── js/
│       ├── main.js              # Entry point, router, and page-level lifecycle coordinator
│       ├── data/
│       │   ├── products.js      # Product schema, metadata catalog, and inventory models
│       │   ├── stores.js        # Hanoi store branch locations
│       │   └── i18n.js          # Localization dictionaries and dynamic translation engine
│       └── modules/
│           ├── cart.js          # Cart state management, calculations, storage persistence
│           ├── catalog.js       # Filter pipeline, search index, rendering, product carousel
│           ├── order.js         # Form validation, regex validation, checkout transaction flow
│           ├── auth.js          # PBKDF2-SHA256 client-side demo auth and safe next-URL check
│           └── account.js       # Account pages UI, header account links, order history view
├── pages/
│   ├── about.html               # Brand history and information
│   ├── account.html             # Account overview and user order history
│   ├── cart.html                # Cart management interface
│   ├── checkout.html            # Checkout transaction interface
│   ├── login.html               # Account sign-in interface
│   ├── product-detail.html      # Product inspection and dynamic carousel
│   ├── products.html            # Filterable product catalog
│   ├── register.html            # Account registration interface
│   ├── search.html              # Search interface and keyword query results
│   └── stores.html              # Store locator and retail network
├── public/
│   └── images/
│       ├── about/               # Brand story photography
│       ├── banner/              # Hero visuals and decorative assets
│       ├── brand/               # Official brand logo & icon (poeme-logo.png, poeme-icon.png)
│       ├── icons/               # Navigation, utility, and category iconography
│       ├── og/                  # Open Graph preview banner
│       └── products/            # Optimized WebP product imagery
└── tests/
    ├── test_js_logic.mjs        # Automated integration tests for cart, checkout, and i18n
    ├── test_auth.mjs            # Automated tests for client auth, PBKDF2, and open-redirect guard
    ├── test_ui_performance.js   # Frame rate and compositor smoothness benchmark
    └── test_ui_responsive.js    # Headless Chromium viewport and layout validation suite
```

---

## Technologies Used

| Layer | Implementation | Notes |
| :--- | :--- | :--- |
| Markup | HTML5 Semantic Standard | Zero unsemantic wrappers, full accessibility tree compliance |
| Styling | Modern CSS3 | Custom variables, Flexbox, CSS Grid, hardware-accelerated transforms |
| Logic | JavaScript (ES6+ Standards) | Native modules, URLSearchParams API, Web Crypto PBKDF2-SHA256, LocalStorage with fallback |
| Typography | Google Fonts | Montserrat, Pacifico |
| Iconography | Font Awesome 6 | Vector web icons |
| Tooling | Node.js | Verification scripts and automated headless testing harness |

---

## Legal & Intellectual Property Notice

All product names, photographs, commercial logos, trademarks, and brand identity elements featured in this project are the intellectual property of **Poeme Japanese Bakery** ([poemecake.vn](https://poemecake.vn)).

This repository exists strictly for academic evaluation, code review, and educational portfolio analysis. No commercial use or unauthorized endorsement is implied.
