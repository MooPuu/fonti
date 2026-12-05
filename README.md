<div align="center">

<img alt="Fonti - خطي" src="fonti.svg" width="140" />

# Fonti - خطي

**Ultra-Lightweight English & Arabic Font Previewer & 1-Click Direct Windows Installer with Liquid Glass UI**

[![Platform: Windows](https://img.shields.io/badge/Platform-Windows%2010%2F11%20(x64)-0078D6?logo=windows&logoColor=white)](https://github.com/MooPuu/fonti/releases/tag/v1.0.0)
[![Backend: C# / .NET 8](https://img.shields.io/badge/Backend-C%23%20%2F%20.NET%208-512BD4?logo=dotnet&logoColor=white)](https://dotnet.microsoft.com)
[![Framework: WinForms + WebView2](https://img.shields.io/badge/Framework-WinForms%20%2B%20WebView2-0098FF?logo=microsoft&logoColor=white)](https://learn.microsoft.com/en-us/microsoft-edge/webview2/)
[![UI: Liquid Glass](https://img.shields.io/badge/UI-Liquid%20Glass-7B3FE4)](https://www.exodeui.com/free/liquid-glass-ui-kit/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Version: 1.0.0](https://img.shields.io/badge/Release-v1.0.0-success.svg)](https://github.com/MooPuu/fonti/releases/tag/v1.0.0)

<p>
  <a href="https://github.com/MooPuu/fonti/releases/download/v1.0.0/Fonti.Portable.exe"><strong>Download Portable (.exe)</strong></a> •
  <a href="https://github.com/MooPuu/fonti/releases/download/v1.0.0/Fonti_Setup_x64.exe"><strong>Download Setup (.exe)</strong></a>
</p>

> **100% Free & Open-Source (MIT) Lightweight Desktop Font Library (< 2 MB)**  
> **4,033 Font Families • 10,789 Individual Font Files** (2,000 Arabic + 2,106 English) • Instant On-Demand Live Previews • 1-Click Direct Windows Font Installation (Zero Admin / Zero Browser) • Refractive Liquid Glass UI (Light & Dark Modes).

</div>

---

## Features

- **Massive Bilingual Catalog in < 1 MB Index**
  - **2,000 Arabic font families (2,413 files):** SIL OFL Arabic families (Cairo, Tajawal, Vazirmatn, IBM Plex Sans Arabic, Amiri, Sahel, Samim, Shabnam, Kitab, Zad, Iran Nastaliq, Noto Arabic, Scheherazade, etc.) + curated Arabic calligraphy, Quran/Mushaf, modern web, Arabeyes, and Nastaliq collections.
  - **2,106 English/Latin FOSS families (8,705 files):** Full weight & italic variants sourced from Fontsource / Google Fonts (SIL OFL / Apache / MIT).
- **Direct 1-Click Windows Install (No Browser, No Admin Prompt)**
  - Downloads *only* the exact font or weight you pick (~50–250 KB), installs it to `%LOCALAPPDATA%\Microsoft\Windows\Fonts`, registers it in `HKCU`, and broadcasts `WM_FONTCHANGE` so **Word, Photoshop, Figma, Premiere, and browsers see the font immediately**.
  - Supports **1-click Uninstall**, **Variants Picker Modal** (preview & install individual weights or all variants at once), and **Download `.ttf`/`.otf` to Folder**.
- **ExodeUI Liquid Glass UI/UX**
  - Floating frosted capsules, specular bevel rims, detached circular icon buttons, segmented category controls, pure-white thumb size slider, and Light & Dark Liquid Glass themes.
- **Ultra-Lightweight Footprint**
  - `Fonti.Portable.exe`: **~1.35 MB** single standalone executable.
  - `Fonti_Setup_x64.exe`: **~1.58 MB** Windows installer with Desktop/Start Menu shortcuts and Windows Settings uninstaller.

---

## Catalog Breakdown

| Script | Families | Variant Files | Preview Delivery | Install / Download |
| :--- | :---: | :---: | :--- | :--- |
| **Arabic (العربية)** | 2,000 | 2,413 | Lazy-loaded `.woff2` / `.ttf` / `.otf` | Direct `.ttf` / `.otf` to Windows |
| **English (Latin)** | 2,106 | 8,705 | Lazy-loaded `.woff2` (Fontsource CDN) | Direct `.ttf` to Windows |
| **Total** | **4,033** | **10,789** | On-demand streaming + local cache | Per-user install (no UAC needed) |

---

## Building from Source

### Prerequisites
- Windows 10/11 (x64) with [.NET 8 SDK](https://dotnet.microsoft.com/download/dotnet/8.0) and WebView2 Runtime (pre-installed on Windows 11 / Edge)
- Python 3.10+ with `Pillow` (only needed to regenerate `fonti.ico` or `catalog.json`)

### Build Portable & Setup Executables
```powershell
# Optional: refresh catalog.json from upstream FOSS APIs
python scripts\build_catalog.py

# Build dist\Fonti.Portable.exe and dist\Fonti_Setup_x64.exe
powershell -ExecutionPolicy Bypass -File scripts\build_releases.ps1
```

### Run in Development
```powershell
dotnet run --project FontiApp\FontiApp.csproj -c Release
```

---

## License

This application is licensed under the **MIT License** — see [LICENSE](LICENSE) for details.  
Individual fonts retain their respective open-source / community licenses (SIL Open Font License 1.1, Apache 2.0, MIT, or community Arabic archive terms).
