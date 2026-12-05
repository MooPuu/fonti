<div align="center">

<img alt="Fonti - خطي" src="Fonti.svg" width="140" />

# Fonti - خطي

**Ultra-Lightweight English & Arabic Font Previewer & 1-Click Direct Windows Installer with Liquid Glass UI**

[![Platform: Windows](https://img.shields.io/badge/Platform-Windows%2010%2F11%20(x64)-0078D6?logo=windows&logoColor=white)](https://github.com/MooPuu/fonti/releases/tag/v2.0.0)
[![Backend: C# / .NET 8](https://img.shields.io/badge/Backend-C%23%20%2F%20.NET%208-512BD4?logo=dotnet&logoColor=white)](https://dotnet.microsoft.com)
[![Framework: WinForms + WebView2](https://img.shields.io/badge/Framework-WinForms%20%2B%20WebView2-0098FF?logo=microsoft&logoColor=white)](https://learn.microsoft.com/en-us/microsoft-edge/webview2/)
[![UI: Liquid Glass](https://img.shields.io/badge/UI-Liquid%20Glass-7B3FE4)](https://www.exodeui.com/free/liquid-glass-ui-kit/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Version: 2.0.0](https://img.shields.io/badge/Release-v2.0.0-success.svg)](https://github.com/MooPuu/fonti/releases/tag/v2.0.0)

<p>
  <a href="https://github.com/MooPuu/fonti/releases/download/v2.0.0/Fonti.Portable.exe"><strong>Download Portable (.exe)</strong></a> •
  <a href="https://github.com/MooPuu/fonti/releases/download/v2.0.0/Fonti_Setup_x64.exe"><strong>Download Setup (.exe)</strong></a>
</p>

> **100% Free & Open-Source (MIT) Lightweight Desktop Font Studio (< 2 MB)**  
> **4,033 Font Families • 10,789 Individual Font Files** (2,000 Arabic + 2,106 English) • 1-Click Direct Windows Install • Font Pairing Studio • Arabic Tashkeel & Glyph Inspector • Variable Axes • Transparent PNG Exporter • `Ctrl+K` Command Palette • Refractive Liquid Glass UI (Light & Dark, EN / العربية).

</div>

---

## Features (v2.0.0)

- **Massive Bilingual Catalog in < 1 MB Index**
  - **2,000 Arabic families (2,413 files):** SIL OFL Arabic fonts (Cairo, Tajawal, Vazirmatn, IBM Plex Sans Arabic, Amiri, Sahel, Samim, Shabnam, Kitab, Zad, Iran Nastaliq, Noto Arabic, etc.) + curated calligraphy, Quran/Mushaf, modern web, Arabeyes, and Nastaliq collections.
  - **2,106 English/Latin FOSS families (8,705 files):** Complete weight & italic variants via Fontsource / Google Fonts.
- **Direct 1-Click Windows Install & Batch Operations**
  - Installs only the chosen font/weight directly to `%LOCALAPPDATA%\Microsoft\Windows\Fonts` + `HKCU` + `WM_FONTCHANGE` (no browser, no admin prompt).
  - **Multi-Select Batch Bar** to install or download multiple fonts at once, plus **Full Windows System Font Scanner** (`On PC` badge) and **Drag-and-Drop Local `.ttf`/`.otf`/`.woff2` Preview & Install**.
- **Designer & Typographer Studio Tools**
  - **Font Pairing Studio** (live Heading + Body Arabic/English layout editor with presets & Install Both).
  - **Live Typography Playground & WCAG Contrast Tester** (Weight, Line-Height, Letter-Spacing, Alignment, Case, Foreground/Background Colors + live `WCAG AA/AAA` contrast badge).
  - **Arabic Tashkeel (التشكيل) & Character Map Inspector** (click any glyph to copy) + **Smart Arabic Style Sub-Filters** (Naskh, Kufi, Ruq'ah, Thuluth, Diwani, Nastaliq, Quran, Modern UI).
  - **Variable Font Live Axis Sliders** (`wght`, `wdth`, `slnt`) & **Smart "Similar Fonts" Matcher**.
  - **Transparent PNG Maker** (export high-res solid/gradient transparent `.png` text for Photoshop, Premiere, Canva, or CapCut) & **1-Click Copy CSS / `@font-face`**.
- **Workflow, Organization & Portability**
  - **Favorites & Custom Collections** (Install Pack or Pin Offline in 1 click).
  - **Full Bilingual UI Toggle (`English` / `العربية` RTL)** & **Preview Templates** (Headline, Paragraph, Poster, UI Button, Quran/Tashkeel, Code).
  - **`Ctrl+K` Liquid Glass Command Palette**, **Recently Viewed & Install History**, **1-Click JSON Backup & Restore**, **Offline Cache Manager**, and **In-App GitHub Update Checker**.

---

## Catalog & Size Breakdown

| Artifact / Script | Details | Size |
| :--- | :--- | :---: |
| **`Fonti.Portable.exe`** | Single standalone executable (embedded Liquid Glass UI + catalog) | **1.39 MB** |
| **`Fonti_Setup_x64.exe`** | Windows Setup Wizard + shortcuts + Add/Remove Programs uninstaller | **1.63 MB** |
| **Arabic + English Catalog** | 2,000 Arabic families (2,413 files) + 2,106 English families (8,705 files) | **963 KB** |

---

## Building from Source

```powershell
# Optional: refresh catalog.json from upstream FOSS APIs
python scripts\build_catalog.py

# Build dist\Fonti.Portable.exe and dist\Fonti_Setup_x64.exe
powershell -ExecutionPolicy Bypass -File scripts\build_releases.ps1
```

---

## License

MIT License — see [LICENSE](LICENSE). Individual fonts retain their respective open-source / community licenses.
