using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Shapes;
using System.Windows.Threading;

namespace Conduit
{
    /// <summary>
    /// Detailed status, connection details, connected phones, troubleshooting, the log and app settings.
    /// Runs on the app's main UI thread, like the Connect window.
    /// </summary>
    public partial class DebugWindow : Window
    {
        private const int LOG_TAIL_BYTES = 96 * 1024;
        private const int LOG_TAIL_LINES = 500;

        private static readonly Brush ACTIVE = Frozen(Color.FromRgb(0x0A, 0xC8, 0xB9));
        private static readonly Brush WAITING = Frozen(Color.FromRgb(0xC8, 0xAA, 0x6E));
        private static readonly Brush INACTIVE = Frozen(Color.FromRgb(0x5B, 0x5A, 0x56));
        private static readonly Brush ERROR = Frozen(Color.FromRgb(0xE8, 0x6A, 0x6A));

        private readonly ConnectionManager manager;
        private readonly DispatcherTimer refreshTimer;
        private long lastLogLength = -1;
        private string renderedPhones;
        private bool closed;

        internal DebugWindow(ConnectionManager manager)
        {
            this.manager = manager;

            InitializeComponent();
            StartOnStartupCheckbox.IsChecked = Persistence.LaunchesAtStartup();
            VersionText.Text = "v" + Program.VERSION;
            LogPathText.Text = DebugLogger.FilePath;

            // Stopped when the window closes, so nothing keeps a reference to it (or ticks) afterwards.
            refreshTimer = new DispatcherTimer(DispatcherPriority.Background, Dispatcher) { Interval = TimeSpan.FromSeconds(1) };
            refreshTimer.Tick += (sender, args) => Render();
            refreshTimer.Start();

            manager.StatusChanged += OnStatusChanged;
            Render();
        }

        private void OnStatusChanged()
        {
            // Raised on background threads.
            Dispatcher.BeginInvoke(new Action(Render));
        }

        private void Render()
        {
            // A status change may still be queued when the window closes.
            if (closed) return;

            var url = WebServer.Url;
            var leagueDetected = manager.IsLeagueDetected;
            var leagueConnected = manager.IsLeagueRunning;
            var phones = manager.Relay.Phones;

            // Status
            SetStatus(ServerDot, ServerValue, url != null ? ACTIVE : ERROR,
                url != null ? "Serving the phone page on port " + WebServer.PORT : "Not running: " + (WebServer.Error ?? "see the log"));
            var leagueStatus = manager.LeagueStatus;
            SetStatus(LeagueDot, LeagueValue, leagueDetected ? ACTIVE : INACTIVE,
                leagueDetected ? "Running" : "Not running");
            SetStatus(LcuDot, LcuValue, leagueConnected ? ACTIVE : leagueStatus == LeagueUtils.ADMIN_PROBLEM ? ERROR : leagueDetected ? WAITING : INACTIVE,
                leagueConnected ? "Connected" : leagueDetected ? leagueStatus : "Not connected");
            SetStatus(PhonesDot, PhonesValue, phones.Count > 0 ? ACTIVE : INACTIVE,
                phones.Count == 0 ? "None connected" : phones.Count == 1 ? "1 connected" : phones.Count + " connected");

            // Connection
            var code = Persistence.GetAccessCode();
            SetText(PhoneUrlValue, url ?? "—");
            SetText(CodeValue, code);
            SetText(QrLinkValue, url != null ? url + "?code=" + code : "—");
            var others = WebServer.Addresses.Skip(1).ToArray();
            SetText(OtherAddressesValue, others.Length > 0 ? string.Join(", ", others) : "None");

            RenderPhones(phones);
            TroubleshootingText.Text = GetTroubleshooting(url, leagueDetected, leagueConnected, leagueStatus, phones.Count);
            RenderLog();
        }

        private static void SetStatus(Ellipse dot, TextBox value, Brush state, string text)
        {
            dot.Fill = state;
            SetText(value, text);
        }

        /**
         * Updates a value only when it changed, so a text selection is not reset every second.
         */
        private static void SetText(TextBox box, string text)
        {
            if (box.Text != text) box.Text = text;
        }

        private void RenderPhones(IReadOnlyList<PhoneInfo> phones)
        {
            var approved = Persistence.ApprovedDeviceCount();
            ApprovedDevicesText.Text = approved == 1 ? "1 approved device remembered" : approved + " approved devices remembered";

            // Rebuild the rows only when they change, so clicks and hovers are not lost every second.
            var key = string.Join("|", phones.Select(p => p.Id + "/" + p.Device + "/" + p.Browser));
            if (key == renderedPhones) return;
            renderedPhones = key;

            PhonesPanel.Children.Clear();
            if (phones.Count == 0)
            {
                PhonesPanel.Children.Add(new TextBlock { Text = "No phones connected", Foreground = (Brush) FindResource("Muted"), Margin = new Thickness(0, 4, 0, 4) });
                return;
            }

            foreach (var phone in phones)
            {
                var row = new Grid { MinHeight = 34 };
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = (GridLength) FindResource("DotColumn") });
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

                var identified = phone.Device.Length > 0 || phone.Browser.Length > 0;
                var dot = new Ellipse { Width = 9, Height = 9, Fill = identified ? ACTIVE : WAITING, HorizontalAlignment = HorizontalAlignment.Left, VerticalAlignment = VerticalAlignment.Center };

                var text = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
                text.Children.Add(new TextBlock
                {
                    Text = identified ? (phone.Device + " · " + phone.Browser).Trim(' ', '·') : "Pairing…",
                    TextTrimming = TextTrimming.CharacterEllipsis
                });
                text.Children.Add(new TextBlock
                {
                    Text = phone.Address + " · since " + phone.ConnectedAt.ToString("HH:mm"),
                    Foreground = (Brush) FindResource("Muted"),
                    FontSize = 12
                });

                var disconnect = new Button { Content = "Disconnect", Style = (Style) FindResource("SmallButton"), Margin = new Thickness(12, 0, 0, 0), VerticalAlignment = VerticalAlignment.Center };
                var id = phone.Id;
                disconnect.Click += (sender, args) => manager.Relay.Disconnect(id);

                Grid.SetColumn(text, 1);
                Grid.SetColumn(disconnect, 2);
                row.Children.Add(dot);
                row.Children.Add(text);
                row.Children.Add(disconnect);
                PhonesPanel.Children.Add(row);
            }
        }

        /**
         * One paragraph about the first thing that stands between the user and a working phone.
         */
        private static string GetTroubleshooting(string url, bool leagueDetected, bool leagueConnected, string leagueStatus, int phones)
        {
            if (url == null)
                return "Mimic could not start the web server your phone connects to (" + (WebServer.Error ?? "see the log").TrimEnd('.') + "). "
                       + "Make sure this PC is connected to your network and that port " + WebServer.PORT + " is not used by another program, then restart Mimic.";
            if (!leagueDetected)
                return "Start League of Legends and log in. Phones can only connect while the League client is open. "
                       + "If League runs as administrator, run Mimic as administrator too.";
            if (leagueStatus == LeagueUtils.ADMIN_PROBLEM)
                return "League is running as administrator, so Conduit cannot read how to connect to it. "
                       + "Quit Conduit from the tray and start it again with right click, Run as administrator. Or start League normally.";
            if (!leagueConnected)
                return "League is running and Mimic is connecting to it. This takes a few seconds while the client starts; Mimic retries on its own.";
            if (phones == 0)
                return "Everything is ready. Open the phone address on a phone on the same Wi-Fi as this PC. "
                       + "The first time, the phone warns that the connection is not private: tap Advanced, then Proceed. "
                       + "If the page does not load, allow Mimic Conduit through Windows Firewall, set this PC's network to Private in Windows settings, "
                       + "and make sure the phone is not on a guest network, which keeps devices from reaching each other.";
            return "Everything is connected. Every connected phone controls the same League client; disconnect a phone above to drop it.";
        }

        /**
         * Shows the last lines of the log file. Reads with shared access: the logger keeps the file open.
         */
        private void RenderLog()
        {
            try
            {
                var length = new FileInfo(DebugLogger.FilePath).Length;
                if (length == lastLogLength) return;
                lastLogLength = length;

                string text;
                using (var stream = new FileStream(DebugLogger.FilePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                {
                    stream.Seek(Math.Max(0, stream.Length - LOG_TAIL_BYTES), SeekOrigin.Begin);
                    using (var reader = new StreamReader(stream, Encoding.UTF8))
                    {
                        text = reader.ReadToEnd();
                    }
                }

                var lines = text.Replace("\r\n", "\n").Split('\n');
                LogBox.Text = string.Join(Environment.NewLine, lines.Skip(Math.Max(0, lines.Length - LOG_TAIL_LINES)));

                // Scroll after layout: before the first layout pass ScrollToEnd does nothing.
                if (FollowLogCheckbox.IsChecked == true) Dispatcher.BeginInvoke(new Action(LogBox.ScrollToEnd), DispatcherPriority.Loaded);
            }
            catch (Exception ex)
            {
                LogBox.Text = "Could not read the log: " + ex.Message;
            }
        }

        private static void Copy(string text)
        {
            if (string.IsNullOrEmpty(text) || text == "—") return;

            // The clipboard can be briefly locked by another program.
            try { Clipboard.SetText(text); } catch { /* ignored */ }
        }

        private void CopyPhoneUrl(object sender, RoutedEventArgs e) => Copy(PhoneUrlValue.Text);

        private void CopyQrLink(object sender, RoutedEventArgs e) => Copy(QrLinkValue.Text);

        private void CopyLog(object sender, RoutedEventArgs e) => Copy(LogBox.Text);

        private void ForgetDevices(object sender, RoutedEventArgs e)
        {
            var result = MessageBox.Show(this,
                "Forget all approved devices? Each phone will need to be approved again on this PC the next time it connects. Phones that are connected now stay connected.",
                "Mimic Conduit", MessageBoxButton.YesNo, MessageBoxImage.Question);
            if (result != MessageBoxResult.Yes) return;

            try
            {
                Persistence.ForgetApprovedDevices();
                DebugLogger.Global.WriteMessage("Forgot all approved devices.");
            }
            catch (Exception ex)
            {
                MessageBox.Show(this, "Could not forget the approved devices: " + ex.Message, "Mimic Conduit");
            }

            Render();
        }

        private void OpenDataFolder(object sender, RoutedEventArgs e)
        {
            try { Process.Start("explorer.exe", "\"" + Persistence.DATA_DIRECTORY + "\""); } catch { /* ignored */ }
        }

        private void OpenGithub(object sender, RoutedEventArgs e)
        {
            // .NET only hands URLs to the shell when explicitly asked to.
            try { Process.Start(new ProcessStartInfo(AboutWindow.SOURCE_URL) { UseShellExecute = true }); } catch { /* ignored */ }
        }

        private void HandleStartupChange(object sender, RoutedEventArgs e)
        {
            Persistence.ToggleLaunchAtStartup();
            StartOnStartupCheckbox.IsChecked = Persistence.LaunchesAtStartup();
        }

        private void Window_Closed(object sender, EventArgs e)
        {
            closed = true;
            refreshTimer.Stop();
            manager.StatusChanged -= OnStatusChanged;
        }

        private static Brush Frozen(Color color)
        {
            var brush = new SolidColorBrush(color);
            brush.Freeze();
            return brush;
        }
    }
}
