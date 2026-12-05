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
    public string Key { get; set; } = "";        // e.g. "400-normal"
    public string Label { get; set; } = "";      // e.g. "Regular (400)"
    public string Url { get; set; } = "";        // Direct .ttf or .otf URL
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

public sealed class WindowsFontInstaller
{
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
    private readonly string _stateFile;
    private Dictionary<string, InstalledFontRecord> _installed = new(StringComparer.OrdinalIgnoreCase);

    public WindowsFontInstaller()
    {
        _http = new HttpClient { Timeout = TimeSpan.FromSeconds(45) };
        _http.DefaultRequestHeaders.UserAgent.ParseAdd("Fonti-Desktop/1.0");

        _userFontsDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Microsoft", "Windows", "Fonts");
        Directory.CreateDirectory(_userFontsDir);

        _appDataDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Fonti");
        Directory.CreateDirectory(_appDataDir);

        _stateFile = Path.Combine(_appDataDir, "installed.json");
        LoadState();
    }

    public string UserFontsDir => _userFontsDir;

    private void LoadState()
    {
        try
        {
            if (File.Exists(_stateFile))
            {
                var json = File.ReadAllText(_stateFile);
                var loaded = JsonSerializer.Deserialize<Dictionary<string, InstalledFontRecord>>(json);
                if (loaded != null)
                {
                    _installed = new Dictionary<string, InstalledFontRecord>(loaded, StringComparer.OrdinalIgnoreCase);
                }
            }
        }
        catch
        {
            _installed = new Dictionary<string, InstalledFontRecord>(StringComparer.OrdinalIgnoreCase);
        }

        // Prune any variants whose file was manually deleted by the user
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

    public Dictionary<string, List<string>> GetInstalledSummary()
    {
        LoadState();
        return _installed.ToDictionary(
            kv => kv.Key,
            kv => kv.Value.Variants.Keys.ToList(),
            StringComparer.OrdinalIgnoreCase);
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

                // Download the single chosen font file
                var bytes = await _http.GetByteArrayAsync(v.Url);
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
            BroadcastFontChange();
        }

        return (installedCount, errors);
    }

    public (int removedCount, List<string> errors) UninstallFont(string fontId, string? variantKey = null)
    {
        var errors = new List<string>();
        int removedCount = 0;

        if (!_installed.TryGetValue(fontId, out var record))
        {
            return (0, errors);
        }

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
                    try { File.Delete(kv.Value.FilePath); } catch { /* locked by another app; registry removed */ }
                }

                record.Variants.Remove(kv.Key);
                removedCount++;
            }
            catch (Exception ex)
            {
                errors.Add($"{kv.Key}: {ex.Message}");
            }
        }

        if (record.Variants.Count == 0)
        {
            _installed.Remove(fontId);
        }

        SaveState();

        if (removedCount > 0)
        {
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
