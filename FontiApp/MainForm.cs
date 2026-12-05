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
        Text = "Fonti - خطي | FOSS Font Library";
        Width = 1280;
        Height = 820;
        MinimumSize = new Size(920, 620);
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

        // Single-file portable mode: extract embedded wwwroot.zip to %LOCALAPPDATA%\Fonti\wwwroot_1.0.0
        var extractedDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Fonti", "wwwroot_1.0.0");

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
                        installed = _installer.GetInstalledSummary()
                    });
                    break;

                case "installFont":
                    await HandleInstallAsync(root, reqId);
                    break;

                case "uninstallFont":
                    HandleUninstall(root, reqId);
                    break;

                case "downloadFont":
                    await HandleDownloadAsync(root, reqId);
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
            fontId,
            fontName,
            variants,
            (done, total, label) => PostJson(new
            {
                type = "progress",
                reqId,
                fontId,
                done,
                total,
                label
            }));

        PostJson(new
        {
            type = "installResult",
            reqId,
            fontId,
            fontName,
            installedCount = count,
            errors,
            installed = _installer.GetInstalledSummary()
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
            installed = _installer.GetInstalledSummary()
        });
    }

    private async Task HandleDownloadAsync(JsonElement root, string? reqId)
    {
        var fontId = root.GetProperty("fontId").GetString() ?? "";
        var fontName = root.GetProperty("fontName").GetString() ?? fontId;
        var variants = JsonSerializer.Deserialize<List<VariantDownloadItem>>(
            root.GetProperty("variants").GetRawText(), _jsonOpts) ?? new();

        string? chosenFolder = null;
        using (var dlg = new FolderBrowserDialog
        {
            Description = $"Choose folder to save {fontName} font files",
            UseDescriptionForTitle = true,
            InitialDirectory = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads")
        })
        {
            if (dlg.ShowDialog(this) == DialogResult.OK)
            {
                chosenFolder = dlg.SelectedPath;
            }
        }

        if (string.IsNullOrEmpty(chosenFolder))
        {
            PostJson(new { type = "downloadResult", reqId, fontId, cancelled = true });
            return;
        }

        var (savedCount, targetDir, errors) = await _installer.DownloadVariantsToFolderAsync(
            fontId,
            fontName,
            variants,
            chosenFolder,
            (done, total, label) => PostJson(new
            {
                type = "progress",
                reqId,
                fontId,
                done,
                total,
                label
            }));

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

    private void PostJson(object payload)
    {
        if (_webView.CoreWebView2 == null) return;
        var json = JsonSerializer.Serialize(payload, _jsonOpts);
        if (InvokeRequired)
        {
            BeginInvoke(() => _webView.CoreWebView2?.PostWebMessageAsJson(json));
        }
        else
        {
            _webView.CoreWebView2.PostWebMessageAsJson(json);
        }
    }
}
