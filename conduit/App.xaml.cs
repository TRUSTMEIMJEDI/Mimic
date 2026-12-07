using System.Windows.Forms;

namespace Conduit
{
    /// <summary>
    /// Interaction logic for App.xaml
    /// </summary>
    public partial class App : System.Windows.Application
    {
        private NotifyIcon icon;
        private ToolStripMenuItem codeMenuItem;
        private ToolStripMenuItem leagueMenuItem;
        private ConnectionManager manager;
        private AboutWindow aboutWindow;
        private DebugWindow debugWindow;

        public App()
        {
            codeMenuItem = new ToolStripMenuItem
            {
                Enabled = false
            };

            leagueMenuItem = new ToolStripMenuItem
            {
                Enabled = false
            };

            var menu = new ContextMenuStrip();
            menu.Items.Add(new ToolStripMenuItem(Program.APP_NAME + " " + Program.VERSION)
            {
                Enabled = false
            });
            menu.Items.Add(leagueMenuItem);
            menu.Items.Add(codeMenuItem);
            menu.Items.Add(new ToolStripMenuItem("Connect a phone / Settings", null, (sender, ev) =>
            {
                ShowAboutWindow();
            }));
            menu.Items.Add(new ToolStripMenuItem("Debug", null, (sender, ev) =>
            {
                ShowDebugWindow();
            }));
            menu.Items.Add(new ToolStripMenuItem("Quit", null, (a, b) => Shutdown()));

            icon = new NotifyIcon
            {
                Text = "Mimic Conduit",
                Icon = Conduit.Properties.Resources.mimic,
                Visible = true,
                ContextMenuStrip = menu
            };

            icon.Click += (a, b) =>
            {
                // Only open about if left mouse is used (otherwise right clicking opens both context menu and about).
                if (b is MouseEventArgs args && args.Button == MouseButtons.Left)
                    ShowAboutWindow();
            };

            icon.BalloonTipClicked += (a, b) =>
            {
                ShowAboutWindow();
            };

            // Remove the tray icon right away when quitting, instead of leaving it until the user hovers over it.
            Exit += (a, b) => icon.Dispose();

            manager = new ConnectionManager(this);
            manager.StatusChanged += () => Dispatcher.BeginInvoke(new System.Action(UpdateLeagueMenuItem));
            UpdateLeagueMenuItem();
            WebServer.Start(manager.Relay);
            codeMenuItem.Text = "Access Code: " + Persistence.GetAccessCode();

            // Unless we automatically launched at startup, display a bubble with info.
            if (!Persistence.LaunchesAtStartup())
            {
                ShowNotification("Mimic will run in the background. Click this notification or the Mimic icon in the system tray for more information and how to connect from your phone.");
            }
        }

        /**
         * Shows in the tray menu whether we are connected to League.
         */
        private void UpdateLeagueMenuItem()
        {
            leagueMenuItem.Text = manager.IsLeagueRunning ? "League: connected"
                : manager.LeagueStatus == LeagueUtils.ADMIN_PROBLEM ? "League: run Conduit as administrator"
                : "League: waiting";
        }

        /**
         * Opens the connection details window, or brings it to the front if it is already open.
         */
        private void ShowAboutWindow()
        {
            if (aboutWindow == null)
            {
                aboutWindow = new AboutWindow(manager);
                aboutWindow.Closed += (sender, e) => aboutWindow = null;
                aboutWindow.Show();
            }

            if (aboutWindow.WindowState == System.Windows.WindowState.Minimized) aboutWindow.WindowState = System.Windows.WindowState.Normal;
            aboutWindow.Activate();
        }

        /**
         * Opens the Debug window, or brings it to the front if it is already open. Always on this
         * app's UI thread: a window on a thread of its own would keep Conduit running after Quit.
         */
        public void ShowDebugWindow()
        {
            if (!Dispatcher.CheckAccess())
            {
                Dispatcher.BeginInvoke(new System.Action(ShowDebugWindow));
                return;
            }

            if (debugWindow == null)
            {
                debugWindow = new DebugWindow(manager);
                debugWindow.Closed += (sender, e) => debugWindow = null;
                debugWindow.Show();
            }

            if (debugWindow.WindowState == System.Windows.WindowState.Minimized) debugWindow.WindowState = System.Windows.WindowState.Normal;
            debugWindow.Activate();
        }

        /**
         * Shows a simple notification with the specified text for 5 seconds.
         */
        public void ShowNotification(string text)
        {
            icon.BalloonTipTitle = "Mimic Conduit";
            icon.BalloonTipText = text;
            icon.ShowBalloonTip(5000);
        }
    }
}
