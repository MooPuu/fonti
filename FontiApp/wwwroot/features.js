// Fonti - خطي v2.0.0 | Modular Features Engine
window.FontiFeatures = (() => {
  const I18N = {
    en: {
      tabAll: "All",
      tabEn: "English",
      tabFav: "Favorites",
      tabInst: "Installed",
      catAll: "All",
      dropTitle: "Drop .TTF / .OTF / .WOFF2 Font File",
      dropSub: "Preview immediately and install directly to Windows in 1 click",
      searchPlaceholder: "Search 4,000+ Arabic & English fonts... (Ctrl+K)",
      previewPlaceholder: "Type custom preview text...",
    },
    ar: {
      tabAll: "الكل",
      tabEn: "إنجليزي",
      tabFav: "المفضلة",
      tabInst: "المثبتة",
      catAll: "الكل",
      dropTitle: "أسقط ملف الخط (.TTF / .OTF / .WOFF2)",
      dropSub: "عاين الخط فوراً وثبته مباشرة على ويندوز بضغطة واحدة",
      searchPlaceholder: "ابحث في أكثر من ٤٠٠٠ خط عربي وإنجليزي... (Ctrl+K)",
      previewPlaceholder: "اكتب نص المعاينة المخصص هنا...",
    },
  };

  const TEMPLATES = {
    default: {
      en: "The quick brown fox jumps over 12345",
      ar: "خطي — جمال الحروف العربية ١٢٣٤٥",
    },
    headline: {
      en: "Design Boldly. Ship Faster.",
      ar: "صمّم بإبداع وانطلق بثقة",
    },
    paragraph: {
      en: "Good typography makes reading effortless, clear, and enjoyable across every screen and print layout.",
      ar: "الخط الجيد يجعل القراءة سهلة وممتعة وواضحة على جميع الشاشات والمطبوعات العربية الحديثة.",
    },
    poster: {
      en: "FUTURE STUDIO 2026",
      ar: "مهرجان الخط العربي ٢٠٢٦",
    },
    button: {
      en: "Get Started Now →",
      ar: "ابدأ التجربة مجاناً ←",
    },
    quran: {
      en: "In the name of God, the Most Gracious — 0123456789",
      ar: "بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ • ٠١٢٣٤٥٦٧٨٩",
    },
    code: {
      en: "const fonti = { ar: 2000, en: 2106, foss: true };",
      ar: "const خطي = { عربي: 2000, إنجليزي: 2106 };",
    },
  };

  const POPULAR_IDS = new Set([
    "cairo", "tajawal", "vazirmatn", "ibm-plex-sans-arabic", "amiri", "rubik",
    "readex-pro", "noto-sans-arabic", "noto-kufi-arabic", "noto-naskh-arabic",
    "changa", "reem-kufi", "aref-ruqaa", "scheherazade-new", "almarai", "el-messiri",
    "inter", "roboto", "poppins", "montserrat", "open-sans", "lato", "plus-jakarta-sans",
    "playfair-display", "jetbrains-mono", "fira-code", "dm-sans", "space-grotesk",
    "outfit", "manrope", "sora", "work-sans", "raleway", "nunito", "merriweather",
  ]);

  const ARABIC_GLYPHS = [
    "ا","أ","إ","آ","ب","ت","ث","ج","ح","خ","د","ذ","ر","ز","س","ش","ص","ض",
    "ط","ظ","ع","غ","ف","ق","ك","ل","م","ن","ه","و","ي","ى","ة","ئ","ؤ","ء",
    "لا","لأ","٠","١","٢","٣","٤","٥","٦","٧","٨","٩","؟","،","؛","«","»",
  ];

  const LATIN_GLYPHS = [
    "A","B","C","D","E","F","G","H","I","J","K","L","M","N","O","P","Q","R",
    "S","T","U","V","W","X","Y","Z","a","b","c","d","e","f","g","h","i","j",
    "k","l","m","n","o","p","q","r","s","t","u","v","w","x","y","z",
    "0","1","2","3","4","5","6","7","8","9","&","@","#","$","%","!","?",
  ];

  function detectArabicStyle(font) {
    const n = `${font.name} ${font.id} ${font.p ? Object.values(font.p)[0] || "" : ""}`.toLowerCase();
    if (/quran|mushaf|uthman|hafs|warsh|amiri quran|kitab/.test(n)) return "quran";
    if (/kufi|kufy|reem|qahiri|كوفي/.test(n)) return "kufi";
    if (/ruqaa|ruqa|riqaa|aref|رقعة/.test(n)) return "ruqaa";
    if (/thuluth|tholoth|ثلث/.test(n)) return "thuluth";
    if (/diwani|dewani|ديواني/.test(n)) return "diwani";
    if (/nastaliq|urdu|iran|فارسي|نستعليق/.test(n)) return "nastaliq";
    if (/naskh|amiri|scheherazade|lateef|harmattan|نسخ/.test(n)) return "naskh";
    if (font.category === "sans-serif" || /cairo|tajawal|vazir|plex|almarai|changa|readex|sahel|shabnam|modern|web/.test(n)) return "modern";
    return "naskh";
  }

  function findSimilarFonts(targetFont, allFonts, limit = 60) {
    const targetArStyle = targetFont.scripts.includes("ar") ? detectArabicStyle(targetFont) : null;
    const targetWeights = (targetFont.weights || [400]).length;

    return allFonts
      .filter((f) => f.id !== targetFont.id)
      .map((f) => {
        let score = 0;
        if (targetFont.scripts.includes("ar") && f.scripts.includes("ar")) score += 40;
        if (targetFont.scripts.includes("en") && f.scripts.includes("en")) score += 20;
        if (f.category === targetFont.category) score += 30;
        if (targetArStyle && f.scripts.includes("ar") && detectArabicStyle(f) === targetArStyle) score += 35;
        if (f.variable === targetFont.variable) score += 6;
        score -= Math.abs(((f.weights || [400]).length) - targetWeights) * 2;
        if (POPULAR_IDS.has(f.id)) score += 5;
        return { font: f, score };
      })
      .filter((x) => x.score >= 30)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((x) => x.font);
  }

  function hexToRgb(hex) {
    const h = hex.replace("#", "");
    const num = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  }

  function luminance(hex) {
    const [r, g, b] = hexToRgb(hex).map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function calcContrast(fgHex, bgHex) {
    const l1 = luminance(fgHex);
    const l2 = luminance(bgHex);
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    const rounded = ratio.toFixed(1);
    if (ratio >= 7) return { ratio: rounded, level: "WCAG AAA", pass: true };
    if (ratio >= 4.5) return { ratio: rounded, level: "WCAG AA", pass: true };
    if (ratio >= 3) return { ratio: rounded, level: "AA Large", pass: true };
    return { ratio: rounded, level: "Fail", pass: false };
  }

  function buildCssSnippet(font, primaryUrl) {
    if (font.src === "fs") {
      return `/* 1. Via Fontsource CDN */\n@import url("https://cdn.jsdelivr.net/npm/@fontsource/${font.id}/index.css");\n\n/* 2. Direct @font-face */\n@font-face {\n  font-family: "${font.name}";\n  src: url("${primaryUrl}") format("woff2");\n  font-weight: ${font.defaultWeight || 400};\n  font-style: normal;\n  font-display: swap;\n}\n\nbody {\n  font-family: "${font.name}", sans-serif;\n}`;
    }
    const fmt = (primaryUrl || "").toLowerCase().endsWith(".otf") ? "opentype" : "truetype";
    return `@font-face {\n  font-family: "${font.name}";\n  src: url("${primaryUrl}") format("${fmt}");\n  font-weight: ${font.defaultWeight || 400};\n  font-style: normal;\n  font-display: swap;\n}\n\n.my-text {\n  font-family: "${font.name}", sans-serif;\n}`;
  }

  function renderTransparentPng(canvas, { text, fontFamily, fontSize, weight, color1, color2, useGrad, rtl }) {
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.font = `${weight || 400} ${fontSize}px "${fontFamily}", "Segoe UI", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = rtl ? "rtl" : "ltr";

    if (useGrad) {
      const grad = ctx.createLinearGradient(120, 0, canvas.width - 120, 0);
      grad.addColorStop(0, color1);
      grad.addColorStop(1, color2);
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = color1;
    }

    ctx.fillText(text || "Fonti - خطي", canvas.width / 2, canvas.height / 2, canvas.width - 60);
    ctx.restore();
  }

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {}
  }

  return {
    I18N,
    TEMPLATES,
    POPULAR_IDS,
    ARABIC_GLYPHS,
    LATIN_GLYPHS,
    detectArabicStyle,
    findSimilarFonts,
    calcContrast,
    buildCssSnippet,
    renderTransparentPng,
    loadJson,
    saveJson,
  };
})();
