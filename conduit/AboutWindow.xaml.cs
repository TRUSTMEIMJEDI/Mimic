using QRCoder;
using QRCoder.Xaml;
using System;
using System.Diagnostics;
using System.IO;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace Conduit
{
    /// <summary>
    /// The window opened from the tray icon: how to connect a phone, live status, and about/uninstall.
    /// </summary>
    public partial class AboutWindow : Window
    {
        internal const string SOURCE_URL = "https://github.com/TRUSTMEIMJEDI/Mimic";

        private static readonly Brush ACTIVE = Frozen(Color.FromRgb(0x0A, 0xC8, 0xB9));
        private static readonly Brush INACTIVE = Frozen(Color.FromRgb(0x5B, 0x5A, 0x56));

        private readonly ConnectionManager manager;

        internal AboutWindow(ConnectionManager manager)
        {
            this.manager = manager;

            InitializeComponent();
            Logo.Source = Imaging.CreateBitmapSourceFromHIcon(Properties.Resources.mimic.Handle, Int32Rect.Empty, BitmapSizeOptions.FromEmptyOptions());
            StartOnStartupCheckbox.IsChecked = Persistence.LaunchesAtStartup();
            VersionText.Text = "Local edition · v" + Program.VERSION;

            RenderConnection();
            RenderStatus();
            manager.StatusChanged += OnStatusChanged;
        }

        /**
         * Shows the QR code, address and access code of the web interface this PC serves on the
         * local network, or why it is not available.
         */
        private void RenderConnection()
        {
            if (WebServer.Url == null)
            {
                ConnectionCard.Visibility = Visibility.Collapsed;
                ConnectionHint.Visibility = Visibility.Collapsed;
                ErrorPanel.Visibility = Visibility.Visible;
                ErrorText.Text = "Mimic could not start its web server on this PC. Make sure this PC is connected to your Wi-Fi or network "
                    + "and that port " + WebServer.PORT + " is not used by another program, then restart Mimic. Details are in "
                    + DebugLogger.FilePath + ". The Debug window shows more.";
                return;
            }

            var code = Persistence.GetAccessCode();
            var qrData = new QRCodeGenerator().CreateQrCode(WebServer.Url + "?code=" + code, QRCodeGenerator.ECCLevel.Q);
            ConnectionQR.Source = new XamlQRCode(qrData).GetGraphic(20);

            WebUrlText.Text = WebServer.Url;
            CodeText.Text = code;
        }

        /**
         * Shows whether League runs and how many phones are connected.
         */
        private void RenderStatus()
        {
            var leagueRunning = manager.IsLeagueRunning;
            LeagueDot.Fill = leagueRunning ? ACTIVE : INACTIVE;
            LeagueText.Text = leagueRunning ? "League client is running"
                : manager.LeagueStatus == LeagueUtils.ADMIN_PROBLEM ? manager.LeagueStatus
                : "League client is not running";

            var phones = manager.Relay.PhoneCount;
            PhonesDot.Fill = phones > 0 ? ACTIVE : INACTIVE;
            PhonesText.Text = phones == 0 ? "No phones connected" : phones == 1 ? "1 phone connected" : phones + " phones connected";
        }

        private void OnStatusChanged()
        {
            // Raised on background threads.
            Dispatcher.BeginInvoke(new Action(RenderStatus));
        }

        /**
         * Opens the Debug window (status details, connected phones and the log).
         */
        private void OpenDebug(object sender, RoutedEventArgs args)
        {
            ((App) Application.Current).ShowDebugWindow();
        }

        /**
         * Opens the source code of this fork in the default browser.
         */
        public void OpenGithub(object sender, EventArgs args)
        {
            // .NET only hands URLs to the shell when explicitly asked to.
            Process.Start(new ProcessStartInfo(SOURCE_URL) { UseShellExecute = true });
        }

        /**
         * (Attempts to) uninstall Conduit.
         */
        public void Uninstall(object sender, EventArgs args)
        {
            MessageBoxResult result = MessageBox.Show("Are you sure you want to uninstall Mimic Conduit? All files will be deleted.", "Mimic Conduit", MessageBoxButton.YesNo);
            if (result == MessageBoxResult.No) return;

            // Step 1: Delete AppData.
            try { Directory.Delete(Persistence.DATA_DIRECTORY, true); } catch { /* ignored */ }

            // Step 2: Unlink launch-on-start if enabled.
            if (Persistence.LaunchesAtStartup()) Persistence.ToggleLaunchAtStartup();

            // Step 3: Delete Executable.
            Process.Start(new ProcessStartInfo
            {
                Arguments = "/C choice /C Y /N /D Y /T 3 & Del \"" + Environment.ProcessPath + "\"",
                WindowStyle = ProcessWindowStyle.Hidden,
                CreateNoWindow = true,
                FileName = "cmd.exe"
            });

            // Step 4: Stop Program.
            Application.Current.Shutdown();
        }

        private static Brush Frozen(Color color)
        {
            var brush = new SolidColorBrush(color);
            brush.Freeze();
            return brush;
        }

        private void Window_Closing(object sender, System.ComponentModel.CancelEventArgs e)
        {
            manager.StatusChanged -= OnStatusChanged;
        }

        private void HandleStartupChange(object sender, EventArgs e)
        {
            Persistence.ToggleLaunchAtStartup();
        }
    }
}
