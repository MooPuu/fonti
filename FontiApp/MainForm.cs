using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Text.Json;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace FontiApp;

public sealed class MainForm : Form
{
    private readonly WebView2 _webView;
    private readonly WindowsFontInstaller _installer;
    private readonly JsonSerializerOptions _jsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true
    };

    public MainForm()
    {
        Text = $"Fonti - خطي v{WindowsFontInstaller.CurrentVersion}";
        Width = 1340;
        Height = 860;
        MinimumSize = new Size(940, 640);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(245, 237, 224);

        try
        {
            using var iconStream = Assembly.GetExecutingAssembly().GetManifestResourceStream("FontiApp.fonti.ico");
            if (iconStream != null) Icon = new Icon(iconStream);
        }
        catch { }

        _installer = new WindowsFontInstaller();
        _webView = new WebView2
        {
            Dock = DockStyle.Fill,
            DefaultBackgroundColor = Color.FromArgb(245, 237, 224)
        };
        Controls.Add(_webView);

        Load += async (_, _) => await InitializeWebViewAsync();
    }

    private async Task InitializeWebViewAsync()
    {
        try
        {
            var userDataFolder = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Fonti", "WebView2Cache");
            Directory.CreateDirectory(userDataFolder);

            var env = await CoreWebView2Environment.CreateAsync(null, userDataFolder);
            await _webView.EnsureCoreWebView2Async(env);

            var wwwroot = ResolveWwwRoot();
            if (string.IsNullOrEmpty(wwwroot) || !Directory.Exists(wwwroot))
            {
                MessageBox.Show("Missing UI assets (wwwroot).", "Fonti Error",
                    MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }

            _webView.CoreWebView2.SetVirtualHostNameToFolderMapping(
                "fonti.local",
                wwwroot,
                CoreWebView2HostResourceAccessKind.Allow);

            _webView.CoreWebView2.Settings.AreDefaultContextMenusEnabled = true;
            _webView.CoreWebView2.Settings.IsStatusBarEnabled = false;
            _webView.CoreWebView2.WebMessageReceived += OnWebMessageReceived;

            _webView.CoreWebView2.Navigate("https://fonti.local/index.html");
        }
        catch (Exception ex)
        {
            MessageBox.Show($"Failed to initialize WebView2:\n{ex.Message}", "Fonti Error",
                MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    private static string ResolveWwwRoot()
    {
        var local = Path.Combine(AppContext.BaseDirectory, "wwwroot");
        if (Directory.Exists(local) && File.Exists(Path.Combine(local, "index.html")))
        {
            return local;
        }

        var extractedDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Fonti", $"wwwroot_{WindowsFontInstaller.CurrentVersion}");

        if (!File.Exists(Path.Combine(extractedDir, "index.html")))
        {
            using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("FontiApp.wwwroot.zip");
            if (stream != null)
            {
                if (Directory.Exists(extractedDir)) Directory.Delete(extractedDir, true);
                Directory.CreateDirectory(extractedDir);
                using var archive = new ZipArchive(stream, ZipArchiveMode.Read);
                archive.ExtractToDirectory(extractedDir, overwriteFiles: true);
            }
        }

        return extractedDir;
    }

    private async void OnWebMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        try
        {
            using var doc = JsonDocument.Parse(e.WebMessageAsJson);
            var root = doc.RootElement;
            var action = root.GetProperty("action").GetString() ?? "";
            var reqId = root.TryGetProperty("reqId", out var rId) ? rId.GetString() : null;

            switch (action)
            {
                case "getInstalled":
                    PostJson(new
                    {
                        type = "installedState",
                        reqId,
                        version = WindowsFontInstaller.CurrentVersion,
                        installed = _installer.GetInstalledSummary(),
                        systemFonts = _installer.ScanSystemFonts(),
                        history = _installer.GetHistory()
                    });
                    break;

                case "installFont":
                    await HandleInstallAsync(root, reqId);
                    break;

                case "installBatch":
                    await HandleBatchInstallAsync(root, reqId);
                    break;

                case "installLocalFont":
                    await HandleLocalInstallAsync(root, reqId);
                    break;

                case "uninstallFont":
                    HandleUninstall(root, reqId);
                    break;

                case "downloadFont":
                    await HandleDownloadAsync(root, reqId);
                    break;

                case "downloadBatch":
                    await HandleBatchDownloadAsync(root, reqId);
                    break;

                case "savePng":
                    HandleSavePng(root, reqId);
                    break;

                case "exportBackup":
                    HandleExportBackup(root, reqId);
                    break;

                case "importBackup":
                    HandleImportBackup(reqId);
                    break;

                case "getCacheInfo":
                    var (bytes, offCount) = _installer.GetCacheInfo();
                    PostJson(new { type = "cacheInfo", reqId, totalBytes = bytes, offlineFiles = offCount });
                    break;

                case "clearCache":
                    _installer.ClearOfflineCache();
                    var (afterBytes, afterCount) = _installer.GetCacheInfo();
                    PostJson(new { type = "cacheCleared", reqId, totalBytes = afterBytes, offlineFiles = afterCount });
                    break;

                case "pinOffline":
                    await HandlePinOfflineAsync(root, reqId);
                    break;

                case "checkUpdates":
                    var upd = await _installer.CheckForUpdatesAsync();
                    PostJson(new
                    {
                        type = "updateResult",
                        reqId,
                        currentVersion = WindowsFontInstaller.CurrentVersion,
                        hasUpdate = upd.hasUpdate,
                        latestTag = upd.latestTag,
                        releaseUrl = upd.releaseUrl,
                        notes = upd.notes
                    });
                    break;

                case "openUrl":
                    var url = root.GetProperty("url").GetString();
                    if (!string.IsNullOrWhiteSpace(url) && url.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                    {
                        Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
                    }
                    break;

                case "openFontsFolder":
                    Process.Start(new ProcessStartInfo("explorer.exe", _installer.UserFontsDir)
                    {
                        UseShellExecute = true
                    });
                    break;
            }
        }
        catch (Exception ex)
        {
            PostJson(new { type = "error", message = ex.Message });
        }
    }

    private async Task HandleInstallAsync(JsonElement root, string? reqId)
    {
        var fontId = root.GetProperty("fontId").GetString() ?? "";
        var fontName = root.GetProperty("fontName").GetString() ?? fontId;
        var variants = JsonSerializer.Deserialize<List<VariantDownloadItem>>(
            root.GetProperty("variants").GetRawText(), _jsonOpts) ?? new();

        var (count, errors) = await _installer.InstallVariantsAsync(
            fontId, fontName, variants,
            (done, total, label) => PostJson(new { type = "progress", reqId, fontId, done, total, label }));

        PostJson(new
        {
            type = "installResult",
            reqId,
            fontId,
            fontName,
            installedCount = count,
            errors,
            installed = _installer.GetInstalledSummary(),
            history = _installer.GetHistory()
        });
    }

    private async Task HandleBatchInstallAsync(JsonElement root, string? reqId)
    {
        var items = root.GetProperty("items");
        int totalInstalled = 0;
        var allErrors = new List<string>();
        int idx = 0;
        int totalFonts = items.GetArrayLength();

        foreach (var item in items.EnumerateArray())
        {
            idx++;
            var fontId = item.GetProperty("fontId").GetString() ?? "";
            var fontName = item.GetProperty("fontName").GetString() ?? fontId;
            var variants = JsonSerializer.Deserialize<List<VariantDownloadItem>>(
                item.GetProperty("variants").GetRawText(), _jsonOpts) ?? new();

            PostJson(new { type = "progress", reqId, done = idx, total = totalFonts, label = fontName });
            var (count, errs) = await _installer.InstallVariantsAsync(fontId, fontName, variants);
            totalInstalled += count;
            allErrors.AddRange(errs);
        }

        PostJson(new
        {
            type = "batchInstallResult",
            reqId,
            installedCount = totalInstalled,
            errors = allErrors,
            installed = _installer.GetInstalledSummary(),
            history = _installer.GetHistory()
        });
    }

    private async Task HandleLocalInstallAsync(JsonElement root, string? reqId)
    {
        var fileName = root.GetProperty("fileName").GetString() ?? "font.ttf";
        var b64 = root.GetProperty("base64").GetString() ?? "";
        var bytes = Convert.FromBase64String(b64);

        var (ok, msg) = await _installer.InstallLocalFontBytesAsync(fileName, bytes);
        PostJson(new
        {
            type = "localInstallResult",
            reqId,
            ok,
            message = msg,
            systemFonts = _installer.ScanSystemFonts(),
            history = _installer.GetHistory()
        });
    }

    private void HandleUninstall(JsonElement root, string? reqId)
    {
        var fontId = root.GetProperty("fontId").GetString() ?? "";
        var variantKey = root.TryGetProperty("variantKey", out var vk) ? vk.GetString() : null;

        var (removedCount, errors) = _installer.UninstallFont(fontId, variantKey);

        PostJson(new
        {
            type = "uninstallResult",
            reqId,
            fontId,
            variantKey,
            removedCount,
            errors,
            installed = _installer.GetInstalledSummary(),
            history = _installer.GetHistory()
        });
    }

    private async Task HandleDownloadAsync(JsonElement root, string? reqId)
    {
        var fontId = root.GetProperty("fontId").GetString() ?? "";
        var fontName = root.GetProperty("fontName").GetString() ?? fontId;
        var variants = JsonSerializer.Deserialize<List<VariantDownloadItem>>(
            root.GetProperty("variants").GetRawText(), _jsonOpts) ?? new();

        var chosenFolder = PickFolder($"Choose folder to save {fontName} font files");
        if (string.IsNullOrEmpty(chosenFolder))
        {
            PostJson(new { type = "downloadResult", reqId, fontId, cancelled = true });
            return;
        }

        var (savedCount, targetDir, errors) = await _installer.DownloadVariantsToFolderAsync(
            fontId, fontName, variants, chosenFolder);

        if (savedCount > 0 && Directory.Exists(targetDir))
        {
            Process.Start(new ProcessStartInfo("explorer.exe", targetDir) { UseShellExecute = true });
        }

        PostJson(new
        {
            type = "downloadResult",
            reqId,
            fontId,
            fontName,
            savedCount,
            targetDir,
            errors,
            cancelled = false
        });
    }

    private async Task HandleBatchDownloadAsync(JsonElement root, string? reqId)
    {
        var items = root.GetProperty("items");
        var chosenFolder = PickFolder("Choose folder to save selected fonts");
        if (string.IsNullOrEmpty(chosenFolder))
        {
            PostJson(new { type = "batchDownloadResult", reqId, cancelled = true });
            return;
        }

        int totalSaved = 0;
        var batchRoot = Path.Combine(chosenFolder, $"Fonti-Pack-{DateTime.Now:yyyyMMdd-HHmm}");
        Directory.CreateDirectory(batchRoot);

        foreach (var item in items.EnumerateArray())
        {
            var fontId = item.GetProperty("fontId").GetString() ?? "";
            var fontName = item.GetProperty("fontName").GetString() ?? fontId;
            var variants = JsonSerializer.Deserialize<List<VariantDownloadItem>>(
                item.GetProperty("variants").GetRawText(), _jsonOpts) ?? new();
            var (saved, _, _) = await _installer.DownloadVariantsToFolderAsync(fontId, fontName, variants, batchRoot);
            totalSaved += saved;
        }

        if (totalSaved > 0)
        {
            Process.Start(new ProcessStartInfo("explorer.exe", batchRoot) { UseShellExecute = true });
        }

        PostJson(new { type = "batchDownloadResult", reqId, savedCount = totalSaved, targetDir = batchRoot, cancelled = false });
    }

    private void HandleSavePng(JsonElement root, string? reqId)
    {
        var suggestedName = root.GetProperty("fileName").GetString() ?? "fonti-preview.png";
        var dataUrl = root.GetProperty("dataUrl").GetString() ?? "";
        var commaIdx = dataUrl.IndexOf(',');
        var b64 = commaIdx >= 0 ? dataUrl[(commaIdx + 1)..] : dataUrl;

        using var dlg = new SaveFileDialog
        {
            Title = "Export Transparent PNG",
            Filter = "PNG Image (*.png)|*.png",
            FileName = suggestedName,
            InitialDirectory = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads")
        };

        if (dlg.ShowDialog(this) != DialogResult.OK)
        {
            PostJson(new { type = "savePngResult", reqId, cancelled = true });
            return;
        }

        File.WriteAllBytes(dlg.FileName, Convert.FromBase64String(b64));
        PostJson(new { type = "savePngResult", reqId, cancelled = false, path = dlg.FileName });
    }

    private void HandleExportBackup(JsonElement root, string? reqId)
    {
        var jsonText = root.GetProperty("backupJson").GetString() ?? "{}";
        using var dlg = new SaveFileDialog
        {
            Title = "Export Fonti Backup",
            Filter = "Fonti Backup (*.json)|*.json",
            FileName = $"fonti-backup-{DateTime.Now:yyyy-MM-dd}.json",
            InitialDirectory = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads")
        };

        if (dlg.ShowDialog(this) != DialogResult.OK)
        {
            PostJson(new { type = "exportBackupResult", reqId, cancelled = true });
            return;
        }

        File.WriteAllText(dlg.FileName, jsonText);
        PostJson(new { type = "exportBackupResult", reqId, cancelled = false, path = dlg.FileName });
    }

    private void HandleImportBackup(string? reqId)
    {
        using var dlg = new OpenFileDialog
        {
            Title = "Import Fonti Backup",
            Filter = "Fonti Backup (*.json)|*.json"
        };

        if (dlg.ShowDialog(this) != DialogResult.OK)
        {
            PostJson(new { type = "importBackupResult", reqId, cancelled = true });
            return;
        }

        var content = File.ReadAllText(dlg.FileName);
        PostJson(new { type = "importBackupResult", reqId, cancelled = false, backupJson = content });
    }

    private async Task HandlePinOfflineAsync(JsonElement root, string? reqId)
    {
        var items = root.GetProperty("items");
        int pinned = 0;
        foreach (var item in items.EnumerateArray())
        {
            var fontId = item.GetProperty("fontId").GetString() ?? "";
            var variants = JsonSerializer.Deserialize<List<VariantDownloadItem>>(
                item.GetProperty("variants").GetRawText(), _jsonOpts) ?? new();
            pinned += await _installer.PinOfflineAsync(fontId, variants);
        }
        var (bytes, offCount) = _installer.GetCacheInfo();
        PostJson(new { type = "pinOfflineResult", reqId, pinnedCount = pinned, totalBytes = bytes, offlineFiles = offCount });
    }

    private string? PickFolder(string title)
    {
        using var dlg = new FolderBrowserDialog
        {
            Description = title,
            UseDescriptionForTitle = true,
            InitialDirectory = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads")
        };
        return dlg.ShowDialog(this) == DialogResult.OK ? dlg.SelectedPath : null;
    }

    private void PostJson(object payload)
    {
        if (_webView.CoreWebView2 == null) return;
        var json = JsonSerializer.Serialize(payload, _jsonOpts);
        if (InvokeRequired)
            BeginInvoke(() => _webView.CoreWebView2?.PostWebMessageAsJson(json));
        else
            _webView.CoreWebView2.PostWebMessageAsJson(json);
    }
}
