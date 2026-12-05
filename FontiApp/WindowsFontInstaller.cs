using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.Win32;

namespace FontiApp;

public sealed class VariantDownloadItem
{
    public string Key { get; set; } = "";
    public string Label { get; set; } = "";
    public string Url { get; set; } = "";
    public string Extension { get; set; } = ".ttf";
}

public sealed class InstalledFontRecord
{
    public string FontId { get; set; } = "";
    public string FontName { get; set; } = "";
    public Dictionary<string, InstalledVariantRecord> Variants { get; set; } = new();
}

public sealed class InstalledVariantRecord
{
    public string FilePath { get; set; } = "";
    public string RegistryName { get; set; } = "";
}

public sealed class HistoryEntry
{
    public string Action { get; set; } = ""; // install | uninstall | local_install
    public string FontId { get; set; } = "";
    public string FontName { get; set; } = "";
    public int Count { get; set; }
    public string Timestamp { get; set; } = "";
}

public sealed class WindowsFontInstaller
{
    public const string CurrentVersion = "2.0.0";

    private const uint WM_FONTCHANGE = 0x001D;
    private static readonly IntPtr HWND_BROADCAST = new(0xFFFF);
    private const uint SMTO_ABORTIFHUNG = 0x0002;

    [DllImport("gdi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern int AddFontResourceW(string lpFileName);

    [DllImport("gdi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool RemoveFontResourceW(string lpFileName);

    [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Auto)]
    private static extern IntPtr SendMessageTimeout(
        IntPtr hWnd,
        uint msg,
        UIntPtr wParam,
        IntPtr lParam,
        uint fuFlags,
        uint uTimeout,
        out UIntPtr lpdwResult);

    private readonly HttpClient _http;
    private readonly string _userFontsDir;
    private readonly string _appDataDir;
    private readonly string _offlineCacheDir;
    private readonly string _stateFile;
    private readonly string _historyFile;
    private Dictionary<string, InstalledFontRecord> _installed = new(StringComparer.OrdinalIgnoreCase);
    private List<HistoryEntry> _history = new();

    public WindowsFontInstaller()
    {
        _http = new HttpClient { Timeout = TimeSpan.FromSeconds(45) };
        _http.DefaultRequestHeaders.UserAgent.ParseAdd($"Fonti-Desktop/{CurrentVersion}");

        _userFontsDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Microsoft", "Windows", "Fonts");
        Directory.CreateDirectory(_userFontsDir);

        _appDataDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Fonti");
        Directory.CreateDirectory(_appDataDir);

        _offlineCacheDir = Path.Combine(_appDataDir, "offline_cache");
        Directory.CreateDirectory(_offlineCacheDir);

        _stateFile = Path.Combine(_appDataDir, "installed.json");
        _historyFile = Path.Combine(_appDataDir, "history.json");
        LoadState();
        LoadHistory();
    }

    public string UserFontsDir => _userFontsDir;
    public string AppDataDir => _appDataDir;
    public string OfflineCacheDir => _offlineCacheDir;

    private void LoadState()
    {
        try
        {
            if (File.Exists(_stateFile))
            {
                var json = File.ReadAllText(_stateFile);
                var loaded = JsonSerializer.Deserialize<Dictionary<string, InstalledFontRecord>>(json);
                if (loaded != null)
                    _installed = new Dictionary<string, InstalledFontRecord>(loaded, StringComparer.OrdinalIgnoreCase);
            }
        }
        catch
        {
            _installed = new Dictionary<string, InstalledFontRecord>(StringComparer.OrdinalIgnoreCase);
        }

        var dirty = false;
        foreach (var kv in _installed.ToList())
        {
            foreach (var vkv in kv.Value.Variants.ToList())
            {
                if (!File.Exists(vkv.Value.FilePath))
                {
                    kv.Value.Variants.Remove(vkv.Key);
                    dirty = true;
                }
            }
            if (kv.Value.Variants.Count == 0)
            {
                _installed.Remove(kv.Key);
                dirty = true;
            }
        }
        if (dirty) SaveState();
    }

    private void SaveState()
    {
        var json = JsonSerializer.Serialize(_installed, new JsonSerializerOptions { WriteIndented = true });
        File.WriteAllText(_stateFile, json);
    }

    private void LoadHistory()
    {
        try
        {
            if (File.Exists(_historyFile))
            {
                var loaded = JsonSerializer.Deserialize<List<HistoryEntry>>(File.ReadAllText(_historyFile));
                if (loaded != null) _history = loaded;
            }
        }
        catch
        {
            _history = new();
        }
    }

    private void AddHistory(string action, string fontId, string fontName, int count)
    {
        _history.Insert(0, new HistoryEntry
        {
            Action = action,
            FontId = fontId,
            FontName = fontName,
            Count = count,
            Timestamp = DateTime.Now.ToString("yyyy-MM-dd HH:mm")
        });
        if (_history.Count > 150) _history = _history.Take(150).ToList();
        try
        {
            File.WriteAllText(_historyFile, JsonSerializer.Serialize(_history));
        }
        catch { }
    }

    public List<HistoryEntry> GetHistory() => _history.Take(80).ToList();

    public Dictionary<string, List<string>> GetInstalledSummary()
    {
        LoadState();
        return _installed.ToDictionary(
            kv => kv.Key,
            kv => kv.Value.Variants.Keys.ToList(),
            StringComparer.OrdinalIgnoreCase);
    }

    /// <summary>Feature 8: Scan all fonts already installed on Windows (HKLM + HKCU).</summary>
    public List<string> ScanSystemFonts()
    {
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        void ReadKey(RegistryKey root, string path)
        {
            try
            {
                using var key = root.OpenSubKey(path);
                if (key == null) return;
                foreach (var valName in key.GetValueNames())
                {
                    var cleaned = valName
                        .Replace("(TrueType)", "", StringComparison.OrdinalIgnoreCase)
                        .Replace("(OpenType)", "", StringComparison.OrdinalIgnoreCase)
                        .Replace("(All res)", "", StringComparison.OrdinalIgnoreCase)
                        .Trim();
                    if (!string.IsNullOrEmpty(cleaned)) names.Add(cleaned);
                }
            }
            catch { }
        }

        ReadKey(Registry.LocalMachine, @"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts");
        ReadKey(Registry.CurrentUser, @"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts");
        return names.OrderBy(n => n).ToList();
    }

    public async Task<(int installedCount, List<string> errors)> InstallVariantsAsync(
        string fontId,
        string fontName,
        List<VariantDownloadItem> variants,
        Action<int, int, string>? onProgress = null)
    {
        var errors = new List<string>();
        int installedCount = 0;

        if (!_installed.TryGetValue(fontId, out var record))
        {
            record = new InstalledFontRecord { FontId = fontId, FontName = fontName };
        }

        using var regKey = Registry.CurrentUser.CreateSubKey(
            @"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts", writable: true);

        for (int i = 0; i < variants.Count; i++)
        {
            var v = variants[i];
            onProgress?.Invoke(i + 1, variants.Count, v.Label);

            try
            {
                var ext = string.IsNullOrWhiteSpace(v.Extension) ? ".ttf" : v.Extension.ToLowerInvariant();
                if (!ext.StartsWith(".")) ext = "." + ext;

                var safeBase = SanitizeFileName($"{fontId}-{v.Key}");
                var destPath = Path.Combine(_userFontsDir, safeBase + ext);
                var cachePath = Path.Combine(_offlineCacheDir, safeBase + ext);

                byte[] bytes;
                if (File.Exists(cachePath))
                {
                    bytes = await File.ReadAllBytesAsync(cachePath);
                }
                else
                {
                    bytes = await _http.GetByteArrayAsync(v.Url);
                }

                await File.WriteAllBytesAsync(destPath, bytes);

                var typeTag = ext == ".otf" ? "(OpenType)" : "(TrueType)";
                var regName = $"{fontName} {v.Label} {typeTag}";

                regKey?.SetValue(regName, destPath, RegistryValueKind.String);
                AddFontResourceW(destPath);

                record.Variants[v.Key] = new InstalledVariantRecord
                {
                    FilePath = destPath,
                    RegistryName = regName
                };
                installedCount++;
            }
            catch (Exception ex)
            {
                errors.Add($"{v.Label}: {ex.Message}");
            }
        }

        if (record.Variants.Count > 0)
        {
            _installed[fontId] = record;
            SaveState();
        }

        if (installedCount > 0)
        {
            AddHistory("install", fontId, fontName, installedCount);
            BroadcastFontChange();
        }

        return (installedCount, errors);
    }

    /// <summary>Feature 8: Install a local dropped .ttf/.otf file directly to Windows.</summary>
    public async Task<(bool ok, string message)> InstallLocalFontBytesAsync(string fileName, byte[] bytes)
    {
        try
        {
            var ext = Path.GetExtension(fileName).ToLowerInvariant();
            if (ext != ".ttf" && ext != ".otf")
                return (false, "Only .ttf and .otf files can be installed to Windows.");

            var baseName = Path.GetFileNameWithoutExtension(fileName);
            var safeFile = SanitizeFileName(baseName) + ext;
            var destPath = Path.Combine(_userFontsDir, safeFile);

            await File.WriteAllBytesAsync(destPath, bytes);

            var typeTag = ext == ".otf" ? "(OpenType)" : "(TrueType)";
            var regName = $"{baseName} {typeTag}";

            using var regKey = Registry.CurrentUser.CreateSubKey(
                @"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts", writable: true);
            regKey?.SetValue(regName, destPath, RegistryValueKind.String);
            AddFontResourceW(destPath);
            BroadcastFontChange();

            AddHistory("local_install", $"local-{SanitizeFileName(baseName)}", baseName, 1);
            return (true, $"Installed {baseName} directly to Windows!");
        }
        catch (Exception ex)
        {
            return (false, ex.Message);
        }
    }

    public (int removedCount, List<string> errors) UninstallFont(string fontId, string? variantKey = null)
    {
        var errors = new List<string>();
        int removedCount = 0;

        if (!_installed.TryGetValue(fontId, out var record))
            return (0, errors);

        var fontName = record.FontName;

        using var regKey = Registry.CurrentUser.OpenSubKey(
            @"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts", writable: true);

        var targets = string.IsNullOrEmpty(variantKey)
            ? record.Variants.ToList()
            : record.Variants.Where(kv => kv.Key.Equals(variantKey, StringComparison.OrdinalIgnoreCase)).ToList();

        foreach (var kv in targets)
        {
            try
            {
                RemoveFontResourceW(kv.Value.FilePath);
                regKey?.DeleteValue(kv.Value.RegistryName, throwOnMissingValue: false);

                if (File.Exists(kv.Value.FilePath))
                {
                    try { File.Delete(kv.Value.FilePath); } catch { }
                }

                record.Variants.Remove(kv.Key);
                removedCount++;
            }
            catch (Exception ex)
            {
                errors.Add($"{kv.Key}: {ex.Message}");
            }
        }

        if (record.Variants.Count == 0) _installed.Remove(fontId);
        SaveState();

        if (removedCount > 0)
        {
            AddHistory("uninstall", fontId, fontName, removedCount);
            BroadcastFontChange();
        }

        return (removedCount, errors);
    }

    public async Task<(int savedCount, string targetDir, List<string> errors)> DownloadVariantsToFolderAsync(
        string fontId,
        string fontName,
        List<VariantDownloadItem> variants,
        string targetFolder,
        Action<int, int, string>? onProgress = null)
    {
        var errors = new List<string>();
        int savedCount = 0;

        var fontSubDir = Path.Combine(targetFolder, SanitizeFileName(fontName));
        Directory.CreateDirectory(fontSubDir);

        for (int i = 0; i < variants.Count; i++)
        {
            var v = variants[i];
            onProgress?.Invoke(i + 1, variants.Count, v.Label);

            try
            {
                var ext = string.IsNullOrWhiteSpace(v.Extension) ? ".ttf" : v.Extension.ToLowerInvariant();
                if (!ext.StartsWith(".")) ext = "." + ext;

                var fileName = SanitizeFileName($"{fontName}-{v.Key}") + ext;
                var destPath = Path.Combine(fontSubDir, fileName);

                var bytes = await _http.GetByteArrayAsync(v.Url);
                await File.WriteAllBytesAsync(destPath, bytes);
                savedCount++;
            }
            catch (Exception ex)
            {
                errors.Add($"{v.Label}: {ex.Message}");
            }
        }

        return (savedCount, fontSubDir, errors);
    }

    /// <summary>Feature 15: Pin font variants into local offline cache.</summary>
    public async Task<int> PinOfflineAsync(string fontId, List<VariantDownloadItem> variants)
    {
        int pinned = 0;
        foreach (var v in variants)
        {
            try
            {
                var ext = string.IsNullOrWhiteSpace(v.Extension) ? ".ttf" : v.Extension.ToLowerInvariant();
                if (!ext.StartsWith(".")) ext = "." + ext;
                var cachePath = Path.Combine(_offlineCacheDir, SanitizeFileName($"{fontId}-{v.Key}") + ext);
                if (!File.Exists(cachePath))
                {
                    var bytes = await _http.GetByteArrayAsync(v.Url);
                    await File.WriteAllBytesAsync(cachePath, bytes);
                }
                pinned++;
            }
            catch { }
        }
        return pinned;
    }

    public (long totalBytes, int offlineFiles) GetCacheInfo()
    {
        long sum = 0;
        int offlineCount = 0;
        try
        {
            if (Directory.Exists(_offlineCacheDir))
            {
                var files = Directory.GetFiles(_offlineCacheDir, "*", SearchOption.AllDirectories);
                offlineCount = files.Length;
                sum += files.Sum(f => new FileInfo(f).Length);
            }
            var wvCache = Path.Combine(_appDataDir, "WebView2Cache", "EBWebView", "Default", "Cache");
            if (Directory.Exists(wvCache))
            {
                sum += Directory.GetFiles(wvCache, "*", SearchOption.AllDirectories)
                    .Sum(f => { try { return new FileInfo(f).Length; } catch { return 0L; } });
            }
        }
        catch { }
        return (sum, offlineCount);
    }

    public void ClearOfflineCache()
    {
        try
        {
            if (Directory.Exists(_offlineCacheDir))
            {
                foreach (var f in Directory.GetFiles(_offlineCacheDir))
                {
                    try { File.Delete(f); } catch { }
                }
            }
        }
        catch { }
    }

    /// <summary>Feature 18: Check GitHub Releases for latest Fonti version.</summary>
    public async Task<(bool hasUpdate, string latestTag, string releaseUrl, string notes)> CheckForUpdatesAsync()
    {
        try
        {
            var json = await _http.GetStringAsync("https://api.github.com/repos/MooPuu/fonti/releases/latest");
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            var tag = root.GetProperty("tag_name").GetString() ?? $"v{CurrentVersion}";
            var url = root.GetProperty("html_url").GetString() ?? "https://github.com/MooPuu/fonti/releases";
            var notes = root.TryGetProperty("body", out var b) ? (b.GetString() ?? "") : "";

            var cleanLatest = tag.TrimStart('v', 'V');
            var hasUpdate = Version.TryParse(cleanLatest, out var latestV)
                && Version.TryParse(CurrentVersion, out var curV)
                && latestV > curV;

            return (hasUpdate, tag, url, notes);
        }
        catch (Exception ex)
        {
            return (false, $"v{CurrentVersion}", "https://github.com/MooPuu/fonti/releases", $"Update check error: {ex.Message}");
        }
    }

    private static void BroadcastFontChange()
    {
        SendMessageTimeout(
            HWND_BROADCAST,
            WM_FONTCHANGE,
            UIntPtr.Zero,
            IntPtr.Zero,
            SMTO_ABORTIFHUNG,
            2000,
            out _);
    }

    private static string SanitizeFileName(string name)
    {
        var invalid = Path.GetInvalidFileNameChars();
        return new string(name.Select(c => invalid.Contains(c) ? '_' : c).ToArray()).Trim();
    }
}
