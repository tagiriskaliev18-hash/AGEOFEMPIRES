using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("OKAMI: Эпоха Сёгуната — Установщик")]
[assembly: AssemblyProduct("OKAMI: Эпоха Сёгуната")]
[assembly: AssemblyCompany("OKAMI Studio")]
[assembly: AssemblyDescription("Установщик 3D стратегии OKAMI: Эпоха Сёгуната")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

namespace OkamiSetup
{
    internal sealed class SubReadOnlyStream : Stream
    {
        private readonly Stream _inner;
        private readonly long _offset;
        private readonly long _length;
        private long _position;

        public SubReadOnlyStream(Stream inner, long offset, long length)
        {
            _inner = inner;
            _offset = offset;
            _length = length;
            _inner.Seek(_offset, SeekOrigin.Begin);
        }

        public override bool CanRead { get { return true; } }
        public override bool CanSeek { get { return true; } }
        public override bool CanWrite { get { return false; } }
        public override long Length { get { return _length; } }

        public override long Position
        {
            get { return _position; }
            set { Seek(value, SeekOrigin.Begin); }
        }

        public override void Flush() { }

        public override int Read(byte[] buffer, int offset, int count)
        {
            long remaining = _length - _position;
            if (remaining <= 0) return 0;
            if (count > remaining) count = (int)remaining;
            _inner.Seek(_offset + _position, SeekOrigin.Begin);
            int n = _inner.Read(buffer, offset, count);
            _position += n;
            return n;
        }

        public override long Seek(long offset, SeekOrigin origin)
        {
            long next;
            if (origin == SeekOrigin.Begin) next = offset;
            else if (origin == SeekOrigin.Current) next = _position + offset;
            else next = _length + offset;

            if (next < 0) next = 0;
            if (next > _length) next = _length;
            _position = next;
            return _position;
        }

        public override void SetLength(long value) { throw new NotSupportedException(); }
        public override void Write(byte[] buffer, int offset, int count) { throw new NotSupportedException(); }
    }

    internal sealed class SetupForm : Form
    {
        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        private static readonly byte[] Magic = Encoding.ASCII.GetBytes("OKAMIZIP");

        private static readonly Color CharcoalBg = Color.FromArgb(22, 19, 17);
        private static readonly Color WashiBg = Color.FromArgb(244, 236, 216);
        private static readonly Color WashiCard = Color.FromArgb(250, 245, 232);
        private static readonly Color InkText = Color.FromArgb(30, 25, 20);
        private static readonly Color MutedInk = Color.FromArgb(95, 83, 68);
        private static readonly Color GoldAccent = Color.FromArgb(201, 162, 77);
        private static readonly Color CrimsonSeal = Color.FromArgb(158, 42, 43);

        private readonly TextBox _txtPath;
        private readonly Button _btnBrowse;
        private readonly CheckBox _chkDesktop;
        private readonly CheckBox _chkStartMenu;
        private readonly CheckBox _chkLaunch;
        private readonly ProgressBar _progress;
        private readonly Label _lblStatus;
        private readonly Button _btnInstall;
        private readonly Button _btnCancel;

        private bool _installing;
        private bool _completed;

        public SetupForm(string initialDir)
        {
            Text = "OKAMI: Эпоха Сёгуната — Установка";
            StartPosition = FormStartPosition.CenterScreen;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            MinimizeBox = true;
            ClientSize = new Size(560, 400);
            BackColor = WashiBg;
            ForeColor = InkText;
            Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);

            Icon exeIcon = null;
            try
            {
                exeIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
                if (exeIcon != null) Icon = exeIcon;
            }
            catch
            {
                exeIcon = null;
            }

            // Header panel (Charcoal + Gold bottom rule)
            Panel header = new Panel();
            header.Dock = DockStyle.Top;
            header.Height = 88;
            header.BackColor = CharcoalBg;
            header.Paint += delegate(object s, PaintEventArgs e)
            {
                using (Pen goldPen = new Pen(GoldAccent, 2f))
                {
                    e.Graphics.DrawLine(goldPen, 0, header.Height - 1, header.Width, header.Height - 1);
                }
            };
            Controls.Add(header);

            PictureBox iconBox = new PictureBox();
            iconBox.Bounds = new Rectangle(20, 16, 56, 56);
            iconBox.SizeMode = PictureBoxSizeMode.Zoom;
            iconBox.BackColor = Color.Transparent;
            if (exeIcon != null)
            {
                try
                {
                    using (Icon big = new Icon(exeIcon, 64, 64))
                    {
                        iconBox.Image = big.ToBitmap();
                    }
                }
                catch
                {
                    try { iconBox.Image = exeIcon.ToBitmap(); } catch { }
                }
            }
            header.Controls.Add(iconBox);

            Label lblTitle = new Label();
            lblTitle.Text = "ŌKAMI: Эпоха Сёгуната";
            lblTitle.Font = new Font("Segoe UI", 15f, FontStyle.Bold);
            lblTitle.ForeColor = GoldAccent;
            lblTitle.BackColor = Color.Transparent;
            lblTitle.AutoSize = true;
            lblTitle.Location = new Point(90, 18);
            header.Controls.Add(lblTitle);

            Label lblSub = new Label();
            lblSub.Text = "Мастер установки • Полная автономная версия (без Node.js)";
            lblSub.Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);
            lblSub.ForeColor = Color.FromArgb(224, 212, 186);
            lblSub.BackColor = Color.Transparent;
            lblSub.AutoSize = true;
            lblSub.Location = new Point(92, 50);
            header.Controls.Add(lblSub);

            // Install path section
            Label lblDir = new Label();
            lblDir.Text = "Папка установки:";
            lblDir.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold);
            lblDir.ForeColor = InkText;
            lblDir.Location = new Point(24, 108);
            lblDir.AutoSize = true;
            Controls.Add(lblDir);

            string defaultDir = NormalizeInstallDir(string.IsNullOrEmpty(initialDir) ? GetDefaultInstallDir() : initialDir);

            _txtPath = new TextBox();
            _txtPath.Text = defaultDir;
            _txtPath.Location = new Point(24, 132);
            _txtPath.Size = new Size(416, 26);
            _txtPath.BackColor = WashiCard;
            _txtPath.ForeColor = InkText;
            _txtPath.BorderStyle = BorderStyle.FixedSingle;
            Controls.Add(_txtPath);

            _btnBrowse = new Button();
            _btnBrowse.Text = "Обзор...";
            _btnBrowse.Location = new Point(448, 131);
            _btnBrowse.Size = new Size(88, 27);
            _btnBrowse.BackColor = WashiCard;
            _btnBrowse.ForeColor = InkText;
            _btnBrowse.FlatStyle = FlatStyle.Flat;
            _btnBrowse.FlatAppearance.BorderColor = GoldAccent;
            _btnBrowse.Click += OnBrowseClick;
            Controls.Add(_btnBrowse);

            // Options card
            Panel optsPanel = new Panel();
            optsPanel.Location = new Point(24, 174);
            optsPanel.Size = new Size(512, 98);
            optsPanel.BackColor = WashiCard;
            optsPanel.Paint += delegate(object s, PaintEventArgs e)
            {
                using (Pen p = new Pen(Color.FromArgb(212, 186, 130), 1f))
                {
                    e.Graphics.DrawRectangle(p, 0, 0, optsPanel.Width - 1, optsPanel.Height - 1);
                }
            };
            Controls.Add(optsPanel);

            _chkDesktop = new CheckBox();
            _chkDesktop.Text = "Создать ярлык на рабочем столе";
            _chkDesktop.Checked = true;
            _chkDesktop.Location = new Point(14, 12);
            _chkDesktop.AutoSize = true;
            optsPanel.Controls.Add(_chkDesktop);

            _chkStartMenu = new CheckBox();
            _chkStartMenu.Text = "Создать ярлык в меню «Пуск»";
            _chkStartMenu.Checked = true;
            _chkStartMenu.Location = new Point(14, 38);
            _chkStartMenu.AutoSize = true;
            optsPanel.Controls.Add(_chkStartMenu);

            _chkLaunch = new CheckBox();
            _chkLaunch.Text = "Запустить игру после установки";
            _chkLaunch.Checked = true;
            _chkLaunch.Location = new Point(14, 64);
            _chkLaunch.AutoSize = true;
            optsPanel.Controls.Add(_chkLaunch);

            // Status + ProgressBar
            _lblStatus = new Label();
            _lblStatus.Text = "Нажмите «Установить» для распаковки файлов игры.";
            _lblStatus.ForeColor = MutedInk;
            _lblStatus.Location = new Point(24, 286);
            _lblStatus.Size = new Size(512, 20);
            _lblStatus.AutoEllipsis = true;
            Controls.Add(_lblStatus);

            _progress = new ProgressBar();
            _progress.Location = new Point(24, 310);
            _progress.Size = new Size(512, 22);
            _progress.Minimum = 0;
            _progress.Maximum = 100;
            _progress.Value = 0;
            _progress.Style = ProgressBarStyle.Continuous;
            Controls.Add(_progress);

            // Bottom action buttons
            _btnInstall = new Button();
            _btnInstall.Text = "Установить";
            _btnInstall.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold);
            _btnInstall.Location = new Point(316, 350);
            _btnInstall.Size = new Size(120, 32);
            _btnInstall.BackColor = CrimsonSeal;
            _btnInstall.ForeColor = Color.White;
            _btnInstall.FlatStyle = FlatStyle.Flat;
            _btnInstall.FlatAppearance.BorderColor = GoldAccent;
            _btnInstall.Click += OnInstallClick;
            Controls.Add(_btnInstall);

            _btnCancel = new Button();
            _btnCancel.Text = "Отмена";
            _btnCancel.Location = new Point(444, 350);
            _btnCancel.Size = new Size(92, 32);
            _btnCancel.BackColor = WashiCard;
            _btnCancel.ForeColor = InkText;
            _btnCancel.FlatStyle = FlatStyle.Flat;
            _btnCancel.FlatAppearance.BorderColor = Color.FromArgb(180, 165, 140);
            _btnCancel.Click += delegate { if (!_installing) Close(); };
            Controls.Add(_btnCancel);

            AcceptButton = _btnInstall;
        }

        public static string GetDefaultInstallDir()
        {
            return Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Okami_AgeOfShoguns");
        }

        private static string StripTrailingSeparators(string path)
        {
            if (string.IsNullOrEmpty(path)) return "";
            string full = Path.GetFullPath(path);
            string root = Path.GetPathRoot(full);
            if (!string.IsNullOrEmpty(root) && string.Equals(full, root, StringComparison.OrdinalIgnoreCase))
            {
                return full;
            }
            return full.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        }

        public static string NormalizeInstallDir(string rawPath)
        {
            string fallback = GetDefaultInstallDir();
            if (string.IsNullOrWhiteSpace(rawPath)) return fallback;

            string clean;
            try
            {
                string trimmed = rawPath.Trim().Trim('"');
                if (string.IsNullOrEmpty(trimmed)) return fallback;
                clean = StripTrailingSeparators(trimmed);
            }
            catch
            {
                return fallback;
            }

            string[] desktopDirs = new string[]
            {
                Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
                Environment.GetFolderPath(Environment.SpecialFolder.CommonDesktopDirectory),
                Environment.GetFolderPath(Environment.SpecialFolder.Desktop)
            };

            for (int i = 0; i < desktopDirs.Length; i++)
            {
                if (string.IsNullOrEmpty(desktopDirs[i])) continue;
                try
                {
                    string d = StripTrailingSeparators(desktopDirs[i]);
                    if (string.Equals(clean, d, StringComparison.OrdinalIgnoreCase))
                    {
                        return fallback;
                    }
                }
                catch { }
            }

            string leaf = Path.GetFileName(clean);
            if (string.IsNullOrEmpty(leaf) || leaf.IndexOf("okami", StringComparison.OrdinalIgnoreCase) < 0)
            {
                return Path.Combine(clean, "Okami_AgeOfShoguns");
            }
            return clean;
        }

        private void OnBrowseClick(object sender, EventArgs e)
        {
            using (FolderBrowserDialog dlg = new FolderBrowserDialog())
            {
                dlg.Description = "Выберите папку для установки «OKAMI: Эпоха Сёгуната»";
                dlg.SelectedPath = _txtPath.Text;
                if (dlg.ShowDialog(this) == DialogResult.OK && !string.IsNullOrWhiteSpace(dlg.SelectedPath))
                {
                    _txtPath.Text = NormalizeInstallDir(dlg.SelectedPath);
                }
            }
        }

        private void OnInstallClick(object sender, EventArgs e)
        {
            if (_completed)
            {
                Close();
                return;
            }
            if (_installing) return;

            string rawDir = (_txtPath.Text ?? "").Trim();
            if (string.IsNullOrEmpty(rawDir))
            {
                MessageBox.Show(this, "Укажите папку установки.", Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }

            string targetDir = NormalizeInstallDir(rawDir);
            _txtPath.Text = targetDir;

            _installing = true;
            _txtPath.Enabled = false;
            _btnBrowse.Enabled = false;
            _chkDesktop.Enabled = false;
            _chkStartMenu.Enabled = false;
            _chkLaunch.Enabled = false;
            _btnInstall.Enabled = false;
            _btnCancel.Enabled = false;
            _progress.Value = 0;
            _lblStatus.Text = "Подготовка к установке...";

            bool makeDesktop = _chkDesktop.Checked;
            bool makeStartMenu = _chkStartMenu.Checked;
            bool launchAfter = _chkLaunch.Checked;

            Thread worker = new Thread(delegate()
            {
                RunInstallWorker(targetDir, makeDesktop, makeStartMenu, launchAfter);
            });
            worker.IsBackground = true;
            worker.SetApartmentState(ApartmentState.STA);
            worker.Start();
        }

        private void UpdateProgressUi(int percent, string status)
        {
            if (IsDisposed) return;
            try
            {
                BeginInvoke((MethodInvoker)delegate
                {
                    if (percent >= 0 && percent <= 100) _progress.Value = percent;
                    _lblStatus.Text = status;
                });
            }
            catch { }
        }

        public static void ExecuteInstall(
            string rawInstallDir,
            bool makeDesktop,
            bool makeStartMenu,
            bool launchAfter,
            Action<int, string> progressCallback)
        {
            string installDir = NormalizeInstallDir(rawInstallDir);
            KillRunningLauncher();
            if (progressCallback != null) progressCallback(2, "Чтение встроенного архива...");

            long zipOffset;
            long zipLength;
            FindEmbeddedZip(Application.ExecutablePath, out zipOffset, out zipLength);

            Directory.CreateDirectory(installDir);
            string distPath = Path.Combine(installDir, "dist");
            if (Directory.Exists(distPath))
            {
                try { Directory.Delete(distPath, true); } catch { }
            }

            string fullRoot = Path.GetFullPath(installDir);
            if (!fullRoot.EndsWith(Path.DirectorySeparatorChar.ToString()))
            {
                fullRoot += Path.DirectorySeparatorChar;
            }

            using (FileStream fs = OpenSelfReadWithRetry(Application.ExecutablePath))
            using (SubReadOnlyStream sub = new SubReadOnlyStream(fs, zipOffset, zipLength))
            using (ZipArchive archive = new ZipArchive(sub, ZipArchiveMode.Read))
            {
                int total = archive.Entries.Count;
                int done = 0;
                byte[] copyBuf = new byte[65536];

                foreach (ZipArchiveEntry entry in archive.Entries)
                {
                    done++;
                    string rel = entry.FullName.Replace('/', Path.DirectorySeparatorChar);
                    if (string.IsNullOrEmpty(rel)) continue;
                    if (rel.IndexOf("..", StringComparison.Ordinal) >= 0) continue;

                    string destPath = Path.GetFullPath(Path.Combine(fullRoot, rel));
                    if (!destPath.StartsWith(fullRoot, StringComparison.OrdinalIgnoreCase)) continue;

                    if (rel.EndsWith(Path.DirectorySeparatorChar.ToString()) || entry.Name == "")
                    {
                        Directory.CreateDirectory(destPath);
                    }
                    else
                    {
                        string parent = Path.GetDirectoryName(destPath);
                        if (!string.IsNullOrEmpty(parent)) Directory.CreateDirectory(parent);

                        using (Stream es = entry.Open())
                        using (FileStream outFs = new FileStream(destPath, FileMode.Create, FileAccess.Write, FileShare.None))
                        {
                            int n;
                            while ((n = es.Read(copyBuf, 0, copyBuf.Length)) > 0)
                            {
                                outFs.Write(copyBuf, 0, n);
                            }
                        }
                    }

                    int pct = total > 0 ? 5 + (int)((done * 85L) / total) : 90;
                    if (progressCallback != null && (done == 1 || done == total || (done % 4 == 0)))
                    {
                        progressCallback(pct, string.Format("Распаковка ({0}/{1}): {2}", done, total, entry.FullName));
                    }
                }
            }

            string exePath = Path.Combine(installDir, "Okami_AgeOfShoguns.exe");
            string icoPath = Path.Combine(installDir, "okami.ico");
            if (!File.Exists(exePath) || !File.Exists(Path.Combine(installDir, @"dist\index.html")))
            {
                throw new InvalidDataException("После распаковки не найдены файлы игры (Okami_AgeOfShoguns.exe или dist\\index.html).");
            }

            if (progressCallback != null) progressCallback(94, "Создание ярлыков...");
            CreateShortcuts(installDir, exePath, icoPath, makeDesktop, makeStartMenu);

            if (launchAfter)
            {
                if (progressCallback != null) progressCallback(100, "Установка завершена! Запуск игры...");
                ProcessStartInfo psi = new ProcessStartInfo(exePath);
                psi.WorkingDirectory = installDir;
                psi.UseShellExecute = true;
                Process.Start(psi);
            }
            else
            {
                if (progressCallback != null) progressCallback(100, "Установка успешно завершена!");
            }
        }

        private void RunInstallWorker(string installDir, bool makeDesktop, bool makeStartMenu, bool launchAfter)
        {
            try
            {
                ExecuteInstall(installDir, makeDesktop, makeStartMenu, launchAfter, UpdateProgressUi);

                BeginInvoke((MethodInvoker)delegate
                {
                    _installing = false;
                    _completed = true;
                    _btnInstall.Text = "Готово";
                    _btnInstall.Enabled = true;
                    _btnCancel.Enabled = false;
                    if (launchAfter)
                    {
                        Close();
                    }
                });
            }
            catch (Exception ex)
            {
                Program.WriteErrorLog(ex);
                BeginInvoke((MethodInvoker)delegate
                {
                    _installing = false;
                    _txtPath.Enabled = true;
                    _btnBrowse.Enabled = true;
                    _chkDesktop.Enabled = true;
                    _chkStartMenu.Enabled = true;
                    _chkLaunch.Enabled = true;
                    _btnInstall.Enabled = true;
                    _btnCancel.Enabled = true;
                    _lblStatus.Text = "Ошибка установки.";
                    MessageBox.Show(
                        this,
                        "Не удалось завершить установку:\n\n" + ex.Message,
                        "Ошибка установки — OKAMI: Эпоха Сёгуната",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error);
                });
            }
        }

        private static void KillRunningLauncher()
        {
            try
            {
                Process[] procs = Process.GetProcessesByName("Okami_AgeOfShoguns");
                for (int i = 0; i < procs.Length; i++)
                {
                    try
                    {
                        procs[i].Kill();
                        procs[i].WaitForExit(1500);
                    }
                    catch { }
                }
            }
            catch { }
        }

        private static FileStream OpenSelfReadWithRetry(string exePath)
        {
            Exception lastEx = null;
            for (int attempt = 0; attempt < 3; attempt++)
            {
                try
                {
                    return new FileStream(
                        exePath,
                        FileMode.Open,
                        FileAccess.Read,
                        FileShare.ReadWrite | FileShare.Delete);
                }
                catch (IOException ex)
                {
                    lastEx = ex;
                }
                catch (UnauthorizedAccessException ex)
                {
                    lastEx = ex;
                }
                if (attempt < 2) Thread.Sleep(200);
            }
            throw lastEx ?? new IOException("Не удалось открыть файл установщика.");
        }

        public static void FindEmbeddedZip(string exePath, out long zipOffset, out long zipLength)
        {
            using (FileStream fs = OpenSelfReadWithRetry(exePath))
            {
                long totalLen = fs.Length;
                if (totalLen < 32)
                {
                    throw new InvalidDataException("Файл установщика повреждён (слишком малый размер).");
                }
                fs.Seek(-16, SeekOrigin.End);
                byte[] trailer = new byte[16];
                int read = 0;
                while (read < 16)
                {
                    int n = fs.Read(trailer, read, 16 - read);
                    if (n <= 0) break;
                    read += n;
                }
                if (read < 16) throw new InvalidDataException("Не удалось прочитать заголовок архива.");

                for (int i = 0; i < 8; i++)
                {
                    if (trailer[i] != Magic[i])
                    {
                        throw new InvalidDataException("В установщике не найден встроенный архив игры (OKAMIZIP).");
                    }
                }

                ulong ulen = BitConverter.ToUInt64(trailer, 8);
                if (ulen == 0 || ulen + 16UL > (ulong)totalLen)
                {
                    throw new InvalidDataException("Некорректный размер встроенного архива игры.");
                }

                zipLength = (long)ulen;
                zipOffset = totalLen - 16L - zipLength;
            }
        }

        private static void CleanupStaleDesktopShortcuts(string desktopDir)
        {
            string[] staleNames = new string[]
            {
                "\u014CKAMI \u2014 \u042D\u043F\u043E\u0445\u0430 \u0421\u0451\u0433\u0443\u043D\u0430\u0442\u0430.lnk",
                "Okami Age of Shoguns.lnk"
            };
            for (int i = 0; i < staleNames.Length; i++)
            {
                try
                {
                    string candidate = Path.Combine(desktopDir, staleNames[i]);
                    if (File.Exists(candidate))
                    {
                        File.Delete(candidate);
                    }
                }
                catch { }
            }
        }

        private static void CreateShortcuts(string installDir, string exePath, string icoPath, bool makeDesktop, bool makeStartMenu)
        {
            if (!makeDesktop && !makeStartMenu) return;

            Type shellType = Type.GetTypeFromProgID("WScript.Shell");
            if (shellType == null) return;
            object shell = Activator.CreateInstance(shellType);
            string iconLoc = File.Exists(icoPath) ? (icoPath + ",0") : (exePath + ",0");
            const string lnkName = "OKAMI — Эпоха Сёгуната.lnk";

            try
            {
                if (makeDesktop)
                {
                    string desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                    if (Directory.Exists(desktop))
                    {
                        CleanupStaleDesktopShortcuts(desktop);
                        WriteShortcut(shellType, shell, Path.Combine(desktop, lnkName), exePath, installDir, iconLoc);
                    }
                }
                if (makeStartMenu)
                {
                    string programs = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
                    if (Directory.Exists(programs))
                    {
                        WriteShortcut(shellType, shell, Path.Combine(programs, lnkName), exePath, installDir, iconLoc);
                    }
                }
            }
            finally
            {
                if (Marshal.IsComObject(shell)) Marshal.ReleaseComObject(shell);
            }
        }

        private static void WriteShortcut(Type shellType, object shell, string shortcutPath, string targetExe, string workDir, string iconLoc)
        {
            object sc = shellType.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { shortcutPath });
            if (sc == null) return;
            try
            {
                Type scType = sc.GetType();
                scType.InvokeMember("TargetPath", BindingFlags.SetProperty, null, sc, new object[] { targetExe });
                scType.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, sc, new object[] { workDir });
                scType.InvokeMember("Description", BindingFlags.SetProperty, null, sc, new object[] { "OKAMI: Эпоха Сёгуната — 3D RTS" });
                scType.InvokeMember("IconLocation", BindingFlags.SetProperty, null, sc, new object[] { iconLoc });
                scType.InvokeMember("Save", BindingFlags.InvokeMethod, null, sc, null);
            }
            finally
            {
                if (Marshal.IsComObject(sc)) Marshal.ReleaseComObject(sc);
            }
        }

        public static void TryEnableDpi()
        {
            try { SetProcessDPIAware(); } catch { }
        }
    }

    internal static class Program
    {
        private static bool _silentMode;

        public static void WriteErrorLog(Exception ex)
        {
            try
            {
                string logPath = Path.Combine(Path.GetTempPath(), "Okami_Setup_Error.log");
                string entry = string.Format(
                    "[{0:yyyy-MM-dd HH:mm:ss}] {1}{2}{2}",
                    DateTime.Now,
                    ex != null ? ex.ToString() : "Unknown error",
                    Environment.NewLine);
                File.AppendAllText(logPath, entry, Encoding.UTF8);
            }
            catch { }
        }

        private static void ReportFatal(Exception ex)
        {
            WriteErrorLog(ex);
            if (!_silentMode)
            {
                try
                {
                    string msg = ex != null ? ex.Message : "Неизвестная ошибка";
                    string logPath = Path.Combine(Path.GetTempPath(), "Okami_Setup_Error.log");
                    MessageBox.Show(
                        "Ошибка запуска установщика OKAMI: Эпоха Сёгуната:\n\n" + msg + "\n\nПодробности записаны в:\n" + logPath,
                        "Ошибка установщика — OKAMI: Эпоха Сёгуната",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error);
                }
                catch { }
            }
        }

        [STAThread]
        public static int Main(string[] args)
        {
            bool silent = false;
            bool noShortcuts = false;
            bool noLaunch = false;
            string customDir = null;

            if (args != null)
            {
                for (int i = 0; i < args.Length; i++)
                {
                    string a = (args[i] ?? "").Trim();
                    if (string.IsNullOrEmpty(a)) continue;

                    if (string.Equals(a, "/S", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(a, "-S", StringComparison.OrdinalIgnoreCase))
                    {
                        silent = true;
                    }
                    else if (string.Equals(a, "/NOSHORTCUTS", StringComparison.OrdinalIgnoreCase))
                    {
                        noShortcuts = true;
                    }
                    else if (string.Equals(a, "/NOLAUNCH", StringComparison.OrdinalIgnoreCase))
                    {
                        noLaunch = true;
                    }
                    else if (a.StartsWith("/D=", StringComparison.OrdinalIgnoreCase))
                    {
                        customDir = a.Substring(3).Trim().Trim('"');
                    }
                }
            }

            _silentMode = silent;

            try
            {
                if (silent)
                {
                    bool launchAfter = !silent && !noLaunch;
                    string targetDir = string.IsNullOrEmpty(customDir)
                        ? SetupForm.GetDefaultInstallDir()
                        : customDir;
                    SetupForm.ExecuteInstall(
                        targetDir,
                        !noShortcuts,
                        !noShortcuts,
                        launchAfter,
                        null);
                    return 0;
                }

                SetupForm.TryEnableDpi();
                Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
                Application.ThreadException += delegate(object sender, ThreadExceptionEventArgs e)
                {
                    ReportFatal(e.Exception);
                };
                AppDomain.CurrentDomain.UnhandledException += delegate(object sender, UnhandledExceptionEventArgs e)
                {
                    ReportFatal(e.ExceptionObject as Exception);
                };

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new SetupForm(customDir));
                return 0;
            }
            catch (Exception ex)
            {
                ReportFatal(ex);
                return 1;
            }
        }
    }
}
