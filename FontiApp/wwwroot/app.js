(() => {
  const F = window.FontiFeatures;

  const WEIGHT_NAMES = {
    100: "Thin", 200: "ExtraLight", 300: "Light", 400: "Regular",
    500: "Medium", 600: "SemiBold", 700: "Bold", 800: "ExtraBold", 900: "Black",
  };

  let allFonts = [];
  let filteredFonts = [];
  let installedMap = {};
  let systemFontSet = new Set();
  let historyList = [];
  let arBaseUrl = "https://raw.githubusercontent.com/mohammadgolamrabbii/Arabic-Fonts-Mega-Archive/main/";

  // Persistent user state
  let favorites = new Set(F.loadJson("fonti_favs", []));
  let collections = F.loadJson("fonti_cols", [{ name: "Branding", ids: ["cairo", "inter"] }]);
  let recentlyViewed = F.loadJson("fonti_recent", []);
  let uiLang = F.loadJson("fonti_lang", "en");

  // Active filter & playground state
  let activeScript = "all";
  let activeCategory = "all";
  let activeArStyle = "all";
  let activeSort = "az";
  let activeTemplate = "default";
  let similarTarget = null;
  let searchQuery = "";
  let customPreview = "";
  let previewSize = 32;
  let pgState = { weight: 400, lineHeight: 1.45, spacing: 0, align: "auto", textCase: "none", customColors: false, fg: "#0c0d12", bg: "#ffffff" };

  let selectedIds = new Set();
  let pairHeadingId = "cairo";
  let pairBodyId = "inter";
  let pairSlotNext = "heading";
  let renderedCount = 0;
  const PAGE_SIZE = 36;

  const loadedFaces = new Set();
  let currentModalFont = null;
  let droppedLocalFile = null;
  let latestReleaseUrl = "https://github.com/MooPuu/fonti/releases";
  let reqSeq = 0;
  const pendingReqs = new Map();

  // DOM refs
  const $ = (id) => document.getElementById(id);
  const fontGrid = $("fontGrid");
  const loadSentinel = $("loadSentinel");
  const statsSubtitle = $("statsSubtitle");
  const resultsCount = $("resultsCount");
  const arCountEl = $("arCount");
  const enCountEl = $("enCount");
  const favCountEl = $("favCount");
  const installedCountEl = $("installedCount");
  const searchInput = $("searchInput");
  const clearSearchBtn = $("clearSearchBtn");
  const previewInput = $("previewInput");
  const templateSelect = $("templateSelect");
  const sortSelect = $("sortSelect");
  const sizeSlider = $("sizeSlider");
  const sizeVal = $("sizeVal");
  const arabicStyleBar = $("arabicStyleBar");
  const playgroundBar = $("playgroundBar");
  const playgroundToggleBtn = $("playgroundToggleBtn");
  const similarBanner = $("similarBanner");
  const similarText = $("similarText");
  const batchBar = $("batchBar");
  const batchCountText = $("batchCountText");
  const toastStack = $("toastStack");

  const hasHost = !!(window.chrome && window.chrome.webview);
  const ICON_DOWNLOAD = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`;
  const ICON_SUN = `<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>`;
  const ICON_MOON = `<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>`;

  function postHost(action, payload = {}) {
    if (!hasHost) {
      showToast("Run inside Fonti desktop app for direct Windows actions.", "error");
      return Promise.resolve(null);
    }
    const reqId = `req-${++reqSeq}`;
    return new Promise((resolve) => {
      pendingReqs.set(reqId, resolve);
      window.chrome.webview.postMessage({ action, reqId, ...payload });
    });
  }

  if (hasHost) {
    window.chrome.webview.addEventListener("message", (ev) => {
      const msg = ev.data;
      if (!msg) return;
      if (msg.installed) { installedMap = msg.installed; updateCounts(); }
      if (msg.systemFonts) { systemFontSet = new Set(msg.systemFonts.map((s) => s.toLowerCase())); }
      if (msg.history) { historyList = msg.history; }
      if (msg.type === "progress") return;
      if (msg.reqId && pendingReqs.has(msg.reqId)) {
        const res = pendingReqs.get(msg.reqId);
        pendingReqs.delete(msg.reqId);
        res(msg);
      }
    });
  }

  function showToast(text, kind = "info") {
    const el = document.createElement("div");
    el.className = `toast ${kind}`;
    el.textContent = text;
    toastStack.appendChild(el);
    setTimeout(() => el.remove(), 3600);
  }

  function escapeHtml(str) {
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function isArabicText(str) { return /[\u0600-\u06FF]/.test(str); }
  function encodePathSegments(p) { return String(p).split("/").map(encodeURIComponent).join("/"); }
  function getVariantLabel(w, st) { const n = WEIGHT_NAMES[w] || `${w}`; return st === "italic" ? `${n} Italic (${w})` : `${n} (${w})`; }
  function isFontInstalled(id) { return Array.isArray(installedMap[id]) && installedMap[id].length > 0; }
  function isOnSystem(font) {
    const low = font.name.toLowerCase();
    for (const s of systemFontSet) { if (s === low || s.startsWith(low + " ")) return true; }
    return false;
  }

  function getVariantUrls(font, weight, style) {
    const key = `${weight}-${style}`;
    if (font.src === "ar") {
      const rel = (font.p && font.p[key]) || Object.values(font.p || {})[0] || "";
      const url = rel ? `${arBaseUrl}${encodePathSegments(rel)}` : "";
      const ext = rel.toLowerCase().endsWith(".otf") ? ".otf" : ".ttf";
      return { previewUrls: url ? [url] : [], downloadUrl: url, ext };
    }
    if (font.src === "gh") {
      const f = (font.files && font.files[key]) || {};
      const ttfUrl = f.ttf || f.woff2 || "";
      const ext = ttfUrl.toLowerCase().endsWith(".otf") ? ".otf" : ".ttf";
      return { previewUrls: [f.woff2 || f.ttf].filter(Boolean), downloadUrl: ttfUrl, ext };
    }
    const subsets = font.subsets || ["latin"];
    const hasAr = subsets.includes("arabic");
    const hasLat = subsets.includes("latin");
    const previewUrls = [];
    if (hasAr) previewUrls.push(`https://cdn.jsdelivr.net/fontsource/fonts/${font.id}@latest/arabic-${weight}-${style}.woff2`);
    if (hasLat) previewUrls.push(`https://cdn.jsdelivr.net/fontsource/fonts/${font.id}@latest/latin-${weight}-${style}.woff2`);
    const primarySubset = hasAr ? "arabic" : "latin";
    return {
      previewUrls,
      downloadUrl: `https://cdn.jsdelivr.net/fontsource/fonts/${font.id}@latest/${primarySubset}-${weight}-${style}.ttf`,
      ext: ".ttf",
    };
  }

  function getAllVariants(font) {
    const list = [];
    if (font.src === "ar" && font.p) {
      for (const key of Object.keys(font.p)) {
        const [wStr, st] = key.split("-");
        const w = parseInt(wStr, 10) || 400;
        const u = getVariantUrls(font, w, st || "normal");
        if (u.downloadUrl) list.push({ key, weight: w, style: st || "normal", label: getVariantLabel(w, st || "normal"), url: u.downloadUrl, extension: u.ext, previewUrls: u.previewUrls });
      }
      return list;
    }
    if (font.src === "gh" && font.files) {
      for (const key of Object.keys(font.files)) {
        const [wStr, st] = key.split("-");
        const w = parseInt(wStr, 10) || 400;
        const u = getVariantUrls(font, w, st || "normal");
        if (u.downloadUrl) list.push({ key, weight: w, style: st || "normal", label: getVariantLabel(w, st || "normal"), url: u.downloadUrl, extension: u.ext, previewUrls: u.previewUrls });
      }
      return list;
    }
    for (const w of font.weights || [400]) {
      for (const st of font.styles || ["normal"]) {
        const u = getVariantUrls(font, w, st);
        list.push({ key: `${w}-${st}`, weight: w, style: st, label: getVariantLabel(w, st), url: u.downloadUrl, extension: u.ext, previewUrls: u.previewUrls });
      }
    }
    return list;
  }

  function getDefaultVariantPayload(font) {
    const allVars = getAllVariants(font);
    const defKey = `${font.defaultWeight || 400}-normal`;
    const picked = allVars.filter((v) => v.key === defKey);
    const list = picked.length ? picked : [allVars[0]];
    return list.map((v) => ({ key: v.key, label: v.label, url: v.url, extension: v.extension }));
  }

  async function ensurePreviewLoaded(font, weight, style) {
    const alias = `fonti-${font.id}`;
    const cacheKey = `${alias}:${weight}:${style}`;
    if (loadedFaces.has(cacheKey)) return alias;
    const { previewUrls } = getVariantUrls(font, weight, style);
    try {
      await Promise.all(previewUrls.map(async (url) => {
        const face = new FontFace(alias, `url(${url})`, { weight: String(weight), style });
        await face.load();
        document.fonts.add(face);
      }));
      loadedFaces.add(cacheKey);
    } catch {}
    return alias;
  }

  function trackRecentlyViewed(font) {
    recentlyViewed = [font.id, ...recentlyViewed.filter((id) => id !== font.id)].slice(0, 40);
    F.saveJson("fonti_recent", recentlyViewed);
  }

  // Lazy load previews
  const cardObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const card = entry.target;
      cardObserver.unobserve(card);
      const font = allFonts.find((f) => f.id === card.dataset.fontId);
      if (!font) continue;
      const box = card.querySelector(".preview-box");
      const w = font.defaultWeight || 400;
      ensurePreviewLoaded(font, w, "normal").then((alias) => {
        if (box) {
          box.style.fontFamily = `"${alias}", -apple-system, "Segoe UI", sans-serif`;
          box.classList.remove("loading");
        }
      });
    }
  }, { rootMargin: "240px" });

  const sentinelObserver = new IntersectionObserver((entries) => {
    if (entries[0].isIntersecting && renderedCount < filteredFonts.length) renderNextBatch();
  }, { rootMargin: "350px" });

  function getPreviewTextForFont(font) {
    if (customPreview.trim()) return customPreview;
    const tpl = F.TEMPLATES[activeTemplate] || F.TEMPLATES.default;
    if (activeScript === "ar") return tpl.ar;
    if (activeScript === "en") return tpl.en;
    return font.scripts.includes("ar") && !font.scripts.includes("en") ? tpl.ar : tpl.en;
  }

  function applyPlaygroundStylesToBox(box, font) {
    const text = getPreviewTextForFont(font);
    const rtl = isArabicText(text) || (activeScript === "ar" && font.scripts.includes("ar"));
    box.textContent = text;
    box.style.fontSize = `${previewSize}px`;
    box.style.fontWeight = String(pgState.weight);
    box.style.lineHeight = String(pgState.lineHeight);
    box.style.letterSpacing = `${pgState.spacing}px`;
    box.style.textTransform = pgState.textCase;
    box.classList.toggle("rtl", pgState.align === "auto" ? rtl : pgState.align === "right");
    box.style.textAlign = pgState.align === "auto" ? (rtl ? "right" : "left") : pgState.align;
    box.style.justifyContent = pgState.align === "center" ? "center" : (pgState.align === "right" ? "flex-end" : "flex-start");
    if (pgState.customColors) {
      box.style.color = pgState.fg;
      box.style.background = pgState.bg;
    } else {
      box.style.color = "";
      box.style.background = "";
    }
  }

  function createFontCard(font) {
    const installed = isFontInstalled(font.id);
    const onPc = !installed && isOnSystem(font);
    const isFav = favorites.has(font.id);
    const isSel = selectedIds.has(font.id);
    const variantCount = getAllVariants(font).length;

    const card = document.createElement("article");
    card.className = `font-card ${isSel ? "selected" : ""}`;
    card.dataset.fontId = font.id;

    card.innerHTML = `
      <div class="card-head">
        <div>
          <div class="font-title">${escapeHtml(font.name)}</div>
          <div class="badges">
            <span class="badge">${escapeHtml(font.category)}</span>
            ${font.scripts.includes("ar") ? '<span class="badge ar">العربية</span>' : ""}
            ${font.scripts.includes("en") ? '<span class="badge">EN</span>' : ""}
            <span class="badge">${variantCount} ${variantCount === 1 ? "file" : "files"}</span>
            ${font.variable ? '<span class="badge ar">Var</span>' : ""}
            ${installed ? '<span class="badge installed">✓ Installed</span>' : ""}
            ${onPc ? '<span class="badge sys">On PC</span>' : ""}
          </div>
        </div>
        <div class="card-tools">
          <button class="micro-btn ${isSel ? "sel-on" : ""} js-select" title="Select for batch install/download">✓</button>
          <button class="micro-btn ${isFav ? "fav-on" : ""} js-fav" title="Favorite">${isFav ? "♥" : "♡"}</button>
          <button class="micro-btn js-pair" title="Send to Pairing Studio">Aa</button>
          <button class="micro-btn js-similar" title="Find Similar Fonts">≈</button>
        </div>
      </div>

      <div class="preview-box loading"></div>

      <div class="card-actions">
        <button class="capsule-btn ${installed ? "installed" : "blue"} js-install">
          ${installed ? "✓ Installed" : "Install"}
        </button>
        <button class="capsule-btn neutral js-variants">Inspect</button>
        <button class="glass-circle sm js-download" title="Download .ttf/.otf to folder">${ICON_DOWNLOAD}</button>
      </div>
    `;

    const box = card.querySelector(".preview-box");
    applyPlaygroundStylesToBox(box, font);

    // Select for Batch
    card.querySelector(".js-select").addEventListener("click", () => {
      if (selectedIds.has(font.id)) selectedIds.delete(font.id);
      else selectedIds.add(font.id);
      updateBatchBar();
      refreshCardState(card, font);
    });

    // Favorite toggle
    card.querySelector(".js-fav").addEventListener("click", () => {
      if (favorites.has(font.id)) favorites.delete(font.id);
      else favorites.add(font.id);
      F.saveJson("fonti_favs", [...favorites]);
      updateCounts();
      refreshCardState(card, font);
    });

    // Send to Pairing Studio
    card.querySelector(".js-pair").addEventListener("click", () => {
      if (pairSlotNext === "heading") {
        pairHeadingId = font.id;
        pairSlotNext = "body";
        showToast(`${font.name} set as Pairing Heading`, "info");
      } else {
        pairBodyId = font.id;
        pairSlotNext = "heading";
        showToast(`${font.name} set as Pairing Body`, "info");
      }
      openPairingModal();
    });

    // Similar Fonts
    card.querySelector(".js-similar").addEventListener("click", () => {
      similarTarget = font;
      similarText.textContent = `Similar to ${font.name}`;
      similarBanner.classList.remove("hidden");
      applyFilters();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    // Direct 1-click Install / Uninstall
    const installBtn = card.querySelector(".js-install");
    if (installed) {
      installBtn.addEventListener("mouseenter", () => (installBtn.textContent = "Uninstall"));
      installBtn.addEventListener("mouseleave", () => (installBtn.textContent = "✓ Installed"));
    }
    installBtn.addEventListener("click", async () => {
      installBtn.disabled = true;
      if (isFontInstalled(font.id)) {
        installBtn.textContent = "Removing...";
        const res = await postHost("uninstallFont", { fontId: font.id });
        if (res) { showToast(`Uninstalled ${font.name}`, "info"); refreshCardState(card, font); }
      } else {
        installBtn.textContent = "Installing...";
        const res = await postHost("installFont", {
          fontId: font.id, fontName: font.name, variants: getDefaultVariantPayload(font),
        });
        if (res && res.installedCount > 0) {
          showToast(`Installed ${font.name} directly to Windows`, "success");
          refreshCardState(card, font);
        } else {
          showToast(`Failed to install ${font.name}`, "error");
          installBtn.disabled = false;
          installBtn.textContent = "Install";
        }
      }
    });

    card.querySelector(".js-variants").addEventListener("click", () => openFontDetailModal(font));
    card.querySelector(".js-download").addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      const allVars = getAllVariants(font);
      const res = await postHost("downloadFont", {
        fontId: font.id, fontName: font.name,
        variants: allVars.map((v) => ({ key: v.key, label: v.label, url: v.url, extension: v.extension })),
      });
      btn.disabled = false;
      if (res && !res.cancelled && res.savedCount > 0) showToast(`Saved ${res.savedCount} file(s) for ${font.name}`, "success");
    });

    cardObserver.observe(card);
    return card;
  }

  function refreshCardState(card, font) {
    const fresh = createFontCard(font);
    card.replaceWith(fresh);
  }

  function renderNextBatch() {
    const frag = document.createDocumentFragment();
    const end = Math.min(renderedCount + PAGE_SIZE, filteredFonts.length);
    for (let i = renderedCount; i < end; i++) frag.appendChild(createFontCard(filteredFonts[i]));
    fontGrid.appendChild(frag);
    renderedCount = end;
  }

  function applyFilters() {
    arabicStyleBar.classList.toggle("hidden", activeScript !== "ar");

    if (similarTarget) {
      filteredFonts = F.findSimilarFonts(similarTarget, allFonts, 80);
    } else {
      const q = searchQuery.trim().toLowerCase();
      filteredFonts = allFonts.filter((f) => {
        if (activeScript === "ar" && !f.scripts.includes("ar")) return false;
        if (activeScript === "en" && !f.scripts.includes("en")) return false;
        if (activeScript === "favorites" && !favorites.has(f.id)) return false;
        if (activeScript === "installed" && !isFontInstalled(f.id)) return false;
        if (activeCategory !== "all" && f.category !== activeCategory) return false;
        if (activeScript === "ar" && activeArStyle !== "all" && F.detectArabicStyle(f) !== activeArStyle) return false;
        if (activeSort === "foss" && f.src === "ar") return false;
        if (q && !f.name.toLowerCase().includes(q) && !f.id.toLowerCase().includes(q)) return false;
        return true;
      });

      if (activeSort === "popular") {
        filteredFonts.sort((a, b) => (F.POPULAR_IDS.has(b.id) ? 1 : 0) - (F.POPULAR_IDS.has(a.id) ? 1 : 0) || a.name.localeCompare(b.name));
      } else if (activeSort === "variants") {
        filteredFonts.sort((a, b) => (b.weights.length * b.styles.length) - (a.weights.length * a.styles.length));
      } else {
        filteredFonts.sort((a, b) => a.name.localeCompare(b.name));
      }
    }

    resultsCount.textContent = `${filteredFonts.length.toLocaleString()} font families`;
    fontGrid.innerHTML = "";
    renderedCount = 0;
    if (filteredFonts.length === 0) {
      fontGrid.innerHTML = `<div class="glass-micro-pill" style="padding:14px 20px;">No fonts match your current filter.</div>`;
      return;
    }
    renderNextBatch();
  }

  function updateAllPreviewsLive() {
    document.querySelectorAll(".font-card").forEach((card) => {
      const font = allFonts.find((f) => f.id === card.dataset.fontId);
      const box = card.querySelector(".preview-box");
      if (font && box) applyPlaygroundStylesToBox(box, font);
    });
  }

  function updateCounts() {
    installedCountEl.textContent = Object.keys(installedMap).length;
    favCountEl.textContent = favorites.size;
  }

  function updateBatchBar() {
    batchBar.classList.toggle("hidden", selectedIds.size === 0);
    batchCountText.textContent = `${selectedIds.size} selected`;
  }

  // =========================================================================
  // 1. Font Detail Modal (Variants + Variable Axes + Glyphs + CSS & PNG)
  // =========================================================================
  function openFontDetailModal(font) {
    currentModalFont = font;
    trackRecentlyViewed(font);
    const allVars = getAllVariants(font);
    const installedVars = new Set(installedMap[font.id] || []);

    $("modalTitle").textContent = font.name;
    $("modalMeta").textContent = `${font.category} • ${allVars.length} variant files • ${font.license || "SIL OFL"}`;
    $("modalUninstallAllBtn").classList.toggle("hidden", installedVars.size === 0);

    // Reset to first tab
    switchModalTab("variants");

    // Variable Axes (Feature 10)
    const varBox = $("variableAxesBox");
    varBox.classList.toggle("hidden", !font.variable);
    if (font.variable) {
      const varPrev = $("varAxisPreview");
      varPrev.textContent = getPreviewTextForFont(font);
      ensurePreviewLoaded(font, font.defaultWeight || 400, "normal").then((alias) => {
        varPrev.style.fontFamily = `"${alias}", sans-serif`;
      });
    }

    // Variants list
    const listEl = $("modalVariantsList");
    listEl.innerHTML = "";
    const sampleText = getPreviewTextForFont(font);
    const rtl = isArabicText(sampleText) || (font.scripts.includes("ar") && !font.scripts.includes("en"));

    for (const v of allVars) {
      const isInst = installedVars.has(v.key);
      const row = document.createElement("div");
      row.className = "variant-row";
      row.innerHTML = `
        <div class="variant-info">
          <div class="variant-label">${escapeHtml(v.label)}</div>
          <div class="variant-preview ${rtl ? "rtl" : ""}">${escapeHtml(sampleText)}</div>
        </div>
        <div class="variant-actions">
          <button class="capsule-btn sm ${isInst ? "installed" : "blue"} js-v-install">${isInst ? "✓ Installed" : "Install"}</button>
          <button class="glass-circle sm js-v-dl" title="Download this variant">${ICON_DOWNLOAD}</button>
        </div>
      `;
      const prevEl = row.querySelector(".variant-preview");
      ensurePreviewLoaded(font, v.weight, v.style).then((alias) => {
        prevEl.style.fontFamily = `"${alias}", sans-serif`;
        prevEl.style.fontWeight = String(v.weight);
        prevEl.style.fontStyle = v.style;
      });
      row.querySelector(".js-v-install").addEventListener("click", async (e) => {
        e.currentTarget.disabled = true;
        if ((installedMap[font.id] || []).includes(v.key)) {
          await postHost("uninstallFont", { fontId: font.id, variantKey: v.key });
          showToast(`Removed ${font.name} ${v.label}`, "info");
        } else {
          const res = await postHost("installFont", { fontId: font.id, fontName: font.name, variants: [{ key: v.key, label: v.label, url: v.url, extension: v.extension }] });
          if (res && res.installedCount > 0) showToast(`Installed ${font.name} ${v.label}`, "success");
        }
        openFontDetailModal(font);
        const card = fontGrid.querySelector(`.font-card[data-font-id="${font.id}"]`);
        if (card) refreshCardState(card, font);
      });
      row.querySelector(".js-v-dl").addEventListener("click", async () => {
        const res = await postHost("downloadFont", { fontId: font.id, fontName: font.name, variants: [{ key: v.key, label: v.label, url: v.url, extension: v.extension }] });
        if (res && !res.cancelled && res.savedCount > 0) showToast(`Saved ${font.name} ${v.label}`, "success");
      });
      listEl.appendChild(row);
    }

    // Glyphs & Tashkeel (Feature 3)
    const tashEl = $("tashkeelPreview");
    const glyphGrid = $("glyphGrid");
    glyphGrid.innerHTML = "";
    const glyphs = font.scripts.includes("ar") ? [...F.ARABIC_GLYPHS, ...F.LATIN_GLYPHS.slice(0, 26)] : F.LATIN_GLYPHS;
    ensurePreviewLoaded(font, font.defaultWeight || 400, "normal").then((alias) => {
      tashEl.style.fontFamily = `"${alias}", sans-serif`;
      for (const ch of glyphs) {
        const cell = document.createElement("div");
        cell.className = "glyph-cell";
        cell.style.fontFamily = `"${alias}", sans-serif`;
        cell.textContent = ch;
        cell.title = `Click to copy "${ch}"`;
        cell.addEventListener("click", () => {
          navigator.clipboard?.writeText(ch);
          showToast(`Copied glyph "${ch}"`, "info");
        });
        glyphGrid.appendChild(cell);
      }
      // CSS & PNG Export (Features 7 & 11)
      const primaryUrl = allVars[0]?.previewUrls?.[0] || allVars[0]?.url || "";
      $("cssSnippetBox").textContent = F.buildCssSnippet(font, primaryUrl);
      $("pngTextInput").value = sampleText;
      redrawPngCanvas();
    });

    $("modalBackdrop").classList.remove("hidden");
  }

  function switchModalTab(tabName) {
    document.querySelectorAll(".modal-tab").forEach((b) => b.classList.toggle("active", b.dataset.mtab === tabName));
    ["variants", "glyphs", "export"].forEach((t) => $(`mtab-${t}`).classList.toggle("hidden", t !== tabName));
    if (tabName === "export") redrawPngCanvas();
  }

  function redrawPngCanvas() {
    if (!currentModalFont) return;
    const text = $("pngTextInput").value || currentModalFont.name;
    F.renderTransparentPng($("pngCanvas"), {
      text,
      fontFamily: `fonti-${currentModalFont.id}`,
      fontSize: Number($("pngFontSize").value),
      weight: currentModalFont.defaultWeight || 400,
      color1: $("pngColor1").value,
      color2: $("pngColor2").value,
      useGrad: $("pngUseGrad").checked,
      rtl: isArabicText(text),
    });
  }

  // Variable Axis live update
  function updateVariableAxisPreview() {
    const w = $("axisWght").value, wd = $("axisWdth").value, sl = $("axisSlnt").value;
    $("axisWghtVal").textContent = w;
    $("axisWdthVal").textContent = `${wd}%`;
    $("axisSlntVal").textContent = sl;
    const prev = $("varAxisPreview");
    prev.style.fontWeight = w;
    prev.style.fontVariationSettings = `"wght" ${w}, "wdth" ${wd}, "slnt" ${sl}`;
  }
  ["axisWght", "axisWdth", "axisSlnt"].forEach((id) => $(id).addEventListener("input", updateVariableAxisPreview));
  ["pngTextInput", "pngColor1", "pngColor2", "pngUseGrad", "pngFontSize"].forEach((id) => $(id).addEventListener("input", redrawPngCanvas));

  $("copyCssBtn").addEventListener("click", () => {
    navigator.clipboard?.writeText($("cssSnippetBox").textContent);
    showToast("CSS snippet copied to clipboard!", "success");
  });

  $("savePngBtn").addEventListener("click", async () => {
    if (!currentModalFont) return;
    redrawPngCanvas();
    const dataUrl = $("pngCanvas").toDataURL("image/png");
    const res = await postHost("savePng", { fileName: `${currentModalFont.id}-preview.png`, dataUrl });
    if (res && !res.cancelled) showToast("Transparent PNG saved!", "success");
  });

  $("modalPinOfflineBtn").addEventListener("click", async () => {
    if (!currentModalFont) return;
    const res = await postHost("pinOffline", { items: [{ fontId: currentModalFont.id, variants: getDefaultVariantPayload(currentModalFont) }] });
    if (res) showToast(`Pinned ${currentModalFont.name} for offline use`, "success");
  });

  $("modalInstallAllBtn").addEventListener("click", async () => {
    if (!currentModalFont) return;
    const btn = $("modalInstallAllBtn");
    btn.disabled = true; btn.textContent = "Installing...";
    const allVars = getAllVariants(currentModalFont);
    const res = await postHost("installFont", { fontId: currentModalFont.id, fontName: currentModalFont.name, variants: allVars.map((v) => ({ key: v.key, label: v.label, url: v.url, extension: v.extension })) });
    btn.disabled = false; btn.textContent = "Install All Variants";
    if (res && res.installedCount > 0) {
      showToast(`Installed ${res.installedCount} variants of ${currentModalFont.name}`, "success");
      openFontDetailModal(currentModalFont);
      const card = fontGrid.querySelector(`.font-card[data-font-id="${currentModalFont.id}"]`);
      if (card) refreshCardState(card, currentModalFont);
    }
  });

  $("modalDownloadAllBtn").addEventListener("click", async () => {
    if (!currentModalFont) return;
    const allVars = getAllVariants(currentModalFont);
    const res = await postHost("downloadFont", { fontId: currentModalFont.id, fontName: currentModalFont.name, variants: allVars.map((v) => ({ key: v.key, label: v.label, url: v.url, extension: v.extension })) });
    if (res && !res.cancelled && res.savedCount > 0) showToast(`Saved ${res.savedCount} files`, "success");
  });

  $("modalUninstallAllBtn").addEventListener("click", async () => {
    if (!currentModalFont) return;
    await postHost("uninstallFont", { fontId: currentModalFont.id });
    showToast(`Uninstalled ${currentModalFont.name}`, "info");
    openFontDetailModal(currentModalFont);
    const card = fontGrid.querySelector(`.font-card[data-font-id="${currentModalFont.id}"]`);
    if (card) refreshCardState(card, currentModalFont);
  });

  // =========================================================================
  // 2. Font Pairing Studio (Feature 1)
  // =========================================================================
  function openPairingModal() {
    const hFont = allFonts.find((f) => f.id === pairHeadingId) || allFonts[0];
    const bFont = allFonts.find((f) => f.id === pairBodyId) || allFonts[1] || allFonts[0];
    if (!hFont || !bFont) return;
    $("pairHeadingName").textContent = hFont.name;
    $("pairBodyName").textContent = bFont.name;
    ensurePreviewLoaded(hFont, hFont.defaultWeight || 700, "normal").then((a) => ($("pairHeadingEdit").style.fontFamily = `"${a}", sans-serif`));
    ensurePreviewLoaded(bFont, bFont.defaultWeight || 400, "normal").then((a) => ($("pairBodyEdit").style.fontFamily = `"${a}", sans-serif`));
    $("pairingBackdrop").classList.remove("hidden");
  }

  $("pairingBtn").addEventListener("click", openPairingModal);
  $("pairSwapBtn").addEventListener("click", () => { [pairHeadingId, pairBodyId] = [pairBodyId, pairHeadingId]; openPairingModal(); });
  $("pairPresetArBtn").addEventListener("click", () => { pairHeadingId = "cairo"; pairBodyId = "tajawal"; openPairingModal(); });
  $("pairPresetBiBtn").addEventListener("click", () => { pairHeadingId = "cairo"; pairBodyId = "inter"; openPairingModal(); });
  $("pairInstallBothBtn").addEventListener("click", async () => {
    const items = [pairHeadingId, pairBodyId].map((id) => allFonts.find((f) => f.id === id)).filter(Boolean)
      .map((f) => ({ fontId: f.id, fontName: f.name, variants: getDefaultVariantPayload(f) }));
    const res = await postHost("installBatch", { items });
    if (res && res.installedCount > 0) showToast(`Installed both paired fonts!`, "success");
  });

  // =========================================================================
  // 3. Collections Modal (Feature 2)
  // =========================================================================
  function renderCollectionsModal() {
    const list = $("collectionsList");
    list.innerHTML = "";
    for (let i = 0; i < collections.length; i++) {
      const col = collections[i];
      const row = document.createElement("div");
      row.className = "variant-row";
      row.innerHTML = `
        <div class="variant-info">
          <div style="font-weight:700">${escapeHtml(col.name)}</div>
          <div class="subtitle">${col.ids.length} font(s)</div>
        </div>
        <div class="variant-actions">
          <button class="capsule-btn blue sm js-col-inst">Install Pack</button>
          <button class="capsule-btn neutral sm js-col-pin">Pin Offline</button>
          <button class="glass-circle sm js-col-del" title="Delete collection">✕</button>
        </div>
      `;
      row.querySelector(".js-col-inst").addEventListener("click", async () => {
        const items = col.ids.map((id) => allFonts.find((f) => f.id === id)).filter(Boolean)
          .map((f) => ({ fontId: f.id, fontName: f.name, variants: getDefaultVariantPayload(f) }));
        if (!items.length) return showToast("Collection is empty", "info");
        const res = await postHost("installBatch", { items });
        if (res) showToast(`Installed ${res.installedCount} font(s) from ${col.name}`, "success");
      });
      row.querySelector(".js-col-pin").addEventListener("click", async () => {
        const items = col.ids.map((id) => allFonts.find((f) => f.id === id)).filter(Boolean)
          .map((f) => ({ fontId: f.id, variants: getDefaultVariantPayload(f) }));
        const res = await postHost("pinOffline", { items });
        if (res) showToast(`Pinned ${res.pinnedCount} font(s) offline`, "success");
      });
      row.querySelector(".js-col-del").addEventListener("click", () => {
        collections.splice(i, 1);
        F.saveJson("fonti_cols", collections);
        renderCollectionsModal();
      });
      list.appendChild(row);
    }
    $("collectionsBackdrop").classList.remove("hidden");
  }

  $("collectionsBtn").addEventListener("click", renderCollectionsModal);
  $("createColBtn").addEventListener("click", () => {
    const name = $("newColName").value.trim();
    if (!name) return;
    collections.push({ name, ids: [...selectedIds] });
    $("newColName").value = "";
    F.saveJson("fonti_cols", collections);
    renderCollectionsModal();
    showToast(`Created collection "${name}"`, "success");
  });

  // Batch bar actions (Feature 5)
  $("batchInstallBtn").addEventListener("click", async () => {
    const items = [...selectedIds].map((id) => allFonts.find((f) => f.id === id)).filter(Boolean)
      .map((f) => ({ fontId: f.id, fontName: f.name, variants: getDefaultVariantPayload(f) }));
    const res = await postHost("installBatch", { items });
    if (res) { showToast(`Installed ${res.installedCount} font(s) to Windows!`, "success"); selectedIds.clear(); updateBatchBar(); applyFilters(); }
  });
  $("batchDownloadBtn").addEventListener("click", async () => {
    const items = [...selectedIds].map((id) => allFonts.find((f) => f.id === id)).filter(Boolean)
      .map((f) => ({ fontId: f.id, fontName: f.name, variants: getDefaultVariantPayload(f) }));
    const res = await postHost("downloadBatch", { items });
    if (res && !res.cancelled) showToast(`Saved ${res.savedCount} font file(s)!`, "success");
  });
  $("batchAddColBtn").addEventListener("click", () => {
    if (!collections.length) collections.push({ name: "My Pack", ids: [] });
    const col = collections[0];
    col.ids = [...new Set([...col.ids, ...selectedIds])];
    F.saveJson("fonti_cols", collections);
    showToast(`Added ${selectedIds.size} font(s) to "${col.name}"`, "success");
  });
  $("batchClearBtn").addEventListener("click", () => { selectedIds.clear(); updateBatchBar(); applyFilters(); });

  // =========================================================================
  // 4. Settings, History, Backup, Cache & Updates (Features 14, 15, 16, 18)
  // =========================================================================
  async function openSettingsModal() {
    // History
    const hList = $("historyList");
    hList.innerHTML = historyList.length ? "" : `<p class="subtitle">No install/uninstall history yet.</p>`;
    for (const h of historyList) {
      const row = document.createElement("div");
      row.className = "variant-row";
      row.innerHTML = `<div><strong>${escapeHtml(h.fontName)}</strong><div class="subtitle">${escapeHtml(h.action)} • ${h.count} file(s) • ${escapeHtml(h.timestamp)}</div></div>`;
      hList.appendChild(row);
    }

    // Recently viewed
    const rList = $("recentList");
    rList.innerHTML = recentlyViewed.length ? "" : `<p class="subtitle">No recently inspected fonts yet.</p>`;
    for (const id of recentlyViewed) {
      const f = allFonts.find((x) => x.id === id);
      if (!f) continue;
      const row = document.createElement("div");
      row.className = "variant-row";
      row.innerHTML = `<div><strong>${escapeHtml(f.name)}</strong><div class="subtitle">${f.category}</div></div><button class="capsule-btn neutral sm">Open</button>`;
      row.querySelector("button").addEventListener("click", () => { $("settingsBackdrop").classList.add("hidden"); openFontDetailModal(f); });
      rList.appendChild(row);
    }

    const cacheInfo = await postHost("getCacheInfo");
    if (cacheInfo) {
      const mb = (cacheInfo.totalBytes / (1024 * 1024)).toFixed(2);
      $("cacheStatsText").textContent = `Cache usage: ${mb} MB • ${cacheInfo.offlineFiles} pinned offline font file(s).`;
    }
    $("settingsBackdrop").classList.remove("hidden");
  }

  $("settingsBtn").addEventListener("click", openSettingsModal);
  document.querySelectorAll(".set-tab").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".set-tab").forEach((x) => x.classList.toggle("active", x === b));
    ["history", "recent", "backup", "updates"].forEach((s) => $(`stab-${s}`).classList.toggle("hidden", s !== b.dataset.stab));
  }));

  $("exportBackupBtn").addEventListener("click", async () => {
    const payload = { app: "Fonti - خطي", version: "2.0.0", exportedAt: new Date().toISOString(), installedIds: Object.keys(installedMap), favorites: [...favorites], collections };
    const res = await postHost("exportBackup", { backupJson: JSON.stringify(payload, null, 2) });
    if (res && !res.cancelled) showToast("Backup exported to fonti-backup.json!", "success");
  });

  $("importBackupBtn").addEventListener("click", async () => {
    const res = await postHost("importBackup");
    if (!res || res.cancelled || !res.backupJson) return;
    try {
      const data = JSON.parse(res.backupJson);
      if (Array.isArray(data.favorites)) { favorites = new Set([...favorites, ...data.favorites]); F.saveJson("fonti_favs", [...favorites]); }
      if (Array.isArray(data.collections)) { collections = data.collections; F.saveJson("fonti_cols", collections); }
      updateCounts();
      if (Array.isArray(data.installedIds) && data.installedIds.length) {
        const items = data.installedIds.map((id) => allFonts.find((f) => f.id === id)).filter(Boolean)
          .map((f) => ({ fontId: f.id, fontName: f.name, variants: getDefaultVariantPayload(f) }));
        if (items.length) {
          showToast(`Restoring ${items.length} fonts...`, "info");
          const bRes = await postHost("installBatch", { items });
          if (bRes) showToast(`Restored ${bRes.installedCount} font(s) + favorites!`, "success");
        }
      } else {
        showToast("Restored favorites & collections!", "success");
      }
      applyFilters();
    } catch { showToast("Invalid backup JSON file", "error"); }
  });

  $("clearCacheBtn").addEventListener("click", async () => {
    const res = await postHost("clearCache");
    if (res) {
      $("cacheStatsText").textContent = `Cache cleared! Remaining: ${(res.totalBytes / (1024 * 1024)).toFixed(2)} MB`;
      showToast("Offline cache cleared", "info");
    }
  });

  $("checkUpdatesBtn").addEventListener("click", async () => {
    $("updateStatusText").textContent = "Checking GitHub Releases...";
    const res = await postHost("checkUpdates");
    if (!res) return;
    latestReleaseUrl = res.releaseUrl || latestReleaseUrl;
    if (res.hasUpdate) {
      $("updateStatusText").textContent = `Update available: ${res.latestTag} (you have v${res.currentVersion})`;
      $("openReleaseBtn").classList.remove("hidden");
    } else {
      $("updateStatusText").textContent = `You're up to date! (v${res.currentVersion} • Latest: ${res.latestTag})`;
    }
  });
  $("openReleaseBtn").addEventListener("click", () => postHost("openUrl", { url: latestReleaseUrl }));

  // =========================================================================
  // 5. Drag & Drop Local Font Preview & Install (Feature 8)
  // =========================================================================
  let dragDepth = 0;
  window.addEventListener("dragenter", (e) => { e.preventDefault(); dragDepth++; $("dropOverlay").classList.remove("hidden"); });
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("dragleave", () => { dragDepth = Math.max(0, dragDepth - 1); if (dragDepth === 0) $("dropOverlay").classList.add("hidden"); });
  window.addEventListener("drop", async (e) => {
    e.preventDefault(); dragDepth = 0; $("dropOverlay").classList.add("hidden");
    const file = e.dataTransfer?.files?.[0];
    if (!file || !/\.(ttf|otf|woff2)$/i.test(file.name)) return showToast("Drop a .ttf, .otf, or .woff2 font file", "error");
    const buf = await file.arrayBuffer();
    const face = new FontFace("fonti-local-drop", buf);
    await face.load();
    document.fonts.add(face);
    const bytes = new Uint8Array(buf);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    droppedLocalFile = { fileName: file.name, base64: btoa(bin) };
    $("localFontTitle").textContent = file.name;
    $("localFontMeta").textContent = `${(file.size / 1024).toFixed(1)} KB • Ready to install directly to Windows`;
    $("localFontPreview").style.fontFamily = '"fonti-local-drop", sans-serif';
    $("localFontBackdrop").classList.remove("hidden");
  });

  $("localFontInstallBtn").addEventListener("click", async () => {
    if (!droppedLocalFile) return;
    const res = await postHost("installLocalFont", droppedLocalFile);
    if (res && res.ok) { showToast(res.message, "success"); $("localFontBackdrop").classList.add("hidden"); }
    else showToast(res?.message || "Install failed", "error");
  });

  // =========================================================================
  // 6. Ctrl+K Command Palette (Feature 17)
  // =========================================================================
  function openCmdPalette() {
    $("cmdInput").value = "";
    renderCmdResults("");
    $("cmdBackdrop").classList.remove("hidden");
    $("cmdInput").focus();
  }

  function renderCmdResults(q) {
    const resEl = $("cmdResults");
    resEl.innerHTML = "";
    const low = q.trim().toLowerCase();
    const commands = [
      { label: "Toggle Light / Dark Liquid Glass", tag: "Command", run: () => $("themeBtn").click() },
      { label: "Switch UI Language (English / العربية)", tag: "Command", run: () => $("langBtn").click() },
      { label: "Open Font Pairing Studio", tag: "Command", run: openPairingModal },
      { label: "Open Collections & Packs", tag: "Command", run: renderCollectionsModal },
      { label: "Open History, Backup & Cache", tag: "Command", run: openSettingsModal },
      { label: "Toggle Typography Playground & WCAG", tag: "Command", run: () => playgroundToggleBtn.click() },
    ].filter((c) => !low || c.label.toLowerCase().includes(low));

    for (const c of commands) {
      const row = document.createElement("div");
      row.className = "cmd-row";
      row.innerHTML = `<span>${c.label}</span><span class="badge">${c.tag}</span>`;
      row.addEventListener("click", () => { $("cmdBackdrop").classList.add("hidden"); c.run(); });
      resEl.appendChild(row);
    }

    const fontHits = (low ? allFonts.filter((f) => f.name.toLowerCase().includes(low)) : allFonts.filter((f) => F.POPULAR_IDS.has(f.id))).slice(0, 12);
    for (const f of fontHits) {
      const row = document.createElement("div");
      row.className = "cmd-row";
      row.innerHTML = `<span>${escapeHtml(f.name)}</span><span class="badge ar">${f.scripts.join(" / ").toUpperCase()}</span>`;
      row.addEventListener("click", () => { $("cmdBackdrop").classList.add("hidden"); openFontDetailModal(f); });
      resEl.appendChild(row);
    }
  }

  $("cmdBtn").addEventListener("click", openCmdPalette);
  $("cmdInput").addEventListener("input", (e) => renderCmdResults(e.target.value));
  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openCmdPalette(); }
    if (e.key === "Escape") document.querySelectorAll(".modal-backdrop").forEach((m) => m.classList.add("hidden"));
  });

  // =========================================================================
  // 7. Playground, WCAG Contrast, Language i18n & General Controls
  // =========================================================================
  function updateContrastBadge() {
    const c = F.calcContrast(pgState.fg, pgState.bg);
    const badge = $("wcagBadge");
    badge.textContent = `${c.level} • ${c.ratio}:1`;
    badge.className = `wcag-badge ${c.pass ? "pass" : "fail"}`;
  }

  playgroundToggleBtn.addEventListener("click", () => {
    const hidden = playgroundBar.classList.toggle("hidden");
    playgroundToggleBtn.classList.toggle("active", !hidden);
  });

  $("pgWeight").addEventListener("input", (e) => { pgState.weight = Number(e.target.value); $("pgWeightVal").textContent = pgState.weight; updateAllPreviewsLive(); });
  $("pgLineHeight").addEventListener("input", (e) => { pgState.lineHeight = Number(e.target.value); $("pgLineVal").textContent = pgState.lineHeight.toFixed(2); updateAllPreviewsLive(); });
  $("pgSpacing").addEventListener("input", (e) => { pgState.spacing = Number(e.target.value); $("pgSpacingVal").textContent = `${pgState.spacing}px`; updateAllPreviewsLive(); });
  document.querySelectorAll(".pg-chip[data-align]").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".pg-chip[data-align]").forEach((x) => x.classList.remove("active"));
    b.classList.add("active"); pgState.align = b.dataset.align; updateAllPreviewsLive();
  }));
  document.querySelectorAll(".pg-case").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".pg-case").forEach((x) => x.classList.remove("active"));
    b.classList.add("active"); pgState.textCase = b.dataset.case; updateAllPreviewsLive();
  }));
  $("pgTextColor").addEventListener("input", (e) => { pgState.fg = e.target.value; pgState.customColors = true; updateContrastBadge(); updateAllPreviewsLive(); });
  $("pgBgColor").addEventListener("input", (e) => { pgState.bg = e.target.value; pgState.customColors = true; updateContrastBadge(); updateAllPreviewsLive(); });
  $("pgResetBtn").addEventListener("click", () => {
    pgState = { weight: 400, lineHeight: 1.45, spacing: 0, align: "auto", textCase: "none", customColors: false, fg: "#0c0d12", bg: "#ffffff" };
    $("pgWeight").value = 400; $("pgWeightVal").textContent = "400";
    $("pgLineHeight").value = 1.45; $("pgLineVal").textContent = "1.45";
    $("pgSpacing").value = 0; $("pgSpacingVal").textContent = "0px";
    updateContrastBadge(); updateAllPreviewsLive();
  });

  function applyLanguage(lang) {
    uiLang = lang;
    F.saveJson("fonti_lang", lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    $("langBtn").textContent = lang === "ar" ? "EN" : "ع";
    const dict = F.I18N[lang] || F.I18N.en;
    document.querySelectorAll("[data-i18n]").forEach((el) => { if (dict[el.dataset.i18n]) el.textContent = dict[el.dataset.i18n]; });
    searchInput.placeholder = dict.searchPlaceholder;
    previewInput.placeholder = dict.previewPlaceholder;
  }

  $("langBtn").addEventListener("click", () => applyLanguage(uiLang === "en" ? "ar" : "en"));

  // Close buttons & backdrop clicks
  [["modalCloseBtn", "modalBackdrop"], ["pairingCloseBtn", "pairingBackdrop"], ["collectionsCloseBtn", "collectionsBackdrop"],
   ["settingsCloseBtn", "settingsBackdrop"], ["localFontCloseBtn", "localFontBackdrop"]].forEach(([btnId, bgId]) => {
    $(btnId).addEventListener("click", () => $(bgId).classList.add("hidden"));
    $(bgId).addEventListener("click", (e) => { if (e.target === $(bgId)) $(bgId).classList.add("hidden"); });
  });
  $("cmdBackdrop").addEventListener("click", (e) => { if (e.target === $("cmdBackdrop")) $("cmdBackdrop").classList.add("hidden"); });

  document.querySelectorAll(".modal-tab").forEach((b) => b.addEventListener("click", () => switchModalTab(b.dataset.mtab)));
  document.querySelectorAll(".tab-item").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".tab-item").forEach((x) => x.classList.remove("active"));
    b.classList.add("active"); activeScript = b.dataset.script; similarTarget = null; similarBanner.classList.add("hidden"); applyFilters();
  }));
  document.querySelectorAll(".seg-btn").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".seg-btn").forEach((x) => x.classList.remove("active"));
    b.classList.add("active"); activeCategory = b.dataset.cat; applyFilters();
  }));
  document.querySelectorAll(".ar-style-btn").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".ar-style-btn").forEach((x) => x.classList.remove("active"));
    b.classList.add("active"); activeArStyle = b.dataset.arstyle; applyFilters();
  }));

  $("clearSimilarBtn").addEventListener("click", () => { similarTarget = null; similarBanner.classList.add("hidden"); applyFilters(); });

  let searchTimer = null;
  searchInput.addEventListener("input", () => {
    clearSearchBtn.classList.toggle("hidden", !searchInput.value);
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { searchQuery = searchInput.value; similarTarget = null; similarBanner.classList.add("hidden"); applyFilters(); }, 140);
  });
  clearSearchBtn.addEventListener("click", () => { searchInput.value = ""; searchQuery = ""; clearSearchBtn.classList.add("hidden"); applyFilters(); });
  previewInput.addEventListener("input", () => { customPreview = previewInput.value; updateAllPreviewsLive(); });
  templateSelect.addEventListener("change", () => { activeTemplate = templateSelect.value; customPreview = ""; previewInput.value = ""; updateAllPreviewsLive(); });
  sortSelect.addEventListener("change", () => { activeSort = sortSelect.value; applyFilters(); });

  function updateSliderTrack() {
    const pct = ((previewSize - 18) / (64 - 18)) * 100;
    sizeSlider.style.background = `linear-gradient(to right, var(--slider-fill) 0%, var(--slider-fill) ${pct}%, var(--slider-track) ${pct}%, var(--slider-track) 100%)`;
  }
  sizeSlider.addEventListener("input", () => { previewSize = parseInt(sizeSlider.value, 10); sizeVal.textContent = `${previewSize}px`; updateSliderTrack(); updateAllPreviewsLive(); });

  $("themeBtn").addEventListener("click", () => {
    const html = document.documentElement;
    const next = html.getAttribute("data-theme") === "light" ? "dark" : "light";
    html.setAttribute("data-theme", next);
    $("themeIcon").innerHTML = next === "dark" ? ICON_SUN : ICON_MOON;
    updateSliderTrack();
  });
  $("openFolderBtn").addEventListener("click", () => postHost("openFontsFolder"));

  async function init() {
    updateSliderTrack();
    updateContrastBadge();
    applyLanguage(uiLang);
    try {
      const resp = await fetch("data/catalog.json");
      const catalog = await resp.json();
      if (catalog.arBase) arBaseUrl = catalog.arBase;
      allFonts = catalog.fonts || [];
      const st = catalog.stats || {};
      arCountEl.textContent = st.arFamilies || 0;
      enCountEl.textContent = st.enFamilies || 0;
      statsSubtitle.textContent = `${(st.totalFamilies || allFonts.length).toLocaleString()} Families • ${(st.totalVariants || 0).toLocaleString()} Files`;
      updateCounts();
      if (hasHost) await postHost("getInstalled");
      sentinelObserver.observe(loadSentinel);
      applyFilters();
    } catch (err) {
      statsSubtitle.textContent = "Failed to load catalog.json";
      showToast(`Catalog load error: ${err.message}`, "error");
    }
  }

  init();
})();
