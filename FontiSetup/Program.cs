using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

namespace FontiSetup;

internal static class Program
{
    [STAThread]
    static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();

        if (args.Length > 0 && args[0].Equals("--uninstall", StringComparison.OrdinalIgnoreCase))
        {
            RunUninstall();
            return;
        }

        Application.Run(new SetupForm());
    }

    private static void RunUninstall()
    {
        var confirm = MessageBox.Show(
            "Uninstall Fonti - خطي from your computer?\n\n(Fonts you already installed to Windows will remain installed.)",
            "Uninstall Fonti - خطي",
            MessageBoxButtons.YesNo,
            MessageBoxIcon.Question);

        if (confirm != DialogResult.Yes) return;

        try
        {
            string? installDir = null;
            using (var key = Registry.CurrentUser.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Fonti"))
            {
                installDir = key?.GetValue("InstallLocation") as string;
            }

            Registry.CurrentUser.DeleteSubKeyTree(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Fonti", throwOnMissingSubKey: false);

            var desktopLnk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Fonti - خطي.lnk");
            if (File.Exists(desktopLnk)) File.Delete(desktopLnk);

            var startMenuDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Fonti");
            if (Directory.Exists(startMenuDir)) Directory.Delete(startMenuDir, true);

            if (!string.IsNullOrEmpty(installDir) && Directory.Exists(installDir))
            {
                // Schedule deferred folder cleanup in case uninstall exe is inside installDir
                var psi = new ProcessStartInfo("cmd.exe", $"/c timeout /t 2 /nobreak >nul & rmdir /s /q \"{installDir}\"")
                {
                    CreateNoWindow = true,
                    UseShellExecute = false
                };
                Process.Start(psi);
            }

            MessageBox.Show("Fonti - خطي has been uninstalled.", "Uninstall Complete",
                MessageBoxButtons.OK, MessageBoxIcon.Information);
        }
        catch (Exception ex)
        {
            MessageBox.Show($"Uninstall error: {ex.Message}", "Fonti Uninstall",
                MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}

public sealed class SetupForm : Form
{
    private readonly TextBox _pathBox;
    private readonly CheckBox _chkDesktop;
    private readonly CheckBox _chkStartMenu;
    private readonly CheckBox _chkLaunch;
    private readonly Button _installBtn;
    private readonly ProgressBar _progress;
    private readonly Label _statusLabel;

    public SetupForm()
    {
        Text = "Fonti - خطي Setup (v1.0.0)";
        ClientSize = new Size(520, 390);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(245, 237, 224);
        Font = new Font("Segoe UI", 9.5f);

        try
        {
            using var ico = Assembly.GetExecutingAssembly().GetManifestResourceStream("FontiSetup.fonti.ico");
            if (ico != null) Icon = new Icon(ico);
        }
        catch { }

        // Header Panel
        var header = new Panel
        {
            Dock = DockStyle.Top,
            Height = 104,
            BackColor = Color.FromArgb(255, 255, 255)
        };
        Controls.Add(header);

        var logoBox = new PictureBox
        {
            Size = new Size(64, 64),
            Location = new Point(22, 20),
            SizeMode = PictureBoxSizeMode.Zoom
        };
        try
        {
            using var png = Assembly.GetExecutingAssembly().GetManifestResourceStream("FontiSetup.fonti.png");
            if (png != null) logoBox.Image = Image.FromStream(png);
        }
        catch { }
        header.Controls.Add(logoBox);

        header.Controls.Add(new Label
        {
            Text = "Fonti - خطي",
            Font = new Font("Segoe UI", 17f, FontStyle.Bold),
            ForeColor = Color.FromArgb(12, 13, 18),
            AutoSize = true,
            Location = new Point(100, 22)
        });

        header.Controls.Add(new Label
        {
            Text = "Lightweight English & Arabic Font Library • Liquid Glass UI",
            Font = new Font("Segoe UI", 9.5f),
            ForeColor = Color.FromArgb(95, 102, 118),
            AutoSize = true,
            Location = new Point(102, 56)
        });

        // Install Path
        Controls.Add(new Label
        {
            Text = "Install Location:",
            Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
            Location = new Point(24, 122),
            AutoSize = true
        });

        var defaultDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Programs", "Fonti");

        _pathBox = new TextBox
        {
            Text = defaultDir,
            Location = new Point(24, 146),
            Width = 382
        };
        Controls.Add(_pathBox);

        var browseBtn = new Button
        {
            Text = "Browse...",
            Location = new Point(414, 144),
            Width = 82,
            Height = 27
        };
        browseBtn.Click += (_, _) =>
        {
            using var dlg = new FolderBrowserDialog { SelectedPath = _pathBox.Text };
            if (dlg.ShowDialog(this) == DialogResult.OK) _pathBox.Text = dlg.SelectedPath;
        };
        Controls.Add(browseBtn);

        // Options
        _chkDesktop = new CheckBox
        {
            Text = "Create Desktop shortcut",
            Checked = true,
            AutoSize = true,
            Location = new Point(26, 190)
        };
        Controls.Add(_chkDesktop);

        _chkStartMenu = new CheckBox
        {
            Text = "Create Start Menu shortcut",
            Checked = true,
            AutoSize = true,
            Location = new Point(26, 218)
        };
        Controls.Add(_chkStartMenu);

        _chkLaunch = new CheckBox
        {
            Text = "Launch Fonti - خطي after installation",
            Checked = true,
            AutoSize = true,
            Location = new Point(26, 246)
        };
        Controls.Add(_chkLaunch);

        // Progress & Status
        _progress = new ProgressBar
        {
            Location = new Point(24, 286),
            Width = 472,
            Height = 14,
            Style = ProgressBarStyle.Continuous
        };
        Controls.Add(_progress);

        _statusLabel = new Label
        {
            Text = "Ready to install (no administrator privileges required).",
            ForeColor = Color.FromArgb(80, 88, 102),
            Location = new Point(24, 306),
            Width = 472
        };
        Controls.Add(_statusLabel);

        // Action Buttons
        _installBtn = new Button
        {
            Text = "Install Fonti",
            BackColor = Color.FromArgb(0, 122, 255),
            ForeColor = Color.White,
            FlatStyle = FlatStyle.Flat,
            Font = new Font("Segoe UI", 10f, FontStyle.Bold),
            Location = new Point(356, 338),
            Width = 140,
            Height = 36
        };
        _installBtn.FlatAppearance.BorderSize = 0;
        _installBtn.Click += async (_, _) => await RunInstallAsync();
        Controls.Add(_installBtn);

        var cancelBtn = new Button
        {
            Text = "Cancel",
            Location = new Point(264, 338),
            Width = 84,
            Height = 36
        };
        cancelBtn.Click += (_, _) => Close();
        Controls.Add(cancelBtn);
    }

    private async Task RunInstallAsync()
    {
        _installBtn.Enabled = false;
        _progress.Value = 15;
        _statusLabel.Text = "Extracting Fonti - خطي...";

        try
        {
            var installDir = _pathBox.Text.Trim();
            Directory.CreateDirectory(installDir);

            var targetExe = Path.Combine(installDir, "Fonti.exe");
            var uninstallExe = Path.Combine(installDir, "Uninstall-Fonti.exe");

            await Task.Run(() =>
            {
                using var payload = Assembly.GetExecutingAssembly().GetManifestResourceStream("FontiSetup.Fonti.exe")
                    ?? throw new InvalidOperationException("Embedded Fonti.exe payload is missing.");
                using var fs = File.Create(targetExe);
                payload.CopyTo(fs);

                // Copy self as uninstaller
                var selfPath = Environment.ProcessPath;
                if (!string.IsNullOrEmpty(selfPath) && File.Exists(selfPath))
                {
                    File.Copy(selfPath, uninstallExe, overwrite: true);
                }
            });

            _progress.Value = 65;
            _statusLabel.Text = "Creating shortcuts & registering app...";

            if (_chkDesktop.Checked)
            {
                var desktopLnk = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
                    "Fonti - خطي.lnk");
                CreateShortcut(desktopLnk, targetExe, installDir);
            }

            if (_chkStartMenu.Checked)
            {
                var startMenuDir = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.Programs),
                    "Fonti");
                Directory.CreateDirectory(startMenuDir);
                CreateShortcut(Path.Combine(startMenuDir, "Fonti - خطي.lnk"), targetExe, installDir);
            }

            // Register in Windows Apps & Features (per-user, no admin required)
            using (var key = Registry.CurrentUser.CreateSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Fonti"))
            {
                key?.SetValue("DisplayName", "Fonti - خطي");
                key?.SetValue("DisplayVersion", "1.0.0");
                key?.SetValue("Publisher", "MooPuu");
                key?.SetValue("InstallLocation", installDir);
                key?.SetValue("DisplayIcon", targetExe);
                key?.SetValue("UninstallString", $"\"{uninstallExe}\" --uninstall");
                key?.SetValue("NoModify", 1, RegistryValueKind.DWord);
                key?.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            }

            _progress.Value = 100;
            _statusLabel.Text = "Installation complete!";

            if (_chkLaunch.Checked)
            {
                Process.Start(new ProcessStartInfo(targetExe) { UseShellExecute = true });
            }

            MessageBox.Show("Fonti - خطي has been installed successfully!", "Setup Complete",
                MessageBoxButtons.OK, MessageBoxIcon.Information);
            Close();
        }
        catch (Exception ex)
        {
            _statusLabel.Text = "Installation failed.";
            _installBtn.Enabled = true;
            MessageBox.Show($"Installation failed:\n{ex.Message}", "Fonti Setup Error",
                MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    private static void CreateShortcut(string shortcutPath, string targetPath, string workingDir)
    {
        var ps = $"$s=(New-Object -ComObject WScript.Shell).CreateShortcut('{shortcutPath.Replace("'", "''")}');" +
                 $"$s.TargetPath='{targetPath.Replace("'", "''")}';" +
                 $"$s.WorkingDirectory='{workingDir.Replace("'", "''")}';" +
                 $"$s.IconLocation='{targetPath.Replace("'", "''")},0';" +
                 $"$s.Description='Fonti - خطي | English & Arabic Font Library';" +
                 "$s.Save()";

        var psi = new ProcessStartInfo("powershell.exe", $"-NoProfile -ExecutionPolicy Bypass -Command \"{ps}\"")
        {
            CreateNoWindow = true,
            UseShellExecute = false
        };
        using var proc = Process.Start(psi);
        proc?.WaitForExit(5000);
    }
}
