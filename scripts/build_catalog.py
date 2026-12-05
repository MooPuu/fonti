#!/usr/bin/env python3
"""
Fonti - خطي | Font Catalog Generator
Builds a super-compact catalog JSON containing:
- ~2,100+ English/Latin FOSS font families (~8,690+ variant files) from Fontsource
- ~2,000+ Arabic font families (~2,300+ variant files):
    1) Verified SIL OFL Arabic families (Fontsource + rastikerdar + font-store + AlifType + Nuqayah + Zad)
    2) Curated Arabic typography from Arabic-Fonts-Mega-Archive (Quran, Calligraphy, Modern Web, Arabeyes, Nastaliq, A-Z)
"""

import json
import os
import re
import urllib.request
from pathlib import Path

USER_AGENT = "Fonti-Catalog-Builder/2.0"

EXTRA_ARABIC_REPOS = [
    ("rastikerdar", "sahel-font", "Sahel", "sans-serif", "OFL-1.1"),
    ("rastikerdar", "samim-font", "Samim", "sans-serif", "OFL-1.1"),
    ("rastikerdar", "shabnam-font", "Shabnam", "sans-serif", "OFL-1.1"),
    ("rastikerdar", "tanha-font", "Tanha", "sans-serif", "OFL-1.1"),
    ("rastikerdar", "nahid-font", "Nahid", "sans-serif", "OFL-1.1"),
    ("rastikerdar", "gandom-font", "Gandom", "sans-serif", "OFL-1.1"),
    ("rastikerdar", "parastoo-font", "Parastoo", "serif", "OFL-1.1"),
    ("rastikerdar", "vazir-code-font", "Vazir Code", "monospace", "OFL-1.1"),
    ("font-store", "font-IranNastaliq", "Iran Nastaliq", "handwriting", "OFL-1.1"),
    ("font-store", "FarbodFont", "Farbod", "sans-serif", "OFL-1.1"),
    ("font-store", "NikaFont", "Nika", "sans-serif", "OFL-1.1"),
    ("font-store", "GanjnamehFont", "Ganjnameh", "display", "OFL-1.1"),
    ("font-store", "BehdadFont", "Behdad", "sans-serif", "OFL-1.1"),
    ("font-store", "NoonFont", "Noon", "display", "OFL-1.1"),
    ("font-store", "ShahabFont", "Shahab", "display", "OFL-1.1"),
    ("nuqayah", "kitab-font", "Kitab", "serif", "OFL-1.1"),
    ("zadstack", "zad-font", "Zad", "sans-serif", "OFL-1.1"),
]

TARGET_ARABIC_FAMILIES = 2000

WEIGHT_PATTERNS = [
    (r"(?:^|[\s_\-])(thin|hairline|100)(?:$|[\s_\-])", 100),
    (r"(?:^|[\s_\-])(extralight|ultralight|xlight|200)(?:$|[\s_\-])", 200),
    (r"(?:^|[\s_\-])(light|300)(?:$|[\s_\-])", 300),
    (r"(?:^|[\s_\-])(medium|med|500)(?:$|[\s_\-])", 500),
    (r"(?:^|[\s_\-])(semibold|demibold|semi|600)(?:$|[\s_\-])", 600),
    (r"(?:^|[\s_\-])(extrabold|ultrabold|xbold|800)(?:$|[\s_\-])", 800),
    (r"(?:^|[\s_\-])(black|heavy|900)(?:$|[\s_\-])", 900),
    (r"(?:^|[\s_\-])(bold|bd|700)(?:$|[\s_\-])", 700),
    (r"(?:^|[\s_\-])(regular|normal|book|roman|400)(?:$|[\s_\-])", 400),
]

WEIGHT_STRIP_RE = re.compile(
    r"[\s_\-]+(thin|hairline|extralight|ultralight|xlight|light|regular|normal|book|roman|medium|med|semibold|demibold|bold|extrabold|ultrabold|xbold|black|heavy|italic|oblique)$",
    re.IGNORECASE,
)


def http_get_json(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def infer_weight_style(filename: str):
    stem = os.path.splitext(filename)[0].lower()
    style = "italic" if ("italic" in stem or "oblique" in stem) else "normal"
    weight = 400
    for pat, w in WEIGHT_PATTERNS:
        if re.search(pat, stem):
            weight = w
            break
    return weight, style


def clean_arabic_font_name(filename: str):
    stem = os.path.splitext(filename)[0]
    # Remove leading archive numbers like "296- " or "001_" or "12. "
    stem = re.sub(r"^\d+[\s\-_\.]+", "", stem).strip()
    # Replace underscores with spaces and collapse whitespace
    stem = re.sub(r"[_]+", " ", stem)
    stem = re.sub(r"\s+", " ", stem).strip(" -_")
    # Strip trailing weight/style words to form a clean family name
    base = stem
    for _ in range(2):
        new_base = WEIGHT_STRIP_RE.sub("", base).strip(" -_")
        if len(new_base) >= 3:
            base = new_base
    return base


def guess_arabic_category(folder: str, name: str):
    fl = folder.lower()
    nl = name.lower()
    if "quran" in fl or "mushaf" in fl or "naskh" in nl or "amiri" in nl or "uthman" in nl:
        return "serif"
    if "calligraphy" in fl or "nastaliq" in fl or any(k in nl for k in ("thuluth", "diwani", "ruqaa", "ruq'a", "riqaa", "nastaliq", "hand", "script", "callig")):
        return "handwriting"
    if "modern" in fl or "arabeyes" in fl or any(k in nl for k in ("sans", "kufi", "modern", "ui", "web", "ge ", "din", "tahoma", "cairo", "tajawal")):
        return "sans-serif"
    if "mono" in nl or "code" in nl:
        return "monospace"
    return "display"


def fetch_fontsource_catalog():
    print("Fetching Fontsource API catalog...")
    data = http_get_json("https://api.fontsource.org/v1/fonts")
    fonts = []
    seen_names = set()

    for item in data:
        subsets = item.get("subsets", [])
        has_latin = "latin" in subsets
        has_arabic = "arabic" in subsets
        if not has_latin and not has_arabic:
            continue

        fid = item["id"]
        seen_names.add(re.sub(r"[^a-z0-9\u0600-\u06ff]+", "", item["family"].lower()))

        scripts = []
        if has_arabic:
            scripts.append("ar")
        if has_latin:
            scripts.append("en")

        weights = item.get("weights", [400])
        styles = item.get("styles", ["normal"])
        default_weight = 400 if 400 in weights else weights[0]

        fonts.append({
            "id": fid,
            "name": item["family"],
            "scripts": scripts,
            "category": item.get("category", "sans-serif"),
            "weights": weights,
            "styles": styles,
            "defaultWeight": default_weight,
            "variable": bool(item.get("variable", False)),
            "license": "SIL OFL / FOSS",
            "src": "fs",
            "subsets": [s for s in ("arabic", "latin") if s in subsets],
        })

    return fonts, seen_names


def fetch_github_repo_fonts(owner: str, repo: str, family_name: str, category: str, license_name: str):
    try:
        repo_info = http_get_json(f"https://api.github.com/repos/{owner}/{repo}")
        branch = repo_info.get("default_branch", "main")
        tree_data = http_get_json(
            f"https://api.github.com/repos/{owner}/{repo}/git/trees/{branch}?recursive=1"
        )
    except Exception as e:
        print(f"  [skip] {owner}/{repo}: {e}")
        return None

    ttf_files = {}
    woff2_files = {}

    for node in tree_data.get("tree", []):
        if node.get("type") != "blob":
            continue
        path = node["path"]
        lower = path.lower()
        if any(skip in lower for skip in ("farsi-digits", "fd-", "-fd", "without-latin", "hinted", "webfonts/old")):
            continue
        fname = os.path.basename(path)
        if lower.endswith((".ttf", ".otf")):
            w, st = infer_weight_style(fname)
            key = f"{w}-{st}"
            if key not in ttf_files:
                ttf_files[key] = f"https://cdn.jsdelivr.net/gh/{owner}/{repo}@{branch}/{path}"
        elif lower.endswith(".woff2"):
            w, st = infer_weight_style(fname)
            key = f"{w}-{st}"
            if key not in woff2_files:
                woff2_files[key] = f"https://cdn.jsdelivr.net/gh/{owner}/{repo}@{branch}/{path}"

    if not ttf_files and not woff2_files:
        return None

    all_keys = sorted(set(ttf_files.keys()) | set(woff2_files.keys()), key=lambda k: (int(k.split("-")[0]), k.split("-")[1]))
    weights = sorted({int(k.split("-")[0]) for k in all_keys})
    styles = sorted({k.split("-")[1] for k in all_keys})
    default_weight = 400 if 400 in weights else weights[0]

    files_map = {}
    for k in all_keys:
        files_map[k] = {}
        if k in woff2_files:
            files_map[k]["woff2"] = woff2_files[k]
        if k in ttf_files:
            files_map[k]["ttf"] = ttf_files[k]

    fid = re.sub(r"[^a-z0-9]+", "-", family_name.lower()).strip("-")
    return {
        "id": f"gh-{fid}",
        "name": family_name,
        "scripts": ["ar", "en"],
        "category": category,
        "weights": weights,
        "styles": styles,
        "defaultWeight": default_weight,
        "variable": False,
        "license": license_name,
        "src": "gh",
        "files": files_map,
    }


def fetch_arabic_mega_archive(seen_names: set, needed_count: int):
    """Fetch curated Arabic font families from Arabic-Fonts-Mega-Archive in a single Git tree call."""
    print(f"Fetching Arabic-Fonts-Mega-Archive tree (targeting +{needed_count} Arabic families)...")
    tree = http_get_json(
        "https://api.github.com/repos/mohammadgolamrabbii/Arabic-Fonts-Mega-Archive/git/trees/main?recursive=1"
    )

    # Priority folders first (curated collections, then A-Z archives; skip numeric/symbol-only folders)
    priority_order = [
        "03_Modern_Web_Typography",
        "02_Classical_Calligraphy",
        "01_Holy_Quran_Mushaf",
        "04_Arabeyes_Linux_Series",
        "05_Urdu_Nastaliq_Persian",
        "Archive_04_A_Part1",
        "Archive_05_A_Part2",
        "Archive_06_B",
        "Archive_07_C",
        "Archive_08_D_E",
        "Archive_09_F",
        "Archive_10_G",
        "Archive_11_H",
        "Archive_12_I_K",
        "Archive_13_L_M1",
        "Archive_14_M2",
        "Archive_15_N_O",
        "Archive_16_P_R",
        "Archive_17_S",
        "Archive_18_T_Z_Arabic",
    ]
    folder_rank = {f: i for i, f in enumerate(priority_order)}

    candidates = []
    for node in tree.get("tree", []):
        if node.get("type") != "blob":
            continue
        path = node["path"]
        lower = path.lower()
        if not lower.endswith((".ttf", ".otf")):
            continue
        top_folder = path.split("/", 1)[0]
        if top_folder not in folder_rank:
            continue
        # Skip huge (> 4 MB) bitmap/corrupt fonts to keep previews snappy
        size = node.get("size", 0)
        if size < 8000 or size > 4_000_000:
            continue
        candidates.append((folder_rank[top_folder], top_folder, path))

    candidates.sort(key=lambda x: (x[0], x[2].lower()))

    # Group by cleaned family name so Bold/Light/Regular stay together as variants
    families = {}
    family_order = []

    for _, folder, path in candidates:
        fname = os.path.basename(path)
        clean_name = clean_arabic_font_name(fname)
        if len(clean_name) < 3:
            continue
        # Must contain at least 2 letters (English or Arabic)
        if len(re.findall(r"[A-Za-z\u0600-\u06FF]", clean_name)) < 2:
            continue

        norm_key = re.sub(r"[^a-z0-9\u0600-\u06ff]+", "", clean_name.lower())
        if not norm_key or norm_key in seen_names:
            continue

        weight, style = infer_weight_style(fname)
        var_key = f"{weight}-{style}"

        if norm_key not in families:
            if len(family_order) >= needed_count:
                continue
            families[norm_key] = {
                "name": clean_name,
                "folder": folder,
                "category": guess_arabic_category(folder, clean_name),
                "p": {},  # compact variant -> relative path map
            }
            family_order.append(norm_key)

        fam = families[norm_key]
        if var_key not in fam["p"]:
            fam["p"][var_key] = path

    result = []
    for idx, norm_key in enumerate(family_order, start=1):
        fam = families[norm_key]
        keys = sorted(fam["p"].keys(), key=lambda k: (int(k.split("-")[0]), k.split("-")[1]))
        weights = sorted({int(k.split("-")[0]) for k in keys})
        styles = sorted({k.split("-")[1] for k in keys})
        default_weight = 400 if 400 in weights else weights[0]

        result.append({
            "id": f"ar-{idx}",
            "name": fam["name"],
            "scripts": ["ar"],
            "category": fam["category"],
            "weights": weights,
            "styles": styles,
            "defaultWeight": default_weight,
            "variable": False,
            "license": "Community Arabic",
            "src": "ar",
            "p": fam["p"],
        })
        seen_names.add(norm_key)

    return result


def main():
    fonts, seen_names = fetch_fontsource_catalog()
    print(f"Fontsource loaded: {len(fonts)} families")

    print("Fetching extra verified SIL OFL Arabic repos...")
    for owner, repo, name, cat, lic in EXTRA_ARABIC_REPOS:
        norm = re.sub(r"[^a-z0-9\u0600-\u06ff]+", "", name.lower())
        if norm in seen_names:
            continue
        entry = fetch_github_repo_fonts(owner, repo, name, cat, lic)
        if entry:
            fonts.append(entry)
            seen_names.add(norm)
            print(f"  [+] Added {name} ({len(entry['files'])} variants)")

    current_ar = sum(1 for f in fonts if "ar" in f["scripts"])
    needed_ar = max(0, TARGET_ARABIC_FAMILIES - current_ar)
    if needed_ar > 0:
        try:
            mega_ar = fetch_arabic_mega_archive(seen_names, needed_ar)
            fonts.extend(mega_ar)
            print(f"  [+] Added {len(mega_ar)} Arabic families from Arabic-Fonts-Mega-Archive")
        except Exception as e:
            print(f"  [!] Failed fetching Arabic-Fonts-Mega-Archive: {e}")

    # Sort: keep verified FOSS Arabic & English clean, alphabetical by name
    fonts.sort(key=lambda f: f["name"].lower())

    en_families = [f for f in fonts if "en" in f["scripts"]]
    ar_families = [f for f in fonts if "ar" in f["scripts"]]
    en_variants = sum(len(f["weights"]) * len(f["styles"]) for f in en_families)
    ar_variants = sum(len(f["weights"]) * len(f["styles"]) for f in ar_families)
    total_variants = sum(len(f["weights"]) * len(f["styles"]) for f in fonts)

    catalog = {
        "app": "Fonti - خطي",
        "version": "1.1.0",
        "arBase": "https://raw.githubusercontent.com/mohammadgolamrabbii/Arabic-Fonts-Mega-Archive/main/",
        "stats": {
            "totalFamilies": len(fonts),
            "enFamilies": len(en_families),
            "arFamilies": len(ar_families),
            "enVariants": en_variants,
            "arVariants": ar_variants,
            "totalVariants": total_variants,
        },
        "fonts": fonts,
    }

    out_path = Path(__file__).resolve().parent.parent / "FontiApp" / "wwwroot" / "data" / "catalog.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(catalog, f, ensure_ascii=False, separators=(",", ":"))

    size_kb = out_path.stat().st_size / 1024
    print("\n=== Catalog Generated Successfully ===")
    print(f"Output: {out_path} ({size_kb:.1f} KB)")
    print(f"Total Families:   {catalog['stats']['totalFamilies']}")
    print(f"English Families: {len(en_families)} ({en_variants} variant files)")
    print(f"Arabic Families:  {len(ar_families)} ({ar_variants} variant files)")
    print(f"Total Variant Files: {total_variants}")


if __name__ == "__main__":
    main()
