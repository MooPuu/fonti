(() => {
  const DEFAULT_EN = "The quick brown fox jumps over 12345";
  const DEFAULT_AR = "خطي — جمال الحروف العربية ١٢٣٤٥";

  const WEIGHT_NAMES = {
    100: "Thin",
    200: "ExtraLight",
    300: "Light",
    400: "Regular",
    500: "Medium",
    600: "SemiBold",
    700: "Bold",
    800: "ExtraBold",
    900: "Black",
  };

  let allFonts = [];
  let filteredFonts = [];
  let installedMap = {};
  let arBaseUrl = "https://raw.githubusercontent.com/mohammadgolamrabbii/Arabic-Fonts-Mega-Archive/main/";
  let activeScript = "all";
  let activeCategory = "all";
  let searchQuery = "";
  let customPreview = "";
  let previewSize = 32;
  let renderedCount = 0;
  const PAGE_SIZE = 36;

  const loadedFaces = new Set();
  let currentModalFont = null;
  let reqSeq = 0;
  const pendingReqs = new Map();

  // DOM refs
  const fontGrid = document.getElementById("fontGrid");
  const loadSentinel = document.getElementById("loadSentinel");
  const statsSubtitle = document.getElementById("statsSubtitle");
  const resultsCount = document.getElementById("resultsCount");
  const arCountEl = document.getElementById("arCount");
  const enCountEl = document.getElementById("enCount");
  const installedCountEl = document.getElementById("installedCount");
  const searchInput = document.getElementById("searchInput");
  const clearSearchBtn = document.getElementById("clearSearchBtn");
  const previewInput = document.getElementById("previewInput");
  const sizeSlider = document.getElementById("sizeSlider");
  const sizeVal = document.getElementById("sizeVal");
  const themeBtn = document.getElementById("themeBtn");
  const themeIcon = document.getElementById("themeIcon");
  const openFolderBtn = document.getElementById("openFolderBtn");

  // Modal DOM
  const modalBackdrop = document.getElementById("modalBackdrop");
  const modalTitle = document.getElementById("modalTitle");
  const modalMeta = document.getElementById("modalMeta");
  const modalCloseBtn = document.getElementById("modalCloseBtn");
  const modalInstallAllBtn = document.getElementById("modalInstallAllBtn");
  const modalDownloadAllBtn = document.getElementById("modalDownloadAllBtn");
  const modalUninstallAllBtn = document.getElementById("modalUninstallAllBtn");
  const modalVariantsList = document.getElementById("modalVariantsList");
  const toastStack = document.getElementById("toastStack");

  const hasHost = !!(window.chrome && window.chrome.webview);

  const ICON_DOWNLOAD = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`;
  const ICON_SUN = `<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>`;
  const ICON_MOON = `<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>`;

  function postHost(action, payload = {}) {
    if (!hasHost) {
      showToast("Run inside Fonti desktop app to install fonts directly.", "error");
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

      if (msg.installed) {
        installedMap = msg.installed;
        updateInstalledCounts();
      }

      if (msg.type === "progress") return;

      if (msg.reqId && pendingReqs.has(msg.reqId)) {
        const resolve = pendingReqs.get(msg.reqId);
        pendingReqs.delete(msg.reqId);
        resolve(msg);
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

  function isArabicText(str) {
    return /[\u0600-\u06FF]/.test(str);
  }

  function updateSliderTrack() {
    const min = Number(sizeSlider.min);
    const max = Number(sizeSlider.max);
    const pct = ((previewSize - min) / (max - min)) * 100;
    sizeSlider.style.background = `linear-gradient(to right, var(--slider-fill) 0%, var(--slider-fill) ${pct}%, var(--slider-track) ${pct}%, var(--slider-track) 100%)`;
  }

  function getVariantLabel(weight, style) {
    const wName = WEIGHT_NAMES[weight] || `${weight}`;
    return style === "italic" ? `${wName} Italic (${weight})` : `${wName} (${weight})`;
  }

  function encodePathSegments(relPath) {
    return String(relPath)
      .split("/")
      .map((seg) => encodeURIComponent(seg))
      .join("/");
  }

  function getVariantUrls(font, weight, style) {
    const key = `${weight}-${style}`;
    if (font.src === "ar") {
      const rel = (font.p && font.p[key]) || Object.values(font.p || {})[0] || "";
      const url = rel ? `${arBaseUrl}${encodePathSegments(rel)}` : "";
      const ext = rel.toLowerCase().endsWith(".otf") ? ".otf" : ".ttf";
      return {
        previewUrls: url ? [url] : [],
        downloadUrl: url,
        ext,
      };
    }

    if (font.src === "gh") {
      const f = (font.files && font.files[key]) || {};
      const ttfUrl = f.ttf || f.woff2 || "";
      const ext = ttfUrl.toLowerCase().endsWith(".otf") ? ".otf" : ".ttf";
      return {
        previewUrls: [f.woff2 || f.ttf].filter(Boolean),
        downloadUrl: ttfUrl,
        ext,
      };
    }

    const subsets = font.subsets || ["latin"];
    const hasAr = subsets.includes("arabic");
    const hasLat = subsets.includes("latin");
    const previewUrls = [];
    if (hasAr) {
      previewUrls.push(`https://cdn.jsdelivr.net/fontsource/fonts/${font.id}@latest/arabic-${weight}-${style}.woff2`);
    }
    if (hasLat) {
      previewUrls.push(`https://cdn.jsdelivr.net/fontsource/fonts/${font.id}@latest/latin-${weight}-${style}.woff2`);
    }
    const primarySubset = hasAr ? "arabic" : "latin";
    const downloadUrl = `https://cdn.jsdelivr.net/fontsource/fonts/${font.id}@latest/${primarySubset}-${weight}-${style}.ttf`;

    return { previewUrls, downloadUrl, ext: ".ttf" };
  }

  function getAllVariants(font) {
    const list = [];
    if (font.src === "ar" && font.p) {
      for (const key of Object.keys(font.p)) {
        const [wStr, style] = key.split("-");
        const weight = parseInt(wStr, 10) || 400;
        const urls = getVariantUrls(font, weight, style || "normal");
        if (urls.downloadUrl) {
          list.push({
            key,
            weight,
            style: style || "normal",
            label: getVariantLabel(weight, style || "normal"),
            url: urls.downloadUrl,
            extension: urls.ext,
            previewUrls: urls.previewUrls,
          });
        }
      }
      return list;
    }

    if (font.src === "gh" && font.files) {
      for (const key of Object.keys(font.files)) {
        const [wStr, style] = key.split("-");
        const weight = parseInt(wStr, 10) || 400;
        const urls = getVariantUrls(font, weight, style || "normal");
        if (urls.downloadUrl) {
          list.push({
            key,
            weight,
            style: style || "normal",
            label: getVariantLabel(weight, style || "normal"),
            url: urls.downloadUrl,
            extension: urls.ext,
            previewUrls: urls.previewUrls,
          });
        }
      }
      return list;
    }

    for (const w of font.weights || [400]) {
      for (const st of font.styles || ["normal"]) {
        const urls = getVariantUrls(font, w, st);
        list.push({
          key: `${w}-${st}`,
          weight: w,
          style: st,
          label: getVariantLabel(w, st),
          url: urls.downloadUrl,
          extension: urls.ext,
          previewUrls: urls.previewUrls,
        });
      }
    }
    return list;
  }

  async function ensurePreviewLoaded(font, weight, style) {
    const familyAlias = `fonti-${font.id}`;
    const cacheKey = `${familyAlias}:${weight}:${style}`;
    if (loadedFaces.has(cacheKey)) return familyAlias;

    const { previewUrls } = getVariantUrls(font, weight, style);
    try {
      await Promise.all(
        previewUrls.map(async (url) => {
          const face = new FontFace(familyAlias, `url(${url})`, {
            weight: String(weight),
            style,
          });
          await face.load();
          document.fonts.add(face);
        })
      );
      loadedFaces.add(cacheKey);
    } catch {
      // fallback silently if CDN hiccups
    }
    return familyAlias;
  }

  const cardObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const card = entry.target;
        cardObserver.unobserve(card);
        const fontId = card.dataset.fontId;
        const font = allFonts.find((f) => f.id === fontId);
        if (!font) continue;

        const box = card.querySelector(".preview-box");
        const w = font.defaultWeight || 400;
        ensurePreviewLoaded(font, w, "normal").then((alias) => {
          if (box) {
            box.style.fontFamily = `"${alias}", -apple-system, "Segoe UI", sans-serif`;
            box.style.fontWeight = String(w);
            box.classList.remove("loading");
          }
        });
      }
    },
    { rootMargin: "240px" }
  );

  const sentinelObserver = new IntersectionObserver(
    (entries) => {
      if (entries[0].isIntersecting && renderedCount < filteredFonts.length) {
        renderNextBatch();
      }
    },
    { rootMargin: "350px" }
  );

  function getPreviewTextForFont(font) {
    if (customPreview.trim()) return customPreview;
    if (activeScript === "ar") return DEFAULT_AR;
    if (activeScript === "en") return DEFAULT_EN;
    return font.scripts.includes("ar") && !font.scripts.includes("en")
      ? DEFAULT_AR
      : DEFAULT_EN;
  }

  function isFontInstalled(fontId) {
    return Array.isArray(installedMap[fontId]) && installedMap[fontId].length > 0;
  }

  function createFontCard(font) {
    const installed = isFontInstalled(font.id);
    const variantCount = getAllVariants(font).length;
    const text = getPreviewTextForFont(font);
    const rtl = isArabicText(text) || (activeScript === "ar" && font.scripts.includes("ar"));

    const card = document.createElement("article");
    card.className = "font-card";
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
            ${installed ? '<span class="badge installed">✓ Installed</span>' : ""}
          </div>
        </div>
      </div>

      <div class="preview-box loading ${rtl ? "rtl" : ""}" style="font-size:${previewSize}px">
        ${escapeHtml(text)}
      </div>

      <div class="card-actions">
        <button class="capsule-btn ${installed ? "installed" : "blue"} js-install">
          ${installed ? "✓ Installed" : "Install"}
        </button>
        <button class="capsule-btn neutral js-variants">Variants</button>
        <button class="glass-circle sm js-download" title="Download .ttf files to folder" aria-label="Download font">
          ${ICON_DOWNLOAD}
        </button>
      </div>
    `;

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
        if (res) {
          showToast(`Uninstalled ${font.name}`, "info");
          refreshCardState(card, font);
        }
      } else {
        const allVars = getAllVariants(font);
        const defKey = `${font.defaultWeight || 400}-normal`;
        const picked = allVars.filter((v) => v.key === defKey);
        const toInstall = picked.length ? picked : [allVars[0]];
        installBtn.textContent = "Installing...";
        const res = await postHost("installFont", {
          fontId: font.id,
          fontName: font.name,
          variants: toInstall.map((v) => ({
            key: v.key,
            label: v.label,
            url: v.url,
            extension: v.extension,
          })),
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

    card.querySelector(".js-variants").addEventListener("click", () => openVariantsModal(font));

    card.querySelector(".js-download").addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      const allVars = getAllVariants(font);
      const res = await postHost("downloadFont", {
        fontId: font.id,
        fontName: font.name,
        variants: allVars.map((v) => ({
          key: v.key,
          label: v.label,
          url: v.url,
          extension: v.extension,
        })),
      });
      btn.disabled = false;
      if (res && !res.cancelled && res.savedCount > 0) {
        showToast(`Saved ${res.savedCount} file(s) for ${font.name}`, "success");
      }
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
    for (let i = renderedCount; i < end; i++) {
      frag.appendChild(createFontCard(filteredFonts[i]));
    }
    fontGrid.appendChild(frag);
    renderedCount = end;
  }

  function applyFilters() {
    const q = searchQuery.trim().toLowerCase();
    filteredFonts = allFonts.filter((f) => {
      if (activeScript === "ar" && !f.scripts.includes("ar")) return false;
      if (activeScript === "en" && !f.scripts.includes("en")) return false;
      if (activeScript === "installed" && !isFontInstalled(f.id)) return false;
      if (activeCategory !== "all" && f.category !== activeCategory) return false;
      if (q && !f.name.toLowerCase().includes(q) && !f.id.toLowerCase().includes(q)) return false;
      return true;
    });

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
      if (!font) return;
      const box = card.querySelector(".preview-box");
      if (!box) return;
      const text = getPreviewTextForFont(font);
      const rtl = isArabicText(text) || (activeScript === "ar" && font.scripts.includes("ar"));
      box.textContent = text;
      box.style.fontSize = `${previewSize}px`;
      box.classList.toggle("rtl", rtl);
    });
  }

  function updateInstalledCounts() {
    installedCountEl.textContent = Object.keys(installedMap).length;
  }

  // Modal logic
  function openVariantsModal(font) {
    currentModalFont = font;
    const allVars = getAllVariants(font);
    const installedVars = new Set(installedMap[font.id] || []);

    modalTitle.textContent = font.name;
    modalMeta.textContent = `${font.category} • ${allVars.length} variant files • ${font.license || "SIL OFL"}`;
    modalUninstallAllBtn.classList.toggle("hidden", installedVars.size === 0);

    modalVariantsList.innerHTML = "";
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
          <button class="capsule-btn ${isInst ? "installed" : "blue"} js-v-install">
            ${isInst ? "✓ Installed" : "Install"}
          </button>
          <button class="glass-circle sm js-v-dl" title="Download this variant" aria-label="Download variant">
            ${ICON_DOWNLOAD}
          </button>
        </div>
      `;

      const prevEl = row.querySelector(".variant-preview");
      ensurePreviewLoaded(font, v.weight, v.style).then((alias) => {
        prevEl.style.fontFamily = `"${alias}", -apple-system, "Segoe UI", sans-serif`;
        prevEl.style.fontWeight = String(v.weight);
        prevEl.style.fontStyle = v.style;
      });

      const vBtn = row.querySelector(".js-v-install");
      vBtn.addEventListener("click", async () => {
        vBtn.disabled = true;
        if ((installedMap[font.id] || []).includes(v.key)) {
          await postHost("uninstallFont", { fontId: font.id, variantKey: v.key });
          showToast(`Removed ${font.name} ${v.label}`, "info");
        } else {
          const res = await postHost("installFont", {
            fontId: font.id,
            fontName: font.name,
            variants: [{ key: v.key, label: v.label, url: v.url, extension: v.extension }],
          });
          if (res && res.installedCount > 0) {
            showToast(`Installed ${font.name} ${v.label}`, "success");
          }
        }
        openVariantsModal(font);
        const card = fontGrid.querySelector(`.font-card[data-font-id="${font.id}"]`);
        if (card) refreshCardState(card, font);
      });

      row.querySelector(".js-v-dl").addEventListener("click", async () => {
        const res = await postHost("downloadFont", {
          fontId: font.id,
          fontName: font.name,
          variants: [{ key: v.key, label: v.label, url: v.url, extension: v.extension }],
        });
        if (res && !res.cancelled && res.savedCount > 0) {
          showToast(`Saved ${font.name} ${v.label}`, "success");
        }
      });

      modalVariantsList.appendChild(row);
    }

    modalBackdrop.classList.remove("hidden");
  }

  modalCloseBtn.addEventListener("click", () => modalBackdrop.classList.add("hidden"));
  modalBackdrop.addEventListener("click", (e) => {
    if (e.target === modalBackdrop) modalBackdrop.classList.add("hidden");
  });

  modalInstallAllBtn.addEventListener("click", async () => {
    if (!currentModalFont) return;
    modalInstallAllBtn.disabled = true;
    modalInstallAllBtn.textContent = "Installing all...";
    const allVars = getAllVariants(currentModalFont);
    const res = await postHost("installFont", {
      fontId: currentModalFont.id,
      fontName: currentModalFont.name,
      variants: allVars.map((v) => ({ key: v.key, label: v.label, url: v.url, extension: v.extension })),
    });
    modalInstallAllBtn.disabled = false;
    modalInstallAllBtn.textContent = "Install All Variants";
    if (res && res.installedCount > 0) {
      showToast(`Installed ${res.installedCount} variants of ${currentModalFont.name}`, "success");
      openVariantsModal(currentModalFont);
      const card = fontGrid.querySelector(`.font-card[data-font-id="${currentModalFont.id}"]`);
      if (card) refreshCardState(card, currentModalFont);
    }
  });

  modalDownloadAllBtn.addEventListener("click", async () => {
    if (!currentModalFont) return;
    const allVars = getAllVariants(currentModalFont);
    const res = await postHost("downloadFont", {
      fontId: currentModalFont.id,
      fontName: currentModalFont.name,
      variants: allVars.map((v) => ({ key: v.key, label: v.label, url: v.url, extension: v.extension })),
    });
    if (res && !res.cancelled && res.savedCount > 0) {
      showToast(`Downloaded ${res.savedCount} files for ${currentModalFont.name}`, "success");
    }
  });

  modalUninstallAllBtn.addEventListener("click", async () => {
    if (!currentModalFont) return;
    await postHost("uninstallFont", { fontId: currentModalFont.id });
    showToast(`Uninstalled ${currentModalFont.name}`, "info");
    openVariantsModal(currentModalFont);
    const card = fontGrid.querySelector(`.font-card[data-font-id="${currentModalFont.id}"]`);
    if (card) refreshCardState(card, currentModalFont);
  });

  // Tab bar clicks
  document.querySelectorAll(".tab-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-item").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeScript = btn.dataset.script;
      applyFilters();
    });
  });

  // Segmented control clicks
  document.querySelectorAll(".seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeCategory = btn.dataset.cat;
      applyFilters();
    });
  });

  let searchTimer = null;
  searchInput.addEventListener("input", () => {
    clearSearchBtn.classList.toggle("hidden", !searchInput.value);
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      searchQuery = searchInput.value;
      applyFilters();
    }, 140);
  });

  clearSearchBtn.addEventListener("click", () => {
    searchInput.value = "";
    searchQuery = "";
    clearSearchBtn.classList.add("hidden");
    applyFilters();
    searchInput.focus();
  });

  previewInput.addEventListener("input", () => {
    customPreview = previewInput.value;
    updateAllPreviewsLive();
  });

  sizeSlider.addEventListener("input", () => {
    previewSize = parseInt(sizeSlider.value, 10);
    sizeVal.textContent = `${previewSize}px`;
    updateSliderTrack();
    updateAllPreviewsLive();
  });

  themeBtn.addEventListener("click", () => {
    const html = document.documentElement;
    const next = html.getAttribute("data-theme") === "light" ? "dark" : "light";
    html.setAttribute("data-theme", next);
    themeIcon.innerHTML = next === "dark" ? ICON_SUN : ICON_MOON;
    updateSliderTrack();
  });

  openFolderBtn.addEventListener("click", () => postHost("openFontsFolder"));

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  async function init() {
    updateSliderTrack();
    try {
      const resp = await fetch("data/catalog.json");
      const catalog = await resp.json();
      if (catalog.arBase) arBaseUrl = catalog.arBase;
      allFonts = catalog.fonts || [];
      const st = catalog.stats || {};

      arCountEl.textContent = st.arFamilies || 0;
      enCountEl.textContent = st.enFamilies || 0;
      statsSubtitle.textContent = `${(st.totalFamilies || allFonts.length).toLocaleString()} FOSS Families • ${(st.totalVariants || 0).toLocaleString()} Files`;

      if (hasHost) {
        await postHost("getInstalled");
      }

      sentinelObserver.observe(loadSentinel);
      applyFilters();
    } catch (err) {
      statsSubtitle.textContent = "Failed to load catalog.json";
      showToast(`Catalog load error: ${err.message}`, "error");
    }
  }

  init();
})();
